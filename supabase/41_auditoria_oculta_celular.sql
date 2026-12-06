-- =====================================================================
-- 41 · La auditoría deja de guardar el celular en claro (hoja de ruta, Fase 1, tarea C9; decisión de Erika, 5-dic-2026)
--
-- Qué pasaba: audit_trigger() guarda la fila completa en audit_log.payload (to_jsonb(new), 01_schema.sql:195) y, en un
-- cambio, el valor anterior y el nuevo de cada columna en audit_log.cambios (01_schema.sql:198-202). Los disparadores
-- de auditoría están en directorio (04:54), notificaciones (04:56) y dependencias (01:245), tres tablas con la columna
-- «telefono». Por eso el celular completo quedaba copiado en la auditoría, que no se puede editar ni borrar
-- (audit_block_changes), y seguiría ahí aunque después se cifre y se vacíe la columna de la tabla.
--
-- Qué cambia, desde ahora (solo hacia adelante):
--   · Dos funciones nuevas: ocultar_celular(texto) deja visibles solo los últimos 4 caracteres (los demás, «*»;
--     vacío sigue vacío y nulo sigue nulo) y audit_ocultar_celular(jsonb) la aplica a la clave «telefono» de un
--     payload ({"telefono": "..."}) o de un cambio ({"telefono": {"de": "...", "a": "..."}}). Cualquier otra clave
--     pasa igual. Son solo para el disparador: no tienen permiso para PUBLIC, anon ni authenticated.
--   · audit_trigger(): igual que la de 01_schema.sql:178-210, con dos líneas más que ocultan el celular en
--     v_payload y en v_cambios ANTES de calcular el hash. Los cambios se calculan con los valores reales y luego
--     se ocultan, así que un cambio de celular sigue quedando registrado (de «****» a «****», con quién y cuándo).
--
-- Qué NO cambia ni se toca:
--   · Ninguna fila ya guardada en audit_log (no se puede y no se debe: se rompería la cadena). Los celulares que ya
--     están en la auditoría SIGUEN ahí; qué hacer con eso es una decisión pendiente de Erika, DATIC y Jurídica
--     (plan, tarea C9, punto b).
--   · audit_hash(), verificar_cadena_auditoria(), audit_block_changes() y los disparadores de cada tabla: el
--     verificador recalcula el hash con lo que está guardado, así que las filas nuevas (con el celular oculto) y las
--     viejas (en claro) se verifican igual.
--   · Otros datos personales del payload (nombre, correo): fuera de este script; ver la propuesta de minimización.
--
-- Protección: antes de cambiar algo revisa que audit_trigger() sea una versión conocida (huella md5 del código SIN
-- los CR ni los espacios o tabuladores al final de cada línea: la de 01_schema.sql o la que deja este script; así se
-- acepta igual con saltos de línea de Windows o espacios al final de las líneas, que es como está en producción:
-- lectura del 5-dic-2026; un espacio dentro de un texto o entre palabras SÍ cambia la huella), que siga siendo security definer con
-- search_path=public, extensions y que la cadena de auditoría actual esté íntegra (se recalcula igual que
-- verificar_cadena_auditoria(), pero sin pedir sesión: el editor SQL no tiene usuario). Si algo no coincide, se detiene
-- sin cambiar nada (todo va en una sola transacción). Al final se prueban las funciones nuevas: si fallan, se deshace todo.
-- Requiere: scripts 01 a 34 (el 35 no existe; 36 a 40 no son requisito). Se puede ejecutar más de una vez.
-- No cambia datos. NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección
do $$
declare
  v_esperadas constant text[] := array[
    'e50562251ba8aa32a9adb5388ac660a6',     -- la de 01_schema.sql, sin CR ni espacios al final de línea (producción y prueba de hoy)
    '3cfe6b1b2602b36808813c5a7e256306'];    -- la que deja este script, igual de normalizada
  v_n    int;
  r      record;
  v_prev text := repeat('0', 64);
  v_filas bigint := 0;
begin
  select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_trigger';
  if v_n <> 1 then
    raise exception 'Se esperaba una sola función public.audit_trigger y hay %. No se cambió nada.', v_n;
  end if;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = any (v_esperadas)) then
    raise exception 'La función public.audit_trigger no coincide con ninguna versión esperada. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
                    and p.prosecdef and p.proconfig = array['search_path=public, extensions']) then
    raise exception 'La función public.audit_trigger no es security definer con search_path=public, extensions. No se cambió nada.';
  end if;
  -- La cadena actual debe estar íntegra (misma cuenta que verificar_cadena_auditoria(), sin pedir sesión de usuario).
  for r in select * from public.audit_log order by id loop
    v_filas := v_filas + 1;
    if r.prev_hash <> v_prev
       or r.hash <> public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios) then
      raise exception 'La cadena de auditoría ya estaba rota en la fila % (id %) ANTES de este script. No se cambió nada: investigar primero.',
        v_filas, r.id;
    end if;
    v_prev := r.hash;
  end loop;
end $$;

-- 2. Funciones nuevas
create or replace function public.ocultar_celular(p text)
returns text language sql immutable set search_path = public as $$
  select case when p is null then null
              when p = '' then ''
              else repeat('*', greatest(length(p) - 4, 0)) || right(p, 4) end
$$;

create or replace function public.audit_ocultar_celular(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or not (p ? 'telefono') then
    return p;
  end if;
  v := p -> 'telefono';
  if jsonb_typeof(v) = 'string' then
    -- payload: {"telefono": "573001234567"}
    return jsonb_set(p, '{telefono}', to_jsonb(public.ocultar_celular(v #>> '{}')));
  elsif jsonb_typeof(v) = 'object' then
    -- cambios: {"telefono": {"de": "...", "a": "..."}}; un valor nulo de JSON se deja nulo
    return jsonb_set(p, '{telefono}', jsonb_build_object(
      'de', case when jsonb_typeof(v -> 'de') = 'string' then to_jsonb(public.ocultar_celular(v ->> 'de')) else v -> 'de' end,
      'a',  case when jsonb_typeof(v -> 'a')  = 'string' then to_jsonb(public.ocultar_celular(v ->> 'a'))  else v -> 'a'  end));
  end if;
  return p;
end $$;

revoke execute on function public.ocultar_celular(text) from public, anon, authenticated;
revoke execute on function public.audit_ocultar_celular(jsonb) from public, anon, authenticated;

-- 3. audit_trigger(): copia de la de 01_schema.sql:178-210; solo se agregan las dos líneas que ocultan el celular.
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev    text;
  v_payload jsonb;
  v_cambios jsonb := '{}'::jsonb;
  v_id      text;
  v_user    text := coalesce(auth.uid()::text, 'sistema');
  v_ts      timestamptz := date_trunc('microseconds', clock_timestamp());
begin
  perform pg_advisory_xact_lock(727001);   -- serializa la cadena
  select hash into v_prev from public.audit_log order by id desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));

  if tg_op = 'DELETE' then
    v_payload := to_jsonb(old);  v_id := old.id::text;
  else
    v_payload := to_jsonb(new);  v_id := new.id::text;
  end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'a', n.value)), '{}'::jsonb)
      into v_cambios
      from jsonb_each(to_jsonb(new)) n
      left join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where n.value is distinct from o.value;
  end if;

  -- El celular no se guarda en claro en la auditoria (script 41): los cambios ya se calcularon con los valores reales.
  v_payload := public.audit_ocultar_celular(v_payload);
  v_cambios := public.audit_ocultar_celular(v_cambios);

  insert into public.audit_log (tabla, registro_id, accion, usuario, payload, cambios, prev_hash, hash, created_at)
  values (tg_table_name, v_id, tg_op, v_user, v_payload, v_cambios, v_prev,
          public.audit_hash(v_prev, tg_table_name, tg_op, v_id, v_user, v_ts, v_payload, v_cambios), v_ts);

  return coalesce(new, old);
end $$;

-- 4. Autoprueba: si las funciones no hacen lo esperado, se deshace todo.
do $$
begin
  if public.ocultar_celular('573001234567') is distinct from '********4567'
     or public.ocultar_celular('') is distinct from ''
     or public.ocultar_celular(null) is not null
     or public.audit_ocultar_celular('{"id": 1, "telefono": "573001234567"}'::jsonb) is distinct from '{"id": 1, "telefono": "********4567"}'::jsonb
     or public.audit_ocultar_celular('{"telefono": {"de": "573001234567", "a": null}}'::jsonb) is distinct from '{"telefono": {"de": "********4567", "a": null}}'::jsonb
     or public.audit_ocultar_celular('{"id": 1, "nombre": "x"}'::jsonb) is distinct from '{"id": 1, "nombre": "x"}'::jsonb then
    raise exception 'Autoprueba fallida: las funciones que ocultan el celular no dieron lo esperado. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
      and p.prosecdef and p.proconfig = array['search_path=public, extensions']) = 1     as audit_trigger_security_definer,
  position('audit_ocultar_celular(v_payload)' in (select p.prosrc from pg_proc p where p.oid = 'public.audit_trigger()'::regprocedure)) > 0
  and position('audit_ocultar_celular(v_cambios)' in (select p.prosrc from pg_proc p where p.oid = 'public.audit_trigger()'::regprocedure)) > 0
                                                                                  as audit_trigger_oculta_celular,
  public.ocultar_celular('573001234567') = '********4567'
  and public.audit_ocultar_celular('{"telefono": "573001234567"}'::jsonb) = '{"telefono": "********4567"}'::jsonb
                                                                                  as mascara_ok,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.ocultar_celular(text)'::regprocedure, 'public.audit_ocultar_celular(jsonb)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                  as sin_permiso_public,
  not has_function_privilege('anon', 'public.ocultar_celular(text)', 'execute')
  and not has_function_privilege('anon', 'public.audit_ocultar_celular(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.ocultar_celular(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.audit_ocultar_celular(jsonb)', 'execute')
                                                                                  as sin_permiso_anon_ni_authenticated,
  (select count(*) from pg_trigger t
    where t.tgfoid = 'public.audit_trigger()'::regprocedure
      and t.tgname in ('trg_audit_dir', 'trg_audit_notif', 'trg_audit_deps')
      and not t.tgisinternal) = 3                                                  as disparadores_de_las_3_tablas_intactos;
