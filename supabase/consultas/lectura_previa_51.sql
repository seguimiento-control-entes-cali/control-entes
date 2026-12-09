-- =====================================================================
-- Lectura previa del script 51 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 51, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado. Se puede repetir después del 51.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) el 43 aplicado: guarda_43 = «dejada por el 43» y su disparador activo (O). Si no, NO ejecutar el 51 (primero el 43).
--   (3) funciones del 51: antes, las dos «no existe»; después, «dejada por el 51». Si sale «DESCONOCIDA», NO ejecutar.
--   (4) disparadores BEFORE de pm_planes: antes del 51, trg_pm_planes_rol_guard, trg_pm_planes_suscribir_guard,
--       trg_pm_planes_touch, trg_pm_suscripcion_registro (y la de calificación si está); el 51 agrega
--       trg_pm_suscripcion_registro_firmas. Todos activos (O).
--   (5) columna plan_firmado_doc_id: antes 0 filas; después, uuid y nula.
--   (6) columnas que usa el 51 en archivo_documentos y storage.objects.owner: deben salir las 5.
--   (7) dueño de las funciones y si salta la RLS (bypassrls): las dos funciones del 51 son security definer y leen
--       storage.objects; en producción postgres tenía bypassrls (lectura del 47, 7-dic-2026).
--   (8) planes por formato y estado, y cuántos PM_01 en formulación tienen hoy todos los hallazgos validados (los que la
--       3.0 mostrará «En firmas (dependencia)»; informativo: el 51 no cambia datos).
--   (9) documentos del depósito «archivo» con ruta de plan firmado (antes del 51: 0).
-- =====================================================================
select version() as version_postgres;

-- (2) el 43
select coalesce((select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                          when '5fb8d024ab3cd656dbecd9e22473ad78' then 'dejada por el 43'
                          else 'DESCONOCIDA' end
                   from pg_proc p where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()')),
                'no existe') as guarda_43,
       (select tgenabled from pg_trigger where tgrelid = 'public.pm_planes'::regclass
          and tgname = 'trg_pm_suscripcion_registro') as disparador_43;

-- (3) funciones del 51
select f.nombre,
       coalesce((select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                          when f.huella then 'dejada por el 51' else 'DESCONOCIDA' end
                   from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = f.nombre),
                'no existe') as estado
  from (values ('pm_planes_firmas_guard', 'd846eea8cd62e55c02ccd1d723833a1b'),
               ('pm_cargar_plan_firmado', '75100d2bedd0d5f8c3023729b3e80813')) as f(nombre, huella)
 order by f.nombre;

-- (4) disparadores BEFORE de pm_planes
select tgname, tgenabled, tgfoid::regprocedure as funcion
  from pg_trigger
 where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and (tgtype & 2) = 2
 order by tgname;

-- (5) columna nueva
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'pm_planes' and column_name = 'plan_firmado_doc_id';

-- (6) columnas que usa el 51
select table_schema, table_name, column_name, data_type
  from information_schema.columns
 where (table_schema = 'public' and table_name = 'archivo_documentos'
        and column_name in ('path', 'plan_id', 'subido_por', 'eliminado_at'))
    or (table_schema = 'storage' and table_name = 'objects' and column_name = 'owner')
 order by table_schema, table_name, column_name;

-- (7) dueño de las funciones de planes y si salta la RLS
select r.rolname as dueno, r.rolbypassrls as dueno_bypassrls
  from pg_proc p join pg_roles r on r.oid = p.proowner
 where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()');

-- (8) planes por formato y estado; PM_01 en formulación con todo validado (informativo)
select formato, estado, count(*) as planes from public.pm_planes group by formato, estado order by formato, estado;
select count(*) as pm01_en_firmas
  from public.pm_planes p
 where p.formato = 'PM_01_CGSC' and p.estado = 'formulacion'
   and exists (select 1 from public.pm_hallazgos h where h.plan_id = p.id)
   and not exists (select 1 from public.pm_hallazgos h where h.plan_id = p.id and h.formulacion_estado <> 'validado');

-- (9) documentos con ruta de plan firmado
select count(*) as documentos_plan_firmado
  from public.archivo_documentos where path ~ '^[0-9a-f-]{36}/plan_firmado_[0-9]+[.]pdf$';
