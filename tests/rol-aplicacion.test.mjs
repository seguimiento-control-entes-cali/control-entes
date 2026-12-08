/* Script 37 (rol ce_app del backend; paso B-20) en un PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   La misma batería corre contra PostgreSQL 17 portátil desde backend/tests/integracion/test_rol_aplicacion.py.
   Comprueba: el rol existe sin privilegios (sin BYPASSRLS, sin herencia, solo miembro de authenticated); es idempotente;
   sin cambiar de rol no lee tablas ni ejecuta cargar_historico, sembrar_desde_historico, pm_importar, pm_revisar_avance,
   pm_eliminar_plan (ni cerrar_requerimiento ni pm_enviar_formulacion); solo puede cambiarse a authenticated; y la LISTA de
   funciones que ejecuta por el permiso por defecto de PUBLIC (observación V-03): ninguna se salta su control sin usuario,
   salvo org_oficial (hallazgo documentado: solo devuelve un nombre).
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, leerScript } from './ayuda-pglite.mjs';

const db = await abrirPglite('script 37 (rol ce_app)');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const S37 = leerScript('37_rol_aplicacion.sql');
await db.exec(leerScript('00_instalar_todo.sql')); // ya trae el 37

// ---- La consulta de verificación del propio script: 16 columnas, todas en true
const i = S37.indexOf("select\n  exists (select 1 from pg_roles where rolname = 'ce_app')");
const VERIFICACION = S37.slice(i, S37.indexOf(';\n', i));
const verificar = async () => (await db.query(VERIFICACION)).rows[0];
{
  const v = await verificar();
  eq(Object.keys(v).length, 16, 'la verificación tiene 16 columnas');
  for (const [k, val] of Object.entries(v)) ok(val === true, `verificación del 37: ${k}`);
}

// ---- Ajustes persistentes de rol (alter role ... set): ce_app no puede traerlos; authenticated solo tiempos máximos
{
  for (const [rol, ajuste, columna, esperado] of [
    ['ce_app', "search_path = pg_temp, public", 'ce_app_sin_ajustes_propios', false],
    ['authenticated', "search_path = pg_temp, public", 'authenticated_sin_ajustes_peligrosos', false],
    ['authenticated', "role = 'postgres'", 'authenticated_sin_ajustes_peligrosos', false],
    ['authenticated', "statement_timeout = '8s'", 'authenticated_sin_ajustes_peligrosos', true], // lo que Supabase puede traer
    ['authenticated', "\"Statement_Timeout\" = '8s'", 'authenticated_sin_ajustes_peligrosos', true], // ronda 4: mayúsculas
    ['authenticated', "\"PM.interno\" = '1'", 'authenticated_sin_ajustes_peligrosos', false],
    ['authenticated', "\"Search_Path\" = 'pg_temp, public'", 'authenticated_sin_ajustes_peligrosos', false],
    ['authenticated', "req.interno = '1'", 'authenticated_sin_ajustes_peligrosos', false],
    ['ce_app', "req.interno = '1'", 'ce_app_sin_ajustes_propios', false],
  ]) {
    await db.exec(`alter role ${rol} set ${ajuste}`);
    eq((await verificar())[columna], esperado, `${rol} con «${ajuste}»: ${columna}`);
    await db.exec(`alter role ${rol} reset all`);
    ok(Object.values(await verificar()).every(v => v === true), `tras limpiar ${rol}, todo vuelve a true`);
  }
}

// ---- Ronda 3: ajustes para TODOS los roles (setrole = 0), creación en otros esquemas y permisos fuera de public
{
  const COL_TODOS = 'sin_ajustes_peligrosos_para_todos_los_roles';
  for (const [ajuste, esperado] of [
    ["search_path = pg_temp, public", false], ["role = 'postgres'", false], ["request.jwt.claim.sub = 'x'", false],
    ["pm.interno = '1'", false], ["statement_timeout = '8s'", true], ["app.settings.algo = 'x'", true],
    // Ronda 4: los nombres de ajustes no distinguen mayúsculas; pg_db_role_setting guarda el texto tal cual se escribió
    ["\"PM.interno\" = '1'", false], ["\"Pm.Interno\" = '1'", false], ["\"REQUEST.jwt.claim.sub\" = 'x'", false],
    ["\"Request.JWT.claims\" = '{}'", false], ["\"Search_Path\" = 'pg_temp, public'", false], ["\"ROLE\" = 'postgres'", false],
    ["\"Statement_Timeout\" = '8s'", true],
    // Ronda 5 (O-6): zona horaria y formato de fechas
    ["timezone = 'America/Bogota'", false], ["timezone = 'UTC'", false], ["datestyle = 'SQL, DMY'", false],
    ["\"TimeZone\" = 'UTC'", false], ["\"DATESTYLE\" = 'ISO, MDY'", false], ["intervalstyle = 'sql_standard'", true],
    // 7-dic-2026 (DISENO_BACKEND «Pendiente req.%»): la marca req.interno del script 39 (39:208) tampoco puede quedar fija
    ["req.interno = '1'", false], ["\"REQ.Interno\" = '1'", false], ["\"Req.cualquier\" = 'x'", false],
    ["requisito.algo = 'x'", true], // no empieza por «req.»: no es la marca
  ]) {
    await db.exec(`alter role all set ${ajuste}`);
    eq((await verificar())[COL_TODOS], esperado, `alter role all set ${ajuste}: ${COL_TODOS}`);
    await db.exec('alter role all reset all');
    ok(Object.values(await verificar()).every(v => v === true), 'tras limpiar «all», todo vuelve a true');
  }
  await db.exec('create schema extra_ajeno');
  eq((await verificar()).sin_crear_en_otros_esquemas, true, 'un esquema nuevo (sin permisos a PUBLIC) no preocupa');
  await db.exec('grant create on schema extra_ajeno to public');
  eq((await verificar()).sin_crear_en_otros_esquemas, false, 'create concedido a PUBLIC en otro esquema se detecta');
  await db.exec('revoke create on schema extra_ajeno from public');
  const j = S37.indexOf('select n.nspname::text as esquema');
  const INFO = S37.slice(j, S37.indexOf(';\n', j));
  eq((await db.query(INFO)).rows, [], 'ce_app no tiene permisos sobre tablas de otros esquemas');
  await db.exec('create table extra_ajeno.t (a int); grant select on extra_ajeno.t to public');
  eq((await db.query(INFO)).rows, [{ esquema: 'extra_ajeno', objeto: 't', tipo: 'r' }], 'la consulta de información lista lo que ce_app puede leer');
  await db.exec('drop schema extra_ajeno cascade');
  ok(Object.values(await verificar()).every(v => v === true), 'tras limpiar, todo vuelve a true');
}

// ---- Script 45 (7-dic-2026): ninguna security definer ejecutable por ce_app sin cambiar de rol; si una vuelve a PUBLIC,
// la columna funciones_ejecutables_conocidas sale false (antes del ajuste aceptaba seis por nombre)
for (const f of ['public.current_rol()', 'public.org_oficial(text)', 'public.verificar_cadena_auditoria()']) {
  await db.exec(`grant execute on function ${f} to public`);
  eq((await verificar()).funciones_ejecutables_conocidas, false, `${f} ejecutable por PUBLIC se detecta`);
  await db.exec(`revoke execute on function ${f} from public`);
  ok(Object.values(await verificar()).every(v => v === true), `tras quitarle ${f} a PUBLIC, todo vuelve a true`);
}

// ---- Validación del 7-dic-2026: SET ROLE sigue la cadena. ce_app solo llega a authenticated; nadie (salvo superusuarios)
// llega a ce_app.
for (const [preparar, deshacer, msg] of [
  ['create role zz_extra nologin; grant zz_extra to authenticated', 'drop role zz_extra', 'authenticated miembro de otro rol'],
  ['create role zz_extra nologin; grant ce_app to zz_extra', 'drop role zz_extra', 'otro rol puede cambiarse a ce_app'],
]) {
  await db.exec(preparar);
  eq((await verificar()).solo_llega_a_authenticated, false, `se detecta: ${msg}`);
  await db.exec(deshacer);
  ok(Object.values(await verificar()).every(v => v === true), `tras limpiar (${msg}), todo vuelve a true`);
}
{
  await db.exec('create role zz_extra nologin; grant ce_app to zz_extra with admin true, set false, inherit false');
  eq((await verificar()).solo_llega_a_authenticated, true, 'ADMIN sin SET ni herencia (lo que deja CREATE ROLE en PostgreSQL 16+) se acepta');
  await db.exec('drop role zz_extra');
}
{
  // Heredar de ce_app sin SET no permite cambiarse a authenticated (SET ROLE exige SET en toda la cadena) y ce_app no
  // tiene permisos propios que heredar: se acepta.
  await db.exec('create role zz_extra nologin; grant ce_app to zz_extra with set false, inherit true');
  eq((await db.query("select pg_has_role('zz_extra', 'authenticated', 'SET') as s")).rows[0].s, false, 'herencia sin SET no llega a authenticated');
  eq((await verificar()).solo_llega_a_authenticated, true, 'herencia sin SET se acepta');
  await db.exec('drop role zz_extra');
}

// ---- El conector de Supabase rechaza toda orden que contenga la palabra «drop» (CLAUDE.md, regla 6 de Supabase)
for (const nombre of ['37_rol_aplicacion.sql', 'consultas/deshacer_37.sql', 'consultas/lectura_previa_37.sql'])
  ok(!/drop/i.test(leerScript(nombre)), `${nombre} no contiene la palabra «drop» (ni en los comentarios)`);

// ---- Paso 0: sin ADMIN OPTION sobre authenticated el script se detiene ANTES de cambiar nada
{
  await db.exec('create role ce_prueba_sin_admin nologin createrole');
  await db.exec('revoke authenticated from ce_app');
  let error = '';
  try { await db.exec('set role ce_prueba_sin_admin;\n' + S37); } catch (e) { error = e.message; }
  await db.exec('rollback'); await db.exec('reset role');
  ok(/no tiene ADMIN OPTION sobre authenticated/.test(error), `sin ADMIN OPTION se detiene con mensaje claro: ${error}`);
  eq((await db.query("select count(*)::int as n from pg_auth_members where member = 'ce_app'::regrole")).rows[0].n, 0,
     'no se cambió nada (sigue sin la pertenencia)');
  await db.exec(S37);
  await db.exec('drop role ce_prueba_sin_admin');
  ok(Object.values(await verificar()).every(v => v === true), 'tras volver a ejecutarlo como administrador, todo en true');
}

// ---- Lectura previa (solo lectura) y reversa (deshacer_37.sql): ce_app queda inerte y el 37 lo devuelve a su estado
{
  const LECTURA = leerScript('consultas/lectura_previa_37.sql');
  const antes = (await db.query("select count(*)::int as n from pg_auth_members")).rows[0].n;
  await db.exec(LECTURA);
  eq((await db.query("select count(*)::int as n from pg_auth_members")).rows[0].n, antes, 'la lectura previa no cambia nada');
  const r6 = (await db.query(LECTURA.slice(LECTURA.indexOf('-- (6)'), LECTURA.indexOf('-- (7)')))).rows;
  eq(r6, [], 'lectura previa (6): ninguna security definer ejecutable por PUBLIC (script 45)');
  const r4 = (await db.query(LECTURA.slice(LECTURA.indexOf('-- (4)'), LECTURA.indexOf('-- (5)')))).rows;
  eq(r4.map(x => [x.miembro_de, x.admin_option, x.inherit_option, x.set_option]), [['authenticated', false, false, true]],
     'lectura previa (4): solo authenticated, sin admin, sin herencia, con set');
  const DESHACER = leerScript('consultas/deshacer_37.sql');
  await db.exec(DESHACER); await db.exec(DESHACER); // se puede repetir
  const iv = DESHACER.indexOf('-- Verificación');
  const vd = (await db.query(DESHACER.slice(iv, DESHACER.indexOf(';', iv)))).rows[0];
  for (const [k, val] of Object.entries(vd)) ok(val === true, `reversa: ${k}`);
  ok(!(await db.query("select pg_has_role('ce_app', 'authenticated', 'member') as m")).rows[0].m, 'tras la reversa no puede cambiarse a authenticated');
  await db.exec(S37);
  ok(Object.values(await verificar()).every(v => v === true), 'tras la reversa, el 37 lo deja como antes (todo en true)');
}

// ---- Idempotente: se puede ejecutar de nuevo (el instalador ya lo ejecutó una vez)
await db.exec(S37); await db.exec(S37);
for (const [k, val] of Object.entries(await verificar())) ok(val === true, `tras repetirlo: ${k}`);

// ---- Atributos y pertenencias
{
  const r = (await db.query(`select rolcanlogin, rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolreplication, rolinherit
                               from pg_roles where rolname = 'ce_app'`)).rows[0];
  eq(r, { rolcanlogin: true, rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false,
          rolreplication: false, rolinherit: false }, 'atributos de ce_app');
  const m = (await db.query(`select g.rolname from pg_auth_members m join pg_roles g on g.oid = m.roleid
                               join pg_roles u on u.oid = m.member where u.rolname = 'ce_app'`)).rows.map(x => x.rolname);
  eq(m, ['authenticated'], 'solo es miembro de authenticated');
  ok(!/\bpassword\b/i.test(S37.split('\n').filter(l => !l.trim().startsWith('--')).join('\n')), 'el script no trae contraseña');
}

// ---- Como ce_app SIN cambiar de rol (set role en una transacción que se deshace)
async function comoApp(sql, params = []) {
  await db.exec('begin');
  try { await db.exec('set local role ce_app'); const r = await db.query(sql, params); return { filas: r.rows }; }
  catch (e) { return { error: e.message }; }
  finally { await db.exec('rollback'); }
}
{
  const tablas = (await db.query(`select format('%I.%I', n.nspname, c.relname) as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
                                    where n.nspname in ('public', 'auth', 'storage') and c.relkind in ('r', 'p', 'v', 'm', 'f')`)).rows;
  ok(tablas.length >= 27, 'hay tablas que probar');
  for (const { t } of tablas) {
    const r = await comoApp(`select count(*) from ${t}`);
    ok(r.error && /permission denied|permiso denegado/i.test(r.error), `ce_app no lee ${t}: ${r.error}`);
  }
  for (const s of ['insert into public.config default values', 'update public.config set dias_rojo = 1', 'delete from public.audit_log',
                   'create table public.intruso (x int)', 'create schema intruso']) {
    const r = await comoApp(s);
    ok(r.error && /permission denied|permiso denegado/i.test(r.error), `ce_app no puede: ${s}`);
  }
}

// ---- Funciones privilegiadas: sin permiso de ejecución para ce_app
const PRIVILEGIADAS = ['cargar_historico', 'sembrar_desde_historico', 'pm_importar', 'pm_revisar_avance', 'pm_eliminar_plan',
                       'cerrar_requerimiento', 'pm_enviar_formulacion'];
{
  const f = (await db.query(`select p.proname, p.oid::regprocedure::text as firma,
      'select * from ' || p.oid::regproc::text || '(' || coalesce((select string_agg('null::' || format_type(a, null), ', ')
        from unnest(string_to_array(p.proargtypes::text, ' ')::oid[]) a where p.proargtypes::text <> ''), '') || ')' as llamada,
      has_function_privilege('ce_app', p.oid, 'execute') as puede
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname = any($1::text[])`, [PRIVILEGIADAS])).rows;
  eq([...new Set(f.map(x => x.proname))].sort(), [...PRIVILEGIADAS].sort(), 'existen las siete funciones');
  for (const x of f) {
    ok(x.puede === false, `ce_app no tiene EXECUTE sobre ${x.firma}`);
    const r = await comoApp(x.llamada);
    ok(r.error && /permission denied|permiso denegado/i.test(r.error), `ce_app no ejecuta ${x.firma}: ${r.error}`);
  }
}

// ---- Cambio de rol: solo a authenticated
{
  await db.exec('begin'); await db.exec('set local role ce_app'); await db.exec('set local role authenticated');
  eq((await db.query('select current_user as u')).rows[0].u, 'authenticated', 'ce_app se cambia a authenticated');
  await db.exec('rollback');
  // (En PGlite la sesión es de superusuario y SET ROLE se decide por el usuario de la sesión; que ce_app no pueda llegar a
  // otros roles con un inicio de sesión real se prueba en backend/tests/integracion/test_rol_aplicacion.py.)
  for (const rol of ['anon', 'service_role', 'postgres']) {
    ok(!(await db.query("select pg_has_role('ce_app', $1, 'member') as m", [rol])).rows[0].m, `ce_app no es miembro de ${rol}`);
  }
}

// ---- V-03: lista de funciones ejecutables por ce_app (permiso por defecto de PUBLIC) y qué hacen sin usuario
{
  const fs = (await db.query(`select p.proname, p.prosecdef, p.prorettype = 'trigger'::regtype as disparador
      from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and has_function_privilege('ce_app', p.oid, 'execute')`)).rows;
  // Desde el script 45 PUBLIC ya no ejecuta ninguna función security definer (solo authenticated las que necesita): ce_app,
  // que no hereda permisos de authenticated, no ejecuta ninguna sin cambiar de rol. Cierra el hallazgo V-03 de org_oficial.
  eq([...new Set(fs.filter(x => x.prosecdef && !x.disparador).map(x => x.proname))].sort(), [],
    'security definer ejecutables (revisar V-03 si cambia)');
  eq([...new Set(fs.filter(x => !x.prosecdef && !x.disparador).map(x => x.proname))].sort(),
    ['audit_hash', 'org_key', 'pm_interno', 'pm_misma_operacion', 'pm_resolucion_de'], 'funciones sin security definer ejecutables');

  const nombre = (await db.query('select nombre from public.dependencias order by id limit 1')).rows[0].nombre;
  for (const [sql, params, f] of [
    ['select public.current_rol() as r', [], 'current_rol'],
    ['select public.current_dep() as r', [], 'current_dep'],
    ['select public.current_dep_name() as r', [], 'current_dep_name'],
    ['select * from public.verificar_cadena_auditoria()', [], 'verificar_cadena_auditoria'],
    ['select public.escalar_requerimiento(gen_random_uuid())', [], 'escalar_requerimiento'],
    ['select public.org_oficial($1) as r', [nombre], 'org_oficial']
  ])
    ok(new RegExp(`permission denied for function ${f}`).test((await comoApp(sql, params)).error ?? ''), `${f}: ce_app sin cambiar de rol no la ejecuta (script 45)`);
}

console.log(`OK: ${n} verificaciones del script 37 (rol ce_app)`);
