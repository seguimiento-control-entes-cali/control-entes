-- =====================================================================
-- Lectura previa del script 44 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 44, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) funciones: pm_resolver_prorroga y escalar_requerimiento deben salir con estado «antes del 44» (si sale «dejada
--       por el 44», el script ya se ejecutó; si sale «DESCONOCIDA», NO ejecutar: alguien la cambió y hay que revisar).
--       Las dos deben ser security definer con search_path=public. La huella es la misma que usa el script: md5 del código
--       sin CR ni espacios o tabuladores al final de cada línea. huella_sin_cr es informativa (la que usaban 39 y 40).
--   (3) politicas: pm_pror_read y pm_pror_write deben existir (2 filas; el 44 no las cambia).
--   (4) disparadores de pm_prorrogas: antes del 44 solo trg_audit_pm_pror; trg_pm_prorrogas_guard NO debe existir.
--   (5) prorrogas: cuántas hay por estado (informativo; el 44 no cambia datos).
--   (6) permisos de escalar_requerimiento (informativo; el 44 no los cambia).
-- =====================================================================
select version() as version_postgres;

-- (2) funciones
with conocidas(nombre, antes_44, huella_44) as (
  values
    ('pm_resolver_prorroga',  '349141bb3f6fc1bd78ab68e912759718', '759f2fa6e8bb3de2517718d395fc1fe7'),
    ('escalar_requerimiento', 'd7596d3d4008f1675516bcf9aa469d43', '1e1803c975037f1bf10d363ba5c093f7'),
    ('pm_prorrogas_guard',    null,                               'ca9f929307f23b6c407341ff26c3facc'))
select c.nombre,
       (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = c.nombre) as cuantas,
       md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) as huella_actual,
       md5(replace(p.prosrc, E'\r', '')) as huella_sin_cr,
       case when p.oid is null then 'no existe'
            when md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = c.antes_44 then 'antes del 44'
            when md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = c.huella_44 then 'dejada por el 44'
            else 'DESCONOCIDA' end as estado,
       p.prosecdef as security_definer,
       p.proconfig as configuracion
  from conocidas c
  left join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = c.nombre
 order by c.nombre;

-- (3) políticas de pm_prorrogas
select policyname, cmd, roles, qual, with_check
  from pg_policies where schemaname = 'public' and tablename = 'pm_prorrogas' order by policyname;

-- (4) disparadores de pm_prorrogas
select t.tgname, t.tgenabled, t.tgfoid::regprocedure as funcion
  from pg_trigger t where t.tgrelid = 'public.pm_prorrogas'::regclass and not t.tgisinternal order by t.tgname;

-- (5) prórrogas por estado
select estado, count(*) as cuantas from public.pm_prorrogas group by estado order by estado;

-- (6) permisos de escalar_requerimiento
select a.grantee::regrole as rol, a.privilege_type
  from pg_proc p, aclexplode(p.proacl) a
 where p.oid = 'public.escalar_requerimiento(uuid, text)'::regprocedure
 order by 1;
