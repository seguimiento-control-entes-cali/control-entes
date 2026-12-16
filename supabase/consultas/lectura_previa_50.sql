-- =====================================================================
-- Lectura previa del script 50 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 50, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado (docs/backend/SCRIPT_50.md §4).
-- Qué mirar:
--   (1) version_postgres: dato informativo. El 43, el 49, el 51, el 52 y el 53 no cambian nada de lo que se mira en (2), (3) y
--       (4): sus disparadores están en pm_planes, config y descargas. Con ellos o sin ellos el estado es «antes del 50».
--   (2) funciones que el 50 reemplaza o en las que se apoya: pm_importar debe salir «del 39» (o «del 50» si ya se aplicó)
--       y security definer con search_path=public; pm_hallazgos_rol_guard y pm_acciones_rol_guard, «del 40». Si alguna sale
--       «DESCONOCIDA», NO ejecutar: el 50 se detendría.
--   (3) funciones nuevas del 50: antes, «no existe»; después, «del 50».
--   (4) disparadores BEFORE de pm_hallazgos, pm_acciones y archivo_documentos, en el orden en que corren (por nombre): los
--       del 50 (…_z50_integridad) deben quedar los últimos. Si aparece otro BEFORE que no esté en los scripts, revisar.
--   (5) storage.objects.owner: debe existir (tipo uuid en Supabase); el 50 lo usa como el 47.
--   (6) datos (informativo; el 50 no cambia datos y sus reglas valen hacia adelante): hallazgos sin dependencia (A-1: los
--       asigna Control Interno en borrador o devuelto), hallazgos enviados o validados, acciones con observación pendiente,
--       verificaciones del DACI con fecha futura, y documentos registrados por cuentas de dependencia que con el 50 no
--       entrarían (ruta fuera de la carpeta del plan, sin objeto propio o requerimiento de otra dependencia).
--   (7) estado general: «antes del 50», «con el 50» o «DESCONOCIDA» (última consulta).
-- =====================================================================
select version() as version_postgres;

-- (2) y (3) funciones
select p.proname as funcion,
       case
         when p.proname = 'pm_importar' and (md5(replace(p.prosrc, E'\r', '')) = '674747ef175345c06f160954e727a949'
              or md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '6a296d9f6f714701fa5ac54e7c28db6a') then 'del 39'
         when p.proname = 'pm_importar'
              and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '2b48ce1412c24b79263bf48dff093d7c' then 'del 50'
         when p.proname = 'pm_hallazgos_rol_guard' and (md5(replace(p.prosrc, E'\r', '')) = '680257d178e2a23968a80b6e58420c7c'
              or md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '4b1713f5a01eecdc9570bd061eaca1ed') then 'del 40'
         when p.proname = 'pm_acciones_rol_guard' and (md5(replace(p.prosrc, E'\r', '')) = 'f82e28da6fbe0ed8ca1e31678027ef0f'
              or md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '0ee0889fa8d0fe42ea7754a0ab7a38a9') then 'del 40'
         when md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
              in ('d397f40f53ed4bfecef474a8442f9644', 'a9b876d8a8a7f013f73870b71d1e1bbe', '834d531702a458ea7ffee7314025ab5d') then 'del 50'
         else 'DESCONOCIDA'
       end as estado,
       p.prosecdef as security_definer, p.proconfig as configuracion
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('pm_importar', 'pm_hallazgos_rol_guard', 'pm_acciones_rol_guard',
                     'pm_hallazgos_integridad_guard', 'pm_acciones_integridad_guard', 'archivo_doc_integridad_guard')
 order by 1;

-- (4) disparadores BEFORE, en orden de ejecución
select c.relname as tabla, t.tgname as disparador, t.tgenabled::text as estado, pg_get_triggerdef(t.oid) as definicion
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where c.oid in ('public.pm_hallazgos'::regclass, 'public.pm_acciones'::regclass, 'public.archivo_documentos'::regclass)
   and not t.tgisinternal and (t.tgtype & 2) = 2
 order by 1, 2;

-- (5) columna owner de storage.objects
select column_name, data_type
  from information_schema.columns
 where table_schema = 'storage' and table_name = 'objects' and column_name in ('owner', 'owner_id')
 order by 1;

-- (6) datos (informativo)
select
  (select count(*) from public.pm_hallazgos where dependencia_id is null)                                as hallazgos_sin_dependencia,
  (select count(*) from public.pm_hallazgos where formulacion_estado in ('enviado', 'validado'))         as hallazgos_enviados_o_validados,
  (select count(*) from public.pm_acciones where obs_ci_estado = 'pendiente')                            as observaciones_pendientes,
  (select count(*) from public.pm_acciones where daci_fecha > public.hoy_colombia())                     as daci_con_fecha_futura,
  (select count(*) from public.archivo_documentos d join public.profiles pr on pr.id = d.subido_por
    where pr.rol in ('secretario', 'enlace')
      and (d.plan_id is null or left(d.path, 37) is distinct from d.plan_id::text || '/'
           or not exists (select 1 from storage.objects o where o.bucket_id = 'archivo' and o.name = d.path and o.owner = d.subido_por)
           or (d.requerimiento_id is not null and not exists (select 1 from public.requerimientos r
                                                               where r.id = d.requerimiento_id and r.dependencia_id = pr.dependencia_id)))) as documentos_de_dependencia_fuera_de_regla;

-- (7) estado general
select case
         when (select md5(replace(prosrc, E'\r', '')) = '674747ef175345c06f160954e727a949'
                   or md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '6a296d9f6f714701fa5ac54e7c28db6a'
                 from pg_proc where oid = to_regprocedure('public.pm_importar(jsonb)'))
              and not exists (select 1 from pg_trigger
                               where tgname in ('trg_pm_hallazgos_z50_integridad', 'trg_pm_acciones_z50_integridad',
                                                'trg_archivo_doc_z50_integridad') and tgenabled <> 'D')
           then 'antes del 50'
         when (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '2b48ce1412c24b79263bf48dff093d7c'
                 from pg_proc where oid = to_regprocedure('public.pm_importar(jsonb)'))
              and (select count(*) from pg_trigger
                    where tgname in ('trg_pm_hallazgos_z50_integridad', 'trg_pm_acciones_z50_integridad',
                                     'trg_archivo_doc_z50_integridad') and tgenabled in ('O', 'A')) = 3
           then 'con el 50'
         else 'DESCONOCIDA'
       end as estado;
