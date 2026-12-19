-- =====================================================================================================================
-- B-44 · parte 3 · CARGA de un volumen FICTICIO igual al de producción, SOLO en control-entes-prueba (znyodmfsuqegjhaknggt).
-- Todo es inventado: sin nombres, cédulas, correos ni celulares reales. NO es un cambio de esquema (por eso no está en
-- supabase/): solo inserta filas con una MARCA y se borra con limpiar_volumen_produccion_prueba.sql.
--
-- Para qué: la prueba de carga contra el servidor real de Render (docs/backend/PRUEBA_CARGA_B44.md §12) leyó una base
-- casi vacía. Con esto, control-entes-prueba queda con respuestas del tamaño de las de producción.
-- Orden de uso: (1) este script → (2) flujo «Backend · prueba de carga (B-44)» parte render → (3) limpieza.
--
-- Volumen (lecturas de producción anotadas en CLAUDE.md): 204 requerimientos, 3.651 filas del histórico, 31 filas del
-- directorio, 3 planes, 5 hallazgos y 7 acciones. Además 7 avances (uno por acción; la cifra de producción está por
-- verificar). Notificaciones: no se cargan (la cifra total de producción está por verificar).
--
-- CRECIMIENTO (dato de Erika, 19-dic-2026: «en el año entran unos 1.000» registros). Parámetro de sesión ce_carga.anios
-- (0 a 10; vacío = 0 = el volumen de HOY). Cada año suma 1.000 filas al histórico y 56 requerimientos (204 / 3.651 ×
-- 1.000 ≈ 56, la misma proporción de hoy). Directorio, planes, hallazgos, acciones y avances no cambian (por verificar
-- cómo crecen). Las fechas de recibo del histórico se reparten en los (3 + años) × 365 días que terminan el 15-nov-2026,
-- así la respuesta más tardía (recibo + 30 días) cae a más tardar el 15-dic-2026: ninguna fecha queda en el futuro.
--   hoy        (anios = 0):   204 requerimientos,  3.651 filas del histórico
--   a 5 años   (anios = 5):   484 requerimientos,  8.651 filas del histórico
-- Para elegirlo, en la MISMA ejecución y antes de este script:  select set_config('ce_carga.anios', '5', false);
-- La limpieza borra lo marcado sin importar el tamaño cargado.
--
-- MARCA (lo único que borra la limpieza):
--   requerimientos           asunto que empieza por «[CARGA B-44 ficticio]» Y radicado AAAAZZnnnnnnnn (letras ZZ)
--   historico_requerimientos asunto que empieza por «[CARGA B-44 ficticio]»
--   directorio               nombre que empieza por «[CARGA B-44 ficticio]» Y cargo que termina en «· carga B-44»
--   pm_planes                ejercicio que empieza por «[CARGA B-44 ficticio]» (hallazgos, acciones y avances cuelgan de ellos)
--
-- GUARDAS (si alguna falla, se detiene con su mensaje y NO cambia nada: todo va en una sola transacción):
--   1. La bóveda debe decir que este proyecto es control-entes-prueba: vault.decrypted_secrets, ce_proyecto_url con
--      «znyodmfsuqegjhaknggt» (lo creó Erika el 5-dic-2026, CLAUDE.md). Si nombra producción (xnerfqmjgunqddpwpoep),
--      o no hay bóveda o no hay ese secreto, se detiene. No imprime el valor.
--   2. Sin marca, la base no puede parecer producción: más de 100 requerimientos o más de 500 filas del histórico SIN
--      la marca → se detiene (producción tiene 204 y 3.651). Planes y directorio no entran en esta guarda: el robot
--      E2E puede dejar filas ficticias en ellos, y la guarda 1 ya distingue el proyecto.
--   3. Si ya hay filas con la marca → se detiene (primero la limpieza). Así no se carga dos veces.
--
-- Efectos que NO se deshacen: la auditoría (audit_log) guarda una fila por cada requerimiento, plan, hallazgo, acción,
-- avance y fila del directorio insertados (≈ 257) y otra por cada borrado de la limpieza (el directorio no audita el
-- borrado). La auditoría es una cadena de huellas: NO se borra. La auditoría de control-entes-prueba crecerá.
-- El histórico no tiene disparador de auditoría (supabase/01_schema.sql:229, 04:54, 13:171-177).
--
-- Se ejecuta como postgres (SQL Editor o conector de Supabase), sin usuario: las guardas del módulo de planes dejan
-- pasar la ejecución sin usuario (supabase/28_planes_quien_hace_que.sql:77, :105, 31_seguimiento_daci_metas.sql:28,
-- 40_suscribir_y_autovalidacion.sql:395) y, además, pm.interno se enciende SOLO dentro de esta transacción, como hace
-- backend/tests/carga/sql/volumen_ficticio.sql. Sin palabras que el conector de Supabase rechaza.
-- =====================================================================================================================
begin;

do $$
declare
  v_url text;
  v_marca constant text := '[CARGA B-44 ficticio]%';
  v_anios text := coalesce(nullif(current_setting('ce_carga.anios', true), ''), '0');
begin
  -- 0. Tamaño pedido
  if v_anios !~ '^[0-9]{1,2}$' or v_anios::int > 10 then
    raise exception 'ce_carga.anios debe ser un número de 0 a 10 (años de crecimiento). No se cambió nada.';
  end if;

  -- 1. ¿Es control-entes-prueba?
  if to_regclass('vault.decrypted_secrets') is null then
    raise exception 'No hay bóveda (vault): no se puede confirmar que esta base sea control-entes-prueba. No se cambió nada.';
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1 limit 1' into v_url using 'ce_proyecto_url';
  if v_url is null then
    raise exception 'Falta ce_proyecto_url en la bóveda: no se puede confirmar que esta base sea control-entes-prueba. No se cambió nada.';
  end if;
  if position('xnerfqmjgunqddpwpoep' in v_url) > 0 then
    raise exception 'Esta base es PRODUCCIÓN (control-entes): el volumen ficticio nunca se carga aquí. No se cambió nada.';
  end if;
  if position('znyodmfsuqegjhaknggt' in v_url) = 0 then
    raise exception 'La bóveda no nombra control-entes-prueba: el volumen ficticio solo se carga ahí. No se cambió nada.';
  end if;

  -- 2. ¿Parece producción por su tamaño?
  if (select count(*) from public.requerimientos where asunto not like v_marca) > 100
     or (select count(*) from public.historico_requerimientos where coalesce(asunto, '') not like v_marca) > 500 then
    raise exception 'La base tiene tantos datos sin marca como producción: el volumen ficticio no se carga aquí. No se cambió nada.';
  end if;

  -- 3. ¿Ya se cargó?
  if exists (select 1 from public.requerimientos where asunto like v_marca)
     or exists (select 1 from public.historico_requerimientos where asunto like v_marca)
     or exists (select 1 from public.directorio where nombre like v_marca)
     or exists (select 1 from public.pm_planes where ejercicio like v_marca) then
    raise exception 'El volumen ficticio ya está cargado: ejecute primero limpiar_volumen_produccion_prueba.sql. No se cambió nada.';
  end if;

  if not exists (select 1 from public.dependencias where activo) or not exists (select 1 from public.entes) then
    raise exception 'Faltan dependencias activas o entes: no hay a quién asignar los datos. No se cambió nada.';
  end if;
end $$;

-- Las guardas del módulo de planes se apagan SOLO dentro de esta transacción
select set_config('pm.interno', '1', true);

-- Requerimientos: 204 + 56 por año de crecimiento, repartidos entre las dependencias activas y los entes; dos de cada tres cerrados
with p as (select public.hoy_colombia() as hoy, coalesce(nullif(current_setting('ce_carga.anios', true), ''), '0')::int as a),
d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, id from public.dependencias where activo),
e as (select row_number() over (order by id) - 1 as i, count(*) over () as ne, id from public.entes)
insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                   estado, orfeo_salida, fecha_cierre)
select format('%sZZ%s', 2025 + (n % 2), lpad(n::text, 8, '0')),
       2025 + (n % 2), e.id, d.id,
       format('[CARGA B-44 ficticio] requerimiento %s', n),
       p.hoy - (20 + n % 300), p.hoy - (20 + n % 300) + 15,
       case when n % 3 = 0 then 'abierto' else 'cerrado' end,
       case when n % 3 = 0 then null else '9999' || lpad(n::text, 10, '0') end,
       case when n % 3 = 0 then null else p.hoy - (20 + n % 300) + 10 end
from p cross join generate_series(1, 204 + 56 * p.a) as n
join d on d.i = n % d.nd
join e on e.i = n % e.ne;

-- Histórico: 3.651 + 1.000 por año de crecimiento, repartidas por dependencia (organismo = nombre, como lo filtra
-- hist_read) y por fecha de recibo en los (3 + años) × 365 días que terminan el 15-nov-2026 (respuesta = recibo + 10 o
-- + 30 días: a más tardar el 15-dic-2026, nunca en el futuro)
with d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, id, nombre
             from public.dependencias where activo),
p as (select coalesce(nullif(current_setting('ce_carga.anios', true), ''), '0')::int as a),
o as (select n, (array['A tiempo','Tardía','Sin respuesta (vencida)','Pendiente en término',
                       'Respondida (sin fecha para medir)','No requiere respuesta'])[1 + n % 6] as oportunidad,
             date '2026-11-15' - (n % ((3 + p.a) * 365)) as recibo
        from p cross join generate_series(1, 3651 + 1000 * p.a) as n)
insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo,
                                             dependencia_id, asunto, termino_dias_habiles, fecha_maxima, fecha_respuesta,
                                             respondio, tardia, oportunidad, observaciones)
select extract(year from o.recibo)::int, format('CARGA-B44-%s', o.n), 'Ente ficticio de carga',
       '8888' || lpad(o.n::text, 10, '0'), o.recibo, d.nombre, d.id,
       format('[CARGA B-44 ficticio] histórico %s', o.n), 15, o.recibo + 21,
       case when o.oportunidad in ('A tiempo', 'Respondida (sin fecha para medir)') then o.recibo + 10
            when o.oportunidad = 'Tardía' then o.recibo + 30 end,
       case when o.oportunidad in ('A tiempo', 'Tardía', 'Respondida (sin fecha para medir)') then 'Sí'
            when o.oportunidad = 'No requiere respuesta' then 'No aplica' else 'No' end,
       case when o.oportunidad = 'Tardía' then 'Sí' when o.oportunidad = 'No requiere respuesta' then 'No aplica' else 'No' end,
       o.oportunidad, 'Dato ficticio de la prueba de carga'
from o join d on d.i = o.n % d.nd;

-- Directorio: 31 filas sin celular (una por dependencia activa y, si faltan, una segunda en las primeras)
with d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, nombre
             from public.dependencias where activo)
insert into public.directorio (organismo, cargo, nombre)
select d.nombre,
       case when n < d.nd then 'Secretario(a) · carga B-44' else format('Director(a) %s · carga B-44', n) end,
       format('[CARGA B-44 ficticio] Persona %s', n)
from generate_series(0, 30) as n
join d on d.i = n % d.nd;

-- Planes: 3 en ejecución (como los de producción)
insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado)
select md5('carga-b44-x1-plan-' || n)::uuid, 'PM_01_CGSC', 'Contraloría ficticia de carga',
       format('[CARGA B-44 ficticio] plan %s', n), date '2026-01-15', 'en_ejecucion'
from generate_series(1, 3) as n;

-- Hallazgos: 5 validados, repartidos entre los planes y las dependencias activas
with d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, id from public.dependencias where activo)
insert into public.pm_hallazgos (id, plan_id, numero, descripcion, dependencia_id, formulacion_estado, orden)
select md5('carga-b44-x1-hall-' || n)::uuid, md5('carga-b44-x1-plan-' || (1 + (n - 1) % 3))::uuid, n::text,
       format('[CARGA B-44 ficticio] hallazgo %s', n), d.id, 'validado', n
from generate_series(1, 5) as n
join d on d.i = n % d.nd;

-- Acciones: 7, cada una de la dependencia y el plan de su hallazgo
insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, cantidad, fecha_inicio, fecha_fin, orden)
select md5('carga-b44-x1-acc-' || n)::uuid, h.plan_id, h.id, h.dependencia_id,
       format('[CARGA B-44 ficticio] acción %s', n), 100, date '2026-02-01', date '2026-12-31', n
from generate_series(1, 7) as n
join public.pm_hallazgos h on h.id = md5('carga-b44-x1-hall-' || (1 + (n - 1) % 5))::uuid;

-- Avances: uno validado por acción
insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, radicado_orfeo,
                               estado)
select a.id, a.plan_id, a.dependencia_id, date '2026-06-30', 10, '[CARGA B-44 ficticio] avance',
       '7777' || lpad(a.orden::text, 10, '0'), 'validado'
from public.pm_acciones a
join public.pm_planes pl on pl.id = a.plan_id
where pl.ejercicio like '[CARGA B-44 ficticio]%';

commit;

-- Estadísticas del planificador para las tablas cargadas (como las deja el autovacuum en una base viva)
analyze public.requerimientos;
analyze public.historico_requerimientos;
analyze public.directorio;
analyze public.pm_planes;
analyze public.pm_hallazgos;
analyze public.pm_acciones;
analyze public.pm_avances;

-- Verificación: años de crecimiento, filas con la marca (las de producción, más el crecimiento) y totales de cada tabla
with m as (
  select coalesce(nullif(current_setting('ce_carga.anios', true), ''), '0')::int as anios,
         (select count(*) from public.requerimientos
           where asunto like '[CARGA B-44 ficticio]%' and radicado ~ '^[0-9]{4}ZZ[0-9]{8}$')::int as requerimientos,
         (select count(*) from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%')::int as historico,
         (select count(*) from public.directorio
           where nombre like '[CARGA B-44 ficticio]%' and cargo like '%· carga B-44')::int as directorio,
         (select count(*) from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%')::int as planes,
         (select count(*) from public.pm_hallazgos h join public.pm_planes p on p.id = h.plan_id
           where p.ejercicio like '[CARGA B-44 ficticio]%')::int as hallazgos,
         (select count(*) from public.pm_acciones a join public.pm_planes p on p.id = a.plan_id
           where p.ejercicio like '[CARGA B-44 ficticio]%')::int as acciones,
         (select count(*) from public.pm_avances v join public.pm_planes p on p.id = v.plan_id
           where p.ejercicio like '[CARGA B-44 ficticio]%')::int as avances
)
select m.*,
       (m.requerimientos = 204 + 56 * m.anios and m.historico = 3651 + 1000 * m.anios and m.directorio = 31
        and m.planes = 3 and m.hallazgos = 5 and m.acciones = 7 and m.avances = 7) as volumen_ok,
       (select count(*) from public.requerimientos)::int as total_requerimientos,
       (select count(*) from public.historico_requerimientos)::int as total_historico,
       (select count(*) from public.directorio)::int as total_directorio,
       (select count(*) from public.pm_planes)::int as total_planes,
       (select count(*) from public.audit_log)::int as total_auditoria
from m;
