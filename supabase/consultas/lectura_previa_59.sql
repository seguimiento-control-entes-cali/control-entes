-- =====================================================================
-- Lectura previa del script 59 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 59, primero en control-entes-prueba.
-- Debe correrla el MISMO usuario que ejecutará el 59 (en Supabase, postgres desde el SQL Editor o el conector).
--
-- Consulta 1 (una fila, el resumen):
--   usuario, superusuario: quién la corre. En Supabase postgres NO es superusuario.
--   pg_net: versión y esquema de la extensión (en producción «0.20.4 en public», P-19; sus objetos viven en net).
--   objetos_de_salida: esquema net, sus funciones, tablas y secuencias, y lo de las extensiones pg_net, http y dblink.
--   con_permiso_ajeno: de esos, cuántos tienen algún permiso de PUBLIC, anon, authenticated o ce_app. ANTES: > 0 (lo que el
--     59 quita). DESPUÉS: 0.
--   no_se_pueden_quitar: de esos, cuántos NO puede tocar quien ejecuta (no es dueño, ni miembro del dueño, ni superusuario,
--     o el permiso lo dio otro rol). Si es > 0, el 59 se detendría sin cambiar nada: NO ejecutarlo y leer
--     docs/backend/SCRIPT_59.md, «Si se detiene».
--   ce_app_existe / ce_app_alcanza: si el rol del backend existe y cuántos objetos de salida alcanza hoy (DESPUÉS: 0).
--   tareas_con_net: tareas de pg_cron que llaman a net.http_post y sus usuarios (deben seguir igual después).
--   conclusion: «se puede ejecutar», «nada que hacer» o «se detendría: ...».
-- Consulta 2 (detalle por objeto): tipo, objeto, dueño, permisos (acl) y si quien ejecuta puede quitarlos. Guardar la salida
--   de ANTES: es la misma información que el 59 deja en public.eventos_sistema para la reversa.
-- =====================================================================
with obj as (
  select 'esquema'::text as tipo, n.oid, quote_ident(n.nspname) as objeto, n.nspowner as dueno,
         coalesce(n.nspacl, acldefault('n', n.nspowner)) as acl
    from pg_namespace n where n.nspname = 'net'
  union all
  select 'rutina', p.oid, p.oid::regprocedure::text, p.proowner, coalesce(p.proacl, acldefault('f', p.proowner))
    from pg_proc p
   where p.pronamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
      or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                  where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.refclassid = 'pg_extension'::regclass
                    and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink'))
  union all
  select case when c.relkind = 'S' then 'secuencia' else 'tabla' end, c.oid, c.oid::regclass::text, c.relowner,
         coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))
    from pg_class c
   where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and (c.relnamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
          or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                      where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.refclassid = 'pg_extension'::regclass
                        and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink')))
),
eval as (
  select obj.*,
         exists (select 1 from aclexplode(obj.acl) a
                  where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated', 'ce_app')))
           as con_permiso_ajeno,
         exists (select 1 from aclexplode(obj.acl) a
                  where (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated', 'ce_app')))
                    and not (a.grantor = obj.dueno and pg_has_role(current_user, obj.dueno, 'USAGE')))
           as no_se_puede_quitar,
         case when not exists (select 1 from pg_roles where rolname = 'ce_app') then false
              else case obj.tipo
                     when 'esquema'   then has_schema_privilege('ce_app', obj.oid, 'USAGE, CREATE')
                     when 'rutina'    then has_function_privilege('ce_app', obj.oid, 'EXECUTE')
                     when 'secuencia' then has_sequence_privilege('ce_app', obj.oid, 'USAGE, SELECT, UPDATE')
                     else has_table_privilege('ce_app', obj.oid, 'SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER')
                   end
         end as ce_app_lo_alcanza
    from obj
)
select
  current_user::text                                                                        as usuario,
  (select rolsuper from pg_roles where rolname = current_user)                              as superusuario,
  (select e.extversion || ' en ' || e.extnamespace::regnamespace::text from pg_extension e where e.extname = 'pg_net') as pg_net,
  (select count(*) from eval)                                                               as objetos_de_salida,
  (select count(*) from eval where con_permiso_ajeno)                                       as con_permiso_ajeno,
  (select count(*) from eval where no_se_puede_quitar)                                      as no_se_pueden_quitar,
  exists (select 1 from pg_roles where rolname = 'ce_app')                                  as ce_app_existe,
  (select count(*) from eval where ce_app_lo_alcanza)                                       as ce_app_alcanza,
  case when (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cron' and c.relname = 'job') is null then 'sin pg_cron'
       when not has_schema_privilege('cron', 'USAGE') or not has_table_privilege((select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
                                                                 where n.nspname = 'cron' and c.relname = 'job'), 'SELECT')
         then 'sin permiso para leer cron.job'
       else coalesce((xpath('/row/x/text()', query_to_xml('select string_agg(jobid || '' '' || jobname || '' ('' || username || case when active then '', activa'' else '', inactiva'' end || '')'', ''; '' order by jobid) as x
                             from cron.job where command ilike ''%net.http_post%''', false, true, '')))[1]::text, 'ninguna')
  end                                                                                       as tareas_con_net,
  case when (select count(*) from eval where con_permiso_ajeno) = 0 then 'nada que hacer'
       when (select count(*) from eval where no_se_puede_quitar) > 0
         then 'se detendría: ' || current_user || ' no puede quitar los permisos de ' ||
              (select count(*) from eval where no_se_puede_quitar) || ' objeto(s); ver SCRIPT_59.md'
       else 'se puede ejecutar' end                                                         as conclusion;

-- Consulta 2: detalle por objeto (guardar la salida de ANTES)
with obj as (
  select 'esquema'::text as tipo, quote_ident(n.nspname) as objeto, n.nspowner as dueno,
         coalesce(n.nspacl, acldefault('n', n.nspowner)) as acl
    from pg_namespace n where n.nspname = 'net'
  union all
  select 'rutina', p.oid::regprocedure::text, p.proowner, coalesce(p.proacl, acldefault('f', p.proowner))
    from pg_proc p
   where p.pronamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
      or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                  where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.refclassid = 'pg_extension'::regclass
                    and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink'))
  union all
  select case when c.relkind = 'S' then 'secuencia' else 'tabla' end, c.oid::regclass::text, c.relowner,
         coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))
    from pg_class c
   where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and (c.relnamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
          or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                      where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.refclassid = 'pg_extension'::regclass
                        and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink')))
)
select tipo, objeto, dueno::regrole::text as dueno, acl::text as permisos,
       not exists (select 1 from aclexplode(acl) a
                    where (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated', 'ce_app')))
                      and not (a.grantor = dueno and pg_has_role(current_user, dueno, 'USAGE'))) as se_puede_quitar
  from obj
 order by 1, 2;
