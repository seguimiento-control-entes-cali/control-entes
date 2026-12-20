/* Consulta de solo lectura supabase/consultas/numeros_planes_sospechosos.sql (falla 6 del 20-dic-2026: «1.000» se
   guardaba como 1). Comprueba en PostgreSQL real (PGlite), con datos inventados, que lista los valores que pudieron
   quedar mal y no los que están bien, y que no cambia nada ni trae palabras que el conector de Supabase rechaza.
   Se omite si no se indica CE_PGLITE. */
import assert from 'node:assert';
import { abrirPglite, leerScript, leerConsulta } from './ayuda-pglite.mjs';

const db = await abrirPglite('consulta de números de planes sospechosos');
if (!db) process.exit(0);
let n = 0;
const eq = (real, esperado, msg) => {
  assert.deepStrictEqual(real, esperado, msg);
  n++;
};
const CONSULTA = leerConsulta('numeros_planes_sospechosos.sql');
eq(/\b(drop|truncate|insert|update|delete|alter|create)\b/i.test(CONSULTA.replace(/--[^\n]*/g, '')), false, 'solo lectura');

await db.exec(leerScript('00_instalar_todo.sql'));
const dep = (await db.query('select id from public.dependencias order by id limit 1')).rows[0].id;
const id = s => `00000000-0000-4000-8000-${String(s).padStart(12, '0')}`;
await db.exec(`
  select set_config('pm.interno', '1', false);
  insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('${id(1)}', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA números', '2026-01-15', 'en_ejecucion');
  insert into public.pm_hallazgos (id, plan_id, numero, descripcion, cuantia, dependencia_id) values
    ('${id(11)}', '${id(1)}', '1', 'ficticio', 1, ${dep}),
    ('${id(12)}', '${id(1)}', '2', 'ficticio', 300000000, ${dep}),
    ('${id(13)}', '${id(1)}', '3', 'ficticio', null, ${dep});
  insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, meta, cantidad, avance, fecha_inicio, fecha_fin) values
    ('${id(21)}', '${id(1)}', '${id(11)}', ${dep}, 'A con decimales', '', 1.5, 0.75, '2026-02-01', '2026-12-31'),
    ('${id(22)}', '${id(1)}', '${id(12)}', ${dep}, 'A meta en texto', 'Atender 1.000 solicitudes', 1, 0, '2026-02-01', '2026-12-31'),
    ('${id(23)}', '${id(1)}', '${id(12)}', ${dep}, 'A bien', 'Atender 1.000 solicitudes', 1000, 500, '2026-02-01', '2026-12-31');
  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion) values
    ('${id(23)}', '${id(1)}', ${dep}, '2026-03-01', 1.5, 'avance ficticio de prueba'),
    ('${id(23)}', '${id(1)}', ${dep}, '2026-04-01', 700, 'avance ficticio de prueba');
  select set_config('pm.interno', '', false);`);

const huella = async () =>
  (await db.query(`select md5(string_agg(t::text, '|' order by t::text)) as h from (
     select row(h.*)::text as t from public.pm_hallazgos h union all select row(a.*)::text from public.pm_acciones a
     union all select row(v.*)::text from public.pm_avances v) x`)).rows[0].h;
const antes = await huella();
const filas = (await db.exec(CONSULTA)).at(-1).rows.map(r => [r.que, r.hallazgo, r.accion, Number(r.valor)]);
eq(
  filas.sort(),
  [
    ['acción · avance validado', '1', 'A con decimales', 0.75],
    ['acción · cantidad de la meta', '1', 'A con decimales', 1.5],
    ['acción · meta en texto', '2', 'A meta en texto', 1],
    ['avance reportado', '2', 'A bien', 1.5],
    ['hallazgo · cuantía', '1', null, 1]
  ].sort(),
  'lista solo los sospechosos (no la cuantía de 300 millones, ni la meta de 1.000 bien guardada, ni el avance de 700)'
);
eq(await huella(), antes, 'la consulta no cambia nada');
await db.close();
console.log(`numeros-planes-sospechosos: ${n} verificaciones OK`);
