/* Script 50 «Integridad del hallazgo y de la acción» (auditoría experta de planes, docs/datic/AUDITORIA_EXPERTA_PLANES.md
   §3 y §7 tarea 1: A-1 base, A-2, A-3, M-1, M-2, B-1, B-2) en un PostgreSQL real (PGlite), sin Supabase y con datos
   inventados. La misma batería se corre sobre DOS bases y cada escenario dice qué debe pasar en cada una:
     antes : el instalador SIN el 50 (la base de hoy): se REPRODUCEN los hallazgos de la auditoría;
     con50 : el instalador completo.
   Si el instalador todavía no trae el 50, solo se corre «antes» sobre la base de hoy.
   CE_PROBAR_COMO=antes|con50 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   storage.objects se simula como en tests/soporte-path-propio-47.test.mjs: «subir» es un INSERT con owner = auth.uid().
   Además: repetición, reversa, volver a aplicar, protección (versión desconocida: se detiene sin cambiar nada) y
   convivencia con 43, 49, 51, 52 y 53 desde las bases de hoy: producción (sin 24, 37 ni 50: no tiene pm_avisos ni ce_app) y
   control-entes-prueba (con 24 y 37, sin 50).
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 50 (integridad del hallazgo y de la acción)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const INSTALADOR = leerScript('00_instalar_todo.sql');
const CON_50 = /-- >{20} 50_integridad_planes\.sql <{20}/.test(INSTALADOR);
const SCRIPT_50 = CON_50 ? leerScript('50_integridad_planes.sql') : '';
const DESHACER_50 = CON_50 ? leerConsulta('deshacer_50.sql') : '';
const LECTURA_50 = CON_50 ? leerConsulta('lectura_previa_50.sql') : '';
// El conector de Supabase rechaza toda orden que contenga la palabra (CLAUDE.md, regla de Supabase 6): ni en comentarios
if (CON_50) {
  for (const [nombre, texto] of [['50', SCRIPT_50], ['deshacer_50', DESHACER_50], ['lectura_previa_50', LECTURA_50]]) {
    eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
  }
}

const U = {
  admin: ['00000000-0000-4000-8000-0000000000d1', 'admin', null],
  ci: ['00000000-0000-4000-8000-0000000000d3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000000d4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000000d5', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-0000000000d6', 'secretario', 'B']
};
const correo = clave => `${clave.toLowerCase()}.ficticio@ficticio.test`;
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;

const P1 = id(1); // plan en formulación con hallazgos de A, de B y sin dependencia
const P2 = id(2); // plan en formulación solo con un hallazgo de B (A no lo ve)
const H1 = id(11); // A, borrador
const H2 = id(12); // A, validado
const H3 = id(13); // B, borrador
const H4 = id(14); // sin dependencia, borrador
const H5 = id(15); // B, borrador, en P2
const P3 = id(3); // plan en formulación con un hallazgo de A
const H6 = id(16); // A, borrador, en P3
const AC1 = id(21); // acción de A en H1
const AC2 = id(22); // acción de A en H1 con observación pendiente de Control Interno
const REQ_A = id(901);
const REQ_B = id(902);
const HASH = 'a'.repeat(64);

// Mensajes del 50
const M = {
  plan: 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto',
  dep: 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto',
  texto: 'El texto del hallazgo es el del informe de la Contraloría: lo corrige Control Interno',
  mover: 'Una acción no se pasa a otro hallazgo ni a otro plan: bórrela y formúlela de nuevo en el hallazgo correcto',
  obs: 'La observación de Control Interno la registra y la cierra Control Interno',
  daciFecha: 'La fecha de la verificación del DACI no puede ser posterior a hoy',
  docPlan: 'Solo puede guardar documentos de un plan en el que participa su dependencia',
  docReq: 'El requerimiento del documento no es de su dependencia',
  docRuta: 'El archivo del documento no es válido: vuelva a subirlo desde la aplicación'
};

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 50 (' + modo + ')');
  // Lo que hay hoy en Supabase, con 43, 49, 51, 52 y 53 ya puestos: «produccion» no tiene el 24 (tabla pm_avisos) ni el 37
  // (rol ce_app); «prueba» (control-entes-prueba) sí
  const faltan = { antes: ['50', '55'], con50: ['55'], produccion: ['24', '37', '50', '55'], prueba: ['50', '55'] }[modo];
  await d.exec(CON_50 && faltan ? instaladorSin(faltan) : INSTALADOR);
  await d.exec('grant select, insert, update, delete on storage.objects to authenticated');
  await d.exec('create unique index bucketid_objname on storage.objects (bucket_id, name)');
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  d.ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, correo(clave)]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [uid, rol, dep ? d.DEP[dep] : null]);
  }
  await d.exec(`
    select set_config('pm.interno', '1', false), set_config('req.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${REQ_A}', '2026EE00005001', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22'),
      ('${REQ_B}', '2026EE00005002', 2026, ${d.ente}, ${d.DEP.B}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22');
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, numero_informe) values
      ('${P1}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 1 del 50', '2026-01-15', 'formulacion', 'INF-50-1'),
      ('${P2}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 2 del 50', '2026-01-15', 'formulacion', 'INF-50-2'),
      ('${P3}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 3 del 50', '2026-01-15', 'formulacion', 'INF-50-3');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso,
                                     dependencia_id, formulacion_estado) values
      ('${H1}', '${P1}', '1', 'PRUEBA · hallazgo de A en borrador', 'Causa de la Contraloría', 'Efecto', '{fiscal}', 1000.50, 'Gestión', ${d.DEP.A}, 'borrador'),
      ('${H2}', '${P1}', '2', 'PRUEBA · hallazgo de A validado', '', '', '{administrativa}', null, '', ${d.DEP.A}, 'validado'),
      ('${H3}', '${P1}', '3', 'PRUEBA · hallazgo de B en borrador', '', '', '{administrativa}', null, '', ${d.DEP.B}, 'borrador'),
      ('${H4}', '${P1}', '4', 'PRUEBA · hallazgo sin dependencia', '', '', '{administrativa}', null, '', null, 'borrador'),
      ('${H5}', '${P2}', '9', 'PRUEBA · hallazgo de B en el plan 2', '', '', '{administrativa}', null, '', ${d.DEP.B}, 'borrador'),
      ('${H6}', '${P3}', '9', 'PRUEBA · hallazgo de A en el plan 3', '', '', '{administrativa}', null, '', ${d.DEP.A}, 'borrador');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, cantidad,
                                    obs_ci, obs_ci_estado, obs_ci_at, daci_verificacion, daci_fecha, daci_por) values
      ('${AC1}', '${P1}', '${H1}', ${d.DEP.A}, 'PRUEBA · acción 1 de A', '2026-02-01', '2026-12-31', 100, '', '', null,
       'verificada', '2026-06-01', 'ci.ficticio@ficticio.test'),
      ('${AC2}', '${P1}', '${H1}', ${d.DEP.A}, 'PRUEBA · acción 2 de A', '2026-02-01', '2026-12-31', 100,
       'Ajuste la meta', 'pendiente', '2026-03-01 10:00:00-05', null, null, '');
    -- objeto del depósito «archivo» que subió Control Interno y que no tiene registro (huérfano)
    insert into storage.objects (bucket_id, name, owner) values ('archivo', '${P1}/2026/huerfano-ci.pdf', '${U.ci[0]}');
    select set_config('pm.interno', '', false), set_config('req.interno', '', false);
  `);
  return d;
}

/* ---- Pasos: lista de [quien, sql, parámetros]; 'sql' = sin usuario. Todo en UNA transacción que se deshace. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
          await d.exec('set local role authenticated');
        }
        const r = await d.query(sql, params);
        res.push({ filas: r.rows });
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

// Resultado: el mensaje de error; si no, el valor «v» de la primera fila; si no, cuántas filas cambió (returning 1)
const res = r => (r.error ? r.error : r.filas[0] && 'v' in r.filas[0] ? r.filas[0].v : r.filas.length);

/* ---- Atajos ---- */
const HALL = (quien, h, set, params = []) => [quien, `update public.pm_hallazgos set ${set} where id = '${h}' returning 1`, params];
const ACC = (quien, a, set, params = []) => [quien, `update public.pm_acciones set ${set} where id = '${a}' returning 1`, params];
const LEER = (sql, params = []) => ['sql', sql, params];
const SUBIR = (quien, ruta) => [quien, `insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, auth.uid()) returning 1`, [ruta]];
const DOC = (quien, plan, ruta, req = null) => [
  quien,
  `insert into public.archivo_documentos (plan_id, requerimiento_id, tipo, nombre, path, sha256, subido_email)
   values ($1, $2, 'otro', 'PRUEBA · documento', $3, '${HASH}', 'x') returning 1`,
  [plan, req, ruta]
];
const VE_ARCHIVO = (quien, ruta) => [quien, `select count(*)::int as v from storage.objects where bucket_id = 'archivo' and name = $1`, [ruta]];
const IMPORTAR = (quien, numero, plan, hallazgos) => [
  quien,
  `select public.pm_importar($1::jsonb) is not null as v`,
  [JSON.stringify({ plan: { formato: 'PM_01_CGSC', contraloria: 'Contraloría ficticia', ejercicio: 'PRUEBA · importado ' + numero, fecha_suscripcion: '2026-01-15', numero_informe: numero, ...plan }, hallazgos, archivo: 'prueba.xlsx' })]
];

/* ---- Expectativas por modo ---- */
const E = (antes, con50) => ({ antes, con50 });
let modoBase = 'antes',
  modoEsperado = 'antes';
const LISTAR = !!process.env.CE_LISTAR_FALLAS;
const FALLAS = [];
function chk(nombre, real, esp) {
  const e = esp && typeof esp === 'object' && !Array.isArray(esp) && 'antes' in esp ? esp[modoEsperado] : esp;
  let pasa;
  try {
    assert.deepStrictEqual(real, e);
    pasa = true;
  } catch {
    pasa = false;
  }
  if (LISTAR && !pasa) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}: se esperaba ${JSON.stringify(e)} y se obtuvo ${JSON.stringify(real)}`);
    console.log(FALLAS.at(-1)); // en el momento: si después se detiene una verificación, la lista ya salió
    return;
  }
  assert.ok(
    pasa,
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${JSON.stringify(e)} y se obtuvo ${JSON.stringify(real)}`
  );
  n++;
}

async function bateria(d) {
  let r;
  const DEP = d.DEP;

  // ---------------- A-1 · la dependencia del hallazgo ----------------
  r = await flujo(d, [HALL('ci', H2, `dependencia_id = ${DEP.B}`), LEER(`select dependencia_id as v from public.pm_hallazgos where id = '${H2}'`)]);
  chk('A-1 Control Interno cambia la dependencia de un hallazgo VALIDADO', res(r[0]), E(1, M.dep));
  chk('A-1 … y queda la dependencia de antes', res(r[1]), E(DEP.B, DEP.A));
  r = await flujo(d, [HALL('admin', H2, `dependencia_id = ${DEP.B}`)]);
  chk('A-1 el Super administrador cambia la dependencia de un hallazgo VALIDADO', res(r[0]), E(1, M.dep));
  r = await flujo(d, [HALL('ci', H4, `dependencia_id = ${DEP.A}`), HALL('admin', H3, `dependencia_id = ${DEP.A}`)]);
  chk('A-1 (sigue) Control Interno asigna la dependencia de un hallazgo sin dependencia en borrador', res(r[0]), 1);
  chk('A-1 (sigue) el Super administrador reasigna un hallazgo en borrador', res(r[1]), 1);
  r = await flujo(d, [HALL('secA', H1, `dependencia_id = ${DEP.B}`)]);
  chk('A-1 la dependencia no se quita su hallazgo (antes lo frenaba la política; ahora el 50, primero)', /row-level security/.test(res(r[0])) ? 'RLS' : res(r[0]), E('RLS', M.dep));
  // Validador del 50: también con el hallazgo ENVIADO (no solo validado); el paso sin usuario lo pone en «enviado»
  r = await flujo(d, [['sql', `update public.pm_hallazgos set formulacion_estado = 'enviado' where id = '${H3}'`], HALL('ci', H3, `dependencia_id = ${DEP.A}`)]);
  chk('A-1 (validador) Control Interno cambia la dependencia de un hallazgo ENVIADO', res(r[1]), E(1, M.dep));
  // Segundo validador: «devuelto» sí se puede reasignar (la regla no se queda solo con «borrador»)
  r = await flujo(d, [['sql', `update public.pm_hallazgos set formulacion_estado = 'devuelto' where id = '${H3}'`], HALL('ci', H3, `dependencia_id = ${DEP.A}`)]);
  chk('A-1 (sigue) Control Interno reasigna un hallazgo DEVUELTO', res(r[1]), 1);

  // ---------------- A-2 · el texto de la Contraloría y el plan ----------------
  const textos = [
    ['número', `numero = '1A'`],
    ['descripción de la condición', `descripcion = 'Texto suavizado'`],
    ['causa de la Contraloría', `causa = 'Otra causa'`],
    ['efecto', `efecto = 'Otro efecto'`],
    ['connotación', `connotaciones = '{administrativa}'`],
    ['cuantía', `cuantia = 1`],
    ['macroproceso', `macroproceso = 'Otro'`],
    ['plan', `plan_id = '${P2}'`]
  ];
  for (const [que, set] of textos) {
    r = await flujo(d, [HALL('secA', H1, set)]);
    chk(`A-2 la dependencia cambia ${que} de su hallazgo en borrador`, res(r[0]), E(1, que === 'plan' ? M.plan : M.texto));
  }
  r = await flujo(d, [HALL('enlA', H1, `causa_metodo = 'cinco_porques', causa_raiz = 'Falta de control', causa_documento = 'acta.pdf', causa_detalle = '{"p1":"x"}'`)]);
  chk('A-2 (sigue) la dependencia formula su análisis de causa', res(r[0]), 1);
  // Validador del 50: la regla vale también para el enlace (no solo para el secretario)
  r = await flujo(d, [HALL('enlA', H1, `descripcion = 'Texto suavizado por el enlace'`)]);
  chk('A-2 (validador) el enlace cambia la descripción de su hallazgo en borrador', res(r[0]), E(1, M.texto));
  r = await flujo(d, [HALL('secA', H1, `numero = numero, descripcion = descripcion, cuantia = 1000.5, causa_raiz = 'Igual'`)]);
  chk('A-2 (sigue) mandar las mismas columnas sin cambiarlas no cuenta', res(r[0]), 1);
  r = await flujo(d, [HALL('ci', H3, `plan_id = '${P2}'`), HALL('admin', H1, `plan_id = '${P2}'`)]);
  chk('A-2 Control Interno pasa un hallazgo a otro plan', res(r[0]), E(1, M.plan));
  chk('A-2 el Super administrador pasa un hallazgo a otro plan', res(r[1]), E(1, M.plan));
  r = await flujo(d, [HALL('ci', H2, `descripcion = 'Corrección de un error de digitación'`), HALL('ci', H2, `eval_cgsc = 'efectiva', eval_cgsc_obs = 'ok'`)]);
  chk('A-2 (sigue, decisión de Erika) Control Interno corrige la descripción de un hallazgo validado', res(r[0]), 1);
  chk('A-2 (sigue) Control Interno registra la evaluación de la Contraloría', res(r[1]), 1);

  // Segundo validador: las funciones del módulo siguen pasando (la dependencia envía su formulación: cambia formulacion_estado)
  r = await flujo(d, [
    HALL('secA', H1, `causa_metodo = 'cinco_porques', causa_raiz = 'Falta de control', causa_detalle = '{"p1":"x"}'`),
    ['sql', `update public.pm_acciones set unidad_medida = 'Porcentaje', responsable = 'Líder ficticio', meta = 'Meta', fuente_verificacion = 'Acta' where hallazgo_id = '${H1}'`],
    ['secA', `select public.pm_enviar_formulacion('${H1}')`],
    LEER(`select formulacion_estado as v from public.pm_hallazgos where id = '${H1}'`)
  ]);
  chk('A-2 (sigue) la dependencia envía su formulación a Control Interno', [r[2].error ?? 'ok', res(r[3])], ['ok', 'enviado']);

  // ---------------- A-3 · mover acciones ----------------
  r = await flujo(d, [ACC('secA', AC1, `hallazgo_id = '${H2}'`)]);
  chk('A-3 la dependencia pasa su acción a un hallazgo VALIDADO del mismo plan', res(r[0]), E(1, M.mover));
  r = await flujo(d, [ACC('secA', AC1, `hallazgo_id = '${H6}', plan_id = '${P3}'`)]);
  chk('A-3 la dependencia pasa su acción a un hallazgo suyo de OTRO plan', res(r[0]), E(1, M.mover));
  r = await flujo(d, [ACC('secA', AC1, `hallazgo_id = '${H5}', plan_id = '${P2}'`)]);
  // Hoy ya lo frena el 13 (pm_acciones_guard lee el hallazgo con la RLS de la dependencia y no ve el de B); su disparador
  // va antes que el del 50 (orden alfabético), así que el mensaje no cambia
  chk('A-3 a un hallazgo de OTRA dependencia en otro plan', res(r[0]), 'La acción no corresponde al plan de su hallazgo');
  r = await flujo(d, [ACC('secA', AC1, `accion = 'PRUEBA · acción corregida', plan_id = '${P1}', hallazgo_id = '${H1}'`)]);
  chk('A-3 (sigue) editar la acción mandando el mismo plan y hallazgo (como la 3.0)', res(r[0]), 1);

  // ---------------- M-1 · observación de Control Interno ----------------
  r = await flujo(d, [ACC('secA', AC2, `obs_ci_estado = 'atendida'`), ACC('enlA', AC2, `obs_ci_estado = ''`)]);
  chk('M-1 la dependencia marca «atendida» la observación de Control Interno', res(r[0]), E(1, M.obs));
  chk('M-1 la dependencia borra el estado de la observación', res(r[1]), E(1, M.obs));
  r = await flujo(d, [
    [
      'secA',
      `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, obs_ci, obs_ci_estado)
       values ('${P1}', '${H1}', ${DEP.A}, 'PRUEBA · acción con observación inventada', '2026-02-01', '2026-12-31', 'Todo bien', 'atendida') returning 1`
    ]
  ]);
  chk('M-1 la dependencia crea una acción con una observación de Control Interno inventada', res(r[0]), E(1, M.obs));
  // Validador del 50: sin texto de observación, solo con el estado «atendida»
  r = await flujo(d, [
    [
      'enlA',
      `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, obs_ci, obs_ci_estado)
       values ('${P1}', '${H1}', ${DEP.A}, 'PRUEBA · acción con estado de observación', '2026-02-01', '2026-12-31', '', 'atendida') returning 1`
    ]
  ]);
  chk('M-1 (validador) el enlace crea una acción con la observación ya «atendida» (sin texto)', res(r[0]), E(1, M.obs));
  r = await flujo(d, [
    [
      'secA',
      `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
       values ('${P1}', '${H1}', ${DEP.A}, 'PRUEBA · acción nueva', '2026-02-01', '2026-12-31') returning 1`
    ],
    ACC('ci', AC2, `obs_ci_estado = 'atendida'`)
  ]);
  chk('M-1 (sigue) la dependencia crea una acción', res(r[0]), 1);
  chk('M-1 (sigue) Control Interno marca atendida su observación', res(r[1]), 1);

  // ---------------- M-2 · fechas y firmas que pone la base ----------------
  r = await flujo(d, [
    ACC('ci', AC1, `obs_ci = 'Revise la meta', obs_ci_estado = 'pendiente', obs_ci_at = '2020-01-01'`),
    LEER(`select obs_ci_at = now() as v from public.pm_acciones where id = '${AC1}'`)
  ]);
  chk('M-2 (control) Control Interno registra una observación', res(r[0]), 1);
  chk('M-2 la fecha de la observación la pone la base (no la del navegador)', res(r[1]), E(false, true));
  r = await flujo(d, [ACC('ci', AC2, `obs_ci_at = '2020-01-01'`), LEER(`select obs_ci_at::text as v from public.pm_acciones where id = '${AC2}'`)]);
  chk('M-2 Control Interno cambia solo la fecha de la observación', res(r[1]).slice(0, 10), E('2020-01-01', '2026-03-01'));
  r = await flujo(d, [ACC('ci', AC2, `obs_ci = '', obs_ci_estado = '', obs_ci_at = null`), LEER(`select obs_ci_at is null as v from public.pm_acciones where id = '${AC2}'`)]);
  chk('M-2 (sigue) quitar la observación deja la fecha vacía', res(r[1]), true);
  r = await flujo(d, [
    ACC('ci', AC2, `daci_verificacion = 'verificada', daci_fecha = public.hoy_colombia(), daci_observacion = 'ok', daci_por = 'otra.persona@ficticio.test'`),
    LEER(`select daci_por as v from public.pm_acciones where id = '${AC2}'`)
  ]);
  chk('M-2 (control) Control Interno registra la verificación del DACI', res(r[0]), 1);
  chk('M-2 quién verificó lo pone la base (el correo de la sesión)', res(r[1]), E('otra.persona@ficticio.test', correo('ci')));
  r = await flujo(d, [ACC('ci', AC2, `daci_verificacion = 'verificada', daci_fecha = public.hoy_colombia() + 5`)]);
  chk('M-2 verificación del DACI con fecha futura', res(r[0]), E(1, M.daciFecha));
  r = await flujo(d, [
    ACC('admin', AC2, `daci_verificacion = 'no_verificada', daci_fecha = null, daci_observacion = 'Falta el acta'`),
    LEER(`select (daci_fecha = public.hoy_colombia())::text || ' ' || daci_por as v from public.pm_acciones where id = '${AC2}'`)
  ]);
  chk('M-2 verificación sin fecha: queda la de hoy y el correo del Super administrador', res(r[1]), E(null, 'true ' + correo('admin')));
  r = await flujo(d, [ACC('ci', AC1, `daci_por = 'otra.persona@ficticio.test'`), LEER(`select daci_por as v from public.pm_acciones where id = '${AC1}'`)]);
  chk('M-2 Control Interno cambia solo quién verificó', res(r[1]), E('otra.persona@ficticio.test', 'ci.ficticio@ficticio.test'));
  r = await flujo(d, [
    ACC('ci', AC1, `daci_verificacion = null, daci_fecha = null, daci_observacion = '', daci_por = ''`),
    LEER(`select coalesce(daci_verificacion, '-') || coalesce(daci_fecha::text, '-') || daci_por as v from public.pm_acciones where id = '${AC1}'`)
  ]);
  chk('M-2 (sigue) quitar la verificación deja todo vacío', res(r[1]), '--');
  // Validador del 50: quitar la verificación mandando una fecha (el navegador) también deja la fecha vacía
  r = await flujo(d, [
    ACC('ci', AC1, `daci_verificacion = null, daci_fecha = '2026-06-01', daci_observacion = ''`),
    LEER(`select coalesce(daci_fecha::text, '-') as v from public.pm_acciones where id = '${AC1}'`)
  ]);
  chk('M-2 (validador) quitar la verificación con una fecha escrita deja la fecha vacía', res(r[1]), E('2026-06-01', '-'));
  r = await flujo(d, [ACC('secA', AC1, `daci_por = 'x'`)]);
  chk('M-2 (sigue, 31) la dependencia no toca la verificación del DACI', res(r[0]), 'La verificación de las metas la registra Control Interno');

  // ---------------- B-1 · documentos del archivo de la dependencia ----------------
  const rutaP2 = `${P2}/2026/doc-a-en-p2.pdf`;
  r = await flujo(d, [['sql', `insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, $2)`, [rutaP2, U.secA[0]]], DOC('secA', P2, rutaP2)]);
  chk('B-1 la dependencia registra un documento en un plan que no ve', /row-level security/.test(res(r[1])) ? 'RLS' : res(r[1]), E('RLS', M.docPlan));
  const propia1 = `${P1}/2026/propia-1.pdf`;
  r = await flujo(d, [SUBIR('secA', propia1), DOC('secA', P1, propia1, REQ_B)]);
  chk('B-1 (control) la dependencia sube su archivo', res(r[0]), 1);
  chk('B-1 la dependencia enlaza su documento a un requerimiento de OTRA dependencia', res(r[1]), E(1, M.docReq));
  const huerfano = `${P1}/2026/huerfano-ci.pdf`;
  r = await flujo(d, [VE_ARCHIVO('secA', huerfano), DOC('secA', P1, huerfano), VE_ARCHIVO('secA', huerfano)]);
  chk('B-1 (control) la dependencia no ve el archivo huérfano de Control Interno', res(r[0]), 0);
  chk('B-1 la dependencia registra la ruta del archivo de Control Interno', res(r[1]), E(1, M.docRuta));
  chk('B-1 … y desde ahí lo lee', res(r[2]), E(1, 0));
  // Validador del 50: la regla vale también para el enlace (no solo para el secretario)
  r = await flujo(d, [DOC('enlA', P1, huerfano)]);
  chk('B-1 (validador) el enlace registra la ruta del archivo de Control Interno', res(r[0]), E(1, M.docRuta));
  const fuera = `general/2026/propia-2.pdf`;
  r = await flujo(d, [['sql', `insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, $2)`, [fuera, U.secA[0]]], DOC('secA', P1, fuera)]);
  chk('B-1 la dependencia registra un archivo suyo fuera de la carpeta del plan', res(r[1]), E(1, M.docRuta));
  r = await flujo(d, [DOC('secA', P1, `${P1}/2026/no-existe.pdf`)]);
  chk('B-1 la dependencia registra una ruta que no existe en el depósito', res(r[0]), E(1, M.docRuta));
  const propia3 = `${P1}/2026/propia-3.pdf`;
  r = await flujo(d, [SUBIR('secA', propia3), DOC('secA', P1, propia3, REQ_A), VE_ARCHIVO('secA', propia3)]);
  chk('B-1 (sigue, camino de la app) la dependencia sube y registra su documento con su requerimiento', res(r[1]), 1);
  chk('B-1 (sigue) y lo ve', res(r[2]), 1);
  // Segundo validador: el objeto debe estar en el depósito «archivo» (no basta uno propio con la misma ruta en otro)
  const enSoportes = `${P1}/2026/en-soportes.pdf`;
  r = await flujo(d, [['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, $2)`, [enSoportes, U.secA[0]]], DOC('secA', P1, enSoportes)]);
  chk('B-1 la dependencia registra la ruta de un archivo suyo que está en otro depósito', res(r[1]), E(1, M.docRuta));
  // … y participar por una sola acción o por haber creado el plan también vale (mismo criterio de pm_planes_read)
  const porAccion = `${P2}/2026/por-accion.pdf`;
  r = await flujo(d, [
    ['sql', `insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, $2)`, [porAccion, U.secA[0]]],
    [
      'sql',
      `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
       values ('${P2}', '${H5}', ${DEP.A}, 'PRUEBA · acción de A en un hallazgo de B', '2026-02-01', '2026-12-31')`
    ],
    DOC('secA', P2, porAccion)
  ]);
  chk('B-1 (sigue) la dependencia registra un documento de un plan en el que solo tiene una acción', res(r[2]), 1);
  const P4 = id(4);
  const propio = `${P4}/2026/plan-propio.pdf`;
  r = await flujo(d, [
    [
      'sql',
      `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, numero_informe, created_by)
       values ('${P4}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 4 del 50', '2026-01-15', 'formulacion', 'INF-50-4', '${U.secA[0]}')`
    ],
    ['sql', `insert into storage.objects (bucket_id, name, owner) values ('archivo', $1, $2)`, [propio, U.secA[0]]],
    DOC('secA', P4, propio)
  ]);
  chk('B-1 (sigue) la dependencia registra un documento del plan que ella creó (aún sin hallazgos suyos)', res(r[2]), 1);
  r = await flujo(d, [DOC('ci', P2, `${P2}/2026/cualquiera.pdf`, REQ_B)]);
  chk('B-1 (sigue) Control Interno registra documentos como hoy', res(r[0]), 1);

  // ---------------- B-2 · importación por la dependencia ----------------
  const hallImport = [
    { numero: '1', descripcion: 'PRUEBA · importado de B', dependencia_id: DEP.B, acciones: [{ accion: 'Acción de B', fecha_inicio: '2026-02-01', fecha_fin: '2026-12-31', dependencia_id: DEP.B }] },
    { numero: '2', descripcion: 'PRUEBA · importado propio', dependencia_id: DEP.A, acciones: [{ accion: 'Acción propia', fecha_inicio: '2026-02-01', fecha_fin: '2026-12-31' }] },
    { numero: '3', descripcion: 'PRUEBA · importado sin dependencia', acciones: [] }
  ];
  const deImport = numero => `(select id from public.pm_planes where numero_informe = '${numero}')`;
  r = await flujo(d, [
    IMPORTAR('secA', 'INF-50-IMP-A', { requerimiento_id: REQ_B, plan_origen_id: P2 }, hallImport),
    LEER(`select string_agg(numero || ':' || coalesce(dependencia_id::text, 'sin'), ',' order by numero) as v from public.pm_hallazgos where plan_id = ${deImport('INF-50-IMP-A')}`),
    LEER(`select coalesce(requerimiento_id::text, 'sin') || ' ' || coalesce(plan_origen_id::text, 'sin') as v from public.pm_planes where numero_informe = 'INF-50-IMP-A'`),
    LEER(`select count(*)::int as v from public.pm_acciones where plan_id = ${deImport('INF-50-IMP-A')}`),
    HALL('secA', H1, `plan_id = '${P2}'`)
  ]);
  chk('B-2 tras importar, las reglas siguen puestas en la misma transacción', res(r[4]), E(1, M.plan));
  chk('B-2 (control) la dependencia importa el informe', res(r[0]), true);
  chk('B-2 el hallazgo asignado a OTRA dependencia queda sin dependencia (lo asigna Control Interno)', res(r[1]), E(`1:${DEP.B},2:${DEP.A},3:sin`, `1:sin,2:${DEP.A},3:sin`));
  chk('B-2 requerimiento y plan de origen que la dependencia no ve', res(r[2]), E(`${REQ_B} ${P2}`, 'sin sin'));
  chk('B-2 (sigue, 39) solo se traen las acciones propias', res(r[3]), 1);
  r = await flujo(d, [
    IMPORTAR('secA', 'INF-50-IMP-A2', { requerimiento_id: REQ_A, plan_origen_id: P1 }, [hallImport[1]]),
    LEER(`select coalesce(requerimiento_id::text, 'sin') || ' ' || coalesce(plan_origen_id::text, 'sin') as v from public.pm_planes where numero_informe = 'INF-50-IMP-A2'`)
  ]);
  chk('B-2 (sigue) la dependencia enlaza su propio requerimiento y un plan de origen que ve', res(r[1]), `${REQ_A} ${P1}`);
  r = await flujo(d, [
    IMPORTAR('admin', 'INF-50-IMP-ADM', { estado: 'en_ejecucion', requerimiento_id: REQ_B, plan_origen_id: P2 }, [
      { ...hallImport[0], acciones: [{ ...hallImport[0].acciones[0], avance: 40, fecha_corte: '2026-06-30' }] }
    ]),
    LEER(
      `select p.estado || ' ' || h.dependencia_id || ' ' || h.formulacion_estado || ' ' || av.estado || ' ' || p.requerimiento_id || ' ' || p.plan_origen_id as v
         from public.pm_planes p join public.pm_hallazgos h on h.plan_id = p.id join public.pm_avances av on av.plan_id = p.id
        where p.numero_informe = 'INF-50-IMP-ADM'`
    )
  ]);
  chk('B-2 (sigue, decisión de Erika) el Super administrador importa un plan suscrito con avances validados', res(r[1]), `en_ejecucion ${DEP.B} validado validado ${REQ_B} ${P2}`);
}

/* ---- Lectura previa (solo con el 50 en el repositorio) ---- */
async function estadoLectura(d) {
  const lp = await d.exec(LECTURA_50);
  return lp[lp.length - 1].rows[0].estado;
}

// =====================================================================================================================
const probarComo = process.env.CE_PROBAR_COMO;
if (probarComo && !['antes', 'con50'].includes(probarComo)) throw new Error('CE_PROBAR_COMO debe ser antes o con50');
for (const modo of CON_50 ? ['antes', 'con50'] : ['antes']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo || modo;
  await bateria(d);
  if (CON_50) {
    eq(await estadoLectura(d), modo === 'antes' ? 'antes del 50' : 'con el 50', 'lectura previa ' + modo);
  }
  if (CON_50 && modo === 'antes') {
    // Aplicar el 50 sobre la base de hoy: verificación en true y la batería ya da lo de con50
    const v = await ejecutarYVerificar(d, SCRIPT_50);
    eq(Object.values(v).every(x => x === true), true, 'el 50 sobre la base de hoy: verificación toda en true ' + JSON.stringify(v));
    modoEsperado = probarComo || 'con50';
    modoBase = 'antes+50';
    await bateria(d);
    const v2 = await ejecutarYVerificar(d, SCRIPT_50);
    eq(Object.values(v2).every(x => x === true), true, 'repetir el 50: verificación en true');
    // Reversa: vuelve lo de antes; luego se aplica de nuevo
    const rv = await ejecutarYVerificar(d, DESHACER_50);
    eq(Object.values(rv).every(x => x === true), true, 'deshacer_50: verificación en true ' + JSON.stringify(rv));
    eq(await estadoLectura(d), 'antes del 50', 'tras la reversa, la lectura previa dice «antes del 50»');
    modoEsperado = probarComo || 'antes';
    modoBase = 'antes+50+reversa';
    await bateria(d);
    const rv2 = await ejecutarYVerificar(d, DESHACER_50);
    eq(Object.values(rv2).every(x => x === true), true, 'deshacer_50 se puede repetir');
    const v3 = await ejecutarYVerificar(d, SCRIPT_50);
    eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 50 tras la reversa');
    // Protección: pm_importar desconocida → el 50 y la reversa se detienen sin cambiar nada
    const huella = async f => (await d.query(`select md5(prosrc) as h from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [f])).rows[0].h;
    const hGuarda = await huella('pm_acciones_integridad_guard');
    await d.exec(`create or replace function public.pm_importar(p jsonb) returns uuid language plpgsql security definer set search_path = public as $f$ begin return null; end $f$`);
    for (const [nombre, sql, patron] of [
      ['el 50', SCRIPT_50, /pm_importar no coincide con ninguna versión esperada/],
      ['la reversa', DESHACER_50, /pm_importar no es la del script 50/]
    ]) {
      let msg = '';
      try {
        await d.exec(sql);
      } catch (e) {
        msg = e.message;
      }
      await d.exec('rollback').catch(() => {});
      eq(patron.test(msg), true, `${nombre} se detiene con una versión desconocida: ${msg}`);
      eq(await huella('pm_acciones_integridad_guard'), hGuarda, `${nombre}: no se cambió nada`);
    }
    eq(await estadoLectura(d), 'DESCONOCIDA', 'la lectura previa marca «DESCONOCIDA»');
    // Una guarda del 40 desconocida también lo detiene (el 50 se apoya en ellas)
    await d.exec(SCRIPT_50.slice(SCRIPT_50.indexOf('create or replace function public.pm_importar('), SCRIPT_50.indexOf('end $$;', SCRIPT_50.indexOf('create or replace function public.pm_importar(')) + 7));
    await d.exec(`create or replace function public.pm_acciones_rol_guard() returns trigger language plpgsql as $f$ begin return new; end $f$`);
    let msg = '';
    try {
      await d.exec(SCRIPT_50);
    } catch (e) {
      msg = e.message;
    }
    await d.exec('rollback').catch(() => {});
    eq(/pm_acciones_rol_guard no coincide con ninguna versión esperada/.test(msg), true, 'el 50 se detiene si la guarda del 40 cambió: ' + msg);
  }
  await d.close();
}

/* ---- Convivencia con 43, 49, 51, 52 y 53 ----
   En Supabase están aplicados el 43, el 49, el 51, el 52 y el 53, y el 50 se ejecuta AL FINAL, primero en la base de prueba y
   luego en producción. Se parte de cada una de esas dos bases: el 50 la reconoce, no cambia ninguna función, política ni disparador ajeno, la dependencia
   sigue cargando el plan firmado del 51 (que inserta en archivo_documentos y por eso pasa por la guarda B-1) y los demás
   scripts se pueden instalar o repetir encima. */
async function todoTrue(d, sql, nombre) {
  const filas = (await d.exec(sql)).at(-1).rows;
  eq(filas.length > 0, true, nombre + ': trae la verificación');
  const malas = filas.filter(f => {
    const logicas = Object.values(f).filter(x => typeof x === 'boolean');
    return !logicas.length || !logicas.every(Boolean);
  });
  eq(malas, [], nombre + ': verificación toda en true');
}
// Funciones (menos pm_importar y las tres del 50), políticas y disparadores (menos los z50), con su huella y su estado
const ajeno = async d =>
  (
    await d.query(`
    select 'f ' || p.oid::regprocedure::text as obj, md5(p.prosrc) || p.prosecdef::text || coalesce(p.proconfig::text, '') || coalesce(p.proacl::text, '') as h
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'pm_importar' and p.proname not like '%integridad_guard'
    union all select 'p ' || schemaname || '.' || tablename || '.' || policyname, md5(coalesce(qual, '') || '|' || coalesce(with_check, '') || cmd || roles::text) from pg_policies
    union all select 't ' || tgrelid::regclass || '.' || tgname, md5(pg_get_triggerdef(oid)) || tgenabled::text from pg_trigger where not tgisinternal and tgname not like '%z50%'
    order by 1`)
  ).rows;

// Cuántas filas tiene cada tabla de public (el 50 no cambia datos ni deja restos de sus autopruebas)
const conteos = async d => {
  const tablas = (await d.query(`select tablename from pg_tables where schemaname = 'public' order by 1`)).rows;
  const c = {};
  for (const { tablename } of tablas) c[tablename] = (await d.query(`select count(*)::int as n from public."${tablename}"`)).rows[0].n;
  return c;
};

for (const base of CON_50 && !probarComo ? ['produccion', 'prueba'] : []) {
  const d = await nuevaBase(base);
  modoBase = base + '+50';
  modoEsperado = 'con50';
  const previo = (
    await d.query(`select to_regprocedure('public.pm_planes_suscripcion_guard()') is not null as s43,
      (select qual like '%SELECT%' from pg_policies where tablename = 'pm_hallazgos' and policyname = 'pm_hall_read') as s49,
      to_regprocedure('public.pm_planes_firmas_guard()') is not null as s51,
      exists (select 1 from pg_trigger where tgname = 'trg_audit_config') as s52,
      to_regclass('public.descargas') is not null as s53,
      to_regclass('public.pm_avisos') is not null as s24,
      exists (select 1 from pg_roles where rolname = 'ce_app') as s37,
      to_regprocedure('public.pm_hallazgos_integridad_guard()') is null as sin50`)
  ).rows[0];
  const deLaPrueba = base === 'prueba';
  eq(
    previo,
    { s43: true, s49: true, s51: true, s52: true, s53: true, s24: deLaPrueba, s37: deLaPrueba, sin50: true },
    `la base ${base} es la de hoy: con 43, 49, 51, 52 y 53, sin el 50`
  );
  const antes = await ajeno(d);
  const filas = await conteos(d);
  eq(await estadoLectura(d), 'antes del 50', `la lectura previa reconoce la base ${base}`);
  await todoTrue(d, SCRIPT_50, `el 50 sobre la base ${base}`);
  eq(await ajeno(d), antes, `el 50 no cambia funciones, políticas ni disparadores de otros scripts (base ${base})`);
  eq(await conteos(d), filas, `el 50 no agrega ni quita filas (base ${base})`);
  await bateria(d);

  // El flujo del 51 con el 50 puesto: la dependencia carga el PDF firmado y Control Interno registra la suscripción
  const firmado = `${P3}/plan_firmado_1765200000000.pdf`;
  const CARGAR = (quien, ruta) => [
    quien,
    `select public.pm_cargar_plan_firmado('${P3}', $1, '${HASH}', 1234, 'Ordenadora Ficticia') is not null as v`,
    [ruta]
  ];
  const EN_FIRMAS = [
    'sql',
    `with a as (insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
                values ('${P3}', '${H6}', ${d.DEP.A}, 'PRUEBA · acción del plan en firmas', '2026-02-01', '2026-12-31'))
     update public.pm_hallazgos set formulacion_estado = 'validado' where id = '${H6}' returning 1`
  ];
  const flujo51 = async cuando => {
    for (const quien of ['secA', 'enlA', 'admin']) {
      const r = await flujo(d, [
        EN_FIRMAS,
        SUBIR(quien, firmado),
        CARGAR(quien, firmado),
        ['ci', `update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Alcalde Ficticio', suscrito_cargo = 'Alcalde' where id = '${P3}' returning 1`],
        LEER(`select estado || ' ' || ordenador_gasto || ' ' || (plan_firmado_doc_id is not null) as v from public.pm_planes where id = '${P3}'`)
      ]);
      eq(r.map(res), [1, 1, true, 1, 'en_ejecucion Ordenadora Ficticia true'], `51 con el 50 (${cuando}): ${quien} carga el plan firmado y Control Interno registra la suscripción`);
    }
    const r = await flujo(d, [EN_FIRMAS, SUBIR('admin', firmado), CARGAR('secA', firmado), CARGAR('secB', firmado), DOC('secA', P3, firmado)]);
    eq(
      r.slice(2).map(res),
      ['El PDF del plan firmado no es válido: vuelva a cargarlo desde la aplicación', 'Solo la dependencia del plan carga el plan firmado', M.docRuta],
      `51 con el 50 (${cuando}): siguen los mensajes del 51 y la dependencia no registra un PDF firmado que no subió`
    );
  };
  await flujo51('base ' + base);

  // Después se repiten encima el 52, el 53, el 49, el 51 y el 50. El 43 no se repite con el 51 puesto
  // (con o sin el 50: su autoprueba suscribe un PM_01 sin la segunda firma y el 51 la rechaza): se repite abajo, sin el 51
  for (const s of [
    '52_auditoria_configuracion.sql',
    '53_registro_descargas.sql',
    '49_politicas_rls_rapidas.sql',
    '51_suscripcion_dos_firmas.sql',
    '50_integridad_planes.sql'
  ]) {
    await todoTrue(d, leerScript(s), `${s} con el 50 puesto`);
  }
  const completa = await ajeno(d);
  eq(await estadoLectura(d), 'con el 50', 'con los demás repetidos encima, la lectura previa dice «con el 50»');
  await flujo51('con los demás repetidos');
  // La reversa del 50 no toca lo de los demás, y el 50 vuelve a entrar
  await todoTrue(d, DESHACER_50, 'deshacer_50 con 43, 49, 51, 52 y 53');
  eq(await ajeno(d), completa, 'deshacer_50 no cambia nada de los otros scripts');
  await todoTrue(d, SCRIPT_50, 'el 50 de nuevo, con 52 y 53 puestos');
  eq(await ajeno(d), completa, 'el 50 de nuevo: nada de los otros scripts cambia');
  // Con las reversas del 51 y del 43 aplicadas, el 50 se sigue pudiendo ejecutar
  await todoTrue(d, leerConsulta('deshacer_51.sql'), 'deshacer_51 con el 50 puesto');
  await todoTrue(d, leerScript('43_registrar_suscripcion.sql'), 'el 43 se repite con el 50 puesto y el 51 deshecho');
  await todoTrue(d, leerConsulta('deshacer_43.sql'), 'deshacer_43 con el 50 puesto');
  await todoTrue(d, SCRIPT_50, 'el 50 con el 43 y el 51 deshechos');
  await d.close();
}

if (LISTAR) {
  console.log(FALLAS.length ? `FALLAS: ${FALLAS.length}` : "Sin fallas");
  if (FALLAS.length) process.exit(1);
}
console.log(`OK: script 50 (integridad del hallazgo y de la acción): ${n} verificaciones${CON_50 ? '' : ' (solo la base de hoy: el instalador aún no trae el 50)'}`);
