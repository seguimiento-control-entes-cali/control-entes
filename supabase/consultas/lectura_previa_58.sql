-- =====================================================================
-- Lectura previa del script 58 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 58, primero en control-entes-prueba.
--   estado_funcion: «antes del 58» (o «con el 58» si ya se ejecutó). Cualquier otro texto: NO ejecutar y avisar.
--   seguridad_definidor true, configuracion «{search_path=public}», devuelve «jsonb», dueno «postgres»: iguales antes y después.
--   permisos: la lista de quién puede ejecutarla (aclexplode). Debe ser IGUAL antes y después (el 58 no la cambia).
--     Esperado: authenticated, postgres y, en Supabase, service_role; nunca anon ni PUBLIC.
--   cargas_en_curso: sesiones que tienen AHORA el candado (7270, 1). Debe ser 0 al ejecutar el 58 (si no, esperar).
--   ultima_carga: fecha de la última carga registrada (historico_cargas), solo para saber si se usa.
-- =====================================================================
select
  (select case md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
            when 'dea00bd67df25a653fbbae23e170b2a0' then 'antes del 58'
            when '477f05308727d9840664e2cd1d8ee40e' then 'con el 58'
            else 'DESCONOCIDA' end
     from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)'))                      as estado_funcion,
  (select prosecdef from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)'))     as seguridad_definidor,
  (select proconfig::text from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)')) as configuracion,
  (select prorettype::regtype::text from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)')) as devuelve,
  (select proowner::regrole::text from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)')) as dueno,
  (select string_agg(case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end, ', '
                     order by case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end)
     from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = to_regprocedure('public.cargar_historico(jsonb)') and a.privilege_type = 'EXECUTE')  as permisos,
  (select count(*) from pg_locks where locktype = 'advisory' and classid = 7270 and objid = 1 and objsubid = 2) as cargas_en_curso,
  (select max(created_at) from public.historico_cargas)                                              as ultima_carga;
