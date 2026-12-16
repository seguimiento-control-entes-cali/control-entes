-- =====================================================================
-- Lectura previa del script 55 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 55, primero en control-entes-prueba.
-- Qué mirar:
--   (1) guarda: «la del 50» antes, «la del 55» después. Si dice DESCONOCIDA, o el disparador no está en O o A, el 55 se detiene.
--       sin_dependencia_validados: cuántos hallazgos se podrán completar (el 55 no los toca).
--   (2) permisos de las funciones que ya existen: la huella debe ser la MISMA antes y después.
--   (3) permisos por defecto de funciones. Antes: postgres en public con anon, authenticated y service_role, y ninguna fila general
--       (sin ella PostgreSQL se lo da a PUBLIC). Después: una fila general {postgres=X/postgres} y, en public, sin anon ni
--       authenticated. Las de supabase_admin no cambian.
--   (4) funciones de postgres fuera de public: las que ya hay no cambian; las que postgres cree después ahí tampoco nacerán
--       ejecutables por todos.
-- =====================================================================
select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
         when 'd397f40f53ed4bfecef474a8442f9644' then 'la del 50'
         when '56818cdc2b4c4bd7d88101ba29a95d3a' then 'la del 55'
         else 'DESCONOCIDA' end as guarda,
       p.prosecdef as security_definer, p.proconfig::text as configuracion,
       (select t.tgenabled::text from pg_trigger t
         where t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad' and t.tgfoid = p.oid) as disparador,
       (select count(*) from public.pm_hallazgos h where h.dependencia_id is null and h.formulacion_estado = 'validado') as sin_dependencia_validados,
       current_user as sesion, current_setting('server_version') as version
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname = 'pm_hallazgos_integridad_guard';

-- (2)
select count(*) as funciones, md5(string_agg(p.oid::regprocedure::text || coalesce(p.proacl::text, '-'), ',' order by p.oid::regprocedure::text)) as huella_permisos,
       count(*) filter (where has_function_privilege('anon', p.oid, 'execute')) as ejecuta_anon,
       count(*) filter (where has_function_privilege('authenticated', p.oid, 'execute')) as ejecutan_las_cuentas
  from pg_proc p where p.pronamespace = 'public'::regnamespace;

-- (3)
select d.defaclrole::regrole::text as lo_que_cree, coalesce(n.nspname, '(todos los esquemas)') as en, d.defaclacl::text as permisos
  from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
 where d.defaclobjtype = 'f'
 order by 1, 2;

-- (4)
select n.nspname as esquema, count(*) as funciones_de_postgres
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where p.proowner = 'postgres'::regrole and n.nspname not in ('public', 'pg_catalog', 'information_schema')
 group by 1 order by 1;
