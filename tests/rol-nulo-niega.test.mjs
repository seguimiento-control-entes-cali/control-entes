/* Script 36 (una sesión SIN rol se niega; hallazgos O6 y O7 del 2-dic-2026) en un PostgreSQL real (PGlite), sin
   Supabase y con datos inventados.
   current_rol() es NULL para una cuenta desactivada y para un Super administrador sin el código de dos pasos (aal1,
   script 27). Con NULL, «v_rol not in (...)» y «v_rol <> 'admin'» no entran al «if» y la función security definer
   seguía: cerrar_requerimiento (script 22) y pm_enviar_formulacion (script 28).
   1. Base de PRODUCCIÓN de hoy (el instalador sin el 36): se REPRODUCE el problema en las dos funciones.
   2. Se comprueba la protección del 36 (una versión desconocida o una función que falta detiene todo sin cambiar nada).
   3. Se aplica el 36 (dos veces: se puede repetir): la verificación sale en true, la sesión sin rol se rechaza, los
      roles válidos responden igual que antes, los permisos y el resto de las funciones y políticas no cambian.
   4. El instalador completo (que ya trae el 36) se comporta igual.
   5. Revisión del texto: el 36 es la versión vigente de cada función cambiando solo la comparación, y ninguna
      definición vigente de los scripts 01 a 36 vuelve a comparar un rol sin protegerse del nulo.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { abrirPglite, instaladorSin, leerScript, RAIZ } from './ayuda-pglite.mjs';

const db = await abrirPglite('script 36 (rol nulo se niega)');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const S36 = leerScript('36_rol_nulo_niega.sql');
const sinBeginCommit = s => s.split('\n').filter(l => !/^(begin|commit);\s*$/i.test(l)).join('\n');
const CERRAR = 'public.cerrar_requerimiento(uuid, text, date, text, text)';
const ENVIAR = 'public.pm_enviar_formulacion(uuid)';

// ---------------------------------------------------------------------------------------------------------------
// Preparación: una base y cuentas/datos inventados (se repite igual en cada base)
// ---------------------------------------------------------------------------------------------------------------
const U = {
  admin: ['00000000-0000-4000-8000-0000000000a1', 'admin', 'A', true],
  alcalde: ['00000000-0000-4000-8000-0000000000a2', 'alcalde', null, true],
  ci: ['00000000-0000-4000-8000-0000000000a3', 'control_interno', null, true],
  secA: ['00000000-0000-4000-8000-0000000000a4', 'secretario', 'A', true],
  enlA: ['00000000-0000-4000-8000-0000000000a5', 'enlace', 'A', true],
  secB: ['00000000-0000-4000-8000-0000000000a6', 'secretario', 'B', true],
  inactSec: ['00000000-0000-4000-8000-0000000000a7', 'secretario', 'A', false], // cuenta desactivada
  inactAdmin: ['00000000-0000-4000-8000-0000000000a8', 'admin', 'A', false],     // administrador desactivado
  secSinDep: ['00000000-0000-4000-8000-0000000000a9', 'secretario', null, true]   // activa, sin dependencia asignada
};
const H_A = '00000000-0000-4000-8000-0000000000c1'; // hallazgo de la dependencia A, listo para enviar
const H_B = '00000000-0000-4000-8000-0000000000c2';
let DEP;

async function preparar(d) {
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  DEP = { A: deps[0].id, B: deps[1].id };
  const ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [id, rol, dep, activo]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [id, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [id, rol, dep ? DEP[dep] : null, activo]);
  }
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('2026EE00000101', 2026, ${ente}, ${DEP.A}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22'),
      ('2026EE00000102', 2026, ${ente}, ${DEP.B}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22');
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('00000000-0000-4000-8000-0000000000b1', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan', '2026-01-15', 'formulacion');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz, formulacion_estado) values
      ('${H_A}', '00000000-0000-4000-8000-0000000000b1', '1', 'PRUEBA · hallazgo de A', ${DEP.A}, 'cinco_porques', 'Falta de lista de chequeo en la supervisión', 'borrador'),
      ('${H_B}', '00000000-0000-4000-8000-0000000000b1', '2', 'PRUEBA · hallazgo de B', ${DEP.B}, 'cinco_porques', 'Falta de lista de chequeo en la supervisión', 'borrador');
    insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
      ('00000000-0000-4000-8000-0000000000b1', '${H_A}', ${DEP.A}, 'PRUEBA · acción de A', '2026-12-01', '2027-06-30'),
      ('00000000-0000-4000-8000-0000000000b1', '${H_B}', ${DEP.B}, 'PRUEBA · acción de B', '2026-12-01', '2027-06-30');
    -- PDF ya «subido» por el secretario de A (script 47: owner = quien cierra; formato <vigencia>/<radicado>_<hora>.pdf)
    insert into storage.objects (bucket_id, name, owner) values ('soportes', '2026/soporte_1765000000000.pdf', '${U.secA[0]}');
    select set_config('pm.interno', '', false);
  `);
}
const reqId = async (d, dep) => (await d.query('select id from public.requerimientos where dependencia_id = $1', [DEP[dep]])).rows[0].id;

/* Actuar como una cuenta: rol authenticated, auth.uid() y nivel de verificación (aal2 = con código de dos pasos).
   `pasos` es una consulta o una lista de [consulta, parámetros]; devuelve la última fila (o el error) y siempre deshace. */
async function como(d, quien, pasos, aal = 'aal2') {
  const lista = typeof pasos === 'string' ? [[pasos, []]] : pasos;
  await d.exec('begin');
  try {
    if (quien === 'anon') await d.exec('set local role anon');
    else {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
      await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal })]);
      await d.exec('set local role authenticated');
    }
    let r;
    for (const [sql, params] of lista) r = await d.query(sql, params || []);
    return { filas: r.rows, cambiadas: r.affectedRows ?? 0 };
  } catch (e) {
    return { error: e.message };
  } finally {
    await d.exec('rollback');
  }
}
// Cerrar y enviar, devolviendo lo que cambió (para compararlo antes y después del 36)
// conPdf: el script 39 (H10) exige el PDF y su huella al cerrar; con el 00 completo se envían (la vigencia de la prueba es 2026)
const cerrar = async (d, quien, dep, aal, conPdf = false) => {
  const id = await reqId(d, dep);
  const pdf = conPdf ? `, '2026/soporte_1765000000000.pdf', '${'a'.repeat(64)}'` : '';
  const r = await como(d, quien, [[`select (public.cerrar_requerimiento($1, '2026111000000001', '2026-10-05'${pdf})).estado as estado`, [id]]], aal);
  return r.error ? { error: r.error } : { estado: r.filas[0].estado };
};
const enviar = async (d, quien, h, aal) => {
  const r = await como(d, quien, [
    ['select public.pm_enviar_formulacion($1)', [h]],
    ['reset role', []], // el estado se lee con el dueño: la cuenta sin rol no ve hallazgos (RLS)
    ['select formulacion_estado as estado, formulacion_enviado_por as por from public.pm_hallazgos where id = $1', [h]]], aal);
  return r.error ? { error: r.error } : { estado: r.filas[0].estado, por: r.filas[0].por };
};

// ---------------------------------------------------------------------------------------------------------------
// 1. Base de producción de hoy (sin el 36): el problema EXISTE
// ---------------------------------------------------------------------------------------------------------------
await db.exec(instaladorSin(['36', '39', '40', '43', '44', '47', '49', '50', '51', '54', '55', '62', '63', '70', '71'])); // sin el 39 y el 40 también sin el 43, el 47, el 49, el 50, el 51, el 54, el 62, el 63, el 70 y el 71 (sus protecciones los exigen)
await preparar(db);
const huellaFunc = async (d, f) => (await d.query(`select md5(replace(prosrc, E'\\r', '')) as h from pg_proc where oid = $1::regprocedure`, [f])).rows[0].h;
const previaCerrar = await huellaFunc(db, CERRAR), previaEnviar = await huellaFunc(db, ENVIAR);
// las huellas «esperadas» del 36 son las de los scripts 22 y 28 y las del propio 36
const esperadas = {};
for (const m of S36.matchAll(/'(\w+)',\s+jsonb_build_array\('([0-9a-f]{32})', '([0-9a-f]{32})'\)/g)) esperadas[m[1]] = [m[2], m[3]];
eq(Object.keys(esperadas), ['cerrar_requerimiento', 'pm_enviar_formulacion'], 'el 36 trae las huellas de las dos funciones');
eq(esperadas.cerrar_requerimiento[0], previaCerrar, 'huella de cerrar_requerimiento del 22 en el 36');
eq(esperadas.pm_enviar_formulacion[0], previaEnviar, 'huella de pm_enviar_formulacion del 28 en el 36');

// La sesión sin rol: current_rol() es NULL
for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1']]) {
  eq((await como(db, quien, 'select public.current_rol() as r', aal)).filas[0].r, null, `${quien} (${aal}) no tiene rol`);
}
// O6: cerrar_requerimiento no rechaza una sesión sin rol, y cierra el requerimiento de OTRA dependencia
const SIN_36_CERRAR = {};
for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1']]) {
  SIN_36_CERRAR[quien] = await cerrar(db, quien, 'B', aal);
  eq(SIN_36_CERRAR[quien], { estado: 'cerrado' }, `SIN el 36, ${quien} (${aal}) cierra un requerimiento de otra dependencia (O6)`);
}
// O7: pm_enviar_formulacion tampoco (también la cuenta activa sin dependencia: «x = NULL» da NULL)
for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1'], ['secSinDep', 'aal2']]) {
  const r = await enviar(db, quien, H_B, aal);
  ok(!r.error && r.estado === 'enviado', `SIN el 36, ${quien} (${aal}) envía la formulación de un hallazgo ajeno (O7): ${JSON.stringify(r)}`);
}

// Lo que NO es explotable (control): con rol nulo, las políticas RLS niegan las escrituras de los planes
{
  const a = await como(db, 'inactSec', `update public.pm_acciones set accion = 'cambiada' where true`);
  eq(a.cambiadas, 0, 'cuenta desactivada: RLS no le deja cambiar acciones (los disparadores guarda no son la defensa)');
  const b = await como(db, 'admin', `update public.pm_hallazgos set descripcion = 'cambiada' where true`, 'aal1');
  eq(b.cambiadas, 0, 'administrador sin código: RLS no le deja cambiar hallazgos');
  const c = await como(db, 'inactAdmin', `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion) values ('PM_01_CGSC', 'X', 'PRUEBA', '2026-01-01')`);
  ok(c.error && /row-level security/.test(c.error), 'administrador desactivado: RLS no le deja crear planes');
  const d = await como(db, 'admin', `update public.requerimientos set asunto = 'cambiado' where true`, 'aal1');
  eq(d.cambiadas, 0, 'administrador sin código: RLS no le deja cambiar requerimientos directamente');
}

// Resultados de los roles VÁLIDOS antes del 36 (deben ser idénticos después)
async function bateriaValidos() {
  const r = {};
  for (const [quien, dep] of [['admin', 'A'], ['admin', 'B'], ['secA', 'A'], ['enlA', 'A'], ['secB', 'A'], ['secB', 'B'], ['secA', 'B'],
    ['ci', 'A'], ['alcalde', 'A'], ['secSinDep', 'A']]) {
    r[`cerrar ${quien} dep${dep}`] = await cerrar(db, quien, dep);
  }
  for (const [quien, h] of [['admin', H_A], ['admin', H_B], ['secA', H_A], ['enlA', H_A], ['secA', H_B], ['secB', H_A], ['secB', H_B],
    ['ci', H_A], ['alcalde', H_A]]) {
    r[`enviar ${quien} ${h === H_A ? 'hallazgoA' : 'hallazgoB'}`] = await enviar(db, quien, h);
  }
  r['enviar hallazgo inexistente'] = await como(db, 'admin', [[`select public.pm_enviar_formulacion('00000000-0000-4000-8000-0000000000ff')`, []]]);
  r['cerrar inexistente'] = await como(db, 'admin', [[`select public.cerrar_requerimiento('00000000-0000-4000-8000-0000000000ff', '2026111000000001', '2026-10-05')`, []]]);
  r['cerrar ya cerrado'] = await como(db, 'admin', [
    [`select public.cerrar_requerimiento($1, '2026111000000001', '2026-10-05')`, [await reqId(db, 'A')]],
    [`select public.cerrar_requerimiento($1, '2026111000000009', '2026-10-05')`, [await reqId(db, 'A')]]]);
  r['cerrar radicado mal'] = await como(db, 'secA', [[`select public.cerrar_requerimiento($1, '123', '2026-10-05')`, [await reqId(db, 'A')]]]);
  r['cerrar fecha futura'] = await como(db, 'secA', [[`select public.cerrar_requerimiento($1, '2026111000000001', '2099-01-01')`, [await reqId(db, 'A')]]]);
  r['enviar ya enviado'] = await como(db, 'admin', [
    ['select public.pm_enviar_formulacion($1)', [H_A]], ['select public.pm_enviar_formulacion($1)', [H_A]]]);
  return r;
}
const antes = await bateriaValidos();
// Lo que esperamos de los válidos (para que la comparación no sea de «dos errores iguales»)
eq(antes['cerrar admin depA'], { estado: 'cerrado' }); eq(antes['cerrar admin depB'], { estado: 'cerrado' });
eq(antes['cerrar secA depA'], { estado: 'cerrado' }); eq(antes['cerrar enlA depA'], { estado: 'cerrado' });
ok(/otra dependencia/.test(antes['cerrar secB depA'].error) && /otra dependencia/.test(antes['cerrar secA depB'].error), 'secretario de otra dependencia');
ok(/Tu rol no puede/.test(antes['cerrar ci depA'].error) && /Tu rol no puede/.test(antes['cerrar alcalde depA'].error), 'control interno y alcalde no cierran');
ok(/otra dependencia/.test(antes['cerrar secSinDep depA'].error), 'secretario sin dependencia no cierra el de otra');
eq(antes['enviar admin hallazgoA'].estado, 'enviado'); eq(antes['enviar secA hallazgoA'].estado, 'enviado'); eq(antes['enviar enlA hallazgoA'].estado, 'enviado');
eq(antes['enviar secB hallazgoB'].estado, 'enviado');
for (const k of ['enviar secA hallazgoB', 'enviar secB hallazgoA', 'enviar ci hallazgoA', 'enviar alcalde hallazgoA']) {
  ok(/Solo la dependencia responsable/.test(antes[k].error), k);
}
ok(/Hallazgo no encontrado/.test(antes['enviar hallazgo inexistente'].error), 'hallazgo inexistente');
ok(/ya está cerrado/.test(antes['cerrar ya cerrado'].error) && /ya fue enviado/.test(antes['enviar ya enviado'].error), 'ya cerrado / ya enviado');

// ---------------------------------------------------------------------------------------------------------------
// 2. Protección del 36: versión desconocida o función que falta -> se detiene y no cambia nada
// ---------------------------------------------------------------------------------------------------------------
async function enTransaccion(sqlPrevio, script) {
  await db.exec('begin');
  try {
    await db.exec(sqlPrevio);
    await db.exec(sinBeginCommit(script));
    return { error: null };
  } catch (e) {
    return { error: e.message };
  } finally {
    await db.exec('rollback');
  }
}
{
  const r1 = await enTransaccion(`create or replace function public.cerrar_requerimiento(p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null)
    returns public.requerimientos language plpgsql security definer set search_path = public as $$ begin return null; end $$;`, S36);
  ok(r1.error && /cerrar_requerimiento no coincide con ninguna versión esperada/.test(r1.error), 'versión desconocida: se detiene. ' + r1.error);
  const r2 = await enTransaccion(`drop function public.pm_enviar_formulacion(uuid);`, S36);
  ok(r2.error && /Se esperaba una sola función public.pm_enviar_formulacion y hay 0/.test(r2.error), 'función ausente: se detiene. ' + r2.error);
  const r3 = await enTransaccion(`alter function ${ENVIAR} security invoker;`, S36);
  ok(r3.error && /no es security definer/.test(r3.error), 'sin security definer: se detiene. ' + r3.error);
  eq(await huellaFunc(db, CERRAR), previaCerrar, 'la protección no dejó cambios (cerrar)');
  eq(await huellaFunc(db, ENVIAR), previaEnviar, 'la protección no dejó cambios (enviar)');
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Aplicar el 36 (dos veces) y comprobar
// ---------------------------------------------------------------------------------------------------------------
const instantanea = async d => ({
  funciones: (await d.query(`select proname || '(' || pg_get_function_identity_arguments(oid) || ')' as f, md5(replace(prosrc, E'\\r', '')) as h,
      coalesce(proacl::text, '') as acl, prosecdef, coalesce(proconfig::text, '') as cfg
    from pg_proc where pronamespace = 'public'::regnamespace order by 1`)).rows,
  politicas: (await d.query(`select tablename, policyname, cmd, coalesce(qual, '') as q, coalesce(with_check, '') as w from pg_policies
    where schemaname = 'public' order by 1, 2`)).rows,
  disparadores: (await d.query(`select tgrelid::regclass::text as t, tgname from pg_trigger where not tgisinternal order by 1, 2`)).rows
});
const base = await instantanea(db);
const privilegios = async d => {
  const r = {};
  for (const rol of ['anon', 'authenticated', 'service_role']) for (const f of [CERRAR, ENVIAR]) {
    r[rol + ' ' + f] = (await d.query('select has_function_privilege($1, $2, $3) as x', [rol, f, 'execute'])).rows[0].x;
  }
  return r;
};
const privAntes = await privilegios(db);
for (const vez of ['primera vez', 'segunda vez (se puede repetir)']) {
  const r = await db.exec(S36);
  const fila = r[r.length - 1].rows[0];
  eq(Object.keys(fila), ['funciones_security_definer', 'cerrar_niega_rol_nulo', 'enviar_niega_rol_nulo', 'sin_permiso_public', 'sin_permiso_anon', 'authenticated_puede'], vez);
  for (const [k, v] of Object.entries(fila)) eq(v, true, `${vez}: ${k}`);
}
eq(await huellaFunc(db, CERRAR), esperadas.cerrar_requerimiento[1], 'huella nueva de cerrar_requerimiento escrita en el 36');
eq(await huellaFunc(db, ENVIAR), esperadas.pm_enviar_formulacion[1], 'huella nueva de pm_enviar_formulacion escrita en el 36');
{
  // Solo cambian esas dos funciones; permisos, otras funciones, políticas y disparadores quedan iguales
  const despues = await instantanea(db);
  const cambiadas = despues.funciones.filter((f, i) => JSON.stringify(f) !== JSON.stringify(base.funciones[i])).map(f => f.f);
  eq(despues.funciones.length, base.funciones.length, 'no se crea ni se borra ninguna función');
  eq(cambiadas, ['cerrar_requerimiento(p_id uuid, p_orfeo text, p_fecha date, p_path text, p_hash text)', 'pm_enviar_formulacion(p_hallazgo uuid)'], 'solo cambian estas dos funciones');
  for (const f of despues.funciones.filter(x => cambiadas.includes(x.f))) {
    const antesF = base.funciones.find(x => x.f === f.f);
    eq([f.acl, f.prosecdef, f.cfg], [antesF.acl, antesF.prosecdef, antesF.cfg], `permisos, security definer y search_path de ${f.f} no cambian`);
  }
  eq(despues.politicas, base.politicas, 'las políticas RLS no cambian');
  eq(despues.disparadores, base.disparadores, 'los disparadores no cambian');
}
// anon, authenticated y service_role: exactamente los mismos permisos de ejecución que antes del 36
{
  const privDespues = await privilegios(db);
  eq(privDespues, privAntes, 'permisos de ejecución iguales a los de antes del 36');
  for (const f of [CERRAR, ENVIAR]) { eq(privDespues['anon ' + f], false, 'anon no ejecuta ' + f); eq(privDespues['authenticated ' + f], true, 'authenticated ejecuta ' + f); }
}
eq((await como(db, 'anon', [[`select public.cerrar_requerimiento('00000000-0000-4000-8000-0000000000ff', '2026111000000001', '2026-10-05')`, []]])).error
  ?.includes('permission denied'), true, 'anon no puede ejecutar cerrar_requerimiento');

// La sesión sin rol se rechaza y no cambia nada
for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1']]) {
  const c = await cerrar(db, quien, 'B', aal);
  ok(c.error && /Tu rol no puede registrar respuestas ORFEO/.test(c.error), `CON el 36, ${quien} (${aal}) no cierra requerimientos: ${JSON.stringify(c)}`);
}
for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1'], ['secSinDep', 'aal2']]) {
  for (const h of [H_A, H_B]) {
    const e = await enviar(db, quien, h, aal);
    ok(e.error && /Solo la dependencia responsable del hallazgo envía su formulación/.test(e.error), `CON el 36, ${quien} (${aal}) no envía formulaciones: ${JSON.stringify(e)}`);
  }
}
eq((await db.query(`select count(*)::int as c from public.pm_hallazgos where formulacion_estado = 'enviado'`)).rows[0].c, 0, 'ningún hallazgo quedó enviado');
eq((await db.query(`select count(*)::int as c from public.requerimientos where estado = 'cerrado'`)).rows[0].c, 0, 'ningún requerimiento quedó cerrado');
// Una sesión anónima o sin sesión (auth.uid() NULL, p. ej. el editor SQL) tampoco
{
  const r = await db.query(`select public.current_rol() is null as sin_rol`);
  eq(r.rows[0].sin_rol, true, 'sin sesión no hay rol');
  let msg = '';
  try { await db.query(`select public.cerrar_requerimiento($1, '2026111000000001', '2026-10-05')`, [await reqId(db, 'A')]); } catch (e) { msg = e.message; }
  ok(/Tu rol no puede registrar respuestas ORFEO/.test(msg), 'sin sesión: rechazada');
}
// Los roles válidos responden igual que antes (mismos resultados, mismos mensajes)
const despuesValidos = await bateriaValidos();
eq(despuesValidos, antes, 'los roles válidos responden igual que antes del 36');

// ---------------------------------------------------------------------------------------------------------------
// 4. El instalador completo (con el 36 incluido) se comporta igual
// ---------------------------------------------------------------------------------------------------------------
await db.close();
{
  const d2 = await abrirPglite('script 36 (instalador completo)');
  const s00 = leerScript('00_instalar_todo.sql');
  ok(/^-- >{20} 36_rol_nulo_niega\.sql <{20}$/m.test(s00), 'el 00 incluye el 36');
  await d2.exec(s00);
  await preparar(d2);
  for (const [quien, aal] of [['inactSec', 'aal2'], ['inactAdmin', 'aal2'], ['admin', 'aal1']]) {
    const c = await cerrar(d2, quien, 'B', aal);
    ok(c.error && /Tu rol no puede/.test(c.error), `00 completo: ${quien} (${aal}) no cierra`);
    const e = await enviar(d2, quien, H_B, aal);
    ok(e.error && /Solo la dependencia responsable/.test(e.error), `00 completo: ${quien} (${aal}) no envía`);
  }
  eq(await cerrar(d2, 'secA', 'A', undefined, true), { estado: 'cerrado' }, '00 completo: el secretario cierra el suyo (con el PDF que exige el 39)');
  eq((await enviar(d2, 'secA', H_A)).estado, 'enviado', '00 completo: el secretario envía el suyo');
  // Con el 39 ya instalado (el 00 completo lo trae), volver a ejecutar el 36 se detiene: su guardia de huellas no
  // reconoce la cerrar_requerimiento del 39 y no cambia nada (el orden es 36, luego 39; nunca al revés)
  let msg36 = '';
  try {
    await d2.exec(S36);
  } catch (e) {
    msg36 = e.message;
  }
  ok(/cerrar_requerimiento no coincide con ninguna versión esperada. No se cambió nada/.test(msg36), '00 completo: el 36 repetido después del 39 se detiene sin cambiar nada: ' + msg36);
  await d2.close();
}

// ---------------------------------------------------------------------------------------------------------------
// 5. Revisión del texto
// ---------------------------------------------------------------------------------------------------------------
function funciones(texto) {
  const out = {};
  const re = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(/gi;
  let m;
  while ((m = re.exec(texto))) {
    const resto = texto.slice(m.index);
    const a = resto.indexOf('$$'), b = resto.indexOf('$$', a + 2);
    (out[m[1]] = out[m[1]] || []).push({ cabecera: resto.slice(0, a), cuerpo: resto.slice(a + 2, b) });
    re.lastIndex = m.index + b + 2;
  }
  return out;
}
const F36 = funciones(S36);
{
  // 36 = versión vigente (22 y 28) cambiando SOLO la comparación
  const c22 = funciones(leerScript('22_fecha_colombia.sql')).cerrar_requerimiento;
  eq(c22.length, 1, 'cerrar_requerimiento se define una vez en el 22');
  const esperadoCerrar = c22[0].cuerpo
    .replace("if v_rol not in ('admin','secretario','enlace') then", "if coalesce(v_rol, '') not in ('admin','secretario','enlace') then")
    .replace("if v_rol <> 'admin' and v_req.dependencia_id", "if v_rol is distinct from 'admin' and v_req.dependencia_id");
  ok(esperadoCerrar !== c22[0].cuerpo, 'el 22 trae las comparaciones que se cambian');
  eq(F36.cerrar_requerimiento[0].cuerpo, esperadoCerrar, 'cuerpo de cerrar_requerimiento: solo cambia la comparación');
  eq(F36.cerrar_requerimiento[0].cabecera.trim().replace(/\s+/g, ' '), c22[0].cabecera.trim().replace(/\s+/g, ' '), 'firma de cerrar_requerimiento igual');

  const e28 = funciones(leerScript('28_planes_quien_hace_que.sql')).pm_enviar_formulacion;
  eq(e28.length, 1, 'pm_enviar_formulacion se define una vez en el 28');
  const viejo = "if not (v_rol = 'admin' or (v_rol in ('secretario','enlace') and h.dependencia_id = public.current_dep())) then";
  const nuevo = "if not coalesce(v_rol = 'admin' or (v_rol in ('secretario','enlace') and h.dependencia_id = public.current_dep()), false) then";
  ok(e28[0].cuerpo.includes(viejo), 'el 28 trae la condición que se cambia');
  eq(F36.pm_enviar_formulacion[0].cuerpo, e28[0].cuerpo.replace(viejo, nuevo), 'cuerpo de pm_enviar_formulacion: solo cambia la condición');
  eq(F36.pm_enviar_formulacion[0].cabecera.trim().replace(/\s+/g, ' '), e28[0].cabecera.trim().replace(/\s+/g, ' '), 'firma de pm_enviar_formulacion igual');
  // Las dos son las únicas redefiniciones vigentes: ningún script posterior al 28/22 las vuelve a definir antes del 36
  for (const f of fs.readdirSync(path.join(RAIZ, 'supabase')).filter(x => /^(2[3-9]|3[0-5])_.*\.sql$/.test(x))) {
    const def = funciones(leerScript(f));
    ok(!def.cerrar_requerimiento && (f === '28_planes_quien_hace_que.sql' || !def.pm_enviar_formulacion), `${f} no redefine las dos funciones`);
  }
}
{
  // Barrido: la última definición de cada función en los scripts 01 a 36 no compara un rol sin protegerse del nulo
  const scripts = fs.readdirSync(path.join(RAIZ, 'supabase')).filter(f => /^(0[1-9]|[1-9][0-9])_.*\.sql$/.test(f)).sort();
  const vigente = {};
  for (const f of scripts) for (const [fn, defs] of Object.entries(funciones(leerScript(f)))) vigente[fn] = { f, ...defs.at(-1) };
  ok(Object.keys(vigente).length > 40, 'el barrido encontró las funciones: ' + Object.keys(vigente).length);
  const peligros = [
    [/\bv_rol\s+not\s+in\b/i, 'v_rol not in (...)'],
    [/\bv_rol\s*(?:<>|!=)/i, 'v_rol <> ...'],
    [/\bnot\s*\(\s*v_rol\b/i, 'not (v_rol ...)'],
    [/current_rol\(\)\s+not\s+in\b/i, 'current_rol() not in (...)'],
    [/current_rol\(\)\s*(?:<>|!=)/i, 'current_rol() <> ...']
  ];
  const hallados = [];
  for (const [fn, d] of Object.entries(vigente)) {
    const sinComentarios = d.cuerpo.replace(/--[^\n]*/g, '');
    // v_rol declarada con coalesce(current_rol(), '') nunca es nulo (pm_importar, script 29)
    const vRolNuncaNulo = /v_rol\s+text\s*:=\s*coalesce\(\s*public\.current_rol\(\)\s*,\s*''\s*\)/.test(sinComentarios);
    for (const [re, nombre] of peligros) if (re.test(sinComentarios) && !(vRolNuncaNulo && /v_rol/.test(nombre))) hallados.push(`${fn} (${d.f}): ${nombre}`);
  }
  eq(hallados, [], 'funciones vigentes que comparan un rol sin protegerse del nulo');
  // Sensibilidad: el barrido SÍ detecta las versiones anteriores (22 y 28)
  const viejas = [funciones(leerScript('22_fecha_colombia.sql')).cerrar_requerimiento[0].cuerpo,
    funciones(leerScript('28_planes_quien_hace_que.sql')).pm_enviar_formulacion[0].cuerpo];
  for (const cuerpo of viejas) ok(peligros.some(([re]) => re.test(cuerpo)), 'el barrido detecta la versión anterior');
  // Las dos corregidas son security definer con search_path fijo
  for (const fn of ['cerrar_requerimiento', 'pm_enviar_formulacion']) {
    ok(/security definer set search_path = public as\s*$/.test(vigente[fn].cabecera) && vigente[fn].f === (fn === 'cerrar_requerimiento' ? '47_soporte_path_propio.sql' : '36_rol_nulo_niega.sql'), `${fn}: vigente en el ${fn === 'cerrar_requerimiento' ? '47 (copia del 39, que conserva la protección del 36 y agrega el PDF; el 47 exige que el PDF sea propio)' : '36'}, security definer`);
  }
  // Las que ya se protegen del nulo siguen haciéndolo (no se tocaron)
  for (const fn of ['escalar_requerimiento', 'pm_revisar_formulacion', 'pm_marcar_sia', 'pm_resolver_prorroga', 'pm_restaurar', 'pm_importar']) {
    ok(/coalesce\(\s*(?:public\.)?(?:current_rol\(\)|v_rol)\s*,\s*''\s*\)/.test(vigente[fn].cuerpo), `${fn} usa coalesce con el rol`);
  }
  ok(/v_rol is null then raise exception/.test(vigente.pm_reportar_avance.cuerpo), 'pm_reportar_avance rechaza el rol nulo');
  ok(/current_rol\(\) is distinct from 'admin'/.test(vigente.sembrar_desde_historico.cuerpo) && /current_rol\(\) is distinct from 'admin'/.test(vigente.cargar_historico.cuerpo),
    'sembrar_desde_historico y cargar_historico usan is distinct from');
}
// El 36 no escribe permisos nuevos: solo los dos revoke y los dos grant de authenticated
{
  const sinComentarios = S36.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  const grants = [...sinComentarios.matchAll(/\b(grant|revoke)\b[^;]*;/gi)].map(m => m[0].replace(/\s+/g, ' '));
  eq(grants, [
    'revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;',
    'grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;',
    'revoke execute on function public.pm_enviar_formulacion(uuid) from public, anon;',
    'grant execute on function public.pm_enviar_formulacion(uuid) to authenticated;'
  ], 'permisos del 36');
  ok(!/service_role/.test(sinComentarios), 'el 36 no toca a service_role');
  ok(/^begin;$/m.test(S36) && /^commit;$/m.test(S36), 'una sola transacción');
}
console.log(`rol-nulo-niega.test.mjs: ${n} verificaciones OK`);
