-- =====================================================================
-- 67 · Programar el aviso diario de vencimiento de requerimientos (lunes a viernes, 8:00 a. m. hora de Colombia =
-- 13:00 UTC; decisión de Erika del 29-dic-2026, antes 7:05 a. m.; una hora después del aviso de planes del 25, así no se
-- abren dos conexiones de correo a la vez)
-- Donde la tarea ya existe, volver a ejecutar este script la deja a las 8:00 (conserva su jobid) pero APAGADA: si estaba
-- encendida, basta cambiar la hora con  select cron.alter_job(jobid, schedule := '0 13 * * 1-5') from cron.job
-- where jobname = 'avisos-requerimientos';  (no cambia si está activa).
-- La tarea queda SIEMPRE DESACTIVADA: se activa aparte, cuando estén los secretos SMTP (SMTP_USER y SMTP_PASS):
--   select cron.alter_job(jobid, active := true) from cron.job where jobname = 'avisos-requerimientos';
-- Además la función solo envía si la casilla «Aviso de vencimiento de requerimientos» está activa en Configuración
-- (apagada por defecto, script 66) y si hoy es día hábil (los festivos no envía nada).
-- Igual que el 21 y el 25: lee la dirección y la clave de la bóveda (ce_proyecto_url y ce_resumen_clave, ver
-- docs/RESPALDOS.md) y no contiene ningún valor. Requiere pg_cron, pg_net, el script 66 y la función
-- avisos-requerimientos. NO requiere el 24 (producción no lo tiene).
-- Se puede ejecutar más de una vez: actualiza la tarea existente (conserva su jobid y su historial), no la duplica.
-- No va en 00_instalar_todo.sql: se ejecuta aparte, solo donde haya que programar tareas.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  v_faltan text;
  v_id     bigint;
  v_cmd text := $c$ select net.http_post(
       url     := (select decrypted_secret from vault.decrypted_secrets where name = 'ce_proyecto_url') || '/functions/v1/avisos-requerimientos',
       headers := jsonb_build_object('Content-Type', 'application/json',
                    'x-cron-clave', (select decrypted_secret from vault.decrypted_secrets where name = 'ce_resumen_clave')),
       body    := '{}'::jsonb
     ) $c$;
begin
  select string_agg(n, ', ') into v_faltan
    from unnest(array['ce_proyecto_url', 'ce_resumen_clave']) as n
   where not exists (select 1 from vault.secrets s where s.name = n);
  if v_faltan is not null then
    raise exception 'Faltan en la bóveda los secretos: %. No se cambió ninguna tarea.', v_faltan;
  end if;
  if to_regclass('public.req_avisos') is null then
    raise exception 'Falta ejecutar supabase/66_avisos_requerimientos.sql. No se cambió ninguna tarea.';
  end if;
  if (select count(*) from cron.job where jobname = 'avisos-requerimientos') > 1 then
    raise exception 'Hay tareas repetidas llamadas avisos-requerimientos. Revisar cron.job antes de seguir. No se cambió ninguna tarea.';
  end if;

  select jobid into v_id from cron.job where jobname = 'avisos-requerimientos';
  if v_id is null then
    v_id := cron.schedule('avisos-requerimientos', '0 13 * * 1-5', v_cmd);
  end if;
  -- Se crea y se desactiva en el mismo bloque: en ningún momento queda activa
  perform cron.alter_job(v_id, schedule := '0 13 * * 1-5', command := v_cmd, active := false);
end $$;

-- Verificación: una fila, active = false, lee de la bóveda y sin dirección escrita.
select jobid, jobname, schedule, active,
       command like '%vault.decrypted_secrets%' as lee_boveda,
       command !~ 'https?://'                 as sin_direccion_escrita
from cron.job
where jobname = 'avisos-requerimientos';
