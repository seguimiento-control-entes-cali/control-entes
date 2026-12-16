-- =====================================================================
-- Lectura previa del script 54 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 54, primero en control-entes-prueba.
-- Qué mirar:
--   (1) permisos que se quitan: antes del 54, anon con todos en 5 tablas y una vista, y en las secuencias; authenticated con
--       TRUNCATE, REFERENCES, TRIGGER y MAINTAIN en casi todas. Después del 54: ninguna fila.
--   (2) permisos de datos de authenticated: la huella debe ser la MISMA antes y después del 54.
--   (3) las 11 funciones de disparador: antes sin configuración; después, search_path=public. La huella no cambia.
--   (4) objetos que postgres no podría limitar (de otro dueño, o con permisos dados por otro rol): debe salir SIN filas. Con
--       alguna fila, el 54 se detiene y deshace todo.
-- =====================================================================
select a.grantee::regrole::text as rol, c.relkind, c.relname, string_agg(a.privilege_type, ',' order by a.privilege_type) as permisos
  from pg_class c, lateral aclexplode(c.relacl) a
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
   and (a.grantee = 'anon'::regrole
        or (a.grantee = 'authenticated'::regrole and c.relkind <> 'S' and a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
        or (a.grantee = 'authenticated'::regrole and c.relkind = 'S' and a.privilege_type = 'UPDATE'))
 group by 1, 2, 3 order by 1, 2, 3;

-- (2)
select count(*) as permisos_de_datos,
       md5(string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type)) as huella_permisos_de_datos
  from pg_class c, lateral aclexplode(c.relacl) a
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and a.grantee = 'authenticated'::regrole
   and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');

-- (3)
select p.proname, p.prosecdef, p.proconfig, md5(replace(p.prosrc, E'\r', '')) as huella,
       has_function_privilege('anon', p.oid, 'execute') as anon_ejecuta, has_function_privilege('authenticated', p.oid, 'execute') as cuentas_ejecutan
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
 order by p.proname;

-- (4)
select c.relkind::text as tipo, c.relname, c.relowner::regrole::text as dueno, a.grantor::regrole::text as lo_dio, a.grantee::regrole::text as a_quien
  from pg_class c left join lateral aclexplode(c.relacl) a on a.grantee in ('anon'::regrole, 'authenticated'::regrole)
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
   and (c.relowner <> current_user::regrole or a.grantor <> c.relowner)
 group by 1, 2, 3, 4, 5 order by 1, 2;
