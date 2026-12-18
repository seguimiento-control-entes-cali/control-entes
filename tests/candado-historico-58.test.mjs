/* Script 58 (AD-35 para la 3.0): cargar_historico toma, al empezar, el MISMO candado de aviso que el backend (7270, 1).
   PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   PGlite tiene UNA sola sesión: no puede haber «otra sesión» con el candado. Por eso aquí se prueba lo que se ve desde una
   sesión: durante la carga la transacción TIENE el candado (pg_locks, su propio pid) y lo suelta al terminar, bien o mal;
   si la sesión ya lo tenía (como hace el backend), la carga sigue; la carga da los mismos resultados que sin el 58; permisos,
   dueño, security definer y search_path iguales; repetición, protección, lectura previa y reversa. El rechazo con DOS
   sesiones reales (otra sesión con el candado → error inmediato con el mensaje del backend) lo prueba PostgreSQL de verdad
   en backend/tests/integracion/test_historico_api.py (test_script58_…), que corre en GitHub.
   CE_PROBAR_COMO=antes corre las expectativas del 58 sobre la base SIN el 58: debe FALLAR (demuestra que la prueba detecta
   la falta del script). Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar, RAIZ } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 58 (candado de la carga del histórico)');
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

const S58 = leerScript('58_candado_cargar_historico.sql');
const DESHACER = leerConsulta('deshacer_58.sql');
const PREVIA = leerConsulta('lectura_previa_58.sql');
for (const [nombre, texto] of [['58', S58], ['deshacer_58', DESHACER], ['lectura_previa_58', PREVIA]])
  eq(/drop|truncate/i.test(texto), false, `${nombre} no contiene palabras que el conector de Supabase rechaza`);

// El mensaje es el MISMO del 409 del backend
const MENSAJE = fs
  .readFileSync(path.join(RAIZ, 'backend', 'src', 'control_entes', 'modules', 'historico', 'infraestructura', 'repositorio_bd.py'), 'utf8')
  .match(/^MENSAJE_CARGA_EN_CURSO: Final = "([^"]+)"$/m)[1];
ok(S58.includes(`raise exception '${MENSAJE}';`), 'el 58 usa el mismo mensaje del 409 del backend');

const ADMIN = '00000000-0000-4000-8000-000000005801';
const VIG = 2019;
const CANDADO = `select count(*)::int as c from pg_locks where locktype = 'advisory' and classid = 7270 and objid = 1
                   and objsubid = 2 and granted and pid = pg_backend_pid()`;
const FIRMA = `public.cargar_historico(jsonb)`;
const HUELLA_16 = 'ceb9cf70535193736d33b226be8b2a69'; // md5(prosrc) del 16 (supabase/huella_esquema.json antes del 58)

async function nuevaBase(sin58) {
  const d = await abrirPglite('script 58');
  await d.exec(sin58 ? instaladorSin(['58']) : leerScript('00_instalar_todo.sql'));
  await d.query('insert into auth.users (id, email) values ($1, $2)', [ADMIN, 'admin.ficticio@ficticio.test']);
  await d.query(`update public.profiles set rol = 'admin', activo = true where id = $1`, [ADMIN]);
  return d;
}
const organismo = async d => (await d.query('select min(nombre) as n from public.dependencias')).rows[0].n;
function carga(org, cambios = {}) {
  const fila = (rad, oportunidad, extra = {}) => ({
    vigencia: VIG, hoja_excel: 'CONTROL', radicacion_ente: rad, ente: 'Ente ficticio 58', orfeo_entrada: null,
    fecha_recibo: '2019-03-01', organismo: org, tipo_organismo: 'Secretaría', asunto: 'PRUEBA · histórico 58',
    termino_dias_habiles: 15, fecha_maxima: '2019-03-22', orfeo_respuesta: null, fecha_respuesta: '2019-03-05',
    respondio: 'Sí', tardia: 'No', oportunidad, retraso_dias_habiles: null, dias_habiles_responder: 2,
    estado_excel: null, observaciones: null, fila_excel: 2, ...extra
  });
  return {
    vigencias: [VIG], archivos: ['control_2019.xlsx'], corte: '2019-12-31',
    filas: [fila('R-1', 'A tiempo'), fila('R-2', 'Sin respuesta (vencida)', { respondio: 'No', fecha_respuesta: null }),
      fila('R-3', 'Pendiente en término', { respondio: 'No', fecha_respuesta: null }), ...(cambios.filas || [])]
  };
}
/* Como el Super administrador por la API (authenticated, aal2), en UNA transacción; `antes` corre dentro, primero, y
   `durante` después de la carga, todavía dentro. Confirma si todo sale bien; si algo falla, deshace y lanza el error. */
async function cargarComoAdmin(d, p, { antes, durante } = {}) {
  await d.exec('begin');
  try {
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [ADMIN]);
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: ADMIN, aal: 'aal2' })]);
    await d.exec('set local role authenticated');
    const previo = antes ? await antes() : undefined;
    const r = (await d.query(`select public.cargar_historico($1::jsonb) as r`, [JSON.stringify(p)])).rows[0].r;
    const visto = durante ? await durante() : undefined;
    await d.exec('commit');
    return { r, previo, visto };
  } catch (e) {
    await d.exec('rollback');
    throw e;
  }
}
const candados = async d => (await d.query(CANDADO)).rows[0].c;
const fotoDatos = async d => {
  const q = async sql => (await d.query(sql)).rows[0].m;
  return {
    historico: await q(`select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as m
                          from (select vigencia, radicacion_ente, organismo, oportunidad, respondio, fila_excel from public.historico_requerimientos) x`),
    requerimientos: await q(`select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as m
                               from (select hist_key, estado, vigencia, asunto from public.requerimientos) x`),
    cargas: await q(`select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as m
                       from (select usuario, archivos, vigencias, registros, corte, resultado from public.historico_cargas) x`),
    dependencias: await q(`select count(*)::text as m from public.dependencias`),
    entes: await q(`select count(*)::text as m from public.entes`)
  };
};
const atributos = async d => {
  const { estado_funcion, ...resto } = await ejecutarYVerificar(d, PREVIA);
  return { estado_funcion, resto };
};

/* ---- 1. Batería con el 58 (con CE_PROBAR_COMO=antes, sobre la base SIN el 58: debe fallar) ---- */
const MODO = process.env.CE_PROBAR_COMO === 'antes' ? 'antes' : 'con58';
{
  const d = await nuevaBase(MODO === 'antes');
  const org = await organismo(d);
  eq(await candados(d), 0, 'de partida nadie tiene el candado');
  // (a) Durante la carga, la transacción TIENE el candado (7270, 1); al confirmar, lo suelta
  const { r, visto } = await cargarComoAdmin(d, carga(org), { durante: () => candados(d) });
  eq(r.registros, 3, 'la carga del Super administrador se hace');
  eq(visto, 1, 'durante la carga, la propia transacción tiene el candado (7270, 1) en pg_locks');
  eq(await candados(d), 0, 'al confirmar, el candado se suelta solo');
  // (b) Como el backend: la sesión toma el candado ANTES de llamar a la función; la función lo vuelve a obtener y carga
  const b = await cargarComoAdmin(d, carga(org), {
    antes: async () => (await d.query('select pg_catalog.pg_try_advisory_xact_lock(7270, 1) as t')).rows[0].t,
    durante: () => candados(d)
  });
  eq([b.previo, b.r.registros, b.visto], [true, 3, 1], 'con el candado ya tomado por la misma sesión (backend), la carga sigue');
  eq(await candados(d), 0, 'y se suelta al confirmar');
  // (c) Una carga que falla a la mitad (borra la vigencia y falla en una fila) suelta el candado y no deja nada a medias
  const antesDeFallar = await fotoDatos(d);
  await assert.rejects(cargarComoAdmin(d, carga(org, { filas: [{ ...carga(org).filas[0], radicacion_ente: 'R-9', respondio: 'Quizás' }] })),
    /violates check constraint/);
  n++;
  eq(await candados(d), 0, 'una carga que falla también suelta el candado');
  eq(await fotoDatos(d), antesDeFallar, 'y no deja nada a medias');
  // (d) El candado se toma después de comprobar el rol y antes de leer o borrar nada
  const src = (await d.query(`select prosrc from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].prosrc;
  const iRol = src.indexOf("is distinct from 'admin'"), iCand = src.indexOf('pg_try_advisory_xact_lock(7270, 1)');
  ok(iCand > iRol && iCand < src.indexOf('delete from public.historico_requerimientos') && iCand < src.indexOf('jsonb_array_length'),
    'el candado va después de comprobar el rol y antes de cualquier lectura o borrado');
  ok(src.includes(`raise exception '${MENSAJE}'`), 'si no lo obtiene, se detiene con el mensaje del backend');
  await d.close();
}
if (MODO === 'antes') {
  console.log(`candado-historico-58.test.mjs (CE_PROBAR_COMO=antes): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. Mismos resultados de la carga con y sin el 58 ---- */
const resultados = {};
for (const sin58 of [true, false]) {
  const d = await nuevaBase(sin58);
  const org = await organismo(d);
  const primera = (await cargarComoAdmin(d, carga(org))).r;
  // segunda carga de la misma vigencia: reemplaza (no suma) y retira lo que ya no viene abierto
  const segunda = (await cargarComoAdmin(d, { ...carga(org), filas: carga(org).filas.slice(0, 2) })).r;
  resultados[sin58 ? 'sin58' : 'con58'] = { primera, segunda, datos: await fotoDatos(d) };
  await d.close();
}
ok(resultados.con58.primera.abiertos_nuevos > 0, 'la carga siembra casos abiertos (la prueba ejercita sembrar_desde_historico)');
eq(resultados.con58, resultados.sin58, 'la carga devuelve lo mismo y deja los mismos datos con y sin el 58');

/* ---- 3. El script: lectura previa, permisos iguales, repetición, protección y reversa ---- */
{
  const d = await nuevaBase(true);
  const previa0 = await atributos(d);
  eq(previa0.estado_funcion, 'antes del 58', 'lectura previa sin el 58');
  eq([previa0.resto.seguridad_definidor, previa0.resto.configuracion, previa0.resto.devuelve, previa0.resto.cargas_en_curso],
    [true, '{search_path=public}', 'jsonb', 0], 'lectura previa: security definer, search_path, jsonb y sin cargas en curso');
  eq(previa0.resto.permisos.split(', ').includes('authenticated') && !/\b(anon|PUBLIC)\b/.test(previa0.resto.permisos), true,
    'permisos de antes: authenticated sí, anon y PUBLIC no');
  const TODO = { funcion_del_58: true, toma_el_candado: true, authenticated_puede: true, anon_no_puede: true, public_no_puede: true };
  eq(await ejecutarYVerificar(d, S58), TODO, 'el 58 se instala: verificación 5/5');
  const previa1 = await atributos(d);
  eq(previa1, { estado_funcion: 'con el 58', resto: previa0.resto }, 'después: dueño, permisos, security definer y search_path IGUALES');
  eq(await ejecutarYVerificar(d, S58), TODO, 'el 58 se puede repetir');
  eq(await atributos(d), previa1, 'y repetirlo no cambia nada');
  // Si alguien hubiera abierto la función a anon o a PUBLIC, el 58 lo vuelve a cerrar (como el 16)
  await d.exec(`grant execute on function ${FIRMA} to public, anon`);
  eq(await ejecutarYVerificar(d, S58), TODO, 'el 58 deja los permisos del 16 aunque alguien los hubiera cambiado');
  eq(await atributos(d), previa1, 'mismos permisos que antes');
  // Validador (18-dic-2026): si alguien le hubiera quitado la ejecución a authenticated, el 58 se la devuelve (como el 16).
  // Sin esta prueba, borrar el «grant ... to authenticated» del 58 no se detectaba (create or replace conserva los permisos).
  await d.exec(`revoke execute on function ${FIRMA} from authenticated`);
  eq(await ejecutarYVerificar(d, S58), TODO, 'el 58 devuelve la ejecución a authenticated aunque se la hubieran quitado');
  eq(await atributos(d), previa1, 'y los permisos quedan iguales a los de antes');
  // Reversa: vuelve a la del 16 letra por letra (y se puede repetir)
  for (let i = 0; i < 2; i++)
    eq(await ejecutarYVerificar(d, DESHACER), { funcion_del_16: true, authenticated_puede: true, anon_no_puede: true, public_no_puede: true },
      'la reversa deja la del 16 (y se puede repetir)');
  eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m, HUELLA_16,
    'la reversa es letra por letra la del 16');
  eq(await atributos(d), previa0, 'tras la reversa, la lectura previa es la de antes');
  eq(await ejecutarYVerificar(d, S58), TODO, 'y el 58 se puede volver a aplicar');
  // Protección: una función distinta (ni la del 16 ni la del 58) → se detiene sin cambiar nada
  await d.exec(`do $$ begin execute replace(pg_get_functiondef('${FIRMA}'::regprocedure), 'No se indicó la vigencia', 'Falta la vigencia'); end $$;`);
  const ajena = (await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m;
  for (const [nombre, texto] of [['58', S58], ['deshacer_58', DESHACER]]) {
    await assert.rejects(d.exec(texto), /no es la del script 16 ni la del 58 \(huella [0-9a-f]{32}\)\. No se cambió nada/);
    n++;
    await d.exec('rollback');
    eq((await d.query(`select md5(prosrc) as m from pg_proc where oid = '${FIRMA}'::regprocedure`)).rows[0].m, ajena,
      `${nombre} no toca una función desconocida`);
  }
  eq((await atributos(d)).estado_funcion, 'DESCONOCIDA', 'la lectura previa lo dice');
  await d.close();
}
// El instalador trae el 58 (una base nueva queda con el candado)
{
  const d = await nuevaBase(false);
  eq((await atributos(d)).estado_funcion, 'con el 58', 'el instalador 00 deja la función del 58');
  await d.close();
}
console.log(`candado-historico-58.test.mjs: ${n} verificaciones OK`);
