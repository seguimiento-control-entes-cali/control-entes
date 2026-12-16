/* Script 54 (QA-2 y QA-5: permisos mínimos de anon y de las cuentas, search_path en las funciones de disparador) en un
   PostgreSQL real (PGlite), sin Supabase y con datos inventados. La base se instala con los permisos por defecto que da
   Supabase (todo para anon, authenticated y service_role), para reproducir el estado real.
     antes : el instalador SIN el 54: se REPRODUCE el hallazgo (una cuenta vacía una tabla sin dejar rastro en la auditoría);
     con54 : con el 54: no puede, y lo que la app sí hace sigue igual.
   CE_PROBAR_COMO=antes corre las expectativas de con54 sobre la base SIN el 54: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 54 (permisos mínimos)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);

const ADMIN = '00000000-0000-4000-8000-000000005401';
const ENLACE = '00000000-0000-4000-8000-000000005402';
const CI = '00000000-0000-4000-8000-000000005403';
const SCRIPT = leerScript('54_permisos_minimos.sql');
const DESHACER = leerConsulta('deshacer_54.sql');
const LECTURA = leerConsulta('lectura_previa_54.sql');
for (const [nombre, texto] of [['54', SCRIPT], ['deshacer_54', DESHACER], ['lectura_previa_54', LECTURA]]) {
  eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
}

// Permisos por defecto de un proyecto de Supabase (leídos en producción el 16-dic-2026, pg_default_acl)
const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

async function baseSin54() {
  const d = await abrirPglite('script 54');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['54']));
  const dep = (await d.query('select min(id) as id from public.dependencias')).rows[0].id;
  for (const [uid, rol, depId] of [[ADMIN, 'admin', null], [ENLACE, 'enlace', dep], [CI, 'control_interno', null]]) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [uid, rol, depId]);
  }
  return { d, dep };
}

/* Ejecuta una orden como una cuenta, como anon o como el SQL Editor. Devuelve { filas } o { error }. */
async function como(d, quien, sql, confirmar = false) {
  await d.exec('begin');
  try {
    if (quien === 'anon') await d.exec('set local role anon');
    else if (quien !== 'sql') {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [quien]);
      await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
      await d.exec('set local role authenticated');
    }
    const r = await d.query(sql);
    await d.exec(confirmar ? 'commit' : 'rollback');
    return { filas: r.rows };
  } catch (e) {
    await d.exec('rollback');
    return { error: e.message };
  }
}
const negado = r => /permission denied/.test(r.error ?? '');
const uno = async (d, sql) => (await d.query(sql)).rows[0].x;

const PERMISOS_DATOS = `select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) as x
  from pg_class c, lateral aclexplode(c.relacl) a
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v') and a.grantee = 'authenticated'::regrole
   and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')`;
const PERMISOS_SERVICIO = `select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) as x
  from pg_class c, lateral aclexplode(c.relacl) a
 where c.relnamespace = 'public'::regnamespace and a.grantee = 'service_role'::regrole`;
const CODIGO = `select md5(string_agg(oid::regprocedure::text || md5(prosrc), ',' order by oid::regprocedure::text)) as x
  from pg_proc where pronamespace = 'public'::regnamespace`;
const POLITICAS = `select md5(string_agg(tablename || policyname || coalesce(qual, '') || coalesce(with_check, ''), ',' order by tablename, policyname)) as x
  from pg_policies where schemaname = 'public'`;
const todoVerdadero = (v, msg) => ok(Object.values(v).length > 0 && Object.values(v).every(x => x === true), `${msg}: ${JSON.stringify(v)}`);

/* Lo que debe pasar con el 54 puesto */
async function expectativas(d, dep) {
  // Sin sesión: nada sobre tablas, vistas ni secuencias; la consulta diaria sigue
  for (const t of ['config', 'dependencias', 'entes', 'profiles', 'requerimientos', 'v_cumplimiento_organismo', 'v_requerimientos', 'audit_log']) {
    ok(negado(await como(d, 'anon', `select * from public.${t} limit 1`)), `anon no lee ${t}`);
  }
  ok(negado(await como(d, 'anon', `select setval('public.audit_log_id_seq', 1)`)), 'anon no mueve secuencias');
  eq((await como(d, 'anon', 'select public.hoy_colombia() is not null as x')).filas?.[0].x, true, 'anon sigue ejecutando hoy_colombia (consulta diaria)');

  // Con sesión, ni siquiera el Super administrador: nadie vacía tablas ni mueve secuencias
  const tablas = (await d.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`)).rows;
  ok(tablas.length >= 28, 'se revisan todas las tablas');
  for (const { relname } of tablas) {
    ok(negado(await como(d, ADMIN, `truncate public.${relname} cascade`)), `el Super administrador no vacía ${relname}`);
  }
  ok(negado(await como(d, ADMIN, `select setval('public.audit_log_id_seq', 1)`)), 'con sesión no se mueve la secuencia de la auditoría');
  ok(negado(await como(d, ENLACE, 'create trigger t54 before insert on public.entes for each row execute function public.pm_touch()')), 'con sesión no se crean disparadores');
  ok(negado(await como(d, ENLACE, 'select public.pm_touch()')), 'con sesión no se llama a una función de disparador');

  // Lo que la app hace sigue igual (los disparadores corren aunque la cuenta no tenga EXECUTE)
  eq((await como(d, ENLACE, 'select count(*)::int as x from public.dependencias')).filas?.[0].x > 0, true, 'la dependencia lee los catálogos');
  eq((await como(d, ADMIN, 'update public.config set dias_rojo = 7 where id = 1 returning dias_rojo as x')).filas, [{ x: 7 }], 'el Super administrador cambia la configuración');
  eq((await como(d, ADMIN, `insert into public.entes (nombre) values ('Ente ficticio 54') returning id is not null as x`)).filas, [{ x: true }], 'se crea un ente (columna id automática, sin UPDATE en la secuencia)');
  eq((await como(d, ENLACE, `insert into public.accesos (evento) values ('ingreso') returning id is not null as x`)).error?.includes('permission denied') ?? false, false, 'registrar un acceso no choca con permisos');

  // Planes: las guardas (ahora con search_path fijo) siguen aplicando las reglas
  const plan = await uno(d, `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio 54', '2026-01-15', 'formulacion') returning id as x`);
  const hall = await uno(d, `insert into public.pm_hallazgos (plan_id, numero, descripcion, dependencia_id) values ('${plan}', '1', 'ficticio', ${dep}) returning id as x`);
  const acc = await uno(d, `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
    values ('${plan}', '${hall}', ${dep}, 'ficticia', '2026-02-01', '2026-12-31') returning id as x`);
  eq((await como(d, ENLACE, `update public.pm_acciones set accion = 'mejor' where id = '${acc}' returning accion as x`)).filas, [{ x: 'mejor' }], 'la dependencia formula su acción');
  eq((await como(d, ENLACE, `update public.pm_hallazgos set causa_raiz = 'causa' where id = '${hall}' returning causa_raiz as x`)).filas, [{ x: 'causa' }], 'la dependencia escribe su causa');
  ok(/Control Interno/.test((await como(d, ENLACE, `update public.pm_acciones set obs_ci = 'x' where id = '${acc}'`)).error ?? ''), 'la guarda del 40 sigue: la dependencia no escribe la observación');
  eq((await como(d, CI, `update public.pm_acciones set obs_ci = 'revisar', obs_ci_estado = 'pendiente' where id = '${acc}' returning obs_ci as x`)).filas, [{ x: 'revisar' }], 'Control Interno observa');
  ok(/(no se puede|inmutable|no permitid|bloquead|auditor)/i.test((await como(d, 'sql', 'delete from public.audit_log')).error ?? ''), 'la auditoría sigue sin poderse borrar');

  // Lo que se cree después nace con permisos mínimos
  await d.exec('create table public.nueva_54 (id bigint generated always as identity primary key)');
  eq(await uno(d, `select string_agg(a.grantee::regrole::text || ':' || a.privilege_type, ',' order by a.grantee::regrole::text, a.privilege_type) as x
    from pg_class c, lateral aclexplode(c.relacl) a where c.oid = 'public.nueva_54'::regclass and a.grantee in ('anon'::regrole, 'authenticated'::regrole)`),
  'authenticated:DELETE,authenticated:INSERT,authenticated:SELECT,authenticated:UPDATE', 'una tabla nueva nace sin permisos de anon ni de vaciado');
  await d.exec('drop table public.nueva_54');
}

if (process.env.CE_PROBAR_COMO === 'antes') {
  const { d, dep } = await baseSin54();
  await expectativas(d, dep);
} else {
  const { d, dep } = await baseSin54();

  // 1. Hallazgo reproducido: una cuenta de dependencia vacía una tabla y la auditoría no se entera
  const filas = await uno(d, 'select count(*)::int as x from public.audit_log');
  const r = await como(d, ENLACE, 'truncate public.tema_manual');
  eq(r.error, undefined, 'SIN el 54 una cuenta de dependencia puede vaciar una tabla');
  eq(await uno(d, 'select count(*)::int as x from public.audit_log'), filas, 'y no queda rastro en la auditoría');
  eq((await como(d, 'anon', 'select * from public.config')).filas, [], 'SIN el 54 anon tiene permiso en config (la RLS no le muestra filas)');
  await d.exec(LECTURA);

  // 2. Aplicar: verificación, y nada más cambia
  const antes = { datos: await uno(d, PERMISOS_DATOS), servicio: await uno(d, PERMISOS_SERVICIO), codigo: await uno(d, CODIGO), politicas: await uno(d, POLITICAS) };
  const foto = async () => ({ datos: await uno(d, PERMISOS_DATOS), servicio: await uno(d, PERMISOS_SERVICIO), codigo: await uno(d, CODIGO), politicas: await uno(d, POLITICAS) });
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'verificación del 54');
  eq(await foto(), antes, 'SELECT, INSERT, UPDATE y DELETE de las cuentas, service_role, código y políticas quedan iguales');
  const previa = await d.exec(LECTURA);
  eq(previa[0].rows, [], 'lectura previa después del 54: no queda ningún permiso por quitar');
  await expectativas(d, dep);

  // 3. Repetir, reversa y volver a aplicar
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'repetir el 54');
  eq(await foto(), antes, 'repetirlo no cambia nada más');
  todoVerdadero(await ejecutarYVerificar(d, DESHACER), 'verificación de la reversa');
  eq((await como(d, ENLACE, 'truncate public.tema_manual')).error, undefined, 'la reversa devuelve el estado anterior');
  eq(await foto(), antes, 'la reversa no altera los permisos de datos');
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'volver a aplicar el 54 tras la reversa');

  // 4. Protección: si una función no es la esperada, se detiene sin cambiar nada
  await d.exec(DESHACER);
  await d.exec('alter function public.pm_touch() security definer');
  let error = '';
  try {
    await d.exec(SCRIPT);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback').catch(() => {});
  ok(/pm_touch no está como se esperaba/.test(error), `el 54 se detiene ante una función inesperada: ${error}`);
  eq(await uno(d, `select has_table_privilege('authenticated', 'public.requerimientos', 'truncate') as x`), true, 'y no cambió nada');
  await d.close();

  // 5. El instalador completo (con el 54 dentro) deja lo mismo en un proyecto nuevo
  const i = await abrirPglite('script 54');
  await i.exec(DEFECTO_SUPABASE);
  await i.exec(leerScript('00_instalar_todo.sql'));
  eq((await i.exec(LECTURA))[0].rows, [], 'instalación nueva: ningún permiso sobrante');
  await i.close();
}

console.log(`OK script 54 (permisos mínimos): ${n} verificaciones`);
