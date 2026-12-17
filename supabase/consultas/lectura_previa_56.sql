-- =====================================================================
-- Lectura previa del script 56 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 56, primero en control-entes-prueba.
--   estado_lote: «antes del 56» (o «con el 56» si ya se ejecutó). Cualquier otro texto: NO ejecutar y avisar.
--   descargas_existe: true (script 53).
--   fuera_de_la_copia: tablas de public que la lista de hoy deja fuera. Antes del 56: descargas. Después: vacío.
--     Si aparece otra, hay una tabla que el repositorio no conoce: avisar.
-- =====================================================================
select
  (select case md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
            when 'ea62405b700c8feb07f24cba51abd613' then 'antes del 56'
            when '1697653f187d02a135d87fffa23cbb9f' then 'con el 56'
            else 'DESCONOCIDA' end
     from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) as estado_lote,
  to_regclass('public.descargas') is not null as descargas_existe,
  (select string_agg(c.relname, ', ' order by c.relname) from pg_class c, pg_proc p
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
      and p.oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')
      and position('''' || c.relname || '''' in p.prosrc) = 0) as fuera_de_la_copia;
