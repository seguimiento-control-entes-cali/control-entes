/* Script 46 (hallazgo S-1 de docs/datic/SEGURIDAD.md §4.3) en un PostgreSQL real (PGlite), sin Supabase y con datos
   inventados. La misma batería se corre sobre DOS bases y cada escenario dice qué debe pasar en cada una:
     antes : el instalador SIN el 46 (la base de hoy): se REPRODUCE S-1 (un secretario de otra dependencia lee el PDF);
     con46 : el instalador completo: cada rol ve solo los soportes de los registros que ve por RLS (supervisión: todos los
             registrados; el Super administrador, también los huérfanos; cada cuenta, lo que ella misma subió).
   storage.objects se simula como en tests/rls.test.mjs (ayuda-pglite.mjs) y, como en Supabase, authenticated tiene
   permisos de tabla sobre storage.objects (tests/rls.test.mjs:355-356): la RLS decide qué filas. La API de Storage real
   (subir, listar, URL firmadas) NO se simula: aquí se prueba la política con SELECT/INSERT sobre storage.objects.
   CE_PROBAR_COMO=antes|con46 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   Además: lectura previa, protección (política desconocida: se detiene sin cambiar nada), repetición, reversa y volver a
   aplicar. Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 46 (soportes por dependencia)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000000b1', 'admin', null],
  alcalde: ['00000000-0000-4000-8000-0000000000b2', 'alcalde', null],
  ci: ['00000000-0000-4000-8000-0000000000b3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000000b4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000000b5', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-0000000000b6', 'secretario', 'B'],
  enlB: ['00000000-0000-4000-8000-0000000000b7', 'enlace', 'B'],
  enlSin: ['00000000-0000-4000-8000-0000000000b8', 'enlace', null],
  inactivo: ['00000000-0000-4000-8000-0000000000b9', 'secretario', 'A']
};
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const SCRIPT_46 = leerScript('46_soportes_por_dependencia.sql');
const DESHACER_46 = leerConsulta('deshacer_46.sql');
const LECTURA_46 = leerConsulta('lectura_previa_46.sql');
// El conector de Supabase rechaza toda orden que contenga la palabra (CLAUDE.md, regla de Supabase 6): ni en comentarios
for (const [nombre, texto] of [['46', SCRIPT_46], ['deshacer_46', DESHACER_46], ['lectura_previa_46', LECTURA_46]]) {
  eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
}

// Rutas como las arman la 3.0 y la 2.6.2 (requerimientos.ts:208-215; index.ts:662)
const P = {
  reqA: '2026/2026EE00004601_1765000000001.pdf',
  reqB: '2026/2026EE00004602_1765000000002.pdf',
  avA: `pm/${id(1)}/${id(21)}_1765000000003.pdf`,
  avB: `pm/${id(1)}/${id(22)}_1765000000004.pdf`,
  huerfano: '2026/2026EE00004699_1765000000005.pdf', // sin registro y sin dueño (subida vieja cuyo cierre falló)
  subidoEnlA: '2026/2026EE00004603_1765000000006.pdf' // sin registro, subido por el enlace de A
};
const TODOS = Object.values(P).sort();
const REGISTRADOS = [P.reqA, P.reqB, P.avA, P.avB].sort();

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 46 (' + modo + ')');
  // «antes» = sin el 46 y sin el 49; «con46» = sin el 49 (el estado justo después del 46). El 49 reescribe soportes_read con
  // (select …): la lectura previa, la verificación y la reversa del 46 ya no la reconocen (se detienen sin cambiar nada);
  // por eso, si se deshace el 46, antes se deshace el 49 (supabase/README.md).
  await d.exec(modo === 'antes' ? instaladorSin(['46', '49']) : instaladorSin(['49']));
  // Como en Supabase: authenticated tiene permisos de tabla sobre storage.objects y la RLS decide (rls.test.mjs:355-356)
  await d.exec('grant select, insert, update, delete on storage.objects to authenticated');
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  d.ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null,
      clave !== 'inactivo'
    ]);
  }
  // Sin usuario y con las marcas internas (como el SQL Editor): dos requerimientos cerrados con PDF (A y B), uno abierto
  // de A, un plan con una acción de A y otra de B, cada una con un avance con PDF, y los objetos del depósito.
  await d.exec(`
    select set_config('pm.interno', '1', false), set_config('req.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre, soporte_path, soporte_hash) values
      ('${id(901)}', '2026EE00004601', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · cerrado de A', '2026-10-01', '2026-10-22',
       'cerrado', '20261000046001', '2026-10-05', '${P.reqA}', '${'a'.repeat(64)}'),
      ('${id(902)}', '2026EE00004602', 2026, ${d.ente}, ${d.DEP.B}, 'PRUEBA · cerrado de B', '2026-10-01', '2026-10-22',
       'cerrado', '20261000046002', '2026-10-05', '${P.reqB}', '${'b'.repeat(64)}');
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${id(903)}', '2026EE00004603', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · abierto de A', '2026-10-01', '2026-10-22');
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${id(1)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan del 46', '2026-01-15', 'en_ejecucion');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz) values
      ('${id(11)}', '${id(1)}', '1', 'PRUEBA · hallazgo de A', ${d.DEP.A}, 'cinco_porques', 'Falta de lista de chequeo'),
      ('${id(12)}', '${id(1)}', '2', 'PRUEBA · hallazgo de B', ${d.DEP.B}, 'cinco_porques', 'Falta de lista de chequeo');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, cantidad, avance) values
      ('${id(21)}', '${id(1)}', '${id(11)}', ${d.DEP.A}, 'PRUEBA · acción de A', '2026-01-01', '2026-11-30', 100, 0),
      ('${id(22)}', '${id(1)}', '${id(12)}', ${d.DEP.B}, 'PRUEBA · acción de B', '2026-01-01', '2026-11-30', 100, 0);
    insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, soporte_path, soporte_hash) values
      ('${id(21)}', '${id(1)}', ${d.DEP.A}, '2026-06-30', 10, 'PRUEBA · avance de A con soporte', '${P.avA}', '${'c'.repeat(64)}'),
      ('${id(22)}', '${id(1)}', ${d.DEP.B}, '2026-06-30', 10, 'PRUEBA · avance de B con soporte', '${P.avB}', '${'d'.repeat(64)}');
    insert into storage.objects (bucket_id, name, owner) values
      ('soportes', '${P.reqA}', '${U.enlA[0]}'), ('soportes', '${P.reqB}', '${U.enlB[0]}'),
      ('soportes', '${P.avA}', '${U.secA[0]}'),  ('soportes', '${P.avB}', '${U.secB[0]}'),
      ('soportes', '${P.huerfano}', null),        ('soportes', '${P.subidoEnlA}', '${U.enlA[0]}'),
      ('plantillas', 'oficio/PRUEBA.docx', null);
    select set_config('pm.interno', '', false), set_config('req.interno', '', false);
  `);
  return d;
}

/* ---- Pasos: lista de [quien, sql, parámetros, aal]; 'sql' = sin usuario. Todo en UNA transacción que se deshace. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = [], aal = 'aal2'] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
          const r = await d.query(sql, params);
          res.push({ filas: r.rows });
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal })]);
          await d.exec('set local role authenticated');
          const r = await d.query(sql, params);
          res.push({ filas: r.rows });
        }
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
const E = (antes, con46) => ({ antes, con46 });
let modoBase = 'antes',
  modoEsperado = 'antes';
const LISTAR = !!process.env.CE_LISTAR_FALLAS;
const FALLAS = [];
function chk(nombre, real, esp) {
  const e = esp && typeof esp === 'object' && !Array.isArray(esp) && 'antes' in esp ? esp[modoEsperado] : esp;
  const pasa = (() => {
    try {
      assert.deepStrictEqual(real, e);
      return true;
    } catch {
      return false;
    }
  })();
  if (LISTAR && !pasa) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}`);
    return;
  }
  assert.ok(
    pasa,
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${JSON.stringify(e)} y se obtuvo ${JSON.stringify(real)}`
  );
  n++;
}
const LISTA = `select coalesce(array_agg(name order by name), '{}') as l from storage.objects where bucket_id = 'soportes'`;
const lista = r => (r.error ? 'ERROR: ' + r.error : r.filas[0].l);
const ve = r => (r.error ? 'ERROR: ' + r.error : r.filas[0].n);
const VE_UNO = `select count(*)::int as n from storage.objects where bucket_id = 'soportes' and name = $1`;

async function bateria(d) {
  let r;

  // ---------------- S-1 · lo que cada rol ve del depósito (listar) ----------------
  const vista = async (quien, aal) => lista((await flujo(d, [[quien, LISTA, [], aal]]))[0]);
  chk('Super administrador con código: todo, incluidos los huérfanos', await vista('admin'), TODOS);
  chk('Super administrador SIN código: nada (current_rol, script 27)', await vista('admin', 'aal1'), []);
  chk('Alcalde: todos (antes) / los de todos los registros, sin huérfanos (con46)', await vista('alcalde'), E(TODOS, REGISTRADOS));
  chk('Control Interno: todos (antes) / los de todos los registros (con46)', await vista('ci'), E(TODOS, REGISTRADOS));
  chk('S-1: secretario de A ve TODO el depósito (antes) / solo lo de A (con46)', await vista('secA'), E(TODOS, [P.reqA, P.avA].sort()));
  chk(
    'Enlace de A: lo de A y lo que él subió (con46)',
    await vista('enlA'),
    E(TODOS, [P.reqA, P.avA, P.subidoEnlA].sort())
  );
  chk('S-1: secretario de B ve TODO el depósito (antes) / solo lo de B (con46)', await vista('secB'), E(TODOS, [P.reqB, P.avB].sort()));
  chk('S-1: enlace sin dependencia ve TODO (antes) / nada (con46)', await vista('enlSin'), E(TODOS, []));
  chk('Cuenta inactiva: nada (sin rol)', await vista('inactivo'), []);
  chk('Otros depósitos no cambian: la plantilla la ve cualquier rol', lista((await flujo(d, [['secB', `select coalesce(array_agg(name), '{}') as l from storage.objects where bucket_id = 'plantillas'`]]))[0]), ['oficio/PRUEBA.docx']);

  // ---------------- S-1 · leer un PDF concreto (como createSignedUrl, que exige SELECT de esa fila) ----------------
  r = await flujo(d, [
    ['secB', VE_UNO, [P.reqA]],
    ['secB', VE_UNO, [P.avA]],
    ['enlB', VE_UNO, [P.reqA]],
    ['secA', VE_UNO, [P.reqA]],
    ['secA', VE_UNO, [P.avA]],
    ['secA', VE_UNO, [P.subidoEnlA]],
    ['enlA', VE_UNO, [P.huerfano]],
    ['ci', VE_UNO, [P.huerfano]],
    ['admin', VE_UNO, [P.huerfano]]
  ]);
  chk('S-1: el secretario de B lee la respuesta del requerimiento de A', ve(r[0]), E(1, 0));
  chk('S-1: el secretario de B lee el soporte del avance de A', ve(r[1]), E(1, 0));
  chk('S-1: el enlace de B lee la respuesta del requerimiento de A', ve(r[2]), E(1, 0));
  chk('El secretario de A lee la respuesta de su requerimiento', ve(r[3]), 1);
  chk('El secretario de A lee el soporte del avance de su dependencia', ve(r[4]), 1);
  chk('El secretario de A no lee lo que su enlace subió sin registrarlo (con46)', ve(r[5]), E(1, 0));
  chk('Un huérfano sin dueño no lo lee el enlace (con46)', ve(r[6]), E(1, 0));
  chk('Un huérfano no lo lee Control Interno (con46)', ve(r[7]), E(1, 0));
  chk('Un huérfano lo lee el Super administrador', ve(r[8]), 1);

  // ---------------- flujo normal: subir, cerrar con la función y que el compañero lo vea ----------------
  const nuevo = '2026/2026EE00004603_1765000000099.pdf';
  r = await flujo(d, [
    ['enlA', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, auth.uid())`, [nuevo]],
    ['enlA', VE_UNO, [nuevo]],
    ['secA', VE_UNO, [nuevo]],
    [
      'enlA',
      `select public.cerrar_requerimiento($1, '20261000046003', '2026-10-06', $2, $3)`,
      [id(903), nuevo, 'e'.repeat(64)]
    ],
    ['secA', VE_UNO, [nuevo]],
    ['alcalde', VE_UNO, [nuevo]],
    ['secB', VE_UNO, [nuevo]]
  ]);
  chk('El enlace sube el PDF (soportes_ins, sin cambios)', r[0].error ?? 'ok', 'ok');
  chk('Quien lo subió lo ve antes de registrar el cierre', ve(r[1]), 1);
  chk('El compañero de A todavía no lo ve: no hay registro (con46)', ve(r[2]), E(1, 0));
  chk('El enlace cierra el requerimiento con cerrar_requerimiento', r[3].error ?? 'ok', 'ok');
  chk('Cerrado: el secretario de A ya lo ve (el registro es de su dependencia)', ve(r[4]), 1);
  chk('Cerrado: el Alcalde lo ve', ve(r[5]), 1);
  chk('Cerrado: el secretario de B NO lo ve (con46)', ve(r[6]), E(1, 0));

  // ---------------- una cuenta que quedó sin rol no lee ni lo que ella misma subió (la condición exige rol) ----------
  const delInactivo = '2026/2026EE00004604_1765000000098.pdf';
  r = await flujo(d, [
    ['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, $2)`, [delInactivo, U.inactivo[0]]],
    ['inactivo', VE_UNO, [delInactivo]],
    ['sql', VE_UNO, [delInactivo]]
  ]);
  chk('Cuenta inactiva: no lee el PDF que ella subió cuando estaba activa', ve(r[1]), 0);
  chk('(control) el PDF de la cuenta inactiva sí existe', ve(r[2]), 1);

  // ---------------- lo que no cambia ----------------
  r = await flujo(d, [
    ['sql', `select count(*)::int as n from storage.objects where bucket_id = 'soportes'`],
    ['secB', `insert into storage.objects (bucket_id, name, owner) values ('soportes', '2026/otra_1.pdf', auth.uid())`],
    ['ci', `insert into storage.objects (bucket_id, name, owner) values ('soportes', 'pm/x/y_1.pdf', auth.uid())`],
    ['secA', `update storage.objects set name = name where bucket_id = 'soportes' returning name`],
    ['secA', `delete from storage.objects where bucket_id = 'soportes' returning name`]
  ]);
  chk('Sin usuario (SQL Editor, como la clave de servicio para la copia) se ven todos', ve(r[0]), 6);
  chk('El secretario sigue pudiendo subir (como hoy)', r[1].error ?? 'ok', 'ok');
  chk('Control Interno sigue sin poder subir soportes de avances (39:115-117)', /row-level security/.test(r[2].error ?? ''), true);
  chk('Nadie reemplaza objetos de soportes (no hay política de actualizar)', r[3].filas, []);
  chk('Nadie borra objetos de soportes (no hay política de borrar)', r[4].filas, []);
}

/* ---- Estado de soportes_read según la lectura previa ---- */
async function estadoLectura(d) {
  const lp = await d.exec(LECTURA_46);
  const pol = lp[1].rows;
  return {
    estado: pol.find(f => f.policyname === 'soportes_read').estado,
    otrasLimitadas: pol.filter(f => f.limita_a_su_deposito !== null).every(f => f.limita_a_su_deposito === true),
    columnas: lp[2].rows.length,
    indicesFaltan: [lp[4].rows[0].falta_idx_req, lp[4].rows[0].falta_idx_pm_av]
  };
}

// =====================================================================================================================
// 1. Batería en las dos bases (y, con CE_PROBAR_COMO, leída con las expectativas de la otra)
// =====================================================================================================================
const probarComo = process.env.CE_PROBAR_COMO;
for (const modo of ['antes', 'con46']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo || modo;
  await bateria(d);
  const lp = await estadoLectura(d);
  if (modo === 'antes') {
    eq(lp, { estado: 'antes del 46', otrasLimitadas: true, columnas: 3, indicesFaltan: [true, true] }, 'lectura previa antes del 46');
  } else {
    eq(lp, { estado: 'dejada por el 46', otrasLimitadas: true, columnas: 3, indicesFaltan: [false, false] }, 'lectura previa después del 46');
  }

  if (modo === 'antes') {
    // 2. Aplicar el 46 sobre la base de hoy: verificación en true y la batería ya da lo de con46
    const v = await ejecutarYVerificar(d, SCRIPT_46);
    eq(Object.values(v).every(x => x === true), true, 'el 46 sobre la base de hoy: verificación toda en true ' + JSON.stringify(v));
    const antesModo = modoEsperado;
    modoEsperado = probarComo ? antesModo : 'con46';
    modoBase = 'antes+46';
    await bateria(d);
    // 3. Repetirlo: idempotente
    const v2 = await ejecutarYVerificar(d, SCRIPT_46);
    eq(Object.values(v2).every(x => x === true), true, 'repetir el 46: verificación en true');
    // 4. Reversa: vuelve S-1 (condición del 01) y luego se aplica de nuevo
    const rv = await ejecutarYVerificar(d, DESHACER_46);
    eq(rv, { soportes_read_como_el_01: true }, 'deshacer_46: la política vuelve a la del 01');
    eq((await estadoLectura(d)).estado, 'antes del 46', 'tras la reversa, la lectura previa dice «antes del 46»');
    const rv2 = await ejecutarYVerificar(d, DESHACER_46);
    eq(rv2, { soportes_read_como_el_01: true }, 'deshacer_46 se puede repetir');
    const v3 = await ejecutarYVerificar(d, SCRIPT_46);
    eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 46 tras la reversa');
    // 5. Protección: si alguien cambió la política, el 46 y la reversa se detienen sin cambiar nada
    await d.exec(`alter policy soportes_read on storage.objects using (bucket_id = 'soportes')`);
    let msg = '';
    try {
      await d.exec(SCRIPT_46);
    } catch (e) {
      msg = e.message;
    }
    await d.exec('rollback').catch(() => {});
    eq(/no es la del script 01 ni la de este script/.test(msg), true, 'el 46 se detiene con una política desconocida: ' + msg);
    msg = '';
    try {
      await d.exec(DESHACER_46);
    } catch (e) {
      msg = e.message;
    }
    await d.exec('rollback').catch(() => {});
    eq(/no es la del script 46 ni la del 01/.test(msg), true, 'la reversa se detiene con una política desconocida: ' + msg);
    const q = (await d.query(`select qual from pg_policies where policyname = 'soportes_read'`)).rows[0].qual;
    eq(q, "(bucket_id = 'soportes'::text)", 'la política desconocida quedó como estaba (no se cambió nada)');
    eq((await estadoLectura(d)).estado, 'DESCONOCIDA', 'la lectura previa la marca «DESCONOCIDA»');
  }
  await d.close();
}

// Con el instalador completo (ya trae el 49, que envuelve soportes_read con (select …)): la reversa del 46 no reconoce la
// política y se detiene sin cambiar nada; por eso, para deshacer el 46, primero se deshace el 49.
if (!LISTAR) {
  const d = await abrirPglite('script 46 (con el 49)');
  await d.exec(leerScript('00_instalar_todo.sql'));
  const q0 = (await d.query(`select qual from pg_policies where policyname = 'soportes_read'`)).rows[0].qual;
  let msg = '';
  try {
    await d.exec(DESHACER_46);
  } catch (e) {
    msg = e.message;
  }
  await d.exec('rollback').catch(() => {});
  eq(/no es la del script 46 ni la del 01/.test(msg), true, 'con el 49 aplicado, la reversa del 46 se detiene: ' + msg);
  eq((await d.query(`select qual from pg_policies where policyname = 'soportes_read'`)).rows[0].qual, q0, 'y no cambia soportes_read');
  await d.exec(leerConsulta('deshacer_49.sql'));
  eq(Object.values(await ejecutarYVerificar(d, DESHACER_46)), [true], 'deshecho antes el 49, la reversa del 46 funciona');
  await d.close();
}

if (LISTAR) {
  console.log(FALLAS.length ? `FALLAS (${FALLAS.length}):\n  ` + FALLAS.join('\n  ') : 'Sin fallas');
  process.exit(FALLAS.length ? 1 : 0);
}
console.log(`OK script 46 (soportes por dependencia, S-1): ${n} verificaciones en PostgreSQL (PGlite)`);
