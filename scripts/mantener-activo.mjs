// Consulta diaria para que el proyecto gratuito de Supabase no se pause por inactividad (pendiente 3 de la 2.6.1).
// Llama a la función de solo lectura public.hoy_colombia() (script 22) con la clave PUBLICABLE:
// no lee ni escribe datos, no necesita secretos y solo devuelve la fecha de hoy en Colombia.
// Uso: node scripts/mantener-activo.mjs   (lo ejecuta a diario .github/workflows/mantener-activo.yml)
//   - Sin variables de entorno: usa la dirección y la clave publicable de configuracion.json (producción).
//   - Con CE_URL y CE_CLAVE (las dos): usa esas, para mantener activo otro proyecto (p. ej. control-entes-prueba).
//     Se exige la misma regla: dirección https://<proyecto>.supabase.co y clave sb_publishable_...; la clave nunca se imprime.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RE_URL = /^https:\/\/[a-z0-9]+\.supabase\.co$/;
const RE_CLAVE = /^sb_publishable_[A-Za-z0-9_-]+$/;

/** Hace la consulta y devuelve la fecha (AAAA-MM-DD). Lanza un error si la respuesta no es la esperada. */
export async function consultarHoy(cfg, fetchFn = fetch) {
  if (!RE_URL.test(cfg.supabaseUrl || '')) throw new Error('La dirección de Supabase no es válida (debe ser https://<proyecto>.supabase.co)');
  if (!RE_CLAVE.test(cfg.supabaseAnonKey || '')) throw new Error('Solo se permite la clave publicable (sb_publishable_...)');
  const r = await fetchFn(cfg.supabaseUrl + '/rest/v1/rpc/hoy_colombia', {
    method: 'POST',
    headers: { apikey: cfg.supabaseAnonKey, 'Content-Type': 'application/json' },
    body: '{}'
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${texto.slice(0, 200)}`);
  let fecha;
  try {
    fecha = JSON.parse(texto);
  } catch {
    fecha = null;
  }
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha))
    throw new Error('Respuesta inesperada: ' + texto.slice(0, 200));
  return fecha;
}

/**
 * Decide qué proyecto consultar. Si CE_URL y CE_CLAVE están vacías o ausentes, usa configuracion.json (leerCfg).
 * Si solo una de las dos viene con valor, lanza un error (configuración a medias). No valida el contenido:
 * eso lo hace consultarHoy, que rechaza claves que no sean sb_publishable_.
 */
export function elegirConfiguracion(env, leerCfg) {
  const url = (env.CE_URL || '').trim();
  const clave = (env.CE_CLAVE || '').trim();
  if (!url && !clave) return { cfg: leerCfg(), origen: 'configuracion.json' };
  if (!url || !clave) throw new Error('CE_URL y CE_CLAVE deben venir las dos juntas (falta una)');
  return { cfg: { supabaseUrl: url, supabaseAnonKey: clave }, origen: 'variables CE_URL y CE_CLAVE' };
}

/** Ejecuta todo y devuelve el código de salida (0 bien, 1 falla). Nunca escribe la clave en la salida. */
export async function ejecutar(env, { leerCfg, fetchFn = fetch, log = console.log, error = console.error } = {}) {
  const clave = (env.CE_CLAVE || '').trim();
  const sinClave = (t) => (clave ? String(t).split(clave).join('***') : String(t));
  try {
    const { cfg, origen } = elegirConfiguracion(env, leerCfg);
    const fecha = await consultarHoy(cfg, fetchFn);
    log(`Supabase activo (${origen}). Fecha en Colombia según la base de datos:`, fecha);
    return 0;
  } catch (e) {
    error('La consulta diaria falló:', sinClave(e.message));
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const leerCfg = () => JSON.parse(fs.readFileSync(path.join(raiz, 'configuracion.json'), 'utf8'));
  process.exit(await ejecutar(process.env, { leerCfg }));
}
