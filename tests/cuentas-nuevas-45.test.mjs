/* Script 45 (S-2: cuentas nuevas inactivas; advisors: anon sin funciones security definer) en un PostgreSQL real (PGlite),
   sin Supabase y con datos inventados. La misma batería se corre sobre DOS bases:
     antes : el instalador SIN el 45 (la base de producción de hoy): se REPRODUCEN S-2 (una cuenta registrada por su cuenta
             con correo @cali.gov.co queda «enlace» activo y ve datos) y el hallazgo de los advisors (anon ejecuta 11
             funciones security definer);
     con45 : el instalador completo: la cuenta nueva nace inactiva y no ve nada, anon ya no ejecuta esas funciones, y el
             flujo normal sigue: invitar y activar (como gestion-cuentas con service_role), los disparadores se disparan
             aunque quien hace el cambio no tenga EXECUTE sobre su función, y las cuentas con sesión trabajan como antes.
   Para parecerse a producción, las dos bases se instalan con los privilegios por defecto de Supabase (EXECUTE de toda
   función nueva para anon, authenticated y service_role). Aparte se comprueba el 45 en una instalación sin ellos.
   CE_PROBAR_COMO=antes|con45 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   Además: verificación, repetición, reversa y volver a aplicar, protecciones y lectura previa.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 45 (cuentas nuevas inactivas)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000045a1', 'admin', 'A'],
  ci: ['00000000-0000-4000-8000-0000000045a3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000045a4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000045a5', 'enlace', 'A']
};
const INTRUSO = ['00000000-0000-4000-8000-0000000045f1', 'intruso.ficticio@cali.gov.co'];
const INVITADO = ['00000000-0000-4000-8000-0000000045f2', 'invitado.ficticio@cali.gov.co'];
const SCRIPT_45 = leerScript('45_cuentas_nuevas_inactivas.sql');
const DESHACER_45 = leerConsulta('deshacer_45.sql');
const LECTURA_45 = leerConsulta('lectura_previa_45.sql');
const HUELLA = String.raw`md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))`;
const huella = async d =>
  (await d.query(`select ${HUELLA} as m from pg_proc where oid = 'public.handle_new_user()'::regprocedure`)).rows[0].m;
const H = { de01: 'e86488a96395e0db53f89f3f47733f44', de45: '6531d85c2fb2d540a43b7b836cddc0a3' };
const ONCE = [
  'archivo_doc_guard()',
  'audit_trigger()',
  'current_dep()',
  'current_dep_name()',
  'current_rol()',
  'directorio_validar()',
  'escalar_requerimiento(uuid, text)',
  'firmar_decision()',
  'handle_new_user()',
  'org_oficial(text)',
  'verificar_cadena_auditoria()'
];
// regprocedure::text omite «public.» cuando public está en la ruta de búsqueda y escribe los argumentos sin espacio
const norma = t => t.replace(/^public\./, '').replace(/\s/g, '');
const ONCE_NORMA = ONCE.map(norma).sort().join(',');
const PRIV_POR_DEFECTO = 'alter default privileges in schema public grant all on functions to anon, authenticated, service_role;';

/* ---- Bases ---- */
async function nuevaBase(modo, { porDefecto = true } = {}) {
  const d = await abrirPglite('script 45 (' + modo + ')');
  // Rol que en Supabase inserta en auth.users (el servicio de Auth). Sin ningún permiso sobre funciones de public.
  await d.exec(`create role supabase_auth_admin nologin; grant usage on schema auth to supabase_auth_admin;
                grant insert, select on auth.users to supabase_auth_admin;`);
  if (porDefecto) await d.exec(PRIV_POR_DEFECTO);
  await d.exec(modo === 'antes' ? instaladorSin(['45', '51', '55', '60']) : instaladorSin(['51', '60']));
  // Supabase da a service_role todos los permisos sobre las tablas (gestion-cuentas escribe profiles con esa llave)
  await d.exec('grant all on all tables in schema public to service_role;');
  const deps = (await d.query('select id, nombre from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  d.ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  await d.exec(`
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('00000000-0000-4000-8000-000000004501', '2026EE00004501', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22');
    insert into public.directorio (organismo, cargo, nombre) values ('${deps[0].nombre.replace(/'/g, "''")}', 'Profesional', 'Persona Ficticia');
  `);
  return d;
}

/* ---- Pasos: [quien, sql]. quien = clave de U, 'intruso', 'invitado', 'anon', 'service_role', 'auth' (supabase_auth_admin)
        o 'sql' (postgres, como el SQL Editor). Todo en UNA transacción que se deshace; cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql] of pasos) {
      await d.exec('savepoint paso');
      try {
        const uid = U[quien]?.[0] ?? (quien === 'intruso' ? INTRUSO[0] : quien === 'invitado' ? INVITADO[0] : '');
        await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ aal: 'aal2' }) : '']);
        if (uid) await d.exec('set local role authenticated');
        else if (quien === 'anon') await d.exec('set local role anon');
        else if (quien === 'service_role') await d.exec('set local role service_role');
        else if (quien === 'auth') await d.exec('set local role supabase_auth_admin');
        const r = await d.query(sql);
        res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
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

/* ---- Expectativas por modo ---- */
const E = (antes, con45) => ({ antes, con45 });
let modoBase = 'antes',
  modoEsperado = 'antes';
function cumple(r, esp) {
  if (esp === 'ok') return !r.error;
  if (esp instanceof RegExp) return !!r.error && esp.test(r.error);
  if (typeof esp === 'function') return !!esp(r);
  throw new Error('expectativa desconocida');
}
const LISTAR = !!process.env.CE_LISTAR_FALLAS;
const FALLAS = [];
function chk(nombre, r, esp) {
  const e = esp && typeof esp === 'object' && !(esp instanceof RegExp) && 'antes' in esp ? esp[modoEsperado] : esp;
  if (LISTAR && !cumple(r, e)) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}: ${JSON.stringify(r)}`);
    return;
  }
  assert.ok(
    cumple(r, e),
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${e instanceof RegExp ? e : typeof e === 'function' ? 'cumplir ' + e : e} y se obtuvo ${JSON.stringify(r)}`
  );
  n++;
}
const valor = v => r => !r.error && JSON.stringify(Object.values(r.filas[0] ?? {})[0]) === JSON.stringify(v);
const masDeCero = r => !r.error && Number(Object.values(r.filas[0])[0]) > 0;
const SIN_PERMISO = /permission denied for function/;
const noSinPermiso = r => !r.error || !SIN_PERMISO.test(r.error);

const REGISTRO = `insert into auth.users (id, email) values ('${INTRUSO[0]}', '${INTRUSO[1]}')`;

async function bateria(d) {
  // 1. S-2 · registro propio con correo @cali.gov.co (como lo hace Auth con el registro abierto: rol supabase_auth_admin,
  //    que no tiene EXECUTE sobre handle_new_user: el disparador se ejecuta igual)
  {
    const tablas = ['entes', 'dependencias', 'config', 'directorio', 'requerimientos', 'pm_planes', 'historico_requerimientos'];
    const r = await flujo(d, [
      ['auth', REGISTRO],
      ['sql', `select activo from public.profiles where id = '${INTRUSO[0]}'`],
      ['sql', `select rol from public.profiles where id = '${INTRUSO[0]}'`],
      ['intruso', `select public.current_rol() as r`],
      ...tablas.map(t => ['intruso', `select count(*)::int as c from public.${t}`]),
      ['intruso', `select count(*)::int as c from public.profiles`]
    ]);
    chk('S-2: Auth crea la cuenta (el disparador se ejecuta sin EXECUTE)', r[0], 'ok');
    chk('S-2: el perfil nace activo (antes) / inactivo (con45)', r[1], E(valor(true), valor(false)));
    chk('S-2: el perfil nace como enlace', r[2], valor('enlace'));
    chk('S-2: current_rol de la cuenta nueva', r[3], E(valor('enlace'), valor(null)));
    chk('S-2: la cuenta nueva ve los entes', r[4], E(masDeCero, valor(0)));
    chk('S-2: la cuenta nueva ve las dependencias', r[5], E(masDeCero, valor(0)));
    chk('S-2: la cuenta nueva ve la configuración', r[6], E(masDeCero, valor(0)));
    for (let i = 3; i < tablas.length; i++) chk(`S-2: la cuenta nueva no ve ${tablas[i]}`, r[4 + i], valor(0));
    chk('S-2: la cuenta nueva ve solo su perfil', r[4 + tablas.length], valor(1));
  }
  // 2. Una cuenta con otro dominio también nace inactiva (antes y después)
  {
    const r = await flujo(d, [
      ['auth', `insert into auth.users (id, email) values ('${INTRUSO[0]}', 'otro.ficticio@ficticio.test')`],
      ['sql', `select activo from public.profiles where id = '${INTRUSO[0]}'`]
    ]);
    chk('otro dominio: nace inactiva', r[1], valor(false));
  }
  // 3. Invitar y activar como gestion-cuentas (service_role): la cuenta queda activa con su rol y trabaja
  {
    const r = await flujo(d, [
      ['auth', `insert into auth.users (id, email, raw_user_meta_data) values ('${INVITADO[0]}', '${INVITADO[1]}', '{"nombre": "Persona Invitada"}')`],
      ['sql', `select nombre from public.profiles where id = '${INVITADO[0]}'`],
      [
        'service_role',
        `update public.profiles set email = '${INVITADO[1]}', nombre = 'Persona Invitada', rol = 'secretario', dependencia_id = ${d.DEP.A}, activo = true where id = '${INVITADO[0]}'`
      ],
      ['invitado', `select public.current_rol() as r`],
      ['invitado', `select count(*)::int as c from public.requerimientos`],
      ['invitado', `select public.current_dep_name() is not null as c`],
      ['service_role', `update public.profiles set activo = false where id = '${INVITADO[0]}'`],
      ['invitado', `select public.current_rol() as r`]
    ]);
    chk('invitar: Auth crea la cuenta', r[0], 'ok');
    chk('invitar: el nombre viene de los metadatos', r[1], valor('Persona Invitada'));
    chk('invitar: service_role la activa con rol y dependencia', r[2], rr => !rr.error && rr.cambiadas === 1);
    chk('invitar: la cuenta activada tiene su rol', r[3], valor('secretario'));
    chk('invitar: la cuenta activada ve los requerimientos de su dependencia', r[4], valor(1));
    chk('invitar: current_dep_name funciona con sesión', r[5], valor(true));
    chk('desactivar: service_role la desactiva', r[6], 'ok');
    chk('desactivar: ya no tiene rol', r[7], valor(null));
  }
  // 4. anon (sin sesión) ya no ejecuta las funciones security definer; hoy_colombia sí (mantener-activo)
  {
    const r = await flujo(d, [
      ['anon', `select public.current_rol()`],
      ['anon', `select public.current_dep()`],
      ['anon', `select public.current_dep_name()`],
      ['anon', `select public.org_oficial('Secretaría ficticia')`],
      ['anon', `select public.escalar_requerimiento('00000000-0000-4000-8000-000000004501')`],
      ['anon', `select * from public.verificar_cadena_auditoria()`],
      ['anon', `select public.hoy_colombia() is not null as c`],
      ['anon', `select public.fecha_colombia(now()) is not null as c`]
    ]);
    for (const [i, f] of ['current_rol', 'current_dep', 'current_dep_name', 'org_oficial', 'escalar_requerimiento', 'verificar_cadena_auditoria'].entries())
      chk(`anon ejecuta ${f} (antes) / sin permiso (con45)`, r[i], E(noSinPermiso, SIN_PERMISO));
    chk('anon sigue ejecutando hoy_colombia (mantener-activo)', r[6], valor(true));
    chk('anon sigue ejecutando fecha_colombia', r[7], valor(true));
  }
  // 5. Con sesión todo sigue: políticas con current_rol/current_dep, RPC y disparadores (authenticated sin EXECUTE de
  //    audit_trigger, directorio_validar ni firmar_decision en con45: el disparador se ejecuta igual y deja su rastro)
  {
    const auditoria = `select count(*)::int as c from public.audit_log`;
    const r = await flujo(d, [
      ['ci', `select public.current_rol() as r`],
      ['ci', `select ok from public.verificar_cadena_auditoria()`],
      ['secA', `select count(*)::int as c from public.requerimientos`],
      ['enlA', `select count(*)::int as c from public.directorio`],
      ['enlA', `select public.escalar_requerimiento('00000000-0000-4000-8000-000000004501')`],
      ['sql', auditoria],
      ['admin', `update public.entes set sigla = 'PRB' where id = ${d.ente}`],
      ['sql', auditoria],
      ['admin', `insert into public.tema_manual (row_key, tema) values ('2026|PRUEBA45|x|y', 'fiscal')`],
      ['sql', `select usuario is not null as c from public.tema_manual where row_key = '2026|PRUEBA45|x|y'`],
      ['admin', `update public.directorio set nombre = 'Persona Ficticia Dos' where cargo = 'Profesional'`],
      ['ci', `select public.org_oficial('x') is null or true as c`]
    ]);
    chk('con sesión: current_rol de Control Interno', r[0], valor('control_interno'));
    chk('con sesión: verificar_cadena_auditoria', r[1], valor(true));
    chk('con sesión: el secretario ve su requerimiento (current_dep en la política)', r[2], valor(1));
    chk('con sesión: el enlace ve el directorio de su organismo (current_dep_name en la política)', r[3], valor(1));
    chk('con sesión: el enlace escala lo propio', r[4], 'ok');
    chk('con sesión: el Super administrador cambia un ente', r[6], rr => !rr.error && rr.cambiadas === 1);
    chk('con sesión: audit_trigger deja la fila de auditoría', r[7], rr => !rr.error && rr.filas[0].c === r[5].filas[0].c + 1);
    chk('con sesión: insertar en tema_manual (firmar_decision)', r[8], 'ok');
    chk('con sesión: firmar_decision firmó la decisión', r[9], valor(true));
    chk('con sesión: directorio_validar deja cambiar el directorio', r[10], rr => !rr.error && rr.cambiadas === 1);
    chk('con sesión: org_oficial', r[11], valor(true));
  }
  // 6. Las funciones de disparador no se pueden llamar a mano (con o sin EXECUTE)
  {
    const r = await flujo(d, [['ci', `select public.handle_new_user()`]]);
    chk('handle_new_user no se llama a mano', r[0], /trigger functions can only be called as triggers|permission denied for function/);
  }
  // 7. Recuento como el asesor de Supabase
  {
    const r = await flujo(d, [
      ['sql', `select count(*)::int as c from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')`],
      ['sql', `select count(*)::int as c from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')`],
      ['sql', `select string_agg(p.oid::regprocedure::text, ';' order by p.oid::regprocedure::text) as l from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')`]
    ]);
    chk('asesor: security definer ejecutables por anon (11 antes, 0 después)', r[0], E(valor(11), valor(0)));
    // 31 y 26: el 62 suma corregir_requerimiento (62:212-213), el 63 reabrir_requerimiento, el 70 revisar_cierre_orfeo y
    // cerrar_con_orfeo y el 71 solicitar_revision_orfeo (security definer que la app llama; tomar y terminar son solo del asistente)
    chk('asesor: security definer ejecutables por authenticated (31 antes, 26 después)', r[1], E(valor(31), valor(26)));
    chk('asesor: las 11 de anon son las del hallazgo', r[2], E(rr => !rr.error && (rr.filas[0].l ?? '').split(';').map(norma).sort().join(',') === ONCE_NORMA, valor(null)));
  }
}

/* ---- 1. Batería en las dos bases (y, con CE_PROBAR_COMO, cruzada) ---- */
const probarComo = process.env.CE_PROBAR_COMO;
for (const modo of ['antes', 'con45']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo ? (modo === 'antes' ? 'con45' : 'antes') : modo;
  await bateria(d);
  if (modo === 'antes') {
    eq(await huella(d), H.de01, 'antes: handle_new_user es la del 01');
    const lp = await d.exec(LECTURA_45);
    eq(lp[1].rows[0].estado, 'antes del 45', 'lectura previa antes del 45: handle_new_user «antes del 45»');
    eq(lp[1].rows[0].disparador, true, 'lectura previa: el disparador de auth.users existe');
    eq(lp[2].rows.map(f => norma(f.funcion)).sort().join(','), ONCE_NORMA, 'lectura previa: las 11 funciones ejecutables por anon');
  } else {
    eq(await huella(d), H.de45, 'con45: handle_new_user es la del 45');
    const lp = await d.exec(LECTURA_45);
    eq(lp[1].rows[0].estado, 'dejada por el 45', 'lectura previa después del 45: «dejada por el 45»');
    eq(lp[2].rows.length, 0, 'lectura previa después del 45: ninguna función security definer ejecutable por anon');
  }
  await d.close();
}
if (LISTAR) {
  console.log(`Fallas (${FALLAS.length}):\n` + FALLAS.join('\n'));
  process.exit(FALLAS.length ? 1 : 0);
}
if (probarComo) {
  console.log(`cuentas-nuevas-45.test.mjs (CE_PROBAR_COMO=${probarComo}): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. El 45 sobre la base de producción de hoy: verificación, repetición, reversa y volver a aplicar ---- */
{
  const d = await nuevaBase('antes');
  const v1 = await ejecutarYVerificar(d, SCRIPT_45);
  eq(Object.values(v1).every(x => x === true), true, `45: todas las columnas de la verificación en true (${JSON.stringify(v1)})`);
  eq(Object.keys(v1).length, 8, '45: la verificación trae 8 columnas');
  const acl = async () =>
    (await d.query(`select string_agg(oid::regprocedure::text || '=' || coalesce(proacl::text, ''), ';' order by oid::regprocedure::text) as a
                      from pg_proc where pronamespace = 'public'::regnamespace`)).rows[0].a;
  const acl1 = await acl();
  const audit0 = (await d.query('select count(*)::int as c from public.audit_log')).rows[0].c;
  const v2 = await ejecutarYVerificar(d, SCRIPT_45);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 45: la verificación sigue en true');
  eq(await acl(), acl1, 'repetir el 45: los permisos quedan iguales');
  eq((await d.query('select count(*)::int as c from public.audit_log')).rows[0].c, audit0, 'repetir el 45: no deja filas');
  eq((await d.query(`select count(*)::int as c from public.profiles where activo`)).rows[0].c, 4, 'el 45 no cambia perfiles existentes');

  const vd = await ejecutarYVerificar(d, DESHACER_45);
  eq(Object.values(vd).every(x => x === true), true, `deshacer_45: verificación en true (${JSON.stringify(vd)})`);
  eq(await huella(d), H.de01, 'deshacer_45: handle_new_user vuelve a la del 01');
  modoBase = 'deshecho';
  modoEsperado = 'antes';
  await bateria(d);
  const vd2 = await ejecutarYVerificar(d, DESHACER_45);
  eq(Object.values(vd2).every(x => x === true), true, 'deshacer_45 repetido: verificación en true');

  const v3 = await ejecutarYVerificar(d, SCRIPT_45);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 45 tras la reversa: verificación en true');
  modoBase = 'reaplicado';
  modoEsperado = 'con45';
  await bateria(d);
  await d.close();
}

/* ---- 3. Sin los privilegios por defecto de Supabase (instalación nueva con el 00, como las demás pruebas) ---- */
{
  const d = await nuevaBase('con45', { porDefecto: false });
  const v = await ejecutarYVerificar(d, SCRIPT_45);
  eq(Object.values(v).every(x => x === true), true, `sin privilegios por defecto: verificación en true (${JSON.stringify(v)})`);
  modoBase = 'sin-por-defecto';
  modoEsperado = 'con45';
  await bateria(d);
  await d.close();
}

/* ---- 4. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada ---- */
async function debeDetenerse(d, patron, nombre) {
  const antes = await huella(d);
  const anonAntes = (await d.query(`select has_function_privilege('anon', 'public.current_rol()', 'execute') as x`)).rows[0].x;
  let error = null;
  try {
    await d.exec(SCRIPT_45);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && patron.test(error), `${nombre}: el 45 se detiene (${error})`);
  eq(await huella(d), antes, `${nombre}: handle_new_user sin cambios`);
  eq(
    (await d.query(`select has_function_privilege('anon', 'public.current_rol()', 'execute') as x`)).rows[0].x,
    anonAntes,
    `${nombre}: permisos sin cambios (se deshizo todo)`
  );
}
{
  // 4a. handle_new_user distinta a las conocidas
  const d = await nuevaBase('antes');
  await d.exec(`create or replace function public.handle_new_user() returns trigger language plpgsql security definer
    set search_path = public as $$ begin insert into public.profiles (id, email, activo) values (new.id, new.email, true); return new; end $$;`);
  await debeDetenerse(d, /handle_new_user no coincide con ninguna versión esperada/, '4a');
  await d.close();
}
{
  // 4b. Otra función security definer ejecutable por anon que el 45 no conoce
  const d = await nuevaBase('antes');
  await d.exec(`create function public.funcion_desconocida() returns int language sql security definer set search_path = public as $$ select 1 $$;`);
  await debeDetenerse(d, /otras funciones security definer ejecutables por anon que este script no conoce: (public\.)?funcion_desconocida\(\)/, '4b');
  await d.close();
}
{
  // 4c. Sin el disparador de auth.users (estado desconocido)
  const d = await nuevaBase('antes');
  await d.exec(`alter table auth.users rename to users_x; create table auth.users (like auth.users_x);`);
  await debeDetenerse(d, /on_auth_user_created/, '4c');
  await d.close();
}
{
  // 4d. Variante como suelen estar en producción (CRLF y un espacio en las líneas vacías): el 45 la acepta
  const d = await nuevaBase('antes');
  const src = (await d.query(`select prosrc from pg_proc where oid = 'public.handle_new_user()'::regprocedure`)).rows[0].prosrc;
  const prod = src.replace(/\n\n/g, '\n \n').replace(/\n/g, '\r\n');
  await d.exec(`create or replace function public.handle_new_user() returns trigger language plpgsql security definer
    set search_path = public as $cuerpo$${prod}$cuerpo$;`);
  ok((await d.query(`select prosrc from pg_proc where proname = 'handle_new_user'`)).rows[0].prosrc.includes('\r\n'), '4d: queda con CRLF');
  const v = await ejecutarYVerificar(d, SCRIPT_45);
  eq(Object.values(v).every(x => x === true), true, `4d: el 45 acepta handle_new_user con CRLF (${JSON.stringify(v)})`);
  await d.close();
}
{
  // 4e. La reversa se detiene si handle_new_user es desconocida
  const d = await nuevaBase('con45');
  await d.exec(`create or replace function public.handle_new_user() returns trigger language plpgsql security definer
    set search_path = public as $$ begin return new; end $$;`);
  let error = null;
  try {
    await d.exec(DESHACER_45);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && /no es la del script 45 ni la de esta reversa/.test(error), `4e: deshacer_45 se detiene (${error})`);
  eq(
    (await d.query(`select has_function_privilege('anon', 'public.current_rol()', 'execute') as x`)).rows[0].x,
    false,
    '4e: los permisos siguen como los dejó el 45'
  );
  await d.close();
}

console.log(`cuentas-nuevas-45.test.mjs: ${n} verificaciones OK`);
