/* Script 69 (copia al enlace de Control Interno con los vencidos; decisión de Erika del 29-dic-2026) en un PostgreSQL real
   (PGlite), sin Supabase y con datos inventados. Comprueba: sobre la base EXACTA «como producción» (con el 66 y el 68, sin
   el 69) la lectura previa dice «antes del 69» y req_avisos rechaza 'copia_ci_vencido'; el 69 sale todo en true; después
   acepta el tipo nuevo, sigue sin repetir (requerimiento, tipo, fecha límite), sigue rechazando un tipo inventado y no
   cambió datos, la auditoría ni las dependencias (a_dependencias sigue en false); se puede repetir sin cambiar nada; se
   detiene sin el 68 y si la restricción es otra. CE_PROBAR_COMO=antes corre las expectativas SIN el 69: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerConsulta, leerScript } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 69 (copia a Control Interno con los vencidos)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);
const contiene = (real, parte, msg) => {
  assert.ok(String(real).includes(parte), `${msg}: se esperaba «${parte}» y se obtuvo «${real}»`);
  n++;
};

const ANTES = process.env.CE_PROBAR_COMO === 'antes';
const TEXTO_69 = leerScript('69_copia_ci_vencidos.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_69;
const LECTURA = leerConsulta('lectura_previa_69.sql');
const VERIFICACION_69 = TEXTO_69.slice(TEXTO_69.lastIndexOf('\ncommit;') + '\ncommit;'.length);
eq(/\btruncate\b/i.test(TEXTO_69) || /\bdrop\b|\btruncate\b/i.test(LECTURA), false, 'el 69 no trae truncate y su lectura previa ni drop ni truncate');
eq((TEXTO_69.replace(/--.*$/gm, '').match(/\bdrop\b/gi) || []).length, 1, 'el 69 trae un solo drop (el de la restricción)');
eq(/hervin|@cali\.gov\.co/i.test(TEXTO_69.replace(/--.*$/gm, '')), false, 'el 69 no trae ningún correo');

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const intentar = async (d, sql) => {
  try {
    await d.exec('begin');
    await d.query(sql);
    await d.exec('commit');
    return 'ok';
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
};

// --- 1. La base «como producción» (con el 66 y el 68), sin el 69
{
  const { generar } = await import(new URL('../scripts/generar-instalador.mjs', import.meta.url).href);
  const d = await abrirPglite('script 69 como producción');
  await d.exec(DEFECTO_SUPABASE);
  const sql = generar({ comoProduccion: true, tambienSin: ['69'] });
  ok(/>{20} 68_[^ ]+\.sql <{20}/.test(sql) && !/>{20} 69_/.test(sql), 'como producción: trae el 68, sin el 69');
  await d.exec(sql);
  await d.exec(`update public.config set avisos_req_activo = true, avisos_req_copia_ci = 'enlace.ci@cali.gov.co' where id = 1`);
  const [ente] = (await d.query('select id from public.entes order by id limit 1')).rows.map(x => x.id);
  const [dep] = (await d.query('select id from public.dependencias order by id limit 1')).rows.map(x => x.id);
  const rq = (await d.query(
    `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
     values ('2026EE990001', 2026, $1, $2, 'Asunto inventado del 69', '2026-11-20', '2026-12-04') returning id`, [ente, dep])).rows[0].id;
  await d.query(`insert into public.req_avisos (requerimiento_id, tipo, fecha_limite, dependencia_id, correo) values ($1, 'copia_ci', '2026-12-04', $2, 'enlace.ci@cali.gov.co')`, [rq, dep]);

  const leer = async () => (await d.query(LECTURA)).rows[0];
  const antes = await leer();
  eq([antes.estado, antes.a_dependencias, antes.avisos_activo, antes.copia_ci, antes.reservas, Number(antes.eslabones_rotos)],
    ['antes del 69', 'false', 'true', 'enlace.ci@cali.gov.co', 'copia_ci 1', 0], 'lectura previa «antes del 69»');
  contiene(antes.tipos, "'copia_ci'::text]", 'antes: la restricción tiene 3 tipos');
  contiene(await intentar(d, `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${rq}', 'copia_ci_vencido', '2026-12-04')`),
    'req_avisos_tipo_check', 'antes del 69: el tipo copia_ci_vencido se rechaza');

  const r = await d.exec(SCRIPT);
  const ver = r[r.length - 1].rows[0];
  for (const c of ['restriccion_ok', 'comentario_ok', 'una_sola_regla_de_tipo', 'unico_sigue', 'solo_lectura_app', 'auditoria_sigue'])
    ok(ver[c], `verificación ${c}`);

  const despues = await leer();
  eq([despues.estado, despues.a_dependencias, despues.avisos_activo, despues.copia_ci], ['con el 69', 'false', 'true', 'enlace.ci@cali.gov.co'],
    'después: «con el 69» y las dependencias siguen apagadas');
  eq([despues.requerimientos, despues.reservas, despues.auditoria, despues.eslabones_rotos],
    [antes.requerimientos, antes.reservas, antes.auditoria, antes.eslabones_rotos], 'el 69 no cambia datos ni la auditoría');

  // El tipo nuevo se acepta, sin repetir; un tipo inventado sigue rechazado
  eq(await intentar(d, `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${rq}', 'copia_ci_vencido', '2026-12-04')`), 'ok',
    'con el 69: copia_ci_vencido se acepta');
  contiene(await intentar(d, `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${rq}', 'copia_ci_vencido', '2026-12-04')`),
    'req_avisos_unico', 'con el 69: el mismo vencido con la misma fecha no se repite');
  contiene(await intentar(d, `insert into public.req_avisos (requerimiento_id, tipo, fecha_limite) values ('${rq}', 'otro', '2026-12-04')`),
    'req_avisos_tipo_check', 'con el 69: un tipo inventado sigue rechazado');
  eq((await leer()).reservas, 'copia_ci 1, copia_ci_vencido 1', 'las reservas por tipo');

  // Repetir no cambia nada
  const huella = async () =>
    (await d.query(`select md5(string_agg(x, '|' order by x)) as h from (
        select conname || ':' || pg_get_constraintdef(oid) || ':' || coalesce(obj_description(oid, 'pg_constraint'), '') as x
          from pg_constraint where conrelid = 'public.req_avisos'::regclass
        union all select grantee || ':' || privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'req_avisos'
        union all select tgname from pg_trigger where tgrelid = 'public.req_avisos'::regclass) t`)).rows[0].h;
  const h1 = await huella();
  const aud1 = (await leer()).auditoria;
  const r2 = await d.exec(SCRIPT);
  ok(Object.values(r2[r2.length - 1].rows[0]).every(x => x === true), 'la repetición sale toda en true');
  eq(await huella(), h1, 'repetir no cambia nada');
  eq((await leer()).auditoria, aud1, 'repetir no agrega filas de auditoría');
  eq(Number((await leer()).eslabones_rotos), 0, 'la cadena de la auditoría sigue íntegra');
  await d.close();
}

// --- 2. Sin el 68: se detiene sin cambiar nada
if (!ANTES) {
  const d = await abrirPglite('script 69 sin el 68');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['68', '69', '72']));
  let error = '';
  try {
    await d.exec(TEXTO_69);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'Falta ejecutar supabase/68_avisos_solo_control_interno.sql', 'sin el 68: se detiene');
  eq((await d.query(LECTURA)).rows[0].estado, 'FALTA EL 68', 'sin el 68: la lectura previa lo dice');
  contiene((await d.query(LECTURA)).rows[0].tipos, "'copia_ci'::text]", 'sin el 68: la restricción sigue con 3 tipos');
  await d.close();
}

// --- 3. Sin el 66 (y sin el 68 ni el 69): se detiene
if (!ANTES) {
  const d = await abrirPglite('script 69 sin el 66');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['66', '68', '69', '72']));
  let error = '';
  try {
    await d.exec(TEXTO_69);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'Falta ejecutar supabase/66_avisos_requerimientos.sql', 'sin el 66: se detiene');
  eq((await d.query(LECTURA)).rows[0].estado, 'FALTA EL 66', 'sin el 66: la lectura previa lo dice');
  await d.close();
}

// --- 4. La restricción es otra (cambiada a mano): se detiene; la lectura dice «A MEDIAS»
if (!ANTES) {
  const d = await abrirPglite('script 69 con otra restricción');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['69']));
  await d.exec(`alter table public.req_avisos drop constraint req_avisos_tipo_check;
    alter table public.req_avisos add constraint req_avisos_tipo_check check (tipo in ('previo', 'vencido', 'copia_ci', 'otro'))`);
  let error = '';
  try {
    await d.exec(TEXTO_69);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'no es la del 66 ni la del 69', 'restricción a mano: se detiene');
  eq((await d.query(LECTURA)).rows[0].estado, 'A MEDIAS', 'restricción a mano: la lectura dice A MEDIAS');
  const v = (await d.query(VERIFICACION_69)).rows[0];
  eq([v.restriccion_ok, v.comentario_ok], [false, false], 'restricción a mano: la verificación del 69 no sale en true');
  await d.close();
}

// --- 5. El 00 completo (como control-entes-prueba) ya trae el 69
if (!ANTES) {
  const d = await abrirPglite('script 69 en el 00');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(leerScript('00_instalar_todo.sql'));
  eq((await d.query(LECTURA)).rows[0].estado, 'con el 69', 'el 00 completo: «con el 69»');
  await d.close();
}

console.log(`OK: ${n} verificaciones del script 69 (copia a Control Interno con los vencidos)`);
