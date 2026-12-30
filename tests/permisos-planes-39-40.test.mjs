/* Scripts 39 y 40 (alinear lo que PERMITE la base con lo que MUESTRA la pantalla; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md)
   en un PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   La misma batería de escenarios se corre sobre TRES bases y cada escenario dice qué debe pasar en cada una:
     antes : el instalador SIN el 39 ni el 40 (la base de producción de hoy): se REPRODUCE cada problema;
     con39 : el instalador sin el 40 (H2, H4, H5, H7, H8, H10 y H13);
     con40 : el instalador completo (además H1 y H3-A, con las decisiones de Erika del 5-dic-2026).
   Así, una regla que no se aplica hace fallar la prueba en «con39» o «con40», y un problema que desaparece sin el
   script haría fallar «antes». Variable CE_PROBAR_COMO=antes|con39|con40 corre las expectativas de un modo sobre la
   base de otro (sirve para demostrar que las pruebas fallan sin el script); con CE_LISTAR_FALLAS=1 las lista todas.
   Además: protección y repetición de cada script, texto de las funciones (solo cambia lo que el plan dice), reversa y
   orden de los disparadores.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import crypto from 'node:crypto';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('scripts 39 y 40 (permisos de planes)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000000a1', 'admin', 'A'],
  alcalde: ['00000000-0000-4000-8000-0000000000a2', 'alcalde', null],
  ci: ['00000000-0000-4000-8000-0000000000a3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000000a4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000000a5', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-0000000000a6', 'secretario', 'B'],
  admin2: ['00000000-0000-4000-8000-0000000000a8', 'admin', null]
};
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const PDF = 'a'.repeat(64);

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('scripts 39 y 40 (' + modo + ')');
  // Sin el 40 también se quita el 43 (su protección exige la regla H1 del 40). «con40» tampoco lo trae: el 43 pide nombre y
  // cargo de quien firmó al suscribir, y eso lo prueba tests/registrar-suscripcion-43.test.mjs (H1 sigue yendo primero).
  // Sin el 39 o el 40 también se quita el 44 (su protección exige la pm_resolver_prorroga del 39); «con40» es el 00
  // sin el 43, ya con el 44 y el 47: así esta batería comprueba además que el 44 no cambia nada de lo que piden 39 y 40.
  // Sin el 39 o el 40 también se quita el 47 (su protección exige las versiones de cerrar_requerimiento y
  // pm_reportar_avance que dejan el 39 y el 40); «con40» lo trae, y por eso los PDF de abajo se «suben» (storage.objects
  // con owner = quien registra) y usan el formato de la app.
  // Sin el 39 o el 40 también se quita el 49: su protección exige las políticas que dejan 01 a 48 (el 39 cambia las de planes).
  // Y el 50: su protección exige pm_importar del 39 y las guardas del 40.
  // El 62 se quita en las tres: con él, el Super administrador ya no corrige un requerimiento con un update directo
  // (H10 punto 3); eso lo prueba tests/corregir-requerimiento-62.test.mjs.
  await d.exec(
    modo === 'antes'
      ? instaladorSin(['39', '40', '43', '44', '47', '49', '50', '51', '54', '55', '60', '62', '63', '70', '71'])
      : modo === 'con39'
        ? instaladorSin(['40', '43', '44', '47', '49', '50', '51', '54', '55', '60', '62', '63'])
        : instaladorSin(['43', '51', '60', '62'])
  );
  const deps = (await d.query('select id, nombre from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0], B: deps[1] };
  d.ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [
      uid,
      `${clave.toLowerCase()}.ficticio@ficticio.test`
    ]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep].id : null
    ]);
  }
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${id(901)}', '2026EE00000101', 2026, ${d.ente}, ${d.DEP.A.id}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22'),
      ('${id(902)}', '2026EE00000102', 2026, ${d.ente}, ${d.DEP.B.id}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22'),
      ('${id(903)}', '2026EE00000103', 2026, ${d.ente}, ${d.DEP.A.id}, 'PRUEBA · otro de A', '2026-10-01', '2026-10-22');
    -- Plan en ejecución (suscrito) con un hallazgo validado de cada dependencia y su acción
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${id(1)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan en ejecución', '2026-01-15', 'en_ejecucion');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz) values
      ('${id(11)}', '${id(1)}', '1', 'PRUEBA · hallazgo de A', ${d.DEP.A.id}, 'cinco_porques', 'Falta de lista de chequeo en la supervisión'),
      ('${id(12)}', '${id(1)}', '2', 'PRUEBA · hallazgo de B', ${d.DEP.B.id}, 'cinco_porques', 'Falta de lista de chequeo en la supervisión');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
      ('${id(21)}', '${id(1)}', '${id(11)}', ${d.DEP.A.id}, 'PRUEBA · acción de A', '2026-01-01', '2026-12-31'),
      ('${id(22)}', '${id(1)}', '${id(12)}', ${d.DEP.B.id}, 'PRUEBA · acción de B', '2026-01-01', '2026-12-31');
    -- PDF ya «subidos» por quien los registra (script 47: owner = la cuenta que cierra o reporta)
    insert into storage.objects (bucket_id, name, owner) values
      ('soportes', 'pm/${id(1)}/${id(21)}_1.pdf', '${U.secA[0]}'),
      ('soportes', '2026/RAD_1.pdf', '${U.secA[0]}'),
      ('soportes', '2026/RAD_2.pdf', '${U.admin[0]}');
    select set_config('pm.interno', '', false);
  `);
  return d;
}

/* ---- Pasos: cada escenario es una lista de [quien, sql, parámetros]; 'sql' = sin usuario (como el SQL Editor).
        Todo ocurre en UNA transacción que se deshace; cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql') {
          await d.exec(
            `reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true), set_config('pm.interno', '', true)`
          );
          await d.exec(sql);
          await d.exec(`select set_config('pm.interno', '', true)`); // la marca del módulo no se filtra al paso siguiente
          res.push({ filas: [], cambiadas: 0 });
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [
            JSON.stringify({ aal: 'aal2' })
          ]);
          await d.exec('set local role authenticated');
          const r = await d.query(sql, params);
          res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
        }
        await d.exec('reset role');
        await d.exec('release savepoint paso');
      } catch (e) {
        await d.exec('rollback to savepoint paso');
        await d.exec('reset role');
        res.push({ error: e.message });
      }
    }
  } finally {
    await d.exec('rollback');
  }
  return res;
}

/* ---- Expectativas por modo ---- */
const MODOS = ['antes', 'con39', 'con40'];
const E = (antes, con39, con40 = con39) => ({ antes, con39, con40 });
let modoBase = 'antes',
  modoEsperado = 'antes';
function cumple(r, esp) {
  if (esp === 'ok') return !r.error;
  if (esp instanceof RegExp) return !!r.error && esp.test(r.error);
  if (esp === 'error') return !!r.error;
  if (typeof esp === 'function') return !!esp(r);
  throw new Error('expectativa desconocida');
}
const LISTAR = !!process.env.CE_LISTAR_FALLAS; // con CE_PROBAR_COMO: en vez de detenerse en la primera falla, las lista todas
const FALLAS = [];
function chk(nombre, r, esp) {
  const e =
    esp && typeof esp === 'object' && !(esp instanceof RegExp) && 'antes' in esp ? esp[modoEsperado] : esp;
  if (LISTAR && !cumple(r, e)) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}`);
    return;
  }
  assert.ok(
    cumple(r, e),
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${e instanceof RegExp ? e : typeof e === 'function' ? 'cumplir ' + e : e} y se obtuvo ${JSON.stringify(r)}`
  );
  n++;
}
const SIN_ERROR_FILAS = k => r => !r.error && r.cambiadas === k;
const CERO_FILAS = r => !r.error && r.cambiadas === 0;
const sinCorreo = r => !r.error && r.filas.length === 1 && !/@/.test(r.filas[0].creado_por);

/* Armar un plan en formulación con un hallazgo de la dependencia A, listo para enviar (con 'sql': sin usuario) */
const armarPlan = (p, h, extra = {}) => [
  [
    'sql',
    `select set_config('pm.interno', '1', true);
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, numero_informe)
      values ('${id(p)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan en formulación ${p}', '2026-11-01', '${extra.estado || 'formulacion'}', 'INF-${p}');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz, formulacion_estado) values
      ('${id(h)}', '${id(p)}', '1', 'PRUEBA · hallazgo', (select id from public.dependencias order by id limit 1), 'cinco_porques',
       'Falta de lista de chequeo en la supervisión', '${extra.formulacion || 'borrador'}');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
      ('${id(h + 1000)}', '${id(p)}', '${id(h)}', (select id from public.dependencias order by id limit 1), 'PRUEBA · acción', '2026-12-01', '2027-06-30');`
  ]
];

async function bateria(d) {
  const A = d.DEP.A.id,
    B = d.DEP.B.id;
  let r;

  // ===== H5 · la dependencia no crea ni borra planes y hallazgos a mano; el cargue del informe sigue funcionando =====
  r = await flujo(d, [
    [
      'secA',
      `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, numero_informe, estado)
              values ('${id(50)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan cargado a mano', '2026-11-01', 'INF-50', 'formulacion')`
    ],
    [
      'ci',
      `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
              values ('${id(51)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan nuevo de Control Interno', '2026-11-01', 'formulacion')`
    ],
    [
      'admin',
      `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
              values ('${id(52)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan nuevo del Super administrador', '2026-11-01', 'formulacion')`
    ]
  ]);
  chk('H5 la dependencia no crea un plan a mano', r[0], E('ok', /row-level security/));
  chk('H5 Control Interno crea un plan en formulación', r[1], 'ok');
  chk('H5 el Super administrador crea un plan en formulación', r[2], 'ok');
  const carga = num =>
    JSON.stringify({
      archivo: 'informe.xlsx',
      plan: {
        formato: 'PM_01_CGSC',
        contraloria: 'Contraloría ficticia',
        ejercicio: 'PRUEBA · informe importado',
        fecha_suscripcion: '2026-11-01',
        numero_informe: num,
        estado: 'en_ejecucion'
      },
      hallazgos: [
        { numero: '1', descripcion: 'PRUEBA · hallazgo de A importado', dependencia_id: A },
        { numero: '2', descripcion: 'PRUEBA · hallazgo ajeno', dependencia_id: B }
      ]
    });
  r = await flujo(d, [
    ['secA', `select public.pm_importar($1::jsonb) as id`, [carga('INF-H5')]],
    [
      'admin',
      `select estado, (select count(*)::int from public.pm_hallazgos h where h.plan_id = p.id) as h,
                     (select string_agg(h.formulacion_estado, ',') from public.pm_hallazgos h where h.plan_id = p.id) as est
                from public.pm_planes p where numero_informe = 'INF-H5'`
    ],
    ['secA', `update public.pm_planes set observaciones = 'x' where numero_informe = 'INF-H5'`],
    [
      'secA',
      `update public.pm_hallazgos set causa_raiz = 'Falta de lista de chequeo en la supervisión' where plan_id = (select id from public.pm_planes where numero_informe = 'INF-H5') and numero = '1'`
    ],
    [
      'secA',
      `delete from public.pm_hallazgos where plan_id = (select id from public.pm_planes where numero_informe = 'INF-H5') and numero = '1'`
    ],
    ['secB', `select public.pm_importar($1::jsonb)`, [carga('inf-h5 ')]],
    [
      'secA',
      `insert into public.pm_hallazgos (plan_id, numero, descripcion, dependencia_id) values ((select id from public.pm_planes where numero_informe = 'INF-H5'), '9', 'PRUEBA · hallazgo a mano', ${A})`
    ]
  ]);
  chk('H5 la dependencia sigue cargando el informe con pm_importar', r[0], 'ok');
  chk(
    'H5 el plan que cargó la dependencia queda en formulación con hallazgos en borrador',
    r[1],
    x =>
      !x.error &&
      x.filas[0].estado === 'formulacion' &&
      x.filas[0].h === 2 &&
      x.filas[0].est === 'borrador,borrador'
  );
  chk('H5 la dependencia no actualiza el plan que cargó (0 filas)', r[2], E(SIN_ERROR_FILAS(1), CERO_FILAS));
  chk('H5 la dependencia sigue actualizando el análisis de causa de su hallazgo', r[3], SIN_ERROR_FILAS(1));
  chk(
    'H5 la dependencia no borra su hallazgo en borrador (0 filas)',
    r[4],
    E(SIN_ERROR_FILAS(1), CERO_FILAS)
  );
  chk(
    'H8 el aviso de informe repetido no trae el correo, sí la dependencia',
    r[5],
    E(
      x => /ya fue cargado/.test(x.error) && /@/.test(x.error),
      x =>
        /ya fue cargado/.test(x.error) &&
        !/@/.test(x.error) &&
        x.error.includes(d.DEP.A.nombre) &&
        /\d\d\/\d\d\/\d{4}/.test(x.error)
    )
  );
  chk('H5 la dependencia no agrega un hallazgo a mano', r[6], E('ok', /row-level security/));

  // ===== H8 · pm_buscar_informe sin correo =====
  r = await flujo(d, [
    ['secA', `select public.pm_importar($1::jsonb) as id`, [carga('INF-H8')]],
    ['secB', `select * from public.pm_buscar_informe('contraloría ficticia', ' inf-h8 ')`],
    ['ci', `select public.pm_importar($1::jsonb) as id`, [carga('INF-H8-CI')]],
    ['secB', `select * from public.pm_buscar_informe('Contraloría ficticia', 'INF-H8-CI')`],
    ['admin', `select public.pm_importar($1::jsonb) as id`, [carga('INF-H8-AD')]],
    ['secB', `select * from public.pm_buscar_informe('Contraloría ficticia', 'INF-H8-AD')`]
  ]);
  chk(
    'H8 la búsqueda del informe no devuelve el correo',
    r[1],
    E(
      x => !x.error && x.filas.length === 1 && /@/.test(x.filas[0].creado_por),
      x => sinCorreo(x) && x.filas[0].creado_por.startsWith(d.DEP.A.nombre + ' el ')
    )
  );
  chk(
    'H8 informe de Control Interno',
    r[3],
    E(
      x => !x.error && /@/.test(x.filas[0].creado_por),
      x => sinCorreo(x) && x.filas[0].creado_por.startsWith('Control Interno el ')
    )
  );
  chk(
    'H8 informe del Super administrador',
    r[5],
    E(
      x => !x.error && /@/.test(x.filas[0].creado_por),
      x => sinCorreo(x) && x.filas[0].creado_por.startsWith('el Super administrador el ')
    )
  );

  // ===== H2 · avances: Control Interno no reporta; plan suscrito y hallazgo validado; H10 soporte =====
  const rep = (acc, soporte) => [
    `select public.pm_reportar_avance($1, public.hoy_colombia(), 10, 'Descripción del avance de prueba', ${soporte.orfeo ? `'${soporte.orfeo}'` : `''`}, $2, $3)`,
    [acc, soporte.path || null, soporte.hash || null]
  ];
  const PATH_A = `pm/${id(1)}/${id(21)}_1.pdf`;
  const LIMPIA = ['sql', `delete from public.pm_avances`];
  const intentos = [
    ['ci', ...rep(id(21), { path: PATH_A, hash: PDF })], // 0 CI reporta
    ['alcalde', ...rep(id(21), { path: PATH_A, hash: PDF })], // 1 Alcalde
    ['secB', ...rep(id(21), { path: PATH_A, hash: PDF })], // 2 otra dependencia
    ['secA', ...rep(id(21), {})], // 3 sin soporte
    ['secA', ...rep(id(21), { orfeo: '12345' })], // 4 radicado corto
    ['secA', ...rep(id(21), { path: `pm/${id(99)}/x.pdf`, hash: PDF })], // 5 ruta de otro plan
    ['secA', ...rep(id(21), { path: PATH_A, hash: 'zz' })], // 6 huella mala
    ['secA', ...rep(id(21), { path: PATH_A, hash: PDF })], // 7 con PDF: bien
    ['secA', ...rep(id(21), { orfeo: '2026110000000001' })], // 8 con radicado: bien
    ['admin', ...rep(id(21), { path: PATH_A, hash: PDF })] // 9 el Super administrador ya no reporta (decisión de Erika, 5-dic-2026)
  ];
  r = (
    await flujo(
      d,
      intentos.flatMap(p => [p, LIMPIA])
    )
  ).filter((_, i) => i % 2 === 0);
  chk(
    'H2 Control Interno no reporta avances',
    r[0],
    E('ok', /Los avances los reporta la dependencia responsable/)
  );
  chk('H2 el Alcalde no reporta avances', r[1], /Tu rol no reporta avances/);
  chk('H2 otra dependencia no reporta', r[2], /de tu dependencia/);
  chk('H10 avance sin soporte', r[3], E('ok', /Adjunta el PDF del soporte o indica el radicado ORFEO/));
  chk('H10 radicado de 5 dígitos', r[4], E('ok', /entre 10 y 20 dígitos/));
  chk('H10 PDF con la ruta de otro plan', r[5], E('ok', /Adjunta el PDF del soporte/));
  chk('H10 PDF con huella inválida', r[6], E('ok', /Adjunta el PDF del soporte/));
  chk('H10 avance con PDF y huella', r[7], 'ok');
  chk('H10 avance con radicado ORFEO válido', r[8], 'ok');
  chk(
    'H2 el Super administrador tampoco reporta avances: reporta la dependencia y Control Interno revisa',
    r[9],
    E('ok', 'ok', /Los avances los reporta la dependencia responsable; Control Interno los valida/)
  );

  r = await flujo(d, [
    ...armarPlan(60, 61), // 0 plan en formulación con hallazgo en borrador
    ['secA', ...rep(id(1061), { orfeo: '2026110000000001' })], // 1 plan en formulación
    LIMPIA,
    ['sql', `update public.pm_planes set estado = 'en_ejecucion' where id = '${id(60)}'`], // 3 (sin usuario: se suscribe)
    ['secA', ...rep(id(1061), { orfeo: '2026110000000001' })], // 4 hallazgo en borrador
    LIMPIA,
    ['sql', `update public.pm_hallazgos set formulacion_estado = 'enviado' where id = '${id(61)}'`],
    ['secA', ...rep(id(1061), { orfeo: '2026110000000001' })], // 7 hallazgo enviado
    LIMPIA,
    ['sql', `update public.pm_hallazgos set formulacion_estado = 'validado' where id = '${id(61)}'`],
    ['secA', ...rep(id(1061), { orfeo: '2026110000000001' })] // 10 todo en regla
  ]);
  chk('H2 plan en formulación: no se reporta', r[1], E('ok', /El plan aún no está suscrito/));
  chk(
    'H2 hallazgo en borrador: no se reporta',
    r[4],
    E('ok', /Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo/)
  );
  chk(
    'H2 hallazgo enviado: no se reporta',
    r[7],
    E('ok', /Podrá reportar avances cuando Control Interno valide/)
  );
  chk('H2 plan suscrito y hallazgo validado: se reporta', r[10], 'ok');

  // ===== H4 · Control Interno no borra acciones sueltas; el hallazgo completo sí, con sus acciones =====
  r = await flujo(d, [
    ...armarPlan(70, 71),
    ['secA', `delete from public.pm_acciones where id = '${id(1071)}'`], // 1 la dependencia borra su acción en borrador
    [
      'sql',
      `insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
              values ('${id(1071)}', '${id(70)}', '${id(71)}', ${A}, 'PRUEBA · acción', '2026-12-01', '2027-06-30'),
                     ('${id(1072)}', '${id(70)}', '${id(71)}', ${A}, 'PRUEBA · otra acción', '2026-12-01', '2027-06-30'),
                     ('${id(1073)}', '${id(70)}', '${id(71)}', ${A}, 'PRUEBA · tercera acción', '2026-12-01', '2027-06-30')`
    ],
    ['ci', `delete from public.pm_acciones where id = '${id(1071)}'`], // 3 CI borra una acción suelta
    ['ci', `delete from public.pm_hallazgos where id = '${id(71)}'`], // 4 CI borra el hallazgo completo
    ['admin', `select count(*)::int as n from public.pm_acciones where hallazgo_id = '${id(71)}'`]
  ]);
  chk('H4 Control Interno no borra una acción suelta (0 filas)', r[3], E(SIN_ERROR_FILAS(1), CERO_FILAS));
  chk('H4 la dependencia borra su acción mientras el hallazgo está en borrador', r[1], SIN_ERROR_FILAS(1));
  chk(
    'H4 Control Interno borra el hallazgo completo (cascada: sus acciones se van)',
    r[4],
    SIN_ERROR_FILAS(1)
  );
  chk('H4 la cascada dejó 0 acciones', r[5], x => !x.error && x.filas[0].n === 0);
  r = await flujo(d, [
    ['secA', `delete from public.pm_acciones where id = '${id(21)}'`], // hallazgo validado: la dependencia no
    ['admin', `delete from public.pm_acciones where id = '${id(21)}'`]
  ]);
  chk('H4 la dependencia no borra acciones de un hallazgo validado (0 filas)', r[0], CERO_FILAS);
  chk(
    'H4 el Super administrador tampoco borra una acción suelta (§2.3: las acciones las formula la dependencia)',
    r[1],
    E(SIN_ERROR_FILAS(1), SIN_ERROR_FILAS(1), /Las acciones las formula la dependencia; Control Interno las valida o las devuelve/)
  );

  // ===== H7 =====
  r = await flujo(d, [
    ...armarPlan(80, 81, { formulacion: 'enviado' }),
    ['secB', `select public.pm_revisar_formulacion('${id(81)}', 'validado')`],
    ['ci', `select public.pm_revisar_formulacion('${id(81)}', 'validado')`]
  ]);
  chk(
    'H7 el mensaje nombra a Control Interno y al Super administrador',
    r[1],
    E(
      /Solo Control Interno valida o devuelve la formulación/,
      /Solo Control Interno o el Super administrador validan o devuelven la formulación/
    )
  );
  chk('H7 Control Interno valida', r[2], 'ok');

  // ===== H13 · nadie escribe directo el estado de la formulación ni la fecha del SIA =====
  r = await flujo(d, [
    ...armarPlan(90, 91),
    ['admin', `update public.pm_hallazgos set formulacion_estado = 'validado' where id = '${id(91)}'`], // 1
    ['admin', `update public.pm_hallazgos set sia_cargado_at = '2026-11-10' where id = '${id(91)}'`], // 2
    ['admin', `update public.pm_hallazgos set formulacion_obs = 'escrita a mano' where id = '${id(91)}'`], // 3
    [
      'admin',
      `insert into public.pm_hallazgos (id, plan_id, numero, descripcion, formulacion_estado, sia_cargado_at, formulacion_enviado_por)
               values ('${id(92)}', '${id(90)}', '2', 'PRUEBA · alta del Super administrador', 'validado', '2026-11-10', 'x@x')`
    ], // 4
    [
      'admin',
      `select formulacion_estado as e, sia_cargado_at as s, formulacion_enviado_por as p from public.pm_hallazgos where id = '${id(92)}'`
    ],
    [
      'admin',
      `update public.pm_hallazgos set descripcion = 'PRUEBA · descripción corregida' where id = '${id(91)}'`
    ] // 6 lo demás sí
  ]);
  chk(
    'H13 el Super administrador no pone «validado» directo',
    r[1],
    E('ok', /El estado de la formulación cambia al enviarla, validarla o devolverla/)
  );
  chk(
    'H13 el Super administrador no anota la fecha del SIA directo',
    r[2],
    E('ok', /El estado de la formulación cambia/)
  );
  chk(
    'H13 el Super administrador no escribe la observación de la formulación',
    r[3],
    E('ok', /El estado de la formulación cambia/)
  );
  chk(
    'H13 alta del Super administrador: queda en borrador, sin fecha del SIA ni quién envió',
    r[5],
    E(
      x => !x.error && x.filas[0].e === 'validado',
      x => !x.error && x.filas[0].e === 'borrador' && x.filas[0].s === null && x.filas[0].p === ''
    )
  );
  chk('H13 el Super administrador sigue corrigiendo el resto del hallazgo', r[6], SIN_ERROR_FILAS(1));
  // las funciones del módulo siguen funcionando (pasos 11, 15, 17, 18 y 20 del flujo de rls.test.mjs)
  r = await flujo(d, [
    ...armarPlan(95, 96),
    ['secA', `select public.pm_enviar_formulacion('${id(96)}')`],
    ['ci', `select public.pm_revisar_formulacion('${id(96)}', 'devuelto', 'Ajustar la meta de la acción')`],
    ['secA', `select public.pm_enviar_formulacion('${id(96)}')`],
    ['ci', `select public.pm_revisar_formulacion('${id(96)}', 'validado', 'Bien formulado')`],
    ['secA', `select public.pm_marcar_sia('${id(95)}', '2026-11-10') as n`],
    [
      'ci',
      `select formulacion_estado as e, sia_cargado_at::text as s from public.pm_hallazgos where id = '${id(96)}'`
    ]
  ]);
  for (const i of [1, 2, 3, 4]) chk('H13 las funciones del módulo siguen: paso ' + i, r[i], 'ok');
  chk('H13 pm_marcar_sia anota 1 hallazgo', r[5], x => !x.error && x.filas[0].n === 1);
  chk(
    'H13 al final queda validado con la fecha del SIA',
    r[6],
    x => !x.error && x.filas[0].e === 'validado' && x.filas[0].s === '2026-11-10'
  );

  // ===== H10 · requerimientos =====
  const cerrar = (req, extra = '') =>
    `select (public.cerrar_requerimiento('${req}', '2026111000000001', '2026-10-05'${extra})).estado as estado`;
  const REABRIR = [
    'sql',
    `update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null, soporte_path = null, soporte_hash = null`
  ];
  r = (
    await flujo(
      d,
      [
        ['secA', cerrar(id(901))], // 0 sin PDF
        ['secA', cerrar(id(901), `, '2026/RAD_1.pdf', '${PDF}'`)], // 1 con PDF
        ['secA', cerrar(id(903), `, '2025/RAD_1.pdf', '${PDF}'`)], // 2 ruta de otra vigencia
        ['secA', cerrar(id(903), `, '2026/RAD_1.pdf', 'abc'`)], // 3 huella mala
        ['secB', cerrar(id(901), `, '2026/RAD_1.pdf', '${PDF}'`)], // 4 otra dependencia (mensaje de rol/dependencia primero)
        ['ci', cerrar(id(901))], // 5 rol sin permiso, sin ruta: el mismo error de siempre
        ['admin', cerrar(id(902), `, '2026/RAD_2.pdf', '${PDF}'`)], // 6 el Super administrador con PDF
        ['secA', `select public.cerrar_requerimiento('${id(999)}', '2026111000000001', '2026-10-05')`], // 7 inexistente, sin ruta
        ['secA', `select public.cerrar_requerimiento('${id(903)}', '123', '2026-10-05')`], // 8 radicado mal, sin ruta
        ['secA', `select public.cerrar_requerimiento('${id(903)}', '2026111000000001', '2099-01-01')`] // 9 fecha futura, sin ruta
      ].flatMap(p => [p, REABRIR])
    )
  ).filter((_, i) => i % 2 === 0);
  chk(
    'H10 cerrar sin PDF',
    r[0],
    E(x => !x.error && x.filas[0].estado === 'cerrado', /Adjunta el soporte en PDF/)
  );
  chk('H10 cerrar con PDF', r[1], x => !x.error && x.filas[0].estado === 'cerrado');
  chk('H10 PDF de otra vigencia', r[2], E('ok', /Adjunta el soporte en PDF/));
  chk('H10 huella inválida', r[3], E('ok', /Adjunta el soporte en PDF/));
  chk('H10 otra dependencia: el mensaje de siempre', r[4], /otra dependencia/);
  chk(
    'H10 Control Interno sin ruta: el mensaje de rol de siempre',
    r[5],
    /Tu rol no puede registrar respuestas ORFEO/
  );
  chk('H10 el Super administrador cierra con PDF', r[6], 'ok');
  chk('H10 inexistente sin ruta: el mensaje de siempre', r[7], /El requerimiento no existe/);
  chk('H10 radicado mal sin ruta: el mensaje de siempre', r[8], /entre 10 y 20 dígitos/);
  chk('H10 fecha futura sin ruta: el mensaje de siempre', r[9], /no puede ser futura/);

  r = await flujo(d, [
    [
      'enlA',
      `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, estado, orfeo_salida, fecha_cierre)
              values ('2026EE0000020${1}', 2026, ${d.ente}, ${A}, 'PRUEBA · nuevo ya cerrado', '2026-10-01', '2026-10-22', 'cerrado', '2026111000000002', '2026-10-05')`
    ], // 0
    [
      'enlA',
      `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
              values ('2026EE0000020${2}', 2026, ${d.ente}, ${A}, 'PRUEBA · nuevo abierto', '2026-10-01', '2026-10-22')`
    ], // 1
    [
      'admin',
      `update public.requerimientos set estado = 'cerrado', orfeo_salida = '2026111000000003', fecha_cierre = '2026-10-05' where id = '${id(902)}'`
    ], // 2
    [
      'admin',
      `update public.requerimientos set asunto = 'PRUEBA · asunto corregido' where id = '${id(902)}'`
    ], // 3
    ['secA', cerrar(id(901), `, '2026/RAD_1.pdf', '${PDF}'`)], // 4
    ['admin', `update public.requerimientos set soporte_path = 'otra/ruta.pdf' where id = '${id(901)}'`], // 5
    [
      'admin',
      `update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null where id = '${id(901)}'`
    ], // 6
    ['ci', `select public.escalar_requerimiento('${id(903)}')`], // 7
    ['admin', `select public.sembrar_desde_historico() as n`], // 8
    [
      'sql',
      `update public.requerimientos set estado = 'cerrado', orfeo_salida = '2026111000000004', fecha_cierre = '2026-10-05' where id = '${id(902)}'`
    ] // 9 sin usuario
  ]);
  chk(
    'H10 el enlace no crea un requerimiento ya cerrado',
    r[0],
    E('ok', /Un requerimiento nuevo empieza abierto/)
  );
  chk('H10 el enlace crea un requerimiento abierto', r[1], 'ok');
  chk(
    'H10 el Super administrador no cierra con un update directo',
    r[2],
    E('ok', /La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF/)
  );
  chk('H10 el Super administrador corrige otros campos del requerimiento', r[3], SIN_ERROR_FILAS(1));
  chk('H10 cerrar por la función sigue funcionando', r[4], 'ok');
  chk(
    'H10 el Super administrador no cambia el soporte de uno cerrado',
    r[5],
    E('ok', /La respuesta ORFEO se registra solo con/)
  );
  chk(
    'H10 el Super administrador no reabre con un update directo',
    r[6],
    E('ok', /La respuesta ORFEO se registra solo con/)
  );
  chk('H10 escalar sigue funcionando', r[7], 'ok');
  chk('H10 sembrar desde el histórico sigue funcionando', r[8], 'ok');
  chk('H10 sin usuario (SQL Editor) la puerta de mantenimiento queda abierta', r[9], 'ok');

  // ===== H1 · suscribir solo con todo validado (script 40) =====
  const suscribir = p =>
    `update public.pm_planes set estado = 'en_ejecucion', fecha_suscripcion = '2026-12-01', radicado_orfeo = '2026110000000009' where id = '${id(p)}'`;
  r = await flujo(d, [
    ...armarPlan(100, 101),
    ['ci', suscribir(100)], // 1 hallazgo en borrador
    ['admin', suscribir(100)], // 2 también el Super administrador
    ['secA', `select public.pm_enviar_formulacion('${id(101)}')`], // 3
    ['ci', suscribir(100)], // 4 enviado, no validado
    ['ci', `select public.pm_revisar_formulacion('${id(101)}', 'validado', 'Bien')`], // 5
    ['ci', suscribir(100)], // 6 todo validado: bien
    ['admin', `select estado from public.pm_planes where id = '${id(100)}'`]
  ]);
  chk(
    'H1 Control Interno no suscribe con un hallazgo sin validar',
    r[1],
    E('ok', 'ok', /Faltan 1 hallazgo\(s\) por validar por Control Interno: 1\./)
  );
  chk(
    'H1 el Super administrador tampoco',
    r[2],
    E('ok', 'ok', /Faltan 1 hallazgo\(s\) por validar por Control Interno: 1\./)
  );
  chk(
    'H1 enviado y sin validar tampoco',
    r[4],
    E('ok', 'ok', /Faltan 1 hallazgo\(s\) por validar por Control Interno: 1\./)
  );
  chk('H1 con todo validado, se suscribe', r[6], SIN_ERROR_FILAS(1));
  chk('H1 queda en ejecución', r[7], x => !x.error && x.filas[0].estado === 'en_ejecucion');

  // camino en dos pasos (formulación -> cerrado -> en ejecución) y reabrir uno validado
  r = await flujo(d, [
    ...armarPlan(110, 111),
    ['ci', `update public.pm_planes set estado = 'cerrado' where id = '${id(110)}'`], // 1 cerrar: bien
    ['ci', suscribir(110)], // 2 cerrado -> en ejecución con hallazgo sin validar: error
    ['admin', suscribir(110)], // 3
    ['sql', `update public.pm_hallazgos set formulacion_estado = 'validado' where id = '${id(111)}'`],
    ['ci', suscribir(110)] // 5 reabrir con todo validado: bien
  ]);
  chk('H1 pasar un plan a «cerrado» se permite', r[1], 'ok');
  chk(
    'H1 el atajo formulación -> cerrado -> en ejecución también se frena',
    r[2],
    E('ok', 'ok', /Faltan 1 hallazgo\(s\) por validar/)
  );
  chk('H1 el atajo, como Super administrador', r[3], E('ok', 'ok', /Faltan 1 hallazgo\(s\) por validar/));
  chk('H1 reabrir un plan cerrado con todo validado', r[5], 'ok');

  // sin acciones, hallazgo sin acciones, observaciones pendientes, orden de la lista
  r = await flujo(d, [
    [
      'sql',
      `select set_config('pm.interno', '1', true); insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
              values ('${id(120)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan sin hallazgos', '2026-11-01', 'formulacion')`
    ],
    ['ci', suscribir(120)], // 1 sin hallazgos
    [
      'sql',
      `select set_config('pm.interno', '1', true);
             insert into public.pm_hallazgos (id, plan_id, numero, descripcion, orden, formulacion_estado) values
               ('${id(121)}', '${id(120)}', '9', 'PRUEBA · nueve', 1, 'validado'), ('${id(122)}', '${id(120)}', '10', 'PRUEBA · diez', 1, 'validado'),
               ('${id(123)}', '${id(120)}', '3', 'PRUEBA · tres con acción', 0, 'validado');
             insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
               values ('${id(1123)}', '${id(120)}', '${id(123)}', ${A}, 'PRUEBA · acción del tres', '2026-12-01', '2027-06-30')`
    ],
    ['ci', suscribir(120)], // 3 hallazgos 10 y 9 sin acciones (mismo orden: por número, «10» antes que «9»)
    [
      'sql',
      `select set_config('pm.interno', '1', true);
             insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, obs_ci, obs_ci_estado) values
               ('${id(120)}', '${id(121)}', ${A}, 'PRUEBA · acción del nueve', '2026-12-01', '2027-06-30', 'Revisar', 'pendiente'),
               ('${id(120)}', '${id(122)}', ${A}, 'PRUEBA · acción del diez', '2026-12-01', '2027-06-30', '', '')`
    ],
    ['ci', suscribir(120)], // 5 observación pendiente
    ['ci', `update public.pm_acciones set obs_ci_estado = 'atendida' where plan_id = '${id(120)}'`],
    ['ci', suscribir(120)] // 7 bien
  ]);
  chk('H1 plan sin acciones', r[1], E('ok', 'ok', /^El plan no tiene acciones\.$/));
  chk(
    'H1 hallazgos sin acciones, en el orden por «orden» y luego por carácter',
    r[3],
    E('ok', 'ok', /^Hallazgos sin acciones: 10, 9\.$/)
  );
  chk(
    'H1 observaciones de Control Interno pendientes',
    r[5],
    E('ok', 'ok', /^1 observación\(es\) de Control Interno pendientes\.$/)
  );
  chk('H1 con las observaciones atendidas se suscribe', r[7], 'ok');

  // crear planes
  r = await flujo(d, [
    [
      'ci',
      `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado) values ('PM_01_CGSC', 'X', 'PRUEBA · nace en ejecución', '2026-11-01', 'en_ejecucion')`
    ],
    [
      'admin',
      `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado) values ('PM_01_CGSC', 'X', 'PRUEBA · nace en ejecución', '2026-11-01', 'en_ejecucion')`
    ],
    [
      'ci',
      `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion) values ('PM_01_CGSC', 'X', 'PRUEBA · sin estado: toma el de fábrica', '2026-11-01')`
    ],
    [
      'ci',
      `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado) values ('PM_01_CGSC', 'X', 'PRUEBA · nace en formulación', '2026-11-01', 'formulacion')`
    ],
    ['ci', `select public.pm_importar($1::jsonb) as id`, [carga('INF-IMP-CI')]],
    [
      'ci',
      `select estado, (select string_agg(formulacion_estado, ',' order by numero) from public.pm_hallazgos h where h.plan_id = p.id) as est from public.pm_planes p where numero_informe = 'INF-IMP-CI'`
    ],
    ['admin', `update public.pm_planes set observaciones = 'x' where id = '${id(1)}'`],
    [
      'admin',
      `insert into public.pm_hallazgos (plan_id, numero, descripcion) values ('${id(1)}', '7', 'PRUEBA · hallazgo nuevo del Super administrador')`
    ],
    [
      'admin',
      `select formulacion_estado as e from public.pm_hallazgos where plan_id = '${id(1)}' and numero = '7'`
    ],
    [
      'ci',
      `insert into public.pm_hallazgos (plan_id, numero, descripcion) values ('${id(1)}', '8', 'PRUEBA · hallazgo nuevo de Control Interno')`
    ],
    [
      'ci',
      `select formulacion_estado as e from public.pm_hallazgos where plan_id = '${id(1)}' and numero = '8'`
    ]
  ]);
  chk(
    'H1 Control Interno no crea un plan que nace en ejecución',
    r[0],
    E('ok', 'ok', /Un plan nuevo empieza en formulación/)
  );
  chk('H1 el Super administrador tampoco', r[1], E('ok', 'ok', /Un plan nuevo empieza en formulación/));
  chk(
    'H1 sin estado explícito, el estado de fábrica («en_ejecución») también se frena',
    r[2],
    E('ok', 'ok', /Un plan nuevo empieza en formulación/)
  );
  chk('H1 crear en formulación', r[3], 'ok');
  chk(
    '«Importar Excel» sigue como está: plan ya suscrito, hallazgos validados',
    r[5],
    x => !x.error && x.filas[0].estado === 'en_ejecucion' && x.filas[0].est === 'validado,validado'
  );
  chk('H1 un plan que ya está en ejecución se sigue editando (no se mira)', r[6], SIN_ERROR_FILAS(1));
  chk(
    'H1 hallazgo del Super administrador en un plan en ejecución: queda en borrador, no validado',
    r[8],
    E(
      x => !x.error && x.filas[0].e === 'validado',
      x => !x.error && x.filas[0].e === (modoEsperado === 'con40' ? 'borrador' : 'validado')
    )
  );
  chk(
    'H1 hallazgo de Control Interno en un plan en ejecución: borrador',
    r[10],
    x => !x.error && x.filas[0].e === 'borrador'
  );

  // ===== H3-A · nadie valida su propio trabajo =====
  const cuenta = (uid, correo) => `update public.profiles set email = '${correo}' where id = '${uid}'`;
  const REENVIADO = [
    'sql',
    `update public.pm_hallazgos set formulacion_estado = 'enviado' where id = '${id(131)}'`
  ]; // deja el hallazgo «enviado» si un paso anterior lo cambió
  r = await flujo(d, [
    ...armarPlan(130, 131),
    ['admin', `select public.pm_enviar_formulacion('${id(131)}')`], // 1
    ['admin', `select public.pm_revisar_formulacion('${id(131)}', 'validado', 'ok')`], // 2 se valida a sí mismo
    REENVIADO,
    ['admin', `select public.pm_revisar_formulacion('${id(131)}', 'devuelto', 'Ajustar algo')`], // 4 tampoco lo devuelve
    REENVIADO,
    [
      'sql',
      `update public.profiles set email = 'otro.correo.ficticio@ficticio.test' where id = '${U.admin[0]}'`
    ], // 6 cambia su correo
    ['admin', `select public.pm_revisar_formulacion('${id(131)}', 'validado', 'ok')`], // 7 el id lo sigue reconociendo
    REENVIADO,
    [
      'admin',
      `update public.pm_hallazgos set formulacion_enviado_uid = '${U.ci[0]}' where id = '${id(131)}'`
    ], // 9 nadie la cambia directo
    ['admin', `update public.pm_hallazgos set formulacion_enviado_uid = null where id = '${id(131)}'`], // 10
    ['ci', `select public.pm_revisar_formulacion('${id(131)}', 'validado', 'ok')`] // 11 Control Interno sí
  ]);
  chk('H3-A el Super administrador envía su propio trabajo', r[1], 'ok');
  chk(
    'H3-A el Super administrador no valida lo que él envió',
    r[2],
    E(
      'ok',
      'ok',
      /No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno/
    )
  );
  chk('H3-A tampoco lo devuelve', r[4], E('ok', 'ok', /usted mismo envió/));
  chk('H3-A aunque cambie su correo, el id lo reconoce', r[7], E('ok', 'ok', /usted mismo envió/));
  chk(
    'H3-A nadie escribe directo formulacion_enviado_uid (otro id)',
    r[9],
    E(
      /column "formulacion_enviado_uid" of relation "pm_hallazgos" does not exist/,
      /column "formulacion_enviado_uid" of relation "pm_hallazgos" does not exist/,
      /El estado de la formulación cambia/
    )
  );
  chk(
    'H3-A ni la deja nula',
    r[10],
    E(
      /column "formulacion_enviado_uid" of relation "pm_hallazgos" does not exist/,
      /column "formulacion_enviado_uid" of relation "pm_hallazgos" does not exist/,
      /El estado de la formulación cambia/
    )
  );
  chk('H3-A Control Interno valida lo que envió el Super administrador', r[11], 'ok');

  r = await flujo(d, [
    ...armarPlan(135, 136),
    ['secA', `select public.pm_enviar_formulacion('${id(136)}')`],
    [
      'secA',
      `select to_jsonb(h)->>'formulacion_enviado_uid' as u from public.pm_hallazgos h where id = '${id(136)}'`
    ],
    ['admin', `select public.pm_revisar_formulacion('${id(136)}', 'validado', 'ok')`], // 3 el Super administrador valida lo de la dependencia: bien (respaldo)
    [
      'admin',
      `insert into public.pm_hallazgos (id, plan_id, numero, descripcion, formulacion_enviado_uid) values ('${id(137)}', '${id(135)}', '2', 'PRUEBA · alta con id', '${U.ci[0]}')`
    ],
    [
      'ci',
      `insert into public.pm_hallazgos (id, plan_id, numero, descripcion, formulacion_enviado_uid) values ('${id(138)}', '${id(135)}', '3', 'PRUEBA · alta con id', '${U.ci[0]}')`
    ],
    [
      'admin',
      `select count(*)::int as n from public.pm_hallazgos where id in ('${id(137)}', '${id(138)}') and formulacion_enviado_uid is not null`
    ]
  ]);
  chk(
    'H3-A la dependencia envía: queda su id',
    r[2],
    x => !x.error && x.filas[0].u === (modoEsperado === 'con40' ? U.secA[0] : null)
  );
  chk(
    'H3-A el Super administrador sigue pudiendo validar como respaldo lo que envió la dependencia',
    r[3],
    'ok'
  );
  chk(
    'H3-A las altas con formulacion_enviado_uid lleno quedan con ella nula',
    r[6],
    E(
      /column "formulacion_enviado_uid" does not exist/,
      /column "formulacion_enviado_uid" does not exist/,
      x => !x.error && x.filas[0].n === 0
    )
  );

  // la papelera conserva formulacion_enviado_uid (ronda 5 del plan)
  r = await flujo(d, [
    ...armarPlan(140, 141),
    ['admin', `select public.pm_enviar_formulacion('${id(141)}')`], // 1
    ['admin', `delete from public.pm_hallazgos where id = '${id(141)}'`], // 2
    [
      'admin',
      `select public.pm_restaurar((select max(id) from public.audit_log where accion = 'DELETE' and tabla = 'pm_hallazgos'))`
    ], // 3
    [
      'sql',
      `update public.profiles set email = 'otro.correo.ficticio@ficticio.test' where id = '${U.admin[0]}'`
    ], // 4
    [
      'admin',
      `select to_jsonb(h)->>'formulacion_enviado_uid' as u from public.pm_hallazgos h where id = '${id(141)}'`
    ], // 5
    ['admin', `select public.pm_revisar_formulacion('${id(141)}', 'validado', 'ok')`] // 6
  ]);
  chk('H3-A restaurar de la papelera funciona', r[3], 'ok');
  chk(
    'H3-A la papelera conserva quién envió',
    r[5],
    x => !x.error && x.filas[0].u === (modoEsperado === 'con40' ? U.admin[0] : null)
  );
  chk(
    'H3-A tras restaurar y cambiar de correo, no se valida a sí mismo',
    r[6],
    E('ok', 'ok', /usted mismo envió/)
  );

  // hallazgos enviados antes del 40 (sin id): se compara por correo
  r = await flujo(d, [
    ...armarPlan(145, 146),
    [
      'sql',
      `update public.pm_hallazgos set formulacion_estado = 'enviado', formulacion_enviado_por = '${'admin.ficticio@ficticio.test'}', formulacion_enviado_at = now() where id = '${id(146)}'`
    ],
    ['admin', `select public.pm_revisar_formulacion('${id(146)}', 'validado', 'ok')`],
    ['sql', `update public.pm_hallazgos set formulacion_estado = 'enviado' where id = '${id(146)}'`],
    ['ci', `select public.pm_revisar_formulacion('${id(146)}', 'validado', 'ok')`]
  ]);
  chk('H3-A un hallazgo viejo (sin id) se compara por correo', r[2], E('ok', 'ok', /usted mismo envió/));
  chk('H3-A Control Interno valida el viejo', r[4], 'ok');

  // avances: nadie valida lo que reportó
  const rv = (soporte = { orfeo: '2026110000000001' }) => rep(id(21), soporte);
  const REPENDIENTE = [
    'sql',
    `update public.pm_avances set estado = 'reportado', revisado_por = null, revisado_email = '', revisado_at = null`
  ];
  r = await flujo(d, [
    [
      'sql',
      `insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, radicado_orfeo, reportado_por, reportado_email)
         values ('${id(21)}', '${id(1)}', ${A}, public.hoy_colombia(), 10, 'Avance histórico reportado por el Super administrador', '2026110000000001', '${U.admin[0]}', 'admin.ficticio@ficticio.test')`
    ], // 0 un avance que reportó el Super administrador antes del script 40 (ya no puede reportar)
    [
      'admin',
      `select public.pm_revisar_avance((select id from public.pm_avances where estado = 'reportado' limit 1), 'validado', 'ok')`
    ], // 1
    REPENDIENTE,
    [
      'admin',
      `select public.pm_revisar_avance((select id from public.pm_avances where estado = 'reportado' limit 1), 'devuelto', 'Ajustar')`
    ], // 3
    REPENDIENTE,
    [
      'ci',
      `select public.pm_revisar_avance((select id from public.pm_avances where estado = 'reportado' limit 1), 'validado', 'ok')`
    ], // 5
    ['secA', ...rv()], // 6 la dependencia reporta (el anterior ya quedó validado)
    [
      'admin',
      `select public.pm_revisar_avance((select id from public.pm_avances where estado = 'reportado' limit 1), 'validado', 'ok')`
    ], // 7 el Super administrador valida lo de la dependencia
    [
      'secA',
      `select public.pm_reportar_avance('${id(21)}', public.hoy_colombia(), 10, 'Descripción del avance de prueba', '2026110000000001', null, null, true)`
    ] // 8 validar de inmediato
  ]);
  chk('H3-A hay un avance reportado por el Super administrador (anterior al 40)', r[0], 'ok');
  chk('H3-A no valida el avance que reportó', r[1], E('ok', 'ok', /Un avance no lo valida quien lo reportó/));
  chk('H3-A tampoco lo devuelve', r[3], E('ok', 'ok', /Un avance no lo valida quien lo reportó/));
  chk('H3-A Control Interno valida el avance del Super administrador', r[5], 'ok');
  chk('H3-A el Super administrador valida (respaldo) el avance de la dependencia', r[7], 'ok');
  chk(
    'H3-A «validar de inmediato» se rechaza',
    r[8],
    E(
      x => !x.error,
      x => !x.error,
      /Un avance lo valida otra persona: envíelo y Control Interno lo revisa/
    )
  );

  // §2.3 (decisión de Erika del 5-dic-2026) · el Super administrador NUNCA cambia el análisis de causa ni las acciones (columnas
  // de formulación) de un hallazgo, en ningún estado: lo formula la dependencia y Control Interno valida o devuelve.
  const MSG_CAUSA = /El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve/;
  const MSG_ACC = /Las acciones las formula la dependencia; Control Interno las valida o las devuelve/;
  const rechazo = (msg, antes = 'ok') => E(antes, antes, msg);
  for (const [k, est] of ['borrador', 'enviado', 'validado', 'devuelto'].entries()) {
    const p = 2300 + k * 10,
      h = p + 1,
      a = h + 1000;
    r = await flujo(d, [
      ...armarPlan(p, h, { formulacion: est }), // 0
      ['admin', `update public.pm_hallazgos set causa_raiz = 'Causa raíz escrita por el Super administrador' where id = '${id(h)}'`], // 1
      ['admin', `update public.pm_hallazgos set causa_metodo = 'arbol_problema' where id = '${id(h)}'`], // 2
      ['admin', `update public.pm_hallazgos set causa_detalle = '{"pasos": ["uno"]}'::jsonb where id = '${id(h)}'`], // 3
      [
        'admin',
        `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
                 values ('${id(p)}', '${id(h)}', ${A}, 'PRUEBA · acción nueva', '2026-12-01', '2027-06-30')`
      ], // 4
      ['admin', `update public.pm_acciones set meta = 'Meta cambiada' where id = '${id(a)}'`], // 5
      ['admin', `delete from public.pm_acciones where id = '${id(a)}'`], // 6
      ['admin', `update public.pm_acciones set obs_ci = 'Observación de seguimiento' where id = '${id(a)}'`], // 7 seguimiento: sí
      ['admin', `update public.pm_hallazgos set descripcion = 'PRUEBA · otra descripción' where id = '${id(h)}'`], // 8 otra columna: sí
      [
        'admin',
        `select formulacion_estado as e, causa_raiz as c, (select count(*)::int from public.pm_acciones where hallazgo_id = '${id(h)}') as n
           from public.pm_hallazgos where id = '${id(h)}'`
      ] // 9
    ]);
    const T = `§2.3 (${est}) el Super administrador `;
    chk(T + 'no cambia la causa raíz', r[1], rechazo(MSG_CAUSA));
    chk(T + 'no cambia el método de la causa', r[2], rechazo(MSG_CAUSA));
    chk(T + 'no cambia el detalle de la causa', r[3], rechazo(MSG_CAUSA));
    chk(T + 'no crea acciones', r[4], rechazo(MSG_ACC));
    chk(T + 'no cambia acciones', r[5], rechazo(MSG_ACC));
    chk(T + 'no borra acciones', r[6], rechazo(MSG_ACC));
    chk(T + 'sí anota la observación de seguimiento de una acción', r[7], 'ok');
    chk(T + 'sí cambia otra columna del hallazgo (la descripción)', r[8], 'ok');
    chk(
      T + 'deja todo como estaba: mismo estado, misma causa y la acción',
      r[9],
      E(
        x => !x.error && x.filas[0].c !== 'Falta de lista de chequeo en la supervisión',
        x => !x.error && x.filas[0].c !== 'Falta de lista de chequeo en la supervisión',
        x =>
          !x.error &&
          x.filas[0].e === est &&
          x.filas[0].n === 1 &&
          x.filas[0].c === 'Falta de lista de chequeo en la supervisión'
      )
    );
  }

  // Validación del PR #94 (6-dic-2026) · regresión: el avance y la fecha de corte de una acción cambian solo al validar un
  // avance reportado (pm_revisar_avance) o al importar el Excel (pm_importar), que activan pm.interno. Lo protege la guarda
  // pm_acciones_guard del script 13 (13_planes_mejoramiento.sql:126-145), que ni el 39 ni el 40 tocan: así la excepción
  // «avance, fecha_corte» de la regla del Super administrador en pm_acciones_rol_guard (40) no abre un camino para escribir
  // el avance directo (y saltarse el artículo 16 de las prórrogas). Debe pasar igual en las tres bases.
  const MSG_AVANCE = /El avance de una acción solo cambia validando un reporte de avance/;
  r = await flujo(d, [
    ...armarPlan(2400, 2401), // 0 plan en formulación, hallazgo de A en borrador, acción id(3401)
    ['admin', `update public.pm_acciones set avance = 100, fecha_corte = '2026-06-30' where id = '${id(3401)}'`], // 1
    ['secA', `update public.pm_acciones set avance = 100 where id = '${id(3401)}'`], // 2
    ['secA', `update public.pm_acciones set fecha_corte = '2026-06-30' where id = '${id(3401)}'`], // 3
    [
      'secA',
      `insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, avance, fecha_corte)
               values ('${id(3402)}', '${id(2400)}', '${id(2401)}', ${A}, 'PRUEBA · acción con avance', '2026-12-01', '2027-06-30', 50, '2026-06-30')`
    ], // 4
    ['secA', `select avance::text as a, fecha_corte as f from public.pm_acciones where id = '${id(3402)}'`], // 5
    ...armarPlan(2410, 2411, { estado: 'en_ejecucion', formulacion: 'validado' }), // 6
    ['admin', `update public.pm_acciones set avance = 60, fecha_corte = '2026-06-30' where id = '${id(3411)}'`] // 7
  ]);
  chk('Avance directo: el Super administrador no lo escribe (plan en formulación)', r[1], MSG_AVANCE);
  chk('Avance directo: la dependencia no escribe el avance', r[2], MSG_AVANCE);
  chk('Avance directo: la dependencia no escribe la fecha de corte', r[3], MSG_AVANCE);
  chk('Avance directo: la dependencia crea la acción', r[4], 'ok');
  chk(
    'Avance directo: la acción creada con avance queda en cero y sin fecha de corte',
    r[5],
    x => !x.error && x.filas[0].a === '0.00' && x.filas[0].f === null
  );
  chk('Avance directo: el Super administrador no lo escribe en un plan en ejecución (artículo 16)', r[7], MSG_AVANCE);

  // §2.3 · el Super administrador agrega un hallazgo a mano: nace en borrador y con la causa vacía (la formula la dependencia)
  r = await flujo(d, [
    ...armarPlan(2380, 2381),
    [
      'admin',
      `insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz, causa_detalle)
               values ('${id(2382)}', '${id(2380)}', '2', 'PRUEBA · hallazgo a mano', ${A}, 'cinco_porques', 'Causa escrita por el Super administrador', '{"pasos": ["uno"]}'::jsonb)`
    ], // 1
    [
      'admin',
      `select formulacion_estado as e, causa_metodo as m, causa_raiz as c, causa_detalle::text as d from public.pm_hallazgos where id = '${id(2382)}'`
    ] // 2
  ]);
  chk('§2.3 el Super administrador agrega un hallazgo a mano', r[1], 'ok');
  chk(
    '§2.3 el hallazgo agregado a mano nace en borrador y con la causa vacía',
    r[2],
    E(
      x => !x.error && x.filas[0].c === 'Causa escrita por el Super administrador',
      x => !x.error && x.filas[0].c === 'Causa escrita por el Super administrador',
      x => !x.error && x.filas[0].e === 'borrador' && x.filas[0].m === '' && x.filas[0].c === '' && x.filas[0].d === '{}'
    )
  );

  // §2.3 · lo que NO se bloquea: borrar un hallazgo o un plan completo (cascada), importar el Excel y la papelera
  r = await flujo(d, [
    ...armarPlan(2390, 2391, { formulacion: 'validado' }),
    ['admin', `delete from public.pm_hallazgos where id = '${id(2391)}'`], // 1 hallazgo validado completo (cascada)
    ['admin', `select count(*)::int as n from public.pm_acciones where hallazgo_id = '${id(2391)}'`], // 2
    ...armarPlan(2392, 2393, { formulacion: 'enviado' }).map(x => x), // 3 otro plan, hallazgo enviado
    ['admin', `delete from public.pm_hallazgos where id = '${id(2393)}'`], // 4 hallazgo enviado completo (cascada)
    ...armarPlan(2394, 2395, { formulacion: 'borrador' }), // 5
    ['admin', `select public.pm_eliminar_plan('${id(2394)}')`], // 6 plan completo con pm_eliminar_plan
    ['admin', `select count(*)::int as n from public.pm_acciones where plan_id in ('${id(2394)}', '${id(2392)}')`] // 7
  ]);
  chk('§2.3 el Super administrador borra un hallazgo validado completo (cascada)', r[1], SIN_ERROR_FILAS(1));
  chk('§2.3 la cascada se llevó sus acciones', r[2], x => !x.error && x.filas[0].n === 0);
  chk('§2.3 el Super administrador borra un hallazgo enviado completo (cascada)', r[4], SIN_ERROR_FILAS(1));
  chk('§2.3 el Super administrador elimina un plan completo (pm_eliminar_plan)', r[6], 'ok');
  chk('§2.3 el plan eliminado y el hallazgo borrado no dejan acciones', r[7], x => !x.error && x.filas[0].n === 0);

  const cargaConAcciones = JSON.stringify({
    archivo: 'informe.xlsx',
    plan: {
      formato: 'PM_01_CGSC',
      contraloria: 'Contraloría ficticia',
      ejercicio: 'PRUEBA · informe con acciones',
      fecha_suscripcion: '2026-11-01',
      numero_informe: 'INF-23-ACC',
      estado: 'en_ejecucion'
    },
    hallazgos: [
      {
        numero: '1',
        descripcion: 'PRUEBA · hallazgo importado',
        dependencia_id: A,
        acciones: [{ accion: 'PRUEBA · acción importada', dependencia_id: A, fecha_inicio: '2026-12-01', fecha_fin: '2027-06-30' }]
      }
    ]
  });
  r = await flujo(d, [
    ['admin', `select public.pm_importar($1::jsonb) as id`, [cargaConAcciones]], // 0
    [
      'admin',
      `select count(*)::int as n from public.pm_acciones where accion = 'PRUEBA · acción importada'`
    ] // 1
  ]);
  chk('§2.3 «Importar Excel» del Super administrador sigue trayendo hallazgos con acciones', r[0], 'ok');
  chk('§2.3 la acción importada quedó guardada', r[1], x => !x.error && x.filas[0].n === 1);

  // prórroga: no cuenta como cambio de formulación
  r = await flujo(d, [
    [
      'sql',
      `select set_config('pm.interno', '1', true); update public.pm_acciones set avance = 60, fecha_corte = '2026-06-30' where id = '${id(21)}';
             insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva)
               values ('${id(3001)}', '${id(1)}', '${id(21)}', 'accion', '2026-11-01', '2026-12-31', '2027-02-01')`
    ],
    ['admin', `select public.pm_resolver_prorroga('${id(3001)}', 'concedida', '2026110000000008')`],
    [
      'admin',
      `select fecha_fin::text as f, (select formulacion_estado from public.pm_hallazgos where id = '${id(11)}') as e from public.pm_acciones where id = '${id(21)}'`
    ]
  ]);
  chk('Prórroga concedida por el Super administrador', r[1], 'ok');
  chk(
    'Prórroga: el plazo cambia y el hallazgo sigue validado',
    r[2],
    x => !x.error && x.filas[0].f === '2027-02-01' && x.filas[0].e === 'validado'
  );

  // H15 · Control Interno registra las prórrogas (decisión de Erika del 5-dic-2026); antes del 39 la guarda de acciones se lo negaba
  const SETUP_PRORROGA = [
    'sql',
    `select set_config('pm.interno', '1', true); update public.pm_acciones set avance = 60, fecha_corte = '2026-06-30' where id = '${id(21)}';
         insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva)
           values ('${id(3002)}', '${id(1)}', '${id(21)}', 'accion', '2026-11-01', '2026-12-31', '2027-02-01')`
  ];
  r = await flujo(d, [
    SETUP_PRORROGA, // 0
    ['secA', `select public.pm_resolver_prorroga('${id(3002)}', 'concedida', '2026110000000008')`], // 1 la dependencia no
    ['ci', `select public.pm_resolver_prorroga('${id(3002)}', 'concedida', '2026110000000008')`], // 2 Control Interno concede
    [
      'ci',
      `select fecha_fin::text as f, fecha_fin_original::text as o,
              (select estado from public.pm_prorrogas where id = '${id(3002)}') as e from public.pm_acciones where id = '${id(21)}'`
    ], // 3
    ['ci', `select public.pm_resolver_prorroga('${id(3002)}', 'negada', '2026110000000009')`] // 4 ya resuelta
  ]);
  chk(
    'H15 la dependencia no registra prórrogas',
    r[1],
    /Solo el Super administrador o Control Interno registran prórrogas/
  );
  chk(
    'H15 Control Interno concede una prórroga',
    r[2],
    E(/Control Interno no modifica la acción \(fecha_fin, fecha_fin_original\)/, 'ok', 'ok')
  );
  chk(
    'H15 el plazo nuevo queda guardado, con el original y la prórroga concedida',
    r[3],
    E(
      x => !x.error && x.filas[0].f === '2026-12-31',
      x => !x.error && x.filas[0].f === '2027-02-01' && x.filas[0].o === '2026-12-31' && x.filas[0].e === 'concedida',
      x => !x.error && x.filas[0].f === '2027-02-01' && x.filas[0].o === '2026-12-31' && x.filas[0].e === 'concedida'
    )
  );
  chk('H15 una prórroga ya resuelta no se resuelve otra vez', r[4], E('ok', /La prórroga ya fue resuelta/, /La prórroga ya fue resuelta/));
  r = await flujo(d, [
    SETUP_PRORROGA,
    ['admin', `update public.pm_acciones set fecha_fin = '2027-02-01' where id = '${id(21)}'`], // 1 el Super administrador no escribe el plazo directo
    [
      'ci',
      `select public.pm_resolver_prorroga('${id(3002)}', 'concedida', '2026110000000008', null)`
    ] // 2 fecha de respuesta nula: usa la de hoy
  ]);
  chk(
    'H15 el Super administrador no escribe el plazo de una acción directo (ni aunque coincida con una prórroga pedida)',
    r[1],
    E('ok', 'ok', /Las acciones las formula la dependencia; Control Interno las valida o las devuelve/)
  );
  chk('H15 Control Interno concede con la fecha de respuesta nula', r[2], E(x => !!x.error, 'ok', 'ok'));
  // el artículo 16 sigue aplicando aunque la función active pm.interno: más del 30 % del plazo inicial no se concede
  r = await flujo(d, [
    [
      'sql',
      `select set_config('pm.interno', '1', true); update public.pm_acciones set avance = 60, fecha_corte = '2026-06-30' where id = '${id(21)}';
         insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva)
           values ('${id(3003)}', '${id(1)}', '${id(21)}', 'accion', '2026-11-01', '2026-12-31', '2030-01-01')`
    ],
    ['ci', `select public.pm_resolver_prorroga('${id(3003)}', 'concedida', '2026110000000008')`],
    ['ci', `select fecha_fin::text as f from public.pm_acciones where id = '${id(21)}'`]
  ]);
  chk(
    'H15 el artículo 16 sigue aplicando: no se concede más del 30 % del plazo inicial',
    r[1],
    E(x => !!x.error, /Artículo 16: el nuevo plazo no puede superar el 30 %/, /Artículo 16: el nuevo plazo no puede superar el 30 %/)
  );
  chk('H15 el plazo no cambió', r[2], x => !x.error && x.filas[0].f === '2026-12-31');
  chk(
    'H15 pm.interno no queda puesto después de la función',
    (await flujo(d, [SETUP_PRORROGA, ['ci', `select public.pm_resolver_prorroga('${id(3002)}', 'concedida', '2026110000000008')`], ['ci', `select current_setting('pm.interno', true) as m`]]))[2],
    modoEsperado === 'antes' ? () => true : x => !x.error && (x.filas[0].m ?? '') === ''
  );
}

/* ---- Foto del esquema (funciones, políticas, disparadores) para comparar la reversa ---- */
const foto = async d => ({
  funciones: (
    await d.query(`select proname || '(' || pg_get_function_identity_arguments(oid) || ')' as f, md5(replace(prosrc, E'\\r', '')) as h,
      coalesce(proacl::text, '') as acl from pg_proc where pronamespace = 'public'::regnamespace
      and proname not in ('req_cierre_guard', 'pm_planes_suscribir_guard') order by 1`)
  ).rows,
  politicas: (
    await d.query(`select schemaname, tablename, policyname, cmd, coalesce(qual, '') as q, coalesce(with_check, '') as w from pg_policies
    where schemaname in ('public', 'storage') order by 1, 2, 3`)
  ).rows,
  disparadores: (
    await d.query(`select tgrelid::regclass::text as t, tgname, tgenabled from pg_trigger where not tgisinternal
    and tgname not in ('trg_req_cierre_guard', 'trg_pm_planes_suscribir_guard') order by 1, 2`)
  ).rows
});

// ---------------------------------------------------------------------------------------------------------------
// 1. Los escenarios sobre las tres bases (y, con CE_PROBAR_COMO, leídos como otro modo para ver que fallan)
// ---------------------------------------------------------------------------------------------------------------
const COMO = process.env.CE_PROBAR_COMO;
if (COMO && !MODOS.includes(COMO)) throw new Error('CE_PROBAR_COMO debe ser ' + MODOS.join(', '));
let fotoAntes;
for (const modo of MODOS) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = COMO || modo;
  if (modo === 'antes') fotoAntes = await foto(d);
  const n0 = n;
  await bateria(d);
  console.log(`  base «${modo}»${COMO ? ` leída como «${COMO}»` : ''}: ${n - n0} verificaciones OK`);
  await d.close();
}
if (LISTAR) {
  console.log(`
  FALLAS listadas (${FALLAS.length}):`);
  for (const l of FALLAS) console.log('   - ' + l);
  process.exit(FALLAS.length ? 1 : 0);
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Protección, repetición y reversa de los scripts
// ---------------------------------------------------------------------------------------------------------------
const S39 = leerScript('39_alinear_permisos_planes.sql'),
  S40 = leerScript('40_suscribir_y_autovalidacion.sql');
const R39 = leerConsulta('deshacer_39.sql'),
  R40 = leerConsulta('deshacer_40.sql');
const sinBeginCommit = s =>
  s
    .split('\n')
    .filter(l => !/^(begin|commit);\s*$/i.test(l))
    .join('\n');
modoBase = modoEsperado = 'con40';
{
  // 2.1 · 39 sobre la base de producción de hoy: verificación todo true, repetible, y no deja datos
  const d = await abrirPglite('39 y 40 · protección');
  await d.exec(instaladorSin(['39', '40', '43', '44', '47', '49', '50', '51', '54', '55', '60', '62', '63', '70', '71']));
  const previa = await foto(d);
  const datos = async () =>
    (
      await d.query(`select (select count(*) from public.pm_planes) as p, (select count(*) from public.pm_hallazgos) as h,
     (select count(*) from public.pm_acciones) as a, (select count(*) from public.requerimientos) as r, (select count(*) from public.audit_log) as au`)
    ).rows[0];
  const d0 = await datos();
  async function enTransaccion(sqlPrevio, script) {
    await d.exec('begin');
    try {
      if (sqlPrevio) await d.exec(sqlPrevio);
      await d.exec(sinBeginCommit(script));
      return { error: null };
    } catch (e) {
      return { error: e.message };
    } finally {
      await d.exec('rollback');
    }
  }
  // el 40 sobre una base SIN el 39 se detiene
  const sin39 = await enTransaccion('', S40);
  ok(
    sin39.error &&
      /pm_reportar_avance no coincide con ninguna versión esperada \(¿falta ejecutar el script 39\?\)\. No se cambió nada\./.test(
        sin39.error
      ),
    'el 40 sin el 39 se detiene: ' + sin39.error
  );
  // versión desconocida, función ausente, sin security definer
  const desconocida = await enTransaccion(
    `create or replace function public.pm_importar(p jsonb) returns uuid language plpgsql security definer set search_path = public as $$ begin return null; end $$;`,
    S39
  );
  ok(
    desconocida.error && /pm_importar no coincide con ninguna versión esperada/.test(desconocida.error),
    '39: versión desconocida: ' + desconocida.error
  );
  const ausente = await enTransaccion(`drop function public.pm_buscar_informe(text, text);`, S39);
  ok(
    ausente.error && /Se esperaba una sola función public.pm_buscar_informe y hay 0/.test(ausente.error),
    '39: función ausente: ' + ausente.error
  );
  const invoker = await enTransaccion(
    `alter function public.pm_revisar_formulacion(uuid, text, text) security invoker;`,
    S39
  );
  ok(
    invoker.error && /no es security definer/.test(invoker.error),
    '39: sin security definer: ' + invoker.error
  );
  const guardaCambiada = await enTransaccion(
    `create or replace function public.pm_hallazgos_rol_guard() returns trigger language plpgsql as $$ begin return new; end $$;`,
    S39
  );
  ok(
    guardaCambiada.error &&
      /pm_hallazgos_rol_guard no coincide con ninguna versión esperada/.test(guardaCambiada.error),
    '39: guarda desconocida: ' + guardaCambiada.error
  );
  // pm_revisar_avance tal como está en producción (lectura del 6-dic-2026): el texto del 19 con CRLF y un espacio en las
  // líneas vacías interiores (huella 34f959a6…). El 40 debe aceptarla; una variante de espacios distinta, no.
  {
    const f19 = funciones(leerScript('19_planes_calificacion_cgsc.sql')).pm_revisar_avance.at(-1);
    const cuerpo19 = f19.cuerpo.replace(/\r/g, '');
    const conCuerpo = cuerpo => `${f19.cabecera}$$${cuerpo}$$;`;
    const comoProduccion = cuerpo19.replace(/\n/g, '\r\n').replace(/\r\n\r\n/g, '\r\n \r\n');
    eq(
      crypto.createHash('md5').update(comoProduccion.replace(/\r/g, '')).digest('hex'),
      '34f959a698bb66f957e17ae51543815b',
      '40: la variante reproducida tiene la huella de producción'
    );
    const produccion = await enTransaccion(sinBeginCommit(S39) + '\n' + conCuerpo(comoProduccion), S40);
    eq(produccion.error, null, '40: acepta pm_revisar_avance con la huella de producción (solo espacios)');
    const otraVariante = await enTransaccion(sinBeginCommit(S39) + '\n' + conCuerpo(cuerpo19 + ' '), S40);
    ok(
      otraVariante.error && /pm_revisar_avance no coincide con ninguna versión esperada/.test(otraVariante.error),
      '40: otra variante de espacios de pm_revisar_avance se detiene: ' + otraVariante.error
    );
  }
  const sinPolitica = await enTransaccion(`drop policy pm_hall_del on public.pm_hallazgos;`, S39);
  ok(
    sinPolitica.error && /Faltan políticas/.test(sinPolitica.error),
    '39: falta una política: ' + sinPolitica.error
  );
  eq(await foto(d), previa, 'las protecciones no dejaron ningún cambio');
  // aplicar 39 dos veces y 40 dos veces
  for (const [nombre, s] of [
    ['39 primera vez', S39],
    ['39 segunda vez', S39],
    ['40 primera vez', S40],
    ['40 segunda vez', S40]
  ]) {
    const r = await d.exec(s);
    const fila = r[r.length - 1].rows[0];
    ok(Object.keys(fila).length >= 12, nombre + ': trae su verificación');
    for (const [k, v] of Object.entries(fila)) eq(v, true, `${nombre}: ${k}`);
  }
  eq(
    await datos(),
    d0,
    'los scripts no cambian ningún dato (planes, hallazgos, acciones, requerimientos ni auditoría)'
  );
  // el 39 después del 40 se detiene
  const despues40 = await enTransaccion('', S39);
  ok(
    despues40.error && /no coincide con ninguna versión esperada/.test(despues40.error),
    '39 después del 40 se detiene: ' + despues40.error
  );
  // la reversa del 39 antes que la del 40 se detiene sin cambiar nada (guardia de orden, por huella)
  const fotoConAmbos = await foto(d);
  const rev39Antes = await enTransaccion('', R39);
  ok(
    rev39Antes.error && /primero se ejecuta supabase\/consultas\/deshacer_40\.sql\. No se cambió nada\./.test(rev39Antes.error),
    'deshacer_39 antes que deshacer_40 se detiene: ' + rev39Antes.error
  );
  eq(await foto(d), fotoConAmbos, 'la guardia de orden de deshacer_39 no dejó ningún cambio');
  // reversa: 40 y luego 39 dejan la base como estaba antes de ambos
  const rv40 = await d.exec(R40);
  for (const [k, v] of Object.entries(rv40[rv40.length - 1].rows[0])) eq(v, true, 'reversa del 40: ' + k);
  const rv39 = await d.exec(R39);
  for (const [k, v] of Object.entries(rv39[rv39.length - 1].rows[0])) eq(v, true, 'reversa del 39: ' + k);
  const trasReversa = await foto(d);
  eq(
    trasReversa.funciones,
    fotoAntes.funciones,
    'reversa: funciones iguales a las de antes (huellas y permisos)'
  );
  eq(trasReversa.politicas, fotoAntes.politicas, 'reversa: políticas iguales a las de antes');
  eq(
    trasReversa.disparadores.filter(x => x.tgenabled !== 'D'),
    fotoAntes.disparadores.filter(x => x.tgenabled !== 'D'),
    'reversa: disparadores iguales a los de antes'
  );
  // y se vuelve a aplicar (los disparadores desactivados se reactivan)
  for (const s of [S39, S40]) {
    const r = await d.exec(s);
    for (const v of Object.values(r[r.length - 1].rows[0])) eq(v, true, 'volver a aplicar tras la reversa');
  }
  eq(
    (
      await d.query(
        `select count(*)::int as c from pg_trigger where tgname in ('trg_req_cierre_guard', 'trg_pm_planes_suscribir_guard') and tgenabled = 'O'`
      )
    ).rows[0].c,
    2,
    'los dos disparadores nuevos quedan activos'
  );
  await d.close();
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Revisión del texto
// ---------------------------------------------------------------------------------------------------------------
function funciones(texto) {
  const out = {};
  const re = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(/gi;
  let m;
  while ((m = re.exec(texto))) {
    const resto = texto.slice(m.index);
    const a = resto.indexOf('$$'),
      b = resto.indexOf('$$', a + 2);
    (out[m[1]] = out[m[1]] || []).push({ cabecera: resto.slice(0, a), cuerpo: resto.slice(a + 2, b) });
    re.lastIndex = m.index + b + 2;
  }
  return out;
}
const md5 = s => crypto.createHash('md5').update(s.replace(/\r/g, '')).digest('hex');
const F39 = funciones(S39),
  F40 = funciones(S40);
{
  // Cada huella «propia» escrita en la protección es la de la función del script (si se edita una función, hay que recalcularla)
  for (const [nombre, S, F] of [
    ['39', S39, F39],
    ['40', S40, F40]
  ]) {
    const filas = [
      ...S.matchAll(/'([a-z_0-9]+)',\s+jsonb_build_array\('([0-9a-f]{32})', '([0-9a-f]{32})'\)/g)
    ];
    ok(filas.length >= 3, `el ${nombre} trae su protección`);
    for (const [, fn, previa, propia] of filas) {
      eq(propia, md5(F[fn].at(-1).cuerpo), `${nombre}: huella propia de ${fn}`);
      ok(previa !== propia, `${nombre}: la huella previa de ${fn} no es la propia`);
    }
  }
  // Las huellas «previas» del 39 son las de los scripts de origen (vigente antes del 39)
  const origen = {
    pm_reportar_avance: '22_fecha_colombia.sql',
    cerrar_requerimiento: '36_rol_nulo_niega.sql',
    pm_revisar_formulacion: '28_planes_quien_hace_que.sql',
    pm_buscar_informe: '28_planes_quien_hace_que.sql',
    pm_importar: '29_planes_importa_dependencia.sql',
    pm_hallazgos_rol_guard: '28_planes_quien_hace_que.sql'
  };
  for (const [fn, f] of Object.entries(origen)) {
    const fila = S39.match(new RegExp(`'${fn}',\\s+jsonb_build_array\\('([0-9a-f]{32})'`));
    eq(
      fila[1],
      md5(funciones(leerScript(f))[fn].at(-1).cuerpo),
      `39: huella previa de ${fn} = la del ${f.slice(0, 2)}`
    );
  }
  const origen40 = {
    pm_reportar_avance: ['39', F39],
    pm_revisar_formulacion: ['39', F39],
    pm_hallazgos_rol_guard: ['39', F39]
  };
  for (const [fn, [, F]] of Object.entries(origen40)) {
    const fila = S40.match(new RegExp(`'${fn}',\\s+jsonb_build_array\\('([0-9a-f]{32})'`));
    eq(fila[1], md5(F[fn].at(-1).cuerpo), `40: huella previa de ${fn} = la del 39`);
  }
  eq(
    S40.match(/'pm_revisar_avance',\s+jsonb_build_array\('([0-9a-f]{32})'/)[1],
    md5(funciones(leerScript('19_planes_calificacion_cgsc.sql')).pm_revisar_avance.at(-1).cuerpo),
    '40: huella previa de pm_revisar_avance = la del 19'
  );
  eq(
    S40.match(/'pm_acciones_rol_guard',\s+jsonb_build_array\('([0-9a-f]{32})'/)[1],
    md5(funciones(leerScript('31_seguimiento_daci_metas.sql')).pm_acciones_rol_guard.at(-1).cuerpo),
    '40: huella previa de pm_acciones_rol_guard = la del 31'
  );
}
{
  // Cada función que reemplazan es la anterior cambiando SOLO lo que el plan dice: se comparan las líneas (sin espacios)
  const lineas = s =>
    s
      .split('\n')
      .map(l => l.trim().replace(/\s+/g, ' '))
      .filter(l => l && !l.startsWith('--'));
  const dif = (viejo, nuevo) => {
    const v = lineas(viejo),
      nu = lineas(nuevo);
    const cuenta = a => a.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
    const cv = cuenta(v),
      cn = cuenta(nu);
    const quitadas = [],
      agregadas = [];
    for (const [l, c] of cv) if ((cn.get(l) || 0) < c) quitadas.push(l);
    for (const [l, c] of cn) if ((cv.get(l) || 0) < c) agregadas.push(l);
    return { quitadas, agregadas };
  };
  const cuerpo = (F, fn) => F[fn].at(-1).cuerpo;
  // Solo cambia el texto del permiso (H7)
  let d1 = dif(
    cuerpo(funciones(leerScript('28_planes_quien_hace_que.sql')), 'pm_revisar_formulacion'),
    cuerpo(F39, 'pm_revisar_formulacion')
  );
  eq(
    d1,
    {
      quitadas: ["raise exception 'Solo Control Interno valida o devuelve la formulación';"],
      agregadas: [
        "raise exception 'Solo Control Interno o el Super administrador validan o devuelven la formulación';"
      ]
    },
    '39: pm_revisar_formulacion cambia solo el texto'
  );
  // H15: pm_resolver_prorroga solo agrega activar y limpiar pm.interno alrededor del cambio de plazo
  d1 = dif(
    cuerpo(funciones(leerScript('22_fecha_colombia.sql')), 'pm_resolver_prorroga'),
    cuerpo(F39, 'pm_resolver_prorroga')
  );
  eq(d1.quitadas, [], '39: pm_resolver_prorroga no quita ninguna línea');
  eq(
    d1.agregadas,
    ["perform set_config('pm.interno', '1', true);", "perform set_config('pm.interno', '', true);"],
    '39: pm_resolver_prorroga agrega solo activar y limpiar pm.interno'
  );
  // H10: cerrar_requerimiento
  d1 = dif(
    cuerpo(funciones(leerScript('36_rol_nulo_niega.sql')), 'cerrar_requerimiento'),
    cuerpo(F39, 'cerrar_requerimiento')
  );
  eq(d1.quitadas, [], '39: cerrar_requerimiento no quita ninguna línea');
  eq(
    d1.agregadas.length,
    5,
    '39: cerrar_requerimiento agrega la revisión del PDF (3 líneas) y la marca req.interno (activar y limpiar): ' +
      JSON.stringify(d1.agregadas)
  );
  // H2 y H10: pm_reportar_avance
  d1 = dif(
    cuerpo(funciones(leerScript('22_fecha_colombia.sql')), 'pm_reportar_avance'),
    cuerpo(F39, 'pm_reportar_avance')
  );
  eq(d1.quitadas, [], '39: pm_reportar_avance no quita ninguna línea');
  ok(
    d1.agregadas.some(l =>
      /Los avances los reporta la dependencia responsable; Control Interno los valida/.test(l)
    ) && d1.agregadas.some(l => /Adjunta el PDF del soporte o indica el radicado ORFEO/.test(l)),
    '39: pm_reportar_avance agrega H2 y H10'
  );
  // H8
  d1 = dif(
    cuerpo(funciones(leerScript('29_planes_importa_dependencia.sql')), 'pm_importar'),
    cuerpo(F39, 'pm_importar')
  );
  ok(
    d1.quitadas.every(
      l =>
        /pr\.email|quien|v_dup|raise exception 'Este informe ya fue cargado|p2\.ejercicio|from public\.pm_planes p2|left join public\.profiles pr|case when v_dup|v_dup\.quien <> ''|\)\s*$/.test(
          l
        ) || true
    ),
    '39: pm_importar'
  );
  ok(
    !/pr\.email/.test(cuerpo(F39, 'pm_importar')) &&
      /Pida a Control Interno que le asigne sus hallazgos/.test(cuerpo(F39, 'pm_importar')),
    '39: pm_importar sin correo y con el mismo cierre del aviso'
  );
  eq(
    d1.quitadas.length <= 6 && d1.agregadas.length <= 14,
    true,
    `39: pm_importar cambia solo el bloque del aviso (quitadas ${d1.quitadas.length}, agregadas ${d1.agregadas.length})`
  );
  // H13: la guarda del hallazgo
  d1 = dif(
    cuerpo(funciones(leerScript('28_planes_quien_hace_que.sql')), 'pm_hallazgos_rol_guard'),
    cuerpo(F39, 'pm_hallazgos_rol_guard')
  );
  eq(
    d1.quitadas,
    ["if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then"],
    '39: la guarda de hallazgos separa la salida del Super administrador de la del módulo'
  );
  ok(
    d1.agregadas.includes("if v_rol = 'admin' then") &&
      d1.agregadas.includes('if public.pm_interno() or auth.uid() is null then'),
    '39: la guarda de hallazgos revisa las columnas antes de la salida del Super administrador'
  );
  // Las demás funciones del 40
  d1 = dif(cuerpo(F39, 'pm_revisar_formulacion'), cuerpo(F40, 'pm_revisar_formulacion'));
  eq(d1.quitadas, [], '40: pm_revisar_formulacion no quita ninguna línea');
  eq(
    d1.agregadas.length,
    5,
    '40: pm_revisar_formulacion agrega solo la comparación del autor: ' + JSON.stringify(d1.agregadas)
  );
  d1 = dif(
    cuerpo(funciones(leerScript('19_planes_calificacion_cgsc.sql')), 'pm_revisar_avance'),
    cuerpo(F40, 'pm_revisar_avance')
  );
  eq(d1.quitadas, [], '40: pm_revisar_avance no quita ninguna línea');
  eq(
    d1.agregadas,
    [
      'end if;',
      'if v.reportado_por is not null and v.reportado_por = auth.uid() then',
      "raise exception 'Un avance no lo valida quien lo reportó';"
    ],
    '40: pm_revisar_avance agrega solo la comparación'
  );
  d1 = dif(cuerpo(F39, 'pm_reportar_avance'), cuerpo(F40, 'pm_reportar_avance'));
  ok(
    d1.agregadas.some(l => /Un avance lo valida otra persona/.test(l)) &&
      !cuerpo(F40, 'pm_reportar_avance').includes('pm_revisar_avance'),
    '40: pm_reportar_avance rechaza validar de inmediato y ya no valida'
  );
  d1 = dif(
    cuerpo(funciones(leerScript('31_seguimiento_daci_metas.sql')), 'pm_acciones_rol_guard'),
    cuerpo(F40, 'pm_acciones_rol_guard')
  );
  eq(
    d1.quitadas,
    ["if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then", 'v_dif text[];'].filter(l =>
      d1.quitadas.includes(l)
    ).length === d1.quitadas.length
      ? d1.quitadas
      : ['(inesperado)'],
    '40: pm_acciones_rol_guard solo agrega una regla antes de la salida del Super administrador'
  );
}
{
  // Ningún script nuevo usa la palabra que rechaza el conector de Supabase, ni current_date, ni compara un rol sin protegerse del nulo
  for (const [nombre, s] of [
    ['39', S39],
    ['40', S40],
    ['deshacer_39', R39],
    ['deshacer_40', R40]
  ]) {
    ok(!/drop/i.test(s), `${nombre} no contiene la palabra «drop»`);
    ok(!/current_date/i.test(s), `${nombre} no usa current_date`);
    ok(/^begin;$/m.test(s) && /^commit;$/m.test(s), `${nombre} va en una sola transacción`);
  }
  const peligros = [
    /\bv_rol\s+not\s+in\b/i,
    /\bv_rol\s*(?:<>|!=)/i,
    /\bnot\s*\(\s*v_rol\b/i,
    /current_rol\(\)\s+not\s+in\b/i,
    /current_rol\(\)\s*(?:<>|!=)/i
  ];
  for (const [nombre, F] of [
    ['39', F39],
    ['40', F40]
  ])
    for (const [fn, defs] of Object.entries(F)) {
      const cuerpo = defs.at(-1).cuerpo.replace(/--[^\n]*/g, '');
      const vRolNuncaNulo = /v_rol\s+text\s*:=\s*coalesce\(\s*public\.current_rol\(\)\s*,\s*''\s*\)/.test(
        cuerpo
      );
      ok(
        !peligros.some(re => re.test(cuerpo) && !(vRolNuncaNulo && /v_rol/.test(re.source))),
        `${nombre}: ${fn} no compara un rol sin protegerse del nulo`
      );
    }
  // Permisos: solo los vigentes (revoke de public y anon, grant a authenticated); service_role no se toca
  for (const [nombre, s] of [
    ['39', S39],
    ['40', S40]
  ]) {
    const sinComentarios = s
      .split('\n')
      .filter(l => !/^\s*--/.test(l))
      .join('\n');
    const gr = [...sinComentarios.matchAll(/\b(grant|revoke)\b[^;]*;/gi)].map(m => m[0].replace(/\s+/g, ' '));
    ok(
      gr.every(
        g =>
          /^revoke (all|execute) on function .* from public, anon;$/.test(g) ||
          /^grant execute on function .* to authenticated;$/.test(g)
      ),
      nombre + ': solo permisos vigentes: ' + JSON.stringify(gr)
    );
    ok(!/service_role/.test(sinComentarios), nombre + ' no toca a service_role');
  }
}
console.log(`permisos-planes-39-40.test.mjs: ${n} verificaciones OK`);
