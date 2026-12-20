// H-9 (guía de conexión): antes de publicar la 3.0 con `backendUrl` en configuracion.json, comprueba que esa dirección sirve.
// Sin `backendUrl` (hoy) no hace nada y la publicación sigue igual. Lo usan scripts/publicar-pages.mjs, antes de lanzar la
// tarea, y .github/workflows/publicar.yml, antes de construir /v3/. También a mano:
//   node scripts/comprobar-backend.mjs
// Solo lectura, sin sesión ni claves. Revisa:
//   1. que la dirección esté bien escrita: la 3.0 ignora una mal escrita y seguiría con Supabase sin que nadie lo note;
//      Además debe estar en la lista cerrada frontend/backends-autorizados.json (H-15): a esa dirección viaja la sesión de
//      cada usuario, y en Render el nombre que uno espera puede ser de otra persona;
//   2. que el servidor responda en GET /salud;
//   3. que el sitio publicado tenga permiso (CORS) para leerlo y otro sitio no;
//   4. que el interruptor responda con la forma que entiende la 3.0. Muestra qué grupos están encendidos.
// Que la base no responda (/salud/lista) solo se avisa: la 3.0 vuelve sola a Supabase y podría ser pasajero.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Origen del sitio publicado: el que envía el navegador (sin la carpeta /control-entes/). */
export const ORIGEN_SITIO = 'https://seguimiento-control-entes-cali.github.io';
const ORIGEN_AJENO = 'https://otro-sitio.example';
// La parte https de BACKEND_URL_VALIDA (frontend/src/config/entorno.ts); lo publicado nunca usa http
export const DIRECCION_VALIDA = /^https:\/\/[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?(?:\/[A-Za-z0-9._~-]+)*$/i;
const GRUPOS = ['lectura', 'requerimientos', 'planes', 'sistema_cuentas'];
const MODOS = ['completo', 'solo_lectura'];
const ESPERA_MS = 60_000;

export class FallaBackend extends Error {}

/** La dirección lista para usar, vacía si no hay, o error si está mal escrita (nunca se ignora). */
export function leerDireccion(configuracion) {
  const valor = configuracion?.backendUrl;
  if (valor === undefined || valor === null || valor === '') return '';
  const direccion = typeof valor === 'string' ? valor.trim().replace(/\/+$/, '') : '';
  if (!DIRECCION_VALIDA.test(direccion) || !direccion.slice(8).split(/[:/]/)[0].includes('.'))
    throw new FallaBackend('configuracion.json: backendUrl está mal escrita (debe ser https://servidor, sin espacios, claves ni parámetros)');
  return direccion;
}

/** Servidores propios que la 3.0 publicada puede usar. */
export const leerAutorizados = () => JSON.parse(fs.readFileSync(path.join(RAIZ, 'frontend', 'backends-autorizados.json'), 'utf8')).produccion;

async function pedir(fetchFn, url, opciones = {}) {
  try {
    return await fetchFn(url, { ...opciones, redirect: 'manual', signal: AbortSignal.timeout(ESPERA_MS) });
  } catch (e) {
    throw new FallaBackend(`${url} no respondió (${e.message})`);
  }
}

async function json(respuesta, url) {
  if (respuesta.status !== 200) throw new FallaBackend(`${url} respondió ${respuesta.status}`);
  try {
    return await respuesta.json();
  } catch {
    throw new FallaBackend(`${url} no respondió lo que responde el backend`);
  }
}

/** Comprueba el servidor. Devuelve { grupos, avisos } o lanza FallaBackend con el motivo. */
export async function comprobarServidor(direccion, { fetchFn = fetch, intentos = 3, esperar = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const salud = `${direccion}/salud`;
  for (let i = 1; ; i++) {
    try {
      if ((await json(await pedir(fetchFn, salud), salud))?.estado !== 'ok') throw new FallaBackend(`${salud} no dice «ok»`);
      break;
    } catch (e) {
      if (i >= intentos) throw e;
      await esperar(20_000); // puede estar desplegando
    }
  }

  const interruptor = `${direccion}/api/v1/interruptor`;
  const respuesta = await pedir(fetchFn, interruptor, { headers: { origin: ORIGEN_SITIO } });
  const estado = await json(respuesta, interruptor);
  const permiso = r => r.headers.get('access-control-allow-origin');
  const falta = `CE_ORIGENES_PERMITIDOS del servidor debe tener ${ORIGEN_SITIO}`;
  if (permiso(respuesta) !== ORIGEN_SITIO) throw new FallaBackend(`El servidor no le da permiso (CORS) al sitio publicado: ${falta}`);
  const previa = await pedir(fetchFn, `${direccion}/api/v1/identidad/yo`, {
    method: 'OPTIONS',
    headers: {
      origin: ORIGEN_SITIO,
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'authorization, content-type, if-none-match'
    }
  });
  if (previa.status !== 200 || permiso(previa) !== ORIGEN_SITIO)
    throw new FallaBackend(`El servidor no acepta peticiones con sesión desde el sitio publicado (CORS): ${falta}`);
  const ajeno = permiso(await pedir(fetchFn, interruptor, { headers: { origin: ORIGEN_AJENO } }));
  if (ajeno === '*' || ajeno === ORIGEN_AJENO) throw new FallaBackend('El servidor le da permiso (CORS) a cualquier sitio: revisar CE_ORIGENES_PERMITIDOS');

  const grupos = estado?.grupos;
  if (!grupos || typeof grupos !== 'object' || Array.isArray(grupos) || Object.entries(grupos).some(([g, m]) => !GRUPOS.includes(g) || !MODOS.includes(m)))
    throw new FallaBackend(`${interruptor} no tiene la forma que entiende la 3.0`);

  const avisos = [];
  try {
    const lista = `${direccion}/salud/lista`;
    const l = await json(await pedir(fetchFn, lista), lista);
    if (l?.estado !== 'lista' || l?.base !== 'ok') avisos.push('el servidor no tiene base configurada (/salud/lista)');
  } catch (e) {
    avisos.push(`la base del servidor no está lista (${e.message})`);
  }
  return { grupos, avisos };
}

/** Todo junto: null si no hay backendUrl; si la hay, el resultado, o un error que detiene la publicación. */
export async function comprobarConfiguracion(configuracion, { autorizados = leerAutorizados(), ...opciones } = {}) {
  const direccion = leerDireccion(configuracion);
  if (!direccion) return null;
  if (!autorizados.includes(direccion.toLowerCase()))
    throw new FallaBackend(
      `configuracion.json: ${direccion} no está en frontend/backends-autorizados.json. Agréguela solo si es la que muestra el panel del servicio propio`
    );
  return { direccion, ...(await comprobarServidor(direccion, opciones)) };
}

/** Texto para mostrar. */
export function resumen(r) {
  if (!r) return 'Sin backendUrl en configuracion.json: la 3.0 va directo a Supabase, como siempre.';
  const encendidos = Object.entries(r.grupos).map(([g, m]) => `${g} (${m})`);
  return [
    `Backend ${r.direccion}: responde y le da permiso al sitio publicado. Grupos encendidos: ${encendidos.join(', ') || 'ninguno'}.`,
    ...r.avisos.map(a => `AVISO: ${a}.`)
  ].join('\n');
}

export const leerConfiguracion = () => JSON.parse(fs.readFileSync(path.join(RAIZ, 'configuracion.json'), 'utf8'));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(resumen(await comprobarConfiguracion(leerConfiguracion())));
  } catch (e) {
    console.error(`No se publica: ${e.message}`);
    process.exit(1);
  }
}
