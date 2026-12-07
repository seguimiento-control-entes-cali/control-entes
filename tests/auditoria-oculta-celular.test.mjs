/* Script 41 (la auditoría deja de guardar el celular en claro; hoja de ruta, Fase 1, tarea C9) en un PostgreSQL real
   (PGlite), sin Supabase y con datos inventados.
   Se parte de la base de PRODUCCIÓN de hoy (el instalador sin el 41) y se comprueba:
     antes:   el problema se reproduce (el celular completo queda en audit_log.payload y en audit_log.cambios);
     después: las filas NUEVAS guardan solo los últimos 4 caracteres (payload y cambios) de directorio, dependencias y
              notificaciones, también cuando escribe una cuenta con rol «authenticated» (el disparador usa funciones a
              las que ese rol no tiene permiso); un cambio de celular sigue registrado; otras tablas y otras columnas
              quedan exactamente igual; las filas VIEJAS no cambian y la cadena sigue íntegra
              (verificar_cadena_auditoria() ok = true); se puede repetir sin cambiar nada;
     y las protecciones: una audit_trigger distinta a las conocidas, o una cadena ya rota, detienen el script SIN cambiar nada.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, ejecutarYVerificar } from './ayuda-pglite.mjs';

const db = await abrirPglite('script 41 (auditoría sin celular en claro)');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const SCRIPT_41 = leerScript('41_auditoria_oculta_celular.sql');
const md5Funcion = async (bd, nombre) => (await bd.query(
  `select md5(replace(prosrc, E'\\r', '')) as m from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`, [nombre])).rows[0]?.m ?? null;

const U = {
  admin: ['00000000-0000-4000-8000-0000000000a1', 'admin'],
  sec: ['00000000-0000-4000-8000-0000000000a4', 'secretario']
};
async function prepararUsuarios(bd) {
  for (const [clave, [id, rol]] of Object.entries(U)) {
    await bd.query('insert into auth.users (id, email) values ($1, $2)', [id, `${clave}.ficticio@ficticio.test`]);
    await bd.query('update public.profiles set rol = $2, activo = true where id = $1', [id, rol]);
  }
}
// Actuar como una cuenta (rol authenticated, auth.uid() y código de dos pasos). `guardar` = conservar los cambios.
async function como(quien, sql, { guardar = false } = {}) {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
    await db.exec('set local role authenticated');
    const r = await db.exec(sql); // exec admite varias órdenes; se devuelven las filas de la última
    await db.exec(guardar ? 'commit' : 'rollback');
    return { filas: r.at(-1)?.rows ?? [] };
  } catch (e) {
    await db.exec('rollback');
    return { error: e.message };
  }
}
const celularEnClaro = /57[0-9]{10}/;

// ---------------------------------------------------------------------------------------------------------------
// 0. Base de producción de hoy: sin el 41
// ---------------------------------------------------------------------------------------------------------------
await db.exec(instaladorSin(['41']));
await prepararUsuarios(db);
eq(await md5Funcion(db, 'ocultar_celular'), null, 'la base de partida no tiene ocultar_celular');
const huellaAntes = await md5Funcion(db, 'audit_trigger');
eq(huellaAntes, '393881e4d35b664361b821059390d094', 'la audit_trigger de partida es la de 01_schema.sql (huella conocida)');

// Datos escritos como los escribe la app publicada (con el celular completo)
await db.exec(`
  insert into public.directorio (organismo, cargo, nombre, telefono) values
    ('Secretaría de Cultura', 'Secretario(a)', 'Persona Inventada Uno', '3001112233');
  update public.dependencias set telefono = '573004445566' where nombre = 'Secretaría de Cultura';
  insert into public.notificaciones (organismo, destinatario, telefono, plantilla, mensaje) values
    ('Secretaría de Cultura', 'Persona Inventada Uno', '573001112233', 'prueba', 'PRUEBA');
`);
const viejas = (await db.query(`select id, hash, payload::text as p, cambios::text as c from public.audit_log order by id`)).rows;
ok(viejas.length >= 3, 'hay filas de auditoría de partida');
ok(viejas.some(f => celularEnClaro.test(f.p)), 'ANTES: el celular completo queda en audit_log.payload (el problema se reproduce)');
ok(viejas.some(f => celularEnClaro.test(f.c)), 'ANTES: el celular completo queda en audit_log.cambios (el problema se reproduce)');
const v0 = await como('admin', 'select ok from public.verificar_cadena_auditoria()');
eq(v0.filas[0].ok, true, 'ANTES: la cadena es íntegra');

// ---------------------------------------------------------------------------------------------------------------
// 1. Aplicar el 41
// ---------------------------------------------------------------------------------------------------------------
const ver = await ejecutarYVerificar(db, SCRIPT_41);
eq(Object.values(ver).every(x => x === true), true, `41: todas las columnas de la verificación en true (${JSON.stringify(ver)})`);
eq(Object.keys(ver).length, 6, '41: la verificación trae 6 columnas');
eq(await md5Funcion(db, 'audit_trigger'), '0c0e9f1d408a995e74c58cdc051665f8', '41: audit_trigger queda con la huella que el script anuncia');

// Las filas viejas no cambian (no se puede reescribir la auditoría) y la cadena sigue íntegra
const despuesViejas = (await db.query(`select id, hash, payload::text as p, cambios::text as c from public.audit_log where id <= $1 order by id`, [viejas.at(-1).id])).rows;
eq(despuesViejas, viejas, '41: ninguna fila vieja de audit_log cambió (los celulares ya guardados siguen ahí: decisión pendiente C9-b)');
const v1 = await como('admin', 'select ok, total from public.verificar_cadena_auditoria()');
eq(v1.filas[0].ok, true, '41: verificar_cadena_auditoria() ok = true con las filas viejas');

// ---------------------------------------------------------------------------------------------------------------
// 2. Escrituras nuevas, hechas por una cuenta real (rol authenticated): el celular ya no queda en claro
// ---------------------------------------------------------------------------------------------------------------
const maxViejo = viejas.at(-1).id;
const ins = await como('admin', `
  insert into public.directorio (organismo, cargo, nombre, telefono) values ('Secretaría de Gobierno', 'Secretario(a)', 'Persona Inventada Dos', '3009998877');
  insert into public.notificaciones (organismo, destinatario, telefono, plantilla, mensaje) values ('Secretaría de Gobierno', 'Persona Inventada Dos', '573009998877', 'prueba', 'PRUEBA');
  select 1 as listo`, { guardar: true });
eq(ins.error, undefined, 'una cuenta admin (rol authenticated) escribe el directorio y la bitácora con el 41 instalado: el disparador funciona sin que ese rol tenga permiso sobre las funciones nuevas');
const upd = await como('admin', `
  update public.directorio set telefono = '573007776655' where organismo = 'Secretaría de Gobierno';
  update public.directorio set nombre = 'Persona Inventada Dos Cambiada' where organismo = 'Secretaría de Gobierno';
  update public.dependencias set telefono = '573001230000' where nombre = 'Secretaría de Gobierno';
  select 1 as listo`, { guardar: true });
eq(upd.error, undefined, 'las actualizaciones por una cuenta real funcionan');

const nuevas = (await db.query(`select id, tabla, accion, usuario, payload, cambios, payload::text as p, cambios::text as c
                                  from public.audit_log where id > $1 order by id`, [maxViejo])).rows;
eq(nuevas.length, 5, 'hay 5 filas de auditoría nuevas (2 inserciones y 3 actualizaciones)');
eq(nuevas.some(f => celularEnClaro.test(f.p) || celularEnClaro.test(f.c)), false, 'DESPUÉS: ningún celular completo en payload ni en cambios de las filas nuevas');
eq(nuevas.every(f => f.usuario === U.admin[0]), true, 'el usuario de la auditoría sigue siendo el de la sesión (auth.uid())');

const dirIns = nuevas.find(f => f.tabla === 'directorio' && f.accion === 'INSERT');
eq(dirIns.payload.telefono, '********8877', 'directorio INSERT: payload.telefono = solo los últimos 4');
eq(dirIns.payload.nombre, 'Persona Inventada Dos', 'directorio INSERT: las demás columnas del payload quedan iguales');
const notifIns = nuevas.find(f => f.tabla === 'notificaciones');
eq(notifIns.payload.telefono, '********8877', 'notificaciones INSERT: payload.telefono oculto');
const dirCel = nuevas.find(f => f.tabla === 'directorio' && f.accion === 'UPDATE' && f.cambios.telefono);
eq(dirCel.cambios.telefono, { de: '********8877', a: '********6655' }, 'directorio UPDATE de celular: el cambio queda registrado (de/a ocultos)');
eq(dirCel.payload.telefono, '********6655', 'directorio UPDATE: payload.telefono oculto');
const dirNombre = nuevas.find(f => f.tabla === 'directorio' && f.accion === 'UPDATE' && !f.cambios.telefono);
ok(dirNombre && 'nombre' in dirNombre.cambios && !('telefono' in dirNombre.cambios), 'directorio UPDATE de otro campo: cambios sin la clave telefono');
const depUpd = nuevas.find(f => f.tabla === 'dependencias');
eq(depUpd.cambios.telefono, { de: '', a: '********0000' }, 'dependencias UPDATE: vacío sigue vacío («de») y el nuevo queda oculto («a»)');

// Un celular vacío sigue vacío; una tabla sin celular queda exactamente igual a la fila
await como('admin', `insert into public.directorio (organismo, cargo, nombre) values ('Secretaría de Cultura', 'Otro cargo', 'Persona Inventada Tres'); select 1 as listo`, { guardar: true });
const vacio = (await db.query(`select payload from public.audit_log where tabla = 'directorio' and payload->>'nombre' = 'Persona Inventada Tres'`)).rows[0];
eq(vacio.payload.telefono, '', 'celular vacío: sigue vacío en la auditoría');
await db.exec(`insert into public.entes (nombre) values ('Ente Inventado de Prueba')`);
const ente = (await db.query(`select a.payload = to_jsonb(e) as igual, a.cambios = '{}'::jsonb as sin_cambios
                                from public.audit_log a join public.entes e on e.id::text = a.registro_id
                               where a.tabla = 'entes' order by a.id desc limit 1`)).rows[0];
eq(ente, { igual: true, sin_cambios: true }, 'una tabla sin celular (entes): el payload es exactamente la fila, igual que antes del 41');

// La cadena sigue íntegra con filas viejas (en claro) y nuevas (ocultas) mezcladas
const v2 = await como('admin', 'select ok, total from public.verificar_cadena_auditoria()');
eq(v2.filas[0].ok, true, 'verificar_cadena_auditoria() ok = true con filas viejas y nuevas');
ok(Number(v2.filas[0].total) > viejas.length + 5, 'la cadena creció con las filas nuevas');

// ---------------------------------------------------------------------------------------------------------------
// 3. Las funciones auxiliares son privadas
// ---------------------------------------------------------------------------------------------------------------
for (const quien of ['admin', 'sec']) {
  const r = await como(quien, `select public.ocultar_celular('573001112233') as x`);
  ok(r.error && /permission denied/i.test(r.error), `${quien} (authenticated) no puede ejecutar ocultar_celular`);
  const r2 = await como(quien, `select public.audit_ocultar_celular('{"telefono":"573001112233"}'::jsonb) as x`);
  ok(r2.error && /permission denied/i.test(r2.error), `${quien} (authenticated) no puede ejecutar audit_ocultar_celular`);
}
eq((await db.query(`select ocultar_celular('573001112233') as a, ocultar_celular('123') as b, ocultar_celular('1234') as c`)).rows[0],
  { a: '********2233', b: '123', c: '1234' }, 'ocultar_celular: cadenas de 4 o menos caracteres quedan completas (no hay nada que ocultar)');

// ---------------------------------------------------------------------------------------------------------------
// 4. Repetir el 41 no cambia nada
// ---------------------------------------------------------------------------------------------------------------
const antesRepetir = (await db.query('select count(*)::int as c, max(id) as m from public.audit_log')).rows[0];
const ver2 = await ejecutarYVerificar(db, SCRIPT_41);
eq(Object.values(ver2).every(x => x === true), true, 'repetir el 41: la verificación sigue en true');
eq((await db.query('select count(*)::int as c, max(id) as m from public.audit_log')).rows[0], antesRepetir, 'repetir el 41: no agrega ni cambia filas de auditoría');
eq(await md5Funcion(db, 'audit_trigger'), '0c0e9f1d408a995e74c58cdc051665f8', 'repetir el 41: audit_trigger igual');
await db.close();

// ---------------------------------------------------------------------------------------------------------------
// 5. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada
// ---------------------------------------------------------------------------------------------------------------
{ // 5a. audit_trigger distinta a las versiones conocidas
  const bd = await abrirPglite('script 41, protección 5a');
  await bd.exec(instaladorSin(['41']));
  await bd.exec(`create or replace function public.audit_trigger() returns trigger language plpgsql security definer
    set search_path = public, extensions as $$ begin return coalesce(new, old); end $$;`);
  const huella = await md5Funcion(bd, 'audit_trigger');
  let error = null;
  try { await bd.exec(SCRIPT_41); } catch (e) { error = e.message; }
  await bd.exec('rollback'); // el script empieza con «begin»: tras el error la transacción queda abierta y se deshace aquí
  ok(error && /no coincide con ninguna versión esperada/.test(error), `5a: una audit_trigger distinta detiene el 41 (${error})`);
  eq(await md5Funcion(bd, 'audit_trigger'), huella, '5a: audit_trigger sin cambios');
  eq(await md5Funcion(bd, 'ocultar_celular'), null, '5a: no se creó ninguna función nueva (se deshizo todo)');
  await bd.close();
}
{ // 5b. cadena de auditoría ya rota antes del script
  const bd = await abrirPglite('script 41, protección 5b');
  await bd.exec(instaladorSin(['41']));
  await bd.exec(`insert into public.directorio (organismo, cargo, nombre, telefono) values ('Secretaría de Cultura', 'Secretario(a)', 'Persona Inventada Uno', '3001112233');
    alter table public.audit_log disable trigger trg_audit_immutable;
    update public.audit_log set usuario = 'alterado' where id = (select min(id) from public.audit_log);
    alter table public.audit_log enable trigger trg_audit_immutable;`);
  let error = null;
  try { await bd.exec(SCRIPT_41); } catch (e) { error = e.message; }
  await bd.exec('rollback'); // el script empieza con «begin»: tras el error la transacción queda abierta y se deshace aquí
  ok(error && /ya estaba rota/.test(error), `5b: una cadena ya rota detiene el 41 (${error})`);
  eq(await md5Funcion(bd, 'audit_trigger'), huellaAntes, '5b: audit_trigger sin cambios');
  eq(await md5Funcion(bd, 'ocultar_celular'), null, '5b: no se creó ninguna función nueva');
  await bd.close();
}

{ // 5c. audit_trigger igual en código pero con otros espacios en blanco: como está en PRODUCCIÓN (saltos de línea CRLF y un
  //     espacio en las líneas vacías; huella md5 sin CR 6b7cc704…, medida el 5-dic-2026). El 41 debe aceptarla y aplicarse.
  const bd = await abrirPglite('script 41, variante de producción 5c');
  await bd.exec(instaladorSin(['41']));
  const original = (await bd.query(`select prosrc from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_trigger'`)).rows[0].prosrc;
  const comoProduccion = original.replace(/\n\n/g, '\n \n').replace(/\n/g, '\r\n');
  await bd.exec(`create or replace function public.audit_trigger() returns trigger language plpgsql security definer
    set search_path = public, extensions as $$${comoProduccion}$$;`);
  eq(await md5Funcion(bd, 'audit_trigger'), '6b7cc7045ae279ac279a1f232617aecb', '5c: la variante reconstruida da la misma huella (sin CR) que la audit_trigger de producción');
  eq((await bd.query(`select md5(prosrc) as m, length(prosrc)::int as l from pg_proc where proname = 'audit_trigger'`)).rows[0],
    { m: '70549170dc60a560f53b2935a58b0bd8', l: 1258 }, '5c: y también la misma huella cruda y el mismo largo (1258) que producción');
  const verProd = await ejecutarYVerificar(bd, SCRIPT_41);
  eq(Object.values(verProd).every(x => x === true), true, `5c: el 41 acepta la audit_trigger con espacios de producción y se aplica (${JSON.stringify(verProd)})`);
  eq(await md5Funcion(bd, 'audit_trigger'), '0c0e9f1d408a995e74c58cdc051665f8', '5c: queda la audit_trigger del 41, igual que en las demás bases');
  await bd.close();
}

{ // 5d. La guardia es estricta: un espacio metido DENTRO de un texto o entre palabras cambia el comportamiento y el 41 se detiene.
  //     (Con una guardia que ignorara todos los espacios, estas variantes pasarían.)
  const variantes = {
    'un espacio dentro de un literal («sis tema»)': o => o.replace("'sistema'", "'sis tema'"),
    'un espacio dentro de repeat(\'0 \', 64)': o => o.replace("repeat('0', 64)", "repeat('0 ', 64)"),
    'un comentario que se come la línea siguiente': o => o.replace('-- serializa la cadena\n', '-- serializa la cadena ')
  };
  for (const [nombre, cambiar] of Object.entries(variantes)) {
    const bd = await abrirPglite('script 41, protección 5d');
    await bd.exec(instaladorSin(['41']));
    const original = (await bd.query(`select prosrc from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_trigger'`)).rows[0].prosrc;
    const variante = cambiar(original);
    ok(variante !== original, `5d: la variante «${nombre}» realmente cambia la función`);
    await bd.exec(`create or replace function public.audit_trigger() returns trigger language plpgsql security definer
      set search_path = public, extensions as $$${variante}$$;`);
    let error = null;
    try { await bd.exec(SCRIPT_41); } catch (e) { error = e.message; }
    await bd.exec('rollback');
    ok(error && /no coincide con ninguna versión esperada/.test(error), `5d: ${nombre}: el 41 se detiene (${error})`);
    eq(await md5Funcion(bd, 'ocultar_celular'), null, `5d: ${nombre}: no se creó ninguna función nueva`);
    await bd.close();
  }
}

console.log(`auditoria-oculta-celular.test.mjs: ${n} verificaciones OK`);
