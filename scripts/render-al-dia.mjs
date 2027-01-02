// AD-62 / L-63 / H-8: comprueba a diario que cada servidor de Render de la lista corre el último backend de `main` que
// pasó TODAS las comprobaciones de GitHub. Lo ejecuta .github/workflows/render-al-dia.yml; también a mano:
//   node scripts/render-al-dia.mjs
// Solo lectura: GET /salud y /salud/lista de cada servidor (públicos) y la API de GitHub (con GITHUB_TOKEN si existe; el repositorio es
// público). No usa secretos de Render ni toca su panel.
//
// Pasos:
//   1. Lee el commit que corre Render en GET /salud (campo «commit», AD-62). Si no responde o dice «desconocido», falla.
//   2. Busca el commit más reciente de main que cambió backend/ y cuyas ejecuciones de Actions por «push» terminaron
//      TODAS en success, skipped o neutral (las mismas conclusiones que Render da por buenas en «After CI Checks Pass»,
//      https://render.com/docs/deploys#integrating-with-ci). Render solo despliega si cambia backend/ porque su Root
//      Directory es backend (https://render.com/docs/monorepo-support).
//   3. Compara: bien si Render es ese commit o uno posterior sin comprobaciones en rojo (compare = identical o ahead;
//      si es posterior y tiene alguna ejecución por push en falla, falla: Render desplegó algo que no pasó). Si Render está atrás y ese
//      commit lleva más de 3 horas en verde, falla con un mensaje claro; si lleva menos, solo avisa (puede estar
//      desplegando).
//
//   4. Revisa en GET /salud/lista que la base responda: /salud no la mira y Render mostraría «vivo» con la base caída.
// Se revisan todos los servidores aunque uno falle; si alguno falla, termina en rojo.
//
// Variables (todas opcionales): CE_RENDER_URLS (lista COMPLETA de servidores, separados por comas; por defecto, SERVICIOS), GITHUB_REPOSITORY, GITHUB_TOKEN,
// CE_RENDER_HORAS_MAX (por defecto 3).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Al crear el servicio de la base real se agrega aquí su dirección (o en la variable CE_RENDER_URLS de GitHub)
export const SERVICIOS = ['https://control-entes-backend-prueba.onrender.com'];
export const REPO = 'seguimiento-control-entes-cali/control-entes';
export const CONCLUSIONES_BUENAS = new Set(['success', 'skipped', 'neutral']);
const RE_SHA = /^[0-9a-f]{7,40}$/;
const RE_URL = /^https:\/\/[a-z0-9.-]+$/;
// Un servicio gratuito dormido tarda cerca de un minuto en despertar (https://render.com/docs/free)
const ESPERA_MS = 90_000;
const RE_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Error que se muestra tal cual a la persona (en español). */
export class FallaRender extends Error {}

/** Pide una dirección y devuelve el JSON. Lanza FallaRender con el texto dado si falla. */
async function pedirJson(fetchFn, url, opciones, queFalla) {
  let r;
  try {
    r = await fetchFn(url, { ...opciones, signal: AbortSignal.timeout(ESPERA_MS) });
  } catch (e) {
    throw new FallaRender(`${queFalla}: no respondió (${e.message})`);
  }
  const texto = await r.text();
  if (!r.ok) throw new FallaRender(`${queFalla}: respondió ${r.status} ${texto.slice(0, 200)}`);
  try {
    return JSON.parse(texto);
  } catch {
    throw new FallaRender(`${queFalla}: la respuesta no es JSON (${texto.slice(0, 120)})`);
  }
}

/** Paso 1: commit que corre Render, leído de GET /salud. Hasta `intentos` intentos con espera entre ellos. */
export async function commitDeRender(urlBase, { fetchFn = fetch, intentos = 3, esperar = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  if (!RE_URL.test(urlBase)) throw new FallaRender(`Dirección de Render no válida: ${urlBase}`);
  let ultimo;
  for (let i = 1; i <= intentos; i++) {
    try {
      const salud = await pedirJson(fetchFn, `${urlBase}/salud`, { headers: { accept: 'application/json' } }, 'Render (GET /salud)');
      const commit = String(salud.commit ?? '').toLowerCase();
      if (salud.estado !== 'ok') throw new FallaRender(`Render (GET /salud) no dice «ok»: ${JSON.stringify(salud).slice(0, 200)}`);
      if (!salud.commit || commit === 'desconocido')
        throw new FallaRender(
          'Render responde, pero /salud no dice qué commit corre («desconocido» o sin el campo «commit»). ' +
            'Es lo esperado hasta que Render despliegue por primera vez una versión con AD-62: hacer «Deploy latest commit» ' +
            '(repositorio privado control-entes-documentos, docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md).'
        );
      if (!RE_SHA.test(commit)) throw new FallaRender(`Render (GET /salud) trae un commit con formato raro: ${commit.slice(0, 60)}`);
      return commit;
    } catch (e) {
      ultimo = e;
      // Solo se reintenta si no respondió o respondió con error; un «desconocido» no cambia con reintentos.
      if (!/no respondió|respondió \d/.test(e.message) || i === intentos) break;
      await esperar(30_000);
    }
  }
  throw ultimo;
}

/** Paso 4: la base responde (GET /salud/lista). Lanza FallaRender si no. */
export async function revisarBase(urlBase, { fetchFn = fetch, intentos = 3, esperar = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  for (let i = 1; ; i++) {
    try {
      const lista = await pedirJson(fetchFn, `${urlBase}/salud/lista`, { headers: { accept: 'application/json' } }, 'Base del servidor (GET /salud/lista)');
      if (lista?.estado !== 'lista' || lista?.base !== 'ok')
        throw new FallaRender(`Base del servidor (GET /salud/lista): no está lista (${JSON.stringify(lista).slice(0, 120)}); revisar CE_BD_URL en Render`);
      return;
    } catch (e) {
      if (!/no respondió|respondió \d/.test(e.message) || i >= intentos) throw e;
      await esperar(30_000);
    }
  }
}

/** Servidores por revisar: los de CE_RENDER_URLS o, si está vacía, SERVICIOS. Sin repetir. */
export function leerServicios(env) {
  const texto = (env.CE_RENDER_URLS || '').trim();
  const lista = texto ? texto.split(',').map(u => u.trim().replace(/\/+$/, '')).filter(Boolean) : SERVICIOS;
  for (const u of lista) if (!RE_URL.test(u)) throw new FallaRender(`Dirección de Render no válida: ${u}`);
  if (!lista.length) throw new FallaRender('CE_RENDER_URLS no trae ninguna dirección');
  return [...new Set(lista)];
}

/** Cliente mínimo de la API de GitHub (solo GET). */
export function clienteGitHub({ repo = REPO, token = '', fetchFn = fetch } = {}) {
  if (!RE_REPO.test(repo)) throw new FallaRender(`Repositorio no válido: ${repo}`);
  const cabeceras = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'control-entes-render-al-dia' };
  if (token) cabeceras.authorization = `Bearer ${token}`;
  return ruta => pedirJson(fetchFn, `https://api.github.com/repos/${repo}/${ruta}`, { headers: cabeceras }, `GitHub (${ruta.split('?')[0]})`);
}

/**
 * Paso 2: commit más reciente de main que cambió backend/ con TODAS sus ejecuciones de Actions por push terminadas en
 * success/skipped/neutral. Un commit sin ejecuciones o con alguna en curso no cuenta (Render tampoco desplegaría).
 * Devuelve { sha, verdeDesde } (verdeDesde = la hora en que terminó la última ejecución) o null si no hay ninguno.
 */
export async function ultimoBackendEnVerde(gh, { revisar = 10 } = {}) {
  const commits = await gh(`commits?sha=main&path=backend&per_page=${revisar}`);
  if (!Array.isArray(commits)) throw new FallaRender('GitHub (commits): respuesta inesperada');
  for (const c of commits) {
    const runs = await gh(`actions/runs?head_sha=${c.sha}&event=push&per_page=100`);
    const lista = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : [];
    if (!lista.length) continue;
    const todasBien = lista.every(r => r.status === 'completed' && CONCLUSIONES_BUENAS.has(r.conclusion));
    if (!todasBien) continue;
    const verdeDesde = new Date(Math.max(...lista.map(r => Date.parse(r.updated_at) || 0)));
    return { sha: c.sha, verdeDesde };
  }
  return null;
}

/** Paso 3: decide. Devuelve { codigo, mensaje, nivel } (codigo 0 = bien, 1 = falla). */
export async function comprobar({ gh, commitRender, objetivo, ahora = new Date(), horasMax = 3 }) {
  if (!objetivo)
    return { codigo: 0, nivel: 'aviso', mensaje: `No hay en main un commit del backend con todas las comprobaciones en verde entre los últimos revisados; Render corre ${commitRender}. Nada que comparar.` };
  const cmp = await gh(`compare/${objetivo.sha}...${commitRender}`);
  const estado = cmp?.status;
  const corto = s => s.slice(0, 7);
  if (estado === 'ahead') {
    // Validación PR #212: «adelante» solo es bueno si lo que corre Render no tiene comprobaciones en rojo. Si Render corre
    // un commit más nuevo con alguna ejecución por push terminada en falla, desplegó algo que NO pasó las pruebas (p. ej.
    // Auto-Deploy quedó en «On Commit»): eso es justo lo que AD-62 quiere evitar.
    const runs = await gh(`actions/runs?head_sha=${commitRender}&event=push&per_page=100`);
    const lista = Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : [];
    const rojas = lista.filter(r => r.status === 'completed' && !CONCLUSIONES_BUENAS.has(r.conclusion));
    if (rojas.length)
      return {
        codigo: 1,
        nivel: 'falla',
        mensaje:
          `Render corre ${corto(commitRender)}, más nuevo que el último backend en verde (${corto(objetivo.sha)}), pero ese commit tiene ` +
          `comprobaciones en rojo (${rojas.map(r => `${r.name ?? 'sin nombre'}: ${r.conclusion}`).join(', ')}). Render desplegó algo que no pasó las ` +
          'pruebas: revisar en su panel Settings → Auto-Deploy («After CI Checks Pass») (repositorio privado control-entes-documentos, docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md).'
      };
  }
  if (estado === 'identical' || estado === 'ahead')
    return { codigo: 0, nivel: 'ok', mensaje: `Render al día: corre ${corto(commitRender)} y el último backend en verde de main es ${corto(objetivo.sha)} (${estado === 'identical' ? 'el mismo' : 'Render va adelante'}).` };
  if (estado !== 'behind' && estado !== 'diverged') throw new FallaRender(`GitHub (compare): estado inesperado «${estado}»`);
  const horas = (ahora - objetivo.verdeDesde) / 3_600_000;
  const texto =
    `Render corre ${corto(commitRender)}, ${estado === 'behind' ? 'ATRÁS de' : 'en una rama distinta de'} ${corto(objetivo.sha)}, ` +
    `el último backend de main con todas las comprobaciones en verde (verde hace ${horas.toFixed(1)} h).`;
  if (horas <= horasMax) return { codigo: 0, nivel: 'aviso', mensaje: `${texto} Puede estar desplegando; se vuelve a mirar mañana.` };
  return {
    codigo: 1,
    nivel: 'falla',
    mensaje: `${texto} Render NO se actualizó solo: revisar en su panel Events y Settings → Auto-Deploy («After CI Checks Pass») y, si hace falta, «Deploy latest commit» (repositorio privado control-entes-documentos, docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md).`
  };
}

/** Ejecuta todo y devuelve el código de salida. Nunca imprime el token. */
export async function ejecutar(env, { fetchFn = fetch, log = console.log, error = console.error, ahora = new Date(), esperar } = {}) {
  const token = (env.GITHUB_TOKEN || '').trim();
  const sinToken = t => (token ? String(t).split(token).join('***') : String(t));
  try {
    const servicios = leerServicios(env);
    const horasMax = Number(env.CE_RENDER_HORAS_MAX || 3);
    if (!(horasMax > 0)) throw new FallaRender('CE_RENDER_HORAS_MAX debe ser un número mayor que 0');
    const gh = clienteGitHub({ repo: (env.GITHUB_REPOSITORY || REPO).trim(), token, fetchFn });
    const opciones = { fetchFn, ...(esperar ? { esperar } : {}) };
    const objetivo = await ultimoBackendEnVerde(gh);
    let codigo = 0;
    for (const urlBase of servicios) {
      const nombre = `[${new URL(urlBase).hostname}]`;
      const revisiones = [
        async () => comprobar({ gh, commitRender: await commitDeRender(urlBase, opciones), objetivo, ahora, horasMax }),
        async () => (await revisarBase(urlBase, opciones), { codigo: 0, mensaje: 'La base responde.' })
      ];
      for (const revisar of revisiones) {
        try {
          const r = await revisar();
          (r.codigo ? error : log)(nombre, r.mensaje);
          codigo ||= r.codigo;
        } catch (e) {
          error(nombre, 'La comprobación falló:', sinToken(e.message));
          codigo = 1;
        }
      }
    }
    return codigo;
  } catch (e) {
    error('La comprobación de Render falló:', sinToken(e.message));
    return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(await ejecutar(process.env));
}
