-- =====================================================================
-- 37 · Rol de la aplicación del backend: ce_app (paso B-20; DISENO_BACKEND §4.2 y observaciones V-01 a V-05)
--
-- Para qué: el backend (FastAPI) se conectará a la base con un rol PROPIO en lugar de usar la llave de servicio.
-- Ese rol no puede nada por sí mismo: para trabajar, el backend abre una transacción, fija el usuario de la petición
-- (request.jwt.claims y request.jwt.claim.sub, con alcance local) y se CAMBIA al rol authenticated (set local role).
-- Así las políticas RLS, current_rol() y las funciones siguen decidiendo igual que hoy con la Data API. Si un error del
-- backend olvidara el cambio de rol, la consulta falla con «permiso denegado» en lugar de ejecutarse sin control.
--
-- Qué crea (SOLO esto; no cambia tablas, políticas, funciones, permisos ni datos existentes):
--   · el rol ce_app: con inicio de sesión (LOGIN), sin SUPERUSER, sin BYPASSRLS, sin CREATEDB, sin CREATEROLE, sin
--     REPLICATION, y NOINHERIT (no hereda los permisos de los roles de los que es miembro);
--   · una sola pertenencia: ce_app es miembro de authenticated (para poder hacer SET ROLE authenticated) SIN heredar
--     sus permisos. Cómo se declara depende de la versión de PostgreSQL:
--       - PostgreSQL 16 o más nuevo: GRANT authenticated TO ce_app WITH INHERIT FALSE, SET TRUE (opciones por
--         concesión, documentadas en la página de GRANT de PostgreSQL 16);
--       - PostgreSQL 15 o anterior: no existen esas opciones; vale el atributo NOINHERIT del rol, que desde siempre
--         impide heredar permisos (GRANT authenticated TO ce_app a secas).
--     La versión de PostgreSQL de producción está POR VERIFICAR (docs/backend/PREGUNTAS_ABIERTAS.md, P-14): el script
--     decide por server_version_num y funciona en ambas. Si Supabase impide el GRANT al usuario del SQL Editor (en
--     PostgreSQL 16+ hace falta ADMIN OPTION sobre authenticated), el script se detiene con el error de PostgreSQL y no
--     queda nada a medias (una sola transacción): POR VERIFICAR en control-entes-prueba.
--
-- NO incluye contraseña. El rol queda con LOGIN pero SIN contraseña: nadie puede iniciar sesión con él hasta que Erika
-- la fije, por separado, en el SQL Editor de ese proyecto, con una contraseña larga y aleatoria que se guarda SOLO en
-- los secretos del alojamiento del backend (nunca en el repositorio ni en un mensaje):
--     alter role ce_app password '<la contraseña, escrita solo en el SQL Editor>';
-- (Para el pooler de Supabase en modo transacción el nombre de usuario de conexión puede llevar un sufijo del proyecto:
-- POR VERIFICAR en el panel, paso B-40.)
--
-- Lo que ce_app SÍ puede hacer sin cambiar de rol, y por qué es aceptable (observación V-03): PostgreSQL da EXECUTE a
-- PUBLIC en toda función nueva y los scripts anteriores solo lo quitaron en algunas. Por eso ce_app puede ejecutar las
-- funciones que listan las consultas de verificación de abajo. No se revoca nada a PUBLIC aquí (cambiaría permisos de
-- producción y necesita un script aparte aprobado por Erika). Ver el hallazgo sobre org_oficial en PLAN_CONSTRUCCION.
--
-- Requiere: scripts 01 a 34 y el rol authenticated (lo crea Supabase). Se puede ejecutar más de una vez. No cambia datos.
-- NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba (paso B-40).
-- Para deshacerlo: reasignar nada (el rol no es dueño de objetos) y  drop role ce_app;  (ver CONVIVENCIA §5).
-- =====================================================================
begin;

-- 1. El rol (si ya existe, se deja con los mismos atributos; si trae privilegios de más, se detiene SIN cambiar nada)
do $$
declare r pg_roles;
begin
  select * into r from pg_roles where rolname = 'ce_app';
  if not found then
    -- Los valores por omisión de CREATE ROLE ya son NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
    -- no se escriben para que un usuario sin esos atributos tampoco necesite permiso para nombrarlos.
    create role ce_app login noinherit;
  else
    if r.rolsuper or r.rolbypassrls or r.rolcreatedb or r.rolcreaterole or r.rolreplication then
      raise exception 'El rol ce_app ya existe con privilegios de más (superusuario, bypassrls, createdb, createrole o replication). Revíselo a mano: no se cambió nada.';
    end if;
    alter role ce_app login noinherit;
  end if;
end $$;

-- 2. Pertenencias: solo authenticated y sin ADMIN OPTION (si no es así, se detiene SIN cambiar nada)
do $$
declare v_otros text;
begin
  select string_agg(g.rolname, ', ' order by g.rolname) into v_otros
    from pg_auth_members m
    join pg_roles g on g.oid = m.roleid
    join pg_roles u on u.oid = m.member
   where u.rolname = 'ce_app' and g.rolname <> 'authenticated';
  if v_otros is not null then
    raise exception 'El rol ce_app ya es miembro de otros roles (%). Revíselo a mano: no se cambió nada.', v_otros;
  end if;
  -- Con ADMIN OPTION, ce_app podría dar o quitar authenticated a otros roles (por ejemplo, quitárselo al de la Data API).
  if exists (select 1 from pg_auth_members m join pg_roles u on u.oid = m.member
              where u.rolname = 'ce_app' and m.admin_option) then
    raise exception 'El rol ce_app tiene ADMIN OPTION sobre authenticated. Revíselo a mano: no se cambió nada.';
  end if;

  if current_setting('server_version_num')::int >= 160000 then
    execute 'grant authenticated to ce_app with inherit false, set true';
  else
    execute 'grant authenticated to ce_app';  -- sin opciones por concesión: manda el NOINHERIT del rol
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from pg_roles where rolname = 'ce_app')                                    as rol_existe,
  (select rolcanlogin from pg_roles where rolname = 'ce_app')                                 as puede_iniciar_sesion,
  (select not (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit)
     from pg_roles where rolname = 'ce_app')                                                  as sin_privilegios_de_mas,
  (select coalesce(array_agg(g.rolname order by g.rolname), '{}') = array['authenticated']::name[]
          and not coalesce(bool_or(m.admin_option), false)
     from pg_auth_members m
     join pg_roles g on g.oid = m.roleid
     join pg_roles u on u.oid = m.member
    where u.rolname = 'ce_app')                                                               as solo_miembro_de_authenticated,
  pg_has_role('ce_app', 'authenticated', 'member')                                            as puede_cambiarse_a_authenticated,
  not pg_has_role('ce_app', 'authenticated', 'usage')                                         as no_hereda_permisos,
  not exists (
    select 1 from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and case when c.relkind in ('r', 'p', 'v', 'm', 'f')
                then has_table_privilege('ce_app', c.oid, 'select, insert, update, delete, truncate, references, trigger') end
  )                                                                                           as sin_permisos_sobre_tablas,
  not exists (
    select 1 from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
       and case when c.relkind = 'S' then has_sequence_privilege('ce_app', c.oid, 'usage, select, update') end
  )                                                                                           as sin_permisos_sobre_secuencias,
  not has_schema_privilege('ce_app', 'public', 'create')                                      as sin_crear_en_public,
  -- Toda función security definer que ce_app pueda ejecutar (por el permiso por defecto de PUBLIC) debe ser una de las
  -- revisadas el 2-dic-2026 (o una función de disparador, que PostgreSQL no deja llamar a mano). Si una función nueva
  -- aparece aquí, esta columna sale false: hay que revisar si niega la ejecución sin usuario (observación V-03).
  not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('ce_app', p.oid, 'execute')
       and p.proname not in ('current_dep', 'current_dep_name', 'current_rol', 'escalar_requerimiento',
                             'org_oficial', 'verificar_cadena_auditoria')
  )                                                                                           as funciones_ejecutables_conocidas,
  -- Las funciones que NUNCA deben poder ejecutarse sin ser authenticated (las cinco que se saltan su control sin
  -- usuario, V-01, más las dos del script 36).
  not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('cargar_historico', 'sembrar_desde_historico', 'pm_importar', 'pm_revisar_avance',
                         'pm_eliminar_plan', 'cerrar_requerimiento', 'pm_enviar_formulacion')
       and has_function_privilege('ce_app', p.oid, 'execute')
  )                                                                                           as sin_ejecucion_privilegiada,
  -- Ajustes PERSISTENTES por rol (pg_db_role_setting; los que crea «alter role ... set»). Un «alter role authenticated set
  -- search_path = pg_temp, public» (hallazgo del 2.º validador, 2-dic-2026) quedaría para TODOS los usuarios futuros.
  -- ce_app no debe tener ninguno propio.
  not exists (
    select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'ce_app'
  )                                                                                           as ce_app_sin_ajustes_propios,
  -- authenticated lo crea Supabase y PUEDE traer ajustes propios (p. ej. statement_timeout): POR VERIFICAR en producción.
  -- Aquí se aceptan solo los tiempos máximos; cualquier otro (search_path, role, session_authorization, request.*...)
  -- hace que esta columna salga false. Antes de ejecutar el script, Erika corre la consulta de solo lectura del final
  -- (la segunda) para ver qué ajustes trae hoy authenticated.
  not exists (
    select 1
      from pg_db_role_setting s
      join pg_roles r on r.oid = s.setrole
      cross join lateral unnest(s.setconfig) as c
     where r.rolname = 'authenticated'
       and lower(split_part(c, '=', 1)) not in ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout')
  )                                                                                           as authenticated_sin_ajustes_peligrosos,
  -- Ajustes persistentes que valen para TODOS los roles (setrole = 0: «alter role all set ...» o «alter database ... set ...»)
  -- en esta base: se aplican también a ce_app y a authenticated aunque ellos no tengan fila propia (ronda 3, 4-dic-2026).
  -- Se rechazan los que cambian la ruta de búsqueda o la identidad (search_path, role, session_authorization, request.*,
  -- pm.*) y, desde la ronda 5 (4-dic-2026, observación O-6), los que cambian cómo se leen y se escriben las fechas
  -- (timezone, datestyle: el backend cuenta días hábiles y fechas de Colombia); los demás (p. ej. app.settings.* que
  -- Supabase pueda traer) no. Si Supabase fija timezone o datestyle a nivel de base (por verificar, P-19), esta columna
  -- saldrá false: se revisa que el valor sea el esperado (UTC / ISO) y se decide; no se pasa por alto. Si sale false,
  -- mire la última consulta del script.
  -- Los nombres de ajustes no distinguen mayúsculas ("PM.interno" y pm.interno son el mismo ajuste), pero pg_db_role_setting
  -- guarda el texto tal cual se escribió: por eso se compara con lower() (ronda 4, 4-dic-2026).
  not exists (
    select 1
      from pg_db_role_setting s
      cross join lateral unnest(s.setconfig) as c
     where s.setrole = 0
       and (s.setdatabase = 0 or s.setdatabase = (select d.oid from pg_database d where d.datname = current_database()))
       and (lower(split_part(c, '=', 1)) in ('search_path', 'role', 'session_authorization', 'timezone', 'datestyle')
            or lower(split_part(c, '=', 1)) like 'request.%' or lower(split_part(c, '=', 1)) like 'pm.%')
  )                                                                                           as sin_ajustes_peligrosos_para_todos_los_roles,
  -- ce_app no debe poder crear objetos en NINGÚN esquema (sin_crear_en_public solo mira public; ronda 3, 4-dic-2026).
  not exists (
    select 1 from pg_namespace n
     where n.nspname not in ('public', 'information_schema') and left(n.nspname, 3) <> 'pg_'
       and has_schema_privilege('ce_app', n.oid, 'create')
  )                                                                                           as sin_crear_en_otros_esquemas;

-- Lista (V-03): funciones de public que ce_app puede ejecutar sin cambiar de rol. Es información, no una prueba.
select p.oid::regprocedure::text as funcion,
       p.prosecdef               as security_definer,
       (p.prorettype = 'trigger'::regtype) as es_disparador
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
   and has_function_privilege('ce_app', p.oid, 'execute')
 order by 1;

-- Información (ronda 3): tablas, vistas y vistas materializadas de OTROS esquemas (auth, storage...) sobre las que ce_app
-- tiene algún permiso sin cambiar de rol (por el permiso por defecto de PUBLIC). Lo esperado es que no salga ninguna fila.
-- POR VERIFICAR en Supabase (P-19): no se sabe qué da Supabase a PUBLIC en esos esquemas.
select n.nspname::text as esquema, c.relname::text as objeto, c.relkind::text as tipo
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname not in ('public', 'information_schema') and left(n.nspname, 3) <> 'pg_'
   and c.relkind in ('r', 'p', 'v', 'm', 'f')
   and has_table_privilege('ce_app', c.oid, 'select, insert, update, delete, truncate, references, trigger')
 order by 1, 2;

-- Información (V-05, P-14): ajustes persistentes por rol y por base de datos (pg_db_role_setting). De solo lectura, se
-- puede correr ANTES de instalar el script. En Supabase, authenticated puede traer, por ejemplo, statement_timeout: por
-- verificar. Lo que no debe aparecer jamás: search_path, role, session_authorization ni nombres que empiecen por request.
select coalesce(r.rolname::text, '(todos los roles)') as rol,
       coalesce(d.datname::text, '(todas las bases)') as base,
       s.setconfig                                    as ajustes
  from pg_db_role_setting s
  left join pg_roles r on r.oid = s.setrole
  left join pg_database d on d.oid = s.setdatabase
 order by 1, 2;
