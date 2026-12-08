-- =====================================================================
-- REVERSA del script 37 (rol ce_app del backend). SOLO si algo sale mal después de aplicarlo, y con la aprobación
-- expresa de Erika (el 37 y su reversa están en la lista de «sí» expreso de CLAUDE.md).
-- Qué hace (sin borrar el rol; el conector de Supabase rechaza la orden que elimina objetos):
--   1. quita la pertenencia de ce_app a authenticated (ya no puede cambiarse a ese rol);
--   2. le quita el inicio de sesión (NOLOGIN) y la contraseña (PASSWORD NULL): nadie puede conectarse como ce_app;
--   3. intenta cerrar las conexiones abiertas de ce_app, si las hay (pg_terminate_backend); si falta permiso, solo avisa.
-- Con eso ce_app queda inerte: existe en el catálogo pero no puede conectarse ni cambiar de rol, y no es dueño de objetos.
-- No cambia tablas, políticas, funciones, permisos de otros roles ni datos.
-- Guardias: si ce_app no existe, no hace nada; si ce_app es superusuario o tiene BYPASSRLS (no lo dejó así el 37), se
-- detiene SIN cambiar nada. En PostgreSQL 16+ quitar la pertenencia exige ADMIN OPTION sobre authenticated, igual que
-- darla (documentación de PostgreSQL 17, GRANT y REVOKE): si falta, se detiene sin cambiar nada (una sola transacción).
-- Se puede ejecutar más de una vez.
--
-- Eliminar el rol POR COMPLETO del catálogo es un paso aparte que este archivo NO hace: se escribe a mano en el SQL
-- Editor, después de esta reversa y solo con la aprobación de Erika, usando la sentencia de PostgreSQL que elimina
-- roles (documentación de PostgreSQL 17, sección «SQL Commands», la orden de eliminar un rol, seguida de «role ce_app»).
-- Antes, la consulta 2 de supabase/consultas/lectura_previa_37.sql debe mostrar que ce_app no es dueño de nada.
-- =====================================================================
begin;

do $$
declare r pg_roles;
begin
  select * into r from pg_roles where rolname = 'ce_app';
  if not found then
    raise notice 'El rol ce_app no existe: no hay nada que deshacer.';
    return;
  end if;
  if r.rolsuper or r.rolbypassrls then
    raise exception 'El rol ce_app es superusuario o tiene BYPASSRLS: no es el que dejó el script 37. Revíselo a mano: no se cambió nada.';
  end if;
  if exists (select 1 from pg_auth_members m join pg_roles g on g.oid = m.roleid
              where m.member = r.oid and g.rolname = 'authenticated') then
    if current_setting('server_version_num')::int >= 160000
       and not pg_has_role(current_user, 'authenticated', 'MEMBER WITH ADMIN OPTION') then
      raise exception 'El usuario % no tiene ADMIN OPTION sobre authenticated: no puede quitar la pertenencia. No se cambió nada.', current_user;
    end if;
    execute 'revoke authenticated from ce_app';
  end if;
  execute 'alter role ce_app nologin password null';
end $$;

-- Conexiones ya abiertas de ce_app: se intentan cerrar en un bloque aparte. Si el usuario no tiene permiso para cerrar
-- conexiones de otro rol (en Supabase: POR VERIFICAR), solo avisa; las conexiones del pooler caen solas al reciclarse y
-- ninguna nueva puede abrirse (NOLOGIN). La pertenencia ya no existe: aunque sigan abiertas, no pueden cambiarse a
-- authenticated.
do $$
begin
  perform pg_terminate_backend(a.pid) from pg_stat_activity a where a.usename = 'ce_app' and a.pid <> pg_backend_pid();
exception when insufficient_privilege then
  raise notice 'No se pudieron cerrar las conexiones abiertas de ce_app (falta permiso): se cerrarán solas.';
end $$;

commit;

-- Verificación (solo lectura): todas las columnas deben salir en true.
select
  not exists (select 1 from pg_roles where rolname = 'ce_app' and rolcanlogin)                 as ce_app_no_inicia_sesion,
  not exists (select 1 from pg_auth_members m join pg_roles u on u.oid = m.member
               where u.rolname = 'ce_app')                                                     as ce_app_sin_pertenencias;
-- (La contraseña no se puede comprobar aquí: pg_roles siempre la muestra como ******** y pg_authid solo lo lee un
-- superusuario. Con NOLOGIN, una contraseña no sirve para entrar.)
