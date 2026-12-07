-- =====================================================================
-- Lectura previa del script 37 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 37, primero en control-entes-prueba
-- (paso B-40) y, más adelante y con el «sí» expreso de Erika, en producción (B-53b). Se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres y server_version_num: se espera PostgreSQL 17.11 (CLAUDE.md, proyecto de prueba). Con 16 o más,
--       el 37 usa «grant authenticated to ce_app with inherit false, set true».
--   (2) quien ejecuta: puede_dar_authenticated debe salir true (superusuario o ADMIN OPTION sobre authenticated). Si sale
--       false, el 37 se detendrá en su paso 0 sin cambiar nada: no ejecutarlo y revisar. En producción, postgres salió con
--       admin_option = true (4-dic-2026, docs/backend/PLAN_CONSTRUCCION.md, «Hallazgos del bloque B1», punto 4).
--       supautils_roles_reservados / supautils_pertenencias_reservadas: ajustes de la extensión supautils de Supabase, si
--       existen (null si no). Si authenticated aparece en alguna de las dos listas, Supabase podría impedir el GRANT: POR
--       VERIFICAR (el 37 fallaría limpio, en una sola transacción).
--   (3) ce_app: antes del 37 lo esperado es que NO exista (0 filas). Si existe, el 37 lo revisa (sin privilegios de más,
--       sin otras pertenencias, sin ADMIN OPTION) y se detiene si algo no cuadra. ce_app_duenio_de_objetos debe salir 0.
--   (4) pertenencias de ce_app con sus opciones (admin, inherit, set): antes del 37, 0 filas; después, solo
--       authenticated con admin false, inherit false y set true.
--   (5) ajustes persistentes por rol y por base (pg_db_role_setting). Lo esperado (medido en producción el 4-dic-2026,
--       docs/backend/PLAN_CONSTRUCCION.md:222 y :268): authenticated con statement_timeout=8s y, para todos los roles,
--       app.settings.jwt_exp=3600. NO debe aparecer: search_path, role, session_authorization, timezone, datestyle, ni
--       nombres que empiecen por request., pm. o req. (la verificación del 37 saldría en false).
--   (6) funciones security definer de public que PUBLIC puede ejecutar (las que ce_app ejecutaría sin cambiar de rol):
--       desde el 45, 0 filas sin contar las de disparador. Si sale alguna, la columna funciones_ejecutables_conocidas
--       del 37 saldrá false: revisarla antes.
--   (7) tablas fuera de public que PUBLIC puede leer o escribir (las vería ce_app sin cambiar de rol). Con pg_net
--       activo, Supabase da a PUBLIC permisos sobre net.http_request_queue y net._http_response (base de conocimiento
--       de Supabase «Custom role inherits privileges that were not explicitly granted»): es esperable verlas; no se
--       pueden revocar sin afectar a Supabase (misma fuente). Cualquier OTRA fila se revisa antes de ejecutar.
-- =====================================================================

-- (1) Versión
select version() as version_postgres, current_setting('server_version_num')::int as server_version_num;

-- (2) Quién ejecuta y si puede dar la pertenencia a authenticated
select current_user                                                                  as usuario,
       (select rolsuper from pg_roles where rolname = current_user)                  as es_superusuario,
       (select rolcreaterole from pg_roles where rolname = current_user)             as tiene_createrole,
       exists (select 1 from pg_roles where rolname = 'authenticated')               as existe_authenticated,
       case when exists (select 1 from pg_roles where rolname = 'authenticated')
            then pg_has_role(current_user, 'authenticated', 'MEMBER WITH ADMIN OPTION') end as puede_dar_authenticated,
       current_setting('supautils.reserved_roles', true)                             as supautils_roles_reservados,
       current_setting('supautils.reserved_memberships', true)                       as supautils_pertenencias_reservadas;

-- (3) ¿Existe ya ce_app? Atributos y si es dueño de algo
select r.rolname::text as rol, r.rolcanlogin as inicia_sesion, r.rolsuper as superusuario, r.rolbypassrls as bypassrls,
       r.rolcreatedb as createdb, r.rolcreaterole as createrole, r.rolreplication as replication, r.rolinherit as hereda,
       r.rolconnlimit as limite_conexiones, r.rolvaliduntil as valido_hasta,
       (select count(*) from pg_class c where c.relowner = r.oid)
         + (select count(*) from pg_proc p where p.proowner = r.oid)
         + (select count(*) from pg_namespace n where n.nspowner = r.oid)          as ce_app_duenio_de_objetos
  from pg_roles r
 where r.rolname = 'ce_app';

-- (4) Pertenencias de ce_app (de qué roles es miembro) con sus opciones (PostgreSQL 16+)
select g.rolname::text as miembro_de, m.admin_option, m.inherit_option, m.set_option,
       gr.rolname::text as concedido_por
  from pg_auth_members m
  join pg_roles g on g.oid = m.roleid
  join pg_roles u on u.oid = m.member
  left join pg_roles gr on gr.oid = m.grantor
 where u.rolname = 'ce_app'
 order by 1;

-- (5) Ajustes persistentes por rol y por base
select coalesce(r.rolname::text, '(todos los roles)') as rol,
       coalesce(d.datname::text, '(todas las bases)') as base,
       s.setconfig                                    as ajustes
  from pg_db_role_setting s
  left join pg_roles r on r.oid = s.setrole
  left join pg_database d on d.oid = s.setdatabase
 order by 1, 2;

-- (6) Funciones security definer de public que PUBLIC puede ejecutar (sin las de disparador)
select p.oid::regprocedure::text as funcion
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
   and p.prorettype <> 'trigger'::regtype
   and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where a.grantee = 0 and a.privilege_type = 'EXECUTE')
 order by 1;

-- (7) Tablas y vistas fuera de public sobre las que PUBLIC tiene algún permiso
select n.nspname::text as esquema, c.relname::text as objeto, c.relkind::text as tipo,
       string_agg(distinct a.privilege_type, ', ' order by a.privilege_type) as permisos_de_public
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
 where n.nspname not in ('public', 'information_schema') and left(n.nspname, 3) <> 'pg_'
   and c.relkind in ('r', 'p', 'v', 'm', 'f')
   and a.grantee = 0
 group by 1, 2, 3
 order by 1, 2;
