-- =====================================================================
-- 38 · Copia de seguridad DIARIA (hallazgo AD-6 de la auditoría DATIC; decisión de Erika del 5-dic-2026)
--
-- Qué cambia: SOLO el horario de la tarea programada «respaldo-semanal» (pg_cron), que pasa de
-- `0 4 * * 1` (domingo 11:00 p. m. hora de Colombia, una vez por semana) a `0 4 * * *` (todos los días a las
-- 11:00 p. m. hora de Colombia). Con copia semanal se podían perder hasta 7 días de trabajo; con la diaria,
-- hasta 1 día.
--
-- Por qué esa hora: 04:00 UTC son las 11:00 p. m. en Colombia (UTC-5 todo el año, sin horario de verano). Es la
-- misma hora de hoy, fuera del horario de trabajo, y la función `respaldo` nombra el archivo con la hora de
-- Colombia (supabase/functions/respaldo/index.ts, función `sello`): el archivo de las 11:00 p. m. del 5 de
-- diciembre se llama respaldo_2026-12-05_2300.json.gz, el mismo día en que se trabajó.
--
-- Por qué se conserva el nombre «respaldo-semanal» (solo es un nombre): cron.alter_job cambia el horario sin
-- cambiar el nombre. Así la tarea conserva su jobid y su historial (cron.job_run_details), y si alguien vuelve a
-- ejecutar el 21 no se crea una segunda tarea de copias (que haría dos copias por día). El 21 también quedó con el
-- horario diario por la misma razón. Cambiar el nombre queda como mejora opcional, aparte.
--
-- Qué NO cambia ni se toca:
--   * El comando de la tarea (sigue leyendo la dirección y la clave de la bóveda; este script no contiene ningún
--     valor), su estado (activa) y su base de datos y usuario.
--   * La tarea «resumen-semanal»: sigue como esté (hoy desactivada a propósito). Este script no la activa; al
--     final comprueba que su horario, su comando y su estado son idénticos a los de antes.
--   * La función `respaldo` ni las copias ya guardadas: este script no borra nada.
--
-- ORDEN OBLIGATORIO (decisión de Erika, 5-dic-2026): PRIMERO desplegar la función `respaldo` con CONSERVAR = 14
-- (supabase/functions/respaldo/index.ts:40; primero en control-entes-prueba y luego en producción) y DESPUÉS ejecutar
-- este script. Motivo: la función borra todo lo que pase de CONSERVAR copias, contando TODAS las del depósito (también
-- las manuales), de la más vieja a la más nueva (index.ts:146-149). Con el valor anterior (12) y copia diaria, el
-- borrado empieza en cuanto haya más de 12 copias: si hoy hay N, desde la ejecución diaria 13 - N (con 12 copias,
-- desde la primera), y tras 12 ejecuciones no quedaría ninguna copia semanal. Con 14 (dos semanas, unos 4,8 MB a
-- 352 KB por copia) y hoy 12 copias semanales, las dos primeras copias diarias no borran nada; desde la tercera se va
-- reemplazando la más vieja, y tras 14 corridas diarias solo quedan copias diarias. Erika aceptó expresamente ese
-- reemplazo: la historia más vieja la conserva la copia externa de GitHub (semanal, 90 días). Este script no cambia la
-- función ni borra nada; si se ejecuta ANTES del despliegue, la regla de 12 borraría copias semanales antes de lo
-- decidido. SQL no puede ver qué versión de la función está desplegada: esa comprobación es de quien ejecuta.
--
-- Protección: antes de cambiar algo comprueba que existan los secretos de la bóveda, que haya UNA sola tarea
-- «respaldo-semanal», que su horario sea el de hoy (`0 4 * * 1`) o ya el diario, que esté activa, que su comando
-- sea el conocido (lee la bóveda, llama a /functions/v1/respaldo y no trae ninguna dirección escrita) y que no haya
-- tareas repetidas. Si algo no coincide, se detiene sin cambiar nada (todo va en una sola transacción).
-- Se puede ejecutar más de una vez: si ya es diaria, no cambia nada.
-- Requiere: el script 21 ya ejecutado (es el que crea la tarea) y la extensión pg_cron.
-- No cambia datos de la aplicación. NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- =====================================================================
begin;

do $$
declare
  v_faltan   text;
  v_n        int;
  v_id       bigint;
  v_horario  text;
  v_comando  text;
  v_activa   boolean;
  v_antes    jsonb;
  v_despues  jsonb;
begin
  -- 0. Recordatorio (no puede comprobarse desde SQL): la función respaldo debe estar desplegada con CONSERVAR = 14
  raise notice 'Antes de seguir: la función respaldo debe estar ya desplegada con CONSERVAR = 14 (ver el encabezado de este script).';

  -- 1. La programación de tareas debe existir
  if to_regclass('cron.job') is null then
    raise exception 'No existe cron.job: falta la extensión pg_cron. No se cambió nada.';
  end if;

  -- 2. Los secretos de la bóveda deben existir (se revisa el nombre, nunca se muestra el valor)
  select string_agg(n, ', ') into v_faltan
    from unnest(array['ce_proyecto_url', 'ce_resumen_clave']) as n
   where not exists (select 1 from vault.secrets s where s.name = n);
  if v_faltan is not null then
    raise exception 'Faltan en la bóveda los secretos: %. No se cambió nada.', v_faltan;
  end if;

  -- 3. Una sola tarea de copias (y ninguna repetida entre las dos tareas conocidas)
  select count(*) into v_n from cron.job where jobname = 'respaldo-semanal';
  if v_n = 0 then
    raise exception 'No existe la tarea respaldo-semanal: ejecutar primero supabase/21_programar_tareas_boveda.sql. No se cambió nada.';
  end if;
  if v_n > 1 then
    raise exception 'Hay % tareas llamadas respaldo-semanal. Revisar cron.job antes de seguir. No se cambió nada.', v_n;
  end if;
  if (select count(*) from cron.job where jobname = 'resumen-semanal') > 1 then
    raise exception 'Hay tareas repetidas llamadas resumen-semanal. Revisar cron.job antes de seguir. No se cambió nada.';
  end if;

  -- 4. Estado conocido de la tarea de copias
  select jobid, schedule, command, active into v_id, v_horario, v_comando, v_activa
    from cron.job where jobname = 'respaldo-semanal';
  if v_horario not in ('0 4 * * 1', '0 4 * * *') then
    raise exception 'La tarea respaldo-semanal tiene un horario inesperado (%): se esperaba 0 4 * * 1 o 0 4 * * *. No se cambió nada.', v_horario;
  end if;
  if v_activa is distinct from true then
    raise exception 'La tarea respaldo-semanal está desactivada: este script no la activa. Decidir con Erika. No se cambió nada.';
  end if;
  if v_comando not like '%vault.decrypted_secrets%'
     or v_comando not like '%/functions/v1/respaldo%'
     or v_comando ~ 'https?://' then
    raise exception 'El comando de respaldo-semanal no es el conocido (debe leer la bóveda y llamar a /functions/v1/respaldo, sin dirección escrita). No se cambió nada.';
  end if;

  -- 5. Foto de resumen-semanal ANTES (puede no existir; no se toca)
  select coalesce(jsonb_agg(jsonb_build_object('horario', schedule, 'comando', command, 'activa', active)), '[]'::jsonb)
    into v_antes from cron.job where jobname = 'resumen-semanal';

  -- 6. Cambio: solo el horario (el comando y el estado no se envían, no cambian)
  if v_horario <> '0 4 * * *' then
    perform cron.alter_job(v_id, schedule := '0 4 * * *');
  end if;

  -- 7. Comprobaciones después del cambio: si algo no cuadra, todo se deshace
  if (select schedule from cron.job where jobid = v_id) <> '0 4 * * *'
     or (select active from cron.job where jobid = v_id) is distinct from true
     or (select command from cron.job where jobid = v_id) is distinct from v_comando then
    raise exception 'La tarea respaldo-semanal no quedó como se esperaba (diaria, activa y con el mismo comando). Se deshace todo.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('horario', schedule, 'comando', command, 'activa', active)), '[]'::jsonb)
    into v_despues from cron.job where jobname = 'resumen-semanal';
  if v_despues is distinct from v_antes then
    raise exception 'La tarea resumen-semanal cambió, y este script no debe tocarla. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
--   una_sola_tarea           hay exactamente una tarea respaldo-semanal
--   es_diaria                su horario es 0 4 * * * (todos los días, 11:00 p. m. en Colombia)
--   activa                   está activa
--   lee_boveda               el comando lee la dirección y la clave de la bóveda
--   sin_direccion_escrita    el comando no trae ninguna dirección escrita
--   llama_a_respaldo         el comando llama a la función respaldo
--   resumen_no_activo        resumen-semanal no existe o sigue desactivado (nunca activo)
-- =====================================================================
select
  (select count(*) from cron.job where jobname = 'respaldo-semanal') = 1 as una_sola_tarea,
  exists (select 1 from cron.job where jobname = 'respaldo-semanal' and schedule = '0 4 * * *') as es_diaria,
  exists (select 1 from cron.job where jobname = 'respaldo-semanal' and active)                  as activa,
  exists (select 1 from cron.job where jobname = 'respaldo-semanal'
           and command like '%vault.decrypted_secrets%')                                           as lee_boveda,
  exists (select 1 from cron.job where jobname = 'respaldo-semanal'
           and command !~ 'https?://')                                                             as sin_direccion_escrita,
  exists (select 1 from cron.job where jobname = 'respaldo-semanal'
           and command like '%/functions/v1/respaldo%')                                            as llama_a_respaldo,
  not exists (select 1 from cron.job where jobname = 'resumen-semanal' and active)                as resumen_no_activo;
