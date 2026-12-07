-- =====================================================================
-- Lectura previa del script 46 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 46, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) politicas de storage.objects: TODAS, con su condición. soportes_read debe salir con estado «antes del 46» (si sale
--       «dejada por el 46», el script ya se ejecutó; si sale «DESCONOCIDA», NO ejecutar: alguien la cambió). Revisar que
--       ninguna OTRA política de lectura (SELECT o ALL) deje ver el depósito «soportes» (columna limita_a_su_deposito en
--       true para todas las de lectura): si alguna sale false, el 46 no basta y hay que revisarla antes.
--   (3) columnas que usa la condición nueva: requerimientos.soporte_path, pm_avances.soporte_path y storage.objects.owner
--       (uuid) deben existir (3 filas).
--   (4) objetos del depósito «soportes»: cuántos hay, cuántos son de un requerimiento, de un avance o de ninguno (huérfanos,
--       que después del 46 solo ve el Super administrador o quien los subió) y cuántos no tienen owner. Informativo.
--   (5) índices: idx_req_soporte_path e idx_pm_av_soporte_path NO deben existir antes del 46 (los crea él).
--   (6) permisos de authenticated sobre storage.objects, requerimientos y pm_avances (deben salir en true: la condición
--       nueva lee las dos tablas con los permisos de quien pide el archivo).
-- =====================================================================
select version() as version_postgres;

-- (2) políticas de storage.objects
select policyname, cmd, roles::text as roles, permissive,
       qual, with_check,
       case when policyname <> 'soportes_read' then null
            when regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g')
                 = $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL))$q$ then 'antes del 46'
            when regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g')
                 = $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$
                 then 'dejada por el 46'
            else 'DESCONOCIDA' end as estado,
       case when cmd not in ('SELECT', 'ALL') or policyname = 'soportes_read' then null
            else qual is not null and qual not like '%''soportes''%'
                 and regexp_replace(qual, '\s+', '', 'g') ~ '^\(\(bucket_id=''[a-z_]+''::text\)AND' end as limita_a_su_deposito
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects'
 order by policyname;

-- (3) columnas
select table_schema, table_name, column_name, data_type
  from information_schema.columns
 where (table_schema, table_name, column_name) in (('public', 'requerimientos', 'soporte_path'),
                                                   ('public', 'pm_avances', 'soporte_path'),
                                                   ('storage', 'objects', 'owner'))
 order by 1, 2, 3;

-- (4) objetos del depósito soportes
select count(*)                                                                                  as objetos,
       count(*) filter (where exists (select 1 from public.requerimientos r where r.soporte_path = o.name)) as de_requerimiento,
       count(*) filter (where exists (select 1 from public.pm_avances v where v.soporte_path = o.name))     as de_avance,
       count(*) filter (where not exists (select 1 from public.requerimientos r where r.soporte_path = o.name)
                          and not exists (select 1 from public.pm_avances v where v.soporte_path = o.name)) as sin_registro,
       count(*) filter (where o.owner is null)                                                    as sin_owner
  from storage.objects o
 where o.bucket_id = 'soportes';

-- (5) índices
select to_regclass('public.idx_req_soporte_path') is null   as falta_idx_req,
       to_regclass('public.idx_pm_av_soporte_path') is null as falta_idx_pm_av;

-- (6) permisos de authenticated
select has_table_privilege('authenticated', 'storage.objects', 'select')       as lee_objects,
       has_table_privilege('authenticated', 'public.requerimientos', 'select') as lee_requerimientos,
       has_table_privilege('authenticated', 'public.pm_avances', 'select')     as lee_avances;
