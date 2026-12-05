/* Script 38 (copia de seguridad DIARIA; hallazgo AD-6 del 5-dic-2026) en un PostgreSQL real (PGlite), sin Supabase y
   sin datos reales.
   OJO, lo que esta prueba NO es: PGlite no trae pg_cron ni la bóveda (vault) de Supabase. Aquí se SIMULAN con tablas y
   funciones mínimas, escritas para esta prueba, con la misma forma que usan los scripts 21 y 38: cron.job
   (jobid, schedule, command, database, username, active, jobname), cron.schedule(nombre, horario, comando),
   cron.alter_job(job_id, schedule, command, database, username, active) y vault.secrets / vault.decrypted_secrets.
   Si pg_cron real acepta exactamente esas llamadas (el 21 las usa igual), se verifica de verdad solo al ejecutar el 38
   en control-entes-prueba; esta prueba no lo demuestra.
   1. Texto del 38: sin la palabra «drop» (el conector de Supabase rechaza toda orden que la contenga), sin cron.schedule
      ni unschedule, un solo alter_job que envía SOLO el horario, sin direcciones ni claves, una sola transacción.
   2. Se reproduce la base de PRODUCCIÓN de hoy (tarea semanal `0 4 * * 1`, resumen desactivado) y se comprueba la protección:
      sin pg_cron, sin secretos, sin tarea, tarea repetida, horario o comando inesperado o tarea desactivada
      detienen todo sin cambiar nada.
   3. Se aplica el 38: pasa a `0 4 * * *`, misma tarea (mismo jobid), mismo comando, activa; la verificación sale en
      true; resumen-semanal queda idéntico; al repetirlo no cambia nada.
   4. Si resumen-semanal estuviera activo, el 38 no lo toca (y la verificación lo avisa en false).
   5. Volver a ejecutar el 21 (ya programa diario) no devuelve la tarea a semanal ni la duplica.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, leerScript } from './ayuda-pglite.mjs';

const db = await abrirPglite('script 38 (copia diaria)');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => { assert.deepStrictEqual(real, esperado, msg); n++; };
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

const S38 = leerScript('38_respaldo_diario.sql');
const S21 = leerScript('21_programar_tareas_boveda.sql').replace(/\r\n/g, '\n');
const sinBeginCommit = s => s.split('\n').filter(l => !/^(begin|commit);\s*$/i.test(l)).join('\n');
const sinComentarios = s => s.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
const DIARIO = '0 4 * * *';
const SEMANAL = '0 4 * * 1';

// ---------------------------------------------------------------------------------------------------------------
// 1. Texto del 38
// ---------------------------------------------------------------------------------------------------------------
{
  ok(!/drop/i.test(S38), 'el 38 no contiene la palabra «drop» (ni en los comentarios)');
  const codigo = sinComentarios(S38);
  ok(!/cron\.schedule\s*\(/i.test(codigo) && !/unschedule/i.test(codigo), 'no crea ni quita tareas');
  const llamadas = [...codigo.matchAll(/cron\.alter_job\s*\(([^)]*)\)/gi)].map(m => m[1].replace(/\s+/g, ' ').trim());
  eq(llamadas, [`v_id, schedule := '${DIARIO}'`], 'un solo alter_job y solo envía el horario (ni comando ni active)');
  ok(!/alter_job[^;]*resumen/i.test(codigo), 'no cambia resumen-semanal');
  ok(!/https?:\/\/[^'\s]*\.supabase\.co/.test(S38) && !/sb_(publishable|secret)_/.test(S38) && !/eyJ[A-Za-z0-9_-]{20,}/.test(S38), 'sin direcciones ni claves');
  eq((S38.match(/^begin;$/gm) || []).length, 1, 'un begin');
  eq((S38.match(/^commit;$/gm) || []).length, 1, 'un commit');
  ok(!/\b(insert|update|delete|truncate)\b/i.test(codigo), 'no cambia datos de la aplicación');
  // El orden obligatorio (primero la función con 14 copias, después el 38) está escrito en el encabezado y en un aviso
  ok(/ORDEN OBLIGATORIO/.test(S38) && /CONSERVAR = 14/.test(S38) && /raise notice[^;]*CONSERVAR = 14/.test(S38), 'el 38 avisa que primero va la función con CONSERVAR = 14');
  // La verificación final devuelve 7 columnas booleanas
  const verif = codigo.slice(codigo.lastIndexOf('\nselect\n'));
  eq((verif.match(/\bas (una_sola_tarea|es_diaria|activa|lee_boveda|sin_direccion_escrita|llama_a_respaldo|resumen_no_activo)\b/g) || []).length, 7, 'siete columnas de verificación');
}

// ---------------------------------------------------------------------------------------------------------------
// Simulación mínima de pg_cron y de la bóveda (ver el encabezado) y estado de PRODUCCIÓN de hoy
// ---------------------------------------------------------------------------------------------------------------
await db.exec(`
  create schema cron; create schema vault;
  create table cron.job (jobid bigserial primary key, schedule text not null, command text not null,
    nodename text not null default 'localhost', nodeport int not null default 5432, database text not null default 'postgres',
    username text not null default 'postgres', active boolean not null default true, jobname text);
  create function cron.schedule(job_name text, schedule text, command text) returns bigint language plpgsql as $$
  declare v_id bigint;
  begin
    select jobid into v_id from cron.job where jobname = job_name;
    if v_id is null then
      insert into cron.job (schedule, command, jobname) values (schedule, command, job_name) returning jobid into v_id;
    else
      update cron.job set schedule = $2, command = $3 where jobid = v_id;
    end if;
    return v_id;
  end $$;
  create function cron.alter_job(job_id bigint, schedule text default null, command text default null,
    database text default null, username text default null, active boolean default null) returns void language plpgsql as $$
  begin
    update cron.job j set schedule = coalesce($2, j.schedule), command = coalesce($3, j.command),
      database = coalesce($4, j.database), username = coalesce($5, j.username), active = coalesce($6, j.active)
     where j.jobid = $1;
  end $$;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  insert into vault.secrets (name, secret) values
    ('ce_proyecto_url', 'https://proyecto-ficticio.supabase.co'), ('ce_resumen_clave', 'clave-ficticia-solo-para-la-prueba');
`);
// El 21 se ejecuta tal cual, salvo las dos líneas que instalan las extensiones (PGlite no las tiene)
const lineasExt = S21.split('\n').filter(l => /^create extension if not exists (pg_cron|pg_net);\s*$/.test(l));
eq(lineasExt.length, 2, 'el 21 trae las dos líneas de extensiones');
const S21_prueba = S21.split('\n').filter(l => !lineasExt.includes(l)).join('\n');

const jobs = async () => (await db.query('select * from cron.job order by jobid')).rows;
const verificacion = async () => (await db.query(`
  select (select count(*) from cron.job where jobname = 'respaldo-semanal') = 1 as una_sola_tarea,
    exists (select 1 from cron.job where jobname = 'respaldo-semanal' and schedule = '0 4 * * *') as es_diaria,
    exists (select 1 from cron.job where jobname = 'respaldo-semanal' and active) as activa`)).rows[0];
async function ejecutar(sql) { const r = await db.exec(sql); return r[r.length - 1].rows[0]; }

// El 21 programa las dos tareas: respaldo ya diario, resumen desactivado
await db.exec(S21_prueba);
{
  const j = await jobs();
  eq(j.map(x => [x.jobname, x.schedule, x.active]), [['respaldo-semanal', DIARIO, true], ['resumen-semanal', '0 12 * * 1', false]], 'el 21 deja respaldo diario y resumen desactivado');
  ok(/vault\.decrypted_secrets/.test(j[0].command) && /\/functions\/v1\/respaldo/.test(j[0].command) && !/https?:\/\//.test(j[0].command), 'comando del respaldo: lee la bóveda y no trae dirección');
}
// Estado de PRODUCCIÓN antes del 38: la tarea semanal de hoy
await db.exec(`update cron.job set schedule = '${SEMANAL}' where jobname = 'respaldo-semanal'`);
const previo = await jobs();
const jobidRespaldo = previo.find(x => x.jobname === 'respaldo-semanal').jobid;
eq(previo.find(x => x.jobname === 'respaldo-semanal').schedule, SEMANAL, 'estado de producción de hoy: semanal');

// ---------------------------------------------------------------------------------------------------------------
// 2. Protección: se detiene sin cambiar nada
// ---------------------------------------------------------------------------------------------------------------
async function enTransaccion(sqlPrevio) {
  await db.exec('begin');
  try {
    await db.exec(sqlPrevio);
    await db.exec(sinBeginCommit(S38));
    return { error: null };
  } catch (e) {
    return { error: e.message };
  } finally {
    await db.exec('rollback');
  }
}
{
  const casos = [
    ['falta pg_cron', `alter schema cron rename to cron_ausente;`, /No existe cron\.job/],
    ['falta un secreto', `delete from vault.secrets where name = 'ce_resumen_clave';`, /Faltan en la bóveda los secretos: ce_resumen_clave/],
    ['faltan los dos secretos', `delete from vault.secrets;`, /ce_proyecto_url, ce_resumen_clave/],
    ['no existe la tarea', `delete from cron.job where jobname = 'respaldo-semanal';`, /No existe la tarea respaldo-semanal/],
    ['tarea repetida', `insert into cron.job (schedule, command, jobname) select schedule, command, jobname from cron.job where jobname = 'respaldo-semanal';`, /Hay 2 tareas llamadas respaldo-semanal/],
    ['resumen repetido', `insert into cron.job (schedule, command, jobname, active) select schedule, command, jobname, false from cron.job where jobname = 'resumen-semanal';`, /tareas repetidas llamadas resumen-semanal/],
    ['horario inesperado', `update cron.job set schedule = '0 5 * * 1' where jobname = 'respaldo-semanal';`, /horario inesperado \(0 5 \* \* 1\)/],
    ['tarea desactivada', `update cron.job set active = false where jobname = 'respaldo-semanal';`, /está desactivada: este script no la activa/],
    ['comando con dirección escrita', `update cron.job set command = 'select net.http_post(url := ''https://abcdefghij.supabase.co/functions/v1/respaldo'', headers := (select decrypted_secret from vault.decrypted_secrets))' where jobname = 'respaldo-semanal';`, /comando de respaldo-semanal no es el conocido/],
    ['comando que no lee la bóveda', `update cron.job set command = 'select 1 /functions/v1/respaldo' where jobname = 'respaldo-semanal';`, /comando de respaldo-semanal no es el conocido/],
    ['comando de otra función', `update cron.job set command = replace(command, '/functions/v1/respaldo', '/functions/v1/otra') where jobname = 'respaldo-semanal';`, /comando de respaldo-semanal no es el conocido/]
  ];
  for (const [nombre, previoSql, patron] of casos) {
    const r = await enTransaccion(previoSql);
    ok(r.error && patron.test(r.error), `${nombre}: se detiene con el mensaje esperado. Mensaje real: ${r.error}`);
    eq(await jobs(), previo, `${nombre}: no dejó ningún cambio`);
  }
  // Dos tareas con el mismo comando conocido pero con la tarea de resumen activa: NO es un error (no se toca)
}

// ---------------------------------------------------------------------------------------------------------------
// 3. Se aplica el 38
// ---------------------------------------------------------------------------------------------------------------
{
  const v1 = await ejecutar(S38);
  eq(v1, { una_sola_tarea: true, es_diaria: true, activa: true, lee_boveda: true, sin_direccion_escrita: true, llama_a_respaldo: true, resumen_no_activo: true }, 'verificación del 38: todo en true');
  const despues = await jobs();
  eq(despues.length, 2, 'siguen siendo dos tareas (no se creó ni se quitó ninguna)');
  const antesR = previo.find(x => x.jobname === 'respaldo-semanal');
  const despR = despues.find(x => x.jobname === 'respaldo-semanal');
  eq(despR.jobid, jobidRespaldo, 'misma tarea (mismo jobid, conserva su historial)');
  eq(despR.schedule, DIARIO, 'horario diario');
  eq({ ...despR, schedule: null }, { ...antesR, schedule: null }, 'solo cambió el horario (comando, estado, base y usuario iguales)');
  eq(despues.find(x => x.jobname === 'resumen-semanal'), previo.find(x => x.jobname === 'resumen-semanal'), 'resumen-semanal idéntico (sigue desactivado)');
  // Repetirlo: nada cambia
  const v2 = await ejecutar(S38);
  eq(v2, v1, 'al repetir el 38 la verificación es la misma');
  eq(await jobs(), despues, 'al repetir el 38 no cambia nada');
}

// ---------------------------------------------------------------------------------------------------------------
// 4. Si resumen-semanal estuviera activo, el 38 no lo toca (solo lo avisa)
// ---------------------------------------------------------------------------------------------------------------
{
  await db.exec(`update cron.job set schedule = '${SEMANAL}' where jobname = 'respaldo-semanal'; update cron.job set active = true where jobname = 'resumen-semanal';`);
  const antes = await jobs();
  const v = await ejecutar(S38);
  eq(v.es_diaria, true, 'con el resumen activo igual pasa a diaria');
  eq(v.resumen_no_activo, false, 'la verificación avisa que el resumen está activo (false)');
  const despues = await jobs();
  eq(despues.find(x => x.jobname === 'resumen-semanal'), antes.find(x => x.jobname === 'resumen-semanal'), 'el 38 no tocó resumen-semanal');
  await db.exec(`update cron.job set active = false where jobname = 'resumen-semanal'`);
}

// ---------------------------------------------------------------------------------------------------------------
// 5. Volver a ejecutar el 21 después del 38: no devuelve la tarea a semanal ni la duplica
// ---------------------------------------------------------------------------------------------------------------
{
  const antes = await jobs();
  await db.exec(S21_prueba);
  const despues = await jobs();
  eq(despues.map(x => [x.jobid, x.jobname, x.schedule, x.active]), antes.map(x => [x.jobid, x.jobname, x.schedule, x.active]), 'el 21 repetido deja las mismas dos tareas, la copia diaria y el resumen desactivado');
  eq((await verificacion()), { una_sola_tarea: true, es_diaria: true, activa: true }, 'sigue diaria y activa');
}

console.log(`respaldo-diario.test.mjs: ${n} verificaciones OK`);
