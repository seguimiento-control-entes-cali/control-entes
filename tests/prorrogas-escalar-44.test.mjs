/* Script 44 (brechas B11 y B12 de docs/datic/MATRIZ_PERMISOS_ROLES.md) en un PostgreSQL real (PGlite), sin Supabase y con
   datos inventados. La misma batería de escenarios se corre sobre DOS bases y cada escenario dice qué debe pasar en cada una:
     antes : el instalador SIN el 44 (la base de producción de hoy, con 39, 40 y 41): se REPRODUCEN B11 y B12;
     con44 : el instalador completo: B11 y B12 quedan negados y el flujo normal sigue funcionando (crear la prórroga como
             la crean la 3.0 y la 2.6.2, resolverla con pm_resolver_prorroga, borrar un plan o un hallazgo con prórrogas,
             restaurarlo de la papelera, escalar lo propio).
   CE_PROBAR_COMO=antes|con44 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   Además: protección (función distinta: se detiene sin cambiar nada), repetición del 44, reversa y volver a aplicar.
   Como rls.test.mjs, se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 44 (prórrogas y escalar)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const ok = (cond, msg) => {
  assert.ok(cond, msg);
  n++;
};
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000000a1', 'admin', 'A'],
  alcalde: ['00000000-0000-4000-8000-0000000000a2', 'alcalde', null],
  ci: ['00000000-0000-4000-8000-0000000000a3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000000a4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000000a5', 'enlace', 'A'],
  enlSin: ['00000000-0000-4000-8000-0000000000a7', 'enlace', null]
};
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const SCRIPT_44 = leerScript('44_prorrogas_y_escalar.sql');
const DESHACER_44 = leerConsulta('deshacer_44.sql');
const LECTURA_44 = leerConsulta('lectura_previa_44.sql');
const HUELLA = String.raw`md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))`;
const huella = async (d, nombre) =>
  (await d.query(`select ${HUELLA} as m from pg_proc where pronamespace = 'public'::regnamespace and proname = $1`, [nombre]))
    .rows[0]?.m ?? null;
const H = {
  resolver39: '349141bb3f6fc1bd78ab68e912759718',
  resolver44: '759f2fa6e8bb3de2517718d395fc1fe7',
  escalar19: 'd7596d3d4008f1675516bcf9aa469d43',
  escalar44: '1e1803c975037f1bf10d363ba5c093f7',
  guarda44: 'ca9f929307f23b6c407341ff26c3facc'
};

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 44 (' + modo + ')');
  await d.exec(modo === 'antes' ? instaladorSin(['44', '54']) : leerScript('00_instalar_todo.sql'));
  const deps = (await d.query('select id from public.dependencias order by id limit 2')).rows;
  d.DEP = { A: deps[0].id, B: deps[1].id };
  d.ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  // Sin usuario y con la marca del módulo, como el SQL Editor y pm_importar: un plan en ejecución con dos acciones
  // (21 con 30 % de avance y 22 con 60 %), un plan sin avances (2) y tres requerimientos abiertos (dos de A y uno de B).
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${id(901)}', '2026EE00004401', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22'),
      ('${id(902)}', '2026EE00004402', 2026, ${d.ente}, ${d.DEP.B}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22');
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${id(1)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan en ejecución', '2026-01-15', 'en_ejecucion'),
      ('${id(2)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan sin avances', '2026-01-15', 'en_ejecucion');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz) values
      ('${id(11)}', '${id(1)}', '1', 'PRUEBA · hallazgo de A', ${d.DEP.A}, 'cinco_porques', 'Falta de lista de chequeo'),
      ('${id(12)}', '${id(1)}', '2', 'PRUEBA · hallazgo de A (2)', ${d.DEP.A}, 'cinco_porques', 'Falta de lista de chequeo');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, cantidad, avance) values
      ('${id(21)}', '${id(1)}', '${id(11)}', ${d.DEP.A}, 'PRUEBA · acción con 30 %', '2026-01-01', '2026-11-30', 100, 30),
      ('${id(22)}', '${id(1)}', '${id(12)}', ${d.DEP.A}, 'PRUEBA · acción con 60 %', '2026-01-01', '2026-11-30', 100, 60);
    select set_config('pm.interno', '', false);
  `);
  return d;
}

/* ---- Pasos: lista de [quien, sql, parámetros]; 'sql' = sin usuario (como el SQL Editor). Todo en UNA transacción que se
        deshace; cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql, params = []] of pasos) {
      await d.exec('savepoint paso');
      try {
        if (quien === 'sql') {
          await d.exec(
            `reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true), set_config('pm.interno', '', true)`
          );
          const r = await d.exec(sql);
          await d.exec(`select set_config('pm.interno', '', true)`);
          res.push({ filas: r.at(-1)?.rows ?? [], cambiadas: 0 });
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: 'aal2' })]);
          await d.exec('set local role authenticated');
          const r = await d.query(sql, params);
          res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
        }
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

/* ---- Expectativas por modo ---- */
const E = (antes, con44) => ({ antes, con44 });
let modoBase = 'antes',
  modoEsperado = 'antes';
function cumple(r, esp) {
  if (esp === 'ok') return !r.error;
  if (esp instanceof RegExp) return !!r.error && esp.test(r.error);
  if (typeof esp === 'function') return !!esp(r);
  throw new Error('expectativa desconocida');
}
const LISTAR = !!process.env.CE_LISTAR_FALLAS;
const FALLAS = [];
function chk(nombre, r, esp) {
  const e = esp && typeof esp === 'object' && !(esp instanceof RegExp) && 'antes' in esp ? esp[modoEsperado] : esp;
  if (LISTAR && !cumple(r, e)) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}`);
    return;
  }
  assert.ok(
    cumple(r, e),
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${e instanceof RegExp ? e : typeof e === 'function' ? 'cumplir ' + e : e} y se obtuvo ${JSON.stringify(r)}`
  );
  n++;
}
const filas = k => r => !r.error && r.cambiadas === k;
const ningunaFila = r => !r.error && r.cambiadas === 0;
const valor = (campo, v) => r => !r.error && r.filas.length === 1 && r.filas[0][campo] === v;

const NO_RESPUESTA = /La respuesta de una prórroga se registra solo con su función/;
const NACE_SOLICITADA = /Una prórroga se registra como «solicitada»/;
const RESUELTA_NO_SE_MODIFICA = /La prórroga ya fue resuelta: no se modifica/;
const RESUELTA_NO_SE_BORRA = /Una prórroga ya resuelta no se borra/;
const SOLO_QUIEN_LA_REGISTRO = /solo la quita quien la registró o Control Interno/;
const NO_EXISTE = /El requerimiento no existe o ya está cerrado/;

/* Prórroga de una acción, insertada como la insertan la 3.0 (Norma.tsx:307-318) y la 2.6.2 (19-planes-norma-y-memoria.js:357-371) */
const insertarProrroga = (pid, accion, nueva = '2026-12-30') =>
  `insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, corte, fecha_solicitud, radicado_solicitud,
     fecha_vencimiento_anterior, fecha_nueva, estado, observaciones)
   values ('${id(pid)}', '${id(1)}', '${id(accion)}', 'accion', null, '2026-11-01', '20261100000001',
     '2026-11-30', '${nueva}', 'solicitada', 'PRUEBA') returning estado, created_by::text as created_by`;
/* Prórroga ya resuelta, puesta sin usuario (como el SQL Editor) */
const prorrogaResuelta = (pid, plan, accion, estado = 'concedida') => [
  'sql',
  `insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado,
     radicado_respuesta, fecha_respuesta)
   values ('${id(pid)}', '${id(plan)}', ${accion ? `'${id(accion)}'` : 'null'}, '${accion ? 'accion' : 'presentacion'}',
     '2026-11-01', '2026-11-30', '2026-12-30', '${estado}', '20261100000099', '2026-11-10')`
];

async function bateria(d) {
  let r;

  // ---------------- B11 · crear ----------------
  r = await flujo(d, [['ci', insertarProrroga(31, 22)]]);
  chk('Control Interno crea una prórroga «solicitada» como la 3.0 y la 2.6.2 (flujo normal)', r[0], 'ok');
  chk('created_by queda con la cuenta que la registra', r[0], valor('created_by', U.ci[0]));
  r = await flujo(d, [['admin', insertarProrroga(31, 22)]]);
  chk('El Super administrador también la crea (respaldo)', r[0], 'ok');
  r = await flujo(d, [
    [
      'ci',
      `insert into public.pm_prorrogas (plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado,
         radicado_respuesta, fecha_respuesta)
       values ('${id(1)}', '${id(21)}', 'accion', '2026-11-01', '2026-11-30', '2027-06-30', 'concedida', '20261100000002', '2026-11-02')`
    ]
  ]);
  chk('B11: Control Interno crea por la API una prórroga YA «concedida» (sin pasar por el art. 16)', r[0], E('ok', NACE_SOLICITADA));
  r = await flujo(d, [
    [
      'admin',
      `insert into public.pm_prorrogas (plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado, created_by)
       values ('${id(1)}', '${id(22)}', 'accion', '2026-11-01', '2026-11-30', '2026-12-30', 'solicitada', '${U.ci[0]}')
       returning created_by::text as created_by`
    ]
  ]);
  chk(
    'B11: el Super administrador registra una prórroga a nombre de otra cuenta (created_by)',
    r[0],
    E(valor('created_by', U.ci[0]), valor('created_by', U.admin[0]))
  );
  r = await flujo(d, [['secA', insertarProrroga(31, 21)]]);
  chk('La dependencia no crea prórrogas (política pm_pror_write, sin cambios)', r[0], /row-level security/);

  // ---------------- B11 · modificar una «solicitada» ----------------
  r = await flujo(d, [
    ['ci', insertarProrroga(32, 21)],
    ['ci', `select public.pm_resolver_prorroga('${id(32)}', 'concedida', '20261100000003', '2026-11-05')`],
    ['ci', `update public.pm_prorrogas set estado = 'concedida', radicado_respuesta = '20261100000003', fecha_respuesta = '2026-11-05' where id = '${id(32)}'`],
    ['sql', `select estado from public.pm_prorrogas where id = '${id(32)}'`],
    ['sql', `select fecha_fin::text as f from public.pm_acciones where id = '${id(21)}'`]
  ]);
  chk('pm_resolver_prorroga niega la concesión por el art. 16 (30 % de avance)', r[1], /Artículo 16: la prórroga exige/);
  chk('B11: Control Interno marca «concedida» por la API la prórroga que el art. 16 niega', r[2], E(filas(1), NO_RESPUESTA));
  chk('B11: estado final de esa prórroga', r[3], E(valor('estado', 'concedida'), valor('estado', 'solicitada')));
  chk('El plazo de la acción NO cambia en ningún caso (guarda de acciones del 40)', r[4], valor('f', '2026-11-30'));

  r = await flujo(d, [
    ['ci', insertarProrroga(33, 22)],
    ['admin', `update public.pm_prorrogas set fecha_nueva = '2027-12-31' where id = '${id(33)}'`],
    ['ci', `update public.pm_prorrogas set fecha_respuesta = '2026-11-05' where id = '${id(33)}'`],
    ['ci', `update public.pm_prorrogas set accion_id = '${id(21)}' where id = '${id(33)}'`],
    ['ci', `update public.pm_prorrogas set observaciones = 'Corrección de la nota', radicado_solicitud = '20261100000004' where id = '${id(33)}'`],
    ['ci', `update public.pm_prorrogas set updated_at = now() where id = '${id(33)}'`]
  ]);
  chk('B11: el Super administrador cambia el plazo pedido (fecha_nueva) por la API', r[1], E(filas(1), NO_RESPUESTA));
  chk('B11: Control Interno escribe la fecha de respuesta por la API', r[2], E(filas(1), NO_RESPUESTA));
  chk('B11: Control Interno cambia la acción de la solicitud por la API', r[3], E(filas(1), NO_RESPUESTA));
  chk('Mientras está «solicitada» se corrigen las observaciones y el radicado de la solicitud', r[4], filas(1));
  chk('Tocar solo updated_at no es un cambio', r[5], filas(1));

  // Validación independiente (7-dic-2026): solo el estado (sin la respuesta) y por «upsert» (on conflict), que PostgREST
  // también permite: la guarda actúa igual en los dos caminos.
  r = await flujo(d, [
    ['ci', insertarProrroga(44, 22)],
    ['ci', `update public.pm_prorrogas set estado = 'negada' where id = '${id(44)}'`],
    [
      'admin',
      `insert into public.pm_prorrogas (id, plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
       values ('${id(44)}', '${id(1)}', '${id(22)}', 'accion', '2026-11-01', '2026-11-30', '2026-12-30', 'solicitada')
       on conflict (id) do update set estado = 'concedida', radicado_respuesta = '20261100000044', fecha_respuesta = '2026-11-05'`
    ],
    [
      'ci',
      `insert into public.pm_prorrogas (plan_id, accion_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
       values ('${id(1)}', '${id(21)}', 'accion', '2026-11-01', '2026-11-30', '2026-12-30', 'concedida') on conflict do nothing`
    ]
  ]);
  chk('B11: Control Interno cambia SOLO el estado por la API', r[1], E(filas(1), NO_RESPUESTA));
  chk('B11: el Super administrador marca «concedida» con un upsert (on conflict do update)', r[2], E(filas(1), NO_RESPUESTA));
  chk('B11: Control Interno crea una «concedida» con un upsert (on conflict do nothing)', r[3], E(filas(1), NACE_SOLICITADA));

  // ---------------- flujo normal: resolver con la función ----------------
  r = await flujo(d, [
    ['ci', insertarProrroga(34, 22)],
    ['ci', `select public.pm_resolver_prorroga('${id(34)}', 'concedida', '20261100000005', '2026-11-05')`],
    ['sql', `select estado || '/' || radicado_respuesta || '/' || fecha_respuesta::text as x from public.pm_prorrogas where id = '${id(34)}'`],
    ['sql', `select fecha_fin::text || '/' || fecha_fin_original::text as x from public.pm_acciones where id = '${id(22)}'`],
    ['sql', `select current_setting('pm.interno', true) as x`]
  ]);
  chk('Control Interno concede con pm_resolver_prorroga (60 % de avance, plazo dentro del 30 %)', r[1], 'ok');
  chk('La prórroga queda concedida con su respuesta', r[2], valor('x', 'concedida/20261100000005/2026-11-05'));
  chk('El plazo de la acción cambia (con la fecha original guardada)', r[3], valor('x', '2026-12-30/2026-11-30'));
  r = await flujo(d, [
    ['admin', insertarProrroga(35, 21)],
    ['admin', `select public.pm_resolver_prorroga('${id(35)}', 'negada', '20261100000006', '2026-11-06')`],
    ['sql', `select estado from public.pm_prorrogas where id = '${id(35)}'`],
    ['ci', `select public.pm_resolver_prorroga('${id(35)}', 'concedida', '', '2026-11-06')`],
    ['secA', `select public.pm_resolver_prorroga('${id(35)}', 'negada', '', '2026-11-06')`]
  ]);
  chk('El Super administrador niega con pm_resolver_prorroga (respaldo)', r[1], 'ok');
  chk('La prórroga queda negada', r[2], valor('estado', 'negada'));
  chk('Una prórroga ya resuelta no se vuelve a resolver (regla de la función, sin cambios)', r[3], /ya fue resuelta/);
  chk('La dependencia no resuelve prórrogas', r[4], /Solo el Super administrador o Control Interno/);

  // ---------------- B11 · modificar o borrar una ya resuelta ----------------
  r = await flujo(d, [
    prorrogaResuelta(36, 1, 22),
    ['admin', `update public.pm_prorrogas set radicado_respuesta = '20269999999999' where id = '${id(36)}'`],
    ['ci', `update public.pm_prorrogas set estado = 'negada' where id = '${id(36)}'`],
    ['ci', `update public.pm_prorrogas set observaciones = 'otra nota' where id = '${id(36)}'`],
    ['ci', `delete from public.pm_prorrogas where id = '${id(36)}'`],
    ['admin', `delete from public.pm_prorrogas where id = '${id(36)}'`],
    ['sql', `select count(*)::int as c from public.pm_prorrogas where id = '${id(36)}'`]
  ]);
  chk('B11: el Super administrador cambia la respuesta de una prórroga ya concedida', r[1], E(filas(1), RESUELTA_NO_SE_MODIFICA));
  chk('B11: Control Interno pasa una concedida a negada por la API', r[2], E(filas(1), RESUELTA_NO_SE_MODIFICA));
  chk('Una prórroga resuelta no se modifica (tampoco las observaciones)', r[3], E(filas(1), RESUELTA_NO_SE_MODIFICA));
  chk('B11: Control Interno borra una prórroga ya concedida', r[4], E(filas(1), RESUELTA_NO_SE_BORRA));
  chk('B11: el Super administrador borra una prórroga ya concedida', r[5], E(ningunaFila, RESUELTA_NO_SE_BORRA));
  chk('La prórroga resuelta sigue ahí', r[6], E(valor('c', 0), valor('c', 1)));

  // ---------------- borrar una «solicitada» ----------------
  r = await flujo(d, [
    ['ci', insertarProrroga(37, 22)],
    ['admin', `delete from public.pm_prorrogas where id = '${id(37)}'`],
    ['ci', `delete from public.pm_prorrogas where id = '${id(37)}'`]
  ]);
  chk('B11: el Super administrador quita una solicitud que registró Control Interno', r[1], E(filas(1), SOLO_QUIEN_LA_REGISTRO));
  chk('Control Interno quita una solicitud (la registró él)', r[2], E(ningunaFila, filas(1)));
  r = await flujo(d, [
    ['admin', insertarProrroga(38, 22)],
    ['ci', `delete from public.pm_prorrogas where id = '${id(38)}'`]
  ]);
  chk('Control Interno quita una solicitud registrada por el Super administrador', r[1], filas(1));
  r = await flujo(d, [
    ['admin', insertarProrroga(39, 22)],
    ['admin', `delete from public.pm_prorrogas where id = '${id(39)}'`]
  ]);
  chk('El Super administrador quita la solicitud que él registró', r[1], filas(1));

  // ---------------- cascadas y papelera (no deben romperse) ----------------
  r = await flujo(d, [
    prorrogaResuelta(40, 2, null),
    ['ci', `select public.pm_eliminar_plan('${id(2)}')`],
    ['sql', `select count(*)::int as c from public.pm_prorrogas where id = '${id(40)}'`]
  ]);
  chk('Borrar un plan con una prórroga ya resuelta (pm_eliminar_plan) sigue funcionando: cascada', r[1], 'ok');
  chk('La prórroga se fue con el plan', r[2], valor('c', 0));
  r = await flujo(d, [
    prorrogaResuelta(41, 1, 21),
    ['ci', `delete from public.pm_hallazgos where id = '${id(11)}'`],
    ['sql', `select count(*)::int as c from public.pm_prorrogas where id = '${id(41)}'`],
    [
      'ci',
      `select public.pm_restaurar((select max(id) from public.audit_log where tabla = 'pm_hallazgos' and accion = 'DELETE' and registro_id = '${id(11)}'))`
    ],
    ['sql', `select estado from public.pm_prorrogas where id = '${id(41)}'`]
  ]);
  chk('Control Interno borra un hallazgo cuya acción tiene una prórroga resuelta: cascada', r[1], filas(1));
  chk('La prórroga se fue con la acción', r[2], valor('c', 0));
  chk('Restaurar el hallazgo de la papelera (pm_restaurar) sigue funcionando', r[3], 'ok');
  chk('La prórroga resuelta vuelve tal como estaba', r[4], valor('estado', 'concedida'));

  // ---------------- sin usuario (SQL Editor, tareas del servidor): sin cambios ----------------
  r = await flujo(d, [
    prorrogaResuelta(42, 1, 22),
    ['sql', `update public.pm_prorrogas set observaciones = 'mantenimiento' where id = '${id(42)}'`],
    ['sql', `delete from public.pm_prorrogas where id = '${id(42)}'`]
  ]);
  chk('Sin usuario se corrige una prórroga resuelta (mantenimiento, queda en la auditoría)', r[1], 'ok');
  chk('Sin usuario se borra una prórroga resuelta', r[2], 'ok');

  // ---------------- B12 · escalar ----------------
  const escalar = (quien, req) => [quien, `select public.escalar_requerimiento('${id(req)}', 'registro')`];
  const alertas = req => ['sql', `select count(*)::int as c from public.alertas_log where requerimiento_id = '${id(req)}'`];
  r = await flujo(d, [['enlA', `select count(*)::int as c from public.requerimientos where id = '${id(902)}'`], escalar('enlA', 902), alertas(902)]);
  chk('El enlace de A no ve el requerimiento de B (RLS, sin cambios)', r[0], valor('c', 0));
  chk('B12: el enlace de A escala el requerimiento de B', r[1], E('ok', NO_EXISTE));
  chk('B12: alertas registradas en el requerimiento de B', r[2], E(valor('c', 1), valor('c', 0)));
  r = await flujo(d, [escalar('enlA', 901), alertas(901), ['enlA', `select escalado_at is not null as e from public.requerimientos where id = '${id(901)}'`]]);
  chk('El enlace escala un requerimiento de su dependencia (flujo normal)', r[0], 'ok');
  chk('Queda la alerta registrada', r[1], valor('c', 1));
  chk('Queda la fecha de escalamiento', r[2], valor('e', true));
  r = await flujo(d, [escalar('enlSin', 901)]);
  chk('B12: un enlace sin dependencia escala cualquier requerimiento', r[0], E('ok', NO_EXISTE));
  for (const quien of ['admin', 'alcalde', 'ci']) {
    r = await flujo(d, [escalar(quien, 902)]);
    chk(`${quien} escala un requerimiento de cualquier dependencia (como hoy)`, r[0], 'ok');
  }
  r = await flujo(d, [escalar('secA', 901)]);
  chk('El secretario no escala (como hoy)', r[0], /Tu rol no puede escalar/);
  r = await flujo(d, [escalar('enlA', 999)]);
  chk('Un requerimiento que no existe da el mismo mensaje que uno ajeno', r[0], NO_EXISTE);
}

// =====================================================================================================================
// 1. Batería en las dos bases (y, con CE_PROBAR_COMO, leída con las expectativas de la otra)
// =====================================================================================================================
const probarComo = process.env.CE_PROBAR_COMO;
for (const modo of ['antes', 'con44']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo || modo;
  await bateria(d);
  if (modo === 'antes') {
    eq(await huella(d, 'pm_resolver_prorroga'), H.resolver39, 'antes: pm_resolver_prorroga es la del 39');
    eq(await huella(d, 'escalar_requerimiento'), H.escalar19, 'antes: escalar_requerimiento es la del 19');
    const lp = await d.exec(LECTURA_44);
    eq(
      lp[1].rows.map(f => `${f.nombre}:${f.estado}`),
      ['escalar_requerimiento:antes del 44', 'pm_prorrogas_guard:no existe', 'pm_resolver_prorroga:antes del 44'],
      'lectura previa antes del 44: las dos funciones «antes del 44» y la guarda no existe'
    );
    eq(lp[3].rows.map(f => f.tgname), ['trg_audit_pm_pror'], 'lectura previa: solo el disparador de auditoría en pm_prorrogas');
  } else {
    eq(await huella(d, 'pm_resolver_prorroga'), H.resolver44, 'con44: pm_resolver_prorroga es la del 44');
    eq(await huella(d, 'escalar_requerimiento'), H.escalar44, 'con44: escalar_requerimiento es la del 44');
    eq(await huella(d, 'pm_prorrogas_guard'), H.guarda44, 'con44: la guarda tiene la huella anunciada');
    const lp = await d.exec(LECTURA_44);
    eq(
      lp[1].rows.map(f => `${f.nombre}:${f.estado}`),
      ['escalar_requerimiento:dejada por el 44', 'pm_prorrogas_guard:dejada por el 44', 'pm_resolver_prorroga:dejada por el 44'],
      'lectura previa después del 44: todo «dejada por el 44»'
    );
  }
  await d.close();
}
if (LISTAR) {
  console.log(`Fallas (${FALLAS.length}):\n` + FALLAS.join('\n'));
  process.exit(FALLAS.length ? 1 : 0);
}
if (probarComo) {
  console.log(`prorrogas-escalar-44.test.mjs (CE_PROBAR_COMO=${probarComo}): ${n} verificaciones OK`);
  process.exit(0);
}

// =====================================================================================================================
// 2. El 44 sobre la base de producción de hoy: verificación, repetición, reversa y volver a aplicar
// =====================================================================================================================
{
  const d = await nuevaBase('antes');
  const v1 = await ejecutarYVerificar(d, SCRIPT_44);
  eq(Object.values(v1).every(x => x === true), true, `44: todas las columnas de la verificación en true (${JSON.stringify(v1)})`);
  eq(Object.keys(v1).length, 8, '44: la verificación trae 8 columnas');
  const permisosEscalar = (await d.query(`select proacl::text as a from pg_proc where proname = 'escalar_requerimiento'`)).rows[0].a;
  const audit0 = (await d.query('select count(*)::int as c from public.audit_log')).rows[0].c;
  const v2 = await ejecutarYVerificar(d, SCRIPT_44);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 44: la verificación sigue en true');
  eq((await d.query('select count(*)::int as c from public.audit_log')).rows[0].c, audit0, 'repetir el 44: no deja filas (las autopruebas se deshacen)');
  eq(
    (await d.query(`select count(*)::int as c from pg_trigger where tgname = 'trg_pm_prorrogas_guard'`)).rows[0].c,
    1,
    'repetir el 44: un solo disparador'
  );
  eq(
    (await d.query(`select proacl::text as a from pg_proc where proname = 'escalar_requerimiento'`)).rows[0].a,
    permisosEscalar,
    'el 44 no cambia los permisos de escalar_requerimiento'
  );
  eq((await d.query('select count(*)::int as c from public.pm_prorrogas')).rows[0].c, 0, 'el 44 no deja prórrogas de sus autopruebas');

  // Reversa
  const vd = await ejecutarYVerificar(d, DESHACER_44);
  eq(Object.values(vd).every(x => x === true), true, `deshacer_44: verificación en true (${JSON.stringify(vd)})`);
  eq(await huella(d, 'pm_resolver_prorroga'), H.resolver39, 'deshacer_44: pm_resolver_prorroga vuelve a la del 39');
  eq(await huella(d, 'escalar_requerimiento'), H.escalar19, 'deshacer_44: escalar_requerimiento vuelve a la del 19');
  modoBase = 'deshecho';
  modoEsperado = 'antes';
  await bateria(d); // con la reversa, la base se comporta como antes del 44 (B11 y B12 vuelven: es una reversa)
  const vd2 = await ejecutarYVerificar(d, DESHACER_44);
  eq(Object.values(vd2).every(x => x === true), true, 'deshacer_44 repetido: verificación en true');

  // Volver a aplicar
  const v3 = await ejecutarYVerificar(d, SCRIPT_44);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 44 tras la reversa: verificación en true (reactiva el disparador)');
  modoBase = 'reaplicado';
  modoEsperado = 'con44';
  await bateria(d);
  await d.close();
}

// =====================================================================================================================
// 3. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada
// =====================================================================================================================
{
  // 3a. escalar_requerimiento distinta a las conocidas
  const d = await nuevaBase('antes');
  await d.exec(`create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
    returns void language plpgsql security definer set search_path = public as $$ begin return; end $$;`);
  const antes = await huella(d, 'escalar_requerimiento');
  let error = null;
  try {
    await d.exec(SCRIPT_44);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && /escalar_requerimiento no coincide con ninguna versión esperada/.test(error), `3a: una escalar_requerimiento distinta detiene el 44 (${error})`);
  eq(await huella(d, 'escalar_requerimiento'), antes, '3a: escalar_requerimiento sin cambios');
  eq(await huella(d, 'pm_resolver_prorroga'), H.resolver39, '3a: pm_resolver_prorroga sin cambios (se deshizo todo)');
  eq(await huella(d, 'pm_prorrogas_guard'), null, '3a: no se creó la guarda');
  await d.close();
}
{
  // 3b. pm_resolver_prorroga sin la marca del 39 (la del 22): el 44 no debe pisar una versión anterior al 39
  const d = await nuevaBase('antes');
  const r22 = leerScript('22_fecha_colombia.sql');
  const ini = r22.indexOf('create or replace function public.pm_resolver_prorroga');
  const fin = r22.indexOf('end $$;', ini) + 'end $$;'.length;
  await d.exec(r22.slice(ini, fin));
  let error = null;
  try {
    await d.exec(SCRIPT_44);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && /pm_resolver_prorroga no coincide/.test(error), `3b: la pm_resolver_prorroga del 22 detiene el 44 (${error})`);
  eq(await huella(d, 'escalar_requerimiento'), H.escalar19, '3b: escalar_requerimiento sin cambios');
  await d.close();
}
{
  // 3c. Variante como suelen estar en producción (CRLF y un espacio en las líneas vacías): el 44 la acepta
  const d = await nuevaBase('antes');
  for (const [nombre, firma, cabecera] of [
    ['escalar_requerimiento', 'escalar_requerimiento(uuid, text)', `create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
    returns void language plpgsql security definer set search_path = public as `],
    ['pm_resolver_prorroga', 'pm_resolver_prorroga(uuid, text, text, date)', `create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default public.hoy_colombia())
    returns void language plpgsql security definer set search_path = public as `]
  ]) {
    const src = (await d.query(`select prosrc from pg_proc where oid = 'public.${firma}'::regprocedure`)).rows[0].prosrc;
    const prod = src.replace(/\n\n/g, '\n \n').replace(/\n/g, '\r\n');
    await d.exec(`${cabecera}$cuerpo$${prod}$cuerpo$;`);
    ok(
      (await d.query(`select prosrc from pg_proc where proname = $1`, [nombre])).rows[0].prosrc.includes('\r\n'),
      `3c: ${nombre} queda con CRLF`
    );
  }
  const v = await ejecutarYVerificar(d, SCRIPT_44);
  eq(Object.values(v).every(x => x === true), true, `3c: el 44 acepta las funciones con CRLF y espacios al final de línea (${JSON.stringify(v)})`);
  await d.close();
}

{
  // 3d. Orden de las reversas: con el 44 puesto, deshacer_39 se detiene sin cambiar nada (la pm_resolver_prorroga del 22
  //     no activa pm.interno y la guarda del 44 la rechazaría); con deshacer_44 primero, deshacer_39 funciona.
  const d = await nuevaBase('con44');
  const v40 = await ejecutarYVerificar(d, leerConsulta('deshacer_40.sql'));
  eq(Object.values(v40).every(x => x === true), true, '3d: deshacer_40 funciona con el 44 puesto');
  let error = null;
  try {
    await d.exec(leerConsulta('deshacer_39.sql'));
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && /El script 44 sigue puesto/.test(error), `3d: deshacer_39 con el 44 puesto se detiene (${error})`);
  eq(await huella(d, 'pm_resolver_prorroga'), H.resolver44, '3d: pm_resolver_prorroga sin cambios');
  const v44 = await ejecutarYVerificar(d, DESHACER_44);
  eq(Object.values(v44).every(x => x === true), true, '3d: deshacer_44 funciona tras deshacer_40');
  const v39 = await ejecutarYVerificar(d, leerConsulta('deshacer_39.sql'));
  eq(Object.values(v39).every(x => x === true), true, '3d: después de deshacer_44, deshacer_39 funciona');
  // Y la prórroga se resuelve con la versión del 22 (la guarda quedó apagada)
  const r = await flujo(d, [
    ['ci', insertarProrroga(50, 22)],
    ['ci', `select public.pm_resolver_prorroga('${id(50)}', 'negada', '20261100000050', '2026-11-05')`]
  ]);
  eq(r.map(x => x.error ?? 'ok'), ['ok', 'ok'], '3d: tras las tres reversas se crea y se resuelve una prórroga');
  await d.close();
}

console.log(`prorrogas-escalar-44.test.mjs: ${n} verificaciones OK`);
