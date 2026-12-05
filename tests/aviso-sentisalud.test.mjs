/* Pruebas del aviso de traslado que reemplaza a la 2.6.0 en sentisalud.github.io (docs/traslado/aviso-sentisalud/).
   Sin red, sin Supabase y sin datos reales: el aviso y su service worker se ejecutan en un entorno simulado de Node.
   `node tests/aviso-sentisalud.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = path.join(raiz, 'docs', 'traslado', 'aviso-sentisalud');
const leer = f => fs.readFileSync(path.join(carpeta, f), 'utf8');
// Cada verificación se cuenta sola (así el total impreso es el real).
let n = 0;
const assert = {};
for (const k of ['strictEqual', 'deepStrictEqual', 'match', 'doesNotMatch', 'ok']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

const NUEVA = 'https://seguimiento-control-entes-cali.github.io/control-entes/';
const html = leer('index.html');
const sw = leer('sw.js');

// 1. El aviso no trae nada de la base de datos, ni claves, ni la dirección del proyecto
const config = JSON.parse(fs.readFileSync(path.join(raiz, 'configuracion.json'), 'utf8'));
const refProyecto = new URL(config.supabaseUrl).hostname.split('.')[0]; // identificador público del proyecto de producción
for (const [nombre, texto] of [['index.html', html], ['sw.js', sw]]) {
  assert.doesNotMatch(texto, /supabase/i, `${nombre} no debe nombrar a Supabase`);
  assert.ok(!texto.includes(refProyecto), `${nombre} no debe traer la dirección del proyecto`);
  assert.doesNotMatch(texto, /sb_publishable_|sb_secret_|service_role|anon_?key|apikey/i, `${nombre} no debe traer claves`);
  assert.doesNotMatch(texto, /eyJ[A-Za-z0-9_-]{10,}/, `${nombre} no debe traer un JWT`);
  assert.doesNotMatch(texto, /@[a-z0-9.-]+\.(gov\.co|com)\b/i, `${nombre} no debe traer correos`);
}

// 2. La página no carga config.js ni scripts externos, no usa la red y no registra service workers
assert.doesNotMatch(html, /config\.js/);
assert.doesNotMatch(html, /<script[^>]*\ssrc=/i, 'ningún <script src>');
assert.doesNotMatch(html, /<link[^>]*rel=["']stylesheet["']/i, 'sin hojas de estilo externas');
assert.doesNotMatch(html, /\bfetch\s*\(|XMLHttpRequest|WebSocket|serviceWorker|import\s*\(/, 'sin llamadas de red ni registro de service worker');
assert.match(html, /<html lang="es">/);
assert.match(html, /La aplicación se trasladó/);

// 3. El enlace apunta a la dirección nueva, y es la ÚNICA dirección absoluta de la página (aparte del texto del script)
const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1]);
assert.ok(hrefs.includes(NUEVA), 'hay un enlace a la dirección nueva');
assert.deepStrictEqual(hrefs.filter(h => /^https?:/.test(h)), [NUEVA]);
const direcciones = new Set(html.match(/https?:\/\/[^\s"'<>)]+/g));
assert.deepStrictEqual([...direcciones], [NUEVA]);
const direccionesSw = new Set(sw.match(/https?:\/\/[^\s"'<>)]+/g));
assert.deepStrictEqual([...direccionesSw], [NUEVA]);

// 4. Archivos que usa: el manifiesto y el ícono ya existen en el sitio viejo (se comprobó contra e5e4f0c y el sitio);
//    aquí solo se verifica que se pidan con ruta relativa y que el ícono exista en el repositorio.
assert.match(html, /href="manifest\.webmanifest"/);
assert.match(html, /src="icons\/icon-192\.png"/);
assert.ok(fs.existsSync(path.join(raiz, 'public', 'icons', 'icon-192.png')));

// 5. El service worker tiene el mismo nombre de archivo que registra la aplicación (src/js/21-arranque.js)
const arranque = fs.readFileSync(path.join(raiz, 'src', 'js', '21-arranque.js'), 'utf8');
assert.match(arranque, /serviceWorker\.register\('sw\.js'\)/);
assert.ok(fs.existsSync(path.join(carpeta, 'sw.js')));

// 6. Texto del service worker: se da de baja, borra cachés y no guarda nada
assert.match(sw, /registration\.unregister\(\)/);
assert.match(sw, /caches\.delete\(/);
assert.match(sw, /skipWaiting\(\)/);
assert.doesNotMatch(sw, /caches\.open|\.put\(|\.addAll\(/, 'no guarda nada en la caché');

// 7. Comportamiento del service worker en un entorno simulado
function simularSw({ cachesExistentes, ventanas, navegarFalla = false, red }) {
  const oyentes = {};
  const borradas = [];
  const navegadas = [];
  const estado = { baja: 0, saltoEspera: 0 };
  const cachesSim = {
    keys: async () => [...cachesExistentes],
    delete: async k => { borradas.push(k); return true; }
  };
  const self = {
    addEventListener: (tipo, fn) => { oyentes[tipo] = fn; },
    skipWaiting: async () => { estado.saltoEspera++; },
    registration: { scope: 'https://sentisalud.github.io/control-entes/', unregister: async () => { estado.baja++; return true; } },
    clients: {
      matchAll: async () => ventanas.map(url => ({
        url,
        navigate: async u => { if (navegarFalla) throw new Error('no se puede'); navegadas.push(u); }
      }))
    }
  };
  class Request { constructor(url, init) { this.url = url; this.init = init; } }
  class Response { constructor(cuerpo, init) { this.cuerpo = cuerpo; this.init = init; } }
  const contexto = vm.createContext({ self, caches: cachesSim, Request, Response, fetch: red, URL, Promise, console });
  vm.runInContext(sw, contexto);
  const lanzar = async tipo => {
    const esperas = [];
    oyentes[tipo]({ waitUntil: p => esperas.push(p) });
    await Promise.all(esperas);
  };
  const navegar = async (url, metodo = 'GET', modo = 'navigate') => {
    let respuesta;
    let manejado = false;
    oyentes.fetch({ request: { url, method: metodo, mode: modo }, respondWith: p => { manejado = true; respuesta = p; } });
    return { manejado, respuesta: manejado ? await respuesta : null };
  };
  return { oyentes, borradas, navegadas, estado, lanzar, navegar };
}

const SCOPE = 'https://sentisalud.github.io/control-entes/';
const sim = simularSw({
  // 'control-entes-v18-datic' es la caché de la 2.6.0 (e5e4f0c:public/sw.js:5); la v21 es la de la 2.6.2 (public/sw.js)
  cachesExistentes: ['control-entes-v18-datic', 'control-entes-v21-datic', 'otro-sitio-v1'],
  ventanas: [SCOPE + 'index.html', SCOPE, 'https://sentisalud.github.io/otra-aplicacion/'],
  red: async () => ({ ok: true })
});
assert.deepStrictEqual(Object.keys(sim.oyentes).sort(), ['activate', 'fetch', 'install']);
await sim.lanzar('install');
assert.strictEqual(sim.estado.saltoEspera, 1, 'se instala sin esperar');
await sim.lanzar('activate');
assert.deepStrictEqual(sim.borradas, ['control-entes-v18-datic', 'control-entes-v21-datic'], 'borra las cachés de la app y deja las de otros sitios');
assert.strictEqual(sim.estado.baja, 1, 'se da de baja una vez');
assert.deepStrictEqual(sim.navegadas, [SCOPE + 'index.html', SCOPE], 'recarga solo las ventanas de esta carpeta');

// Si el navegador no permite recargar una ventana, la activación igual termina y se da de baja
const simFalla = simularSw({ cachesExistentes: ['control-entes-v18-datic'], ventanas: [SCOPE], navegarFalla: true, red: async () => ({ ok: true }) });
await simFalla.lanzar('activate');
assert.strictEqual(simFalla.estado.baja, 1);
assert.deepStrictEqual(simFalla.borradas, ['control-entes-v18-datic']);

// Con conexión, una página se pide a la red sin usar la copia guardada; sin conexión se muestra el aviso con el enlace nuevo
let pedido = null;
const simRed = simularSw({ cachesExistentes: [], ventanas: [], red: async r => { pedido = r; return { ok: true, desdeRed: true }; } });
const conRed = await simRed.navegar(SCOPE + 'index.html');
assert.strictEqual(conRed.manejado, true);
assert.strictEqual(conRed.respuesta.desdeRed, true);
assert.strictEqual(pedido.init.cache, 'no-cache');
const simSinRed = simularSw({ cachesExistentes: [], ventanas: [], red: async () => { throw new TypeError('sin conexión'); } });
const sinRed = await simSinRed.navegar(SCOPE + 'index.html');
assert.match(sinRed.respuesta.cuerpo, /La aplicación se trasladó/);
assert.ok(sinRed.respuesta.cuerpo.includes(`href="${NUEVA}"`));
assert.strictEqual(sinRed.respuesta.init.status, 200);
// Lo que no es navegación (archivos, POST) no se intercepta
assert.strictEqual((await simRed.navegar(SCOPE + 'config.js', 'GET', 'no-cors')).manejado, false);
assert.strictEqual((await simRed.navegar(SCOPE, 'POST')).manejado, false);

// 8. El script de la página: quita la sesión guardada, y reenvía los enlaces de invitación o recuperación a la dirección nueva
function ejecutarScriptDeLaPagina(hash, guardado) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.strictEqual(scripts.length, 1, 'un solo script en la página');
  const almacen = new Map(Object.entries(guardado));
  const llamadas = [];
  const localStorage = {
    get length() { return almacen.size; },
    key: i => [...almacen.keys()][i] ?? null,
    removeItem: k => { almacen.delete(k); }
  };
  const location = { hash, replace: u => llamadas.push(u) };
  vm.runInNewContext(scripts[0], { localStorage, location });
  return { llamadas, quedan: [...almacen.keys()].sort() };
}
const guardado = { 'sb-abcdefghij-auth-token': '{}', 'sb-abcdefghij-auth-token-code-verifier': 'x', ce_tema: 'oscuro', otra: '1' };
const sinEnlace = ejecutarScriptDeLaPagina('', guardado);
assert.deepStrictEqual(sinEnlace.llamadas, [], 'sin enlace de correo no redirige: muestra el aviso');
assert.deepStrictEqual(sinEnlace.quedan, ['ce_tema', 'otra'], 'solo quita la sesión guardada');
const hashRecuperar = '#access_token=ficticio.ficticio.ficticio&expires_in=3600&type=recovery';
assert.deepStrictEqual(ejecutarScriptDeLaPagina(hashRecuperar, guardado).llamadas, [NUEVA + hashRecuperar]);
const hashProtegido = '#confirmar=1&token_hash=ABCDEFGHIJKLMNOP&tipo=invite';
assert.deepStrictEqual(ejecutarScriptDeLaPagina(hashProtegido, guardado).llamadas, [NUEVA + hashProtegido]);
assert.deepStrictEqual(ejecutarScriptDeLaPagina('#/requerimientos', guardado).llamadas, [], 'una ruta cualquiera no redirige');

console.log(`aviso-sentisalud: ${n} verificaciones correctas`);
