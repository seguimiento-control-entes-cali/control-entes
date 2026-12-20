/* Script 43 («Registrar la suscripción»: nombre y cargo de quien firmó el plan; decisión de Erika del 5-dic-2026, brecha B1
   de docs/datic/MATRIZ_PERMISOS_ROLES.md) en un PostgreSQL real (PGlite), sin Supabase y con datos inventados.
     antes : el instalador SIN el 43 (la base de hoy): se REPRODUCE la brecha (Control Interno pasa el plan a «en
             ejecución» y no queda quién firmó: la columna ni existe);
     con43 : el instalador completo: reglas por rol, H1 primero, datos obligatorios, quién registró lo anota la base,
             planes de antes sin firmante siguen funcionando, funciones del módulo y SQL Editor pasan como antes.
   Además: verificación, repetición (idempotente), reversa (desactiva el disparador) y volver a aplicar, la verificación
   del 40 sigue en true, mutación (sin el disparador la batería falla), protecciones que detienen el script sin cambiar
   nada y lectura previa. Los roles se simulan como en tests/activar-solo-por-funcion-48.test.mjs: «set local role
   authenticated» y request.jwt.claim.sub. Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta, ejecutarYVerificar } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 43 (registrar la suscripción)');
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
  admin: ['00000000-0000-4000-8000-0000000043a1', 'admin', null],
  ci: ['00000000-0000-4000-8000-0000000043a2', 'control_interno', null],
  secA: ['00000000-0000-4000-8000-0000000043a3', 'secretario', 'A'],
  alc: ['00000000-0000-4000-8000-0000000043a4', 'alcalde', null]
};
const PLAN = '00000000-0000-4000-8000-0000000043b1'; // en formulación, todo validado (cumple H1)
const PLAN2 = '00000000-0000-4000-8000-0000000043b2'; // en formulación, hallazgo sin validar (no cumple H1)
const LEG = '00000000-0000-4000-8000-0000000043b3'; // plan de antes: ya en ejecución, sin firmante
const H1ID = '00000000-0000-4000-8000-0000000043c1';
const H2ID = '00000000-0000-4000-8000-0000000043c2';
const H3ID = '00000000-0000-4000-8000-0000000043c3';
const SCRIPT_43 = leerScript('43_registrar_suscripcion.sql');
const DESHACER_43 = leerConsulta('deshacer_43.sql');
const LECTURA_43 = leerConsulta('lectura_previa_43.sql');
const VERIF_40 = leerScript('40_suscribir_y_autovalidacion.sql').split(/\ncommit;\n/).pop();
const HUELLA_43 = '5fb8d024ab3cd656dbecd9e22473ad78';
const HUELLA = String.raw`md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))`;
const NOMBRE = 'Nombre Ficticio Firmante';
const CARGO = 'Alcalde Distrital (ficticio)';

/* ---- Bases ---- */
async function nuevaBase(modo) {
  const d = await abrirPglite('script 43 (' + modo + ')');
  // Sin el 51 (dos firmas y plan firmado, que requiere el 43 y que exige más al registrar un PM_01): esta prueba mira
  // solo el 43; lo del 51 está en tests/suscripcion-dos-firmas-51.test.mjs.
  await d.exec(modo === 'antes' ? instaladorSin(['43', '51', '55', '60']) : instaladorSin(['51', '60']));
  const deps = (await d.query('select id from public.dependencias order by id limit 1')).rows;
  d.DEP = { A: deps[0].id };
  for (const [clave, [uid, rol, dep]] of Object.entries(U)) {
    await d.query('insert into auth.users (id, email) values ($1, $2)', [uid, `${clave.toLowerCase()}.ficticio@cali.gov.co`]);
    await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [
      uid,
      rol,
      dep ? d.DEP[dep] : null
    ]);
  }
  return d;
}

/* Planes ficticios (sin usuario, como el SQL Editor): se crean dentro de la transacción de cada flujo. */
const PREPARAR = [
  ['sql', `insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
           values ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio del 43', '2026-01-15', 'formulacion'),
                  ('${PLAN2}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio del 43 (2)', '2026-01-15', 'formulacion'),
                  ('${LEG}', 'PM_01_CGSC', 'Contraloría ficticia', 'Ejercicio ficticio de antes', '2025-06-01', 'en_ejecucion')`],
  ['sql', `insert into public.pm_hallazgos (id, plan_id, numero, descripcion)
           values ('${H1ID}', '${PLAN}', '1', 'Hallazgo ficticio'), ('${H2ID}', '${PLAN2}', '1', 'Hallazgo ficticio'),
                  ('${H3ID}', '${LEG}', '1', 'Hallazgo ficticio')`],
  ['sql', `update public.pm_hallazgos set formulacion_estado = 'validado' where id in ('${H1ID}', '${H3ID}')`],
  ['sql', `insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
           values ('${PLAN}', '${H1ID}', 'Acción ficticia', '2026-02-01', '2026-12-31'),
                  ('${PLAN2}', '${H2ID}', 'Acción ficticia', '2026-02-01', '2026-12-31'),
                  ('${LEG}', '${H3ID}', 'Acción ficticia', '2025-07-01', '2026-12-31')`]
];

/* ---- Pasos: [quien, sql]. quien = clave de U o 'sql' (postgres, como el SQL Editor, sin usuario). Todo en UNA
        transacción que se deshace; cada paso en su savepoint. ---- */
async function flujo(d, pasos) {
  const res = [];
  await d.exec('begin');
  try {
    for (const [quien, sql] of [...PREPARAR, ...pasos]) {
      await d.exec('savepoint paso');
      try {
        const uid = U[quien]?.[0] ?? '';
        await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        await d.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ aal: 'aal2' }) : '']);
        if (uid) await d.exec('set local role authenticated');
        const r = await d.query(sql);
        res.push({ filas: r.rows, cambiadas: r.affectedRows ?? 0 });
        await d.exec('reset role');
        await d.exec('release savepoint paso');
      } catch (e) {
        await d.exec('rollback to savepoint paso');
        await d.exec('reset role');
        res.push({ error: e.message, codigo: e.code });
      }
    }
  } finally {
    await d.exec('rollback');
  }
  for (let i = 0; i < PREPARAR.length; i++) assert.ok(!res[i].error, `preparar ${i}: ${res[i].error}`);
  return res.slice(PREPARAR.length);
}

let modoBase = 'con43';
function chk(nombre, r, esp) {
  const bien =
    esp === 'ok'
      ? !r.error
      : esp instanceof RegExp
        ? !!r.error && esp.test(r.error)
        : typeof esp === 'function'
          ? !!esp(r)
          : false;
  assert.ok(bien, `[${modoBase}] ${nombre}: se esperaba ${esp} y se obtuvo ${JSON.stringify(r)}`);
  n++;
}
const valor = v => r => !r.error && JSON.stringify(Object.values(r.filas[0] ?? {})[0]) === JSON.stringify(v);
const cambio = k => r => !r.error && r.cambiadas === k;
const campo = (id, c) => `select ${c} as v from public.pm_planes where id = '${id}'`;
const SIN_NOMBRE = /^Indique el nombre de quien firmó el plan \(representante legal o su delegado\)$/;
const SIN_CARGO = /^Indique el cargo de quien firmó el plan$/;
const suscribir = (id, extra = '') => `update public.pm_planes set estado = 'en_ejecucion'${extra} where id = '${id}'`;
const conFirmante = (nombre = NOMBRE, cargo = CARGO) =>
  `, suscrito_nombre = '${nombre}', suscrito_cargo = '${cargo}'`;

/* activo = el disparador del 43 está activo (con43 o reaplicado); false = deshecho (reversa). */
async function bateria(d, activo = true) {
  // 1. Datos obligatorios al ENTRAR a ejecución (Control Interno, que es quien registra)
  {
    const r = await flujo(d, [
      ['ci', suscribir(PLAN)],
      ['ci', suscribir(PLAN, `, suscrito_nombre = '${NOMBRE}'`)],
      ['ci', suscribir(PLAN, conFirmante('Ana', CARGO))],
      ['ci', suscribir(PLAN, conFirmante('N'.repeat(201), CARGO))],
      ['ci', suscribir(PLAN, conFirmante(NOMBRE, 'J'))],
      ['ci', suscribir(PLAN, conFirmante() + ', fecha_suscripcion = public.hoy_colombia() + 1')],
      ['ci', `update public.pm_planes set suscripcion_registrada_uid = '${U.ci[0]}' where id = '${PLAN}'`],
      ['ci', `update public.pm_planes set suscripcion_registrada_at = now() where id = '${PLAN}'`],
      ['sql', campo(PLAN, 'estado')]
    ]);
    chk('sin nombre: rechazado', r[0], activo ? SIN_NOMBRE : cambio(1));
    chk('con nombre y sin cargo: rechazado', r[1], activo ? SIN_CARGO : cambio(1));
    chk('nombre de menos de 5 caracteres: rechazado', r[2], activo ? SIN_NOMBRE : cambio(1));
    chk('nombre de más de 200 caracteres: rechazado', r[3], activo ? /hasta 200 caracteres/ : cambio(1));
    chk('cargo de menos de 3 caracteres: rechazado', r[4], activo ? SIN_CARGO : cambio(1));
    chk('fecha de suscripción futura: rechazada', r[5], activo ? /La fecha de suscripción no puede ser futura/ : cambio(1));
    chk('quién registró no se escribe directo', r[6], activo ? /lo anota la base/ : cambio(1));
    chk('cuándo se registró no se escribe directo', r[7], activo ? /lo anota la base/ : cambio(1));
    chk('el plan sigue en formulación tras los rechazos', r[8], valor(activo ? 'formulacion' : 'en_ejecucion'));
  }
  // 1-bis (2.º validador, 8-dic-2026). Tope del CARGO y «fecha no futura» en la hora de COLOMBIA, no la de la sesión:
  // con la zona de la sesión en UTC+14 «mañana en Colombia» sigue siendo futura, y con UTC-12 «hoy en Colombia» se
  // acepta. Si la guarda usara current_date (zona de la sesión), una de las dos falla a cualquier hora del día.
  {
    const r = await flujo(d, [
      ['ci', suscribir(PLAN, conFirmante(NOMBRE, 'C'.repeat(201)))],
      ['sql', `select set_config('timezone', 'Etc/GMT-14', true) as v`],
      ['ci', suscribir(PLAN, conFirmante() + ', fecha_suscripcion = public.hoy_colombia() + 1')],
      ['sql', `select set_config('timezone', 'Etc/GMT+12', true) as v`],
      ['ci', suscribir(PLAN, conFirmante() + ', fecha_suscripcion = public.hoy_colombia()')]
    ]);
    chk('cargo de más de 200 caracteres: rechazado', r[0], activo ? /hasta 200 caracteres/ : cambio(1));
    chk('zona UTC+14: mañana en Colombia sigue siendo futura', r[2], activo ? /La fecha de suscripción no puede ser futura/ : cambio(1));
    chk('zona UTC-12: hoy en Colombia se acepta', r[4], cambio(1));
  }
  // 2. Registrar la suscripción con todo: Control Interno (y el Super administrador como respaldo); la base anota quién y cuándo
  {
    const r = await flujo(d, [
      ['ci', suscribir(PLAN, conFirmante(`  ${NOMBRE}  `, CARGO) + `, radicado_orfeo = '202641000000012'`)],
      ['sql', campo(PLAN, 'estado')],
      ['sql', campo(PLAN, 'suscrito_nombre')],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')],
      ['sql', campo(PLAN, 'suscripcion_registrada_at is not null')],
      ['sql', `select cambios -> 'suscrito_nombre' ->> 'a' as v from public.audit_log
               where tabla = 'pm_planes' and registro_id = '${PLAN}' and accion = 'UPDATE' order by id desc limit 1`],
      // corregir el cargo de un plan suscrito: sí; dejarlo vacío: no; quién registró no cambia al corregir
      ['admin', `update public.pm_planes set suscrito_cargo = 'Alcalde Distrital encargado (ficticio)' where id = '${PLAN}'`],
      ['admin', `update public.pm_planes set suscrito_nombre = '' where id = '${PLAN}'`],
      ['ci', `update public.pm_planes set suscrito_cargo = '   ' where id = '${PLAN}'`],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')],
      // cambiar otra columna (sin tocar el firmante) sigue igual
      ['admin', `update public.pm_planes set observaciones = 'Observación ficticia' where id = '${PLAN}'`],
      // cerrar y reabrir: al reabrir, con el firmante ya puesto, pasa y vuelve a anotar quién registró
      ['ci', `update public.pm_planes set estado = 'cerrado' where id = '${PLAN}'`],
      ['admin', suscribir(PLAN)],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')]
    ]);
    chk('Control Interno registra la suscripción', r[0], cambio(1));
    chk('el plan queda en ejecución', r[1], valor('en_ejecucion'));
    if (activo) {
      chk('el nombre se guarda sin espacios sobrantes', r[2], valor(NOMBRE));
      chk('la base anota quién registró (Control Interno)', r[3], valor(U.ci[0]));
      chk('la base anota cuándo', r[4], valor(true));
      chk('la auditoría guarda el nombre de quien firmó', r[5], valor(NOMBRE));
    }
    chk('corregir el cargo de un plan suscrito', r[6], cambio(1));
    chk('vaciar el nombre de un plan suscrito: rechazado', r[7], activo ? SIN_NOMBRE : cambio(1));
    chk('cargo en blanco de un plan suscrito: rechazado', r[8], activo ? SIN_CARGO : cambio(1));
    if (activo) chk('corregir no cambia quién registró', r[9], valor(U.ci[0]));
    chk('cambiar otra columna del plan suscrito', r[10], cambio(1));
    chk('cerrar el plan', r[11], cambio(1));
    chk('reabrir con el firmante ya puesto (Super administrador, respaldo)', r[12], activo ? cambio(1) : r => !!r);
    if (activo) chk('al reabrir, la base anota al Super administrador', r[13], valor(U.admin[0]));
  }
  // 3. Quién NO registra: la dependencia y el alcalde (RLS: 0 filas); H1 va primero
  {
    const r = await flujo(d, [
      ['secA', suscribir(PLAN, conFirmante())],
      ['alc', suscribir(PLAN, conFirmante())],
      ['sql', campo(PLAN, 'estado')],
      ['ci', suscribir(PLAN2, conFirmante())],
      ['ci', suscribir(PLAN2)]
    ]);
    chk('la dependencia no registra la suscripción (0 filas)', r[0], cambio(0));
    chk('el alcalde no la registra en la app (0 filas)', r[1], cambio(0));
    chk('el plan sigue en formulación', r[2], valor('formulacion'));
    chk('H1: con firmante y un hallazgo sin validar, rechazado por H1', r[3], /^Faltan 1 hallazgo\(s\) por validar por Control Interno: 1\.$/);
    chk('H1 va primero: sin firmante, el mensaje es el de H1', r[4], /^Faltan 1 hallazgo\(s\) por validar/);
  }
  // 4. Planes de antes (en ejecución, sin firmante): se siguen editando; reabrir uno cerrado sí pide el firmante
  {
    const r = await flujo(d, [
      // como «Editar plan» de la 3.0: manda todas las columnas, el firmante vacío sin cambiar
      ['ci', `update public.pm_planes set estado = 'en_ejecucion', fecha_suscripcion = '2025-06-02', observaciones = 'Editado',
              suscrito_nombre = '', suscrito_cargo = '' where id = '${LEG}'`],
      ['admin', `update public.pm_planes set fecha_suscripcion = '2025-06-03' where id = '${LEG}'`],
      ['ci', `update public.pm_planes set estado = 'cerrado' where id = '${LEG}'`],
      ['ci', suscribir(LEG)],
      ['ci', suscribir(LEG, conFirmante())]
    ]);
    chk('plan de antes: editar con el firmante vacío sin cambiarlo', r[0], cambio(1));
    chk('plan de antes: cambiar la fecha de suscripción', r[1], cambio(1));
    chk('plan de antes: cerrarlo', r[2], cambio(1));
    chk('plan de antes: reabrirlo sin firmante, rechazado', r[3], activo ? SIN_NOMBRE : cambio(1));
    chk('plan de antes: reabrirlo con firmante', r[4], cambio(1));
  }
  // 5. Lo que no pasa por la regla: SQL Editor y tareas (sin usuario), funciones del módulo (pm.interno); el alta
  {
    const r = await flujo(d, [
      ['sql', suscribir(PLAN)],
      ['sql', campo(PLAN, 'suscripcion_registrada_uid')],
      ['ci', `update public.pm_planes set estado = 'formulacion' where id = '${PLAN}'`],
      // como una función del módulo (pm.interno = '1'): el initplan pone la marca antes de que corra el disparador
      ['ci', `update public.pm_planes set estado = 'en_ejecucion'
              where id = '${PLAN}' and (select set_config('pm.interno', '1', true)) = '1'`],
      ['sql', `select set_config('pm.interno', '', true) as v`],
      // un plan nuevo con usuario: nace en formulación y sin «quién registró» aunque lo traiga
      ['admin', `insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado,
                   suscrito_nombre, suscrito_cargo, suscripcion_registrada_uid, suscripcion_registrada_at)
                 values ('PM_01_CGSC', 'Contraloría ficticia', 'Plan nuevo ficticio', '2026-03-01', 'formulacion',
                   '${NOMBRE}', '${CARGO}', '${U.admin[0]}', now())
                 returning suscripcion_registrada_uid is null and suscripcion_registrada_at is null as v`]
    ]);
    chk('SQL Editor (sin usuario) pasa sin firmante', r[0], cambio(1));
    chk('SQL Editor: no anota quién registró', r[1], valor(null));
    chk('volver a formulación (para la prueba)', r[2], cambio(1));
    chk('función del módulo (pm.interno) pasa sin firmante', r[3], cambio(1));
    if (activo) chk('alta con usuario: quién registró queda vacío', r[5], valor(true));
  }
}

/* ---- 1. La base de hoy (sin el 43): se reproduce la brecha ---- */
{
  const d = await nuevaBase('antes');
  modoBase = 'antes';
  const r = await flujo(d, [
    ['ci', suscribir(PLAN)],
    ['sql', campo(PLAN, 'estado')],
    ['sql', `select count(*)::int as v from information_schema.columns
             where table_schema = 'public' and table_name = 'pm_planes' and column_name like 'suscri%'`]
  ]);
  chk('antes: Control Interno pasa el plan a «en ejecución» sin decir quién firmó', r[0], cambio(1));
  chk('antes: queda en ejecución', r[1], valor('en_ejecucion'));
  chk('antes: pm_planes no tiene dónde guardar quién firmó (ninguna columna suscri…)', r[2], valor(0));

  /* ---- 2. El 43 sobre la base de hoy: lectura previa, verificación, repetición, reversa y volver a aplicar ---- */
  await d.exec(LECTURA_43);
  ok(true, 'lectura previa antes del 43 sin error');
  const planes = async () =>
    (await d.query(`select count(*)::int as c from public.pm_planes`)).rows[0].c;
  const p0 = await planes();
  const audit0 = (await d.query('select count(*)::int as c from public.audit_log')).rows[0].c;
  const v1 = await ejecutarYVerificar(d, SCRIPT_43);
  eq(Object.values(v1).every(x => x === true), true, `43: todas las columnas de la verificación en true (${JSON.stringify(v1)})`);
  eq(Object.keys(v1).length, 8, '43: la verificación trae 8 columnas');
  eq((await d.query(`select ${HUELLA} as m from pg_proc where proname = 'pm_planes_suscripcion_guard'`)).rows[0].m, HUELLA_43, '43: huella');
  const v2 = await ejecutarYVerificar(d, SCRIPT_43);
  eq(Object.values(v2).every(x => x === true), true, 'repetir el 43: la verificación sigue en true');
  eq((await d.query(`select count(*)::int as c from pg_trigger where tgname = 'trg_pm_suscripcion_registro'`)).rows[0].c, 1, 'repetir el 43: un solo disparador');
  eq(await planes(), p0, 'el 43 no deja planes (las autopruebas se deshacen)');
  eq((await d.query('select count(*)::int as c from public.audit_log')).rows[0].c, audit0, 'el 43 no deja filas de auditoría');
  eq((await d.query(`select count(*)::int as c from public.pm_planes where ejercicio like 'AUTOPRUEBA%'`)).rows[0].c, 0, 'sin restos de AUTOPRUEBA');
  eq((await d.query(`select current_setting('request.jwt.claim.sub', true) as s`)).rows[0].s || '', '', 'la autoprueba deja la sesión sin usuario');
  // (las huellas de funciones del 40 las cambiaron después el 44 y el 47; aquí interesan las del disparador H1)
  const v40 = (await d.query(VERIF_40)).rows[0];
  eq(
    [v40.disparador_suscribir, v40.orden_de_disparadores],
    [true, true],
    `la verificación del 40 (disparador H1 y su orden) sigue en true con el 43 (${JSON.stringify(v40)})`
  );
  await d.exec(LECTURA_43);
  ok(true, 'lectura previa después del 43 sin error');

  /* ---- Validador (8-dic-2026): firmante por defecto en Configuración (decisión de Erika: firma el Alcalde) ---- */
  {
    const r = await flujo(d, [
      ['sql', `select row(firmante_planes_nombre, firmante_planes_cargo)::text as v from public.config where id = 1`],
      ['admin', `update public.config set firmante_planes_nombre = 'Nombre Ficticio del Alcalde' where id = 1`],
      ['ci', `update public.config set firmante_planes_nombre = 'Otro nombre ficticio' where id = 1`],
      ['alc', `update public.config set firmante_planes_cargo = 'Otro cargo' where id = 1`],
      ['ci', `select firmante_planes_cargo as v from public.config where id = 1`],
      ['admin', `update public.config set firmante_planes_nombre = repeat('N', 201) where id = 1`],
      ['admin', `update public.config set firmante_planes_cargo = repeat('C', 201) where id = 1`]
    ]);
    chk('config: el cargo por defecto es el del Alcalde y el nombre está vacío', r[0], valor('("","Alcalde Distrital de Santiago de Cali")'));
    chk('config: el Super administrador escribe el nombre del firmante', r[1], cambio(1));
    chk('config: Control Interno no lo cambia (RLS: 0 filas)', r[2], cambio(0));
    chk('config: el alcalde no lo cambia (RLS: 0 filas)', r[3], cambio(0));
    chk('config: Control Interno lee el firmante por defecto', r[4], valor('Alcalde Distrital de Santiago de Cali'));
    chk('config: nombre de más de 200 caracteres rechazado', r[5], /config_firmante_planes_largo/);
    chk('config: cargo de más de 200 caracteres rechazado', r[6], /config_firmante_planes_largo/);
  }

  const vd = await ejecutarYVerificar(d, DESHACER_43);
  eq(Object.values(vd).every(x => x === true), true, `deshacer_43: verificación en true (${JSON.stringify(vd)})`);
  modoBase = 'deshecho';
  await bateria(d, false);
  const vd2 = await ejecutarYVerificar(d, DESHACER_43);
  eq(Object.values(vd2).every(x => x === true), true, 'deshacer_43 repetido: verificación en true');

  const v3 = await ejecutarYVerificar(d, SCRIPT_43);
  eq(Object.values(v3).every(x => x === true), true, 'volver a aplicar el 43 tras la reversa: verificación en true');
  modoBase = 'reaplicado';
  await bateria(d, true);
  await d.close();
}

/* ---- 3. Instalación completa (00 con el 43) y mutación: sin el disparador, la batería falla ---- */
{
  const d = await nuevaBase('con43');
  modoBase = 'con43';
  await bateria(d, true);
  await d.exec('alter table public.pm_planes disable trigger trg_pm_suscripcion_registro');
  modoBase = 'sin-disparador';
  let fallo = null;
  try {
    await bateria(d, true);
  } catch (e) {
    fallo = e.message;
  }
  ok(fallo && /sin nombre: rechazado/.test(fallo), `sin el disparador la batería falla (${fallo?.slice(0, 90)})`);
  // Variante con CRLF y espacios al final de línea (como suelen quedar en producción): el 43 la acepta y reactiva el disparador
  const src = (await d.query(`select prosrc from pg_proc where proname = 'pm_planes_suscripcion_guard'`)).rows[0].prosrc;
  await d.exec(`create or replace function public.pm_planes_suscripcion_guard() returns trigger language plpgsql
    set search_path = '' as $cuerpo$${src.replace(/\n/g, ' \r\n')}$cuerpo$;`);
  const v = await ejecutarYVerificar(d, SCRIPT_43);
  eq(Object.values(v).every(x => x === true), true, `el 43 acepta su función con CRLF y espacios al final (${JSON.stringify(v)})`);
  modoBase = 'con43-crlf';
  await bateria(d, true);
  await d.close();
}

/* ---- 4. Protecciones: si algo no coincide, el script se detiene SIN cambiar nada ---- */
const estado = async d =>
  (
    await d.query(`select (select string_agg(tgname || ':' || tgenabled::text, ',' order by tgname) from pg_trigger
                            where tgrelid = 'public.pm_planes'::regclass) as t,
                          (select string_agg(column_name || ':' || data_type, ',' order by column_name)
                             from information_schema.columns
                            where table_schema = 'public' and table_name = 'pm_planes') as c`)
  ).rows[0];
async function debeDetenerse(d, sql, patron, nombre) {
  const antes = await estado(d);
  let error = null;
  try {
    await d.exec(sql);
  } catch (e) {
    error = e.message;
  }
  await d.exec('rollback');
  ok(error && patron.test(error), `${nombre}: se detiene (${error})`);
  eq(await estado(d), antes, `${nombre}: disparadores y columnas de pm_planes sin cambios`);
}
{
  const d = await nuevaBase('antes');
  // 4a. La reversa se detiene si el 43 no está aplicado
  await debeDetenerse(d, DESHACER_43, /el 43 no está aplicado/, '4a (reversa sin el 43)');
  // 4b. Falta la regla H1 del 40 (su disparador con otro nombre)
  await d.exec('alter trigger trg_pm_planes_suscribir_guard on public.pm_planes rename to trg_otro_nombre');
  await debeDetenerse(d, SCRIPT_43, /Falta la regla H1 del script 40/, '4b (sin H1)');
  await d.exec('alter trigger trg_otro_nombre on public.pm_planes rename to trg_pm_planes_suscribir_guard');
  // 4c. Ya existe un disparador con ese nombre que usa otra función
  await d.exec(`create function public.otra_guarda() returns trigger language plpgsql as $$ begin return new; end $$;
                create trigger trg_pm_suscripcion_registro before update on public.pm_planes
                  for each row execute function public.otra_guarda();`);
  await debeDetenerse(d, SCRIPT_43, /Ya existe un disparador trg_pm_suscripcion_registro/, '4c (disparador ajeno)');
  await d.exec('alter trigger trg_pm_suscripcion_registro on public.pm_planes rename to trg_ajeno');
  // 4d. Ya existe una función pm_planes_suscripcion_guard distinta
  await d.exec(`create function public.pm_planes_suscripcion_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d, SCRIPT_43, /Ya existe public.pm_planes_suscripcion_guard y no es la de este script/, '4d (función ajena)');
  eq(
    (await d.query(`select ${HUELLA} as m from pg_proc where proname = 'pm_planes_suscripcion_guard'`)).rows[0].m === HUELLA_43,
    false,
    '4d: la función ajena no se reemplazó'
  );
  await d.close();
}
{
  // 4e. Una columna nueva ya existe con otro tipo
  const d = await nuevaBase('antes');
  await d.exec('alter table public.pm_planes add column suscrito_nombre integer');
  await debeDetenerse(d, SCRIPT_43, /La columna pm_planes.suscrito_nombre ya existe con el tipo integer/, '4e (columna con otro tipo)');
  // 4e-bis (validador). La columna del firmante por defecto ya existe en config con otro tipo
  await d.exec('alter table public.pm_planes drop column suscrito_nombre');
  await d.exec('alter table public.config add column firmante_planes_cargo integer');
  await debeDetenerse(d, SCRIPT_43, /La columna config.firmante_planes_cargo ya existe con el tipo integer/, '4e-bis (config con otro tipo)');
  eq(
    (await d.query(`select count(*)::int as c from information_schema.columns where table_name = 'config' and column_name = 'firmante_planes_nombre'`)).rows[0].c,
    0,
    '4e-bis: no se agregó el nombre del firmante'
  );
  // 4f. La reversa se detiene si la función no es la del 43
  await d.close();
  const d2 = await nuevaBase('con43');
  await d2.exec(`create or replace function public.pm_planes_suscripcion_guard() returns trigger language plpgsql as $$ begin return new; end $$;`);
  await debeDetenerse(d2, DESHACER_43, /no es la del script 43/, '4f (reversa con la función cambiada)');
  await d2.close();
}

console.log(`registrar-suscripcion-43.test.mjs: ${n} verificaciones OK`);
