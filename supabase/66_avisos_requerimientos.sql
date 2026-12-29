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
--   C · Copia de seguridad: respaldo_lote (la del 60) admite también req_avisos, como hizo el 60 con pm_motivos. Después
--       del 66 se vuelve a desplegar la función respaldo (supabase/functions/respaldo/index.ts), que ya la incluye; si la
--       función se despliega antes, la copia sale con el aviso «Copia SIN req_avisos». Si respaldo_lote no es la del 60
--       (60 sin ejecutar), la parte C no se hace y la verificación final lo dice (copia_con_avisos en false).
-- Qué NO hace: no cambia datos existentes ni políticas de otras tablas.
-- La tarea programada va aparte, en supabase/67_programar_avisos_requerimientos.sql (siempre creada APAGADA).
--
-- Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de Supabase rechaza.
-- Requiere: 01, 07 (correo del directorio), 17 (eventos_sistema) y 52; para la parte C, el 60. Si ya existe una tabla req_avisos distinta o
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

-- 4b. La tabla req_avisos entra en la copia de seguridad (como pm_motivos con el 60 y descargas con el 56, AD-43) --------
-- Motivo: la restauración (scripts/restaurar-respaldo.mjs) vacía y recarga las tablas de la copia; sin req_avisos, los avisos
-- ya enviados se perderían y, tras restaurar, la función volvería a avisar lo mismo (rompe la regla «nunca dos veces»), y en
-- una restauración sobre la misma base quedarían avisos de requerimientos que ya no existen. La misma respaldo_lote del 60
-- con «req_avisos» en la lista. Mismos permisos (solo service_role); solo lee.
-- Solo si respaldo_lote es la del 60 (o ya la de este script). Si es otra (el 60 aún no se ejecutó, o alguien la cambió),
-- no se toca: el resto del 66 se instala, la verificación final marca copia_con_avisos en false y la función respaldo deja
-- el aviso «Copia SIN req_avisos: falta ejecutar supabase/66_avisos_requerimientos.sql»; basta repetir el 66 después del 60.
-- Si se repite el 60 después del 66, el 60 se detiene (su guarda no reconoce esta respaldo_lote): no hace falta repetirlo.
do $do$
declare
  v_huella text := (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
                      from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)'));
begin
  if v_huella is null or v_huella not in ('e6cc851d341c46fc8a649838f8cf0d06', 'd9db29a96e66d48459f09976265306a2') then
    raise notice 'respaldo_lote no es la del 60 ni la del 66 (huella %): no se cambia; req_avisos queda fuera de la copia hasta repetir el 66 después del 60.', v_huella;
    return;
  end if;
  execute $fn$
create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  -- Solo las tablas de la copia (las mismas de supabase/functions/respaldo/index.ts; lo exige tests/respaldo.test.cjs)
  if p_tabla <> all (array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log',
      'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual',
      'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados',
      'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'descargas', 'pm_motivos',
      'req_avisos', 'eventos_sistema', 'audit_log', 'pm_restauraciones']) then
    raise exception 'La tabla % no hace parte de la copia de seguridad', p_tabla;
  end if;
  if to_regclass('public.' || quote_ident(p_tabla)) is null then
    return null; -- la tabla aún no existe (script pendiente): la copia sigue sin ella
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = p_tabla and column_name = p_orden) then
    raise exception 'La tabla % no tiene la columna %', p_tabla, p_orden;
  end if;
  if p_desde < 0 or p_cantidad not between 1 and 5000 then
    raise exception 'Lote no válido (desde %, cantidad %)', p_desde, p_cantidad;
  end if;
  execute format('select coalesce(json_agg(t order by t.%1$I), ''[]''::json)::text
                    from (select * from public.%2$I order by %1$I offset $1 limit $2) t', p_orden, p_tabla)
     into v using p_desde, p_cantidad;
  return v;
end $$;
$fn$;
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;
end $do$;

-- 5. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if has_table_privilege('authenticated', 'public.req_avisos', 'insert')
     or has_table_privilege('authenticated', 'public.req_avisos', 'update')
     or has_table_privilege('authenticated', 'public.req_avisos', 'delete')
     or has_table_privilege('anon', 'public.req_avisos', 'select') then
    raise exception 'Las cuentas de la app pueden escribir en req_avisos o anon puede leerla. Se deshace todo.';
  end if;
  -- Si este script cambió respaldo_lote, quedó exactamente como la suya y solo service_role la ejecuta
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
        from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) = 'd9db29a96e66d48459f09976265306a2'
     and (has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
       or has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
       or not has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')) then
    raise exception 'respaldo_lote quedó con permisos que no son los de la copia. Se deshace todo.';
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
                                                                                                                  as en_auditoria,
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'd9db29a96e66d48459f09976265306a2'
     from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure)
    and has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
                                                                                                                  as copia_con_avisos;
