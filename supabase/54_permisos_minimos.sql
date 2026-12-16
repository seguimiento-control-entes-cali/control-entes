-- =====================================================================
-- 54 · Permisos mínimos para la sesión anónima y para las cuentas, y search_path fijo en las funciones de disparador
-- (hallazgos QA-2 y QA-5, docs/datic/evidencias/PRUEBAS_INTEGRALES_2026-12-08.md; permisos por defecto de Supabase)
--
-- Qué pasa (leído en producción y en control-entes-prueba el 16-dic-2026):
--   · anon (la clave pública, sin sesión) conserva TODOS los permisos en config, dependencias, entes, profiles,
--     requerimientos y la vista v_cumplimiento_organismo, y sobre las secuencias. Las políticas (RLS) no le dejan ver ni
--     cambiar filas, pero el permiso sobra: la app no lee ninguna tabla sin sesión.
--   · authenticated (las cuentas con sesión) tiene TRUNCATE, REFERENCES, TRIGGER y MAINTAIN en casi todas las tablas, y
--     UPDATE en las secuencias. TRUNCATE (vaciar una tabla) NO pasa por las políticas ni deja rastro en la auditoría. La API
--     de Supabase no ofrece esa orden, así que hoy no se puede usar desde la app, pero el rol del backend (ce_app, script 37)
--     actúa como authenticated: se quita antes de conectarlo.
--   · 11 funciones de disparador no tienen search_path fijo (aviso del asesor de Supabase) y cualquiera las puede ejecutar.
--
-- Qué cambia:
--   1. anon: ningún permiso sobre tablas, vistas ni secuencias de public.
--   2. authenticated: sin TRUNCATE, REFERENCES, TRIGGER ni MAINTAIN en las tablas y vistas, y sin UPDATE en las secuencias.
--      Conserva SELECT, INSERT, UPDATE y DELETE tal como los tenga cada tabla: los gobierna la RLS.
--   3. Lo mismo para las tablas y secuencias que cree postgres en adelante (permisos por defecto).
--   4. Las 11 funciones de disparador: search_path = public y sin EXECUTE de public, anon ni authenticated (un disparador no
--      revisa EXECUTE de quien hace el cambio). service_role conserva el suyo, escrito de forma expresa.
--
-- Qué NO cambia: las políticas, el código de las funciones (sus huellas md5 quedan iguales), los datos, los permisos de
-- service_role, ni hoy_colombia() y fecha_colombia() para anon (las usa la consulta diaria, scripts/mantener-activo.mjs:19).
-- org_key, pm_interno, pm_misma_operacion y pm_resolucion_de siguen sin search_path fijo, por la decisión del script 45
-- (45:36-39): no son security definer y fijárselo impide que PostgreSQL las expanda en línea.
-- Las funciones del esquema net (pg_net) no se pueden limitar aquí: son de supabase_admin y postgres no puede revocarlas.
--
-- Protección: revisa que las 11 funciones existan, una sola de cada una, de tipo disparador y sin security definer, y que
-- authenticated tenga SELECT en requerimientos. Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Al final, dentro de la transacción, comprueba que no quedó ningún permiso sobrante (postgres solo puede quitar los que dio
-- el dueño de cada objeto: si alguno viniera de otro rol, REVOKE avisaría sin quitarlo) y que authenticated conserva
-- exactamente los SELECT, INSERT, UPDATE y DELETE que tenía; si no, se deshace todo. Se puede repetir. No cambia datos.
-- Si después se vuelve a ejecutar un script que reemplaza alguna de las 11 funciones (01, 13, 20, 28, 31, 39, 40 o 44, o las
-- reversas del 39 y del 40), esa función pierde el search_path fijo: hay que repetir el 54.
-- Requiere: 01 a 51. Lectura previa: supabase/consultas/lectura_previa_54.sql. Reversa: supabase/consultas/deshacer_54.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

do $$
declare
  v_funciones constant text[] := array['audit_block_changes', 'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard',
    'pm_calificacion_guard', 'pm_hallazgos_rol_guard', 'pm_planes_rol_guard', 'pm_planes_suscribir_guard',
    'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard'];
  v_lista text;
  v_antes text;
  v_despues text;
  v_mantener text := case when current_setting('server_version_num')::int >= 170000 then ', maintain' else '' end;
  f text;
  r record;
begin
  -- 1. Protección
  foreach f in array v_funciones loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = f) <> 1
       or not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = f
                         and prorettype = 'trigger'::regtype and not prosecdef) then
      raise exception 'La función de disparador public.% no está como se esperaba. No se cambió nada.', f;
    end if;
  end loop;
  if not has_table_privilege('authenticated', 'public.requerimientos', 'select') then
    raise exception 'authenticated no tiene SELECT en requerimientos: estado inesperado. No se cambió nada.';
  end if;

  -- Lo que authenticated puede hacer con los datos, antes
  select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) into v_antes
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');

  -- 2. Permisos sobre tablas, vistas y secuencias
  revoke all on all tables in schema public from anon;
  revoke all on all sequences in schema public from anon;
  execute 'revoke truncate, references, trigger' || v_mantener || ' on all tables in schema public from authenticated';
  revoke update on all sequences in schema public from authenticated;

  -- 3. Permisos por defecto de lo que cree postgres en adelante
  alter default privileges for role postgres in schema public revoke all on tables from anon;
  alter default privileges for role postgres in schema public revoke all on sequences from anon;
  execute 'alter default privileges for role postgres in schema public revoke truncate, references, trigger' || v_mantener
          || ' on tables from authenticated';
  alter default privileges for role postgres in schema public revoke update on sequences from authenticated;

  -- 4. Funciones de disparador
  foreach f in array v_funciones loop
    execute format('alter function public.%I() set search_path = public', f);
    execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
    execute format('grant execute on function public.%I() to service_role', f);
  end loop;

  -- 5. Comprobación antes de confirmar
  select string_agg(distinct c.relname || ' (' || a.grantee::regrole || ')', ', ') into v_lista
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
     and (a.grantee = 'anon'::regrole
          or (a.grantee = 'authenticated'::regrole
              and (case when c.relkind = 'S' then a.privilege_type = 'UPDATE'
                        else a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE') end)));
  if v_lista is not null then
    raise exception 'Quedaron permisos sin quitar en: %. Se deshace todo.', v_lista;
  end if;
  select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) into v_despues
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  if v_antes is distinct from v_despues then
    raise exception 'Cambiaron los permisos de datos de authenticated. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
with rel as (
  select c.oid, c.relname, c.relkind, a.grantee, a.privilege_type
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
), fn as (
  select p.* from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('audit_block_changes',
    'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard', 'pm_calificacion_guard', 'pm_hallazgos_rol_guard',
    'pm_planes_rol_guard', 'pm_planes_suscribir_guard', 'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard')
)
select
  not exists (select 1 from rel where grantee = 'anon'::regrole)                                        as anon_sin_permisos,
  not exists (select 1 from rel where grantee = 'authenticated'::regrole and relkind <> 'S'
                and privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))                      as cuentas_solo_datos,
  not exists (select 1 from rel where grantee = 'authenticated'::regrole and relkind = 'S'
                and privilege_type = 'UPDATE')                                                          as secuencias_sin_update,
  not exists (select 1 from rel where grantee = 0)                                                      as public_sin_permisos,
  (select count(*) from fn where proconfig = array['search_path=public']) = 11                         as once_con_search_path,
  not exists (select 1 from fn where has_function_privilege('anon', oid, 'execute')
                 or has_function_privilege('authenticated', oid, 'execute'))                            as once_sin_execute,
  not exists (select 1 from pg_default_acl d, lateral aclexplode(d.defaclacl) a
               where d.defaclnamespace = 'public'::regnamespace and d.defaclrole = 'postgres'::regrole
                 and d.defaclobjtype in ('r', 'S')
                 and (a.grantee = 'anon'::regrole
                      or (a.grantee = 'authenticated'::regrole and d.defaclobjtype = 'r'
                          and a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
                      or (a.grantee = 'authenticated'::regrole and d.defaclobjtype = 'S'
                          and a.privilege_type = 'UPDATE')))                                            as por_defecto_limpios,
  has_function_privilege('anon', 'public.hoy_colombia()', 'execute')                                    as consulta_diaria_intacta;
