/* Script 47 (riesgo residual del 46, docs/backend/VALIDACION_SCRIPT_46.md §5) en un PostgreSQL real (PGlite), sin
   Supabase y con datos inventados. La misma batería se corre sobre DOS bases y cada escenario dice qué debe pasar en cada
   una:
     antes : el instalador SIN el 47 (la base de hoy, con el 46): se REPRODUCE el ataque del validador (un usuario de la
             dependencia A cuelga de un registro suyo la ruta del PDF de la dependencia B y desde ese momento lo lee);
     con47 : el instalador completo: cerrar_requerimiento y pm_reportar_avance solo aceptan un PDF que la misma cuenta
             subió, con el formato de la app y que ningún otro registro usa.
   storage.objects se simula como en tests/soportes-por-dependencia-46.test.mjs (ayuda-pglite.mjs; authenticated con
   permisos de tabla y la RLS decide). La API de Storage real NO se simula: «subir» es un INSERT en storage.objects con
   owner = auth.uid(), que es lo que la política soportes_ins deja hacer y lo que Supabase anota al subir.
   CE_PROBAR_COMO=antes|con47 corre las expectativas de un modo sobre la base del otro (demuestra que la prueba falla sin la
   corrección); con CE_LISTAR_FALLAS=1 las lista todas en vez de detenerse en la primera.
   Además: lectura previa, protección (versión desconocida: se detiene sin cambiar nada), repetición, reversa y volver a
   aplicar. Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 47 (PDF del soporte propio)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};

const U = {
  admin: ['00000000-0000-4000-8000-0000000000c1', 'admin', null],
  alcalde: ['00000000-0000-4000-8000-0000000000c2', 'alcalde', null],
  ci: ['00000000-0000-4000-8000-0000000000c3', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000000c4', 'secretario', 'A'],
  enlA: ['00000000-0000-4000-8000-0000000000c5', 'enlace', 'A'],
  secB: ['00000000-0000-4000-8000-0000000000c6', 'secretario', 'B'],
  enlB: ['00000000-0000-4000-8000-0000000000c7', 'enlace', 'B']
};
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const SCRIPT_47 = leerScript('47_soporte_path_propio.sql');
const DESHACER_47 = leerConsulta('deshacer_47.sql');
const LECTURA_47 = leerConsulta('lectura_previa_47.sql');
// El conector de Supabase rechaza toda orden que contenga la palabra (CLAUDE.md, regla de Supabase 6): ni en comentarios
for (const [nombre, texto] of [['47', SCRIPT_47], ['deshacer_47', DESHACER_47], ['lectura_previa_47', LECTURA_47]]) {
  eq(/drop/i.test(texto), false, `${nombre} no debe contener la palabra que el conector de Supabase rechaza`);
}

const PLAN = id(1);
const ACC_A = id(21);
const ACC_B = id(22);
const HASH = 'e'.repeat(64);
const MSG = 'El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación';
// Rutas como las arman la 3.0 y la 2.6.2 (frontend/src/dominio/requerimientos.ts:208-215; index.ts:662)
const P = {
  reqB: '2026/2026EE00004702_1765000000001.pdf', // PDF de B, ya registrado en el requerimiento cerrado de B
  avB: `pm/${PLAN}/${ACC_B}_1765000000002.pdf` // PDF de B, ya registrado en el avance de B
};

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 47 (' + modo + ')');
  await d.exec(modo === 'antes' ? instaladorSin(['47']) : leerScript('00_instalar_todo.sql'));
  // Como en Supabase: authenticated tiene permisos de tabla sobre storage.objects y la RLS decide (rls.test.mjs:355-356)
  await d.exec('grant select, insert, update, delete on storage.objects to authenticated');
  // Como en Supabase (por verificar con la lectura previa, consulta 7): una sola fila por (bucket_id, name). El 47 se apoya en
  // esto: sin el índice, una cuenta podría crear «su» copia de una ruta ajena (validación del 47).
  await d.exec('create unique index bucketid_objname on storage.objects (bucket_id, name)');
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
  // Sin usuario y con las marcas internas (como el SQL Editor): requerimientos abiertos de A y de B, uno cerrado de B con
  // su PDF, un plan en ejecución con un hallazgo validado de cada dependencia, sus acciones, un avance de B con PDF, y los
  // objetos del depósito de lo ya registrado.
  await d.exec(`
    select set_config('pm.interno', '1', false), set_config('req.interno', '1', false);
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, hist_key) values
      ('${id(901)}', '2026EE00004701', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · abierto de A', '2026-10-01', '2026-10-22', null),
      ('${id(903)}', '2026EE00004703', 2026, ${d.ente}, ${d.DEP.A}, 'PRUEBA · otro abierto de A', '2026-10-01', '2026-10-22', null),
      ('${id(904)}', 'Rad 47/Ñandú', 2026, ${d.ente}, ${d.DEP.B}, 'PRUEBA · abierto de B (radicado del histórico, con símbolos)', '2026-10-01', '2026-10-22', '2026|PRUEBA|47|B');
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre, soporte_path, soporte_hash) values
      ('${id(902)}', '2026EE00004702', 2026, ${d.ente}, ${d.DEP.B}, 'PRUEBA · cerrado de B', '2026-10-01', '2026-10-22',
       'cerrado', '20261000047002', '2026-10-05', '${P.reqB}', '${'b'.repeat(64)}');
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan del 47', '2026-01-15', 'en_ejecucion');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, causa_metodo, causa_raiz, formulacion_estado) values
      ('${id(11)}', '${PLAN}', '1', 'PRUEBA · hallazgo de A', ${d.DEP.A}, 'cinco_porques', 'Falta de lista de chequeo', 'validado'),
      ('${id(12)}', '${PLAN}', '2', 'PRUEBA · hallazgo de B', ${d.DEP.B}, 'cinco_porques', 'Falta de lista de chequeo', 'validado');
    insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin, cantidad, avance) values
      ('${ACC_A}', '${PLAN}', '${id(11)}', ${d.DEP.A}, 'PRUEBA · acción de A', '2026-01-01', '2026-12-31', 100, 0),
      ('${ACC_B}', '${PLAN}', '${id(12)}', ${d.DEP.B}, 'PRUEBA · acción de B', '2026-01-01', '2026-12-31', 100, 0);
    insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, soporte_path, soporte_hash, estado) values
      ('${ACC_B}', '${PLAN}', ${d.DEP.B}, '2026-06-30', 10, 'PRUEBA · avance de B con soporte', '${P.avB}', '${'d'.repeat(64)}', 'validado');
    insert into storage.objects (bucket_id, name, owner) values
      ('soportes', '${P.reqB}', '${U.enlB[0]}'), ('soportes', '${P.avB}', '${U.secB[0]}');
    select set_config('pm.interno', '', false), set_config('req.interno', '', false);
  `);
  return d;
}

/* ---- Pasos: lista de [quien, sql, parámetros]; 'sql' = sin usuario. Todo en UNA transacción que se deshace. ---- */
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

/* ---- Atajos de los pasos ---- */
const SUBIR = (quien, ruta) => [quien, `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, auth.uid())`, [ruta]];
const SUBIR_COMO = (uid, ruta) => ['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, $2)`, [ruta, uid]];
const CERRAR = (quien, req, ruta, orfeo = '20261000047999') => [
  quien,
  `select (public.cerrar_requerimiento($1, $2, '2026-10-06', $3, $4)).estado as estado`,
  [req, orfeo, ruta, ruta === null ? null : HASH]
];
const REPORTAR = (quien, acc, ruta, orfeo = '') => [
  quien,
  `select public.pm_reportar_avance($1, public.hoy_colombia(), 10, 'Avance de prueba del script 47', $2, $3, $4) is not null as ok`,
  [acc, orfeo, ruta, ruta ? HASH : null]
];
const VE = (quien, ruta) => [quien, `select count(*)::int as n from storage.objects where bucket_id = 'soportes' and name = $1`, [ruta]];

/* ---- Expectativas por modo ---- */
const E = (antes, con47) => ({ antes, con47 });
let modoBase = 'antes',
  modoEsperado = 'antes';
const LISTAR = !!process.env.CE_LISTAR_FALLAS;
const FALLAS = [];
// Resultado de un paso: 'ok' si no dio error (y, si devolvió estado, que sea «cerrado» u ok=true), o el mensaje de error
const res = r => (r.error ? r.error : r.filas[0] && 'estado' in r.filas[0] ? r.filas[0].estado : r.filas[0] && 'ok' in r.filas[0] ? (r.filas[0].ok ? 'ok' : 'NO') : r.filas[0] && 'n' in r.filas[0] ? r.filas[0].n : 'ok');
function chk(nombre, real, esp) {
  const e = esp && typeof esp === 'object' && !Array.isArray(esp) && 'antes' in esp ? esp[modoEsperado] : esp;
  let pasa;
  try {
    assert.deepStrictEqual(real, e);
    pasa = true;
  } catch {
    pasa = false;
  }
  if (LISTAR && !pasa) {
    FALLAS.push(`[${modoBase} leída como ${modoEsperado}] ${nombre}`);
    return;
  }
  assert.ok(
    pasa,
    `[${modoBase}${modoBase === modoEsperado ? '' : ' leída como ' + modoEsperado}] ${nombre}: se esperaba ${JSON.stringify(e)} y se obtuvo ${JSON.stringify(real)}`
  );
  n++;
}

async function bateria(d) {
  let r;

  // ---------------- 1. El ataque del validador (VALIDACION_SCRIPT_46.md §5, E4 a E6) ----------------
  r = await flujo(d, [VE('enlA', P.reqB), CERRAR('enlA', id(901), P.reqB), VE('enlA', P.reqB), VE('secA', P.reqB)]);
  chk('E4 el enlace de A no ve el PDF de B antes del ataque (46)', res(r[0]), 0);
  chk('E5 el enlace de A cierra SU requerimiento con la ruta del PDF de B', res(r[1]), E('cerrado', MSG));
  chk('E6 tras el ataque el enlace de A lee el PDF de B', res(r[2]), E(1, 0));
  chk('E6 y también su secretario (el registro es de A)', res(r[3]), E(1, 0));

  // ---------------- 2. El mismo ataque por los avances ----------------
  r = await flujo(d, [REPORTAR('secA', ACC_A, P.avB, '2026110000004701'), VE('secA', P.avB)]);
  chk('avance de A con radicado ORFEO y la ruta del PDF de B (antes no se revisaba la ruta)', res(r[0]), E('ok', MSG));
  chk('tras ese avance el secretario de A lee el PDF de B', res(r[1]), E(1, 0));
  r = await flujo(d, [REPORTAR('secA', ACC_A, P.avB), VE('secA', P.avB)]);
  chk('avance de A sin radicado con la ruta del PDF de B (mismo plan, acción de B)', res(r[0]), E('ok', MSG));
  chk('tras ese avance el secretario de A lee el PDF de B (sin radicado)', res(r[1]), E(1, 0));
  r = await flujo(d, [REPORTAR('secA', ACC_A, P.reqB, '2026110000004702')]);
  chk('avance con radicado colgando el PDF de un requerimiento de B', res(r[0]), E('ok', MSG));

  // ---------------- 3. Rutas que no subió quien registra ----------------
  const deB = '2026/2026EE00004701_1765000000010.pdf'; // formato correcto para el 901 de A, pero lo subió el enlace de B
  r = await flujo(d, [SUBIR('enlB', deB), CERRAR('enlA', id(901), deB)]);
  chk('(control) el enlace de B sube un PDF', res(r[0]), 'ok');
  chk('ruta ajena sin registrar (la subió otra cuenta, aunque el formato sirva)', res(r[1]), E('cerrado', MSG));
  const delCompa = '2026/2026EE00004701_1765000000011.pdf'; // lo subió el secretario de A, cierra su enlace
  r = await flujo(d, [SUBIR('secA', delCompa), CERRAR('enlA', id(901), delCompa)]);
  chk('ruta que subió un compañero de la misma dependencia (otra cuenta)', res(r[1]), E('cerrado', MSG));
  const sinDueno = '2026/2026EE00004701_1765000000012.pdf';
  r = await flujo(d, [['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, null)`, [sinDueno]], CERRAR('enlA', id(901), sinDueno)]);
  chk('ruta de un objeto sin dueño (subida vieja)', res(r[1]), E('cerrado', MSG));
  const otroDeposito = '2026/2026EE00004701_1765000000013.pdf';
  r = await flujo(d, [SUBIR_COMO(U.enlA[0], otroDeposito).map((x, i) => (i === 1 ? x.replace("'soportes'", "'plantillas'") : x)), CERRAR('enlA', id(901), otroDeposito)]);
  chk('(control) objeto del enlace de A en OTRO depósito', res(r[0]), 'ok');
  chk('ruta que existe pero en otro depósito', res(r[1]), E('cerrado', MSG));
  // Lo mismo por los avances (validación del 47: sin estos casos, quitar «owner = auth.uid()» de pm_reportar_avance no
  // hacía fallar la prueba): formato correcto para la acción de A y sin registrar, pero lo subió otra cuenta o no tiene dueño
  const avDelCompa = `pm/${PLAN}/${ACC_A}_1765000000024.pdf`; // lo subió el enlace de A; reporta su secretario
  r = await flujo(d, [SUBIR('enlA', avDelCompa), REPORTAR('secA', ACC_A, avDelCompa)]);
  chk('(control) el enlace de A sube un PDF para la acción de A', res(r[0]), 'ok');
  chk('avance con un PDF que subió un compañero de la misma dependencia (otra cuenta)', res(r[1]), E('ok', MSG));
  const avDeB = `pm/${PLAN}/${ACC_A}_1765000000025.pdf`; // objeto de la cuenta del secretario de B (sin pasar por la política)
  r = await flujo(d, [SUBIR_COMO(U.secB[0], avDeB), REPORTAR('secA', ACC_A, avDeB, '2026110000004707')]);
  chk('avance con radicado y un PDF de otra dependencia (formato correcto, sin registrar)', res(r[1]), E('ok', MSG));
  const avSinDueno = `pm/${PLAN}/${ACC_A}_1765000000026.pdf`;
  r = await flujo(d, [['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', $1, null)`, [avSinDueno]], REPORTAR('secA', ACC_A, avSinDueno)]);
  chk('avance con un objeto sin dueño (subida vieja)', res(r[1]), E('ok', MSG));

  // Con el índice único de Storage, el enlace de A no puede crear «su» objeto con la ruta del PDF de B
  r = await flujo(d, [SUBIR_COMO(U.enlA[0], P.reqB), CERRAR('enlA', id(901), P.reqB)]);
  chk('crear una copia propia de la ruta ajena choca con el índice único', /duplicate key|llave duplicada/.test(res(r[0])), true);
  chk('y la ruta ajena sigue sin servir', res(r[1]), E('cerrado', MSG));

  // ---------------- 4. Ruta inexistente ----------------
  r = await flujo(d, [CERRAR('enlA', id(901), '2026/2026EE00004701_1765000000014.pdf'), REPORTAR('secA', ACC_A, `pm/${PLAN}/${ACC_A}_1765000000015.pdf`)]);
  chk('cerrar con una ruta que no existe en el depósito', res(r[0]), E('cerrado', MSG));
  chk('avance con una ruta que no existe en el depósito', res(r[1]), E('ok', MSG));

  // ---------------- 5. Reutilizar una ruta ya registrada ----------------
  const propia = '2026/2026EE00004701_1765000000016.pdf';
  r = await flujo(d, [SUBIR('enlA', propia), CERRAR('enlA', id(901), propia), CERRAR('enlA', id(903), propia, '20261000047998')]);
  chk('(camino de la app) el enlace sube su PDF y cierra', res(r[1]), 'cerrado');
  chk('el mismo PDF propio para cerrar OTRO requerimiento', res(r[2]), E('cerrado', MSG));
  const avPropio = `pm/${PLAN}/${ACC_A}_1765000000017.pdf`;
  r = await flujo(d, [
    SUBIR('secA', avPropio),
    REPORTAR('secA', ACC_A, avPropio),
    ['ci', `select public.pm_revisar_avance((select id from public.pm_avances where accion_id = $1 and estado = 'reportado'), 'devuelto', 'Falta el soporte firmado')`, [ACC_A]],
    REPORTAR('secA', ACC_A, avPropio)
  ]);
  chk('(camino de la app) el secretario sube su PDF y reporta el avance', res(r[1]), 'ok');
  chk('(control) Control Interno devuelve el avance', r[2].error ?? 'ok', 'ok');
  chk('reportar de nuevo con el MISMO PDF ya registrado en el avance devuelto', res(r[3]), E('ok', MSG));
  const cruzada = `pm/${PLAN}/${ACC_A}_1765000000018.pdf`;
  // (sin usuario, como el SQL Editor: la guarda req_cierre_guard deja pasar, 39:506)
  r = await flujo(d, [SUBIR('secA', cruzada), ['sql', `update public.requerimientos set soporte_path = $1 where id = '${id(902)}'`, [cruzada]], REPORTAR('secA', ACC_A, cruzada)]);
  chk('(control) el SQL Editor anota ese PDF en un requerimiento', r[1].error ?? 'ok', 'ok');
  chk('un PDF propio que ya es soporte de un requerimiento no se usa para un avance', res(r[2]), E('ok', MSG));
  // Al revés (validación del 47: sin este caso, quitar la revisión de pm_avances en cerrar_requerimiento no hacía fallar
  // la prueba). Solo pasa con datos viejos o anotados a mano: la app nunca guarda en un avance una ruta <vigencia>/…
  const cruzada2 = '2026/2026EE00004703_1765000000027.pdf';
  r = await flujo(d, [
    SUBIR('enlA', cruzada2),
    ['sql', `update public.pm_avances set soporte_path = $1 where accion_id = '${ACC_B}'`, [cruzada2]],
    CERRAR('enlA', id(903), cruzada2, '20261000047997')
  ]);
  chk('(control) el SQL Editor anota ese PDF en un avance', r[1].error ?? 'ok', 'ok');
  chk('un PDF propio que ya es soporte de un avance no se usa para cerrar un requerimiento', res(r[2]), E('cerrado', MSG));

  // ---------------- 6. Formato de la ruta ----------------
  r = await flujo(d, [SUBIR('enlA', '2026/mio.pdf'), CERRAR('enlA', id(901), '2026/mio.pdf')]);
  chk('PDF propio sin «_<hora>» en el nombre', res(r[1]), E('cerrado', MSG));
  r = await flujo(d, [SUBIR('enlA', '2026/sub/2026EE00004701_1.pdf'), CERRAR('enlA', id(901), '2026/sub/2026EE00004701_1.pdf')]);
  chk('PDF propio dentro de una subcarpeta', res(r[1]), E('cerrado', MSG));
  r = await flujo(d, [SUBIR('enlA', '2026/2026EE00004701_1.PDF.exe'), CERRAR('enlA', id(901), '2026/2026EE00004701_1.PDF.exe')]);
  chk('archivo propio que no termina en .pdf', res(r[1]), E('cerrado', MSG));
  r = await flujo(d, [SUBIR('enlA', '2025/2026EE00004701_1.pdf'), CERRAR('enlA', id(901), '2025/2026EE00004701_1.pdf')]);
  chk('PDF propio de otra vigencia: el mensaje de siempre (39)', res(r[1]), 'Adjunta el soporte en PDF');
  const otraAccion = `pm/${PLAN}/${ACC_B}_1765000000019.pdf`;
  r = await flujo(d, [SUBIR('secA', otraAccion), REPORTAR('secA', ACC_A, otraAccion)]);
  chk('PDF propio subido con el nombre de OTRA acción del mismo plan', res(r[1]), E('ok', MSG));
  r = await flujo(d, [SUBIR('secA', `pm/${PLAN}/${ACC_A}_x.pdf`), REPORTAR('secA', ACC_A, `pm/${PLAN}/${ACC_A}_x.pdf`, '2026110000004703')]);
  chk('PDF propio de avance sin la hora en milisegundos (con radicado)', res(r[1]), E('ok', MSG));

  // ---------------- 7. Caminos legítimos de la app ----------------
  const conSimbolos = '2026/Rad_47_Nandu_1765000000020.pdf'; // rutaSoporte limpia «Rad 47/Ñandú» (requerimientos.ts:208-215)
  r = await flujo(d, [SUBIR('enlB', conSimbolos), CERRAR('enlB', id(904), conSimbolos), VE('secB', conSimbolos), VE('secA', conSimbolos)]);
  chk('el enlace de B cierra con su PDF (radicado con espacios, barra y tildes, limpio)', res(r[1]), 'cerrado');
  chk('cerrado: el secretario de B lo ve (46)', res(r[2]), 1);
  chk('cerrado: el secretario de A no lo ve (46)', res(r[3]), 0);
  const delAdmin = '2026/Rad_47_Nandu_1765000000021.pdf';
  r = await flujo(d, [SUBIR('admin', delAdmin), CERRAR('admin', id(904), delAdmin)]);
  chk('el Super administrador sube el PDF y cierra un requerimiento de otra dependencia', res(r[1]), 'cerrado');
  const deEnlB = '2026/Rad_47_Nandu_1765000000022.pdf';
  r = await flujo(d, [SUBIR('enlB', deEnlB), CERRAR('admin', id(904), deEnlB)]);
  chk('el Super administrador no registra un PDF que subió otra cuenta', res(r[1]), E('cerrado', MSG));
  const avConRadicado = `pm/${PLAN}/${ACC_A}_1765000000023.pdf`;
  r = await flujo(d, [SUBIR('enlA', avConRadicado), REPORTAR('enlA', ACC_A, avConRadicado, '2026110000004704'), VE('secA', avConRadicado)]);
  chk('el enlace de A reporta con su PDF y con radicado ORFEO', res(r[1]), 'ok');
  chk('reportado: su secretario lo ve (46)', res(r[2]), 1);

  // ---------------- 8. Sin ruta (p_path nulo): todo como antes ----------------
  r = await flujo(d, [
    CERRAR('enlA', id(901), null),
    REPORTAR('secA', ACC_A, null, '2026110000004705'),
    ['secA', `select public.pm_reportar_avance($1, public.hoy_colombia(), 10, 'Avance de prueba del script 47', '2026110000004706', '', null) is not null as ok`, [ACC_A]],
    REPORTAR('secA', ACC_A, null),
    CERRAR('secB', id(901), P.reqB),
    CERRAR('ci', id(901), null)
  ]);
  chk('cerrar sin PDF: el mensaje de siempre', res(r[0]), 'Adjunta el soporte en PDF');
  chk('avance con radicado y sin PDF: entra como antes', res(r[1]), 'ok');
  // r[2] va en la misma transacción que r[1]: ya hay uno pendiente
  chk('avance con radicado y ruta vacía: el mensaje de siempre (uno pendiente)', res(r[2]), 'Esta acción ya tiene un avance pendiente de validar');
  chk('avance sin radicado ni PDF: el mensaje de siempre', res(r[3]), 'Esta acción ya tiene un avance pendiente de validar');
  chk('otra dependencia: el mensaje de siempre (antes que el del PDF)', res(r[4]), 'Este requerimiento pertenece a otra dependencia');
  chk('rol sin permiso: el mensaje de siempre', res(r[5]), 'Tu rol no puede registrar respuestas ORFEO');
  r = await flujo(d, [
    ['secA', `select public.pm_reportar_avance($1, public.hoy_colombia(), 10, 'Avance de prueba del script 47', '2026110000004706', '', null) is not null as ok`, [ACC_A]]
  ]);
  chk('avance con radicado y ruta vacía (sin otro pendiente): entra como antes', res(r[0]), 'ok');
  r = await flujo(d, [REPORTAR('secA', ACC_A, null)]);
  chk('avance sin radicado ni PDF: el mensaje de siempre (39)', res(r[0]), 'Adjunta el PDF del soporte o indica el radicado ORFEO');
}

/* ---- Estado de las funciones según la lectura previa ---- */
async function estadoLectura(d) {
  const lp = await d.exec(LECTURA_47);
  return {
    estados: lp[1].rows.map(f => f.estado),
    bypass: lp[1].rows.every(f => f.dueno_bypassrls === true),
    owner: lp[2].rows.length,
    lee: lp[1].rows.every(f => f.dueno_lee_objects === true),
    unico: lp[6].rows[0].unico_bucket_nombre,
    fueraDeFormato: [lp[4].rows[0].req_fuera_de_formato, lp[4].rows[0].av_fuera_de_formato, lp[4].rows[0].hay_rutas_repetidas]
  };
}

// =====================================================================================================================
// 1. Batería en las dos bases (y, con CE_PROBAR_COMO, leída con las expectativas de la otra)
// =====================================================================================================================
const probarComo = process.env.CE_PROBAR_COMO;
if (probarComo && !['antes', 'con47'].includes(probarComo)) throw new Error('CE_PROBAR_COMO debe ser antes o con47');
for (const modo of ['antes', 'con47']) {
  const d = await nuevaBase(modo);
  modoBase = modo;
  modoEsperado = probarComo || modo;
  await bateria(d);
  const lp = await estadoLectura(d);
  const est = modo === 'antes' ? 'antes del 47' : 'dejada por el 47';
  eq(lp, { estados: [est, est], bypass: true, owner: 1, lee: true, unico: true, fueraDeFormato: [0, 0, false] }, 'lectura previa ' + modo);

  if (modo === 'antes') {
    // 2. Aplicar el 47 sobre la base de hoy: verificación en true y la batería ya da lo de con47
    const v = await ejecutarYVerificar(d, SCRIPT_47);
    eq(Object.values(v).every(x => x === true), true, 'el 47 sobre la base de hoy: verificación toda en true ' + JSON.stringify(v));
    modoEsperado = probarComo || 'con47';
    modoBase = 'antes+47';
    await bateria(d);
    // 3. Repetirlo: idempotente
    const v2 = await ejecutarYVerificar(d, SCRIPT_47);
    eq(Object.values(v2).every(x => x === true), true, 'repetir el 47: verificación en true');
    // 4. Reversa: vuelve el riesgo (versiones del 39 y del 40) y luego se aplica de nuevo
    const rv = await ejecutarYVerificar(d, DESHACER_47);
    eq(Object.values(rv).every(x => x === true), true, 'deshacer_47: vuelven las versiones del 39 y del 40 ' + JSON.stringify(rv));
    eq((await estadoLectura(d)).estados, ['antes del 47', 'antes del 47'], 'tras la reversa, la lectura previa dice «antes del 47»');
    modoEsperado = probarComo || 'antes';
    modoBase = 'antes+47+reversa';
    await bateria(d);
    const rv2 = await ejecutarYVerificar(d, DESHACER_47);
    eq(Object.values(rv2).every(x => x === true), true, 'deshacer_47 se puede repetir');
    const v3 = await ejecutarYVerificar(d, SCRIPT_47);
    eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 47 tras la reversa');
    // 5. Protección: si alguien cambió una de las funciones, el 47 y la reversa se detienen sin cambiar nada
    await d.exec(`create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $f$ begin return null; end $f$`);
    const huellaCerrar = async () =>
      (await d.query(`select md5(prosrc) as h from pg_proc where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure`)).rows[0].h;
    const hAntes = await huellaCerrar();
    for (const [nombre, sql, patron] of [
      ['el 47', SCRIPT_47, /pm_reportar_avance no coincide con ninguna versión esperada/],
      ['la reversa', DESHACER_47, /pm_reportar_avance no es la del script 47 ni la de esta reversa/]
    ]) {
      let msg = '';
      try {
        await d.exec(sql);
      } catch (e) {
        msg = e.message;
      }
      await d.exec('rollback').catch(() => {});
      eq(patron.test(msg), true, `${nombre} se detiene con una versión desconocida: ${msg}`);
      eq(await huellaCerrar(), hAntes, `${nombre}: cerrar_requerimiento quedó como estaba (no se cambió nada)`);
    }
    eq((await estadoLectura(d)).estados, ['dejada por el 47', 'DESCONOCIDA'], 'la lectura previa marca «DESCONOCIDA»');
    // sin security definer también se detiene. Validación del 47: antes se probaba sobre la función desconocida (la detenía
    // la huella, no esta revisión); ahora se devuelve la versión del 47 (misma huella) y solo se le quita security definer.
    const i47 = SCRIPT_47.indexOf('create or replace function public.pm_reportar_avance(');
    await d.exec(SCRIPT_47.slice(i47, SCRIPT_47.indexOf('end $$;', i47) + 'end $$;'.length));
    eq((await estadoLectura(d)).estados, ['dejada por el 47', 'dejada por el 47'], 'pm_reportar_avance devuelta a la versión del 47');
    await d.exec(`alter function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) security invoker`);
    let msg = '';
    try {
      await d.exec(SCRIPT_47);
    } catch (e) {
      msg = e.message;
    }
    await d.exec('rollback').catch(() => {});
    eq(/pm_reportar_avance no es security definer con search_path=public/.test(msg), true, 'el 47 se detiene sin security definer: ' + msg);
    eq(
      (await d.query(`select prosecdef from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure`)).rows[0].prosecdef,
      false,
      'sin security definer: el 47 no la cambió'
    );
  }
  await d.close();
}

if (LISTAR) {
  console.log(FALLAS.length ? `FALLAS (${FALLAS.length}):\n  ` + FALLAS.join('\n  ') : 'Sin fallas');
  process.exit(FALLAS.length ? 1 : 0);
}
console.log(`OK script 47 (PDF del soporte propio): ${n} verificaciones en PostgreSQL (PGlite)`);
