/* Script 71 en un PostgreSQL real (PGlite), sin Supabase y con datos INVENTADOS: «Conectar con ORFEO».
   · El Super administrador (activo y con su código) y Control Interno dejan una SOLICITUD de revisión; no se duplica
     mientras haya una pendiente o en curso; secretario, enlace, alcalde, admin sin código, inactivo y sin sesión, no.
   · La tabla la leen solo el Super administrador y Control Interno; nadie la escribe directo por la API.
   · El asistente la toma y la termina SOLO sin usuario (SQL Editor o conector, como postgres, o service_role).
   · Control Interno también puede «Cerrar con ORFEO» (70), con motivo; secretario, enlace y alcalde, no.
   · Lectura previa, repetición, protección (sin el 70 o con otra versión), reversa y vuelta al 70.
   Se corre sobre la base como producción (sin el 24) y sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 71: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 71 (Conectar con ORFEO)');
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
const TEXTO_71 = leerScript('71_conectar_con_orfeo.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_71;
const TEXTO_70 = leerScript('70_cerrar_con_radicado_orfeo.sql');
const LECTURA = leerConsulta('lectura_previa_71.sql');
const DESHACER = leerConsulta('deshacer_71.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_71, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const U = {
  admin: [id(7111), 'admin', null, 'aal2'],
  adminSinCodigo: [id(7112), 'admin', null, 'aal1'],
  ci: [id(7113), 'control_interno', null, 'aal2'],
  alcalde: [id(7114), 'alcalde', null, 'aal2'],
  secA: [id(7115), 'secretario', 'A', 'aal1'],
  enlA: [id(7116), 'enlace', 'A', 'aal1'],
  adminInactivo: [id(7117), 'admin', null, 'aal2']
};
const correo = q => `${U[q][1]}.${U[q][0].slice(-4)}@ficticio.test`;
// ORFEO de entrada y de respuesta INVENTADOS (18 dígitos; ninguno es real)
const ENT = k => `90000000000071${String(k).padStart(4, '0')}`;
const SAL = k => `91000000000071${String(k).padStart(4, '0')}`;
const MOTIVO = 'Respuestas consultadas en ORFEO por Control Interno';
const VIG = 2024;

async function base({ completa = false, sin = [] } = {}) {
  const d = await abrirPglite('script 71');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin([...(completa ? [] : ['24']), '71', ...sin]));
  const [A] = (await d.query('select id, nombre from public.dependencias order by id limit 1')).rows;
  const [E1] = (await d.query('select id, nombre from public.entes order by id limit 1')).rows;
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [
      uid,
      rol,
      dep ? A.id : null
    ]);
  }
  await d.query('update public.profiles set activo = false where id = $1', [U.adminInactivo[0]]);
  // Excel ficticio (sin usuario, como el SQL Editor): 4 abiertos de la dependencia A
  const fila = k => ({
    vigencia: VIG, hoja_excel: 'CONTROL', radicacion_ente: `OF-71-${k}`, ente: E1.nombre, orfeo_entrada: ENT(k),
    fecha_recibo: '2024-03-01', organismo: A.nombre, tipo_organismo: 'Secretaría', asunto: `PRUEBA 71 · caso ${k}`,
    termino_dias_habiles: 15, fecha_maxima: '2024-03-22', orfeo_respuesta: null, fecha_respuesta: null,
    respondio: 'No', tardia: 'No aplica', oportunidad: 'Sin respuesta (vencida)', retraso_dias_habiles: null,
    dias_habiles_responder: null, estado_excel: null, observaciones: null, fila_excel: k
  });
  if (!sin.includes('70'))
    await d.query('select public.cargar_historico($1::jsonb)', [
      JSON.stringify({ vigencias: [VIG], archivos: ['control_ficticio_71.xlsx'], corte: '2024-12-31', filas: [1, 2, 3, 4].map(fila) })
    ]);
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
        if (quien === 'sql' || quien === 'anonimo' || quien === 'apiSinUsuario' || quien === 'servicio') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
          if (quien === 'anonimo') await d.exec('set local role anon');
          if (quien === 'apiSinUsuario') await d.exec('set local role authenticated');
          if (quien === 'servicio') await d.exec('set local role service_role');
        } else if (quien === 'postgresConUsuario') {
          // Segunda barrera: aunque alguien con permiso de ejecutar (postgres) llegue con un usuario de sesión
          await d.exec('reset role');
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.admin[0]]);
        } else {
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quien][0]]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: U[quien][3] })]);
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
const LEER = sql => ['sql', sql];
const SOLICITAR = q => [q, 'select public.solicitar_revision_orfeo() as v'];
const TOMAR = q => [q, 'select public.tomar_solicitud_orfeo() as v'];
const TERMINAR = (q, revisados, cerrados, nota, estado = 'terminada') => [
  q,
  'select public.terminar_solicitud_orfeo((select max(id) from public.orfeo_solicitudes), $1, $2, $3, $4) as v',
  [revisados, cerrados, nota, estado]
];
const CONTAR = q => [q, 'select count(*)::int as v from public.orfeo_solicitudes'];
const REVISAR = (q, lineas) => [q, `select public.revisar_cierre_orfeo($1::jsonb) as v`, [JSON.stringify(lineas)]];
const CERRAR = (q, lineas, motivo = MOTIVO) => [q, `select public.cerrar_con_orfeo($1::jsonb, $2) as v`, [JSON.stringify(lineas), motivo]];
const booleanos = v => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));
const ROTOS = LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                     where x.ant is not null and x.prev_hash <> x.ant)::int as v`);

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin el 24)';
  const d = await base({ completa });
  const F = pasos => flujo(d, pasos);

  // 1. Lectura previa, script y repetición
  const l0 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l0.estado, l0.funciones_70, l0.cierre_orfeo_huella, l0.tabla_solicitudes, Number(l0.solicitudes), Number(l0.activas),
    l0.guarda_del_70, l0.copia, Number(l0.abiertos), Number(l0.eslabones_rotos)],
  ['antes del 71', true, 'la del 70', false, 0, 0, true, 'la del 66', 4, 0], `${nombre}: lectura previa antes`);
  contiene(await d.query(`select public.respaldo_lote('orfeo_solicitudes', 'id', 0, 10)`).then(() => '', e => e.message), 'no hace parte de la copia',
    `${nombre}: antes del 71 la copia no admite orfeo_solicitudes`);
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).length === 9 && Object.values(booleanos(v)).every(x => x === true),
    `${nombre}: las 9 columnas de la verificación en true (${JSON.stringify(v)})`);
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(booleanos(v2), booleanos(v), `${nombre}: repetir el 71 da lo mismo`);
  const l1 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l1.estado, l1.cierre_orfeo_huella, l1.tabla_solicitudes, Number(l1.solicitudes), Number(l1.activas), l1.copia],
    ['con el 71', 'la del 71', true, 0, 0, 'la del 71'], `${nombre}: lectura previa después`);
  eq((await d.query(`select public.respaldo_lote('orfeo_solicitudes', 'id', 0, 10) as v`)).rows[0].v, '[]',
    `${nombre}: después del 71 la copia lee orfeo_solicitudes (vacía)`);
  eq((await d.query(`select public.respaldo_lote('req_avisos', 'id', 0, 10) is not null as v`)).rows[0].v, true,
    `${nombre}: la copia sigue leyendo req_avisos (lo del 66 no se perdió)`);
  eq([l1.requerimientos, l1.abiertos, l1.cerrados, l1.cerrados_con_orfeo, l1.auditoria, l1.eslabones_rotos].map(Number),
    [l0.requerimientos, l0.abiertos, l0.cerrados, l0.cerrados_con_orfeo, l0.auditoria, l0.eslabones_rotos].map(Number),
    `${nombre}: el 71 no cambia datos`);
  const v54 = (await d.exec(leerScript('54_permisos_minimos.sql'))).at(-1).rows[0];
  ok(Object.values(booleanos(v54)).every(x => x === true), `${nombre}: el 54 repetido después del 71 sigue en true`);

  // 2. Pedir la revisión: quién puede, sin duplicar
  let r = await F([
    SOLICITAR('admin'), // 0 nueva
    SOLICITAR('ci'), // 1 la misma (ya hay una pendiente)
    ...['secA', 'enlA', 'alcalde', 'adminSinCodigo', 'adminInactivo'].map(SOLICITAR), // 2-6
    SOLICITAR('anonimo'), // 7
    SOLICITAR('apiSinUsuario'), // 8
    ...['admin', 'ci', 'secA', 'enlA', 'alcalde', 'adminSinCodigo'].map(CONTAR), // 9-14
    CONTAR('anonimo'), // 15
    ['admin', `insert into public.orfeo_solicitudes (rol) values ('admin') returning 1 as v`], // 16
    ['ci', `update public.orfeo_solicitudes set estado = 'terminada' returning 1 as v`], // 17
    ['admin', `delete from public.orfeo_solicitudes returning 1 as v`], // 18
    LEER(`select concat_ws('|', count(*), max(estado), max(rol), max(pedido_por_email)) as v from public.orfeo_solicitudes`), // 19
    LEER(`select count(*)::int as v from public.audit_log where tabla = 'orfeo_solicitudes' and accion = 'INSERT'
            and usuario = '${U.admin[0]}'`), // 20
    LEER(`insert into public.orfeo_solicitudes (rol) values ('control_interno') returning 1 as v`) // 21 otra activa: no
  ]);
  const s0 = res(r[0]);
  eq([s0?.nueva, s0?.estado, s0?.rol, s0?.pedido_por, s0?.pedido_por_email, s0?.revisados],
    [true, 'pendiente', 'admin', U.admin[0], correo('admin'), null], `${nombre}: el Super administrador con su código pide la revisión`);
  eq([res(r[1])?.nueva, res(r[1])?.id, res(r[1])?.rol], [false, s0?.id, 'admin'],
    `${nombre}: Control Interno recibe la que ya está en cola (no se duplica)`);
  for (let i = 2; i <= 6; i++)
    contiene(res(r[i]), 'Solo el Super administrador (con su código de verificación) y Control Interno piden',
      `${nombre}: rol sin permiso no pide la revisión (${i})`);
  contiene(res(r[7]), 'permission denied', `${nombre}: sin sesión (anon) no pide la revisión`);
  contiene(res(r[8]), 'Sin sesión', `${nombre}: la API sin usuario no pide la revisión`);
  eq([9, 10, 11, 12, 13, 14].map(i => res(r[i])), [1, 1, 0, 0, 0, 0],
    `${nombre}: la leen el Super administrador y Control Interno; secretario, enlace, alcalde y admin sin código, no`);
  contiene(res(r[15]), 'permission denied', `${nombre}: anon no lee las solicitudes`);
  for (const i of [16, 17, 18]) contiene(res(r[i]), 'permission denied', `${nombre}: nadie escribe directo la tabla (${i})`);
  eq(res(r[19]), `1|pendiente|admin|${correo('admin')}`, `${nombre}: queda UNA solicitud pendiente`);
  eq(res(r[20]), 1, `${nombre}: la auditoría guarda la solicitud con quién la pidió`);
  contiene(res(r[21]), 'orfeo_solicitudes_una_activa', `${nombre}: ni desde el SQL Editor hay dos activas a la vez`);

  // 3. El asistente toma y termina (solo sin usuario)
  r = await F([
    SOLICITAR('ci'), // 0 nueva, de Control Interno
    TOMAR('admin'), // 1
    TOMAR('postgresConUsuario'), // 2
    TOMAR('anonimo'), // 3
    TOMAR('sql'), // 4 en curso
    TOMAR('servicio'), // 5 la misma, para retomar
    SOLICITAR('admin'), // 6 la que está en curso (no otra)
    TERMINAR('ci', 5, 2, 'Desde la app'), // 7
    TERMINAR('postgresConUsuario', 5, 2, 'Con un usuario de sesión'), // 8
    TERMINAR('sql', 5, 2, null, 'fallida'), // 9 fallida sin nota
    TERMINAR('sql', null, null, 'Sin cifras'), // 10
    TERMINAR('sql', 2, 5, 'Más cerrados que revisados'), // 11
    TERMINAR('sql', 5, 2, 'Ninguna', 'cancelada'), // 12
    TERMINAR('sql', 5, 2, '  Revisados en ORFEO 5; 2 con radicado de respuesta  '), // 13 terminada
    TERMINAR('servicio', 5, 2, 'Otra vez'), // 14 ya terminada
    TOMAR('sql'), // 15 no hay nada en cola
    SOLICITAR('admin'), // 16 nueva otra vez
    TERMINAR('servicio', null, null, 'La sesión de ORFEO estaba cerrada en el equipo', 'fallida'), // 17 fallida con nota
    ['ci', `select concat_ws('|', count(*), count(*) filter (where estado = 'terminada'), count(*) filter (where estado = 'fallida'))
              as v from public.orfeo_solicitudes`], // 18
    LEER(`select count(*)::int as v from public.audit_log where tabla = 'orfeo_solicitudes'`), // 19
    ROTOS // 20
  ]);
  eq([res(r[0])?.nueva, res(r[0])?.rol, res(r[0])?.pedido_por_email], [true, 'control_interno', correo('ci')],
    `${nombre}: Control Interno pide la revisión`);
  contiene(res(r[1]), 'permission denied', `${nombre}: la app (authenticated) no puede ejecutar tomar`);
  contiene(res(r[2]), 'solo el asistente', `${nombre}: con un usuario de sesión tampoco se toma (segunda barrera)`);
  contiene(res(r[3]), 'permission denied', `${nombre}: anon no toma la solicitud`);
  eq([res(r[4])?.estado, res(r[4])?.id, res(r[4])?.iniciada_at !== null], ['en_curso', res(r[0])?.id, true],
    `${nombre}: sin usuario se toma y pasa a «en_curso»`);
  eq([res(r[5])?.estado, res(r[5])?.id], ['en_curso', res(r[0])?.id], `${nombre}: service_role retoma la que está en curso`);
  eq([res(r[6])?.nueva, res(r[6])?.estado], [false, 'en_curso'], `${nombre}: mientras se revisa no se pide otra`);
  contiene(res(r[7]), 'permission denied', `${nombre}: la app (authenticated) no puede ejecutar terminar`);
  contiene(res(r[8]), 'solo el asistente', `${nombre}: con un usuario de sesión tampoco se termina (segunda barrera)`);
  contiene(res(r[9]), 'escriba en la nota por qué', `${nombre}: «fallida» exige nota`);
  contiene(res(r[10]), 'cuántos requerimientos se revisaron', `${nombre}: «terminada» exige las cifras`);
  contiene(res(r[11]), 'no son válidas', `${nombre}: no se cierran más de los revisados`);
  contiene(res(r[12]), '«terminada» o «fallida»', `${nombre}: solo dos estados finales`);
  eq([res(r[13])?.estado, res(r[13])?.revisados, res(r[13])?.cerrados, res(r[13])?.nota, res(r[13])?.terminada_at !== null],
    ['terminada', 5, 2, 'Revisados en ORFEO 5; 2 con radicado de respuesta', true], `${nombre}: terminada con cifras y nota recortada`);
  contiene(res(r[14]), 'ya está terminada', `${nombre}: no se termina dos veces`);
  eq(res(r[15]), null, `${nombre}: sin nada en cola, tomar no devuelve nada`);
  eq(res(r[16])?.nueva, true, `${nombre}: terminada la anterior, se puede pedir otra`);
  eq([res(r[17])?.estado, res(r[17])?.nota], ['fallida', 'La sesión de ORFEO estaba cerrada en el equipo'],
    `${nombre}: fallida con su nota (sin tomarla antes)`);
  eq(res(r[18]), '2|1|1', `${nombre}: Control Interno ve las dos solicitudes con su resultado`);
  ok(res(r[19]) >= 5, `${nombre}: cada alta y cada cambio de estado quedan en la auditoría (${res(r[19])})`);
  eq(res(r[20]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);

  // 4. Control Interno también «Cerrar con ORFEO» (70), con motivo; los demás no
  const UNA = [{ entrada: ENT(1), salida: SAL(1) }];
  r = await F([
    REVISAR('ci', UNA), // 0
    CERRAR('ci', UNA, '   '), // 1 sin motivo
    CERRAR('ci', UNA), // 2 cierra
    LEER(`select concat_ws('|', estado, orfeo_salida, soporte_path is null, cierre_orfeo_motivo, cierre_orfeo_por, cierre_orfeo_por_email)
            as v from public.requerimientos where split_part(hist_key, '|', 2) = '${ENT(1)}'`), // 3
    ...['secA', 'enlA', 'alcalde', 'adminSinCodigo', 'adminInactivo'].flatMap(q => [REVISAR(q, UNA), CERRAR(q, UNA)]), // 4-13
    CERRAR('anonimo', UNA), // 14
    CERRAR('admin', [{ entrada: ENT(2), salida: SAL(2) }]), // 15 el Super administrador sigue pudiendo
    CERRAR('sql', [{ entrada: ENT(3), salida: SAL(3) }]), // 16 y sin usuario, igual que el 70
    LEER(`select count(*)::int as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE'
            and usuario = '${U.ci[0]}' and cambios ? 'cierre_orfeo_motivo'`), // 17
    ROTOS // 18
  ]);
  eq([res(r[0])?.validas, res(r[0])?.lineas?.[0]?.estado], [1, 'lista'], `${nombre}: Control Interno revisa la lista`);
  contiene(res(r[1]), 'Escriba el motivo del cierre con ORFEO', `${nombre}: Control Interno también necesita el motivo`);
  eq(res(r[2])?.cerrados, 1, `${nombre}: Control Interno cierra con ORFEO`);
  eq(res(r[3]), `cerrado|${SAL(1)}|t|${MOTIVO}|${U.ci[0]}|${correo('ci')}`,
    `${nombre}: queda cerrado sin PDF, con el motivo y quién lo cerró (Control Interno)`);
  for (let i = 4; i <= 13; i++)
    contiene(res(r[i]), 'Solo el Super administrador (con su código de verificación) y Control Interno cierran',
      `${nombre}: rol sin permiso no revisa ni cierra con ORFEO (${i})`);
  contiene(res(r[14]), 'permission denied', `${nombre}: anon no cierra con ORFEO`);
  eq(res(r[15])?.cerrados, 1, `${nombre}: el Super administrador sigue cerrando con ORFEO`);
  eq(res(r[16])?.cerrados, 1, `${nombre}: sin usuario (SQL Editor) sigue cerrando con ORFEO`);
  eq(res(r[17]), 1, `${nombre}: la auditoría guarda el cierre de Control Interno con su motivo`);
  eq(res(r[18]), 0, `${nombre}: la cadena de auditoría sigue íntegra tras cerrar`);

  // 5. Reversa: la app ya no pide; con el 70 otra vez, «Cerrar con ORFEO» vuelve a ser solo del Super administrador
  if (!ANTES) {
    const dv = (await d.exec(DESHACER)).at(-1).rows[0];
    eq(dv.sin_permiso_app, true, `${nombre}: la reversa quita el permiso de pedir`);
    eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'A MEDIAS', `${nombre}: tras la reversa y sin el 70, «A MEDIAS»`);
    await d.exec(TEXTO_70);
    const lr = (await d.exec(LECTURA)).at(-1).rows[0];
    eq([lr.estado, lr.cierre_orfeo_huella], ['revertido (deshacer_71)', 'la del 70'], `${nombre}: reversa y 70: «revertido»`);
    r = await F([SOLICITAR('admin'), CERRAR('ci', [{ entrada: ENT(4), salida: SAL(4) }])]);
    contiene(res(r[0]), 'permission denied', `${nombre}: revertido, la app no pide la revisión`);
    contiene(res(r[1]), 'Solo el Super administrador cierra', `${nombre}: revertido, Control Interno ya no cierra con ORFEO`);
    const v3 = (await d.exec(SCRIPT)).at(-1).rows[0];
    ok(Object.values(booleanos(v3)).every(x => x === true), `${nombre}: el 71 se vuelve a ejecutar después de la reversa`);
    eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'con el 71', `${nombre}: otra vez «con el 71»`);
    // Validación del PR #290: si alguien repite el 70 DESPUÉS del 71 (sin la reversa), la app sigue pudiendo pedir pero
    // Control Interno pierde «Cerrar con ORFEO»: la lectura previa debe decir «A MEDIAS», no «con el 71» (antes, quitar
    // la comparación de huellas de «con el 71» en lectura_previa_71 no rompía ninguna prueba).
    await d.exec(TEXTO_70);
    const lm = (await d.exec(LECTURA)).at(-1).rows[0];
    eq([lm.estado, lm.cierre_orfeo_huella], ['A MEDIAS', 'la del 70'], `${nombre}: el 70 repetido después del 71: «A MEDIAS»`);
    r = await F([CERRAR('ci', [{ entrada: ENT(4), salida: SAL(4) }])]);
    contiene(res(r[0]), 'Solo el Super administrador cierra', `${nombre}: con el 70 repetido, Control Interno ya no cierra`);
    const v4 = (await d.exec(SCRIPT)).at(-1).rows[0];
    ok(Object.values(booleanos(v4)).every(x => x === true), `${nombre}: repetir el 71 después del 70 lo arregla`);
    eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'con el 71', `${nombre}: y vuelve a «con el 71»`);
  }
  await d.close();
}

// 6. Protección: sin el 70 o con otra versión de sus funciones, el 71 no cambia nada
{
  const d = await base({ sin: ['70'] });
  eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'sin el 70', 'sin el 70: la lectura previa lo dice');
  let error = '';
  try {
    await d.exec(SCRIPT);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'Ejecute primero el 70', 'sin el 70: el 71 se detiene');
  eq((await d.query(`select to_regclass('public.orfeo_solicitudes') is null as v`)).rows[0].v, true, 'sin el 70: no creó la tabla');
  await d.close();
}
{
  const d = await base();
  await d.exec(`create or replace function public.cerrar_con_orfeo(p_lineas jsonb, p_motivo text)
                returns jsonb language plpgsql security definer set search_path = '' as $$ begin return '{}'::jsonb; end $$;`);
  eq((await d.exec(LECTURA)).at(-1).rows[0].estado, 'A MEDIAS', 'otra versión del 70: la lectura previa dice «A MEDIAS»');
  let error = '';
  try {
    await d.exec(SCRIPT);
  } catch (e) {
    error = e.message;
    await d.exec('rollback');
  }
  contiene(error, 'no es la del script 70 ni la de este', 'otra versión del 70: el 71 se detiene');
  eq((await d.query(`select to_regclass('public.orfeo_solicitudes') is null as v`)).rows[0].v, true,
    'otra versión del 70: no creó la tabla (una sola transacción)');
  await d.close();
}
console.log(`OK script 71: ${n} verificaciones`);
