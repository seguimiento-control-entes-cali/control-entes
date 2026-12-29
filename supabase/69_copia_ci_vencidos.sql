-- =====================================================================
-- 69 · Copia al enlace de Control Interno con los requerimientos VENCIDOS
-- Decisión de Erika (29-dic-2026): la copia diaria al enlace de Control Interno (función avisos-requerimientos, scripts 66
-- y 68) trae también los requerimientos VENCIDOS sin respuesta, con su dependencia y cuántos días lleva vencido cada uno
-- (los del mes en curso; a inicios de mes, también los de la última semana del mes anterior). A Control Interno le llega
-- cada vencido UNA sola vez por fecha límite: la función lo reserva en public.req_avisos con el tipo nuevo
-- 'copia_ci_vencido' (único por requerimiento, tipo y fecha límite, la misma regla req_avisos_unico del 66).
--
-- Qué cambia:
--   La restricción req_avisos_tipo_check (del 66: tipo in ('previo', 'vencido', 'copia_ci')) se reemplaza por una que
--   acepta los 4 tipos: 'previo', 'vencido', 'copia_ci' y 'copia_ci_vencido'. Las filas actuales cumplen las dos.
-- Qué NO cambia: ningún dato (ni req_avisos, ni config, ni requerimientos), la regla req_avisos_unico, los permisos (la app
--   solo lee req_avisos), la política, la auditoría de req_avisos, la copia de seguridad ni la tarea del 67. Las
--   dependencias siguen como estén en config.avisos_req_a_dependencias (script 68): este script no las enciende.
--
-- Una sola transacción. Se puede ejecutar más de una vez (si la restricción ya es la del 69, no la toca).
-- Requiere: el 66 (req_avisos y su restricción de tipo) y el 68 (config.avisos_req_a_dependencias). Si la restricción de
-- tipo no es ni la del 66 ni la del 69, se detiene sin cambiar nada.
-- Lleva «drop constraint» (no hay otra forma de cambiar una restricción check): el conector de Supabase lo rechaza, así
-- que se pega en el SQL Editor del panel. Primero en control-entes-prueba, después en producción.
-- =====================================================================
begin;

-- 1. Comprobaciones antes de cambiar nada -----------------------------------------------------------------------------
do $$
declare
  v_def text;
  v_n   int;
begin
  if to_regclass('public.req_avisos') is null
     or not exists (select 1 from pg_constraint where conname = 'req_avisos_unico' and conrelid = to_regclass('public.req_avisos')) then
    raise exception 'Falta ejecutar supabase/66_avisos_requerimientos.sql (tabla req_avisos). No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') then
    raise exception 'Falta ejecutar supabase/68_avisos_solo_control_interno.sql (config.avisos_req_a_dependencias). No se cambió nada.';
  end if;
  select count(*) into v_n from pg_constraint where conrelid = 'public.req_avisos'::regclass and contype = 'c';
  if v_n <> 1 then
    raise exception 'req_avisos tiene % restricciones check (se esperaba 1: req_avisos_tipo_check). No se cambió nada.', v_n;
  end if;
  select pg_get_constraintdef(oid) into v_def from pg_constraint
   where conrelid = 'public.req_avisos'::regclass and conname = 'req_avisos_tipo_check' and contype = 'c';
  if v_def is null
     or v_def not in ('CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text])))',
                      'CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text, ''copia_ci_vencido''::text])))') then
    raise exception 'La restricción req_avisos_tipo_check no es la del 66 ni la del 69 (%). No se cambió nada.', coalesce(v_def, 'no existe');
  end if;
end $$;

-- 2. La restricción con los 4 tipos (solo si todavía es la del 66) ---------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.req_avisos'::regclass and conname = 'req_avisos_tipo_check'
                    and pg_get_constraintdef(oid) like '%copia_ci_vencido%') then
    alter table public.req_avisos drop constraint req_avisos_tipo_check;
    alter table public.req_avisos add constraint req_avisos_tipo_check
      check (tipo in ('previo', 'vencido', 'copia_ci', 'copia_ci_vencido'));
  end if;
end $$;
comment on constraint req_avisos_tipo_check on public.req_avisos is 'Tipos de aviso de vencimiento de requerimientos: previo y vencido (a la dependencia), copia_ci (copia al enlace de Control Interno de lo que vence en 2 días hábiles) y copia_ci_vencido (copia al enlace de Control Interno de los vencidos sin respuesta; decisión de Erika del 29-dic-2026; script 69).';

-- 3. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if (select count(*) from pg_constraint where conrelid = 'public.req_avisos'::regclass and contype = 'c') <> 1
     or not exists (select 1 from pg_constraint
                     where conrelid = 'public.req_avisos'::regclass and conname = 'req_avisos_tipo_check' and convalidated
                       and pg_get_constraintdef(oid) = 'CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text, ''copia_ci_vencido''::text])))') then
    raise exception 'La restricción req_avisos_tipo_check no quedó como se esperaba. Se deshace todo.';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'req_avisos_unico' and conrelid = 'public.req_avisos'::regclass) then
    raise exception 'Se perdió la regla req_avisos_unico. Se deshace todo.';
  end if;
  if has_table_privilege('authenticated', 'public.req_avisos', 'insert')
     or has_table_privilege('authenticated', 'public.req_avisos', 'update')
     or has_table_privilege('authenticated', 'public.req_avisos', 'delete') then
    raise exception 'Las cuentas de la app pueden escribir en req_avisos. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from pg_constraint
           where conrelid = 'public.req_avisos'::regclass and conname = 'req_avisos_tipo_check' and convalidated
             and pg_get_constraintdef(oid) = 'CHECK ((tipo = ANY (ARRAY[''previo''::text, ''vencido''::text, ''copia_ci''::text, ''copia_ci_vencido''::text])))')
                                                                                                  as restriccion_ok,
  coalesce((select obj_description(oid, 'pg_constraint') like '%script 69%' from pg_constraint
             where conrelid = 'public.req_avisos'::regclass and conname = 'req_avisos_tipo_check'), false)  as comentario_ok,
  (select count(*) = 1 from pg_constraint where conrelid = 'public.req_avisos'::regclass and contype = 'c')
                                                                                                  as una_sola_regla_de_tipo,
  exists (select 1 from pg_constraint where conname = 'req_avisos_unico' and conrelid = 'public.req_avisos'::regclass)
                                                                                                  as unico_sigue,
  has_table_privilege('authenticated', 'public.req_avisos', 'select')
    and not has_table_privilege('authenticated', 'public.req_avisos', 'insert')                    as solo_lectura_app,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_req_avisos' and tgrelid = 'public.req_avisos'::regclass)
                                                                                                  as auditoria_sigue;
