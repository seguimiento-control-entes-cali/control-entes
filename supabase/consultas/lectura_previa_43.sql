-- =====================================================================
-- Lectura previa del script 43 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 43, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) columnas de pm_planes que toca el 43: antes del 43 solo deben salir estado y fecha_suscripcion (date, no nula);
--       después, también las 4 nuevas.
--   (3) estado de la guarda: antes del 43 «no existe»; después, «dejada por el 43». Si sale «DESCONOCIDA», NO ejecutar.
--   (4) disparadores BEFORE de pm_planes: antes del 43, trg_pm_planes_rol_guard, trg_pm_planes_suscribir_guard (40) y
--       trg_pm_planes_touch, y la de calificación si está; el 43 agrega trg_pm_suscripcion_registro. Todos activos (O).
--   (5) la regla H1 del 40: pm_planes_suscribir_guard debe existir.
--   (6) política pm_planes_upd (39:107-109): solo admin y control_interno. El 43 no la toca.
--   (7) planes por estado y cuántos tienen ya nombre o cargo del firmante (informativo; el 43 no cambia datos).
-- =====================================================================
select version() as version_postgres;

-- (2) columnas
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'pm_planes'
   and column_name in ('estado', 'fecha_suscripcion', 'suscrito_nombre', 'suscrito_cargo',
                       'suscripcion_registrada_uid', 'suscripcion_registrada_at')
 order by column_name;

-- (3) guarda del 43
select coalesce((select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                          when '5fb8d024ab3cd656dbecd9e22473ad78' then 'dejada por el 43'
                          else 'DESCONOCIDA' end
                   from pg_proc p where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()')),
                'no existe') as guarda_43;

-- (4) disparadores BEFORE de pm_planes
select tgname, tgenabled, tgfoid::regprocedure as funcion
  from pg_trigger
 where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and (tgtype & 2) = 2
 order by tgname;

-- (5) regla H1 del 40
select to_regprocedure('public.pm_planes_suscribir_guard()') is not null as h1_del_40_existe;

-- (6) política de actualización de planes
select policyname, cmd, qual, with_check
  from pg_policies
 where schemaname = 'public' and tablename = 'pm_planes' and policyname = 'pm_planes_upd';

-- (7) planes por estado (informativo). Si las columnas aún no existen, esta consulta solo cuenta por estado.
select estado, count(*) as planes from public.pm_planes group by estado order by estado;

-- (8) firmante por defecto en Configuración (decisión del 8-dic-2026). Antes del 43: 0 filas.
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'config'
   and column_name in ('firmante_planes_nombre', 'firmante_planes_cargo')
 order by column_name;
