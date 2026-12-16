-- =====================================================================
-- 42 · Cifrado del celular en MODO COMPATIBLE (hoja de ruta, Fase 1, tareas C1 a C4; decisión C0 de Erika, 5-dic-2026)
--
-- Qué hace (solo agrega; la columna «telefono» actual NO se toca, así la 2.6.2, la 3.0 y el backend siguen igual):
--   · Tres tablas guardan un celular en la columna «telefono»: dependencias (01_schema.sql:37), directorio
--     (04_directorio_notificaciones.sql:12) y notificaciones (04_directorio_notificaciones.sql:22). A cada una se le
--     agregan dos columnas: telefono_cifrado (bytea: el número cifrado con pgcrypto, OpenPGP simétrico AES-256) y
--     telefono_huella (text: HMAC-SHA256 del número normalizado, solo dígitos, sirve para buscar y para la unicidad
--     sin descifrar). Índice único en directorio sobre la huella (igual regla que ux_directorio_telefono, 06:62).
--   · La clave NO está en el repositorio ni en este script: vive en Vault con el nombre EXACTO ce_clave_celular. Este
--     script NO la crea: si no existe (o es corta), se detiene sin cambiar nada con el mensaje «Falta el secreto
--     ce_clave_celular en Vault: créelo antes de ejecutar el 42». Cómo crearla: docs/backend/SCRIPT_42_CIFRADO_CELULAR.md.
--   · Funciones (todas security definer con search_path fijo; las internas sin permiso para PUBLIC, anon, authenticated
--     ni service_role): celular_clave (lee Vault), celular_normalizar, celular_cifrar, celular_descifrar, celular_huella,
--     celular_mantener (disparador) y la pública para sesiones, telefono_de(tabla, id) (tarea C3): devuelve el número
--     COMPLETO a admin, alcalde y control_interno activos; solo los últimos 4 dígitos (formato de ocultar_celular, script
--     41: ********4567) a secretario y enlace, y solo de lo que la política RLS ya les deja ver (directorio y
--     notificaciones de su dependencia; dependencias las puede leer cualquier rol con sesión, 01_schema.sql:343);
--     nulo para los demás, para cuentas inactivas y para quien no tiene rol (current_rol() es nulo, script 36).
--   · Llenado inicial (C2) desde la columna actual y disparadores BEFORE INSERT/UPDATE (trg_dir_zcelular,
--     trg_notif_zcelular, trg_deps_zcelular; el nombre los hace correr DESPUÉS de trg_dir_validar, que normaliza el
--     celular) que mantienen las columnas nuevas al día. Las columnas nuevas no se pueden editar a mano: si el celular
--     no cambió, se conserva lo que había.
--   · Auditoría: audit_trigger() guarda to_jsonb(new) y los cambios (script 41). Para que el texto cifrado y la huella NO
--     queden grabados para siempre en una cadena que no se puede borrar, se reemplaza audit_ocultar_celular(jsonb) (la
--     del 41) por una versión que además cambia esos dos valores por «[protegido]». audit_trigger() NO se toca.
--     Importante: volver a ejecutar el script 41 después del 42 repone la función del 41; si pasa, volver a ejecutar el 42.
--
-- Qué NO hace (queda para después, bloqueado por decisión): C5 (que la 2.6.2 y la 3.0 lean por telefono_de), C6 (vaciar
-- la columna en claro) y C7 (cifrar la copia). Hasta C6 el celular en claro sigue en «telefono», en la copia de seguridad
-- y en las filas viejas de la auditoría (decisión C9-b abierta).
--
-- Protección: antes de cambiar algo comprueba que el secreto exista (mínimo 32 caracteres), que pgcrypto esté en el esquema
-- extensions, que el script 41 esté aplicado (ocultar_celular, audit_ocultar_celular y la audit_trigger que la usa), que
-- audit_ocultar_celular sea una versión conocida (huella md5 del código sin CR ni espacios al final de línea) y que las
-- tablas y funciones de las que depende existan. Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Al final hay una autoprueba (cifra, descifra, huella estable); si falla, se deshace todo.
-- Requiere: scripts 01 a 34, 36 y 41 (los demás no son requisito; el 24 y el 37 pueden faltar, como en producción).
-- Convive con 43 a 53: ninguno cambia las funciones que este script usa o reemplaza. Se puede ejecutar más de una vez. NO va en el
-- instalador 00 (necesita el secreto de Vault, que se crea aparte, como las tareas del 21 y el 38). No cambia ningún dato
-- existente salvo llenar las dos columnas nuevas. NO ejecutar en producción sin lectura previa: primero en control-entes-prueba.
-- =====================================================================
begin;
-- Si alguien tiene ocupadas las tablas, se espera como máximo 10 segundos y se cancela sin cambiar nada (así no se forma una fila
-- que deje esperando a toda la aplicación). Si sale «canceling statement due to lock timeout», se repite más tarde.
set local lock_timeout = '10s';

-- 1. Protección ----------------------------------------------------------------------------------------------------
do $$
declare
  -- audit_ocultar_celular: la del script 41 y la que deja este script (huella md5 sin CR ni espacios al final de línea)
  v_conocidas constant text[] := array[
    '3ccf0a0295fe16c559079b2e2f5e9fb8',
    'd90e284845d06fb35d44d505a22f5edf'];
  v_tiene boolean;
begin
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'Vault no está disponible en esta base (falta vault.decrypted_secrets). No se cambió nada.';
  end if;
  execute $q$select exists (select 1 from vault.decrypted_secrets
                             where name = 'ce_clave_celular' and length(coalesce(decrypted_secret, '')) >= 32)$q$ into v_tiene;
  if not v_tiene then
    raise exception 'Falta el secreto ce_clave_celular en Vault: créelo antes de ejecutar el 42 (mínimo 32 caracteres; ver docs/backend/SCRIPT_42_CIFRADO_CELULAR.md). No se cambió nada.';
  end if;
  if to_regprocedure('extensions.pgp_sym_encrypt(text,text,text)') is null
     or to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is null
     or to_regprocedure('extensions.hmac(text,text,text)') is null then
    raise exception 'Falta pgcrypto en el esquema extensions (01_schema.sql:11). No se cambió nada.';
  end if;
  if to_regclass('public.directorio') is null or to_regclass('public.notificaciones') is null
     or to_regclass('public.dependencias') is null then
    raise exception 'Faltan las tablas directorio, notificaciones o dependencias. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.current_dep_name()') is null then
    raise exception 'Faltan current_rol() o current_dep_name() (scripts 01 y 04). No se cambió nada.';
  end if;
  if to_regprocedure('public.ocultar_celular(text)') is null or to_regprocedure('public.audit_ocultar_celular(jsonb)') is null
     or coalesce(position('audit_ocultar_celular(v_payload)' in (select p.prosrc from pg_proc p
                   where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger')), 0) = 0 then
    raise exception 'El script 41 no está aplicado (ocultar_celular, audit_ocultar_celular o audit_trigger que la usa). Ejecute antes el 41. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.audit_ocultar_celular(jsonb)')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = any (v_conocidas)) then
    raise exception 'La función public.audit_ocultar_celular no coincide con ninguna versión conocida (41 o 42). No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and column_name = 'telefono' and table_name in ('directorio')) then
    raise exception 'directorio no tiene la columna telefono. No se cambió nada.';
  end if;
end $$;

-- Candado: mientras dura el script nadie escribe en estas tablas, así ninguna fila se escapa del llenado inicial. Agregar las
-- columnas (paso 2) pide el candado exclusivo: hasta el final tampoco se leen. Son pocas filas.
lock table public.directorio, public.notificaciones, public.dependencias in share row exclusive mode;

-- 2. Columnas nuevas (la columna telefono no se toca) -----------------------------------------------------------------
alter table public.dependencias   add column if not exists telefono_cifrado bytea, add column if not exists telefono_huella text;
alter table public.directorio     add column if not exists telefono_cifrado bytea, add column if not exists telefono_huella text;
alter table public.notificaciones add column if not exists telefono_cifrado bytea, add column if not exists telefono_huella text;

-- Protección contra pérdida definitiva: si una tabla tiene celulares cifrados y NINGUNO en la columna «telefono», esa columna ya se
-- vació (paso C6) y el cifrado es la única copia que queda: repetir el 42 lo borraría.
do $$
declare t text; v_mal boolean;
begin
  foreach t in array array['directorio', 'notificaciones', 'dependencias'] loop
    execute format($q$select exists (select 1 from public.%1$I where telefono_cifrado is not null)
      and not exists (select 1 from public.%1$I where telefono ~ '\d')$q$, t) into v_mal;
    if v_mal then
      raise exception 'La tabla % tiene celulares cifrados y ninguno en la columna telefono: seguir borraría la única copia. No se cambió nada.', t;
    end if;
  end loop;
end $$;

-- 3. Funciones ------------------------------------------------------------------------------------------------------
-- 3a. La clave, leída de Vault en el momento de usarla (nunca se guarda en otro lugar).
create or replace function public.celular_clave()
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select s.decrypted_secret into v from vault.decrypted_secrets s where s.name = 'ce_clave_celular' limit 1;
  if v is null or length(v) < 32 then
    raise exception 'Falta el secreto ce_clave_celular en Vault: créelo antes de usar el cifrado del celular.';
  end if;
  return v;
end $$;

-- 3b. Solo dígitos; vacío o sin dígitos = nulo.
create or replace function public.celular_normalizar(p text)
returns text language sql immutable security definer set search_path = '' as $$
  select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '')
$$;

-- 3c. Cifrar (el texto tal como está guardado) y descifrar.
create or replace function public.celular_cifrar(p text)
returns bytea language plpgsql security definer set search_path = '' as $$
begin
  if public.celular_normalizar(p) is null then return null; end if;
  return extensions.pgp_sym_encrypt(p, public.celular_clave(), 'cipher-algo=aes256');
end $$;

create or replace function public.celular_descifrar(p bytea)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p is null then return null; end if;
  return extensions.pgp_sym_decrypt(p, public.celular_clave());
end $$;

-- 3d. Huella: HMAC-SHA256 del número normalizado (solo dígitos) con la clave; misma entrada = misma huella.
create or replace function public.celular_huella(p text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_n text := public.celular_normalizar(p);
begin
  if v_n is null then return null; end if;
  return encode(extensions.hmac(v_n, public.celular_clave(), 'sha256'), 'hex');
end $$;

-- 3e. Disparador: mantiene las dos columnas al día. Corre como su dueño (los usuarios no leen Vault).
create or replace function public.celular_mantener()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_calcular boolean;
begin
  if tg_op = 'INSERT' then
    v_calcular := true;
  else
    v_calcular := new.telefono is distinct from old.telefono
                  or (public.celular_normalizar(new.telefono) is not null
                      and (old.telefono_cifrado is null or old.telefono_huella is null));
  end if;
  if v_calcular then
    -- alta, cambio de celular o fila sin llenar: se calculan de nuevo (lo que venga escrito a mano se ignora)
    new.telefono_cifrado := public.celular_cifrar(new.telefono);
    new.telefono_huella  := public.celular_huella(new.telefono);
  else
    -- el celular no cambió: las columnas nuevas no se pueden editar a mano
    new.telefono_cifrado := old.telefono_cifrado;
    new.telefono_huella  := old.telefono_huella;
  end if;
  return new;
end $$;

-- 3f. C3 · telefono_de(tabla, id): el número según el rol de quien pregunta, solo de filas que ya puede ver (RLS).
create or replace function public.telefono_de(p_tabla text, p_id bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_rol     text := public.current_rol();
  v_cif     bytea;
  v_tel     text;
  v_org     text;
  v_visible boolean;
  v_num     text;
begin
  if p_tabla is null or p_tabla not in ('directorio', 'notificaciones', 'dependencias') then
    raise exception 'La tabla % no tiene celular protegido (use directorio, notificaciones o dependencias).', p_tabla;
  end if;
  if v_rol is null then return null; end if;      -- sin sesión, cuenta inactiva o sin rol

  if p_tabla = 'directorio' then
    select d.telefono_cifrado, d.telefono, d.organismo into v_cif, v_tel, v_org from public.directorio d where d.id = p_id;
  elsif p_tabla = 'notificaciones' then
    select n.telefono_cifrado, n.telefono, n.organismo into v_cif, v_tel, v_org from public.notificaciones n where n.id = p_id;
  else
    select d.telefono_cifrado, d.telefono, null::text into v_cif, v_tel, v_org from public.dependencias d where d.id = p_id;
  end if;
  if not found then return null; end if;

  -- Misma visibilidad que las políticas RLS: 04:36-46 (directorio y notificaciones) y 01_schema.sql:343 (dependencias)
  if p_tabla = 'dependencias' then
    v_visible := true;
  else
    -- coalesce: un secretario o enlace SIN dependencia asignada (current_dep_name() nulo) da NULL en la comparación;
    -- sin coalesce, «if not NULL» no entra y vería los últimos 4 de todo (validación del 8-dic-2026, hallazgo V42-1;
    -- mismo error que corrigió el script 36). La política RLS con NULL niega; aquí también.
    v_visible := coalesce(v_rol in ('admin', 'alcalde', 'control_interno')
                 or (v_rol in ('secretario', 'enlace') and v_org = public.current_dep_name()), false);
  end if;
  if not v_visible then return null; end if;

  -- En modo compatible, si la fila aún no tiene el cifrado se usa la columna actual (nada se rompe)
  v_num := case when v_cif is not null then public.celular_descifrar(v_cif) else nullif(v_tel, '') end;
  if v_num is null then return null; end if;

  if v_rol in ('admin', 'alcalde', 'control_interno') then
    return v_num;
  elsif v_rol in ('secretario', 'enlace') then
    return public.ocultar_celular(v_num);
  end if;
  return null;
end $$;

-- 3g. Permisos: las internas, para nadie con sesión ni service_role (solo las usan el dueño, los disparadores y telefono_de).
revoke execute on function public.celular_clave(), public.celular_normalizar(text), public.celular_cifrar(text),
  public.celular_descifrar(bytea), public.celular_huella(text), public.celular_mantener()
  from public, anon, authenticated, service_role;
revoke execute on function public.telefono_de(text, bigint) from public, anon;
grant execute on function public.telefono_de(text, bigint) to authenticated;

-- 4. Auditoría: el texto cifrado y la huella no se graban (se reemplaza la función del 41; audit_trigger no cambia) ----
create or replace function public.audit_ocultar_celular(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v jsonb;
  k text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return p;
  end if;
  -- Script 42: el cifrado y la huella del celular quedan como «[protegido]» (payload y cambios)
  foreach k in array array['telefono_cifrado', 'telefono_huella'] loop
    if p ? k then
      v := p -> k;
      if jsonb_typeof(v) = 'string' then
        p := jsonb_set(p, array[k], to_jsonb('[protegido]'::text));
      elsif jsonb_typeof(v) = 'object' then
        p := jsonb_set(p, array[k], jsonb_build_object(
          'de', case when jsonb_typeof(v -> 'de') = 'string' then to_jsonb('[protegido]'::text) else v -> 'de' end,
          'a',  case when jsonb_typeof(v -> 'a')  = 'string' then to_jsonb('[protegido]'::text) else v -> 'a'  end));
      end if;
    end if;
  end loop;
  -- Script 41, sin cambios: el celular deja visibles solo los últimos 4 caracteres
  if not (p ? 'telefono') then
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
revoke execute on function public.audit_ocultar_celular(jsonb) from public, anon, authenticated;

-- 5. Llenado inicial (C2), ANTES de crear los disparadores (así cada fila se cifra una sola vez) ----------------------
-- Directorio: sin revalidar ni cambiar updated_at (la validación de 07_correo_institucional.sql:44 pone updated_at en now();
-- mismo cuidado que el script 32). Si algo falla, la transacción entera se deshace y el disparador queda como estaba.
-- Se recalcula toda fila cuya huella no sea la del celular actual o cuyo cifrado falte o sobre. Así, al repetir el 42
-- después de la reversa (disparadores apagados), lo que alguien haya escrito a mano en las columnas nuevas mientras tanto
-- se reemplaza (validación del 8-dic-2026, hallazgo V42-2); una fila ya correcta no se toca (su texto cifrado no cambia).
-- Al REPETIR el 42 los disparadores del cifrado ya existen y conservan lo viejo cuando el celular no cambia: se apagan
-- mientras dura el llenado (se encienden en el paso 6). Así, si la clave se perdió y se creó otra, repetir el 42 vuelve a
-- cifrar todo con la clave nueva a partir de la columna «telefono» (posible solo mientras esa columna siga en claro, hasta C6).
do $$
declare r record;
begin
  for r in select tgrelid::regclass as tabla, tgname from pg_trigger
            where tgname in ('trg_dir_zcelular', 'trg_notif_zcelular', 'trg_deps_zcelular') and not tgisinternal
              and tgrelid in ('public.directorio'::regclass, 'public.notificaciones'::regclass, 'public.dependencias'::regclass) loop
    execute format('alter table %s disable trigger %I', r.tabla, r.tgname);
  end loop;
end $$;

do $$
begin
  alter table public.directorio disable trigger trg_dir_validar;
  update public.directorio d
     set telefono_cifrado = public.celular_cifrar(d.telefono), telefono_huella = public.celular_huella(d.telefono)
   where (d.telefono_huella is distinct from public.celular_huella(d.telefono)
      or (d.telefono_cifrado is null) <> (public.celular_normalizar(d.telefono) is null));
  alter table public.directorio enable trigger trg_dir_validar;
end $$;

update public.dependencias d
   set telefono_cifrado = public.celular_cifrar(d.telefono), telefono_huella = public.celular_huella(d.telefono)
 where (d.telefono_huella is distinct from public.celular_huella(d.telefono)
    or (d.telefono_cifrado is null) <> (public.celular_normalizar(d.telefono) is null));

update public.notificaciones n
   set telefono_cifrado = public.celular_cifrar(n.telefono), telefono_huella = public.celular_huella(n.telefono)
 where (n.telefono_huella is distinct from public.celular_huella(n.telefono)
    or (n.telefono_cifrado is null) <> (public.celular_normalizar(n.telefono) is null));

-- 6. Unicidad por huella en el directorio (igual regla que ux_directorio_telefono, 06:62) y disparadores ---------------
create unique index if not exists ux_directorio_telefono_huella on public.directorio (telefono_huella) where telefono_huella is not null;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_dir_zcelular' and tgrelid = 'public.directorio'::regclass) then
    create trigger trg_dir_zcelular before insert or update on public.directorio
      for each row execute function public.celular_mantener();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_notif_zcelular' and tgrelid = 'public.notificaciones'::regclass) then
    create trigger trg_notif_zcelular before insert or update on public.notificaciones
      for each row execute function public.celular_mantener();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_deps_zcelular' and tgrelid = 'public.dependencias'::regclass) then
    create trigger trg_deps_zcelular before insert or update on public.dependencias
      for each row execute function public.celular_mantener();
  end if;
end $$;
-- Si alguien los apagó con la reversa (consultas/deshacer_42.sql), al repetir el 42 vuelven a quedar encendidos.
alter table public.directorio     enable trigger trg_dir_zcelular;
alter table public.notificaciones enable trigger trg_notif_zcelular;
alter table public.dependencias   enable trigger trg_deps_zcelular;

-- 7. Autoprueba: si algo no da lo esperado, se deshace todo. -------------------------------------------------------------
do $$
begin
  if public.celular_descifrar(public.celular_cifrar('573001234567')) is distinct from '573001234567'
     or public.celular_cifrar('') is not null
     or public.celular_cifrar(null) is not null
     or public.celular_huella('573001234567') is distinct from public.celular_huella('+57 300 123 4567')
     or public.celular_huella('573001234567') is not distinct from public.celular_huella('573001234568')
     or public.celular_huella('') is not null
     or length(public.celular_huella('573001234567')) <> 64 then
    raise exception 'Autoprueba fallida: el cifrado o la huella del celular no dieron lo esperado. Se deshace todo.';
  end if;
  if public.audit_ocultar_celular('{"id": 1, "telefono": "573001234567", "telefono_cifrado": "\\x00", "telefono_huella": "ab"}'::jsonb)
       is distinct from '{"id": 1, "telefono": "********4567", "telefono_cifrado": "[protegido]", "telefono_huella": "[protegido]"}'::jsonb
     or public.audit_ocultar_celular('{"telefono_cifrado": {"de": null, "a": "\\x00"}}'::jsonb)
       is distinct from '{"telefono_cifrado": {"de": null, "a": "[protegido]"}}'::jsonb then
    raise exception 'Autoprueba fallida: la auditoría no protege el cifrado ni la huella. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name in ('dependencias', 'directorio', 'notificaciones')
      and ((column_name = 'telefono_cifrado' and data_type = 'bytea') or (column_name = 'telefono_huella' and data_type = 'text'))) = 6
                                                                                  as columnas_nuevas,
  (select count(*) from pg_proc p
    where p.oid in ('public.celular_clave()'::regprocedure, 'public.celular_normalizar(text)'::regprocedure,
                    'public.celular_cifrar(text)'::regprocedure, 'public.celular_descifrar(bytea)'::regprocedure,
                    'public.celular_huella(text)'::regprocedure, 'public.celular_mantener()'::regprocedure,
                    'public.telefono_de(text, bigint)'::regprocedure)
      and p.prosecdef and p.proconfig = array['search_path=""']) = 7              as funciones_security_definer_search_path_fijo,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.celular_clave()'::regprocedure, 'public.celular_normalizar(text)'::regprocedure,
                               'public.celular_cifrar(text)'::regprocedure, 'public.celular_descifrar(bytea)'::regprocedure,
                               'public.celular_huella(text)'::regprocedure, 'public.celular_mantener()'::regprocedure,
                               'public.telefono_de(text, bigint)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')              as sin_permiso_public,
  not has_function_privilege('anon', 'public.celular_cifrar(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.celular_cifrar(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.celular_descifrar(bytea)', 'execute')
  and not has_function_privilege('authenticated', 'public.celular_huella(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.celular_clave()', 'execute')
  and not has_function_privilege('service_role', 'public.celular_descifrar(bytea)', 'execute')
  and not has_function_privilege('anon', 'public.telefono_de(text, bigint)', 'execute')
                                                                                  as internas_cerradas_a_anon_y_authenticated,
  has_function_privilege('authenticated', 'public.telefono_de(text, bigint)', 'execute')
                                                                                  as telefono_de_para_sesiones,
  (select count(*) from pg_trigger
    where tgname in ('trg_dir_zcelular', 'trg_notif_zcelular', 'trg_deps_zcelular') and not tgisinternal and tgenabled = 'O') = 3
  -- y ningún otro disparador de las tres tablas (validación, identificadores, auditoría) quedó apagado
  and not exists (select 1 from pg_trigger where not tgisinternal and tgenabled = 'D'
        and tgrelid in ('public.directorio'::regclass, 'public.notificaciones'::regclass, 'public.dependencias'::regclass))
                                                                                  as disparadores_activos,
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'ux_directorio_telefono_huella')
                                                                                  as indice_unico_huella,
  position('[protegido]' in (select p.prosrc from pg_proc p where p.oid = 'public.audit_ocultar_celular(jsonb)'::regprocedure)) > 0
                                                                                  as auditoria_protege_cifrado,
  (select count(*) from public.directorio where telefono_huella is distinct from public.celular_huella(telefono))
  + (select count(*) from public.dependencias where telefono_huella is distinct from public.celular_huella(telefono))
  + (select count(*) from public.notificaciones where telefono_huella is distinct from public.celular_huella(telefono)) = 0
                                                                                  as todo_celular_con_huella,
  not exists (select 1 from public.directorio where telefono_cifrado is not null
               and public.celular_descifrar(telefono_cifrado) is distinct from telefono)
  and not exists (select 1 from public.dependencias where telefono_cifrado is not null
               and public.celular_descifrar(telefono_cifrado) is distinct from telefono)
  and not exists (select 1 from public.notificaciones where telefono_cifrado is not null
               and public.celular_descifrar(telefono_cifrado) is distinct from telefono)
                                                                                  as descifrado_coincide_con_la_columna;
