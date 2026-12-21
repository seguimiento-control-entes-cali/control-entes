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

async function baseSin54(sin = []) {
  const d = await abrirPglite('script 54');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin([...sin, '54', '55', '60']));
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
    else if (quien === 'servicio') await d.exec('set local role service_role');
    else if (quien === 'backend') await d.exec('set session authorization ce_app; set role authenticated');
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
  } finally {
    if (quien === 'backend') await d.exec('set session authorization postgres'); // en PGlite, rollback no la devuelve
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
// Todos los permisos de anon, authenticated, service_role y PUBLIC sobre tablas, vistas, columnas y secuencias de public, los
// permisos por defecto, y quién puede ejecutar cada función (permiso efectivo) con su configuración
const PERMISOS_TODOS = `
  select c.relname || ' ' || a.grantee || ' ' || a.privilege_type as x from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace
  union all select c.relname || '.' || t.attname || ' ' || a.grantee || ' ' || a.privilege_type
    from pg_class c join pg_attribute t on t.attrelid = c.oid, lateral aclexplode(t.attacl) a where c.relnamespace = 'public'::regnamespace
  union all select 'defecto ' || d.defaclobjtype::text || ' ' || a.grantee || ' ' || a.privilege_type from pg_default_acl d, lateral aclexplode(d.defaclacl) a
  union all select p.oid::regprocedure::text || ' ' || r || ' ' || has_function_privilege(r, p.oid, 'execute') || ' ' || coalesce(p.proconfig::text, '-')
    from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) r where p.pronamespace = 'public'::regnamespace
  order by 1`;
const permisosTodos = async d => (await d.query(PERMISOS_TODOS)).rows.map(r => r.x);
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
  ok(tablas.length >= 27, 'se revisan todas las tablas');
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

  // Cada tabla y vista que una cuenta podía consultar se sigue pudiendo consultar (todas tienen SELECT para authenticated)
  for (const { relname } of (await d.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'v') order by 1`)).rows) {
    eq((await como(d, ADMIN, `select count(*) from public.${relname}`)).error, undefined, `con sesión se consulta ${relname}`);
  }
  // Secuencias: las columnas con nextval (bigserial) y las de identidad siguen dando número con solo USAGE
  eq((await como(d, ADMIN, `select nextval('public.entes_id_seq') is not null as x`)).filas, [{ x: true }], 'con sesión se conserva USAGE de las secuencias');
  // El permiso por columna del registro de descargas no se toca
  eq(await uno(d, `select has_column_privilege('authenticated', 'public.descargas', 'ruta', 'insert') as x`), true, 'descargas conserva INSERT por columna');

  // service_role (las funciones del servidor): escribe, numera y ejecuta como antes
  eq((await como(d, 'servicio', `insert into public.eventos_sistema (origen, nivel, mensaje) values ('prueba', 'info', 'ficticio') returning id is not null as x`)).filas, [{ x: true }], 'service_role registra eventos');
  eq((await como(d, 'servicio', 'update public.config set respaldo_ultimo = now() where id = 1 returning true as x')).filas, [{ x: true }], 'service_role anota el último respaldo');
  eq(await uno(d, `select count(*)::int as x from pg_proc where pronamespace = 'public'::regnamespace and prorettype = 'trigger'::regtype
    and not has_function_privilege('service_role', oid, 'execute')`), 0, 'service_role conserva la ejecución de las funciones de disparador');

  // El rol del backend (ce_app, si el 37 está puesto) actúa como authenticated: lee, pero no vacía
  if (await uno(d, `select exists (select 1 from pg_roles where rolname = 'ce_app') as x`)) {
    eq((await como(d, 'backend', 'select count(*) from public.entes')).error, undefined, 'ce_app como authenticated consulta');
    ok(negado(await como(d, 'backend', 'truncate public.tema_manual')), 'ce_app como authenticated no vacía tablas');
  }

  // Lo que se cree después nace con permisos mínimos
  await d.exec('create table public.nueva_54 (id bigint generated always as identity primary key)');
  eq(await uno(d, `select string_agg(a.grantee::regrole::text || ':' || a.privilege_type, ',' order by a.grantee::regrole::text, a.privilege_type) as x
    from pg_class c, lateral aclexplode(c.relacl) a where c.oid = 'public.nueva_54'::regclass and a.grantee in ('anon'::regrole, 'authenticated'::regrole)`),
  'authenticated:DELETE,authenticated:INSERT,authenticated:SELECT,authenticated:UPDATE', 'una tabla nueva nace sin permisos de anon ni de vaciado');
  eq(await uno(d, `select string_agg(a.grantee::regrole::text || ':' || a.privilege_type, ',' order by a.grantee::regrole::text, a.privilege_type) as x
    from pg_class c, lateral aclexplode(c.relacl) a where c.oid = 'public.nueva_54_id_seq'::regclass and a.grantee in ('anon'::regrole, 'authenticated'::regrole)`),
  'authenticated:SELECT,authenticated:USAGE', 'una secuencia nueva nace sin permisos de anon ni de mover el número');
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
  const todosAntes = await permisosTodos(d);
  const antes = { datos: await uno(d, PERMISOS_DATOS), servicio: await uno(d, PERMISOS_SERVICIO), codigo: await uno(d, CODIGO), politicas: await uno(d, POLITICAS) };
  const foto = async () => ({ datos: await uno(d, PERMISOS_DATOS), servicio: await uno(d, PERMISOS_SERVICIO), codigo: await uno(d, CODIGO), politicas: await uno(d, POLITICAS) });
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'verificación del 54');
  eq(await foto(), antes, 'SELECT, INSERT, UPDATE y DELETE de las cuentas, service_role, código y políticas quedan iguales');
  const previa = await d.exec(LECTURA);
  eq(previa[0].rows, [], 'lectura previa después del 54: no queda ningún permiso por quitar');
  const once = ['audit_block_changes', 'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard', 'pm_calificacion_guard', 'pm_hallazgos_rol_guard',
    'pm_planes_rol_guard', 'pm_planes_suscribir_guard', 'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard'];
  eq(previa[2].rows.filter(x => once.includes(x.proname)).map(x => String(x.proconfig)), once.map(() => 'search_path=public'), 'las 11 funciones quedan con search_path = public');
  await expectativas(d, dep);

  // 3. Repetir, reversa y volver a aplicar
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'repetir el 54');
  eq(await foto(), antes, 'repetirlo no cambia nada más');
  todoVerdadero(await ejecutarYVerificar(d, DESHACER), 'verificación de la reversa');
  eq((await como(d, ENLACE, 'truncate public.tema_manual')).error, undefined, 'la reversa devuelve el estado anterior');
  eq(await foto(), antes, 'la reversa no altera los permisos de datos');
  eq(await permisosTodos(d), todosAntes, 'la reversa devuelve TODOS los permisos como estaban antes del 54');
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'volver a aplicar el 54 tras la reversa');

  // Repetir después un script anterior que reemplaza una de las 11 funciones le quita el search_path; el 54 lo repone
  await d.exec(leerScript('13_planes_mejoramiento.sql'));
  eq((await d.exec(LECTURA))[2].rows.filter(x => x.proconfig === null).map(x => x.proname), ['pm_acciones_guard', 'pm_borrado_guard', 'pm_touch'], 'repetir el 13 quita el search_path de 3 funciones');
  todoVerdadero(await ejecutarYVerificar(d, SCRIPT), 'el 54 se repite y las deja bien');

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

  // Protección: si otro rol dio un permiso, postgres no lo puede quitar con REVOKE: se detiene y deshace todo
  await d.exec(`alter function public.pm_touch() security invoker; create role ajeno_54 nologin;
    grant usage on schema public to ajeno_54; grant select on public.config to ajeno_54 with grant option;
    set role ajeno_54; grant select on public.config to anon; reset role;`);
  eq((await d.exec(LECTURA))[3].rows.map(x => [x.relname, x.lo_dio, x.a_quien]), [['config', 'ajeno_54', 'anon']], 'la lectura previa (4) lo muestra');
  error = '';
  try {
    await d.exec(SCRIPT);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback').catch(() => {});
  ok(/Quedaron permisos sin quitar en: config \(anon\)/.test(error), `el 54 se detiene si no pudo quitar un permiso: ${error}`);
  eq(await uno(d, `select has_table_privilege('authenticated', 'public.requerimientos', 'truncate') as x`), true, 'y deshizo todo lo demás');
  await d.close();

  // 5. Como producción: sin pm_avisos (24) y sin el rol del backend (37)
  const p = await baseSin54(['24', '37']);
  const prodAntes = await permisosTodos(p.d);
  eq((await p.d.exec(LECTURA))[3].rows, [], 'lectura previa (4): nada ajeno a postgres');
  todoVerdadero(await ejecutarYVerificar(p.d, SCRIPT), 'verificación del 54 en una base como producción');
  await expectativas(p.d, p.dep);
  await p.d.exec(DESHACER);
  eq(await permisosTodos(p.d), prodAntes, 'la reversa devuelve todos los permisos en una base como producción');
  await p.d.close();

  // 6. El instalador completo (con el 54 dentro) deja lo mismo en un proyecto nuevo
  const i = await abrirPglite('script 54');
  await i.exec(DEFECTO_SUPABASE);
  await i.exec(leerScript('00_instalar_todo.sql'));
  eq((await i.exec(LECTURA))[0].rows, [], 'instalación nueva: ningún permiso sobrante');
  await i.close();
}

console.log(`OK script 54 (permisos mínimos): ${n} verificaciones`);
