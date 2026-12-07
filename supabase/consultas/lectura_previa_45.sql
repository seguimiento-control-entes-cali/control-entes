-- =====================================================================
-- Lectura previa del script 45 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 45, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) handle_new_user: estado «antes del 45» (si sale «dejada por el 45», el script ya se ejecutó; si sale
--       «DESCONOCIDA», NO ejecutar: alguien la cambió y hay que revisar). Debe ser security definer con
--       search_path=public y el disparador on_auth_user_created de auth.users debe existir (disparador = true).
--       La huella es la misma que usa el script: md5 del código sin CR ni espacios o tabuladores al final de cada línea.
--   (3) funciones security definer de public que anon puede ejecutar: antes del 45 deben salir EXACTAMENTE las 11 del
--       hallazgo (archivo_doc_guard, audit_trigger, current_dep, current_dep_name, current_rol, directorio_validar,
--       escalar_requerimiento, firmar_decision, handle_new_user, org_oficial, verificar_cadena_auditoria). Si sale otra,
--       el 45 se detendrá: revisarla antes. Después del 45: ninguna fila.
--   (4) permisos actuales de esas 11 funciones (informativo; sirve para comparar con lo que deja deshacer_45.sql).
--   (5) perfiles por estado (informativo; el 45 no cambia datos).
--   (6) cuentas ACTIVAS que no pasaron por Gestión de cuentas (sin evento en cuentas_eventos con su correo) y que
--       Auth no marca como invitadas: posibles registros por cuenta propia (S-2). El correo sale abreviado. Cada fila se
--       revisa a mano con Erika (el 45 NO las desactiva: desactivar o borrar cuentas requiere su «sí»).
--   (7) anon sigue pudiendo ejecutar hoy_colombia (scripts/mantener-activo.mjs): debe salir true antes y después.
-- =====================================================================
select version() as version_postgres;

-- (2) handle_new_user
select md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) as huella_actual,
       case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
         when 'e86488a96395e0db53f89f3f47733f44' then 'antes del 45'
         when '6531d85c2fb2d540a43b7b836cddc0a3' then 'dejada por el 45'
         else 'DESCONOCIDA' end as estado,
       p.prosecdef as security_definer,
       p.proconfig as configuracion,
       exists (select 1 from pg_trigger t
                where t.tgrelid = to_regclass('auth.users') and t.tgname = 'on_auth_user_created'
                  and t.tgfoid = p.oid and t.tgenabled <> 'D') as disparador
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname = 'handle_new_user';

-- (3) funciones security definer de public ejecutables por anon
select p.oid::regprocedure::text as funcion,
       (p.prorettype = 'trigger'::regtype) as es_disparador
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
   and has_function_privilege('anon', p.oid, 'execute')
 order by 1;

-- (4) permisos de las 11 funciones
select p.oid::regprocedure::text as funcion,
       case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as rol,
       a.privilege_type
  from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('archivo_doc_guard', 'audit_trigger', 'current_dep', 'current_dep_name', 'current_rol',
                     'directorio_validar', 'escalar_requerimiento', 'firmar_decision', 'handle_new_user', 'org_oficial',
                     'verificar_cadena_auditoria')
 order by 1, 2;

-- (5) perfiles por estado
select activo, rol, count(*) as cuantas from public.profiles group by activo, rol order by activo, rol;

-- (6) cuentas activas sin rastro en Gestión de cuentas ni invitación de Auth
select left(pr.email, 3) || '…@' || split_part(pr.email, '@', 2) as correo_abreviado,
       pr.rol, pr.dependencia_id, pr.created_at,
       (to_jsonb(u) ->> 'invited_at') is not null as invitada_por_auth
  from public.profiles pr
  left join auth.users u on u.id = pr.id
 where pr.activo
   and not exists (select 1 from public.cuentas_eventos e
                    where lower(pr.email) in (lower(e.detalle ->> 'correo'), lower(e.detalle ->> 'a')))
 order by pr.created_at;

-- (7) mantener-activo
select has_function_privilege('anon', 'public.hoy_colombia()', 'execute') as anon_ejecuta_hoy_colombia;
