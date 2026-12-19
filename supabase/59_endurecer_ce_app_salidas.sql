-- =====================================================================
-- 59 · Nadie más que el sistema puede usar pg_net (salidas HTTP de la base): cierra el riesgo del rol ce_app
-- (hallazgo V37-5 y lectura (8) de docs/backend/VALIDACION_SCRIPT_37.md §4 y §9; L-59; DIAGNOSTICO_CONEXION_18DIC.md c3)
--
-- Qué pasa (leído en control-entes-prueba el 7-dic-2026, VALIDACION_SCRIPT_37.md §9): PUBLIC, es decir TODO rol de la base,
-- ejecuta 12 funciones del esquema net (http_get, http_post, http_delete, worker_restart, wake...; ninguna security definer) y
-- tiene todos los permisos sobre net.http_request_queue y net._http_response. Así, el rol del backend ce_app (script 37), con
-- su contraseña o con una inyección SQL, podría hacer que la base envíe peticiones HTTP hacia afuera (llamando a http_post o
-- escribiendo directamente en la cola, que el proceso de pg_net atiende) y leer la cola, por donde pasa la cabecera
-- x-cron-clave de las tareas programadas (21:24-35). Con «set local role authenticated» tampoco se evita: lo de PUBLIC vale
-- para todos.
--
-- Qué cambia, SOLO sobre los objetos «de salida»: el esquema net, sus funciones, tablas y secuencias, y las funciones y
-- tablas de las extensiones pg_net, http y dblink donde estén (se detectan al ejecutar: en producción la extensión pg_net
-- figura en el esquema public pero sus objetos viven en net, P-19 de docs/backend/PREGUNTAS_ABIERTAS.md):
--   1. Antes de quitar nada, lo que PUBLIC tenía sobre cada objeto se da por escrito a los roles que deben conservarlo y
--      existan: postgres (corre las tareas programadas: respaldo-semanal, jobid 2, «postgres@postgres»; 21:24-35 llama a
--      net.http_post), supabase_functions_admin (webhooks de Supabase) y service_role. El dueño (supabase_admin) y los
--      superusuarios no lo necesitan: siempre pueden.
--   2. Se quita TODO permiso de PUBLIC, anon, authenticated y ce_app (si existe) sobre esos objetos. Quitar también el USAGE
--      del esquema net hace que una función nueva de una versión futura de pg_net tampoco quede al alcance.
--   3. Queda un evento en public.eventos_sistema (origen 'script-59') con los permisos exactos de antes de cada objeto: es lo
--      que usa la reversa (supabase/consultas/deshacer_59.sql). Solo se escribe si algo cambió.
-- Funciona igual si ce_app ya existe (control-entes-prueba) o si no existe (producción): al crearlo después con el 37 nace sin
-- ese alcance, porque PUBLIC ya no lo tiene. Por eso en producción el 59 va ANTES del 37 (B-53b).
--
-- Qué NO cambia: los datos, las tablas y funciones de la app (public), las tareas programadas, el código de pg_net, ni los
-- permisos de los roles que conservan el acceso. No toca cron, vault ni extensions.
--
-- Protección (si algo no coincide, se detiene SIN cambiar nada; una sola transacción):
--   · existe public.eventos_sistema (script 17);
--   · quien ejecuta puede quitar cada permiso: PostgreSQL solo deja quitar lo que dio el dueño a quien actúa como dueño
--     (miembro del rol dueño) o al superusuario. La documentación de Supabase («Revoking access to pg_net objects has no
--     effect», citada en VALIDACION_SCRIPT_37.md §4) dice que el dueño es supabase_admin y que postgres no puede revocarlo:
--     si es así, el script se detiene con la lista de objetos y su dueño, y no cambia nada (ver docs/backend/SCRIPT_59.md,
--     «Si se detiene»). La lectura previa lo dice ANTES de ejecutar (columna conclusion);
--   · al final, dentro de la transacción, comprueba que no quedó ningún permiso de PUBLIC, anon, authenticated ni ce_app y que
--     los roles que conservan tienen todo lo que PUBLIC tenía; si no, se deshace todo.
-- Se puede ejecutar más de una vez (la segunda no encuentra nada que quitar ni escribe evento). No cambia datos de la app.
-- Si se actualiza o reinstala pg_net, repetir la lectura previa: una versión nueva puede volver a dar permisos a PUBLIC.
-- Requiere: 17. NO entra en el instalador 00 (scripts/generar-instalador.mjs, EXCLUIDOS): pg_net se instala aparte, como las
-- tareas del 21, 25 y 38. Lectura previa: supabase/consultas/lectura_previa_59.sql. Reversa: supabase/consultas/deshacer_59.sql.
-- Detalle: docs/backend/SCRIPT_59.md.
-- =====================================================================
begin;

do $$
declare
  v_quitar    text[];          -- roles que pierden el acceso (los que existan)
  v_conservan text[];          -- roles que conservan lo que tenía PUBLIC (los que existan)
  v_desde     text;
  v_objs      jsonb := '[]'::jsonb;
  v_bloq      text;
  v_falta     text;
  v_palabra   text;
  v_rol       text;
  o           jsonb;
  r           record;
begin
  -- Nombres siempre con su esquema (regprocedure y regclass se escriben completos)
  perform set_config('search_path', 'pg_catalog', true);

  if to_regclass('public.eventos_sistema') is null then
    raise exception 'No existe public.eventos_sistema (script 17). No se cambió nada.';
  end if;

  select coalesce(array_agg(rolname::text order by rolname), '{}') into v_quitar
    from pg_roles where rolname in ('anon', 'authenticated', 'ce_app');
  select coalesce(array_agg(rolname::text order by rolname), '{}') into v_conservan
    from pg_roles where rolname in ('postgres', 'supabase_functions_admin', 'service_role');
  select string_agg(x, ', ') into v_desde
    from unnest(array['public'] || array(select quote_ident(q) from unnest(v_quitar) q)) x;

  -- 1. Objetos de salida, con sus permisos de antes (si nunca se cambiaron, los que PostgreSQL da por defecto)
  for r in
    with obj as (
      select 'esquema'::text as tipo, n.oid, quote_ident(n.nspname) as ident, n.nspowner as dueno,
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
    )
    select obj.tipo, obj.ident, obj.dueno::regrole::text as dueno, obj.acl::text as acl,
           (select string_agg(distinct a.privilege_type, ', ') from aclexplode(obj.acl) a where a.grantee = 0) as de_public,
           exists (select 1 from aclexplode(obj.acl) a
                    where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname = any(v_quitar))) as quitar,
           exists (select 1 from aclexplode(obj.acl) a
                    where (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname = any(v_quitar)))
                      and not (a.grantor = obj.dueno and pg_has_role(current_user, obj.dueno, 'USAGE'))) as bloqueado
      from obj
     order by 1, 2
  loop
    if r.quitar then
      v_objs := v_objs || jsonb_build_object('tipo', r.tipo, 'objeto', r.ident, 'dueno', r.dueno, 'acl_antes', r.acl,
                                             'de_public', r.de_public, 'bloqueado', r.bloqueado);
    end if;
  end loop;

  if jsonb_array_length(v_objs) = 0 then
    raise notice 'Ningún objeto de salida tiene permisos de PUBLIC, anon, authenticated ni ce_app. No se cambió nada.';
    return;
  end if;

  -- 2. ¿Puede quien ejecuta quitar cada permiso? Si no, se detiene antes de cambiar nada.
  select string_agg((x ->> 'objeto') || ' (dueño ' || (x ->> 'dueno') || ')', '; ') into v_bloq
    from jsonb_array_elements(v_objs) x where (x ->> 'bloqueado')::boolean;
  if v_bloq is not null then
    raise exception 'El usuario % no puede quitar los permisos de: %. Solo puede hacerlo el dueño (o un miembro suyo) o un superusuario. No se cambió nada. Ver docs/backend/SCRIPT_59.md, «Si se detiene».', current_user, v_bloq;
  end if;

  -- 3. Primero se da por escrito a los que conservan lo que PUBLIC tenía; después se quita a todos los demás
  for o in select * from jsonb_array_elements(v_objs) loop
    v_palabra := case o ->> 'tipo' when 'esquema' then 'schema' when 'rutina' then 'routine'
                                   when 'secuencia' then 'sequence' else 'table' end;
    if o ->> 'de_public' is not null then
      foreach v_rol in array v_conservan loop
        if v_rol <> (o ->> 'dueno') then
          execute format('grant %s on %s %s to %I', o ->> 'de_public', v_palabra, o ->> 'objeto', v_rol);
        end if;
      end loop;
    end if;
    execute format('revoke all on %s %s from %s', v_palabra, o ->> 'objeto', v_desde);
  end loop;

  -- 4. Comprobación antes de confirmar: nada para los que pierden; todo lo de PUBLIC para los que conservan
  select string_agg(distinct x ->> 'objeto', ', ') into v_falta
    from jsonb_array_elements(v_objs) x
    join lateral (
      select coalesce(n.nspacl, acldefault('n', n.nspowner)) as acl from pg_namespace n
       where x ->> 'tipo' = 'esquema' and n.nspname = x ->> 'objeto'
      union all
      select coalesce(p.proacl, acldefault('f', p.proowner)) from pg_proc p
       where x ->> 'tipo' = 'rutina' and p.oid = to_regprocedure(x ->> 'objeto')
      union all
      select coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner)) from pg_class c
       where x ->> 'tipo' in ('tabla', 'secuencia') and c.oid = to_regclass(x ->> 'objeto')
    ) ahora on true
   where exists (select 1 from aclexplode(ahora.acl) a
                  where a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname = any(v_quitar)))
      or exists (select 1
                   from aclexplode((x ->> 'acl_antes')::aclitem[]) antes
                   cross join unnest(v_conservan) c(rol)
                  where antes.grantee = 0 and c.rol <> (x ->> 'dueno')
                    and not exists (select 1 from aclexplode(ahora.acl) a
                                     where a.grantee = (select g.oid from pg_roles g where g.rolname = c.rol) and a.privilege_type = antes.privilege_type));
  if v_falta is not null then
    raise exception 'Los permisos no quedaron como se esperaba en: %. Se deshace todo.', v_falta;
  end if;

  insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
  values ('script-59', 'info',
          'Salidas HTTP de la base (pg_net) solo para el sistema: permisos quitados en ' || jsonb_array_length(v_objs) || ' objeto(s)',
          jsonb_build_object('objetos', v_objs, 'quitados_a', array['PUBLIC'] || v_quitar, 'conservan', v_conservan),
          'sistema');
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
with obj as (
  select 'esquema'::text as tipo, n.oid, coalesce(n.nspacl, acldefault('n', n.nspowner)) as acl
    from pg_namespace n where n.nspname = 'net'
  union all
  select 'rutina', p.oid, coalesce(p.proacl, acldefault('f', p.proowner))
    from pg_proc p
   where p.pronamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
      or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                  where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.refclassid = 'pg_extension'::regclass
                    and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink'))
  union all
  select case when c.relkind = 'S' then 'secuencia' else 'tabla' end, c.oid,
         coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner))
    from pg_class c
   where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
     and (c.relnamespace = (select n.oid from pg_namespace n where n.nspname = 'net')
          or exists (select 1 from pg_depend d join pg_extension e on e.oid = d.refobjid
                      where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.refclassid = 'pg_extension'::regclass
                        and d.deptype = 'e' and e.extname in ('pg_net', 'http', 'dblink')))
),
-- Lo que un rol alcanza de verdad (permisos propios, de PUBLIC y heredados)
alcance as (
  select r.rolname, o.oid, o.tipo,
         case o.tipo
           when 'esquema'   then has_schema_privilege(r.oid, o.oid, 'USAGE, CREATE')
           when 'rutina'    then has_function_privilege(r.oid, o.oid, 'EXECUTE')
           when 'secuencia' then has_sequence_privilege(r.oid, o.oid, 'USAGE, SELECT, UPDATE')
           else has_table_privilege(r.oid, o.oid, 'SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER')
         end as puede
    from obj o cross join pg_roles r
   where r.rolname in ('anon', 'authenticated', 'ce_app', 'postgres')
)
select
  -- PUBLIC no tiene nada sobre los objetos de salida: un rol nuevo (p. ej. ce_app creado después por el 37) nace sin alcance
  not exists (select 1 from obj, aclexplode(obj.acl) a where a.grantee = 0)                         as public_sin_salida,
  -- La clave pública (anon) y las cuentas (authenticated, también el backend tras «set local role authenticated»)
  not exists (select 1 from alcance where rolname in ('anon', 'authenticated') and puede)          as cuentas_sin_salida,
  -- El rol del backend sin cambiar de rol (si aún no existe, true: nacerá sin alcance porque PUBLIC no lo tiene)
  not exists (select 1 from alcance where rolname = 'ce_app' and puede)                            as ce_app_sin_salida,
  -- postgres conserva lo que usan las tareas programadas: el esquema net, sus funciones y sus secuencias, y escribir en la
  -- cola (net.http_post la llena). Si pg_net no está, no hay nada que conservar (true).
  not exists (select 1 from alcance where rolname = 'postgres' and tipo in ('esquema', 'rutina', 'secuencia') and not puede)
  and (to_regclass('net.http_request_queue') is null
       or has_table_privilege('postgres', 'net.http_request_queue', 'INSERT'))                     as postgres_conserva_net,
  -- Cada tarea de pg_cron que llama a net.http_post corre con un usuario que todavía puede llamarla (todas sus formas) y
  -- escribir en la cola. Si no hay cron o no hay net.http_post, true. Si quien ejecuta no puede leer cron.job, false (no se
  -- puede comprobar: revisar a mano).
  case when (select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'cron' and c.relname = 'job') is null
            or not exists (select 1 from pg_proc p where p.proname = 'http_post'
                              and p.pronamespace = (select n.oid from pg_namespace n where n.nspname = 'net'))
       then true
       when not has_schema_privilege('cron', 'USAGE') or not has_table_privilege((select c.oid from pg_class c join pg_namespace n on n.oid = c.relnamespace
                                                                 where n.nspname = 'cron' and c.relname = 'job'), 'SELECT')
       then false
       else coalesce((xpath('/row/x/text()', query_to_xml(
              'select bool_and(has_schema_privilege(j.username, ''net'', ''USAGE'')
                               and has_function_privilege(j.username, p.oid, ''EXECUTE'')
                               and (to_regclass(''net.http_request_queue'') is null
                                    or has_table_privilege(j.username, ''net.http_request_queue'', ''INSERT''))) as x
                 from cron.job j
                 join pg_proc p on p.proname = ''http_post'' and p.pronamespace = ''net''::regnamespace
                where j.command ilike ''%net.http_post%''
                  and exists (select 1 from pg_roles r where r.rolname = j.username)', false, true, '')))[1]::text::boolean, true)
  end                                                                                             as tareas_programadas_intactas;
