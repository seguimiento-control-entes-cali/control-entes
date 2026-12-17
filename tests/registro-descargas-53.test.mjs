/* Script 53 (registro de descargas: hallazgo S-3, «la auditoría no registra descargas») en un PostgreSQL real (PGlite),
   sin Supabase y con datos inventados. storage.objects se simula como en tests/soportes-por-dependencia-46.test.mjs: la
   tabla con RLS y, como en Supabase, authenticated con permisos de tabla sobre ella; las políticas de lectura son las del
   instalador (46 con el 49). La API de Storage real (URL firmadas) NO se simula: se prueba la función y la tabla.
   Qué se comprueba:
     · registrar_descarga solo registra objetos que la sesión PUEDE LEER según las políticas vigentes del depósito
       (admin ve todo; secretario y enlace, los soportes de su dependencia; nadie, los de otra; inactivo y anon, nada);
     · usuario y fecha los pone la base (no se pueden falsificar, ni por la función ni insertando directo);
     · cada registro entra a audit_log con la cadena SHA-256 íntegra; nadie de la app cambia ni borra registros;
     · la lectura del registro es solo para Super administrador, Alcalde y Control Interno;
     · verificación, repetición, reversa y volver a aplicar; protección ante una tabla con otras columnas.
   CE_PROBAR_COMO=antes corre la batería sobre la base SIN el 53: debe FALLAR (no existe la función).
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 53 (registro de descargas)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000053a1', 'admin', null, true],
  alcalde: ['00000000-0000-4000-8000-0000000053a2', 'alcalde', null, true],
  ci: ['00000000-0000-4000-8000-0000000053a3', 'control_interno', null, true],
  secA: ['00000000-0000-4000-8000-0000000053a4', 'secretario', 'A', true],
  enlB: ['00000000-0000-4000-8000-0000000053a5', 'enlace', 'B', true],
  inactivo: ['00000000-0000-4000-8000-0000000053a6', 'secretario', 'A', false]
};
const SCRIPT_53 = leerScript('53_registro_descargas.sql');
const DESHACER_53 = leerConsulta('deshacer_53.sql');
const LECTURA_53 = leerConsulta('lectura_previa_53.sql');
for (const [nombre, texto] of [['53', SCRIPT_53], ['deshacer_53', DESHACER_53], ['lectura_previa_53', LECTURA_53]]) {
  eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
}
const P = {
  reqA: '2026/2026EE00005301_1765000000001.pdf',
  reqB: '2026/2026EE00005302_1765000000002.pdf',
  huerfano: '2026/2026EE00005399_1765000000003.pdf'
};

async function nuevaBase(modo) {
  const d = await abrirPglite('script 53 (' + modo + ')');
  await d.exec(modo === 'antes' ? instaladorSin(['53', '55']) : leerScript('00_instalar_todo.sql'));
  await d.exec('grant select, insert, update, delete on storage.objects to authenticated');
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  const ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep, activo]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null,
      activo
    ]);
  }
  await d.exec(`
    select set_config('req.interno', '1', false);
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre, soporte_path, soporte_hash) values
      ('2026EE00005301', 2026, ${ente}, ${d.DEP.A}, 'PRUEBA · cerrado de A', '2026-10-01', '2026-10-22',
       'cerrado', '20261000053001', '2026-10-05', '${P.reqA}', '${'a'.repeat(64)}'),
      ('2026EE00005302', 2026, ${ente}, ${d.DEP.B}, 'PRUEBA · cerrado de B', '2026-10-01', '2026-10-22',
       'cerrado', '20261000053002', '2026-10-05', '${P.reqB}', '${'b'.repeat(64)}');
    insert into storage.objects (bucket_id, name, owner) values
      ('soportes', '${P.reqA}', null), ('soportes', '${P.reqB}', null), ('soportes', '${P.huerfano}', null),
      ('plantillas', 'oficio/PRUEBA.docx', null), ('respaldos', 'respaldo_2026-12-01_2300.json.gz', null);
    select set_config('req.interno', '', false);
  `);
  return d;
}

/* Un paso como una cuenta (aal2), como anon o como el SQL Editor ('sql'); devuelve {filas} o {error, codigo}. Confirma. */
async function como(d, quien, sql, params = []) {
  await d.exec('begin');
  try {
    if (quien !== 'sql') {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [quien === 'anon' ? '' : U[quien][0]]);
      await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
      await d.exec(`set local role ${quien === 'anon' ? 'anon' : 'authenticated'}`);
    }
    const r = await d.query(sql, params);
    await d.exec('commit');
    return { filas: r.rows };
  } catch (e) {
    await d.exec('rollback');
    return { error: e.message, codigo: e.code };
  }
}
const REG = `select public.registrar_descarga($1, $2) as id`;
const total = async d => (await d.query('select count(*)::int as n from public.descargas')).rows[0].n;
const CADENA = `select count(*) filter (where prev_hash <> coalesce(prev_calc, repeat('0', 64))
                           or hash <> public.audit_hash(coalesce(prev_calc, repeat('0', 64)), tabla, accion, registro_id,
                                                        usuario, created_at, payload, cambios))::int as rotos
  from (select a.*, lag(hash) over (order by id) as prev_calc from public.audit_log a) x`;

const MODO = process.env.CE_PROBAR_COMO === 'antes' ? 'antes' : 'con53';
{
  const d = await nuevaBase(MODO);
  const ok = async (quien, dep, ruta, msg) => {
    const r = await como(d, quien, REG, [dep, ruta]);
    eq(r.error ?? null, null, `${msg}: ${r.error}`);
    eq(typeof r.filas[0].id, 'number', `${msg}: devuelve el id`);
  };
  const niega = async (quien, dep, ruta, codigo, msg) => {
    const r = await como(d, quien, REG, [dep, ruta]);
    eq(r.codigo, codigo, `${msg}: se esperaba ${codigo} y salió ${r.codigo ?? 'sin error'} (${r.error ?? ''})`);
  };

  // Quién puede registrar qué (mismas reglas que la lectura del depósito)
  await ok('admin', 'soportes', P.reqB, 'el Super administrador registra cualquier soporte');
  await ok('admin', 'soportes', P.huerfano, 'el Super administrador registra un soporte sin registro (solo él lo ve)');
  await ok('ci', 'soportes', P.reqA, 'Control Interno registra un soporte registrado');
  await ok('alcalde', 'soportes', P.reqB, 'el Alcalde registra un soporte registrado');
  await ok('secA', 'soportes', P.reqA, 'el secretario de A registra el soporte de A');
  await niega('secA', 'soportes', P.reqB, '42501', 'el secretario de A NO registra el soporte de B');
  await niega('secA', 'soportes', P.huerfano, '42501', 'el secretario NO registra un soporte sin registro');
  await ok('enlB', 'soportes', P.reqB, 'el enlace de B registra el soporte de B');
  await niega('enlB', 'soportes', P.reqA, '42501', 'el enlace de B NO registra el soporte de A');
  await ok('enlB', 'plantillas', 'oficio/PRUEBA.docx', 'cualquier rol registra la plantilla (plantillas_leer)');
  await niega('secA', 'respaldos', 'respaldo_2026-12-01_2300.json.gz', '42501', 'el secretario NO registra una copia de seguridad');
  await ok('admin', 'respaldos', 'respaldo_2026-12-01_2300.json.gz', 'el Super administrador registra una copia de seguridad');
  await niega('admin', 'soportes', '2026/no-existe.pdf', '42501', 'un objeto que no existe se niega');
  await niega('admin', 'otro', P.reqA, '22023', 'un depósito fuera de la lista se niega');
  await niega('admin', 'soportes', 'x'.repeat(1025), '22023', 'una ruta de más de 1024 caracteres se niega');
  await niega('inactivo', 'soportes', P.reqA, '42501', 'una cuenta inactiva no registra');
  const anon = await como(d, 'anon', REG, ['plantillas', 'oficio/PRUEBA.docx']);
  eq(anon.codigo, '42501', `anon no puede ejecutar la función (${anon.error})`);
  eq(await total(d), 8, 'quedan exactamente las 8 descargas permitidas');

  // Usuario y fecha los pone la base
  const fila = (await d.query(`select usuario, creado from public.descargas where ruta = $1 and deposito = 'soportes' order by id limit 1`, [P.reqA])).rows[0];
  eq(fila.usuario, U.ci[0], 'el usuario de la fila es quien llamó');
  const directo = await como(d, 'secA', `insert into public.descargas (deposito, ruta) values ('soportes', $1) returning usuario`, [P.reqA]);
  eq(directo.filas?.[0]?.usuario, U.secA[0], 'insertar directo (mismas reglas) también sella el usuario de la sesión');
  const falso = await como(d, 'secA', `insert into public.descargas (deposito, ruta, usuario) values ('soportes', $1, $2)`, [P.reqA, U.admin[0]]);
  eq(falso.codigo, '42501', `no se puede escribir el usuario a mano (${falso.error})`);
  const fecha = await como(d, 'secA', `insert into public.descargas (deposito, ruta, creado) values ('soportes', $1, '2020-01-01')`, [P.reqA]);
  eq(fecha.codigo, '42501', `no se puede escribir la fecha a mano (${fecha.error})`);
  const ajeno = await como(d, 'secA', `insert into public.descargas (deposito, ruta) values ('soportes', $1)`, [P.reqB]);
  eq(ajeno.codigo, '42501', `insertar directo un objeto que no ve se niega por la política (${ajeno.error})`);
  eq(await total(d), 9, 'solo entró la inserción directa permitida');
  // El sello no depende solo de los permisos de columna: aun con un rol que puede escribir todas las columnas (el dueño,
  // con sesión simulada), usuario y fecha los reemplaza la base. Se deshace al final.
  {
    await d.exec('begin');
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.secA[0]]);
    const s = (await d.query(`insert into public.descargas (deposito, ruta, usuario, creado)
                                values ('soportes', $1, $2, '2020-01-01') returning usuario, creado`, [P.reqA, U.admin[0]])).rows[0];
    await d.exec('rollback');
    eq(s.usuario, U.secA[0], 'el disparador reemplaza el usuario escrito a mano por el de la sesión');
    eq(new Date(s.creado).getUTCFullYear() > 2020, true, 'el disparador reemplaza la fecha escrita a mano por now()');
  }

  // Nadie de la app cambia ni borra
  for (const quien of ['admin', 'secA']) {
    const up = await como(d, quien, `update public.descargas set ruta = 'x'`);
    eq(up.codigo, '42501', `${quien} no puede cambiar registros (${up.error})`);
    const del = await como(d, quien, `delete from public.descargas`);
    eq(del.codigo, '42501', `${quien} no puede borrar registros (${del.error})`);
  }

  // Quién lee el registro: supervisión, todo; secretario y enlace, solo lo suyo; inactivo, nada
  for (const [quien, esperado] of [['admin', 9], ['alcalde', 9], ['ci', 9], ['secA', 2], ['enlB', 2], ['inactivo', 0]]) {
    const r = await como(d, quien, 'select count(*)::int as n from public.descargas');
    eq(r.filas[0].n, esperado, `${quien} lee ${esperado} registros`);
  }
  const anonLee = await como(d, 'anon', 'select count(*) from public.descargas');
  eq(anonLee.codigo, '42501', 'anon no lee el registro');

  // Auditoría encadenada
  const aud = (await d.query(`select count(*)::int as n, count(distinct usuario)::int as u from public.audit_log where tabla = 'descargas'`)).rows[0];
  eq(aud.n, 9, 'cada descarga registrada está en audit_log');
  eq((await d.query(CADENA)).rows[0].rotos, 0, 'la cadena de auditoría sigue íntegra');
  await d.close();
}

if (MODO === 'con53') {
  // Sobre la base de hoy: aplicar, repetir, deshacer y volver a aplicar
  const d = await nuevaBase('antes');
  eq((await d.query(`select to_regprocedure('public.registrar_descarga(text,text)') is null as falta`)).rows[0].falta, true,
    'SIN el 53 no existe la función (no hay registro de descargas)');
  await d.exec(LECTURA_53);
  n++;
  const v = await ejecutarYVerificar(d, SCRIPT_53);
  eq(Object.values(v).every(x => x === true), true, `verificación del 53 sobre la base de hoy: ${JSON.stringify(v)}`);
  // En Supabase los privilegios por defecto dan todo a anon y authenticated sobre tablas y funciones nuevas: al repetir
  // el 53 con esos privilegios ya dados, la verificación debe seguir en true (el script los quita).
  await d.exec(`grant all on public.descargas to anon, authenticated; grant execute on function public.registrar_descarga(text, text) to anon;`);
  const v2 = await ejecutarYVerificar(d, SCRIPT_53);
  eq(Object.values(v2).every(x => x === true), true, `repetir el 53 (con privilegios de más): ${JSON.stringify(v2)}`);
  eq((await como(d, 'secA', REG, ['soportes', P.reqA])).error ?? null, null, 'tras repetir, registra');
  const rv = await ejecutarYVerificar(d, DESHACER_53);
  eq(Object.values(rv).every(x => x === true), true, `reversa: ${JSON.stringify(rv)}`);
  eq((await como(d, 'secA', REG, ['soportes', P.reqA])).codigo, '42501', 'con la reversa, la función queda sin permiso');
  const v3 = await ejecutarYVerificar(d, SCRIPT_53);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 53 tras la reversa');
  eq((await como(d, 'secA', REG, ['soportes', P.reqA])).error ?? null, null, 'aplicado de nuevo, registra');
  eq(await total(d), 2, 'dos registros en total (antes y después de la reversa)');
  eq((await d.query(CADENA)).rows[0].rotos, 0, 'cadena íntegra');
  await d.close();

  // Protección: una tabla public.descargas con otras columnas detiene el 53 sin cambiar nada
  const p = await nuevaBase('antes');
  await p.exec('create table public.descargas (id bigint primary key, otra text)');
  let error = '';
  try {
    await p.exec(SCRIPT_53);
  } catch (e) {
    error = e.message;
  }
  eq(/ya existe con otras columnas/.test(error), true, `el 53 se detiene ante una tabla ajena: ${error}`);
  await p.exec('rollback').catch(() => {});
  eq((await p.query(`select to_regprocedure('public.registrar_descarga(text,text)') is null as falta`)).rows[0].falta, true,
    'no creó la función (no cambió nada)');
  await p.close();
}

console.log(`OK script 53 (registro de descargas, ${MODO}): ${n} verificaciones`);
