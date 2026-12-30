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
eq(TABLAS.length, 31, 'la función de copia lista 31 tablas');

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
  // Dos filas ficticias en cada tabla que los datos de tests/sql dejan vacía (así una restauración que se salte una se nota).
  // Son DOS y no una porque, con una sola, el mayor id sería 1 y un contador que quedara «un valor atrás» (setval a max - 1,
  // que se queda en 1) seguiría dando 2 y pasaría inadvertido; con dos, el mayor id es 2 y ese error se detecta.
  // Llaves y checks de supabase/01, 05, 08, 10, 16, 17, 18 y 20; pm_avisos (script 24) va aparte, en poblarAvisos.
  await db.exec(`
    insert into public.alertas_log (requerimiento_id, canal) select id, c from public.requerimientos, unnest(array['correo', 'whatsapp']) c;
    insert into public.req_avisos (requerimiento_id, tipo, fecha_limite, dependencia_id, correo, copia) -- script 66
      select r.id, x, coalesce(r.fecha_limite, date '2026-12-01'), r.dependencia_id, 'titular.ficticio@cali.gov.co', ''
        from (select * from public.requerimientos order by id limit 1) r, unnest(array['previo', 'vencido']) x;
    insert into public.orfeo_solicitudes (pedido_por, pedido_por_email, rol, estado, iniciada_at, terminada_at, revisados, cerrados, nota) values -- script 71
      ('${U[0]}', 'admin.ficticio@cali.gov.co', 'admin', 'terminada', now(), now(), 10, 2, 'Revisión ficticia'),
      ('${U[0]}', 'ci.ficticio@cali.gov.co', 'control_interno', 'fallida', now(), now(), null, null, 'Revisión ficticia que no se pudo');
    insert into public.accesos (user_id) values ('${U[0]}'), ('${U[0]}');
    insert into public.historico_cargas (usuario, archivos, vigencias, registros, corte, resultado) values
      ('${U[1]}', '{"PRUEBA.xlsx"}', '{2026}', 5, date '2026-12-01', '{"nuevos": 5.50}'::jsonb),
      ('${U[1]}', '{"PRUEBA2.xlsx"}', '{2026}', 3, date '2026-12-02', '{"nuevos": 3.25}'::jsonb);
    insert into public.tema_manual (row_key, tema) values
      ('2026|PRUEBA|2026-01-01|Secretaría de Cultura', 'fiscal'), ('2026|PRUEBA|2026-01-02|Secretaría de Gobierno', 'obras');
    insert into public.cruce_revision (clave, estado, nota) values
      ('PRUEBA-cruce-1', 'confirmado', 'PRUEBA nota con coma, y "comillas"'), ('PRUEBA-cruce-2', 'descartado', 'PRUEBA nota dos');
    insert into public.cuentas_eventos (accion, actor, detalle) values
      ('invitar', 'admin.ficticio@cali.gov.co', '{"correo": "persona.ficticia@cali.gov.co"}'),
      ('activar', 'admin.ficticio@cali.gov.co', '{"correo": "persona.ficticia@cali.gov.co"}');
    insert into public.pm_traslados (plan_id, hallazgo_id, tipo, destino)
      values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000011', 'fiscal', 'PRUEBA · destino ficticio');
    insert into public.pm_prorrogas (plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva)
      values ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000022', 'accion', date '2026-11-01', date '2026-12-31', date '2027-02-28');
    insert into public.archivo_documentos (id, plan_id, tipo, nombre, path, sha256)
      values ('00000000-0000-4000-8000-000000000031', '00000000-0000-4000-8000-000000000001', 'otro', 'PRUEBA.pdf', 'prueba/ficticio/PRUEBA.pdf', repeat('ab', 32));
    insert into public.pm_informes_avance (plan_id, corte, fecha_envio, documento_id)
      values ('00000000-0000-4000-8000-000000000001', date '2026-06-30', date '2026-07-10', '00000000-0000-4000-8000-000000000031');
    insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario) values
      ('respaldo', 'info', 'PRUEBA evento ficticio', '{"filas": 100.00}'::jsonb, 'sistema'),
      ('respaldo', 'aviso', 'PRUEBA evento ficticio dos', '{"filas": 7.50}'::jsonb, 'sistema');`);
  // descargas (script 53) y pm_motivos (script 60, la escribe la base al borrar con motivo; aquí una fila directa): el disparador descargas_sellar pone usuario y fecha de la sesión, por eso se registra con sesión
  await db.exec(`select set_config('request.jwt.claim.sub', '${U[0]}', false);
    insert into public.descargas (deposito, ruta) values ('soportes', 'prueba/uno.pdf');
    insert into public.descargas (deposito, ruta) values ('archivo', 'prueba/dos, con coma.pdf');
    insert into public.pm_motivos (operacion, tabla, registro_id, plan_id, descripcion, motivo, usuario_email)
      values ('eliminar', 'pm_acciones', '00000000-0000-4000-8000-000000000099', '00000000-0000-4000-8000-000000000001',
              'PRUEBA acción eliminada', 'PRUEBA motivo ficticio, con coma', 'admin.ficticio@cali.gov.co'),
             ('eliminar', 'pm_hallazgos', '00000000-0000-4000-8000-000000000098', '00000000-0000-4000-8000-000000000001',
              'PRUEBA hallazgo eliminado', 'PRUEBA segundo motivo ficticio', 'admin.ficticio@cali.gov.co');
    select set_config('request.jwt.claim.sub', '', false);`);
  // pm_restauraciones: una fila REAL de la papelera (supabase/20). Como administrador, la app crea un traslado, lo elimina (el
  // disparador de auditoría anota un DELETE en audit_log) y pm_restaurar() lo repone y anota en pm_restauraciones el audit_id de
  // ese DELETE. Cada paso va en su propia orden, como en la app (una orden = una transacción = un txid distinto).
  const T = '00000000-0000-4000-8000-000000000041';
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${U[0]}', false), set_config('request.jwt.claims', '{"aal": "aal2"}', false);`);
  try {
    await db.exec(`insert into public.pm_traslados (id, plan_id, hallazgo_id, tipo, destino)
      values ('${T}', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000011', 'penal', 'PRUEBA · traslado eliminado y restaurado');`);
    await db.exec(`delete from public.pm_traslados where id = '${T}';`);
    const aid = (await db.query(`select audit_id from public.pm_papelera() where registro_id = $1`, [T])).rows[0].audit_id;
    eq((await db.query('select public.pm_restaurar($1) as r', [aid])).rows[0].r, '1 registro(s) restaurado(s)', 'la papelera restaura el traslado eliminado');
  } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claims', '', false);`); }
}
// pm_restauraciones debe apuntar a un DELETE real de audit_log (y la restauración debe respetar esa relación)
const restauraciones = async db => (await db.query(`select a.accion, a.tabla, a.registro_id from public.pm_restauraciones r join public.audit_log a on a.id = r.audit_id`)).rows;
const T_TRASLADO = '00000000-0000-4000-8000-000000000041';
// Cada tabla con contador debe tener al menos 2 filas y un mayor id de al menos 2 (si no, un contador un valor atrás no se nota)
async function conDosFilas(db) {
  const pocas = [];
  for (const [t] of await conContador(db)) {
    const r = (await db.query(`select count(*)::int as c, max(id) as m from public.${t}`)).rows[0];
    if (r.c < 2 || !(num(r.m) >= 2)) pocas.push(`${t} (${r.c} filas, mayor id ${r.m})`);
  }
  return pocas;
}
// pm_avisos es del script 24: solo existe en el caso A (la base de producción de hoy no lo tiene)
async function poblarAvisos(db) {
  await db.exec(`insert into public.pm_avisos (accion_id, tipo, fecha_fin, dependencia_id, correo, copia)
    select '00000000-0000-4000-8000-000000000021', t, date '2026-12-31', min(d.id), 'persona.ficticia@cali.gov.co', 'copia.ficticia@cali.gov.co'
      from public.dependencias d, unnest(array['previo', 'atraso']) t group by t;`);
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

// Nombres de las tablas cuya huella (filas y contenido) no coincide: así un fallo dice QUÉ tabla no se restauró bien
const distintas = (a, b) => Object.keys({ ...a, ...b }).filter(t => JSON.stringify(a[t]) !== JSON.stringify(b[t]));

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
// Daño: toca TODAS las tablas de la copia con los disparadores apagados (así los ids dañados no se corrigen solos y la
// auditoría, que es inmutable, se puede vaciar igual que lo hace la restauración: session_replication_role = replica).
// El histórico pierde 3 filas y queda con textos e ids dañados; pm_hallazgos queda con la cuantía cambiada; todas las
// demás tablas se vacían. Además se reinician los contadores de id (como si la base se hubiera recreado vacía): solo la
// restauración puede dejarlos otra vez por encima del último id restaurado.
const existentes = async db => {
  const r = [];
  for (const [t] of TABLAS) if ((await db.query(`select to_regclass('public.${t}') is not null as e`)).rows[0].e) r.push(t);
  return r;
};
// Tablas con contador de id (columna id con secuencia): [[tabla, secuencia], ...]. pm_restauraciones no tiene columna id, y
// config, profiles, pm_* con uuid no tienen secuencia; tema_manual y cruce_revision sí (la columna id la agrega el script 08).
async function conContador(db) {
  const r = [];
  for (const t of await existentes(db)) {
    const hay = (await db.query(`select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = 'id') as e`, [t])).rows[0].e;
    if (!hay) continue;
    const s = (await db.query(`select pg_get_serial_sequence('public.${t}', 'id') as s`)).rows[0].s;
    if (s) r.push([t, s]);
  }
  return r;
}
async function danar(db) {
  const tablas = await existentes(db);
  const secuencias = (await conContador(db)).map(([, s]) => s);
  await db.exec(`begin; set local session_replication_role = replica;
    delete from public.historico_requerimientos where id in (select id from public.historico_requerimientos order by id limit 3);
    update public.historico_requerimientos set organismo = 'DAÑADO', dependencia_id = null, ente_id = null;
    update public.pm_hallazgos set cuantia = 1;`);
  for (const t of tablas.filter(x => !['historico_requerimientos', 'pm_hallazgos'].includes(x))) await db.exec(`delete from public.${t};`);
  for (const s of secuencias) await db.exec(`select setval('${s}', 1, false);`);
  await db.exec('commit;');
  return tablas;
}
// Cada tabla que tenía filas antes del daño debe verse distinta después (si no, saltarse esa tabla en la restauración pasaría inadvertido)
async function sinTocar(db, antes, tablas) {
  const ahora = await huellaTablas(db);
  return tablas.filter(t => antes[t] && antes[t].c > 0 && antes[t].m === ahora[t].m);
}
// Contadores de id al día, sin gastar valores: el PRÓXIMO valor que daría la secuencia debe ser mayor que el mayor id de la tabla.
// Se lee de la propia secuencia (last_value e is_called), no de pg_sequences.last_value, que es NULL si se usó setval(..., false):
// próximo = is_called ? last_value + 1 : last_value.
async function contadores(db) {
  const r = { revisadas: [], atrasadas: [] };
  for (const [t, s] of await conContador(db)) {
    const max = num((await db.query(`select max(id) as m from public.${t}`)).rows[0].m);
    if (max === null) continue;
    const q = (await db.query(`select last_value, is_called from ${s}`)).rows[0];
    const proximo = q.is_called ? num(q.last_value) + 1 : num(q.last_value);
    r.revisadas.push(t);
    if (!(proximo > max)) r.atrasadas.push(`${t} (próximo valor ${proximo}, mayor id ${max})`);
  }
  return r;
}
// Tablas de la copia que no tienen ninguna fila (si una estuviera vacía, saltarse su restauración no se notaría)
const sinFilas = (huellas, tablas) => tablas.filter(t => !huellas[t] || huellas[t].c === 0);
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
await poblarAvisos(db1);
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
eq(sinFilas(antesA, TABLAS.map(([t]) => t)), [], 'A: ANTES del daño las 31 tablas de la copia tienen al menos una fila (ninguna vacía)');
eq(await conDosFilas(db1), [], 'A: ANTES del daño toda tabla con contador de id tiene al menos 2 filas y un mayor id de 2 o más (un contador un valor atrás se notaría en todas)');
const PAPELERA = [{ accion: 'DELETE', tabla: 'pm_traslados', registro_id: T_TRASLADO }];
eq(await restauraciones(db1), PAPELERA, 'A: ANTES del daño pm_restauraciones apunta a un DELETE real de audit_log (el del traslado eliminado y restaurado)');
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
  ok(copiaA.tablas_texto.pm_hallazgos.includes('"cuantia":9876543210987654.32') && copiaA.tablas_texto.pm_hallazgos.includes('"cuantia":100.00'), 'A: los decimales exactos siguen en la copia');
  eq(Object.keys(copiaA.tablas_texto).length, 31, 'A: la copia trae las 31 tablas (la base tiene el script 24)');
}
const sqlA = restaurarSql(copiaA);
ok(sqlA.includes('set local session_replication_role = replica'), 'A: la restauración apaga los disparadores solo dentro de su transacción');
const tablasA = await danar(db1);
eq(tablasA.length, 31, 'A: el daño recorre las 31 tablas de la copia');
eq(await sinTocar(db1, antesA, tablasA), [], 'A: el daño cambia TODAS las tablas que tenían filas (ninguna queda igual)');
await db1.exec(sqlA); // sin error: ni las llaves ni los disparadores lo impiden
eq(distintas(await huellaTablas(db1), antesA), [], 'A: después de restaurar, TODAS las tablas son idénticas (columna por columna, incluidos los ids)');
eq(await restauraciones(db1), PAPELERA, 'A: después de restaurar, pm_restauraciones sigue apuntando a ese DELETE de audit_log');
{
  const verDespues = await verificar(db1);
  eq([verDespues.registros_auditoria, verDespues.huellas_distintas, verDespues.eslabones_rotos, verDespues.huella_numeros, verDespues.huella_auditoria],
    [verAntesA.registros_auditoria, verAntesA.huellas_distintas, verAntesA.eslabones_rotos, verAntesA.huella_numeros, verAntesA.huella_auditoria],
    'A: tests/sql/verificar_respaldo.sql da lo mismo antes y después (cadena íntegra, mismas huellas)');
  eq(await estadoLlavesYDisparadores(db1), { llaves_validadas: 5, disparadores_encendidos: 5, rol_replicacion: 'origin' },
    'A: las 5 llaves siguen validadas, los 5 disparadores encendidos y la sesión vuelve a la normalidad');
  const cont = await contadores(db1);
  ok(cont.revisadas.length >= 5 && cont.revisadas.includes('historico_requerimientos'), `A: se revisaron los contadores de id de ${cont.revisadas.length} tablas (${cont.revisadas.join(', ')})`);
  eq(cont.atrasadas, [], 'A: tras restaurar, el contador de id de cada tabla queda en el último id restaurado o más');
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
  await db1.exec(fs.readFileSync(salida, 'utf8'));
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
eq(copiaB.orden_restauracion.length, 31, 'B: la lista de restauración sigue con las 31 tablas');
ok(!('pm_avisos' in copiaB.tablas_texto) && Object.keys(copiaB.tablas_texto).length === 30, 'B: la copia omite pm_avisos (la tabla no existe) y trae las 30 restantes');
ok(JSON.parse(copiaB.tablas_texto.historico_requerimientos).every(f => !('dependencia_id' in f) && !('ente_id' in f)), 'B: la copia anterior al 32 no trae las columnas nuevas');
// Se instalan 32, 33 y 34 (como se hizo en producción) y se guarda cómo quedan los ids
const s32 = leerScript('32_ids_dependencia_ente.sql');
await db2.exec(s32);
await db2.exec(leerScript('33_llaves_dependencia_ente.sql'));
const v34 = await ejecutarYVerificar(db2, leerScript('34_indices_llaves.sql'));
eq(v34.ninguna_llave_sin_indice, true, 'B: el 34 se ejecuta sin pm_avisos');
const conIds = await huellaTablas(db2);
eq(await conDosFilas(db2), [], 'B: ANTES del daño toda tabla con contador de id tiene al menos 2 filas y un mayor id de 2 o más');
eq(await restauraciones(db2), [{ accion: 'DELETE', tabla: 'pm_traslados', registro_id: T_TRASLADO }], 'B: ANTES del daño pm_restauraciones apunta a un DELETE real de audit_log');
eq(sinFilas(conIds, TABLAS.map(([t]) => t).filter(t => t !== 'pm_avisos')), [], 'B: ANTES del daño las 27 tablas que existen (todas menos pm_avisos) tienen al menos una fila');
const nulosConIds = await nulos(db2);
const sqlB = restaurarSql(copiaB);
ok(!sqlB.includes('pm_avisos'), 'B: el SQL de restauración no nombra pm_avisos');
const tablasB = await danar(db2);
eq(await sinTocar(db2, conIds, tablasB), [], 'B: el daño cambia TODAS las tablas que tenían filas (ninguna queda igual)');
await db2.exec(sqlB); // sin error
{
  const cont = await contadores(db2);
  ok(cont.revisadas.length >= 5 && cont.revisadas.includes('historico_requerimientos'), `B: se revisaron los contadores de id de ${cont.revisadas.length} tablas (${cont.revisadas.join(', ')})`);
  eq(cont.atrasadas, [], 'B: tras restaurar, el contador de id de cada tabla queda en el último id restaurado o más');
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
  eq(await restauraciones(db2), [{ accion: 'DELETE', tabla: 'pm_traslados', registro_id: T_TRASLADO }], 'B: después de restaurar, pm_restauraciones sigue apuntando a ese DELETE de audit_log');
}
// Paso 5 de docs/RESPALDOS.md: volver a ejecutar el 32 llena los ids como estaban
const auditoriaAntes32 = num((await db2.query('select count(*) as c from public.audit_log')).rows[0].c);
await db2.exec(s32);
{
  const t = await huellaTablas(db2);
  for (const tabla of ['historico_requerimientos', 'notificaciones', 'informes'])
    eq(t[tabla].m, conIds[tabla].m, `B: tras volver a ejecutar el 32, ${tabla} queda igual que antes`);
  // El directorio vuelve a tener sus ids; la huella completa (ids y updated_at) debe coincidir con la de antes de restaurar
  eq(t.directorio.m, conIds.directorio.m, 'B: tras volver a ejecutar el 32, el directorio queda igual que antes (ids y updated_at)');
  eq(await nulos(db2), nulosConIds, 'B: mismos ids vacíos que antes (los que no tienen pareja)');
  eq(num((await db2.query('select count(*) as c from public.audit_log')).rows[0].c), auditoriaAntes32 + 2, 'B: el llenado del directorio agrega 2 filas a la auditoría (una por fila del directorio), como avisa docs/RESPALDOS.md');
  eq(await cadena(db2), [0, 0], 'B: la cadena de auditoría sigue íntegra después de volver a ejecutar el 32');
  eq(await estadoLlavesYDisparadores(db2), { llaves_validadas: 5, disparadores_encendidos: 5, rol_replicacion: 'origin' }, 'B: llaves y disparadores intactos');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`respaldo-con-ids.test.mjs: ${n} verificaciones OK`);
