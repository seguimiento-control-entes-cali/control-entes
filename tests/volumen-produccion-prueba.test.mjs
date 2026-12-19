/* B-44 parte 3: carga y limpieza del volumen FICTICIO de producción en control-entes-prueba
   (backend/tests/carga/sql/volumen_produccion_prueba.sql y limpiar_volumen_produccion_prueba.sql), en PostgreSQL real
   (PGlite), sin Supabase y con datos inventados. La base imita control-entes-prueba: instalador 00 + script 42 (cifrado
   del celular, que la prueba tiene desde el 18-dic) + una bóveda simulada con ce_proyecto_url y unas pocas filas propias.
   Se comprueba:
     carga     : quedan exactamente 204 requerimientos, 3.651 filas del histórico, 31 del directorio, 3 planes, 5 hallazgos,
                 7 acciones y 7 avances con la marca; las filas que ya estaban no cambian; la cadena de auditoría sigue
                 íntegra; cada secretario ficticio ve por RLS solo el histórico de su dependencia;
     repetir   : una segunda carga se detiene («ya está cargado») sin cambiar nada;
     limpieza  : deja 0 filas marcadas y las tablas como antes (huella de las filas propias igual); la auditoría crece
                 (no se borra) y sigue íntegra; repetirla no cambia nada;
     guardas   : en una base con la bóveda de PRODUCCIÓN, sin bóveda, sin ce_proyecto_url, con otro proyecto o con más de
                 100 requerimientos / 500 filas del histórico sin marca, carga y limpieza se detienen sin cambiar nada;
     texto     : ninguno de los dos contiene palabras que el conector de Supabase rechaza.
     crecer    : con ce_carga.anios = 5 (1.000 filas del histórico y 56 requerimientos por año; dato de Erika, 19-dic-2026)
                 quedan 484 requerimientos y 8.651 filas del histórico marcadas, en fechas pasadas; la limpieza deja todo
                 como antes; un valor fuera de 0-10 se detiene sin cambiar nada;
   CE_MUTAR=sin_guarda quita las guardas de la carga: esta prueba DEBE fallar (demuestra que las detecta).
   CE_MUTAR=sin_guarda_limpieza hace lo mismo con la limpieza; sin_tamano quita solo la guarda de tamaño de la carga y
   sin_produccion solo la que reconoce la bóveda de producción; sin_crecimiento ignora los años en el histórico y
   sin_rango_anios acepta más de 10 años.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { abrirPglite, RAIZ, leerScript } from './ayuda-pglite.mjs';

const probe = await abrirPglite('volumen de producción ficticio en control-entes-prueba (B-44 parte 3)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};

const DIR = path.join(RAIZ, 'backend', 'tests', 'carga', 'sql');
let CARGA = fs.readFileSync(path.join(DIR, 'volumen_produccion_prueba.sql'), 'utf8');
let LIMPIEZA = fs.readFileSync(path.join(DIR, 'limpiar_volumen_produccion_prueba.sql'), 'utf8');
for (const [nombre, texto] of [['carga', CARGA], ['limpieza', LIMPIEZA]])
  eq(/drop|truncate/i.test(texto), false, `${nombre}: sin palabras que el conector de Supabase rechaza`);

const sinGuarda = s => {
  const r = s.replace(/\ndo \$\$[\s\S]*?\nend \$\$;\n/, '\n');
  if (r === s) throw new Error('CE_MUTAR: no se encontró el bloque de guardas');
  return r;
};
if (process.env.CE_MUTAR === 'sin_guarda') CARGA = sinGuarda(CARGA);
if (process.env.CE_MUTAR === 'sin_guarda_limpieza') LIMPIEZA = sinGuarda(LIMPIEZA);
const mutarTexto = (s, de, a) => {
  if (!s.includes(de)) throw new Error(`CE_MUTAR: no se encontró «${de}»`);
  return s.split(de).join(a);
};
if (process.env.CE_MUTAR === 'sin_tamano') CARGA = mutarTexto(CARGA, ') > 100\n', ') > 100000\n');
if (process.env.CE_MUTAR === 'sin_crecimiento') CARGA = mutarTexto(CARGA, 'generate_series(1, 3651 + 1000 * p.a)', 'generate_series(1, 3651)');
if (process.env.CE_MUTAR === 'sin_rango_anios') CARGA = mutarTexto(CARGA, " or v_anios::int > 10", '');
if (process.env.CE_MUTAR === 'sin_produccion') CARGA = mutarTexto(CARGA, "position('xnerfqmjgunqddpwpoep' in v_url) > 0", 'false');

const URL_PRUEBA = 'https://znyodmfsuqegjhaknggt.supabase.co';
const URL_PROD = 'https://xnerfqmjgunqddpwpoep.supabase.co';
const CLAVE = 'f'.repeat(64); // clave ficticia del cifrado del celular (solo existe en esta prueba)
const SEC = ['00000000-0000-4000-8000-0000000b4401', '00000000-0000-4000-8000-0000000b4402'];
const ADMIN = '00000000-0000-4000-8000-0000000b4403';

/* Base como control-entes-prueba. boveda: 'prueba' | 'produccion' | 'otro' | 'sin_url' | 'sin_boveda' */
async function nuevaBase(boveda = 'prueba') {
  const d = await abrirPglite('B-44 parte 3');
  await d.exec(`create role supabase_auth_admin nologin; grant usage on schema auth to supabase_auth_admin;
                alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`);
  await d.exec(leerScript('00_instalar_todo.sql'));
  await d.exec(`create schema vault;
    create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
    create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
    create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
      returns uuid language sql security definer set search_path = '' as 'insert into vault.secrets (secret, name) values (new_secret, new_name) returning id';`);
  await d.query(`insert into vault.secrets (name, secret) values ('ce_clave_celular', $1)`, [CLAVE]);
  await d.exec(leerScript('42_cifrado_celular.sql'));
  const url = { prueba: URL_PRUEBA, produccion: URL_PROD, otro: 'https://abcdefghijklmnopqrst.supabase.co' }[boveda];
  if (url) await d.query(`insert into vault.secrets (name, secret) values ('ce_proyecto_url', $1)`, [url]);
  if (boveda === 'sin_boveda') await d.exec(`alter view vault.decrypted_secrets rename to otra_vista`);
  // Datos propios de la prueba (sin marca), como los que ya tiene control-entes-prueba
  const deps = (await d.query('select id, nombre from public.dependencias where activo order by id limit 2')).rows;
  d.DEPS = deps;
  await d.query(`insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
                 select '2026CG0000000' || g, 2026, (select min(id) from public.entes), $1, 'PRUEBA · requerimiento propio ' || g,
                        date '2026-11-02', date '2026-11-23' from generate_series(1, 3) g`, [deps[0].id]);
  await d.query(`insert into public.historico_requerimientos (vigencia, organismo, asunto, oportunidad)
                 values (2025, $1, 'PRUEBA · histórico propio', 'A tiempo'), (2025, $2, null, 'Tardía')`, [deps[0].nombre, deps[1].nombre]);
  await d.query(`insert into public.directorio (organismo, cargo, nombre) values ($1, 'Secretario(a)', 'Persona Propia Ficticia')`, [deps[0].nombre]);
  await d.query(`insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
                 values ('PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan propio', date '2026-03-01', 'formulacion')`);
  // (validador) hallazgo, acción y avance propios SIN marca y una alerta de un requerimiento propio: la limpieza no
  // debe tocarlos (sin ellos, borrar TODOS los avances, acciones, hallazgos o alertas pasaba inadvertido)
  await d.exec(`begin; select set_config('pm.interno', '1', true);
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)
      select '00000000-0000-4000-8000-00000000b4a1', id, '1', 'PRUEBA · hallazgo propio', ${deps[0].id}, 'borrador', 1
        from public.pm_planes where ejercicio = 'PRUEBA · plan propio';
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, cantidad, fecha_inicio, fecha_fin, orden)
      select '00000000-0000-4000-8000-00000000b4a2', plan_id, id, dependencia_id, 'PRUEBA · acción propia', 10,
             date '2026-04-01', date '2026-10-31', 1 from public.pm_hallazgos where id = '00000000-0000-4000-8000-00000000b4a1';
    insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado)
      select id, plan_id, dependencia_id, date '2026-06-30', 1, 'PRUEBA · avance propio', 'reportado'
        from public.pm_acciones where id = '00000000-0000-4000-8000-00000000b4a2';
    insert into public.alertas_log (requerimiento_id, canal)
      select id, 'registro' from public.requerimientos where asunto = 'PRUEBA · requerimiento propio 1';
    commit;`);
  for (const [i, uid] of SEC.entries()) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `sec${i}.b44@ficticio.test`]);
    await d.query(`update public.profiles set rol = 'secretario', dependencia_id = $2, activo = true where id = $1`, [uid, deps[i].id]);
  }
  await d.query('insert into auth.users (id, email) values ($1, $2)', [ADMIN, 'admin.b44@ficticio.test']);
  await d.query(`update public.profiles set rol = 'admin', activo = true where id = $1`, [ADMIN]);
  return d;
}

const TABLAS = ['requerimientos', 'historico_requerimientos', 'directorio', 'pm_planes', 'pm_hallazgos', 'pm_acciones',
  'pm_avances', 'alertas_log', 'notificaciones', 'dependencias', 'entes', 'profiles'];
/* Conteo y huella de cada tabla (sin columnas que cambian solas) y de la auditoría */
async function foto(d) {
  const f = {};
  for (const t of TABLAS) {
    f[t] = (await d.query(`select count(*)::int as c, coalesce(md5(string_agg(md5(to_jsonb(x)::text), ',' order by md5(to_jsonb(x)::text))), '') as h
                             from public.${t} x`)).rows[0];
  }
  f.auditoria = (await d.query('select count(*)::int as c from public.audit_log')).rows[0].c;
  return f;
}
const sinAuditoria = f => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'auditoria'));

async function intentar(d, sql) {
  try {
    const r = await d.exec(sql);
    return { fila: r[r.length - 1].rows[0] };
  } catch (e) {
    await d.exec('rollback');
    return { error: e.message };
  }
}
async function cadena(d) {
  await d.exec('begin');
  await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ADMIN]);
  await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ADMIN, aal: 'aal2' })]);
  await d.exec('set local role authenticated');
  const r = (await d.query('select ok, total from public.verificar_cadena_auditoria()')).rows[0];
  await d.exec('rollback');
  return r;
}
async function historicoComo(d, uid) {
  await d.exec('begin');
  await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, aal: 'aal1' })]);
  await d.exec('set local role authenticated');
  const r = (await d.query(`select count(*)::int as total, count(distinct organismo)::int as organismos,
                                   count(*) filter (where asunto like '[CARGA B-44 ficticio]%')::int as marcadas
                              from public.historico_requerimientos`)).rows[0];
  await d.exec('rollback');
  return r;
}

// ===============================================================================================================
// 1. Carga, repetición y limpieza en una base como control-entes-prueba
// ===============================================================================================================
const db = await nuevaBase('prueba');
const antes = await foto(db);
eq((await cadena(db)).ok, true, '1a. (preparación) la cadena de auditoría empieza íntegra');

const c1 = await intentar(db, CARGA);
eq(c1.error, undefined, `1b. la carga termina sin error (${c1.error || ''})`);
const v = c1.fila;
eq(v.anios, 0, '1c0. sin parámetro, el tamaño es el de hoy (0 años de crecimiento)');
eq([v.requerimientos, v.historico, v.directorio, v.planes, v.hallazgos, v.acciones, v.avances], [204, 3651, 31, 3, 5, 7, 7],
  '1c. filas marcadas = volumen de producción (204, 3.651, 31, 3, 5, 7 y 7 avances)');
eq(v.volumen_ok, true, '1d. la verificación del script dice volumen_ok');
eq([v.total_requerimientos, v.total_historico, v.total_directorio, v.total_planes],
  [antes.requerimientos.c + 204, antes.historico_requerimientos.c + 3651, antes.directorio.c + 31, antes.pm_planes.c + 3],
  '1e. totales = lo de antes + lo cargado');
const propias = (await db.query(`select count(*)::int as c from public.requerimientos where asunto like 'PRUEBA · requerimiento propio%'`)).rows[0].c;
eq(propias, 3, '1f. los requerimientos propios siguen ahí');
const despues = await foto(db);
ok(despues.auditoria > antes.auditoria, '1g. la auditoría registró la carga');
eq(despues.auditoria - antes.auditoria, 204 + 31 + 3 + 5 + 7 + 7, '1h. una fila de auditoría por fila auditada insertada (el histórico no audita)');
eq((await cadena(db)).ok, true, '1i. la cadena de auditoría sigue íntegra tras la carga');
// Estados como producción: planes en ejecución, hallazgos validados con dependencia, acciones de la dependencia del hallazgo
eq((await db.query(`select count(*)::int as c from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%' and estado = 'en_ejecucion'`)).rows[0].c, 3,
  '1j. los 3 planes quedan en ejecución');
eq((await db.query(`select count(*)::int as c from public.pm_hallazgos h join public.pm_planes p on p.id = h.plan_id
                     where p.ejercicio like '[CARGA B-44 ficticio]%' and h.formulacion_estado = 'validado' and h.dependencia_id is not null`)).rows[0].c, 5,
  '1k. los 5 hallazgos quedan validados y con dependencia');
eq((await db.query(`select count(*)::int as c from public.pm_acciones a join public.pm_hallazgos h on h.id = a.hallazgo_id
                     where a.accion like '[CARGA B-44 ficticio]%' and a.dependencia_id = h.dependencia_id`)).rows[0].c, 7,
  '1l. cada acción es de la dependencia de su hallazgo');
eq((await db.query(`select count(*)::int as c from public.requerimientos where asunto like '[CARGA B-44 ficticio]%' and estado = 'cerrado'`)).rows[0].c, 136,
  '1m. dos de cada tres requerimientos cargados están cerrados (136 de 204)');
eq((await db.query(`select count(*)::int as c from public.directorio where nombre like '[CARGA B-44 ficticio]%' and telefono = '' and telefono_cifrado is null`)).rows[0].c, 31,
  '1n. el directorio cargado no lleva celular');
// RLS: cada secretario ve solo el histórico de su dependencia
const nd = (await db.query('select count(*)::int as c from public.dependencias where activo')).rows[0].c;
for (const [i, uid] of SEC.entries()) {
  const h = await historicoComo(db, uid);
  eq(h.organismos, 1, `1o. secretario ${i + 1}: ve el histórico de una sola dependencia`);
  ok(h.marcadas >= Math.floor(3651 / nd), `1p. secretario ${i + 1}: ve su parte del histórico cargado (${h.marcadas})`);
}

// Repetir la carga: se detiene sin cambiar nada
const c2 = await intentar(db, CARGA);
ok(/ya está cargado/.test(c2.error || ''), `2a. una segunda carga se detiene (${c2.error})`);
eq(await foto(db), despues, '2b. la segunda carga no cambió nada');

// (validador) Ninguna fecha cargada queda en el futuro: respuesta del histórico a más tardar el 15-dic-2026 y
// requerimientos con radicación, límite y cierre hasta hoy
const fh = (await db.query(`select max(fecha_recibo)::text as recibo, max(fecha_respuesta)::text as respuesta, max(fecha_maxima)::text as maxima
                              from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%'`)).rows[0];
ok(fh.respuesta <= '2026-12-15' && fh.recibo <= '2026-11-15' && fh.maxima <= '2026-12-15',
  `2c. histórico cargado sin fechas en el futuro (recibo ${fh.recibo}, respuesta ${fh.respuesta}, máxima ${fh.maxima})`);
eq((await db.query(`select count(*)::int as c from public.requerimientos where asunto like '[CARGA B-44 ficticio]%'
                     and greatest(fecha_radicacion, fecha_limite, coalesce(fecha_cierre, fecha_radicacion)) > public.hoy_colombia()`)).rows[0].c, 0,
  '2d. requerimientos cargados sin fechas en el futuro');

// (validador) Guarda 3 de la limpieza: un plan o un documento SIN marca ligado a una fila marcada la detiene sin cambios
await db.query(`insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado, requerimiento_id)
                select 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan ligado', date '2026-03-01', 'formulacion', id
                  from public.requerimientos where asunto like '[CARGA B-44 ficticio]%' order by radicado limit 1`);
await seDetiene(db, LIMPIEZA, /ligados a filas marcadas/, '2e. limpieza con un plan sin marca ligado a un requerimiento marcado');
await db.query(`update public.pm_planes set requerimiento_id = null where ejercicio = 'PRUEBA · plan ligado'`);
await db.query(`update public.pm_planes set plan_origen_id = (select id from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%' order by ejercicio limit 1)
                 where ejercicio = 'PRUEBA · plan ligado'`);
await seDetiene(db, LIMPIEZA, /ligados a filas marcadas/, '2f. limpieza con un plan sin marca cuyo plan de origen está marcado');
await db.exec(`begin; select set_config('pm.interno', '1', true);
               delete from public.pm_planes where ejercicio = 'PRUEBA · plan ligado'; commit;`);
await db.query(`insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256)
                select id, 'otro', 'Documento propio', id || '/documento-propio.pdf', repeat('a', 64)
                  from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%' order by ejercicio limit 1`);
await seDetiene(db, LIMPIEZA, /ligados a filas marcadas/, '2g. limpieza con un documento sin marca ligado a un plan marcado');
await db.exec(`begin; select set_config('pm.interno', '1', true);
               delete from public.archivo_documentos where nombre = 'Documento propio'; commit;`);

// (validador) Una alerta de un requerimiento marcado (su llave no borra en cascada, 01:142) se borra con él
await db.query(`insert into public.alertas_log (requerimiento_id, canal)
                select id, 'registro' from public.requerimientos where asunto like '[CARGA B-44 ficticio]%' order by radicado limit 1`);
const antesLimpieza = await foto(db);

// Limpieza
const l1 = await intentar(db, LIMPIEZA);
eq(l1.error, undefined, `3a. la limpieza termina sin error (${l1.error || ''})`);
eq(l1.fila.limpio_ok, true, '3b. la verificación de la limpieza dice limpio_ok');
const limpia = await foto(db);
eq(sinAuditoria(limpia), sinAuditoria(antes), '3c. todas las tablas vuelven a lo de antes (conteo y huella de cada fila; también la alerta, el hallazgo, la acción y el avance propios)');
eq(limpia.auditoria - antesLimpieza.auditoria, 204 + 3 + 5 + 7 + 7, '3d. la auditoría crece con los borrados auditados (el directorio no audita el borrado) y no se borra');
eq((await cadena(db)).ok, true, '3e. la cadena de auditoría sigue íntegra tras la limpieza');
const l2 = await intentar(db, LIMPIEZA);
eq([l2.error, l2.fila?.limpio_ok], [undefined, true], '3f. repetir la limpieza no falla');
eq(await foto(db), limpia, '3g. repetir la limpieza no cambia nada');
// Se puede volver a cargar después de limpiar
const c3 = await intentar(db, CARGA);
eq([c3.error, c3.fila?.volumen_ok], [undefined, true], '3h. después de limpiar se puede cargar de nuevo');
const l3 = await intentar(db, LIMPIEZA);
eq(l3.fila?.limpio_ok, true, '3i. y limpiar de nuevo');
await db.close();

// ===============================================================================================================
// 1b. Crecimiento: el volumen a 5 años (≈ 1.000 registros nuevos al año) y valores no válidos del parámetro
// ===============================================================================================================
{
  const d = await nuevaBase('prueba');
  const f0 = await foto(d);
  for (const malo of ['11', 'x', '-1', '2.5']) {
    await d.query(`select set_config('ce_carga.anios', $1, false)`, [malo]);
    const r = await intentar(d, CARGA);
    ok(/ce_carga.anios debe ser un número de 0 a 10/.test(r.error || ''), `6a. ce_carga.anios = «${malo}» se detiene (${r.error})`);
    eq(await foto(d), f0, `6b. ce_carga.anios = «${malo}» no cambió nada`);
  }
  await d.query(`select set_config('ce_carga.anios', '5', false)`);
  const r = await intentar(d, CARGA);
  eq(r.error, undefined, `6c. carga a 5 años sin error (${r.error || ''})`);
  eq([r.fila.anios, r.fila.requerimientos, r.fila.historico, r.fila.directorio, r.fila.planes, r.fila.hallazgos, r.fila.acciones, r.fila.avances],
    [5, 484, 8651, 31, 3, 5, 7, 7], '6d. a 5 años: 484 requerimientos y 8.651 filas del histórico; lo demás igual');
  eq(r.fila.volumen_ok, true, '6e. a 5 años: volumen_ok');
  const fechas = (await d.query(`select min(fecha_recibo)::text as mn, max(fecha_recibo)::text as mx, count(distinct vigencia)::int as vig,
                                        max(fecha_respuesta)::text as resp
                                   from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%'`)).rows[0];
  ok(fechas.mx <= '2026-11-15' && fechas.mn >= '2018-11-17' && fechas.resp <= '2026-12-15',
    `6f. a 5 años: fechas de recibo y de respuesta en el pasado (${fechas.mn} a ${fechas.mx}; respuesta hasta ${fechas.resp})`);
  eq(fechas.vig, 9, '6g. a 5 años: el histórico cubre 9 vigencias (2018 a 2026)');
  eq((await foto(d)).auditoria - f0.auditoria, 484 + 31 + 3 + 5 + 7 + 7, '6h. a 5 años: una fila de auditoría por fila auditada');
  await d.query(`select set_config('ce_carga.anios', '', false)`);
  const l = await intentar(d, LIMPIEZA);
  eq(l.fila?.limpio_ok, true, '6i. la limpieza borra el volumen a 5 años');
  eq(sinAuditoria(await foto(d)), sinAuditoria(f0), '6j. tras limpiar el volumen a 5 años las tablas quedan como antes');
  eq((await cadena(d)).ok, true, '6k. la cadena de auditoría sigue íntegra');
  await d.close();
}

// ===============================================================================================================
// 2. Guardas: nada cambia si la base no es control-entes-prueba o parece producción
// ===============================================================================================================
async function seDetiene(d, sql, patron, msg) {
  const f0 = await foto(d);
  const r = await intentar(d, sql);
  ok(patron.test(r.error || ''), `${msg}: se detiene (${r.error || 'NO se detuvo'})`);
  eq(await foto(d), f0, `${msg}: no cambió nada`);
}
for (const [boveda, patron] of [['produccion', /PRODUCCIÓN/], ['otro', /no nombra control-entes-prueba/],
  ['sin_url', /Falta ce_proyecto_url/], ['sin_boveda', /No hay bóveda/]]) {
  const d = await nuevaBase(boveda);
  await seDetiene(d, CARGA, patron, `4. carga con bóveda «${boveda}»`);
  await seDetiene(d, LIMPIEZA, patron, `4. limpieza con bóveda «${boveda}»`);
  await d.close();
}
{
  const d = await nuevaBase('prueba');
  await d.query(`insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
                 select '2026CG1' || lpad(g::text, 6, '0'), 2026, (select min(id) from public.entes), (select min(id) from public.dependencias),
                        'Requerimiento que parece real ' || g, date '2026-11-02', date '2026-11-23' from generate_series(1, 98) g`);
  eq((await d.query('select count(*)::int as c from public.requerimientos')).rows[0].c, 101, '5a. (preparación) 101 requerimientos sin marca');
  await seDetiene(d, CARGA, /tantos datos sin marca como producción/, '5b. carga con 101 requerimientos sin marca');
  await seDetiene(d, LIMPIEZA, /tantos datos sin marca como producción/, '5c. limpieza con 101 requerimientos sin marca');
  await d.close();
}
{
  const d = await nuevaBase('prueba');
  await d.query(`insert into public.historico_requerimientos (vigencia, organismo, asunto, oportunidad)
                 select 2024, (select min(nombre) from public.dependencias), 'Histórico que parece real ' || g, 'A tiempo' from generate_series(1, 499) g`);
  await seDetiene(d, CARGA, /tantos datos sin marca como producción/, '5d. carga con 501 filas del histórico sin marca');
  await seDetiene(d, LIMPIEZA, /tantos datos sin marca como producción/, '5e. limpieza con 501 filas del histórico sin marca');
  await d.close();
}
{
  // Con 100 requerimientos y 500 filas del histórico sin marca (el límite) la carga sí procede
  const d = await nuevaBase('prueba');
  await d.query(`insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
                 select '2026CG1' || lpad(g::text, 6, '0'), 2026, (select min(id) from public.entes), (select min(id) from public.dependencias),
                        'PRUEBA · otro ' || g, date '2026-11-02', date '2026-11-23' from generate_series(1, 97) g`);
  await d.query(`insert into public.historico_requerimientos (vigencia, organismo, asunto, oportunidad)
                 select 2024, (select min(nombre) from public.dependencias), 'PRUEBA · otro ' || g, 'A tiempo' from generate_series(1, 498) g`);
  const r = await intentar(d, CARGA);
  eq([r.error, r.fila?.volumen_ok], [undefined, true], '5f. en el límite (100 y 500 sin marca) la carga procede');
  await d.close();
}

console.log(`OK: volumen de producción ficticio en control-entes-prueba (B-44 parte 3): ${n} verificaciones.`);
