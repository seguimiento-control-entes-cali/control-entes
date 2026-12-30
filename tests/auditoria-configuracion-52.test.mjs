/* Script 52 (hallazgo S-3: los cambios de Configuración no quedaban en la auditoría) en un PostgreSQL real (PGlite), sin
   Supabase y con datos inventados. Dos bases:
     antes : el instalador SIN el 52 (la base de hoy): se REPRODUCE el hallazgo (el Super administrador cambia un ajuste
             y audit_log no recibe ninguna fila de config);
     con52 : el instalador completo: el cambio entra a audit_log con quién, el «de → a» y la cadena SHA-256 íntegra; las
             marcas de ejecución de las funciones (respaldo_ultimo, resumen_ultimo, avisos_ultimo y sus detalles) no.
   CE_PROBAR_COMO=antes corre las expectativas de con52 sobre la base SIN el 52: debe FALLAR (demuestra que la prueba
   detecta la falta del script). Además: verificación, repetición, reversa (desactiva) y volver a aplicar, protección
   ante un disparador ajeno con el mismo nombre, lectura previa sin error y sin la palabra que el conector rechaza.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 52 (auditoría de Configuración)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const ADMIN = '00000000-0000-4000-8000-000000005201';
const SECRE = '00000000-0000-4000-8000-000000005202';
const SCRIPT_52 = leerScript('52_auditoria_configuracion.sql');
const DESHACER_52 = leerConsulta('deshacer_52.sql');
const LECTURA_52 = leerConsulta('lectura_previa_52.sql');
for (const [nombre, texto] of [['52', SCRIPT_52], ['deshacer_52', DESHACER_52], ['lectura_previa_52', LECTURA_52]]) {
  eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
}

async function nuevaBase(modo) {
  const d = await abrirPglite('script 52 (' + modo + ')');
  await d.exec(modo === 'antes' ? instaladorSin(['52', '55', '68', '69', '72']) : leerScript('00_instalar_todo.sql'));
  const dep = (await d.query('select min(id) as id from public.dependencias')).rows[0].id;
  for (const [uid, rol, depId] of [[ADMIN, 'admin', null], [SECRE, 'secretario', dep]]) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [uid, rol, depId]);
  }
  return d;
}

/* Ejecuta como una cuenta (aal2, como el Super administrador con código) o como el SQL Editor ('sql'). Confirma. */
async function como(d, quien, sql, params = []) {
  if (quien === 'sql') return (await d.query(sql, params)).rows;
  await d.exec('begin');
  try {
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [quien]);
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
    await d.exec('set local role authenticated');
    const r = await d.query(sql, params);
    await d.exec('commit');
    return r.rows;
  } catch (e) {
    await d.exec('rollback');
    throw e;
  }
}
const filasConfig = async d =>
  (await d.query(`select accion, usuario, cambios, payload from public.audit_log where tabla = 'config' order by id`)).rows;
// La cadena se recalcula igual que verificar_cadena_auditoria() (01_schema.sql:248-270), sin pedir sesión.
const CADENA = `select count(*)::int as total,
       count(*) filter (where prev_hash <> coalesce(prev_calc, repeat('0', 64))
                           or hash <> public.audit_hash(coalesce(prev_calc, repeat('0', 64)), tabla, accion, registro_id,
                                                        usuario, created_at, payload, cambios))::int as rotos
  from (select a.*, lag(hash) over (order by id) as prev_calc from public.audit_log a) x`;

/* ---- 1. Batería principal ---- */
const MODO = process.env.CE_PROBAR_COMO === 'antes' ? 'antes' : 'con52';
{
  const d = await nuevaBase(MODO);
  const antes = (await filasConfig(d)).length;

  // El Super administrador cambia los días del semáforo y el correo disciplinario
  await como(d, ADMIN, `update public.config set dias_rojo = 7, correo_disciplinario = 'control.ficticio@cali.gov.co' where id = 1`);
  let f = await filasConfig(d);
  eq(f.length - antes, 1, 'un cambio de ajuste deja una fila de config en audit_log');
  const u = f[f.length - 1];
  eq(u.accion, 'UPDATE', 'la fila es un UPDATE');
  eq(u.usuario, ADMIN, 'la fila dice quién cambió (auth.uid del Super administrador)');
  eq(u.cambios.dias_rojo, { de: 5, a: 7 }, 'la fila guarda el «de → a» de dias_rojo');
  eq(u.cambios.correo_disciplinario, { de: '', a: 'control.ficticio@cali.gov.co' }, 'y el del correo disciplinario');

  // Marcas de ejecución (como las escriben las funciones respaldo, resumen-semanal y avisos-planes): no entran
  await como(d, 'sql', `update public.config set respaldo_ultimo = now(), respaldo_ultimo_detalle = 'copia ficticia' where id = 1`);
  await como(d, 'sql', `update public.config set resumen_ultimo = now(), resumen_ultimo_detalle = 'x', avisos_ultimo = now(), avisos_ultimo_detalle = 'y' where id = 1`);
  eq((await filasConfig(d)).length - antes, 1, 'las marcas *_ultimo de las funciones no agregan filas a la cadena');

  // Una orden que no cambia nada no deja fila
  await como(d, ADMIN, 'update public.config set dias_rojo = dias_rojo where id = 1');
  eq((await filasConfig(d)).length - antes, 1, 'una actualización sin cambios no deja fila');

  // Un ajuste junto con una marca: la fila entra (completa)
  await como(d, 'sql', `update public.config set avisos_activo = true, avisos_ultimo = now() where id = 1`);
  f = await filasConfig(d);
  eq(f.length - antes, 2, 'un ajuste junto con una marca sí deja fila');
  eq(f[f.length - 1].usuario, 'sistema', 'desde el SQL Editor (sin sesión) el usuario es «sistema»');
  eq('avisos_activo' in f[f.length - 1].cambios, true, 'la fila trae el cambio del ajuste');

  // El firmante de los planes (script 43) también queda
  await como(d, ADMIN, `update public.config set firmante_planes_nombre = 'Nombre Ficticio' where id = 1`);
  eq((await filasConfig(d)).length - antes, 3, 'cambiar el firmante de los planes deja fila');

  // La RLS sigue igual: el secretario no puede cambiar la configuración (0 filas) y no deja rastro
  const r = await como(d, SECRE, 'update public.config set dias_rojo = 9 where id = 1 returning id');
  eq(r.length, 0, 'el secretario no cambia la configuración (config_write)');
  eq((await filasConfig(d)).length - antes, 3, 'un intento sin efecto no deja fila');

  // La cadena SHA-256 sigue íntegra con las filas nuevas
  const c = (await d.query(CADENA)).rows[0];
  eq(c.rotos, 0, 'la cadena de auditoría sigue íntegra (0 eslabones rotos)');
  await d.close();
}

/* ---- 2. Hallazgo reproducido en la base de hoy (solo en la corrida normal) ---- */
if (MODO === 'con52') {
  const d = await nuevaBase('antes');
  const antes = (await filasConfig(d)).length;
  await como(d, ADMIN, 'update public.config set dias_rojo = 8 where id = 1');
  eq((await filasConfig(d)).length - antes, 0, 'SIN el 52 el cambio de configuración no deja rastro (S-3 reproducido)');

  // Aplicar el 52 sobre la base de hoy: verificación en true y desde ahí audita
  const v = await ejecutarYVerificar(d, SCRIPT_52);
  eq(Object.values(v).every(x => x === true), true, `verificación del 52 sobre la base de hoy: ${JSON.stringify(v)}`);
  await como(d, ADMIN, 'update public.config set dias_rojo = 6 where id = 1');
  eq((await filasConfig(d)).length - antes, 1, 'después del 52 el cambio deja fila');

  // Repetición: igual, sin duplicar disparadores
  const v2 = await ejecutarYVerificar(d, SCRIPT_52);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 52: verificación en true');
  const nTrg = (await d.query(`select count(*)::int as n from pg_trigger where tgrelid = 'public.config'::regclass and not tgisinternal`)).rows[0].n;
  eq(nTrg, 2, 'public.config tiene exactamente los dos disparadores del 52');
  await como(d, ADMIN, 'update public.config set dias_rojo = 5 where id = 1');
  eq((await filasConfig(d)).length - antes, 2, 'tras repetir, un cambio deja UNA fila (no dos)');

  // Reversa: desactiva; volver a aplicar: activa
  const rv = await ejecutarYVerificar(d, DESHACER_52);
  eq(Object.values(rv).every(x => x === true), true, `verificación de la reversa: ${JSON.stringify(rv)}`);
  await como(d, ADMIN, 'update public.config set dias_rojo = 4 where id = 1');
  eq((await filasConfig(d)).length - antes, 2, 'con la reversa, el cambio no deja fila');
  const v3 = await ejecutarYVerificar(d, SCRIPT_52);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 52 tras la reversa: verificación en true');
  await como(d, ADMIN, 'update public.config set dias_rojo = 5 where id = 1');
  eq((await filasConfig(d)).length - antes, 3, 'aplicado de nuevo, el cambio deja fila');
  eq((await d.query(CADENA)).rows[0].rotos, 0, 'cadena íntegra tras reversa y nueva aplicación');

  // Borrar y volver a crear la fila desde el SQL Editor también queda (trg_audit_config: INSERT y DELETE)
  await como(d, 'sql', 'delete from public.config where id = 1');
  await como(d, 'sql', 'insert into public.config (id) values (1)');
  eq((await filasConfig(d)).slice(-2).map(x => x.accion), ['DELETE', 'INSERT'], 'borrar y crear la fila de config deja DELETE e INSERT');
  eq((await d.query(CADENA)).rows[0].rotos, 0, 'cadena íntegra tras borrar y crear la fila');

  // Lectura previa: corre sin error
  await d.exec(LECTURA_52);
  n++;
  await d.close();

  // Protección: un disparador ajeno con el mismo nombre detiene el 52 sin cambiar nada
  const p = await nuevaBase('antes');
  await p.exec(`create function public.otra_funcion() returns trigger language plpgsql as $$ begin return new; end $$;
                create trigger trg_audit_config after update on public.config for each row execute function public.otra_funcion();`);
  let error = '';
  try {
    await p.exec(SCRIPT_52);
  } catch (e) {
    error = e.message;
  }
  eq(/no llama a audit_trigger/.test(error), true, `el 52 se detiene ante un disparador ajeno: ${error}`);
  await p.exec('rollback').catch(() => {});
  const quedan = (await p.query(`select tgname from pg_trigger where tgrelid = 'public.config'::regclass and not tgisinternal`)).rows;
  eq(quedan.map(x => x.tgname), ['trg_audit_config'], 'no se creó trg_audit_config_upd (no cambió nada)');
  await p.close();
}

console.log(`OK script 52 (auditoría de Configuración, ${MODO}): ${n} verificaciones`);
