-- SOLO LECTURA (no cambia nada). Falla 6 del 20-dic-2026: hasta este arreglo, los formularios de planes leían
-- los números escritos a mano con la regla del Excel (pmNum de la 2.x), en la que el punto es decimal: «1.000» se
-- guardaba como 1, «1.500» como 1,5 y «300.000.000» daba error. Esta consulta lista los valores YA GUARDADOS que
-- pudieron quedar mal, para que una persona los revise con el documento original. No corrige nada: cualquier
-- corrección de datos reales se hace aparte y con el «sí» de Erika.
--   1. Cuantía de un hallazgo mayor que cero y menor de 1.000 pesos (posible «1.000», «20.000»… guardado como 1, 20).
--   2. Cantidad de la meta, avance validado o avance reportado con decimales (las columnas guardan 2): posible
--      «1.500» guardado como 1,5. Puede ser legítimo (por ejemplo 2,5 informes): es una lista para revisar.
--   3. Meta escrita en texto con un número con puntos de miles distinto de la cantidad guardada.
with sospechas as (
  select 'hallazgo · cuantía' as que, p.ejercicio, h.numero as hallazgo, null::text as accion,
         h.cuantia as valor, 'cuantía entre 0 y 1.000 pesos' as por_que
    from public.pm_hallazgos h join public.pm_planes p on p.id = h.plan_id
   where h.cuantia > 0 and h.cuantia < 1000
  union all
  select 'acción · cantidad de la meta', p.ejercicio, h.numero, left(a.accion, 80), a.cantidad,
         'tiene decimales (¿se escribió con punto de miles?)'
    from public.pm_acciones a join public.pm_hallazgos h on h.id = a.hallazgo_id join public.pm_planes p on p.id = a.plan_id
   where a.cantidad <> trunc(a.cantidad)
  union all
  select 'acción · avance validado', p.ejercicio, h.numero, left(a.accion, 80), a.avance,
         'tiene decimales (¿se escribió con punto de miles?)'
    from public.pm_acciones a join public.pm_hallazgos h on h.id = a.hallazgo_id join public.pm_planes p on p.id = a.plan_id
   where a.avance <> trunc(a.avance)
  union all
  select 'avance reportado', p.ejercicio, h.numero, left(a.accion, 80), v.cantidad,
         'tiene decimales (¿se escribió con punto de miles?)'
    from public.pm_avances v join public.pm_acciones a on a.id = v.accion_id
    join public.pm_hallazgos h on h.id = a.hallazgo_id join public.pm_planes p on p.id = a.plan_id
   where v.cantidad <> trunc(v.cantidad)
  union all
  select 'acción · meta en texto', p.ejercicio, h.numero, left(a.accion, 80), a.cantidad,
         'la meta dice ' || m[1] || ' y la cantidad guardada es otra'
    from public.pm_acciones a join public.pm_hallazgos h on h.id = a.hallazgo_id join public.pm_planes p on p.id = a.plan_id
   cross join lateral regexp_match(coalesce(a.meta, ''), '(\d{1,3}(?:\.\d{3})+)(?!\d)') as m
   where m is not null and a.cantidad is distinct from replace(m[1], '.', '')::numeric
)
select * from sospechas order by ejercicio, hallazgo, que;
