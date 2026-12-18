/* Pruebas de scripts/mantener-activo.mjs (consulta diaria a Supabase). Sin red: se simula la respuesta.
   `node tests/mantener-activo.test.mjs` (lo llama `npm test`). */
import realAssert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { consultarHoy, elegirConfiguracion, ejecutar } from '../scripts/mantener-activo.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Cada verificación se cuenta sola (así el total impreso es el real).
let n = 0;
const assert = {};
for (const k of ['strictEqual', 'match', 'doesNotMatch', 'ok', 'rejects']) assert[k] = (...a) => { n++; return realAssert[k](...a); };
const CFG = { supabaseUrl: 'https://abcdefghij.supabase.co', supabaseAnonKey: 'sb_publishable_EJEMPLO' };
const respuesta = (status, cuerpo) => async (url, op) => {
  respuesta.ultima = { url, op };
  return { ok: status >= 200 && status < 300, status, text: async () => cuerpo };
};

// 1. Llama a la función correcta, por POST, con la clave publicable y sin cuerpo con datos
assert.strictEqual(await consultarHoy(CFG, respuesta(200, '"2026-11-12"')), '2026-11-12');
assert.strictEqual(respuesta.ultima.url, 'https://abcdefghij.supabase.co/rest/v1/rpc/hoy_colombia');
assert.strictEqual(respuesta.ultima.op.method, 'POST');
assert.strictEqual(respuesta.ultima.op.headers.apikey, 'sb_publishable_EJEMPLO');
assert.strictEqual(respuesta.ultima.op.body, '{}');

// 2. Errores del servidor o respuestas raras hacen fallar la tarea (GitHub avisa por correo)
await assert.rejects(consultarHoy(CFG, respuesta(401, '{"message":"Invalid API key"}')), /401/);
await assert.rejects(consultarHoy(CFG, respuesta(200, '<html>')), /inesperada/);
await assert.rejects(consultarHoy(CFG, respuesta(200, '"12/11/2026"')), /inesperada/);
await assert.rejects(consultarHoy(CFG, respuesta(200, 'null')), /inesperada/);

// 3. Nunca acepta una clave que no sea la publicable ni una dirección que no sea de Supabase
await assert.rejects(consultarHoy({ ...CFG, supabaseAnonKey: 'eyJhbGciOiJIUzI1NiJ9.x.y' }, respuesta(200, '"2026-11-12"')), /publicable/);
await assert.rejects(consultarHoy({ ...CFG, supabaseUrl: 'https://otro-sitio.com' }, respuesta(200, '"2026-11-12"')), /válida/);

// 3b. Proyecto elegido por variables de entorno CE_URL y CE_CLAVE (solo ficticias aquí; nunca se pone una real en el repositorio)
const URL_B = 'https://zyxwvutsrq.supabase.co';
const CLAVE_B = 'sb_publishable_CLAVE-FICTICIA_de_prueba';
const archivo = () => ({ supabaseUrl: CFG.supabaseUrl, supabaseAnonKey: CFG.supabaseAnonKey });
const salida = () => {
  const s = { log: [], error: [] };
  s.log_ = (...a) => s.log.push(a.join(' '));
  s.error_ = (...a) => s.error.push(a.join(' '));
  return s;
};
const correr = async (env, fetchFn) => {
  const s = salida();
  const codigo = await ejecutar(env, { leerCfg: archivo, fetchFn, log: s.log_, error: s.error_ });
  return { codigo, texto: [...s.log, ...s.error].join('\n') };
};

// Sin variables (o vacías, como llegan del flujo si no existen) usa configuracion.json, igual que antes
for (const env of [{}, { CE_URL: '', CE_CLAVE: '' }, { CE_URL: '  ', CE_CLAVE: '' }]) {
  const e = elegirConfiguracion(env, archivo);
  assert.strictEqual(e.cfg.supabaseUrl, CFG.supabaseUrl);
  assert.strictEqual(e.origen, 'configuracion.json');
}
let r = await correr({}, respuesta(200, '"2026-12-04"'));
assert.strictEqual(r.codigo, 0);
assert.strictEqual(respuesta.ultima.url, CFG.supabaseUrl + '/rest/v1/rpc/hoy_colombia');
assert.strictEqual(respuesta.ultima.op.headers.apikey, CFG.supabaseAnonKey);
assert.match(r.texto, /configuracion\.json/);
assert.doesNotMatch(r.texto, new RegExp(CFG.supabaseAnonKey));

// Con las dos variables consulta ESE proyecto, con esa clave, y nunca imprime la clave
r = await correr({ CE_URL: URL_B, CE_CLAVE: CLAVE_B }, respuesta(200, '"2026-12-04"'));
assert.strictEqual(r.codigo, 0);
assert.strictEqual(respuesta.ultima.url, URL_B + '/rest/v1/rpc/hoy_colombia');
assert.strictEqual(respuesta.ultima.op.headers.apikey, CLAVE_B);
assert.strictEqual(respuesta.ultima.op.method, 'POST');
assert.match(r.texto, /Supabase activo/);
assert.doesNotMatch(r.texto, new RegExp(CLAVE_B));

// Espacios o salto de línea sobrantes en las variables se recortan
r = await correr({ CE_URL: URL_B + '\n', CE_CLAVE: ' ' + CLAVE_B + '\n' }, respuesta(200, '"2026-12-04"'));
assert.strictEqual(r.codigo, 0);
assert.strictEqual(respuesta.ultima.op.headers.apikey, CLAVE_B);

// Una sola de las dos variables es un error (configuración a medias) y no hace ninguna llamada
for (const env of [{ CE_URL: URL_B }, { CE_CLAVE: CLAVE_B }]) {
  respuesta.ultima = null;
  r = await correr(env, respuesta(200, '"2026-12-04"'));
  assert.strictEqual(r.codigo, 1);
  assert.match(r.texto, /las dos juntas/);
  assert.strictEqual(respuesta.ultima, null);
  assert.doesNotMatch(r.texto, new RegExp(CLAVE_B));
}

// Claves que no son publicables se rechazan sin llamar a la red y sin imprimirlas
const NO_PUBLICABLES = [
  'sb_secret_ABCDEF123456',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.firma',
  'service_role',
  'SB_PUBLISHABLE_mayusculas',
  ' sb_secret_conespacio',
  'sb_publishable_',
  'sb_publishable_con espacio',
  'sb_publishable_ok\nX-Otro: cabecera'
];
for (const clave of NO_PUBLICABLES) {
  respuesta.ultima = null;
  r = await correr({ CE_URL: URL_B, CE_CLAVE: clave }, respuesta(200, '"2026-12-04"'));
  assert.strictEqual(r.codigo, 1, 'debe rechazar ' + clave.slice(0, 12));
  assert.match(r.texto, /publicable/);
  assert.strictEqual(respuesta.ultima, null, 'no debe llamar a la red con ' + clave.slice(0, 12));
  assert.ok(!r.texto.includes(clave.trim()), 'no debe imprimir la clave');
}

// Direcciones que no son de Supabase se rechazan también por variables
for (const u of ['https://otro-sitio.com', 'http://zyxwvutsrq.supabase.co', 'https://zyxwvutsrq.supabase.co/rest/v1', 'https://x.supabase.co.malo.com']) {
  respuesta.ultima = null;
  r = await correr({ CE_URL: u, CE_CLAVE: CLAVE_B }, respuesta(200, '"2026-12-04"'));
  assert.strictEqual(r.codigo, 1);
  assert.match(r.texto, /válida/);
  assert.strictEqual(respuesta.ultima, null);
}

// Fallos del servidor devuelven código 1 y, aunque el servidor repita la clave en su mensaje, no se imprime
r = await correr({ CE_URL: URL_B, CE_CLAVE: CLAVE_B }, respuesta(401, '{"message":"Invalid API key ' + CLAVE_B + '"}'));
assert.strictEqual(r.codigo, 1);
assert.match(r.texto, /401/);
assert.doesNotMatch(r.texto, new RegExp(CLAVE_B));
assert.match(r.texto, /\*\*\*/);
r = await correr({ CE_URL: URL_B, CE_CLAVE: CLAVE_B }, async () => {
  throw new Error('fallo de red con ' + CLAVE_B);
});
assert.strictEqual(r.codigo, 1);
assert.doesNotMatch(r.texto, new RegExp(CLAVE_B));
// Sin variables, un configuracion.json ilegible también termina en código 1 (sin traza)
const s2 = salida();
assert.strictEqual(
  await ejecutar({}, { leerCfg: () => { throw new Error('no existe'); }, fetchFn: respuesta(200, '"2026-12-04"'), log: s2.log_, error: s2.error_ }),
  1
);

// 4. La configuración del repositorio cumple las condiciones (apunta al proyecto en uso, Estados Unidos)
const cfg = JSON.parse(fs.readFileSync(path.join(raiz, 'configuracion.json'), 'utf8'));
assert.strictEqual(cfg.supabaseUrl, 'https://xnerfqmjgunqddpwpoep.supabase.co');
assert.match(cfg.supabaseAnonKey, /^sb_publishable_/);

// 5. El flujo de GitHub corre a diario, se puede lanzar a mano, solo lee el repositorio y no usa secretos
const flujo = fs.readFileSync(path.join(raiz, '.github', 'workflows', 'mantener-activo.yml'), 'utf8');
assert.match(flujo, /schedule:\s*\n\s*- cron: '\d+ \d+ \* \* \*'/);
assert.match(flujo, /workflow_dispatch:/);
assert.match(flujo, /contents: read/);
assert.match(flujo, /node scripts\/mantener-activo\.mjs/);
assert.doesNotMatch(flujo, /secrets\./);

// 6. El flujo consulta también el proyecto de prueba con variables (no secretos), en un paso aparte que no oculta el de producción,
//    y fija las acciones por SHA completo de commit. El flujo no lleva ninguna dirección ni clave escrita (todo viene de variables).
assert.match(flujo, /CE_URL: \$\{\{ vars\.CE_PRUEBA_URL \}\}/);
assert.match(flujo, /CE_CLAVE: \$\{\{ vars\.CE_PRUEBA_CLAVE_PUBLICABLE \}\}/);
assert.match(flujo, /!cancelled\(\) && vars\.CE_PRUEBA_URL != '' && vars\.CE_PRUEBA_CLAVE_PUBLICABLE != ''/);
assert.match(flujo, /::warning[^\n]*CE_PRUEBA_URL/);
assert.strictEqual((flujo.match(/node scripts\/mantener-activo\.mjs/g) || []).length, 2);
const usos = [...flujo.matchAll(/^\s*- uses: (\S+)/gm)].map((m) => m[1]);
assert.ok(usos.length >= 2);
for (const u of usos) assert.match(u, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, 'acción sin fijar por SHA: ' + u);
// Cualquier versión mayor (# v4, # v7…): Dependabot sube la versión y su comentario (PR #169, checkout 4 → 7); lo que se exige es el SHA completo.
assert.match(flujo, /actions\/checkout@[0-9a-f]{40} # v\d+/);
assert.match(flujo, /actions\/setup-node@[0-9a-f]{40} # v\d+/);
// El paso de producción no recibe CE_URL ni CE_CLAVE (usa configuracion.json) y el de re-encendido sigue con always()
const pasoProd = flujo.split('- name: ')[1];
assert.match(pasoProd, /Consulta de solo lectura a Supabase/);
assert.doesNotMatch(pasoProd, /CE_URL|CE_CLAVE/);
assert.match(flujo, /if: always\(\)\s*\n\s*env:\s*\n\s*GH_TOKEN/);
assert.doesNotMatch(flujo.replace(/#.*$/gm, ''), /supabase.co|sb_publishable_/); // sin comentarios

console.log(`mantener-activo: ${n} verificaciones correctas`);
