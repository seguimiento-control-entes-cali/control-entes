/* Script 66 (aviso diario de vencimiento de requerimientos) en un PostgreSQL real (PGlite), sin Supabase y con datos
   inventados. Comprueba: configuración APAGADA y sin correo de Control Interno por defecto; el correo de Control Interno
   solo vacío o @cali.gov.co; req_avisos impide avisar dos veces lo mismo (la reserva de la función con «on conflict do
   nothing» no repite); solo la llave de servicio escribe; el Super administrador y Control Interno leen y las demás
   cuentas no; anon nada; cada aviso entra en la auditoría encadenada; se va en cascada con su requerimiento; el Super
   administrador (y nadie más) cambia la casilla y el correo en Configuración; se puede repetir sin cambiar nada; no
   depende del 24 (corre sobre la base como producción, sin pm_avisos, y sobre el 00 completo); y se detiene si ya existe
   otra tabla req_avisos. CE_PROBAR_COMO=antes corre las expectativas SIN el 66: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerConsulta, leerScript } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 66 (aviso de vencimiento de requerimientos)');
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
const TEXTO_66 = leerScript('66_avisos_requerimientos.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_66;
eq(/drop|truncate/i.test(TEXTO_66), false, 'el 66 no debe contener palabras que el conector de Supabase rechaza');

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const R1 = id(6601), R2 = id(6602);
const U = {
  admin: [id(6611), 'admin', null, 'aal2'],
  ci: [id(6612), 'control_interno', null, 'aal2'],
  alcalde: [id(6613), 'alcalde', null, 'aal2'],
  secA: [id(6614), 'secretario', 'A', 'aal1'],
  enlA: [id(6615), 'enlace', 'A', 'aal1']
};

async function base({ completa = false, sin = [] } = {}) {
  const d = await abrirPglite('script 66');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin([...(completa ? ['66', '68', '69', '72'] : ['24', '66', '68', '69', '72']), ...sin]));
  const [A] = (await d.query('select id from public.dependencias order by id limit 1')).rows.map(x => x.id);
  const [E1] = (await d.query('select id from public.entes order by id limit 1')).rows.map(x => x.id);
  d.DEP = { A };
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [uid, rol, dep ? A : null]);
  }
  await d.exec(`
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${R1}', '2026EE006601', 2026, ${E1}, ${A}, 'PRUEBA 66 por vencer', '2026-10-01', '2026-11-06'),
      ('${R2}', '2026EE006602', 2026, ${E1}, ${A}, 'PRUEBA 66 vencido', '2026-10-01', '2026-11-03');`);
  return d;
}

/* Pasos [quien, sql, parámetros] en UNA transacción que se deshace al final; 'sql' = sin usuario (SQL Editor);
   'servicio' = la llave de servicio de la función. */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql' || quien === 'anonimo' || quien === 'servicio') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
          if (quien === 'anonimo') await d.exec('set local role anon');
          if (quien === 'servicio') await d.exec('set local role service_role');
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: U[quien][3] })]);
          await d.exec('set local role authenticated');
        }
        const r = await d.query(sql, params);
        res.push({ filas: r.rows, n: r.affectedRows });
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
const val = r => (r.error ? r.error : r.filas[0] && 'v' in r.filas[0] ? r.filas[0].v : r.filas.length);
const RESERVA = (rid, tipo, fecha) => [
  'servicio',
  `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite, dependencia_id, correo, copia)
     values ($1, $2, $3, (select dependencia_id from public.requerimientos where id = $1), 'titular@cali.gov.co', 'admin@cali.gov.co')
     on conflict (requerimiento_id, tipo, fecha_limite) do nothing returning id`,
  [rid, tipo, fecha]
];

for (const completa of [false, true]) {
  const nombre = completa ? '00 completo (como control-entes-prueba)' : 'como producción (sin el 24)';
  const d = await base({ completa });
  eq((await d.query(`select to_regclass('public.pm_avisos') is not null as v`)).rows[0].v, completa, `${nombre}: pm_avisos según la base`);

  const r = await d.exec(SCRIPT);
  const ver = r[r.length - 1].rows[0];
  for (const c of ['configuracion_ok', 'copia_solo_cali', 'tabla_sin_duplicados', 'rls_activo', 'solo_lectura_app', 'en_auditoria', 'copia_con_avisos'])
    ok(ver[c], `${nombre}: verificación ${c}`);

  // Configuración por defecto: apagado y sin correo de Control Interno
  const cfg = (await d.query('select avisos_req_activo, avisos_req_copia_ci, avisos_req_ultimo, avisos_req_ultimo_detalle from public.config where id = 1')).rows[0];
  eq(cfg, { avisos_req_activo: false, avisos_req_copia_ci: '', avisos_req_ultimo: null, avisos_req_ultimo_detalle: '' }, `${nombre}: apagado por defecto`);

  const pasos = await flujo(d, [
    // 0-2: el Super administrador guarda el correo del enlace (solo @cali.gov.co) y la casilla
    ['admin', `update public.config set avisos_req_copia_ci = 'enlace.ci@cali.gov.co', avisos_req_activo = true where id = 1 returning true as v`],
    ['admin', `update public.config set avisos_req_copia_ci = 'enlace@gmail.com' where id = 1 returning true as v`],
    ['admin', `update public.config set avisos_req_copia_ci = '' where id = 1 returning true as v`],
    // 3-5: nadie más puede cambiarlo
    ['ci', `update public.config set avisos_req_activo = true where id = 1 returning true as v`],
    ['secA', `update public.config set avisos_req_copia_ci = 'otro@cali.gov.co' where id = 1 returning true as v`],
    ['anonimo', `update public.config set avisos_req_activo = true where id = 1 returning true as v`],
    // 6-9: la función reserva; la segunda reserva del mismo aviso no repite; otro tipo y otra fecha sí entran
    RESERVA(R1, 'previo', '2026-11-06'),
    RESERVA(R1, 'previo', '2026-11-06'),
    RESERVA(R1, 'copia_ci', '2026-11-06'),
    RESERVA(R1, 'previo', '2026-11-12'),
    // 10: un tipo que no existe
    RESERVA(R2, 'otro', '2026-11-03'),
    // 11-15: quién lee
    ['admin', 'select count(*)::int as v from public.req_avisos'],
    ['ci', 'select count(*)::int as v from public.req_avisos'],
    ['alcalde', 'select count(*)::int as v from public.req_avisos'],
    ['secA', 'select count(*)::int as v from public.req_avisos'],
    ['anonimo', 'select count(*)::int as v from public.req_avisos'],
    // 16-18: las cuentas de la app no escriben
    ['admin', `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${R2}', 'vencido', '2026-11-03') returning true as v`],
    ['admin', `delete from public.req_avisos returning true as v`],
    ['ci', `update public.req_avisos set correo = 'x' returning true as v`],
    // 19: auditoría encadenada de los 3 avisos
    ['sql', `select count(*)::int as v from public.audit_log where tabla = 'req_avisos' and accion = 'INSERT'`],
    // 20-21: liberar una reserva (correo que falló) queda en la auditoría
    ['servicio', `delete from public.req_avisos where tipo = 'copia_ci' returning true as v`],
    ['sql', `select count(*)::int as v from public.audit_log where tabla = 'req_avisos' and accion = 'DELETE'`],
    // 22-23: si el requerimiento se borra (una recarga del Excel retira un caso sembrado), sus avisos se van con él
    ['sql', `delete from public.requerimientos where id = '${R1}' returning true as v`],
    ['sql', `select count(*)::int as v from public.req_avisos`],
    // 24: la cadena de la auditoría sigue íntegra
    ['admin', `select (select count(*) from public.verificar_cadena_auditoria() where not ok)::int as v`],
    // 25-27: la copia de seguridad trae req_avisos (solo la llave de servicio la lee; las cuentas de la app no)
    RESERVA(R2, 'vencido', '2026-11-03'),
    ['servicio', `select public.respaldo_lote('req_avisos', 'id', 0, 10) as v`],
    ['admin', `select public.respaldo_lote('req_avisos', 'id', 0, 10) as v`]
  ]);
  const v = pasos.map(val);
  eq(v[0], true, `${nombre}: el Super administrador guarda el correo y la casilla`);
  contiene(v[1], 'config_avisos_req_copia_ok', `${nombre}: el correo de Control Interno debe ser @cali.gov.co`);
  eq(v[2], true, `${nombre}: el correo se puede dejar vacío`);
  eq([v[3], v[4]], [0, 0], `${nombre}: Control Interno y el secretario no cambian la configuración`);
  contiene(v[5], 'permission denied', `${nombre}: anon no cambia la configuración`);
  eq([v[6], v[7], v[8], v[9]], [1, 0, 1, 1], `${nombre}: la misma reserva no se repite; otro tipo u otra fecha sí`);
  contiene(v[10], 'req_avisos_tipo_check', `${nombre}: solo los tipos previo, vencido y copia_ci`);
  eq([v[11], v[12], v[13], v[14]], [3, 3, 0, 0], `${nombre}: leen el Super administrador y Control Interno; el alcalde y la dependencia no`);
  contiene(v[15], 'permission denied', `${nombre}: anon no lee`);
  for (const k of [16, 17, 18]) contiene(v[k], 'permission denied', `${nombre}: las cuentas de la app no escriben (paso ${k})`);
  eq(v[19], 3, `${nombre}: cada aviso entra en la auditoría`);
  eq([v[20], v[21]], [true, 1], `${nombre}: liberar una reserva queda en la auditoría`);
  eq([v[22], v[23]], [true, 0], `${nombre}: los avisos se van con su requerimiento`);
  eq(v[24], 0, `${nombre}: la cadena de la auditoría sigue íntegra`);
  const copia = JSON.parse(v[26]);
  eq([copia.length, copia[0]?.requerimiento_id, copia[0]?.tipo, copia[0]?.fecha_limite], [1, R2, 'vencido', '2026-11-03'], `${nombre}: la copia de seguridad trae req_avisos`);
  contiene(v[27], 'permission denied', `${nombre}: el Super administrador no lee la copia por la API`);

  // Se puede repetir sin cambiar nada (huella de la tabla, la configuración y los permisos)
  const huella = async () =>
    (await d.query(`select md5(string_agg(x, '|' order by x)) as h from (
        select column_name || ':' || data_type || ':' || coalesce(column_default, '') as x from information_schema.columns
         where table_schema = 'public' and (table_name = 'req_avisos' or (table_name = 'config' and column_name like 'avisos_req%'))
        union all select conname || ':' || pg_get_constraintdef(oid) from pg_constraint
         where conrelid in ('public.req_avisos'::regclass, 'public.config'::regclass)
        union all select grantee || ':' || privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'req_avisos'
        union all select policyname || ':' || qual from pg_policies where tablename = 'req_avisos'
        union all select tgname from pg_trigger where tgrelid = 'public.req_avisos'::regclass) t`)).rows[0].h;
  const antes = await huella();
  const r2 = await d.exec(SCRIPT);
  ok(Object.values(r2[r2.length - 1].rows[0]).every(x => x === true), `${nombre}: la repetición sale toda en true`);
  eq(await huella(), antes, `${nombre}: repetir no cambia nada`);
  eq((await d.query(`select count(*)::int as c from pg_trigger where tgname = 'trg_audit_req_avisos'`)).rows[0].c, 1, `${nombre}: un solo disparador`);
  await d.close();
}

// Protección: otra tabla req_avisos ya existe → se detiene sin cambiar nada
{
  const d = await base();
  await d.exec('create table public.req_avisos (id int primary key, otra text)');
  let error = '';
  try {
    await d.exec(SCRIPT);
  } catch (e) {
    error = e.message;
    await d.exec('rollback'); // el script va en una transacción: se deshace
  }
  contiene(error, 'no es la de este script', 'protección: otra tabla req_avisos');
  eq((await d.query(`select count(*)::int as c from information_schema.columns where table_name = 'config' and column_name like 'avisos_req%'`)).rows[0].c,
    0, 'protección: no se agregó ninguna columna');
  await d.close();
}

// Sin el 60 (respaldo_lote del 56): el 66 instala lo demás, no toca la copia y la verificación lo dice; tras el 60, repetir el 66 la completa
if (!ANTES) {
  const d = await base({ completa: true, sin: ['60'] });
  const lote = async () => (await d.query(`select md5(prosrc) as h, proacl::text as a from pg_proc where proname = 'respaldo_lote'`)).rows[0];
  const antes = await lote();
  const r = await d.exec(TEXTO_66);
  const ver = r[r.length - 1].rows[0];
  eq([ver.configuracion_ok, ver.tabla_sin_duplicados, ver.copia_con_avisos], [true, true, false], 'sin el 60: se instala lo demás y copia_con_avisos sale en false');
  eq(await lote(), antes, 'sin el 60: respaldo_lote queda letra por letra como estaba');
  await d.exec(leerScript('60_motivo_cierre_y_eliminacion.sql'));
  const r2 = await d.exec(TEXTO_66);
  ok(Object.values(r2[r2.length - 1].rows[0]).every(x => x === true), 'el 66 repetido después del 60: todo en true (la copia ya trae req_avisos)');
  await d.close();
}

// Validación del PR #275: la base EXACTA «como producción» (scripts/generar-instalador.mjs --como-produccion: con el 37, el
// 60, el 62 al 65 y sin el 24), sin el 66; la lectura previa nueva (supabase/consultas/lectura_previa_66.sql) dice «antes del
// 66», el 66 sale todo en true y después la lectura dice «con el 66», sin cambiar requerimientos ni la auditoría.
if (!ANTES) {
  const { generar } = await import(new URL('../scripts/generar-instalador.mjs', import.meta.url).href);
  const d = await abrirPglite('script 66 como producción');
  await d.exec(DEFECTO_SUPABASE);
  const sql = generar({ comoProduccion: true, tambienSin: ['66', '68', '69', '72'] });
  ok(/>{20} 65_[^ ]+\.sql <{20}/.test(sql) && />{20} 37_[^ ]+\.sql <{20}/.test(sql) && !/>{20} 66_/.test(sql), 'como producción: trae el 37 y el 65, sin el 66');
  await d.exec(sql);
  const LECTURA = leerConsulta('lectura_previa_66.sql');
  eq(/\bdrop\b|\btruncate\b/i.test(LECTURA.replace(/--.*$/gm, '')), false, 'la lectura previa no trae palabras que el conector rechaza');
  const leer = async () => (await d.query(LECTURA)).rows[0];
  const antes = await leer();
  eq([antes.estado, antes.respaldo_lote, Number(antes.columnas_config), antes.tabla_req_avisos, Number(antes.tiene_el_24), Number(antes.eslabones_rotos)],
    ['antes del 66', 'del 60', 0, false, 0, 0], 'como producción: lectura previa «antes del 66»');
  const r = await d.exec(TEXTO_66);
  ok(Object.values(r[r.length - 1].rows[0]).every(x => x === true), 'como producción: el 66 sale todo en true (7/7)');
  const despues = await leer();
  eq([despues.estado, despues.respaldo_lote, Number(despues.columnas_config), despues.avisos_activo, despues.copia_ci],
    ['con el 66', 'del 66', 4, 'false', ''], 'como producción: lectura posterior «con el 66», apagado y sin correo');
  // req_avisos_filas debe ser el número 0, no null: Number(null) también da 0 y escondió el error del xpath ('/row/c'
  // sobre query_to_xml con tableforest = false, que devuelve <table><row>…; salió null en control-entes-prueba el 29-dic-2026).
  eq(despues.req_avisos_filas, 0, 'como producción: req_avisos_filas da 0 (número, no null)');
  // Y cuenta las filas reales: un requerimiento y un aviso ficticios (se borran después; la auditoría ya se comparó arriba)
  await d.exec(`
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
      values ('${R1}', '2026EE006601', 2026, (select min(id) from public.entes), (select min(id) from public.dependencias),
              'PRUEBA 66 lectura', '2026-10-01', '2026-11-06');
    insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${R1}', 'previo', '2026-11-06');`);
  eq((await leer()).req_avisos_filas, 1, 'lectura: req_avisos_filas cuenta las filas reales (1)');
  await d.exec(`delete from public.requerimientos where id = '${R1}'`);
  eq((await leer()).req_avisos_filas, 0, 'lectura: req_avisos_filas vuelve a 0 (el aviso se va con su requerimiento)');
  eq([despues.requerimientos, despues.auditoria, despues.eslabones_rotos], [antes.requerimientos, antes.auditoria, antes.eslabones_rotos],
    'como producción: el 66 no cambia requerimientos ni la auditoría');
  // Reversa (apagado) deshacer_66.sql: sin pg_cron y con una tarea simulada; no borra nada y se puede repetir
  const DESHACER = leerConsulta('deshacer_66.sql');
  eq(/\bdrop\b|\btruncate\b/i.test(DESHACER.replace(/--.*$/gm, '')), false, 'deshacer_66 no trae palabras que el conector rechaza');
  await d.exec(`update public.config set avisos_req_activo = true, avisos_req_copia_ci = 'enlace.ci@cali.gov.co' where id = 1`);
  let rd = await d.exec(DESHACER);
  eq(rd[rd.length - 1].rows[0], { aviso_apagado: true, tarea_apagada: true }, 'deshacer_66 sin pg_cron: aviso apagado');
  await d.exec(`create schema cron;
    create table cron.job (jobid bigint primary key, jobname text, active boolean);
    -- La tarea ajena va primero (jobid menor e insertada antes): así una búsqueda que no filtre por nombre la apagaría
    insert into cron.job values (6, 'respaldo-semanal', true), (7, 'avisos-requerimientos', true);
    create function cron.alter_job(job_id bigint, schedule text default null, command text default null, database text default null,
      username text default null, active boolean default null) returns void language sql as
      $$ update cron.job set active = coalesce(alter_job.active, cron.job.active) where jobid = job_id $$;`);
  eq((await leer()).estado, 'con el 66', 'antes de deshacer con tarea: sigue «con el 66»');
  rd = await d.exec(DESHACER);
  eq(rd[rd.length - 1].rows[0], { aviso_apagado: true, tarea_apagada: true }, 'deshacer_66: aviso y tarea apagados');
  eq((await d.query(`select jobname, active from cron.job order by jobid`)).rows,
    [{ jobname: 'respaldo-semanal', active: true }, { jobname: 'avisos-requerimientos', active: false }], 'deshacer_66 solo apaga su tarea');
  const trasDeshacer = await leer();
  eq([trasDeshacer.estado, trasDeshacer.copia_ci, trasDeshacer.avisos_activo], ['con el 66', 'enlace.ci@cali.gov.co', 'false'],
    'deshacer_66 conserva tabla, columnas y correo');
  rd = await d.exec(DESHACER);
  eq(rd[rd.length - 1].rows[0], { aviso_apagado: true, tarea_apagada: true }, 'deshacer_66 se puede repetir');
  // Un respaldo_lote desconocido: la lectura lo dice
  await d.exec(`create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
    returns text language sql stable as $$ select null::text $$`);
  eq((await leer()).estado, 'A MEDIAS', 'lectura: respaldo_lote cambiado a mano → A MEDIAS');
  await d.close();
}

console.log(`OK: ${n} verificaciones del script 66 (aviso de vencimiento de requerimientos)`);
