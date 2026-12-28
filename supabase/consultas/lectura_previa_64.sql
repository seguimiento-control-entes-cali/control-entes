-- =====================================================================
-- Lectura previa del script 64 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 64, primero en
-- control-entes-prueba.
--   estado_funcion: «antes del 64» (o «con el 64» si ya se ejecutó). Cualquier otro texto: NO ejecutar y avisar.
--   seguridad_definidor true, configuracion «{search_path=public}», devuelve «integer», dueno «postgres»: iguales antes y
--   después.
--   permisos: quién puede ejecutarla (aclexplode). IGUAL antes y después. Esperado: authenticated, postgres y, en
--   Supabase, service_role; nunca anon ni PUBLIC.
--   repetidos_hoy: requerimientos sembrados del histórico (hist_key con valor) cuyo ORFEO de entrada o radicado del ente (las
--   partes 2 y 3 de hist_key: vigencia|orfeo_entrada|radicacion_ente|organismo, 12:9), comparado como la app (sin
--   espacios y en mayúsculas), ya está registrado a mano en la app. El 64 NO los borra: solo evita que aparezcan nuevos.
--   Si sale más de 0, anotarlo; qué hacer con ellos se decide aparte.
--   requerimientos, registrados_en_app, auditoria y eslabones_rotos: iguales antes y después (el 64 no cambia datos).
-- =====================================================================
select
  (select case md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
            when '85880bb460d82f457cbc38125d83c01f' then 'antes del 64'
            when 'a404dc676a725af4d6880e8a18af9a90' then 'con el 64'
            else 'DESCONOCIDA' end
     from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()'))                    as estado_funcion,
  (select prosecdef from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()'))     as seguridad_definidor,
  (select proconfig::text from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()')) as configuracion,
  (select prorettype::regtype::text from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()')) as devuelve,
  (select proowner::regrole::text from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()')) as dueno,
  (select string_agg(case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end, ', '
                     order by case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end)
     from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    where p.oid = to_regprocedure('public.sembrar_desde_historico()') and a.privilege_type = 'EXECUTE')  as permisos,
  (select count(*) from public.requerimientos s
    where s.hist_key is not null
      and exists (select 1 from public.requerimientos m
                   where m.hist_key is null
                     and upper(regexp_replace(m.radicado, '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g'))
                         in (upper(regexp_replace(split_part(s.hist_key, '|', 2), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')),
                             upper(regexp_replace(split_part(s.hist_key, '|', 3), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')))))
                                                                                                    as repetidos_hoy,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.requerimientos where hist_key is null)                               as registrados_en_app,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos;
