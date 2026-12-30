-- =====================================================================
-- REVERSA del script 70. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · Las funciones cerrar_con_orfeo y revisar_cierre_orfeo dejan de estar disponibles para la app (se les quita el
--     permiso de ejecución a authenticated): el botón «Cerrar con ORFEO» de la 3.0 mostrará el error de permisos. Cerrar
--     vuelve a ser solo con el PDF (cerrar_requerimiento, 47), como antes del 70. La guarda del cierre del 39 no se toca.
--   · El disparador trg_req_z70_cierre_orfeo SIGUE ACTIVO (no se desactiva ni se quita): las columnas del cierre con ORFEO
--     (cierre_orfeo_motivo, cierre_orfeo_por, cierre_orfeo_por_email, cierre_orfeo_at, cierre_orfeo_nota) siguen sin poder escribirse a mano
--     por la API (misma razón que la O-1 del 63: sin ella, quien pueda actualizar requerimientos escribiría un motivo o
--     una persona falsos).
--   · NO reabre nada: los requerimientos ya cerrados con ORFEO siguen cerrados, con su radicado de respuesta y su motivo
--     (en las columnas y en la auditoría). Si alguno se cerró por error, se reabre con «Reabrir» (63), con motivo.
--   · La guarda sigue exigiendo la nota a todo cerrado sin radicado de salida (los respondidos como anexo). No cambia
--     ningún dato.
--   · Para volver a ofrecer «Cerrar con ORFEO», ejecutar el 70 otra vez.
-- =====================================================================
begin;

do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass) then
    alter table public.requerimientos enable trigger trg_req_z70_cierre_orfeo;
  end if;
  if to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is not null then
    revoke execute on function public.cerrar_con_orfeo(jsonb, text) from authenticated;
  end if;
  if to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is not null then
    revoke execute on function public.revisar_cierre_orfeo(jsonb) from authenticated;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true
select
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = to_regprocedure('public.req_cierre_orfeo_guard()') and tgenabled in ('O', 'A'))
    or not exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'requerimientos' and column_name = 'cierre_orfeo_motivo')               as columnas_protegidas,
  (to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is null
    or not has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute'))
    and (to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is null
    or not has_function_privilege('authenticated', 'public.revisar_cierre_orfeo(jsonb)', 'execute'))       as sin_permiso_app;
