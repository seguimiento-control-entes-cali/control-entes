/* Pruebas de scripts/ensayo-conexion-local.mjs (ensayo de conexión LOCAL de la 3.0 con el backend de PRUEBA,
   DIAGNOSTICO_CONEXION_18DIC.md §5 a3). Sin red ni construcción: argumentos, variables, entorno limpio, revisión de la
   salida con carpetas temporales y que el script nunca toque configuracion.json.
   `node tests/ensayo-conexion-local.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  armarVariables, entornoDeConstruccion, leerArgumentos, revisarSalida, ejecutar, FallaEnsayo,
  REF_PRODUCCION, REF_PRUEBA, SUPABASE_PRUEBA, BACKEND_PRUEBA, SALIDA
} from '../scripts/ensayo-conexion-local.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'ok', 'throws', 'deepStrictEqual', 'match', 'doesNotMatch']) assert[k] = (...a) => { n++; return realAssert[k](...a); };

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLAVE = 'sb_publishable_ficticiaDePrueba123';
const falla = (fn, re) => assert.throws(fn, e => e instanceof FallaEnsayo && re.test(e.message));

// 1. Proyectos iguales a los de la guarda de la construcción de la 3.0 y a configuracion.json
const guarda = fs.readFileSync(path.join(RAIZ, 'frontend', 'guarda-construccion.ts'), 'utf8');
assert.ok(guarda.includes(`REF_PRODUCCION = '${REF_PRODUCCION}'`));
assert.ok(guarda.includes(`REF_PRUEBA = '${REF_PRUEBA}'`));
const conf = JSON.parse(fs.readFileSync(path.join(RAIZ, 'configuracion.json'), 'utf8'));
assert.strictEqual(new URL(conf.supabaseUrl).hostname.split('.')[0], REF_PRODUCCION, 'configuracion.json es la de producción');
assert.strictEqual(SUPABASE_PRUEBA, `https://${REF_PRUEBA}.supabase.co`);

// 2. Variables: Supabase siempre de prueba; backend de prueba o local; clave publicable
const v = armarVariables({ clave: CLAVE, backend: BACKEND_PRUEBA + '/' });
assert.deepStrictEqual(v, {
  VITE_VARIANTE: 'institucional', VITE_SUPABASE_URL: SUPABASE_PRUEBA, VITE_SUPABASE_ANON_KEY: CLAVE,
  VITE_REMITENTE: '', VITE_BACKEND_URL: BACKEND_PRUEBA
});
assert.strictEqual(armarVariables({ clave: CLAVE, backend: 'http://127.0.0.1:8000' }).VITE_BACKEND_URL, 'http://127.0.0.1:8000');
falla(() => armarVariables({ clave: '', backend: BACKEND_PRUEBA }), /clave PUBLICABLE/);
falla(() => armarVariables({ clave: 'sb_secret_abcdefghijklmn', backend: BACKEND_PRUEBA }), /clave PUBLICABLE/);
falla(() => armarVariables({ clave: CLAVE, backend: 'https://control-entes-backend.onrender.com' }), /backend del ensayo/);
falla(() => armarVariables({ clave: CLAVE, backend: 'https://backend-prueba.ejemplo.com' }), /backend del ensayo/);
falla(() => armarVariables({ clave: CLAVE, backend: 'http://192.168.1.5:8000' }), /backend del ensayo/);
falla(() => armarVariables({ clave: CLAVE, backend: `https://${REF_PRODUCCION}.supabase.co` }), /producción/);

// 3. Argumentos
assert.deepStrictEqual(leerArgumentos([], { CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE }),
  { clave: CLAVE, backend: BACKEND_PRUEBA, puerto: 5190, servir: false, construir: true });
assert.deepStrictEqual(leerArgumentos(['--servir', '--sin-construir', '--puerto', '5191', '--clave', 'x', '--backend', 'y'], {}),
  { clave: 'x', backend: 'y', puerto: 5191, servir: true, construir: false });
falla(() => leerArgumentos(['--publicar'], {}), /desconocido/);
falla(() => ejecutar(['--puerto', '80'], {}, { log: () => {} }), /Puerto/);
falla(() => ejecutar([], {}, { log: () => {} }), /clave PUBLICABLE/); // sin clave no construye nada

// 4. El entorno de construcción no hereda ninguna VITE_* (p. ej. la URL de producción de otra terminal)
const e = entornoDeConstruccion({ PATH: 'p', VITE_SUPABASE_URL: `https://${REF_PRODUCCION}.supabase.co`, vite_backend_url: 'z' }, v);
assert.strictEqual(e.PATH, 'p');
assert.strictEqual(e.VITE_SUPABASE_URL, SUPABASE_PRUEBA);
assert.strictEqual(e.vite_backend_url, undefined);

// 5. Revisión de lo construido
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ensayo-conexion-'));
try {
  fs.mkdirSync(path.join(tmp, 'assets'));
  fs.writeFileSync(path.join(tmp, 'assets', 'a.js'), `x("${SUPABASE_PRUEBA}")`);
  fs.writeFileSync(path.join(tmp, 'index.html'), '<html></html>');
  assert.strictEqual(revisarSalida(tmp), 2);
  fs.writeFileSync(path.join(tmp, 'assets', 'b.js.map'), `"${REF_PRODUCCION}"`);
  falla(() => revisarSalida(tmp), /PRODUCCIÓN en: assets[\\/]b\.js\.map/);
  fs.rmSync(path.join(tmp, 'assets', 'b.js.map'));
  fs.writeFileSync(path.join(tmp, 'assets', 'a.js'), 'x()');
  falla(() => revisarSalida(tmp), /no trae la dirección de control-entes-prueba/);
  falla(() => revisarSalida(path.join(tmp, 'no-existe')), /No existe/);
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// 6. Nunca toca configuracion.json ni publica; la salida queda en build/ (ignorada por git)
const fuente = fs.readFileSync(path.join(RAIZ, 'scripts', 'ensayo-conexion-local.mjs'), 'utf8');
const codigo = fuente.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
assert.doesNotMatch(codigo, /configuracion\.json/);
assert.doesNotMatch(codigo, /writeFile|appendFile|copyFile|publicar|git\b/);
assert.strictEqual(path.relative(RAIZ, SALIDA).split(path.sep).join('/'), 'build/ensayo-conexion');
assert.match(fs.readFileSync(path.join(RAIZ, '.gitignore'), 'utf8'), /^build\/$/m);
assert.match(codigo, /'--host', '127\.0\.0\.1'/);

console.log(`ensayo-conexion-local: ${n} verificaciones en verde.`);
