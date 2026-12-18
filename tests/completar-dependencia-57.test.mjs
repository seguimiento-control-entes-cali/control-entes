/* Script 57 en un PostgreSQL real (PGlite), sin Supabase y con datos inventados: completa la dependencia de los hallazgos
   VALIDADOS que no la tienen, con la de sus acciones, cuando todas sus acciones son de una misma dependencia. Ejecutado sin
   usuario (como el SQL Editor), con las guardas de los scripts 40 y 55 activas y la auditoría encadenada registrando el cambio.
   También su lectura previa y su reversa.
   Se corre sobre la base como producción (sin 24 ni 37) y, una vez, sobre el 00 completo (como control-entes-prueba).
   CE_PROBAR_COMO=antes corre las expectativas SIN el 57 (el script no hace nada): debe FALLAR.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 57 (completar la dependencia de hallazgos validados)');
if (!probe) process.exit(0);
await probe.close();

let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const ok = (v, msg) => eq(v, true, msg);

const ANTES = process.env.CE_PROBAR_COMO === 'antes';
const SCRIPT = ANTES
  ? 'select true as ninguno_resoluble_pendiente;'
  : leerScript('57_completar_dependencia_hallazgos.sql');
const LECTURA = leerConsulta('lectura_previa_57.sql');
const DESHACER = leerConsulta('deshacer_57.sql');
for (const [nombre, texto] of Object.entries({
  SCRIPT: leerScript('57_completar_dependencia_hallazgos.sql'),
  LECTURA,
  DESHACER
})) {
  eq(
    /drop|truncate/i.test(texto),
    false,
    `${nombre} no debe contener palabras que el conector de Supabase rechaza`
  );
}

const DEFECTO_SUPABASE = `
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;`;

const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
const PLAN = id(1),
  CERRADO = id(2);
const CI = id(5702);
// H1 validado, 2 acciones de A → se completa con A; H2 validado con acciones de A y B → no; H3 validado sin acciones → no;
// H4 validado con una acción de A y otra sin dependencia → no; H5 validado que YA tiene dependencia C (acciones de A) → no;
// H6 enviado con acciones de A → no; H7 validado en un plan cerrado con una acción de B → se completa con B; H8 borrador sin nada
const H = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map(i => [`H${i}`, id(570 + i)]));

async function base({ completa = false, extra = 0 } = {}) {
  const d = await abrirPglite('script 57');
  await d.exec(DEFECTO_SUPABASE);
  await d.exec(completa ? leerScript('00_instalar_todo.sql') : instaladorSin(['24', '37']));
  const deps = (await d.query('select id from public.dependencias order by id limit 3')).rows;
  const [A, B, C] = deps.map(x => x.id);
  d.DEP = { A, B, C };
  await d.query('insert into auth.users (id, email) values ($1, $2)', [CI, 'ci.ficticio@ficticio.test']);
  await d.query(`update public.profiles set rol = 'control_interno', activo = true where id = $1`, [CI]);
  await d.exec(`
    select set_config('pm.interno', '1', false);
    insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado) values
      ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA 57', '2026-01-15', 'en_ejecucion'),
      ('${CERRADO}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA 57 cerrado', '2026-01-15', 'cerrado');
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, dependencia_texto, formulacion_estado) values
      ('${H.H1}', '${PLAN}', '1', 'ficticio', null, 'Texto del informe', 'validado'),
      ('${H.H2}', '${PLAN}', '2', 'ficticio', null, '', 'validado'),
      ('${H.H3}', '${PLAN}', '3', 'ficticio', null, '', 'validado'),
      ('${H.H4}', '${PLAN}', '4', 'ficticio', null, '', 'validado'),
      ('${H.H5}', '${PLAN}', '5', 'ficticio', ${C}, '', 'validado'),
      ('${H.H6}', '${PLAN}', '6', 'ficticio', null, '', 'enviado'),
      ('${H.H7}', '${CERRADO}', '7', 'ficticio', null, '', 'validado'),
      ('${H.H8}', '${PLAN}', '8', 'ficticio', null, '', 'validado');
    update public.pm_hallazgos set formulacion_estado = 'borrador' where id = '${H.H8}';
    insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
      select p::uuid, h::uuid, dep, 'ficticia', '2026-02-01', '2026-12-31'
        from (values ('${PLAN}', '${H.H1}', ${A}), ('${PLAN}', '${H.H1}', ${A}), ('${PLAN}', '${H.H2}', ${A}), ('${PLAN}', '${H.H2}', ${B}),
                     ('${PLAN}', '${H.H4}', ${A}), ('${PLAN}', '${H.H4}', null), ('${PLAN}', '${H.H5}', ${A}), ('${PLAN}', '${H.H6}', ${A}),
                     ('${CERRADO}', '${H.H7}', ${B})) x(p, h, dep);
    -- hallazgos extra resolubles (para la guarda de más de 10)
    insert into public.pm_hallazgos (id, plan_id, numero, descripcion, formulacion_estado)
      select ('00000000-0000-4000-8000-0000000590' || lpad(g::text, 2, '0'))::uuid, '${PLAN}', 'X' || g, 'ficticio', 'validado'
        from generate_series(1, ${extra}) g;
    insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin)
      select '${PLAN}', ('00000000-0000-4000-8000-0000000590' || lpad(g::text, 2, '0'))::uuid, ${B}, 'ficticia', '2026-02-01', '2026-12-31'
        from generate_series(1, ${extra}) g;
    select set_config('pm.interno', '', false);`);
  eq(
    (
      await d.query(
        `select string_agg(formulacion_estado, ',' order by numero) as x from public.pm_hallazgos where numero !~ '^X'`
      )
    ).rows[0].x,
    'validado,validado,validado,validado,validado,enviado,validado,borrador',
    'los hallazgos quedan en el estado que la prueba necesita'
  );
  return d;
}

const filas = async (d, sql) => (await d.query(sql)).rows;
const deps = async d =>
  Object.fromEntries(
    (
      await filas(
        d,
        `select numero, dependencia_id from public.pm_hallazgos where numero !~ '^X' order by numero`
      )
    ).map(r => [r.numero, r.dependencia_id])
  );
// Todo lo que no debe cambiar: hallazgos sin dependencia_id ni updated_at, acciones completas
const foto = async d => ({
  hallazgos: (
    await filas(
      d,
      `select (to_jsonb(h) - 'dependencia_id' - 'updated_at')::text as x from public.pm_hallazgos h order by id`
    )
  ).map(r => r.x),
  acciones: (await filas(d, `select to_jsonb(a)::text as x from public.pm_acciones a order by id`)).map(
    r => r.x
  )
});
const todo = async d => ({
  deps: await deps(d),
  ...(await foto(d)),
  auditoria: Number((await filas(d, 'select count(*) as n from public.audit_log'))[0].n),
  eventos: Number((await filas(d, 'select count(*) as n from public.eventos_sistema'))[0].n)
});
const cadena = async d => (await d.exec(LECTURA)).at(-1).rows[0];
const lectura = async d => (await d.exec(LECTURA))[0].rows[0];
async function falla(d, sql) {
  try {
    await d.exec(sql);
    return 'NO FALLÓ';
  } catch (e) {
    return e.message;
  } finally {
    await d.exec('rollback').catch(() => {});
  }
}
const booleanos = v =>
  Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean' || x === null));

for (const completa of [false, true]) {
  const nombre = completa ? 'como control-entes-prueba (00 completo)' : 'como producción (sin 24 ni 37)';
  const d = await base({ completa });
  const { A, B, C } = d.DEP;

  // 1. Lectura previa
  const l0 = await lectura(d);
  eq(
    [l0.guarda_rol, l0.guarda_integridad, l0.sesion_sin_usuario],
    ['la del 40', 'la del 55', true],
    `${nombre}: lectura previa reconoce las guardas`
  );
  eq(
    l0.disparadores,
    'trg_audit_pm_hall:O,trg_pm_hall_del:O,trg_pm_hall_touch:O,trg_pm_hallazgos_rol_guard:O,trg_pm_hallazgos_z50_integridad:O',
    `${nombre}: los cinco disparadores de pm_hallazgos`
  );
  eq(Number(l0.se_completarian), 2, `${nombre}: la lectura previa anuncia 2 (H1 y H7)`);
  eq(
    Object.fromEntries(
      (await d.exec(LECTURA))[1].rows.map(r => [r.numero, [r.dependencia_que_pone_el_57, r.que_hace_el_57]])
    ),
    {
      1: [A, 'lo completa'],
      2: [null, 'no lo toca: acciones de varias dependencias'],
      3: [null, 'no lo toca: sin acciones'],
      4: [null, 'no lo toca: acciones sin dependencia'],
      6: [null, 'no lo toca: está enviado'],
      7: [B, 'lo completa'],
      8: [null, 'no lo toca: está borrador']
    },
    `${nombre}: la lectura previa explica uno por uno`
  );
  eq(
    (await d.exec(LECTURA))[1].rows
      .filter(r => r.dependencia_activa !== null)
      .map(r => [r.numero, r.dependencia_activa]),
    [
      ['1', true],
      ['7', true]
    ],
    `${nombre}: la lectura previa muestra si la dependencia que pone el 57 está activa`
  );
  eq(Number((await cadena(d)).eslabones_rotos), 0, `${nombre}: cadena íntegra antes`);
  const antes = await todo(d);

  // 2. El script
  const v = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(
    booleanos(v),
    {
      ninguno_resoluble_pendiente: true,
      cadena_auditoria_integra: true,
      disparadores_activos: true,
      auditoria_de_esta_corrida: true,
      estados_sin_cambio_de_esta_corrida: true
    },
    `${nombre}: verificación del 57 en true`
  );
  eq(v.completados, 2, `${nombre}: completó 2`);
  eq(
    v.sin_resolver,
    '2 · acciones de varias dependencias; 3 · sin acciones; 4 · acciones sin dependencia; 6 · está enviado; 8 · está borrador',
    `${nombre}: lista lo que queda sin resolver`
  );
  const despues = await todo(d);
  eq(
    despues.deps,
    { ...antes.deps, 1: A, 7: B },
    `${nombre}: H1 queda con A y H7 con B; los demás igual (H5 conserva C=${C})`
  );
  eq(
    [despues.hallazgos, despues.acciones],
    [antes.hallazgos, antes.acciones],
    `${nombre}: ningún otro dato de hallazgos ni acciones cambió`
  );
  eq(despues.auditoria, antes.auditoria + 2, `${nombre}: dos filas nuevas de auditoría`);
  const nuevas = await filas(
    d,
    `select tabla, accion, usuario, registro_id, (select array_agg(k order by k) from jsonb_object_keys(cambios) k) as claves,
            cambios -> 'dependencia_id' as dep from public.audit_log order by id desc limit 2`
  );
  eq(
    nuevas.map(r => [r.tabla, r.accion, r.usuario, r.claves, r.dep]).sort((a, b) => a[4].a - b[4].a),
    [
      ['pm_hallazgos', 'UPDATE', 'sistema', ['dependencia_id', 'updated_at'], { de: null, a: Number(A) }],
      ['pm_hallazgos', 'UPDATE', 'sistema', ['dependencia_id', 'updated_at'], { de: null, a: Number(B) }]
    ].sort((a, b) => a[4].a - b[4].a),
    `${nombre}: la auditoría registra solo el cambio de dependencia, como sistema`
  );
  eq(Number((await cadena(d)).eslabones_rotos), 0, `${nombre}: cadena íntegra después`);
  const ev = await filas(d, `select nivel, detalle from public.eventos_sistema where origen = 'script-57'`);
  eq(ev.length, 1, `${nombre}: un evento del 57`);
  eq(
    ev[0].detalle.hallazgos,
    [
      { hallazgo: H.H1, dependencia: Number(A) },
      { hallazgo: H.H7, dependencia: Number(B) }
    ],
    `${nombre}: el evento guarda la lista exacta para la reversa`
  );
  const l1 = await lectura(d);
  eq(
    [Number(l1.se_completarian), l1.huella_estados, l1.huella_acciones],
    [0, l0.huella_estados, l0.huella_acciones],
    `${nombre}: después, 0 por completar y estados y acciones iguales`
  );

  // 3. Repetición: no cambia nada
  const v2 = (await d.exec(SCRIPT)).at(-1).rows[0];
  eq(
    [
      v2.ninguno_resoluble_pendiente,
      v2.cadena_auditoria_integra,
      v2.disparadores_activos,
      v2.auditoria_de_esta_corrida,
      v2.completados
    ],
    [true, true, true, null, null],
    `${nombre}: la repetición no encuentra nada (las columnas de la corrida quedan vacías)`
  );
  eq(await todo(d), despues, `${nombre}: la repetición no cambia nada`);

  // 4. Después del 57, Control Interno con su sesión no puede cambiar la dependencia ya puesta (regla del 55 intacta)
  await d.exec('begin');
  await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [CI]);
  await d.exec('set local role authenticated');
  const msg = await d.query(`update public.pm_hallazgos set dependencia_id = ${C} where id = '${H.H1}'`).then(
    () => 'NO FALLÓ',
    e => e.message
  );
  await d.exec('rollback');
  ok(
    /La dependencia del hallazgo la asignan/.test(msg),
    `${nombre}: con sesión, la dependencia ya puesta no se cambia: ${msg}`
  );

  // 5. Reversa
  const r = (await d.exec(DESHACER)).at(-1).rows[0];
  eq(
    r,
    { ninguno_con_la_del_57: true, cadena_auditoria_integra: true },
    `${nombre}: verificación de la reversa`
  );
  const tras = await todo(d);
  eq(tras.deps, antes.deps, `${nombre}: la reversa deja las dependencias como antes`);
  eq([tras.hallazgos, tras.acciones], [antes.hallazgos, antes.acciones], `${nombre}: y nada más`);
  eq(
    [tras.auditoria, tras.eventos],
    [despues.auditoria + 2, despues.eventos + 1],
    `${nombre}: dos filas de auditoría y un evento de la reversa`
  );
  eq(await todo((await d.exec(DESHACER), d)), tras, `${nombre}: la reversa repetida no cambia nada`);
  // 57 otra vez; alguien cambia luego H1 a C (sin usuario): la reversa solo devuelve H7
  await d.exec(SCRIPT);
  eq(await deps(d), { ...antes.deps, 1: A, 7: B }, `${nombre}: el 57 se aplica de nuevo tras la reversa`);
  await d.exec(`update public.pm_hallazgos set dependencia_id = ${C} where id = '${H.H1}'`);
  await d.exec(DESHACER);
  eq(await deps(d), { ...antes.deps, 1: C }, `${nombre}: la reversa respeta lo que se cambió después del 57`);
  eq(Number((await cadena(d)).eslabones_rotos), 0, `${nombre}: cadena íntegra al final`);
  await d.close();
}

// 6. Protecciones: se detiene sin cambiar nada
{
  const d = await base({ extra: 9 }); // 2 + 9 = 11 resolubles
  const f0 = await todo(d);
  ok(
    /Se completarían 11 hallazgos y el máximo esperado es 10/.test(await falla(d, SCRIPT)),
    'con más de 10, se detiene'
  );
  eq(await todo(d), f0, 'y no cambió nada');
  await d.exec(`select set_config('pm.interno', '1', false); delete from public.pm_acciones where hallazgo_id::text like '%0000000590%';
    delete from public.pm_hallazgos where numero ~ '^X'; select set_config('pm.interno', '', false);`);
  const f1 = await todo(d);
  for (const [romper, mensaje, arreglar] of [
    [
      `select set_config('request.jwt.claim.sub', '${CI}', false)`,
      /sin usuario/,
      `select set_config('request.jwt.claim.sub', '', false)`
    ],
    [
      'alter table public.pm_hallazgos disable trigger trg_audit_pm_hall',
      /no son los cinco esperados/,
      'alter table public.pm_hallazgos enable trigger trg_audit_pm_hall'
    ],
    [
      'create trigger trg_otro before update on public.pm_hallazgos for each row execute function public.pm_touch()',
      /no son los cinco esperados/,
      'alter table public.pm_hallazgos disable trigger trg_otro'
    ],
    [
      `create or replace function public.pm_hallazgos_integridad_guard() returns trigger language plpgsql set search_path = '' as $f$ begin return new; end $f$`,
      /no es la del script 50 ni la del 55/,
      ''
    ]
  ]) {
    await d.exec(romper);
    ok(mensaje.test(await falla(d, SCRIPT)), `se detiene: ${romper.slice(0, 60)}`);
    eq((await todo(d)).deps, f1.deps, 'y no cambió nada');
    if (arreglar) await d.exec(arreglar);
  }
  await d.close();
}
{
  const d = await base();
  await d.exec(`update public.pm_hallazgos set orden = 99 where id = '${H.H3}'`);
  await d.exec(`alter table public.audit_log disable trigger user; update public.audit_log set usuario = 'otro' where id = (select max(id) from public.audit_log);
    alter table public.audit_log enable trigger user;`);
  const f = await todo(d);
  ok(
    /La cadena de auditoría ya estaba rota/.test(await falla(d, SCRIPT)),
    'con la cadena rota antes, se detiene'
  );
  eq(await todo(d), f, 'y no cambió nada');
  await d.exec(
    `create or replace function public.pm_hallazgos_rol_guard() returns trigger language plpgsql as $f$ begin return new; end $f$`
  );
  ok(/no es la del script 40/.test(await falla(d, SCRIPT)), 'con otra guarda de rol, se detiene');
  eq((await lectura(d)).guarda_rol, 'DESCONOCIDA', 'la lectura previa lo muestra');
  await d.close();
}

// Validador del PR #210: si la auditoría no registra el cambio (función audit_trigger alterada, con los mismos cinco
// disparadores y la cadena íntegra), el 57 debe deshacerlo todo. Sin esta prueba, quitar la comprobación de la auditoría
// (57, paso 4) no se detectaba.
{
  const d = await base();
  await d.exec(
    `create or replace function public.audit_trigger() returns trigger language plpgsql as $f$ begin return coalesce(new, old); end $f$`
  );
  const f = await todo(d);
  ok(
    /La auditoría no registró exactamente un cambio de dependencia/.test(await falla(d, SCRIPT)),
    'si la auditoría no registra el cambio, se deshace todo'
  );
  eq(await todo(d), f, 'y no cambió nada');
  await d.close();
}

console.log(`OK script 57 (completar la dependencia de hallazgos validados): ${n} verificaciones`);
