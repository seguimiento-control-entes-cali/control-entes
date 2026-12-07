-- =====================================================================
-- Lectura previa del script 47 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 47, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) funciones: cerrar_requerimiento y pm_reportar_avance deben salir con estado «antes del 47» (si sale «dejada por
--       el 47», el script ya se ejecutó; si sale «DESCONOCIDA», NO ejecutar: alguien la cambió y hay que revisar). Las dos
--       deben ser security definer con search_path=public. La huella es la misma que usa el script: md5 del código sin CR
--       ni espacios o tabuladores al final de cada línea. huella_sin_cr es informativa (la que usaban el 39 y el 40).
--       dueno_bypassrls debe salir true: el dueño de las funciones lee storage.objects sin pasar por la RLS; y
--       dueno_lee_objects también true: tiene permiso SELECT sobre storage.objects (sin él, todo cierre o avance con PDF
--       fallaría con «permission denied»; agregado por la validación del 47).
--   (3) storage_objects_owner: la columna owner de storage.objects debe existir y ser uuid (1 fila).
--   (4) depósito soportes (informativo): cuántos objetos hay, cuántos sin owner, cuántos registros tienen PDF y cuántos de
--       esos PDF no tienen objeto en el depósito. Si objetos_sin_owner es alto frente a objetos_soportes, Storage no está
--       anotando el dueño y el 47 rechazaría los PDF nuevos: NO ejecutar y revisar. (Si un PDF ya registrado lo subió otra
--       cuenta no se puede saber aquí: la tabla no guarda quién cerró.)
--   (5) rutas ya guardadas que NO cumplirían el formato nuevo o que se repiten (informativo: el 47 no toca datos; si hay
--       muchas, revisar antes si la app arma las rutas como se supone: frontend/src/dominio/requerimientos.ts:208-215 y
--       frontend/src/datos/supabase/index.ts:662).
--   (6) permisos de ejecución de las dos funciones (informativo; el 47 reaplica los mismos).
--   (7) unico_bucket_nombre debe salir true: storage.objects tiene un índice único sobre (bucket_id, name). El 47 se apoya
--       en él: si pudiera haber dos objetos con la misma ruta, una cuenta podría crear «su» copia de una ruta ajena y la
--       revisión de owner no serviría. La tabla simulada de las pruebas (PGlite) no lo tiene: POR VERIFICAR aquí.
--       (Agregado por la validación del 47.)
-- =====================================================================
select version() as version_postgres;

-- (2) funciones
with conocidas(nombre, antes_47, huella_47) as (
  values
    ('cerrar_requerimiento', '72cdc857b380ebc130aae2d32b59bf2f', '496adffa7773249c59097e68ce106af3'),
    ('pm_reportar_avance',   'e2deb0b76519667ad09f21eee788cc24', '1666d07794bfff07dc12c07e10e7c567'))
select c.nombre,
       (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = c.nombre) as cuantas,
       md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) as huella_actual,
       md5(replace(p.prosrc, E'\r', '')) as huella_sin_cr,
       case when p.oid is null then 'no existe'
            when md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = c.antes_47 then 'antes del 47'
            when md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = c.huella_47 then 'dejada por el 47'
            else 'DESCONOCIDA' end as estado,
       p.prosecdef as security_definer,
       p.proconfig as configuracion,
       (select r.rolbypassrls from pg_roles r where r.oid = p.proowner) as dueno_bypassrls,
       case when p.oid is null then null
            else has_table_privilege(p.proowner, 'storage.objects', 'select') end as dueno_lee_objects
  from conocidas c
  left join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = c.nombre
 order by c.nombre;

-- (3) columna owner de storage.objects
select column_name, data_type from information_schema.columns
 where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner';

-- (4) depósito soportes y registros con PDF
select
  (select count(*) from storage.objects where bucket_id = 'soportes')                          as objetos_soportes,
  (select count(*) from storage.objects where bucket_id = 'soportes' and owner is null)        as objetos_sin_owner,
  (select count(*) from public.requerimientos where soporte_path is not null)                  as requerimientos_con_pdf,
  (select count(*) from public.pm_avances where coalesce(soporte_path, '') <> '')              as avances_con_pdf,
  (select count(*) from public.requerimientos r where r.soporte_path is not null
      and not exists (select 1 from storage.objects o where o.bucket_id = 'soportes' and o.name = r.soporte_path))
                                                                                               as req_pdf_sin_objeto,
  (select count(*) from public.pm_avances v where coalesce(v.soporte_path, '') <> ''
      and not exists (select 1 from storage.objects o where o.bucket_id = 'soportes' and o.name = v.soporte_path))
                                                                                               as av_pdf_sin_objeto;

-- (5) rutas guardadas fuera del formato nuevo y rutas repetidas
select
  (select count(*) from public.requerimientos r where r.soporte_path is not null
      and r.soporte_path !~ ('^' || r.vigencia::text || '/[A-Za-z0-9._-]*_[0-9]+[.]pdf$'))      as req_fuera_de_formato,
  (select count(*) from public.pm_avances v where coalesce(v.soporte_path, '') <> ''
      and v.soporte_path !~ ('^pm/' || v.plan_id::text || '/' || v.accion_id::text || '_[0-9]+[.]pdf$'))
                                                                                               as av_fuera_de_formato,
  (select count(*) from (select soporte_path from public.requerimientos where soporte_path is not null
                         union all
                         select soporte_path from public.pm_avances where coalesce(soporte_path, '') <> '') t
     group by soporte_path having count(*) > 1 limit 1) is not null                            as hay_rutas_repetidas;

-- (6) permisos de ejecución
select p.proname, a.grantee::regrole as rol, a.privilege_type
  from pg_proc p, aclexplode(p.proacl) a
 where p.pronamespace = 'public'::regnamespace and p.proname in ('cerrar_requerimiento', 'pm_reportar_avance')
 order by 1, 2;

-- (7) índice único de storage.objects sobre (bucket_id, name)
select exists (
  select 1 from pg_index i
   where i.indrelid = 'storage.objects'::regclass and i.indisunique
     and (select array_agg(a.attname::text order by k.n)
            from unnest(i.indkey::int2[]) with ordinality k(attnum, n)
            join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum) = array['bucket_id', 'name']
) as unico_bucket_nombre;
