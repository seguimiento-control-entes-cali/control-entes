/* Script 60 en un PostgreSQL real (PGlite), sin Supabase y con datos inventados: cerrar un plan y eliminar un plan, un
   hallazgo o una acción exigen un motivo escrito, rol por rol, también por llamada directa (sin pasar por la pantalla).
   Quién, cuándo, qué decía el registro y por qué quedan en la auditoría encadenada; la papelera muestra el motivo.
   También: lectura previa, repetición, el 54 repetido después, la reversa y la restauración desde la papelera.
   Se corre sobre la base como producción (sin 24 ni 37) y sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 60: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 60 (motivo para cerrar y eliminar)');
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
const TEXTO_60 = leerScript('60_motivo_cierre_y_eliminacion.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_60;
const LECTURA = leerConsulta('lectura_previa_60.sql');
const DESHACER = leerConsulta('deshacer_60.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_60, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const P1 = id(601), P2 = id(602), H1 = id(611), H2 = id(612), H3 = id(613), A1 = id(621), A2 = id(622), A3 = id(623);
const U = {
  admin: [id(6001), 'admin', 'A'],
  ci: [id(6002), 'control_interno', null],
  alcalde: [id(6003), 'alcalde', null],
  secA: [id(6004), 'secretario', 'A'],
  enlB: [id(6005), 'enlace', 'B']
};
const MOTIVO = 'Se registró por error: el hallazgo pertenece a otro informe';

async function base({ completa = false } = {}) {
  const d = await abrirPglite('script 60');
  await d.exec(DEFECTO_SUPABASE);
  // La base de antes del 60 (el 00 ya lo trae)
  await d.exec(completa ? instaladorSin(['60']) : instaladorSin(['24', '37', '60']));
  const [A, B] = (await d.query('select id from public.dependencias order by id limit 2')).rows.map(x => x.id);
  d.DEP = { A, B };
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, suscrito_nombre, suscrito_cargo) values
      ('${P1}', 'OTRO', 'Contraloría ficticia', 'PRUEBA 60 en ejecución', '2026-01-15', 'en_ejecucion', 'Nombre Ficticio', 'Alcalde'),
      ('${P2}', 'OTRO', 'Contraloría ficticia', 'PRUEBA 60 en formulación', '2026-01-15', 'formulacion', '', '');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado) values
      ('${H1}', '${P1}', '1', 'PRUEBA validado', ${A}, 'validado'),
      ('${H2}', '${P2}', '2', 'PRUEBA borrador con acciones', ${A}, 'borrador'),
      ('${H3}', '${P2}', '3', 'PRUEBA borrador sin acciones', ${A}, 'borrador');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
      ('${A1}', '${P1}', '${H1}', ${A}, 'PRUEBA acción 1', '2026-02-01', '2026-12-31'),
      ('${A2}', '${P2}', '${H2}', ${A}, 'PRUEBA acción 2', '2026-02-01', '2026-12-31'),
      ('${A3}', '${P2}', '${H2}', ${A}, 'PRUEBA acción 3', '2026-02-01', '2026-12-31');
    select set_config('pm.interno', '', false);`);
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
/* Un paso confirmado (COMMIT), fuera de flujo(): cada llamada es una transacción con su propio txid. */
async function confirmado(d, quien, sql, params = []) {
  await d.exec('begin');
  try {
    if (quien !== 'sql') {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`,
        [U[quien][0], JSON.stringify({ aal: 'aal2' })]);
      await d.exec('set local role authenticated');
    }
    const fila = (await d.query(sql, params)).rows[0];
    await d.exec('commit');
    return fila ? fila.v : null;
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
}
const res = r => (r.error ? r.error : r.filas[0] && 'v' in r.filas[0] ? r.filas[0].v : r.filas.length);
const LEER = sql => ['sql', sql];
const ELIM = (quien, tipo, uid, motivo = MOTIVO) => [
  quien,
  'select true as v from public.pm_eliminar_con_motivo($1, $2, $3)',
  [tipo, uid, motivo]
];
const cuenta = sql => LEER(`select count(*)::int as v from ${sql}`);
const booleanos = v => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin 24 ni 37)';
  const d = await base({ completa });

  // 1. Lectura previa y script
  const l0 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l0.estado_guarda_borrado, l0.guarda_definer, Number(l0.disparadores_borrado), Number(l0.columnas_cierre), l0.estado_copia],
    ['antes del 60', false, 3, 0, 'la del 56'], `${nombre}: lectura previa antes`);
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).length === 10 && Object.values(booleanos(v)).every(x => x === true),
    `${nombre}: las 10 columnas de la verificación en true (${JSON.stringify(v)})`);
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(booleanos(v2), booleanos(v), `${nombre}: repetir el 60 da lo mismo`);
  const l1 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l1.estado_guarda_borrado, l1.guarda_config, Number(l1.columnas_cierre), l1.tabla_motivos, l1.disparador_cierre, l1.estado_copia],
    ['con el 60', '{search_path=public}', 4, true, true, 'con el 60'], `${nombre}: lectura previa después`);
  // La copia de seguridad lleva pm_motivos (solo service_role ejecuta respaldo_lote)
  await d.exec('set role service_role');
  eq((await d.query("select public.respaldo_lote('pm_motivos', 'id', 0, 10) as r")).rows[0].r, '[]', `${nombre}: respaldo_lote entrega pm_motivos`);
  await d.exec('reset role');
  eq([l1.planes, l1.hallazgos, l1.acciones, l1.auditoria, l1.eslabones_rotos].map(Number),
    [l0.planes, l0.hallazgos, l0.acciones, l0.auditoria, l0.eslabones_rotos].map(Number), `${nombre}: el 60 no cambia datos`);
  // El 54 se puede repetir después del 60 (pm_borrado_guard sigue sin security definer y con search_path=public)
  const v54 = (await d.exec(leerScript('54_permisos_minimos.sql'))).at(-1).rows[0];
  ok(Object.values(booleanos(v54)).every(x => x === true), `${nombre}: el 54 repetido después del 60 sigue en true`);

  // 2. Cerrar un plan
  let r = await flujo(d, [
    ['ci', `update public.pm_planes set estado = 'cerrado' where id = '${P1}' returning 1`],
    ['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = 'corto' where id = '${P1}' returning 1`],
    ['secA', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1 where id = '${P1}' returning 1`, [MOTIVO]],
    ['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1, cierre_por = '${U.admin[0]}' where id = '${P1}' returning 1`,
      ['  Se cumplieron todas las acciones y la Contraloría lo dio por cerrado  ']],
    LEER(`select (cierre_motivo || '|' || (cierre_por = '${U.ci[0]}')::text || '|' || (cierre_at is not null)::text
                  || '|' || (cierre_por_email like 'control_interno.%')::text) as v from public.pm_planes where id = '${P1}'`),
    LEER(`select (cambios -> 'cierre_motivo' ->> 'a') as v from public.audit_log
           where tabla = 'pm_planes' and accion = 'UPDATE' and registro_id = '${P1}' order by id desc limit 1`),
    ['ci', `update public.pm_planes set cierre_motivo = 'Otro motivo distinto, escrito después' where id = '${P1}' returning 1`],
    ['ci', `update public.pm_planes set observaciones = 'nota' where id = '${P1}' returning 1`],
    ['ci', `update public.pm_planes set estado = 'en_ejecucion' where id = '${P1}' returning 1`],
    LEER(`select (cierre_motivo is null and cierre_por is null and cierre_at is null) as v from public.pm_planes where id = '${P1}'`),
    ['sql', `update public.pm_planes set estado = 'cerrado' where id = '${P1}' returning 1`]
  ]);
  contiene(res(r[0]), 'Escriba el motivo del cierre', `${nombre}: Control Interno no cierra sin motivo (llamada directa)`);
  contiene(res(r[1]), 'Escriba el motivo del cierre', `${nombre}: ni con un motivo de menos de 10 caracteres`);
  eq(res(r[2]), 0, `${nombre}: la dependencia sigue sin poder cerrar (política de hoy: 0 filas)`);
  eq(res(r[3]), 1, `${nombre}: Control Interno cierra con motivo`);
  eq(res(r[4]), 'Se cumplieron todas las acciones y la Contraloría lo dio por cerrado|true|true|true',
    `${nombre}: la base anota quién (no el que mande la app) y cuándo; el motivo sin espacios sobrantes`);
  eq(res(r[5]), 'Se cumplieron todas las acciones y la Contraloría lo dio por cerrado', `${nombre}: el motivo del cierre queda en la auditoría`);
  contiene(res(r[6]), 'no se cambia después', `${nombre}: el motivo no se cambia después de cerrar`);
  eq(res(r[7]), 1, `${nombre}: un plan cerrado se sigue editando en lo demás`);
  eq(res(r[8]), 1, `${nombre}: reabrir funciona como hoy`);
  eq(res(r[9]), true, `${nombre}: al reabrir se vacían los datos del cierre`);
  eq(res(r[10]), 1, `${nombre}: sin usuario (SQL Editor) se cierra como antes`);

  // 3. Eliminar: llamadas directas sin motivo
  r = await flujo(d, [
    ['ci', `delete from public.pm_hallazgos where id = '${H3}' returning 1`],
    ['ci', `select true as v from public.pm_eliminar_plan('${P2}')`],
    ['secA', `delete from public.pm_acciones where id = '${A2}' returning 1`],
    ELIM('ci', 'hall', H3, 'corto'),
    ['ci', `select true as v from public.pm_motivo_anotar('pm_hallazgos', '${H3}', '${P2}', 'x')`],
    ['ci', `insert into public.pm_motivos (operacion, tabla, registro_id, motivo) values ('eliminar', 'pm_hallazgos', 'x', $1) returning 1`, [MOTIVO]],
    ['sql', `delete from public.pm_hallazgos where id = '${H3}' returning 1`]
  ]);
  contiene(res(r[0]), 'Escriba el motivo de la eliminación', `${nombre}: DELETE directo de un hallazgo sin motivo se rechaza`);
  contiene(res(r[1]), 'Escriba el motivo de la eliminación', `${nombre}: pm_eliminar_plan sin motivo se rechaza`);
  contiene(res(r[2]), 'Escriba el motivo de la eliminación', `${nombre}: DELETE directo de una acción sin motivo se rechaza`);
  contiene(res(r[3]), 'mínimo 10 caracteres', `${nombre}: motivo corto rechazado`);
  contiene(res(r[4]), 'lo anota la base al eliminar', `${nombre}: anotar un motivo suelto desde la API se rechaza`);
  contiene(res(r[5]), 'permission denied', `${nombre}: nadie escribe en pm_motivos directamente`);
  eq(res(r[6]), 1, `${nombre}: sin usuario (SQL Editor) se borra como antes`);

  // 4. Eliminar con motivo: mismos roles y estados de hoy
  r = await flujo(d, [
    ELIM('ci', 'acc', A2),
    ELIM('enlB', 'acc', A2),
    ELIM('secA', 'hall', H3),
    ELIM('alcalde', 'plan', P2),
    ELIM('secA', 'acc', A2),
    ELIM('ci', 'hall', H2),
    cuenta(`public.pm_motivos where motivo = '${MOTIVO}'`),
    LEER(`select string_agg(tabla || ':' || (usuario = '${U.ci[0]}')::text, ',' order by tabla) as v from public.pm_motivos where registro_id <> '${A2}'`),
    LEER(`select count(distinct txid)::int as v from public.audit_log
           where (tabla = 'pm_motivos' and accion = 'INSERT' and payload ->> 'registro_id' = '${H2}')
              or (tabla = 'pm_hallazgos' and accion = 'DELETE' and registro_id = '${H2}')`),
    ['ci', `select string_agg(tabla || ':' || coalesce(motivo, '-'), ',') as v from public.pm_papelera_con_motivo()`],
    ['secA', `select count(*)::int as v from public.pm_papelera_con_motivo()`],
    ['alcalde', `select count(*)::int as v from public.pm_motivos`],
    ['secA', `select count(*)::int as v from public.pm_motivos`],
    ELIM('admin', 'plan', P2),
    cuenta(`public.pm_motivos where tabla = 'pm_planes'`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`)
  ]);
  contiene(res(r[0]), 'No se eliminó', `${nombre}: Control Interno sigue sin eliminar acciones sueltas (39, H4)`);
  contiene(res(r[1]), 'No se eliminó', `${nombre}: otra dependencia no elimina una acción ajena`);
  contiene(res(r[2]), 'No se eliminó', `${nombre}: la dependencia no elimina hallazgos (política de hoy)`);
  contiene(res(r[3]), 'Solo el Super administrador o Control Interno eliminan planes', `${nombre}: el alcalde no elimina planes`);
  eq(res(r[4]), true, `${nombre}: la dependencia elimina su acción en borrador con motivo`);
  eq(res(r[5]), true, `${nombre}: Control Interno elimina un hallazgo con motivo`);
  eq(res(r[6]), 3, `${nombre}: queda el motivo de la acción, del hallazgo y de la acción que se fue en cascada`);
  eq(res(r[7]), 'pm_acciones:true,pm_hallazgos:true', `${nombre}: quién escribió el motivo lo anota la base`);
  eq(res(r[8]), 1, `${nombre}: el motivo y el DELETE quedan en la misma operación de la auditoría (txid)`);
  eq(res(r[9]), `pm_hallazgos:${MOTIVO}`, `${nombre}: la papelera de Control Interno muestra el motivo (la acción en cascada va dentro)`);
  eq(res(r[10]), 0, `${nombre}: la dependencia no ve la papelera`);
  eq(res(r[11]), 3, `${nombre}: el alcalde lee los motivos (como la auditoría)`);
  eq(res(r[12]), 0, `${nombre}: la dependencia no lee los motivos`);
  eq(res(r[13]), true, `${nombre}: el Super administrador elimina el plan con motivo`);
  eq(res(r[14]), 1, `${nombre}: el motivo del plan queda anotado`);
  eq(res(r[15]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);

  // Restaurar desde la papelera sigue funcionando (un hallazgo vuelve con sus dos acciones)
  r = await flujo(d, [
    ELIM('ci', 'hall', H2),
    ['ci', `select public.pm_restaurar((select audit_id from public.pm_papelera() where tabla = 'pm_hallazgos')) as v`],
    cuenta(`public.pm_acciones where hallazgo_id = '${H2}'`)
  ]);
  eq(res(r[1]), '3 registro(s) restaurado(s)', `${nombre}: restaurar desde la papelera sigue funcionando`);
  eq(res(r[2]), 2, `${nombre}: el hallazgo vuelve con sus acciones`);

  // Validador del #251 con el #254 (versión por updated_at): cerrar un plan que otra persona acaba de editar no cierra
  // ni pide el motivo (0 filas: la 3.0 avisa el choque); con la versión al día cierra, y el cierre cambia la versión
  r = await flujo(d, [
    LEER(`select updated_at::text as v from public.pm_planes where id = '${P1}'`),
    ['ci', `update public.pm_planes set observaciones = 'editado por otra persona' where id = '${P1}' returning 1`],
    ['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1 where id = '${P1}' and updated_at = '2000-01-01' returning 1`, [MOTIVO]],
    ['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1
             where id = '${P1}' and updated_at = (select updated_at from public.pm_planes where id = '${P1}') returning 1`, [MOTIVO]],
    LEER(`select (estado || '|' || cierre_motivo) as v from public.pm_planes where id = '${P1}'`)
  ]);
  eq(res(r[2]), 0, `${nombre}: con la versión vieja (otra persona editó) no se cierra y no se pide el motivo`);
  eq(res(r[3]), 1, `${nombre}: con la versión al día se cierra con motivo`);
  eq(res(r[4]), `cerrado|${MOTIVO}`, `${nombre}: el plan queda cerrado con su motivo`);

  // Validador del #251: caminos que la prueba original no recorría
  const IMPORTADO = JSON.stringify({
    plan: { formato: 'OTRO', contraloria: 'Contraloría ficticia', ejercicio: 'PRUEBA 60 importado cerrado', fecha_suscripcion: '2026-01-15', estado: 'cerrado' },
    hallazgos: [{ numero: '9', descripcion: 'PRUEBA hallazgo importado', dependencia_id: d.DEP.A, acciones: [] }]
  });
  r = await flujo(d, [
    // (a) restaurar un plan CERRADO desde la papelera: vuelve cerrado, con su motivo, sin pedir otro (pm.interno)
    ['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1 where id = '${P1}' returning 1`, [MOTIVO]],
    ELIM('admin', 'plan', P1),
    ['ci', `select public.pm_restaurar((select audit_id from public.pm_papelera() where tabla = 'pm_planes' and registro_id = '${P1}')) as v`],
    LEER(`select (estado || '|' || cierre_motivo || '|' || (cierre_por = '${U.ci[0]}')::text) as v from public.pm_planes where id = '${P1}'`),
    // (b) «Importar Excel» de un plan ya cerrado sigue funcionando sin motivo (pm.interno), como antes
    ['ci', `select (public.pm_importar($1::jsonb) is not null) as v`, [IMPORTADO]],
    LEER(`select (estado || '|' || coalesce(cierre_motivo, 'sin motivo')) as v from public.pm_planes where ejercicio = 'PRUEBA 60 importado cerrado'`),
    // (c) con el ajuste pm.motivo_eliminar puesto a mano (SQL crudo), pm_motivo_anotar sigue sin anotar nada suelto
    ['secA', `select set_config('pm.motivo_eliminar', $1, true) is not null and public.pm_motivo_anotar('pm_planes', 'falso', 'falso', 'falso') is null as v`, [MOTIVO]],
    // (d) tras eliminar con motivo, un DELETE directo en la MISMA transacción no reutiliza ese motivo
    ELIM('ci', 'hall', H3),
    ['ci', `delete from public.pm_hallazgos where id = '${H2}' returning 1`]
  ]);
  eq(res(r[1]), true, `${nombre}: se elimina con motivo un plan cerrado`);
  eq(res(r[2]), '3 registro(s) restaurado(s)', `${nombre}: el plan cerrado se restaura sin pedir otro motivo`);
  eq(res(r[3]), `cerrado|${MOTIVO}|true`, `${nombre}: y vuelve cerrado con su motivo y quién lo cerró`);
  eq(res(r[4]), true, `${nombre}: importar un plan cerrado no pide motivo (como antes)`);
  eq(res(r[5]), 'cerrado|sin motivo', `${nombre}: el plan importado queda cerrado y sin motivo`);
  contiene(res(r[6]), 'lo anota la base al eliminar', `${nombre}: nadie anota un motivo suelto, ni poniendo el ajuste a mano`);
  eq(res(r[7]), true, `${nombre}: Control Interno elimina un hallazgo con motivo`);
  contiene(res(r[8]), 'Escriba el motivo de la eliminación', `${nombre}: el motivo no queda servido para otro borrado de la misma transacción`);

  // 5. Reversa
  const vd = (await d.exec(DESHACER)).at(-1).rows[0];
  eq(booleanos(vd), { guarda_del_13: true, cierre_sin_motivo: true }, `${nombre}: la reversa deja la guarda del 13`);
  r = await flujo(d, [['ci', `delete from public.pm_hallazgos where id = '${H3}' returning 1`]]);
  eq(res(r[0]), 1, `${nombre}: tras la reversa se borra sin motivo, como antes`);
  ok(Object.values(booleanos((await d.exec(SCRIPT)).at(-1).rows[0])).every(x => x === true), `${nombre}: el 60 se vuelve a ejecutar tras la reversa`);
  // (e) Validador del #251, en transacciones separadas y confirmadas (como en la app): eliminado con motivo, restaurado y
  // eliminado otra vez sin usuario; la papelera no le pone el motivo de la primera operación (la busca por txid)
  const e1 = await confirmado(d, 'ci', 'select true as v from public.pm_eliminar_con_motivo($1, $2, $3)', ['hall', H3, MOTIVO]);
  const e2 = await confirmado(d, 'ci', `select public.pm_restaurar((select audit_id from public.pm_papelera() where registro_id = '${H3}')) as v`);
  const e3 = await confirmado(d, 'sql', `delete from public.pm_hallazgos where id = '${H3}' returning 1 as v`);
  const e4 = await confirmado(d, 'ci', `select coalesce(motivo, 'sin motivo') as v from public.pm_papelera_con_motivo() where registro_id = '${H3}'`);
  eq([e1, e2, e3, e4], [true, '1 registro(s) restaurado(s)', 1, 'sin motivo'],
    `${nombre}: la papelera no atribuye a un borrado sin usuario el motivo de otra operación`);
  await d.close();
}
// Protección: con una respaldo_lote que no es la del 56 ni la del 60, el 60 se detiene sin cambiar nada
{
  const d = await base();
  await d.exec(`do $$ begin execute replace(pg_get_functiondef('public.respaldo_lote(text,text,integer,integer)'::regprocedure), 'not between 1 and 5000', 'not between 1 and 9000'); end $$;`);
  let error = '';
  try { await d.exec(SCRIPT); } catch (e) { error = e.message; await d.exec('rollback'); }
  ok(/respaldo_lote no es la del script 56 ni la de este/.test(error), 'respaldo_lote desconocida: el 60 se detiene (' + error + ')');
  const l = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l.estado_guarda_borrado, Number(l.columnas_cierre), l.tabla_motivos, l.estado_copia], ['antes del 60', 0, false, 'DESCONOCIDA'], 'y no cambió nada');
  await d.close();
}
console.log(`OK script 60: ${n} verificaciones`);
