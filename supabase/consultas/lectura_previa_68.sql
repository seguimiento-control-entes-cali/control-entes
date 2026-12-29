-- =====================================================================
-- Lectura previa del script 68 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 68, primero en
-- control-entes-prueba.
--   estado: «antes del 68» (el 66 instalado y sin la columna), «con el 68» (la columna boolean, no nula, por defecto
--   false y con su comentario), «FALTA EL 66» (no hay config.avisos_req_activo o req_avisos: NO ejecutar el 68) o
--   «A MEDIAS» (la columna existe con otra forma o sin comentario: NO ejecutar y avisar).
--   a_dependencias: null antes; false después (solo al enlace de Control Interno, decisión de Erika del 29-dic-2026).
--   avisos_activo y copia_ci: los del 66, iguales antes y después (el 68 no los toca).
--   requerimientos, req_avisos_filas, auditoria y eslabones_rotos: iguales antes y después (el 68 no cambia datos; agregar
--   una columna no dispara la auditoría de config, que es AFTER UPDATE: script 52).
-- =====================================================================
with x as (
  select
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_activo')
      and to_regclass('public.req_avisos') is not null                                         as tiene_el_66,
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') as columna,
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias'
               and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false')  as forma_ok,
    coalesce(col_description('public.config'::regclass,
      (select attnum from pg_attribute where attrelid = 'public.config'::regclass and attname = 'avisos_req_a_dependencias')::int)
      like '%script 68%', false)                                                               as comentario
)
select
  case
    when not x.tiene_el_66 then 'FALTA EL 66'
    when x.columna = 0 then 'antes del 68'
    when x.forma_ok and x.comentario then 'con el 68'
    else 'A MEDIAS'
  end                                                                                           as estado,
  (select to_jsonb(c) ->> 'avisos_req_a_dependencias' from public.config c where c.id = 1)      as a_dependencias,
  (select to_jsonb(c) ->> 'avisos_req_activo' from public.config c where c.id = 1)              as avisos_activo,
  (select to_jsonb(c) ->> 'avisos_req_copia_ci' from public.config c where c.id = 1)            as copia_ci,
  (select count(*) from public.requerimientos)                                                  as requerimientos,
  (select (xpath('/table/row/c/text()', query_to_xml('select count(*) as c from public.req_avisos', false, false, '')))[1]::text::int
    where to_regclass('public.req_avisos') is not null)                                         as req_avisos_filas,
  (select count(*) from public.audit_log)                                                       as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) y
    where y.anterior is not null and y.prev_hash <> y.anterior)                                 as eslabones_rotos
from x;
