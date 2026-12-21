-- =====================================================================
-- Lectura previa del script 60 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 60, primero en control-entes-prueba.
--   estado_guarda_borrado: «antes del 60» (o «con el 60» si ya se ejecutó). Cualquier otro texto: NO ejecutar y avisar.
--   guarda_config «{search_path=public}» y guarda_definer false: iguales antes y después (lo que dejó el 54).
--   disparadores_borrado: 3 antes y después. columnas_cierre: 0 antes, 4 después. tabla_motivos: false antes, true después.
--   disparador_cierre: false antes, true después. planes_cerrados: cuántos hay (los de antes del 60 quedan sin motivo).
--   estado_copia: «la del 56» antes y «con el 60» después (respaldo_lote: pm_motivos entra en la copia). Otro: NO ejecutar.
--   planes, hallazgos, acciones, auditoria y eslabones_rotos: iguales antes y después (el 60 no cambia datos).
-- =====================================================================
select
  (select case md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
            when '6f3324a0878c9a3ce47efb50bb4b972c' then 'antes del 60'
            when 'f26601687b65223d1c1be4a37c96abf1' then 'con el 60'
            else 'DESCONOCIDA' end
     from pg_proc where oid = to_regprocedure('public.pm_borrado_guard()'))                          as estado_guarda_borrado,
  (select proconfig::text from pg_proc where oid = to_regprocedure('public.pm_borrado_guard()'))    as guarda_config,
  (select prosecdef from pg_proc where oid = to_regprocedure('public.pm_borrado_guard()'))          as guarda_definer,
  (select count(*) from pg_trigger where tgfoid = to_regprocedure('public.pm_borrado_guard()') and tgenabled in ('O', 'A'))
                                                                                                   as disparadores_borrado,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pm_planes'
      and column_name in ('cierre_motivo', 'cierre_por', 'cierre_por_email', 'cierre_at'))         as columnas_cierre,
  to_regclass('public.pm_motivos') is not null                                                     as tabla_motivos,
  (select case md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
            when '1697653f187d02a135d87fffa23cbb9f' then 'la del 56'
            when 'e6cc851d341c46fc8a649838f8cf0d06' then 'con el 60'
            else 'DESCONOCIDA' end
     from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)'))  as estado_copia,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo')                      as disparador_cierre,
  (select count(*) from public.pm_planes where estado = 'cerrado')                                 as planes_cerrados,
  (select count(*) from public.pm_planes)                                                          as planes,
  (select count(*) from public.pm_hallazgos)                                                       as hallazgos,
  (select count(*) from public.pm_acciones)                                                        as acciones,
  (select count(*) from public.audit_log)                                                          as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                    as eslabones_rotos;
