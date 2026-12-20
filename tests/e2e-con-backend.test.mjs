/* Pruebas del modo «con backend» del robot de la app real (tests/e2e/app-real/trafico.mjs, backend-local.mjs y
   recorrido-backend.mjs; docs/backend/GUIA_ENSAYO_CONEXION_LOCAL.md §9). Sin red, sin navegador y sin base. Lo que se
   comprueba: que una corrida «en verde» no pueda pasar si algún dato fue directo a Supabase, que las listas copien lo que
   dicen la 3.0 y el backend, que nada apunte a producción y que el flujo lo deje apagado por defecto.
   `node tests/e2e-con-backend.test.mjs` (npm test). */
import realAssert from 'node:assert';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FallaGuarda,
  REF_PRODUCCION,
  REF_PRUEBA,
  SUPABASE_PRUEBA,
  problemaEventosCuenta,
  revisarConfiguracion
} from './e2e/app-real/comun.mjs';
import { ordenesOcultar, revisarCadenaBd, variablesBackend } from './e2e/app-real/backend-local.mjs';
import { PANTALLAS, recorrerPantallas, tablaTiempos } from './e2e/app-real/recorrido-backend.mjs';
import {
  ESCRITURAS_DEL_ROBOT,
  GRUPOS,
  LECTURAS_CONDICIONALES,
  LECTURAS_POST,
  MODULOS,
  clasificar,
  contarPorModulo,
  contarRegistroServidor,
  observar,
  plantilla,
  porFueraSinTerminar,
  problemasDeTrafico,
  sinPermiso,
  tablaTrafico
} from './e2e/app-real/trafico.mjs';

let n = 0;
const assert = {};
for (const k of ['strictEqual', 'ok', 'throws', 'rejects', 'deepStrictEqual', 'match', 'doesNotMatch'])
  assert[k] = (...a) => {
    n++;
    return realAssert[k](...a);
  };
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const leer = r => fs.readFileSync(path.join(RAIZ, r), 'utf8');
const guarda = (fn, re) => assert.throws(fn, e => e instanceof FallaGuarda && re.test(e.message));
const CLAVE = 'sb_publishable_ficticiaDePrueba123';
const BACKEND = 'http://127.0.0.1:8000';
const ENTORNO = { CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_E2E_BACKEND_URL: BACKEND };

// 1. Guardas: el backend del robot solo en este equipo; la cadena solo de ce_app en control-entes-prueba
assert.strictEqual(revisarConfiguracion(ENTORNO).backend, BACKEND);
assert.strictEqual(
  'backend' in revisarConfiguracion({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_E2E_BACKEND_URL: '' }),
  false,
  'vacía = sin backend'
);
for (const url of [
  'https://control-entes-backend-prueba.onrender.com',
  'http://localhost:8000',
  BACKEND + '/',
  BACKEND + '@ajeno.example',
  'https://127.0.0.1:8000'
])
  guarda(() => revisarConfiguracion({ ...ENTORNO, CE_E2E_BACKEND_URL: url }), /mismo equipo/);
guarda(
  () => revisarConfiguracion({ ...ENTORNO, CE_E2E_BACKEND_URL: `https://${REF_PRODUCCION}.supabase.co` }),
  /PRODUCCIÓN/
);

const PASE = 'pase%21ficticio';
const cadena = (o = {}) => {
  const d = {
    usuario: `ce_app.${REF_PRUEBA}`,
    pase: PASE,
    servidor: 'aws-0-us-east-1.pooler.supabase.com:6543',
    base: 'postgres',
    opciones: '?sslmode=require',
    ...o
  };
  return ['postgresql:', '', `${d.usuario}:${d.pase}@${d.servidor}`, d.base].join('/') + d.opciones;
};
assert.deepStrictEqual(revisarCadenaBd(` ${cadena()}\n`), { cadena: cadena(), contrasena: PASE });
guarda(() => revisarCadenaBd(undefined), /falta el secreto/);
guarda(() => revisarCadenaBd(cadena({ usuario: `ce_app.${REF_PRODUCCION}` })), /PRODUCCIÓN/);
guarda(() => revisarCadenaBd(cadena({ usuario: `ce_app.${REF_PRODUCCION.toUpperCase()}` })), /PRODUCCIÓN/);
guarda(() => revisarCadenaBd(cadena({ usuario: 'ce_app.%78' + REF_PRODUCCION.slice(1) })), /PRODUCCIÓN/);
guarda(
  () => revisarCadenaBd(cadena({ opciones: `?sslmode=require&options=${REF_PRODUCCION}` })),
  /PRODUCCIÓN/
);
guarda(() => revisarCadenaBd(cadena({ usuario: `postgres.${REF_PRUEBA}` })), /ce_app/);
for (const mala of [
  { servidor: 'aws-0-us-east-1.pooler.supabase.com:5432' },
  { servidor: `db.${REF_PRUEBA}.supabase.co:6543` },
  { servidor: 'ajeno.example,aws-0-us-east-1.pooler.supabase.com:6543' },
  { servidor: 'ajeno.example%2Caws-0.pooler.supabase.com:6543' },
  { base: 'otra' },
  { pase: '' }
])
  guarda(() => revisarCadenaBd(cadena(mala)), /pooler compartido/);
for (const opciones of [
  '',
  '?sslmode=prefer',
  '?sslmode=require&host=ajeno.example',
  '?sslmode=require&sslmode=disable'
])
  guarda(() => revisarCadenaBd(cadena({ opciones })), /sslmode/);
for (const mala of [cadena({ base: 'otra' }), cadena({ opciones: '' }), cadena({ usuario: 'otro' })])
  try {
    revisarCadenaBd(mala);
  } catch (e) {
    assert.ok(!e.message.includes(PASE) && !e.message.includes('aws-0'), 'el mensaje no muestra la cadena');
  }

// 2. Variables del backend: las que existen en el código del backend, con los 4 grupos completos y sin secretos del robot
const v = variablesBackend({
  ...ENTORNO,
  CE_PRUEBA_BD_URL: cadena(),
  CE_E2E_CLAVE_ADMIN: 'x',
  CE_E2E_TOTP_ADMIN: 'x',
  CE_MONITOR_MODO: 'encendido',
  PATH: '/bin',
  GITHUB_SHA: 'a'.repeat(40),
  GITHUB_TOKEN: 'x'
});
assert.deepStrictEqual(v, {
  PATH: '/bin',
  PYTHONUNBUFFERED: '1',
  PYTHONUTF8: '1',
  CE_ENTORNO: 'prueba',
  CE_AUTH_MODO: 'jwks',
  CE_SUPABASE_URL: SUPABASE_PRUEBA,
  CE_SUPABASE_CLAVE_PUBLICABLE: CLAVE,
  CE_ALMACEN_MODO: 'supabase',
  CE_FUNCIONES_MODO: 'supabase',
  CE_ORIGENES_PERMITIDOS: 'http://127.0.0.1:5190',
  CE_GRUPOS_API: 'lectura:completo,requerimientos:completo,planes:completo,sistema_cuentas:completo',
  CE_GIT_COMMIT: 'a'.repeat(40),
  CE_BD_URL: cadena()
});
const configPy =
  leer('backend/src/control_entes/core/config.py') + leer('backend/src/control_entes/core/auth_config.py');
for (const nombre of Object.keys(v).filter(k => k.startsWith('CE_')))
  assert.ok(configPy.includes(`"${nombre}"`), `${nombre} existe en el backend`);
assert.strictEqual('CE_BD_URL' in variablesBackend(ENTORNO, { conBase: false }), false);
guarda(() => variablesBackend(ENTORNO), /falta el secreto/);
guarda(
  () => variablesBackend({ CE_PRUEBA_CLAVE_PUBLICABLE: CLAVE, CE_PRUEBA_BD_URL: cadena() }),
  /CE_E2E_BACKEND_URL/
);
guarda(
  () => variablesBackend({ ...ENTORNO, CE_PRUEBA_URL: `https://${REF_PRODUCCION}.supabase.co` }),
  /PRODUCCIÓN/
);

// 3. Las listas copian lo que dicen la 3.0 y el contrato del backend
const interruptorTs = leer('frontend/src/datos/api/interruptor.ts');
const bloque = /export const GRUPOS[^=]*= \{([\s\S]*?)\n\};/.exec(interruptorTs)[1];
assert.deepStrictEqual(
  Object.fromEntries(
    [...bloque.matchAll(/(\w+): \[([^\]]*)\]/g)].map(m => [
      m[1],
      [...m[2].matchAll(/'(\w+)'/g)].map(x => x[1])
    ])
  ),
  GRUPOS
);
assert.strictEqual(MODULOS.length, 10);
const contrato = JSON.parse(leer('backend/openapi.json')).paths;
const operaciones = new Set(
  Object.entries(contrato).flatMap(([r, ms]) =>
    Object.keys(ms).map(m => `${m.toUpperCase()} ${r.replace('/api/v1', '').replace(/\{\w+\}/g, '{id}')}`)
  )
);
for (const [, metodo, ruta] of ESCRITURAS_DEL_ROBOT)
  assert.ok(operaciones.has(`${metodo} ${ruta}`), `${metodo} ${ruta} existe en el contrato`);
for (const r of LECTURAS_POST) assert.ok(operaciones.has('POST ' + r), r);
for (const r of Object.keys(contrato).filter(x => x.startsWith('/api/v1/'))) {
  const modulo = r.split('/')[3];
  assert.ok(
    [...MODULOS, 'identidad', 'interruptor'].includes(modulo),
    `el módulo de ${r} es su primer segmento`
  );
}
// Todo POST que la 3.0 marca como lectura o repetible está en la lista (o es registrarError, que no es de datos)
const apiTs = leer('frontend/src/datos/api/index.ts');
const llamadas = [
  ...apiTs.matchAll(/c\.pedir(?:<[^(]*>)?\(\s*'POST',\s*'([^']+)'(?:,\s*(\{[\s\S]*?\n? *\}))?\s*\)/g)
];
for (const [, ruta, opciones] of llamadas.filter(m => /lectura: true|repetible: true/.test(m[2] || '')))
  if (ruta !== '/sistema/errores')
    assert.ok(LECTURAS_POST.includes(ruta), `${ruta} es lectura en la 3.0: ${opciones.slice(0, 40)}`);
// Las lecturas condicionales (las únicas que pueden contestar 304) son las de la 3.0
assert.deepStrictEqual(
  [...apiTs.matchAll(/'GET',\s*'([^']+)',\s*\{\s*condicional: true/g)].map(m => m[1]),
  LECTURAS_CONDICIONALES
);
assert.strictEqual((apiTs.match(/condicional: true/g) || []).length, LECTURAS_CONDICIONALES.length);
// Cada caso con escrituras existe en el robot, y cada tabla o función que usa la 3.0 tiene módulo conocido
const robot = leer('tests/e2e/app-real/robot.mjs');
for (const [caso] of ESCRITURAS_DEL_ROBOT) assert.ok(robot.includes(`  ['${caso}', '`), `caso ${caso}`);
const supabaseTs = leer('frontend/src/datos/supabase/index.ts');
const C = (metodo, url) => clasificar(metodo, url, { backend: BACKEND });
const SB = SUPABASE_PRUEBA;
for (const [, tabla] of supabaseTs.matchAll(/(?<!storage\s*)\.from\('(\w+)'(?: as [^)]*)?\)/g))
  if (!['plantillas', 'respaldos', 'soportes', 'archivo'].includes(tabla))
    assert.ok(MODULOS.includes(C('GET', `${SB}/rest/v1/${tabla}?select=x`).modulo), `tabla ${tabla}`);
for (const [, f] of supabaseTs.matchAll(/\.rpc\(\s*'(\w+)'/g))
  if (f !== 'registrar_error_app')
    assert.ok(MODULOS.includes(C('POST', `${SB}/rest/v1/rpc/${f}`).modulo), `función ${f}`);
// Las pantallas del recorrido existen en el menú del Super administrador y cubren los 10 módulos
const menu = leer('frontend/src/dominio/menu.ts');
for (const [texto, ruta] of PANTALLAS) assert.ok(menu.includes(`id: '${ruta}', texto: '${texto}'`), texto);
assert.deepStrictEqual([...new Set(PANTALLAS.flatMap(p => p[2]))].sort(), [...MODULOS].sort());

// 4. Clasificación de cada petición
const ID = '3f2b8c1e-1111-4222-8333-444455556666';
assert.strictEqual(plantilla(`/planes/${ID}/plan-firmado`), '/planes/{id}/plan-firmado');
assert.strictEqual(
  plantilla('/sistema/respaldos/respaldo_2026-12-18_2300.json.gz/enlace'),
  '/sistema/respaldos/{id}/enlace'
);
assert.deepStrictEqual(C('POST', `${BACKEND}/api/v1/requerimientos/41/cierre`), {
  clase: 'backend',
  modulo: 'requerimientos',
  ruta: '/requerimientos/{id}/cierre',
  lectura: false
});
assert.deepStrictEqual(C('GET', `${BACKEND}/api/v1/requerimientos?vigencia=2026`), {
  clase: 'backend',
  modulo: 'requerimientos',
  ruta: '/requerimientos',
  lectura: true
});
assert.strictEqual(C('POST', `${BACKEND}/api/v1/auditoria/verificar`).lectura, true);
assert.strictEqual(C('GET', `${BACKEND}/api/v1/interruptor`).clase, 'interruptor');
assert.strictEqual(
  C('OPTIONS', `${BACKEND}/api/v1/cuentas`),
  null,
  'la consulta previa de CORS no es una lectura'
);
assert.strictEqual(C('GET', 'http://127.0.0.1:5190/index.html'), null);
assert.strictEqual(
  C('GET', 'http://127.0.0.1:8001/api/v1/cuentas'),
  null,
  'otro servidor no cuenta como backend'
);
// Producción, otro proyecto de Supabase o Render: nunca pasan inadvertidos (antes se descartaban como «no es de datos»)
for (const servidor of [
  `${REF_PRODUCCION}.supabase.co`,
  'otroproyecto.supabase.co',
  'control-entes-backend-prueba.onrender.com'
])
  assert.deepStrictEqual(C('GET', `https://${servidor}/rest/v1/requerimientos`), {
    clase: 'ajena',
    modulo: 'desconocido',
    ruta: servidor,
    lectura: false
  });
assert.strictEqual(C('GET', 'https://supabase.co.ajeno.example/x'), null);
const clase = (m, r) => {
  const c = C(m, SB + r);
  return `${c.clase} ${c.modulo}`;
};
assert.strictEqual(clase('POST', '/auth/v1/token?grant_type=password'), 'auth auth');
assert.strictEqual(clase('GET', `/rest/v1/profiles?select=*&id=eq.${ID}`), 'identidad identidad');
assert.strictEqual(clase('POST', '/rest/v1/accesos'), 'identidad identidad');
assert.strictEqual(clase('GET', '/rest/v1/accesos?select=user_id%2Ccreated_at'), 'supabase actividad');
assert.strictEqual(clase('GET', '/rest/v1/profiles?select=*&order=email.asc'), 'supabase cuentas');
assert.strictEqual(
  clase('GET', '/rest/v1/profiles?select=id%2Cemail%2Crol%2Cdependencia_id%2Cactivo&order=email.asc'),
  'supabase actividad'
);
assert.strictEqual(clase('PATCH', `/rest/v1/profiles?id=eq.${ID}&select=id`), 'supabase cuentas');
assert.strictEqual(clase('GET', '/rest/v1/config?select=*&id=eq.1'), 'supabase sistema');
assert.strictEqual(
  clase('GET', '/rest/v1/config?select=dias_rojo%2Ccorreo_disciplinario&id=eq.1'),
  'supabase catalogos'
);
assert.strictEqual(
  clase('GET', '/rest/v1/historico_requerimientos?select=vigencia%2Cente'),
  'supabase historico'
);
assert.strictEqual(
  clase('GET', '/rest/v1/historico_requerimientos?select=organismo%2Ctipo_organismo'),
  'supabase directorio'
);
assert.strictEqual(
  clase('GET', '/rest/v1/tabla_nueva?select=*'),
  'supabase desconocido',
  'lo desconocido también es una falla'
);
assert.strictEqual(clase('POST', '/functions/v1/gestion-cuentas'), 'supabase cuentas');
assert.strictEqual(clase('POST', '/storage/v1/object/soportes/2026/x.pdf'), 'supabase requerimientos');
assert.strictEqual(
  clase('POST', '/storage/v1/object/sign/soportes/x.pdf'),
  'supabase requerimientos',
  'pedir el enlace sí es del módulo'
);
assert.strictEqual(clase('GET', '/storage/v1/object/sign/soportes/x.pdf?token=t'), 'enlace_firmado archivos');
assert.strictEqual(
  clase('PUT', '/storage/v1/object/sign/soportes/x.pdf?token=t'),
  'supabase requerimientos',
  'solo ABRIR un enlace firmado queda por fuera'
);
assert.strictEqual(clase('POST', '/rest/v1/rpc/registrar_error_app'), 'vuelta sistema');

// 5. La decisión: una corrida perfecta pasa y CADA forma de ir por fuera del backend la hace fallar
const bueno = [];
const reg = (metodo, url, estado = 200, o = {}) => ({
  ...C(metodo, url),
  metodo,
  estado,
  cuenta: 'admin',
  caso: 'modulos',
  t: 0,
  ...o
});
bueno.push(reg('GET', `${BACKEND}/api/v1/interruptor`));
for (const m of MODULOS) bueno.push(reg('GET', `${BACKEND}/api/v1/${m}/x`));
for (const [caso, metodo, ruta, veces] of ESCRITURAS_DEL_ROBOT)
  for (let i = 0; i < veces; i++)
    bueno.push(reg(metodo, `${BACKEND}/api/v1${ruta.replace('{id}', String(i + 1))}`, 200, { caso }));
bueno.push(reg('GET', `${BACKEND}/api/v1/requerimientos`, 200, { cuenta: 'enlace' }));
bueno.push(
  reg('POST', `${SB}/auth/v1/token`),
  reg('GET', `${SB}/rest/v1/profiles?select=*&id=eq.${ID}`),
  reg('POST', `${SB}/rest/v1/accesos`, 201)
);
bueno.push(reg('GET', `${BACKEND}/api/v1/actividad/notificaciones`, 403, { cuenta: 'enlace' }));
bueno.push(reg('GET', `${BACKEND}/api/v1/planes/datos`, 0, { error: 'net::ERR_ABORTED' }));
const enServidor = { porModulo: Object.fromEntries(MODULOS.map(m => [m, 50])), errores: 0 };
const opciones = { cuentas: ['admin', 'enlace'], servidor: enServidor };
assert.deepStrictEqual(problemasDeTrafico(bueno, opciones), []);
const falla = (registros, re, o = opciones) => {
  const p = problemasDeTrafico(registros, o);
  assert.ok(
    p.some(x => re.test(x)),
    `${re}: ${p.join(' · ') || 'no vio nada'}`
  );
};
for (const m of MODULOS)
  falla(
    bueno.filter(r => !(r.modulo === m && r.lectura)),
    new RegExp(`^${m}: ninguna lectura`)
  );
for (const m of MODULOS)
  falla(
    bueno.map(r => (r.modulo === m && r.lectura ? { ...r, estado: 403 } : r)),
    new RegExp(`^${m}: ninguna lectura`)
  );
for (const [caso, metodo, ruta] of ESCRITURAS_DEL_ROBOT) {
  const i = bueno.findIndex(r => r.caso === caso && r.metodo === metodo && r.ruta === ruta);
  falla(
    bueno.filter((_, k) => k !== i),
    new RegExp(`^escritura ${metodo} ${ruta.replace(/[{}]/g, '\\$&')} `)
  );
  falla(
    bueno.map((r, k) => (k === i ? { ...r, caso: 'otro' } : r)),
    new RegExp(`^escritura ${metodo}`)
  );
}
falla(bueno, /la cuenta ci no leyó nada/, { ...opciones, cuentas: ['admin', 'enlace', 'ci'] });
falla(
  [...bueno, reg('GET', `${SB}/rest/v1/pm_planes?select=*`)],
  /directo a Supabase: planes GET \/rest\/v1\/pm_planes \(1\)/
);
falla([...bueno, reg('POST', `${SB}/rest/v1/directorio`, 403)], /directo a Supabase: directorio POST/);
falla([...bueno, reg('GET', `${SB}/rest/v1/tabla_nueva`)], /directo a Supabase: desconocido/);
falla([...bueno, reg('POST', `${SB}/rest/v1/rpc/registrar_error_app`, 204)], /avisos de vuelta/);
falla(
  [...bueno, reg('GET', `https://${REF_PRODUCCION}.supabase.co/rest/v1/requerimientos`)],
  new RegExp(`otro servidor de datos: GET ${REF_PRODUCCION}`)
);
falla(
  [...bueno, reg('PUT', `${BACKEND}/api/v1/directorio/responsables`, 403)],
  /con error: PUT \/directorio\/responsables → 403/
);
assert.strictEqual(sinPermiso(bueno), 'enlace GET /actividad/notificaciones (1)');
assert.strictEqual(sinPermiso([]), 'ninguna');
for (const estado of [400, 401, 404, 405, 409, 413, 422, 429, 500, 502, 503])
  falla(
    [...bueno, reg('GET', `${BACKEND}/api/v1/cuentas`, estado)],
    new RegExp(`con error: GET /cuentas → ${estado}`)
  );
falla(
  [...bueno, reg('GET', `${BACKEND}/api/v1/cuentas`, 0, { error: 'net::ERR_CONNECTION_REFUSED' })],
  /ERR_CONNECTION_REFUSED/
);
// 304: correcto SOLO en el histórico y con la lista ya en la página; en otra ruta, o sin lista previa, se señala
const historico304 = o => reg('GET', `${BACKEND}/api/v1/historico/radicados`, 304, o);
assert.deepStrictEqual(problemasDeTrafico([...bueno, historico304({ recordada: true })], opciones), []);
falla([...bueno, historico304({})], /con error: GET \/historico\/radicados → 304/);
falla([...bueno, reg('GET', `${BACKEND}/api/v1/cuentas`, 304)], /con error: GET \/cuentas → 304/);
assert.deepStrictEqual(contarPorModulo([historico304({ recordada: true }), historico304({})]), [
  { modulo: 'historico', metodo: 'GET', ok: 1, sinPermiso: 0, canceladas: 0, otras: 1, codigos: { 304: 2 } }
]);
falla(
  bueno.filter(r => r.clase !== 'interruptor'),
  /nunca leyó el interruptor/
);
falla([...bueno, reg('GET', `${BACKEND}/api/v1/interruptor`, 503)], /interruptor con error: 503/);
falla(bueno, /planes: el navegador cuenta \d+ .* del servidor 0/, {
  ...opciones,
  servidor: { porModulo: { ...enServidor.porModulo, planes: 0 }, errores: 0 }
});
falla(bueno, /2 errores no controlados/, { ...opciones, servidor: { ...enServidor, errores: 2 } });
assert.ok(
  problemasDeTrafico([], opciones).length >= 10 + ESCRITURAS_DEL_ROBOT.length,
  'sin peticiones, nada queda demostrado'
);
const t = contarPorModulo(bueno);
assert.deepStrictEqual(
  t.find(f => f.modulo === 'cuentas' && f.metodo === 'PATCH'),
  { modulo: 'cuentas', metodo: 'PATCH', ok: 2, sinPermiso: 0, canceladas: 0, otras: 0, codigos: { 200: 2 } }
);
assert.ok(tablaTrafico(bueno).includes('| actividad | GET | 1 | 1 | 0 | 0 |'));
assert.ok(tablaTrafico(bueno).includes('| planes | GET | 1 | 0 | 1 | 0 |'));
assert.ok(!JSON.stringify(bueno).includes(ID), 'los registros no guardan identificadores');

// 6. Registro del servidor: líneas JSON de registro.py, sin contar errores ni consultas previas
const linea = o => JSON.stringify({ evento: 'peticion', metodo: 'GET', estado: 200, ...o });
assert.deepStrictEqual(
  contarRegistroServidor(
    [
      'INFO:     Uvicorn running',
      linea({ ruta: '/api/v1/planes/datos' }),
      linea({ ruta: '/api/v1/planes/{plan_id}', metodo: 'PUT', estado: 204 }),
      linea({ ruta: '/api/v1/planes/datos', estado: 503 }),
      linea({ ruta: '/api/v1/historico/radicados', estado: 304 }),
      linea({ ruta: '/api/v1/historico/radicados', estado: 304, metodo: 'POST' }),
      linea({ ruta: '/api/v1/cuentas', estado: 304 }),
      linea({ ruta: '/api/v1/cuentas', metodo: 'OPTIONS' }),
      linea({ ruta: '/salud' }),
      linea({ ruta: '(sin_ruta)' }),
      '{"evento": "error_no_controlado"}',
      '{roto'
    ].join('\n')
  ),
  { porModulo: { planes: 2, historico: 1 }, errores: 1 }
);

// 7. Observador: anota respuestas, fallas de red y avisos de la consola, y nunca intercepta
{
  const contexto = new EventEmitter();
  contexto.route = () => realAssert.fail('observar no debe interceptar');
  const registros = [];
  let caso = 'excel';
  observar(contexto, { cuenta: 'ci', caso: () => caso, registros, backend: BACKEND, ahora: () => 7 });
  const pedido = (m, u) => ({
    method: () => m,
    url: () => u,
    failure: () => ({ errorText: 'net::ERR_FAILED' })
  });
  contexto.emit('response', { request: () => pedido('GET', `${BACKEND}/api/v1/cuentas`), status: () => 200 });
  contexto.emit('response', {
    request: () => pedido('GET', 'http://127.0.0.1:5190/assets/app.js'),
    status: () => 200
  });
  caso = 'cuentas';
  contexto.emit('requestfailed', pedido('POST', `${BACKEND}/api/v1/cuentas/acciones`));
  contexto.emit('console', { text: () => '[backend] planes.datos: estado 503; vuelve a Supabase directo' });
  contexto.emit('console', { text: () => 'otro mensaje' });
  assert.deepStrictEqual(
    registros.map(r => [r.clase, r.modulo, r.estado, r.caso, r.cuenta, r.t]),
    [
      ['backend', 'cuentas', 200, 'excel', 'ci', 7],
      ['backend', 'cuentas', 0, 'cuentas', 'ci', 7],
      ['vuelta', 'planes', 0, 'cuentas', 'ci', 7]
    ]
  );
  assert.strictEqual(registros[1].error, 'net::ERR_FAILED');
  // El texto que busca en la consola es el que escribe la 3.0
  assert.ok(
    leer('frontend/src/datos/api/combinar.ts').includes(
      'avisoEnConsola(`[backend] ${a.modulo}.${a.operacion}: ${a.motivo}; vuelve a Supabase directo`)'
    )
  );
}

// 7b. Una petición directa a Supabase que aún no tiene respuesta al revisar también cuenta
{
  const contexto = new EventEmitter();
  const registros = [];
  const enVuelo = new Map();
  const caso = () => 'modulos';
  observar(contexto, { cuenta: 'admin', caso, registros, enVuelo, backend: BACKEND, ahora: () => 1 });
  const pedido = (m, u) => ({
    method: () => m,
    url: () => u,
    failure: () => null,
    isNavigationRequest: () => false
  });
  const directa = pedido('GET', `${SB}/rest/v1/pm_planes?select=*`);
  const delBackend = pedido('GET', `${BACKEND}/api/v1/cuentas`);
  for (const r of [directa, delBackend, pedido('GET', 'http://127.0.0.1:5190/app.js')])
    contexto.emit('request', r);
  assert.strictEqual(enVuelo.size, 2);
  let esperas = 0;
  const rapido = { limiteMs: 300, esperar: async () => esperas++ };
  const pendientes = await porFueraSinTerminar(enVuelo, rapido);
  assert.strictEqual(esperas, 4, 'medio segundo siempre y después hasta el límite');
  assert.deepStrictEqual(
    pendientes.map(r => [r.clase, r.modulo, r.error]),
    [['supabase', 'planes', 'sin terminar']]
  );
  falla([...bueno, ...pendientes], /directo a Supabase: planes GET/);
  contexto.emit('response', { request: () => directa, status: () => 200 });
  contexto.emit('requestfailed', delBackend);
  assert.strictEqual(enVuelo.size, 0);
  assert.deepStrictEqual(await porFueraSinTerminar(enVuelo, rapido), []);
  assert.strictEqual(esperas, 5, 'sin peticiones en curso, solo el medio segundo');
  assert.strictEqual(registros.length, 2);
}

// 7c. 304 con lista previa, la misma petición avisada dos veces (204 y 304) y la recarga, que borra lo recordado
{
  const contexto = new EventEmitter();
  const registros = [];
  observar(contexto, { cuenta: 'admin', caso: () => 'x', registros, backend: BACKEND, ahora: () => 1 });
  const pedir = (m, u, estado, { navega = false, cortada = false } = {}) => {
    const p = {
      method: () => m,
      url: () => u,
      failure: () => ({ errorText: 'net::ERR_ABORTED' }),
      isNavigationRequest: () => navega
    };
    contexto.emit('request', p);
    if (estado) contexto.emit('response', { request: () => p, status: () => estado });
    if (cortada) contexto.emit('requestfailed', p);
    return registros.splice(0).map(r => [r.estado, r.recordada ?? false]);
  };
  const HIST = `${BACKEND}/api/v1/historico/radicados`;
  assert.deepStrictEqual(pedir('GET', HIST, 304), [[304, false]], 'sin lista previa');
  assert.deepStrictEqual(pedir('GET', HIST + '?vigencia=2026', 200), [[200, false]]);
  assert.deepStrictEqual(pedir('GET', HIST, 304), [[304, false]], 'otra vigencia no es la lista completa');
  assert.deepStrictEqual(pedir('GET', HIST, 200), [[200, false]]);
  assert.deepStrictEqual(pedir('GET', HIST, 304, { cortada: true }), [[304, true]], 'un solo registro');
  assert.deepStrictEqual(pedir('GET', `${BACKEND}/api/v1/cuentas`, 200), [[200, false]]);
  assert.deepStrictEqual(pedir('GET', `${BACKEND}/api/v1/cuentas`, 304), [[304, false]], 'otra ruta');
  assert.deepStrictEqual(pedir('PATCH', `${BACKEND}/api/v1/cuentas/1`, 204, { cortada: true }), [
    [204, false]
  ]);
  assert.deepStrictEqual(
    pedir('GET', `${BACKEND}/api/v1/planes/datos`, 200, { cortada: true }),
    [
      [200, false],
      [0, false]
    ],
    'un cuerpo cortado a medias sí se ve'
  );
  assert.deepStrictEqual(pedir('GET', `${BACKEND}/api/v1/cuentas`, 0, { cortada: true }), [[0, false]]);
  pedir('GET', `${SB}/storage/v1/object/sign/soportes/x.pdf?token=t`, 200, { navega: true });
  assert.deepStrictEqual(pedir('GET', HIST, 304), [[304, true]], 'abrir un PDF en otra pestaña no la borra');
  pedir('GET', 'http://127.0.0.1:5190/', 200, { navega: true });
  assert.deepStrictEqual(pedir('GET', HIST, 304), [[304, false]], 'recargar la borra');
}

// 8. Recorrido: exige lecturas NUEVAS por el camino pedido y delata la pantalla que no las hizo
{
  let reloj = 0;
  const registros = [reg('GET', `${BACKEND}/api/v1/cuentas`)]; // una lectura vieja no sirve
  const pagina = {
    waitForTimeout: async ms => (reloj += ms),
    locator: () => ({ innerText: async () => pagina.texto }),
    texto: 'Cuentas'
  };
  const pantallas = [['Cuentas y roles', 'cuentas', ['cuentas']]];
  const correr = (clasePedida, alIr) =>
    recorrerPantallas(pagina, {
      ir: async () => alIr(),
      registros,
      cuenta: 'admin',
      clase: clasePedida,
      pantallas,
      limiteMs: 1000,
      ahora: () => reloj
    });
  const buena = () => {
    reloj += 40;
    registros.push(reg('GET', `${BACKEND}/api/v1/cuentas`, 200, { t: reloj }));
  };
  assert.deepStrictEqual(await correr('backend', buena), [
    { pantalla: 'Cuentas y roles', modulos: ['cuentas'], ms: 40 }
  ]);
  await assert.rejects(
    correr('backend', () => {}),
    /no hubo lectura por backend de cuentas \(se vio: nada\)/
  );
  await assert.rejects(correr('supabase', buena), /no hubo lectura por supabase/);
  await assert.rejects(
    correr('backend', () => registros.push(reg('GET', `${BACKEND}/api/v1/cuentas`, 503))),
    /backend:cuentas:503/
  );
  await assert.rejects(
    correr('backend', () => registros.push(reg('GET', `${BACKEND}/api/v1/cuentas`, 200, { cuenta: 'ci' }))),
    /no hubo lectura/
  );
  pagina.texto = 'No se pudo cargar la lista';
  await assert.rejects(correr('backend', buena), /muestra: No se pudo cargar/);
  assert.match(
    tablaTiempos(
      [
        { pantalla: 'A', ms: 5 },
        { pantalla: 'B', ms: 6 }
      ],
      [{ pantalla: 'A', ms: 9 }]
    ),
    /\| A \| 5 \| 9 \|\n\| B \| 6 \| — \|/
  );
}

// 9. El robot: los tres casos nuevos solo con backend, en orden, y la vuelta atrás después de la demostración
const sinComentarios = x => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const robotSC = sinComentarios(robot);
assert.match(
  robotSC,
  /\.\.\.\(cfg\.backend\n\s+\? \[\n\s+\['modulos'[\s\S]*?\['trafico'[^\n]*\['ingreso'\]\],\n\s+\['vuelta'[\s\S]*?\]\n\s+: \[\]\),\n\s+\['limpieza'/
);
assert.ok(
  robotSC.indexOf("['cuentas', '6.") < robotSC.indexOf("['modulos', '8."),
  'primero los casos de siempre'
);
assert.match(robotSC, /if \(cfg\.backend\) observar\(contexto/);
assert.ok(
  robotSC.indexOf('observar(contexto') < robotSC.indexOf('contexto.newPage()'),
  'observa desde la primera petición'
);
assert.match(robotSC, /observar\(contexto, \{[^\n]*enVuelo: ctx\.enVuelo/);
assert.match(
  robotSC,
  /const pendientes = await porFueraSinTerminar\(ctx\.enVuelo\);[\s\S]*?problemasDeTrafico\(\[\.\.\.ctx\.registros, \.\.\.pendientes\]/
);
assert.match(robotSC, /comprobar\(!problemas\.length, problemas\.join/);
assert.strictEqual((robotSC.match(/\.route\(/g) || []).length, 1, 'solo se intercepta el aviso de la vuelta');
assert.ok(
  robotSC.indexOf('async function vueltaAtras') < robotSC.indexOf('.route('),
  'y solo en la vuelta atrás'
);
assert.ok(robotSC.indexOf('    ctx.caso = id;') > 0, 'cada petición queda con su caso');
assert.match(
  robotSC,
  /\n {2}\['limpieza', 'Limpieza', limpieza, \[\]\]\n\];/,
  'la limpieza va al final y corre aunque falle cualquier caso'
);
const limpiar = /async function limpieza\(\) \{[\s\S]*?\n\}/.exec(robotSC)[0];
assert.doesNotMatch(limpiar, /cfg\.backend/, 'la limpieza no depende del backend (puede estar detenido)');

// 9b. Caso 6: lo que gestion-cuentas anota (PR #240) y los avisos que busca el robot son los de la función
{
  const reglas = await import('../supabase/functions/gestion-cuentas/reglas.js');
  const funcion = leer('supabase/functions/gestion-cuentas/index.ts');
  const A = 'e2e.admin@ficticio.test';
  const ev = (accion, detalle = {}, actor = A) => ({ accion, actor, detalle });
  const dos = [ev('desactivar'), ev('activar', { clave_reiniciada: false })];
  assert.strictEqual(problemaEventosCuenta(dos, A), '');
  assert.match(problemaEventosCuenta([], A), /trae «nada»/);
  assert.match(problemaEventosCuenta([dos[0]], A), /trae «desactivar»/);
  assert.match(
    problemaEventosCuenta([dos[0], ev('activar', { operacion: 'activar_invitar' })], A),
    /activar \(activar_invitar\)/
  );
  assert.match(problemaEventosCuenta([dos[0], ev('activar', {}, 'otro@ficticio.test')], A), /quién/);
  assert.match(problemaEventosCuenta([ev('desactivar', { incompleta: 'x' }), dos[1]], A), /incompleta/);
  for (const a of ['activar', 'desactivar'])
    assert.strictEqual(a in reglas.ACCION_REGISTRO, false, `${a} se anota con su nombre`);
  assert.match(reglas.mensajeCuenta({ accion: 'activar', correo: A, errorCorreo: '' }), /Cuenta activada/);
  for (const texto of ['Cuenta desactivada: ya no puede ingresar.', 'esta acción no quedó anotada'])
    assert.ok(funcion.includes(texto), texto);
  assert.match(robotSC, /\/no quedó anotada\/\.test\(aviso \+ avisoActivar\)/);
  assert.match(robotSC, /const malo = problemaEventosCuenta\(ev, [^\n]+\n\s+comprobar\(!malo, malo\);/);
}

// 10. El flujo: apagado por defecto, sin Render, la cadena solo a los pasos del backend y nunca en «solo preparar»
const flujo = leer('.github/workflows/e2e-app-real.yml');
assert.match(flujo, / {6}con_backend:\n {8}description: [^\n]+\n {8}type: boolean\n {8}default: false\n/);
assert.ok(
  flujo.includes("CE_E2E_BACKEND_URL: ${{ inputs.con_backend && 'http://127.0.0.1:8000' || '' }}\n"),
  'sin la casilla (y en la corrida programada), vacía'
);
assert.ok(flujo.includes('VITE_BACKEND_URL: ${{ env.CE_E2E_BACKEND_URL }}\n'));
assert.doesNotMatch(flujo.replace(/^#.*$/gm, ''), /onrender|render\.com/i);
const pasos = flujo.split(/\n(?= {6}- )/);
const conCadena = pasos.filter(p => p.includes('secrets.CE_PRUEBA_BD_URL'));
assert.strictEqual(conCadena.length, 2);
for (const p of conCadena) {
  assert.ok(p.includes('if: ${{ inputs.con_backend && !inputs.solo_preparar }}\n'));
  assert.match(p, /run: node tests\/e2e\/app-real\/backend-local\.mjs --(revisar|arrancar)\n/);
}
for (const p of pasos.filter(x =>
  /setup-uv|uv sync|backend-local|humo-backend/.test(x.replace(/^ *#.*$/gm, ''))
))
  assert.match(
    p,
    /if: \$\{\{ (always\(\) && )?inputs\.con_backend( && !inputs\.solo_preparar)? \}\}/,
    p.split('\n')[0]
  );
assert.ok(
  flujo.indexOf('humo-backend.mjs') < flujo.indexOf('--arrancar\n'),
  'el humo simulado usa el puerto antes que el backend'
);
assert.ok(
  flujo.indexOf('run: node tests/e2e/app-real/backend-local.mjs --arrancar\n') <
    flujo.indexOf('run: node tests/e2e/app-real/robot.mjs')
);
const apagar = pasos.find(p => p.includes('backend-local.mjs --detener') && !p.includes('--arrancar'));
assert.ok(
  apagar.includes('if: ${{ always() && inputs.con_backend }}\n'),
  'el backend se apaga aunque falle el robot'
);
// Lo que se sube: solo la carpeta de resultados, y el registro del backend queda en otra
assert.deepStrictEqual(
  [...flujo.matchAll(/\n {10}path: ([^\n]+)/g)].map(m => m[1]),
  ['build/e2e-resultados']
);
assert.ok(flujo.includes('CE_E2E_BACKEND_DIR: ${{ github.workspace }}/build/e2e-backend\n'));
// Ningún archivo nuevo trae la dirección de producción ni imprime la cadena
for (const f of ['trafico', 'recorrido-backend', 'backend-local', 'humo-backend']) {
  const texto = leer(`tests/e2e/app-real/${f}.mjs`);
  assert.ok(!texto.includes(REF_PRODUCCION), f);
  for (const s of sinComentarios(texto).match(/console\.(log|error)\((?:[^()]|\([^()]*\))*\)/g) || [])
    assert.doesNotMatch(s, /CE_PRUEBA_BD_URL|cadena\b(?! de)|CE_BD_URL/, `${f}: ${s.slice(0, 60)}`);
}
assert.match(
  leer('tests/e2e/app-real/backend-local.mjs'),
  /if \(env\.GITHUB_ACTIONS === 'true'\) for \(const orden of ordenesOcultar\(contrasena\)\) console\.log\(orden\);/,
  'la contraseña solo se escribe para ocultarla, en GitHub'
);
// GitHub decodifica %25, %0D y %0A al leer la orden: lo que oculta debe ser la contraseña exacta
const ocultaGitHub = orden =>
  orden.replace('::add-mask::', '').replace(/%0D/g, '\r').replace(/%0A/g, '\n').replace(/%25/g, '%');
assert.deepStrictEqual(ordenesOcultar('sinsimbolos'), ['::add-mask::sinsimbolos']);
for (const pase of [PASE, 'a%25b', 'a%250Ab'])
  assert.deepStrictEqual(ordenesOcultar(pase).map(ocultaGitHub), [pase, decodeURIComponent(pase)]);

console.log(`e2e-con-backend: ${n} comprobaciones OK`);
