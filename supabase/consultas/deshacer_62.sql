-- =====================================================================
-- REVERSA del script 62. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · El disparador trg_req_z62_correccion se DESACTIVA (no se quita): el Super administrador vuelve a poder cambiar los
--     datos con una escritura directa, como antes del 62 (sin motivo).
--   · La función corregir_requerimiento deja de estar disponible para la app (se le quita el permiso de ejecución a
--     authenticated): el botón «Corregir» de la 3.0 mostrará el error de permisos.
--   · Se CONSERVAN las columnas de la corrección con lo que tengan (los motivos ya escritos siguen en ellas y en la
--     auditoría). Para volver a pedir el motivo, ejecutar el 62 otra vez.
-- =====================================================================
begin;

do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass) then
    alter table public.requerimientos disable trigger trg_req_z62_correccion;
  end if;
  if to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null then
    revoke execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from authenticated;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true
select
  not exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgenabled in ('O', 'A'))    as guarda_desactivada,
  to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is null
    or not has_function_privilege('authenticated',
             'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')          as sin_permiso_app;
