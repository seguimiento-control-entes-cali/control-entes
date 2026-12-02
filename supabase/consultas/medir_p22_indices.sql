-- =====================================================================
-- Medir P22 · Llaves foráneas sin índice que las cubra (hoja de ruta, Fase 1, bloque A2)
-- SOLO LECTURA: es un único «select»; no cambia nada y no lee datos de las tablas (solo el catálogo del esquema).
-- Se puede ejecutar en producción (SQL Editor de Supabase) las veces que haga falta.
--
-- PostgreSQL no crea solo el índice de una llave foránea. Sin él, borrar o cambiar la fila de la tabla
-- referenciada obliga a recorrer toda la tabla que la referencia, y las uniones (join) por esa columna son lentas
-- cuando la tabla crece. Esta consulta lista cada llave foránea del esquema public y dice si tiene un índice que la
-- cubra: un índice completo (sin condición «where») cuyas primeras columnas son las de la llave.
--   estado = 'SIN ÍNDICE'          → no hay ningún índice que la cubra: candidata para el script 34.
--   estado = 'solo índice parcial' → solo hay un índice con condición (where), que no sirve para todas las
--                                    búsquedas de la llave (por ejemplo pm_prorrogas): también candidata.
--   estado = 'cubierta'            → ya tiene índice (se muestra cuál).
-- Primero salen las que no tienen índice. Pegar el resultado en docs/PLAN_EJECUCION_HOJA_DE_RUTA.md (tarea A4).
-- =====================================================================
with llaves as (
  select c.oid as llave_oid,
         c.conrelid,
         c.conname,
         c.conkey,
         c.conrelid::regclass::text as tabla,
         (select string_agg(a.attname, ', ' order by k.ord)
            from unnest(c.conkey) with ordinality as k(attnum, ord)
            join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum) as columnas,
         c.confrelid::regclass::text as apunta_a
    from pg_constraint c
   where c.contype = 'f' and c.connamespace = 'public'::regnamespace
), indices as (
  -- columnas de cada índice válido, en orden, como lista de números (1..n)
  select i.indrelid, i.indexrelid, i.indpred is not null as parcial,
         string_to_array(i.indkey::text, ' ')::int2[] as columnas_indice
    from pg_index i
   where i.indisvalid and i.indexprs is null
), cobertura as (
  -- para cada llave: índices cuyas primeras columnas son exactamente las de la llave
  select l.*,
         (select count(*) from indices x
           where x.indrelid = l.conrelid and not x.parcial
             and x.columnas_indice[1:cardinality(l.conkey)] @> l.conkey
             and l.conkey @> x.columnas_indice[1:cardinality(l.conkey)]) as n_completos,
         (select count(*) from indices x
           where x.indrelid = l.conrelid and x.parcial
             and x.columnas_indice[1:cardinality(l.conkey)] @> l.conkey
             and l.conkey @> x.columnas_indice[1:cardinality(l.conkey)]) as n_parciales,
         (select string_agg(x.indexrelid::regclass::text, ', ' order by x.indexrelid::regclass::text)
            from indices x
           where x.indrelid = l.conrelid
             and x.columnas_indice[1:cardinality(l.conkey)] @> l.conkey
             and l.conkey @> x.columnas_indice[1:cardinality(l.conkey)]) as indice
    from llaves l
)
select tabla,
       columnas,
       apunta_a,
       conname as llave,
       case when n_completos > 0 then 'cubierta'
            when n_parciales > 0 then 'solo índice parcial'
            else 'SIN ÍNDICE' end as estado,
       indice
  from cobertura
 order by (case when n_completos > 0 then 2 when n_parciales > 0 then 1 else 0 end), tabla, columnas;
