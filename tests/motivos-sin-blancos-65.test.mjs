/* Script 65: un motivo hecho solo de saltos de línea, tabuladores u otros espacios en blanco ya no cuenta como motivo
   (observación O-2 de docs/backend/VALIDACION_PR_266.md). PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   Prueba, en los cinco lugares que exigen motivo (cerrar plan, eliminar con motivo, anotar el motivo del borrado, corregir y
   reabrir un requerimiento) y en la tabla pm_motivos: motivos de solo saltos de línea, de solo tabuladores y de una mezcla
   (también espacios Unicode) se rechazan con el MISMO mensaje de hoy; un motivo válido se acepta y se guarda recortado;
   la regla coincide con trim() de JavaScript; permisos, seguridad y dueño iguales; repetición, protección, instalación
   parcial y reversa letra por letra.
   CE_PROBAR_COMO=antes corre las expectativas sobre la base SIN el 65: debe FALLAR (demuestra que la prueba detecta el
   problema). Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 65 (motivos sin espacios en blanco)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const ANTES = process.env.CE_PROBAR_COMO === 'antes';
const TEXTO_65 = leerScript('65_motivos_sin_espacios_en_blanco.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_65;
const LECTURA = leerConsulta('lectura_previa_65.sql');
const DESHACER = leerConsulta('deshacer_65.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_65, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const FIRMAS = [
  'public.pm_planes_cierre_guard()',
  'public.pm_motivo_anotar(text,text,text,text)',
  'public.pm_eliminar_con_motivo(text,uuid,text)',
  'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)',
  'public.reabrir_requerimiento(uuid,text)'
];
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const P1 = id(6501), P2 = id(6502), H3 = id(6513), RA = id(6521), RC = id(6522);
const U = {
  admin: [id(6531), 'admin', null],
  ci: [id(6532), 'control_interno', null],
  secA: [id(6533), 'secretario', 'A']
};
const MOTIVO = 'Se registró por error: corresponde a otro informe';
/* Motivos SIN texto: deben rechazarse (sin el 65, la base los aceptaba porque btrim solo quita « ») */
const SIN_TEXTO = {
  saltos: '\n'.repeat(12),
  tabuladores: '\t'.repeat(12),
  mezcla: ' \n\t\r\v\f\u00a0\u2003\u3000\ufeff\u2028 \n\t',
  corto_con_saltos: '\n\n\nabc\n\n\n\n\n\n\n'
};
const MSG = {
  cierre: 'Escriba el motivo del cierre del plan (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.',
  eliminar: 'Escriba el motivo de la eliminación (mínimo 10 caracteres)',
  anotar: 'Escriba el motivo de la eliminación (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.',
  corregir: 'Escriba el motivo de la corrección (mínimo 10 caracteres).',
  reabrir: 'Escriba el motivo de la reapertura (mínimo 10 caracteres).'
};

async function base({ sin = ['24', '37', '65'] } = {}) {
  const d = await abrirPglite('script 65');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(sin));
  const [A] = (await d.query('select id from public.dependencias order by id limit 1')).rows.map(x => x.id);
  const [E1] = (await d.query('select id from public.entes order by id limit 1')).rows.map(x => x.id);
  d.DEP = { A };
  d.ENTE = E1;
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [uid, rol, dep ? A : null]);
  }
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, suscrito_nombre, suscrito_cargo) values
      ('${P1}', 'OTRO', 'Contraloría ficticia', 'PRUEBA 65 en ejecución', '2026-01-15', 'en_ejecucion', 'Nombre Ficticio', 'Alcalde'),
      ('${P2}', 'OTRO', 'Contraloría ficticia', 'PRUEBA 65 en formulación', '2026-01-15', 'formulacion', '', '');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado) values
      ('${H3}', '${P2}', '3', 'PRUEBA borrador sin acciones', ${A}, 'borrador');
    select set_config('pm.interno', '', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${RA}', '2026EE006501', 2026, ${E1}, ${A}, 'PRUEBA 65 abierto', '2026-10-01', '2026-10-20'),
      ('${RC}', '2026EE006502', 2026, ${E1}, ${A}, 'PRUEBA 65 cerrado por error', '2026-10-01', '2026-10-20');
    select set_config('req.interno', '1', false);
    update public.requerimientos set estado = 'cerrado', orfeo_salida = '20261100006599', fecha_cierre = '2026-10-15' where id = '${RC}';
    select set_config('req.interno', '', false);`);
  return d;
}

/* Pasos [quien, sql, parámetros] en UNA transacción que se deshace al final; 'sql' = sin usuario (SQL Editor). */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
          await d.exec('set local role authenticated');
        }
        const r = await d.query(sql, params);
        res.push({ filas: r.rows });
        await d.exec('reset role');
        await d.exec('release savepoint paso');
      } catch (e) {
        await d.exec('rollback to savepoint paso');
        await d.exec('reset role');
        res.push({ error: e.message });
      }
    }
  } finally {
    await d.exec('rollback');
  }
  return res;
}
const res = r => (r.error ? r.error : r.filas[0] && 'v' in r.filas[0] ? r.filas[0].v : r.filas.length);

/* Las cinco entradas, cada una devuelve [pasos] cuyo ÚLTIMO resultado es el que se mira */
const ENTRADAS = {
  cierre: m => [['ci', `update public.pm_planes set estado = 'cerrado', cierre_motivo = $1 where id = '${P1}' returning cierre_motivo as v`, [m]]],
  eliminar: m => [['ci', 'select true as v from public.pm_eliminar_con_motivo($1, $2, $3)', ['hall', H3, m]]],
  // Borrado directo por la API con el ajuste puesto a mano (SQL crudo): lo frena pm_motivo_anotar dentro del disparador
  anotar: m => [
    ['ci', `select set_config('pm.motivo_eliminar', $1, true) is not null as v`, [m]],
    ['ci', `delete from public.pm_hallazgos where id = '${H3}' returning true as v`]
  ],
  corregir: (m, d) => [
    ['admin', 'select true as v from public.corregir_requerimiento($1, $2, $3, $4, $5, $6, $7, $8)',
      [RA, '2026EE006501', d.ENTE, d.DEP.A, 'PRUEBA 65 abierto (asunto corregido)', '2026-10-01', '2026-10-20', m]]
  ],
  reabrir: m => [['admin', 'select true as v from public.reabrir_requerimiento($1, $2)', [RC, m]]]
};
/* Qué quedó guardado tras una entrada aceptada */
const GUARDADO = {
  cierre: `select cierre_motivo as v from public.pm_planes where id = '${P1}'`,
  eliminar: `select motivo as v from public.pm_motivos where registro_id = '${H3}' order by id desc limit 1`,
  anotar: `select motivo as v from public.pm_motivos where registro_id = '${H3}' order by id desc limit 1`,
  corregir: `select correccion_motivo as v from public.requerimientos where id = '${RA}'`,
  reabrir: `select reapertura_motivo as v from public.requerimientos where id = '${RC}'`
};

async function probarEntradas(d, nombre) {
  for (const [entrada, pasos] of Object.entries(ENTRADAS)) {
    for (const [caso, m] of Object.entries(SIN_TEXTO)) {
      const r = await flujo(d, pasos(m, d));
      eq(res(r[r.length - 1]), MSG[entrada], `${nombre} · ${entrada}: motivo «${caso}» rechazado con el mensaje de hoy`);
    }
    // Válido, con espacios en blanco alrededor: se acepta y se guarda recortado
    const r = await flujo(d, [...pasos(`\n\t ${MOTIVO}\u00a0\r\n`, d), ['sql', GUARDADO[entrada]]]);
    eq(res(r[r.length - 1]), MOTIVO, `${nombre} · ${entrada}: un motivo válido se acepta y se guarda sin los espacios de alrededor`);
    // Texto de 995 caracteres con 20 saltos de línea alrededor: vale (lo que cuenta es el texto)
    const largo = 'x'.repeat(995);
    const r2 = await flujo(d, [...pasos(`${'\n'.repeat(10)}${largo}${'\n'.repeat(10)}`, d), ['sql', GUARDADO[entrada]]]);
    eq(res(r2[r2.length - 1]), largo, `${nombre} · ${entrada}: el largo se mide sin los espacios en blanco de alrededor`);
  }
  // La tabla pm_motivos también lo rechaza (SQL Editor, sin pasar por las funciones)
  const t = await flujo(d, [
    ['sql', `insert into public.pm_motivos (operacion, tabla, registro_id, descripcion, motivo) values ('eliminar', 'pm_planes', 'x', '', $1) returning true as v`,
      [SIN_TEXTO.saltos]]
  ]);
  eq(/pm_motivos_motivo_con_texto/.test(res(t[0])), true, `${nombre}: pm_motivos rechaza un motivo de solo saltos de línea`);
}

/* ---- 1. Comportamiento (con CE_PROBAR_COMO=antes, sobre la base SIN el 65: debe fallar) ---- */
for (const sin of [['24', '37', '65'], ['65']]) {
  const nombre = sin.length > 1 ? 'como producción (sin 24 ni 37)' : 'como control-entes-prueba (00 completo)';
  const d = await base({ sin });
  const previa0 = await ejecutarYVerificar(d, LECTURA);
  eq(
    [previa0.estado, previa0.cierre, previa0.anotar, previa0.eliminar, previa0.corregir, previa0.reabrir, previa0.restriccion_motivos],
    ['antes del 65', 'del 60', 'del 60', 'del 60', 'del 62', 'del 63', false],
    `${nombre}: lectura previa «antes del 65»`
  );
  const huellasAntes = (await d.query(`select string_agg(md5(prosrc), ',' order by oid) as v from pg_proc where oid = any($1::regprocedure[])`, [FIRMAS])).rows[0].v;
  const v = await ejecutarYVerificar(d, SCRIPT);
  if (!ANTES)
    eq(v, { cierre_plan: true, anotar_motivo: true, eliminar_con_motivo: true, corregir_requerimiento: true, reabrir_requerimiento: true,
      public_no_ejecuta: true, restriccion_motivos: true }, `${nombre}: el 65 se instala, verificación 7/7`);
  await probarEntradas(d, nombre);
  if (ANTES) {
    await d.close();
    continue;
  }
  const previa1 = await ejecutarYVerificar(d, LECTURA);
  eq([previa1.estado, previa1.cierre, previa1.corregir, previa1.reabrir], ['con el 65', 'del 65', 'del 65', 'del 65'], `${nombre}: después «con el 65»`);
  eq(previa1.seguridad, previa0.seguridad, `${nombre}: seguridad, search_path, dueño y quién ejecuta IGUALES antes y después`);
  eq(/anon|PUBLIC/.test(previa1.seguridad), false, `${nombre}: ninguna la ejecuta anon ni PUBLIC`);
  eq([previa1.motivos_sin_texto, previa1.auditoria, previa1.eslabones_rotos], [previa0.motivos_sin_texto, previa0.auditoria, previa0.eslabones_rotos],
    `${nombre}: el 65 no cambia datos ni escribe en la auditoría`);
  // Repetir no cambia nada
  eq(Object.values(await ejecutarYVerificar(d, SCRIPT)).every(x => x === true), true, `${nombre}: el 65 se puede repetir`);
  eq(await ejecutarYVerificar(d, LECTURA), previa1, `${nombre}: y repetirlo no cambia nada`);
  // Si alguien abrió una función a anon o PUBLIC, el 65 deja los permisos de su script
  await d.exec('grant execute on function public.reabrir_requerimiento(uuid, text) to public, anon');
  await d.exec('grant execute on function public.pm_planes_cierre_guard() to authenticated');
  eq(Object.values(await ejecutarYVerificar(d, SCRIPT)).every(x => x === true), true, `${nombre}: el 65 vuelve a cerrar anon, PUBLIC y authenticated`);
  eq((await ejecutarYVerificar(d, LECTURA)).seguridad, previa0.seguridad, `${nombre}: y los permisos quedan iguales a los de antes`);
  // Reversa: letra por letra la del 60, 62 y 63 (y se puede repetir)
  for (let i = 0; i < 2; i++)
    eq(Object.values(await ejecutarYVerificar(d, DESHACER)).every(x => x === true), true, `${nombre}: la reversa deja las de antes (vuelta ${i + 1})`);
  eq((await d.query(`select string_agg(md5(prosrc), ',' order by oid) as v from pg_proc where oid = any($1::regprocedure[])`, [FIRMAS])).rows[0].v,
    huellasAntes, `${nombre}: la reversa es letra por letra la del 60, 62 y 63`);
  const previa2 = await ejecutarYVerificar(d, LECTURA);
  eq([previa2.estado, previa2.seguridad], ['revertido (deshacer_65)', previa0.seguridad], `${nombre}: tras la reversa, «revertido» y permisos iguales`);
  const r = await flujo(d, ENTRADAS.reabrir(SIN_TEXTO.saltos));
  eq(res(r[0]), true, `${nombre}: tras la reversa vuelve el comportamiento de antes (O-2 abierta otra vez)`);
  eq(Object.values(await ejecutarYVerificar(d, SCRIPT)).every(x => x === true), true, `${nombre}: el 65 se puede volver a aplicar`);
  // Protección: una función distinta → el 65 y la reversa se detienen sin cambiar nada
  await d.exec(`do $$ begin execute replace(pg_get_functiondef('public.reabrir_requerimiento(uuid,text)'::regprocedure), 'no hay nada que reabrir', 'nada que reabrir'); end $$;`);
  const ajena = (await d.query(`select md5(prosrc) as m from pg_proc where oid = 'public.reabrir_requerimiento(uuid,text)'::regprocedure`)).rows[0].m;
  const otra = (await d.query(`select md5(prosrc) as m from pg_proc where oid = 'public.pm_planes_cierre_guard()'::regprocedure`)).rows[0].m;
  for (const [nom, texto] of [['65', TEXTO_65], ['deshacer_65', DESHACER]]) {
    await assert.rejects(d.exec(texto), /reabrir_requerimiento\(uuid,text\) no es la del script 60, 62 o 63 ni la de?l? ?(este|65) \(huella [0-9a-f]{32}\)\. No se cambió nada/);
    n++;
    await d.exec('rollback');
    eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = 'public.reabrir_requerimiento(uuid,text)'::regprocedure`)).rows[0].m, ajena,
      `${nombre}: ${nom} no toca una función desconocida`);
    eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = 'public.pm_planes_cierre_guard()'::regprocedure`)).rows[0].m, otra,
      `${nombre}: ${nom} tampoco cambia las demás`);
  }
  eq([(await ejecutarYVerificar(d, LECTURA)).estado, (await ejecutarYVerificar(d, LECTURA)).reabrir], ['A MEDIAS', 'DESCONOCIDA'], `${nombre}: la lectura previa lo dice`);
  await d.close();
}
if (ANTES) {
  console.log(`motivos-sin-blancos-65.test.mjs (CE_PROBAR_COMO=antes): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. La regla coincide con trim() de JavaScript (la 3.0) en los espacios de \s de JavaScript ---- */
{
  const d = await abrirPglite('script 65');
  const PATRON = TEXTO_65.match(/'(\^\[[^']+\]\+\|\[[^']+\]\+\$)'/)[1];
  const blancos = ['\t', '\n', '\v', '\f', '\r', ' ', '\u00a0', '\u1680', '\u2000', '\u2005', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff'];
  for (const b of blancos) {
    const s = `${b}${b}a${b}b${b}${b}`;
    const r = (await d.query(`select regexp_replace($1, '${PATRON}', '', 'g') as v`, [s])).rows[0].v;
    eq(r, s.trim(), `el carácter U+${b.charCodeAt(0).toString(16).padStart(4, '0')} se recorta igual que trim() de JavaScript`);
  }
  // strip() de Python (el backend) quita además \x1c-\x1f y \x85: la base también
  for (const b of ['\u001c', '\u001f', '\u0085'])
    eq((await d.query(`select regexp_replace($1, '${PATRON}', '', 'g') as v`, [`${b}a${b}`])).rows[0].v, 'a',
      `U+${b.charCodeAt(0).toString(16).padStart(4, '0')} se recorta como strip() de Python`);
  eq((await d.query(`select regexp_replace($1, '${PATRON}', '', 'g') as v`, ['\u200bab\u200b'])).rows[0].v, '\u200bab\u200b',
    'U+200B (no es espacio en blanco ni para JavaScript) no se recorta');
  eq(TEXTO_65.split(PATRON).length - 1, 7, 'el 65 usa el mismo patrón en sus 7 lugares (5 funciones, la restricción y su conteo)');
  eq(LECTURA.split(PATRON).length - 1, 3, 'la lectura previa usa el mismo patrón');
  await d.close();
}

/* ---- 3. Instalación parcial: una función que no existe se salta (la verificación la marca) ---- */
{
  const d = await base({ sin: ['24', '37', '63', '65'] });
  const v = await ejecutarYVerificar(d, TEXTO_65);
  eq([v.cierre_plan, v.corregir_requerimiento, v.reabrir_requerimiento, v.restriccion_motivos], [true, true, false, true],
    'sin el 63, el 65 corrige las demás y marca reabrir en false');
  eq((await ejecutarYVerificar(d, LECTURA)).estado, 'FALTA EL 60, 62 O 63', 'la lectura previa avisa que falta un script');
  await d.close();
}
{
  // Sin el 60 (no existe pm_motivos): el 65 no falla, salta lo del 60 y corrige corregir y reabrir
  const d = await abrirPglite('script 65');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '37', '60', '65']));
  const v = await ejecutarYVerificar(d, TEXTO_65);
  eq([v.cierre_plan, v.anotar_motivo, v.eliminar_con_motivo, v.corregir_requerimiento, v.reabrir_requerimiento, v.restriccion_motivos],
    [false, false, false, true, true, false], 'sin el 60, el 65 salta lo del 60 sin error');
  await d.close();
}

/* ---- 4. Una fila vieja sin texto en pm_motivos: la restricción entra «not valid» y no toca la fila ---- */
{
  const d = await base();
  await d.exec(`insert into public.pm_motivos (operacion, tabla, registro_id, descripcion, motivo)
                values ('eliminar', 'pm_planes', 'vieja', '', E'\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n')`);
  eq((await ejecutarYVerificar(d, LECTURA)).motivos_sin_texto, 1, 'la lectura previa cuenta el motivo viejo sin texto');
  eq(Object.values(await ejecutarYVerificar(d, TEXTO_65)).every(x => x === true), true, 'el 65 se instala igual');
  eq((await d.query(`select convalidated as v from pg_constraint where conname = 'pm_motivos_motivo_con_texto'`)).rows[0].v, false,
    'la restricción queda «not valid» (no se validan las filas viejas)');
  eq((await d.query(`select count(*)::int as v from public.pm_motivos where registro_id = 'vieja'`)).rows[0].v, 1, 'la fila vieja sigue ahí');
  await d.close();
}

/* ---- 4b. (Validador del PR #274) Huecos que ninguna prueba cubría ---- */
{
  // La restricción entra VALIDADA cuando ninguna fila la incumple (lo normal en Supabase)
  const d = await base();
  eq(Object.values(await ejecutarYVerificar(d, TEXTO_65)).every(x => x === true), true, 'validador: el 65 se instala');
  eq((await d.query(`select convalidated as v from pg_constraint where conname = 'pm_motivos_motivo_con_texto'`)).rows[0].v, true,
    'validador: sin filas malas, la restricción queda validada (no «not valid»)');
  await d.close();
}
{
  // La protección también se detiene si el cuerpo es el de antes pero la seguridad o el search_path cambiaron
  for (const [cambio, sql] of [
    ['search_path', `alter function public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text) set search_path = public`],
    ['security invoker', `alter function public.reabrir_requerimiento(uuid,text) security invoker`]
  ]) {
    const d = await base();
    await d.exec(sql);
    const antes = (await d.query(`select string_agg(md5(prosrc), ',' order by oid) as v from pg_proc where oid = any($1::regprocedure[])`, [FIRMAS])).rows[0].v;
    await assert.rejects(d.exec(TEXTO_65), /no tiene la seguridad o el search_path esperados\. No se cambió nada/);
    n++;
    await d.exec('rollback');
    eq((await d.query(`select string_agg(md5(prosrc), ',' order by oid) as v from pg_proc where oid = any($1::regprocedure[])`, [FIRMAS])).rows[0].v, antes,
      `validador: con ${cambio} distinto, el 65 no cambia ninguna función`);
    eq((await d.query(`select count(*)::int as v from pg_constraint where conname = 'pm_motivos_motivo_con_texto'`)).rows[0].v, 0,
      `validador: con ${cambio} distinto, tampoco agrega la restricción`);
    await d.close();
  }
}
{
  // Una restricción con el mismo nombre pero otra regla: el 65 se detiene sin cambiar nada
  const d = await base();
  await d.exec(`alter table public.pm_motivos add constraint pm_motivos_motivo_con_texto check (length(motivo) > 0)`);
  await assert.rejects(d.exec(TEXTO_65), /Ya existe una restricción pm_motivos_motivo_con_texto que no es la de este script/);
  n++;
  await d.exec('rollback');
  eq((await ejecutarYVerificar(d, LECTURA)).cierre, 'del 60', 'validador: con una restricción ajena, el 65 no cambia las funciones');
  await d.close();
}
{
  // La lectura previa cuenta también los motivos sin texto del cierre de planes y de corrección/reapertura de requerimientos
  const d = await base();
  await d.exec(`set session_replication_role = replica;
    update public.pm_planes set estado = 'cerrado', cierre_motivo = E'\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n\\n' where id = '${P1}';
    update public.requerimientos set correccion_motivo = E'\\t\\t\\t\\t\\t\\t\\t\\t\\t\\t\\t' where id = '${RA}';
    update public.requerimientos set reapertura_motivo = E'\\n\\nabc\\n\\n\\n\\n\\n\\n' where id = '${RC}';
    set session_replication_role = origin;`);
  eq((await ejecutarYVerificar(d, LECTURA)).motivos_sin_texto, 3, 'validador: la lectura previa cuenta cierre, corrección y reapertura sin texto');
  await d.close();
}

/* ---- 5. El instalador 00 completo trae el 65 ---- */
{
  const d = await base({ sin: [] });
  eq((await ejecutarYVerificar(d, LECTURA)).estado, 'con el 65', 'el instalador 00 deja las funciones del 65');
  await d.close();
}
console.log(`motivos-sin-blancos-65.test.mjs: ${n} verificaciones OK`);
