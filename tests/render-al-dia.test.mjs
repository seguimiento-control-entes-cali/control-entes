/* Pruebas de scripts/render-al-dia.mjs (AD-62: Render al día con el último backend en verde de main).
   Sin red: se simulan /salud de Render y la API de GitHub. `node tests/render-al-dia.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import { commitDeRender, ultimoBackendEnVerde, comprobar, ejecutar, clienteGitHub, leerServicios, revisarBase, SERVICIOS } from '../scripts/render-al-dia.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'match', 'doesNotMatch', 'ok', 'rejects', 'deepStrictEqual']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

const A = 'a'.repeat(40); // último commit del backend en verde
const B = 'b'.repeat(40); // commit del backend más nuevo, con una comprobación en rojo
const V = 'c'.repeat(40); // commit viejo
const AHORA = new Date('2026-12-17T12:00:00Z');
const hace = h => new Date(AHORA - h * 3_600_000).toISOString();
const sinEspera = async () => {};

/** Servidor simulado: rutas → [status, cuerpo]. Guarda las direcciones y cabeceras pedidas. */
function simulado(rutas) {
  const f = async (url, op) => {
    f.pedidas.push({ url, op });
    const clave = Object.keys(rutas).find(k => url.endsWith(k) || url.includes(k));
    if (!clave) return { ok: false, status: 404, text: async () => '{"message":"Not Found"}' };
    const v = rutas[clave];
    if (v instanceof Error) throw v;
    const [status, cuerpo] = typeof v === 'function' ? v() : v;
    return { ok: status >= 200 && status < 300, status, text: async () => (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)) };
  };
  f.pedidas = [];
  return f;
}
const run = (conclusion, h = 5, status = 'completed') => ({ status, conclusion, updated_at: hace(h) });
const baseGitHub = (extra = {}) => ({
  'commits?sha=main&path=backend&per_page=10': [200, [{ sha: B }, { sha: A }, { sha: V }]],
  [`head_sha=${B}&event=push`]: [200, { workflow_runs: [run('success'), run('failure')] }],
  [`head_sha=${A}&event=push`]: [200, { workflow_runs: [run('success', 6), run('skipped', 5), run('neutral', 4)] }],
  [`head_sha=${V}&event=push`]: [200, { workflow_runs: [run('success', 50)] }],
  ...extra
});
const LISTA = [200, { estado: 'lista', base: 'ok' }];
const salud = commit => ({ '/salud/lista': LISTA, 'onrender.com/salud': [200, { estado: 'ok', version: '0.1.0', commit }] });
const correr = async (rutas, env = {}) => {
  const out = [];
  const f = simulado(rutas);
  const codigo = await ejecutar(env, { fetchFn: f, log: (...a) => out.push(a.join(' ')), error: (...a) => out.push(a.join(' ')), ahora: AHORA, esperar: sinEspera });
  return { codigo, texto: out.join('\n'), f };
};

// 1. /salud: commit válido se devuelve; «desconocido», sin campo o formato raro fallan con mensaje claro
assert.strictEqual(await commitDeRender('https://x.onrender.com', { fetchFn: simulado(salud(A)), esperar: sinEspera }), A);
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: simulado(salud('desconocido')), esperar: sinEspera }), /desconocido.*Deploy latest commit/s);
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: simulado({ '/salud': [200, { estado: 'ok', version: '0.1.0' }] }), esperar: sinEspera }), /no dice qué commit/);
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: simulado(salud('<script>')), esperar: sinEspera }), /formato raro/);
await assert.rejects(commitDeRender('http://x.onrender.com', { fetchFn: simulado(salud(A)), esperar: sinEspera }), /no válida/);

// 2. Render caído: reintenta 3 veces y falla; si se recupera al segundo intento, sigue
let f = simulado({ '/salud': [503, 'Service Unavailable'] });
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }), /respondió 503/);
assert.strictEqual(f.pedidas.length, 3);
f = simulado({ '/salud': new Error('ECONNREFUSED') });
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }), /no respondió/);
let veces = 0;
f = simulado({ '/salud': () => (++veces === 1 ? [502, 'x'] : [200, { estado: 'ok', version: '1', commit: A }]) });
assert.strictEqual(await commitDeRender('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }), A);
// «desconocido» no se reintenta (no cambia con esperar)
f = simulado(salud('desconocido'));
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }));
assert.strictEqual(f.pedidas.length, 1);

// 3. Último backend en verde: salta el commit con una comprobación en rojo, en curso o sin ejecuciones
let gh = clienteGitHub({ fetchFn: simulado(baseGitHub()) });
let obj = await ultimoBackendEnVerde(gh);
assert.strictEqual(obj.sha, A);
assert.strictEqual(obj.verdeDesde.toISOString(), hace(4)); // la última ejecución en terminar
gh = clienteGitHub({ fetchFn: simulado(baseGitHub({ [`head_sha=${A}&event=push`]: [200, { workflow_runs: [run(null, 1, 'in_progress'), run('success')] }] })) });
assert.strictEqual((await ultimoBackendEnVerde(gh)).sha, V);
gh = clienteGitHub({ fetchFn: simulado(baseGitHub({ [`head_sha=${A}&event=push`]: [200, { workflow_runs: [] }] })) });
assert.strictEqual((await ultimoBackendEnVerde(gh)).sha, V);
gh = clienteGitHub({ fetchFn: simulado(baseGitHub({ [`head_sha=${A}&event=push`]: [200, { workflow_runs: [run('cancelled')] }] })) });
assert.strictEqual((await ultimoBackendEnVerde(gh)).sha, V);
gh = clienteGitHub({ fetchFn: simulado(baseGitHub({ [`head_sha=${V}&event=push`]: [200, { workflow_runs: [run('timed_out')] }], [`head_sha=${A}&event=push`]: [200, { workflow_runs: [] }] })) });
assert.strictEqual(await ultimoBackendEnVerde(gh), null);
// Pide solo commits de main que tocaron backend/ y ejecuciones por push
f = simulado(baseGitHub());
await ultimoBackendEnVerde(clienteGitHub({ fetchFn: f, token: 'tok' }));
assert.ok(f.pedidas[0].url.startsWith('https://api.github.com/repos/seguimiento-control-entes-cali/control-entes/commits?sha=main&path=backend'));
assert.ok(f.pedidas.slice(1).every(p => p.url.includes('&event=push')));
assert.strictEqual(f.pedidas[0].op.headers.authorization, 'Bearer tok');
realAssert.throws(() => clienteGitHub({ repo: 'malo/../x/y' }));
n++;

// 4. Decisión completa
let r = await correr({ ...salud(A), ...baseGitHub(), [`compare/${A}...${A}`]: [200, { status: 'identical' }] });
assert.strictEqual(r.codigo, 0);
assert.match(r.texto, /Render al día.*el mismo/);
// Render adelante con un commit sin comprobaciones en rojo (p. ej. «Deploy latest commit» de un commit que no tocó backend/): bien
const N = 'd'.repeat(40);
r = await correr({ ...salud(N), ...baseGitHub(), [`head_sha=${N}&event=push`]: [200, { workflow_runs: [run('success', 1)] }], [`compare/${A}...${N}`]: [200, { status: 'ahead' }] });
assert.strictEqual(r.codigo, 0);
assert.match(r.texto, /adelante/);
// Validación PR #212: Render adelante pero en B, que tiene una comprobación en rojo → desplegó algo que no pasó: falla
r = await correr({ ...salud(B), ...baseGitHub(), [`compare/${A}...${B}`]: [200, { status: 'ahead' }] });
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /comprobaciones en rojo.*After CI Checks Pass/s);
// Validación PR #212: tres intentos fallidos esperan solo entre intentos (2 esperas), no después del último
let esperas = 0;
await assert.rejects(commitDeRender('https://x.onrender.com', { fetchFn: simulado({ '/salud': [503, 'x'] }), esperar: async () => { esperas++; } }));
assert.strictEqual(esperas, 2);
// Atrás de un commit en verde de hace más de 3 h: falla
r = await correr({ ...salud(V), ...baseGitHub(), [`compare/${A}...${V}`]: [200, { status: 'behind' }] });
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /ATRÁS.*NO se actualizó solo/s);
// Atrás, pero verde hace menos de 3 h: solo aviso
r = await correr({ ...salud(V), ...baseGitHub({ [`head_sha=${A}&event=push`]: [200, { workflow_runs: [run('success', 1)] }] }), [`compare/${A}...${V}`]: [200, { status: 'behind' }] });
assert.strictEqual(r.codigo, 0);
assert.match(r.texto, /Puede estar desplegando/);
// El límite de horas se puede cambiar
r = await correr({ ...salud(V), ...baseGitHub(), [`compare/${A}...${V}`]: [200, { status: 'behind' }] }, { CE_RENDER_HORAS_MAX: '10' });
assert.strictEqual(r.codigo, 0);
r = await correr({ ...salud(V), ...baseGitHub() }, { CE_RENDER_HORAS_MAX: 'abc' });
assert.strictEqual(r.codigo, 1);
// Rama distinta (diverged) y vieja: falla
r = await correr({ ...salud(V), ...baseGitHub(), [`compare/${A}...${V}`]: [200, { status: 'diverged' }] });
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /rama distinta/);
// Commit de Render que GitHub no conoce: falla con mensaje
r = await correr({ ...salud(V), ...baseGitHub() });
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /GitHub \(compare.*404/);
// Render dice «desconocido»: falla (esperado hasta el primer despliegue con AD-62)
r = await correr({ ...salud('desconocido'), ...baseGitHub() });
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /desconocido/);
// Sin commits en verde: no falla, solo avisa
r = await correr({ ...salud(A), 'commits?sha=main&path=backend&per_page=10': [200, []] });
assert.strictEqual(r.codigo, 0);
assert.match(r.texto, /Nada que comparar/);
// El token nunca aparece en la salida aunque un error lo repita
r = await correr({ '/salud': new Error('fallo con SECRETO123') }, { GITHUB_TOKEN: 'SECRETO123' });
assert.strictEqual(r.codigo, 1);
assert.doesNotMatch(r.texto, /SECRETO123/);
// comprobar() con estado raro lanza error
await assert.rejects(comprobar({ gh: async () => ({ status: 'raro' }), commitRender: A, objetivo: { sha: V, verdeDesde: AHORA }, ahora: AHORA }), /inesperado/);

// 5. H-8: la base. «vivo» en /salud pero sin base → rojo; un 503 se reintenta, «no_configurada» no
const sinBase = { ...salud(A), ...baseGitHub(), [`compare/${A}...${A}`]: [200, { status: 'identical' }], '/salud/lista': [503, { estado: 'no_lista', base: 'falla' }] };
r = await correr(sinBase);
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /Render al día/);
assert.match(r.texto, /salud\/lista.*respondió 503/);
assert.strictEqual(r.f.pedidas.filter(p => p.url.endsWith('/salud/lista')).length, 3);
f = simulado({ '/salud/lista': [200, { estado: 'no_lista', base: 'ok' }] });
await assert.rejects(revisarBase('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }), /no está lista/);
// Ningún servidor mudo deja colgada la revisión, y el flujo pasa la variable de GitHub al programa
await revisarBase('https://x.onrender.com', { fetchFn: async (u, o) => (assert.ok(o.signal instanceof AbortSignal), { ok: true, status: 200, json: async () => LISTA[1], text: async () => JSON.stringify(LISTA[1]) }), esperar: sinEspera });
assert.match(fs.readFileSync(new URL('../.github/workflows/render-al-dia.yml', import.meta.url), 'utf8'), /^ +CE_RENDER_URLS: \$\{\{ vars\.CE_RENDER_URLS \}\}\r?$/m);
f = simulado({ '/salud/lista': [200, { estado: 'lista', base: 'no_configurada' }] });
await assert.rejects(revisarBase('https://x.onrender.com', { fetchFn: f, esperar: sinEspera }), /no está lista/);
assert.strictEqual(f.pedidas.length, 1);

// 6. H-8: varios servidores. Por defecto, solo el de hoy; se revisan todos aunque el primero falle
assert.deepStrictEqual(SERVICIOS, ['https://control-entes-backend-prueba.onrender.com']);
for (const vacia of [{}, { CE_RENDER_URLS: '' }, { CE_RENDER_URLS: '  ' }]) assert.deepStrictEqual(leerServicios(vacia), SERVICIOS);
assert.deepStrictEqual(leerServicios({ CE_RENDER_URLS: ' https://a.onrender.com/, https://b.onrender.com,https://a.onrender.com ' }), ['https://a.onrender.com', 'https://b.onrender.com']);
for (const mala of ['http://a.com', 'https://a.com,b.com', ',']) realAssert.throws(() => leerServicios({ CE_RENDER_URLS: mala }));
const DOS = { CE_RENDER_URLS: 'https://uno.onrender.com,https://dos.onrender.com' };
const dos = { 'uno.onrender.com/salud/lista': LISTA, 'uno.onrender.com/salud': new Error('ECONNREFUSED'), ...salud(A), ...baseGitHub(), [`compare/${A}...${A}`]: [200, { status: 'identical' }] };
r = await correr(dos, DOS);
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /\[uno\.onrender\.com\] La comprobación falló/);
assert.match(r.texto, /\[dos\.onrender\.com\] Render al día/);
r = await correr({ ...dos, 'uno.onrender.com/salud': [200, { estado: 'ok', commit: A }] }, DOS);
assert.strictEqual(r.codigo, 0);

console.log(`render-al-dia: ${n} verificaciones OK`);
