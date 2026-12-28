/* Script 62 en un PostgreSQL real (PGlite), sin Supabase y con datos inventados: solo el Super administrador (activo y con
   su código) corrige un requerimiento registrado en la app, con motivo obligatorio; la auditoría encadenada guarda el
   antes, el después y el porqué. Rol por rol, también por llamada directa (sin pasar por la pantalla): campos que no se
   corrigen (estado de cierre, ORFEO de salida, PDF), formatos del 61, unicidad del radicado, requerimientos del Excel.
   También: lectura previa, repetición, el 54 repetido después, la reversa y la protección.
   Se corre sobre la base como producción (sin el 24; con el 37, ejecutado el 27-dic-2026) y sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 62: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 62 (corregir un requerimiento con motivo)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);
const contiene = (real, parte, msg) => {
  assert.ok(String(real).includes(parte), `${msg}: se esperaba «${parte}» y se obtuvo «${real}»`);
  n++;
};

const ANTES = process.env.CE_PROBAR_COMO === 'antes';
const TEXTO_62 = leerScript('62_corregir_requerimiento.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_62;
const LECTURA = leerConsulta('lectura_previa_62.sql');
const DESHACER = leerConsulta('deshacer_62.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_62, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const R1 = id(6201), R2 = id(6202), R3 = id(6203), RH = id(6204), RC = id(6205);
const U = {
  admin: [id(6211), 'admin', null, 'aal2'],
  adminSinCodigo: [id(6212), 'admin', null, 'aal1'],
  ci: [id(6213), 'control_interno', null, 'aal2'],
  alcalde: [id(6214), 'alcalde', null, 'aal2'],
  secA: [id(6215), 'secretario', 'A', 'aal1'],
  enlA: [id(6216), 'enlace', 'A', 'aal1'],
  adminInactivo: [id(6217), 'admin', null, 'aal2']
};
const MOTIVO = 'El radicado se digitó con un número de más al registrarlo';

async function base({ completa = false } = {}) {
  const d = await abrirPglite('script 62');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(completa ? instaladorSin(['62']) : instaladorSin(['24', '62']));
  const [A, B, C] = (await d.query('select id from public.dependencias order by id limit 3')).rows.map(x => x.id);
  const [E1, E2] = (await d.query('select id from public.entes order by id limit 2')).rows.map(x => x.id);
  d.DEP = { A, B, C };
  d.ENTE = { E1, E2 };
  await d.query('update public.dependencias set activo = false where id = $1', [C]);
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  await d.query('update public.profiles set activo = false where id = $1', [U.adminInactivo[0]]);
  await d.exec(`
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${R1}', '2026EE0048120', 2026, ${E1}, ${A}, 'PRUEBA 62 radicado mal escrito', '2026-11-02', '2026-11-20'),
      ('${R2}', 'E-2026-123456', 2026, ${E1}, ${A}, 'PRUEBA 62 otro de la app', '2026-11-03', '2026-11-21'),
      ('${R3}', '2026EE000003', 2026, ${E2}, ${B}, 'PRUEBA 62 de otra dependencia', '2026-11-04', '2026-11-22'),
      ('${RC}', '2026EE000005', 2026, ${E1}, ${A}, 'PRUEBA 62 cerrado en la app', '2026-10-01', '2026-10-20');
    insert into public.requerimientos (id, hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${RH}', '2026|2026EE7|OFICIO 1|Dep', 'OFICIO No. 1', 2026, ${E1}, ${A}, 'PRUEBA 62 sembrado del Excel', '2026-10-01', '2026-10-20');
    select set_config('req.interno', '1', false);
    update public.requerimientos set estado = 'cerrado', orfeo_salida = '20261100000099', fecha_cierre = '2026-10-15',
           soporte_path = '2026/2026EE000005_1.pdf', soporte_hash = '${'a'.repeat(64)}' where id = '${RC}';
    select set_config('req.interno', '', false);`);
  return d;
}

/* Pasos [quien, sql, parámetros] en UNA transacción que se deshace al final; 'sql' = sin usuario (SQL Editor). */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql' || quien === 'anonimo') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
          if (quien === 'anonimo') await d.exec('set local role anon');
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: U[quien][3] })]);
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
const res = r => (r.error ? r.error : r.filas[0] && 'v' in r.filas[0] ? r.filas[0].v : r.filas.length);
const LEER = sql => ['sql', sql];
/* corregir(quien, id, {cambios}, motivo): parte de los datos actuales del requerimiento y cambia lo indicado. */
const CORREGIR = (quien, rid, c = {}, motivo = MOTIVO) => [
  quien,
  `select true as v from public.corregir_requerimiento($1, $2, $3, $4, $5, $6, $7, $8)`,
  [rid, c.radicado, c.ente, c.dep, c.asunto, c.recibo, c.limite, motivo]
];
const booleanos = v => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin el 24; con el 37, ejecutado el 27-dic-2026)';
  const d = await base({ completa });
  const { A, B, C } = d.DEP;
  const { E1, E2 } = d.ENTE;
  /* Datos completos de R1 con los cambios indicados */
  const r1 = c => ({ radicado: '2026EE0048120', ente: E1, dep: A, asunto: 'PRUEBA 62 radicado mal escrito', recibo: '2026-11-02', limite: '2026-11-20', ...c });

  // 1. Lectura previa y script
  const l0 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l0.estado, l0.formatos_del_61, l0.unicidad_del_12, l0.guarda_cierre, l0.auditoria_req, Number(l0.columnas_correccion),
    l0.funcion_corregir, l0.guarda_correccion], ['antes del 62', true, true, true, true, 0, false, false], `${nombre}: lectura previa antes`);
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).length === 6 && Object.values(booleanos(v)).every(x => x === true),
    `${nombre}: las 6 columnas de la verificación en true (${JSON.stringify(v)})`);
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(booleanos(v2), booleanos(v), `${nombre}: repetir el 62 da lo mismo`);
  const l1 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l1.estado, Number(l1.columnas_correccion), l1.funcion_corregir, l1.guarda_correccion, Number(l1.corregidos)],
    ['con el 62', 4, true, true, 0], `${nombre}: lectura previa después`);
  eq([l1.requerimientos, l1.registrados_en_app, l1.auditoria, l1.eslabones_rotos].map(Number),
    [l0.requerimientos, l0.registrados_en_app, l0.auditoria, l0.eslabones_rotos].map(Number), `${nombre}: el 62 no cambia datos`);
  // El 54 se puede repetir después del 62
  const v54 = (await d.exec(leerScript('54_permisos_minimos.sql'))).at(-1).rows[0];
  ok(Object.values(booleanos(v54)).every(x => x === true), `${nombre}: el 54 repetido después del 62 sigue en true`);

  // 2. Quién puede corregir
  let r = await flujo(d, [
    CORREGIR('ci', R1, r1({ radicado: '2026EE004812' })),
    CORREGIR('alcalde', R1, r1({ radicado: '2026EE004812' })),
    CORREGIR('secA', R1, r1({ radicado: '2026EE004812' })),
    CORREGIR('enlA', R1, r1({ radicado: '2026EE004812' })),
    CORREGIR('adminSinCodigo', R1, r1({ radicado: '2026EE004812' })),
    CORREGIR('adminInactivo', R1, r1({ radicado: '2026EE004812' })),
    ['anonimo', `select true as v from public.corregir_requerimiento($1, $2, $3, $4, $5, $6, $7, $8)`,
      [R1, '2026EE004812', E1, A, 'PRUEBA 62', '2026-11-02', '2026-11-20', MOTIVO]]
  ]);
  for (const [i, quien] of ['Control Interno', 'el alcalde', 'el secretario', 'el enlace', 'el admin sin código', 'un admin inactivo'].entries())
    contiene(res(r[i]), 'Solo el Super administrador corrige', `${nombre}: ${quien} no corrige`);
  contiene(res(r[6]), 'permission denied', `${nombre}: sin sesión (anon) no puede ni llamarla`);

  // 3. Motivo y validaciones
  r = await flujo(d, [
    CORREGIR('admin', R1, r1({ radicado: '2026EE004812' }), ''),
    CORREGIR('admin', R1, r1({ radicado: '2026EE004812' }), '   corto   '),
    CORREGIR('admin', R1, r1({ radicado: '2026EE004812' }), 'x'.repeat(1001)),
    CORREGIR('admin', R1, r1()),
    CORREGIR('admin', R1, r1({ radicado: 'no es un radicado' })),
    CORREGIR('admin', R1, r1({ radicado: 'e-2026-123456' })),
    CORREGIR('admin', R1, r1({ radicado: 'E-2026-123456' })),
    CORREGIR('admin', R1, r1({ radicado: '2026EE000003' })),
    CORREGIR('admin', R1, r1({ asunto: 'abc' })),
    CORREGIR('admin', R1, r1({ dep: C })),
    CORREGIR('admin', R1, r1({ dep: 999999 })),
    CORREGIR('admin', R1, r1({ ente: 999999 })),
    CORREGIR('admin', R1, r1({ recibo: '2999-01-01', limite: '2999-02-01' })),
    CORREGIR('admin', R1, r1({ limite: '2026-11-01' })),
    CORREGIR('admin', RH, { radicado: 'OFICIO No. 2', ente: E1, dep: A, asunto: 'PRUEBA 62 sembrado del Excel', recibo: '2026-10-01', limite: '2026-10-20' }),
    CORREGIR('admin', id(9999), r1({ radicado: '2026EE004812' }))
  ]);
  contiene(res(r[0]), 'Escriba el motivo de la corrección', `${nombre}: sin motivo no se corrige`);
  contiene(res(r[1]), 'mínimo 10 caracteres', `${nombre}: motivo corto (los espacios no cuentan)`);
  contiene(res(r[2]), 'hasta 1000 caracteres', `${nombre}: motivo demasiado largo`);
  contiene(res(r[3]), 'No hay cambios para guardar', `${nombre}: sin cambios no se guarda`);
  contiene(res(r[4]), 'Radicado inválido', `${nombre}: radicado fuera de los formatos del 61`);
  contiene(res(r[5]), 'Ya hay otro requerimiento registrado con el radicado E-2026-123456', `${nombre}: el radicado se pasa a mayúsculas y choca con otro`);
  contiene(res(r[6]), 'Ya hay otro requerimiento registrado con el radicado E-2026-123456', `${nombre}: radicado repetido de otro requerimiento de la app`);
  contiene(res(r[7]), 'Ya hay otro requerimiento registrado', `${nombre}: radicado de otra dependencia también cuenta`);
  contiene(res(r[8]), 'Escriba el asunto', `${nombre}: asunto demasiado corto`);
  contiene(res(r[9]), 'está inactiva', `${nombre}: no se pasa a una dependencia inactiva`);
  contiene(res(r[10]), 'Elija una dependencia', `${nombre}: dependencia que no existe`);
  contiene(res(r[11]), 'Elija un ente', `${nombre}: ente que no existe`);
  contiene(res(r[12]), 'no puede ser futura', `${nombre}: fecha de recibo futura`);
  contiene(res(r[13]), 'no puede ser anterior', `${nombre}: vencimiento antes del recibo`);
  contiene(res(r[14]), 'viene del Excel de control', `${nombre}: un requerimiento del Excel se corrige en el Excel`);
  contiene(res(r[15]), 'No existe el requerimiento', `${nombre}: id que no existe`);

  // 4. Corrección válida: datos, quién, cuándo y auditoría (antes, después y motivo)
  r = await flujo(d, [
    CORREGIR('admin', R1, { radicado: ' 2026ee004812 ', ente: E2, dep: B, asunto: '  PRUEBA 62 asunto corregido  ', recibo: '2026-11-03', limite: '2026-11-24' },
      `  ${MOTIVO}  `),
    LEER(`select concat_ws('|', radicado, ente_id = ${E2}, dependencia_id = ${B}, asunto, fecha_radicacion, fecha_limite, estado,
                 correccion_motivo, corregido_por = '${U.admin[0]}', corregido_por_email like 'admin.%', corregido_at is not null) as v
            from public.requerimientos where id = '${R1}'`),
    LEER(`select concat_ws('|', usuario = '${U.admin[0]}', cambios -> 'radicado' ->> 'de', cambios -> 'radicado' ->> 'a',
                 cambios -> 'dependencia_id' ->> 'de' = '${A}', cambios -> 'dependencia_id' ->> 'a' = '${B}',
                 cambios -> 'fecha_limite' ->> 'de', cambios -> 'fecha_limite' ->> 'a', cambios -> 'correccion_motivo' ->> 'a')
            as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE' and registro_id = '${R1}'
           order by id desc limit 1`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`),
    // Una segunda corrección deja su propio registro con su motivo; el anterior sigue en la auditoría
    CORREGIR('admin', R1, { radicado: '2026EE004812', ente: E2, dep: B, asunto: 'PRUEBA 62 asunto corregido', recibo: '2026-11-03', limite: '2026-11-25' },
      'Se ajusta la fecha de vencimiento según el oficio'),
    LEER(`select string_agg(payload ->> 'correccion_motivo', ' / ' order by id) as v from public.audit_log
           where tabla = 'requerimientos' and accion = 'UPDATE' and registro_id = '${R1}'`),
    // El estado de cierre y el PDF NO se corrigen: el cerrado se corrige en sus datos y sigue cerrado con su soporte
    CORREGIR('admin', RC, { radicado: '2026EE000006', ente: E1, dep: A, asunto: 'PRUEBA 62 cerrado en la app', recibo: '2026-10-01', limite: '2026-10-20' }),
    LEER(`select concat_ws('|', radicado, estado, orfeo_salida, fecha_cierre, soporte_path) as v from public.requerimientos where id = '${RC}'`)
  ]);
  eq(res(r[0]), true, `${nombre}: el Super administrador con código corrige con motivo`);
  eq(res(r[1]), `2026EE004812|t|t|PRUEBA 62 asunto corregido|2026-11-03|2026-11-24|abierto|${MOTIVO}|t|t|t`,
    `${nombre}: quedan los datos corregidos (radicado en mayúsculas y sin espacios), quién y cuándo los anota la base`);
  eq(res(r[2]), `t|2026EE0048120|2026EE004812|t|t|2026-11-20|2026-11-24|${MOTIVO}`,
    `${nombre}: la auditoría guarda quién, el antes, el después y el motivo en el mismo registro`);
  eq(res(r[3]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);
  eq(res(r[4]), true, `${nombre}: se puede corregir otra vez`);
  eq(res(r[5]), `${MOTIVO} / Se ajusta la fecha de vencimiento según el oficio`, `${nombre}: cada corrección deja su motivo en la auditoría`);
  eq(res(r[6]), true, `${nombre}: un requerimiento cerrado se corrige en sus datos`);
  eq(res(r[7]), `2026EE000006|cerrado|20261100000099|2026-10-15|2026/2026EE000005_1.pdf`,
    `${nombre}: el estado de cierre, el ORFEO de salida, la fecha y el PDF no cambian`);

  // 5. Llamadas directas a la API (sin la función): no se cambian los datos sin motivo; lo demás, como antes
  r = await flujo(d, [
    ['admin', `update public.requerimientos set radicado = '2026EE004812' where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set dependencia_id = ${B} where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set correccion_motivo = 'Motivo escrito a mano sin corregir' where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set vigencia = 2025 where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set estado = 'cerrado' where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set escalado_at = now() where id = '${R1}' returning 1`],
    ['admin', `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                 correccion_motivo, corregido_por) values ('2026EE000777', 2026, ${E1}, ${A}, 'PRUEBA 62 nuevo', '2026-11-02', '2026-11-20',
                 'Motivo inventado al crear', '${U.ci[0]}') returning (correccion_motivo is null and corregido_por is null) as v`],
    ['enlA', `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
               values ('2026EE000778', 2026, ${E1}, ${A}, 'PRUEBA 62 nuevo del enlace', '2026-11-02', '2026-11-20') returning 1`],
    ['enlA', `select true as v from public.escalar_requerimiento('${R1}', 'registro')`],
    ['sql', `update public.requerimientos set radicado = '2026EE004899' where id = '${R1}' returning 1`],
    ['secA', `update public.requerimientos set radicado = '2026EE004812' where id = '${R1}' returning 1`]
  ]);
  for (const i of [0, 1, 2, 3])
    contiene(res(r[i]), 'se corrigen solo con «Corregir»', `${nombre}: escritura directa de un dato corregible rechazada (${i})`);
  contiene(res(r[4]), 'Cerrar con respuesta', `${nombre}: el cierre sigue solo por su función (39)`);
  eq(res(r[5]), 1, `${nombre}: el Super administrador sigue cambiando lo que no es corregible (escalado), como antes`);
  eq(res(r[6]), true, `${nombre}: al registrar uno nuevo, las columnas de la corrección quedan vacías`);
  eq(res(r[7]), 1, `${nombre}: el enlace sigue registrando en su dependencia`);
  ok(!String(res(r[8])).includes('Corregir'), `${nombre}: escalar no choca con la guarda (${res(r[8])})`);
  eq(res(r[9]), 1, `${nombre}: sin usuario (SQL Editor) se cambia como antes`);
  eq(res(r[10]), 0, `${nombre}: la dependencia sigue sin poder actualizar (política de hoy: 0 filas)`);

  // 6. Reversa
  const vd = (await d.exec(DESHACER)).at(-1).rows[0];
  eq(booleanos(vd), { columnas_protegidas: true, datos_como_antes_del_62: true, sin_permiso_app: true },
    `${nombre}: la reversa quita el permiso y deja protegidas las columnas de la corrección`);
  {
    const ld = (await d.exec(LECTURA)).at(-1).rows[0];
    eq([ld.estado, ld.guarda_correccion, ld.funcion_corregir], ['revertido (deshacer_62)', true, true], `${nombre}: lectura previa tras la reversa`);
  }
  // (O-1 del validador del PR #266) mientras dure la reversa, nadie escribe a mano las columnas de la corrección
  r = await flujo(d, [
    ['admin', `update public.requerimientos set radicado = '2026EE004812' where id = '${R1}' returning 1`],
    CORREGIR('admin', R1, r1({ radicado: '2026EE004812' })),
    ['admin', `update public.requerimientos set correccion_motivo = 'Motivo falso escrito durante la reversa' where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set corregido_por = '${U.ci[0]}', corregido_at = now() where id = '${R1}' returning 1`],
    ['admin', `update public.requerimientos set corregido_por_email = 'otra@ficticio.test' where id = '${R1}' returning 1`],
    ['admin', `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                 correccion_motivo, corregido_por) values ('2026EE000779', 2026, ${E1}, ${A}, 'PRUEBA 62 reversa', '2026-11-02', '2026-11-20',
                 'Motivo inventado al crear', '${U.ci[0]}') returning (correccion_motivo is null and corregido_por is null) as v`],
    ['sql', `update public.requerimientos set correccion_motivo = 'Desde el SQL Editor' where id = '${R1}' returning 1`]
  ]);
  eq(res(r[0]), 1, `${nombre}: tras la reversa el Super administrador cambia directo, como antes del 62`);
  contiene(res(r[1]), 'permission denied', `${nombre}: tras la reversa la app no puede llamar a la función`);
  for (const i of [2, 3, 4])
    contiene(res(r[i]), 'las anota solo la base', `${nombre}: tras la reversa, escribir a mano una columna de la corrección se rechaza (${i})`);
  eq(res(r[5]), true, `${nombre}: tras la reversa, al registrar uno nuevo las columnas de la corrección quedan vacías`);
  eq(res(r[6]), 1, `${nombre}: tras la reversa, el SQL Editor (sin usuario) sigue pudiendo, como siempre`);
  {
    // Una reversa vieja que apagó el disparador: la de ahora lo vuelve a encender (y se puede repetir)
    await d.exec('alter table public.requerimientos disable trigger trg_req_z62_correccion');
    eq(booleanos((await d.exec(DESHACER)).at(-1).rows[0]), { columnas_protegidas: true, datos_como_antes_del_62: true, sin_permiso_app: true },
      `${nombre}: la reversa enciende la guarda apagada`);
  }
  ok(Object.values(booleanos((await d.exec(SCRIPT)).at(-1).rows[0])).every(x => x === true), `${nombre}: el 62 se vuelve a ejecutar tras la reversa`);
  eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'con el 62', `${nombre}: y la lectura previa vuelve a decir «con el 62»`);
  r = await flujo(d, [
    CORREGIR('admin', R1, r1({ radicado: '2026EE004812' })),
    ['admin', `update public.requerimientos set radicado = '2026EE004813' where id = '${R1}' returning 1`]
  ]);
  eq(res(r[0]), true, `${nombre}: y la corrección vuelve a funcionar`);
  contiene(res(r[1]), 'se corrigen solo con «Corregir»', `${nombre}: y la guarda completa vuelve (escritura directa de un dato rechazada)`);
  await d.close();
}

// Protección: sin la restricción del 61 (base del 12), el 62 se detiene sin cambiar nada
{
  const d = await abrirPglite('script 62');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '61', '62']));
  let error = '';
  try { await d.exec(SCRIPT); } catch (e) { error = e.message; await d.exec('rollback'); }
  ok(/no es la del script 61/.test(error), 'sin el 61: el 62 se detiene (' + error + ')');
  const l = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l.estado, Number(l.columnas_correccion)], ['antes del 62', 0], 'y no cambió nada');
  await d.close();
}
console.log(`OK script 62: ${n} verificaciones`);
