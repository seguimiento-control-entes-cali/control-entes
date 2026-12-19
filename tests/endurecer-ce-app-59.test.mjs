/* Script 59 (pg_net solo para el sistema; riesgo de ce_app, L-59) en un PostgreSQL real (PGlite), sin Supabase y con datos
   inventados. PGlite no trae pg_net: se simula su forma (esquema net de supabase_admin, cola, respuestas, http_get/http_post/
   http_delete/worker_restart/wake, todo para PUBLIC como en VALIDACION_SCRIPT_37.md §4 y §9, y además ejecución dada por
   escrito a anon y authenticated, el peor caso) y una tarea de pg_cron como la del 21 (usuario postgres).
   En PGlite postgres es superusuario (en Supabase no): para probar que «conservan» de verdad se usa supabase_functions_admin,
   que no lo es, y para probar el caso de Supabase (postgres no es dueño) un rol «ejecutor» sin superusuario.
     · como producción (sin 24 ni 37): ce_app no existe; el 59 y DESPUÉS el 37: ce_app nace sin alcance.
     · como control-entes-prueba (00 completo, con 37): ce_app ya existe y lo alcanzaba; después del 59, no.
   CE_PROBAR_COMO=antes corre las expectativas SIN el 59: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 59 (pg_net solo para el sistema)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);

const ANTES = process.env.CE_PROBAR_COMO === 'antes';
const TEXTO_59 = leerScript('59_endurecer_ce_app_salidas.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_59;
const LECTURA = leerConsulta('lectura_previa_59.sql');
const DESHACER = leerConsulta('deshacer_59.sql');
const S37 = leerScript('37_rol_aplicacion.sql');
const I37 = S37.indexOf("select\n  exists (select 1 from pg_roles where rolname = 'ce_app')");
const VERIF37 = S37.slice(I37, S37.indexOf(';\n', I37)); // la verificación del 37 (16 columnas)
const con37 = async d => {
  await d.exec(S37);
  return (await d.query(VERIF37)).rows[0];
};
const RESUMEN = LECTURA.split('-- Consulta 2: detalle')[0]; // la primera consulta (el resumen)
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_59, LECTURA, DESHACER })) {
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);
}

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

// Forma de pg_net en Supabase (simulada). Las funciones escriben en la cola, como las reales; ninguna es security definer.
const PG_NET = `
  create role supabase_admin nologin;
  create role supabase_functions_admin nologin;
  create schema net authorization supabase_admin;
  set role supabase_admin;
  create table net.http_request_queue (id bigserial primary key, method text not null, url text not null, headers jsonb,
    body bytea, timeout_milliseconds int not null);
  create unlogged table net._http_response (id bigint, status_code int, content text, headers jsonb,
    created timestamptz not null default now());
  create function net.http_get(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $f$ insert into net.http_request_queue (method, url, headers, timeout_milliseconds)
      values ('GET', url, headers, timeout_milliseconds) returning id $f$;
  create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}',
    headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds int default 5000)
    returns bigint language sql as $f$ insert into net.http_request_queue (method, url, headers, body, timeout_milliseconds)
      values ('POST', url, headers, convert_to(body::text, 'UTF8'), timeout_milliseconds) returning id $f$;
  create function net.http_delete(url text, params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
    returns bigint language sql as $f$ insert into net.http_request_queue (method, url, headers, timeout_milliseconds)
      values ('DELETE', url, headers, timeout_milliseconds) returning id $f$;
  create function net.worker_restart() returns boolean language sql as $f$ select true $f$;
  create function net.wake() returns void language plpgsql as $f$ begin end $f$;
  grant usage on schema net to public;
  grant all on all tables in schema net to public;
  grant all on all sequences in schema net to public;
  grant execute on function net.http_get(text, jsonb, jsonb, integer), net.http_post(text, jsonb, jsonb, jsonb, integer)
    to supabase_functions_admin, anon, authenticated, service_role;
  grant execute on function net.http_delete(text, jsonb, jsonb, integer) to authenticated with grant option;
  reset role;
  create schema cron;
  create table cron.job (jobid serial primary key, jobname text, schedule text, command text, username text, active boolean default true);
  insert into cron.job (jobname, schedule, command, username) values ('respaldo-semanal', '0 4 * * *',
    $c$ select net.http_post(url := 'https://ficticio.test/functions/v1/respaldo', headers := jsonb_build_object('x-cron-clave', 'ficticia')) $c$,
    'postgres');`;

async function base({ completa = false } = {}) {
  const d = await abrirPglite('script 59');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(completa ? leerScript('00_instalar_todo.sql') : instaladorSin(['24', '37']));
  await d.exec(PG_NET);
  return d;
}

/* Ejecuta una orden como un rol. 'backend' = ce_app sin cambiar de rol; 'backend-cuenta' = ce_app tras set role authenticated. */
async function como(d, quien, sql) {
  await d.exec('begin');
  try {
    if (quien === 'backend') await d.exec('set session authorization ce_app');
    else if (quien === 'backend-cuenta') await d.exec('set session authorization ce_app; set role authenticated');
    else if (quien !== 'sql') await d.exec(`set role ${quien}`);
    const r = await d.query(sql);
    return { filas: r.rows };
  } catch (e) {
    return { error: e.message };
  } finally {
    await d.exec('rollback');
    await d.exec('reset role; set session authorization postgres');
  }
}
const negado = r => /permission denied/.test(r.error ?? '');
const POST = `select net.http_post('https://afuera.test/x', '{"dato": 1}'::jsonb) as id`;
const COLA = `insert into net.http_request_queue (method, url, timeout_milliseconds) values ('GET', 'https://afuera.test/y', 1000) returning id`;
const LEER = 'select * from net.http_request_queue';

async function falla(d, sql) {
  try {
    await d.exec(sql);
    return '';
  } catch (e) {
    await d.exec('rollback').catch(() => {});
    return e.message;
  }
}
async function verificar(d, sql) {
  const r = await d.exec(sql);
  return r[r.length - 1].rows[0];
}
const todoVerdadero = (v, msg) => ok(Object.values(v).length > 0 && Object.values(v).every(x => x === true), `${msg}: ${JSON.stringify(v)}`);

// Permisos de todos los objetos de net (con los de antes expandidos si nunca se cambiaron), cada permiso por separado
// (quién lo dio, a quién, cuál y con opción de conceder) y en orden: el orden interno de la lista no cambia nada
const ACL_NET = `select string_agg(o || ' ' || a::text, ' | ' order by o, a::text) as x from (
    select 'esquema' as o, coalesce(nspacl, acldefault('n', nspowner)) as acl from pg_namespace where nspname = 'net'
    union all select p.oid::regprocedure::text, coalesce(proacl, acldefault('f', proowner))
      from pg_proc p where pronamespace = 'net'::regnamespace and proname <> 'nueva_salida'
    union all select c.oid::regclass::text, coalesce(relacl, acldefault(case when relkind = 'S' then 's' else 'r' end::"char", relowner))
      from pg_class c where relnamespace = 'net'::regnamespace and relkind in ('r', 'S')) t, unnest(t.acl) a`;
// Lo efectivo de cada rol (con PUBLIC y lo heredado), que es lo que de verdad importa
const EFECTIVO = `select string_agg(x, ' | ' order by x) as x from (
    select r || ' ' || p.oid::regprocedure::text || ' ' || has_function_privilege(r, p.oid, 'EXECUTE') as x
      from pg_proc p, unnest(array['anon', 'authenticated', 'service_role', 'supabase_functions_admin']) r where pronamespace = 'net'::regnamespace and proname <> 'nueva_salida'
    union all select r || ' ' || c.relname || ' ' || has_table_privilege(r, c.oid, 'SELECT, INSERT, UPDATE, DELETE')
      from pg_class c, unnest(array['anon', 'authenticated', 'service_role', 'supabase_functions_admin']) r
     where relnamespace = 'net'::regnamespace and relkind = 'r'
    union all select r || ' esquema ' || has_schema_privilege(r, 'net', 'USAGE')
      from unnest(array['anon', 'authenticated', 'service_role', 'supabase_functions_admin']) r) t`;
const uno = async (d, sql) => (await d.query(sql)).rows[0].x;
const eventos = async (d, origen) => Number((await d.query(`select count(*)::int as x from public.eventos_sistema where origen = $1`, [origen])).rows[0].x);

/* Lo que debe pasar con el 59 puesto */
async function expectativas(d, { ceApp }) {
  for (const quien of ['anon', 'authenticated', ...(ceApp ? ['backend', 'backend-cuenta'] : [])]) {
    ok(negado(await como(d, quien, POST)), `${quien} no llama a net.http_post`);
    ok(negado(await como(d, quien, `select net.http_get('https://afuera.test/z') as id`)), `${quien} no llama a net.http_get`);
    ok(negado(await como(d, quien, COLA)), `${quien} no escribe en la cola de pg_net`);
    ok(negado(await como(d, quien, LEER)), `${quien} no lee la cola (cabecera x-cron-clave)`);
    ok(negado(await como(d, quien, 'select * from net._http_response')), `${quien} no lee las respuestas`);
    ok(negado(await como(d, quien, 'select net.worker_restart() as x')), `${quien} no reinicia el proceso de pg_net`);
  }
  // Los que conservan siguen pudiendo (supabase_functions_admin no es superusuario: prueba de verdad)
  const r = await como(d, 'supabase_functions_admin', POST);
  ok(Number.isInteger(Number(r.filas?.[0]?.id)) && !r.error, `supabase_functions_admin sigue encolando llamadas: ${JSON.stringify(r)}`);
  ok(!(await como(d, 'service_role', COLA)).error, 'service_role sigue escribiendo en la cola');
  ok(!(await como(d, 'supabase_functions_admin', LEER)).error, 'supabase_functions_admin sigue leyendo la cola');
  // Una función nueva de una versión futura de pg_net (que nace para PUBLIC) tampoco queda al alcance: falta USAGE del esquema
  await d.exec(`set role supabase_admin; create function net.nueva_salida() returns int language sql as $f$ select 1 $f$; reset role`);
  ok(negado(await como(d, 'authenticated', 'select net.nueva_salida() as x')), 'una función nueva de net no queda para las cuentas');
  ok(!(await como(d, 'supabase_functions_admin', 'select net.nueva_salida() as x')).error, 'pero sí para quien conserva el esquema');
  await d.exec(`set role supabase_admin; revoke all on function net.nueva_salida() from public; reset role`);
}

// 1. Como producción: sin ce_app. Se reproduce el riesgo, el 59 lo cierra y el 37 crea ce_app ya sin alcance.
{
  const d = await base();
  // Se reproduce (antes del 59): las cuentas encolan llamadas hacia afuera
  ok(!(await como(d, 'authenticated', POST)).error, 'antes del 59: authenticated encola llamadas (se reproduce el hallazgo)');
  ok(!(await como(d, 'anon', COLA)).error, 'antes del 59: anon escribe en la cola');

  const lect = (await d.query(RESUMEN)).rows[0];
  eq(lect.conclusion, 'se puede ejecutar', `lectura previa: ${JSON.stringify(lect)}`);
  ok(Number(lect.con_permiso_ajeno) > 0 && Number(lect.no_se_pueden_quitar) === 0, 'lectura previa: hay qué quitar y se puede');
  eq(lect.ce_app_existe, false, 'en producción ce_app no existe');
  ok(/respaldo-semanal \(postgres, activa\)/.test(lect.tareas_con_net), `lectura previa: la tarea de copia ${lect.tareas_con_net}`);
  const detalle = (await d.exec(LECTURA)).at(-1);
  ok(detalle.rows.length >= 9, 'lectura previa: detalle de esquema, 5 funciones, 2 tablas y la secuencia');

  const aclAntes = await uno(d, ACL_NET);
  const efectivoAntes = await uno(d, EFECTIVO);
  const v = await verificar(d, SCRIPT);
  if (!ANTES) todoVerdadero(v, 'verificación del 59');
  await expectativas(d, { ceApp: false });
  eq(await eventos(d, 'script-59'), 1, 'queda un evento script-59 con los permisos de antes');

  // Repetir: no cambia nada ni escribe otro evento
  const aclDespues = await uno(d, ACL_NET);
  todoVerdadero(await verificar(d, SCRIPT), 'verificación del 59 repetido');
  eq(await uno(d, ACL_NET), aclDespues, 'repetir el 59 no cambia ningún permiso');
  eq(await eventos(d, 'script-59'), 1, 'repetir el 59 no escribe otro evento');
  const lect2 = (await d.query(RESUMEN)).rows[0];
  eq(lect2.conclusion, 'nada que hacer', 'lectura previa después: nada que hacer');

  // El 37 después del 59: ce_app nace sin alcance y el 37 sigue pasando su verificación
  todoVerdadero(await con37(d), 'verificación del 37 después del 59');
  todoVerdadero(await verificar(d, SCRIPT), 'verificación del 59 con ce_app ya creado');
  for (const quien of ['backend', 'backend-cuenta']) {
    ok(negado(await como(d, quien, POST)), `ce_app creado después (${quien}) no llama a net.http_post`);
    ok(negado(await como(d, quien, LEER)), `ce_app creado después (${quien}) no lee la cola`);
  }

  // Reversa: permisos exactamente como antes (también con ce_app ya creado, que no tenía nada propio)
  todoVerdadero(await verificar(d, DESHACER), 'verificación de la reversa');
  eq(await uno(d, ACL_NET), aclAntes, 'la reversa deja los permisos de net exactamente como antes');
  eq(await uno(d, EFECTIVO), efectivoAntes, 'y lo efectivo de cada rol también');
  eq(await eventos(d, 'script-59-reversa'), 1, 'queda un evento de la reversa');
  await verificar(d, DESHACER);
  eq(await uno(d, ACL_NET), aclAntes, 'repetir la reversa no cambia nada');
  eq(await eventos(d, 'script-59-reversa'), 1, 'repetir la reversa no escribe otro evento');
  // Y se puede volver a aplicar
  todoVerdadero(await verificar(d, SCRIPT), 'verificación del 59 aplicado de nuevo tras la reversa');
  eq(await uno(d, ACL_NET), aclDespues, 'aplicado de nuevo queda igual que la primera vez');
  await d.close();
}

// 2. Como control-entes-prueba: ce_app ya existe (37 en el 00) y alcanzaba net (lectura (8) del 7-dic)
{
  const d = await base({ completa: true });
  ok(!(await como(d, 'backend', POST)).error, 'antes del 59: ce_app sin cambiar de rol encola llamadas (se reproduce el hallazgo)');
  ok(!(await como(d, 'backend-cuenta', LEER)).error, 'antes del 59: ce_app como authenticated lee la cola');
  const lect = (await d.query(RESUMEN)).rows[0];
  ok(lect.ce_app_existe === true && Number(lect.ce_app_alcanza) > 0, `lectura previa: ce_app alcanza net ${JSON.stringify(lect)}`);
  const v = await verificar(d, SCRIPT);
  if (!ANTES) todoVerdadero(v, 'verificación del 59 con ce_app');
  await expectativas(d, { ceApp: true });
  todoVerdadero((await d.query(VERIF37)).rows[0], 'el 37 sigue pasando su verificación después del 59');
  await d.close();
}

// 3. Como Supabase si postgres no es dueño: quien ejecuta no es superusuario ni miembro de supabase_admin → se detiene sin cambiar
if (!ANTES) {
  const d = await base();
  await d.exec('create role ejecutor nologin');
  const acl = await uno(d, ACL_NET);
  await d.exec('set session authorization ejecutor');
  const msg = await falla(d, SCRIPT);
  await d.exec('set session authorization postgres');
  ok(/no puede quitar los permisos de: .*net\.http_post.*dueño supabase_admin.*No se cambió nada/.test(msg), `se detiene con la lista: ${msg}`);
  eq(await uno(d, ACL_NET), acl, 'y no cambió ningún permiso');
  eq(await eventos(d, 'script-59'), 0, 'ni escribió evento');
  const l2 = await d.exec(`set session authorization ejecutor; ${RESUMEN}; set session authorization postgres;`);
  ok(/^se detendría: ejecutor no puede quitar/.test(l2[1].rows[0].conclusion), `la lectura previa lo anticipa: ${l2[1].rows[0].conclusion}`);
  await d.close();
}

// 4. Quien ejecuta no es superusuario pero es miembro del dueño (como postgres si Supabase se lo diera): funciona
if (!ANTES) {
  const d = await base();
  await d.exec(`create role ejecutor nologin bypassrls; grant supabase_admin to ejecutor;
    grant usage on schema public, cron to ejecutor; grant select on cron.job to ejecutor;
    grant select, insert on public.eventos_sistema to ejecutor`);
  await d.exec('set session authorization ejecutor');
  const v = await verificar(d, SCRIPT);
  await d.exec('set session authorization postgres');
  todoVerdadero(v, 'verificación del 59 ejecutado por un miembro del dueño');
  await expectativas(d, { ceApp: false });
  await d.close();
}

// 5. La columna de tareas programadas detecta una tarea cuyo usuario perdería net.http_post
if (!ANTES) {
  const d = await base();
  await d.exec(`create role tarea_ajena nologin; insert into cron.job (jobname, schedule, command, username)
    values ('ajena', '0 5 * * *', 'select net.http_post(''https://ficticio.test'')', 'tarea_ajena')`);
  const v = await verificar(d, SCRIPT);
  eq(v.tareas_programadas_intactas, false, 'una tarea de un rol que solo tenía net por PUBLIC queda marcada');
  eq(v.public_sin_salida && v.cuentas_sin_salida && v.ce_app_sin_salida && v.postgres_conserva_net, true, 'lo demás en true');
  await d.close();
}

// 6. Sin pg_net (proyecto recién creado): no hace nada, todo en true y sin evento
if (!ANTES) {
  const d = await abrirPglite('script 59');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '37']));
  todoVerdadero(await verificar(d, SCRIPT), 'sin pg_net la verificación sale en true');
  eq(await eventos(d, 'script-59'), 0, 'sin pg_net no escribe evento');
  eq((await d.query(RESUMEN)).rows[0].conclusion, 'nada que hacer', 'lectura previa sin pg_net');
  todoVerdadero(await verificar(d, DESHACER), 'la reversa sin evento no hace nada');
  await d.close();
}

// 7. La verificación del 59 detecta el riesgo: corrida SOLA sobre una base sin el 59 (como control-entes-prueba), sus columnas
// de alcance salen en false; y si postgres pierde el esquema net, postgres_conserva_net sale en false
if (!ANTES) {
  const VERIF59 = TEXTO_59.slice(TEXTO_59.indexOf('\nwith obj as (', TEXTO_59.indexOf('\ncommit;')));
  const d = await base({ completa: true });
  const v = (await d.query(VERIF59)).rows[0];
  eq([v.public_sin_salida, v.cuentas_sin_salida, v.ce_app_sin_salida], [false, false, false], `sin el 59 la verificación lo marca: ${JSON.stringify(v)}`);
  await verificar(d, SCRIPT);
  ok((await d.query(VERIF59)).rows[0].postgres_conserva_net, 'con el 59 postgres conserva net');
  // En PGlite postgres es superusuario (siempre puede): para probar que la columna mira el permiso de verdad, una copia
  // de la verificación pregunta por anon, que ya no tiene net
  const comoAnon = VERIF59.replaceAll("rolname = 'postgres'", "rolname = 'anon'").replaceAll("has_table_privilege('postgres'", "has_table_privilege('anon'");
  eq((await d.query(comoAnon)).rows[0].postgres_conserva_net, false, 'la columna de conservar sale en false para un rol sin net');
  await d.close();
}

console.log(`OK script 59 (pg_net solo para el sistema): ${n} verificaciones`);
