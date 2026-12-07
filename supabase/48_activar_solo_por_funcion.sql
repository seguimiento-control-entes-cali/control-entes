-- =====================================================================
-- 48 · Una cuenta inactiva solo se ACTIVA por la función gestion-cuentas (o por el dueño de la base), nunca escribiendo
-- directo en profiles con una sesión de usuario (observación O1 de docs/backend/VALIDACION_PR_113.md §3).
--
--   Antes: la política profiles_upd (01_schema.sql:350-351) deja al Super administrador cambiar CUALQUIER columna de
--          public.profiles, y authenticated tiene UPDATE sobre la tabla (01_schema.sql:379). Con eso, un Super
--          administrador podía poner activo = true por la API (PostgREST) sin pasar por la función gestion-cuentas, y así
--          se saltaba el aseguramiento de L-53: antes de activar una cuenta que no nació por invitación, la función le
--          pone una contraseña aleatoria, le quita los factores de dos pasos y la desbloquea
--          (supabase/functions/gestion-cuentas/index.ts:100-122 «asegurar», llamada en :140, :184, :212 y :309; la regla
--          de quién es «de confianza» en reglas.js). La 2.6.2 lo hacía así (src/js/04-capa-de-datos.js:579-580), pero está
--          retirada (src/index.html:5-23 redirige a /v3/). La 3.0 ya no lo hace: «Otras cuentas» guarda rol y dependencia
--          con la cuenta aún inactiva y activa con la acción 'activar' de la función (frontend/src/dominio/cuentas.ts:
--          101-124). Quedaba abierto el camino directo por la API.
--   Ahora: un disparador nuevo, trg_profiles_activar_guard (BEFORE INSERT OR UPDATE en public.profiles, función
--          public.profiles_activar_guard), rechaza el PASO A ACTIVO (un UPDATE de activo false → true, o un INSERT con
--          activo = true) salvo que quien hace el cambio sea:
--            · service_role: el rol con el que PostgREST atiende la llave de servicio, que es la que usa gestion-cuentas
--              para escribir profiles (index.ts:57-59 crea el cliente con SUPABASE_SERVICE_ROLE_KEY; escribe activo en
--              :152-153, :215, :241 y :312);
--            · postgres o supabase_admin: el dueño de la base (SQL Editor, tareas del servidor);
--            · un superusuario (instalación propia, p. ej. la base de prueba del backend, .github/workflows/backend.yml:67).
--          Se identifica con current_user. Como la función del disparador NO es security definer, current_user es el rol
--          con el que corre la orden: con PostgREST, el rol del token (authenticated para una sesión de usuario,
--          service_role con la llave de servicio); en el SQL Editor, postgres. Es el mismo criterio con el que el backend
--          trabaja (`set local role authenticated`, tests/rol-aplicacion.test.mjs:140). (Los scripts 39, 40 y 44 usan
--          «auth.uid() is null» para dejar pasar las sesiones sin usuario; aquí no basta: lo que se busca es negar a
--          authenticated aunque traiga usuario, y dejar pasar a service_role, que tampoco trae usuario.)
--          Una función security definer cuyo dueño sea postgres que escribiera activo también pasaría (corre como su
--          dueño). Hoy ninguna lo hace: ningún script de supabase/ hace «update public.profiles» y el único «insert into
--          public.profiles» es handle_new_user, que crea la cuenta INACTIVA (45_cuentas_nuevas_inactivas.sql:118-124). La
--          lectura previa (7) las lista por si apareciera una.
--   Sigue igual (con sesión de Super administrador, por la API): desactivar (true → false; «Otras cuentas» de la 3.0,
--          frontend/src/datos/supabase/index.ts:1009-1012, observación O3), cambiar rol, dependencia, nombre o correo, y
--          guardar una cuenta YA activa con activo = true (no es un paso a activo). Toda la función gestion-cuentas
--          (service_role). handle_new_user (crea inactivo). El backend solo LEE profiles
--          (backend/src/control_entes/core/perfiles_bd.py:27, modules/identidad/infraestructura/repositorio_bd.py:22,
--          modules/actividad/infraestructura/repositorio_bd.py:38). Las políticas, los permisos de la tabla y los datos no
--          cambian. Restaurar una copia (scripts/restaurar-respaldo.mjs) corre con session_replication_role = replica, que
--          no dispara este disparador.
--   Qué ve el usuario si lo intenta: el error «Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas…»
--          (código 42501, sin permiso). La 3.0 muestra el mensaje tal cual (frontend/src/datos/supabase/index.ts:96-106).
--
-- La función del disparador no la llama nadie a mano: se le quita EXECUTE a PUBLIC, anon y authenticated y lo conserva
-- service_role (igual que las funciones de disparador del 45, 45_cuentas_nuevas_inactivas.sql:131-134). Un disparador se
-- ejecuta sin revisar EXECUTE de quien hace el cambio (lo prueba tests/cuentas-nuevas-45.test.mjs y la prueba del 48).
--
-- Protección: antes de cambiar algo revisa que exista public.profiles con la columna activo boolean; que, si la función
-- profiles_activar_guard ya existe, sea la de este script (huella md5 del código SIN los CR ni los espacios o tabuladores
-- al final de cada línea, como el 41, el 44 y el 45); y que, si el disparador trg_profiles_activar_guard ya existe, use esa
-- función y esté definido BEFORE INSERT OR UPDATE por fila. Si algo no coincide, se detiene sin cambiar nada (una sola
-- transacción). Al final se prueba la función dentro de la misma transacción, sobre una tabla temporal que se deshace
-- (sin tocar profiles ni datos reales): el dueño activa; authenticated no activa (UPDATE ni INSERT), sí desactiva y sí
-- cambia otra columna. Si alguna prueba falla, se deshace todo.
-- Requiere: scripts 01 a 45 (el 45 deja handle_new_user creando inactivo; 46 y 47 no son requisito). Se puede ejecutar más
-- de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_48.sql. Reversa: supabase/consultas/deshacer_48.sql (desactiva el
-- disparador; no lo borra).
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- versión de este script, huella md5 sin CR ni espacios al final de línea
  v_huella constant text := '11637ffcf7aa5e165626beb03545aa98';
begin
  if to_regclass('public.profiles') is null then
    raise exception 'No existe la tabla public.profiles. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'activo'
                    and data_type = 'boolean') then
    raise exception 'La tabla public.profiles no tiene la columna activo de tipo boolean. No se cambió nada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'profiles_activar_guard') > 1 then
    raise exception 'Hay más de una función public.profiles_activar_guard. No se cambió nada.';
  end if;
  if to_regprocedure('public.profiles_activar_guard()') is not null
     and not exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.profiles_activar_guard()')
                        and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = v_huella) then
    raise exception 'Ya existe public.profiles_activar_guard y no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
                and (t.tgfoid <> coalesce(to_regprocedure('public.profiles_activar_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más: 8 DELETE, 32 TRUNCATE)
                     or t.tgtype <> (1 + 2 + 4 + 16))) then
    raise exception 'Ya existe un disparador trg_profiles_activar_guard en profiles que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Función del disparador (NO es security definer: current_user es el rol de quien hace el cambio) -----------------
create or replace function public.profiles_activar_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Solo interesa el PASO A ACTIVO: crear una cuenta ya activa o pasar una inactiva a activa.
  if new.activo is not true or (tg_op = 'UPDATE' and old.activo is true) then
    return new;
  end if;
  -- Pasan: gestion-cuentas (llave de servicio = rol service_role), el dueño de la base (SQL Editor) y un superusuario.
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce((select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user), false) then
    return new;
  end if;
  raise exception using
    errcode = '42501',
    message = 'Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas',
    hint = 'La activación pasa por la función gestion-cuentas, que asegura la cuenta antes de activarla (script 48).';
end $$;
revoke execute on function public.profiles_activar_guard() from public, anon, authenticated;
grant execute on function public.profiles_activar_guard() to service_role;

-- 3. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_profiles_activar_guard'
                   and tgrelid = 'public.profiles'::regclass) then
    create trigger trg_profiles_activar_guard before insert or update on public.profiles
      for each row execute function public.profiles_activar_guard();
  end if;
end $$;
alter table public.profiles enable trigger trg_profiles_activar_guard;

-- 4. Autopruebas dentro de la transacción, sobre una tabla temporal con el mismo disparador (no se toca profiles). Todo
--    va en un bloque que termina siempre con un error propio: PostgreSQL deshace la tabla, los permisos y el cambio de rol.
--    La parte con authenticated se hace solo si quien ejecuta puede tomar ese rol (en Supabase, postgres: por verificar en
--    la lectura previa (8)); si no puede, se avisa con un NOTICE y queda la prueba de PGlite.
do $$
declare
  v_msg  text;
  v_rol  boolean := pg_has_role(current_user, 'authenticated', 'member')
                    and has_database_privilege('authenticated', current_database(), 'TEMPORARY');
  v_esperado constant text := 'Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas';
begin
  begin
    create temporary table ce48_autoprueba (id int primary key, rol text, activo boolean not null default false);
    create trigger trg_ce48_autoprueba before insert or update on ce48_autoprueba
      for each row execute function public.profiles_activar_guard();
    insert into ce48_autoprueba values (1, 'enlace', false), (2, 'enlace', true);
    -- (a) el dueño de la base sí activa
    update ce48_autoprueba set activo = true where id = 1;
    if not (select activo from ce48_autoprueba where id = 1) then
      raise exception 'Autoprueba 48 (el dueño activa) fallida. Se deshace todo.';
    end if;
    update ce48_autoprueba set activo = false where id = 1;
    if v_rol then
      grant select, insert, update on ce48_autoprueba to authenticated;
      execute 'set local role authenticated';
      -- (b) authenticated no activa por UPDATE
      begin
        update ce48_autoprueba set activo = true where id = 1;
        v_msg := 'NO SE RECHAZÓ';
      exception when others then v_msg := sqlerrm; end;
      if v_msg is distinct from v_esperado then
        raise exception 'Autoprueba 48 (activar por UPDATE) fallida: dio «%». Se deshace todo.', v_msg;
      end if;
      -- (c) authenticated no crea una fila ya activa
      begin
        insert into ce48_autoprueba values (3, 'enlace', true);
        v_msg := 'NO SE RECHAZÓ';
      exception when others then v_msg := sqlerrm; end;
      if v_msg is distinct from v_esperado then
        raise exception 'Autoprueba 48 (crear activa) fallida: dio «%». Se deshace todo.', v_msg;
      end if;
      -- (d) authenticated sí desactiva, sí cambia el rol y sí guarda una fila ya activa con activo = true
      update ce48_autoprueba set rol = 'secretario', activo = true where id = 2;
      update ce48_autoprueba set activo = false where id = 2;
      update ce48_autoprueba set rol = 'secretario' where id = 1;
      execute 'reset role';
      if (select string_agg(id || ':' || rol || ':' || activo, ',' order by id) from ce48_autoprueba)
         is distinct from '1:secretario:false,2:secretario:false' then
        raise exception 'Autoprueba 48 (desactivar y cambiar el rol) fallida. Se deshace todo.';
      end if;
    else
      raise notice 'Autoprueba 48: % no puede tomar el rol authenticated en esta base; la parte con sesión de usuario la cubre tests/activar-solo-por-funcion-48.test.mjs.', current_user;
    end if;
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.profiles_activar_guard()'::regprocedure) = '11637ffcf7aa5e165626beb03545aa98'                  as huella_profiles_activar_guard,
  exists (select 1 from pg_proc where oid = 'public.profiles_activar_guard()'::regprocedure and not prosecdef) as guarda_no_es_security_definer,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
             and t.tgfoid = 'public.profiles_activar_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A'))                            as disparador_activo,
  not has_function_privilege('anon', 'public.profiles_activar_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.profiles_activar_guard()', 'execute')        as guarda_sin_execute_de_usuarios,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles'
            and policyname = 'profiles_upd')                                                        as profiles_upd_sigue,
  exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created'
            and tgenabled <> 'D')                                                                   as alta_de_cuentas_sigue;
