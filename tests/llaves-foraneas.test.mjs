/* Scripts 32, 33 y 34 (llaves foráneas por pasos compatibles e índices; hoja de ruta, Fase 1, bloque B) en un
   PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   Se parte de la base de PRODUCCIÓN de hoy (el instalador sin 32, 33 ni 34, con datos escritos solo como texto,
   como lo hacen la app 2.x y la 3.0 publicadas) y se aplican los tres scripts uno por uno. Comprueba:
     32: columnas opcionales, llenado inicial (exacto, por nombre normalizado y sin pareja), disparadores al insertar
         y actualizar el texto, auditoría (cadena íntegra) y que se puede repetir sin cambiar nada;
     33: llaves validadas, rechazo de un id inexistente, filas sin pareja (id vacío) permitidas, repetible;
     34: índices (ninguna llave sin índice), sin duplicar uno que ya exista, repetible; y SALTA una tabla que no
         existe (pm_avisos es del script 24, que producción no tiene instalado a propósito), sin error;
     y que las políticas RLS y los permisos de las tablas no cambian y que las inserciones de la app (solo texto)
     siguen funcionando con cada rol.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, ejecutarYVerificar } from './ayuda-pglite.mjs';

const db = await abrirPglite('scripts 32 a 34 (llaves foráneas)');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const num = x => Number(x);

// ---------------------------------------------------------------------------------------------------------------
// 0. Base de producción de hoy: sin los scripts 32 a 34
// ---------------------------------------------------------------------------------------------------------------
await db.exec(instaladorSin(['32', '33', '34']));
eq((await db.query(`select count(*)::int as c from information_schema.columns where table_schema = 'public'
    and column_name in ('dependencia_id', 'ente_id') and table_name in ('historico_requerimientos', 'directorio', 'notificaciones', 'informes')`)).rows[0].c,
  0, 'la base de partida no tiene las columnas nuevas');

const U = {
  admin: ['00000000-0000-4000-8000-0000000000a1', 'admin'],
  ci: ['00000000-0000-4000-8000-0000000000a3', 'control_interno'],
  sec: ['00000000-0000-4000-8000-0000000000a4', 'secretario']
};
for (const [clave, [id, rol]] of Object.entries(U)) {
  await db.query('insert into auth.users (id, email) values ($1, $2)', [id, `${clave}.ficticio@ficticio.test`]);
  await db.query('update public.profiles set rol = $2, activo = true where id = $1', [id, rol]);
}
// Actuar como una cuenta (rol authenticated, auth.uid() y código de dos pasos), en una transacción que se deshace
async function como(quien, sql, params = []) {
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
    await db.exec('set local role authenticated');
    const r = await db.query(sql, params);
    await db.exec('rollback');
    return { filas: r.rows };
  } catch (e) {
    await db.exec('rollback');
    return { error: e.message, codigo: e.code };
  }
}

// Datos escritos como los escribe la app publicada: solo el texto
await db.exec(`
  insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad) values
    (2026, 'Secretaría de Salud Pública',      'Contraloría General de la República', 'A tiempo'),   -- exacto
    (2026, 'SECRETARIA DE SALUD PUBLICA ',     'contraloria general de la republica', 'A tiempo'),   -- nombre normalizado
    (2026, 'Departamento Administrativo de Gestión del Medio Ambiente', 'Personería de Bogotá D.C', 'A tiempo'), -- sin el (DAGMA)
    (2026, 'Entidad que no existe',            'Ente que no existe',                  'A tiempo'),   -- sin pareja
    (2026, 'Secretaría de Cultura',            null,                                  'A tiempo'),   -- ente vacío
    (2026, 'Secretaría de Seguridad y Justicia ', 'Otro',                             'A tiempo');   -- con espacio al final
  insert into public.directorio (organismo, cargo, nombre) values
    ('Secretaría de Cultura',            'Secretario(a)', 'Persona Inventada Uno'),
    ('secretaria de gobierno',           'Secretario(a)', 'Persona Inventada Dos'),
    ('Secretaría de Seguridad y Justicia', 'Secretario(a)', 'Persona Inventada Tres');
  insert into public.notificaciones (organismo, destinatario, plantilla, mensaje) values
    ('Secretaría de Cultura',  'Persona Inventada Uno', 'prueba', 'PRUEBA'),
    ('Texto libre sin pareja', 'Persona Inventada',     'prueba', 'PRUEBA');
  insert into public.informes (generado_por, alcance, vigencias, huella) values
    ('${U.admin[0]}', 'Todas las dependencias', '2026', 'huella-1'),
    ('${U.admin[0]}', 'Secretaría de Gobierno', '2026', 'huella-2'),
    ('${U.admin[0]}', 'Otra cosa',              '2026', 'huella-3');
`);
const dep = async nombre => num((await db.query('select id from public.dependencias where nombre = $1', [nombre])).rows[0].id);
const ente = async nombre => num((await db.query('select id from public.entes where nombre = $1', [nombre])).rows[0].id);
const D = {
  salud: await dep('Secretaría de Salud Pública'), cultura: await dep('Secretaría de Cultura'), gobierno: await dep('Secretaría de Gobierno'),
  dagma: await dep('Departamento Administrativo de Gestión del Medio Ambiente (DAGMA)'),
  seguridad: await dep('Secretaría de Seguridad y Justicia')
};
const E = { cgr: await ente('Contraloría General de la República'), pb: await ente('Personería de Bogotá D.C'), otro: await ente('Otro') };

// Fotografía de lo que NO debe cambiar: políticas RLS, permisos de las tablas y filas de auditoría ya escritas
const huellaSeguridad = async () => (await db.query(`select
  (select md5(string_agg(tablename || '|' || policyname || '|' || cmd || '|' || coalesce(qual, '') || '|' || coalesce(with_check, '') || '|' || roles::text, ';' order by tablename, policyname))
     from pg_policies where schemaname = 'public') as politicas,
  (select md5(string_agg(table_name || '|' || grantee || '|' || privilege_type, ';' order by table_name, grantee, privilege_type))
     from information_schema.role_table_grants where table_schema = 'public') as permisos,
  (select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relrowsecurity) as tablas_con_rls`)).rows[0];
const seguridadAntes = await huellaSeguridad();
const auditoriaAntes = num((await db.query('select count(*) as c from public.audit_log')).rows[0].c);
const hashAuditoriaAntes = (await db.query(`select md5(string_agg(hash, ',' order by id)) as h from public.audit_log`)).rows[0].h;
const dirAntes = (await db.query('select id, organismo, updated_at from public.directorio order by id')).rows;
ok(auditoriaAntes >= 3, 'la auditoría de partida tiene filas');

// ---------------------------------------------------------------------------------------------------------------
// 1. Script 32: columnas, llenado, disparadores
// ---------------------------------------------------------------------------------------------------------------
const s32 = leerScript('32_ids_dependencia_ente.sql');
const v32 = await ejecutarYVerificar(db, s32);
for (const k of ['columnas_opcionales', 'disparadores_instalados', 'validacion_directorio_encendida', 'funciones_cerradas'])
  eq(v32[k], true, `32 verificación: ${k}`);
// Cifras informativas: lo que quedó sin pareja
eq([v32.hist_organismo_sin_pareja, v32.hist_ente_sin_pareja, v32.directorio_sin_pareja, v32.notificaciones_sin_pareja, v32.informes_sin_pareja].map(num),
  [1, 1, 0, 1, 1], '32 verificación: filas sin pareja (histórico organismo y ente, directorio, notificaciones, informes)');

// Columnas: existen, son opcionales (admiten null), sin valor por defecto y sin llave todavía
{
  const c = (await db.query(`select table_name as t, column_name as c, is_nullable as nula, column_default as def from information_schema.columns
    where table_schema = 'public' and column_name in ('dependencia_id', 'ente_id')
      and table_name in ('historico_requerimientos', 'directorio', 'notificaciones', 'informes') order by 1, 2`)).rows;
  eq(c.map(x => `${x.t}.${x.c}`), ['directorio.dependencia_id', 'historico_requerimientos.dependencia_id', 'historico_requerimientos.ente_id',
    'informes.dependencia_id', 'notificaciones.dependencia_id'], '32: las cinco columnas');
  ok(c.every(x => x.nula === 'YES' && x.def === null), '32: opcionales y sin valor por defecto');
  eq(num((await db.query(`select count(*) as c from pg_constraint where contype = 'f' and conname like '%dependencia_id_fkey' and conrelid in
    ('public.historico_requerimientos'::regclass, 'public.directorio'::regclass, 'public.notificaciones'::regclass, 'public.informes'::regclass)`)).rows[0].c),
    0, '32 todavía no crea llaves');
}
// Llenado inicial
{
  const h = (await db.query(`select organismo, ente, dependencia_id, ente_id from public.historico_requerimientos order by id`)).rows;
  eq(h.map(x => [x.dependencia_id === null ? null : num(x.dependencia_id), x.ente_id === null ? null : num(x.ente_id)]),
    [[D.salud, E.cgr], [D.salud, E.cgr], [D.dagma, E.pb], [null, null], [D.cultura, null], [D.seguridad, E.otro]],
    '32 llenado del histórico (exacto, normalizado, sin el paréntesis, sin pareja, ente vacío, espacio al final)');
  eq(h.map(x => x.organismo)[1], 'SECRETARIA DE SALUD PUBLICA ', '32 no cambia el texto del histórico');
  const d = (await db.query(`select organismo, dependencia_id, updated_at from public.directorio order by id`)).rows;
  eq(d.map(x => num(x.dependencia_id)), [D.cultura, D.gobierno, D.seguridad], '32 llenado del directorio (incluye el nombre que org_oficial() devuelve con espacio al final)');
  eq(d.map(x => x.organismo), dirAntes.map(x => x.organismo), '32 no cambia el texto del directorio');
  eq(d.map(x => String(x.updated_at)), dirAntes.map(x => String(x.updated_at)), '32 no cambia updated_at del directorio');
  const nt = (await db.query(`select organismo, dependencia_id from public.notificaciones order by id`)).rows;
  eq(nt.map(x => x.dependencia_id === null ? null : num(x.dependencia_id)), [D.cultura, null], '32 llenado de las notificaciones');
  const inf = (await db.query(`select alcance, dependencia_id from public.informes order by id`)).rows;
  eq(inf.map(x => x.dependencia_id === null ? null : num(x.dependencia_id)), [null, D.gobierno, null], '32 llenado de los informes («Todas» queda vacío)');
}
// Equivalencia con org_oficial(): para cada variante, el id es el de la dependencia que org_oficial() señala
for (const t of ['Secretaría de Cultura', 'SECRETARIA DE CULTURA', 'secretaria  de   cultura', 'Secretaría de Gestión del Riesgo de Emergencias y Desastres',
  'departamento administrativo de gestion del medio ambiente dagma', 'Entidad que no existe', '', 'Todas las dependencias']) {
  const r = (await db.query(`select public.dependencia_id_de($1) as a,
    (select d.id from public.dependencias d where public.org_key(d.nombre) = public.org_key(public.org_oficial($1)) limit 1) as b`, [t])).rows[0];
  eq(r.a === null ? null : num(r.a), r.b === null ? null : num(r.b), `32: dependencia_id_de coincide con org_oficial() para «${t}»`);
}
// Dos dependencias con el mismo nombre normalizado: no se adivina (id vacío); el nombre exacto sigue funcionando
{
  await db.exec('begin');
  try {
    await db.exec(`insert into public.dependencias (nombre) values ('Secretaria de Cultura (copia de prueba)')`);
    const r = (await db.query(`select public.dependencia_id_de('secretaria de cultura') as variante, public.dependencia_id_de('Secretaría de Cultura') as exacta`)).rows[0];
    eq([r.variante, num(r.exacta)], [null, D.cultura], '32: con dos parejas por el nombre normalizado no asigna ninguna; la exacta sí');
  } finally {
    await db.exec('rollback');
  }
}
// La auditoría: el llenado del directorio quedó en la cadena (3 actualizaciones) y la cadena sigue íntegra
{
  const a = (await db.query(`select registro_id, cambios from public.audit_log where tabla = 'directorio' and accion = 'UPDATE' order by id`)).rows;
  eq(a.length, 3, '32: tres actualizaciones del directorio auditadas');
  ok(a.every(x => Object.keys(x.cambios).join() === 'dependencia_id'), '32: la auditoría solo registra el cambio de dependencia_id (no updated_at)');
  const v = await como('admin', 'select ok, total from public.verificar_cadena_auditoria()');
  eq(v.filas[0].ok, true, '32: verificar_cadena_auditoria() ok = true');
  ok(num(v.filas[0].total) >= auditoriaAntes + 3, '32: la cadena creció con las 3 actualizaciones');
  const previas = (await db.query(`select md5(string_agg(hash, ',' order by id)) as h from (select * from public.audit_log order by id limit ${auditoriaAntes}) x`)).rows[0].h;
  eq(previas, hashAuditoriaAntes, '32: las filas de auditoría que ya existían no se tocaron');
}
// Repetir el 32: sin error, mismo resultado y sin escribir nada más
{
  const antes = num((await db.query('select count(*) as c from public.audit_log')).rows[0].c);
  const v = await ejecutarYVerificar(db, s32);
  for (const k of ['columnas_opcionales', 'disparadores_instalados', 'validacion_directorio_encendida', 'funciones_cerradas']) eq(v[k], true, `32 repetido: ${k}`);
  eq(num((await db.query('select count(*) as c from public.audit_log')).rows[0].c), antes, '32 repetido: no agrega filas de auditoría');
}

// Disparadores (con el dueño de la base: lo que escribiría la carga del histórico)
{
  const q = async sql => (await db.query(sql)).rows;
  const id = x => (x === null ? null : num(x));
  await db.exec(`insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad)
    values (2026, 'secretaría de gobierno', 'CONTRALORIA GENERAL DE LA REPUBLICA', 'A tiempo'), (2026, 'Algo que no existe', 'Otro ente que no existe', 'A tiempo')`);
  let h = await q(`select dependencia_id, ente_id from public.historico_requerimientos order by id desc limit 2`);
  eq([id(h[1].dependencia_id), id(h[1].ente_id), id(h[0].dependencia_id), id(h[0].ente_id)], [D.gobierno, E.cgr, null, null], 'disparador: insertar solo el texto llena el id; sin pareja no da error');
  // Cambiar el texto recalcula; si el texto no tiene pareja el id queda vacío
  const ultimo = num((await q(`select max(id) as m from public.historico_requerimientos`))[0].m);
  await db.exec(`update public.historico_requerimientos set organismo = 'Secretaría de Cultura', ente = 'Personería de Bogotá D.C' where id = ${ultimo}`);
  h = await q(`select dependencia_id, ente_id from public.historico_requerimientos where id = ${ultimo}`);
  eq([id(h[0].dependencia_id), id(h[0].ente_id)], [D.cultura, E.pb], 'disparador: cambiar el texto recalcula el id');
  await db.exec(`update public.historico_requerimientos set organismo = 'Ya no existe', ente = 'Tampoco' where id = ${ultimo}`);
  h = await q(`select dependencia_id, ente_id from public.historico_requerimientos where id = ${ultimo}`);
  eq([id(h[0].dependencia_id), id(h[0].ente_id)], [null, null], 'disparador: un texto sin pareja deja el id vacío');
  // Si quien escribe pone el id (la app nueva), se respeta
  await db.exec(`update public.historico_requerimientos set dependencia_id = ${D.salud} where id = ${ultimo}`);
  await db.exec(`update public.historico_requerimientos set asunto = 'PRUEBA' where id = ${ultimo}`);
  h = await q(`select dependencia_id from public.historico_requerimientos where id = ${ultimo}`);
  eq(id(h[0].dependencia_id), D.salud, 'disparador: un id escrito por la app nueva se respeta y no se pisa al cambiar otra columna');
  // Directorio: la validación sigue rechazando una dependencia que no existe y el id sigue al texto
  const malo = await db.query(`insert into public.directorio (organismo, cargo, nombre) values ('Dependencia inexistente', 'Director(a)', 'Persona Inventada')`).catch(e => e);
  ok(malo instanceof Error && /no existe/.test(malo.message), 'directorio: la validación de la dependencia sigue igual');
  await db.exec(`insert into public.directorio (organismo, cargo, nombre) values ('SECRETARIA DE TURISMO', 'Director(a)', 'Persona Inventada Cuatro')`);
  const t = await dep('Secretaría de Turismo');
  eq(id((await q(`select dependencia_id from public.directorio where cargo = 'Director(a)'`))[0].dependencia_id), t, 'directorio: insertar con otra escritura llena el id');
  await db.exec(`update public.directorio set telefono = '573001234567' where cargo = 'Director(a)'`);
  eq(id((await q(`select dependencia_id from public.directorio where cargo = 'Director(a)'`))[0].dependencia_id), t, 'directorio: cambiar el teléfono no toca el id');
  await db.exec(`update public.directorio set organismo = 'Secretaría de Infraestructura' where cargo = 'Director(a)'`);
  eq(id((await q(`select dependencia_id from public.directorio where cargo = 'Director(a)'`))[0].dependencia_id), await dep('Secretaría de Infraestructura'), 'directorio: cambiar el texto recalcula el id');
  // Informes y notificaciones
  await db.exec(`insert into public.informes (generado_por, alcance, vigencias, huella) values ('${U.admin[0]}', 'secretaria de movilidad', '2026', 'h-4')`);
  eq(id((await q(`select dependencia_id from public.informes order by id desc limit 1`))[0].dependencia_id), await dep('Secretaría de Movilidad'), 'informes: insertar el alcance llena el id');
  await db.exec(`insert into public.notificaciones (organismo, plantilla, mensaje) values ('SECRETARÍA DE EDUCACIÓN', 'prueba', 'PRUEBA')`);
  eq(id((await q(`select dependencia_id from public.notificaciones order by id desc limit 1`))[0].dependencia_id), await dep('Secretaría de Educación'), 'notificaciones: insertar el organismo llena el id');
}
// Las funciones auxiliares no las puede llamar la API
{
  const r = await como('admin', `select public.dependencia_id_de('Secretaría de Cultura')`);
  ok(r.error && /permission denied/i.test(r.error), '32: authenticated no puede llamar dependencia_id_de');
}

// ---------------------------------------------------------------------------------------------------------------
// 2. Script 33: las llaves
// ---------------------------------------------------------------------------------------------------------------
const s33 = leerScript('33_llaves_dependencia_ente.sql');
const v33 = await ejecutarYVerificar(db, s33);
eq([v33.cinco_llaves_validadas, v33.ninguna_llave_sin_validar], [true, true], '33 verificación: llaves validadas');
ok(num(v33.hist_organismo_sin_pareja) >= 1, '33: las filas sin pareja existen y no impidieron validar');
{
  const k = (await db.query(`select conname, convalidated, pg_get_constraintdef(oid) as def from pg_constraint
    where contype = 'f' and conname in ('historico_requerimientos_dependencia_id_fkey', 'historico_requerimientos_ente_id_fkey',
      'directorio_dependencia_id_fkey', 'notificaciones_dependencia_id_fkey', 'informes_dependencia_id_fkey') order by conname`)).rows;
  eq(k.length, 5, '33: cinco llaves');
  ok(k.every(x => x.convalidated), '33: todas validadas');
  eq(k.find(x => x.conname === 'historico_requerimientos_ente_id_fkey').def, 'FOREIGN KEY (ente_id) REFERENCES entes(id)', '33: la llave del ente apunta a entes(id)');
  ok(k.filter(x => x.conname !== 'historico_requerimientos_ente_id_fkey').every(x => /REFERENCES dependencias\(id\)$/.test(x.def)), '33: las demás apuntan a dependencias(id)');
}
// Rechazo de un id que no existe y aceptación de null (también con el dueño y con los roles de la app)
{
  for (const [tabla, cols, vals] of [
    ['historico_requerimientos', 'vigencia, organismo, oportunidad, dependencia_id', `2026, 'X', 'A tiempo', 999999`],
    ['historico_requerimientos', 'vigencia, organismo, oportunidad, ente_id', `2026, 'X', 'A tiempo', 999999`],
    ['directorio', 'organismo, cargo, nombre, dependencia_id', `'Secretaría de Cultura', 'Otro cargo', 'Persona Inventada', 999999`],
    ['notificaciones', 'organismo, plantilla, mensaje, dependencia_id', `'X', 'p', 'm', 999999`],
    ['informes', 'generado_por, alcance, vigencias, huella, dependencia_id', `'${U.admin[0]}', 'X', '2026', 'h', 999999`]
  ]) {
    const e = await db.query(`insert into public.${tabla} (${cols}) values (${vals})`).catch(x => x);
    ok(e instanceof Error && e.code === '23503', `33: ${tabla} rechaza un id inexistente (${e.code ?? e})`);
  }
  const r = await como('ci', `insert into public.notificaciones (organismo, plantilla, mensaje, dependencia_id) values ('X', 'p', 'm', 999999)`);
  eq(r.codigo, '23503', '33: la llave también rechaza al rol control_interno');
  const bien = await db.query(`insert into public.historico_requerimientos (vigencia, organismo, oportunidad) values (2026, 'Sin pareja y sin id', 'A tiempo') returning dependencia_id`);
  eq(bien.rows[0].dependencia_id, null, '33: una fila con el id vacío (sin pareja) se acepta');
  // Una dependencia con filas que la usan no se puede borrar
  const del = await db.query(`delete from public.dependencias where id = ${D.cultura}`).catch(x => x);
  ok(del instanceof Error && del.code === '23503', '33: no se puede borrar una dependencia que las filas usan');
}
// Repetir el 33
{
  const v = await ejecutarYVerificar(db, s33);
  eq([v.cinco_llaves_validadas, v.ninguna_llave_sin_validar], [true, true], '33 repetido: sin error y sigue validado');
  eq(num((await db.query(`select count(*) as c from pg_constraint where contype = 'f' and conname in ('historico_requerimientos_dependencia_id_fkey', 'historico_requerimientos_ente_id_fkey', 'directorio_dependencia_id_fkey', 'notificaciones_dependencia_id_fkey', 'informes_dependencia_id_fkey')`)).rows[0].c), 5, '33 repetido: no duplica llaves');
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Script 34: índices
// ---------------------------------------------------------------------------------------------------------------
const s34 = leerScript('34_indices_llaves.sql');
const indices = async () => (await db.query(`select indexname from pg_indexes where schemaname = 'public' order by indexname`)).rows.map(x => x.indexname);
const antes34 = await indices();
// Un índice equivalente que ya existe con otro nombre: el 34 no debe crear un duplicado
await db.exec('create index indice_manual_notif on public.notificaciones (dependencia_id)');
const v34 = await ejecutarYVerificar(db, s34);
eq(v34.ninguna_llave_sin_indice, true, '34 verificación: ninguna llave sin índice');
const despues34 = await indices();
ok(!despues34.includes('idx_notificaciones_dependencia_id'), '34: no duplica un índice que ya cubre la columna');
const nuevos = despues34.filter(x => !antes34.includes(x));
eq(nuevos.length, 19, '34: crea los 18 índices que faltan (más el manual de la prueba, que ya cubría una columna)');
for (const esperado of ['idx_historico_requerimientos_dependencia_id', 'idx_historico_requerimientos_ente_id', 'idx_directorio_dependencia_id',
  'idx_informes_dependencia_id', 'idx_requerimientos_ente_id', 'idx_pm_acciones_hallazgo_id', 'idx_pm_prorrogas_plan_id', 'idx_pm_prorrogas_accion_id',
  'idx_pm_avisos_dependencia_id'])
  ok(despues34.includes(esperado), `34: existe ${esperado}`);
{
  const v = await ejecutarYVerificar(db, s34);
  eq(v.ninguna_llave_sin_indice, true, '34 repetido: sin error');
  eq(await indices(), despues34, '34 repetido: no crea nada más');
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Nada de seguridad cambió y la app publicada sigue escribiendo solo el texto
// ---------------------------------------------------------------------------------------------------------------
{
  const despues = await huellaSeguridad();
  eq(despues, seguridadAntes, 'las políticas RLS, los permisos de las tablas y las tablas con RLS no cambian con 32, 33 y 34');
  // admin guarda el directorio como lo hace la app (upsert por organismo y cargo, solo texto)
  const sql = `insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, 'Secretario(a)', 'Persona Inventada Cinco', '', '')
    on conflict (organismo, cargo) do update set nombre = excluded.nombre, telefono = excluded.telefono, correo = excluded.correo returning dependencia_id`;
  const a = await como('admin', sql, ['Secretaría de Gobierno']);
  ok(!a.error, `app: el administrador guarda el directorio (${a.error ?? ''})`);
  eq(num(a.filas[0].dependencia_id), D.gobierno, 'app: el upsert conserva el id de la dependencia');
  const c = await como('ci', `insert into public.notificaciones (organismo, destinatario, telefono, plantilla, n_items, canal, mensaje, correo)
    values ('Secretaría de Salud Pública', 'Persona Inventada', '', 'prueba', 1, 'correo', 'PRUEBA', '') returning dependencia_id`);
  ok(!c.error, `app: Control Interno registra una notificación solo con texto (${c.error ?? ''})`);
  eq(num(c.filas[0].dependencia_id), D.salud, 'app: la notificación recibe su dependencia_id');
  const d = await como('sec', `insert into public.informes (alcance, vigencias, corte, n_registros, huella) values ('Todas las dependencias', '2026', null, 10, 'h-5') returning dependencia_id`);
  ok(!d.error, `app: un secretario registra un informe general solo con texto (${d.error ?? ''})`);
  eq(d.filas[0].dependencia_id, null, 'app: «Todas las dependencias» queda sin dependencia_id');
  const e = await como('sec', `insert into public.informes (alcance, vigencias, corte, n_registros, huella) values ('Secretaría de Educación', '2026', null, 10, 'h-6') returning dependencia_id`);
  eq(num(e.filas[0].dependencia_id), await dep('Secretaría de Educación'), 'app: el informe de una dependencia recibe su dependencia_id');
  // quien no tenía permiso sigue sin tenerlo
  const f = await como('sec', `insert into public.directorio (organismo, cargo, nombre) values ('Secretaría de Gobierno', 'Otro', 'Persona Inventada')`);
  ok(f.error && /row-level security/.test(f.error), 'app: un secretario sigue sin poder escribir el directorio');
  const g = await como('sec', `insert into public.notificaciones (organismo, plantilla, mensaje) values ('X', 'p', 'm')`);
  ok(g.error && /row-level security/.test(g.error), 'app: un secretario sigue sin poder registrar notificaciones');
  // El histórico sigue leyéndose con la misma regla (por nombre)
  await db.exec(`update public.profiles set dependencia_id = ${D.salud} where id = '${U.sec[0]}'`);
  const h = await como('sec', `select count(*)::int as c from public.historico_requerimientos`);
  eq(h.filas[0].c, 1, 'app: un secretario ve solo el histórico cuyo organismo es exactamente el de su dependencia (por el nombre, igual que antes)');
  // La cadena de auditoría sigue íntegra después de todo
  const v = await como('admin', 'select ok from public.verificar_cadena_auditoria()');
  eq(v.filas[0].ok, true, 'al final: verificar_cadena_auditoria() ok = true');
}

await db.close();

// ---------------------------------------------------------------------------------------------------------------
// 5. Script 34 en una base SIN el script 24 (como producción, donde pm_avisos no existe a propósito)
// ---------------------------------------------------------------------------------------------------------------
{
  const db2 = await abrirPglite('script 34 sin pm_avisos');
  await db2.exec(instaladorSin(['24', '32', '33', '34']));
  eq((await db2.query(`select to_regclass('public.pm_avisos')::text as t`)).rows[0].t, null, '34 sin 24: la base de partida no tiene pm_avisos');
  await db2.exec(leerScript('32_ids_dependencia_ente.sql'));
  await db2.exec(leerScript('33_llaves_dependencia_ente.sql'));
  const idx2 = async () => (await db2.query(`select indexname from pg_indexes where schemaname = 'public' order by indexname`)).rows.map(x => x.indexname);
  const antes = await idx2();
  const e = await ejecutarYVerificar(db2, s34).catch(x => x);
  ok(!(e instanceof Error), `34 sin pm_avisos: corre sin error (${e instanceof Error ? e.message : ''})`);
  eq(e.ninguna_llave_sin_indice, true, '34 sin pm_avisos: ninguna llave sin índice');
  const despues = await idx2();
  const nuevos2 = despues.filter(x => !antes.includes(x));
  eq(nuevos2.length, 18, '34 sin pm_avisos: crea los 18 índices de las demás tablas');
  ok(!despues.includes('idx_pm_avisos_dependencia_id'), '34 sin pm_avisos: no hay índice de pm_avisos');
  ok(despues.includes('idx_pm_traslados_plan_id') && despues.includes('idx_requerimientos_ente_id'), '34 sin pm_avisos: sí están los de las demás tablas');
  eq(num((await db2.query(`select count(*) as c from pg_class where relname = 'pm_avisos'`)).rows[0].c), 0, '34 sin pm_avisos: no creó la tabla');
  // Repetible
  await ejecutarYVerificar(db2, s34);
  eq(await idx2(), despues, '34 sin pm_avisos repetido: no crea nada más');
  // Si después se instala el 24, volver a ejecutar el 34 crea también el índice de pm_avisos
  await db2.exec(leerScript('24_avisos_planes.sql'));
  const v = await ejecutarYVerificar(db2, s34);
  eq(v.ninguna_llave_sin_indice, true, '34 tras instalar el 24: ninguna llave sin índice');
  ok((await idx2()).includes('idx_pm_avisos_dependencia_id'), '34 tras instalar el 24: ya crea el índice de pm_avisos.dependencia_id');
  await db2.close();
}
console.log(`llaves-foraneas.test.mjs: ${n} verificaciones OK`);
