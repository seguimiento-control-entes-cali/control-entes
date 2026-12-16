-- =====================================================================
-- TRASLADO DE CUENTAS · paso 2 de 3 · IMPORTAR (DESTINO) · PLANTILLA
-- Control de Entes · Alcaldía de Santiago de Cali
--
-- NO se ejecuta este archivo tal cual: es la plantilla. El archivo que se ejecuta lo arma
--   node scripts/trasladar-cuentas/armar-importar.mjs <cuentas.json> [--salida importar-listo.sql]
-- que valida el JSON de exportar.sql y lo pone en el lugar de la marca de abajo. El resultado (importar-listo.sql)
-- es tan SECRETO como el JSON: huellas de contraseñas y semillas TOTP. Nunca va al repositorio.
--
-- Orden del traslado (probado en tests/trasladar-cuentas.test.mjs):
--   1. Destino con la base instalada y VACÍA (00_instalar_todo.sql; ninguna cuenta creada a mano ni por invitación).
--   2. ESTE script: cuentas primero, con los mismos uuid.
--   3. restaurar.sql (scripts/restaurar-respaldo.mjs, formato 3): perfiles y datos, con los mismos uuid de autoría.
--   4. verificar.sql en el origen y en el destino: las dos filas deben ser iguales (y 0 huérfanos, cadena íntegra).
-- Por qué las cuentas van ANTES de los datos: así ningún momento queda con perfiles sin cuenta (profiles.id es llave
-- de auth.users, supabase/01_schema.sql:46), y entre el paso 2 y el 3 las cuentas no tienen perfil, de modo que
-- current_rol() es nulo y nadie puede hacer nada (supabase/36_rol_nulo_niega.sql).
--
-- El disparador on_auth_user_created (supabase/01_schema.sql:71-74; función de supabase/45_cuentas_nuevas_inactivas.sql)
-- crearía un perfil NUEVO, inactivo y con rol enlace por cada cuenta insertada; luego restaurar.sql lo borraría y lo
-- reemplazaría, pero mientras tanto habría perfiles falsos y, si el orden se invirtiera, el disparador fallaría por
-- llave duplicada. Por eso aquí se usa `session_replication_role = replica` (lo mismo que restaurar.sql y que la guía
-- oficial de Supabase para restaurar: https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore):
-- durante ESTA transacción no corre ningún disparador ordinario. Al final se comprueba que no se creó ni cambió
-- ningún perfil.
--
-- Idempotente: se puede ejecutar dos veces; la segunda no inserta nada. Se detiene (y no cambia nada) si:
--   * el JSON no es de exportar.sql o sus conteos no cuadran;
--   * en el destino ya hay una cuenta con el mismo correo y OTRO uuid (por ejemplo, creada por invitación), o el
--     mismo uuid con otro correo: hay que borrarla primero (decisión de quien administra) o no trasladar;
--   * el destino tiene cuentas que no vienen del origen (la huella de cuentas no coincide);
--   * se creó o cambió algún perfil.
-- Columnas: solo las que existen en el destino y no son generadas (por ejemplo confirmed_at o identities.email, que
-- Auth calcula): así sirve igual para Supabase y para el esquema mínimo de un servidor propio
-- (esquema_minimo_sin_supabase.sql), donde además se omiten auth.identities si no existe.
-- =====================================================================
begin;
set local session_replication_role = replica;  -- sin disparadores en esta transacción (ver arriba)

create temporary table _traslado_cuentas on commit drop as
select $CUENTAS$__CUENTAS_JSON__$CUENTAS$::jsonb as j;

do $$
declare
  v         jsonb := (select j from _traslado_cuentas);
  v_cols    text;
  v_txt     text;
  v_n       bigint;
  v_perf    text;
  v_tabla   text;
  v_clave   text;
  v_arr     jsonb;
  v_rel     regclass;
begin
  -- 1. El JSON es el de exportar.sql y está completo
  if v ->> 'formato' is distinct from 'control-entes-cuentas' or (v ->> 'version') is distinct from '1' then
    raise exception 'El archivo no es una exportación de cuentas de Control de Entes (formato control-entes-cuentas, versión 1). No se cambió nada.';
  end if;
  if jsonb_array_length(v -> 'usuarios') <> (v -> 'conteo' ->> 'usuarios')::bigint
     or jsonb_array_length(v -> 'identidades') <> (v -> 'conteo' ->> 'identidades')::bigint
     or jsonb_array_length(v -> 'factores') <> (v -> 'conteo' ->> 'factores')::bigint then
    raise exception 'Los conteos del archivo no cuadran con sus filas (archivo incompleto o editado). No se cambió nada.';
  end if;
  if to_regclass('auth.users') is null or to_regclass('auth.mfa_factors') is null then
    raise exception 'El destino no tiene auth.users o auth.mfa_factors. No se cambió nada.';
  end if;
  if to_regclass('public.profiles') is null then
    raise exception 'El destino no tiene public.profiles: instale primero supabase/00_instalar_todo.sql. No se cambió nada.';
  end if;

  -- 2. Conflictos con cuentas que ya existan en el destino
  select string_agg(x.email, ', ' order by x.email) into v_txt
    from jsonb_to_recordset(v -> 'usuarios') as x(id uuid, email text)
    join auth.users u on lower(u.email) = lower(x.email) and u.id <> x.id;
  if v_txt is not null then
    raise exception 'En el destino ya existen cuentas con el mismo correo y OTRO identificador: %. Si se crearon por invitación, hay que quitarlas antes (sus datos quedarían huérfanos). No se cambió nada.', v_txt;
  end if;
  select string_agg(x.id::text, ', ' order by x.id) into v_txt
    from jsonb_to_recordset(v -> 'usuarios') as x(id uuid, email text)
    join auth.users u on u.id = x.id and lower(coalesce(u.email, '')) <> lower(coalesce(x.email, ''));
  if v_txt is not null then
    raise exception 'En el destino ya existen estos identificadores con OTRO correo: %. No se cambió nada.', v_txt;
  end if;

  select md5(coalesce(string_agg(p::text, '#' order by p::text), '')) into v_perf from public.profiles p;

  -- 3. Cuentas, identidades y factores: columnas que existen en el destino, no generadas, y que vienen en el archivo
  foreach v_tabla in array array['users', 'identities', 'mfa_factors'] loop
    v_clave := case v_tabla when 'users' then 'usuarios' when 'identities' then 'identidades' else 'factores' end;
    v_arr := v -> v_clave;
    v_rel := to_regclass('auth.' || v_tabla);
    if v_rel is null then
      raise notice 'El destino no tiene auth.%: se omiten % filas (esquema mínimo sin Supabase).', v_tabla, jsonb_array_length(v_arr);
      continue;
    end if;
    if jsonb_array_length(v_arr) = 0 then
      continue;
    end if;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
      from pg_attribute a
     where a.attrelid = v_rel and a.attnum > 0 and not a.attisdropped
       and a.attgenerated = '' and a.attidentity = ''
       and exists (select 1 from jsonb_array_elements(v_arr) e where e ? a.attname);
    if v_cols is null or 'id' <> all (string_to_array(v_cols, ', ')) then
      raise exception 'auth.% del destino no tiene la columna id o el archivo no la trae. No se cambió nada.', v_tabla;
    end if;
    execute format('insert into auth.%I (%s) select %s from jsonb_populate_recordset(null::auth.%I, $1) on conflict do nothing',
                   v_tabla, v_cols, v_cols, v_tabla) using v_arr;
    get diagnostics v_n = row_count;
    raise notice 'auth.%: % filas nuevas de % en el archivo.', v_tabla, v_n, jsonb_array_length(v_arr);
  end loop;

  -- 4. Comprobaciones antes de confirmar (si una falla, se deshace todo)
  select count(*) into v_n
    from jsonb_to_recordset(v -> 'usuarios') as x(id uuid, encrypted_password text)
    join auth.users u on u.id = x.id and u.encrypted_password is not distinct from x.encrypted_password;
  if v_n <> jsonb_array_length(v -> 'usuarios') then
    raise exception 'Solo % de % cuentas quedaron con su mismo identificador y su misma huella de contraseña. Se deshace todo.', v_n, jsonb_array_length(v -> 'usuarios');
  end if;
  select count(*) into v_n
    from jsonb_to_recordset(v -> 'factores') as x(id uuid, user_id uuid)
    join auth.mfa_factors f on f.id = x.id and f.user_id = x.user_id and f.status::text = 'verified';
  if v_n <> jsonb_array_length(v -> 'factores') then
    raise exception 'Solo % de % factores de segundo paso quedaron iguales. Se deshace todo.', v_n, jsonb_array_length(v -> 'factores');
  end if;
  if (select md5(coalesce(string_agg(u.id::text || '|' || lower(coalesce(u.email, '')) || '|' ||
                                     coalesce(u.encrypted_password, ''), '#' order by u.id), ''))
        from auth.users u) is distinct from v ->> 'huella_cuentas' then
    raise exception 'La huella de cuentas del destino no es la del origen: el destino tiene cuentas que no vienen del origen. Se deshace todo.';
  end if;
  if (select md5(coalesce(string_agg(p::text, '#' order by p::text), '')) from public.profiles p) is distinct from v_perf then
    raise exception 'Se creó o cambió algún perfil al importar las cuentas (el disparador on_auth_user_created corrió). Se deshace todo.';
  end if;
end $$;

commit;

-- Resumen (solo conteos)
select (select count(*) from auth.users)                                         as cuentas,
       (select count(*) from auth.mfa_factors where status::text = 'verified')   as factores_verificados,
       (select count(*) from public.profiles)                                    as perfiles,
       (select md5(coalesce(string_agg(u.id::text || '|' || lower(coalesce(u.email, '')) || '|' ||
                                       coalesce(u.encrypted_password, ''), '#' order by u.id), ''))
          from auth.users u)                                                     as huella_cuentas;
