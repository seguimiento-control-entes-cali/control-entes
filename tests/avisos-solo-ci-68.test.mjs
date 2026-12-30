/* Script 68 (aviso de vencimiento de requerimientos por ahora SOLO al enlace de Control Interno; decisión de Erika del
   29-dic-2026) en un PostgreSQL real (PGlite), sin Supabase y con datos inventados. Comprueba: sobre la base EXACTA «como
   producción» (con el 66 y sin el 68) la lectura previa dice «antes del 68»; el 68 sale todo en true; la columna nace en
   false (solo Control Interno) sin cambiar requerimientos ni la auditoría; se puede repetir sin cambiar nada; solo el
   Super administrador la cambia y ese cambio queda en la auditoría encadenada; se detiene sin el 66 y si la columna ya
   existe con otra forma. CE_PROBAR_COMO=antes corre las expectativas SIN el 68: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerConsulta, leerScript } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 68 (aviso solo a Control Interno)');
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
const TEXTO_68 = leerScript('68_avisos_solo_control_interno.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_68;
const LECTURA = leerConsulta('lectura_previa_68.sql');
// La consulta de verificación del final del 68 (lo que queda después de «commit;»), para probarla sola
const VERIFICACION_68 = TEXTO_68.slice(TEXTO_68.lastIndexOf('\ncommit;') + '\ncommit;'.length);
eq(/\bdrop\b|\btruncate\b/i.test(TEXTO_68) || /\bdrop\b|\btruncate\b/i.test(LECTURA), false,
  'el 68 y su lectura previa no traen palabras que el conector de Supabase rechaza');

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const U = { admin: [id(6811), 'admin', 'aal2'], ci: [id(6812), 'control_interno', 'aal2'], secA: [id(6813), 'secretario', 'aal1'] };

async function comoUsuario(d, quien, sql) {
  await d.exec('begin');
  try {
    if (quien === 'anonimo') await d.exec('set local role anon');
    else {
      await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
      await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: U[quien][2] })]);
      await d.exec('set local role authenticated');
    }
    const r = await d.query(sql);
    await d.exec('commit');
    return /^\s*select/i.test(sql) ? r.rows.length : r.affectedRows;
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
}

// --- 1. La base «como producción» (con el 37, el 60 al 66 y sin el 24), sin el 68
{
  const { generar } = await import(new URL('../scripts/generar-instalador.mjs', import.meta.url).href);
  const d = await abrirPglite('script 68 como producción');
  await d.exec(DEFECTO_SUPABASE);
  const sql = generar({ comoProduccion: true, tambienSin: ['68', '69', '72'] });
  ok(/>{20} 66_[^ ]+\.sql <{20}/.test(sql) && !/>{20} 68_/.test(sql), 'como producción: trae el 66, sin el 68');
  await d.exec(sql);
  const [dep] = (await d.query('select id from public.dependencias order by id limit 1')).rows.map(x => x.id);
  for (const [uid, rol] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [uid, rol, rol === 'secretario' ? dep : null]);
  }
  // El aviso ya encendido con su correo (como quedaría tras el 66), para ver que el 68 no lo toca
  await d.exec(`update public.config set avisos_req_activo = true, avisos_req_copia_ci = 'enlace.ci@cali.gov.co' where id = 1`);

  const leer = async () => (await d.query(LECTURA)).rows[0];
  const antes = await leer();
  eq([antes.estado, antes.a_dependencias, antes.avisos_activo, antes.copia_ci, Number(antes.eslabones_rotos)],
    ['antes del 68', null, 'true', 'enlace.ci@cali.gov.co', 0], 'lectura previa «antes del 68»');
  eq(antes.req_avisos_filas, 0, 'lectura previa: req_avisos_filas es el número 0');

  const r = await d.exec(SCRIPT);
  const ver = r[r.length - 1].rows[0];
  for (const c of ['columna_ok', 'comentario_ok', 'config_auditada', 'solo_admin_escribe']) ok(ver[c], `verificación ${c}`);

  const despues = await leer();
  eq([despues.estado, despues.a_dependencias, despues.avisos_activo, despues.copia_ci], ['con el 68', 'false', 'true', 'enlace.ci@cali.gov.co'],
    'después: «con el 68», solo Control Interno (false) y el aviso y el correo como estaban');
  eq([despues.requerimientos, despues.auditoria, despues.eslabones_rotos, despues.req_avisos_filas],
    [antes.requerimientos, antes.auditoria, antes.eslabones_rotos, antes.req_avisos_filas], 'el 68 no cambia datos ni la auditoría');

  // Repetir no cambia nada
  const huella = async () =>
    (await d.query(`select md5(string_agg(x, '|' order by x)) as h from (
        select column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '') as x
          from information_schema.columns where table_schema = 'public' and table_name = 'config'
        union all select grantee || ':' || privilege_type from information_schema.role_table_grants
         where table_schema = 'public' and table_name = 'config'
        union all select policyname || ':' || coalesce(qual, '') from pg_policies where tablename = 'config'
        union all select tgname from pg_trigger where tgrelid = 'public.config'::regclass) t`)).rows[0].h;
  const h1 = await huella();
  const r2 = await d.exec(SCRIPT);
  ok(Object.values(r2[r2.length - 1].rows[0]).every(x => x === true), 'la repetición sale toda en true');
  eq(await huella(), h1, 'repetir no cambia nada');
  eq((await leer()).auditoria, despues.auditoria, 'repetir no agrega filas de auditoría');

  // Solo el Super administrador la cambia; el cambio queda en la auditoría encadenada
  const aud = async () => Number((await d.query(`select count(*) as c from public.audit_log where tabla = 'config'`)).rows[0].c);
  const a0 = await aud();
  eq(await comoUsuario(d, 'admin', 'update public.config set avisos_req_a_dependencias = true where id = 1'), 1, 'el Super administrador la enciende');
  eq(await aud(), a0 + 1, 'el cambio queda en la auditoría');
  eq(await comoUsuario(d, 'ci', 'update public.config set avisos_req_a_dependencias = false where id = 1'), 0, 'Control Interno no la cambia');
  eq(await comoUsuario(d, 'secA', 'update public.config set avisos_req_a_dependencias = false where id = 1'), 0, 'el secretario no la cambia');
  contiene(await comoUsuario(d, 'anonimo', 'update public.config set avisos_req_a_dependencias = false where id = 1'), 'permission denied',
    'anon no la cambia');
  eq((await leer()).a_dependencias, 'true', 'sigue como la dejó el Super administrador');
  eq(await comoUsuario(d, 'ci', 'select avisos_req_a_dependencias from public.config where id = 1'), 1, 'Control Interno la lee (config_read)');
  contiene(await comoUsuario(d, 'admin', 'update public.config set avisos_req_a_dependencias = null where id = 1'), 'null',
    'no acepta vacío (not null)');
  eq(Number((await leer()).eslabones_rotos), 0, 'la cadena de la auditoría sigue íntegra (0 eslabones rotos)');
  await d.close();
}

// --- 2. Sin el 66: se detiene sin cambiar nada
if (!ANTES) {
  const d = await abrirPglite('script 68 sin el 66');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['66', '68', '69', '72']));
  let error = '';
  try {
    await d.exec(TEXTO_68);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'Falta ejecutar supabase/66_avisos_requerimientos.sql', 'sin el 66: se detiene');
  eq((await d.query(LECTURA)).rows[0].estado, 'FALTA EL 66', 'sin el 66: la lectura previa lo dice');
  eq(Number((await d.query(`select count(*) as c from information_schema.columns where table_name = 'config' and column_name = 'avisos_req_a_dependencias'`)).rows[0].c),
    0, 'sin el 66: no se agregó la columna');
  await d.close();
}

// --- 3. La columna ya existe con otra forma: se detiene; la lectura dice «A MEDIAS»
if (!ANTES) {
  for (const otra of ['text', 'boolean default true', 'boolean']) {
    const d = await abrirPglite('script 68 con otra columna');
    await d.exec(DEFECTO_SUPABASE);
    await d.exec(instaladorSin(['68', '69', '72']));
    await d.exec(`alter table public.config add column avisos_req_a_dependencias ${otra}`);
    let error = '';
    try {
      await d.exec(TEXTO_68);
    } catch (e) {
      error = e.message;
      await d.exec('rollback');
    }
    contiene(error, 'con otro tipo, nula o con otro valor por defecto', `columna previa «${otra}»: se detiene`);
    eq((await d.query(LECTURA)).rows[0].estado, 'A MEDIAS', `columna previa «${otra}»: la lectura dice A MEDIAS`);
    // Validador del PR #280: la verificación final del 68 debe ser fiel (no salir en true con una columna de otra forma)
    const v = (await d.query(VERIFICACION_68)).rows[0];
    eq([v.columna_ok, v.comentario_ok], [false, false], `columna previa «${otra}»: la verificación del 68 no sale en true`);
    await d.close();
  }
  // Validador del PR #280: la columna con la forma correcta pero SIN el comentario del 68 (creada a mano) es «A MEDIAS»;
  // el 68 la completa (no se detiene) y entonces sí sale «con el 68» y todo en true.
  {
    const d = await abrirPglite('script 68 con la columna sin comentario');
    await d.exec(DEFECTO_SUPABASE);
    await d.exec(instaladorSin(['68', '69', '72']));
    await d.exec('alter table public.config add column avisos_req_a_dependencias boolean not null default false');
    eq((await d.query(LECTURA)).rows[0].estado, 'A MEDIAS', 'columna sin comentario: la lectura dice A MEDIAS');
    const v = (await d.query(VERIFICACION_68)).rows[0];
    eq([v.columna_ok, v.comentario_ok], [true, false], 'columna sin comentario: la verificación marca el comentario en false');
    const r = await d.exec(TEXTO_68);
    ok(Object.values(r[r.length - 1].rows[0]).every(x => x === true), 'columna sin comentario: el 68 la completa y sale todo en true');
    eq((await d.query(LECTURA)).rows[0].estado, 'con el 68', 'columna sin comentario: después «con el 68»');
    await d.close();
  }
}

// --- 4. El 00 completo (como control-entes-prueba) ya trae la columna en false
if (!ANTES) {
  const d = await abrirPglite('script 68 en el 00');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(leerScript('00_instalar_todo.sql'));
  eq((await d.query(LECTURA)).rows[0].estado, 'con el 68', 'el 00 completo: «con el 68»');
  eq((await d.query('select avisos_req_a_dependencias as v from public.config where id = 1')).rows[0].v, false, 'el 00 completo: en false');
  await d.close();
}

console.log(`OK: ${n} verificaciones del script 68 (aviso solo a Control Interno)`);
