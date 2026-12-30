/* Consultas de solo lectura de la hoja de ruta (bloque A) en un PostgreSQL real (PGlite), con datos inventados:
     supabase/consultas/medir_p20_nombres.sql   (P20: nombres escritos como texto que no emparejan con los catálogos)
     supabase/consultas/medir_p22_indices.sql   (P22: llaves foráneas sin índice)
   Comprueban que corren sin error, que sus cifras son las esperadas, que NO escriben nada (se ejecutan en una
   transacción de solo lectura y se compara una fotografía de todas las tablas antes y después) y que siguen
   funcionando después de aplicar los scripts 32, 33 y 34.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const db = await abrirPglite('consultas de medición P20 y P22');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const num = x => Number(x);

const P20 = leerConsulta('medir_p20_nombres.sql');
const P22 = leerConsulta('medir_p22_indices.sql');

// --- 1. Son un único «select»: sin instrucciones que escriban (se quitan los comentarios antes de revisar)
for (const [nombre, sql] of [['medir_p20_nombres.sql', P20], ['medir_p22_indices.sql', P22]]) {
  const codigo = sql.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
  ok(!/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|vacuum|reindex|call|do)\b/i.test(codigo), `${nombre}: no trae instrucciones que escriban`);
  eq(codigo.trim().replace(/;\s*$/, '').includes(';'), false, `${nombre}: es una sola sentencia`);
  ok(/solo\s+lectura/i.test(sql.split('\n').slice(0, 6).join('\n')), `${nombre}: el encabezado explica que es de solo lectura`);
}

// --- 2. La base de producción de hoy (sin 32 a 34) con datos escritos solo como texto
// (el 51 tampoco: es posterior a la medición y agrega su propia llave con índice, plan_firmado_doc_id; ni el 66, que agrega
// dos llaves de req_avisos ya con índice: req_avisos_unico empieza por requerimiento_id e idx_req_avisos_dependencia)
await db.exec(instaladorSin(['32', '33', '34', '51', '66', '68', '69', '72']));
await db.exec(`
  insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad) values
    (2026, 'Secretaría de Salud Pública',      'Contraloría General de la República', 'A tiempo'),
    (2026, 'SECRETARIA DE SALUD PUBLICA ',     'contraloria general de la republica', 'A tiempo'),
    (2026, 'Departamento Administrativo de Gestión del Medio Ambiente', 'Personería de Bogotá D.C', 'A tiempo'),
    (2026, 'Entidad que no existe',            'Ente que no existe',                  'A tiempo'),
    (2026, 'Secretaría de Cultura',            null,                                  'A tiempo'),
    (2026, 'Secretaría de Seguridad y Justicia ', 'Otro',                             'A tiempo');
  insert into public.directorio (organismo, cargo, nombre) values
    ('Secretaría de Cultura',            'Secretario(a)', 'Persona Inventada Uno'),
    ('secretaria de gobierno',           'Secretario(a)', 'Persona Inventada Dos'),
    ('Secretaría de Seguridad y Justicia', 'Secretario(a)', 'Persona Inventada Tres');
  insert into public.notificaciones (organismo, destinatario, plantilla, mensaje) values
    ('Secretaría de Cultura',  'Persona Inventada Uno', 'prueba', 'PRUEBA'),
    ('Texto libre sin pareja', 'Persona Inventada',     'prueba', 'PRUEBA');
  insert into public.informes (generado_por, alcance, vigencias, huella) values
    ('00000000-0000-4000-8000-0000000000a1', 'Todas las dependencias', '2026', 'huella-1'),
    ('00000000-0000-4000-8000-0000000000a1', 'Secretaría de Gobierno', '2026', 'huella-2'),
    ('00000000-0000-4000-8000-0000000000a1', 'Otra cosa',              '2026', 'huella-3');
  insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion) values
    ('PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan sin ente', '2026-01-15');
`);

// Fotografía de todo el contenido: filas de cada tabla (md5 del contenido) y cadena de auditoría
async function fotografia() {
  const tablas = (await db.query(`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`)).rows.map(x => x.table_name);
  const f = {};
  for (const t of tablas) f[t] = (await db.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as h from public.${t} x`)).rows[0];
  return f;
}
// Ejecuta una consulta en una transacción de SOLO LECTURA: si escribiera algo, PostgreSQL la rechazaría
async function enSoloLectura(sql) {
  await db.exec('begin');
  try {
    await db.exec('set transaction read only');
    const r = await db.exec(sql);
    return r[r.length - 1].rows;
  } finally {
    await db.exec('rollback');
  }
}

// --- 3. P20: cifras esperadas sobre la base de hoy
const antes = await fotografia();
const filasP20 = await enSoloLectura(P20);
eq(await fotografia(), antes, 'P20: no cambió ninguna tabla');
const resumen = (tabla, columna) => Object.fromEntries(filasP20.filter(x => x.parte === 1 && x.tabla === tabla && x.columna === columna).map(x => [x.concepto, num(x.filas)]));
eq(resumen('historico_requerimientos', 'organismo'),
  { 'total de filas': 6, 'texto vacío o nulo': 0, exacta: 2, 'por org_oficial()': 3, 'SIN PAREJA': 1 }, 'P20: histórico.organismo');
eq(resumen('historico_requerimientos', 'ente'),
  { 'total de filas': 6, 'texto vacío o nulo': 1, exacta: 3, 'por org_key() (nombre normalizado)': 1, 'SIN PAREJA': 1 }, 'P20: histórico.ente');
eq(resumen('directorio', 'organismo'), { 'total de filas': 3, 'texto vacío o nulo': 0, exacta: 2, 'por org_oficial()': 1, 'SIN PAREJA': 0 }, 'P20: directorio.organismo');
eq(resumen('notificaciones', 'organismo'), { 'total de filas': 2, 'texto vacío o nulo': 0, exacta: 1, 'por org_oficial()': 0, 'SIN PAREJA': 1 }, 'P20: notificaciones.organismo');
eq(resumen('informes', 'alcance'),
  { 'total de filas': 3, 'texto vacío o nulo': 0, exacta: 1, 'por org_oficial()': 0, 'todas las dependencias (no aplica)': 1, 'SIN PAREJA': 1 }, 'P20: informes.alcance');
eq(resumen('pm_planes', 'contraloria'),
  { 'total de filas': 1, 'texto vacío o nulo': 0, exacta: 0, 'por org_key() (nombre normalizado)': 0, 'SIN PAREJA': 1 }, 'P20: pm_planes.contraloria');
eq(resumen('pm_planes', 'ente_id'), { 'planes sin ente_id (paso B7)': 1 }, 'P20: planes sin ente_id');
// La lista de lo que no empareja, con su cantidad
{
  const lista = filasP20.filter(x => x.parte === 2).map(x => `${x.tabla}.${x.columna}=${x.valor}:${num(x.filas)}`).sort();
  eq(lista, ['historico_requerimientos.ente=Ente que no existe:1', 'historico_requerimientos.organismo=Entidad que no existe:1',
    'informes.alcance=Otra cosa:1', 'notificaciones.organismo=Texto libre sin pareja:1', 'pm_planes.contraloria=Contraloría ficticia:1'].sort(), 'P20: lista de los que no emparejan');
  // org_oficial() devuelve el nombre del histórico aunque no sea una dependencia del catálogo: por eso la consulta muestra qué devuelve
  eq(filasP20.filter(x => x.parte === 2 && x.org_oficial_devuelve !== null).map(x => x.valor), ['Entidad que no existe'], 'P20: org_oficial() reconoce solo el texto que el histórico tiene (y no es una dependencia)');
}
// Las cifras de una columna suman su total (todo texto cae en una sola categoría)
for (const [t, c] of [['historico_requerimientos', 'organismo'], ['historico_requerimientos', 'ente'], ['directorio', 'organismo'], ['notificaciones', 'organismo'], ['informes', 'alcance']]) {
  const r = resumen(t, c);
  const { 'total de filas': total, ...resto } = r;
  eq(Object.values(resto).reduce((a, b) => a + b, 0), total, `P20: ${t}.${c} suma su total`);
}

// --- 4. P22: llaves sin índice en la base de hoy
const antes22 = await fotografia();
const filasP22 = await enSoloLectura(P22);
eq(await fotografia(), antes22, 'P22: no cambió ninguna tabla');
const faltan = estado => filasP22.filter(x => x.estado === estado).map(x => `${x.tabla}.${x.columnas}`).sort();
eq(faltan('SIN ÍNDICE'), ['alertas_log.requerimiento_id', 'archivo_documentos.requerimiento_id', 'pm_acciones.hallazgo_id', 'pm_avances.dependencia_id',
  'pm_avances.plan_id', 'pm_avisos.dependencia_id', 'pm_informes_avance.documento_id', 'pm_planes.ente_id', 'pm_planes.plan_origen_id', 'pm_traslados.plan_id',
  'profiles.dependencia_id', 'requerimientos.ente_id'], 'P22: llaves sin índice en la base de hoy');
eq(faltan('solo índice parcial'), ['pm_prorrogas.accion_id', 'pm_prorrogas.plan_id'], 'P22: llaves con solo un índice parcial');
ok(filasP22.some(x => x.estado === 'cubierta' && x.tabla === 'requerimientos' && x.columnas === 'dependencia_id' && x.indice === 'idx_req_dep'),
  'P22: reconoce una llave ya cubierta y dice con qué índice');
eq(filasP22[0].estado, 'SIN ÍNDICE', 'P22: primero salen las que no tienen índice');

// --- 5. Después de aplicar 32 y 33 las llaves nuevas aparecen sin índice; después del 34, ninguna
await db.exec(leerScript('32_ids_dependencia_ente.sql'));
await db.exec(leerScript('33_llaves_dependencia_ente.sql'));
{
  const p22 = await enSoloLectura(P22);
  eq(p22.filter(x => x.estado === 'SIN ÍNDICE').length, 17, 'P22 tras el 33: 12 + 5 llaves nuevas sin índice');
  const p20 = await enSoloLectura(P20);
  eq(p20.filter(x => x.parte === 2).length, 5, 'P20 tras el 32: la misma lista de lo que no empareja');
}
await db.exec(leerScript('34_indices_llaves.sql'));
{
  const p22 = await enSoloLectura(P22);
  eq(p22.filter(x => x.estado !== 'cubierta').length, 0, 'P22 tras el 34: todas las llaves cubiertas');
  eq(p22.length, 32, 'P22: 27 llaves de antes + 5 nuevas');
}

await db.close();
console.log(`medir-p20-p22.test.mjs: ${n} verificaciones OK`);
