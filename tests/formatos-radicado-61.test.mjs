/* Script 61: la restricción requerimientos_radicado_fmt acepta los tres formatos del radicado de entrada que Erika confirmó
   el 20-dic-2026 (2026EE004812, E-2026-123456 y 16 dígitos seguidos), los mismos de FORMATOS_RADICADO de la 3.0 y del
   backend (PR #250). PostgreSQL real (PGlite), sin Supabase y con datos inventados.
   Prueba: las filas que ya existen siguen pasando; por rol (admin y enlace de su dependencia crean; secretario, control
   interno y alcalde no, como hoy por RLS), los tres formatos entran y la basura se rechaza; los repetidos se rechazan; los
   del histórico siguen con texto libre; repetición, protección, lectura previa y reversa.
   CE_PROBAR_COMO=antes corre las expectativas del 61 sobre la base SIN el 61: debe FALLAR (demuestra que la prueba detecta
   la falta del script). Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar, RAIZ } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 61 (formatos del radicado)');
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

const S61 = leerScript('61_formatos_radicado.sql');
const DESHACER = leerConsulta('deshacer_61.sql');
const PREVIA = leerConsulta('lectura_previa_61.sql');

/* El conector de Supabase rechaza la palabra «drop». El 61 y su reversa la necesitan UNA vez (PostgreSQL 17 no deja cambiar
   una restricción CHECK de otra forma) y solo para esta restricción; la lectura previa no la lleva. Ninguno lleva «truncate». */
const ordenes = t => t.replace(/--[^\n]*/g, '');
for (const [nombre, texto] of [['61', S61], ['deshacer_61', DESHACER]]) {
  eq(ordenes(texto).match(/drop[^;]*;/gi), ['drop constraint requerimientos_radicado_fmt;'], `${nombre}: una sola orden con «drop», la de la restricción`);
  eq(/truncate/i.test(texto), false, `${nombre} no contiene «truncate»`);
}
eq(/drop|truncate/i.test(PREVIA), false, 'la lectura previa no contiene palabras que el conector rechaza');

/* Los tres patrones del 61 son, letra por letra, los de FORMATOS_RADICADO (PR #250, rama fix/fallas-revision-20dic). */
const PATRONES = ['^[0-9]{4}[A-Z]{2}[0-9]{4,10}$', '^E-[0-9]{4}-[0-9]{6}$', '^[0-9]{16}$'];
/* La lista está en el 61 en DOS sitios (c_formatos del bloque y la verificación final), en la lectura previa y en la reversa
   (como texto de pg_get_constraintdef). Todos deben ser la misma lista, en el mismo orden (validador del PR #252). */
const listaSql = txt => [...txt.matchAll(/'((?:[^']|'')*)'/g)].map(m => m[1].replace(/''/g, "'"));
const cFormatos = S61.match(/c_formatos constant text\[\] := array\[([\s\S]*?)\];/);
ok(cFormatos, 'el 61 declara c_formatos');
eq(listaSql(cFormatos[1].replace(/--[^\n]*/g, '')), PATRONES, 'c_formatos del 61 = FORMATOS_RADICADO');
const verif = S61.match(/with f\(formatos\) as \(values \(array\[([^\]]*(?:\][^\]]*)*?)\]\)\)/);
ok(verif, 'la verificación del 61 declara su lista');
eq(listaSql(verif[1]), PATRONES, 'la lista de la verificación del 61 = c_formatos');
const DEF_61 = 'CHECK(((hist_keyISNOTNULL)OR' + PATRONES.map(x => `(radicado~''${x.replace(/'/g, "''''")}''::text)`).join('OR') + '))';
ok(PREVIA.includes(`'${DEF_61}'`), 'la lectura previa reconoce la del 61 con la misma lista');
ok(DESHACER.includes(`'${DEF_61}'`), 'la reversa reconoce la del 61 con la misma lista');
/* Si la rama ya trae FORMATOS_RADICADO (PR #250), la 3.0 y el backend deben tener la misma lista, en el mismo orden. */
const leerSiHay = r => (fs.existsSync(path.join(RAIZ, r)) ? fs.readFileSync(path.join(RAIZ, r), 'utf8') : '');
const front = leerSiHay('frontend/src/dominio/requerimientos.ts');
const back = leerSiHay('backend/src/control_entes/modules/requerimientos/dominio/modelos.py');
if (/FORMATOS_RADICADO/.test(front)) {
  const bloque = front.slice(front.indexOf('export const FORMATOS_RADICADO'));
  eq([...bloque.slice(0, bloque.indexOf('];')).matchAll(/rx: \/(.*?)\/,/g)].map(m => m[1]), PATRONES, 'FORMATOS_RADICADO de la 3.0 = la del 61');
}
if (/FORMATOS_RADICADO/.test(back)) {
  const bloque = back.slice(back.indexOf('FORMATOS_RADICADO: Final'));
  eq([...bloque.slice(0, bloque.indexOf('\n)')).matchAll(/re\.compile\(r"(.*?)"\)/g)].map(m => m[1]), PATRONES, 'FORMATOS_RADICADO del backend = la del 61');
}
/* Espera acotada del candado y comprobación dentro de la transacción (el 61 y la reversa). */
for (const [nombre, texto] of [['61', S61], ['deshacer_61', DESHACER]]) {
  ok(/^begin;\nset local lock_timeout = '10s';/m.test(texto), `${nombre}: lock_timeout de 10 s dentro de la transacción`);
  ok(/and convalidated;\n  if v_def is distinct from/.test(texto), `${nombre}: comprueba antes del commit lo que quedó`);
}

const ADMIN = '00000000-0000-4000-8000-000000006101';
const ENLACE = '00000000-0000-4000-8000-000000006102';
const SECRETARIO = '00000000-0000-4000-8000-000000006103';
const CI = '00000000-0000-4000-8000-000000006104';
const ALCALDE = '00000000-0000-4000-8000-000000006105';
const ENLACE_OTRA = '00000000-0000-4000-8000-000000006106';

async function nuevaBase(sin61) {
  const d = await abrirPglite('script 61');
  await d.exec(sin61 ? instaladorSin(['61', '62']) : leerScript('00_instalar_todo.sql')); // el 62 exige el 61
  const dep = (await d.query('select min(id)::int as a, max(id)::int as b from public.dependencias')).rows[0];
  const cuentas = [[ADMIN, 'admin', null], [ENLACE, 'enlace', dep.a], [SECRETARIO, 'secretario', dep.a], [CI, 'control_interno', null],
    [ALCALDE, 'alcalde', null], [ENLACE_OTRA, 'enlace', dep.b]];
  for (const [id, rol, dependencia] of cuentas) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [id, `${rol}.${id.slice(-2)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [id, rol, dependencia]);
  }
  const ente = (await d.query('select min(id)::int as e from public.entes')).rows[0].e;
  return { d, depA: dep.a, depB: dep.b, ente };
}

/* Crea un requerimiento como la app (authenticated con la sesión de `quien`, aal2) en su propia transacción.
   Devuelve 'ok' o el código de error de PostgreSQL (23514 restricción, 23505 repetido, 42501 RLS). */
async function crear(b, quien, radicado, dep = b.depA) {
  const { d } = b;
  await d.exec('begin');
  try {
    await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [quien]);
    await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: quien, aal: 'aal2' })]);
    await d.exec('set local role authenticated');
    await d.query(
      `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
       values ($1, 2026, $2, $3, 'PRUEBA · radicado 61', '2026-12-01', '2026-12-22')`,
      [radicado, b.ente, dep]
    );
    await d.exec('commit');
    return 'ok';
  } catch (e) {
    await d.exec('rollback');
    return e.code || String(e.message);
  }
}
/* Fila sin sesión (como sembrar_desde_historico o el SQL Editor), para el caso del histórico y las filas "de antes". */
const crearDirecto = (b, radicado, histKey = null) =>
  b.d.query(
    `insert into public.requerimientos (hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
     values ($1, $2, 2019, $3, $4, 'PRUEBA · radicado 61', '2019-03-01', '2019-03-22')`,
    [histKey, radicado, b.ente, b.depA]
  );
const datos = async d =>
  (await d.query(`select count(*) || ' ' || md5(coalesce(string_agg(x::text, '|' order by x::text), '')) as m
                    from (select hist_key, radicado, vigencia, estado from public.requerimientos) x`)).rows[0].m;
const previa = d => ejecutarYVerificar(d, PREVIA);
const TODO = { restriccion_del_61: true, validada: true, una_sola_regla_de_formato: true, sigue_sin_repetidos: true, filas_actuales_cumplen: true };

const BUENOS = ['2026EE004812', 'E-2026-123456', '1234567890123456'];
const BASURA = ['e-2026-123456', 'E-2026-12345', 'E-2026-1234567', 'E-26-123456', 'E2026-123456', 'E-2026-123456 ', ' 2026EE004812',
  '2026ee004812', '123456789012345', '12345678901234567', '1234-5678-9012-3456', 'OFICIO No. 0126', '', 'E-2026-12345A',
  '2026EE004812\n', 'E-2026-123456\nE-2026-123457'];

/* ---- 1. Batería con el 61 (con CE_PROBAR_COMO=antes, sobre la base SIN el 61: debe fallar) ---- */
const MODO = process.env.CE_PROBAR_COMO === 'antes' ? 'antes' : 'con61';
{
  const b = await nuevaBase(MODO === 'antes');
  // Admin y el enlace de su dependencia crean los tres formatos
  eq(await crear(b, ADMIN, '2026EE004812'), 'ok', 'admin: 2026EE004812');
  eq(await crear(b, ADMIN, 'E-2026-123456'), 'ok', 'admin: E-2026-123456');
  eq(await crear(b, ADMIN, '1234567890123456'), 'ok', 'admin: 16 dígitos');
  eq(await crear(b, ENLACE, '2026EE004813'), 'ok', 'enlace de su dependencia: 2026EE004813');
  eq(await crear(b, ENLACE, 'E-2025-000001'), 'ok', 'enlace de su dependencia: E-2025-000001');
  eq(await crear(b, ENLACE, '0000000000000001'), 'ok', 'enlace de su dependencia: 16 dígitos con ceros adelante');
  // Basura: rechazada por la restricción, para admin y enlace
  for (const quien of [ADMIN, ENLACE])
    for (const r of BASURA) eq(await crear(b, quien, r), '23514', `${quien === ADMIN ? 'admin' : 'enlace'}: «${JSON.stringify(r)}» rechazado por la restricción`);
  // Repetidos: el mismo texto no entra dos veces (índice único del 12), sea quien sea
  for (const r of BUENOS) {
    eq(await crear(b, ENLACE, r), '23505', `enlace: «${r}» repetido rechazado`);
    eq(await crear(b, ADMIN, r), '23505', `admin: «${r}» repetido rechazado`);
  }
  // Los demás roles no crean (RLS, como hoy), aunque el formato sea bueno
  eq(await crear(b, SECRETARIO, 'E-2026-200001'), '42501', 'secretario no crea requerimientos (RLS)');
  eq(await crear(b, CI, 'E-2026-200002'), '42501', 'control interno no crea requerimientos (RLS)');
  eq(await crear(b, ALCALDE, 'E-2026-200003'), '42501', 'alcalde no crea requerimientos (RLS)');
  eq(await crear(b, ENLACE_OTRA, 'E-2026-200004'), '42501', 'un enlace no crea en otra dependencia (RLS)');
  // Lo que se ve: 6 de la app, ninguno fuera de formato, ningún repetido
  const p = await previa(b.d);
  eq([p.estado_restriccion, p.filas_app, p.formato_ee, p.formato_e, p.formato_16, p.fuera_de_formato, p.repetidos],
    ['con el 61', 6, 2, 2, 2, 0, 0], 'lectura previa después: 6 de la app (2 por formato), 0 fuera de formato, 0 repetidos');
  await b.d.close();
}
if (MODO === 'antes') {
  console.log(`formatos-radicado-61.test.mjs (CE_PROBAR_COMO=antes): ${n} verificaciones OK`);
  process.exit(0);
}

/* ---- 2. El script sobre una base como la de hoy: filas existentes, lectura previa, repetición, protección y reversa ---- */
{
  const b = await nuevaBase(true);
  const { d } = b;
  // Antes del 61: los formatos nuevos se rechazan; el de siempre y el histórico (texto libre) entran
  eq(await crear(b, ENLACE, 'E-2026-123456'), '23514', 'antes del 61, E-2026-123456 se rechaza');
  eq(await crear(b, ENLACE, '1234567890123456'), '23514', 'antes del 61, 16 dígitos se rechaza');
  eq(await crear(b, ENLACE, '2026EE004812'), 'ok', 'antes del 61, 2026EE004812 entra');
  await crearDirecto(b, '2025EE000001');
  await crearDirecto(b, 'OFICIO No. 0126', '2019|||Dependencia ficticia 1');
  await crearDirecto(b, 'Sin número', '2019|||Dependencia ficticia 2');
  await crearDirecto(b, 'e-2019-1', '2019|||Dependencia ficticia 3');
  const datos0 = await datos(d);
  const p0 = await previa(d);
  eq([p0.estado_restriccion, p0.validada, Number(p0.reglas_de_formato), p0.indice_sin_repetidos, p0.filas_app, p0.filas_historico,
    p0.formato_ee, p0.formato_e, p0.formato_16, p0.fuera_de_formato, p0.repetidos],
    ['antes del 61', true, 1, true, 2, 3, 2, 0, 0, 0, 0], 'lectura previa antes del 61');
  // El 61: las filas actuales siguen pasando (la restricción nueva se valida contra ellas al crearla)
  eq(await ejecutarYVerificar(d, S61), TODO, 'el 61 se instala: verificación 5/5');
  eq(await datos(d), datos0, 'el 61 no cambia ningún dato');
  const p1 = await previa(d);
  eq({ ...p1, estado_restriccion: 'antes del 61' }, p0, 'lectura previa después: solo cambia el estado (mismas filas y huella)');
  eq(p1.estado_restriccion, 'con el 61', 'lectura previa: con el 61');
  // Ahora sí entran los nuevos y el histórico sigue con texto libre
  eq(await crear(b, ENLACE, 'E-2026-123456'), 'ok', 'con el 61, E-2026-123456 entra');
  eq(await crear(b, ENLACE, '1234567890123456'), 'ok', 'con el 61, 16 dígitos entra');
  await crearDirecto(b, 'Radicado libre del histórico', '2019|||Dependencia ficticia 4');
  ok(true, 'el histórico sigue aceptando texto libre');
  // Una fila de la app con basura insertada sin sesión también se rechaza (la regla es de la base, no de la API)
  await assert.rejects(crearDirecto(b, 'OFICIO No. 0126'), /requerimientos_radicado_fmt/);
  n++;
  // Repetir el 61 no cambia nada (la restricción es la misma: mismo oid)
  const oid = async () => (await d.query(`select oid::int as o from pg_constraint where conname = 'requerimientos_radicado_fmt'`)).rows[0].o;
  const oid1 = await oid();
  eq(await ejecutarYVerificar(d, S61), TODO, 'el 61 se puede repetir');
  eq(await oid(), oid1, 'y repetirlo no vuelve a crear la restricción');
  // Reversa: con radicados nuevos en la app se detiene sin cambiar nada
  const datos1 = await datos(d);
  await assert.rejects(d.exec(DESHACER), /Hay 2 requerimientos creados en la app con un formato que el 12 no acepta.*No se cambió nada/);
  n++;
  await d.exec('rollback');
  eq([(await previa(d)).estado_restriccion, await oid(), await datos(d)], ['con el 61', oid1, datos1], 'la reversa no toca nada si hay radicados nuevos');
  // Sin esos radicados, la reversa deja la del 12 (y se puede repetir)
  await d.exec(`delete from public.requerimientos where hist_key is null and radicado in ('E-2026-123456', '1234567890123456')`);
  for (let i = 0; i < 2; i++) eq(await ejecutarYVerificar(d, DESHACER), { restriccion_del_12: true, validada: true }, 'la reversa deja la del 12 (y se puede repetir)');
  eq((await previa(d)).estado_restriccion, 'antes del 61', 'tras la reversa, la lectura previa dice «antes del 61»');
  eq(await crear(b, ENLACE, 'E-2026-123456'), '23514', 'tras la reversa, E-2026-123456 se rechaza otra vez');
  eq(await ejecutarYVerificar(d, S61), TODO, 'y el 61 se puede volver a aplicar');
  // Protección: una restricción distinta (ni la del 12 ni la del 61) → el 61 y la reversa se detienen sin cambiar nada
  await d.exec(`alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
                alter table public.requerimientos add constraint requerimientos_radicado_fmt check (hist_key is not null or radicado ~ '^[0-9A-Z-]+$');`);
  const oidAjena = await oid();
  for (const [nombre, texto] of [['61', S61], ['deshacer_61', DESHACER]]) {
    await assert.rejects(d.exec(texto), /no es la del script 12 ni la del 61 \(.*\)\. No se cambió nada/);
    n++;
    await d.exec('rollback');
    eq(await oid(), oidAjena, `${nombre} no toca una restricción desconocida`);
  }
  eq((await previa(d)).estado_restriccion, 'DESCONOCIDA', 'la lectura previa lo dice');
  // Sin la restricción: se detiene (requiere el 12)
  await d.exec('alter table public.requerimientos drop constraint requerimientos_radicado_fmt');
  await assert.rejects(d.exec(S61), /No existe la restricción requerimientos_radicado_fmt.*ejecute antes el script 12/);
  n++;
  await d.exec('rollback');
  eq((await previa(d)).estado_restriccion, null, 'sin la restricción, la lectura previa no da estado');
  await d.close();
}
/* ---- 2b. (validador PR #252) Un espacio DENTRO del patrón no es «la del 12»: el 61 y la reversa se detienen. Antes, al
   quitar todos los espacios, '^[0-9]{4} [A-Z]{2}…' se confundía con la del 12 y el 61 la reemplazaba sin avisar. ---- */
{
  const b = await nuevaBase(true);
  const { d } = b;
  await d.exec(`alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
                alter table public.requerimientos add constraint requerimientos_radicado_fmt
                  check (hist_key is not null or radicado ~ '^[0-9]{4} [A-Z]{2}[0-9]{4,10}$');`);
  eq((await previa(d)).estado_restriccion, 'DESCONOCIDA', 'lectura previa: un espacio dentro del patrón es DESCONOCIDA');
  for (const [nombre, texto] of [['61', S61], ['deshacer_61', DESHACER]]) {
    await assert.rejects(d.exec(texto), /no es la del script 12 ni la del 61/, `${nombre} se detiene ante el espacio dentro del patrón`);
    n++;
    await d.exec('rollback');
  }
  // La del 12 marcada NOT VALID (con filas buenas): el 61 la reemplaza y la deja validada
  await d.exec(`alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
                alter table public.requerimientos add constraint requerimientos_radicado_fmt
                  check (hist_key is not null or radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$') not valid;`);
  await crearDirecto(b, '2025EE000009');
  eq(await ejecutarYVerificar(d, S61), TODO, 'la del 12 NOT VALID: el 61 la reemplaza y queda validada');
  await d.close();
}
/* ---- 3. Una fila de la app fuera de los tres formatos (imposible con la regla del 12, pero el 61 lo comprueba) ---- */
{
  const b = await nuevaBase(true);
  const { d } = b;
  await d.exec(`alter table public.requerimientos drop constraint requerimientos_radicado_fmt`);
  await crearDirecto(b, 'OFICIO 9');
  await d.exec(`alter table public.requerimientos add constraint requerimientos_radicado_fmt
                  check (hist_key is not null or radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$') not valid`);
  eq((await previa(d)).fuera_de_formato, 1, 'la lectura previa cuenta la fila fuera de formato');
  await assert.rejects(d.exec(S61), /Hay 1 requerimientos creados en la app con un radicado fuera de los tres formatos\. No se cambió nada/);
  n++;
  await d.exec('rollback');
  eq((await previa(d)).estado_restriccion, 'antes del 61', 'y el 61 no cambió nada');
  await d.close();
}
// El instalador trae el 61 (una base nueva acepta los tres formatos)
{
  const b = await nuevaBase(false);
  /* (validador PR #252, tras unir el PR #250) Casos de borde de la 3.0 y del backend (radicado-formatos.test.ts y
     generar_paridad_requerimientos.mjs): ya limpios como los deja la app (trim y mayúsculas), la base acepta EXACTAMENTE lo
     que acepta FORMATOS_RADICADO. Cada inserción se deshace. */
  const BORDES = ['2026EE004812', ' 2026ee004812 ', 'E-2026-123456', 'e-2026-123456', ' e-2026-123456 ', '2026414301000171',
    'E-2027-000001', 'E-2026-12345', 'E2026123456', 'E-26-123456', '202641430100017', '20264143010001711', 'abc',
    'E-2026-1234567', 'E-2026-123456-1', 'E-2026-12345A', 'EE-2026-123456', 'E 2026 123456', 'E\u20132026\u2013123456',
    '2026414301000171X', ' 2026414301000171 ', '2026 414301000171', '2026EE004812X', '2026EE12', '26EE004812',
    '2026E1004812', '2026EE00481234567', '', '0000000000000000', '9999EE0000000000'];
  const RX = PATRONES.map(x => new RegExp(x));
  let aceptados = 0;
  for (const crudo of BORDES) {
    const r = crudo.trim().toUpperCase();
    await b.d.exec('begin');
    let base;
    try {
      await crearDirecto(b, r);
      base = true;
    } catch (e) {
      base = e.code === '23514' ? false : e.code;
    }
    await b.d.exec('rollback');
    const app = RX.some(x => x.test(r));
    if (app) aceptados++;
    eq(base, app, `«${JSON.stringify(crudo)}»: la base ${app ? 'acepta' : 'rechaza'} como FORMATOS_RADICADO`);
  }
  ok(aceptados >= 8 && aceptados < BORDES.length, 'los bordes incluyen aceptados y rechazados');
  eq((await previa(b.d)).estado_restriccion, 'con el 61', 'el instalador 00 deja la restricción del 61');
  await b.d.close();
}
console.log(`formatos-radicado-61.test.mjs: ${n} verificaciones OK`);
