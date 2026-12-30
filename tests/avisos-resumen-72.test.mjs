/* Script 72 (copia a Control Interno: resumen CADA 5 DÍAS; decisión de Erika del 30-dic-2026) en un PostgreSQL real
   (PGlite), sin Supabase y con datos inventados. Comprueba: sobre la base EXACTA «como producción» (con el 66, el 68 y el
   69, sin el 72) la lectura previa dice «antes del 72»; el 72 sale todo en true; la columna nace vacía sin cambiar
   requerimientos, req_avisos ni la auditoría, ni la casilla, el correo de Control Interno o el interruptor del 68; se puede
   repetir sin cambiar nada; la escribe service_role (la función) y el Super administrador, no Control Interno, el
   secretario ni anon, y el cambio queda en la auditoría encadenada; acepta solo fechas; se detiene sin el 66, sin el 68 y
   si la columna ya existe con otra forma; la reversa (deshacer_72) la vacía y no la quita.
   CE_PROBAR_COMO=antes corre las expectativas SIN el 72: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerConsulta, leerScript } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 72 (resumen cada 5 días)');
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
const TEXTO_72 = leerScript('72_avisos_resumen_cada_5_dias.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_72;
const LECTURA = leerConsulta('lectura_previa_72.sql');
const DESHACER = leerConsulta('deshacer_72.sql');
const VERIFICACION_72 = TEXTO_72.slice(TEXTO_72.lastIndexOf('\ncommit;') + '\ncommit;'.length);
eq([TEXTO_72, LECTURA, DESHACER].some(t => /\bdrop\b|\btruncate\b/i.test(t)), false,
  'el 72, su lectura previa y su reversa no traen palabras que el conector de Supabase rechaza');
eq((TEXTO_72.match(/^begin;$/gm) || []).length === 1 && /^commit;$/m.test(TEXTO_72), true, 'el 72 es una sola transacción');
eq(/hervin|@cali\.gov\.co/i.test(TEXTO_72.replace(/--.*$/gm, '')), false, 'el 72 no escribe correos');
ok(/aprobación expresa de Erika/.test(DESHACER), 'la reversa pide el «sí» de Erika');

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const U = { admin: [id(7211), 'admin', 'aal2'], ci: [id(7212), 'control_interno', 'aal2'], secA: [id(7213), 'secretario', 'aal1'] };

async function comoUsuario(d, quien, sql) {
  await d.exec('begin');
  try {
    if (quien === 'anonimo') await d.exec('set local role anon');
    else if (quien === 'servicio') await d.exec('set local role service_role');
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
const fallo = async (d, sql) => {
  try {
    await d.exec(sql);
    return '';
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
};

// --- 1. La base «como producción» (con el 66, el 68 y el 69; sin el 24), sin el 72
{
  const { generar } = await import(new URL('../scripts/generar-instalador.mjs', import.meta.url).href);
  const d = await abrirPglite('script 72 como producción');
  await d.exec(DEFECTO_SUPABASE);
  const sql = generar({ comoProduccion: true, tambienSin: ['72'] });
  ok(/>{20} 69_[^ ]+\.sql <{20}/.test(sql) && !/>{20} 72_/.test(sql), 'como producción: trae el 69, sin el 72');
  await d.exec(sql);
  const [dep] = (await d.query('select id from public.dependencias order by id limit 1')).rows.map(x => x.id);
  for (const [uid, rol] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [uid, rol, rol === 'secretario' ? dep : null]);
  }
  // Como producción hoy: aviso encendido, solo Control Interno, con su correo (inventado)
  await d.exec(`update public.config set avisos_req_activo = true, avisos_req_copia_ci = 'enlace.ci@cali.gov.co', avisos_req_a_dependencias = false where id = 1`);

  const leer = async () => (await d.query(LECTURA)).rows[0];
  const antes = await leer();
  eq([antes.estado, antes.ultimo_resumen, antes.avisos_activo, antes.copia_ci, antes.a_dependencias, Number(antes.eslabones_rotos)],
    ['antes del 72', null, 'true', 'enlace.ci@cali.gov.co', 'false', 0], 'lectura previa «antes del 72»');
  eq(antes.req_avisos_filas, 0, 'lectura previa: req_avisos_filas es el número 0');

  const r = await d.exec(SCRIPT);
  const ver = r[r.length - 1].rows[0];
  for (const c of ['columna_ok', 'comentario_ok', 'sigue_el_68', 'config_auditada', 'solo_admin_escribe']) ok(ver[c], `verificación ${c}`);

  const despues = await leer();
  eq([despues.estado, despues.ultimo_resumen, despues.avisos_activo, despues.copia_ci, despues.a_dependencias],
    ['con el 72', null, 'true', 'enlace.ci@cali.gov.co', 'false'], 'después: «con el 72», vacía, y lo del 66 y el 68 como estaba');
  eq([despues.requerimientos, despues.auditoria, despues.eslabones_rotos, despues.req_avisos_filas],
    [antes.requerimientos, antes.auditoria, antes.eslabones_rotos, antes.req_avisos_filas], 'el 72 no cambia datos, ni req_avisos, ni la auditoría');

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

  // La escribe la función (service_role) y el Super administrador; nadie más. Queda en la auditoría encadenada.
  const aud = async () => Number((await d.query(`select count(*) as c from public.audit_log where tabla = 'config'`)).rows[0].c);
  const a0 = await aud();
  eq(await comoUsuario(d, 'servicio', `update public.config set avisos_req_ultimo_resumen = date '2026-12-30' where id = 1`), 1, 'la función (service_role) anota el resumen');
  eq(await aud(), a0 + 1, 'el cambio queda en la auditoría');
  eq((await leer()).ultimo_resumen, '2026-12-30', 'queda la fecha del resumen');
  eq(await comoUsuario(d, 'admin', `update public.config set avisos_req_ultimo_resumen = null where id = 1`), 1, 'el Super administrador puede vaciarla');
  eq(await comoUsuario(d, 'ci', `update public.config set avisos_req_ultimo_resumen = date '2026-12-01' where id = 1`), 0, 'Control Interno no la cambia');
  eq(await comoUsuario(d, 'secA', `update public.config set avisos_req_ultimo_resumen = date '2026-12-01' where id = 1`), 0, 'el secretario no la cambia');
  contiene(await comoUsuario(d, 'anonimo', `update public.config set avisos_req_ultimo_resumen = date '2026-12-01' where id = 1`), 'permission denied', 'anon no la cambia');
  eq((await leer()).ultimo_resumen, null, 'sigue como la dejó el Super administrador');
  contiene(await comoUsuario(d, 'servicio', `update public.config set avisos_req_ultimo_resumen = 'mañana' where id = 1`), 'date', 'solo acepta fechas');
  eq(await comoUsuario(d, 'ci', 'select avisos_req_ultimo_resumen from public.config where id = 1'), 1, 'Control Interno la lee (config_read)');
  eq(Number((await leer()).eslabones_rotos), 0, 'la cadena de la auditoría sigue íntegra (0 eslabones rotos)');

  // La reversa: vacía la fecha y deja la columna
  if (!ANTES) {
    await d.exec(`update public.config set avisos_req_ultimo_resumen = date '2026-12-30' where id = 1`);
    const rd = await d.exec(DESHACER);
    eq(rd[rd.length - 1].rows[0].ultimo_resumen_vacio, true, 'deshacer_72: la fecha queda vacía');
    eq((await leer()).estado, 'con el 72', 'deshacer_72: la columna sigue');
    const rd2 = await d.exec(DESHACER);
    eq(rd2[rd2.length - 1].rows[0].ultimo_resumen_vacio, true, 'deshacer_72: se puede repetir');
  }
  await d.close();
}

// --- 2. Sin el 66 o sin el 68: se detiene sin cambiar nada
if (!ANTES) {
  for (const [sin, msg, estado] of [
    [['66', '68', '69', '72'], '66_avisos_requerimientos.sql', 'FALTA EL 66'],
    [['68', '69', '72'], '68_avisos_solo_control_interno.sql', 'FALTA EL 68']
  ]) {
    const d = await abrirPglite('script 72 sin el ' + sin[0]);
    await d.exec(DEFECTO_SUPABASE);
    await d.exec(instaladorSin(sin));
    contiene(await fallo(d, TEXTO_72), 'Falta ejecutar supabase/' + msg, `sin el ${sin[0]}: se detiene`);
    eq((await d.query(LECTURA)).rows[0].estado, estado, `sin el ${sin[0]}: la lectura previa lo dice`);
    eq(Number((await d.query(`select count(*) as c from information_schema.columns where table_name = 'config' and column_name = 'avisos_req_ultimo_resumen'`)).rows[0].c),
      0, `sin el ${sin[0]}: no se agregó la columna`);
    contiene(await fallo(d, DESHACER), 'El script 72 no está instalado', `sin el ${sin[0]}: la reversa tampoco hace nada`);
    await d.close();
  }
}

// --- 3. La columna ya existe con otra forma: se detiene; la lectura dice «A MEDIAS»; la verificación no sale en true
if (!ANTES) {
  for (const otra of ['text', 'date default current_date', 'date not null default current_date', 'timestamptz']) {
    const d = await abrirPglite('script 72 con otra columna');
    await d.exec(DEFECTO_SUPABASE);
    await d.exec(instaladorSin(['72']));
    await d.exec(`alter table public.config add column avisos_req_ultimo_resumen ${otra}`);
    contiene(await fallo(d, TEXTO_72), 'con otro tipo, no nula o con valor por defecto', `columna previa «${otra}»: se detiene`);
    eq((await d.query(LECTURA)).rows[0].estado, 'A MEDIAS', `columna previa «${otra}»: la lectura dice A MEDIAS`);
    const v = (await d.query(VERIFICACION_72)).rows[0];
    eq([v.columna_ok, v.comentario_ok], [false, false], `columna previa «${otra}»: la verificación del 72 no sale en true`);
    await d.close();
  }
  // La columna con la forma correcta pero SIN el comentario (creada a mano): «A MEDIAS»; el 72 la completa
  const d = await abrirPglite('script 72 con la columna sin comentario');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['72']));
  await d.exec('alter table public.config add column avisos_req_ultimo_resumen date');
  eq((await d.query(LECTURA)).rows[0].estado, 'A MEDIAS', 'columna sin comentario: A MEDIAS');
  const r = await d.exec(TEXTO_72);
  ok(Object.values(r[r.length - 1].rows[0]).every(x => x === true), 'columna sin comentario: el 72 la completa y sale todo en true');
  eq((await d.query(LECTURA)).rows[0].estado, 'con el 72', 'columna sin comentario: después «con el 72»');
  await d.close();
}

// --- 4. El 00 completo (como control-entes-prueba) ya trae la columna vacía
if (!ANTES) {
  const d = await abrirPglite('script 72 en el 00');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(leerScript('00_instalar_todo.sql'));
  eq((await d.query(LECTURA)).rows[0].estado, 'con el 72', 'el 00 completo: «con el 72»');
  eq((await d.query('select avisos_req_ultimo_resumen as v from public.config where id = 1')).rows[0].v, null, 'el 00 completo: vacía');
  await d.close();
}

console.log(`OK: ${n} verificaciones del script 72 (resumen cada 5 días a Control Interno)`);
