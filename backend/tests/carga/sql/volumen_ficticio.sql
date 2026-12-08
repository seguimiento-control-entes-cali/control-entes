-- =====================================================================================================================
-- B-44 · VOLUMEN FICTICIO para la prueba de carga (P28: ×1, ×10 y ×100 del volumen de producción). Todo es inventado.
-- Uso normal: lo ejecuta backend/tests/carga/preparar_local.py en la base PostgreSQL DESECHABLE del runner, después de
-- supabase/00_instalar_todo.sql. El factor se lee de la variable de sesión ce_carga.factor (1, 10 o 100; vacía = 1).
-- NUNCA en producción: se detiene sin cambiar nada si encuentra un solo requerimiento, fila del histórico o plan cuyo
-- texto no empiece por «PRUEBA» (los datos reales no lo hacen). En control-entes-prueba solo con el «sí» de Erika
-- (escribe datos y deja filas en la auditoría, que no se pueden borrar): docs/backend/PRUEBA_CARGA_B44.md §5.
-- No usa tablas temporales ni la palabra que el conector de Supabase rechaza: cada sentencia calcula sus parámetros.
-- Los identificadores de planes, hallazgos y acciones salen de md5('carga-…-n'): repetir el script en la misma base
-- falla por llave repetida y, como todo va en una transacción, no deja nada a medias.
--
-- Volumen ×1 = lo leído en producción (CLAUDE.md): 204 requerimientos y 3651 filas del histórico (copia del 6-dic-2026),
-- 3 planes, 5 hallazgos y 7 acciones (lectura previa del 7-dic-2026). Para ×f se multiplica cada cifra por f.
-- Directorio: una fila por dependencia (no crece con f: es un catálogo). Notificaciones: 100 × f (dan volumen a la
-- auditoría, que en producción tenía 513 filas). La auditoría crece sola con cada fila auditada que se inserta.
-- =====================================================================================================================
begin;

do $$
declare
  f int := coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int;
begin
  if f not in (1, 10, 100) then
    raise exception 'ce_carga.factor debe ser 1, 10 o 100. No se cambió nada.';
  end if;
  if exists (select 1 from public.requerimientos where asunto not like 'PRUEBA%')
     or exists (select 1 from public.historico_requerimientos where coalesce(asunto, '') not like 'PRUEBA%')
     or exists (select 1 from public.pm_planes where ejercicio not like 'PRUEBA%') then
    raise exception 'La base tiene datos que no son de PRUEBA: este volumen ficticio no se carga aquí. No se cambió nada.';
  end if;
end $$;

-- Las guardas del módulo de planes se apagan SOLO dentro de esta transacción (igual que tests/integracion/preparar_bd.py)
select set_config('pm.interno', '1', true);

-- Requerimientos: 204 × f; dos de cada tres cerrados (con ORFEO de salida y fecha de cierre)
with p as (
  select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f,
         (select count(*) from public.dependencias) as nd, (select min(id) from public.entes) as ente,
         public.hoy_colombia() as hoy
), d as (select row_number() over (order by id) - 1 as i, id from public.dependencias)
insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                   estado, orfeo_salida, fecha_cierre)
select format('%sCG%s', 2025 + (n % 2), lpad(n::text, 8, '0')),
       2025 + (n % 2), p.ente, d.id,
       format('PRUEBA · carga B-44 · requerimiento ficticio %s', n),
       p.hoy - (20 + n % 300), p.hoy - (20 + n % 300) + 15,
       case when n % 3 = 0 then 'abierto' else 'cerrado' end,
       case when n % 3 = 0 then null else '9' || lpad(n::text, 13, '0') end,
       case when n % 3 = 0 then null else p.hoy - (20 + n % 300) + 10 end
from p cross join generate_series(1, 204 * p.f) as n
join d on d.i = n % p.nd;

-- Histórico: 3651 × f filas, repartidas por dependencia (organismo = nombre, como lo filtra hist_read) y vigencia
with p as (
  select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f,
         (select count(*) from public.dependencias) as nd
), d as (select row_number() over (order by id) - 1 as i, id, nombre from public.dependencias)
insert into public.historico_requerimientos (vigencia, organismo, dependencia_id, ente, asunto, oportunidad,
                                             fecha_recibo, termino_dias_habiles, orfeo_entrada)
select 2021 + (n % 6), d.nombre, d.id, 'Ente ficticio de carga',
       format('PRUEBA · histórico ficticio %s', n),
       (array['A tiempo','Tardía','Sin respuesta (vencida)','Pendiente en término',
              'Respondida (sin fecha para medir)','No requiere respuesta'])[1 + n % 6],
       date '2021-01-04' + (n % 1800), 15, '8' || lpad(n::text, 13, '0')
from p cross join generate_series(1, 3651 * p.f) as n
join d on d.i = n % p.nd;

-- Planes: 3 × f planes en ejecución
with p as (select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f)
insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
select md5('carga-plan-' || n)::uuid, 'PM_01_CGSC', 'Contraloría ficticia de carga',
       format('PRUEBA · plan de carga %s', n), date '2026-01-15', 'en_ejecucion'
from p cross join generate_series(1, 3 * p.f) as n;

-- Hallazgos: 5 × f, validados, repartidos entre los planes y las dependencias
with p as (
  select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f,
         (select count(*) from public.dependencias) as nd
), d as (select row_number() over (order by id) - 1 as i, id from public.dependencias)
insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)
select md5('carga-hall-' || n)::uuid, md5('carga-plan-' || (1 + (n - 1) % (3 * p.f)))::uuid, n::text,
       format('PRUEBA · hallazgo de carga %s', n), d.id, 'validado', n
from p cross join generate_series(1, 5 * p.f) as n
join d on d.i = n % p.nd;

-- Acciones: 7 × f, cada una de la dependencia y el plan de su hallazgo
with p as (select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f)
insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, cantidad, fecha_inicio, fecha_fin, orden)
select md5('carga-acc-' || n)::uuid, h.plan_id, h.id, h.dependencia_id, format('PRUEBA · acción de carga %s', n), 100,
       date '2026-02-01', date '2026-12-31', n
from p cross join generate_series(1, 7 * p.f) as n
join public.pm_hallazgos h on h.id = md5('carga-hall-' || (1 + (n - 1) % (5 * p.f)))::uuid;

-- Un avance validado por acción
insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, radicado_orfeo,
                               estado)
select a.id, a.plan_id, a.dependencia_id, date '2026-06-30', 10, 'PRUEBA · avance de carga',
       '7' || lpad(a.orden::text, 13, '0'), 'validado'
from public.pm_acciones a
join public.pm_planes pl on pl.id = a.plan_id
where pl.ejercicio like 'PRUEBA · plan de carga%';

-- Notificaciones: 100 × f (auditadas)
with p as (
  select coalesce(nullif(current_setting('ce_carga.factor', true), ''), '1')::int as f,
         (select count(*) from public.dependencias) as nd
), d as (select row_number() over (order by id) - 1 as i, nombre from public.dependencias)
insert into public.notificaciones (organismo, destinatario, plantilla, n_items, mensaje)
select d.nombre, 'Persona inventada', 'vencidos', 1, format('PRUEBA · mensaje ficticio %s', n)
from p cross join generate_series(1, 100 * p.f) as n
join d on d.i = n % p.nd;

-- Directorio: una fila por dependencia, solo si falta (no crece con f)
insert into public.directorio (organismo, cargo, nombre)
select nombre, 'Secretario(a)', 'Persona inventada' from public.dependencias
on conflict (organismo, cargo) do nothing;

commit;

-- Resultado (lo imprime preparar_local.py)
select (select count(*) from public.requerimientos) as requerimientos,
       (select count(*) from public.historico_requerimientos) as historico,
       (select count(*) from public.pm_planes) as planes, (select count(*) from public.pm_hallazgos) as hallazgos,
       (select count(*) from public.pm_acciones) as acciones, (select count(*) from public.pm_avances) as avances,
       (select count(*) from public.notificaciones) as notificaciones, (select count(*) from public.directorio) as directorio,
       (select count(*) from public.audit_log) as auditoria;
