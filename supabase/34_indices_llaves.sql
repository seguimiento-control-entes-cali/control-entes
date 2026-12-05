-- =====================================================================
-- 34 · Índices en las columnas con llave foránea (P22; hoja de ruta del 1-dic-2026, Fase 1, bloque B, paso 5)
--
-- PostgreSQL no crea solo el índice de una llave foránea. Sin él, borrar o cambiar la fila del catálogo obliga a
-- recorrer toda la tabla que la usa, y las uniones por esa columna se vuelven lentas al crecer los datos.
-- Este script crea el índice de cada una de estas columnas, SOLO si todavía no existe un índice completo (sin
-- condición «where») que empiece por esa columna (así no deja índices repetidos si ya se creó alguno a mano):
--   · las 5 columnas nuevas del script 32 (historico_requerimientos.dependencia_id y .ente_id,
--     directorio.dependencia_id, notificaciones.dependencia_id, informes.dependencia_id);
--   · las llaves que la lectura de los scripts 01 a 31 deja sin índice (comprobado con
--     supabase/consultas/medir_p22_indices.sql sobre una instalación completa): requerimientos.ente_id,
--     alertas_log.requerimiento_id, profiles.dependencia_id, pm_planes.ente_id, pm_planes.plan_origen_id,
--     pm_avances.plan_id, pm_avances.dependencia_id, pm_avisos.dependencia_id, pm_traslados.plan_id,
--     pm_informes_avance.documento_id, archivo_documentos.requerimiento_id, pm_acciones.hallazgo_id, y
--     pm_prorrogas.plan_id y .accion_id (hoy solo tienen índices parciales, que no sirven para toda la llave).
-- TABLA OPCIONAL: pm_avisos la crea el script 24 (avisos diarios de planes), que en producción NO está instalado a
-- propósito (medido el 4-dic-2026: to_regclass('public.pm_avisos') es null). Por eso este script SALTA toda tabla de
-- la lista que no exista (hoy solo puede faltar pm_avisos): no da error y no crea nada para ella. Si el 24 se instala
-- después, basta con volver a ejecutar este script y crea el índice de pm_avisos.dependencia_id.
-- No cambia datos ni permisos. Se puede ejecutar más de una vez.
-- En producción conviene ejecutar antes supabase/consultas/medir_p22_indices.sql: si allí ya hay una llave
-- «cubierta», este script no crea nada para ella.
-- Requiere: scripts 01 a 33.
-- =====================================================================

do $$
declare
  r record;
  v_tabla regclass;
begin
  for r in
    select * from (values
      ('historico_requerimientos', 'dependencia_id'),
      ('historico_requerimientos', 'ente_id'),
      ('directorio',               'dependencia_id'),
      ('notificaciones',           'dependencia_id'),
      ('informes',                 'dependencia_id'),
      ('requerimientos',           'ente_id'),
      ('alertas_log',              'requerimiento_id'),
      ('profiles',                 'dependencia_id'),
      ('pm_planes',                'ente_id'),
      ('pm_planes',                'plan_origen_id'),
      ('pm_acciones',              'hallazgo_id'),
      ('pm_avances',               'plan_id'),
      ('pm_avances',               'dependencia_id'),
      ('pm_avisos',                'dependencia_id'),
      ('pm_traslados',             'plan_id'),
      ('pm_informes_avance',       'documento_id'),
      ('archivo_documentos',       'requerimiento_id'),
      ('pm_prorrogas',             'plan_id'),
      ('pm_prorrogas',             'accion_id')
    ) as v (tabla, columna)
  loop
    -- Tabla opcional que no existe en esta base (pm_avisos sin el script 24): se omite.
    v_tabla := to_regclass(format('public.%I', r.tabla));
    if v_tabla is null then
      continue;
    end if;
    if not exists (
      select 1
        from pg_index i
        join pg_attribute a on a.attrelid = i.indrelid
                           and a.attnum = (string_to_array(i.indkey::text, ' ')::int2[])[1]
       where i.indrelid = v_tabla
         and i.indisvalid and i.indpred is null and i.indexprs is null
         and a.attname = r.columna
    ) then
      execute format('create index if not exists %I on public.%I (%I)',
                     'idx_' || r.tabla || '_' || r.columna, r.tabla, r.columna);
    end if;
  end loop;
end $$;

-- Verificación: debe salir true (ninguna llave foránea del esquema public queda sin un índice completo que la cubra).
select
  not exists (
    select 1
      from pg_constraint c
     where c.contype = 'f' and c.connamespace = 'public'::regnamespace
       and not exists (
         select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indisvalid and i.indpred is null and i.indexprs is null
            and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] @> c.conkey
            and c.conkey @> (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)])
  )                                                                       as ninguna_llave_sin_indice;
