-- =====================================================================================================================
-- B-44 · parte 3 · LIMPIEZA del volumen ficticio de volumen_produccion_prueba.sql, SOLO en control-entes-prueba.
-- Borra ÚNICAMENTE las filas con la MARCA de ese script (ver su encabezado) y lo que cuelga de ellas:
--   pm_avances, pm_acciones y pm_hallazgos de los planes marcados (también lo que el robot o una persona les haya
--   agregado en la prueba), los planes marcados, las alertas_log de los requerimientos marcados (su llave no borra en
--   cascada, supabase/01_schema.sql:142), los requerimientos marcados, el histórico marcado y el directorio marcado.
--   Lo demás que cuelga de un plan marcado se borra en cascada por sus llaves (13:46, :63-64, :87-88, 18:16-17,
--   20:78-79, :228, 24:24). Las llaves que dejarían en nulo una fila sin marca (19:15, 20:28, :174-175) las vigila la
--   guarda 3: nada sin la marca se modifica.
-- GUARDAS: las mismas 1 y 2 de la carga (bóveda de control-entes-prueba; base sin marca de tamaño de producción) y una
-- tercera: si un plan o un documento SIN marca está ligado a una fila marcada (su llave lo dejaría en nulo), se detiene.
-- Si alguna falla, se detiene sin cambiar nada. Si no hay nada marcado, termina sin cambios (se puede repetir).
-- La AUDITORÍA NO se borra (cadena de huellas): cada borrado de requerimiento, plan, hallazgo, acción y avance deja
-- su fila nueva en audit_log; el directorio no audita el borrado (04_directorio_notificaciones.sql:54).
-- Sin palabras que el conector de Supabase rechaza.
-- =====================================================================================================================
begin;

do $$
declare
  v_url text;
  v_marca constant text := '[CARGA B-44 ficticio]%';
begin
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'No hay bóveda (vault): no se puede confirmar que esta base sea control-entes-prueba. No se cambió nada.';
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_url using 'ce_proyecto_url';
  if v_url is null then
    raise exception 'Falta ce_proyecto_url en la bóveda: no se puede confirmar que esta base sea control-entes-prueba. No se cambió nada.';
  end if;
  if position('xnerfqmjgunqddpwpoep' in v_url) > 0 then
    raise exception 'Esta base es PRODUCCIÓN (control-entes): esta limpieza nunca se ejecuta aquí. No se cambió nada.';
  end if;
  if position('znyodmfsuqegjhaknggt' in v_url) = 0 then
    raise exception 'La bóveda no nombra control-entes-prueba: esta limpieza solo se ejecuta ahí. No se cambió nada.';
  end if;
  if (select count(*) from public.requerimientos where asunto not like v_marca) > 100
     or (select count(*) from public.historico_requerimientos where coalesce(asunto, '') not like v_marca) > 500 then
    raise exception 'La base tiene tantos datos sin marca como producción: esta limpieza no se ejecuta aquí. No se cambió nada.';
  end if;
  -- Filas SIN marca que apuntan a lo marcado con llaves «on delete set null» (19:15, 20:28, 20:174-175): borrar lo
  -- marcado les cambiaría ese dato. Se detiene para que una persona las revise; así nada sin la marca se modifica.
  if exists (select 1 from public.pm_planes p
               join public.requerimientos r on r.id = p.requerimiento_id
              where coalesce(p.ejercicio, '') not like v_marca and r.asunto like v_marca)
     or exists (select 1 from public.pm_planes p
                  join public.pm_planes o on o.id = p.plan_origen_id
                 where coalesce(p.ejercicio, '') not like v_marca and o.ejercicio like v_marca)
     or exists (select 1 from public.archivo_documentos a
                  left join public.pm_planes p on p.id = a.plan_id
                  left join public.requerimientos r on r.id = a.requerimiento_id
                 where p.ejercicio like v_marca or r.asunto like v_marca) then
    raise exception 'Hay planes o documentos SIN marca ligados a filas marcadas: revíselos antes de limpiar. No se cambió nada.';
  end if;
end $$;

-- Las guardas de borrado del módulo de planes se apagan SOLO dentro de esta transacción (13_planes_mejoramiento.sql:157)
select set_config('pm.interno', '1', true);

-- Planes: primero los avances, luego acciones y hallazgos (pm_borrado_guard no deja borrar lo que tiene avances, 13:148-160)
delete from public.pm_avances v using public.pm_planes p
 where p.id = v.plan_id and p.ejercicio like '[CARGA B-44 ficticio]%';
delete from public.pm_acciones a using public.pm_planes p
 where p.id = a.plan_id and p.ejercicio like '[CARGA B-44 ficticio]%';
delete from public.pm_hallazgos h using public.pm_planes p
 where p.id = h.plan_id and p.ejercicio like '[CARGA B-44 ficticio]%';
delete from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%';

-- Requerimientos (y sus alertas, si una tarea las creó)
delete from public.alertas_log l using public.requerimientos r
 where r.id = l.requerimiento_id and r.asunto like '[CARGA B-44 ficticio]%' and r.radicado ~ '^[0-9]{4}ZZ[0-9]{8}$';
delete from public.requerimientos
 where asunto like '[CARGA B-44 ficticio]%' and radicado ~ '^[0-9]{4}ZZ[0-9]{8}$';

-- Histórico y directorio
delete from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%';
delete from public.directorio where nombre like '[CARGA B-44 ficticio]%' and cargo like '%· carga B-44';

commit;

analyze public.requerimientos;
analyze public.historico_requerimientos;
analyze public.directorio;
analyze public.pm_planes;
analyze public.pm_hallazgos;
analyze public.pm_acciones;
analyze public.pm_avances;

-- Verificación: 0 filas con la marca en todas las tablas, y totales (deben volver a los de antes de la carga, salvo
-- audit_log, que crece)
with m as (
  select (select count(*) from public.requerimientos where asunto like '[CARGA B-44 ficticio]%')::int as requerimientos,
         (select count(*) from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%')::int as historico,
         (select count(*) from public.directorio where nombre like '[CARGA B-44 ficticio]%')::int as directorio,
         (select count(*) from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%')::int as planes,
         (select count(*) from public.pm_hallazgos where descripcion like '[CARGA B-44 ficticio]%')::int as hallazgos,
         (select count(*) from public.pm_acciones where accion like '[CARGA B-44 ficticio]%')::int as acciones,
         (select count(*) from public.pm_avances where descripcion like '[CARGA B-44 ficticio]%')::int as avances
)
select m.*,
       (m.requerimientos + m.historico + m.directorio + m.planes + m.hallazgos + m.acciones + m.avances = 0) as limpio_ok,
       (select count(*) from public.requerimientos)::int as total_requerimientos,
       (select count(*) from public.historico_requerimientos)::int as total_historico,
       (select count(*) from public.directorio)::int as total_directorio,
       (select count(*) from public.pm_planes)::int as total_planes,
       (select count(*) from public.audit_log)::int as total_auditoria
from m;
