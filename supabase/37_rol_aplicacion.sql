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
--         concesión; página GRANT de la documentación de PostgreSQL 17);
--       - PostgreSQL 15 o anterior: no existen esas opciones; vale el atributo NOINHERIT del rol, que desde siempre
--         impide heredar permisos (GRANT authenticated TO ce_app a secas).
--     Producción y control-entes-prueba son PostgreSQL 17.11 (medido el 4-dic-2026; CLAUDE.md, sección del proyecto de
--     prueba): se usa la primera forma.
--   · Quién puede ejecutar el GRANT (documentación de PostgreSQL 17, GRANT: «The ADMIN option allows the member to in
--     turn grant membership in the role to others [...] Without the admin option, ordinary users cannot do that [...]
--     Database superusers can grant or revoke membership in any role to anyone»): hace falta ser superusuario o tener
--     ADMIN OPTION sobre authenticated; el atributo CREATEROLE solo NO basta (comprobado en PostgreSQL 17.12 local:
--     «permission denied to grant role [...] Only roles with the ADMIN option [...] may grant this role»).
--     En producción, postgres tiene admin_option = true sobre authenticated (lectura del 4-dic-2026,
--     docs/backend/PLAN_CONSTRUCCION.md, punto 4 de «Hallazgos del bloque B1»); en control-entes-prueba: POR VERIFICAR con
--     supabase/consultas/lectura_previa_37.sql. La documentación de Supabase solo dice que postgres «has admin
--     privileges» (guides/database/postgres/roles), sin precisar esto. Por eso el paso 0 de abajo lo comprueba ANTES de
--     tocar nada y, si falta, se detiene con un mensaje claro; todo va en una sola transacción: no queda nada a medias.
--
-- NO incluye contraseña. El rol queda con LOGIN pero SIN contraseña: nadie puede iniciar sesión con él hasta que Erika
-- la fije, por separado, en el SQL Editor de ese proyecto, con una contraseña larga y aleatoria que se guarda SOLO en
-- los secretos de GitHub Actions o del alojamiento del backend (nunca en el repositorio ni en un mensaje). Paso a paso:
-- docs/backend/GUIA_PRUEBA_REAL_B41.md.
-- Conexión por el pooler compartido de Supabase (documentación «Connect to your database»: «If you connect as a custom
-- role through the shared pooler, the username is [ROLE].[PROJECT-REF]»; modo transacción en el puerto 6543): el usuario
-- de conexión es ce_app.<ref del proyecto>.
--
-- Lo que ce_app puede hacer sin cambiar de rol (observación V-03): desde el script 45 PUBLIC ya no ejecuta ninguna
-- función security definer de public (las 6 que la app necesita quedaron solo para authenticated), y ce_app NO hereda
-- los permisos de authenticated. Por eso la columna funciones_ejecutables_conocidas exige que ce_app no ejecute NINGUNA
-- función security definer de public (salvo las de disparador, que PostgreSQL no deja llamar a mano). Sí ejecuta las
-- funciones sin security definer que PUBLIC conserva (audit_hash, org_key, pm_interno, pm_misma_operacion,
-- pm_resolucion_de: no leen tablas con privilegios). Supabase además da a PUBLIC TODOS los permisos (leer, insertar,
-- cambiar, borrar) sobre net.http_request_queue y net._http_response cuando pg_net está activo (base de conocimiento de
-- Supabase «Custom role inherits privileges that were not explicitly granted» y «Revoking access to pg_net objects has
-- no effect»): mientras una llamada espera en la cola, cualquier rol que inicie sesión, también ce_app, puede leer sus
-- cabeceras, y las tareas programadas mandan ahí x-cron-clave (21:27, :33; 25:22). No se puede revocar desde aquí: el
-- dueño es supabase_admin y PostgreSQL no excluye a un rol de lo dado a PUBLIC (mismas fuentes). Riesgo y mitigaciones:
-- docs/backend/VALIDACION_SCRIPT_37.md, sección «pg_net».
--
-- Requiere: scripts 01 a 46 (en especial el 45) y el rol authenticated (lo crea Supabase). Se puede ejecutar más de una
-- vez. No cambia datos. Antes: supabase/consultas/lectura_previa_37.sql (solo lectura).
-- NO ejecutar en producción sin el «sí» expreso de Erika (B-53b): primero en control-entes-prueba (paso B-40).
-- Para deshacerlo: supabase/consultas/deshacer_37.sql (quita la pertenencia y el inicio de sesión; el rol no es dueño de
-- objetos). Eliminar el rol por completo es un paso aparte, a mano y con aprobación de Erika (ver ese archivo).
-- =====================================================================
begin;

-- 0. ¿Puede quien ejecuta dar la pertenencia a authenticated? (si no, se detiene ANTES de crear o cambiar nada)
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception 'No existe el rol authenticated (lo crea Supabase). No se cambió nada.';
  end if;
  if current_setting('server_version_num')::int >= 160000
     and not pg_has_role(current_user, 'authenticated', 'MEMBER WITH ADMIN OPTION') then
    raise exception 'El usuario % no tiene ADMIN OPTION sobre authenticated (ni es superusuario): PostgreSQL no le dejaría dar la pertenencia. No se cambió nada. Revise la lectura previa (supabase/consultas/lectura_previa_37.sql).', current_user;
  end if;
end $$;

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
  -- Validación del 7-dic-2026: SET ROLE sigue la cadena de pertenencias. Si authenticated fuera miembro de otro rol, ce_app
  -- podría cambiarse también a ese; y quien pueda cambiarse a ce_app (o herede de él) podría luego cambiarse a
  -- authenticated. Se exige que ce_app solo llegue a authenticated y que ningún rol que no sea superusuario llegue a
  -- ce_app. (En PostgreSQL 16+, quien crea un rol sin ser superusuario queda como miembro con ADMIN, pero sin SET ni
  -- herencia salvo que createrole_self_grant diga otra cosa: documentación de PostgreSQL 17, CREATE ROLE.)
  not exists (
    select 1 from pg_roles r
     where r.rolname not in ('ce_app', 'authenticated')
       and pg_has_role('ce_app', r.oid, case when current_setting('server_version_num')::int >= 160000 then 'SET' else 'MEMBER' end)
  ) and not exists (
    select 1 from pg_roles r
     where r.rolname <> 'ce_app' and not r.rolsuper
       and pg_has_role(r.oid, 'ce_app', case when current_setting('server_version_num')::int >= 160000 then 'SET' else 'MEMBER' end)
  )                                                                                           as solo_llega_a_authenticated,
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
  -- Desde el script 45, ce_app no debe poder ejecutar NINGUNA función security definer de public sin cambiar de rol
  -- (salvo las de disparador, que PostgreSQL no deja llamar a mano). Antes del 45 se aceptaban seis (current_dep,
  -- current_dep_name, current_rol, escalar_requerimiento, org_oficial y verificar_cadena_auditoria); el 45 se las quitó a
  -- PUBLIC. Si esta columna sale false: falta el 45 o una función nueva quedó para PUBLIC; revisar (observación V-03).
  not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('ce_app', p.oid, 'execute')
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
  -- pm.* y, desde el 7-dic-2026, req.*: la marca req.interno del script 39, 39:208 y :214) y, desde la ronda 5
  -- (4-dic-2026, observación O-6), los que cambian cómo se leen y se escriben las fechas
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
            or lower(split_part(c, '=', 1)) like 'request.%' or lower(split_part(c, '=', 1)) like 'pm.%'
            or lower(split_part(c, '=', 1)) like 'req.%')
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
-- verificar. Lo que no debe aparecer jamás: search_path, role, session_authorization ni nombres que empiecen por request., pm. o req.
select coalesce(r.rolname::text, '(todos los roles)') as rol,
       coalesce(d.datname::text, '(todas las bases)') as base,
       s.setconfig                                    as ajustes
  from pg_db_role_setting s
  left join pg_roles r on r.oid = s.setrole
  left join pg_database d on d.oid = s.setdatabase
 order by 1, 2;
