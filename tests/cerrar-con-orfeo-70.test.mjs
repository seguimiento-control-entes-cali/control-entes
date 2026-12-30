/* Script 70 en un PostgreSQL real (PGlite), sin Supabase y con datos INVENTADOS (ningún radicado real): solo el Super
   administrador (activo y con su código) cierra uno o varios requerimientos ABIERTOS con el radicado ORFEO de respuesta,
   sin PDF, con motivo obligatorio, todo o nada. La revisión previa dice por qué no se puede cada línea (no encontrado, ya
   cerrado, ambiguo, mal escrito, repetido, ya usado, fecha). La auditoría encadenada guarda el antes, el después y el
   motivo. La carga del Excel (cargar_historico, 58) y la siembra (64) NO reabren ni duplican lo cerrado así. Rol por rol,
   también por llamada directa. También: lectura previa, repetición, el 54 repetido después, la reversa, la protección,
   «Reabrir» (63) sobre uno cerrado así y una base sin el 62 y el 63.
   Se corre sobre la base como producción (sin el 24) y sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 70: debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 70 (cerrar con el radicado ORFEO, sin PDF)');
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
const TEXTO_70 = leerScript('70_cerrar_con_radicado_orfeo.sql');
const SCRIPT = ANTES ? 'select true as nada;' : TEXTO_70;
const LECTURA = leerConsulta('lectura_previa_70.sql');
const DESHACER = leerConsulta('deshacer_70.sql');
for (const [nombre, texto] of Object.entries({ SCRIPT: TEXTO_70, LECTURA, DESHACER }))
  eq(/drop|truncate/i.test(texto), false, `${nombre} no debe contener palabras que el conector de Supabase rechaza`);

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const U = {
  admin: [id(7011), 'admin', null, 'aal2'],
  adminSinCodigo: [id(7012), 'admin', null, 'aal1'],
  ci: [id(7013), 'control_interno', null, 'aal2'],
  alcalde: [id(7014), 'alcalde', null, 'aal2'],
  secA: [id(7015), 'secretario', 'A', 'aal1'],
  enlA: [id(7016), 'enlace', 'A', 'aal1'],
  adminInactivo: [id(7017), 'admin', null, 'aal2']
};
// ORFEO de entrada y de respuesta INVENTADOS (18 dígitos, como los de ORFEO; ninguno es real)
const ENT = k => `90000000000000${String(k).padStart(4, '0')}`;
const SAL = k => `91000000000000${String(k).padStart(4, '0')}`;
const MOTIVO = 'Respuestas consultadas en ORFEO por la Super administradora';
const VIG = 2024;
const RM = id(7001); // registrado en la app (sin hist_key)
const PDF = '2024/2024EE000070_1.pdf';

async function base({ completa = false, sin6263 = false } = {}) {
  const d = await abrirPglite('script 70');
  await d.exec(DEFECTO_SUPABASE);
  const sin = completa ? ['70', '71'] : ['24', '70', '71']; // el 71 exige el 70
  await d.exec(instaladorSin(sin6263 ? [...sin, '62', '63', '65'] : sin));
  const [A, B] = (await d.query('select id, nombre from public.dependencias order by id limit 2')).rows;
  const [E1] = (await d.query('select id, nombre from public.entes order by id limit 1')).rows;
  d.DEP = { A: A.id, B: B.id };
  d.ORG = { A: A.nombre, B: B.nombre };
  d.ENTE = E1.id;
  d.ENTE_N = E1.nombre;
  for (const [uid, rol, dep] of Object.values(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${rol}.${uid.slice(-4)}@ficticio.test`]);
    await d.query('update public.profiles set rol = $2, activo = true, dependencia_id = $3 where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  await d.query('update public.profiles set activo = false where id = $1', [U.adminInactivo[0]]);
  // El Excel de control (sin usuario, como el SQL Editor) siembra los abiertos con su hist_key (12, 16, 58, 64)
  await d.query('select public.cargar_historico($1::jsonb)', [JSON.stringify(excel(d))]);
  // Uno registrado en la app, y uno del Excel ya cerrado con PDF (la respuesta 9 ya está usada)
  await d.exec(`
    insert into storage.objects (bucket_id, name, owner) values ('soportes', '${PDF}', '${U.enlA[0]}');
    insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite) values
      ('${RM}', '2024EE000070', ${VIG}, ${d.ENTE}, ${d.DEP.A}, 'PRUEBA 70 registrado en la app', '2024-03-01', '2024-03-22');
    select set_config('req.interno', '1', false);
    update public.requerimientos set estado = 'cerrado', orfeo_salida = '${SAL(9)}', fecha_cierre = '2024-04-01',
           soporte_path = '${PDF}', soporte_hash = '${'a'.repeat(64)}'
     where split_part(hist_key, '|', 2) = '${ENT(5)}';
    select set_config('req.interno', '', false);`);
  return d;
}

/* Excel ficticio de la vigencia 2024: 1, 2 y 6 sin respuesta (dependencia A); 3 en A y en B (dos abiertos con el MISMO
   ORFEO de entrada: ambiguo); 4 en A abierto y en B ya «A tiempo» (solo uno abierto); 5 sin respuesta (se cierra con PDF). */
function excel(d, cambios = {}) {
  const fila = (k, org, oportunidad = 'Sin respuesta (vencida)') => ({
    vigencia: VIG, hoja_excel: 'CONTROL', radicacion_ente: `OF-70-${k}`, ente: d.ENTE_N, orfeo_entrada: ENT(k),
    fecha_recibo: '2024-03-01', organismo: org, tipo_organismo: 'Secretaría', asunto: `PRUEBA 70 · caso ${k}`,
    termino_dias_habiles: 15, fecha_maxima: '2024-03-22', orfeo_respuesta: null, fecha_respuesta: null,
    respondio: 'No', tardia: 'No aplica', oportunidad: cambios[k] ?? oportunidad, retraso_dias_habiles: null,
    dias_habiles_responder: null, estado_excel: null, observaciones: null, fila_excel: k
  });
  return {
    vigencias: [VIG], archivos: ['control_ficticio_2024.xlsx'], corte: '2024-12-31',
    filas: [fila(1, d.ORG.A), fila(2, d.ORG.A), fila(3, d.ORG.A), fila(3, d.ORG.B), fila(4, d.ORG.A),
      fila(4, d.ORG.B, 'A tiempo'), fila(5, d.ORG.A), fila(6, d.ORG.A)]
  };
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
const REVISAR = (quien, lineas) => [quien, `select public.revisar_cierre_orfeo($1::jsonb) as v`, [JSON.stringify(lineas)]];
const CERRAR = (quien, lineas, motivo = MOTIVO) => [
  quien,
  `select public.cerrar_con_orfeo($1::jsonb, $2) as v`,
  [JSON.stringify(lineas), motivo]
];
const ESTADO_ENT = (k, org = 'A') =>
  LEER(`select concat_ws('|', estado, coalesce(orfeo_salida, '-'), coalesce(fecha_cierre::text, '-'), coalesce(soporte_path, '-'),
               coalesce(soporte_hash, '-')) as v from public.requerimientos
         where split_part(hist_key, '|', 2) = '${ENT(k)}' and split_part(hist_key, '|', 4) = '$ORG_${org}'`);
const booleanos = v => Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));
const conOrg = (d, paso) => [paso[0], paso[1].replaceAll('$ORG_A', d.ORG.A).replaceAll('$ORG_B', d.ORG.B), paso[2]];

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin el 24)';
  const d = await base({ completa });
  const F = pasos => flujo(d, pasos.map(p => conOrg(d, p)));

  // 1. Lectura previa y script
  const l0 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l0.estado, l0.guarda_cierre_del_39, l0.auditoria_req, l0.orfeo_unico, Number(l0.columnas_cierre_orfeo), l0.funciones_70,
    l0.guarda_cierre_orfeo, Number(l0.abiertos), Number(l0.cerrados), Number(l0.cerrados_sin_pdf), Number(l0.cerrados_con_orfeo)],
  ['antes del 70', true, true, true, 0, false, false, 7, 1, 0, 0], `${nombre}: lectura previa antes`);
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).length === 6 && Object.values(booleanos(v)).every(x => x === true),
    `${nombre}: las 6 columnas de la verificación en true (${JSON.stringify(v)})`);
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(booleanos(v2), booleanos(v), `${nombre}: repetir el 70 da lo mismo`);
  const l1 = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([l1.estado, Number(l1.columnas_cierre_orfeo), l1.funciones_70, l1.guarda_cierre_orfeo, Number(l1.cerrados_con_orfeo)],
    ['con el 70', 5, true, true, 0], `${nombre}: lectura previa después`);
  eq([Number(l0.cerrados_sin_radicado), Number(l1.cerrados_sin_radicado)], [0, 0],
    `${nombre}: ningún cerrado sin radicado de salida antes ni después del 70`);
  eq([l1.requerimientos, l1.abiertos, l1.cerrados, l1.cerrados_sin_pdf, l1.auditoria, l1.eslabones_rotos].map(Number),
    [l0.requerimientos, l0.abiertos, l0.cerrados, l0.cerrados_sin_pdf, l0.auditoria, l0.eslabones_rotos].map(Number),
    `${nombre}: el 70 no cambia datos`);
  const v54 = (await d.exec(leerScript('54_permisos_minimos.sql'))).at(-1).rows[0];
  ok(Object.values(booleanos(v54)).every(x => x === true), `${nombre}: el 54 repetido después del 70 sigue en true`);

  const UNA = [{ entrada: ENT(1), salida: SAL(1) }];

  // 2. Quién puede (revisar y cerrar)
  let r = await F([
    ...['ci', 'alcalde', 'secA', 'enlA', 'adminSinCodigo', 'adminInactivo'].flatMap(q => [REVISAR(q, UNA), CERRAR(q, UNA)]),
    REVISAR('anonimo', UNA),
    CERRAR('anonimo', UNA),
    ESTADO_ENT(1),
    // El rol se revisa ANTES que el motivo: otro rol sin motivo recibe «Solo el Super administrador»
    CERRAR('ci', UNA, ''),
    CERRAR('enlA', UNA, '')
  ]);
  for (let i = 0; i < 12; i++)
    contiene(res(r[i]), 'Solo el Super administrador cierra requerimientos con el radicado ORFEO', `${nombre}: rol sin permiso (${i})`);
  contiene(res(r[12]), 'permission denied', `${nombre}: sin sesión (anon) no puede revisar`);
  contiene(res(r[13]), 'permission denied', `${nombre}: sin sesión (anon) no puede cerrar`);
  eq(res(r[14]), 'abierto|-|-|-|-', `${nombre}: nadie sin permiso cerró`);
  for (const i of [15, 16]) contiene(res(r[i]), 'Solo el Super administrador', `${nombre}: el rol se revisa antes que el motivo (${i})`);

  // 3. Revisión línea por línea (no cambia nada)
  const LISTA = [
    { entrada: ENT(1), salida: SAL(1), fecha: '2024-04-10' }, // 1 lista, con fecha
    { entrada: ENT(2), salida: SAL(2) }, // 2 lista, sin fecha (hoy)
    { entrada: ENT(3), salida: SAL(3) }, // 3 ambiguo
    { entrada: ENT(4), salida: SAL(4) }, // 4 lista (el otro con ese ORFEO no está abierto)
    { entrada: ENT(5), salida: SAL(5) }, // 5 ya cerrado
    { entrada: '900000000000009999', salida: SAL(6) }, // 6 no encontrado
    { entrada: ENT(6), salida: '91000ABC' }, // 7 mal escrito
    { entrada: ENT(6), salida: SAL(9) }, // 8 ya usado en otro
    { entrada: ENT(6), salida: SAL(1) }, // 9 respuesta repetida en la lista
    { entrada: ENT(1), salida: SAL(7) }, // 10 requerimiento repetido en la lista
    { entrada: ENT(6), salida: SAL(8), fecha: '2099-01-01' }, // 11 fecha futura
    { entrada: ENT(6), salida: SAL(8), fecha: '2024-02-01' }, // 12 fecha antes del recibo
    { entrada: ENT(6), salida: SAL(8), fecha: '2024-02-31' }, // 13 fecha que no existe
    { entrada: '', salida: SAL(8) }, // 14 incompleta
    { entrada: '2024ee000070', salida: SAL(10) }, // 15 registrado en la app, por su radicado (sin importar mayúsculas)
    { id: RM, salida: SAL(11) }, // 16 por id: repetido (el mismo de la 15)
    { id: 'no-es-un-id', salida: SAL(12) }, // 17 id inválido
    { entrada: ENT(6), salida: '' } // 18 sin respuesta
  ];
  r = await F([REVISAR('admin', LISTA), ESTADO_ENT(1), LEER(`select count(*)::int as v from public.audit_log`)]);
  const rev = res(r[0]);
  eq(typeof rev === 'object' && rev !== null, true, `${nombre}: la revisión responde (${JSON.stringify(rev)})`);
  eq([rev.revisadas, rev.validas], [18, 4], `${nombre}: 18 revisadas, 4 válidas`);
  eq(rev.lineas.map(l => l.estado), ['lista', 'lista', 'ambiguo', 'lista', 'ya_cerrado', 'no_encontrado', 'salida_mal_escrita',
    'salida_usada', 'salida_repetida', 'repetido', 'fecha_invalida', 'fecha_invalida', 'fecha_invalida', 'incompleta', 'lista',
    'repetido', 'no_encontrado', 'incompleta'], `${nombre}: el estado de cada línea`);
  eq(rev.lineas.map(l => l.linea), Array.from({ length: 18 }, (_, i) => i + 1), `${nombre}: cada línea con su número`);
  eq([rev.lineas[0].fecha, rev.lineas[1].fecha], ['2024-04-10', rev.hoy], `${nombre}: sin fecha, la de hoy en Colombia`);
  eq([rev.lineas[0].vigencia, rev.lineas[0].radicado, rev.lineas[0].ente, rev.lineas[0].dependencia, rev.lineas[0].asunto],
    [VIG, 'OF-70-1', d.ENTE_N, d.ORG.A, 'PRUEBA 70 · caso 1'], `${nombre}: la vista previa trae radicado, ente, dependencia y asunto`);
  contiene(rev.lineas[4].detalle, SAL(9), `${nombre}: el ya cerrado dice con qué radicado`);
  contiene(rev.lineas[2].detalle, 'Hay 2 requerimientos abiertos', `${nombre}: el ambiguo dice cuántos`);
  contiene(rev.lineas[10].detalle, 'no puede ser futura', `${nombre}: fecha futura`);
  contiene(rev.lineas[11].detalle, 'anterior a la de recibo', `${nombre}: fecha anterior al recibo`);
  eq(rev.lineas[14].id, RM, `${nombre}: el registrado en la app se encuentra por su radicado`);
  eq(res(r[1]), 'abierto|-|-|-|-', `${nombre}: revisar no cambia nada`);

  // 3b. Bordes (validador del PR #288): la fecha del recibo sí vale, mañana no; el motivo de 9 no, el de 10 sí; un
  // abierto y un CERRADO con el mismo ORFEO de entrada NO es ambiguo (se cierra el abierto); recibo futuro sin fecha.
  {
    const hoy = rev.hoy;
    const manana = new Date(Date.parse(`${hoy}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    const [idA3, idB3] = (
      await d.query(
        `select id from public.requerimientos where split_part(hist_key, '|', 2) = $1
          order by split_part(hist_key, '|', 4) = $2 desc`,
        [ENT(3), d.ORG.A]
      )
    ).rows.map(x => x.id);
    const RF = id(7002);
    const bordes = await F([
      REVISAR('admin', [
        { entrada: ENT(6), salida: SAL(30), fecha: '2024-03-01' },
        { entrada: ENT(1), salida: SAL(31), fecha: manana },
        { entrada: ENT(2), salida: SAL(32), fecha: hoy }
      ]),
      CERRAR('admin', [{ entrada: ENT(6), salida: SAL(30) }], 'y'.repeat(9)),
      CERRAR('admin', [{ entrada: ENT(6), salida: SAL(30) }], 'y'.repeat(10)),
      CERRAR('sql', [{ id: idB3, salida: SAL(33) }]),
      REVISAR('admin', [{ entrada: ENT(3), salida: SAL(34) }]),
      ['sql', `insert into public.requerimientos (id, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion,
                 fecha_limite) values ('${RF}', '2026EE000772', 2026, ${d.ENTE}, ${d.DEP.A}, 'PRUEBA 70 recibo futuro',
                 public.hoy_colombia() + 5, public.hoy_colombia() + 30) returning 1 as v`],
      REVISAR('admin', [{ id: RF, salida: SAL(35) }])
    ]);
    eq(res(bordes[0])?.lineas?.map(l => l.estado), ['lista', 'fecha_invalida', 'lista'],
      `${nombre}: fecha igual al recibo vale; mañana no; hoy sí`);
    contiene(res(bordes[1]), 'mínimo 10 caracteres', `${nombre}: motivo de 9 caracteres no cierra`);
    eq(res(bordes[2])?.cerrados, 1, `${nombre}: motivo de 10 caracteres sí cierra`);
    eq(res(bordes[3])?.cerrados, 1, `${nombre}: se cierra uno de los dos con el mismo ORFEO de entrada (por id)`);
    const unoCerrado = res(bordes[4])?.lineas?.[0];
    eq([unoCerrado?.estado, unoCerrado?.id], ['lista', idA3],
      `${nombre}: un abierto y un cerrado con el mismo ORFEO de entrada no es ambiguo: se cierra el abierto`);
    eq(res(bordes[5]), 1, `${nombre}: requerimiento ficticio con recibo futuro`);
    eq(res(bordes[6])?.lineas?.[0]?.estado, 'fecha_invalida',
      `${nombre}: con recibo futuro y sin fecha de respuesta no se cierra con la fecha de hoy`);
    contiene(res(bordes[6])?.lineas?.[0]?.detalle, 'posterior a hoy', `${nombre}: y dice por qué`);
  }

  // 4. Motivo, lista y todo o nada
  const VALIDAS = [LISTA[0], LISTA[1], LISTA[3], LISTA[14]];
  r = await F([
    CERRAR('admin', VALIDAS, ''),
    CERRAR('admin', VALIDAS, '   corto   '),
    CERRAR('admin', VALIDAS, '\n\t\u00a0\u3000'.repeat(5)),
    CERRAR('admin', VALIDAS, 'x'.repeat(1001)),
    CERRAR('admin', VALIDAS, null),
    CERRAR('admin', []),
    CERRAR('admin', Array.from({ length: 201 }, (_, i) => ({ entrada: ENT(1), salida: SAL(100 + i) }))),
    CERRAR('admin', [...VALIDAS, LISTA[2]]),
    CERRAR('admin', [LISTA[4], ...VALIDAS]),
    LEER(`select count(*)::int as v from public.requerimientos where estado = 'cerrado'`)
  ]);
  contiene(res(r[0]), 'Escriba el motivo del cierre con ORFEO', `${nombre}: sin motivo no cierra`);
  contiene(res(r[1]), 'mínimo 10 caracteres', `${nombre}: motivo corto (los espacios no cuentan)`);
  contiene(res(r[2]), 'mínimo 10 caracteres', `${nombre}: motivo de solo espacios en blanco (65) no cuenta`);
  contiene(res(r[3]), 'hasta 1000 caracteres', `${nombre}: motivo demasiado largo`);
  contiene(res(r[4]), 'Escriba el motivo del cierre con ORFEO', `${nombre}: motivo nulo`);
  contiene(res(r[5]), 'Pegue al menos una línea', `${nombre}: lista vacía`);
  contiene(res(r[6]), 'hasta 200', `${nombre}: más de 200 líneas`);
  contiene(res(r[7]), `Línea 5 (${ENT(3)}): Hay 2 requerimientos abiertos`, `${nombre}: una línea mala detiene todo y dice cuál`);
  contiene(res(r[7]), 'No se cerró ninguno', `${nombre}: y avisa que no cerró ninguno`);
  contiene(res(r[8]), 'Línea 1', `${nombre}: aunque la mala sea la primera`);
  eq(res(r[9]), 1, `${nombre}: todo o nada: sigue cerrado solo el que ya estaba`);

  // 5. Cierre válido de varios: datos, quién, cuándo, auditoría, cadena; y no se puede repetir
  r = await F([
    CERRAR('admin', VALIDAS, `  ${MOTIVO}\n`),
    ESTADO_ENT(1),
    ESTADO_ENT(2),
    ESTADO_ENT(4),
    LEER(`select concat_ws('|', estado, orfeo_salida, fecha_cierre = public.hoy_colombia(), coalesce(soporte_path, '-'))
            as v from public.requerimientos where id = '${RM}'`),
    LEER(`select concat_ws('|', count(*), count(*) filter (where cierre_orfeo_motivo = '${MOTIVO}'
             and cierre_orfeo_por = '${U.admin[0]}' and cierre_orfeo_por_email like 'admin.%' and cierre_orfeo_at is not null))
            as v from public.requerimientos where cierre_orfeo_at is not null`),
    LEER(`select concat_ws('|', usuario = '${U.admin[0]}', cambios -> 'estado' ->> 'de', cambios -> 'estado' ->> 'a',
                 coalesce(cambios -> 'orfeo_salida' ->> 'de', 'nulo'), cambios -> 'orfeo_salida' ->> 'a',
                 cambios -> 'fecha_cierre' ->> 'a', cambios -> 'cierre_orfeo_motivo' ->> 'a')
            as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE'
             and registro_id = (select id::text from public.requerimientos where split_part(hist_key, '|', 2) = '${ENT(1)}')
           order by id desc limit 1`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`),
    LEER(`select count(*)::int as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE'
             and cambios ? 'cierre_orfeo_motivo'`),
    CERRAR('admin', [LISTA[0]]),
    LEER(`select concat_ws('|', current_setting('req.interno', true), current_setting('req.cerrar_orfeo', true)) as v`),
    // Tras cerrar con ORFEO, en la MISMA transacción, una escritura directa sigue rechazada (las marcas se apagaron)
    ['admin', `update public.requerimientos set estado = 'abierto', orfeo_salida = null, fecha_cierre = null where id = '${RM}' returning 1`],
    ['admin', `update public.requerimientos set cierre_orfeo_motivo = 'Motivo escrito a mano' where id = '${RM}' returning 1`]
  ]);
  const cerr = res(r[0]);
  eq([cerr.cerrados, cerr.requerimientos.map(x => x.salida)], [4, [SAL(1), SAL(2), SAL(4), SAL(10)]],
    `${nombre}: el Super administrador con código cierra los 4 en un solo paso (${JSON.stringify(cerr)})`);
  eq(res(r[1]), `cerrado|${SAL(1)}|2024-04-10|-|-`, `${nombre}: con su radicado de respuesta, la fecha de la línea y SIN PDF`);
  contiene(res(r[2]), `cerrado|${SAL(2)}|`, `${nombre}: el segundo, cerrado`);
  contiene(res(r[3]), `cerrado|${SAL(4)}|`, `${nombre}: el del ORFEO con un solo abierto, cerrado`);
  eq(res(r[4]), `cerrado|${SAL(10)}|t|-`, `${nombre}: el registrado en la app, cerrado con la fecha de hoy y sin PDF`);
  eq(res(r[5]), '4|4', `${nombre}: la base anota el motivo (sin espacios a los lados), quién y cuándo en los 4`);
  eq(res(r[6]), `t|abierto|cerrado|nulo|${SAL(1)}|2024-04-10|${MOTIVO}`,
    `${nombre}: la auditoría guarda quién, el antes, el después y el motivo`);
  eq(res(r[7]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);
  eq(res(r[8]), 4, `${nombre}: un registro de auditoría por cada cierre`);
  contiene(res(r[9]), 'Ya está cerrado', `${nombre}: no se puede cerrar dos veces`);
  eq(res(r[10]), '|', `${nombre}: las dos marcas quedan vacías al terminar la función`);
  contiene(res(r[11]), 'Cerrar con respuesta', `${nombre}: reabrir a mano lo sigue rechazando la guarda del 39`);
  contiene(res(r[12]), '«Cerrar con ORFEO»', `${nombre}: escribir el motivo del cierre con ORFEO a mano se rechaza`);

  // 6. La carga del Excel y la siembra NO reabren, no pisan ni duplican lo cerrado así
  r = await F([
    CERRAR('admin', [LISTA[0], LISTA[1]]),
    // Otra carga con el MISMO Excel (los casos siguen «Sin respuesta» en el Excel de Control Interno)
    ['admin', `select (public.cargar_historico($1::jsonb) ->> 'abiertos_nuevos')::int as v`, [JSON.stringify(excel(d))]],
    ESTADO_ENT(1),
    ESTADO_ENT(2),
    LEER(`select count(*)::int as v from public.requerimientos where split_part(hist_key, '|', 2) in ('${ENT(1)}', '${ENT(2)}')`),
    // Otra carga en la que el Excel ya los trae respondidos
    ['admin', `select (public.cargar_historico($1::jsonb) ->> 'abiertos_retirados')::int as v`,
      [JSON.stringify(excel(d, { 1: 'A tiempo', 2: 'Tardía' }))]],
    ESTADO_ENT(1),
    ESTADO_ENT(2),
    ['admin', `select public.sembrar_desde_historico() as v`],
    LEER(`select count(*)::int as v from public.requerimientos where split_part(hist_key, '|', 2) in ('${ENT(1)}', '${ENT(2)}')`),
    LEER(`select count(*)::int as v from public.requerimientos where cierre_orfeo_at is not null and estado = 'cerrado'`)
  ]);
  eq(res(r[1]), 0, `${nombre}: la carga del mismo Excel no siembra de nuevo los cerrados con ORFEO`);
  eq(res(r[2]), `cerrado|${SAL(1)}|2024-04-10|-|-`, `${nombre}: tras la carga, el 1 sigue cerrado con su ORFEO`);
  contiene(res(r[3]), `cerrado|${SAL(2)}|`, `${nombre}: tras la carga, el 2 sigue cerrado con su ORFEO`);
  eq(res(r[4]), 2, `${nombre}: sin duplicados`);
  eq(res(r[5]), 0, `${nombre}: una carga que ya los trae respondidos no retira (no borra) los cerrados`);
  eq(res(r[6]), `cerrado|${SAL(1)}|2024-04-10|-|-`, `${nombre}: y el 1 sigue igual`);
  contiene(res(r[7]), `cerrado|${SAL(2)}|`, `${nombre}: y el 2 sigue igual`);
  eq(res(r[8]), 0, `${nombre}: sembrar de nuevo no agrega nada`);
  eq(res(r[9]), 2, `${nombre}: siguen siendo 2`);
  eq(res(r[10]), 2, `${nombre}: con su cierre con ORFEO`);

  // 7. Reabrir (63) uno cerrado así, y cerrarlo otra vez con ORFEO por su id
  r = await F([
    CERRAR('admin', [LISTA[0]]),
    ['admin', `select true as v from public.reabrir_requerimiento((select id from public.requerimientos
                 where split_part(hist_key, '|', 2) = '${ENT(1)}'), 'Se cerró con la respuesta de otro oficio')`],
    ESTADO_ENT(1),
    ['admin', `select public.cerrar_con_orfeo(jsonb_build_array(jsonb_build_object('id', (select id from public.requerimientos
                 where split_part(hist_key, '|', 2) = '${ENT(1)}'), 'salida', '${SAL(1)}', 'fecha', '2024-04-12')),
                 'La respuesta correcta según ORFEO') ->> 'cerrados' as v`],
    ESTADO_ENT(1),
    LEER(`select cierre_orfeo_motivo as v from public.requerimientos where split_part(hist_key, '|', 2) = '${ENT(1)}'`)
  ]);
  eq(res(r[1]), true, `${nombre}: uno cerrado con ORFEO se reabre con «Reabrir»`);
  eq(res(r[2]), 'abierto|-|-|-|-', `${nombre}: y queda abierto`);
  eq(res(r[3]), '1', `${nombre}: y se cierra otra vez con ORFEO, por su id (desde su detalle)`);
  eq(res(r[4]), `cerrado|${SAL(1)}|2024-04-12|-|-`, `${nombre}: con la respuesta y la fecha nuevas`);
  eq(res(r[5]), 'La respuesta correcta según ORFEO', `${nombre}: y el motivo nuevo`);

  // 8. Llamadas directas (sin la función): las columnas están protegidas; lo demás, como antes
  r = await F([
    ['admin', `update public.requerimientos set cierre_orfeo_por = '${U.admin[0]}' where id = '${RM}' returning 1`],
    ['admin', `update public.requerimientos set cierre_orfeo_por_email = 'otro@ficticio.test' where id = '${RM}' returning 1`],
    ['admin', `update public.requerimientos set cierre_orfeo_at = now() where id = '${RM}' returning 1`],
    ['admin', `insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                 cierre_orfeo_motivo, cierre_orfeo_por, cierre_orfeo_at, cierre_orfeo_nota) values ('2026EE000771', 2026, ${d.ENTE},
                 ${d.DEP.A}, 'PRUEBA 70 nuevo', '2026-11-02', '2026-11-20', 'Motivo inventado al crear', '${U.ci[0]}', now(),
                 'Nota inventada al crear')
               returning (cierre_orfeo_motivo is null and cierre_orfeo_por is null and cierre_orfeo_at is null
                 and cierre_orfeo_nota is null) as v`],
    ['admin', `update public.requerimientos set escalado_at = now() where id = '${RM}' returning 1`],
    ['sql', `update public.requerimientos set cierre_orfeo_motivo = 'Desde el SQL Editor' where id = '${RM}' returning 1`],
    // cerrar con PDF (47) sigue igual
    ['enlA', `select (c.estado = 'cerrado') as v from public.cerrar_requerimiento($1, $2, $3, $4, $5) c`,
      [RM, SAL(20), '2024-04-01', '2024/2024EE000070_1.pdf', 'b'.repeat(64)]],
    // Validador PR #288: el motivo y la nota tampoco se escriben a mano con usuario
    ['admin', `update public.requerimientos set cierre_orfeo_motivo = 'Motivo escrito a mano' where id = '${RM}' returning 1`],
    ['admin', `update public.requerimientos set cierre_orfeo_nota = 'Nota escrita a mano' where id = '${RM}' returning 1`]
  ]);
  for (const i of [7, 8]) contiene(res(r[i]), '«Cerrar con ORFEO»', `${nombre}: motivo o nota del cierre con ORFEO a mano (${i})`);
  for (const i of [0, 1, 2]) contiene(res(r[i]), '«Cerrar con ORFEO»', `${nombre}: escribir a mano una columna del cierre con ORFEO (${i})`);
  eq(res(r[3]), true, `${nombre}: al registrar uno nuevo, las columnas del cierre con ORFEO quedan vacías`);
  eq(res(r[4]), 1, `${nombre}: el Super administrador sigue cambiando lo que no es del cierre (escalado), como antes`);
  eq(res(r[5]), 1, `${nombre}: sin usuario (SQL Editor) se cambia como antes`);
  contiene(res(r[6]), 'PDF del soporte no es válido', `${nombre}: el cierre con PDF sigue con sus reglas del 47 (PDF ya usado)`);

  // 8b. SIN usuario (SQL Editor o conector, como postgres; o service_role), como el 57: cierra sin revisar el rol, con el
  // mismo motivo obligatorio; la auditoría queda como «sistema» y hay un evento 'script-70'. Por la API sin usuario, no.
  r = await F([
    REVISAR('apiSinUsuario', UNA),
    CERRAR('apiSinUsuario', UNA),
    CERRAR('sql', UNA, ''),
    CERRAR('sql', UNA, '   corto   '),
    CERRAR('sql', [...UNA, LISTA[2]]),
    LEER(`select count(*)::int as v from public.eventos_sistema where origen = 'script-70'`),
    REVISAR('sql', LISTA),
    CERRAR('sql', [LISTA[0], LISTA[14]]),
    ESTADO_ENT(1),
    LEER(`select concat_ws('|', cierre_orfeo_motivo, coalesce(cierre_orfeo_por::text, 'nulo'), cierre_orfeo_por_email,
                 cierre_orfeo_at is not null) as v from public.requerimientos where id = '${RM}'`),
    LEER(`select string_agg(usuario, ',' order by id) as v from public.audit_log where tabla = 'requerimientos'
             and accion = 'UPDATE' and cambios ? 'cierre_orfeo_motivo'`),
    LEER(`select concat_ws('|', count(*), max(nivel), max(usuario), max((detalle ->> 'cerrados')::int),
                 max(detalle ->> 'motivo')) as v from public.eventos_sistema where origen = 'script-70'`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`),
    CERRAR('servicio', [LISTA[1]]),
    ESTADO_ENT(2),
    CERRAR('apiSinUsuario', UNA, '')
  ]);
  contiene(res(r[0]), 'Sin sesión', `${nombre}: por la API sin usuario (authenticated) no se revisa`);
  contiene(res(r[1]), 'Sin sesión', `${nombre}: por la API sin usuario (authenticated) no se cierra`);
  contiene(res(r[2]), 'Escriba el motivo del cierre con ORFEO', `${nombre}: sin usuario el motivo también es obligatorio`);
  contiene(res(r[3]), 'mínimo 10 caracteres', `${nombre}: sin usuario, motivo corto rechazado`);
  contiene(res(r[4]), 'No se cerró ninguno', `${nombre}: sin usuario también es todo o nada`);
  eq(res(r[5]), 0, `${nombre}: lo rechazado no deja evento`);
  eq(res(r[6])?.validas, 4, `${nombre}: sin usuario la revisión da lo mismo que con la Super administradora`);
  eq(res(r[7])?.cerrados, 2, `${nombre}: sin usuario (SQL Editor) cierra`);
  eq(res(r[8]), `cerrado|${SAL(1)}|2024-04-10|-|-`, `${nombre}: con su radicado y sin PDF`);
  eq(res(r[9]), `${MOTIVO}|nulo|sistema|true`.replace('|true', '|t'), `${nombre}: quién = «sistema», con el motivo y la hora`);
  eq(res(r[10]), 'sistema,sistema', `${nombre}: la auditoría lo anota como «sistema»`);
  eq(res(r[11]), `1|info|sistema|2|${MOTIVO}`, `${nombre}: queda un evento 'script-70' con cuántos cerró y el motivo`);
  eq(res(r[12]), 0, `${nombre}: la cadena de auditoría sigue íntegra`);
  eq(res(r[13])?.cerrados, 1, `${nombre}: service_role (sin usuario) también puede`);
  contiene(res(r[14]), `cerrado|${SAL(2)}|`, `${nombre}: y quedó cerrado`);
  contiene(res(r[15]), 'Sin sesión', `${nombre}: por la API sin usuario se rechaza antes de mirar el motivo`);

  // 9. Reversa
  const vd = (await d.exec(DESHACER)).at(-1).rows[0];
  eq(booleanos(vd), { columnas_protegidas: true, sin_permiso_app: true }, `${nombre}: la reversa quita el permiso y deja la guarda activa`);
  const ld = (await d.exec(LECTURA)).at(-1).rows[0];
  eq([ld.estado, ld.guarda_cierre_orfeo, ld.funciones_70], ['revertido (deshacer_70)', true, true], `${nombre}: lectura previa tras la reversa`);
  r = await F([
    CERRAR('admin', UNA),
    REVISAR('admin', UNA),
    ['admin', `update public.requerimientos set cierre_orfeo_motivo = 'Motivo falso durante la reversa' where id = '${RM}' returning 1`],
    ESTADO_ENT(1)
  ]);
  contiene(res(r[0]), 'permission denied', `${nombre}: tras la reversa la app no puede cerrar con ORFEO`);
  contiene(res(r[1]), 'permission denied', `${nombre}: ni revisar`);
  contiene(res(r[2]), '«Cerrar con ORFEO»', `${nombre}: tras la reversa las columnas siguen protegidas`);
  eq(res(r[3]), 'abierto|-|-|-|-', `${nombre}: y nada se cerró`);
  await d.exec('alter table public.requerimientos disable trigger trg_req_z70_cierre_orfeo');
  eq(booleanos((await d.exec(DESHACER)).at(-1).rows[0]), { columnas_protegidas: true, sin_permiso_app: true },
    `${nombre}: la reversa enciende la guarda apagada`);
  ok(Object.values(booleanos((await d.exec(SCRIPT)).at(-1).rows[0])).every(x => x === true), `${nombre}: el 70 se vuelve a ejecutar tras la reversa`);
  r = await F([CERRAR('admin', UNA)]);
  eq(res(r[0])?.cerrados, 1, `${nombre}: y el cierre con ORFEO vuelve a funcionar`);
  await d.close();
}

// Sin el 62, el 63 y el 65: el 70 instala y cierra igual (no depende de ellos)
{
  const d = await base({ sin6263: true });
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  ok(Object.values(booleanos(v)).every(x => x === true), 'sin el 62, 63 y 65: el 70 instala con su verificación en true');
  const r = await flujo(d, [CERRAR('admin', [{ entrada: ENT(1), salida: SAL(1) }])]);
  eq(res(r[0])?.cerrados, 1, 'sin el 62, 63 y 65: cierra');
  await d.close();
}

// Protección: en cada caso el 70 se detiene sin crear las funciones
{
  const d = await abrirPglite('script 70');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(instaladorSin(['24', '70', '71']));
  const casos = [
    ['sin la guarda del 39', 'alter table public.requerimientos disable trigger trg_req_cierre_guard;', /trg_req_cierre_guard, script 39/,
      'alter table public.requerimientos enable trigger trg_req_cierre_guard;'],
    [
      'disparador ajeno',
      `create function public.otra_guarda_70() returns trigger language plpgsql as $f$ begin return new; end $f$;
       create trigger trg_req_z70_cierre_orfeo before update on public.requerimientos for each row execute function public.otra_guarda_70();`,
      /disparador trg_req_z70_cierre_orfeo que no es el de este script/,
      `alter table public.requerimientos disable trigger trg_req_z70_cierre_orfeo;
       alter trigger trg_req_z70_cierre_orfeo on public.requerimientos rename to trg_ajeno_apagado_70;`
    ],
    ['columna con otro tipo', 'alter table public.requerimientos add column cierre_orfeo_motivo integer;', /cierre con ORFEO con otro tipo/,
      'alter table public.requerimientos rename column cierre_orfeo_motivo to ajena_70;'],
    ['guarda del cierre que no es la del 39',
      `create or replace function public.req_cierre_guard() returns trigger language plpgsql as $f$ begin return new; end $f$;`,
      /no reconoce la marca req\.interno/, null]
  ];
  for (const [caso, preparar, esperado, limpiar] of casos) {
    await d.exec(preparar);
    let error = '';
    try { await d.exec(SCRIPT); } catch (e) { error = e.message; await d.exec('rollback'); }
    ok(esperado.test(error), `protección (${caso}): el 70 se detiene (${error})`);
    eq((await d.query(`select to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is null as v`)).rows[0].v, true,
      `protección (${caso}): no creó la función`);
    if (limpiar) await d.exec(limpiar);
  }
  await d.close();
}

// 11. Lote grande, como la lista real (64 pares al 29-dic-2026; aquí 70 FICTICIOS de la vigencia 2025): un solo llamado
// sin usuario (SQL Editor) los revisa y los cierra todos, con un solo evento 'script-70' y la cadena íntegra.
{
  const d = await base();
  await d.exec(SCRIPT);
  const VIG25 = 2025;
  const N = 70;
  const filas = Array.from({ length: N }, (_, i) => ({
    vigencia: VIG25, hoja_excel: 'CONTROL', radicacion_ente: `OF-70-L${i}`, ente: d.ENTE_N, orfeo_entrada: ENT(1000 + i),
    fecha_recibo: '2025-03-03', organismo: i % 2 ? d.ORG.A : d.ORG.B, tipo_organismo: 'Secretaría',
    asunto: `PRUEBA 70 · lote ${i}`, termino_dias_habiles: 15, fecha_maxima: '2025-03-24', orfeo_respuesta: null,
    fecha_respuesta: null, respondio: 'No', tardia: 'No aplica', oportunidad: 'Sin respuesta (vencida)',
    retraso_dias_habiles: null, dias_habiles_responder: null, estado_excel: null, observaciones: null, fila_excel: i + 1
  }));
  // Dos ORFEO de entrada en el mismo campo, separados por « - » (forma real de hist_key: «2025|<o1> - <o2>|…»):
  // D(1)-D(2) están en un solo abierto (se encuentra por cualquiera); D(3) está en DOS abiertos (ambiguo).
  const D = k => `92000000000000${String(k).padStart(4, '0')}`;
  const doble = (k, orfeo, org) => ({ ...filas[0], radicacion_ente: `OF-70-D${k}`, orfeo_entrada: orfeo, organismo: org,
    asunto: `PRUEBA 70 · doble ${k}`, fila_excel: 900 + k });
  await d.query('select public.cargar_historico($1::jsonb)', [
    JSON.stringify({ vigencias: [VIG25], archivos: ['lote_ficticio_2025.xlsx'], corte: '2025-12-31', filas: [...filas,
      doble(1, `${D(1)} - ${D(2)}`, d.ORG.A), doble(2, `${D(3)} - ${D(4)}`, d.ORG.A), doble(3, D(3), d.ORG.B)] })
  ]);
  const rd = await flujo(d, [
    REVISAR('sql', [{ entrada: D(2), salida: SAL(6001) }, { entrada: D(3), salida: SAL(6002) }, { entrada: D(4), salida: SAL(6003) }]),
    CERRAR('sql', [{ entrada: D(2), salida: SAL(6001) }, { entrada: D(3), salida: SAL(6002) }]),
    CERRAR('sql', [{ entrada: D(1), salida: SAL(6001) }]),
    LEER(`select concat_ws('|', estado, orfeo_salida) as v from public.requerimientos where asunto = 'PRUEBA 70 · doble 1'`),
    REVISAR('sql', [{ entrada: `${D(1)} - ${D(2)}`, salida: SAL(6001) }])
  ]);
  eq(res(rd[0])?.lineas.map(l => l.estado), ['lista', 'ambiguo', 'lista'],
    'dos ORFEO en un campo: se encuentra por el 2.º número; el que está en dos abiertos es «ambiguo»');
  eq(res(rd[0])?.lineas[0].asunto, 'PRUEBA 70 · doble 1', 'dos ORFEO: encuentra el requerimiento correcto');
  contiene(res(rd[1]), 'No se cerró ninguno', 'dos ORFEO: con un par ambiguo el lote no se aplica');
  eq(res(rd[2])?.cerrados, 1, 'dos ORFEO: también se encuentra por el 1.er número y se cierra');
  eq(res(rd[3]), `cerrado|${SAL(6001)}`, 'dos ORFEO: queda cerrado con su respuesta');
  eq(res(rd[4])?.lineas[0].estado, 'no_encontrado', 'dos ORFEO: el campo entero no se toma como un ORFEO de entrada');

  // SIN radicado de salida (respondido en ORFEO como anexo; decisión de Erika del 30-dic-2026): salida 'SIN_RADICADO' y
  // una nota propia por línea, obligatoria. Queda orfeo_salida nulo y la nota en su columna y en la auditoría.
  const NOTA = 'Respondido en ORFEO como anexo, sin radicado de salida (anexo ficticio)';
  const ra = await flujo(d, [
    REVISAR('admin', [{ entrada: ENT(1000), salida: 'SIN_RADICADO', nota: NOTA }, { entrada: ENT(1001), salida: 'SIN_RADICADO' },
      { entrada: ENT(1002), salida: 'sin_radicado', nota: ' corta ' }, { entrada: ENT(1003), salida: SAL(7001) },
      { entrada: ENT(1004), salida: 'SIN_RADICADO', nota: 'x'.repeat(1001) }]),
    CERRAR('admin', [{ entrada: ENT(1000), salida: 'SIN_RADICADO', nota: NOTA }, { entrada: ENT(1001), salida: 'SIN_RADICADO' }]),
    CERRAR('admin', [{ entrada: ENT(1000), salida: 'SIN_RADICADO', nota: NOTA }, { entrada: ENT(1005), salida: 'SIN_RADICADO', nota: NOTA },
      { entrada: ENT(1003), salida: SAL(7001) }]),
    LEER(`select concat_ws('|', estado, coalesce(orfeo_salida, 'nulo'), fecha_cierre is not null, coalesce(soporte_path, '-'),
                 cierre_orfeo_nota, cierre_orfeo_motivo is not null) as v from public.requerimientos where asunto = 'PRUEBA 70 · lote 0'`),
    LEER(`select count(*)::int as v from public.audit_log where tabla = 'requerimientos' and accion = 'UPDATE'
             and cambios ? 'cierre_orfeo_nota' and cambios -> 'cierre_orfeo_nota' ->> 'a' = '${NOTA}'`),
    LEER(`select coalesce(cierre_orfeo_nota, 'nula') as v from public.requerimientos where asunto = 'PRUEBA 70 · lote 3'`),
    ['admin', `update public.requerimientos set cierre_orfeo_nota = 'Nota inventada a mano' where asunto = 'PRUEBA 70 · lote 6' returning 1`],
    LEER(`with m as (select set_config('req.interno', '1', true) as x)
          update public.requerimientos set estado = 'cerrado', fecha_cierre = '2025-04-01' from m
           where asunto = 'PRUEBA 70 · lote 7' returning 1 as v`),
    LEER(`with m as (select set_config('req.interno', '1', true) as x)
          update public.requerimientos set estado = 'cerrado', fecha_cierre = '2025-04-01', cierre_orfeo_nota = 'Nota desde el SQL Editor'
            from m where asunto = 'PRUEBA 70 · lote 8' returning 1 as v`),
    ['admin', `select 1 as v from public.reabrir_requerimiento((select id from public.requerimientos where asunto = 'PRUEBA 70 · lote 0'),
               'Se cerró sin radicado por error')`],
    LEER(`select concat_ws('|', estado, coalesce(orfeo_salida, 'nulo'), fecha_cierre is null) as v from public.requerimientos
           where asunto = 'PRUEBA 70 · lote 0'`),
    CERRAR('sql', [{ entrada: ENT(1010), salida: 'SIN_RADICADO', nota: NOTA }]),
    LEER(`select concat_ws('|', count(*), max((detalle ->> 'sin_radicado')::int)) as v from public.eventos_sistema where origen = 'script-70'`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`),
    REVISAR('admin', [{ entrada: ENT(1004), salida: '123456789' }, { entrada: ENT(1004), salida: '1'.repeat(21) }])
  ]);
  const rev = res(ra[0]);
  eq(rev?.lineas.map(l => l.estado), ['lista', 'nota_faltante', 'nota_faltante', 'lista', 'nota_faltante'],
    'sin radicado: la nota es obligatoria (falta, corta o de más de 1000), «sin_radicado» en minúsculas también vale');
  eq([rev?.validas, rev?.sin_radicado], [2, 1], 'sin radicado: la revisión cuenta aparte los que se cierran sin radicado');
  eq([rev?.lineas[0].salida, rev?.lineas[0].sin_radicado, rev?.lineas[0].nota], [null, true, NOTA],
    'sin radicado: la vista previa muestra la salida vacía, la marca y la nota');
  eq([rev?.lineas[3].salida, rev?.lineas[3].sin_radicado], [SAL(7001), false], 'con radicado: igual que antes');
  contiene(res(ra[1]), 'No se cerró ninguno', 'sin radicado: una línea sin nota y el lote no se aplica (todo o nada)');
  eq([res(ra[2])?.cerrados, res(ra[2])?.sin_radicado], [3, 2], 'sin radicado: en el mismo lote, 2 sin radicado y 1 con radicado');
  eq(res(ra[3]), `cerrado|nulo|t|-|${NOTA}|t`, 'sin radicado: cerrado, ORFEO de salida nulo, fecha de hoy, sin PDF, nota y motivo');
  eq(res(ra[4]), 2, 'sin radicado: la nota de cada una de las dos líneas queda en la auditoría');
  eq(res(ra[5]), 'nula', 'con radicado y sin nota: la columna nota queda vacía');
  eq(res(ra[ra.length - 1])?.lineas.map(l => l.estado), ['salida_mal_escrita', 'salida_mal_escrita'],
    'el radicado de respuesta debe tener de 10 a 20 dígitos (9 o 21 dígitos no sirven)');
  contiene(res(ra[6]), '«Cerrar con ORFEO»', 'sin radicado: la nota no se escribe a mano por la API');
  contiene(res(ra[7]), 'debe tener la nota del cierre', 'sin radicado: ni siquiera desde el SQL Editor se cierra sin radicado y sin nota (la regla 01 no lo impedía)');
  eq(res(ra[8]), 1, 'sin radicado: desde el SQL Editor, con nota, la base lo acepta');
  eq(res(ra[9]), 1, 'sin radicado: «Reabrir» (63) funciona igual con uno cerrado sin radicado');
  eq(res(ra[10]), 'abierto|nulo|t', 'sin radicado: reabierto queda abierto, sin ORFEO y sin fecha de cierre');
  eq(res(ra[11])?.cerrados, 1, 'sin radicado: también sin usuario (SQL Editor)');
  eq(res(ra[12]), '1|1', "sin radicado: el evento 'script-70' cuenta los cerrados sin radicado");
  eq(res(ra[13]), 0, 'sin radicado: la cadena de auditoría sigue íntegra');
  const LOTE = filas.map((f, i) => ({ entrada: f.orfeo_entrada, salida: SAL(5000 + i) }));
  const r = await flujo(d, [
    LEER(`select count(*)::int as v from public.requerimientos where vigencia = ${VIG25} and estado = 'abierto'
            and asunto like 'PRUEBA 70 · lote %'`),
    REVISAR('sql', LOTE),
    CERRAR('sql', LOTE),
    LEER(`select count(*)::int as v from public.requerimientos where vigencia = ${VIG25} and estado = 'cerrado'
            and soporte_path is null and cierre_orfeo_por_email = 'sistema'`),
    LEER(`select concat_ws('|', count(*), max((detalle ->> 'cerrados')::int)) as v from public.eventos_sistema
           where origen = 'script-70'`),
    LEER(`select (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as ant from public.audit_log) x
                   where x.ant is not null and x.prev_hash <> x.ant)::int as v`)
  ]);
  eq(res(r[0]), N, `lote: ${N} abiertos ficticios sembrados por el Excel`);
  eq(res(r[1])?.validas, N, `lote: la revisión da las ${N} líneas como válidas`);
  eq(res(r[2])?.cerrados, N, `lote: un solo llamado sin usuario cierra los ${N}`);
  eq(res(r[3]), N, `lote: los ${N} quedan cerrados, sin PDF y como «sistema»`);
  eq(res(r[4]), `1|${N}`, `lote: un solo evento 'script-70' con ${N} cerrados`);
  eq(res(r[5]), 0, `lote: la cadena de auditoría sigue íntegra`);
  await d.close();
}
console.log(`OK script 70: ${n} verificaciones`);
