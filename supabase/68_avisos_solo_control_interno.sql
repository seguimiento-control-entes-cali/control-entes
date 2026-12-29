-- =====================================================================
-- 68 · Aviso de vencimiento de requerimientos: por ahora SOLO al enlace de Control Interno
-- Decisión de Erika (29-dic-2026): «por ahora solo al enlace de Control Interno»: el aviso de vencimiento de requerimientos (función
-- avisos-requerimientos, script 66) se envía ÚNICAMENTE al enlace de Control Interno (config.avisos_req_copia_ci), con
-- los requerimientos que vencen en exactamente 2 días hábiles. Los correos a las dependencias (titular del directorio,
-- con copia a los Super administradores) quedan APAGADOS hasta que el Super administrador marque en Configuración
-- «Enviar también a las dependencias».
--
-- Qué agrega:
--   public.config.avisos_req_a_dependencias  boolean not null default false
--     false (por defecto) = solo la copia al enlace de Control Interno; la función no envía ni reserva los avisos
--                           «previo» ni «vencido» de las dependencias.
--     true                = lo del 66: cada dependencia con copia a los Super administradores, más la copia a CI.
--   Los cambios de config ya quedan en la auditoría (disparador del 52) y solo el Super administrador los escribe
--   (config_write del 01); la columna nueva no cambia esa política ni los permisos.
-- Qué NO hace: no cambia datos existentes (la columna nueva nace en false en la fila única), no toca req_avisos, ni la
-- copia de seguridad (config ya entra completa con select *), ni la tarea del 67.
--
-- Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de Supabase rechaza.
-- Requiere: el 66 (config.avisos_req_activo y la tabla req_avisos). Si la columna ya existe con otro tipo, sin
-- «not null» o con otro valor por defecto, se detiene sin cambiar nada.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Comprobaciones antes de cambiar nada -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.config') is null or to_regclass('public.req_avisos') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_activo') then
    raise exception 'Falta ejecutar supabase/66_avisos_requerimientos.sql (config.avisos_req_activo o req_avisos). No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias'
                and (data_type <> 'boolean' or is_nullable <> 'NO' or coalesce(column_default, '') <> 'false')) then
    raise exception 'public.config ya tiene la columna avisos_req_a_dependencias con otro tipo, nula o con otro valor por defecto. No se cambió nada.';
  end if;
end $$;

-- 2. La columna (apagada por defecto = solo Control Interno) ----------------------------------------------------------
alter table public.config add column if not exists avisos_req_a_dependencias boolean not null default false;
comment on column public.config.avisos_req_a_dependencias is 'Aviso de vencimiento de requerimientos: false (por defecto) = solo al enlace de Control Interno; true = también a cada dependencia con copia a los Super administradores (decisión de Erika del 29-dic-2026; script 68).';

-- 3. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias'
                    and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false') then
    raise exception 'La columna avisos_req_a_dependencias no quedó como se esperaba. Se deshace todo.';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.config'::regclass and not tgisinternal
                   and tgfoid = 'public.audit_trigger()'::regprocedure) then
    raise exception 'public.config no tiene el disparador de auditoría (script 52). Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias'
             and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false')            as columna_ok,
  coalesce(col_description('public.config'::regclass,
    (select attnum from pg_attribute where attrelid = 'public.config'::regclass and attname = 'avisos_req_a_dependencias')::int)
    like '%script 68%', false)                                                                    as comentario_ok,
  exists (select 1 from pg_trigger where tgrelid = 'public.config'::regclass and not tgisinternal
            and tgfoid = 'public.audit_trigger()'::regprocedure)                                    as config_auditada,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'config' and policyname = 'config_write')
                                                                                                  as solo_admin_escribe;
