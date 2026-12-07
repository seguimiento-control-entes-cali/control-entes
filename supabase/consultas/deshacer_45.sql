-- =====================================================================
-- REVERSA del script 45 (cuentas nuevas inactivas y anon sin funciones security definer). SOLO si algo sale mal después
-- de aplicarlo. OJO: vuelve a abrir los dos hallazgos (S-2: con el registro público abierto, una cuenta @cali.gov.co
-- nueva vuelve a quedar activa; anon vuelve a poder ejecutar las 11 funciones). Requiere la aprobación expresa de Erika.
-- Qué hace: devuelve handle_new_user a la versión del script 01 (01_schema.sql:58-69) y devuelve EXECUTE de las 11
-- funciones a PUBLIC, anon, authenticated y service_role (los mismos permisos efectivos que tenían en producción antes del
-- 45: PUBLIC más los explícitos de Supabase; la lectura previa, consulta 4, deja anotado el detalle exacto).
-- No cambia datos (los perfiles creados mientras estuvo el 45 siguen como estén).
-- Guardia: si handle_new_user no es la del 45 ni la que esta reversa deja (huella md5 sin CR ni espacios al final de
-- línea), se detiene SIN cambiar nada. Se puede ejecutar más de una vez. Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'handle_new_user') <> 1
     or not exists (select 1 from pg_proc p
                     where p.oid = 'public.handle_new_user()'::regprocedure
                       and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                           in ('6531d85c2fb2d540a43b7b836cddc0a3', 'e86488a96395e0db53f89f3f47733f44')) then
    raise exception 'La función public.handle_new_user no es la del script 45 ni la de esta reversa. No se cambió nada.';
  end if;
end $$;

-- handle_new_user: versión del script 01 (01_schema.sql:58-69)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, nombre, activo)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    lower(new.email) like '%@cali.gov.co'
  );
  return new;
end $$;

grant execute on function public.archivo_doc_guard(), public.audit_trigger(), public.directorio_validar(),
  public.firmar_decision(), public.handle_new_user(), public.current_rol(), public.current_dep(),
  public.current_dep_name(), public.org_oficial(text), public.escalar_requerimiento(uuid, text),
  public.verificar_cadena_auditoria() to public, anon, authenticated, service_role;

commit;

-- Verificación (solo lectura). Todas las columnas deben salir en true.
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.handle_new_user()'::regprocedure) = 'e86488a96395e0db53f89f3f47733f44'        as handle_new_user_del_01,
  exists (select 1 from pg_proc where oid = 'public.handle_new_user()'::regprocedure
            and prosecdef and proconfig = array['search_path=public'])                      as handle_new_user_security_definer,
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and p.oid in ('public.archivo_doc_guard()'::regprocedure, 'public.audit_trigger()'::regprocedure,
                    'public.directorio_validar()'::regprocedure, 'public.firmar_decision()'::regprocedure,
                    'public.handle_new_user()'::regprocedure, 'public.current_rol()'::regprocedure,
                    'public.current_dep()'::regprocedure, 'public.current_dep_name()'::regprocedure,
                    'public.org_oficial(text)'::regprocedure, 'public.escalar_requerimiento(uuid, text)'::regprocedure,
                    'public.verificar_cadena_auditoria()'::regprocedure)
      and has_function_privilege('anon', p.oid, 'execute')
      and has_function_privilege('authenticated', p.oid, 'execute')
      and has_function_privilege('service_role', p.oid, 'execute')) = 11                      as permisos_como_antes;
