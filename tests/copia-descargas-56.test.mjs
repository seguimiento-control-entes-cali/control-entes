/* Script 56 y hallazgo AD-43: la tabla «descargas» (script 53) entra en la copia de seguridad y se restaura.
   PostgreSQL real (PGlite), sin Supabase y con datos inventados. A diferencia de respaldo-con-ids.test.mjs, aquí corre el
   CÓDIGO REAL de supabase/functions/respaldo/index.ts: se le quitan los tipos con Node, se cambia solo su import de
   supabase-js por un cliente simulado que habla con PGlite (como service_role) y se llama como lo hace la tarea programada.
     1. copia → daño → restauración, sin cifrar y cifrada: descargas idéntica (usuario y fecha originales), contador al día,
        cadena de auditoría íntegra y sin filas de auditoría de más;
     2. la misma copia en una base NUEVA (otro servidor): descargas llega completa;
     3. copia vieja sin la tabla: las descargas de la base quedan como estaban y se avisa;
     4. función nueva con la base sin el 56: la copia se hace igual, sin esa tabla y con aviso; con el 56, completa;
     5. base sin la tabla (sin el 53): la copia sigue; restaurar ahí una copia que sí la trae se detiene sin cambiar nada;
     6. el script: lectura previa, repetible, se niega ante una función desconocida, permisos y reversa.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { pathToFileURL } from 'node:url';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar, RAIZ } from './ayuda-pglite.mjs';
import { generar } from '../scripts/generar-instalador.mjs';

let db = await abrirPglite('script 56: descargas en la copia de seguridad');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };
const uno = async (d, sql, p) => (await d.query(sql, p)).rows[0];
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-copia-56-'));
const FRASE = 'frase de prueba ficticia, larga y sin valor real';
const S56 = leerScript('56_copia_incluye_descargas.sql');

// ---------------------------------------------------------------------------------------------------------------------
// La función real, con supabase-js y Deno simulados
// ---------------------------------------------------------------------------------------------------------------------
const DIR_FUNCION = path.join(RAIZ, 'supabase', 'functions', 'respaldo');
const entorno = { SUPABASE_URL: 'https://ficticio.test', SUPABASE_SERVICE_ROLE_KEY: 'sin-valor', RESUMEN_CLAVE: 'clave-de-prueba' };
let atender, baseActual, subidos;
// Supabase da a service_role todos los permisos sobre las tablas de public; PGlite no
async function conRol(sql, p) {
  await baseActual.exec('grant all on all tables in schema public to service_role; grant usage on all sequences in schema public to service_role; set role service_role');
  try { return { data: (await baseActual.query(sql, p)).rows, error: null }; }
  catch (e) { return { data: null, error: { message: e.message } }; }
  finally { await baseActual.exec('reset role'); }
}
const sinError = r => { assert.strictEqual(r.error, null); return r; }; // la función no mira el error de estas escrituras
globalThis.__clienteSimulado = () => ({
  rpc: async (f, a) => {
    assert.strictEqual(f, 'respaldo_lote');
    const r = await conRol('select public.respaldo_lote($1, $2, $3, $4) as r', [a.p_tabla, a.p_orden, a.p_desde, a.p_cantidad]);
    return r.error ? r : { data: r.data[0].r, error: null };
  },
  from: t => ({
    insert: async f => sinError(await conRol(`insert into public.${t} (${Object.keys(f).join(', ')}) values (${Object.keys(f).map((_, i) => '$' + (i + 1)).join(', ')})`, Object.values(f))),
    update: f => ({ eq: async (c, v) => sinError(await conRol(`update public.${t} set ${Object.keys(f).map((k, i) => `${k} = $${i + 1}`).join(', ')} where ${c} = ${Number(v)}`, Object.values(f))) })
  }),
  storage: { from: () => ({ upload: async (nombre, bytes) => { subidos.push({ nombre, bytes: Buffer.from(bytes) }); return { error: null }; }, list: async () => ({ data: [] }), remove: async () => ({}) }) }
});
globalThis.Deno = { env: { get: k => entorno[k] }, serve: f => { atender = f; } };
{
  const ts = fs.readFileSync(path.join(DIR_FUNCION, 'index.ts'), 'utf8');
  const IMPORTA = "import { createClient } from 'jsr:@supabase/supabase-js@2.45.4';";
  ok(ts.includes(IMPORTA), 'la función importa supabase-js en una sola línea conocida');
  const js = stripTypeScriptTypes(ts.replace(IMPORTA, 'const createClient = globalThis.__clienteSimulado;')
    .replace("'./cifrado.js'", `'${pathToFileURL(path.join(DIR_FUNCION, 'cifrado.js')).href}'`));
  const archivo = path.join(tmp, 'funcion-real.mjs');
  fs.writeFileSync(archivo, js);
  await import(pathToFileURL(archivo).href);
}
/** Llama a la función como la tarea programada y devuelve su respuesta y el archivo que subió. */
async function copiar(d, frase = '') {
  baseActual = d; subidos = []; entorno.RESPALDO_CLAVE = frase;
  const r = await atender(new Request('https://ficticio.test', { method: 'POST', headers: { 'x-cron-clave': 'clave-de-prueba' } }));
  const cuerpo = await r.json();
  assert.strictEqual(r.status, 200, JSON.stringify(cuerpo));
  assert.strictEqual(subidos.length, 1);
  return { cuerpo, bytes: subidos[0].bytes };
}
let nSql = 0;
function aSql(bytes, frase = '', ...args) {
  const archivo = path.join(tmp, `copia-${++nSql}.json.gz`), salida = path.join(tmp, `restaurar-${nSql}.sql`);
  fs.writeFileSync(archivo, bytes);
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'restaurar-respaldo.mjs'), archivo, '--salida', salida, ...args],
    { encoding: 'utf8', env: { ...process.env, RESPALDO_CLAVE: frase } });
  assert.strictEqual(r.status, 0, r.stderr);
  return fs.readFileSync(salida, 'utf8');
}
async function restaurar(d, sql) {
  const avisos = [];
  await d.exec(sql, { onNotice: a => avisos.push(`${a.severity}: ${a.message}`) });
  return avisos;
}

// ---------------------------------------------------------------------------------------------------------------------
// Datos ficticios y comprobaciones
// ---------------------------------------------------------------------------------------------------------------------
const ADMIN = '00000000-0000-4000-8000-0000000000a1', ENLACE = '00000000-0000-4000-8000-0000000000a2';
const descargar = (d, uid, deposito, ruta) => d.exec(`select set_config('request.jwt.claim.sub', '${uid}', false);
  insert into public.descargas (deposito, ruta) values ('${deposito}', '${ruta}');
  select set_config('request.jwt.claim.sub', '', false);`);
async function poblar(d) {
  await d.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'datos_ficticios_respaldo.sql'), 'utf8'));
  for (const [id, correo, rol] of [[ADMIN, 'admin.ficticio', 'admin'], [ENLACE, 'enlace.ficticio', 'enlace']]) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [id, correo + '@cali.gov.co']);
    await d.query('update public.profiles set rol = $2, activo = true where id = $1', [id, rol]);
  }
  await descargar(d, ADMIN, 'soportes', 'prueba/uno.pdf');
  await descargar(d, ENLACE, 'archivo', 'prueba/dos, con coma y «ñ».pdf');
  await descargar(d, ADMIN, 'respaldos', 'respaldo_2026-12-15_2300.json.gz');
  // Fechas viejas y con microsegundos: si al restaurar corriera el disparador que sella, se notaría
  await d.exec(`begin; set local session_replication_role = replica;
    update public.descargas set creado = timestamptz '2026-11-02 23:59:59.123456-05' + id * interval '1 day'; commit;`);
}
const descargas = async d => (await d.query('select id::int, deposito, ruta, usuario, creado::text from public.descargas order by id')).rows;
const huellas = async d => {
  const h = {};
  // config y eventos_sistema los escribe la propia función al terminar la copia
  for (const { t } of (await d.query(`select relname as t from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname not in ('config', 'eventos_sistema') order by 1`)).rows)
    h[t] = (await uno(d, `select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as m from public.${t} x`)).m;
  return h;
};
const cadena = async d => {
  const r = await d.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'verificar_respaldo.sql'), 'utf8'));
  const v = r[r.length - 1].rows[0];
  return { filas: Number(v.registros_auditoria), distintas: Number(v.huellas_distintas), rotos: Number(v.eslabones_rotos), huella: v.huella_auditoria };
};
const danar = d => d.exec(`begin; set local session_replication_role = replica;
  delete from public.descargas where id < 3; update public.descargas set usuario = '${ENLACE}', ruta = 'DAÑADA', creado = now();
  delete from public.audit_log where id > 5; update public.requerimientos set asunto = 'DAÑADO';
  select setval(pg_get_serial_sequence('public.descargas', 'id'), 1, false), setval(pg_get_serial_sequence('public.audit_log', 'id'), 1, false); commit;`);

// ---------------------------------------------------------------------------------------------------------------------
// 1 y 2. Copia → daño → restauración en la misma base y en una nueva, sin cifrar y cifrada
// ---------------------------------------------------------------------------------------------------------------------
await db.exec(leerScript('00_instalar_todo.sql'));
await poblar(db);
const ORIGINAL = await descargas(db), H0 = await huellas(db), C0 = await cadena(db);
eq([ORIGINAL.length, C0.distintas, C0.rotos], [3, 0, 0], 'de partida: 3 descargas y la cadena íntegra');
let copiaSinCifrar;
for (const [modo, frase] of [['sin cifrar', ''], ['cifrada', FRASE]]) {
  const { cuerpo, bytes } = await copiar(db, frase);
  eq([cuerpo.formato, cuerpo.cifrada, cuerpo.conteo.descargas], [3, !!frase, 3], `${modo}: la función copia las 3 descargas (formato 3)`);
  eq(Object.keys(cuerpo.conteo).sort(), [...Object.keys(H0), 'config', 'eventos_sistema'].sort(), `${modo}: la copia cuenta TODAS las tablas de la base`);
  eq(bytes.subarray(0, 6).toString() === 'CEAES1', !!frase, `${modo}: el archivo ${frase ? 'va' : 'no va'} cifrado`);
  if (!frase) copiaSinCifrar = JSON.parse(zlib.gunzipSync(bytes));
  const sql = aSql(bytes, frase);
  await danar(db);
  ok((await huellas(db)).descargas !== H0.descargas && (await cadena(db)).filas === 5, `${modo}: el daño se nota`);
  eq(await restaurar(db, sql), [], `${modo}: restaurar no da avisos (la copia trae todas las tablas)`);
  eq(await descargas(db), ORIGINAL, `${modo}: descargas vuelve igual, con su usuario y su fecha originales (no corrió descargas_sellar)`);
  eq(await huellas(db), H0, `${modo}: todas las tablas quedan idénticas`);
  eq(await cadena(db), C0, `${modo}: la cadena de auditoría queda íntegra y sin filas de más (no corrió trg_audit_descargas)`);
}
{
  const nueva = await abrirPglite('base nueva');
  await nueva.exec(leerScript('00_instalar_todo.sql'));
  eq(await restaurar(nueva, aSql(zlib.gzipSync(JSON.stringify(copiaSinCifrar)))), [], 'base nueva: se restaura sin avisos');
  eq(await descargas(nueva), ORIGINAL, 'base nueva (otro servidor): las descargas llegan completas');
  eq(await cadena(nueva), C0, 'base nueva: la cadena de auditoría es la del origen');
  await nueva.close();
}
// Después de restaurar, los disparadores siguen encendidos: la siguiente descarga se sella, se audita y toma el id que sigue
await descargar(db, ENLACE, 'soportes', 'prueba/despues.pdf');
{
  const u = (await descargas(db)).at(-1), c = await cadena(db);
  eq([u.id, u.usuario], [4, ENLACE], 'la siguiente descarga toma el id 4 y el usuario de la sesión');
  eq([c.filas, c.distintas, c.rotos], [C0.filas + 1, 0, 0], 'y queda en la auditoría, con la cadena íntegra');
}

// ---------------------------------------------------------------------------------------------------------------------
// 3. Copia vieja (anterior al 56): no trae la tabla
// ---------------------------------------------------------------------------------------------------------------------
{
  const vieja = structuredClone(copiaSinCifrar);
  delete vieja.tablas_texto.descargas; delete vieja.conteo.descargas;
  vieja.orden_restauracion = vieja.orden_restauracion.filter(t => t !== 'descargas');
  const antes = await descargas(db);
  const sql = aSql(zlib.gzipSync(JSON.stringify(vieja)));
  eq(await restaurar(db, sql), ['WARNING: La copia no trae estas tablas y quedan como estaban: descargas'], 'copia vieja: avisa qué tabla no trae');
  eq(await descargas(db), antes, 'copia vieja: las descargas de la base NO se pierden');
  const c = await cadena(db);
  eq([c.filas, c.distintas, c.rotos], [C0.filas, 0, 0], 'copia vieja: la auditoría vuelve a la de la copia, íntegra');
  // Y con la copia nueva, restaurar SOLO esa tabla
  const solo = aSql(zlib.gzipSync(JSON.stringify(copiaSinCifrar)), '', '--tablas', 'descargas');
  eq(await restaurar(db, solo), [], '--tablas descargas: sin avisos sobre las demás');
  eq(await descargas(db), ORIGINAL, '--tablas descargas: repone solo esa tabla');
}

// ---------------------------------------------------------------------------------------------------------------------
// 4 y 6. El script: lectura previa, protección, reversa; y la función nueva sobre una base sin el 56
// ---------------------------------------------------------------------------------------------------------------------
const previa = d => ejecutarYVerificar(d, leerConsulta('lectura_previa_56.sql'));
// El 60 amplía respaldo_lote (pm_motivos): el 56 se prueba tal cual sobre una base con el 56 y sin el 60, con los mismos datos
await db.close();
db = await abrirPglite('base con el 56 y sin el 60');
await db.exec(instaladorSin(['60', '66', '68', '69', '71', '72'])); // sin el 60, ni el 66 ni el 71 amplían la copia: se quitan también
await poblar(db);
const TODO = { lote_del_56: true, service_role_puede: true, usuarios_no_pueden: true, ninguna_tabla_fuera: true };
eq(await previa(db), { estado_lote: 'con el 56', descargas_existe: true, fuera_de_la_copia: null }, 'lectura previa con el 56 puesto');
await db.exec('grant execute on function public.respaldo_lote(text, text, integer, integer) to public, anon, authenticated; revoke execute on function public.respaldo_lote(text, text, integer, integer) from service_role;');
eq(await ejecutarYVerificar(db, S56), TODO, 'el 56 se puede repetir y deja los permisos correctos aunque alguien los hubiera cambiado');
for (let i = 0; i < 2; i++)
  eq(await ejecutarYVerificar(db, leerConsulta('deshacer_56.sql')), { lote_del_23: true, service_role_puede: true, usuarios_no_pueden: true }, 'la reversa deja la del 23 (y se puede repetir)');
eq(await previa(db), { estado_lote: 'antes del 56', descargas_existe: true, fuera_de_la_copia: 'descargas' }, 'lectura previa sin el 56: falta descargas');
eq((await uno(db, `select md5(prosrc) = (select $1) as igual from pg_proc where proname = 'respaldo_lote'`, ['0b90e4a456799eeb3f497eae2472946c'])).igual, true, 'la reversa es letra por letra la del 23');
{
  const { cuerpo, bytes } = await copiar(db);
  eq([cuerpo.ok, cuerpo.conteo.descargas, cuerpo.conteo.audit_log], [true, 0, C0.filas], 'función nueva sin el 56: la copia diaria se hace igual');
  const e = (await db.query(`select nivel, mensaje from public.eventos_sistema where mensaje like 'Copia SIN%'`)).rows;
  eq(e, [{ nivel: 'aviso', mensaje: 'Copia SIN descargas, pm_motivos, req_avisos, orfeo_solicitudes: falta ejecutar supabase/56_copia_incluye_descargas.sql y supabase/60_motivo_cierre_y_eliminacion.sql y supabase/66_avisos_requerimientos.sql y supabase/71_conectar_con_orfeo.sql' }], 'y deja un aviso en Salud del sistema (con el script de cada tabla)');
  eq('descargas' in JSON.parse(zlib.gunzipSync(bytes)).tablas_texto, false, 'la copia no dice traer una tabla que no trae');
}
await db.exec(`do $$ begin execute replace(pg_get_functiondef('public.respaldo_lote(text,text,integer,integer)'::regprocedure), 'not between 1 and 5000', 'not between 1 and 9000'); end $$;`);
await assert.rejects(db.exec(S56), /no es la del script 23 ni la del 56/); n++;
await db.exec('rollback;');
eq((await previa(db)).estado_lote, 'DESCONOCIDA', 'una función desconocida: la lectura previa lo dice y el 56 no la toca');
await db.close();

// ---------------------------------------------------------------------------------------------------------------------
// 5. Base sin la tabla (sin el 53)
// ---------------------------------------------------------------------------------------------------------------------
db = await abrirPglite('base sin el 53');
await db.exec(instaladorSin(['53', '60', '66', '68', '69', '71', '72'])); // el 60 pide la respaldo_lote del 56 y la cambia (y el 66, la del 60)
eq(await previa(db), { estado_lote: 'con el 56', descargas_existe: false, fuera_de_la_copia: null }, 'el 56 se instala aunque no exista descargas');
await db.query('insert into auth.users (id, email) values ($1, $2)', [ADMIN, 'admin.ficticio@cali.gov.co']);
{
  const { cuerpo, bytes } = await copiar(db);
  eq([cuerpo.ok, cuerpo.conteo.descargas, 'descargas' in JSON.parse(zlib.gunzipSync(bytes)).tablas_texto], [true, 0, false], 'sin la tabla, la copia sigue');
  eq(await restaurar(db, aSql(bytes)), [], 'y se restaura en esa base');
}
const antes = await huellas(db);
await assert.rejects(db.exec(aSql(zlib.gzipSync(JSON.stringify(copiaSinCifrar)))), /le faltan tablas que vienen en la copia: descargas, pm_motivos, req_avisos, orfeo_solicitudes\..*No se cambió nada/); n++;
await db.exec('rollback;');
eq(await huellas(db), antes, 'restaurar una copia con descargas en una base sin la tabla se detiene sin cambiar nada');
await db.close();

// ---------------------------------------------------------------------------------------------------------------------
// 7. Copias de una base con OTRAS columnas: la copia trae las que había ese día
// ---------------------------------------------------------------------------------------------------------------------
// 7a. Producción antes del 43 y sin el 24: sus copias no traen columnas que hoy son obligatorias (pm_planes.suscrito_nombre, config.avisos_activo…)
const vieja = await abrirPglite('producción antes del 43');
await vieja.exec(instaladorSin(['24', '37', '43', '50', '51', '52', '53', '54', '55', '56', '60', '66', '68', '69', '71', '72']));
await vieja.exec(fs.readFileSync(path.join(RAIZ, 'tests', 'sql', 'datos_ficticios_respaldo.sql'), 'utf8'));
await vieja.query('insert into auth.users (id, email) values ($1, $2)', [ADMIN, 'admin.ficticio@cali.gov.co']);
const CV = await cadena(vieja);
ok(Number((await uno(vieja, 'select count(*)::int as c from public.pm_planes')).c) > 0 && CV.filas > 0, 'copia de antes del 43: hay planes y auditoría');
const { bytes: bytesVieja } = await copiar(vieja, FRASE);
for (const [donde, texto] of [['completa', leerScript('00_instalar_todo.sql')], ['como producción', generar({ comoProduccion: true })]]) {
  db = await abrirPglite('base de hoy ' + donde);
  await db.exec(texto);
  // ADMIN no existe en auth.users de esta base: el perfil y las descargas conservan el uuid
  await db.exec('set session_replication_role = replica');
  await db.query("insert into public.descargas (deposito, ruta, usuario) values ('soportes', 'prueba/x.pdf', $1)", [ADMIN]);
  await db.exec('reset session_replication_role');
  eq((await restaurar(db, aSql(bytesVieja, FRASE))).map(a => a.replace(/pm_avisos, |, pm_avisos/, '')), ['WARNING: La copia no trae estas tablas y quedan como estaban: descargas, orfeo_solicitudes, pm_motivos, req_avisos'], donde + ': se restaura la copia de antes del 43');
  eq(await cadena(db), CV, donde + ': la cadena de auditoría queda igual e íntegra');
  eq(await uno(db, 'select (select count(*)::int from public.pm_planes where suscrito_nombre is null) as nulos, (select count(*)::int from public.profiles where id = $1) as perfil, (select count(*)::int from public.descargas) as descargas', [ADMIN]), { nulos: 0, perfil: 1, descargas: 1 }, donde + ': las columnas nuevas toman su valor por defecto');
  eq((await uno(db, "select current_setting('session_replication_role') as r, (select count(*)::int from pg_trigger where not tgisinternal and tgenabled <> 'O') as apagados")), { r: 'origin', apagados: 0 }, donde + ': los disparadores quedan encendidos');
  await db.close();
}
// 7b. Al revés: la copia trae columnas que la base no tiene. Antes se perdían sin avisar; ahora se detiene y las nombra
{
  const hoy = await uno(vieja, 'select count(*)::int as c from public.audit_log');
  const sinTabla = structuredClone(copiaSinCifrar);
  delete sinTabla.tablas_texto.descargas; delete sinTabla.tablas_texto.pm_avisos; delete sinTabla.tablas_texto.pm_motivos; delete sinTabla.tablas_texto.req_avisos; delete sinTabla.tablas_texto.orfeo_solicitudes;
  // Como la función real cuando la tabla no existe: sin datos y sin conteo (o conteo 0). Con conteo > 0 y sin datos,
  // restaurar-respaldo.mjs la trata como copia dañada y se detiene (tests/restaurar-copia-danada.test.mjs)
  delete sinTabla.conteo.descargas; delete sinTabla.conteo.pm_avisos; delete sinTabla.conteo.pm_motivos; delete sinTabla.conteo.req_avisos; delete sinTabla.conteo.orfeo_solicitudes;
  const gz = zlib.gzipSync(JSON.stringify(sinTabla));
  await assert.rejects(vieja.exec(aSql(gz)), /le faltan columnas que vienen en la copia: .*pm_planes\.suscrito_nombre.*No se cambió nada/); n++;
  await vieja.exec('rollback;');
  eq(await uno(vieja, 'select count(*)::int as c from public.audit_log'), hoy, 'no se cambió nada');
  eq(await cadena(vieja), CV, 'y la cadena sigue igual');
  // Si de verdad hay que restaurar ahí, se descartan por su nombre
  const faltan = (await uno(vieja, `select string_agg(c, ',') as l from unnest($1::text[]) as c where not exists
    (select 1 from information_schema.columns where table_schema = 'public' and table_name || '.' || column_name = c)`,
    [Object.entries(sinTabla.tablas_texto).flatMap(([t, x]) => Object.keys(JSON.parse(x)[0] ?? {}).map(c => `${t}.${c}`))])).l;
  ok(faltan.includes('config.avisos_activo'), 'la lista nombra las del 24');
  await restaurar(vieja, aSql(gz, '', '--sin-columnas', faltan));
  eq(await cadena(vieja), C0, '--sin-columnas: se restaura y la cadena es la de la copia');
}
await vieja.close();

// ---------------------------------------------------------------------------------------------------------------------
// 8. Como se ejecuta de verdad: producción (sin el 24 ni el 37) con el 55 ya puesto, y el 56 desde su propio archivo
// ---------------------------------------------------------------------------------------------------------------------
{
  const d = await abrirPglite('producción con el 55');
  await d.exec(instaladorSin(['24', '37', '56', '60', '66', '68', '69', '71', '72'])); // el 60 va después del 56 (y el 66 después del 60)
  const quien = async () => Object.fromEntries((await d.query(`select r, has_function_privilege(r, 'public.respaldo_lote(text, text, integer, integer)', 'execute') as p from unnest(array['anon', 'authenticated', 'service_role']) r`)).rows.map(x => [x.r, x.p]));
  // Con el 55, una función nueva nace sin ejecución para anon ni authenticated
  await d.exec("begin; create function public.nueva_56() returns int language sql as 'select 1'");
  eq((await uno(d, "select has_function_privilege('authenticated', 'public.nueva_56()', 'execute') as p")).p, false, 'la base de partida tiene el 55');
  await d.exec('rollback');
  eq(await previa(d), { estado_lote: 'antes del 56', descargas_existe: true, fuera_de_la_copia: 'descargas' }, 'lectura previa en producción con el 55');
  const ANTES = (await uno(d, "select proacl::text as a from pg_proc where proname = 'respaldo_lote'")).a;
  eq((await copiar(d, FRASE)).cuerpo.ok, true, 'función nueva antes del 56: la copia sale');
  eq(await ejecutarYVerificar(d, S56), TODO, 'el 56 sobre el 55: las cuatro en true');
  eq(await quien(), { anon: false, authenticated: false, service_role: true }, 'solo service_role lee la copia');
  eq((await uno(d, "select proacl::text as a from pg_proc where proname = 'respaldo_lote'")).a, ANTES, 'permisos idénticos a los de antes');
  await d.exec('set role service_role');
  eq(JSON.parse((await uno(d, "select public.respaldo_lote('descargas', 'id', 0, 10) as r")).r), [], 'service_role la ejecuta');
  await d.exec('reset role');
  const { cuerpo } = await copiar(d, FRASE);
  eq([cuerpo.cifrada, (await uno(d, "select count(*)::int as c from public.eventos_sistema where mensaje like 'Copia SIN%'")).c], [true, 2], 'con el 56 ya no falta descargas: el aviso nuevo es solo el del 60 y el 66 (pm_motivos y req_avisos)');
  eq((await uno(d, "select mensaje from public.eventos_sistema where mensaje like 'Copia SIN%' order by id desc limit 1")).mensaje, 'Copia SIN pm_motivos, req_avisos, orfeo_solicitudes: falta ejecutar supabase/60_motivo_cierre_y_eliminacion.sql y supabase/66_avisos_requerimientos.sql y supabase/71_conectar_con_orfeo.sql', 'y nombra el script que falta');
  await d.close();
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`copia-descargas-56.test.mjs: ${n} verificaciones OK`);
