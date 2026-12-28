-- =====================================================================
-- Lectura previa del script 62 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 62, primero en
-- control-entes-prueba.
--   estado: «antes del 62» (o «con el 62» si ya se ejecutó). «A MEDIAS»: NO ejecutar y avisar.
--   «revertido (deshacer_62)»: se ejecutó la reversa (la app no tiene la función; la guarda sigue protegiendo las columnas).
--   formatos_del_61 y unicidad_del_12: true antes y después (el 62 los necesita y no los cambia).
--   guarda_cierre y auditoria_req: true antes y después.
--   columnas_correccion: 0 antes, 4 después. funcion_corregir y guarda_correccion: false antes, true después.
--   requerimientos, registrados_en_app, auditoria y eslabones_rotos: iguales antes y después (el 62 no cambia datos).
--   corregidos: 0 antes y después (cuenta los que ya tienen una corrección).
-- =====================================================================
select
  case
    when to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is null
         and not exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion')
         and not exists (select 1 from information_schema.columns where table_schema = 'public'
                           and table_name = 'requerimientos' and column_name = 'correccion_motivo') then 'antes del 62'
    when to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null
         and has_function_privilege('authenticated', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('correccion_motivo', 'corregido_por', 'corregido_por_email', 'corregido_at')) = 4
      then 'con el 62'
    when to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null
         and not has_function_privilege('authenticated', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('correccion_motivo', 'corregido_por', 'corregido_por_email', 'corregido_at')) = 4
      then 'revertido (deshacer_62)'
    else 'A MEDIAS'
  end                                                                                               as estado,
  exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
            and conname = 'requerimientos_radicado_fmt' and convalidated
            and pg_get_constraintdef(oid) like '%E-[0-9]{4}-[0-9]{6}%'
            and pg_get_constraintdef(oid) like '%[0-9]{16}%')                                       as formatos_del_61,
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq')
                                                                                                    as unicidad_del_12,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgenabled in ('O', 'A'))   as guarda_cierre,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgenabled in ('O', 'A'))          as auditoria_req,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('correccion_motivo', 'corregido_por', 'corregido_por_email', 'corregido_at')) as columnas_correccion,
  to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null
                                                                                                    as funcion_corregir,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgenabled in ('O', 'A')) as guarda_correccion,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.requerimientos where hist_key is null)                               as registrados_en_app,
  (select count(*) from public.requerimientos r
    where to_jsonb(r) ->> 'corregido_at' is not null)                                               as corregidos,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos;
