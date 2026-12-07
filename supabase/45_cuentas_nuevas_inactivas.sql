-- =====================================================================
-- 45 · Toda cuenta nueva nace INACTIVA y el rol anon ya no ejecuta funciones security definer (hallazgos del 7-dic-2026).
--
--   S-2 (alta) · El registro público de Supabase Auth está ABIERTO en producción (GET /auth/v1/settings: disable_signup =
--         false; leído por el coordinador el 7-dic-2026). public.handle_new_user() (01_schema.sql:56-69) crea el perfil de
--         toda cuenta nueva con rol 'enlace' (valor por defecto de la columna, 01_schema.sql:49) y lo deja ACTIVO si el correo
--         termina en @cali.gov.co (01_schema.sql:66). Cualquiera que se registre por la API con un correo @cali.gov.co (con
--         la clave publicable, sin invitación) queda como enlace activo. Reproducido en PGlite
--         (tests/cuentas-nuevas-45.test.mjs): esa cuenta, sin dependencia asignada, ve los 10 entes, las 30 dependencias y
--         la configuración (políticas «current_rol() is not null», 01_schema.sql:338-343); no ve requerimientos, directorio,
--         histórico ni planes porque current_dep() es null. Con una dependencia asignada por error vería mucho más.
--         Ahora toda cuenta nueva nace con activo = false, sin importar el dominio del correo. La activa SOLO el Super
--         administrador desde Gestión de cuentas (función gestion-cuentas, que ya pone activo = true al invitar,
--         supabase/functions/gestion-cuentas/index.ts:109-111, y al activar, :152 y :241; al preparar deja false, :136-138).
--         Una cuenta inactiva no tiene rol: current_rol() y current_dep() filtran por «activo» (01_schema.sql:76-84), todas
--         las políticas exigen un rol (01_schema.sql:338-371 y las de los demás scripts) y las funciones del negocio niegan
--         con rol nulo (script 36). Solo ve su propio perfil (profiles_read, 01_schema.sql:348-349).
--   Advisors (media) · 11 funciones security definer de public se podían ejecutar como anon (sin iniciar sesión):
--         01_schema.sql:375 quitó el permiso a anon solo de las funciones que existían entonces, PostgreSQL da EXECUTE a
--         PUBLIC en toda función nueva y Supabase además lo da a anon por sus privilegios por defecto. Ahora:
--           · funciones de disparador (archivo_doc_guard, audit_trigger, directorio_validar, firmar_decision,
--             handle_new_user): nadie las llama a mano (PostgreSQL no lo permite fuera de un disparador) y un disparador se
--             ejecuta SIN revisar el permiso EXECUTE de quien hace el cambio (el permiso se pide solo al crear el
--             disparador): se les quita EXECUTE a PUBLIC, anon y authenticated; service_role lo conserva (como hoy).
--           · las que la app y las políticas usan con sesión (current_rol, current_dep, current_dep_name, org_oficial,
--             escalar_requerimiento, verificar_cadena_auditoria): se les quita a PUBLIC y anon, y se confirma
--             explícitamente para authenticated y service_role (en producción ya lo tienen explícito; en una instalación
--             nueva lo tenían solo por PUBLIC). Las políticas RLS se evalúan con los permisos de quien consulta: por eso
--             authenticated SÍ necesita EXECUTE de current_rol, current_dep y current_dep_name.
--         hoy_colombia() y fecha_colombia() NO son security definer y no se tocan: anon las sigue ejecutando (la consulta
--         diaria de scripts/mantener-activo.mjs:19-21 llama a hoy_colombia con la clave publicable; 22_fecha_colombia.sql:65).
--
-- Lo que NO cambia: los perfiles que ya existen (no se activa ni se desactiva a nadie: la lectura previa lista las
-- cuentas activas que no pasaron por Gestión de cuentas para que se revisen a mano), las políticas, las demás funciones,
-- los permisos de authenticated sobre las 6 funciones que usa con sesión y los de service_role.
-- Por decisión de este script NO se fija search_path en las 15 funciones que el asesor marca con search_path mutable: no
-- son security definer (no hay escalamiento), varias son SQL inmutables que se usan en guardas y consultas (org_key,
-- pm_resolucion_de, pm_misma_operacion, pm_interno) y fijarles search_path impide que PostgreSQL las expanda en línea.
-- Queda como recomendación para un script aparte, con su propia prueba (supabase/README.md).
-- La causa de raíz de S-2 está en la configuración de autenticación (registro abierto): se recomienda cerrarlo
-- (panel de Supabase, Authentication, opción «Allow new users to sign up» apagada; nombre exacto de la pantalla: por
-- verificar en el panel). Es configuración de autenticación: la hace Erika o requiere su «sí». Que la invitación de
-- gestion-cuentas (inviteUserByEmail con la llave de servicio) y «preparar» (createUser) sigan funcionando con el registro
-- cerrado: POR VERIFICAR (no se encontró en la documentación consultada el 7-dic-2026); se ensaya primero en
-- control-entes-prueba. Este script deja la base segura aunque el registro siga abierto.
--
-- Por qué no hay autoprueba con una cuenta inventada: probarlo exigiría insertar en auth.users de producción (aunque se
-- deshaga). No se hace; la prueba completa está en tests/cuentas-nuevas-45.test.mjs (PGlite). Aquí se comprueba la huella
-- de handle_new_user y los permisos con has_function_privilege, que no cambia nada.
--
-- Protección: antes de cambiar algo revisa que handle_new_user sea una versión conocida (huella md5 del código SIN los CR
-- ni los espacios o tabuladores al final de cada línea, como el 41 y el 44: la del 01 o la de este script), que siga
-- siendo security definer con search_path=public, que el disparador on_auth_user_created de auth.users la use, que
-- existan las 11 funciones, y que no haya OTRA función security definer de public ejecutable por anon (si la hay, es un
-- estado desconocido: se detiene para revisarla). Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Requiere: scripts 01 a 41 (41 deja audit_trigger; 42 y 43 no son requisito). Se puede ejecutar más de una vez. No cambia
-- datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_45.sql. Reversa: supabase/consultas/deshacer_45.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- (versión del 01; versión de este script), huella md5 sin CR ni espacios al final de línea
  v_huellas constant text[] := array['e86488a96395e0db53f89f3f47733f44', '6531d85c2fb2d540a43b7b836cddc0a3'];
  v_firmas  constant text[] := array[
    'public.archivo_doc_guard()', 'public.audit_trigger()', 'public.directorio_validar()', 'public.firmar_decision()',
    'public.handle_new_user()', 'public.current_rol()', 'public.current_dep()', 'public.current_dep_name()',
    'public.org_oficial(text)', 'public.escalar_requerimiento(uuid, text)', 'public.verificar_cadena_auditoria()'];
  v_f    text;
  v_otra text;
begin
  foreach v_f in array v_firmas loop
    if to_regprocedure(v_f) is null then
      raise exception 'No existe la función %. No se cambió nada.', v_f;
    end if;
    if not (select prosecdef from pg_proc where oid = to_regprocedure(v_f)) then
      raise exception 'La función % no es security definer (estado desconocido). No se cambió nada.', v_f;
    end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'handle_new_user') <> 1 then
    raise exception 'Se esperaba una sola función public.handle_new_user. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.handle_new_user()'::regprocedure
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = any (v_huellas)) then
    raise exception 'La función public.handle_new_user no coincide con ninguna versión esperada. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.handle_new_user()'::regprocedure
                    and p.proconfig = array['search_path=public']) then
    raise exception 'La función public.handle_new_user no tiene search_path=public. No se cambió nada.';
  end if;
  if to_regclass('auth.users') is null
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'auth.users'::regclass and t.tgname = 'on_auth_user_created'
                       and t.tgfoid = 'public.handle_new_user()'::regprocedure) then
    raise exception 'El disparador on_auth_user_created de auth.users no existe o no usa public.handle_new_user(). No se cambió nada.';
  end if;
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into v_otra
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
     and has_function_privilege('anon', p.oid, 'execute')
     and p.oid <> all (select to_regprocedure(x) from unnest(v_firmas) x);
  if v_otra is not null then
    raise exception 'Hay otras funciones security definer ejecutables por anon que este script no conoce: %. Revisarlas antes. No se cambió nada.', v_otra;
  end if;
end $$;

-- 2. S-2 · handle_new_user: copia de la del 01 (01_schema.sql:58-69); el único cambio es que el perfil nace inactivo.
--    El rol sigue siendo el valor por defecto de la columna ('enlace', 01_schema.sql:49) y lo cambia el Super administrador.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Toda cuenta nueva nace INACTIVA, cualquiera que sea su correo (script 45): la activa el Super administrador desde
  -- Gestión de cuentas. Así una cuenta creada por el registro público no queda con acceso.
  insert into public.profiles (id, email, nombre, activo)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    false
  );
  return new;
end $$;

-- 3. Advisors · permisos de ejecución ----------------------------------------------------------------------------
-- 3a. Funciones de disparador: nadie las ejecuta a mano; el disparador no revisa EXECUTE de quien hace el cambio.
revoke execute on function public.archivo_doc_guard(), public.audit_trigger(), public.directorio_validar(),
  public.firmar_decision(), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.archivo_doc_guard(), public.audit_trigger(), public.directorio_validar(),
  public.firmar_decision(), public.handle_new_user() to service_role;
-- 3b. Funciones que se usan con sesión (políticas, app 2.6.2 y 3.0, backend con set local role authenticated)
revoke execute on function public.current_rol(), public.current_dep(), public.current_dep_name(), public.org_oficial(text),
  public.escalar_requerimiento(uuid, text), public.verificar_cadena_auditoria() from public, anon;
grant execute on function public.current_rol(), public.current_dep(), public.current_dep_name(), public.org_oficial(text),
  public.escalar_requerimiento(uuid, text), public.verificar_cadena_auditoria() to authenticated, service_role;

-- 4. Autopruebas (solo lectura de permisos y huella; si alguna falla, se deshace todo) -----------------------------
do $$
declare
  v_f text;
begin
  if (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
       where oid = 'public.handle_new_user()'::regprocedure) <> '6531d85c2fb2d540a43b7b836cddc0a3' then
    raise exception 'Autoprueba S-2 fallida: handle_new_user no quedó con la versión del 45. Se deshace todo.';
  end if;
  foreach v_f in array array['public.current_rol()', 'public.current_dep()', 'public.current_dep_name()',
                             'public.org_oficial(text)', 'public.escalar_requerimiento(uuid, text)',
                             'public.verificar_cadena_auditoria()'] loop
    if has_function_privilege('anon', v_f, 'execute') then
      raise exception 'Autoprueba fallida: anon todavía ejecuta %. Se deshace todo.', v_f;
    end if;
    if not has_function_privilege('authenticated', v_f, 'execute') then
      raise exception 'Autoprueba fallida: authenticated ya no ejecuta % (la necesita). Se deshace todo.', v_f;
    end if;
  end loop;
  if exists (select 1 from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
                and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'Autoprueba fallida: queda alguna función security definer de public ejecutable por anon. Se deshace todo.';
  end if;
  if not has_function_privilege('anon', 'public.hoy_colombia()', 'execute') then
    raise exception 'Autoprueba fallida: anon ya no ejecuta hoy_colombia (la usa scripts/mantener-activo.mjs). Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.handle_new_user()'::regprocedure) = '6531d85c2fb2d540a43b7b836cddc0a3'                 as huella_handle_new_user,
  exists (select 1 from pg_proc where oid = 'public.handle_new_user()'::regprocedure
            and prosecdef and proconfig = array['search_path=public'])                               as handle_new_user_security_definer,
  exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created'
            and tgenabled <> 'D' and tgfoid = 'public.handle_new_user()'::regprocedure)              as disparador_alta_activo,
  not exists (select 1 from pg_proc p
               where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
                 and has_function_privilege('anon', p.oid, 'execute'))                              as anon_sin_security_definer,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.archivo_doc_guard()'::regprocedure, 'public.audit_trigger()'::regprocedure,
                               'public.directorio_validar()'::regprocedure, 'public.firmar_decision()'::regprocedure,
                               'public.handle_new_user()'::regprocedure, 'public.current_rol()'::regprocedure,
                               'public.current_dep()'::regprocedure, 'public.current_dep_name()'::regprocedure,
                               'public.org_oficial(text)'::regprocedure, 'public.escalar_requerimiento(uuid, text)'::regprocedure,
                               'public.verificar_cadena_auditoria()'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                                 as public_sin_execute,
  has_function_privilege('authenticated', 'public.current_rol()', 'execute')
  and has_function_privilege('authenticated', 'public.current_dep()', 'execute')
  and has_function_privilege('authenticated', 'public.current_dep_name()', 'execute')
  and has_function_privilege('authenticated', 'public.org_oficial(text)', 'execute')
  and has_function_privilege('authenticated', 'public.escalar_requerimiento(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.verificar_cadena_auditoria()', 'execute')       as authenticated_conserva_las_6,
  not has_function_privilege('authenticated', 'public.archivo_doc_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.audit_trigger()', 'execute')
  and not has_function_privilege('authenticated', 'public.directorio_validar()', 'execute')
  and not has_function_privilege('authenticated', 'public.firmar_decision()', 'execute')
  and not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute')              as disparadores_sin_execute,
  has_function_privilege('anon', 'public.hoy_colombia()', 'execute')                                 as anon_sigue_con_hoy_colombia;
