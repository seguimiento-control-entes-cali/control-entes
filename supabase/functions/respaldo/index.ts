// =====================================================================
// Edge Function: respaldo
// Copia de seguridad de todas las tablas de la app en un archivo .json.gz dentro del
// bucket privado "respaldos" (supabase/17). Conserva las 14 copias más recientes (dos semanas de copias diarias; decisión de Erika, 5-dic-2026, AD-6).
//
// Quién la llama:
//   * La tarea programada de la base de datos (pg_cron), todos los días a las 11:00 p. m. (script 38), con el
//     encabezado x-cron-clave igual al secreto RESUMEN_CLAVE.
//   * El Super administrador desde la app ("Crear copia ahora"), con su sesión y su código de
//     verificación en dos pasos.
// Cada ejecución queda en public.eventos_sistema y en config.respaldo_ultimo.
// Restaurar: scripts/restaurar-respaldo.mjs (ver docs/RESPALDOS.md).
//
// Formato 3 (supabase/23): cada tabla se guarda como el texto JSON que genera PostgreSQL (respaldo_lote), sin
// pasar por números de JavaScript, para conservar exactos los decimales (100.00 no se vuelve 100) y, con ellos,
// las huellas de la auditoría. Si el script 23 no se ha ejecutado, la copia se hace en el formato 2 y queda un aviso.
//
// Cifrado (cifrado.js): si existe el secreto RESPALDO_CLAVE (frase de 20 caracteres o más), el .json.gz se guarda
// cifrado con AES-256-GCM (clave derivada por PBKDF2-SHA-256, 200.000 iteraciones). El nombre del archivo no cambia;
// el contenido empieza por la marca CEAES1. Sin el secreto (o con una frase corta) la copia se guarda como antes, sin
// cifrar, y queda un aviso en eventos_sistema. Descifrar: RESPALDO_CLAVE=<frase> node scripts/restaurar-respaldo.mjs ….
// =====================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';
import { cifrar, problemaFrase } from './cifrado.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-clave',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* Tablas en orden de restauración (primero las que otras referencian) y la columna para paginar */
const TABLAS: [string, string][] = [
  ['config', 'id'], ['entes', 'id'], ['dependencias', 'id'], ['profiles', 'id'], ['directorio', 'id'],
  ['requerimientos', 'id'], ['alertas_log', 'id'], ['notificaciones', 'id'], ['informes', 'id'], ['accesos', 'id'],
  ['historico_requerimientos', 'id'], ['historico_cargas', 'id'], ['tema_manual', 'row_key'], ['cruce_revision', 'clave'],
  ['cuentas_eventos', 'id'], ['pm_planes', 'id'], ['pm_hallazgos', 'id'], ['pm_acciones', 'id'], ['pm_avances', 'id'],
  // scripts 18 y 20: traslados, prórrogas, archivo documental e informes semestrales
  ['pm_traslados', 'id'], ['pm_prorrogas', 'id'], ['archivo_documentos', 'id'], ['pm_informes_avance', 'id'],
  // script 24: avisos diarios de planes ya enviados
  ['pm_avisos', 'id'],
  // script 53: registro de descargas (entra a la copia con el script 56, AD-43)
  ['descargas', 'id'],
  // script 60: motivos de eliminación de planes, hallazgos y acciones (entra a la copia con el mismo script 60)
  ['pm_motivos', 'id'],
  // script 66: avisos de vencimiento de requerimientos ya enviados (entra a la copia con el mismo script 66)
  ['req_avisos', 'id'],
  // script 71: solicitudes de «Conectar con ORFEO» (entra a la copia con el mismo script 71)
  ['orfeo_solicitudes', 'id'],
  ['eventos_sistema', 'id'], ['audit_log', 'id'], ['pm_restauraciones', 'audit_id']
];
/* Script que amplía respaldo_lote con cada tabla nueva de la copia (para el aviso si la función va antes que el script) */
const SCRIPT_DE: Record<string, string> = {
  descargas: 'supabase/56_copia_incluye_descargas.sql',
  pm_motivos: 'supabase/60_motivo_cierre_y_eliminacion.sql',
  req_avisos: 'supabase/66_avisos_requerimientos.sql',
  orfeo_solicitudes: 'supabase/71_conectar_con_orfeo.sql'
};
const CONSERVAR = 14; // cuenta TODAS las copias del depósito (también las manuales); ver docs/RESPALDOS.md
const LOTE = 1000;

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
const sello = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 16).replace('T', '_').replace(':', '');

async function gzip(texto: string): Promise<Uint8Array> {
  const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(flujo).arrayBuffer());
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return responder('ok');
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405);

  const URL = Deno.env.get('SUPABASE_URL')!;
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const CLAVE = Deno.env.get('RESUMEN_CLAVE') ?? '';
  const FRASE = Deno.env.get('RESPALDO_CLAVE') ?? '';
  const db = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const evento = (nivel: string, mensaje: string, detalle: Record<string, unknown>, usuario: string) =>
    db.from('eventos_sistema').insert({ origen: 'respaldo', nivel, mensaje, detalle, usuario });

  // 1. ¿Quién llama?
  let usuario = 'tarea programada';
  const claveCron = req.headers.get('x-cron-clave') ?? '';
  if (!(CLAVE && claveCron && claveCron === CLAVE)) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: quien } = await db.auth.getUser(jwt);
    if (!quien?.user) return responder({ error: 'Sesión no válida. Vuelve a ingresar.' }, 401);
    const { data: perfil } = await db.from('profiles').select('rol, activo, email').eq('id', quien.user.id).maybeSingle();
    if (!perfil || perfil.rol !== 'admin' || !perfil.activo)
      return responder({ error: 'Solo el Super administrador puede crear copias de seguridad.' }, 403);
    if (exigeCodigo(jwt))
      return responder({ error: 'Ingrese con su código de verificación en dos pasos.' }, 403);
    usuario = String(perfil.email || quien.user.email || '');
  }

  try {
    // 2. Leer todas las tablas por lotes. Formato 3 si existe respaldo_lote (supabase/23); si no, formato 2.
    const prueba = await db.rpc('respaldo_lote', { p_tabla: 'config', p_orden: 'id', p_desde: 0, p_cantidad: 1 });
    const version = prueba.error ? 2 : 3;
    if (prueba.error && !/Could not find the function|does not exist|schema cache/i.test(prueba.error.message))
      throw new Error('respaldo_lote: ' + prueba.error.message);
    const tablas: Record<string, unknown[]> = {}; // formato 2 y, en el 3, solo para el inventario de archivos
    const tablasTexto: Record<string, string> = {}; // formato 3: texto JSON de PostgreSQL, sin tocar
    const conteo: Record<string, number> = {};
    const omitidas: string[] = []; // tablas que respaldo_lote de esta base todavía no admite (falta ejecutar un script)
    for (const [t, orden] of TABLAS) {
      const filas: unknown[] = [];
      const partes: string[] = [];
      let existe = true;
      for (let desde = 0; ; desde += LOTE) {
        if (version === 3) {
          const { data, error } = await db.rpc('respaldo_lote', { p_tabla: t, p_orden: orden, p_desde: desde, p_cantidad: LOTE });
          // Función desplegada antes que el script que amplía respaldo_lote: no se pierde la copia diaria por una tabla
          if (error && /no hace parte de la copia/.test(error.message)) { existe = false; omitidas.push(t); break; }
          if (error) throw new Error(`Tabla ${t}: ${error.message}`);
          if (data === null) { existe = false; break; } // la tabla aún no existe (script pendiente)
          const lote = JSON.parse(data as string) as unknown[]; // solo para contar y para el inventario
          if (lote.length) partes.push((data as string).trim().slice(1, -1));
          filas.push(...lote);
          if (lote.length < LOTE) break;
        } else {
          const { data, error } = await db.from(t).select('*').order(orden, { ascending: true }).range(desde, desde + LOTE - 1);
          if (error) {
            // Una tabla que aún no existe (script pendiente) no impide el resto de la copia
            if (/does not exist|schema cache|Could not find/i.test(error.message)) { existe = false; break; }
            throw new Error(`Tabla ${t}: ${error.message}`);
          }
          filas.push(...(data ?? []));
          if (!data || data.length < LOTE) break;
        }
      }
      if (version === 2 || existe) tablas[t] = filas;
      if (version === 3 && existe) tablasTexto[t] = '[' + partes.join(',') + ']';
      conteo[t] = filas.length;
    }
    // Inventario de archivos con su huella SHA-256 registrada: permite comprobar un respaldo de archivos (ZIP
    // descargado desde Configuración) y restaurarlos con scripts/restaurar-archivos.mjs
    const inventario: { deposito: string; path: string; sha256: string }[] = [];
    for (const r of (tablas['requerimientos'] ?? []) as Record<string, string>[])
      if (r.soporte_path) inventario.push({ deposito: 'soportes', path: r.soporte_path, sha256: r.soporte_hash ?? '' });
    for (const v of (tablas['pm_avances'] ?? []) as Record<string, string>[])
      if (v.soporte_path) inventario.push({ deposito: 'soportes', path: v.soporte_path, sha256: v.soporte_hash ?? '' });
    for (const d of (tablas['archivo_documentos'] ?? []) as Record<string, string>[])
      inventario.push({ deposito: 'archivo', path: d.path, sha256: d.sha256 });

    // 3. Archivo comprimido. En el formato 3 cada tabla va como texto (tablas_texto) para que nada la reinterprete.
    const copia = {
      formato: 'control-entes-respaldo', version, creado: new Date().toISOString(), creado_por: usuario,
      orden_restauracion: TABLAS.map(([t]) => t), conteo,
      ...(version === 3 ? { tablas_texto: tablasTexto } : { tablas }), archivos: inventario
    };
    if (version === 2)
      await evento('aviso', 'Copia en formato 2: falta ejecutar supabase/23_respaldo_texto.sql', { motivo: prueba.error?.message ?? '' }, usuario);
    if (omitidas.length)
      await evento('aviso', `Copia SIN ${omitidas.join(', ')}: falta ejecutar ${[...new Set(omitidas.map(t => SCRIPT_DE[t] ?? 'el script que la agrega'))].join(' y ')}`, { omitidas }, usuario);
    const comprimido = await gzip(JSON.stringify(copia));
    const sinCifrar = problemaFrase(FRASE);
    const bytes = sinCifrar ? comprimido : await cifrar(comprimido, FRASE);
    // Sin el secreto, la copia sale exactamente como antes (sin aviso diario en Configuración). Con un secreto que no
    // sirve (frase corta) se guarda sin cifrar y queda un aviso: es un error de configuración que hay que ver.
    if (sinCifrar && FRASE !== '')
      await evento('aviso', 'Copia guardada SIN cifrar: ' + sinCifrar, { secreto: 'RESPALDO_CLAVE' }, usuario);
    const nombre = `respaldo_${sello()}.json.gz`;
    // Cifrada o no, se sube como application/gzip: el depósito solo admite application/gzip y application/json
    // (supabase/17_respaldos_y_monitoreo.sql:18); la copia cifrada se reconoce por su marca CEAES1, no por el tipo.
    const { error: eSubir } = await db.storage.from('respaldos').upload(nombre, bytes, { contentType: 'application/gzip', upsert: true });
    if (eSubir) throw new Error('No se pudo guardar el archivo: ' + eSubir.message);

    // 4. Conservar solo las más recientes
    const { data: lista } = await db.storage.from('respaldos').list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
    const viejos = (lista ?? []).filter(f => /^respaldo_.*\.json\.gz$/.test(f.name)).slice(CONSERVAR).map(f => f.name);
    if (viejos.length) await db.storage.from('respaldos').remove(viejos);

    const total = Object.values(conteo).reduce((a, b) => a + b, 0);
    const detalle = `${nombre}: ${total} registros en ${Object.keys(conteo).length} tablas, ${(bytes.length / 1024).toFixed(0)} KB${sinCifrar ? '' : ', cifrada'}`;
    await db.from('config').update({ respaldo_ultimo: new Date().toISOString(), respaldo_ultimo_detalle: detalle }).eq('id', 1);
    await evento('info', 'Copia de seguridad creada', { archivo: nombre, formato: version, cifrada: !sinCifrar, conteo, kb: Math.round(bytes.length / 1024) }, usuario);
    return responder({ ok: true, archivo: nombre, formato: version, cifrada: !sinCifrar, registros: total, conteo, kb: Math.round(bytes.length / 1024), borrados: viejos.length });
  } catch (e) {
    const msg = (e as Error).message;
    console.error('Error en la copia de seguridad:', msg);
    await evento('error', 'Falló la copia de seguridad', { error: msg }, usuario);
    return responder({ error: msg }, 500);
  }
});
