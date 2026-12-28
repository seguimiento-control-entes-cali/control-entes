-- =====================================================================
-- Lectura previa del script 63 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 63, primero en
-- control-entes-prueba.
--   estado: «antes del 63» (o «con el 63» si ya se ejecutó). «A MEDIAS»: NO ejecutar y avisar.
--   «revertido (deshacer_63)»: se ejecutó la reversa (la app no tiene la función; la guarda sigue protegiendo las columnas).
--   guarda_cierre_del_39, auditoria_req y cerrar_del_47: true antes y después (el 63 los necesita y no los cambia).
--   columnas_reapertura: 0 antes, 4 después. funcion_reabrir y guarda_reapertura: false antes, true después.
--   requerimientos, cerrados, cerrados_del_excel, auditoria y eslabones_rotos: iguales antes y después (el 63 no
--   cambia datos). reabiertos: 0 antes y después (cuenta los que ya tienen una reapertura).
-- =====================================================================
select
  case
    when to_regprocedure('public.reabrir_requerimiento(uuid,text)') is null
         and not exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura')
         and not exists (select 1 from information_schema.columns where table_schema = 'public'
                           and table_name = 'requerimientos' and column_name = 'reapertura_motivo') then 'antes del 63'
    when to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null
         and has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('reapertura_motivo', 'reabierto_por', 'reabierto_por_email', 'reabierto_at')) = 4
      then 'con el 63'
    when to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null
         and not has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('reapertura_motivo', 'reabierto_por', 'reabierto_por_email', 'reabierto_at')) = 4
      then 'revertido (deshacer_63)'
    else 'A MEDIAS'
  end                                                                                               as estado,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgenabled in ('O', 'A'))
    and position('req.interno' in coalesce((select prosrc from pg_proc
                   where oid = to_regprocedure('public.req_cierre_guard()')), '')) > 0                as guarda_cierre_del_39,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgenabled in ('O', 'A'))          as auditoria_req,
  to_regprocedure('public.cerrar_requerimiento(uuid,text,date,text,text)') is not null
    and position('storage.objects' in coalesce((select prosrc from pg_proc
                   where oid = to_regprocedure('public.cerrar_requerimiento(uuid,text,date,text,text)')), '')) > 0
                                                                                                    as cerrar_del_47,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('reapertura_motivo', 'reabierto_por', 'reabierto_por_email', 'reabierto_at')) as columnas_reapertura,
  to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null                             as funcion_reabrir,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgenabled in ('O', 'A')) as guarda_reapertura,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.requerimientos where estado = 'cerrado')                             as cerrados,
  (select count(*) from public.requerimientos where estado = 'cerrado' and hist_key is not null)    as cerrados_del_excel,
  (select count(*) from public.requerimientos r
    where to_jsonb(r) ->> 'reabierto_at' is not null)                                               as reabiertos,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos;
