-- =====================================================================
-- REVERSA del script 48 (activar una cuenta solo por la función gestion-cuentas). SOLO si algo sale mal después de
-- aplicarlo. El disparador trg_profiles_activar_guard se DESACTIVA (no se borra; la función profiles_activar_guard queda,
-- sin uso). Con eso el Super administrador vuelve a poder poner activo = true directo por la API (se vuelve a abrir la
-- observación O1 de docs/backend/VALIDACION_PR_113.md §3). No cambia datos. Requiere la aprobación expresa de Erika.
-- Volver a aplicar el 48 lo activa de nuevo (48, paso 3).
-- Guardia: si la función no es la del 48 (huella md5 sin CR ni espacios al final de línea) o el disparador no la usa, se
-- detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if to_regprocedure('public.profiles_activar_guard()') is null then
    raise exception 'No existe public.profiles_activar_guard(): el 48 no está aplicado. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.profiles_activar_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        = '11637ffcf7aa5e165626beb03545aa98') then
    raise exception 'public.profiles_activar_guard no es la del script 48. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
                    and t.tgfoid = to_regprocedure('public.profiles_activar_guard()')) then
    raise exception 'El disparador trg_profiles_activar_guard no existe o no usa la función del 48. No se cambió nada.';
  end if;
end $$;

alter table public.profiles disable trigger trg_profiles_activar_guard;

commit;

-- Verificación (solo lectura): todo en true
select
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
             and t.tgenabled = 'D')                                                         as disparador_48_desactivado,
  exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'trg_audit_profiles'
            and tgenabled <> 'D')                                                          as auditoria_de_perfiles_sigue,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles'
            and policyname = 'profiles_upd')                                               as profiles_upd_sigue;
