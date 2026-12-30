-- =====================================================================
-- Lectura previa del script 70 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 70, primero en
-- control-entes-prueba.
--   estado: «antes del 70» (o «con el 70» si ya se ejecutó). «A MEDIAS»: NO ejecutar y avisar.
--   «revertido (deshacer_70)»: se ejecutó la reversa (la app no tiene las funciones; la guarda sigue protegiendo las columnas).
--   guarda_cierre_del_39, auditoria_req y orfeo_unico: true antes y después (el 70 los necesita y no los cambia).
--   columnas_cierre_orfeo: 0 antes, 5 después. funciones_70 y guarda_cierre_orfeo: false antes, true después.
--   requerimientos, abiertos, cerrados, cerrados_sin_pdf, auditoria y eslabones_rotos: iguales antes y después (el 70 no
--   cambia datos). cerrados_con_orfeo y cerrados_sin_radicado: 0 antes y después (cuentan los cerrados con «Cerrar
--   con ORFEO» y los cerrados sin radicado de salida). Si cerrados_sin_radicado NO es 0 antes del 70, NO ejecutar y
--   avisar: la guarda del 70 rechazaría cualquier cambio a esos requerimientos hasta que tengan nota.
-- =====================================================================
select
  case
    when to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is null
         and to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is null
         and not exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo')
         and not exists (select 1 from information_schema.columns where table_schema = 'public'
                           and table_name = 'requerimientos' and column_name = 'cierre_orfeo_motivo') then 'antes del 70'
    when to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is not null
         and to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is not null
         and has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
         and has_function_privilege('authenticated', 'public.revisar_cierre_orfeo(jsonb)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('cierre_orfeo_motivo', 'cierre_orfeo_por', 'cierre_orfeo_por_email', 'cierre_orfeo_at',
                                    'cierre_orfeo_nota')) = 5
      then 'con el 70'
    when to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is not null
         and not has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
         and exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgenabled in ('O', 'A'))
         and (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
                and column_name in ('cierre_orfeo_motivo', 'cierre_orfeo_por', 'cierre_orfeo_por_email', 'cierre_orfeo_at',
                                    'cierre_orfeo_nota')) = 5
      then 'revertido (deshacer_70)'
    else 'A MEDIAS'
  end                                                                                               as estado,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgenabled in ('O', 'A'))
    and position('req.interno' in coalesce((select prosrc from pg_proc
                   where oid = to_regprocedure('public.req_cierre_guard()')), '')) > 0                as guarda_cierre_del_39,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgenabled in ('O', 'A'))          as auditoria_req,
  exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
            and conname = 'requerimientos_orfeo_unq' and contype = 'u')                               as orfeo_unico,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('cierre_orfeo_motivo', 'cierre_orfeo_por', 'cierre_orfeo_por_email', 'cierre_orfeo_at',
                          'cierre_orfeo_nota'))                                                      as columnas_cierre_orfeo,
  to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is not null
    and to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is not null                          as funciones_70,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgenabled in ('O', 'A')) as guarda_cierre_orfeo,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.requerimientos where estado = 'abierto')                             as abiertos,
  (select count(*) from public.requerimientos where estado = 'cerrado')                             as cerrados,
  (select count(*) from public.requerimientos where estado = 'cerrado' and soporte_path is null)    as cerrados_sin_pdf,
  (select count(*) from public.requerimientos r
    where to_jsonb(r) ->> 'cierre_orfeo_at' is not null)                                            as cerrados_con_orfeo,
  (select count(*) from public.requerimientos where estado = 'cerrado' and orfeo_salida is null)  as cerrados_sin_radicado,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos;
