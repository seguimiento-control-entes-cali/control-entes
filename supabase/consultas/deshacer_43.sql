-- =====================================================================
-- REVERSA del script 43 (registrar la suscripción con nombre y cargo de quien firmó). SOLO si algo sale mal después de
-- aplicarlo. El disparador trg_pm_suscripcion_registro se DESACTIVA (no se borra; la función pm_planes_suscripcion_guard
-- queda, sin uso). Las columnas nuevas de pm_planes (suscrito_nombre, suscrito_cargo, suscripcion_registrada_uid y
-- suscripcion_registrada_at) QUEDAN con sus datos: no se pierde lo registrado. Con eso, pasar un plan a «en ejecución»
-- vuelve a no exigir nombre ni cargo (la regla H1 del 40 sigue). No cambia datos. Requiere la aprobación expresa de Erika.
-- Volver a aplicar el 43 lo activa de nuevo (43, paso 4).
-- Guardia: si la función no es la del 43 (huella md5 sin CR ni espacios al final de línea) o el disparador no la usa, se
-- detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if to_regprocedure('public.pm_planes_suscripcion_guard()') is null then
    raise exception 'No existe public.pm_planes_suscripcion_guard(): el 43 no está aplicado. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        = '5fb8d024ab3cd656dbecd9e22473ad78') then
    raise exception 'public.pm_planes_suscripcion_guard no es la del script 43. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
                    and t.tgfoid = to_regprocedure('public.pm_planes_suscripcion_guard()')) then
    raise exception 'El disparador trg_pm_suscripcion_registro no existe o no usa la función del 43. No se cambió nada.';
  end if;
end $$;

alter table public.pm_planes disable trigger trg_pm_suscripcion_registro;

commit;

-- Verificación (solo lectura): todo en true
select
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
             and t.tgenabled = 'D')                                                         as disparador_43_desactivado,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')                                                          as regla_h1_sigue,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_audit_pm_planes'
            and tgenabled <> 'D')                                                          as auditoria_de_planes_sigue,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pm_planes'
     and column_name in ('suscrito_nombre', 'suscrito_cargo', 'suscripcion_registrada_uid', 'suscripcion_registrada_at')) = 4
                                                                                           as columnas_conservadas;
