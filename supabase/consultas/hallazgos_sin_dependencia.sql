-- =====================================================================
-- Hallazgos sin dependencia responsable (SOLO LECTURA: no cambia nada).
-- «propuesta» es la dependencia de sus acciones, si todas son de la misma. Es solo una propuesta: la confirma Control Interno.
-- =====================================================================
select p.ejercicio, p.estado as plan, h.numero, left(h.descripcion, 120) as descripcion, h.formulacion_estado, h.dependencia_texto,
       count(a.id) as acciones, count(a.dependencia_id) as acciones_con_dependencia,
       string_agg(distinct d.nombre, ' | ' order by d.nombre) as dependencias_de_sus_acciones,
       case when count(distinct a.dependencia_id) = 1 and count(a.id) = count(a.dependencia_id) then min(d.nombre) end as propuesta,
       case when h.formulacion_estado in ('borrador', 'devuelto') then 'se asigna al editar el hallazgo'
            when h.formulacion_estado = 'enviado' then 'Control Interno lo devuelve y la asigna'
            when count(a.id) > 0 and count(a.dependencia_id) = 0 then 'primero la dependencia de sus acciones'
            else 'se completa con el script 55' end as como_se_completa,
       h.id
  from public.pm_hallazgos h
  join public.pm_planes p on p.id = h.plan_id
  left join public.pm_acciones a on a.hallazgo_id = h.id
  left join public.dependencias d on d.id = a.dependencia_id
 where h.dependencia_id is null
 group by p.id, h.id
 order by p.ejercicio, h.orden, h.numero;
