/* Pruebas del robot sobre una Supabase local (docs/backend/E2E_SUPABASE_LOCAL.md): sin red, navegador ni Docker.
   El destino «local» se pide por escrito y solo acepta este equipo; sin él, las guardas de siempre siguen iguales; todo
   script de supabase/ tiene decidido si se instala; el cortafuegos corta los dos dominios; y el flujo no usa secretos. */
import realAssert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  CLAVE_SESION, CUENTAS, FallaGuarda, REF_PRODUCCION, REF_PRUEBA, SUPABASE_PRUEBA, claveSesion, esDestinoLocal, nombraServidorReal,
  nombreBase, revisarConfiguracion
} from './e2e/app-real/comun.mjs';
import { revisarCadenaBd, variablesBackend } from './e2e/app-real/backend-local.mjs';
import { APARTE, APARTE_DEL_INSTALADOR, FUNCIONES, NO_SE_INSTALAN, PUERTOS, URL_LOCAL, VERIFICACION, archivosConSecretos, claveAlAzar, enFalso, planDeInstalacion } from './e2e/app-real/supabase-local.mjs';
import { CADENA, CORTADOS_EN_DNS, DOMINIOS, contarCortados, enDns, reglas } from './e2e/app-real/cortafuegos.mjs';
import { clasificar } from './e2e/app-real/trafico.mjs';
import { revisarSalida } from '../scripts/ensayo-conexion-local.mjs';
import { generar } from '../scripts/generar-instalador.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'ok', 'throws', 'deepStrictEqual', 'match', 'doesNotMatch'])
  assert[k] = (...a) => {
    n++;
    return realAssert[k](...a);
  };
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = f => fs.readFileSync(path.join(RAIZ, f), 'utf8').replace(/\r\n/g, '\n');
const guarda = (fn, re) => assert.throws(fn, e => e instanceof FallaGuarda && re.test(e.message));
const CLAVE = 'sb_publishable_ficticiaDePrueba123';
const LOCAL = { CE_E2E_DESTINO: 'local', CE_PRUEBA_URL: URL_LOCAL, CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE };
const CE_APP = 'postgresql://ce_app.pooler-dev:' + 'a1ficticia0000@127.0.0.1:54329/postgres';

// 1. Destino local: hay que escribirlo y solo acepta este equipo
assert.deepStrictEqual(
  [{}, { CE_E2E_DESTINO: '' }, { CE_E2E_DESTINO: 'prueba' }, { CE_E2E_DESTINO: 'local' }].map(esDestinoLocal),
  [false, false, false, true]
);
guarda(() => esDestinoLocal({ CE_E2E_DESTINO: 'produccion' }), /prueba.*local/);
const c = revisarConfiguracion({ ...LOCAL, CE_E2E_BACKEND_URL: 'http://127.0.0.1:8000' });
assert.deepStrictEqual([c.destino, c.url, c.backend], ['local', URL_LOCAL, 'http://127.0.0.1:8000']);
assert.match(nombreBase(c), /local/);
assert.strictEqual(nombreBase(revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE })), 'control-entes-prueba');
for (const u of ['', SUPABASE_PRUEBA, `https://${REF_PRODUCCION}.supabase.co`, 'http://192.168.1.5:54321', 'http://127.0.0.1:54321.ajeno.org',
  'http://127.0.0.1:54321' + '@ajeno.org', 'https://127.0.0.1:54321', 'http://0.0.0.0:54321', 'http://ejemplo.supabase.co'])
  guarda(() => revisarConfiguracion({ ...LOCAL, CE_PRUEBA_URL: u }), /DETENIDO/);
// Nada más puede nombrar un servidor real, tampoco codificado
for (const extra of [{ CE_E2E_DEPENDENCIA: REF_PRUEBA }, { CE_E2E_DEPENDENCIA: '%7Anyodmfsuqegjhaknggt' },
  { CE_E2E_BACKEND_URL: 'https://control-entes-backend-prueba.onrender.com' }, { CE_E2E_APP_URL: 'http://127.0.0.1:5190/?u=x.supabase.co' }])
  guarda(() => revisarConfiguracion({ ...LOCAL, ...extra }), /servidor real/);
assert.deepStrictEqual(['http://127.0.0.1:54321', 'supabase', '%zz', undefined].map(nombraServidorReal), [false, false, false, false]);

// 2. Sin el destino, las guardas de siempre: una base local se rechaza y la cadena local también
guarda(() => revisarConfiguracion({ ...LOCAL, CE_E2E_DESTINO: '' }), /control-entes-prueba/);
guarda(() => revisarCadenaBd(CE_APP), /pooler compartido/);

// 3. Cadena del backend local: solo ce_app en 127.0.0.1; variables para el JWKS de la Supabase local
assert.strictEqual(revisarCadenaBd(CE_APP, { local: true }).contrasena, 'a1ficticia0000');
assert.ok(revisarCadenaBd('postgresql://ce_app:' + 'x1@127.0.0.1:54322/postgres', { local: true }));
for (const mala of ['', CE_APP.replace('ce_app', 'postgres'), CE_APP.replace('127.0.0.1', '10.0.0.1'), CE_APP + '?host=10.0.0.1', CE_APP + '?sslmode=require',
  CE_APP.replace('/postgres', '/otra'), `postgresql://ce_app.${REF_PRUEBA}:x@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require`])
  guarda(() => revisarCadenaBd(mala, { local: true }), /CE_PRUEBA_BD_URL/);
const v = variablesBackend({ ...LOCAL, CE_E2E_BACKEND_URL: 'http://127.0.0.1:8000', CE_PRUEBA_BD_URL: CE_APP, CE_E2E_CLAVE_ADMIN: 'x' });
assert.deepStrictEqual([v.CE_AUTH_MODO, v.CE_SUPABASE_URL, v.CE_BD_URL, v.CE_ENTORNO], ['jwks', URL_LOCAL, CE_APP, 'prueba']);
assert.ok(!('CE_E2E_CLAVE_ADMIN' in v));

// 4. Sesión del navegador y clasificación del tráfico con la dirección local
assert.deepStrictEqual([claveSesion(URL_LOCAL), CLAVE_SESION], ['sb-127-auth-token', `sb-${REF_PRUEBA}-auth-token`]);
const donde = { backend: 'http://127.0.0.1:8000', supabase: URL_LOCAL };
assert.strictEqual(clasificar('GET', `${URL_LOCAL}/rest/v1/pm_planes?select=*`, donde).clase, 'supabase');
assert.strictEqual(clasificar('GET', 'http://127.0.0.1:8000/api/v1/planes/datos', donde).clase, 'backend');
assert.strictEqual(clasificar('GET', `${SUPABASE_PRUEBA}/rest/v1/pm_planes`, donde).clase, 'ajena', 'la base de prueba real también es ajena');
const robot = leer('tests/e2e/app-real/robot.mjs');
assert.ok(robot.includes("if (cfg.destino === 'local' && ajenos.length)"), 'el navegador solo habla con este equipo');

// 5. La 3.0 construida: con la dirección local y sin la de ninguno de los dos proyectos
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-e2e-local-'));
const app = path.join(tmp, 'app');
fs.mkdirSync(app);
const escribir = t => fs.writeFileSync(path.join(app, 'a.js'), t);
const revisar = () => revisarSalida(app, { debeTraer: URL_LOCAL, prohibidas: [REF_PRODUCCION, REF_PRUEBA] });
escribir(`x("${URL_LOCAL}")`);
assert.strictEqual(revisar(), 1);
for (const [malo, re] of [[URL_LOCAL + REF_PRODUCCION, /PRODUCCIÓN/], [URL_LOCAL + REF_PRUEBA, new RegExp(REF_PRUEBA)], ['x', /no trae la dirección/]]) {
  escribir(malo);
  assert.throws(revisar, re);
}

// 6. Todo script de supabase/ se instala o tiene escrita la razón; uno nuevo sin decidir detiene la preparación
const todos = fs.readdirSync(path.join(RAIZ, 'supabase')).filter(f => /^\d{2}_.+\.sql$/.test(f) && !f.startsWith('00_'));
const plan = planDeInstalacion();
assert.strictEqual(plan.instalador.length + plan.aparte.length + todos.filter(f => f.slice(0, 2) in NO_SE_INSTALAN).length, todos.length);
assert.deepStrictEqual(plan.aparte.map(f => f.slice(0, 2)), APARTE);
// El 37 va en el instalador «como producción» (desde el 27-dic-2026), pero aquí se instala aparte y después: no dos veces
assert.deepStrictEqual(APARTE_DEL_INSTALADOR, ['37']);
assert.ok(!plan.instalador.some(f => f.startsWith('37')), 'el 37 no va en el instalador del robot');
assert.ok(generar({ comoProduccion: true }).includes('37_rol_aplicacion.sql <'), 'el instalador como producción trae el 37');
assert.ok(!generar({ comoProduccion: true, tambienSin: APARTE_DEL_INSTALADOR }).includes('37_rol_aplicacion.sql <'), 'el del robot, no');
assert.ok(leer('tests/e2e/app-real/supabase-local.mjs').includes('generar({ comoProduccion: true, tambienSin: APARTE_DEL_INSTALADOR })'));
assert.ok(['01', '45', '48', '51', '54', '58'].every(x => plan.instalador.some(f => f.startsWith(x))));
guarda(() => planDeInstalacion(todos.filter(f => !f.startsWith('42'))), /Falta un script/);
// Uno que el instalador excluye y aquí nadie decidió (hoy no hay): se simula repitiendo el número de un excluido
assert.ok(leer('tests/e2e/app-real/supabase-local.mjs').includes('if (sueltos.length) throw new FallaGuarda('));
assert.deepStrictEqual(enFalso('a | b\nt | f\n(1 row)', 'a'), ['b']);
assert.deepStrictEqual(enFalso('a | b\nt | t\n(1 row)', 'a'), []);
assert.strictEqual(enFalso('nada', 'a').length, 1);
assert.deepStrictEqual(enFalso('a | b | c\nt |  | f\n(1 row)', 'a'), ['b', 'c'], 'una casilla vacía no es «t»');
assert.deepStrictEqual(enFalso('a | b | c\nt |  | f\n(1 row)', 'a', { vacias: true }), ['c']);
for (const f of plan.aparte) assert.match(leer('supabase/' + f), new RegExp(`\\bas ${VERIFICACION[f.slice(0, 2)]}\\b`));
assert.ok(leer('tests/e2e/app-real/supabase-local.mjs').includes('if (mal.length) throw new Error('), 'una verificación en falso detiene la corrida');

// 7. Configuración de la Supabase local: puertos, PostgreSQL 17, pooler por transacción, registro cerrado y TOTP
const config = JSON.parse(leer('tests/e2e/app-real/supabase-local/config.jsonc').replace(/^\s*\/\/.*$/gm, ''));
assert.deepStrictEqual([config.api.port, config.db.port, config.db.pooler.port], Object.values(PUERTOS));
assert.deepStrictEqual([config.db.major_version, config.db.pooler.enabled, config.db.pooler.pool_mode], [17, true, 'transaction']);
assert.deepStrictEqual([config.auth.enable_signup, config.auth.mfa.totp.verify_enabled], [false, true]);
assert.deepStrictEqual(Object.keys(config.functions), FUNCIONES);

// 8. Contraseñas al azar con la regla de la base; y ninguna queda en los artefactos
assert.ok(claveAlAzar() !== claveAlAzar() && /^(?=.*[a-z])(?=.*\d)[a-z0-9]{32}$/.test(claveAlAzar()));
const clave = claveAlAzar();
fs.mkdirSync(path.join(tmp, 'r', 'sub'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'r', 'limpio.md'), 'plan ficticio');
assert.deepStrictEqual(archivosConSecretos(path.join(tmp, 'r'), [clave]), []);
const sesion = ['eyJhbGciOiJFUzI1NiJ9', 'eyJzdWIiOiIwMDAwMDAwMCJ9', 'x'.repeat(43)].join('.');
for (const t of [`a ${clave} b`, Buffer.from(clave).toString('base64'), sesion, 'sb_' + 'secret_abc']) {
  fs.writeFileSync(path.join(tmp, 'r', 'sub', 'malo.json'), t);
  assert.deepStrictEqual(archivosConSecretos(path.join(tmp, 'r'), [clave]), [path.join('sub', 'malo.json')]);
}
guarda(() => archivosConSecretos(tmp, [undefined]), /No hay secretos/);
fs.rmSync(tmp, { recursive: true, force: true });

// 9. Cortafuegos: DNS exacto (udp y tcp) y SNI de los dos dominios; la cuenta exige que estén todas las reglas
assert.strictEqual(enDns('supabase.co'), '08737570616261736502636f00');
const textos = reglas().map(r => r.join(' '));
assert.deepStrictEqual(DOMINIOS, ['supabase.co', 'onrender.com']);
assert.ok(CORTADOS_EN_DNS.includes('pooler.supabase.com'), 'la base real también se alcanza por su pooler');
for (const d of CORTADOS_EN_DNS)
  for (const p of ['udp', 'tcp']) assert.ok(textos.some(t => t.startsWith(`-p ${p} --dport 53 `) && t.includes(enDns(d)) && t.endsWith('DROP')));
for (const d of DOMINIOS) {
  assert.ok(textos.some(t => t.startsWith('-p tcp --dport 443 ') && t.includes(`--string ${d} -j DROP`)));
}
assert.ok(textos.findIndex(t => t.includes('supabase.com')) < textos.findIndex(t => t.includes('--string supabase.co ')));
const fila = (p, t) => `${String(p).padStart(8)}      100 ${t}       udp  --  *      *       0.0.0.0/0            0.0.0.0/0`;
const listado = (cuentas, quitar = 0) =>
  [`Chain ${CADENA} (2 references)`, ...reglas().slice(quitar).map((r, i) => fila(cuentas[i] ?? 0, r.at(-1)))].join('\n');
assert.strictEqual(contarCortados(listado([])), 0);
assert.strictEqual(contarCortados(listado([2, 0, 0, 0, 0, 1, 7])), 3, 'lo que pasa (supabase.com) no cuenta');
assert.throws(() => contarCortados(listado([], 1)), /reglas/);

// 10. Los scripts se niegan a correr donde no deben
const correr = (f, args, env) =>
  spawnSync(process.execPath, [path.join(RAIZ, 'tests', 'e2e', 'app-real', f), ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: '', ...env } });
for (const orden of ['--preparar', '--instalar', '--cuentas']) {
  const r = correr('supabase-local.mjs', [orden], { CE_E2E_DESTINO: '' });
  assert.ok(r.status === 1 && /CE_E2E_DESTINO=local/.test(r.stderr), orden);
}
const r = correr('cortafuegos.mjs', ['--poner'], {});
assert.ok(r.status === 1 && /Solo corre en GitHub Actions/.test(r.stderr));

// 11. El flujo: solo a mano, sin secretos, acciones por huella, CLI con huella, cortafuegos antes que todo y al final
const flujo = leer('.github/workflows/e2e-app-real-local.yml');
const ordenes = flujo.replace(/^\s*#.*$/gm, '');
assert.match(ordenes, /\non:\n {2}workflow_dispatch:\n(?: {4}.*\n)+\n*permissions:\n {2}contents: read\n/);
assert.ok(!/secrets\.|pull_request|schedule:|\bpush:/.test(ordenes), 'el flujo solo corre a mano y sin secretos');
for (const t of [REF_PRODUCCION, REF_PRUEBA, 'onrender.com:']) assert.ok(!ordenes.includes(t), t);
for (const [, accion] of ordenes.matchAll(/uses: (\S+)/g)) assert.match(accion, /@[0-9a-f]{40}$/);
assert.match(ordenes, /SUPABASE_CLI_SHA256: '[0-9a-f]{64}'/);
assert.ok(ordenes.includes('sha256sum -c -'));
assert.match(ordenes, /\n {6}CE_E2E_DESTINO: local\n/);
const lugar = t => {
  assert.ok(ordenes.includes(t), t);
  return ordenes.indexOf(t);
};
const orden = ['cortafuegos.mjs --poner', 'supabase start', '--instalar', '--cuentas', 'revisar-entorno.mjs\n', 'vite.js build', 'robot.mjs',
  'cortafuegos.mjs --comprobar', '--revisar-artefactos', 'upload-artifact'].map(lugar);
assert.deepStrictEqual(orden, [...orden].sort((a, b) => a - b));
const pasos = ordenes.split(/\n(?= {6}- )/);
for (const t of ['--comprobar', '--revisar-artefactos']) assert.match(pasos.find(p => p.includes(t)), /if: \$\{\{ always\(\) \}\}/);
assert.ok(CUENTAS.every(x => x.correo.endsWith('@ficticio.test')));

console.log(`e2e-supabase-local: ${n} comprobaciones OK`);
