-- =====================================================================
-- Lectura previa del script 69 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 69, primero en
-- control-entes-prueba.
--   estado: «antes del 69» (el 66 y el 68 instalados y la restricción de tipo del 66), «con el 69» (la restricción acepta
--   'copia_ci_vencido' y tiene su comentario), «FALTA EL 66» o «FALTA EL 68» (NO ejecutar el 69) o «A MEDIAS» (la
--   restricción es otra, o la del 69 sin comentario, o hay más de una regla check: NO ejecutar y avisar).
--   tipos: la definición de la restricción (antes con 3 tipos; después con 4).
--   a_dependencias, avisos_activo y copia_ci: los del 66 y el 68, iguales antes y después (el 69 no los toca).
--   requerimientos, reservas (por tipo), auditoria y eslabones_rotos: iguales antes y después (el 69 no cambia datos).
-- =====================================================================
with x as (
  select
    to_regclass('public.req_avisos') is not null                                                        as tiene_el_66,
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') as tiene_el_68,
    (select pg_get_constraintdef(oid) from pg_constraint
      where conrelid = to_regclass('public.req_avisos') and conname = 'req_avisos_tipo_check')              as def,
    (select count(*) from pg_constraint where conrelid = to_regclass('public.req_avisos') and contype = 'c') as checks,
    coalesce((select obj_description(oid, 'pg_constraint') like '%script 69%' from pg_constraint
               where conrelid = to_regclass('public.req_avisos') and conname = 'req_avisos_tipo_check'), false) as comentario
)
select
  case
    when not x.tiene_el_66 then 'FALTA EL 66'
    when not x.tiene_el_68 then 'FALTA EL 68'
    when x.checks = 1 and x.def = 'CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text])))'
      then 'antes del 69'
    when x.checks = 1 and x.comentario
     and x.def = 'CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text, ''copia_ci_vencido''::text])))'
      then 'con el 69'
    else 'A MEDIAS'
  end                                                                                                   as estado,
  x.def                                                                                                 as tipos,
  (select to_jsonb(c) ->> 'avisos_req_a_dependencias' from public.config c where c.id = 1)              as a_dependencias,
  (select to_jsonb(c) ->> 'avisos_req_activo' from public.config c where c.id = 1)                      as avisos_activo,
  (select to_jsonb(c) ->> 'avisos_req_copia_ci' from public.config c where c.id = 1)                    as copia_ci,
  (select count(*) from public.requerimientos)                                                          as requerimientos,
  (select (xpath('/table/row/c/text()', query_to_xml(
     'select coalesce(string_agg(tipo || '' '' || n, '', '' order by tipo), ''ninguna'') as c
        from (select tipo, count(*) as n from public.req_avisos group by tipo) t', false, false, '')))[1]::text
    where to_regclass('public.req_avisos') is not null)                                                 as reservas,
  (select count(*) from public.audit_log)                                                               as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) y
    where y.anterior is not null and y.prev_hash <> y.anterior)                                         as eslabones_rotos
from x;
