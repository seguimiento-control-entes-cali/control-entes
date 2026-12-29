-- =====================================================================
-- REVERSA (APAGADO) del script 66 y de la tarea del 67. SOLO si algo sale mal. Ejecutarla requiere el «sí» expreso de
-- Erika. Se puede repetir. No borra nada ni cambia datos de requerimientos.
--   · Apaga la casilla del aviso (config.avisos_req_activo = false): la función avisos-requerimientos deja de enviar
--     aunque la llame la tarea programada o alguien a mano.
--   · Si existe la tarea programada «avisos-requerimientos» (script 67), la DESACTIVA (no la quita).
--   · Se CONSERVAN las 4 columnas de config (también el correo de Control Interno), la tabla req_avisos con sus filas, su
--     disparador de auditoría y respaldo_lote del 66 (la copia de seguridad sigue llevando req_avisos). Así la 3.0, el
--     backend y la función respaldo siguen funcionando. Quitar la tabla o las columnas exigiría órdenes de borrado que
--     el conector de Supabase rechaza y la pérdida de los avisos ya anotados: eso NO lo hace esta reversa; se decide
--     aparte con Erika.
--   · Para volver a encender: la casilla en Configuración (Super administrador) y, si aplica, cron.alter_job(…, active := true).
-- =====================================================================
begin;

do $$
begin
  if to_regclass('public.req_avisos') is null
     or (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_activo') <> 1 then
    raise exception 'El script 66 no está instalado (falta req_avisos o config.avisos_req_activo). No se cambió nada.';
  end if;
end $$;

update public.config set avisos_req_activo = false where id = 1 and avisos_req_activo;

do $$
declare
  v_id bigint;
begin
  if to_regclass('cron.job') is not null then
    execute $q$ select jobid from cron.job where jobname = 'avisos-requerimientos' $q$ into v_id;
    if v_id is not null then
      execute 'select cron.alter_job($1, active := false)' using v_id;
    end if;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true
select
  (select not avisos_req_activo from public.config where id = 1)                                  as aviso_apagado,
  -- cron.job se lee con texto (query_to_xml) para que la consulta sirva también donde no hay pg_cron
  case when to_regclass('cron.job') is null then true
       else (xpath('/table/row/c/text()', query_to_xml(
               'select count(*) as c from cron.job where jobname = ''avisos-requerimientos'' and active', false, false, '')))[1]::text::int = 0
  end                                                                                              as tarea_apagada;
