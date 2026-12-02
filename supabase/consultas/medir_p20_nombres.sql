-- =====================================================================
-- Medir P20 · Nombres escritos como texto que no coinciden con los catálogos (hoja de ruta, Fase 1, bloque A1)
-- SOLO LECTURA: es un único «select»; no cambia nada. Se puede ejecutar en producción (SQL Editor de Supabase)
-- las veces que haga falta, también DESPUÉS del script 32 para ver qué filas quedaron sin pareja.
--
-- Qué mide: el histórico, el directorio, las notificaciones y los informes guardan el nombre de la dependencia
-- (y el histórico también el del ente) como TEXTO. Para cada una de esas columnas cuenta cuántas filas:
--   · «exacta»            → el texto es idéntico al nombre del catálogo (dependencias.nombre o entes.nombre);
--   · «por org_oficial()» → no es idéntico, pero org_oficial() (06_directorio_validaciones.sql:24-29) lo reconoce
--                           y esa dependencia existe en el catálogo (corrige tildes, mayúsculas, espacios y paréntesis).
--                           Para los entes se usa org_key() (el nombre normalizado), porque org_oficial() es de
--                           dependencias;
--   · «SIN PAREJA»        → no se puede emparejar: habría que corregirlo a mano o aceptar que quede vacío;
--   · «texto vacío o nulo», y «todas las dependencias (no aplica)» en los informes de alcance general.
-- Además mide, para el paso B7 de la hoja de ruta: cuántos planes de mejoramiento (pm_planes) no tienen ente_id y cuántos
-- nombres de contraloría no emparejan con la tabla entes.
--
-- Cómo leer el resultado (una sola tabla):
--   parte 1 = resumen por tabla y columna (concepto + filas);
--   parte 2 = lista de cada texto SIN PAREJA con su cantidad de filas (columna «valor») y lo que devuelve
--             org_oficial() para ese texto (vacío si no lo reconoce). Son nombres de dependencias o de entes, no de personas.
-- Pegar el resultado en docs/PLAN_EJECUCION_HOJA_DE_RUTA.md (tarea A4).
-- =====================================================================
with textos as (
  select 'historico_requerimientos' as tabla, 'organismo' as columna, 'dependencia' as destino,
         organismo as valor, count(*) as filas
    from public.historico_requerimientos group by organismo
  union all
  select 'historico_requerimientos', 'ente', 'ente', ente, count(*)
    from public.historico_requerimientos group by ente
  union all
  select 'directorio', 'organismo', 'dependencia', organismo, count(*)
    from public.directorio group by organismo
  union all
  select 'notificaciones', 'organismo', 'dependencia', organismo, count(*)
    from public.notificaciones group by organismo
  union all
  select 'informes', 'alcance', 'dependencia', alcance, count(*)
    from public.informes group by alcance
  union all
  select 'pm_planes', 'contraloria', 'ente', contraloria, count(*)
    from public.pm_planes group by contraloria
), clasificados as (
  select t.*,
         case
           when t.valor is null or trim(t.valor) = '' then 'vacio'
           when t.tabla = 'informes' and t.valor = 'Todas las dependencias' then 'todas'
           when t.destino = 'dependencia' and exists (select 1 from public.dependencias d where d.nombre = t.valor) then 'exacta'
           when t.destino = 'ente' and exists (select 1 from public.entes e where e.nombre = t.valor) then 'exacta'
           when t.destino = 'dependencia' and public.org_oficial(t.valor) is not null
                and (select count(*) from public.dependencias d
                      where public.org_key(d.nombre) = public.org_key(public.org_oficial(t.valor))) = 1 then 'oficial'
           when t.destino = 'ente' and public.org_key(t.valor) <> ''
                and (select count(*) from public.entes e where public.org_key(e.nombre) = public.org_key(t.valor)) = 1 then 'oficial'
           else 'sin_pareja'
         end as clase
    from textos t
), resumen as (
  select 1 as parte, g.tabla, g.columna, c.orden, c.concepto, null::text as valor, c.filas,
         null::text as org_oficial_devuelve
    from (select tabla, columna,
                 sum(filas) as total,
                 coalesce(sum(filas) filter (where clase = 'vacio'), 0) as vacios,
                 coalesce(sum(filas) filter (where clase = 'exacta'), 0) as exactas,
                 coalesce(sum(filas) filter (where clase = 'oficial'), 0) as oficiales,
                 coalesce(sum(filas) filter (where clase = 'todas'), 0) as todas,
                 coalesce(sum(filas) filter (where clase = 'sin_pareja'), 0) as sin_pareja
            from clasificados group by tabla, columna) g
   cross join lateral (values
          (1, 'total de filas', g.total),
          (2, 'texto vacío o nulo', g.vacios),
          (3, 'exacta', g.exactas),
          (4, case when g.columna = 'contraloria' or g.columna = 'ente' then 'por org_key() (nombre normalizado)'
                   else 'por org_oficial()' end, g.oficiales),
          (5, 'todas las dependencias (no aplica)', g.todas),
          (6, 'SIN PAREJA', g.sin_pareja)) as c (orden, concepto, filas)
   where c.orden <> 5 or g.todas > 0
  union all
  select 1, 'pm_planes', 'ente_id', 7, 'planes sin ente_id (paso B7)', null, count(*), null
    from public.pm_planes where ente_id is null
), detalle as (
  select 2 as parte, tabla, columna, 9 as orden, 'SIN PAREJA' as concepto, valor, filas,
         case when destino = 'dependencia' then public.org_oficial(valor) end as org_oficial_devuelve
    from clasificados where clase = 'sin_pareja'
)
select parte, tabla, columna, concepto, valor, filas, org_oficial_devuelve
  from (select * from resumen union all select * from detalle) u
 order by parte, tabla, columna, orden, filas desc, valor;
