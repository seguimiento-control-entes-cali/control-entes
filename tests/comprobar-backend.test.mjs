/* Pruebas de scripts/comprobar-backend.mjs (H-9): sin backendUrl todo sigue igual; con ella, una dirección mal escrita, un
   servidor caído, sin permiso para el sitio o con un interruptor raro detienen la publicación. Usa un servidor de verdad en
   este equipo, sin internet. `node tests/comprobar-backend.test.mjs` (lo llama `npm test`). */
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { comprobarConfiguracion, comprobarServidor, leerConfiguracion, leerDireccion, ORIGEN_SITIO, resumen } from '../scripts/comprobar-backend.mjs';

const leer = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

// 1. Dirección
for (const nada of [{}, { backendUrl: '' }, { backendUrl: null }]) assert.strictEqual(leerDireccion(nada), '');
assert.strictEqual(leerDireccion({ backendUrl: ' https://control-entes-backend.onrender.com/ ' }), 'https://control-entes-backend.onrender.com');
for (const mala of ['   ', 'control-entes.onrender.com', 'http://control-entes.onrender.com', 'https:/control-entes.onrender.com', 'https://control entes.com',
  'https://u:clave@x.com', 'https://x.com?a=1', 'https://x.com#a', 'https://', 'https://localhost:8000', 'https://control-entes-backend', 5, {}, false])
  await assert.rejects(comprobarConfiguracion({ backendUrl: mala }, { fetchFn: () => assert.fail('no debe pedir nada') }), /mal escrita/, String(mala));
// La misma regla que aplica la 3.0 al abrir: lo que aquí pasa, allá no se ignora
const regla = /const BACKEND_URL_VALIDA =\s*\/(.+)\/i;/.exec(leer('frontend/src/config/entorno.ts'));
const { DIRECCION_VALIDA } = await import('../scripts/comprobar-backend.mjs');
assert.ok(regla[1].replace('(https:', 'https:').replace('|http:\\/\\/(?:localhost|127\\.0\\.0\\.1))', '') === DIRECCION_VALIDA.source, 'la regla de la dirección cambió en entorno.ts');

// H-15: una dirección bien escrita que no está en la lista cerrada no recibe ni una petición
const PROPIA = 'https://control-entes-backend.onrender.com';
for (const ajena of [`${PROPIA}.ejemplo.org`, `${PROPIA}/otra`, 'https://control-entes-backend-x1y2.onrender.com'])
  await assert.rejects(comprobarConfiguracion({ backendUrl: ajena }, { autorizados: [PROPIA], fetchFn: () => assert.fail('no debe pedir nada') }), /backends-autorizados/);
await assert.rejects(comprobarConfiguracion({ backendUrl: PROPIA }, { autorizados: [], fetchFn: () => assert.fail('no debe pedir nada') }), /backends-autorizados/);
// Lo que está en configuracion.json y en la lista del repositorio siempre es coherente
const { leerAutorizados } = await import('../scripts/comprobar-backend.mjs');
assert.ok(Array.isArray(leerAutorizados()));
assert.ok(!leerConfiguracion().backendUrl || leerAutorizados().includes(leerDireccion(leerConfiguracion())));

// 2. Sin dirección no se pide nada; configuracion.json se lee de verdad
assert.strictEqual(await comprobarConfiguracion({}, { fetchFn: () => assert.fail('no debe pedir nada') }), null);
assert.match(resumen(null), /directo a Supabase/);
assert.ok(leerConfiguracion().supabaseUrl);

// 3. Servidor: `caso` cambia una cosa a la vez
let caso = {};
let caidas = 0;
const servidor = http.createServer((req, res) => {
  const origen = req.headers.origin;
  if (caidas > 0) {
    caidas--;
    return res.writeHead(503).end();
  }
  const permitido = caso.cors ? caso.cors(origen, req.method) : origen === ORIGEN_SITIO ? origen : undefined;
  const cabeceras = { 'content-type': 'application/json', ...(permitido ? { 'access-control-allow-origin': permitido } : {}) };
  if (req.method === 'OPTIONS') return res.writeHead(caso.previa ?? (permitido ? 200 : 400), cabeceras).end();
  const rutas = { '/salud': [200, { estado: 'ok' }], '/salud/lista': [200, { estado: 'lista', base: 'ok' }], '/api/v1/interruptor': [200, { grupos: {} }], ...caso.rutas };
  const [estado, cuerpo, mas] = rutas[req.url] ?? [404, {}];
  res.writeHead(estado, { ...cabeceras, ...mas }).end(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
});
await new Promise(r => servidor.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${servidor.address().port}`;
const probar = (c = {}) => {
  caso = c;
  return comprobarServidor(url, { esperar: async () => {} });
};
const rutas = r => ({ rutas: r });

assert.deepStrictEqual(await probar(), { grupos: {}, avisos: [] });
const con = await probar(rutas({ '/api/v1/interruptor': [200, { grupos: { lectura: 'solo_lectura' } }] }));
assert.match(resumen({ direccion: 'https://x', ...con }), /lectura \(solo_lectura\)/);
caidas = 2; // estaba desplegando: se recupera al tercer intento
assert.deepStrictEqual((await probar()).avisos, []);
caidas = 3;
await assert.rejects(probar(), /\/salud respondió 503/);
await assert.rejects(probar(rutas({ '/salud': [200, '<html>'] })), /no respondió lo que responde/);
await assert.rejects(probar(rutas({ '/salud': [200, { estado: 'x' }] })), /no dice «ok»/);
await assert.rejects(probar(rutas({ '/salud': [302, '', { location: '/salud/lista' }] })), /respondió 302/);
await assert.rejects(probar(rutas({ '/api/v1/interruptor': [404, {}] })), /interruptor respondió 404/);
await assert.rejects(probar({ cors: () => undefined }), /CE_ORIGENES_PERMITIDOS/);
await assert.rejects(probar({ cors: o => (o ? `${ORIGEN_SITIO}/control-entes` : undefined) }), /CE_ORIGENES_PERMITIDOS/);
await assert.rejects(probar({ cors: (o, m) => (m === 'OPTIONS' ? undefined : o) }), /peticiones con sesión/);
await assert.rejects(probar({ cors: o => o }), /cualquier sitio/);
// Cada comprobación por separado: aquí las demás están bien y solo falla una
const deRegla = o => (o === ORIGEN_SITIO ? o : undefined);
await assert.rejects(probar({ cors: (o, m) => (m === 'GET' && o === ORIGEN_SITIO ? `${o}/control-entes` : deRegla(o)) }), /al sitio publicado/);
await assert.rejects(probar({ cors: (o, m) => (m === 'OPTIONS' ? 'https://otro.example' : deRegla(o)) }), /peticiones con sesión/);
await assert.rejects(probar({ cors: deRegla, previa: 500 }), /peticiones con sesión/);
await assert.rejects(probar({ cors: o => deRegla(o) ?? '*' }), /cualquier sitio/);
for (const raro of [{}, { grupos: [] }, { grupos: { otro: 'completo' } }, { grupos: { lectura: 'si' } }, 'null'])
  await assert.rejects(probar(rutas({ '/api/v1/interruptor': [200, raro] })), /forma que entiende/);
// La base caída solo se avisa
for (const lista of [[503, { estado: 'no_lista', base: 'falla' }], [200, { estado: 'lista', base: 'no_configurada' }]])
  assert.strictEqual((await probar(rutas({ '/salud/lista': lista }))).avisos.length, 1);
// Autorizada: llega al servidor (aquí se desvía al de este equipo)
caso = {};
const pasa = await comprobarConfiguracion({ backendUrl: PROPIA }, { autorizados: [PROPIA], fetchFn: (u, o) => fetch(u.replace(PROPIA, url), o) });
assert.deepStrictEqual(pasa, { direccion: PROPIA, grupos: {}, avisos: [] });
// Escrita con mayúsculas es la misma dirección
assert.ok(await comprobarConfiguracion({ backendUrl: PROPIA.replace('control', 'Control') }, { autorizados: [PROPIA], fetchFn: (u, o) => fetch(u.replace(/^https:..[^/]+/, url), o) }));
await new Promise(r => servidor.close(r));
await assert.rejects(probar(), /no respondió/);

// 4. Los dos caminos de publicación lo usan ANTES de publicar
const publicar = leer('scripts/publicar-pages.mjs');
assert.ok(publicar.indexOf('await comprobarConfiguracion(') > 0 && publicar.indexOf('await comprobarConfiguracion(') < publicar.indexOf('/dispatches`'));
const flujo = leer('.github/workflows/publicar.yml');
const paso = flujo.indexOf('node ../scripts/comprobar-backend.mjs');
// …y su falla detiene la publicación: ni «|| true» en el flujo ni un error que solo se muestre
assert.match(flujo, /^ +node \.\.\/scripts\/comprobar-backend\.mjs\r?$/m);
assert.match(publicar, /await comprobarConfiguracion\(leerConfiguracion\(\)\)\)\);\s*\} catch \(e\) \{\s*falla\(e\.message\);/);
// La orden, tal como la corre el flujo, en una copia con otra configuracion.json (sin internet: ninguna pasa de la lista)
const copia = fs.mkdtempSync(path.join(os.tmpdir(), 'comprobar-backend-'));
try {
  for (const d of ['scripts', 'frontend']) fs.mkdirSync(path.join(copia, d));
  for (const f of ['scripts/comprobar-backend.mjs', 'frontend/backends-autorizados.json']) fs.copyFileSync(new URL(`../${f}`, import.meta.url), path.join(copia, f));
  const correr = configuracion => {
    fs.writeFileSync(path.join(copia, 'configuracion.json'), JSON.stringify(configuracion));
    return spawnSync(process.execPath, [path.join(copia, 'scripts', 'comprobar-backend.mjs')], { encoding: 'utf8' });
  };
  const sin = correr({ supabaseUrl: 'x' });
  assert.strictEqual(sin.status, 0, sin.stderr);
  assert.match(sin.stdout, /directo a Supabase/);
  for (const [backendUrl, motivo] of [['http://x.com', /mal escrita/], ['https://servidor-ajeno.example.org', /backends-autorizados/]]) {
    const r = correr({ backendUrl });
    assert.strictEqual(r.status, 1, backendUrl);
    assert.match(r.stderr, motivo);
  }
} finally {
  fs.rmSync(copia, { recursive: true, force: true });
}
assert.ok(paso > flujo.indexOf('if [ "$VITE_VARIANTE" = institucional ]') && paso < flujo.indexOf('cp -r dist ../dist/institucional/v3'));

console.log('comprobar-backend: OK');
