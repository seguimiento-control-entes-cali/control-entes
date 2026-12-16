-- =====================================================================
-- Lectura previa del script 52 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 52, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) version_postgres: debe ser 14 o superior (el 52 usa create or replace trigger).
--   (2) disparadores de public.config: antes del 52, NINGUNO (S-3). Después, trg_audit_config y trg_audit_config_upd,
--       ambos con audit_trigger y activos (O). Si aparece otro, revisarlo antes.
--   (3) audit_trigger: una sola, security definer con search_path=public, extensions (01 y 41).
--   (4) columnas de config (informativo): las marcas *_ultimo que el 52 excluye de la comparación.
--   (5) auditoría: filas y última fila (informativo; el 52 no cambia datos).
-- =====================================================================
select version() as version_postgres, current_setting('server_version_num')::int >= 140000 as admite_create_or_replace_trigger;

-- (2)
select t.tgname, t.tgenabled, t.tgfoid::regprocedure as funcion, pg_get_triggerdef(t.oid) as definicion
  from pg_trigger t
 where t.tgrelid = 'public.config'::regclass and not t.tgisinternal
 order by t.tgname;

-- (3)
select p.proname, p.prosecdef, p.proconfig
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger';

-- (4)
select column_name, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name = 'config'
 order by ordinal_position;

-- (5)
select count(*) as filas_auditoria, max(id) as ultima_fila from public.audit_log;
