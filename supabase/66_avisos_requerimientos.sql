-- =====================================================================
-- 66 · Aviso diario de vencimiento de REQUERIMIENTOS (función avisos-requerimientos)
-- Decisión de Erika (20 y 28-dic-2026): los correos automáticos de vencimiento van a la dependencia responsable y al
-- Super administrador, con COPIA al enlace de Control Interno que hace seguimiento a los vencidos, SOLO de los
-- requerimientos que vencen dentro de exactamente 2 días hábiles. Las acciones de planes siguen en avisos-planes
-- (scripts 24 y 25) sin cambios. Este script NO depende del 24 (producción no lo tiene, a propósito).
--
-- Qué agrega:
--   A · Configuración (public.config, la fila única del 01):
--       avisos_req_activo        casilla de activación, APAGADA por defecto;
--       avisos_req_copia_ci      correo del enlace de Control Interno, VACÍO por defecto (vacío o @cali.gov.co; lo
--                                escribe el Super administrador en Configuración; no va en el código);
--       avisos_req_ultimo y avisos_req_ultimo_detalle: resultado del último envío.
--       Los cambios de config ya quedan en la auditoría (script 52) y solo el Super administrador los escribe
--       (config_write del 01); las columnas nuevas no cambian esa política.
--   B · Tabla public.req_avisos: un registro por aviso enviado (requerimiento, tipo «previo», «vencido» o «copia_ci» y
--       fecha límite). La regla única impide avisar dos veces lo mismo; si la fecha límite cambia (corrección del 62),
--       se avisa de nuevo. Solo la escribe la función con la llave de servicio (reserva antes de enviar y libera si el
--       correo falla); la leen el Super administrador y Control Interno. Cada fila queda en la auditoría encadenada.
--       Si el requerimiento se borra (una recarga del Excel retira un caso sembrado que ya no está abierto, 58), sus
--       avisos se van con él (on delete cascade) y quedan en la auditoría.
-- Qué NO hace: no cambia datos existentes, ni políticas de otras tablas, ni la copia de seguridad (req_avisos queda
-- fuera de la copia a propósito: es una bitácora de envíos y cada fila queda en audit_log; ver tests/respaldo.test.cjs).
-- La tarea programada va aparte, en supabase/67_programar_avisos_requerimientos.sql (siempre creada APAGADA).
--
-- Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de Supabase rechaza.
-- Requiere: 01, 07 (correo del directorio), 17 (eventos_sistema) y 52. Si ya existe una tabla req_avisos distinta o
-- una regla de config con el mismo nombre y otro texto, se detiene sin cambiar nada.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Comprobaciones antes de cambiar nada -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.config') is null or to_regclass('public.requerimientos') is null
     or to_regclass('public.dependencias') is null or to_regclass('public.audit_log') is null
     or to_regprocedure('public.audit_trigger()') is null or to_regprocedure('public.current_rol()') is null then
    raise exception 'Faltan tablas o funciones de los scripts 01 a 17. No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'config'
                and ((column_name = 'avisos_req_activo' and data_type <> 'boolean')
                  or (column_name = 'avisos_req_copia_ci' and data_type <> 'text')
                  or (column_name = 'avisos_req_ultimo' and data_type <> 'timestamp with time zone')
                  or (column_name = 'avisos_req_ultimo_detalle' and data_type <> 'text'))) then
    raise exception 'public.config ya tiene una columna del aviso de requerimientos con otro tipo. No se cambió nada.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'config_avisos_req_copia_ok' and conrelid = 'public.config'::regclass
               and pg_get_constraintdef(oid) <> 'CHECK (((avisos_req_copia_ci = ''''::text) OR (lower(avisos_req_copia_ci) ~ ''^[a-z0-9._%+-]+@cali\.gov\.co$''::text)))') then
    raise exception 'Ya existe la regla config_avisos_req_copia_ok con otro texto. No se cambió nada.';
  end if;
  if to_regclass('public.req_avisos') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'req_avisos'
             and column_name in ('id', 'requerimiento_id', 'tipo', 'fecha_limite', 'dependencia_id', 'correo', 'copia',
                                 'created_at')) <> 8 then
    raise exception 'Ya existe una tabla public.req_avisos que no es la de este script. No se cambió nada.';
  end if;
end $$;

-- 2. A · configuración (apagada y sin copia por defecto) ------------------------------------------------------------
alter table public.config add column if not exists avisos_req_activo boolean not null default false;
alter table public.config add column if not exists avisos_req_copia_ci text not null default '';
alter table public.config add column if not exists avisos_req_ultimo timestamptz;
alter table public.config add column if not exists avisos_req_ultimo_detalle text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'config_avisos_req_copia_ok' and conrelid = 'public.config'::regclass) then
    alter table public.config add constraint config_avisos_req_copia_ok
      check (avisos_req_copia_ci = '' or lower(avisos_req_copia_ci) ~ '^[a-z0-9._%+-]+@cali\.gov\.co$');
  end if;
end $$;
comment on column public.config.avisos_req_activo is 'Aviso diario de vencimiento de requerimientos: activo o no (apagado por defecto; script 66).';
comment on column public.config.avisos_req_copia_ci is 'Correo del enlace de Control Interno que recibe la copia de los requerimientos que vencen en exactamente 2 días hábiles (vacío = sin copia; script 66).';

-- 3. B · avisos enviados ----------------------------------------------------------------------------------------------
create table if not exists public.req_avisos (
  id               bigint generated always as identity primary key,
  requerimiento_id uuid not null references public.requerimientos(id) on delete cascade,
  tipo             text not null check (tipo in ('previo', 'vencido', 'copia_ci')),
  fecha_limite     date not null,
  dependencia_id   bigint references public.dependencias(id),
  correo           text not null default '',
  copia            text not null default '',
  created_at       timestamptz not null default now(),
  constraint req_avisos_unico unique (requerimiento_id, tipo, fecha_limite)
);
create index if not exists idx_req_avisos_fecha on public.req_avisos (created_at desc);
create index if not exists idx_req_avisos_dependencia on public.req_avisos (dependencia_id);
create index if not exists idx_req_avisos_limite on public.req_avisos (fecha_limite);
alter table public.req_avisos enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'req_avisos' and policyname = 'req_avisos_leer') then
    create policy req_avisos_leer on public.req_avisos for select to authenticated
      using ((select public.current_rol()) in ('admin', 'control_interno'));
  end if;
end $$;
revoke all on public.req_avisos from public, anon, authenticated;
grant select on public.req_avisos to authenticated;
-- La función escribe con la llave de servicio (supabase/functions/avisos-requerimientos/index.ts): service_role conserva
-- los permisos que Supabase le da por defecto a toda tabla nueva (igual que pm_avisos del 24).

-- 4. Auditoría: cada aviso registrado (y cada reserva liberada si el correo falla) queda en la cadena ------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_req_avisos' and tgrelid = 'public.req_avisos'::regclass) then
    create trigger trg_audit_req_avisos after insert or delete on public.req_avisos
      for each row execute function public.audit_trigger();
  end if;
end $$;

-- 5. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if has_table_privilege('authenticated', 'public.req_avisos', 'insert')
     or has_table_privilege('authenticated', 'public.req_avisos', 'update')
     or has_table_privilege('authenticated', 'public.req_avisos', 'delete')
     or has_table_privilege('anon', 'public.req_avisos', 'select') then
    raise exception 'Las cuentas de la app pueden escribir en req_avisos o anon puede leerla. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'config'
      and column_name in ('avisos_req_activo', 'avisos_req_copia_ci', 'avisos_req_ultimo', 'avisos_req_ultimo_detalle')) = 4
                                                                                                                  as configuracion_ok,
  exists (select 1 from pg_constraint where conname = 'config_avisos_req_copia_ok' and conrelid = 'public.config'::regclass)
                                                                                                                  as copia_solo_cali,
  to_regclass('public.req_avisos') is not null
    and exists (select 1 from pg_constraint where conname = 'req_avisos_unico' and conrelid = 'public.req_avisos'::regclass)
                                                                                                                  as tabla_sin_duplicados,
  (select relrowsecurity from pg_class where oid = 'public.req_avisos'::regclass)                                as rls_activo,
  has_table_privilege('authenticated', 'public.req_avisos', 'select')
    and not has_table_privilege('authenticated', 'public.req_avisos', 'insert')
    and not has_table_privilege('anon', 'public.req_avisos', 'select')                                           as solo_lectura_app,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_req_avisos' and tgrelid = 'public.req_avisos'::regclass)
                                                                                                                  as en_auditoria;
