-- =====================================================================
-- Lectura previa del script 48 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 48, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) columna activo de profiles: debe existir, boolean, no nula, por defecto false (01_schema.sql:51).
--   (3) estado de la guarda: antes del 48 «no existe» y sin disparador; después, «dejada por el 48» con el disparador
--       activo (O). Si sale «DESCONOCIDA», NO ejecutar: alguien creó otra función con ese nombre.
--   (4) disparadores de profiles: antes del 48 solo trg_audit_profiles (AFTER, 01_schema.sql:233). Si aparece otro BEFORE
--       que cambie activo, revisar antes.
--   (5) políticas de profiles: profiles_read (05_actividad_informes.sql:35-36) y profiles_upd (01_schema.sql:350-351).
--       El 48 no las toca.
--   (6) permisos de anon y authenticated sobre profiles (informativo: en el repositorio, select y update para
--       authenticated, 01_schema.sql:379; Supabase puede haber dado más por sus privilegios por defecto; sin política de
--       INSERT la RLS lo niega igual).
--   (7) funciones security definer de public cuyo código menciona profiles y escribe (insert o update): solo debe salir
--       handle_new_user (crea inactivo, 45). Cualquier otra pasaría la guarda (corre como su dueño): revisarla antes.
--   (8) quien ejecuta: el rol actual, si es superusuario y si puede tomar el rol authenticated (la autoprueba del 48 lo
--       usa; si sale false, el 48 avisa con un NOTICE y esa parte la cubre la prueba de PGlite).
--   (9) perfiles por estado (informativo; el 48 no cambia datos).
-- =====================================================================
select version() as version_postgres;

-- (2) columna activo
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'profiles' and column_name = 'activo';

-- (3) guarda del 48
select coalesce((select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                          when '11637ffcf7aa5e165626beb03545aa98' then 'dejada por el 48'
                          else 'DESCONOCIDA' end
                   from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'profiles_activar_guard'
                  limit 1), 'no existe') as estado_guarda,
       (select t.tgenabled::text from pg_trigger t
         where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard') as disparador_48;

-- (4) disparadores de profiles
select t.tgname as disparador, pg_get_triggerdef(t.oid) as definicion, t.tgenabled::text as estado
  from pg_trigger t
 where t.tgrelid = 'public.profiles'::regclass and not t.tgisinternal
 order by 1;

-- (5) políticas de profiles
select policyname, cmd, roles, qual, with_check
  from pg_policies
 where schemaname = 'public' and tablename = 'profiles'
 order by 1;

-- (6) permisos sobre profiles
select grantee, string_agg(privilege_type, ', ' order by privilege_type) as permisos
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon', 'authenticated', 'service_role')
 group by grantee
 order by 1;

-- (7) funciones security definer que escriben profiles
select p.oid::regprocedure::text as funcion, pg_get_userbyid(p.proowner) as dueno
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prosecdef
   and p.prosrc ~* '(update|insert\s+into)\s+(public\.)?profiles'
 order by 1;

-- (8) quien ejecuta
select current_user as rol_actual,
       (select rolsuper from pg_roles where rolname = current_user) as superusuario,
       pg_has_role(current_user, 'authenticated', 'member') as puede_tomar_authenticated,
       has_database_privilege('authenticated', current_database(), 'TEMPORARY') as authenticated_crea_temporales;

-- (9) perfiles por estado
select activo, count(*) as cuantas from public.profiles group by activo order by activo;
