/* Script 48 (observación O1 de docs/backend/VALIDACION_PR_113.md §3: el Super administrador podía activar una cuenta
   escribiendo activo = true directo en profiles, sin pasar por la función gestion-cuentas) en un PostgreSQL real
   (PGlite), sin Supabase y con datos inventados. La misma batería se corre sobre DOS bases:
     antes : el instalador SIN el 48 (la base de hoy): se REPRODUCE el hallazgo (el Super administrador, con su sesión,
             pasa una cuenta de inactiva a activa por la API);
     con48 : el instalador completo: el paso a activo solo lo hacen service_role (gestion-cuentas), postgres (SQL Editor)
             y un superusuario; todo lo demás sigue igual (desactivar, cambiar rol y dependencia, la regla del 45).
   Los roles se simulan como en tests/cuentas-nuevas-45.test.mjs: «set local role» y request.jwt.claim.sub. Se instalan
   los privilegios por defecto de Supabase sobre funciones y service_role con todos los permisos de tabla.
   CE_PROBAR_COMO=antes|con48 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   Además: verificación, repetición, reversa (desactiva el disparador) y volver a aplicar, protecciones y lectura previa.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 48 (activar solo por la función)');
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
  admin: ['00000000-0000-4000-8000-0000000048a1', 'admin', null, true],
  ci: ['00000000-0000-4000-8000-0000000048a2', 'control_interno', null, true],
  secA: ['00000000-0000-4000-8000-0000000048a3', 'secretario', 'A', true],
  enlA: ['00000000-0000-4000-8000-0000000048a4', 'enlace', 'A', true],
  // cuenta preparada (inactiva) y cuenta registrada por su cuenta (inactiva, sin rol asignado)
  prep: ['00000000-0000-4000-8000-0000000048b1', 'secretario', 'B', false],
  intruso: ['00000000-0000-4000-8000-0000000048b2', 'enlace', null, false]
};
const NUEVA = '00000000-0000-4000-8000-0000000048c1';
const SCRIPT_48 = leerScript('48_activar_solo_por_funcion.sql');
const DESHACER_48 = leerConsulta('deshacer_48.sql');
const LECTURA_48 = leerConsulta('lectura_previa_48.sql');
const HUELLA_48 = '11637ffcf7aa5e165626beb03545aa98';
const HUELLA = String.raw`md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))`;
const PRIV_POR_DEFECTO = 'alter default privileges in schema public grant all on functions to anon, authenticated, service_role;';
const MENSAJE = /Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas/;

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 48 (' + modo + ')');
  await d.exec(`create role supabase_auth_admin nologin; grant usage on schema auth to supabase_auth_admin;
                grant insert, select on auth.users to supabase_auth_admin;
                create role supabase_admin nologin bypassrls; -- en Supabase es superusuario; aquí no, para probar que pasa por su nombre
                create role datic_admin superuser nologin;
                create role rol_ajeno nologin bypassrls;`);
  await d.exec(PRIV_POR_DEFECTO);
  await d.exec(modo === 'antes' ? instaladorSin(['48']) : leerScript('00_instalar_todo.sql'));
  // Supabase da a service_role todos los permisos sobre las tablas (gestion-cuentas escribe profiles con esa llave)
  await d.exec(`grant all on all tables in schema public to service_role;
                grant all on public.profiles to supabase_admin, rol_ajeno; grant usage on schema public to supabase_admin, rol_ajeno;`);
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  for (const [clave, [uid, rol, dep, activo]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@cali.gov.co`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null,
      activo
    ]);
  }
  return d;
}

/* ---- Pasos: [quien, sql]. quien = clave de U, 'anon', 'service_role', 'auth' (supabase_auth_admin), 'supabase_admin',
        'datic_admin' (superusuario de una instalación propia), 'rol_ajeno' (otro rol sin ser superusuario) o 'sql'
        (postgres, como el SQL Editor). Todo en UNA transacción que se deshace; cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql] of pasos) {
      await d.exec('savepoint paso');
      try {
        const uid = U[quien]?.[0] ?? '';
        await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ aal: 'aal2' }) : '']);
        if (uid) await d.exec('set local role authenticated');
        else if (quien === 'auth') await d.exec('set local role supabase_auth_admin');
        else if (quien !== 'sql') await d.exec(`set local role ${quien}`);
        const r = await d.query(sql);
        res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
        await d.exec('reset role');
        await d.exec('release savepoint paso');
      } catch (e) {
        await d.exec('rollback to savepoint paso');
        await d.exec('reset role');
        res.push({ error: e.message, codigo: e.code });
      }
    }
  } finally {
    await d.exec('rollback');
  }
  return res;
}

/* ---- Expectativas por modo ---- */
const E = (antes, con48) => ({ antes, con48 });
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
const cambio = k => r => !r.error && r.cambiadas === k;
const rechazo = r => !!r.error && MENSAJE.test(r.error) && r.codigo === '42501';
const activoDe = uid => `select activo from public.profiles where id = '${uid}'`;
const P = U.prep[0];

async function bateria(d) {
  // 1. O1 · el Super administrador, con su sesión (authenticated), pasa una cuenta de inactiva a activa por la API
  {
    const r = await flujo(d, [
      ['admin', `update public.profiles set activo = true where id = '${P}'`],
      ['sql', activoDe(P)],
      // como lo haría PostgREST con todas las columnas de la fila de «Otras cuentas»
      ['admin', `update public.profiles set rol = 'enlace', dependencia_id = ${d.DEP.A}, activo = true where id = '${U.intruso[0]}'`],
      ['sql', activoDe(U.intruso[0])],
      // Control Interno no tiene profiles_upd: 0 filas antes y después (lo niega la RLS)
      ['ci', `update public.profiles set activo = true where id = '${P}'`]
    ]);
    chk('O1: admin activa por UPDATE (antes sí; con48 rechazado con 42501)', r[0], E(cambio(1), rechazo));
    chk('O1: la cuenta queda activa (antes) / sigue inactiva (con48)', r[1], E(valor(true), valor(false)));
    chk('O1: admin activa la cuenta auto-registrada con rol y dependencia', r[2], E(cambio(1), rechazo));
    chk('O1: la cuenta auto-registrada queda activa (antes) / inactiva (con48)', r[3], E(valor(true), valor(false)));
    chk('Control Interno no escribe profiles (RLS)', r[4], cambio(0));
  }
  // 2. INSERT con activo = true. Sin política de INSERT la RLS ya lo niega (antes y después). Con una política de INSERT
  //    agregada (simula que alguien la abriera), antes entra activa y con el 48 la guarda la rechaza igual.
  {
    const preparar = [
      ['sql', `insert into auth.users (id, email) values ('${NUEVA}', 'nueva.ficticia@cali.gov.co')`],
      ['sql', `delete from public.profiles where id = '${NUEVA}'`]
    ];
    const r1 = await flujo(d, [
      ...preparar,
      ['admin', `insert into public.profiles (id, email, rol, activo) values ('${NUEVA}', 'nueva.ficticia@cali.gov.co', 'admin', true)`]
    ]);
    chk('INSERT activo sin política de INSERT: rechazado (RLS o guarda)', r1[2], rr => !!rr.error);
    const r2 = await flujo(d, [
      ['sql', `grant insert on public.profiles to authenticated`],
      ['sql', `create policy prueba48_ins on public.profiles for insert to authenticated with check (public.current_rol() = 'admin')`],
      ...preparar,
      ['admin', `insert into public.profiles (id, email, rol, activo) values ('${NUEVA}', 'nueva.ficticia@cali.gov.co', 'admin', true)`],
      ['sql', activoDe(NUEVA)],
      ['admin', `insert into public.profiles (id, email, rol, activo) values ('${U.prep[0].slice(0, -2)}ff', 'otra.ficticia@cali.gov.co', 'enlace', false)`],
      // upsert (como PostgREST con resolution=merge-duplicates) sobre una cuenta inactiva existente
      ['admin', `insert into public.profiles (id, email, activo) values ('${P}', 'prep.ficticio@cali.gov.co', true)
                 on conflict (id) do update set activo = excluded.activo`],
      ['sql', activoDe(P)]
    ]);
    chk('INSERT activo con política abierta: antes entra / con48 rechazado', r2[4], E(cambio(1), rechazo));
    chk('INSERT activo con política abierta: la fila existe activa (antes) / no existe (con48)', r2[5], E(valor(true), rr => !rr.error && rr.filas.length === 0));
    chk('INSERT inactivo con política abierta: la guarda no lo toca (falla solo por la llave a auth.users)', r2[6], /foreign key/);
    chk('upsert que activa: antes activa / con48 rechazado', r2[7], E(cambio(1), rechazo));
    chk('upsert: la cuenta preparada sigue inactiva con el 48', r2[8], E(valor(true), valor(false)));
  }
  // 3. Lo que debe seguir: el Super administrador desactiva, cambia rol y dependencia, guarda una activa como activa, y la
  //    3.0 guarda la fila de «Otras cuentas» con activo = false antes de llamar a la función (dominio/cuentas.ts:115-121)
  {
    const r = await flujo(d, [
      ['admin', `update public.profiles set activo = false where id = '${U.secA[0]}'`],
      ['sql', activoDe(U.secA[0])],
      ['admin', `update public.profiles set rol = 'enlace', dependencia_id = ${d.DEP.B} where id = '${U.enlA[0]}'`],
      ['admin', `update public.profiles set rol = 'secretario', dependencia_id = ${d.DEP.A}, activo = true where id = '${U.enlA[0]}'`],
      ['admin', `update public.profiles set rol = 'enlace', dependencia_id = ${d.DEP.A}, activo = false where id = '${P}'`],
      ['sql', `select rol || ':' || dependencia_id || ':' || activo as v from public.profiles where id = '${P}'`],
      ['admin', `update public.profiles set nombre = 'Nombre Ficticio', email = 'otro.ficticio@cali.gov.co' where id = '${P}'`],
      ['sql', `select count(*)::int as c from public.audit_log where tabla = 'profiles' and registro_id = '${P}'`]
    ]);
    chk('desactivar (true → false) por la API', r[0], cambio(1));
    chk('desactivar: queda inactiva', r[1], valor(false));
    chk('cambiar rol y dependencia de una cuenta activa', r[2], cambio(1));
    chk('guardar una cuenta YA activa con activo = true (no es paso a activo)', r[3], cambio(1));
    chk('«Otras cuentas»: rol y dependencia de una inactiva, con activo = false', r[4], cambio(1));
    chk('«Otras cuentas»: los cambios quedan', r[5], valor(`enlace:${d.DEP.A}:false`));
    chk('cambiar nombre y correo de una inactiva', r[6], cambio(1));
    chk('la auditoría de profiles sigue (trg_audit_profiles)', r[7], rr => !rr.error && rr.filas[0].c >= 2);
  }
  // 4. gestion-cuentas (service_role): invitar (perfil nuevo inactivo por el 45 y después activo con su rol), activar,
  //    desactivar y volver a activar
  {
    const r = await flujo(d, [
      ['auth', `insert into auth.users (id, email) values ('${NUEVA}', 'nueva.ficticia@cali.gov.co')`],
      ['sql', activoDe(NUEVA)],
      ['service_role', `update public.profiles set email = 'nueva.ficticia@cali.gov.co', nombre = 'Persona Nueva', rol = 'enlace', dependencia_id = ${d.DEP.A}, activo = true where id = '${NUEVA}'`],
      ['sql', activoDe(NUEVA)],
      ['service_role', `update public.profiles set activo = true where id = '${P}'`],
      ['service_role', `update public.profiles set activo = false where id = '${P}'`],
      ['service_role', `update public.profiles set activo = true where id = '${P}'`],
      ['sql', activoDe(P)]
    ]);
    chk('45 sigue: la cuenta que crea Auth nace inactiva', r[1], valor(false));
    chk('gestion-cuentas invitar: service_role la activa con rol y dependencia', r[2], cambio(1));
    chk('gestion-cuentas invitar: queda activa', r[3], valor(true));
    chk('gestion-cuentas activar', r[4], cambio(1));
    chk('gestion-cuentas desactivar', r[5], cambio(1));
    chk('gestion-cuentas volver a activar', r[6], cambio(1));
    chk('gestion-cuentas: queda activa', r[7], valor(true));
  }
  // 5. Dueño de la base y otros roles
  {
    const r = await flujo(d, [
      ['sql', `update public.profiles set activo = true where id = '${P}'`],
      ['supabase_admin', `update public.profiles set activo = true where id = '${U.intruso[0]}'`],
      ['datic_admin', `update public.profiles set activo = false where id = '${P}'`],
      ['datic_admin', `update public.profiles set activo = true where id = '${P}'`],
      ['rol_ajeno', `update public.profiles set activo = false where id = '${P}'`],
      ['rol_ajeno', `update public.profiles set activo = true where id = '${P}'`],
      ['sql', activoDe(P)]
    ]);
    chk('postgres (SQL Editor) activa', r[0], cambio(1));
    chk('supabase_admin activa', r[1], cambio(1));
    chk('superusuario de una instalación propia desactiva', r[2], cambio(1));
    chk('superusuario de una instalación propia activa', r[3], cambio(1));
    chk('otro rol (sin ser superusuario) desactiva', r[4], cambio(1));
    chk('otro rol (sin ser superusuario) NO activa con el 48', r[5], E(cambio(1), rechazo));
    chk('otro rol: la cuenta queda activa (antes) / inactiva (con48)', r[6], E(valor(true), valor(false)));
  }
  // 5b. (Validación del 48) Desde una sesión de usuario (authenticated) no se puede cambiar de rol para pasar la guarda:
  //     authenticated no es miembro de service_role ni de postgres. Con PostgREST la sesión no ejecuta SET ROLE, pero sí
  //     podría llamar set_config por RPC si alguna función lo expusiera; aquí se prueba directo.
  {
    const r = await flujo(d, [
      ['admin', `select set_config('role', 'service_role', true)`],
      ['admin', `select set_config('role', 'postgres', true)`],
      ['admin', `set role service_role`],
      ['sql', activoDe(P)]
    ]);
    chk('authenticated no toma service_role con set_config', r[0], /permission denied to set role/);
    chk('authenticated no toma postgres con set_config', r[1], /permission denied to set role/);
    chk('authenticated no toma service_role con SET ROLE', r[2], /permission denied to set role/);
    chk('la cuenta preparada sigue inactiva', r[3], valor(false));
  }
  // 6. Enlace y cuentas inactivas: no tocan nada (RLS), antes y después
  {
    const r = await flujo(d, [
      ['enlA', `update public.profiles set rol = 'admin' where id = '${U.enlA[0]}'`],
      ['enlA', `update public.profiles set activo = true where id = '${P}'`],
      ['intruso', `update public.profiles set activo = true, rol = 'admin' where id = '${U.intruso[0]}'`],
      ['prep', `update public.profiles set activo = true where id = '${P}'`],
      ['anon', `update public.profiles set activo = true where id = '${P}'`],
      ['sql', `select count(*)::int as c from public.profiles where activo`]
    ]);
    chk('enlace no cambia su rol (RLS)', r[0], cambio(0));
    chk('enlace no activa otra cuenta (RLS)', r[1], cambio(0));
    chk('cuenta auto-registrada no se activa sola (RLS)', r[2], cambio(0));
    chk('cuenta preparada no se activa sola (RLS)', r[3], cambio(0));
    chk('anon no escribe profiles', r[4], rr => !!rr.error || rr.cambiadas === 0);
    chk('nadie quedó activo de más', r[5], valor(4));
  }
  // 7. La función del disparador no se llama a mano
  {
    const r = await flujo(d, [['admin', `select public.profiles_activar_guard()`]]);
    chk(
      'profiles_activar_guard no se llama a mano',
      r[0],
      // tras la reversa la función queda (sin uso) y sigue sin EXECUTE para authenticated
      E(/does not exist|permission denied for function/, /trigger functions can only be called as triggers|permission denied for function/)
    );
  }
}

/* ---- 1. Batería en las dos bases (y, con CE_PROBAR_COMO, cruzada) ---- */
const probarComo = process.env.CE_PROBAR_COMO;
for (const modo of ['antes', 'con48']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo ? (modo === 'antes' ? 'con48' : 'antes') : modo;
  await bateria(d);
  const lp = await d.exec(LECTURA_48);
  if (modo === 'antes') {
    eq(lp[2].rows[0], { estado_guarda: 'no existe', disparador_48: null }, 'lectura previa antes del 48: guarda «no existe»');
    eq(lp[3].rows.map(f => f.disparador), ['trg_audit_profiles'], 'lectura previa antes del 48: solo trg_audit_profiles');
  } else {
    eq(lp[2].rows[0], { estado_guarda: 'dejada por el 48', disparador_48: 'O' }, 'lectura previa después del 48');
    eq(lp[3].rows.map(f => f.disparador), ['trg_audit_profiles', 'trg_profiles_activar_guard'], 'lectura previa: los 2 disparadores');
  }
  eq(lp[1].rows[0].data_type, 'boolean', 'lectura previa (2): activo es boolean');
  eq(lp[6].rows.map(f => f.funcion.replace(/^public\./, '')), ['handle_new_user()'], 'lectura previa (7): solo handle_new_user escribe profiles');
  eq(lp[7].rows[0].puede_tomar_authenticated, true, 'lectura previa (8): postgres puede tomar authenticated en PGlite');
  await d.close();
}
if (LISTAR) {
  console.log(`Fallas (${FALLAS.length}):\n` + FALLAS.join('\n'));
  process.exit(FALLAS.length ? 1 : 0);
}
if (probarComo) {
  console.log(`activar-solo-por-funcion-48.test.mjs (CE_PROBAR_COMO=${probarComo}): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. El 48 sobre la base de hoy: verificación, repetición, reversa y volver a aplicar ---- */
const huella = async d =>
  (await d.query(`select ${HUELLA} as m from pg_proc where proname = 'profiles_activar_guard'`)).rows[0]?.m ?? null;
{
  const d = await nuevaBase('antes');
  const v1 = await ejecutarYVerificar(d, SCRIPT_48);
  eq(Object.values(v1).every(x => x === true), true, `48: todas las columnas de la verificación en true (${JSON.stringify(v1)})`);
  eq(Object.keys(v1).length, 6, '48: la verificación trae 6 columnas');
  eq(await huella(d), HUELLA_48, '48: huella de profiles_activar_guard');
  const perfiles = async () =>
    (await d.query(`select string_agg(id || ':' || rol || ':' || activo, ',' order by id) as p from public.profiles`)).rows[0].p;
  const p1 = await perfiles();
  const audit0 = (await d.query('select count(*)::int as c from public.audit_log')).rows[0].c;
  const v2 = await ejecutarYVerificar(d, SCRIPT_48);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 48: la verificación sigue en true');
  eq((await d.query(`select count(*)::int as c from pg_trigger where tgname = 'trg_profiles_activar_guard'`)).rows[0].c, 1, 'repetir el 48: un solo disparador');
  eq(await perfiles(), p1, 'el 48 no cambia perfiles');
  eq((await d.query('select count(*)::int as c from public.audit_log')).rows[0].c, audit0, 'el 48 no deja filas de auditoría');
  eq((await d.query(`select count(*)::int as c from pg_class where relname = 'ce48_autoprueba'`)).rows[0].c, 0, 'la tabla de la autoprueba no queda');
  eq((await d.query(`select current_user as u`)).rows[0].u, 'postgres', 'la autoprueba deja el rol como estaba');

  const vd = await ejecutarYVerificar(d, DESHACER_48);
  eq(Object.values(vd).every(x => x === true), true, `deshacer_48: verificación en true (${JSON.stringify(vd)})`);
  modoBase = 'deshecho';
  modoEsperado = 'antes';
  await bateria(d);
  const vd2 = await ejecutarYVerificar(d, DESHACER_48);
  eq(Object.values(vd2).every(x => x === true), true, 'deshacer_48 repetido: verificación en true');

  const v3 = await ejecutarYVerificar(d, SCRIPT_48);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 48 tras la reversa: verificación en true');
  modoBase = 'reaplicado';
  modoEsperado = 'con48';
  await bateria(d);
  await d.close();
}

/* ---- 3. Mutación dentro de la prueba: sin el disparador (desactivado a mano), la batería con48 debe fallar ---- */
{
  const d = await nuevaBase('con48');
  await d.exec('alter table public.profiles disable trigger trg_profiles_activar_guard');
  modoBase = 'sin-disparador';
  modoEsperado = 'con48';
  let fallo = null;
  try {
    await bateria(d);
  } catch (e) {
    fallo = e.message;
  }
  ok(fallo && /O1: admin activa por UPDATE/.test(fallo), `sin el disparador la batería con48 falla (${fallo?.slice(0, 90)})`);
  await d.close();
}

/* ---- 4. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada ---- */
async function debeDetenerse(d, sql, patron, nombre) {
  const antes = (await d.query(`select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) as t from pg_trigger
                                  where tgrelid = 'public.profiles'::regclass`)).rows[0].t;
  let error = null;
  try {
    await d.exec(sql);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && patron.test(error), `${nombre}: se detiene (${error})`);
  eq(
    (await d.query(`select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) as t from pg_trigger
                      where tgrelid = 'public.profiles'::regclass`)).rows[0].t,
    antes,
    `${nombre}: disparadores de profiles sin cambios`
  );
}
{
  // 4a. Ya existe una función profiles_activar_guard distinta
  const d = await nuevaBase('antes');
  await d.exec(`create function public.profiles_activar_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d, SCRIPT_48, /Ya existe public.profiles_activar_guard y no es la de este script/, '4a');
  eq(await huella(d) === HUELLA_48, false, '4a: la función ajena no se reemplazó');
  await d.close();
}
{
  // 4b. Ya existe un disparador con ese nombre que usa otra función
  const d = await nuevaBase('antes');
  await d.exec(`create function public.otra_guarda() returns trigger language plpgsql as $$ begin return new; end $$;
                create trigger trg_profiles_activar_guard before update on public.profiles for each row execute function public.otra_guarda();`);
  await debeDetenerse(d, SCRIPT_48, /Ya existe un disparador trg_profiles_activar_guard en profiles que no es el de este script/, '4b');
  await d.close();
}
{
  // 4c. La reversa se detiene si el 48 no está aplicado o la función no es la suya
  const d = await nuevaBase('antes');
  await debeDetenerse(d, DESHACER_48, /el 48 no está aplicado/, '4c (sin el 48)');
  await d.close();
  const d2 = await nuevaBase('con48');
  await d2.exec(`create or replace function public.profiles_activar_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d2, DESHACER_48, /no es la del script 48/, '4c (función cambiada)');
  await d2.close();
}
{
  // 4d. Variante con CRLF y espacios al final de línea (como suelen quedar en producción): el 48 la acepta
  const d = await nuevaBase('con48');
  const src = (await d.query(`select prosrc from pg_proc where proname = 'profiles_activar_guard'`)).rows[0].prosrc;
  const prod = src.replace(/\n/g, ' \r\n');
  await d.exec(`create or replace function public.profiles_activar_guard() returns trigger language plpgsql set search_path = ''
    as $cuerpo$${prod}$cuerpo$;`);
  const v = await ejecutarYVerificar(d, SCRIPT_48);
  eq(Object.values(v).every(x => x === true), true, `4d: el 48 acepta su función con CRLF y espacios al final de línea (${JSON.stringify(v)})`);
  eq(await huella(d), HUELLA_48, '4d: huella normalizada igual con CRLF');
  await d.close();
}

console.log(`activar-solo-por-funcion-48.test.mjs: ${n} verificaciones OK`);
