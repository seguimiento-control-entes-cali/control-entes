-- =====================================================================
-- Lectura previa del script 65 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 65, primero en
-- control-entes-prueba. Requiere el 60 (tabla pm_motivos).
--   estado: «antes del 65» (las cinco funciones son las del 60, 62 y 63) o «con el 65» (las cinco son las del 65 y está la
--   restricción de pm_motivos). «revertido (deshacer_65)»: funciones de antes con la restricción del 65 (la reversa la
--   conserva). «A MEDIAS» o «FALTA EL 60, 62 O 63»: NO ejecutar y avisar.
--   cierre, anotar, eliminar, corregir y reabrir: «del 60», «del 62», «del 63», «del 65», «no existe» o «DESCONOCIDA».
--   seguridad: por función, security definer (sd) o invoker (si), search_path, dueño y quién la ejecuta. IGUAL antes y
--   después. Esperado: cierre sd, solo postgres y service_role; anotar, corregir y reabrir sd; eliminar si; las cuatro con
--   authenticated, postgres y service_role; nunca anon ni PUBLIC.
--   motivos_sin_texto: motivos guardados que, sin los espacios en blanco del principio y del final, tienen menos de 10 o
--   más de 1000 caracteres (cierre de planes, pm_motivos, corrección y reapertura de requerimientos). Se espera 0. El 65
--   NO los cambia; si sale más de 0, anotarlo (la restricción nueva de pm_motivos queda «not valid»).
--   restriccion_motivos: false antes, true después. auditoria y eslabones_rotos: iguales antes y después.
-- =====================================================================
with f(clave, firma, origen, h_origen, h_65) as (
  values
    ('cierre', 'public.pm_planes_cierre_guard()', 'del 60', '623d213e05a0c3c247a8966d60330073', '1f191740296161b9c29e4478a8143220'),
    ('anotar', 'public.pm_motivo_anotar(text,text,text,text)', 'del 60', '9a997edb2784b5c6813459b2fd833cce', 'a58e2aecfe06a4d431e4164020445296'),
    ('eliminar', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'del 60', '8a7eea92fa2f157e1c65a28b39e59fcc', '43192cea56faa14c559628c93688ac05'),
    ('corregir', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'del 62', 'c62663e4f76f44162b0090194318dee4', '015767e5e14c0c352a622f25b5079042'),
    ('reabrir', 'public.reabrir_requerimiento(uuid,text)', 'del 63', '2f679fb3e54a98ba66d9e2848281938e', 'cd1761760d00fcd2a7f1dfda5ec8510a')
),
e as (
  select f.clave,
         case
           when to_regprocedure(f.firma) is null then 'no existe'
           when p.h = f.h_origen then f.origen
           when p.h = f.h_65 then 'del 65'
           else 'DESCONOCIDA'
         end as estado,
         (select case when x.prosecdef then 'sd' else 'si' end || ' ' || coalesce(x.proconfig::text, '{}') || ' '
                 || x.proowner::regrole::text || ' [' ||
                 (select string_agg(case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end, ', '
                                    order by case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end)
                    from aclexplode(coalesce(x.proacl, acldefault('f', x.proowner))) a
                   where a.privilege_type = 'EXECUTE') || ']'
            from pg_proc x where x.oid = to_regprocedure(f.firma)) as seguridad
    from f
    left join lateral (
      select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) as h
        from pg_proc where oid = to_regprocedure(f.firma)) p on true
),
r as (
  select exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
                   and conname = 'pm_motivos_motivo_con_texto') as restriccion
)
select
  case
    when (select count(*) from e where estado = 'no existe') > 0 then 'FALTA EL 60, 62 O 63'
    when (select count(*) from e where estado like 'del 6_' and estado <> 'del 65') = 5 and not r.restriccion then 'antes del 65'
    when (select count(*) from e where estado = 'del 65') = 5 and r.restriccion then 'con el 65'
    when (select count(*) from e where estado like 'del 6_' and estado <> 'del 65') = 5 and r.restriccion then 'revertido (deshacer_65)'
    else 'A MEDIAS'
  end                                                                                               as estado,
  (select estado from e where clave = 'cierre')                                                     as cierre,
  (select estado from e where clave = 'anotar')                                                     as anotar,
  (select estado from e where clave = 'eliminar')                                                   as eliminar,
  (select estado from e where clave = 'corregir')                                                   as corregir,
  (select estado from e where clave = 'reabrir')                                                    as reabrir,
  (select string_agg(clave || ': ' || coalesce(seguridad, '-'), ' | ' order by clave) from e)        as seguridad,
  (select count(*) from public.pm_planes x
    where to_jsonb(x) ->> 'cierre_motivo' is not null
      and length(regexp_replace(to_jsonb(x) ->> 'cierre_motivo',
            '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
          not between 10 and 1000)
  + (select count(*) from public.pm_motivos m
     where length(regexp_replace(m.motivo,
            '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
          not between 10 and 1000)
  + (select count(*) from public.requerimientos x, lateral (values (to_jsonb(x) ->> 'correccion_motivo'), (to_jsonb(x) ->> 'reapertura_motivo')) v(m)
      where v.m is not null
        and length(regexp_replace(v.m,
            '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
          not between 10 and 1000)                                                                    as motivos_sin_texto,
  r.restriccion                                                                                     as restriccion_motivos,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos
from r;
