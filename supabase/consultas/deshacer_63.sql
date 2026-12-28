-- =====================================================================
-- REVERSA del script 63. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · La función reabrir_requerimiento deja de estar disponible para la app (se le quita el permiso de ejecución a
--     authenticated): el botón «Reabrir» de la 3.0 mostrará el error de permisos. Reabrir vuelve a ser solo del SQL Editor,
--     como antes del 63. La guarda del cierre del 39 no se toca.
--   · El disparador trg_req_z63_reapertura SIGUE ACTIVO (no se desactiva ni se quita): las columnas de la reapertura
--     (reapertura_motivo, reabierto_por, reabierto_por_email, reabierto_at) siguen sin poder escribirse a mano por la API.
--     La guarda solo protege esas cuatro columnas, así que dejarla encendida no frena nada más; sin ella, quien tenga
--     permiso de actualizar requerimientos (política req_upd, 01_schema.sql) podría escribir en ellas un motivo o una
--     persona falsos (observación O-1 de docs/backend/VALIDACION_PR_266.md).
--   · Se CONSERVAN las columnas de la reapertura con lo que tengan (los motivos ya escritos siguen en ellas y en la
--     auditoría). Los requerimientos que se reabrieron siguen abiertos. Para volver a ofrecer «Reabrir», ejecutar el 63 otra vez.
--   · Versiones anteriores de esta reversa desactivaban el disparador: si se ejecutó una de ellas, esta lo vuelve a activar.
-- =====================================================================
begin;

do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgrelid = 'public.requerimientos'::regclass) then
    alter table public.requerimientos enable trigger trg_req_z63_reapertura;
  end if;
  if to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null then
    revoke execute on function public.reabrir_requerimiento(uuid, text) from authenticated;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true
select
  exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = to_regprocedure('public.req_reapertura_guard()') and tgenabled in ('O', 'A'))
    or not exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'requerimientos' and column_name = 'reapertura_motivo')                 as columnas_protegidas,
  to_regprocedure('public.reabrir_requerimiento(uuid,text)') is null
    or not has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')       as sin_permiso_app;
