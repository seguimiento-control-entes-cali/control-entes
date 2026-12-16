-- =====================================================================
-- REVERSA del script 51 (registrar la suscripción de un PM_01 con las dos firmas y el plan firmado). SOLO si algo sale
-- mal después de aplicarlo. Requiere la aprobación expresa de Erika.
--   · El disparador trg_pm_suscripcion_registro_firmas se DESACTIVA (no se borra; su función queda, sin uso): registrar
--     la suscripción vuelve a pedir solo lo del 43 (firmante) y la regla H1 del 40.
--   · A la función pm_cargar_plan_firmado se le quita EXECUTE para authenticated (no se borra): la 3.0 ya no puede cargar
--     el plan firmado y lo dice con el mensaje de la base.
--   · La columna pm_planes.plan_firmado_doc_id y los documentos cargados QUEDAN: no se pierde nada.
-- Volver a aplicar el 51 activa de nuevo el disparador y el permiso (51, pasos 4 y 5).
-- Guardia: si alguna función no es la del 51 (huella md5 sin CR ni espacios al final de línea) o el disparador no usa la
-- suya, se detiene SIN cambiar nada. Se puede ejecutar más de una vez. No cambia datos.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if to_regprocedure('public.pm_planes_firmas_guard()') is null
     or to_regprocedure('public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)') is null then
    raise exception 'No existen las funciones del 51: el 51 no está aplicado. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_planes_firmas_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        = 'bdb42f8902d91eae3d6222ae3ac4a3c7')
     or not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)')
                       and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                           = '75100d2bedd0d5f8c3023729b3e80813') then
    raise exception 'Las funciones no son las del script 51. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
                    and t.tgfoid = to_regprocedure('public.pm_planes_firmas_guard()')) then
    raise exception 'El disparador trg_pm_suscripcion_registro_firmas no existe o no usa la función del 51. No se cambió nada.';
  end if;
end $$;

alter table public.pm_planes disable trigger trg_pm_suscripcion_registro_firmas;
revoke execute on function public.pm_cargar_plan_firmado(uuid, text, text, bigint, text) from authenticated;

commit;

-- Verificación (solo lectura): todo en true
select
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
             and t.tgenabled = 'D')                                                             as disparador_51_desactivado,
  not has_function_privilege('authenticated', 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)', 'execute')
                                                                                                as carga_sin_permiso,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')
  and exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_suscripcion_registro'
                and tgenabled <> 'D')                                                           as h1_y_43_siguen,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pm_planes'
            and column_name = 'plan_firmado_doc_id')                                            as columna_conservada;
