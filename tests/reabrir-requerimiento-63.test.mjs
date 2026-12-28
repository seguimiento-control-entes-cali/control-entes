/* Script 63 en un PostgreSQL real (PGlite), sin Supabase y con datos inventados: solo el Super administrador (activo y con
   su código) reabre un requerimiento cerrado por error, con motivo obligatorio; la auditoría encadenada guarda el antes
   (ORFEO, fecha, ruta y huella del PDF), el después y el porqué; el PDF no se borra del depósito. Rol por rol, también por
   llamada directa (sin pasar por la pantalla). Después de reabrir se puede cerrar otra vez con un PDF nuevo; la guarda del
   cierre (39) y la de la corrección (62) siguen rechazando las escrituras directas. También: lectura previa, repetición,
   el 54 repetido después, la reversa, la protección y una base sin el 62.
   Se corre sobre la base como producción (sin el 24; con el 37, ejecutado el 27-dic-2026) y sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 63: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 63 (reabrir un requerimiento con motivo)');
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
const TEXTO_63 = leerScript('63_reabrir_requerimiento.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_63;
const LECTURA = leerConsulta('lectura_previa_63.sql');
const DESHACER = leerConsulta('deshacer_63.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_63, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const RA = id(6301), RC = id(6302), RH = id(6303), RB = id(6304);
const U = {
  admin: [id(6311), 'admin', null, 'aal2'],
  adminSinCodigo: [id(6312), 'admin', null, 'aal1'],
  ci: [id(6313), 'control_interno', null, 'aal2'],
  alcalde: [id(6314), 'alcalde', null, 'aal2'],
  secA: [id(6315), 'secretario', 'A', 'aal1'],
  enlA: [id(6316), 'enlace', 'A', 'aal1'],
  adminInactivo: [id(6317), 'admin', null, 'aal2']
};
const MOTIVO = 'Se cerró con el ORFEO de otro requerimiento por error';
const PDF_VIEJO = '2026/2026EE000005_1.pdf';
const PDF_EXCEL = '2026/OFICIO_No._1_1.pdf';
const PDF_NUEVO = '2026/2026EE000005_2.pdf';
const HASH = c => c.repeat(64);

async function base({ completa = false, sin62 = false } = {}) {
  const d = await abrirPglite('script 63');
  await d.exec(DEFECTO_SUPABASE);
  const sin = completa ? ['63'] : ['24', '63'];
  await d.exec(instaladorSin(sin62 ? [...sin, '62'] : sin));
  const [A, B] = (await d.query('select id from public.dependencias order by id limit 2')).rows.map(x => x.id);
  const [E1] = (await d.query('select id from public.entes order by id limit 1')).rows.map(x => x.id);
  d.DEP = { A, B };
  d.ENTE = E1;
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  await d.query('update public.profiles set activo = false where id = $1', [U.adminInactivo[0]]);
  // PDF en el depósito: los sube el enlace de la dependencia A (owner = su cuenta), como hace la app
  await d.exec(`
    insert into storage.objects (bucket_id, name, owner) values
      ('soportes', '${PDF_VIEJO}', '${U.enlA[0]}'), ('soportes', '${PDF_EXCEL}', '${U.enlA[0]}'),
      ('soportes', '${PDF_NUEVO}', '${U.enlA[0]}');
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${RA}', '2026EE000004', 2026, ${E1}, ${A}, 'PRUEBA 63 abierto', '2026-10-01', '2026-10-20'),
      ('${RC}', '2026EE000005', 2026, ${E1}, ${A}, 'PRUEBA 63 cerrado por error', '2026-10-01', '2026-10-20'),
      ('${RB}', '2026EE000006', 2026, ${E1}, ${B}, 'PRUEBA 63 de otra dependencia', '2026-10-01', '2026-10-20');
    insert into public.requerimientos (id, hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${RH}', '2026|2026EE7|OFICIO 1|Dep', 'OFICIO No. 1', 2026, ${E1}, ${A}, 'PRUEBA 63 sembrado del Excel', '2026-10-01', '2026-10-20');
    select set_config('req.interno', '1', false);
    update public.requerimientos set estado = 'cerrado', orfeo_salida = '20261100000099', fecha_cierre = '2026-10-15',
           soporte_path = '${PDF_VIEJO}', soporte_hash = '${HASH('a')}' where id = '${RC}';
    update public.requerimientos set estado = 'cerrado', orfeo_salida = '20261100000098', fecha_cierre = '2026-10-16',
           soporte_path = '${PDF_EXCEL}', soporte_hash = '${HASH('b')}' where id = '${RH}';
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
        if (quien === 'sql' || quien === 'anonimo') {
          await d.exec(`reset role; select set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claims', '', true)`);
          if (quien === 'anonimo') await d.exec('set local role anon');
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
const REABRIR = (quien, rid, motivo = MOTIVO) => [quien, `select true as v from public.reabrir_requerimiento($1, $2)`, [rid, motivo]];
const CERRAR = (quien, rid, orfeo, path, hash) => [
  quien,
  `select (c.estado = 'cerrado') as v from public.cerrar_requerimiento($1, $2, $3, $4, $5) c`,
  [rid, orfeo, '2026-10-18', path, hash]
];
const ESTADO = rid =>
  LEER(`select concat_ws('|', estado, coalesce(orfeo_salida, '-'), coalesce(fecha_cierre::text, '-'), coalesce(soporte_path, '-'),
               coalesce(soporte_hash, '-')) as v from public.requerimientos where id = '${rid}'`);
const booleanos = v => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin el 24; con el 37, ejecutado el 27-dic-2026)';
  const d = await base({ completa });

  // 1. Lectura previa y script
  const l0 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l0.estado, l0.guarda_cierre_del_39, l0.auditoria_req, l0.cerrar_del_47, Number(l0.columnas_reapertura), l0.funcion_reabrir,
    l0.guarda_reapertura, Number(l0.cerrados), Number(l0.cerrados_del_excel)],
  ['antes del 63', true, true, true, 0, false, false, 2, 1], `${nombre}: lectura previa antes`);
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).length === 6 && Object.values(booleanos(v)).every(x => x === true),
    `${nombre}: las 6 columnas de la verificación en true (${JSON.stringify(v)})`);
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(booleanos(v2), booleanos(v), `${nombre}: repetir el 63 da lo mismo`);
  const l1 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l1.estado, Number(l1.columnas_reapertura), l1.funcion_reabrir, l1.guarda_reapertura, Number(l1.reabiertos)],
    ['con el 63', 4, true, true, 0], `${nombre}: lectura previa después`);
  eq([l1.requerimientos, l1.cerrados, l1.cerrados_del_excel, l1.auditoria, l1.eslabones_rotos].map(Number),
    [l0.requerimientos, l0.cerrados, l0.cerrados_del_excel, l0.auditoria, l0.eslabones_rotos].map(Number), `${nombre}: el 63 no cambia datos`);
  const v54 = (await d.exec(leerScript('54_permisos_minimos.sql'))).at(-1).rows[0];
  ok(Object.values(booleanos(v54)).every(x => x === true), `${nombre}: el 54 repetido después del 63 sigue en true`);

  // 2. Quién puede reabrir
  let r = await flujo(d, [
    REABRIR('ci', RC),
    REABRIR('alcalde', RC),
    REABRIR('secA', RC),
    REABRIR('enlA', RC),
    REABRIR('adminSinCodigo', RC),
    REABRIR('adminInactivo', RC),
    REABRIR('anonimo', RC),
    ESTADO(RC)
  ]);
  for (const [i, quien] of ['Control Interno', 'el alcalde', 'el secretario', 'el enlace', 'el admin sin código', 'un admin inactivo'].entries())
    contiene(res(r[i]), 'Solo el Super administrador reabre', `${nombre}: ${quien} no reabre`);
  contiene(res(r[6]), 'permission denied', `${nombre}: sin sesión (anon) no puede ni llamarla`);
  eq(res(r[7]), `cerrado|20261100000099|2026-10-15|${PDF_VIEJO}|${HASH('a')}`, `${nombre}: nadie sin permiso cambió el cierre`);

  // 3. Motivo y estado
  r = await flujo(d, [
    REABRIR('admin', RC, ''),
    REABRIR('admin', RC, '   corto   '),
    REABRIR('admin', RC, 'x'.repeat(1001)),
    REABRIR('admin', RC, null),
    REABRIR('admin', RA),
    REABRIR('admin', id(9999)),
    REABRIR('admin', RC, '  ' + 'x'.repeat(1000) + '  '),
    REABRIR('admin', RC, '123456789')
  ]);
  contiene(res(r[0]), 'Escriba el motivo de la reapertura', `${nombre}: sin motivo no se reabre`);
  contiene(res(r[1]), 'mínimo 10 caracteres', `${nombre}: motivo corto (los espacios no cuentan)`);
  contiene(res(r[2]), 'hasta 1000 caracteres', `${nombre}: motivo demasiado largo`);
  contiene(res(r[3]), 'Escriba el motivo de la reapertura', `${nombre}: motivo nulo`);
  contiene(res(r[4]), 'no está cerrado', `${nombre}: uno abierto no se reabre`);
  contiene(res(r[5]), 'No existe el requerimiento que quiere reabrir', `${nombre}: id que no existe`);
  eq(res(r[6]), true, `${nombre}: 1000 caracteres (sin contar los espacios de los lados) sí se acepta`);
  contiene(res(r[7]), 'mínimo 10 caracteres', `${nombre}: 9 caracteres no alcanzan`);

  // 4. Reapertura válida: datos, quién, cuándo, auditoría (antes, después y motivo), PDF conservado, cerrar otra vez
  r = await flujo(d, [
    REABRIR('admin', RC, `  ${MOTIVO}  `),
    ESTADO(RC),
    LEER(`select concat_ws('|', reapertura_motivo, reabierto_por = '${U.admin[0]}', reabierto_por_email like 'admin.%',
                 reabierto_at is not null, radicado, asunto) as v from public.requerimientos where id = '${RC}'`),
    LEER(`select concat_ws('|', usuario = '${U.admin[0]}', cambios -> 'estado' ->> 'de', cambios -> 'estado' ->> 'a',
                 cambios -> 'orfeo_salida' ->> 'de', coalesce(cambios -> 'orfeo_salida' ->> 'a', 'nulo'),
                 cambios -> 'fecha_cierre' ->> 'de', cambios -> 'soporte_path' ->> 'de',
                 coalesce(cambios -> 'soporte_path' ->> 'a', 'nulo'), cambios -> 'soporte_hash' ->> 'de',
                 cambios -> 'reapertura_motivo' ->> 'a')
            as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE' and registro_id = '${RC}'
           order by id desc limit 1`),
    LEER(`select count(*)::int as v from storage.objects where bucket_id = 'soportes' and name = '${PDF_VIEJO}'`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`),
    // El ORFEO anterior queda libre para el requerimiento al que sí correspondía
    CERRAR('enlA', RA, '20261100000099', PDF_NUEVO, HASH('c')),
    ESTADO(RA),
    // Cerrar otra vez el reabierto: con un PDF nuevo de la misma cuenta y otro ORFEO
    ['sql', `insert into storage.objects (bucket_id, name, owner) values ('soportes', '2026/2026EE000005_3.pdf', '${U.enlA[0]}') returning 1`],
    CERRAR('enlA', RC, '20261100000097', '2026/2026EE000005_3.pdf', HASH('d')),
    ESTADO(RC),
    // Volver a cerrar no borra la última reapertura (queda como dato de la fila; la auditoría guarda el resto)
    LEER(`select reapertura_motivo as v from public.requerimientos where id = '${RC}'`),
    // Se reabre y se cierra otra vez: cada reapertura deja su motivo en la auditoría
    REABRIR('admin', RC, 'La respuesta enviada tampoco correspondía al oficio'),
    LEER(`select string_agg(payload ->> 'reapertura_motivo', ' / ' order by id) as v from public.audit_log
           where tabla = 'requerimientos' and accion = 'UPDATE' and registro_id = '${RC}' and cambios ? 'reapertura_motivo'`)
  ]);
  eq(res(r[0]), true, `${nombre}: el Super administrador con código reabre con motivo`);
  eq(res(r[1]), 'abierto|-|-|-|-', `${nombre}: quedan vacíos el ORFEO de salida, la fecha de cierre, la ruta y la huella del PDF`);
  eq(res(r[2]), `${MOTIVO}|t|t|t|2026EE000005|PRUEBA 63 cerrado por error`,
    `${nombre}: la base anota el motivo (sin espacios), quién y cuándo; los demás datos no cambian`);
  eq(res(r[3]), `t|cerrado|abierto|20261100000099|nulo|2026-10-15|${PDF_VIEJO}|nulo|${HASH('a')}|${MOTIVO}`,
    `${nombre}: la auditoría guarda quién, el antes (ORFEO, fecha, ruta y huella del PDF), el después y el motivo`);
  eq(res(r[4]), 1, `${nombre}: el PDF NO se borra del depósito`);
  eq(res(r[5]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);
  eq(res(r[6]), true, `${nombre}: el ORFEO que quedó libre cierra el requerimiento al que sí correspondía`);
  eq(res(r[7]), `cerrado|20261100000099|2026-10-18|${PDF_NUEVO}|${HASH('c')}`, `${nombre}: ese cierre quedó completo`);
  eq(res(r[8]), 1, `${nombre}: (PDF nuevo subido)`);
  eq(res(r[9]), true, `${nombre}: el reabierto se cierra otra vez con un PDF nuevo`);
  eq(res(r[10]), `cerrado|20261100000097|2026-10-18|2026/2026EE000005_3.pdf|${HASH('d')}`, `${nombre}: con su ORFEO y su PDF nuevos`);
  eq(res(r[11]), MOTIVO, `${nombre}: volver a cerrar conserva el motivo de la última reapertura`);
  eq(res(r[12]), true, `${nombre}: se puede reabrir otra vez`);
  eq(res(r[13]), `${MOTIVO} / La respuesta enviada tampoco correspondía al oficio`, `${nombre}: cada reapertura deja su motivo en la auditoría`);

  // 5. El del Excel (hist_key) también se reabre; el de otra dependencia también (el Super administrador ve todos)
  r = await flujo(d, [
    REABRIR('admin', RH, 'El oficio del Excel se cerró con la respuesta de otro'),
    ESTADO(RH),
    LEER(`select hist_key as v from public.requerimientos where id = '${RH}'`),
    // El histórico de la app solo aplica los cierres (estado = 'cerrado'); este ya no cuenta
    LEER(`select count(*)::int as v from public.requerimientos where hist_key is not null and estado = 'cerrado'`)
  ]);
  eq(res(r[0]), true, `${nombre}: un requerimiento del Excel cerrado en la app también se reabre`);
  eq(res(r[1]), 'abierto|-|-|-|-', `${nombre}: y queda abierto`);
  eq(res(r[2]), '2026|2026EE7|OFICIO 1|Dep', `${nombre}: sin perder su enlace con el histórico`);
  eq(res(r[3]), 0, `${nombre}: el histórico ya no le aplica el cierre de la app`);

  // 6. Llamadas directas a la API (sin la función): el cierre y la reapertura siguen protegidos; lo demás, como antes
  r = await flujo(d, [
    ['admin', `update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null where id = '${RC}' returning 1`],
    ['admin', `update public.requerimientos set soporte_path = null where id = '${RC}' returning 1`],
    ['admin', `update public.requerimientos set reapertura_motivo = 'Motivo escrito a mano sin reabrir' where id = '${RC}' returning 1`],
    ['admin', `update public.requerimientos set reabierto_at = now() where id = '${RC}' returning 1`],
    ['admin', `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                 reapertura_motivo, reabierto_por, reabierto_at) values ('2026EE000777', 2026, ${d.ENTE},
                 ${d.DEP.A}, 'PRUEBA 63 nuevo', '2026-11-02', '2026-11-20', 'Motivo inventado al crear', '${U.ci[0]}', now())
               returning (reapertura_motivo is null and reabierto_por is null and reabierto_at is null) as v`],
    ['admin', `update public.requerimientos set escalado_at = now() where id = '${RC}' returning 1`],
    ['enlA', `update public.requerimientos set estado = 'abierto' where id = '${RC}' returning 1`],
    ['sql', `update public.requerimientos set reapertura_motivo = 'Desde el SQL Editor' where id = '${RC}' returning 1`],
    ESTADO(RC)
  ]);
  contiene(res(r[0]), 'Cerrar con respuesta', `${nombre}: reabrir con un update directo lo sigue rechazando la guarda del 39`);
  contiene(res(r[1]), 'Cerrar con respuesta', `${nombre}: quitar el PDF a mano también`);
  contiene(res(r[2]), 'se reabre solo con «Reabrir»', `${nombre}: escribir el motivo de la reapertura a mano se rechaza`);
  contiene(res(r[3]), 'se reabre solo con «Reabrir»', `${nombre}: escribir la fecha de la reapertura a mano se rechaza`);
  eq(res(r[4]), true, `${nombre}: al registrar uno nuevo, las columnas de la reapertura quedan vacías`);
  eq(res(r[5]), 1, `${nombre}: el Super administrador sigue cambiando lo que no es del cierre (escalado), como antes`);
  eq(res(r[6]), 0, `${nombre}: la dependencia sigue sin poder actualizar (política de hoy: 0 filas)`);
  eq(res(r[7]), 1, `${nombre}: sin usuario (SQL Editor) se cambia como antes`);
  eq(res(r[8]), `cerrado|20261100000099|2026-10-15|${PDF_VIEJO}|${HASH('a')}`, `${nombre}: ninguna escritura directa reabrió`);

  // 6b. (Validador del PR #266) Las CUATRO columnas están protegidas, y las marcas req.interno y req.reabrir no siguen
  // encendidas después de reabrir: en la MISMA transacción, una escritura directa sobre OTRO cerrado sigue rechazada.
  r = await flujo(d, [
    ['admin', `update public.requerimientos set reabierto_por = '${U.admin[0]}' where id = '${RC}' returning 1`],
    ['admin', `update public.requerimientos set reabierto_por_email = 'otro@ficticio.test' where id = '${RC}' returning 1`],
    REABRIR('admin', RC),
    ['admin', `update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null,
                 soporte_path = null, soporte_hash = null where id = '${RH}' returning 1`],
    ['admin', `update public.requerimientos set reapertura_motivo = 'Motivo escrito a mano tras reabrir otro' where id = '${RH}' returning 1`],
    LEER(`select concat_ws('|', current_setting('req.interno', true), current_setting('req.reabrir', true)) as v`),
    ESTADO(RH)
  ]);
  contiene(res(r[0]), 'se reabre solo con «Reabrir»', `${nombre}: escribir quién reabrió a mano se rechaza`);
  contiene(res(r[1]), 'se reabre solo con «Reabrir»', `${nombre}: escribir el correo de quién reabrió a mano se rechaza`);
  eq(res(r[2]), true, `${nombre}: (reabre RC)`);
  contiene(res(r[3]), 'Cerrar con respuesta', `${nombre}: tras reabrir, la marca req.interno no queda encendida en la transacción`);
  contiene(res(r[4]), 'se reabre solo con «Reabrir»', `${nombre}: tras reabrir, la marca req.reabrir no queda encendida`);
  eq(res(r[5]), '|', `${nombre}: las dos marcas quedan vacías al terminar la función`);
  eq(res(r[6]), `cerrado|20261100000098|2026-10-16|${PDF_EXCEL}|${HASH('b')}`, `${nombre}: el otro cerrado no cambió`);

  // 7. La corrección (62) sigue igual con un reabierto, y la guarda del 62 no estorba a reabrir
  {
    r = await flujo(d, [
      REABRIR('admin', RC),
      ['admin', `select true as v from public.corregir_requerimiento($1, $2, $3, $4, $5, $6, $7, $8)`,
        [RC, '2026EE000015', d.ENTE, d.DEP.A, 'PRUEBA 63 cerrado por error', '2026-10-01', '2026-10-20', 'El radicado se digitó mal al registrarlo']],
      ['admin', `update public.requerimientos set radicado = '2026EE000016' where id = '${RC}' returning 1`],
      LEER(`select concat_ws('|', radicado, estado) as v from public.requerimientos where id = '${RC}'`)
    ]);
    eq(res(r[0]), true, `${nombre}: la guarda del 62 deja pasar la reapertura`);
    eq(res(r[1]), true, `${nombre}: el reabierto se corrige con «Corregir» (62)`);
    contiene(res(r[2]), 'se corrigen solo con «Corregir»', `${nombre}: y la guarda del 62 sigue rechazando la escritura directa`);
    eq(res(r[3]), '2026EE000015|abierto', `${nombre}: quedó corregido y abierto`);
  }

  // 8. Reversa
  const vd = (await d.exec(DESHACER)).at(-1).rows[0];
  eq(booleanos(vd), { columnas_protegidas: true, sin_permiso_app: true }, `${nombre}: la reversa quita el permiso y deja la guarda activa`);
  {
    // (Validador del PR #266) tras la reversa la lectura previa no dice «con el 63»: la app ya no tiene la función
    const ld = (await d.exec(LECTURA)).at(-1).rows[0];
    eq([ld.estado, ld.guarda_reapertura, ld.funcion_reabrir], ['revertido (deshacer_63)', true, true], `${nombre}: lectura previa tras la reversa`);
  }
  // (O-1 del validador del PR #266) mientras dure la reversa, nadie escribe a mano las columnas de la reapertura
  r = await flujo(d, [
    REABRIR('admin', RC),
    ESTADO(RC),
    ['admin', `update public.requerimientos set reapertura_motivo = 'Motivo falso escrito durante la reversa' where id = '${RC}' returning 1`],
    ['admin', `update public.requerimientos set reabierto_por = '${U.ci[0]}', reabierto_at = now() where id = '${RA}' returning 1`],
    ['admin', `update public.requerimientos set reabierto_por_email = 'otra@ficticio.test' where id = '${RA}' returning 1`],
    ['sql', `update public.requerimientos set reapertura_motivo = 'Desde el SQL Editor' where id = '${RC}' returning 1`]
  ]);
  contiene(res(r[0]), 'permission denied', `${nombre}: tras la reversa la app no puede llamar a la función`);
  eq(res(r[1]), `cerrado|20261100000099|2026-10-15|${PDF_VIEJO}|${HASH('a')}`, `${nombre}: y el cierre sigue protegido por el 39`);
  for (const i of [2, 3, 4])
    contiene(res(r[i]), 'se reabre solo con «Reabrir»', `${nombre}: tras la reversa, escribir a mano una columna de la reapertura se rechaza (${i})`);
  eq(res(r[5]), 1, `${nombre}: tras la reversa, el SQL Editor (sin usuario) sigue pudiendo, como siempre`);
  {
    // Una reversa vieja que apagó el disparador: la de ahora lo vuelve a encender
    await d.exec('alter table public.requerimientos disable trigger trg_req_z63_reapertura');
    eq(booleanos((await d.exec(DESHACER)).at(-1).rows[0]), { columnas_protegidas: true, sin_permiso_app: true }, `${nombre}: la reversa enciende la guarda apagada`);
  }
  ok(Object.values(booleanos((await d.exec(SCRIPT)).at(-1).rows[0])).every(x => x === true), `${nombre}: el 63 se vuelve a ejecutar tras la reversa`);
  r = await flujo(d, [REABRIR('admin', RC)]);
  eq(res(r[0]), true, `${nombre}: y la reapertura vuelve a funcionar`);
  await d.close();
}

// Sin el 62: el 63 instala y reabre igual (no depende de la corrección)
{
  const d = await base({ sin62: true });
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).every(x => x === true), 'sin el 62: el 63 instala con su verificación en true');
  const r = await flujo(d, [REABRIR('admin', RC), ESTADO(RC)]);
  eq(res(r[0]), true, 'sin el 62: reabre');
  eq(res(r[1]), 'abierto|-|-|-|-', 'sin el 62: y queda abierto');
  await d.close();
}

// Protección: sin la guarda del cierre del 39, el 63 se detiene sin cambiar nada
{
  const d = await abrirPglite('script 63');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '63']));
  await d.exec('alter table public.requerimientos disable trigger trg_req_cierre_guard');
  let error = '';
  try { await d.exec(SCRIPT); } catch (e) { error = e.message; await d.exec('rollback'); }
  ok(/trg_req_cierre_guard, script 39/.test(error), 'sin la guarda del 39: el 63 se detiene (' + error + ')');
  const l = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l.estado, Number(l.columnas_reapertura)], ['antes del 63', 0], 'y no cambió nada');
  await d.close();
}
// (Validador del PR #266) Las otras protecciones: un disparador ajeno con el mismo nombre, una columna de la reapertura
// con otro tipo y una guarda del cierre que no es la del 39. En cada caso el 63 se detiene sin crear la función.
{
  const d = await abrirPglite('script 63');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '63']));
  const casos = [
    [
      'disparador ajeno',
      `create function public.otra_guarda() returns trigger language plpgsql as $f$ begin return new; end $f$;
       create trigger trg_req_z63_reapertura before update on public.requerimientos for each row execute function public.otra_guarda();`,
      /disparador trg_req_z63_reapertura que no es el de este script/,
      `alter table public.requerimientos disable trigger trg_req_z63_reapertura;
       alter trigger trg_req_z63_reapertura on public.requerimientos rename to trg_ajeno_apagado;`
    ],
    [
      'columna con otro tipo',
      'alter table public.requerimientos add column reapertura_motivo integer;',
      /columna de la reapertura con otro tipo/,
      'alter table public.requerimientos rename column reapertura_motivo to ajena_63;'
    ],
    [
      'guarda del cierre que no es la del 39',
      `create or replace function public.req_cierre_guard() returns trigger language plpgsql as $f$ begin return new; end $f$;`,
      /no reconoce la marca req\.interno/,
      null
    ]
  ];
  for (const [caso, preparar, esperado, limpiar] of casos) {
    await d.exec(preparar);
    let error = '';
    try { await d.exec(SCRIPT); } catch (e) { error = e.message; await d.exec('rollback'); }
    ok(esperado.test(error), `protección (${caso}): el 63 se detiene (${error})`);
    eq((await d.query(`select to_regprocedure('public.reabrir_requerimiento(uuid,text)') is null as v`)).rows[0].v, true,
      `protección (${caso}): no creó la función`);
    if (limpiar) await d.exec(limpiar);
  }
  await d.close();
}
console.log(`OK script 63: ${n} verificaciones`);
