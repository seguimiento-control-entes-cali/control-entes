-- =====================================================================
-- REVERSA del script 53 (registro de descargas). SOLO si algo sale mal después de aplicarlo. No borra nada: quita a
-- authenticated el permiso de ejecutar registrar_descarga y de insertar en public.descargas, y desactiva el disparador
-- que sella usuario y fecha. Las filas ya registradas quedan (y siguen en audit_log; la cadena sigue íntegra).
-- Si la 3.0 ya llama a la función, ANTES hay que quitar esa llamada (si no, sus descargas darían error).
-- Requiere la aprobación expresa de Erika. Volver a aplicar el 53 lo deja como estaba. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if to_regclass('public.descargas') is null or to_regprocedure('public.registrar_descarga(text,text)') is null then
    raise exception 'El 53 no está aplicado (falta la tabla o la función). No se cambió nada.';
  end if;
end $$;

revoke execute on function public.registrar_descarga(text, text) from authenticated;
revoke insert on public.descargas from authenticated;
alter table public.descargas disable trigger trg_descargas_sellar;

commit;

-- Verificación (solo lectura): todo en true
select
  not has_function_privilege('authenticated', 'public.registrar_descarga(text,text)', 'execute') as funcion_sin_permiso,
  not has_any_column_privilege('authenticated', 'public.descargas', 'insert')                   as tabla_sin_insertar,
  exists (select 1 from pg_trigger where tgrelid = 'public.descargas'::regclass
           and tgname = 'trg_audit_descargas' and tgenabled = 'O')                              as auditoria_sigue;
