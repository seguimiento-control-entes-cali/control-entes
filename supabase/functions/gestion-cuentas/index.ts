// =====================================================================
// Edge Function: gestion-cuentas
// Crea cuentas por invitación, cambia el correo cuando cambia el titular de una
// dependencia, reenvía el enlace de contraseña y activa o desactiva cuentas.
//
// Por qué una Edge Function: estas operaciones exigen la service_role key, que
// NUNCA puede ir en la app. Aquí vive en el servidor de Supabase (variable de
// entorno SUPABASE_SERVICE_ROLE_KEY, la pone Supabase automáticamente).
// Solo atiende a usuarios con rol 'admin' activo. Cada acción queda en
// public.cuentas_eventos (y en la cadena de auditoría).
//
// Seguridad (L-53, 7-dic-2026): el registro público de Auth se cerró el 7-dic-2026, pero una cuenta puede existir sin
// haber pasado por aquí (creada antes del cierre, o si el registro se volviera a abrir), con una contraseña que eligió
// quien la registró. Antes de activar o preparar una cuenta que no es
// de confianza se le pone una contraseña aleatoria y se envía el enlace al correo: ver ./reglas.js.
//
// Despliegue: ver docs/DESPLIEGUE.md, sección "Cuentas". Desde el panel (editor) se pega la versión unida que genera
// `node scripts/funcion-para-pegar.mjs gestion-cuentas` (incluye ./reglas.js).
//
// Nada se da por hecho (19-dic-2026): cada lectura y cada escritura se comprueba (supabase-js NO lanza el error: lo
// devuelve en { error }, y un update que no encuentra la fila no es un error). Si algo falla a mitad de camino, la
// cuenta queda del lado seguro (sin permisos o con el ingreso bloqueado) y el mensaje dice en qué estado quedó.
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';
import { ACCION_REGISTRO, BLOQUEO, MARCA_SEGURA, atributosAsegurar, cuentaDeConfianza, escaparLike, mensajeCuenta, mensajeNoActivada } from './reglas.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const DOMINIO = /^[a-z0-9._%+-]+@cali\.gov\.co$/;
const ROLES = ['admin', 'alcalde', 'control_interno', 'secretario', 'enlace'];
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });
const correoValido = (c: unknown) => {
  const v = String(c ?? '').replace(/\s/g, '').toLowerCase();
  return DOMINIO.test(v) ? v : '';
};
const nombreCompleto = (n: unknown) => String(n ?? '').trim().split(/\s+/).filter(w => w.length > 1).length >= 2;
const mismoTexto = (a: unknown, b: unknown) =>
  String(a ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === String(b ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
/* Identificador de cuenta en su única forma canónica, o ''. PostgreSQL y Auth también entienden el mismo uuid en mayúsculas o
   sin guiones: sin esto, un administrador podía saltarse las guardas de «su propia cuenta» escribiéndolo distinto. */
const idDe = (v: unknown) => {
  const id = String(v ?? '').trim().toLowerCase();
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ? id : '';
};
const claveAleatoria = () => crypto.randomUUID() + crypto.randomUUID();

/* Verificación en dos pasos (supabase/14): si la cuenta ya la activó, la sesión debe venir con el código (aal2).
   Sin esto, una contraseña robada bastaría para usar esta función, aunque la base de datos ya la exija. */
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

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return responder('ok');
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const SITIO = Deno.env.get('SITIO_URL') ?? ''; // dirección publicada de la app (para los enlaces del correo)
  const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. ¿Quién llama? Debe ser un administrador activo.
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: quien, error: eQuien } = await admin.auth.getUser(jwt);
  if (eQuien || !quien?.user) return responder({ error: 'Sesión no válida. Vuelve a ingresar.' }, 401);
  const { data: perfil, error: ePerfil } = await admin.from('profiles').select('rol, activo, email').eq('id', quien.user.id).maybeSingle();
  if (ePerfil) return responder({ error: 'No se pudo comprobar su permiso en la base de datos: ' + ePerfil.message + '. No se cambió nada.' }, 500);
  if (!perfil || perfil.rol !== 'admin' || !perfil.activo)
    return responder({ error: 'Solo el Super administrador puede gestionar cuentas.' }, 403);
  if (exigeCodigo(jwt))
    return responder({ error: 'Ingrese con su código de verificación en dos pasos para gestionar cuentas.' }, 403);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return responder({ error: 'Solicitud mal formada.' }, 400);
  }
  /* Anota la acción en cuentas_eventos. La tabla solo admite cinco nombres de acción (supabase/10_cuentas.sql); las demás
     se guardan con el nombre admitido que les corresponde y el real en detalle.operacion (ver ACCION_REGISTRO).
     Devuelve '' o un aviso para agregar al mensaje: lo que ya se hizo no se puede deshacer, pero se dice. */
  const registrar = async (accion: string, detalle: Record<string, unknown>): Promise<string> => {
    const admitida = (ACCION_REGISTRO as Record<string, string>)[accion];
    const { error } = await admin.from('cuentas_eventos').insert({
      accion: admitida ?? accion, actor: perfil.email, detalle: admitida ? { operacion: accion, ...detalle } : detalle
    });
    return error ? ` Atención: esta acción no quedó anotada en el registro de cuentas (${error.message}).` : '';
  };
  /* Una lectura que falló NO es «no existe»: se detiene antes de tocar la cuenta. */
  const leido = <T>(r: { data: T; error: { message: string } | null }, que: string): T => {
    if (r.error) throw new Error(`No se pudo leer ${que} en la base de datos: ${r.error.message}. No se cambió ninguna cuenta.`);
    return r.data;
  };
  /* Escribe el perfil y comprueba que la fila cambió. Devuelve '' o el motivo por el que no se guardó. */
  const guardarPerfil = async (id: string, cambios: Record<string, unknown>): Promise<string> => {
    const { data, error } = await admin.from('profiles').update(cambios).eq('id', id).select('id');
    if (error) return error.message || 'error sin detalle';
    return data?.length ? '' : 'la cuenta no tiene perfil';
  };

  // Dependencia por nombre: la crea si no existe (con el nombre oficial del histórico)
  const dependenciaId = async (nombre: unknown): Promise<number | null> => {
    const n = String(nombre ?? '').trim();
    if (!n) return null;
    const d = leido(await admin.from('dependencias').select('id').eq('nombre', n).maybeSingle(), 'la dependencia');
    if (d) return d.id;
    const { data: nueva, error } = await admin.from('dependencias').insert({ nombre: n, activo: true }).select('id').single();
    if (error) throw new Error('No se pudo crear la dependencia: ' + error.message);
    return nueva.id;
  };
  // Si la lectura falla y se tomara como «no existe», «invitar» volvería a invitar y activaría una cuenta del registro
  // público con la contraseña que eligió quien la registró (L-53).
  const usuarioPorCorreo = async (correo: string) =>
    leido(
      await admin.from('profiles').select('id, email, rol, dependencia_id, activo').ilike('email', escaparLike(correo)).maybeSingle(),
      'la cuenta de ese correo'
    );
  const enviarEnlaceClave = (correo: string) =>
    admin.auth.resetPasswordForEmail(correo, SITIO ? { redirectTo: SITIO } : undefined);
  /* Deja la cuenta de Auth lista para activarla (bloquear = false) o para dejarla preparada (bloquear = true). Si no es
     de confianza (no nació por invitación ni la creó o aseguró esta función), le pone una contraseña aleatoria: así deja
     de servir la que eligió quien la registró y el servidor de Auth cierra sus sesiones. También le quita la
     verificación en dos pasos que haya inscrito quien la registró: si no, el titular real no podría ingresar (se le
     pediría un código que solo tiene esa persona). Devuelve si la reinició, cuántos factores quitó y el correo con el que
     de verdad se ingresa (el de Auth: es al que hay que enviar el enlace). Con «esperado», si ese correo es otro se detiene
     sin tocar nada: profiles y Auth pueden diferir si un cambio de titular quedó a medias. */
  const asegurar = async (
    id: string,
    bloquear: boolean,
    esperado = ''
  ): Promise<{ error?: string; reiniciada: boolean; factores: number; correo: string }> => {
    const { data: u, error: eU } = await admin.auth.admin.getUserById(id);
    if (eU || !u?.user)
      return { error: 'No se pudo leer la cuenta en Supabase: ' + (eU?.message ?? 'no existe'), reiniciada: false, factores: 0, correo: '' };
    const correo = String(u.user.email ?? '').toLowerCase();
    if (esperado && correo !== esperado)
      return {
        error: `Esa cuenta ingresa con otro correo (${correo || 'sin correo'}): un cambio de titular pudo quedar a medias. Repita «Cambiar titular». No se cambió nada.`,
        reiniciada: false, factores: 0, correo
      };
    if (cuentaDeConfianza(u.user)) {
      const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: bloquear ? BLOQUEO : 'none' });
      return { error: error?.message, reiniciada: false, factores: 0, correo };
    }
    // getUserById trae los factores de la cuenta (el servidor de Auth carga el usuario con ellos)
    const factores = (u.user.factors ?? []) as { id: string }[];
    const atributos = atributosAsegurar(claveAleatoria(), bloquear);
    // Con factores por quitar, la marca de confianza y el desbloqueo van AL FINAL: si se pusieran primero y fallara el
    // borrado de un factor, el siguiente intento creería que la cuenta ya está asegurada y la activaría con ese factor.
    const { app_metadata, ban_duration, ...soloClave } = atributos;
    const { error } = await admin.auth.admin.updateUserById(id, factores.length ? soloClave : atributos);
    if (error) return { error: 'No se pudo asegurar la cuenta: ' + error.message, reiniciada: true, factores: 0, correo };
    const SIN_TERMINAR = '. No se completó la acción (la contraseña anterior de la cuenta ya no sirve): vuelva a intentarlo.';
    for (const f of factores) {
      const { error: eF } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id });
      if (eF)
        return { error: 'No se pudo quitar la verificación en dos pasos de la cuenta: ' + eF.message + SIN_TERMINAR, reiniciada: true, factores: 0, correo };
    }
    if (factores.length) {
      const { error: eM } = await admin.auth.admin.updateUserById(id, { app_metadata, ban_duration });
      if (eM) return { error: 'No se pudo terminar de asegurar la cuenta: ' + eM.message + SIN_TERMINAR, reiniciada: true, factores: 0, correo };
    }
    return { reiniciada: true, factores: factores.length, correo };
  };
  /* Correo de ingreso real frente al del perfil (distinto si un cambio de titular quedó a medias y se usa «Activar» en vez de
     repetirlo): el enlace va al real, el perfil se corrige y el mensaje lo dice. */
  const correoReal = (perfilEmail: string | null, correo: string) => {
    const distinto = !!correo && correo !== String(perfilEmail ?? '').toLowerCase();
    return {
      correo: correo || (perfilEmail ?? ''),
      cambios: distinto ? { email: correo } : {},
      nota: distinto ? ` Atención: esta cuenta ingresa con ${correo}, no con ${perfilEmail || 'el correo del perfil'}; se corrigió el perfil. Revise el nombre del titular.` : ''
    };
  };
  /* El ingreso ya se abrió en Auth (asegurar o invitación) pero el perfil no se guardó como activo. Se vuelve al lado
     seguro: si la cuenta estaba inactiva se bloquea otra vez (si ya estaba activa no se toca: sería sacar a alguien que
     trabaja) y, si se le reinició la contraseña, se le quita la marca de confianza para que el siguiente intento repita
     todo y envíe el enlace. Responde con el estado real en que quedó. */
  const noActivada = async (
    accion: string,
    id: string,
    motivo: string,
    { yaActiva, reiniciada, detalle }: { yaActiva: boolean; reiniciada: boolean; detalle: Record<string, unknown> }
  ) => {
    const volver = {
      ...(yaActiva ? {} : { ban_duration: BLOQUEO }),
      ...(reiniciada ? { app_metadata: { [MARCA_SEGURA]: false } } : {})
    };
    const eB = Object.keys(volver).length ? (await admin.auth.admin.updateUserById(id, volver)).error : null;
    const aviso = await registrar(accion, { ...detalle, incompleta: motivo, clave_reiniciada: reiniciada });
    return responder({ error: mensajeNoActivada({ motivo, yaActiva, reiniciada, errorVolver: eB?.message ?? '' }) + aviso }, 500);
  };

  try {
    switch (b.accion) {
      // ---- Crear (invitar) la cuenta de una dependencia o de un usuario general ----
      case 'invitar': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'El correo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo (nombres y apellidos).' }, 400);
        const rol = ROLES.includes(String(b.rol)) ? String(b.rol) : 'secretario';
        const depId = rol === 'secretario' || rol === 'enlace' ? await dependenciaId(b.dependencia) : null;
        if ((rol === 'secretario' || rol === 'enlace') && !depId) return responder({ error: 'Falta la dependencia.' }, 400);
        let existente = await usuarioPorCorreo(correo);
        // La cuenta ya existía (p. ej. creada por el registro público con este correo): NO se envía invitación (Auth la
        // rechaza si el correo ya está confirmado); se asegura antes de activarla y se envía el enlace de contraseña.
        let previa: { reiniciada: boolean; factores: number } | null = null;
        const yaActiva = !!existente?.activo;
        if (existente) {
          if (existente.id === quien.user.id)
            return responder({ error: 'Esa es su propia cuenta: use Mi cuenta y seguridad.' }, 400);
          const r = await asegurar(existente.id, false, correo);
          if (r.error) return responder({ error: r.error }, 400);
          previa = r;
        } else {
          const { data, error } = await admin.auth.admin.inviteUserByEmail(correo, {
            data: { nombre: String(b.nombre).trim() },
            ...(SITIO ? { redirectTo: SITIO } : {})
          });
          if (error) return responder({ error: 'Supabase no pudo enviar la invitación: ' + error.message }, 400);
          existente = { id: data.user.id } as never;
        }
        const eP = await guardarPerfil(existente!.id, { email: correo, nombre: String(b.nombre).trim(), rol, dependencia_id: depId, activo: true });
        if (eP)
          return await noActivada('invitar', existente!.id, eP, {
            yaActiva, reiniciada: !!previa?.reiniciada, detalle: { correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null, ya_existia: !!previa }
          });
        if (!previa) {
          const aviso = await registrar('invitar', { correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null });
          return responder({ ok: true, id: existente!.id, mensaje: `Invitación enviada a ${correo}.` + aviso });
        }
        const { error: eMail } = await enviarEnlaceClave(correo);
        const aviso = await registrar('invitar', {
          correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null, ya_existia: true, clave_reiniciada: previa.reiniciada, factores_quitados: previa.factores
        });
        return responder({
          ok: true,
          id: existente!.id,
          mensaje: mensajeCuenta({ accion: 'invitar', correo, reiniciada: previa.reiniciada, errorCorreo: eMail?.message ?? '', enlace: true }) + aviso
        });
      }

      // ---- Preparar la cuenta sin enviar correo: queda creada y bloqueada hasta que se active ----
      case 'preparar': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'El correo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo (nombres y apellidos).' }, 400);
        const rol = ROLES.includes(String(b.rol)) ? String(b.rol) : 'secretario';
        const depId = rol === 'secretario' || rol === 'enlace' ? await dependenciaId(b.dependencia) : null;
        if ((rol === 'secretario' || rol === 'enlace') && !depId) return responder({ error: 'Falta la dependencia.' }, 400);
        let existente = await usuarioPorCorreo(correo);
        if (existente && existente.activo) return responder({ error: 'Esa cuenta ya existe y está activa.' }, 409);
        let reiniciada = false;
        let factores = 0;
        if (existente) {
          // Ya existía e inactiva (p. ej. por el registro público): se asegura y queda bloqueada, como una preparada.
          const r = await asegurar(existente.id, true, correo);
          if (r.error) return responder({ error: r.error }, 400);
          reiniciada = r.reiniciada;
          factores = r.factores;
        } else {
          // Sin invitación: correo confirmado, contraseña aleatoria que nadie conoce, acceso bloqueado y la marca de
          // confianza (la creó esta función).
          const { data, error } = await admin.auth.admin.createUser({
            email: correo, email_confirm: true, password: claveAleatoria(),
            user_metadata: { nombre: String(b.nombre).trim() }, app_metadata: { [MARCA_SEGURA]: true }, ban_duration: BLOQUEO
          });
          if (error) return responder({ error: 'Supabase no pudo crear la cuenta: ' + error.message }, 400);
          existente = { id: data.user.id } as never;
        }
        const detalle = { correo, nombre: b.nombre, rol, dependencia: b.dependencia ?? null, clave_reiniciada: reiniciada, factores_quitados: factores };
        const eP = await guardarPerfil(existente!.id, { email: correo, nombre: String(b.nombre).trim(), rol, dependencia_id: depId, activo: false });
        if (eP) {
          // Ya está del lado seguro: bloqueada en Auth y sin activar. Solo faltan sus datos.
          const aviso = await registrar('preparar', { ...detalle, incompleta: eP });
          return responder(
            { error: `La cuenta de ${correo} quedó creada y con el ingreso bloqueado, pero no se guardaron su nombre, rol y dependencia (${eP}). Vuelva a prepararla.` + aviso },
            500
          );
        }
        const aviso = await registrar('preparar', detalle);
        return responder({ ok: true, id: existente!.id, mensaje: mensajeCuenta({ accion: 'preparar', correo, reiniciada }) + aviso });
      }

      // ---- Activar una cuenta preparada (o desactivada) y enviar el enlace para definir la contraseña ----
      case 'activar_invitar': {
        const id = idDe(b.id);
        if (!id) return responder({ error: 'Falta la cuenta a activar.' }, 400);
        // Si su cuenta no es «de confianza», se le reiniciaría la contraseña y se le quitaría el segundo factor
        if (id === quien.user.id) return responder({ error: 'Esa es su propia cuenta: use Mi cuenta y seguridad.' }, 400);
        const pf = leido(await admin.from('profiles').select('email, activo').eq('id', id).maybeSingle(), 'la cuenta');
        if (!pf) return responder({ error: 'La cuenta no existe.' }, 404);
        const r = await asegurar(id, false);
        if (r.error) return responder({ error: r.error }, 400);
        const { correo, cambios, nota } = correoReal(pf.email, r.correo);
        const eP = await guardarPerfil(id, { activo: true, ...cambios });
        if (eP) return await noActivada('activar_invitar', id, eP, { yaActiva: pf.activo, reiniciada: r.reiniciada, detalle: { id, correo } });
        const { error: eMail } = await enviarEnlaceClave(correo);
        const aviso = await registrar('activar_invitar', { id, correo, clave_reiniciada: r.reiniciada, factores_quitados: r.factores });
        return responder({
          ok: true,
          mensaje: mensajeCuenta({ accion: 'activar_invitar', correo, reiniciada: r.reiniciada, errorCorreo: eMail?.message ?? '', enlace: true }) + nota + aviso
        });
      }

      // ---- Cambio de titular: la cuenta de la dependencia pasa al nuevo correo ----
      case 'cambiar_correo': {
        const id = idDe(b.id);
        const nuevo = correoValido(b.correo);
        if (!id) return responder({ error: 'Falta la cuenta a modificar.' }, 400);
        // Cerraría su propia sesión, quitaría su segundo factor y dejaría su ingreso en manos de un correo que puede no llegar
        if (id === quien.user.id) return responder({ error: 'Esa es su propia cuenta: use Mi cuenta y seguridad.' }, 400);
        if (!nuevo) return responder({ error: 'El correo nuevo debe ser institucional @cali.gov.co.' }, 400);
        if (!nombreCompleto(b.nombre)) return responder({ error: 'Escribe el nombre completo del nuevo titular.' }, 400);
        const otro = await usuarioPorCorreo(nuevo);
        if (otro && otro.id !== id) return responder({ error: 'Ese correo ya pertenece a otra cuenta.' }, 409);
        const antes = leido(await admin.from('profiles').select('email, nombre, activo').eq('id', id).maybeSingle(), 'la cuenta');
        if (!antes) return responder({ error: 'La cuenta no existe.' }, 404);
        const { data: u, error: eU } = await admin.auth.admin.getUserById(id);
        if (eU || !u?.user) return responder({ error: 'No se pudo leer la cuenta en Supabase: ' + (eU?.message ?? 'no existe') + '. No se cambió nada.' }, 400);
        const nombre = String(b.nombre).trim();
        // La 3.0 también llama aquí al corregir solo el celular o el cargo: no hay titular nuevo y NO se toca la cuenta (ni su
        // contraseña ni su segundo factor; y una cuenta preparada o desactivada no se abre). La marca en false indica un
        // cambio que quedó a medias con estos mismos datos: ese sí se completa.
        const aMediasAntes = u.user.app_metadata?.[MARCA_SEGURA] === false;
        if (!aMediasAntes && mismoTexto(antes.email, nuevo) && mismoTexto(u.user.email, nuevo) && mismoTexto(antes.nombre, nombre))
          return responder({
            ok: true,
            mensaje:
              `La cuenta de ${nuevo} no cambió: es el mismo titular y conserva su contraseña.` +
              (antes.activo ? ' Si necesita un enlace, use "Reenviar enlace".' : ' Sigue sin activar.')
          });
        const factores = (u.user.factors ?? []) as { id: string }[];
        // 1. Correo nuevo confirmado y contraseña anterior invalidada (cierra sus sesiones): el titular saliente pierde el
        //    acceso. Sin la marca de confianza: si algo falla después, «Activar» volverá a asegurar la cuenta.
        const { error } = await admin.auth.admin.updateUserById(id, {
          email: nuevo, email_confirm: true, password: claveAleatoria(), app_metadata: { [MARCA_SEGURA]: false },
          // Auth combina user_metadata clave por clave: null borra el aviso de clave temporal que dejó el titular anterior
          user_metadata: { nombre, debe_cambiar_clave: null }
        });
        if (error) return responder({ error: 'No se pudo cambiar el correo: ' + error.message }, 400);
        const detalle = { id, de: antes.email, a: nuevo, titular_anterior: antes.nombre, titular_nuevo: b.nombre, factores_quitados: factores.length };
        // Desde aquí, todo fallo deja fuera al saliente y no envía el enlace al nuevo. Repetir la acción la completa.
        const aMedias = async (que: string, motivo: string) => {
          const aviso = await registrar('cambiar_correo', { ...detalle, factores_quitados: undefined, incompleta: `${que}: ${motivo}` });
          return responder(
            {
              error:
                `El cambio de titular quedó a medias: el correo de ingreso ya es ${nuevo} y el titular anterior ya no puede ingresar, pero no se pudo ` +
                `${que} (${motivo}) y no se envió el enlace al nuevo titular. Vuelva a hacer el cambio con los mismos datos.` + aviso
            },
            500
          );
        };
        // 2. El segundo factor del saliente: si quedara, al nuevo titular se le pediría un código que no tiene.
        for (const f of factores) {
          const { error: eF } = await admin.auth.admin.mfa.deleteFactor({ id: f.id, userId: id });
          if (eF) return await aMedias('quitar la verificación en dos pasos del anterior', eF.message);
        }
        // 3. El perfil, y AL FINAL la marca y el desbloqueo (una cuenta preparada o desactivada estaba bloqueada en Auth).
        const eP = await guardarPerfil(id, { email: nuevo, nombre, activo: true });
        if (eP) return await aMedias('guardar en la base de datos', eP);
        const { error: eB } = await admin.auth.admin.updateUserById(id, { app_metadata: { [MARCA_SEGURA]: true }, ban_duration: 'none' });
        if (eB) return await aMedias('habilitar el ingreso', eB.message);
        const { error: eMail } = await enviarEnlaceClave(nuevo);
        const aviso = await registrar('cambiar_correo', detalle);
        return responder({
          ok: true,
          mensaje: (eMail
            ? `Correo cambiado a ${nuevo}, pero no se pudo enviar el enlace de contraseña (${eMail.message}). Usa "Reenviar enlace".`
            : `La cuenta ahora es de ${nuevo}. Se envió el enlace para que defina su contraseña. El titular anterior ya no puede ingresar.`) + aviso
        });
      }

      // ---- Reenviar el enlace para definir o recuperar la contraseña ----
      case 'enlace_clave': {
        const correo = correoValido(b.correo);
        if (!correo) return responder({ error: 'Correo no válido.' }, 400);
        const { error } = await enviarEnlaceClave(correo);
        if (error) return responder({ error: 'No se pudo enviar el enlace: ' + error.message }, 400);
        const aviso = await registrar('enlace_clave', { correo });
        return responder({ ok: true, mensaje: `Enlace enviado a ${correo}.` + aviso });
      }

      // ---- Clave temporal (24-nov-2026): sin correo. Los filtros de seguridad del correo institucional gastan los
      //      enlaces de un solo uso; el Super administrador genera una clave temporal y se la entrega en persona.
      //      La cuenta queda marcada (debe_cambiar_clave) y la app obliga a cambiarla al ingresar. ----
      case 'clave_temporal': {
        const id = idDe(b.id);
        if (!id) return responder({ error: 'Cuenta no válida.' }, 400);
        if (id === quien.user.id)
          return responder({ error: 'Para su propia cuenta use Mi cuenta y seguridad → Cambiar mi contraseña.' }, 400);
        const dest = leido(await admin.from('profiles').select('email, activo').eq('id', id).maybeSingle(), 'la cuenta');
        if (!dest) return responder({ error: 'No existe esa cuenta.' }, 404);
        if (!dest.activo) return responder({ error: 'La cuenta está desactivada: actívela primero.' }, 400);
        // 14 caracteres sin letras ni números confundibles (sin 0/O, 1/l/I): «Cali» + 4 mayúsculas + 4 minúsculas + 2 números
        const elegir = (s: string, n: number) => {
          const r = crypto.getRandomValues(new Uint32Array(n));
          return Array.from(r, x => s[x % s.length]).join('');
        };
        const clave = 'Cali' + elegir('ABCDEFGHJKLMNPQRSTUVWXYZ', 4) + elegir('abcdefghjkmnpqrstuvwxyz', 4) + elegir('23456789', 2);
        const { data: u, error: eU } = await admin.auth.admin.getUserById(id);
        if (eU || !u?.user) return responder({ error: 'No se pudo leer la cuenta en Supabase: ' + (eU?.message ?? 'no existe') + '. No se cambió la contraseña.' }, 400);
        // Marcarla como segura taparía lo que faltó (p. ej. el segundo factor del titular anterior) y no podría ingresar
        if (u.user.app_metadata?.[MARCA_SEGURA] === false)
          return responder({ error: 'Una acción anterior sobre esta cuenta quedó a medias (p. ej. un cambio de titular). Repítala primero. No se cambió la contraseña.' }, 409);
        const meta = { ...(u.user.user_metadata ?? {}), debe_cambiar_clave: true };
        const { error } = await admin.auth.admin.updateUserById(id, {
          password: clave,
          email_confirm: true,
          user_metadata: meta,
          app_metadata: { [MARCA_SEGURA]: true } // la clave la generó el Super administrador: la anterior ya no sirve
        });
        if (error) return responder({ error: 'No se pudo poner la clave temporal: ' + error.message }, 400);
        // La clave NO se guarda en el registro: solo quién la generó y para quién
        const correo = u.user.email || dest.email; // el de ingreso
        const aviso = await registrar('clave_temporal', { id, correo });
        return responder({
          ok: true,
          clave,
          mensaje: `Clave temporal para ${correo}. Entréguela en persona o por teléfono; al ingresar se le pedirá cambiarla.` + aviso
        });
      }

      // ---- Activar o desactivar (desactivar también bloquea el inicio de sesión) ----
      case 'activar':
      case 'desactivar': {
        const id = idDe(b.id);
        if (id === quien.user.id) return responder({ error: 'No puedes desactivar tu propia cuenta.' }, 400);
        if (!id) return responder({ error: 'Falta la cuenta.' }, 400);
        if (b.accion === 'desactivar') {
          // Primero el bloqueo en Auth y después el perfil: si falla el primero no cambió nada; si falla el segundo, la
          // persona ya no puede volver a ingresar, la cuenta sigue viéndose activa en la app y se puede repetir. El
          // bloqueo no se deshace.
          const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: BLOQUEO });
          if (error) return responder({ error: 'No se pudo bloquear el ingreso en Supabase: ' + error.message }, 400);
          const eP = await guardarPerfil(id, { activo: false });
          if (eP) {
            const aviso = await registrar('desactivar', { id, incompleta: eP });
            return responder(
              {
                error:
                  `Quedó a medias: el ingreso nuevo ya está bloqueado, pero no se pudo guardar como inactiva en la base de datos (${eP}). ` +
                  'Si tiene una sesión abierta, puede seguir viendo datos hasta que venza. Vuelva a desactivarla.' + aviso
              },
              500
            );
          }
          const aviso = await registrar('desactivar', { id });
          return responder({ ok: true, mensaje: 'Cuenta desactivada: ya no puede ingresar.' + aviso });
        }
        const pf = leido(await admin.from('profiles').select('email, activo').eq('id', id).maybeSingle(), 'la cuenta');
        if (!pf) return responder({ error: 'La cuenta no existe.' }, 404);
        const r = await asegurar(id, false);
        if (r.error) return responder({ error: r.error }, 400);
        const { correo, cambios, nota } = correoReal(pf.email, r.correo);
        const eP = await guardarPerfil(id, { activo: true, ...cambios });
        if (eP) return await noActivada('activar', id, eP, { yaActiva: pf.activo, reiniciada: r.reiniciada, detalle: { id } });
        // Si se reinició la contraseña, el titular necesita el enlace para definir la suya
        let eMail: { message: string } | null = null;
        if (r.reiniciada) eMail = correo ? (await enviarEnlaceClave(correo)).error : { message: 'la cuenta no tiene correo' };
        const aviso = await registrar('activar', { id, clave_reiniciada: r.reiniciada, factores_quitados: r.factores });
        return responder({
          ok: true,
          mensaje: mensajeCuenta({ accion: 'activar', correo, reiniciada: r.reiniciada, errorCorreo: eMail?.message ?? '', enlace: r.reiniciada }) + nota + aviso
        });
      }

      default:
        return responder({ error: 'Acción desconocida.' }, 400);
    }
  } catch (e) {
    return responder({ error: (e as Error).message }, 500);
  }
});
