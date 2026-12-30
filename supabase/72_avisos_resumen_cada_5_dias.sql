-- =====================================================================
-- 72 · Copia a Control Interno: resumen CADA 5 DÍAS (vencidos sin respuesta y ya respondidos)
-- Decisión de Erika (30-dic-2026): «envío un solo correo donde están los que no tienen respuesta y los que tienen respuesta…
-- y no todos los días… cada 5 días; solamente si se van a vencer dentro de 2 días es que se avisa». La función
-- avisos-requerimientos deja de mandar a diario los vencidos sin respuesta y los «Ya respondidos»: los manda en UN resumen
-- cada 5 días calendario desde el último resumen enviado (si ese día no es hábil, el siguiente día hábil). Lo que vence en
-- exactamente 2 días hábiles sigue saliendo el día que toca (y, si coincide con el resumen, en el mismo correo).
--
-- Qué agrega:
--   public.config.avisos_req_ultimo_resumen  date, nula, sin valor por defecto
--     Fecha de Colombia del último resumen enviado a Control Interno. Vacía = nunca hubo resumen: el primero sale el primer
--     día hábil en que corra la tarea. La escribe SOLO la función (service_role) cuando el resumen sale con vencidos o
--     respondidos.
--   Los cambios de config ya quedan en la auditoría (disparador del 52) y solo el Super administrador los escribe desde la
--   app (config_write del 01); la columna nueva no cambia esa política ni los permisos.
-- Qué NO hace: no cambia datos existentes (la columna nace vacía), no toca req_avisos (las reservas viejas
-- 'copia_ci_vencido' del 69 quedan; la función nueva ya no las crea ni las mira), ni la tarea del 67 (sigue a diario a las
-- 8:00 a. m. de lunes a viernes; la función decide si hoy toca el resumen), ni la copia de seguridad (config entra completa).
--
-- Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de Supabase rechaza.
-- Requiere: el 66 (config.avisos_req_activo y req_avisos) y el 68 (config.avisos_req_a_dependencias). Si la columna ya
-- existe con otro tipo o con valor por defecto, se detiene sin cambiar nada.
-- Orden: primero este script y DESPUÉS la función nueva (sin la columna, la función nueva solo manda lo de 2 días hábiles).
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
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') then
    raise exception 'Falta ejecutar supabase/68_avisos_solo_control_interno.sql (config.avisos_req_a_dependencias). No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen'
                and (data_type <> 'date' or is_nullable <> 'YES' or column_default is not null)) then
    raise exception 'public.config ya tiene la columna avisos_req_ultimo_resumen con otro tipo, no nula o con valor por defecto. No se cambió nada.';
  end if;
end $$;

-- 2. La columna (vacía = nunca hubo resumen) --------------------------------------------------------------------------
alter table public.config add column if not exists avisos_req_ultimo_resumen date;
comment on column public.config.avisos_req_ultimo_resumen is 'Copia a Control Interno: fecha (Colombia) del último resumen de cada 5 días con vencidos sin respuesta y ya respondidos; vacía = nunca hubo resumen. La escribe la función avisos-requerimientos (decisión de Erika del 30-dic-2026; script 72).';

-- 3. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen'
                    and data_type = 'date' and is_nullable = 'YES' and column_default is null) then
    raise exception 'La columna avisos_req_ultimo_resumen no quedó como se esperaba. Se deshace todo.';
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
           where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen'
             and data_type = 'date' and is_nullable = 'YES' and column_default is null)              as columna_ok,
  coalesce(col_description('public.config'::regclass,
    (select attnum from pg_attribute where attrelid = 'public.config'::regclass and attname = 'avisos_req_ultimo_resumen')::int)
    like '%script 72%', false)                                                                    as comentario_ok,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_a_dependencias') as sigue_el_68,
  exists (select 1 from pg_trigger where tgrelid = 'public.config'::regclass and not tgisinternal
            and tgfoid = 'public.audit_trigger()'::regprocedure)                                    as config_auditada,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'config' and policyname = 'config_write')
                                                                                                  as solo_admin_escribe;
