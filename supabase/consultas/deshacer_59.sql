-- =====================================================================
-- REVERSA del script 59. SOLO si algo sale mal después de aplicarlo (p. ej. una tarea programada deja de llamar a sus
-- funciones). Requiere la aprobación expresa de Erika: vuelve a abrir el riesgo pg_net de ce_app (L-59).
-- Qué hace: lee el último evento 'script-59' de public.eventos_sistema (detalle.objetos = cada objeto con sus permisos
-- exactos de antes, acl_antes) y deja los permisos de cada objeto IGUALES a los de antes: devuelve lo que se quitó (a PUBLIC,
-- anon, authenticated o ce_app, con su opción de conceder si la tenían) y quita lo que el 59 dio por escrito a postgres,
-- supabase_functions_admin y service_role si no lo tenían. Un objeto que ya no exista se salta y se avisa.
-- Comprueba al final que cada objeto quedó con los mismos permisos (quién, qué y con opción de conceder) que antes; si no, se
-- deshace todo. Deja un evento 'script-59-reversa'. No cambia datos de la app. Se puede ejecutar más de una vez (la segunda no
-- encuentra diferencias). Volver a aplicar el 59 los quita de nuevo.
-- =====================================================================
begin;

do $$
declare
  v_ev      jsonb;
  v_n       int := 0;
  v_saltados text;
  v_mal     text;
  v_palabra text;
  v_acl     aclitem[];
  v_dueno   oid;
  o         jsonb;
  d         record;
begin
  perform set_config('search_path', 'pg_catalog', true);

  select ev.detalle into v_ev from public.eventos_sistema ev where ev.origen = 'script-59' order by ev.id desc limit 1;
  if v_ev is null then
    raise notice 'No hay evento del script 59: no hay nada que devolver. No se cambió nada.';
    return;
  end if;

  for o in select * from jsonb_array_elements(v_ev -> 'objetos') loop
    v_acl := null;
    if o ->> 'tipo' = 'esquema' then
      select coalesce(n.nspacl, acldefault('n', n.nspowner)), n.nspowner into v_acl, v_dueno
        from pg_namespace n where n.nspname = o ->> 'objeto';
    elsif o ->> 'tipo' = 'rutina' then
      select coalesce(p.proacl, acldefault('f', p.proowner)), p.proowner into v_acl, v_dueno
        from pg_proc p where p.oid = to_regprocedure(o ->> 'objeto');
    else
      select coalesce(c.relacl, acldefault(case when c.relkind = 'S' then 's' else 'r' end::"char", c.relowner)), c.relowner
        into v_acl, v_dueno
        from pg_class c where c.oid = to_regclass(o ->> 'objeto');
    end if;
    if v_acl is null then
      v_saltados := concat_ws(', ', v_saltados, o ->> 'objeto');
      continue;
    end if;
    v_palabra := case o ->> 'tipo' when 'esquema' then 'schema' when 'rutina' then 'routine'
                                   when 'secuencia' then 'sequence' else 'table' end;

    -- Lo que había antes y falta ahora: se devuelve (con su opción de conceder)
    for d in
      select a.grantee, a.privilege_type, a.is_grantable from aclexplode((o ->> 'acl_antes')::aclitem[]) a where a.grantee <> v_dueno
      except
      select a.grantee, a.privilege_type, a.is_grantable from aclexplode(v_acl) a
    loop
      execute format('grant %s on %s %s to %s%s', d.privilege_type, v_palabra, o ->> 'objeto',
                     case when d.grantee = 0 then 'public' else quote_ident(d.grantee::regrole::text) end,
                     case when d.is_grantable then ' with grant option' else '' end);
      v_n := v_n + 1;
    end loop;

    -- Lo que hay ahora y no había antes (lo que el 59 dio por escrito): se quita
    for d in
      select a.grantee, a.privilege_type from aclexplode(v_acl) a where a.grantee <> v_dueno
      except
      select a.grantee, a.privilege_type from aclexplode((o ->> 'acl_antes')::aclitem[]) a
    loop
      execute format('revoke %s on %s %s from %s', d.privilege_type, v_palabra, o ->> 'objeto',
                     case when d.grantee = 0 then 'public' else quote_ident(d.grantee::regrole::text) end);
      v_n := v_n + 1;
    end loop;
  end loop;

  -- Comprobación: mismos permisos que antes en cada objeto que existe (quién, qué y con opción de conceder)
  select string_agg(x ->> 'objeto', ', ') into v_mal
    from jsonb_array_elements(v_ev -> 'objetos') x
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
   where exists ((select a.grantee, a.privilege_type, a.is_grantable from aclexplode((x ->> 'acl_antes')::aclitem[]) a)
                 except (select a.grantee, a.privilege_type, a.is_grantable from aclexplode(ahora.acl) a))
      or exists ((select a.grantee, a.privilege_type, a.is_grantable from aclexplode(ahora.acl) a)
                 except (select a.grantee, a.privilege_type, a.is_grantable from aclexplode((x ->> 'acl_antes')::aclitem[]) a));
  if v_mal is not null then
    raise exception 'Los permisos no volvieron a ser los de antes en: %. Se deshace todo.', v_mal;
  end if;

  if v_saltados is not null then
    raise notice 'Objetos que ya no existen y se saltaron: %', v_saltados;
  end if;
  if v_n > 0 then
    insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
    values ('script-59-reversa', 'aviso', 'Reversa del 59: permisos de pg_net devueltos a como estaban (' || v_n || ' cambio(s))',
            jsonb_build_object('cambios', v_n, 'saltados', v_saltados), 'sistema');
  else
    raise notice 'Los permisos ya eran los de antes del 59. No se cambió nada.';
  end if;
end $$;

commit;

-- Verificación (solo lectura): true si PUBLIC vuelve a ejecutar alguna función de net (como antes del 59) o si no hay pg_net
select not exists (select 1 from pg_proc p where p.pronamespace = (select oid from pg_namespace where nspname = 'net'))
       or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                   where p.pronamespace = (select oid from pg_namespace where nspname = 'net') and a.grantee = 0) as public_como_antes;
