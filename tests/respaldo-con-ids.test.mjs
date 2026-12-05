/* Copia de seguridad (formato 3) y restauración con los scripts 32, 33 y 34 instalados, en un PostgreSQL real (PGlite),
   sin Supabase y con datos inventados.
   Pregunta que responde: las columnas nuevas del script 32 (historico_requerimientos.dependencia_id y .ente_id,
   directorio.dependencia_id, notificaciones.dependencia_id, informes.dependencia_id) ¿viajan en la copia y la
   restauración las repone tal cual, sin que los disparadores del 32 ni las llaves del 33 fallen o cambien datos?
   Qué ejecuta de verdad: supabase/23 (respaldo_lote, como service_role), scripts/restaurar-respaldo.mjs y el SQL que
   este genera. Qué REPRODUCE (no ejecuta): el bucle de supabase/functions/respaldo/index.ts (Deno, no corre aquí);
   se comprueba que sus líneas clave siguen iguales en el archivo.
   Casos:
     A. Copia hecha DESPUÉS del 32 y 33 (ids llenos, vacíos y escritos por la app nueva) → daño → restauración: todas
        las tablas quedan idénticas, las llaves siguen validadas, los disparadores siguen encendidos y la cadena de
        auditoría íntegra.
     B. Copia hecha ANTES del 32 (como producción hasta hoy) restaurada con 32, 33 y 34 ya instalados: no falla ni
        viola ninguna llave; los ids quedan vacíos (los disparadores no corren al restaurar) y volver a ejecutar el 32
        los llena igual que antes (lo que dice docs/RESPALDOS.md, paso 5).
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { abrirPglite, instaladorSin, leerScript, ejecutarYVerificar, RAIZ } from './ayuda-pglite.mjs';

const db1 = await abrirPglite('copia y restauración con los scripts 32 a 34');
if (!db1) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const num = x => (x === null || x === undefined ? null : Number(x));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-respaldo-ids-'));
const RESTAURAR = path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs');
const funcionTs = fs.readFileSync(path.join(RAIZ, 'supabase', 'functions', 'respaldo', 'index.ts'), 'utf8');
const TABLAS = [...funcionTs.slice(funcionTs.indexOf('const TABLAS'), funcionTs.indexOf('];', funcionTs.indexOf('const TABLAS')))
  .matchAll(/\['(\w+)', '(\w+)'\]/g)].map(m => [m[1], m[2]]);
eq(TABLAS.length, 27, 'la función de copia lista 27 tablas');

// La reproducción del bucle de la función solo vale mientras estas líneas sigan así en el archivo
for (const linea of ["const prueba = await db.rpc('respaldo_lote'", "partes.push((data as string).trim().slice(1, -1))",
  "tablasTexto[t] = '[' + partes.join(',') + ']'", 'if (data === null) { existe = false; break; }',
  '...(version === 3 ? { tablas_texto: tablasTexto } : { tablas })'])
  ok(funcionTs.includes(linea), `index.ts conserva: ${linea}`);

const U = ['00000000-0000-4000-8000-0000000000a1', 'admin'];
async function poblar(db) {
  // Datos ficticios con decimales (tests/sql) y filas de la app, escritas SOLO como texto, como lo hace la app publicada
  await db.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'datos_ficticios_respaldo.sql'), 'utf8'));
  await db.query('insert into auth.users (id, email) values ($1, $2)', [U[0], 'admin.ficticio@cali.gov.co']);
  await db.query('update public.profiles set rol = $2, activo = true where id = $1', U);
  await db.exec(`
    insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, asunto) values
      (2026, 'Secretaría de Salud Pública',      'Contraloría General de la República', 'A tiempo', 'PRUEBA uno'),
      (2026, 'SECRETARIA DE SALUD PUBLICA ',     'contraloria general de la republica', 'A tiempo', 'PRUEBA dos, con coma y "comillas"'),
      (2026, 'Departamento Administrativo de Gestión del Medio Ambiente', 'Personería de Bogotá D.C', 'A tiempo', 'PRUEBA tres'),
      (2026, 'Entidad que no existe',            'Ente que no existe',                  'A tiempo', 'PRUEBA cuatro (sin pareja)'),
      (2026, 'Secretaría de Cultura',            null,                                  'A tiempo', 'PRUEBA cinco (ente vacío)');
    insert into public.directorio (organismo, cargo, nombre) values
      ('Secretaría de Cultura',  'Secretario(a)', 'Persona Inventada Uno'),
      ('secretaria de gobierno', 'Secretario(a)', 'Persona Inventada Dos');
    insert into public.notificaciones (organismo, destinatario, plantilla, mensaje) values
      ('Secretaría de Cultura',  'Persona Inventada Uno', 'prueba', 'PRUEBA'),
      ('Texto libre sin pareja', 'Persona Inventada',     'prueba', 'PRUEBA');
    insert into public.informes (generado_por, alcance, vigencias, huella) values
      ('${U[0]}', 'Todas las dependencias', '2026', 'huella-1'),
      ('${U[0]}', 'Secretaría de Gobierno', '2026', 'huella-2'),
      ('${U[0]}', 'Otra cosa',              '2026', 'huella-3');`);
}
const id = async (db, tabla, nombre) => num((await db.query(`select id from public.${tabla} where nombre = $1`, [nombre])).rows[0].id);

// Huella del contenido completo de cada tabla de la copia (cada columna, en texto jsonb: 100.00 y 100 son distintos)
async function huellaTablas(db) {
  const h = {};
  for (const [t, orden] of TABLAS) {
    const existe = (await db.query(`select to_regclass('public.${t}') is not null as e`)).rows[0].e;
    h[t] = existe
      ? (await db.query(`select count(*)::int as c, md5(coalesce(string_agg(to_jsonb(x)::text, '|' order by x.${orden}), '')) as m from public.${t} x`)).rows[0]
      : null;
  }
  return h;
}
const verificar = async db => { const r = await db.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'verificar_respaldo.sql'), 'utf8')); return r[r.length - 1].rows[0]; };

// La copia, como la arma la función "respaldo" en formato 3 (lotes de 3 filas para que se unan varios lotes)
async function hacerCopia(db, version32) {
  const tablasTexto = {}, conteo = {};
  await db.exec('set role service_role');
  try {
    for (const [t, orden] of TABLAS) {
      const partes = [];
      let filas = 0, existe = true;
      for (let desde = 0; ; desde += 3) {
        const data = (await db.query('select public.respaldo_lote($1, $2, $3, $4) as r', [t, orden, desde, 3])).rows[0].r;
        if (data === null) { existe = false; break; }
        const lote = JSON.parse(data);
        if (lote.length) partes.push(data.trim().slice(1, -1));
        filas += lote.length;
        if (lote.length < 3) break;
      }
      if (existe) { tablasTexto[t] = '[' + partes.join(',') + ']'; conteo[t] = filas; }
    }
  } finally { await db.exec('reset role'); }
  return { formato: 'control-entes-respaldo', version: 3, creado: '2026-12-04T12:00:00Z', creado_por: 'prueba ' + version32,
    orden_restauracion: TABLAS.map(([t]) => t), conteo, tablas_texto: tablasTexto, archivos: [] };
}
let nCopia = 0;
function restaurarSql(copia) {
  const archivo = path.join(tmp, `copia-${++nCopia}.json`), salida = path.join(tmp, `restaurar-${nCopia}.sql`);
  fs.writeFileSync(archivo, JSON.stringify(copia));
  const r = spawnSync(process.execPath, [RESTAURAR, archivo, '--salida', salida], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr); n++;
  return fs.readFileSync(salida, 'utf8');
}
// Daño: borra y cambia datos con los disparadores apagados (así los ids dañados no se corrigen solos)
const danar = db => db.exec(`
  begin; set local session_replication_role = replica;
  delete from public.historico_requerimientos where id in (select id from public.historico_requerimientos order by id limit 3);
  update public.historico_requerimientos set organismo = 'DAÑADO', dependencia_id = null, ente_id = null;
  delete from public.directorio; delete from public.notificaciones; delete from public.informes;
  update public.pm_hallazgos set cuantia = 1; delete from public.pm_avances;
  commit;`);
const nulos = async db => (await db.query(`select
  (select count(*) from public.historico_requerimientos where dependencia_id is null)::int as hd,
  (select count(*) from public.historico_requerimientos where ente_id is null)::int as he,
  (select count(*) from public.directorio where dependencia_id is null)::int as d,
  (select count(*) from public.notificaciones where dependencia_id is null)::int as nt,
  (select count(*) from public.informes where dependencia_id is null)::int as i`)).rows[0];
// Ningún id lleno apunta a algo que no exista (lo que vigilaría la llave; al restaurar la llave no se revisa)
const huerfanos = async db => num((await db.query(`select
  (select count(*) from public.historico_requerimientos h where h.dependencia_id is not null and not exists (select 1 from public.dependencias d where d.id = h.dependencia_id))
 +(select count(*) from public.historico_requerimientos h where h.ente_id is not null and not exists (select 1 from public.entes e where e.id = h.ente_id))
 +(select count(*) from public.directorio x where x.dependencia_id is not null and not exists (select 1 from public.dependencias d where d.id = x.dependencia_id))
 +(select count(*) from public.notificaciones x where x.dependencia_id is not null and not exists (select 1 from public.dependencias d where d.id = x.dependencia_id))
 +(select count(*) from public.informes x where x.dependencia_id is not null and not exists (select 1 from public.dependencias d where d.id = x.dependencia_id)) as c`)).rows[0].c);
const LLAVES = ['historico_requerimientos_dependencia_id_fkey', 'historico_requerimientos_ente_id_fkey', 'directorio_dependencia_id_fkey',
  'notificaciones_dependencia_id_fkey', 'informes_dependencia_id_fkey'];
const estadoLlavesYDisparadores = async db => (await db.query(`select
  (select count(*)::int from pg_constraint where contype = 'f' and convalidated and conname = any($1)) as llaves_validadas,
  (select count(*)::int from pg_trigger where not tgisinternal and tgenabled = 'O'
     and tgname in ('trg_hist_ids', 'trg_dir_ids', 'trg_notif_ids', 'trg_informes_ids', 'trg_dir_validar')) as disparadores_encendidos,
  current_setting('session_replication_role') as rol_replicacion`, [LLAVES])).rows[0];
const cadena = async db => { const v = await verificar(db); return [num(v.huellas_distintas), num(v.eslabones_rotos)]; };

// =====================================================================================================================
// A. Base con 32, 33 y 34 (instalador completo): copia → daño → restauración
// =====================================================================================================================
await db1.exec(leerScript('00_instalar_todo.sql'));
eq(num((await db1.query(`select count(*) as c from pg_constraint where conname = any($1) and convalidated`, [LLAVES])).rows[0].c), 5,
  'A: el instalador trae las 5 llaves del 33 validadas');
await poblar(db1);
const D1 = { cultura: await id(db1, 'dependencias', 'Secretaría de Cultura'), gobierno: await id(db1, 'dependencias', 'Secretaría de Gobierno') };
const E1 = { otro: await id(db1, 'entes', 'Otro') };
// Una fila escrita por la app nueva: el id viene escrito y no coincide con el texto (el disparador lo respeta)
await db1.exec(`insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, asunto, dependencia_id, ente_id)
  values (2026, 'Texto que no empareja', 'Otro texto', 'A tiempo', 'PRUEBA id escrito por la app nueva', ${D1.gobierno}, ${E1.otro})`);
// Un cambio de texto posterior (el directorio pasa por auditoría y por el disparador del 32)
await db1.exec(`update public.directorio set organismo = 'Secretaría de Salud Pública' where nombre = 'Persona Inventada Dos'`);
{
  const nz = await nulos(db1);
  ok(nz.hd >= 1 && nz.he >= 1 && nz.nt >= 1 && nz.i >= 1, 'A: hay filas con id vacío (sin pareja o «Todas las dependencias») y filas con id lleno');
  ok(num((await db1.query(`select count(*) as c from public.historico_requerimientos where dependencia_id is not null`)).rows[0].c) >= 4, 'A: y filas con id lleno');
  eq(num((await db1.query(`select dependencia_id as c from public.historico_requerimientos where asunto like '%app nueva'`)).rows[0].c), D1.gobierno, 'A: el id escrito por la app nueva se respeta');
}
const antesA = await huellaTablas(db1);
const verAntesA = await verificar(db1);
eq([num(verAntesA.huellas_distintas), num(verAntesA.eslabones_rotos)], [0, 0], 'A: la cadena de auditoría de partida es íntegra');
ok(num(verAntesA.registros_auditoria) >= 10, 'A: la auditoría de partida tiene filas');
const copiaA = await hacerCopia(db1, 'con 32');
// Las columnas nuevas viajan en la copia, con su texto exacto (null incluido)
{
  const hist = JSON.parse(copiaA.tablas_texto.historico_requerimientos);
  ok(hist.length === 6 && hist.every(f => 'dependencia_id' in f && 'ente_id' in f), 'A: la copia del histórico trae dependencia_id y ente_id en cada fila');
  ok(hist.some(f => f.dependencia_id === null) && hist.some(f => typeof f.dependencia_id === 'number'), 'A: la copia trae ids vacíos (null) y llenos');
  for (const t of ['directorio', 'notificaciones', 'informes'])
    ok(JSON.parse(copiaA.tablas_texto[t]).every(f => 'dependencia_id' in f), `A: la copia de ${t} trae dependencia_id en cada fila`);
  eq(JSON.parse(copiaA.tablas_texto.informes).map(f => f.dependencia_id === null), [true, false, true], 'A: «Todas las dependencias» y «Otra cosa» van con id null; «Secretaría de Gobierno» con id');
  const dir = JSON.parse(copiaA.tablas_texto.directorio);
  ok(dir.every(f => 'dependencia_id' in f), 'A: el directorio trae el id');
  ok(copiaA.tablas_texto.pm_hallazgos.includes('"cuantia":9876543210987654.32') && copiaA.tablas_texto.pm_hallazgos.includes('"cuantia":100.00'), 'A: los decimales exactos siguen en la copia');
  eq(Object.keys(copiaA.tablas_texto).length, 27, 'A: la copia trae las 27 tablas (la base tiene el script 24)');
}
const sqlA = restaurarSql(copiaA);
ok(sqlA.includes('set local session_replication_role = replica'), 'A: la restauración apaga los disparadores solo dentro de su transacción');
await danar(db1);
ok(JSON.stringify(await huellaTablas(db1)) !== JSON.stringify(antesA), 'A: el daño se nota (las huellas cambian)');
await db1.exec(sqlA); n++; // sin error: ni las llaves ni los disparadores lo impiden
eq(await huellaTablas(db1), antesA, 'A: después de restaurar, TODAS las tablas son idénticas (columna por columna, incluidos los ids)');
{
  const verDespues = await verificar(db1);
  eq([verDespues.registros_auditoria, verDespues.huellas_distintas, verDespues.eslabones_rotos, verDespues.huella_numeros, verDespues.huella_auditoria],
    [verAntesA.registros_auditoria, verAntesA.huellas_distintas, verAntesA.eslabones_rotos, verAntesA.huella_numeros, verAntesA.huella_auditoria],
    'A: tests/sql/verificar_respaldo.sql da lo mismo antes y después (cadena íntegra, mismas huellas)');
  eq(await estadoLlavesYDisparadores(db1), { llaves_validadas: 5, disparadores_encendidos: 5, rol_replicacion: 'origin' },
    'A: las 5 llaves siguen validadas, los 5 disparadores encendidos y la sesión vuelve a la normalidad');
  eq(await huerfanos(db1), 0, 'A: ningún id restaurado apunta a algo que no existe');
  eq(num((await db1.query(`select count(*) as c from pg_constraint where contype = 'f' and not convalidated and connamespace = 'public'::regnamespace`)).rows[0].c), 0, 'A: ninguna llave sin validar');
}
// Y después de restaurar, todo sigue funcionando: contador, disparador y llave
{
  await db1.exec(`insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad, asunto)
    values (2026, 'secretaría de gobierno', 'CONTRALORIA GENERAL DE LA REPUBLICA', 'A tiempo', 'PRUEBA después de restaurar')`);
  const f = (await db1.query(`select id, dependencia_id, ente_id from public.historico_requerimientos where asunto = 'PRUEBA después de restaurar'`)).rows[0];
  const max = num((await db1.query(`select max(id) as m from public.historico_requerimientos where asunto <> 'PRUEBA después de restaurar'`)).rows[0].m);
  ok(num(f.id) > max, 'A: el contador de id del histórico continúa después del último restaurado');
  eq(num(f.dependencia_id), D1.gobierno, 'A: el disparador del 32 vuelve a llenar el id al insertar texto');
  const malo = await db1.query(`insert into public.historico_requerimientos (vigencia, organismo, oportunidad, dependencia_id) values (2026, 'x', 'A tiempo', 999999)`).catch(e => e);
  ok(malo instanceof Error && malo.code === '23503', 'A: la llave del 33 sigue rechazando un id que no existe (23503)');
}
// Restaurar solo una tabla con ids (--tablas) también funciona
{
  await db1.exec(`begin; set local session_replication_role = replica; update public.directorio set dependencia_id = null; commit;`);
  ok((await huellaTablas(db1)).directorio.m !== antesA.directorio.m, 'A: el daño al directorio se nota');
  const archivo = path.join(tmp, 'copia-parcial.json'), salida = path.join(tmp, 'restaurar-parcial.sql');
  fs.writeFileSync(archivo, JSON.stringify(copiaA));
  const r = spawnSync(process.execPath, [RESTAURAR, archivo, '--salida', salida, '--tablas', 'directorio'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr); n++;
  await db1.exec(fs.readFileSync(salida, 'utf8')); n++;
  eq((await huellaTablas(db1)).directorio, antesA.directorio, 'A: restaurar solo el directorio (--tablas) repone sus ids');
}

// =====================================================================================================================
// B. Producción hasta hoy (sin 24, 32, 33 ni 34): copia anterior al 32 restaurada con el 32, 33 y 34 ya instalados
// =====================================================================================================================
const db2 = await abrirPglite('copia y restauración con los scripts 32 a 34 (caso B)');
await db2.exec(instaladorSin(['24', '32', '33', '34']));
eq((await db2.query(`select to_regclass('public.pm_avisos') is null as falta`)).rows[0].falta, true, 'B: la base de partida no tiene pm_avisos (script 24), como producción');
eq(num((await db2.query(`select count(*) as c from information_schema.columns where table_schema = 'public' and column_name in ('dependencia_id', 'ente_id')
  and table_name in ('historico_requerimientos', 'directorio', 'notificaciones', 'informes')`)).rows[0].c), 0, 'B: sin las columnas del 32');
await poblar(db2);
const copiaB = await hacerCopia(db2, 'antes del 32');
eq(copiaB.orden_restauracion.length, 27, 'B: la lista de restauración sigue con las 27 tablas');
ok(!('pm_avisos' in copiaB.tablas_texto) && Object.keys(copiaB.tablas_texto).length === 26, 'B: la copia omite pm_avisos (la tabla no existe) y trae las 26 restantes');
ok(JSON.parse(copiaB.tablas_texto.historico_requerimientos).every(f => !('dependencia_id' in f) && !('ente_id' in f)), 'B: la copia anterior al 32 no trae las columnas nuevas');
// Se instalan 32, 33 y 34 (como se hizo en producción) y se guarda cómo quedan los ids
const s32 = leerScript('32_ids_dependencia_ente.sql');
await db2.exec(s32);
await db2.exec(leerScript('33_llaves_dependencia_ente.sql'));
const v34 = await ejecutarYVerificar(db2, leerScript('34_indices_llaves.sql'));
eq(v34.ninguna_llave_sin_indice, true, 'B: el 34 se ejecuta sin pm_avisos');
const conIds = await huellaTablas(db2);
const nulosConIds = await nulos(db2);
const sqlB = restaurarSql(copiaB);
ok(!sqlB.includes('pm_avisos'), 'B: el SQL de restauración no nombra pm_avisos');
await danar(db2);
await db2.exec(sqlB); n++; // sin error
{
  eq(await estadoLlavesYDisparadores(db2), { llaves_validadas: 5, disparadores_encendidos: 5, rol_replicacion: 'origin' },
    'B: tras restaurar la copia vieja, las 5 llaves siguen validadas y los disparadores encendidos');
  eq(await huerfanos(db2), 0, 'B: ningún id apunta a algo inexistente');
  eq(await nulos(db2), { hd: 5, he: 5, d: 2, nt: 2, i: 3 }, 'B: los ids quedan vacíos (la copia no los traía y los disparadores no corren al restaurar)');
  const t = await huellaTablas(db2);
  for (const [tabla] of TABLAS)
    if (!['historico_requerimientos', 'directorio', 'notificaciones', 'informes'].includes(tabla) && t[tabla])
      eq(t[tabla].c, copiaB.conteo[tabla], `B: ${tabla} recupera las filas de la copia`);
  eq(t.historico_requerimientos.c, 5, 'B: el histórico recupera sus 5 filas');
  eq((await db2.query(`select organismo from public.historico_requerimientos order by id`)).rows.map(x => x.organismo)[1], 'SECRETARIA DE SALUD PUBLICA ', 'B: el texto del histórico vuelve igual (con su espacio final)');
  eq(await cadena(db2), [0, 0], 'B: la cadena de auditoría sigue íntegra');
}
// Paso 5 de docs/RESPALDOS.md: volver a ejecutar el 32 llena los ids como estaban
const auditoriaAntes32 = num((await db2.query('select count(*) as c from public.audit_log')).rows[0].c);
await db2.exec(s32); n++;
{
  const t = await huellaTablas(db2);
  for (const tabla of ['historico_requerimientos', 'notificaciones', 'informes'])
    eq(t[tabla].m, conIds[tabla].m, `B: tras volver a ejecutar el 32, ${tabla} queda igual que antes`);
  // El directorio vuelve a tener sus ids; su huella puede diferir de la anterior solo por updated_at (la copia vieja lo trae igual): se compara con ese dato incluido
  eq(t.directorio.m, conIds.directorio.m, 'B: tras volver a ejecutar el 32, el directorio queda igual que antes (ids y updated_at)');
  eq(await nulos(db2), nulosConIds, 'B: mismos ids vacíos que antes (los que no tienen pareja)');
  eq(num((await db2.query('select count(*) as c from public.audit_log')).rows[0].c), auditoriaAntes32 + 2, 'B: el llenado del directorio agrega 2 filas a la auditoría (una por fila del directorio), como avisa docs/RESPALDOS.md');
  eq(await cadena(db2), [0, 0], 'B: la cadena de auditoría sigue íntegra después de volver a ejecutar el 32');
  eq(await estadoLlavesYDisparadores(db2), { llaves_validadas: 5, disparadores_encendidos: 5, rol_replicacion: 'origin' }, 'B: llaves y disparadores intactos');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`respaldo-con-ids.test.mjs: ${n} verificaciones OK`);
