/* Script 55 en un PostgreSQL real (PGlite), sin Supabase y con datos inventados:
     A · Control Interno o el Super administrador completan la dependencia que le falta a un hallazgo VALIDADO;
     C · las funciones nuevas de postgres nacen sin ejecución para PUBLIC, anon ni authenticated.
   Y las dos consultas de solo lectura que lo acompañan (hallazgos sin dependencia y PDF sueltos).
   Se corre sobre las dos formas de base que hay en Supabase: como producción (sin 24 ni 37) y como control-entes-prueba (con
   los dos), ambas con 43 a 54 y con los permisos por defecto que trae Supabase.
   CE_PROBAR_COMO=antes corre las expectativas del 55 sobre la base SIN el 55: debe FALLAR.
   CE_SIN_VERIFICACION=1 quita la consulta final del script (para comprobar con mutaciones que las pruebas bastan sin ella).
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 55 (dependencia del hallazgo validado y funciones nuevas)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);
const todoVerdadero = (v, msg) => ok(Object.values(v).length > 0 && Object.values(v).every(x => x === true), `${msg}: ${JSON.stringify(v)}`);

const SCRIPT = leerScript('55_dependencia_validado_y_funciones.sql');
const DESHACER = leerConsulta('deshacer_55.sql');
const LECTURA = leerConsulta('lectura_previa_55.sql');
const SIN_DEP = leerConsulta('hallazgos_sin_dependencia.sql');
const SUELTOS = leerConsulta('pdf_sueltos.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT, DESHACER, LECTURA, SIN_DEP, SUELTOS })) {
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);
}
// Para ejecutar un script dentro de una transacción que se deshace
const sinTransaccion = sql => sql.replace(/^(begin|commit);\s*$/gim, '');

const U = {
  admin: ['00000000-0000-4000-8000-000000005501', 'admin', null],
  ci: ['00000000-0000-4000-8000-000000005502', 'control_interno', null],
  alcalde: ['00000000-0000-4000-8000-000000005503', 'alcalde', null],
  secA: ['00000000-0000-4000-8000-000000005504', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-000000005505', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-000000005506', 'secretario', 'B'],
  secC: ['00000000-0000-4000-8000-000000005507', 'secretario', 'C']
};
const correo = uid => `${uid.slice(-4)}.ficticio@ficticio.test`;
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const PLAN = id(1), OTRO = id(2), CERRADO = id(3), REQ = id(90);
// V1 validado con acciones de A; V2 con acciones de A y de B; V3 sin acciones; V4 con una acción sin dependencia; V5 validado
// que YA tiene dependencia; E enviado; BO borrador; DE devuelto; VC validado en un plan cerrado
const V1 = id(11), V2 = id(12), V3 = id(13), V4 = id(14), V5 = id(15), E = id(16), BO = id(17), DE = id(18), VC = id(19);

const M = {
  dep: 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto',
  solo: 'El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado',
  acciones: 'La dependencia del hallazgo validado debe ser una de las que tienen acciones en él',
  plan: 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto',
  texto: 'El hallazgo ya fue enviado a Control Interno o validado: no se puede modificar'
};

// Permisos por defecto de un proyecto de Supabase (pg_default_acl leído el 16-dic-2026)
const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

async function base(sin) {
  const d = await abrirPglite('script 55');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin([...sin, '55']));
  const deps = (await d.query('select id from public.dependencias order by id limit 3')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id, C: deps[2].id };
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, correo(uid)]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [uid, rol, dep ? d.DEP[dep] : null]);
  }
  const { A, B } = d.DEP;
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA 55', '2026-01-15', 'en_ejecucion'),
      ('${OTRO}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA 55 otro', '2026-01-15', 'en_ejecucion'),
      ('${CERRADO}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA 55 cerrado', '2026-01-15', 'cerrado');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, dependencia_texto, formulacion_estado) values
      ('${V1}', '${PLAN}', '1', 'ficticio', null, 'Texto del informe', 'validado'),
      ('${V2}', '${PLAN}', '2', 'ficticio', null, '', 'validado'),
      ('${V3}', '${PLAN}', '3', 'ficticio', null, '', 'validado'),
      ('${V4}', '${PLAN}', '4', 'ficticio', null, '', 'validado'),
      ('${V5}', '${PLAN}', '5', 'ficticio', ${A}, '', 'validado'),
      ('${E}', '${PLAN}', '6', 'ficticio', null, '', 'enviado'),
      ('${BO}', '${OTRO}', '7', 'ficticio', null, '', 'validado'),
      ('${DE}', '${OTRO}', '8', 'ficticio', null, '', 'devuelto'),
      ('${VC}', '${CERRADO}', '9', 'ficticio', null, '', 'validado');
    update public.pm_hallazgos set formulacion_estado = 'borrador' where id = '${BO}';
    insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
      select '${PLAN}', h::uuid, dep, 'ficticia', '2026-02-01', '2026-12-31'
        from (values ('${V1}', ${A}), ('${V1}', ${A}), ('${V2}', ${A}), ('${V2}', ${B}), ('${V4}', null), ('${V5}', ${A})) x(h, dep);
    select set_config('pm.interno', '', false);`);
  eq(
    (await d.query(`select string_agg(formulacion_estado, ',' order by numero) as x from public.pm_hallazgos`)).rows[0].x,
    'validado,validado,validado,validado,validado,enviado,borrador,devuelto,validado',
    'los hallazgos quedan en el estado que la prueba necesita'
  );
  return d;
}

/* Una orden como una cuenta (o como el SQL Editor, 'sql'); se deshace salvo que se pida guardar. Devuelve el mensaje de error,
   el valor «v» o cuántas filas cambió. */
async function como(d, quien, sql, guardar = false) {
  await d.exec('begin');
  try {
    if (quien !== 'sql') {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien === 'adminSinMfa' ? 'admin' : quien][0]]);
      await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: quien === 'admin' ? 'aal2' : 'aal1' })]);
      await d.exec('set local role authenticated');
    }
    const r = await d.query(sql);
    await d.exec(guardar ? 'commit' : 'rollback');
    if (!r.rows.length) return 0;
    return 'v' in r.rows[0] ? r.rows[0].v : r.rows.length;
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
}
const poner = (h, set) => `update public.pm_hallazgos set ${set} where id = '${h}' returning 1`;
const uno = async (d, sql) => (await d.query(sql)).rows[0].v;
async function falla(d, sql) {
  try {
    await d.exec(sql);
    return 'NO FALLÓ';
  } catch (e) {
    return e.message;
  } finally {
    await d.exec('rollback').catch(() => {});
  }
}

/* ---- A · con55 = false: lo de hoy (script 50) ---- */
async function parteA(d, con55) {
  const { A, B, C } = d.DEP;
  const si = v => (con55 ? v : M.dep); // lo que el 55 permite o explica, hoy da el mensaje del 50
  for (const quien of ['ci', 'admin']) {
    eq(await como(d, quien, poner(V1, `dependencia_id = ${A}`)), si(1), `${quien} completa la dependencia con la de sus acciones`);
    eq(await como(d, quien, poner(V1, `dependencia_id = ${B}`)), si(M.acciones), `${quien} no pone una dependencia sin acciones en el hallazgo`);
    eq(await como(d, quien, poner(V2, `dependencia_id = ${B}`)), si(1), `${quien} elige cualquiera de las que tienen acciones`);
    eq(await como(d, quien, poner(V2, `dependencia_id = ${C}`)), si(M.acciones), `${quien} no elige una tercera`);
    eq(await como(d, quien, poner(V3, `dependencia_id = ${C}`)), si(1), `${quien} elige cualquiera si el hallazgo no tiene acciones`);
    eq(await como(d, quien, poner(V4, `dependencia_id = ${A}`)), si(M.acciones), `${quien}: con acciones sin dependencia, primero se arregla la acción`);
    eq(await como(d, quien, poner(VC, `dependencia_id = ${A}`)), si(1), `${quien} la completa también en un plan cerrado`);
    // en la misma operación, nada más
    for (const otra of [`descripcion = 'otro texto'`, `numero = '1 bis'`, 'cuantia = 5', `dependencia_texto = 'otro'`, 'orden = 99', `connotaciones = '{fiscal}'`]) {
      eq(await como(d, quien, poner(V1, `dependencia_id = ${A}, ${otra}`)), si(M.solo), `${quien}: completar y cambiar ${otra} a la vez se rechaza`);
    }
    // repetir los mismos valores no cuenta como cambio (así guarda el formulario)
    eq(
      await como(d, quien, poner(V1, `dependencia_id = ${A}, descripcion = descripcion, numero = numero, updated_at = now()`)),
      si(1),
      `${quien}: mandar iguales los demás datos no estorba`
    );
    // lo que sigue prohibido, con y sin el 55
    eq(await como(d, quien, poner(V5, `dependencia_id = ${B}`)), M.dep, `${quien} no cambia una dependencia ya puesta en un hallazgo validado`);
    eq(await como(d, quien, poner(V5, 'dependencia_id = null')), M.dep, `${quien} no la quita`);
    eq(await como(d, quien, poner(E, `dependencia_id = ${A}`)), M.dep, `${quien}: enviado, primero se devuelve`);
    eq(await como(d, quien, poner(V1, `plan_id = '${OTRO}', dependencia_id = ${A}`)), M.plan, `${quien} no lo pasa a otro plan de paso`);
    // y lo que ya se podía
    eq(await como(d, quien, poner(V1, `descripcion = 'corregida'`)), 1, `${quien} sigue corrigiendo el texto de un hallazgo validado`);
    for (const h of [BO, DE]) eq(await como(d, quien, poner(h, `dependencia_id = ${C}, descripcion = 'corregida'`)), 1, `${quien} la asigna en borrador o devuelto, como antes`);
  }
  // Ninguna otra columna de la tabla se puede cambiar de paso (recorre todas: si se agrega una, también queda cubierta)
  const columnas = (
    await d.query(`select attname as c, format_type(atttypid, null) as t from pg_attribute where attrelid = 'public.pm_hallazgos'::regclass
      and attnum > 0 and not attisdropped and attname not in ('dependencia_id', 'updated_at') order by attnum`)
  ).rows;
  const otro = { uuid: 'gen_random_uuid()', text: `'otro valor'`, 'text[]': `'{otro}'`, jsonb: `'{"otro": 1}'`, date: `'2001-01-01'`, numeric: '77', integer: '77',
    'timestamp with time zone': `'2001-01-01'` };
  for (const { c, t } of columnas) {
    ok(t in otro, `tipo conocido: ${c} (${t})`);
    const r = await como(d, 'ci', poner(V1, `dependencia_id = ${A}, ${c} = ${otro[t]}`));
    ok(typeof r === 'string' && (c === 'plan_id' || !con55 || r === M.solo || /^El (estado de la formulación|análisis de causa)/.test(r)), `completar y cambiar ${c} de paso se rechaza: ${r}`);
  }
  // «Insertar o actualizar» (upsert de la API) pasa por la misma regla
  const upsert = texto => `insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id) values ('${V1}', '${PLAN}', '1', '${texto}', ${A})
    on conflict (id) do update set numero = excluded.numero, descripcion = excluded.descripcion, dependencia_id = excluded.dependencia_id returning 1`;
  eq(await como(d, 'ci', upsert('ficticio')), si(1), 'upsert que solo completa');
  eq(await como(d, 'ci', upsert('otro texto')), si(M.solo), 'upsert que además cambia el texto');
  eq(await como(d, 'ci', poner(V1, `dependencia_id = ${A}, created_at = now() + interval '1 day'`)), si(M.solo), 'tampoco cambia la fecha de creación');
  eq(await como(d, 'adminSinMfa', poner(V1, `dependencia_id = ${A}`)), 0, 'el Super administrador sin segundo factor no la completa');
  // Nadie más, ni con acciones propias en el hallazgo
  for (const quien of ['secA', 'enlA', 'secB', 'alcalde']) eq(await como(d, quien, poner(V1, `dependencia_id = ${A}`)), 0, `${quien} no la completa (RLS)`);
  // La guarda por sí sola, sin la RLS de por medio
  for (const quien of ['secA', 'enlA', 'alcalde']) {
    await d.exec('begin');
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
    const r = await d.query(poner(V1, `dependencia_id = ${A}`)).then(() => 'PASÓ', e => e.message);
    await d.exec('rollback');
    eq(r, quien === 'alcalde' ? M.dep : M.texto, `la guarda rechaza a ${quien} aunque la política no lo frene`);
  }
  eq(await como(d, 'sql', poner(V5, `dependencia_id = ${B}`)), 1, 'el SQL Editor (sin usuario) pasa, como antes');
}

/* Guardado de verdad: estado, acciones, auditoría y efectos para la dependencia */
async function guardadoA(d) {
  const { A, B } = d.DEP;
  const foto = `select h.formulacion_estado || '|' || h.dependencia_texto || '|' || (select string_agg(a.dependencia_id::text, ',')
    from public.pm_acciones a where a.hallazgo_id = h.id) as v from public.pm_hallazgos h where h.id = '${V1}'`;
  const antes = await uno(d, foto);
  const aud = await uno(d, 'select count(*)::int as v from public.audit_log');
  eq(await como(d, 'ci', poner(V1, `dependencia_id = ${A}`), true), 1, 'se guarda');
  eq(await uno(d, foto), antes, 'no cambian el estado, el texto del informe ni las acciones');
  eq(
    (await d.query(`select tabla, accion, usuario, cambios - 'updated_at' as cambios from public.audit_log order by id desc limit 1`)).rows[0],
    { tabla: 'pm_hallazgos', accion: 'UPDATE', usuario: U.ci[0], cambios: { dependencia_id: { de: null, a: A } } },
    'queda en la auditoría quién la completó'
  );
  eq(await uno(d, 'select count(*)::int as v from public.audit_log'), aud + 1, 'una sola fila de auditoría');
  eq(await como(d, 'ci', poner(V1, `dependencia_id = ${B}`)), M.dep, 'una vez puesta, ya no se cambia');
  ok([0, M.texto].includes(await como(d, 'secA', poner(V1, `causa_raiz = 'x'`))), 'la dependencia sigue sin poder cambiar un hallazgo validado');
  // Lo único que gana una dependencia sin acciones es VER el plan y su hallazgo: no puede cambiar nada
  const intentos = [
    `select 1 from public.pm_planes where id = '${PLAN}'`, `select 1 from public.pm_hallazgos where plan_id = '${PLAN}'`, `select 1 from public.pm_acciones where plan_id = '${PLAN}'`,
    poner(V3, `causa_raiz = 'x'`), poner(V3, 'dependencia_id = null'), `delete from public.pm_hallazgos where id = '${V3}' returning 1`,
    `insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
       values ('${PLAN}', '${V3}', ${d.DEP.C}, 'x', '2026-02-01', '2026-12-31') returning 1`,
    `select public.pm_enviar_formulacion('${V3}') as v`, `update public.pm_planes set observaciones = 'x' where id = '${PLAN}' returning 1`
  ];
  const puede = async () => {
    const r = [];
    for (const sql of intentos) r.push(await como(d, 'secC', sql));
    return r.map(x => (typeof x === 'number' ? x : 'rechazado'));
  };
  eq(await puede(), [0, 0, 0, 0, 0, 0, 'rechazado', 'rechazado', 0], 'antes de completarla no ve ni cambia nada');
  eq(await como(d, 'admin', poner(V3, `dependencia_id = ${d.DEP.C}`), true), 1, 'el Super administrador la completa en un hallazgo sin acciones');
  eq(await puede(), [1, 1, 0, 'rechazado', 'rechazado', 0, 'rechazado', 'rechazado', 0], 'después solo ve el plan y su hallazgo');
  eq(await como(d, 'admin', 'select ok as v from public.verificar_cadena_auditoria()'), true, 'la cadena de auditoría sigue íntegra');
}

/* ---- C ---- */
const nueva = esquema => `create function ${esquema}.nueva_55() returns int language sql as 'select 1'`;
async function permisosNueva(d, esquema = 'public') {
  await d.exec('begin');
  await d.exec(nueva(esquema));
  const r = (
    await d.query(`select has_function_privilege('anon', f, 'execute') as anon, has_function_privilege('authenticated', f, 'execute') as cuentas,
      has_function_privilege('service_role', f, 'execute') as servicio,
      exists (select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.oid = f and a.grantee = 0) as publico
      from (select '${esquema}.nueva_55()'::regprocedure::oid as f) x`)
  ).rows[0];
  await d.exec('rollback');
  return r;
}
const ABIERTA = { anon: true, cuentas: true, servicio: true, publico: true };
const CERRADA = { anon: false, cuentas: false, servicio: true, publico: false };
async function parteC(d, con55) {
  eq(await permisosNueva(d), con55 ? CERRADA : ABIERTA, con55 ? 'una función nueva nace solo para su dueño y service_role' : 'HOY una función nueva nace ejecutable por anon');
  // El caso grave: una security definer a la que se le olvidó el permiso
  await d.exec('begin');
  await d.exec(`create function public.nueva_55() returns bigint language sql security definer set search_path = '' as 'select count(*) from public.requerimientos'`);
  await d.exec('set local role anon');
  const r = await d.query('select public.nueva_55() as v').then(() => 'PASÓ', e => e.message);
  await d.exec('rollback');
  eq(r, con55 ? 'permission denied for function nueva_55' : 'PASÓ', 'anon y una función security definer a la que se le olvidó el permiso');
  await d.exec(`begin; ${nueva('public')}; grant execute on function public.nueva_55() to authenticated; set local role authenticated;`);
  eq((await d.query('select public.nueva_55() as v')).rows[0].v, 1, 'con el permiso expreso, la cuenta la ejecuta');
  await d.exec('rollback');
}

/* ---- Fotos de la base ---- */
const PERMISOS = `select p.oid::regprocedure::text || ' ' || coalesce(p.proacl::text, '-') as x from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`;
const DEFECTOS = `select defaclrole::regrole::text || ' ' || defaclnamespace::regnamespace::text || ' ' || defaclobjtype::text || ' '
  || (select string_agg(a::text, ',' order by a::text) from unnest(defaclacl) a) as x from pg_default_acl order by 1`;
const ESQUEMA = `select 'f ' || p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef || coalesce(p.proconfig::text, '') as x
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all select 'p ' || schemaname || tablename || policyname || md5(coalesce(qual, '') || coalesce(with_check, '')) from pg_policies
  union all select 't ' || tgrelid::regclass || tgname || tgenabled::text || md5(pg_get_triggerdef(oid)) from pg_trigger where not tgisinternal order by 1`;
const lista = async (d, sql) => (await d.query(sql)).rows.map(r => r.x);
const todo = async d => ({ permisos: await lista(d, PERMISOS), defectos: await lista(d, DEFECTOS), esquema: await lista(d, ESQUEMA) });
async function filas(d) {
  const c = {};
  for (const { tablename } of (await d.query(`select tablename from pg_tables where schemaname = 'public' order by 1`)).rows) {
    c[tablename] = await uno(d, `select count(*)::int as v from public."${tablename}"`);
  }
  return c;
}
const GUARDA = 'f pm_hallazgos_integridad_guard()';
async function aplicar(d, msg) {
  if (process.env.CE_SIN_VERIFICACION) await d.exec(SCRIPT.slice(0, SCRIPT.indexOf('\ncommit;') + 8));
  else todoVerdadero(await ejecutarYVerificar(d, SCRIPT), msg);
}

if (process.env.CE_PROBAR_COMO === 'antes') {
  const d = await base(['24', '37']);
  await parteC(d, true);
  await parteA(d, true);
  process.exit(0);
}

for (const [nombre, sin] of [
  ['producción (sin 24 ni 37)', ['24', '37']],
  ['control-entes-prueba (con 24 y 37)', []]
]) {
  const d = await base(sin);
  const completa = !sin.length;
  eq(
    (await d.query(`select to_regclass('public.pm_avisos') is not null as t24, exists (select 1 from pg_roles where rolname = 'ce_app') as t37`)).rows[0],
    { t24: completa, t37: completa },
    `${nombre}: la base es la esperada`
  );
  // 1. Lo de hoy
  await parteA(d, false);
  await parteC(d, false);
  let l = await d.exec(LECTURA);
  eq([l[0].rows[0].guarda, l[0].rows[0].disparador, Number(l[0].rows[0].sin_dependencia_validados)], ['la del 50', 'O', 5], `${nombre}: la lectura previa reconoce la base`);
  eq(l[2].rows.filter(x => x.en !== 'public'), [], 'sin permisos por defecto generales');
  const huellaPermisos = l[1].rows[0].huella_permisos;

  // 2. El 55: cambia solo lo suyo
  const antes = await todo(d);
  const datos = await filas(d);
  await aplicar(d, `${nombre}: verificación del 55`);
  const con55 = await todo(d);
  eq(con55.esquema.filter(x => !antes.esquema.includes(x)).map(x => x.slice(0, GUARDA.length)), [GUARDA], `${nombre}: solo cambia la guarda del hallazgo`);
  eq(con55.esquema.length, antes.esquema.length, 'no hay objetos nuevos');
  eq(con55.permisos, antes.permisos, 'las funciones que ya existían conservan sus permisos');
  eq(await filas(d), datos, 'no cambia ni agrega datos');
  l = await d.exec(LECTURA);
  eq([l[0].rows[0].guarda, l[1].rows[0].huella_permisos], ['la del 55', huellaPermisos], 'lectura después del 55');
  eq(
    l[2].rows.map(x => [x.en, /anon|authenticated|[{,]=X/.test(x.permisos)]).sort(),
    [['(todos los esquemas)', false], ['public', false]],
    'permisos por defecto después del 55'
  );
  const deTablas = xs => xs.filter(x => !/ f /.test(x));
  eq(deTablas(con55.defectos), deTablas(antes.defectos), 'los permisos por defecto de tablas y secuencias (54) no cambian');
  await parteA(d, true);
  await parteC(d, true);
  eq((await permisosNueva(d, 'extensions')).publico, false, 'lo general vale también en otros esquemas');

  // 3. Repetir, reversa exacta, repetir la reversa y volver a aplicar
  await aplicar(d, `${nombre}: repetir el 55`);
  eq(await todo(d), con55, 'repetirlo no cambia nada');
  for (const vez of [1, 2]) {
    todoVerdadero(await ejecutarYVerificar(d, DESHACER), `${nombre}: reversa (vez ${vez})`);
    eq(await todo(d), antes, `${nombre}: la reversa deja todo como antes (vez ${vez})`);
  }
  eq(await filas(d), datos, 'la reversa no cambia datos');
  await parteA(d, false);
  await parteC(d, false);
  await aplicar(d, `${nombre}: el 55 de nuevo tras la reversa`);
  eq(await todo(d), con55, 'queda igual que la primera vez');

  // 4. Repetir encima cada script del 12 al 54 deja los mismos permisos que repetirlo con los permisos por defecto de antes
  const FUERA = ['15', '21', '25', '38', '42', ...(completa ? [] : ['24', '37'])]; // tareas programadas, el 42 (abajo) y los que la base no tiene
  const archivos = fs.readdirSync(path.join(RAIZ, 'supabase')).filter(f => /^(1[2-9]|[2-4]\d|5[0-4])_.+\.sql$/.test(f) && !FUERA.includes(f.slice(0, 2)));
  ok(archivos.length >= 33, `se repiten todos los scripts: ${archivos.length}`);
  const detenidos = [];
  for (const f of archivos) {
    const resultado = [];
    for (const comoAntes of [false, true]) {
      await d.exec('begin');
      if (comoAntes) {
        await d.exec(`alter default privileges for role postgres grant execute on functions to public;
          alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated;`);
      }
      const error = await d.exec(sinTransaccion(leerScript(f))).then(() => '', e => e.message);
      resultado.push(error ? 'se detiene: ' + error : await lista(d, PERMISOS));
      await d.exec('rollback');
    }
    eq(resultado[0], resultado[1], `repetir ${f} después del 55 deja los mismos permisos`);
    if (typeof resultado[0] === 'string') detenidos.push(`${f.slice(0, 2)} (${resultado[0].slice(0, 110)})`);
  }
  if (process.env.CE_LISTAR) console.log(nombre, '· no se repiten encima:\n  ' + detenidos.join('\n  '));
  eq(
    await falla(d, leerScript('50_integridad_planes.sql')),
    'Ya existe public.pm_hallazgos_integridad_guard y no es la de este script. No se cambió nada.',
    'el 50 no se repite encima del 55 y lo dice'
  );
  ok(/pm_hallazgos_integridad_guard no existe o no es la del script 50/.test(await falla(d, leerConsulta('deshacer_50.sql'))), 'la reversa del 50 tampoco: antes va la del 55');
  eq(await todo(d), con55, 'nada de esto cambió la base');

  // 5. El 42 (pendiente de ejecutar en Supabase) crea funciones: quedan con los mismos permisos con el 55 antes o después
  await d.exec(`create schema vault; create table vault.secrets (id uuid primary key default gen_random_uuid(), name text, secret text);
    create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
    insert into vault.secrets (name, secret) values ('ce_clave_celular', repeat('k', 44));`);
  const script42 = sinTransaccion(leerScript('42_cifrado_celular.sql'));
  const con42 = [];
  for (const orden of ['el 55 antes', 'el 55 después']) {
    await d.exec('begin');
    if (orden === 'el 55 después') await d.exec(sinTransaccion(DESHACER));
    await d.exec(script42);
    if (orden === 'el 55 después') await d.exec(sinTransaccion(SCRIPT));
    con42.push((await lista(d, PERMISOS)).map(x => x.replace(/\{(.*)\}/, (_, a) => a.split(',').sort().join(','))));
    ok(con42.at(-1).some(x => x.startsWith('telefono_de(')), `${orden}: el 42 se instala`);
    await d.exec('rollback');
  }
  eq(con42[0], con42[1], `${nombre}: las funciones del 42 quedan con los mismos permisos en los dos órdenes`);
  await d.exec(`begin; ${script42}; commit;`);
  await aplicar(d, `${nombre}: el 55 se repite con el 42 puesto`);
  await parteA(d, true);
  await parteC(d, true);
  await guardadoA(d);
  await d.close();
}

// 6. Consulta de hallazgos sin dependencia
{
  const d = await base(['24', '37']);
  // el hallazgo 3 queda con una acción de A y otra sin dependencia: no hay propuesta
  await d.exec(`insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
    values ('${PLAN}', '${V3}', ${d.DEP.A}, 'ficticia', '2026-02-01', '2026-12-31'), ('${PLAN}', '${V3}', null, 'ficticia', '2026-02-01', '2026-12-31')`);
  const r = (await d.exec(SIN_DEP)).at(-1).rows;
  eq(
    Object.fromEntries(r.map(x => [x.numero, [Number(x.acciones), x.propuesta && x.propuesta === x.dependencias_de_sus_acciones, x.como_se_completa]])),
    {
      1: [2, true, 'se completa con el script 55'],
      2: [2, null, 'se completa con el script 55'],
      3: [2, null, 'se completa con el script 55'],
      4: [1, null, 'primero la dependencia de sus acciones'],
      6: [0, null, 'Control Interno lo devuelve y la asigna'],
      7: [0, null, 'se asigna al editar el hallazgo'],
      8: [0, null, 'se asigna al editar el hallazgo'],
      9: [0, null, 'se completa con el script 55']
    },
    'lista los que faltan, cómo se completa cada uno y propone solo cuando todas las acciones son de la misma dependencia'
  );

  // 7. Protección: con algo distinto de lo esperado, el 55 se detiene sin cambiar nada
  for (const [romper, mensaje, arreglar] of [
    ['alter table public.pm_hallazgos disable trigger trg_pm_hallazgos_z50_integridad', /no está activo/, 'alter table public.pm_hallazgos enable trigger trg_pm_hallazgos_z50_integridad'],
    ['alter function public.pm_hallazgos_integridad_guard() security definer', /no es la del script 50 ni la de este/, 'alter function public.pm_hallazgos_integridad_guard() security invoker'],
    ['alter function public.pm_hallazgos_integridad_guard() set search_path = public', /no es la del script 50 ni la de este/, `alter function public.pm_hallazgos_integridad_guard() set search_path = ''`],
    [`create function public.pm_hallazgos_integridad_guard(int) returns int language sql as 'select 1'`, /Se esperaba una sola función/, 'drop function public.pm_hallazgos_integridad_guard(int)']
  ]) {
    await d.exec(romper);
    const foto = await todo(d);
    const msg = await falla(d, SCRIPT);
    ok(mensaje.test(msg), `se detiene: ${msg}`);
    eq(await todo(d), foto, 'y no cambió nada');
    await d.exec(arreglar);
  }
  // El ensayo del propio script: si una función nueva siguiera naciendo abierta, se deshace todo. Quitar el permiso solo en
  // public no basta, porque PostgreSQL se lo da de fábrica a PUBLIC
  const foto = await todo(d);
  const soloEnPublic = SCRIPT.replace('alter default privileges for role postgres revoke execute on functions from public;', 'alter default privileges for role postgres in schema public revoke execute on functions from public;');
  ok(soloEnPublic !== SCRIPT && /sigue naciendo ejecutable por todos/.test(await falla(d, soloEnPublic)), 'quitarlo solo en public no basta: el ensayo lo detecta');
  const tocaOtra = SCRIPT.replace('-- 4. Comprobación', 'grant execute on function public.org_key(text) to ce55_otro;\n-- 4. Comprobación');
  await d.exec('create role ce55_otro nologin');
  ok(tocaOtra !== SCRIPT && /Cambiaron los permisos de alguna función/.test(await falla(d, tocaOtra)), 'si cambiara el permiso de una función existente, se deshace todo');
  eq(await todo(d), foto, 'y no cambió nada');
  await d.exec(`create or replace function public.pm_hallazgos_integridad_guard() returns trigger language plpgsql set search_path = '' as $f$ begin return new; end $f$`);
  ok(/no es la del script 50 ni la de este/.test(await falla(d, SCRIPT)), 'una versión desconocida detiene el 55');
  ok(/no es la del script 55 ni la del 50/.test(await falla(d, DESHACER)), 'y la reversa');
  eq((await d.exec(LECTURA))[0].rows[0].guarda, 'DESCONOCIDA', 'la lectura previa lo muestra');
  await d.close();
}

// 8. PDF sueltos: la consulta no confunde un archivo suelto con uno registrado, en la papelera o que estuvo registrado
{
  const d = await base(['24', '37']);
  await d.exec(`alter table storage.objects add column created_at timestamptz not null default now() - interval '3 days',
    add column metadata jsonb default '{"size": 2048}'`);
  const objeto = (dep, ruta, quien) => d.query('insert into storage.objects (bucket_id, name, owner) values ($1, $2, $3)', [dep, ruta, U[quien][0]]);
  for (const r of ['2026/cerrado_1.pdf', '2026/suelto_2.pdf', '2026/reciente_3.pdf', '2026/descargado_4.pdf', '2026/cambiado_8.pdf', `pm/${PLAN}/avance_5.pdf`, `pm/${OTRO}/eliminado_6.pdf`]) {
    await objeto('soportes', r, 'secA');
  }
  for (const r of ['vigente', 'papelera', 'plan_firmado_7', 'borrado', 'suelto']) await objeto('archivo', `${PLAN}/${r}.pdf`, 'ci');
  await d.exec(`
    insert into storage.objects (bucket_id, name, owner) values ('respaldos', 'respaldo.json.gz', null), ('plantillas', 'oficio/1.docx', null);
    update storage.objects set created_at = now() - interval '20 hours' where name = '2026/reciente_3.pdf';
    select set_config('pm.interno', '1', false), set_config('req.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, soporte_path)
      values ('${REQ}', '2026EE00005501', 2026, (select min(id) from public.entes), ${d.DEP.A}, 'ficticio', '2026-10-01', '2026-10-22', '2026/cerrado_1.pdf');
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin) values ('${OTRO}', '${BO}', 'ficticia', '2026-02-01', '2026-12-31');
    insert into public.pm_avances (accion_id, plan_id, fecha_corte, cantidad, descripcion, soporte_path)
      select min(a.id::text)::uuid, a.plan_id, '2026-03-01', 1, 'avance ficticio', case a.plan_id when '${PLAN}' then 'pm/${PLAN}/avance_5.pdf' else 'pm/${OTRO}/eliminado_6.pdf' end
        from public.pm_acciones a group by a.plan_id;
    insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256, eliminado_at)
      select '${PLAN}', 'soporte', 'x', '${PLAN}/' || x || '.pdf', repeat('a', 64), case when x = 'papelera' then now() end
        from unnest(array['vigente', 'papelera', 'plan_firmado_7', 'borrado']) x;
    delete from public.pm_avances where plan_id = '${OTRO}'; delete from public.pm_planes where id = '${OTRO}';
    delete from public.archivo_documentos where path = '${PLAN}/borrado.pdf';
    -- una ruta reemplazada cuyo registro inicial no quedó en la auditoría: solo se ve en el «de» del cambio
    alter table public.requerimientos disable trigger user;
    update public.requerimientos set soporte_path = '2026/cambiado_8.pdf' where id = '${REQ}';
    alter table public.requerimientos enable trigger user;
    update public.requerimientos set soporte_path = '2026/cerrado_1.pdf' where id = '${REQ}';
    select set_config('pm.interno', '', false), set_config('req.interno', '', false);
    begin; select set_config('request.jwt.claim.sub', '${U.secA[0]}', true);
    insert into public.descargas (deposito, ruta) values ('soportes', '2026/descargado_4.pdf'); commit;`);
  const r = (await d.exec(SUELTOS)).at(-1).rows;
  eq(
    Object.fromEntries(r.map(x => [x.ruta.split('/').pop(), x.que_es])),
    {
      'borrado.pdf': 'conservar: tuvo registro',
      'suelto.pdf': 'suelto',
      'suelto_2.pdf': 'suelto',
      'reciente_3.pdf': 'reciente: esperar',
      'descargado_4.pdf': 'conservar: lo descargaron',
      'eliminado_6.pdf': 'conservar: tuvo registro',
      'cambiado_8.pdf': 'conservar: tuvo registro'
    },
    'clasifica cada archivo sin registro y no lista los registrados, los de la papelera ni los de otros depósitos'
  );
  eq(r.find(x => /suelto_2/.test(x.ruta)).subido_por, correo(U.secA[0]), 'dice quién lo subió');
  // Si alguna tabla gana otra columna con rutas de archivos, hay que agregarla a la consulta
  eq(
    await uno(d, `select string_agg(table_name || '.' || column_name, ' ' order by table_name, column_name) as v from information_schema.columns
      where table_schema = 'public' and column_name ~ '(^|_)(path|ruta|archivo|url)(_|$)' and table_name not like 'v\\_%'`),
    'archivo_documentos.path descargas.ruta pm_avances.soporte_path requerimientos.soporte_path',
    'columnas con rutas de archivos conocidas'
  );
  await d.close();
}

// 9. Instalación nueva: el 00 completo deja las mismas funciones con los mismos permisos, y cerrado lo que se cree después
{
  const instalar = async (sql, defectos) => {
    const d = await abrirPglite('script 55');
    await d.exec(defectos);
    await d.exec(sql);
    const r = { nueva: await permisosNueva(d), permisos: await lista(d, PERMISOS) };
    await d.close();
    return r;
  };
  const con = await instalar(leerScript('00_instalar_todo.sql'), DEFECTO_SUPABASE);
  const sin = await instalar(instaladorSin(['55']), DEFECTO_SUPABASE);
  eq([con.nueva, sin.nueva], [CERRADA, ABIERTA], 'instalación nueva en Supabase');
  eq(con.permisos, sin.permisos, 'el 00 deja los mismos permisos que sin el 55');
  eq((await instalar(leerScript('00_instalar_todo.sql'), '')).nueva, CERRADA, 'instalación nueva en otro PostgreSQL, sin los permisos por defecto de Supabase');
}

console.log(`OK script 55 (dependencia del hallazgo validado y funciones nuevas): ${n} verificaciones`);
