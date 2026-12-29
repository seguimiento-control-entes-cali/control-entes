-- =====================================================================
-- Lectura previa del script 66 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 66, primero en
-- control-entes-prueba. (Agregada por el validador del PR #275.)
--   estado: «antes del 66» (sin columnas ni tabla del 66 y respaldo_lote = la del 60), «con el 66» (las 4 columnas, la
--   tabla req_avisos con su regla única, su política, su disparador de auditoría y respaldo_lote = la del 66),
--   «FALTA EL 60» (respaldo_lote no es la del 60 ni la del 66: el 66 se instalaría, pero req_avisos quedaría fuera de la
--   copia hasta repetirlo después del 60) o «A MEDIAS» (NO ejecutar y avisar).
--   respaldo_lote: «del 60», «del 66» o «DESCONOCIDA (huella)». Producción tiene el 60 (26-dic-2026): se espera «del 60».
--   columnas_config: 0 antes, 4 después. avisos_activo y copia_ci: después, false y '' (apagado y sin correo).
--   req_avisos_filas: 0 después (el 66 no crea avisos; los crea la función cuando se enciende). Corregido el 29-dic-2026:
--   query_to_xml con tableforest = false devuelve <table><row><c>…, así que la ruta es '/table/row/c' (con '/row/c'
--   salía null en control-entes-prueba).
--   requerimientos, auditoria y eslabones_rotos: iguales antes y después (el 66 no cambia datos; la auditoría tampoco
--   crece: crear columnas y la tabla no inserta filas).
-- =====================================================================
with h as (
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) as huella
    from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')
),
x as (
  select
    (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'config'
        and column_name in ('avisos_req_activo', 'avisos_req_copia_ci', 'avisos_req_ultimo', 'avisos_req_ultimo_detalle')) as columnas,
    to_regclass('public.req_avisos') is not null as tabla,
    exists (select 1 from pg_constraint where conname = 'req_avisos_unico') as unico,
    exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'req_avisos' and policyname = 'req_avisos_leer') as politica,
    exists (select 1 from pg_trigger where tgname = 'trg_audit_req_avisos') as auditada,
    exists (select 1 from pg_constraint where conname = 'config_avisos_req_copia_ok') as regla_correo,
    case
      when (select huella from h) is null then 'no existe'
      when (select huella from h) = 'e6cc851d341c46fc8a649838f8cf0d06' then 'del 60'
      when (select huella from h) = 'd9db29a96e66d48459f09976265306a2' then 'del 66'
      else 'DESCONOCIDA (' || (select huella from h) || ')'
    end as lote
)
select
  case
    when x.lote not in ('del 60', 'del 66') and x.columnas = 0 and not x.tabla then 'FALTA EL 60'
    when x.columnas = 0 and not x.tabla and not x.regla_correo and x.lote = 'del 60' then 'antes del 66'
    when x.columnas = 4 and x.tabla and x.unico and x.politica and x.auditada and x.regla_correo and x.lote = 'del 66' then 'con el 66'
    else 'A MEDIAS'
  end                                                                                               as estado,
  x.lote                                                                                            as respaldo_lote,
  x.columnas                                                                                        as columnas_config,
  (select to_jsonb(c) ->> 'avisos_req_activo' from public.config c where c.id = 1)                  as avisos_activo,
  (select to_jsonb(c) ->> 'avisos_req_copia_ci' from public.config c where c.id = 1)                as copia_ci,
  x.tabla                                                                                           as tabla_req_avisos,
  (select count(*) from pg_class t join pg_namespace s on s.oid = t.relnamespace
    where s.nspname = 'public' and t.relname = 'pm_avisos')                                         as tiene_el_24,
  (select (xpath('/table/row/c/text()', query_to_xml('select count(*) as c from public.req_avisos', false, false, '')))[1]::text::int
    where x.tabla)                                                                                  as req_avisos_filas,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) y
    where y.anterior is not null and y.prev_hash <> y.anterior)                                     as eslabones_rotos
from x;
