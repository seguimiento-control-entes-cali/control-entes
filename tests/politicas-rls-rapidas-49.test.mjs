/* Script 49 (políticas RLS rápidas: current_rol(), current_dep(), current_dep_name() y auth.uid() envueltas en
   (select …) para que PostgreSQL las calcule una vez por consulta y no una vez por fila) en un PostgreSQL real (PGlite),
   sin Supabase y con datos inventados. Hallazgo de B-44: docs/backend/PRUEBA_CARGA_B44.md §8.3 (rama
   feat/backend-b44-prueba-carga).
   Partes:
     1. Estructura: base SIN el 49 (instaladorSin(['49'])) y base CON el 49 (instalador completo). Las mismas 73 políticas,
        con el mismo orden, roles y tipo; en las 71 que cambian, quitar la subconsulta devuelve EXACTAMENTE el texto de antes
        (nada más cambió); soportes_ins_pm y pm_acc_read quedan igual; ninguna otra llama las funciones fila por fila.
        Y se demuestra por qué pm_acc_read se deja igual: con (select …) escribir en pm_acciones da «infinite recursion».
     2. Equivalencia: UNA base con datos en todas las tablas que tienen políticas (dos dependencias), 11 sesiones (admin con
        y sin código, alcalde, Control Interno con y sin código, secretario y enlace de cada dependencia, inactivo, cuenta
        sin perfil y sin sesión). Para cada sesión y tabla: filas visibles (completas), UPDATE sin cambios, DELETE y la
        inserción de una copia de cada fila (resultado o mensaje de error), todo en transacciones que se deshacen. Se toma
        antes del 49, después del 49, después de la reversa y después de volver a aplicarlo: deben ser idénticas. Además,
        cada expresión de antes y la del 49 se evalúan fila por fila para cada sesión: mismo resultado.
     3. Rendimiento: con 1500 filas de histórico, cuenta las llamadas a las funciones (track_functions): antes del 49 son
        una o dos por fila; con el 49, una o dos por consulta (falla si vuelve el patrón por fila). Y el plan: el filtro del
        escaneo ya no llama current_rol().
     4. Repetición, reversa, protecciones (texto distinto, roles distintos, función VOLATILE: se detiene sin cambiar nada),
        base sin pm_avisos (como producción: la omite) y lectura previa.
   Se omite si no se indica CE_PGLITE (carpeta con node_modules/@electric-sql/pglite). */
import assert from 'node:assert';
import { abrirPglite, instaladorSin, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const probe = await abrirPglite('script 49 (políticas RLS rápidas)');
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

const SCRIPT_49 = leerScript('49_politicas_rls_rapidas.sql');
const DESHACER_49 = leerConsulta('deshacer_49.sql');
const LECTURA_49 = leerConsulta('lectura_previa_49.sql');
// Sin el 60 (agrega la política pm_motivos_read, ya escrita con (select current_rol()): 60:161-162) ni el 66 (agrega
// req_avisos_leer, también ya escrita con (select public.current_rol()): 66, sección 3): mismas 73.
const ANTES = instaladorSin(['49', '60', '66', '68', '69', '71', '72']);
const COMPLETO = instaladorSin(['60', '66', '68', '69', '71', '72']);

ok(!/drop/i.test(SCRIPT_49) && !/drop/i.test(DESHACER_49) && !/drop/i.test(LECTURA_49),
  'el 49, su reversa y su lectura previa no contienen la palabra que rechaza el conector de Supabase');

async function base(sql, nombre) {
  const d = await abrirPglite('script 49 (' + nombre + ')');
  await d.exec(sql);
  return d;
}
async function ejecutar(d, sql) {
  const r = await d.exec(sql);
  return r[r.length - 1].rows;
}
async function fallar(d, sql) {
  try {
    await d.exec(sql);
    return null;
  } catch (e) {
    await d.exec('rollback');
    return e.message;
  }
}
const POLITICAS = `select schemaname || '.' || tablename || ' · ' || policyname as k, schemaname, tablename, policyname, cmd,
  roles::text as roles, permissive, qual, with_check from pg_policies where schemaname in ('public', 'storage')
  and not (schemaname = 'public' and tablename = 'descargas') order by 1`; // descargas: tabla del 53, posterior al 49 (nace con (select …))
async function politicas(d) {
  const m = new Map();
  for (const p of (await d.query(POLITICAS)).rows) m.set(p.k, p);
  return m;
}
const quitarSubconsulta = t =>
  t == null
    ? t
    : t
        .replace(/\( SELECT (?:public\.)?(current_rol|current_dep_name|current_dep)\(\) AS \1\)/g, '$1()')
        .replace(/\( SELECT auth\.uid\(\) AS uid\)/g, 'auth.uid()');
const LLAMADA = /(current_rol|current_dep_name|current_dep|auth\.uid)\(\)/g;
const LLAMADA_ENVUELTA = /SELECT (?:public\.)?(current_rol|current_dep_name|current_dep|auth\.uid)\(\)/g;
const contar = (t, rx) => (t ?? '').match(rx)?.length ?? 0;
// true si el texto llama alguna de las funciones sin la subconsulta (fila por fila)
const porFila = t => contar(t, LLAMADA) > contar(t, LLAMADA_ENVUELTA);
const ordenar = filas => filas.map(x => [x.estado, Number(x.politicas)]).sort();

/* =====================================================================================================================
   1. Estructura
   ===================================================================================================================== */
const dAntes = await base(ANTES, 'sin el 49');
const dCon = await base(COMPLETO, 'con el 49');
const polAntes = await politicas(dAntes);
const polCon = await politicas(dCon);
eq([...polCon.keys()], [...polAntes.keys()], 'las mismas políticas antes y con el 49 (ni una más ni una menos)');
eq(polCon.size, 73, '73 políticas en public y storage');
let cambiadas = 0;
const sinCambio = [];
for (const [k, a] of polAntes) {
  const c = polCon.get(k);
  eq([c.cmd, c.roles, c.permissive], [a.cmd, a.roles, a.permissive], `${k}: mismo orden, roles y tipo`);
  eq(quitarSubconsulta(c.qual), a.qual, `${k}: USING igual al de antes salvo la subconsulta`);
  eq(quitarSubconsulta(c.with_check), a.with_check, `${k}: WITH CHECK igual al de antes salvo la subconsulta`);
  if (c.policyname !== 'pm_acc_read') ok(!porFila(c.qual) && !porFila(c.with_check), `${k}: con el 49 no llama ninguna función fila por fila`);
  if (c.qual === a.qual && c.with_check === a.with_check) sinCambio.push(c.policyname);
  else cambiadas++;
}
eq(cambiadas, 71, '71 políticas cambian');
eq(sinCambio.sort(), ['pm_acc_read', 'soportes_ins_pm'], 'solo pm_acc_read (a propósito) y soportes_ins_pm (with check false) quedan igual');
ok([...polAntes.values()].filter(p => porFila(p.qual) || porFila(p.with_check)).length === 72,
  'antes del 49, las 72 llamaban las funciones fila por fila (la prueba distingue los dos estados)');
// La verificación del 49 sobre la base con el 49 (el instalador ya lo trae): todo true
{
  const v = await ejecutar(dCon, SCRIPT_49);
  eq(v.length, 74, 'verificación: 3 filas de resumen + 71 políticas');
  eq(v.filter(f => f.ok !== true), [], 'verificación del 49 sobre el instalador completo: todo true');
  eq(await politicas(dCon), polCon, 'volver a ejecutar el 49 sobre el instalador completo no cambia ninguna política');
}
await dCon.close();

/* =====================================================================================================================
   2. Equivalencia de comportamiento, en la MISMA base (antes y después del 49)
   ===================================================================================================================== */
const d = dAntes;
const U = {
  admin: ['00000000-0000-4000-8000-0000000049a1', 'admin', 'A', 'aal2'],
  adminSinCodigo: ['00000000-0000-4000-8000-0000000049a2', 'admin', null, 'aal1'],
  alcalde: ['00000000-0000-4000-8000-0000000049a3', 'alcalde', null, 'aal2'],
  ci: ['00000000-0000-4000-8000-0000000049a4', 'control_interno', null, 'aal2'],
  ciSinCodigo: ['00000000-0000-4000-8000-0000000049a5', 'control_interno', null, 'aal1'],
  secA: ['00000000-0000-4000-8000-0000000049a6', 'secretario', 'A', 'aal1'],
  enlA: ['00000000-0000-4000-8000-0000000049a7', 'enlace', 'A', 'aal1'],
  secB: ['00000000-0000-4000-8000-0000000049a8', 'secretario', 'B', 'aal1'],
  enlB: ['00000000-0000-4000-8000-0000000049a9', 'enlace', 'B', 'aal1'],
  inactivo: ['00000000-0000-4000-8000-0000000049aa', 'secretario', 'A', 'aal1']
};
const SIN_PERFIL = '00000000-0000-4000-8000-0000000049ff';
const SESIONES = [...Object.keys(U), 'sinPerfil', 'anon'];
const deps = (await d.query('select id, nombre from public.dependencias order by id limit 2')).rows;
const DEP = { A: deps[0], B: deps[1] };
const ente = (await d.query('select min(id) as id from public.entes')).rows[0].id;
for (const [clave, [id, rol, dep]] of Object.entries(U)) {
  await d.query('insert into auth.users (id, email) values ($1, $2)', [id, `${clave.toLowerCase()}.ficticio@cali.gov.co`]);
  await d.query('update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1', [
    id, rol, dep ? DEP[dep].id : null, clave !== 'inactivo'
  ]);
}
// Control Interno con factor verificado: sin código (aal1) su rol es nulo (27_admin_exige_codigo.sql:34-37)
await d.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified'), ($2, 'verified')`, [U.ci[0], U.ciSinCodigo[0]]);
const PLAN = '00000000-0000-4000-8000-0000000049b1';
const PLAN2 = '00000000-0000-4000-8000-0000000049b2';
const H = ['00000000-0000-4000-8000-0000000049c1', '00000000-0000-4000-8000-0000000049c2', '00000000-0000-4000-8000-0000000049c3'];
const ACC = ['00000000-0000-4000-8000-0000000049d1', '00000000-0000-4000-8000-0000000049d2', '00000000-0000-4000-8000-0000000049d3'];
const SHA = 'a'.repeat(64);
await d.exec(`
  select set_config('pm.interno', '1', false);
  insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, soporte_path) values
    ('2026EE00004901', 2026, ${ente}, ${DEP.A.id}, 'PRUEBA · requerimiento de A', '2026-10-01', '2026-10-22', '2026/soporte_a.pdf'),
    ('2026EE00004902', 2026, ${ente}, ${DEP.B.id}, 'PRUEBA · requerimiento de B', '2026-10-01', '2026-10-22', null);
  insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad)
    select 2026, nombre, 'Ente ficticio', 'A tiempo' from public.dependencias where id in (${DEP.A.id}, ${DEP.B.id});
  insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad) values (2025, 'Organismo sin cuenta', 'Ente', 'Tardía');
  insert into public.directorio (organismo, cargo, nombre)
    select nombre, 'Secretario(a)', 'Persona inventada' from public.dependencias where id in (${DEP.A.id}, ${DEP.B.id});
  insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, created_by) values
    ('${PLAN}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 1', '2026-01-15', null),
    ('${PLAN2}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · plan 2 creado por secA', '2026-01-15', '${U.secA[0]}');
  insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id) values
    ('${H[0]}', '${PLAN}', '1', 'PRUEBA · hallazgo de A', ${DEP.A.id}),
    ('${H[1]}', '${PLAN}', '2', 'PRUEBA · hallazgo de B', ${DEP.B.id}),
    ('${H[2]}', '${PLAN}', '3', 'PRUEBA · hallazgo sin dependencia', null);
  insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, fecha_inicio, fecha_fin) values
    ('${ACC[0]}', '${PLAN}', '${H[0]}', ${DEP.A.id}, 'PRUEBA · acción de A', '2026-02-01', '2026-12-31'),
    ('${ACC[1]}', '${PLAN}', '${H[1]}', ${DEP.B.id}, 'PRUEBA · acción de B', '2026-02-01', '2026-12-31'),
    ('${ACC[2]}', '${PLAN}', '${H[2]}', ${DEP.A.id}, 'PRUEBA · acción de A en hallazgo sin dependencia', '2026-02-01', '2026-12-31');
  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, soporte_path) values
    ('${ACC[0]}', '${PLAN}', ${DEP.A.id}, '2026-06-30', 10, 'PRUEBA · avance de A', '${PLAN}/avance_a.pdf'),
    ('${ACC[1]}', '${PLAN}', ${DEP.B.id}, '2026-06-30', 10, 'PRUEBA · avance de B', null);
  insert into public.pm_avisos (accion_id, tipo, fecha_fin, dependencia_id) values ('${ACC[0]}', 'previo', '2026-12-31', ${DEP.A.id});
  insert into public.accesos (user_id) values ('${U.secA[0]}'), ('${U.admin[0]}');
  insert into public.alertas_log (requerimiento_id, canal, enviado_por) select id, 'registro', '${U.admin[0]}' from public.requerimientos;
  insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256, subido_por, eliminado_at) values
    ('${PLAN}', 'soporte', 'PRUEBA A', '${PLAN}/doc_a.pdf', '${SHA}', '${U.secA[0]}', null),
    ('${PLAN}', 'soporte', 'PRUEBA B', '${PLAN}/doc_b.pdf', '${SHA}', '${U.secB[0]}', null),
    ('${PLAN}', 'informe_final', 'PRUEBA CI', '${PLAN}/doc_ci.pdf', '${SHA}', '${U.ci[0]}', now());
  insert into public.cruce_revision (clave, estado) values ('PRUEBA-1', 'confirmado');
  insert into public.cuentas_eventos (accion, actor) values ('invitar', 'PRUEBA');
  insert into public.eventos_sistema (origen, nivel, mensaje) values ('PRUEBA', 'info', 'PRUEBA · evento');
  insert into public.historico_cargas (vigencias, registros) values ('{2026}', 3);
  insert into public.informes (generado_por, alcance, vigencias, huella) values
    ('${U.secA[0]}', 'dependencia', '2026', 'h1'), ('${U.admin[0]}', 'todo', '2026', 'h2');
  insert into public.notificaciones (organismo, plantilla, mensaje, canal)
    select nombre, 'PRUEBA', 'PRUEBA · mensaje', 'correo' from public.dependencias where id in (${DEP.A.id}, ${DEP.B.id});
  insert into public.pm_informes_avance (plan_id, corte, fecha_envio) values ('${PLAN}', '2026-06-30', '2026-07-10');
  insert into public.pm_prorrogas (plan_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva)
    values ('${PLAN}', 'presentacion', '2026-02-01', '2026-02-10', '2026-03-10');
  insert into public.pm_restauraciones (audit_id) select min(id) from public.audit_log;
  insert into public.pm_traslados (plan_id, hallazgo_id, tipo, destino) values ('${PLAN}', '${H[0]}', 'fiscal', 'Contraloría ficticia');
  insert into public.tema_manual (row_key, tema) values ('PRUEBA-1', 'fiscal');
  insert into storage.objects (bucket_id, name, owner) values
    ('soportes', '2026/soporte_a.pdf', '${U.enlA[0]}'), ('soportes', '${PLAN}/avance_a.pdf', '${U.secA[0]}'),
    ('soportes', '2026/suelto_b.pdf', '${U.secB[0]}'), ('soportes', '2026/sin_dueno.pdf', null),
    ('archivo', '${PLAN}/doc_a.pdf', '${U.secA[0]}'), ('archivo', '${PLAN}/doc_b.pdf', '${U.secB[0]}'),
    ('archivo', '999/ajeno.pdf', null),
    ('plantillas', 'oficio/dep-${DEP.A.id}.docx', null), ('respaldos', 'respaldo_2026-12-01_2300.json.gz', null),
    ('otro', 'cualquiera.txt', null);
  select set_config('pm.interno', '', false);
`);
// Supabase da a authenticated estos permisos sobre storage.objects (tests/rls.test.mjs, igual que la prueba de carga)
await d.exec('grant select, insert, update, delete on storage.objects to authenticated');

const TABLAS = [...new Set([...polAntes.values()].map(p => `${p.schemaname}.${p.tablename}`))];
const FILAS = {};
const COLUMNA = {};
for (const t of TABLAS) {
  const [s, tb] = t.split('.');
  FILAS[t] = (await d.query(`select row_to_json(x)::text as j from ${t} x order by 1`)).rows.map(r => r.j);
  ok(FILAS[t].length > 0, `${t}: hay datos para comparar`);
  COLUMNA[t] = (
    await d.query(
      `select column_name c from information_schema.columns where table_schema = $1 and table_name = $2
         and is_generated = 'NEVER' and is_identity = 'NO' order by ordinal_position desc limit 1`,
      [s, tb]
    )
  ).rows[0].c;
}

async function comoSesion(quien) {
  if (quien === 'anon') {
    await d.exec('set local role anon');
    return;
  }
  const uid = quien === 'sinPerfil' ? SIN_PERFIL : U[quien][0];
  const aal = quien === 'sinPerfil' ? 'aal2' : U[quien][3];
  await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal })]);
  await d.exec('set local role authenticated');
}
async function paso(sql, params = []) {
  await d.exec('savepoint p');
  try {
    const r = await d.query(sql, params);
    return r.rows.length ? r.rows.map(x => x.j ?? JSON.stringify(x)) : `ok ${r.affectedRows ?? 0}`;
  } catch (e) {
    return `error: ${e.message}`;
  } finally {
    await d.exec('rollback to savepoint p');
  }
}
async function foto() {
  const f = {};
  for (const quien of SESIONES) {
    for (const t of TABLAS) {
      await d.exec('begin');
      try {
        await comoSesion(quien);
        const c = COLUMNA[t];
        const r = {
          ver: await paso(`select row_to_json(x)::text as j from ${t} x order by 1`),
          actualizar: await paso(`update ${t} set "${c}" = "${c}"`),
          borrar: await paso(`delete from ${t}`),
          insertar: []
        };
        for (const fila of FILAS[t]) r.insertar.push(await paso(`insert into ${t} select * from json_populate_record(null::${t}, $1::json)`, [fila]));
        f[`${quien} · ${t}`] = r;
      } finally {
        await d.exec('rollback');
      }
    }
  }
  return f;
}
const resumen = f => {
  const v = Object.values(f);
  return {
    filasVistas: v.reduce((a, r) => a + (Array.isArray(r.ver) ? r.ver.length : 0), 0),
    rechazosRls: v.flatMap(r => [r.actualizar, r.borrar, ...r.insertar]).filter(x => /row-level security/.test(x)).length,
    insercionesQuePasanRls: v.flatMap(r => r.insertar).filter(x => !/row-level security/.test(x)).length,
    actualizacionesConFilas: v.filter(r => /^ok [1-9]/.test(r.actualizar)).length,
    borradosConFilas: v.filter(r => /^ok [1-9]/.test(r.borrar)).length
  };
};

const fotoAntes = await foto();
const resAntes = resumen(fotoAntes);
console.log('  foto antes del 49:', JSON.stringify(resAntes));
ok(resAntes.filasVistas > 0 && resAntes.rechazosRls > 0 && resAntes.insercionesQuePasanRls > 0, 'la foto ejerce lecturas, rechazos y aceptaciones');
ok(resAntes.actualizacionesConFilas > 0 && resAntes.borradosConFilas > 0, 'la foto ejerce actualizaciones y borrados que sí tocan filas');
// la foto distingue roles: el secretario de A no ve lo mismo que el administrador
ok(JSON.stringify(fotoAntes['secA · public.historico_requerimientos'].ver) !== JSON.stringify(fotoAntes['admin · public.historico_requerimientos'].ver),
  'la foto distingue lo que ve cada rol');

// Evaluación de cada expresión, fila por fila, para cada sesión (como dueño de la base, sin RLS): antes y con el 49
async function evaluarExpresiones(polNuevas) {
  let comparadas = 0, verdaderas = 0, falsas = 0;
  const diferencias = [];
  for (const [k, a] of polAntes) {
    const c = polNuevas.get(k);
    for (const [campoA, campoC] of [[a.qual, c.qual], [a.with_check, c.with_check]]) {
      if (campoA == null) continue;
      const t = `${a.schemaname}.${a.tablename}`;
      for (const quien of SESIONES.filter(s => s !== 'anon')) {
        await d.exec('begin');
        try {
          const uid = quien === 'sinPerfil' ? SIN_PERFIL : U[quien][0];
          await d.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
          await d.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: quien === 'sinPerfil' ? 'aal2' : U[quien][3] })]);
          const r = await d.query(`select (${campoA}) as a, (${campoC}) as b from ${t} ${a.tablename}`);
          for (const f of r.rows) {
            comparadas++;
            if (f.a === true) verdaderas++;
            if (f.a === false) falsas++;
            if (f.a !== f.b) diferencias.push(`${k} · ${quien}: antes ${f.a}, con el 49 ${f.b}`);
          }
        } finally {
          await d.exec('rollback');
        }
      }
    }
  }
  return { comparadas, verdaderas, falsas, diferencias };
}

// Aplicar el 49 sobre esta misma base con datos
{
  const v = await ejecutar(d, SCRIPT_49);
  eq(v.filter(f => f.ok !== true), [], 'el 49 sobre la base con datos: verificación toda en true');
}
const polDespues = await politicas(d);
const dRef = await base(COMPLETO, 'referencia');
for (const [k, c] of (await politicas(dRef)).entries()) {
  eq([polDespues.get(k).qual, polDespues.get(k).with_check], [c.qual, c.with_check], `${k}: el 49 deja el mismo texto que el instalador completo`);
}
await dRef.close();
{
  const e = await evaluarExpresiones(polDespues);
  console.log(`  expresiones: ${e.comparadas} comparaciones fila × sesión (${e.verdaderas} true, ${e.falsas} false), ${e.diferencias.length} diferencias`);
  eq(e.diferencias, [], 'cada expresión da lo mismo antes y con el 49, fila por fila y sesión por sesión');
  ok(e.comparadas > 1000 && e.verdaderas > 0 && e.falsas > 0, 'la comparación de expresiones no es vacía');
}
const fotoDespues = await foto();
const claves = Object.keys(fotoAntes);
for (const k of claves) eq(fotoDespues[k], fotoAntes[k], `${k}: lo mismo antes y después del 49 (ver, actualizar, borrar, insertar)`);
eq(Object.keys(fotoDespues), claves, 'las mismas combinaciones sesión × tabla');
// (validador) Ninguna lectura ni escritura de ninguna sesión termina en «infinite recursion» con el 49, y en las tablas
// con políticas encadenadas (EXISTS a otras tablas) alguna sesión SÍ escribe de verdad (no todo queda tapado por un
// disparador o un rechazo): así la ausencia de recursión se comprueba con escrituras reales.
{
  const todos = Object.values(fotoDespues).flatMap(r => [r.ver, r.actualizar, r.borrar, ...r.insertar].flat());
  eq(todos.filter(x => /infinite recursion/.test(String(x))), [], 'con el 49 ninguna operación da «infinite recursion»');
  const escribe = r => /^ok [1-9]/.test(r.actualizar) || /^ok [1-9]/.test(r.borrar) || r.insertar.some(x => /^ok [1-9]/.test(x));
  for (const t of ['public.pm_planes', 'public.pm_hallazgos', 'public.pm_acciones', 'public.archivo_documentos', 'public.requerimientos', 'storage.objects']) {
    const quienes = SESIONES.filter(q => escribe(fotoDespues[`${q} · ${t}`]));
    ok(quienes.length > 0, `${t}: con el 49 al menos una sesión escribe de verdad (escribieron: ${quienes.join(', ')})`);
    console.log(`  ${t}: escriben con el 49 → ${quienes.join(', ')}`);
  }
}

// Reversa: vuelve al texto exacto de antes y al mismo comportamiento
{
  const v = await ejecutar(d, DESHACER_49);
  eq(v.filter(f => f.ok !== true), [], 'reversa: verificación toda en true');
  eq(await politicas(d), polAntes, 'reversa: las 73 políticas vuelven al texto exacto de antes del 49');
  const v2 = await ejecutar(d, DESHACER_49);
  eq(v2.filter(f => f.ok !== true), [], 'reversa repetida: sin error y en true');
  const fotoReversa = await foto();
  for (const k of claves) eq(fotoReversa[k], fotoAntes[k], `${k}: lo mismo tras la reversa`);
}
// Volver a aplicar
{
  const v = await ejecutar(d, SCRIPT_49);
  eq(v.filter(f => f.ok !== true), [], 'volver a aplicar el 49 tras la reversa: en true');
  eq(await politicas(d), polDespues, 'el mismo texto que la primera vez');
  const v2 = await ejecutar(d, SCRIPT_49);
  eq(v2.filter(f => f.ok !== true), [], 'repetir el 49: sin error y en true');
  eq(await politicas(d), polDespues, 'repetir el 49 no cambia nada');
  const fotoOtraVez = await foto();
  for (const k of claves) eq(fotoOtraVez[k], fotoAntes[k], `${k}: lo mismo tras volver a aplicar`);
}
await d.close();

/* =====================================================================================================================
   3. Rendimiento: llamadas a las funciones con muchas filas
   ===================================================================================================================== */
{
  const r = await base(ANTES, 'rendimiento');
  const N = 1500;
  const usr = { admin: U.admin, secA: U.secA, enlA: U.enlA };
  const depR = (await r.query('select id, nombre from public.dependencias order by id limit 1')).rows[0];
  for (const [clave, [id, rol, , aal]] of Object.entries(usr)) {
    await r.query('insert into auth.users (id, email) values ($1, $2)', [id, `${clave.toLowerCase()}.carga@cali.gov.co`]);
    await r.query('update public.profiles set rol = $2, dependencia_id = $3, activo = true where id = $1', [id, rol, depR.id]);
    usr[clave] = [id, aal];
  }
  const enteR = (await r.query('select min(id) as id from public.entes')).rows[0].id;
  await r.exec(`
    insert into public.historico_requerimientos (vigencia, organismo, ente, oportunidad)
      select 2020 + (g % 6), (select nombre from public.dependencias order by id offset (g % 20) limit 1), 'Ente', 'A tiempo'
        from generate_series(1, ${N}) g;
    insert into public.directorio (organismo, cargo, nombre)
      select (select nombre from public.dependencias order by id offset (g % 20) limit 1), 'Cargo ficticio ' || g, 'Persona'
        from generate_series(1, ${N}) g;
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
      select '2026EE' || lpad(g::text, 8, '0'), 2026, ${enteR}, (select id from public.dependencias order by id offset (g % 20) limit 1),
             'PRUEBA', '2026-10-01', '2026-10-22' from generate_series(1, ${N}) g;
  `);
  const CONSULTAS = [
    ['secA', 'select * from public.historico_requerimientos'],
    ['admin', 'select * from public.historico_requerimientos'],
    ['secA', 'select organismo, count(*) from public.historico_requerimientos group by organismo'],
    ['secA', 'select * from public.directorio'],
    ['enlA', 'select * from public.requerimientos']
  ];
  async function medir() {
    const res = [];
    for (const [quien, sql] of CONSULTAS) {
      await r.exec(`set track_functions = 'all'; select pg_stat_reset();`);
      await r.exec('begin');
      await r.query(`select set_config('request.jwt.claim.sub', $1, true)`, [usr[quien][0]]);
      await r.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ aal: usr[quien][1] })]);
      await r.exec('set local role authenticated');
      const t0 = performance.now();
      const filas = (await r.query(sql)).rows.length;
      const ms = Math.round(performance.now() - t0);
      const plan = (await r.query('explain (costs off) ' + sql)).rows.map(x => x['QUERY PLAN']).join('\n');
      await r.exec('commit');
      await r.exec('select pg_stat_force_next_flush()');
      const llamadas = Object.fromEntries(
        (await r.query(`select funcname, calls from pg_stat_user_functions where funcname in ('current_rol', 'current_dep', 'current_dep_name')`)).rows.map(x => [x.funcname, Number(x.calls)])
      );
      const total = Object.values(llamadas).reduce((a, b) => a + b, 0);
      const filtroPorFila = plan.split('\n').filter(l => /Filter:/.test(l)).some(l => contar(l, LLAMADA) > 0);
      res.push({ quien, sql, filas, ms, llamadas, total, filtroPorFila });
    }
    return res;
  }
  const antes = await medir();
  await ejecutar(r, SCRIPT_49);
  const despues = await medir();
  for (let i = 0; i < CONSULTAS.length; i++) {
    const a = antes[i], b = despues[i];
    console.log(`  ${a.quien} · ${a.sql}: ${a.filas} filas; antes ${a.total} llamadas en ${a.ms} ms; con el 49 ${b.total} llamadas en ${b.ms} ms`);
    eq(b.filas, a.filas, `${a.quien} · ${a.sql}: mismas filas antes y con el 49`);
    ok(a.total >= N, `${a.quien} · ${a.sql}: antes del 49, al menos una llamada por fila (${a.total}) — la prueba detecta el patrón lento`);
    ok(a.filtroPorFila, `${a.quien} · ${a.sql}: antes del 49 el filtro del plan llama la función`);
    ok(b.total <= 6, `${a.quien} · ${a.sql}: con el 49, a lo sumo 6 llamadas por consulta (dio ${b.total})`);
    ok(!b.filtroPorFila, `${a.quien} · ${a.sql}: con el 49 el filtro del plan ya no llama la función (InitPlan)`);
  }
  await r.close();
}

/* =====================================================================================================================
   4. Protecciones, base sin pm_avisos y lectura previa
   ===================================================================================================================== */
async function lectura(db) {
  const r = await db.exec(LECTURA_49);
  return r[2].rows; // (3) resumen por estado
}
{
  const g = await base(ANTES, 'protecciones');
  const pol0 = await politicas(g);
  eq(ordenar(await lectura(g)), [['antes del 49', 71]].sort(), 'lectura previa antes del 49: 71 «antes del 49»');
  // (a) una política con otro texto
  await g.exec(`alter policy hist_read on public.historico_requerimientos using (true)`);
  eq(ordenar(await lectura(g)), [['antes del 49', 70], ['DISTINTA (texto)', 1]].sort(), 'lectura previa: marca la política distinta');
  let m = await fallar(g, SCRIPT_49);
  ok(/hist_read .* no tiene el texto esperado/.test(m ?? ''), 'protección: se detiene si una política tiene otro texto: ' + m);
  const pol1 = await politicas(g);
  eq(pol1.get('public.pm_acciones · pm_acc_read'), pol0.get('public.pm_acciones · pm_acc_read'), 'protección: no cambió ninguna otra política');
  await g.exec(`alter policy hist_read on public.historico_requerimientos using (${pol0.get('public.historico_requerimientos · hist_read').qual})`);
  // (b) roles distintos
  await g.exec(`alter policy dir_read on public.directorio to authenticated, anon`);
  m = await fallar(g, SCRIPT_49);
  ok(/dir_read .* no existe o cambió de orden, roles o tipo/.test(m ?? ''), 'protección: se detiene si cambiaron los roles: ' + m);
  await g.exec(`alter policy dir_read on public.directorio to authenticated`);
  // (c) función VOLATILE
  await g.exec(`alter function public.current_dep() volatile`);
  m = await fallar(g, SCRIPT_49);
  ok(/public\.current_dep\(\) no es STABLE/.test(m ?? ''), 'protección: se detiene si una función no es STABLE: ' + m);
  await g.exec(`alter function public.current_dep() stable`);
  eq(await politicas(g), pol0, 'tras los tres intentos fallidos, todas las políticas siguen como antes');
  // (d) con todo en orden, aplica; la lectura previa lo ve
  eq((await ejecutar(g, SCRIPT_49)).filter(f => f.ok !== true), [], 'tras deshacer los cambios de prueba, el 49 aplica');
  eq(ordenar(await lectura(g)), [['con el 49', 71]].sort(), 'lectura previa después del 49: 71 «con el 49»');
  // (e) estado mixto (una política ya con el 49 y las demás antes): la reversa deja todas antes y el 49 las completa
  await ejecutar(g, DESHACER_49);
  await g.exec(`alter policy hist_read on public.historico_requerimientos using (${polCon.get('public.historico_requerimientos · hist_read').qual})`);
  eq(ordenar(await lectura(g)), [['antes del 49', 70], ['con el 49', 1]].sort(), 'lectura previa: estado mixto');
  eq((await ejecutar(g, SCRIPT_49)).filter(f => f.ok !== true), [], 'estado mixto: el 49 completa las que faltan');
  // (g) por qué pm_acc_read se deja igual: con (select …) toda escritura en pm_acciones da «infinite recursion»
  {
    const uidR = '00000000-0000-4000-8000-0000000049a1';
    await g.query('insert into auth.users (id, email) values ($1, $2)', [uidR, 'admin.recursion@cali.gov.co']);
    await g.query("update public.profiles set rol = 'admin', activo = true where id = $1", [uidR]);
    const escribir = async () => {
      const res = [];
      for (const sql of ['update public.pm_acciones set orden = orden', 'delete from public.pm_acciones']) {
        await g.exec('begin');
        try {
          await g.query("select set_config('request.jwt.claim.sub', $1, true)", [uidR]);
          await g.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ aal: 'aal2' })]);
          await g.exec('set local role authenticated');
          await g.query(sql);
          res.push('ok');
        } catch (e) {
          res.push(e.message);
        } finally {
          await g.exec('rollback');
        }
      }
      return res;
    };
    eq(await escribir(), ['ok', 'ok'], 'con el 49 (pm_acc_read sin subconsulta), el admin escribe en pm_acciones');
    const original = (await g.query("select qual from pg_policies where policyname = 'pm_acc_read'")).rows[0].qual;
    await g.exec(`alter policy pm_acc_read on public.pm_acciones using (${quitarSubconsulta(original).replace(/\b(current_rol|current_dep)\(\)/g, '(select public.$1())')})`);
    const r2 = await escribir();
    ok(r2.every(m => /infinite recursion detected in policy for relation "pm_acciones"/.test(m)),
      'si pm_acc_read tuviera (select …), escribir en pm_acciones daría infinite recursion: ' + JSON.stringify(r2));
    const v = await (async () => {
      const r = await g.exec(SCRIPT_49.slice(SCRIPT_49.indexOf('with esperado(')));
      return r[r.length - 1].rows;
    })();
    eq(v.filter(f => f.ok !== true).map(f => f.politica), ['(resumen) pm_acc_read sigue sin subconsultas (evita la recursión al escribir en pm_acciones)'],
      'la verificación del 49 marca en false si alguien envuelve pm_acc_read');
    await g.exec(`alter policy pm_acc_read on public.pm_acciones using (${original})`);
    eq(await escribir(), ['ok', 'ok'], 'devuelta pm_acc_read, el admin escribe de nuevo');
  }
  // (f) la verificación detecta una política que vuelve al patrón por fila
  await g.exec(`alter policy hist_read on public.historico_requerimientos using (${pol0.get('public.historico_requerimientos · hist_read').qual})`);
  const v = await (async () => {
    const r = await g.exec(SCRIPT_49.slice(SCRIPT_49.indexOf('with esperado(')));
    return r[r.length - 1].rows;
  })();
  eq(v.filter(f => f.ok !== true).map(f => f.politica).sort(), [
    '(resumen) las 71 políticas tienen el patrón (select …)',
    '(resumen) ninguna política de public ni storage llama las funciones fila por fila (salvo pm_acc_read)',
    'public.historico_requerimientos · hist_read'
  ].sort(), 'la verificación marca en false la política que volvió al patrón por fila');
  await g.close();
}
{
  // Base sin pm_avisos (script 24), como producción: el 49 la omite y la verificación lo dice
  const p = await base(instaladorSin(['24', '49']), 'sin pm_avisos');
  ok((await p.query(`select to_regclass('public.pm_avisos') is null as x`)).rows[0].x, 'base sin pm_avisos');
  eq(ordenar(await lectura(p)), [['antes del 49', 70], ['tabla ausente', 1]].sort(), 'lectura previa sin pm_avisos: 70 + 1 tabla ausente');
  const v = await ejecutar(p, SCRIPT_49);
  eq(v.filter(f => f.ok !== true), [], 'sin pm_avisos: el 49 aplica y la verificación sale en true');
  ok(v.some(f => f.politica === 'public.pm_avisos · pm_avisos_leer (tabla ausente: omitida)' && f.ok === true), 'la verificación dice que la omitió');
  eq((await ejecutar(p, DESHACER_49)).filter(f => f.ok !== true), [], 'sin pm_avisos: la reversa también');
  await p.close();
}

console.log(`OK: script 49 (políticas RLS rápidas), ${n} verificaciones.`);
