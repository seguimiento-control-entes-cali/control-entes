-- =====================================================================
-- REVERSA del script 52 (auditoría de Configuración). SOLO si algo sale mal después de aplicarlo. Los disparadores
-- trg_audit_config y trg_audit_config_upd se DESACTIVAN (no se borran). Con eso los cambios de Configuración vuelven a
-- no dejar rastro (se reabre el hallazgo S-3). No cambia datos ni toca las filas ya guardadas en audit_log (la cadena
-- sigue íntegra). Requiere la aprobación expresa de Erika. Volver a aplicar el 52 los deja activos de nuevo.
-- Guardia: si algún disparador no existe o no llama a audit_trigger, se detiene SIN cambiar nada. Se puede ejecutar
-- más de una vez. Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if (select count(*) from pg_trigger t
       where t.tgrelid = 'public.config'::regclass and t.tgname in ('trg_audit_config', 'trg_audit_config_upd')
         and t.tgfoid = 'public.audit_trigger()'::regprocedure) <> 2 then
    raise exception 'No están los dos disparadores del 52 con audit_trigger en public.config. No se cambió nada.';
  end if;
end $$;

alter table public.config disable trigger trg_audit_config;
alter table public.config disable trigger trg_audit_config_upd;

commit;

-- Verificación (solo lectura): todo en true
select
  (select count(*) from pg_trigger t
    where t.tgrelid = 'public.config'::regclass and t.tgname in ('trg_audit_config', 'trg_audit_config_upd')
      and t.tgenabled = 'D') = 2                                                         as disparadores_52_desactivados,
  (select count(*) from public.config) = 1                                               as config_sin_cambios;
