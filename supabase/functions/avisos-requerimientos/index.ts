// =====================================================================
// Edge Function: avisos-requerimientos
// Aviso diario de vencimiento de REQUERIMIENTOS (decisión de Erika del 20 y 28-dic-2026):
//   * a cada dependencia (su titular en el directorio), con copia a los Super administradores activos: los
//     requerimientos abiertos que vencen en los próximos 2 días hábiles y los vencidos sin respuesta (primer día hábil
//     después del vencimiento, solo los de los últimos 7 días). Sin titular con correo, el aviso va solo a los
//     administradores;
//   * COPIA al enlace de Control Interno (correo de Configuración, vacío por defecto): un correo al día SOLO con los
//     requerimientos que vencen dentro de exactamente 2 días hábiles (y, desde el 69, los vencidos). Nada de planes de mejoramiento (eso sigue en
//     avisos-planes, sin cambios).
//   * Script 68 (Erika, 29-dic-2026: «por ahora solo al enlace de Control Interno»): mientras
//     config.avisos_req_a_dependencias no sea true (falso por defecto, o la columna sin crear), SOLO sale la copia al
//     enlace de Control Interno: no se envía ni se reserva ningún aviso de dependencia. Sin correo del enlace, nada.
//   * Script 69 (Erika, 29-dic-2026): la copia al enlace de Control Interno trae también los requerimientos VENCIDOS sin
//     respuesta (desde el menor entre el primer día del mes y hace 7 días), con su dependencia y los días que lleva
//     vencido cada uno. Hasta el 72 cada vencido se informaba una sola vez (tipo 'copia_ci_vencido' en req_avisos); desde el
//     72 van en el resumen de cada 5 días mientras sigan sin respuesta y ya no se reservan (ver abajo).
//   * «Ya respondidos» (Erika, 29-dic-2026 noche: «informa que estos ya tienen respuesta con su respectivo radicado de
//     respuesta»): la copia trae también, por dependencia, los requerimientos de la ventana de vencidos que recibieron
//     respuesta desde el último envío (config.avisos_req_ultimo), con su radicado de respuesta. El momento se lee de
//     audit_log (cerrados en la app y retirados por la carga del Excel con respuesta en el histórico; reglas.js,
//     elegirRespondidos). Sin script SQL ni reservas: si el correo que los lleva falla o no se pudieron leer, NO se avanza
//     avisos_req_ultimo, para que salgan al día siguiente. avisos_req_ultimo guarda hasta dónde se leyó (la hora de la
//     ejecución menos 5 minutos; reglas.js, marcaLectura) y el histórico se lee por páginas de 1000.
//   * Script 72 (Erika, 30-dic-2026: «un solo correo donde están los que no tienen respuesta y los que tienen respuesta…
//     cada 5 días; solamente si se van a vencer dentro de 2 días es que se avisa»): los vencidos sin respuesta y los «Ya
//     respondidos» van en UN resumen cada 5 días calendario desde el último resumen (config.avisos_req_ultimo_resumen); si
//     ese día no es hábil, sale el siguiente día hábil; sin resumen anterior, el primero sale el primer día hábil en que
//     corra. En cada resumen van TODOS los vencidos de la ventana que sigan abiertos (ya no se reserva 'copia_ci_vencido') y
//     los respondidos desde el resumen anterior (avisos_req_ultimo solo avanza el día del resumen). Lo que vence en
//     exactamente 2 días hábiles sigue saliendo el día que toca; si coincide con el resumen, todo va en el MISMO correo. El
//     resumen solo cuenta como enviado si salió el correo con vencidos o respondidos; si no hubo nada que contar, se
//     intenta el siguiente día hábil. Sin la columna del 72, solo sale lo de 2 días hábiles y la respuesta dice
//     columna_72 = false. Asuntos solo ASCII (denomailer 1.6.0; incidente del 30-dic-2026).
// Las reglas están en ./reglas.js (pruebas en tests/avisos-requerimientos.test.cjs).
//
// Quién la llama:
//   * La tarea programada (supabase/67_programar_avisos_requerimientos.sql, siempre creada APAGADA), de lunes a viernes
//     a las 8:00 a. m. de Colombia ('0 13 * * 1-5'), con el encabezado x-cron-clave igual al secreto RESUMEN_CLAVE. Solo envía si el aviso está
//     activo en Configuración (APAGADO por defecto) y si hoy es día hábil.
//   * El Super administrador desde la app, con su sesión y su código de dos pasos, en modo "vista previa": muestra lo
//     que se enviaría hoy y no envía nada.
// Nunca avisa dos veces lo mismo: antes de enviar reserva cada aviso en public.req_avisos (único por requerimiento,
// tipo y fecha límite); si el correo falla, libera la reserva para intentarlo el siguiente día hábil.
// Secretos: SMTP_USER, SMTP_PASS y RESUMEN_CLAVE (los mismos del resumen semanal) y SITIO_URL.
// Requiere el script supabase/66_avisos_requerimientos.sql (NO depende del 24, que producción no tiene).
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts';
import {
  armarCopiaCi, armarCorreo, claveAviso, copiaValida, correosAdministradores, debeCorrer, destinatarios,
  desdeLectura, desdeRespondidos, elegirAvisos, elegirRespondidos, enviarADependencias, esDiaResumen, faltaColumna68, faltaColumna72,
  fechaResumen, hastaFecha, hoyColombia, inicioRespondidos, marcaLectura, msDe, planEnvio, porDependencia, proximoResumen,
  RESPONDIDA_EXCEL, titularDe
} from './reglas.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-clave',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* Verificación en dos pasos (supabase/14): igual que en avisos-planes y resumen-semanal */
const nivelSesion = (jwt: string) => {
  try {
    const p = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(p + '='.repeat((4 - (p.length % 4)) % 4))).aal ?? 'aal1';
  } catch {
    return 'aal1';
  }
};
// Script 27: el Super administrador (único que llega aquí) SIEMPRE necesita el código, lo haya activado o no.
const exigeCodigo = (jwt: string) => nivelSesion(jwt) !== 'aal2';

type Fila = { requerimiento_id: string; tipo: string; fecha_limite: string; dependencia_id: number | null; correo: string; copia: string };

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return responder('ok');
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const CLAVE = Deno.env.get('RESUMEN_CLAVE') ?? '';
  const SITIO = Deno.env.get('SITIO_URL') ?? '';
  const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const evento = (nivel: string, mensaje: string, detalle: Record<string, unknown>, usuario: string) =>
    db.from('eventos_sistema').insert({ origen: 'avisos-requerimientos', nivel, mensaje, detalle, usuario });

  // 1. ¿Quién llama? La tarea programada envía; el Super administrador solo ve la vista previa.
  let vistaPrevia = false,
    usuario = 'tarea programada';
  const claveCron = req.headers.get('x-cron-clave') ?? '';
  if (!(CLAVE && claveCron && claveCron === CLAVE)) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: quien } = await db.auth.getUser(jwt);
    if (!quien?.user) return responder({ error: 'Sesión no válida. Vuelve a ingresar.' }, 401);
    const { data: perfil } = await db.from('profiles').select('rol, activo, email').eq('id', quien.user.id).maybeSingle();
    if (!perfil || perfil.rol !== 'admin' || !perfil.activo)
      return responder({ error: 'Solo el Super administrador puede ver la vista previa del aviso.' }, 403);
    if (exigeCodigo(jwt))
      return responder({ error: 'Ingrese con su código de verificación en dos pasos.' }, 403);
    vistaPrevia = true;
    usuario = String(perfil.email || quien.user.email || '');
  }

  // 2. Activación y día hábil, ANTES de exigir los secretos del correo (apagado no responde error)
  // Script 68: avisos_req_a_dependencias. Si la columna aún no existe (68 sin ejecutar), se lee sin ella y el aviso va
  // SOLO a Control Interno (lo seguro y lo que Erika decidió el 29-dic-2026); la respuesta lo dice en columna_68.
  // Script 72: avisos_req_ultimo_resumen. Si la columna aún no existe, se lee sin ella y NO hay resumen (solo lo de 2 días
  // hábiles); la respuesta lo dice en columna_72.
  let columna68 = true, columna72 = true;
  const columnas = ['avisos_req_activo', 'avisos_req_copia_ci', 'avisos_req_ultimo', 'avisos_req_a_dependencias', 'avisos_req_ultimo_resumen'];
  let cfg: Record<string, any> | null = null, eCfg: { message: string } | null = null;
  for (let i = 0; i < 3; i++) {
    ({ data: cfg, error: eCfg } = await db.from('config').select(columnas.join(', ')).eq('id', 1).maybeSingle());
    if (eCfg && columna68 && faltaColumna68(eCfg)) {
      columna68 = false;
      columnas.splice(columnas.indexOf('avisos_req_a_dependencias'), 1);
    } else if (eCfg && columna72 && faltaColumna72(eCfg)) {
      columna72 = false;
      columnas.splice(columnas.indexOf('avisos_req_ultimo_resumen'), 1);
    } else break;
  }
  if (eCfg) return responder({ error: 'Falta ejecutar supabase/66_avisos_requerimientos.sql: ' + eCfg.message }, 500);
  const aDependencias = enviarADependencias(cfg);
  const hoy = hoyColombia();
  // ¿Hoy toca el resumen de cada 5 días? (solo con la columna del 72); fecha del próximo, para la vista previa y el correo
  const ultimoResumen = columna72 ? fechaResumen(cfg?.avisos_req_ultimo_resumen) : '';
  const esResumen = columna72 && esDiaResumen(hoy, ultimoResumen);
  const proximo = columna72 ? proximoResumen(hoy, ultimoResumen) : '';
  const proximoTrasEnviar = proximoResumen(hoy, hoy);
  if (!vistaPrevia && !cfg?.avisos_req_activo)
    return responder({ ok: true, enviados: 0, nota: 'El aviso de vencimiento de requerimientos está desactivado en Configuración.' });
  if (!vistaPrevia && !debeCorrer(hoy)) return responder({ ok: true, enviados: 0, nota: `Hoy (${hoy}) no es día hábil: no se envían avisos.` });
  const copiaCi = String(cfg?.avisos_req_copia_ci ?? '').trim().toLowerCase();
  if (!copiaValida(copiaCi)) return responder({ error: 'El correo del enlace de Control Interno debe ser @cali.gov.co.' }, 500);

  // Hasta dónde se lee la auditoría: será el nuevo avisos_req_ultimo. Es la hora MENOS 5 minutos (reglas.js, marcaLectura;
  // validación del PR #285): created_at es la hora en que empezó el disparador, no la del commit, y una transacción aún sin
  // terminar dejaría filas con created_at anterior que esta lectura no ve y la siguiente ya no buscaría.
  const marca = marcaLectura(Date.now());
  // 3. Datos: solo los requerimientos abiertos con fecha límite entre el inicio de la ventana de vencidos (el menor entre
  // el primer día del mes y hace 7 días; script 69) y dentro de 15 días
  const [deps, dir, reqs, entes, perfiles, envs] = await Promise.all([
    db.from('dependencias').select('id, nombre, activo'),
    db.from('directorio').select('organismo, cargo, nombre, correo'),
    db.from('requerimientos').select('id, radicado, hist_key, asunto, fecha_limite, ente_id, dependencia_id, estado')
      .eq('estado', 'abierto').gte('fecha_limite', desdeLectura(hoy)).lte('fecha_limite', hastaFecha(hoy)),
    db.from('entes').select('id, nombre'),
    db.from('profiles').select('email, rol, activo').eq('rol', 'admin').eq('activo', true),
    db.from('req_avisos').select('requerimiento_id, tipo, fecha_limite').gte('fecha_limite', desdeLectura(hoy))
  ]);
  for (const r of [deps, dir, reqs, entes, perfiles, envs]) if (r.error) return responder({ error: r.error.message }, 500);
  const depN = new Map((deps.data ?? []).map(d => [d.id, d]));
  const enteN = new Map((entes.data ?? []).map(e => [e.id, e.nombre]));
  const admins = correosAdministradores(perfiles.data ?? []);
  const enviados = new Set((envs.data ?? []).map(e => claveAviso(e.requerimiento_id, e.tipo, e.fecha_limite)));
  const elegidos = elegirAvisos({ hoy, requerimientos: reqs.data ?? [], enviados, dependencias: depN });

  // 3b. «Ya respondidos» (29-dic-2026): respuestas registradas desde el último resumen (script 72: avisos_req_ultimo solo
  // avanza el día del resumen), leídas de la auditoría. Solo se leen el día del resumen (o en la vista previa).
  const desdeResp = desdeRespondidos(hoy, cfg?.avisos_req_ultimo ?? null);
  // Nunca hacia atrás (dos ejecuciones con menos de 5 minutos entre ellas no vuelven a informar lo ya informado)
  let respondidos: Record<string, unknown>[] = [], errorRespondidos = '', auditoriaTruncada = false,
    marcaUltimo = msDe(marca) > msDe(desdeResp) ? marca : desdeResp;
  if (esResumen || vistaPrevia) try {
    const aud = await db.from('audit_log').select('id, registro_id, accion, payload, cambios, created_at')
      .eq('tabla', 'requerimientos').in('accion', ['UPDATE', 'DELETE']).gt('created_at', desdeResp).lte('created_at', marca)
      .order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1000);
    if (aud.error) throw new Error(aud.error.message);
    const filasAud = aud.data ?? [];
    // Más de 1000 cambios desde el último envío: se informan los primeros (en orden) y el último envío queda en el último
    // leído, para que el resto salga al día siguiente. Se ordena por created_at (no por id): el id lo da el orden del candado
    // de la cadena, y created_at se toma antes de ese candado (01_schema.sql:187-189), así que pueden no ir en el mismo orden.
    auditoriaTruncada = filasAud.length >= 1000;
    if (auditoriaTruncada) marcaUltimo = String(filasAud[filasAud.length - 1].created_at);
    const idsCerrados = [...new Set(filasAud.filter(a => a.accion === 'UPDATE' && a.cambios?.estado?.a === 'cerrado').map(a => String(a.registro_id)))];
    const actuales = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < idsCerrados.length; i += 100) {
      const r = await db.from('requerimientos')
        .select('id, radicado, hist_key, asunto, fecha_limite, ente_id, dependencia_id, estado, orfeo_salida, fecha_cierre')
        .in('id', idsCerrados.slice(i, i + 100));
      if (r.error) throw new Error(r.error.message);
      for (const x of r.data ?? []) actuales.set(String(x.id), x);
    }
    const vigs = [...new Set(filasAud.filter(a => a.accion === 'DELETE' && a.payload?.hist_key).map(a => Number(a.payload.vigencia)).filter(Number.isFinite))];
    const historico: Record<string, unknown>[] = [];
    if (vigs.length) {
      // Por páginas de 1000 (validación del PR #285): PostgREST de Supabase devuelve como máximo «Max rows» filas (1000 por
      // defecto) aunque se pidan más, sin error; con ~1000 casos al año, una sola vigencia puede pasar de 1000 respondidos
      for (let desde = 0; ; desde += 1000) {
        const h = await db.from('historico_requerimientos')
          .select('id, vigencia, orfeo_entrada, radicacion_ente, organismo, orfeo_respuesta, fecha_respuesta, oportunidad')
          .in('vigencia', vigs).in('oportunidad', RESPONDIDA_EXCEL).order('id', { ascending: true }).range(desde, desde + 999);
        if (h.error) throw new Error(h.error.message);
        historico.push(...(h.data ?? []));
        if ((h.data ?? []).length < 1000) break;
      }
    }
    respondidos = elegirRespondidos({ hoy, desde: desdeResp, auditoria: filasAud, actuales, historico, dependencias: depN,
      inicio: inicioRespondidos(hoy, ultimoResumen) });
  } catch (e) {
    errorRespondidos = (e as Error).message;
  }
  // Solo Control Interno (68 en false o sin ejecutar): grupos vacío, así no se reserva ni envía nada a las dependencias.
  // Script 72: los vencidos y los respondidos solo van el día del resumen.
  const plan = planEnvio({ elegidos, aDependencias, copiaCi, respondidos, resumen: esResumen });
  const grupos = plan.grupos;

  // Vista previa: lo que se enviaría hoy, sin enviar ni reservar nada. La lista de dependencias se muestra siempre
  // (lo que recibirían si se marca «Enviar también a las dependencias»); a_dependencias dice si hoy se les envía.
  if (vistaPrevia) {
    const lista = [...porDependencia(elegidos)].map(([id, g]) => {
      const d = depN.get(id);
      const t = d && d.activo !== false ? titularDe(dir.data ?? [], d.nombre) : null;
      return { dependencia: d?.nombre ?? `Dependencia ${id}`, previo: g.previo.length, vencido: g.vencido.length, correo: t?.correo ?? '' };
    });
    return responder({ ok: true, vista_previa: true, hoy, dia_habil: debeCorrer(hoy), activo: !!cfg?.avisos_req_activo,
      copia_ci: copiaCi, copia_ci_requerimientos: copiaCi ? elegidos.copiaCi.length : 0,
      // Script 72: vencidos y respondidos = lo que llevaría el resumen (sale hoy solo si dia_resumen)
      copia_ci_vencidos: copiaCi ? elegidos.copiaCiVencido.length : 0, copia_ci_respondidos: copiaCi ? respondidos.length : 0,
      ...(errorRespondidos ? { error_respondidos: errorRespondidos } : {}), administradores: admins,
      dependencias: lista, sin_dependencia: elegidos.sinDependencia.length, a_dependencias: aDependencias, columna_68: columna68,
      dia_resumen: columna72 && esResumen && debeCorrer(hoy), proximo_resumen: proximo, ultimo_resumen: ultimoResumen, columna_72: columna72 });
  }

  const SMTP_USER = (Deno.env.get('SMTP_USER') ?? '').toLowerCase();
  const SMTP_PASS = Deno.env.get('SMTP_PASS') ?? '';
  const resultado = { enviados: 0, avisos: 0, copiaCi: 0, copiaCiVencidos: 0, copiaCiRespondidos: 0, sinCorreo: [] as string[], errores: [] as string[],
    sinDependencia: elegidos.sinDependencia.length };
  // Script 72: avisos_req_ultimo (hasta dónde se leyeron las respuestas) solo avanza el día del resumen; si hay respondidos y
  // el correo que los lleva no sale (o no se pudieron leer), tampoco. resumenEnviado: salió el resumen con contenido.
  let avanzarUltimo = esResumen && !!copiaCi && !errorRespondidos, resumenEnviado = false;
  if (errorRespondidos) resultado.errores.push(`Copia a Control Interno (ya respondidos): ${errorRespondidos}`);
  if (!columna72) resultado.errores.push('Copia a Control Interno: falta ejecutar supabase/72_avisos_resumen_cada_5_dias.sql; sin él no sale el resumen de cada 5 días (vencidos y ya respondidos), solo lo que vence en 2 días hábiles.');
  const hayCopia = plan.copia.length > 0 || plan.copiaVencido.length > 0 || plan.copiaRespondidos.length > 0;
  if ((grupos.size || hayCopia) && (!SMTP_USER || !SMTP_PASS)) return responder({ error: 'Faltan los secretos SMTP_USER y SMTP_PASS de la función.' }, 500);

  // Reserva: solo quedan las filas que nadie había registrado (otra ejecución el mismo día no las repite)
  const reservar = async (filas: Fila[]) =>
    await db.from('req_avisos').upsert(filas, { onConflict: 'requerimiento_id,tipo,fecha_limite', ignoreDuplicates: true })
      .select('id, requerimiento_id, tipo');

  if (grupos.size || hayCopia) {
    const smtp = new SMTPClient({ connection: { hostname: 'smtp.gmail.com', port: 465, tls: true, auth: { username: SMTP_USER, password: SMTP_PASS } } });
    try {
      // 4. Un correo por dependencia: reservar, enviar y, si falla, liberar
      for (const [id, g] of grupos) {
        const d = depN.get(id);
        const nombre = d?.nombre ?? `Dependencia ${id}`;
        const titular = d && d.activo !== false ? titularDe(dir.data ?? [], d.nombre) : null;
        const a = destinatarios({ titular, dependenciaActiva: !!d && d.activo !== false, administradores: admins });
        if (!a) {
          resultado.sinCorreo.push(nombre);
          continue;
        }
        if (a.sinTitular) resultado.sinCorreo.push(nombre);
        const filas: Fila[] = [...g.previo.map(r => ({ r, tipo: 'previo' })), ...g.vencido.map(r => ({ r, tipo: 'vencido' }))].map(({ r, tipo }) => ({
          requerimiento_id: r.id, tipo, fecha_limite: String(r.fecha_limite).slice(0, 10), dependencia_id: id,
          correo: a.para.join(', '), copia: a.copia.join(', ')
        }));
        const { data: reservadas, error: eRes } = await reservar(filas);
        if (eRes) {
          resultado.errores.push(`${nombre}: ${eRes.message}`);
          continue;
        }
        const ok = new Set((reservadas ?? []).map(x => x.requerimiento_id + '|' + x.tipo));
        const previo = g.previo.filter(r => ok.has(r.id + '|previo')), vencido = g.vencido.filter(r => ok.has(r.id + '|vencido'));
        if (!previo.length && !vencido.length) continue;
        const correo = armarCorreo({ dependencia: nombre, titular, sinTitular: a.sinTitular, previo, vencido, entes: enteN, sitio: SITIO, hoy });
        try {
          await smtp.send({ from: `Despacho del Alcalde <${SMTP_USER}>`, to: a.para, ...(a.copia.length ? { cc: a.copia } : {}),
            subject: correo.asunto, content: correo.texto, html: correo.html });
          resultado.enviados++;
          resultado.avisos += correo.n;
          await db.from('notificaciones').insert({
            organismo: nombre, destinatario: (!a.sinTitular && titular?.nombre) || '', telefono: '', correo: a.para.join(', '), canal: 'correo',
            plantilla: 'Aviso de vencimiento de requerimientos', n_items: correo.n, mensaje: correo.texto, enviado_por: null
          });
        } catch (e) {
          // El correo no salió: se libera la reserva para intentarlo el siguiente día hábil
          await db.from('req_avisos').delete().in('id', (reservadas ?? []).map(x => x.id));
          resultado.errores.push(`${nombre}: ${(e as Error).message}`);
          console.error('Error enviando a', a.para.join(', '), '-', (e as Error).message);
        }
      }

      // 5. La copia al enlace de Control Interno: un solo correo con lo que vence en exactamente 2 días hábiles (reservado
      //    como 'copia_ci': nunca se repite) y, el día del resumen de cada 5 días (script 72), los vencidos sin respuesta
      //    (todos los que sigan abiertos, sin reserva) y los ya respondidos desde el resumen anterior.
      if (hayCopia) {
        const filasDe = (lista: typeof plan.copia, tipo: string): Fila[] => lista.map(r => ({
          requerimiento_id: r.id, tipo, fecha_limite: String(r.fecha_limite).slice(0, 10),
          dependencia_id: r.dependencia_id ?? null, correo: copiaCi, copia: ''
        }));
        const ids: number[] = [];
        let lista: typeof plan.copia = [];
        if (plan.copia.length) {
          const { data: reservadas, error: eRes } = await reservar(filasDe(plan.copia, 'copia_ci'));
          if (eRes) resultado.errores.push(`Copia a Control Interno: ${eRes.message}`);
          else {
            const ok = new Set((reservadas ?? []).map(x => x.requerimiento_id));
            lista = plan.copia.filter(r => ok.has(r.id));
            ids.push(...(reservadas ?? []).map(x => x.id));
          }
        }
        const vencidos = plan.copiaVencido, respondidosCi = plan.copiaRespondidos;
        if (lista.length || vencidos.length || respondidosCi.length) {
          const correo = armarCopiaCi({ requerimientos: lista, vencidos, respondidos: respondidosCi, dependencias: depN, entes: enteN, sitio: SITIO, hoy, aDependencias,
            resumen: esResumen, proximo: proximoTrasEnviar });
          try {
            await smtp.send({ from: `Despacho del Alcalde <${SMTP_USER}>`, to: copiaCi, subject: correo.asunto, content: correo.texto, html: correo.html });
            resultado.enviados++;
            resultado.copiaCi = lista.length;
            resultado.copiaCiVencidos = vencidos.length;
            resultado.copiaCiRespondidos = respondidosCi.length;
            resumenEnviado = esResumen && (vencidos.length > 0 || respondidosCi.length > 0);
            await db.from('notificaciones').insert({
              organismo: 'Control Interno', destinatario: '', telefono: '', correo: copiaCi, canal: 'correo',
              plantilla: resumenEnviado ? 'Resumen cada 5 días a Control Interno: vencidos y ya respondidos' : 'Copia a Control Interno: vencen en 2 días hábiles',
              n_items: correo.n, mensaje: correo.texto, enviado_por: null
            });
          } catch (e) {
            await db.from('req_avisos').delete().in('id', ids);
            if (respondidosCi.length) avanzarUltimo = false;
            resultado.errores.push(`Copia a Control Interno: ${(e as Error).message}`);
            console.error('Error enviando la copia a', copiaCi, '-', (e as Error).message);
          }
        }
      }
    } finally {
      await smtp.close();
    }
  }

  // 6. Monitoreo (supabase/17) y último envío en Configuración
  await evento(resultado.errores.length ? 'error' : 'info',
    resultado.errores.length
      ? `Aviso de requerimientos con ${resultado.errores.length} error(es)`
      : `Aviso de requerimientos: ${resultado.enviados} correo(s), ${resultado.avisos} aviso(s), ${resultado.copiaCi} por vencer, ${resultado.copiaCiVencidos} vencido(s) y ${resultado.copiaCiRespondidos} ya respondido(s) en la copia a Control Interno`,
    { errores: resultado.errores.slice(0, 10), error: resultado.errores[0] ?? null, sinCorreo: resultado.sinCorreo, sinDependencia: resultado.sinDependencia, hoy,
      aDependencias, columna68, columna72, diaResumen: esResumen, resumenEnviado, copiaCiRespondidos: resultado.copiaCiRespondidos, desdeRespondidos: desdeResp,
      auditoriaTruncada, avanzarUltimo },
    usuario);
  await db.from('config').update({
    ...(avanzarUltimo ? { avisos_req_ultimo: marcaUltimo } : {}),
    // Script 72: el resumen de cada 5 días cuenta desde hoy solo si salió con vencidos o respondidos
    ...(resumenEnviado ? { avisos_req_ultimo_resumen: hoy } : {}),
    avisos_req_ultimo_detalle: (aDependencias ? '' : 'Solo al enlace de Control Interno: ') +
      (resumenEnviado ? 'Resumen de cada 5 días enviado; ' : '') +
      `${resultado.enviados} correos, ${resultado.avisos} avisos, ${resultado.copiaCi} por vencer, ${resultado.copiaCiVencidos} vencidos y ${resultado.copiaCiRespondidos} ya respondidos en la copia a Control Interno; ${resultado.sinCorreo.length} dependencias sin titular con correo; ${resultado.errores.length} errores`
  }).eq('id', 1);
  return responder({ ok: true, hoy, ...resultado, a_dependencias: aDependencias, columna_68: columna68, columna_72: columna72,
    dia_resumen: esResumen, resumen_enviado: resumenEnviado, proximo_resumen: resumenEnviado ? proximoTrasEnviar : proximo, ...(plan.nota ? { nota: plan.nota } : {}) });
});
