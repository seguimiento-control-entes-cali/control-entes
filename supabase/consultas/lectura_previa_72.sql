-- =====================================================================
-- Lectura previa del script 72 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 72, primero en
-- control-entes-prueba.
--   estado: «antes del 72» (66 y 68 instalados y sin la columna), «con el 72» (la columna date, nula, sin valor por defecto
--   y con su comentario), «FALTA EL 66» / «FALTA EL 68» (NO ejecutar el 72) o «A MEDIAS» (la columna existe con otra forma
--   o sin comentario: NO ejecutar y avisar).
--   ultimo_resumen: null antes y justo después (nace vacía); después la escribe la función.
--   avisos_activo, copia_ci y a_dependencias: los del 66 y el 68, iguales antes y después (el 72 no los toca).
--   requerimientos, req_avisos_filas, auditoria y eslabones_rotos: iguales antes y después (el 72 no cambia datos; agregar
--   una columna no dispara la auditoría de config, que es AFTER UPDATE: script 52).
-- =====================================================================
with x as (
  select
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_activo')
      and to_regclass('public.req_avisos') is not null                                         as tiene_el_66,
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') as tiene_el_68,
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen') as columna,
    exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen'
               and data_type = 'date' and is_nullable = 'YES' and column_default is null)       as forma_ok,
    coalesce(col_description('public.config'::regclass,
      (select attnum from pg_attribute where attrelid = 'public.config'::regclass and attname = 'avisos_req_ultimo_resumen')::int)
      like '%script 72%', false)                                                               as comentario
)
select
  case
    when not x.tiene_el_66 then 'FALTA EL 66'
    when not x.tiene_el_68 then 'FALTA EL 68'
    when x.columna = 0 then 'antes del 72'
    when x.forma_ok and x.comentario then 'con el 72'
    else 'A MEDIAS'
  end                                                                                           as estado,
  (select to_jsonb(c) ->> 'avisos_req_ultimo_resumen' from public.config c where c.id = 1)      as ultimo_resumen,
  (select to_jsonb(c) ->> 'avisos_req_activo' from public.config c where c.id = 1)              as avisos_activo,
  (select to_jsonb(c) ->> 'avisos_req_copia_ci' from public.config c where c.id = 1)            as copia_ci,
  (select to_jsonb(c) ->> 'avisos_req_a_dependencias' from public.config c where c.id = 1)      as a_dependencias,
  (select count(*) from public.requerimientos)                                                  as requerimientos,
  (select (xpath('/table/row/c/text()', query_to_xml('select count(*) as c from public.req_avisos', false, false, '')))[1]::text::int
    where to_regclass('public.req_avisos') is not null)                                         as req_avisos_filas,
  (select count(*) from public.audit_log)                                                       as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) y
    where y.anterior is not null and y.prev_hash <> y.anterior)                                 as eslabones_rotos
from x;
