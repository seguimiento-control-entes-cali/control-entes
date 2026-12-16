-- =====================================================================
-- REVERSA del script 54 (permisos mínimos). SOLO si algo sale mal después de aplicarlo. Devuelve las 11 funciones de
-- disparador a como estaban (sin search_path fijo, ejecutables) y los permisos que Supabase da por defecto a authenticated y,
-- en las 5 tablas y la vista que los tenían, a anon. La prueba compara los permisos con los de antes del 54: quedan iguales. Reabre QA-2 y QA-5. Requiere la aprobación expresa de Erika. No cambia
-- datos. Se puede ejecutar más de una vez. Volver a aplicar el 54 los quita de nuevo.
-- =====================================================================
begin;

do $$
declare
  f text;
  t text;
  v_mantener text := case when current_setting('server_version_num')::int >= 170000 then ', maintain' else '' end;
begin
  foreach f in array array['audit_block_changes', 'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard',
    'pm_calificacion_guard', 'pm_hallazgos_rol_guard', 'pm_planes_rol_guard', 'pm_planes_suscribir_guard',
    'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard'] loop
    execute format('alter function public.%I() reset search_path', f);
    execute format('grant execute on function public.%I() to public, anon, authenticated', f);
  end loop;
  foreach t in array array['config', 'dependencias', 'entes', 'profiles', 'requerimientos', 'v_cumplimiento_organismo'] loop
    execute format('grant all on public.%I to anon', t);
  end loop;
  grant all on all sequences in schema public to anon, authenticated;
  -- las tablas de solo lectura (audit_log, alertas_log, descargas, pm_avisos) no los tenían
  for t in select c.relname from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
              and has_table_privilege('authenticated', c.oid, 'insert') loop
    execute format('grant truncate, references, trigger' || v_mantener || ' on public.%I to authenticated', t);
  end loop;
  if v_mantener <> '' then
    execute 'grant maintain on public.v_requerimientos to authenticated';  -- el 26 le quitó los demás y dejó este
  end if;
  alter default privileges for role postgres in schema public grant all on tables to anon, authenticated;
  alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated;
end $$;

commit;

-- Verificación (solo lectura): todo en true
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proconfig is null
     and proname in ('audit_block_changes', 'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard',
                     'pm_calificacion_guard', 'pm_hallazgos_rol_guard', 'pm_planes_rol_guard', 'pm_planes_suscribir_guard',
                     'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard')) = 11                     as once_sin_search_path,
  has_table_privilege('anon', 'public.config', 'select')                                          as anon_con_permisos,
  has_table_privilege('authenticated', 'public.requerimientos', 'truncate')                       as cuentas_con_truncate;
