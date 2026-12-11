-- =====================================================================
-- 52 · Los cambios de Configuración quedan en la pista de auditoría encadenada (hallazgo S-3, docs/datic/SEGURIDAD.md)
--
-- Qué pasaba: public.config (01_schema.sql:16-21, una sola fila con id = 1) guarda los ajustes que cambia el Super
-- administrador desde Configuración: días del semáforo rojo, correo disciplinario, casillas del resumen semanal y del
-- aviso diario, correo de copia de los avisos y firmante de los planes (columnas de 01, 14, 24 y 43). Ningún script le
-- puso el disparador de auditoría (los demás catálogos sí lo tienen: entes y dependencias en 01_schema.sql:240-246,
-- directorio en 04:53-54), así que un cambio de configuración no dejaba rastro de quién, cuándo ni qué valor tenía antes.
--
-- Qué cambia (solo hacia adelante):
--   · trg_audit_config_upd: AFTER UPDATE en public.config con la función de siempre, public.audit_trigger() (01 y 41):
--     la fila y el «de → a» de cada columna cambiada entran a audit_log con el hash SHA-256 encadenado.
--     Solo se dispara si cambia algún AJUSTE: las marcas de ejecución que escriben las funciones del servidor en cada
--     corrida (respaldo_ultimo y su detalle, functions/respaldo/index.ts:168; resumen_ultimo y su detalle,
--     functions/resumen-semanal/index.ts:271-272; avisos_ultimo y su detalle, functions/avisos-planes/index.ts:168-169)
--     se excluyen de la comparación, porque cada corrida ya queda en public.eventos_sistema (respaldo/index.ts:11) y
--     llenarían la cadena con una fila diaria sin valor de auditoría. Si en la misma orden cambia un ajuste y una marca,
--     la fila entra completa (con la marca incluida en «cambios»).
--   · trg_audit_config: AFTER INSERT OR DELETE en public.config (la fila única se crea al instalar; borrarla o crearla
--     de nuevo desde el SQL Editor también queda registrado).
--
-- Qué NO cambia: audit_trigger(), audit_hash(), verificar_cadena_auditoria(), las filas ya guardadas en audit_log, la
-- RLS de config (config_read, config_write: solo el Super administrador con código escribe) ni los datos. La cadena no
-- se rompe: el disparador agrega filas nuevas por la misma función que usan las demás tablas.
--
-- Protección: antes de cambiar algo revisa que exista public.config con su columna id, que public.audit_trigger() exista
-- (una sola) y sea security definer con search_path=public, extensions, y que, si ya hay disparadores con estos nombres,
-- llamen a audit_trigger (si llaman a otra función se detiene sin cambiar nada). Todo va en una sola transacción.
-- Se puede ejecutar más de una vez (create or replace trigger, PostgreSQL 14 o superior). No cambia datos.
-- Requiere: 01 (y 14, 17, 24 y 43 para que existan las columnas de marcas; si alguna falta, la comparación la ignora).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Lectura previa: supabase/consultas/lectura_previa_52.sql.
-- Reversa: supabase/consultas/deshacer_52.sql (desactiva los dos disparadores; no borra nada).
-- =====================================================================
begin;

-- 1. Protección
do $$
declare
  v_n int;
begin
  if to_regclass('public.config') is null then
    raise exception 'No existe public.config. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'config' and column_name = 'id') then
    raise exception 'public.config no tiene la columna id que usa audit_trigger(). No se cambió nada.';
  end if;
  select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_trigger';
  if v_n <> 1 then
    raise exception 'Se esperaba una sola función public.audit_trigger y hay %. No se cambió nada.', v_n;
  end if;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
                    and p.prosecdef and p.proconfig = array['search_path=public, extensions']) then
    raise exception 'public.audit_trigger no es security definer con search_path=public, extensions. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.config'::regclass and not t.tgisinternal
                and t.tgname in ('trg_audit_config', 'trg_audit_config_upd')
                and t.tgfoid <> 'public.audit_trigger()'::regprocedure) then
    raise exception 'Ya hay un disparador trg_audit_config(_upd) en public.config que no llama a audit_trigger. No se cambió nada.';
  end if;
end $$;

-- 2. Disparadores
create or replace trigger trg_audit_config
  after insert or delete on public.config
  for each row execute function public.audit_trigger();

create or replace trigger trg_audit_config_upd
  after update on public.config
  for each row
  when ((to_jsonb(old.*) - array['respaldo_ultimo', 'respaldo_ultimo_detalle', 'resumen_ultimo', 'resumen_ultimo_detalle',
                                 'avisos_ultimo', 'avisos_ultimo_detalle'])
        is distinct from
        (to_jsonb(new.*) - array['respaldo_ultimo', 'respaldo_ultimo_detalle', 'resumen_ultimo', 'resumen_ultimo_detalle',
                                 'avisos_ultimo', 'avisos_ultimo_detalle']))
  execute function public.audit_trigger();

commit;

-- 3. Verificación (todas deben salir en true)
select
  (select count(*) from pg_trigger t
    where t.tgrelid = 'public.config'::regclass and t.tgname = 'trg_audit_config' and t.tgenabled = 'O'
      and t.tgfoid = 'public.audit_trigger()'::regprocedure) = 1                                   as disparador_alta_baja,
  (select count(*) from pg_trigger t
    where t.tgrelid = 'public.config'::regclass and t.tgname = 'trg_audit_config_upd' and t.tgenabled = 'O'
      and t.tgfoid = 'public.audit_trigger()'::regprocedure
      and pg_get_triggerdef(t.oid) like '%respaldo_ultimo%avisos_ultimo_detalle%') = 1              as disparador_cambios_con_filtro,
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
      and p.prosecdef and p.proconfig = array['search_path=public, extensions']) = 1               as audit_trigger_igual,
  (select count(*) from public.config) = 1                                                       as config_sin_cambios;
