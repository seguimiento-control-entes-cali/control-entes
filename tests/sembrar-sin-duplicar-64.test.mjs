/* Script 64: sembrar_desde_historico no siembra un caso abierto del histórico cuyo ORFEO de entrada o radicado del ente,
   comparado como la app (radicadoComparable: sin los espacios de \s de JavaScript y en mayúsculas), ya está registrado a
   mano en la app (hist_key nulo). Hallazgo del validador del PR #265 (docs/backend/VALIDACION_PR_265.md §3).
   PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   Prueba: el caso del repetido (también por la carga del Excel, cargar_historico), que lo demás se siembra IGUAL que sin el
   64 (mismas filas, mismos valores), que no hay falsos positivos (otro número, un carácter que \s de JavaScript no quita, un
   radicado repetido solo entre filas del histórico), la idempotencia, que solo el Super administrador siembra, y el script:
   lectura previa, permisos iguales, repetición, protección, reversa letra por letra.
   CE_PROBAR_COMO=antes corre las expectativas del 64 sobre la base SIN el 64: debe FALLAR (demuestra que la prueba detecta
   el problema). Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 64 (la siembra no repite lo registrado en la app)');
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

const S64 = leerScript('64_sembrar_sin_duplicar.sql');
const DESHACER = leerConsulta('deshacer_64.sql');
const PREVIA = leerConsulta('lectura_previa_64.sql');
for (const [nombre, texto] of [['64', S64], ['deshacer_64', DESHACER], ['lectura_previa_64', PREVIA]])
  eq(/drop|truncate/i.test(texto), false, `${nombre} no contiene palabras que el conector de Supabase rechaza`);

const ADMIN = '00000000-0000-4000-8000-000000006401';
const ENLACE = '00000000-0000-4000-8000-000000006402';
const FIRMA = 'public.sembrar_desde_historico()';
const HUELLA_22 = '446824683ec4fdda1678e334baca06cd'; // md5(prosrc) de la del 22 (supabase/huella_esquema.json antes del 64)
const VIG = 2019;
const ORG_A = 'Dependencia ficticia 64 A';
const ORG_B = 'Dependencia ficticia 64 B';

async function nuevaBase(sin64) {
  const d = await abrirPglite('script 64');
  await d.exec(sin64 ? instaladorSin(['64']) : leerScript('00_instalar_todo.sql'));
  const dep = (await d.query('select min(id)::int as id from public.dependencias')).rows[0].id;
  await d.query('insert into auth.users (id, email) values ($1, $2), ($3, $4)',
    [ADMIN, 'admin.ficticio64@ficticio.test', ENLACE, 'enlace.ficticio64@ficticio.test']);
  await d.query(`update public.profiles set rol = 'admin', activo = true where id = $1`, [ADMIN]);
  await d.query(`update public.profiles set rol = 'enlace', activo = true, dependencia_id = $2 where id = $1`, [ENLACE, dep]);
  return d;
}
/* Un requerimiento registrado a mano en la app (hist_key nulo), sin sesión (como el SQL Editor). */
async function registrarEnApp(d, radicado) {
  const x = (await d.query('select min(e.id)::int as e, min(p.id)::int as p from public.entes e, public.dependencias p')).rows[0];
  await d.query(
    `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
     values ($1, ${VIG}, $2, $3, 'PRUEBA · registrado en la app 64', '2019-03-01', '2019-03-22')`,
    [radicado, x.e, x.p]
  );
}
/* Filas del histórico (sin sesión). Las del caso «repetido» llevan la marca R en la observación. */
const HIST = [
  // [marca, orfeo_entrada, radicacion_ente, organismo, oportunidad]
  ['R1', '2026EE004812', null, ORG_A, 'Sin respuesta (vencida)'], // el ORFEO de entrada es el registrado en la app
  ['R2', null, '\ufeffe-2026-123456 ', ORG_A, 'Pendiente en término'], // el radicado del ente, con BOM, minúscula y espacio
  ['R3', '1234 5678 9012 3456', 'OFICIO No. 0126', ORG_B, 'Sin respuesta (vencida)'], // coincide el ORFEO (se siembra con el otro)
  ['S1', '2026EE999999', 'OFICIO 7', ORG_A, 'Sin respuesta (vencida)'], // otro número
  ['S2', '2026EE00481', null, ORG_A, 'Pendiente en término'], // parecido, no igual
  ['S3', null, '2026EE004812\u001c', ORG_B, 'Pendiente en término'], // \x1c: \s de JavaScript NO lo quita (radicadoComparable)
  ['S4', 'OF-1', '2026EE555555', ORG_A, 'Sin respuesta (vencida)'], // repetido solo entre filas del histórico:
  ['S5', 'OF-1', '2026EE555555', ORG_B, 'Sin respuesta (vencida)'], //   ninguna está en la app, se siembran las dos
  ['C1', '2026EE004812', null, ORG_B, 'A tiempo'] // cerrada en el Excel: nunca se siembra
];
const EN_APP = ['2026EE004812', 'E-2026-123456', '1234567890123456'];
async function cargarHistoricoDirecto(d) {
  for (const [marca, orfeo, rad, org, opo] of HIST)
    await d.query(
      `insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo,
         asunto, fecha_maxima, respondio, oportunidad, observaciones)
       values (${VIG}, $1, 'Ente ficticio 64', $2, '2019-03-01', $3, 'PRUEBA · histórico 64', '2019-03-22', 'No', $4, $5)`,
      [rad, orfeo, org, opo, marca]
    );
}
const llaveDe = marca => {
  const [, orfeo, rad, org] = HIST.find(h => h[0] === marca);
  return `${VIG}|${orfeo ?? ''}|${rad ?? ''}|${org}`;
};
/* Como una persona por la API (authenticated, aal2), en una transacción que se confirma si todo sale bien. */
async function comoPersona(d, uid, sql, params = []) {
  await d.exec('begin');
  try {
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, aal: 'aal2' })]);
    await d.exec('set local role authenticated');
    const r = (await d.query(sql, params)).rows;
    await d.exec('commit');
    return r;
  } catch (e) {
    await d.exec('rollback');
    throw e;
  }
}
const sembrar = async d => (await comoPersona(d, ADMIN, `select ${FIRMA} as n`))[0].n;
/* Lo sembrado, con todos los valores que pone la función (sin el id aleatorio ni la hora de creación). */
const sembrados = async d =>
  (
    await d.query(`select r.hist_key, r.radicado, r.vigencia, e.nombre as ente, p.nombre as dep, r.asunto,
                          r.fecha_radicacion::text as fr, r.fecha_limite::text as fl, r.estado, r.created_by
                     from public.requerimientos r join public.entes e on e.id = r.ente_id
                     join public.dependencias p on p.id = r.dependencia_id
                    where r.hist_key is not null order by r.hist_key`)
  ).rows;
const atributos = async d => {
  const { estado_funcion, repetidos_hoy, requerimientos, registrados_en_app, auditoria, ...resto } = await ejecutarYVerificar(d, PREVIA);
  return { estado_funcion, resto, datos: { repetidos_hoy, requerimientos, registrados_en_app, auditoria } };
};

/* ---- 1. El caso del repetido (con CE_PROBAR_COMO=antes, sobre la base SIN el 64: debe fallar) ---- */
const MODO = process.env.CE_PROBAR_COMO === 'antes' ? 'antes' : 'con64';
{
  const d = await nuevaBase(MODO === 'antes');
  for (const r of EN_APP) await registrarEnApp(d, r);
  await cargarHistoricoDirecto(d);
  const n1 = await sembrar(d);
  const llaves = (await sembrados(d)).map(r => r.hist_key);
  for (const m of ['R1', 'R2', 'R3']) eq(llaves.includes(llaveDe(m)), false, `no se siembra ${m}: su número ya está registrado en la app`);
  for (const m of ['S1', 'S2', 'S3', 'S4', 'S5']) eq(llaves.includes(llaveDe(m)), true, `sí se siembra ${m} (no es un registrado en la app)`);
  eq(llaves.includes(llaveDe('C1')), false, 'la fila cerrada en el Excel no se siembra');
  eq(n1, 5, 'la siembra devuelve cuántos sembró (5)');
  eq((await d.query(`select count(*)::int as c from public.requerimientos where hist_key is null`)).rows[0].c, 3,
    'los 3 registrados en la app siguen ahí, sin cambios');
  // Idempotente: otra siembra no agrega nada
  const antes = await sembrados(d);
  eq(await sembrar(d), 0, 'sembrar otra vez no agrega nada');
  eq(await sembrados(d), antes, 'y deja las mismas filas');
  // Solo cuentan los registrados a mano (hist_key nulo), no lo ya sembrado: otra fila abierta del Excel con el número de un
  // caso SEMBRADO (S1 se sembró con «OFICIO 7») se siembra, como en el 22 (validador del PR #268)
  await d.query(
    `insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo,
       asunto, fecha_maxima, respondio, oportunidad, observaciones)
     values (${VIG}, 'OFICIO 7', 'Ente ficticio 64', 'OF-64-B', '2019-03-01', $1, 'PRUEBA · histórico 64', '2019-03-22', 'No',
             'Pendiente en término', 'S6'),
            (${VIG}, null, 'Ente ficticio 64', '2026EE004812\u001c', '2019-03-01', $1, 'PRUEBA · histórico 64', '2019-03-22', 'No',
             'Pendiente en término', 'S7')`,
    [ORG_B]
  );
  eq(await sembrar(d), 2,
    'un número ya SEMBRADO (no registrado a mano) no impide sembrar otra fila del Excel, y \\x1c en el ORFEO de entrada no se quita (como S3)');
  // Por la carga del Excel (cargar_historico llama a la siembra, 58:121): el abierto con el número de la app no entra
  const org = (await d.query('select min(nombre) as n from public.dependencias')).rows[0].n;
  const fila = (rad, oportunidad) => ({
    vigencia: 2020, hoja_excel: 'CONTROL', radicacion_ente: rad, ente: 'Ente ficticio 64', orfeo_entrada: null,
    fecha_recibo: '2020-03-02', organismo: org, tipo_organismo: 'Secretaría', asunto: 'PRUEBA · carga 64',
    termino_dias_habiles: 15, fecha_maxima: '2020-03-20', orfeo_respuesta: null, fecha_respuesta: null,
    respondio: 'No', tardia: 'No', oportunidad, retraso_dias_habiles: null, dias_habiles_responder: null,
    estado_excel: null, observaciones: null, fila_excel: 2
  });
  const carga = { vigencias: [2020], archivos: ['control_2020.xlsx'], corte: '2020-12-31',
    filas: [fila('2026 EE 004812', 'Sin respuesta (vencida)'), fila('R-64', 'Pendiente en término'), fila('R-65', 'A tiempo')] };
  const r = (await comoPersona(d, ADMIN, `select public.cargar_historico($1::jsonb) as r`, [JSON.stringify(carga)]))[0].r;
  eq(r.abiertos_nuevos, 1, 'al cargar el Excel, el abierto que ya está en la app no se siembra (solo R-64)');
  await d.close();
}
if (MODO === 'antes') {
  console.log(`sembrar-sin-duplicar-64.test.mjs (CE_PROBAR_COMO=antes): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. Lo demás se siembra IGUAL que sin el 64 ---- */
{
  const fotos = {};
  for (const sin64 of [true, false]) {
    // (a) sin nada registrado en la app: exactamente lo mismo
    const d = await nuevaBase(sin64);
    await cargarHistoricoDirecto(d);
    const nA = await sembrar(d);
    const a = await sembrados(d);
    // (b) con registrados en la app (en otra base)
    const d2 = await nuevaBase(sin64);
    for (const x of EN_APP) await registrarEnApp(d2, x);
    await cargarHistoricoDirecto(d2);
    const nB = await sembrar(d2);
    fotos[sin64 ? 'sin64' : 'con64'] = { nA, a, nB, b: await sembrados(d2),
      entes: (await d2.query('select string_agg(nombre, \'|\' order by nombre) as l from public.entes')).rows[0].l,
      deps: (await d2.query('select string_agg(nombre, \'|\' order by nombre) as l from public.dependencias')).rows[0].l };
    await d.close();
    await d2.close();
  }
  eq(fotos.con64.nA, fotos.sin64.nA, 'sin registrados en la app, siembra la misma cantidad');
  eq(fotos.con64.a, fotos.sin64.a, 'y exactamente las mismas filas con los mismos valores');
  eq(fotos.sin64.nB, 8, 'sin el 64, la siembra repetía los 3 de la app (8)');
  const repetidas = new Set(['R1', 'R2', 'R3'].map(llaveDe));
  eq(fotos.con64.b, fotos.sin64.b.filter(r => !repetidas.has(r.hist_key)),
    'con registrados en la app: lo sembrado es lo de antes MENOS las 3 repetidas (mismos valores en lo demás)');
  eq([fotos.con64.entes, fotos.con64.deps], [fotos.sin64.entes, fotos.sin64.deps], 'crea los mismos entes y dependencias');
}

/* ---- 2b. Rendimiento (validador del PR #268): la comparación con los registrados en la app se resuelve con tabla hash,
   no fila por fila. Con «a.k in (orfeo, radicado)» PostgreSQL solo puede hacer un Nested Loop Anti Join: con 36.510 filas
   del histórico y 300 de la app la siembra pasó de ~17 s a ~144 s en PGlite. Se mira el plan (no el tiempo, que varía) con
   los bucles anidados desactivados: si la consulta admite hash, no queda ningún «Nested Loop Anti Join». ---- */
{
  const d = await nuevaBase(false);
  for (const x of EN_APP) await registrarEnApp(d, x);
  await cargarHistoricoDirecto(d);
  const src = (await d.query(`select prosrc from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].prosrc;
  const consulta = src
    .slice(src.indexOf('with en_app as'), src.indexOf('on conflict do nothing;\n  get diagnostics'))
    .replace(/insert into public\.requerimientos[\s\S]*?\)\s*select/, 'select');
  await d.exec('begin');
  await d.exec('set local enable_nestloop = off');
  const plan = (await d.query('explain ' + consulta)).rows.map(r => r['QUERY PLAN']).join('\n');
  await d.exec('rollback');
  eq(/Nested Loop Anti Join/.test(plan), false, 'la comparación con los registrados en la app no es un bucle anidado');
  eq((plan.match(/Hash Cond: \(upper\(regexp_replace\(COALESCE\(h\.(orfeo_entrada|radicacion_ente)/g) ?? []).length, 2,
    'el ORFEO de entrada y el radicado del ente se comparan cada uno con tabla hash');
  await d.close();
}

/* ---- 3. Solo el Super administrador siembra (igual que antes) ---- */
{
  const d = await nuevaBase(false);
  await cargarHistoricoDirecto(d);
  await assert.rejects(comoPersona(d, ENLACE, `select ${FIRMA} as n`), /Solo el Super administrador puede sembrar/);
  n++;
  eq((await sembrados(d)).length, 0, 'el enlace no sembró nada');
  eq((await d.query(`select ${FIRMA} as n`)).rows[0].n, 8, 'sin sesión (SQL Editor) siembra, sin registrados en la app');
  await d.close();
}

/* ---- 4. El script: lectura previa, permisos iguales, repetición, protección y reversa ---- */
{
  const d = await nuevaBase(true);
  // Base de hoy con el problema ya ocurrido: 3 repetidos sembrados antes del 64
  for (const x of EN_APP) await registrarEnApp(d, x);
  await cargarHistoricoDirecto(d);
  eq(await sembrar(d), 8, 'sin el 64 se siembran también los 3 repetidos');
  const previa0 = await atributos(d);
  eq(previa0.estado_funcion, 'antes del 64', 'lectura previa sin el 64');
  eq([previa0.resto.seguridad_definidor, previa0.resto.configuracion, previa0.resto.devuelve],
    [true, '{search_path=public}', 'integer'], 'lectura previa: security definer, search_path e integer');
  eq(previa0.resto.permisos.split(', ').includes('authenticated') && !/\b(anon|PUBLIC)\b/.test(previa0.resto.permisos), true,
    'permisos de antes: authenticated sí, anon y PUBLIC no');
  eq([previa0.datos.repetidos_hoy, previa0.datos.registrados_en_app], [3, 3], 'la lectura previa cuenta los 3 repetidos de hoy');
  const TODO = { funcion_del_64: true, salta_los_de_la_app: true, authenticated_puede: true, anon_no_puede: true, public_no_puede: true };
  eq(await ejecutarYVerificar(d, S64), TODO, 'el 64 se instala: verificación 5/5');
  const previa1 = await atributos(d);
  eq(previa1.estado_funcion, 'con el 64', 'después: «con el 64»');
  eq(previa1.resto, previa0.resto, 'dueño, permisos, security definer y search_path IGUALES');
  eq({ ...previa1.datos, auditoria: 0 }, { ...previa0.datos, auditoria: 0 }, 'el 64 no cambia datos: no borra los repetidos de antes');
  eq(previa1.datos.auditoria, previa0.datos.auditoria, 'ni escribe en la auditoría');
  eq(await sembrar(d), 0, 'con el 64, sembrar no agrega otro repetido');
  eq(await ejecutarYVerificar(d, S64), TODO, 'el 64 se puede repetir');
  eq(await atributos(d), previa1, 'y repetirlo no cambia nada');
  // Si alguien hubiera abierto la función a anon o PUBLIC, o quitado la ejecución a authenticated, el 64 deja los del 12
  await d.exec(`grant execute on function ${FIRMA} to public, anon`);
  eq(await ejecutarYVerificar(d, S64), TODO, 'el 64 vuelve a cerrar anon y PUBLIC');
  await d.exec(`revoke execute on function ${FIRMA} from authenticated`);
  eq(await ejecutarYVerificar(d, S64), TODO, 'el 64 devuelve la ejecución a authenticated');
  eq(await atributos(d), previa1, 'y los permisos quedan iguales a los de antes');
  // Reversa: vuelve a la del 22 letra por letra (y se puede repetir)
  for (let i = 0; i < 2; i++)
    eq(await ejecutarYVerificar(d, DESHACER), { funcion_del_22: true, authenticated_puede: true, anon_no_puede: true, public_no_puede: true },
      'la reversa deja la del 22 (y se puede repetir)');
  eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m, HUELLA_22,
    'la reversa es letra por letra la del 22');
  eq((await atributos(d)).estado_funcion, 'antes del 64', 'tras la reversa, la lectura previa dice «antes del 64»');
  eq(await ejecutarYVerificar(d, S64), TODO, 'y el 64 se puede volver a aplicar');
  // Protección: una función distinta (ni la del 22 ni la del 64) → se detiene sin cambiar nada
  await d.exec(`do $$ begin execute replace(pg_get_functiondef('${FIRMA}'::regprocedure), 'Sin asunto registrado', 'Sin asunto'); end $$;`);
  const ajena = (await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m;
  for (const [nombre, texto] of [['64', S64], ['deshacer_64', DESHACER]]) {
    await assert.rejects(d.exec(texto), /no es la del script 22 ni la del 64 \(huella [0-9a-f]{32}\)\. No se cambió nada/);
    n++;
    await d.exec('rollback');
    eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m, ajena,
      `${nombre} no toca una función desconocida`);
  }
  eq((await atributos(d)).estado_funcion, 'DESCONOCIDA', 'la lectura previa lo dice');
  await d.close();
}
// El instalador trae el 64 (una base nueva queda con la siembra que no repite)
{
  const d = await nuevaBase(false);
  eq((await atributos(d)).estado_funcion, 'con el 64', 'el instalador 00 deja la función del 64');
  await d.close();
}
console.log(`sembrar-sin-duplicar-64.test.mjs: ${n} verificaciones OK`);
