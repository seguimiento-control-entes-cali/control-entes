-- =====================================================================
-- INSTALADOR COMPLETO · Control de Entes · Alcaldía de Santiago de Cali
-- GENERADO por scripts/generar-instalador.mjs: no editar a mano; editar los scripts y volver a generarlo.
-- Contiene, en orden: 01, 02, 03, 04, 05, 06, 07, 08, 09, 10, 12, 13, 14, 16, 17, 18, 19, 20, 22, 23, 24, 26, 27, 28, 29, 30, 31, 32, 33, 34, 36, 37, 39, 40, 41, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 58, 60, 61, 62, 63, 64, 65, 66, 68, 69, 70, 71, 72.
-- No contiene: 11 (datos reales), 15 (ya no hace nada), 21 (programa tareas), 25 (programa tareas), 38 (programa tareas), 42 (necesita el secreto de Vault), 57 (completa datos de una base en uso), 67 (programa tareas).
-- Ejecutar UNA sola vez en el SQL Editor de un proyecto de Supabase VACÍO. Va en una sola transacción: si algo
-- falla, no queda nada instalado. No trae datos reales: solo los catálogos de entes y dependencias (02).
-- Al final, la verificación: tablas_faltantes debe ser 0 y funciones_ok true.
-- =====================================================================
begin;

-- >>>>>>>>>>>>>>>>>>>> 01_schema.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- CONTROL DE ENTES · Alcaldía de Santiago de Cali
-- Esquema completo para Supabase (ejecutar una sola vez en SQL Editor)
--
-- CAPA 1  Roles y políticas (RLS)            -> profiles, current_rol(), policies
-- CAPA 2  Auditoría inmutable SHA-256        -> audit_log, audit_trigger(), verificar_cadena_auditoria()
-- CAPA 3  Validación y anti-duplicados       -> UNIQUE + cerrar_requerimiento()
-- CAPA 4  Riesgo por vencimiento y escalamiento -> v_requerimientos (semáforo), escalar_requerimiento()
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id                   int primary key default 1 check (id = 1),
  dias_rojo            int  not null default 5 check (dias_rojo between 1 and 30),
  correo_disciplinario text not null default ''
);
insert into public.config (id) values (1) on conflict do nothing;

create table if not exists public.entes (
  id         bigint generated always as identity primary key,
  nombre     text not null unique,
  sigla      text not null default '',
  tipo       text not null default 'Otro',
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.dependencias (
  id                bigint generated always as identity primary key,
  nombre            text not null unique,
  secretario_nombre text not null default '',
  correo            text not null default '',
  telefono          text not null default '',
  activo            boolean not null default true,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- CAPA 1 · Perfiles y roles
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id             uuid primary key references auth.users(id) on delete cascade,
  email          text,
  nombre         text,
  rol            text not null default 'enlace'
                 check (rol in ('admin','alcalde','secretario','enlace','control_interno')),
  dependencia_id bigint references public.dependencias(id),
  activo         boolean not null default false,
  created_at     timestamptz not null default now()
);

-- Toda cuenta nueva nace como 'enlace'. Solo queda ACTIVA si usa correo @cali.gov.co.
-- Un admin puede activar cuentas con otro dominio manualmente.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, nombre, activo)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    lower(new.email) like '%@cali.gov.co'
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.current_rol()
returns text language sql stable security definer set search_path = public as $$
  select rol from public.profiles where id = auth.uid() and activo
$$;

create or replace function public.current_dep()
returns bigint language sql stable security definer set search_path = public as $$
  select dependencia_id from public.profiles where id = auth.uid() and activo
$$;

-- ---------------------------------------------------------------------
-- Requerimientos
-- ---------------------------------------------------------------------
create table if not exists public.requerimientos (
  id              uuid primary key default gen_random_uuid(),
  radicado        text not null,
  vigencia        int  not null,
  ente_id         bigint not null references public.entes(id),
  dependencia_id  bigint not null references public.dependencias(id),
  asunto          text not null check (length(trim(asunto)) > 3),
  fecha_radicacion date not null default current_date,
  fecha_limite    date not null,
  estado          text not null default 'abierto' check (estado in ('abierto','cerrado')),
  orfeo_salida    text,
  fecha_cierre    date,
  soporte_path    text,
  soporte_hash    text,
  escalado_at     timestamptz,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),

  -- CAPA 3 · anti-duplicados a nivel de base de datos
  constraint requerimientos_radicado_unq unique (radicado),
  constraint requerimientos_orfeo_unq    unique (orfeo_salida),
  constraint requerimientos_radicado_fmt check (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$'),
  constraint requerimientos_limite_ok    check (fecha_limite >= fecha_radicacion),
  constraint requerimientos_cierre_ok    check (
    (estado = 'abierto' and orfeo_salida is null and fecha_cierre is null)
    or
    (estado = 'cerrado' and orfeo_salida ~ '^[0-9]{10,20}$' and fecha_cierre is not null)
  )
);
create index if not exists idx_req_vigencia on public.requerimientos (vigencia, estado, fecha_limite);
create index if not exists idx_req_dep      on public.requerimientos (dependencia_id);

-- CAPA 4 · semáforo calculado por vencimiento (umbral configurable en public.config)
-- Se recrea (no solo "replace"): el script 12 agrega columnas a requerimientos y la vista usa r.*
drop view if exists public.v_requerimientos;
create view public.v_requerimientos with (security_invoker = true) as
select
  r.*,
  e.nombre as ente,
  e.sigla  as ente_sigla,
  d.nombre as dependencia,
  (r.fecha_limite - current_date) as dias_restantes,
  case
    when r.estado = 'cerrado' then 'verde'
    when (r.fecha_limite - current_date) <= (select dias_rojo from public.config where id = 1) then 'rojo'
    else 'amarillo'
  end as semaforo
from public.requerimientos r
join public.entes e        on e.id = r.ente_id
join public.dependencias d on d.id = r.dependencia_id;

create table if not exists public.alertas_log (
  id                bigint generated always as identity primary key,
  requerimiento_id  uuid not null references public.requerimientos(id),
  canal             text not null check (canal in ('whatsapp','correo','registro','disciplinario')),
  enviado_por       uuid default auth.uid(),
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- CAPA 2 · Auditoría inmutable (cadena de custodia SHA-256)
-- Cada fila incluye el hash de la fila anterior: alterar o borrar cualquier
-- registro rompe la cadena y verificar_cadena_auditoria() lo detecta.
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  tabla       text not null,
  registro_id text not null,
  accion      text not null,
  usuario     text not null,
  payload     jsonb not null,
  cambios     jsonb not null default '{}',   -- en UPDATE: {campo: {de: valor anterior, a: valor nuevo}}
  prev_hash   text not null,
  hash        text not null,
  created_at  timestamptz not null default now()
);

create or replace function public.audit_hash(
  p_prev text, p_tabla text, p_accion text, p_registro text,
  p_usuario text, p_ts timestamptz, p_payload jsonb, p_cambios jsonb default '{}'
) returns text language sql immutable set search_path = public, extensions as $$
  select encode(
    extensions.digest(
      p_prev || '|' || p_tabla || '|' || p_accion || '|' || p_registro || '|' || p_usuario || '|' ||
      to_char(p_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '|' || p_payload::text || '|' || p_cambios::text,
      'sha256'),
    'hex')
$$;

create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev    text;
  v_payload jsonb;
  v_cambios jsonb := '{}'::jsonb;
  v_id      text;
  v_user    text := coalesce(auth.uid()::text, 'sistema');
  v_ts      timestamptz := date_trunc('microseconds', clock_timestamp());
begin
  perform pg_advisory_xact_lock(727001);   -- serializa la cadena
  select hash into v_prev from public.audit_log order by id desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));

  if tg_op = 'DELETE' then
    v_payload := to_jsonb(old);  v_id := old.id::text;
  else
    v_payload := to_jsonb(new);  v_id := new.id::text;
  end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'a', n.value)), '{}'::jsonb)
      into v_cambios
      from jsonb_each(to_jsonb(new)) n
      left join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where n.value is distinct from o.value;
  end if;

  insert into public.audit_log (tabla, registro_id, accion, usuario, payload, cambios, prev_hash, hash, created_at)
  values (tg_table_name, v_id, tg_op, v_user, v_payload, v_cambios, v_prev,
          public.audit_hash(v_prev, tg_table_name, tg_op, v_id, v_user, v_ts, v_payload, v_cambios), v_ts);

  return coalesce(new, old);
end $$;

create or replace function public.audit_block_changes()
returns trigger language plpgsql as $$
begin
  raise exception 'La pista de auditoría es inmutable: no se permite % sobre audit_log', tg_op;
end $$;

drop trigger if exists trg_audit_immutable on public.audit_log;
create trigger trg_audit_immutable
  before update or delete on public.audit_log
  for each row execute function public.audit_block_changes();

drop trigger if exists trg_audit_immutable_trunc on public.audit_log;
create trigger trg_audit_immutable_trunc
  before truncate on public.audit_log
  for each statement execute function public.audit_block_changes();

drop trigger if exists trg_audit_req on public.requerimientos;
create trigger trg_audit_req after insert or update or delete on public.requerimientos
  for each row execute function public.audit_trigger();

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles after update or delete on public.profiles
  for each row execute function public.audit_trigger();

drop trigger if exists trg_audit_alertas on public.alertas_log;
create trigger trg_audit_alertas after insert on public.alertas_log
  for each row execute function public.audit_trigger();

drop trigger if exists trg_audit_entes on public.entes;
create trigger trg_audit_entes after insert or update on public.entes
  for each row execute function public.audit_trigger();

drop trigger if exists trg_audit_deps on public.dependencias;
create trigger trg_audit_deps after insert or update on public.dependencias
  for each row execute function public.audit_trigger();

create or replace function public.verificar_cadena_auditoria()
returns table (ok boolean, total bigint, primer_id_roto bigint)
language plpgsql security definer set search_path = public, extensions as $$
declare
  r      record;
  v_prev text := repeat('0', 64);
  v_calc text;
  n      bigint := 0;
begin
  if public.current_rol() is null then
    raise exception 'Sin permiso';
  end if;
  for r in select * from public.audit_log order by id loop
    n := n + 1;
    v_calc := public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios);
    if r.prev_hash <> v_prev or r.hash <> v_calc then
      return query select false, n, r.id;
      return;
    end if;
    v_prev := r.hash;
  end loop;
  return query select true, n, null::bigint;
end $$;

-- ---------------------------------------------------------------------
-- CAPA 3 · Cierre de requerimiento con validación (servidor)
-- ---------------------------------------------------------------------
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if v_rol not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol <> 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > current_date then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;

  begin
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;

-- ---------------------------------------------------------------------
-- CAPA 4 · Escalamiento
-- ---------------------------------------------------------------------
create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_rol(), '') not in ('admin','alcalde','control_interno','enlace') then
    raise exception 'Tu rol no puede escalar alertas';
  end if;
  if not exists (select 1 from public.requerimientos where id = p_id and estado = 'abierto') then
    raise exception 'El requerimiento no existe o ya está cerrado';
  end if;
  insert into public.alertas_log (requerimiento_id, canal) values (p_id, p_canal);
  update public.requerimientos set escalado_at = now() where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- CAPA 1 · Row Level Security
-- ---------------------------------------------------------------------
alter table public.config         enable row level security;
alter table public.entes          enable row level security;
alter table public.dependencias   enable row level security;
alter table public.profiles       enable row level security;
alter table public.requerimientos enable row level security;
alter table public.alertas_log    enable row level security;
alter table public.audit_log      enable row level security;

-- Lectura de catálogos y configuración: cualquier usuario activo
create policy config_read  on public.config        for select to authenticated using (public.current_rol() is not null);
create policy config_write on public.config        for update to authenticated using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');
create policy entes_read   on public.entes         for select to authenticated using (public.current_rol() is not null);
create policy entes_ins    on public.entes         for insert to authenticated with check (public.current_rol() = 'admin');
create policy entes_upd    on public.entes         for update to authenticated using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');
create policy deps_read    on public.dependencias  for select to authenticated using (public.current_rol() is not null);
create policy deps_ins     on public.dependencias  for insert to authenticated with check (public.current_rol() = 'admin');
create policy deps_upd     on public.dependencias  for update to authenticated using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');

-- Perfiles: cada quien ve el suyo; admin y control interno ven todos; solo admin modifica
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_rol() in ('admin','control_interno'));
create policy profiles_upd  on public.profiles for update to authenticated
  using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');

-- Requerimientos: secretario/enlace solo ven su dependencia. Nadie borra. El cierre es vía cerrar_requerimiento().
create policy req_read on public.requerimientos for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep())
);
create policy req_ins on public.requerimientos for insert to authenticated with check (
  public.current_rol() = 'admin'
  or (public.current_rol() = 'enlace' and dependencia_id = public.current_dep())
);
create policy req_upd on public.requerimientos for update to authenticated
  using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');

-- Alertas y auditoría: solo lectura para roles de supervisión
create policy alertas_read on public.alertas_log for select to authenticated
  using (public.current_rol() in ('admin','alcalde','control_interno'));
create policy audit_read on public.audit_log for select to authenticated
  using (public.current_rol() in ('admin','alcalde','control_interno'));

revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
revoke all on public.alertas_log from anon, authenticated;
grant select on public.alertas_log to authenticated;
revoke execute on all functions in schema public from anon;

grant usage on schema public to authenticated;
grant select, insert, update on public.entes, public.dependencias, public.requerimientos to authenticated;
grant select, update on public.profiles, public.config to authenticated;
grant select on public.v_requerimientos to authenticated;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;
grant execute on function public.escalar_requerimiento(uuid, text) to authenticated;
grant execute on function public.verificar_cadena_auditoria() to authenticated;
grant execute on function public.current_rol(), public.current_dep() to authenticated;

-- ---------------------------------------------------------------------
-- Almacenamiento privado de soportes PDF
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('soportes', 'soportes', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy soportes_read on storage.objects for select to authenticated
  using (bucket_id = 'soportes' and public.current_rol() is not null);
create policy soportes_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'soportes' and public.current_rol() in ('admin','secretario','enlace'));

-- >>>>>>>>>>>>>>>>>>>> 02_seed.sql <<<<<<<<<<<<<<<<<<<<
-- Catálogos iniciales (ejecutar después de 01_schema.sql).
-- Los nombres de dependencias y entes son los mismos del histórico 2024-2026 para que el alcance por dependencia funcione.

insert into public.entes (nombre, sigla, tipo) values
  ('Contraloría General de Santiago de Cali', 'CGSC', 'Fiscal'),
  ('Contraloría General de la República', 'CGR', 'Fiscal'),
  ('Contraloría de Bogotá D.C', 'CB', 'Fiscal'),
  ('Defensoría del Pueblo', 'DP', 'Ministerio Público'),
  ('Otro', '', 'Otro'),
  ('Personería Municipal Santiago de Cali', 'PMC', 'Ministerio Público'),
  ('Personería de Bogotá D.C', 'PB', 'Ministerio Público'),
  ('Procuraduría General de la Nación', 'PGN', 'Ministerio Público'),
  ('Procuraduría Provincial de Cali', 'PPC', 'Ministerio Público'),
  ('Procuraduría Regional del Valle', 'PRV', 'Ministerio Público')
on conflict (nombre) do nothing;

insert into public.dependencias (nombre) values
  ('Departamento Administrativo de Contratación Pública'),
  ('Departamento Administrativo de Control Disciplinario Interno'),
  ('Departamento Administrativo de Control Interno'),
  ('Departamento Administrativo de Desarrollo e Innovación Institucional'),
  ('Departamento Administrativo de Gestión Jurídica Pública'),
  ('Departamento Administrativo de Gestión del Medio Ambiente (DAGMA)'),
  ('Departamento Administrativo de Hacienda Municipal'),
  ('Departamento Administrativo de Planeación Municipal'),
  ('Departamento Administrativo de Tecnologías de la Información y las Comunicaciones'),
  ('Oficina de la Secretaría Privada y Despacho del Alcalde'),
  ('Secretaría de Bienestar Social'),
  ('Secretaría de Cultura'),
  ('Secretaría de Desarrollo Económico'),
  ('Secretaría de Desarrollo Territorial y Participación Ciudadana'),
  ('Secretaría de Educación'),
  ('Secretaría de Gestión del Riesgo de Emergencias y Desastres'),
  ('Secretaría de Gobierno'),
  ('Secretaría de Infraestructura'),
  ('Secretaría de Movilidad'),
  ('Secretaría de Paz y Cultura Ciudadana'),
  ('Secretaría de Salud Pública'),
  ('Secretaría de Seguridad y Justicia'),
  ('Secretaría de Turismo'),
  ('Secretaría de Vivienda Social y Hábitat'),
  ('Secretaría del Deporte y la Recreación'),
  ('Teatro Municipal Enrique Buenaventura'),
  ('Unidad Administrativa Especial Estudios Takeshima'),
  ('Unidad Administrativa Especial de Gestión de Bienes y Servicios'),
  ('Unidad Administrativa Especial de Protección Animal'),
  ('Unidad Administrativa Especial de Servicios Públicos Municipales')
on conflict (nombre) do nothing;

-- >>>>>>>>>>>>>>>>>>>> 03_historico.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- Histórico de requerimientos 2024-2026 (cargado desde los Excel de control)
-- Ejecutar después de 01_schema.sql. Luego importar historico_requerimientos.csv
-- desde Table Editor > historico_requerimientos > Insert > Import data from CSV.
-- =====================================================================

create table if not exists public.historico_requerimientos (
  id                     bigint generated always as identity primary key,
  vigencia               int  not null,
  radicacion_ente        text,
  ente                   text,
  orfeo_entrada          text,
  fecha_recibo           date,
  organismo              text not null,
  tipo_organismo         text,
  asunto                 text,
  termino_dias_habiles   int,
  fecha_maxima           date,
  orfeo_respuesta        text,
  fecha_respuesta        date,
  respondio              text check (respondio in ('Sí','No','No aplica')),
  tardia                 text check (tardia in ('Sí','No','No aplica')),
  oportunidad            text not null check (oportunidad in
                           ('A tiempo','Tardía','Sin respuesta (vencida)','Pendiente en término',
                            'Respondida (sin fecha para medir)','No requiere respuesta')),
  retraso_dias_habiles   int,
  dias_habiles_responder int,
  estado_excel           text,
  observaciones          text,
  fila_excel             int
);
create index if not exists idx_hist_org on public.historico_requerimientos (organismo, vigencia);

-- Nombre de la dependencia del usuario (debe coincidir con la columna organismo).
create or replace function public.current_dep_name()
returns text language sql stable security definer set search_path = public as $$
  select d.nombre from public.profiles p join public.dependencias d on d.id = p.dependencia_id
  where p.id = auth.uid() and p.activo
$$;
grant execute on function public.current_dep_name() to authenticated;

alter table public.historico_requerimientos enable row level security;
-- El Alcalde, el administrador y Control Interno ven todo; secretarios y enlaces solo su dependencia.
create policy hist_read on public.historico_requerimientos for select to authenticated
  using (
    public.current_rol() in ('admin','alcalde','control_interno')
    or (public.current_rol() in ('secretario','enlace') and organismo = public.current_dep_name())
  );
revoke all on public.historico_requerimientos from anon;
grant select on public.historico_requerimientos to authenticated;

-- Ranking de cumplimiento por organismo y vigencia.
-- Semáforo: verde < 20% de incumplimiento, rojo >= 40%, mínimo 10 casos evaluados.
create or replace view public.v_cumplimiento_organismo with (security_invoker = true) as
select
  organismo,
  vigencia,
  count(*) filter (where oportunidad = 'A tiempo')                                   as a_tiempo,
  count(*) filter (where oportunidad = 'Tardía')                                     as tardias,
  count(*) filter (where oportunidad = 'Sin respuesta (vencida)')                    as sin_respuesta,
  count(*) filter (where oportunidad in ('Tardía','Sin respuesta (vencida)'))        as incumplimientos,
  count(*) filter (where oportunidad in ('A tiempo','Tardía','Sin respuesta (vencida)')) as evaluables,
  round(100.0 * count(*) filter (where oportunidad in ('Tardía','Sin respuesta (vencida)'))
        / nullif(count(*) filter (where oportunidad in ('A tiempo','Tardía','Sin respuesta (vencida)')), 0), 1) as pct_incumplimiento,
  case
    when count(*) filter (where oportunidad in ('A tiempo','Tardía','Sin respuesta (vencida)')) < 10 then 'MUESTRA INSUFICIENTE'
    when 1.0 * count(*) filter (where oportunidad in ('Tardía','Sin respuesta (vencida)'))
         / count(*) filter (where oportunidad in ('A tiempo','Tardía','Sin respuesta (vencida)')) >= 0.40 then 'ROJO'
    when 1.0 * count(*) filter (where oportunidad in ('Tardía','Sin respuesta (vencida)'))
         / count(*) filter (where oportunidad in ('A tiempo','Tardía','Sin respuesta (vencida)')) < 0.20 then 'VERDE'
    else 'AMARILLO'
  end as semaforo
from public.historico_requerimientos
where tipo_organismo <> 'Otro'
group by organismo, vigencia;
grant select on public.v_cumplimiento_organismo to authenticated;

-- >>>>>>>>>>>>>>>>>>>> 04_directorio_notificaciones.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- Directorio del gabinete (solo secretarios y directores) y bitácora de notificaciones.
-- Ejecutar después de 03_historico.sql. Luego importar datos_privados/directorio_gabinete.csv
-- en la tabla directorio (Table Editor > Insert > Import data from CSV).
-- =====================================================================

create table if not exists public.directorio (
  id         bigint generated always as identity primary key,
  organismo  text not null,
  cargo      text not null,
  nombre     text not null default '',
  telefono   text not null default '' check (telefono = '' or telefono ~ '^57[0-9]{10}$'),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (organismo, cargo)
);

create table if not exists public.notificaciones (
  id           bigint generated always as identity primary key,
  organismo    text not null,
  destinatario text not null default '',
  telefono     text not null default '',
  plantilla    text not null,
  n_items      int  not null default 0,
  canal        text not null default 'whatsapp' check (canal in ('whatsapp')),
  mensaje      text not null,
  enviado_por  uuid default auth.uid(),
  created_at   timestamptz not null default now()
);
create index if not exists idx_notif_org on public.notificaciones (organismo, created_at desc);

alter table public.directorio     enable row level security;
alter table public.notificaciones enable row level security;

-- Directorio: supervisión ve todo; secretarios y enlaces solo el de su dependencia; escribe admin y alcalde.
create policy dir_read on public.directorio for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and organismo = public.current_dep_name()));
create policy dir_ins on public.directorio for insert to authenticated with check (public.current_rol() in ('admin','alcalde'));
create policy dir_upd on public.directorio for update to authenticated using (public.current_rol() in ('admin','alcalde')) with check (public.current_rol() in ('admin','alcalde'));

-- Notificaciones: la bitácora no se edita ni se borra.
create policy notif_read on public.notificaciones for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and organismo = public.current_dep_name()));
create policy notif_ins on public.notificaciones for insert to authenticated with check (public.current_rol() in ('admin','alcalde','control_interno'));

revoke all on public.directorio, public.notificaciones from anon;
grant select, insert, update on public.directorio to authenticated;
grant select, insert on public.notificaciones to authenticated;

-- Trazabilidad en la cadena de auditoría SHA-256
drop trigger if exists trg_audit_dir on public.directorio;
create trigger trg_audit_dir after insert or update on public.directorio for each row execute function public.audit_trigger();
drop trigger if exists trg_audit_notif on public.notificaciones;
create trigger trg_audit_notif after insert on public.notificaciones for each row execute function public.audit_trigger();

-- >>>>>>>>>>>>>>>>>>>> 05_actividad_informes.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- Actividad del equipo e informes generados. Ejecutar después de 04_directorio_notificaciones.sql.
-- =====================================================================

-- Quién ingresó y cuándo (solo se inserta; no se edita).
create table if not exists public.accesos (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists idx_accesos_user on public.accesos (user_id, created_at desc);

-- Informes ejecutivos generados desde la aplicación (con la huella SHA-256 de los datos usados).
create table if not exists public.informes (
  id          bigint generated always as identity primary key,
  generado_por uuid not null default auth.uid(),
  alcance     text not null,                  -- 'Todas las dependencias' o el nombre de la dependencia
  vigencias   text not null,
  corte       date,
  n_registros int  not null default 0,
  huella      text not null,
  created_at  timestamptz not null default now()
);

alter table public.accesos  enable row level security;
alter table public.informes enable row level security;

create policy acc_ins on public.accesos for insert to authenticated with check (user_id = auth.uid() and public.current_rol() is not null);
create policy acc_read on public.accesos for select to authenticated using (public.current_rol() in ('admin','alcalde','control_interno') or user_id = auth.uid());
create policy inf_ins on public.informes for insert to authenticated with check (generado_por = auth.uid() and public.current_rol() is not null);
create policy inf_read on public.informes for select to authenticated using (public.current_rol() in ('admin','alcalde','control_interno') or generado_por = auth.uid());

-- El Alcalde también puede ver las cuentas (para el panel de actividad).
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_rol() in ('admin','alcalde','control_interno'));

revoke all on public.accesos, public.informes from anon;
grant select, insert on public.accesos, public.informes to authenticated;

drop trigger if exists trg_audit_informes on public.informes;
create trigger trg_audit_informes after insert on public.informes for each row execute function public.audit_trigger();

-- >>>>>>>>>>>>>>>>>>>> 06_directorio_validaciones.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 06 · Directorio del gabinete sin errores para WhatsApp
-- Ejecutar después de 05_actividad_informes.sql.
--
-- Garantiza en el servidor (no solo en la app) que:
--   1. Cada responsable queda amarrado a una dependencia que existe, con el
--      nombre oficial exacto (corrige tildes, mayúsculas y espacios).
--   2. El nombre va completo (al menos nombres y apellidos) si hay celular.
--   3. El celular es colombiano (57 + 10 dígitos que inician en 3) y no se
--      repite entre dos responsables.
-- Además crea la vista v_directorio_verificacion para revisar cruces
-- entre dependencias, histórico y directorio antes de salir a producción.
-- =====================================================================

-- Llave normalizada: sin tildes, minúsculas, sin paréntesis ni signos.
create or replace function public.org_key(t text)
returns text language sql immutable as $$
  select trim(regexp_replace(regexp_replace(regexp_replace(
           translate(lower(coalesce(t,'')),'áéíóúüñàèìòù','aeiouunaeiou'),
         '\(.*?\)',' ','g'),'[^a-z0-9 ]',' ','g'),'\s+',' ','g'))
$$;

-- Nombre oficial de una dependencia a partir de cualquier variante escrita.
create or replace function public.org_oficial(t text)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select h.organismo from public.historico_requerimientos h where public.org_key(h.organismo) = public.org_key(t) limit 1),
    (select d.nombre from public.dependencias d where public.org_key(d.nombre) = public.org_key(t) limit 1))
$$;

create or replace function public.directorio_validar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_of text;
begin
  new.organismo := regexp_replace(trim(new.organismo),'\s+',' ','g');
  new.cargo     := regexp_replace(trim(new.cargo),'\s+',' ','g');
  new.nombre    := regexp_replace(trim(coalesce(new.nombre,'')),'\s+',' ','g');
  new.telefono  := regexp_replace(coalesce(new.telefono,''),'\D','','g');
  if new.telefono ~ '^3[0-9]{9}$' then new.telefono := '57' || new.telefono; end if;

  v_of := public.org_oficial(new.organismo);
  if v_of is null then
    raise exception 'La dependencia "%" no existe. Usa el nombre oficial de la lista de dependencias.', new.organismo;
  end if;
  new.organismo := v_of;

  if new.telefono <> '' and new.telefono !~ '^573[0-9]{9}$' then
    raise exception 'El celular debe tener 10 dígitos e iniciar en 3.';
  end if;
  if new.telefono <> '' and array_length(regexp_split_to_array(new.nombre,' '),1) < 2 then
    raise exception 'Escribe el nombre completo del responsable (nombres y apellidos).';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_dir_validar on public.directorio;
create trigger trg_dir_validar before insert or update on public.directorio
  for each row execute function public.directorio_validar();

-- Un mismo celular no puede quedar en dos dependencias.
create unique index if not exists ux_directorio_telefono on public.directorio (telefono) where telefono <> '';

-- Normaliza lo que ya esté cargado (dispara el trigger sobre cada fila).
update public.directorio set organismo = organismo;

-- Vista de verificación: ejecutar  select * from public.v_directorio_verificacion;
-- Debe devolver cero filas antes de salir a producción.
create or replace view public.v_directorio_verificacion with (security_invoker = true) as
  select 'Dependencia sin responsable en el directorio' as problema, h.organismo as dependencia, null::text as detalle
    from (select distinct organismo from public.historico_requerimientos
          where tipo_organismo in ('Secretaría','Departamento','UAE','Despacho')) h
   where not exists (select 1 from public.directorio d where public.org_key(d.organismo) = public.org_key(h.organismo))
  union all
  select 'Responsable sin celular válido', d.organismo, d.cargo || ' · ' || coalesce(nullif(d.nombre,''),'sin nombre')
    from public.directorio d where d.telefono !~ '^573[0-9]{9}$'
  union all
  select 'Responsable sin nombre completo', d.organismo, d.cargo
    from public.directorio d where array_length(regexp_split_to_array(trim(d.nombre),'\s+'),1) < 2 or trim(d.nombre) = ''
  union all
  select 'Cuenta de secretario o enlace cuya dependencia no coincide con el histórico', dp.nombre, p.email
    from public.profiles p join public.dependencias dp on dp.id = p.dependencia_id
   where p.rol in ('secretario','enlace')
     and not exists (select 1 from public.historico_requerimientos h where h.organismo = dp.nombre);
revoke all on public.v_directorio_verificacion from anon;
grant select on public.v_directorio_verificacion to authenticated;

-- >>>>>>>>>>>>>>>>>>>> 07_correo_institucional.sql <<<<<<<<<<<<<<<<<<<<
-- 07 · Notificación por correo institucional (Google Workspace @cali.gov.co)
-- Ejecutar después de 06. Se puede ejecutar varias veces sin error.
--   1. Agrega el correo institucional de cada secretario o director al directorio.
--   2. Solo acepta correos @cali.gov.co (corrige mayúsculas y espacios).
--   3. La bitácora de notificaciones registra el canal (WhatsApp o correo)
--      y la dirección a la que se envió.

alter table public.directorio add column if not exists correo text not null default '';
alter table public.directorio drop constraint if exists directorio_correo_check;
alter table public.directorio add constraint directorio_correo_check
  check (correo = '' or correo ~ '^[a-z0-9._%+-]+@cali\.gov\.co$');

alter table public.notificaciones add column if not exists correo text not null default '';
alter table public.notificaciones drop constraint if exists notificaciones_canal_check;
alter table public.notificaciones add constraint notificaciones_canal_check
  check (canal in ('whatsapp','correo'));

create or replace function public.directorio_validar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_of text;
begin
  new.organismo := regexp_replace(trim(new.organismo),'\s+',' ','g');
  new.cargo     := regexp_replace(trim(new.cargo),'\s+',' ','g');
  new.nombre    := regexp_replace(trim(coalesce(new.nombre,'')),'\s+',' ','g');
  new.telefono  := regexp_replace(coalesce(new.telefono,''),'\D','','g');
  new.correo    := lower(regexp_replace(coalesce(new.correo,''),'\s','','g'));
  if new.telefono ~ '^3[0-9]{9}$' then new.telefono := '57' || new.telefono; end if;

  v_of := public.org_oficial(new.organismo);
  if v_of is null then
    raise exception 'La dependencia "%" no existe. Usa el nombre oficial de la lista de dependencias.', new.organismo;
  end if;
  new.organismo := v_of;

  if new.telefono <> '' and new.telefono !~ '^573[0-9]{9}$' then
    raise exception 'El celular debe tener 10 dígitos e iniciar en 3.';
  end if;
  if new.correo <> '' and new.correo !~ '^[a-z0-9._%+-]+@cali\.gov\.co$' then
    raise exception 'El correo debe ser institucional (@cali.gov.co).';
  end if;
  if (new.telefono <> '' or new.correo <> '') and array_length(regexp_split_to_array(new.nombre,' '),1) < 2 then
    raise exception 'Escribe el nombre completo del responsable (nombres y apellidos).';
  end if;
  new.updated_at := now();
  return new;
end $$;

-- Un mismo correo no puede quedar en dos dependencias.
create unique index if not exists ux_directorio_correo on public.directorio (correo) where correo <> '';

-- Verificación ampliada: también señala responsables sin correo institucional.
create or replace view public.v_directorio_verificacion with (security_invoker = true) as
  select 'Dependencia sin responsable en el directorio' as problema, h.organismo as dependencia, null::text as detalle
    from (select distinct organismo from public.historico_requerimientos
          where tipo_organismo in ('Secretaría','Departamento','UAE','Despacho')) h
   where not exists (select 1 from public.directorio d where public.org_key(d.organismo) = public.org_key(h.organismo))
  union all
  select 'Responsable sin celular válido', d.organismo, d.cargo || ' · ' || coalesce(nullif(d.nombre,''),'sin nombre')
    from public.directorio d where d.telefono !~ '^573[0-9]{9}$'
  union all
  select 'Responsable sin correo institucional', d.organismo, d.cargo || ' · ' || coalesce(nullif(d.nombre,''),'sin nombre')
    from public.directorio d where d.correo = ''
  union all
  select 'Responsable sin nombre completo', d.organismo, d.cargo
    from public.directorio d where array_length(regexp_split_to_array(trim(d.nombre),'\s+'),1) < 2 or trim(d.nombre) = '';
revoke all on public.v_directorio_verificacion from anon;
grant select on public.v_directorio_verificacion to authenticated;

-- >>>>>>>>>>>>>>>>>>>> 08_cruces_temas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 08 · Cruces y temas
-- Ejecutar después de 07_correo_institucional.sql (o al final del instalador).
--
-- La clasificación automática por tema y la detección de cruces se calculan
-- en la app con reglas fijas sobre el histórico. Aquí se guardan solo las
-- decisiones humanas, con su auditoría:
--   tema_manual     corrección del tema de un requerimiento
--   cruce_revision  confirmación o descarte de un cruce entre entes
-- Pueden escribir: Super administrador, Alcalde y Control Interno.
-- Pueden leer: todos los usuarios activos.
-- =====================================================================

create table if not exists public.tema_manual (
  row_key     text primary key,                 -- vigencia|orfeo_entrada|radicacion_ente|organismo
  tema        text not null check (tema in ('contractual','fiscal','disciplinario','peticion','ddhh','obras','administrativo','servicios','sin')),
  usuario     text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.cruce_revision (
  clave       text primary key,                 -- identificador estable del cruce
  estado      text not null check (estado in ('confirmado','descartado')),
  nota        text not null default '',
  usuario     text,
  updated_at  timestamptz not null default now()
);

-- Quién y cuándo: lo pone el servidor, no la app.
create or replace function public.firmar_decision()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.usuario := coalesce((select email from public.profiles where id = auth.uid()), new.usuario, 'sistema');
  new.updated_at := now();
  return new;
end $$;

-- Auditoría encadenada: usa audit_trigger() de 01_schema (requiere columna id).
alter table public.tema_manual    add column if not exists id bigint generated always as identity;
alter table public.cruce_revision add column if not exists id bigint generated always as identity;

drop trigger if exists trg_firma_tema on public.tema_manual;
create trigger trg_firma_tema before insert or update on public.tema_manual for each row execute function public.firmar_decision();
drop trigger if exists trg_firma_cruce on public.cruce_revision;
create trigger trg_firma_cruce before insert or update on public.cruce_revision for each row execute function public.firmar_decision();
drop trigger if exists trg_audit_tema on public.tema_manual;
create trigger trg_audit_tema after insert or update or delete on public.tema_manual for each row execute function public.audit_trigger();
drop trigger if exists trg_audit_cruce on public.cruce_revision;
create trigger trg_audit_cruce after insert or update or delete on public.cruce_revision for each row execute function public.audit_trigger();

alter table public.tema_manual    enable row level security;
alter table public.cruce_revision enable row level security;

drop policy if exists tema_read  on public.tema_manual;
drop policy if exists tema_write on public.tema_manual;
drop policy if exists cruce_read  on public.cruce_revision;
drop policy if exists cruce_write on public.cruce_revision;
create policy tema_read   on public.tema_manual    for select to authenticated using (public.current_rol() is not null);
create policy tema_write  on public.tema_manual    for all    to authenticated using (public.current_rol() in ('admin','alcalde','control_interno')) with check (public.current_rol() in ('admin','alcalde','control_interno'));
create policy cruce_read  on public.cruce_revision for select to authenticated using (public.current_rol() is not null);
create policy cruce_write on public.cruce_revision for all    to authenticated using (public.current_rol() in ('admin','alcalde','control_interno')) with check (public.current_rol() in ('admin','alcalde','control_interno'));

revoke all on public.tema_manual, public.cruce_revision from anon;
grant select, insert, update, delete on public.tema_manual, public.cruce_revision to authenticated;

-- >>>>>>>>>>>>>>>>>>>> 09_hoja_excel.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 09 · Origen de cada registro del histórico (hoja del Excel)
-- 2024 y 2025 tienen una hoja "NO RESPUESTA" con oficios que no exigen respuesta
-- (citaciones, fallos, informes preliminares). Desde esta versión se cargan como
-- "No requiere respuesta": no cambian el porcentaje de cumplimiento, pero quedan
-- en el histórico y en el cruce de información.
-- Después de ejecutar este script, recargar el histórico completo (ver docs/DESPLIEGUE.md).
-- =====================================================================
alter table public.historico_requerimientos add column if not exists hoja_excel text not null default 'CONTROL'
  check (hoja_excel in ('CONTROL','NO RESPUESTA'));

-- >>>>>>>>>>>>>>>>>>>> 10_cuentas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 10 · Gestión de cuentas por dependencia
-- Bitácora de acciones sobre cuentas (invitar, cambiar correo por cambio de
-- titular, reenviar enlace, activar, desactivar). La escribe solo la Edge
-- Function gestion-cuentas (con service_role); la leen los roles de supervisión.
-- =====================================================================
create table if not exists public.cuentas_eventos (
  id         bigint generated always as identity primary key,
  accion     text not null check (accion in ('invitar','cambiar_correo','enlace_clave','activar','desactivar')),
  actor      text not null,
  detalle    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.cuentas_eventos enable row level security;
drop policy if exists cuentas_eventos_read on public.cuentas_eventos;
create policy cuentas_eventos_read on public.cuentas_eventos for select to authenticated
  using (public.current_rol() in ('admin','alcalde','control_interno'));
revoke all on public.cuentas_eventos from anon;
grant select on public.cuentas_eventos to authenticated;
drop trigger if exists trg_audit_cuentas on public.cuentas_eventos;
create trigger trg_audit_cuentas after insert on public.cuentas_eventos for each row execute function public.audit_trigger();

-- >>>>>>>>>>>>>>>>>>>> 12_operativo_desde_historico.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 12 · Módulo operativo conectado al histórico
-- "Cargar respuesta ORFEO", "Requerimientos", "Tablero y métricas" y "Alertas" leen
-- public.requerimientos. Este script lleva allí los casos ABIERTOS del histórico
-- (sin respuesta vencidos y pendientes en término), para poder cerrarlos desde la app.
--
-- Garantías:
--  * No modifica ni borra ningún registro de historico_requerimientos.
--  * Cada caso queda enlazado por hist_key (vigencia|orfeo_entrada|radicacion_ente|organismo),
--    la misma clave que usa la app; por eso los cierres sobreviven a una recarga del histórico.
--  * Es idempotente: ejecutarlo de nuevo solo agrega casos abiertos que aún no estén.
--  * Los requerimientos creados a mano en la app conservan sus validaciones de siempre.
-- Después de recargar el histórico, ejecutar: select public.sembrar_desde_historico();
-- =====================================================================

-- 1. Enlace con el histórico
alter table public.requerimientos add column if not exists hist_key text;
create unique index if not exists requerimientos_hist_key_unq
  on public.requerimientos (hist_key) where hist_key is not null;

-- 2. Los radicados de los entes vienen en formatos libres ("OFICIO No. 0126", "Sin número"):
--    el formato estricto y la unicidad del radicado aplican solo a los creados en la app.
alter table public.requerimientos drop constraint if exists requerimientos_radicado_fmt;
alter table public.requerimientos add constraint requerimientos_radicado_fmt
  check (hist_key is not null or radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$');
alter table public.requerimientos drop constraint if exists requerimientos_radicado_unq;
create unique index if not exists requerimientos_radicado_app_unq
  on public.requerimientos (radicado) where hist_key is null;

-- 3. Siembra de casos abiertos (solo Super administrador o ejecución directa en SQL Editor)
create or replace function public.sembrar_desde_historico()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede sembrar casos desde el histórico';
  end if;

  -- Entes y dependencias que falten, con el nombre oficial del histórico
  insert into public.entes (nombre)
    select distinct h.ente from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
       and coalesce(trim(h.ente), '') <> ''
  on conflict (nombre) do nothing;
  insert into public.dependencias (nombre, activo)
    select distinct h.organismo, true from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  on conflict (nombre) do nothing;

  insert into public.requerimientos
    (hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, created_by)
  select
    k.hist_key,
    coalesce(nullif(trim(h.radicacion_ente), ''), nullif(trim(h.orfeo_entrada), ''), 'Sin número'),
    h.vigencia,
    e.id,
    d.id,
    case when length(trim(coalesce(h.asunto, ''))) > 3 then trim(h.asunto) else 'Sin asunto registrado' end,
    least(coalesce(h.fecha_recibo, h.fecha_maxima, current_date), coalesce(h.fecha_maxima, h.fecha_recibo + 15, current_date)),
    coalesce(h.fecha_maxima, h.fecha_recibo + 15, current_date),
    null
  from public.historico_requerimientos h
  cross join lateral (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as hist_key
  ) k
  join public.entes e on e.nombre = h.ente
  join public.dependencias d on d.nombre = h.organismo
  where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
    and not exists (select 1 from public.requerimientos r where r.hist_key = k.hist_key)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.sembrar_desde_historico() from public, anon;
grant execute on function public.sembrar_desde_historico() to authenticated;

-- 4. Sembrar ahora y mostrar la conciliación por vigencia
select public.sembrar_desde_historico() as casos_sembrados;

select h.vigencia,
       count(*)                                                              as abiertos_en_historico,
       count(r.id)                                                           as en_modulo_operativo,
       count(*) - count(r.id)                                                as faltan
  from public.historico_requerimientos h
  left join public.requerimientos r
    on r.hist_key = h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo
 where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
 group by h.vigencia
 order by h.vigencia;

-- >>>>>>>>>>>>>>>>>>>> 13_planes_mejoramiento.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 13 · Planes de mejoramiento
-- Formatos soportados:
--   * PM_01 CGSC  · Contraloría General de Santiago de Cali (formulación y avance)
--   * F14 / F14.1 · Contraloría General de la República (suscripción y seguimiento)
--
-- Modelo:  plan → hallazgos → acciones (actividades con meta, plazo y responsable) → avances
--
-- Reglas que garantiza la base de datos (no dependen de la app):
--   * Formulan y editan: Super administrador y Control Interno.
--   * Cada dependencia solo ve sus acciones y reporta avance SOLO de sus acciones.
--   * El avance de una acción solo cambia al VALIDAR un reporte (pm_revisar_avance) o al importar.
--   * Un avance validado no se puede editar ni borrar. Acciones o planes con avances no se borran.
--   * Toda escritura queda en la pista de auditoría encadenada (audit_trigger).
-- Es idempotente: se puede ejecutar más de una vez.
-- =====================================================================

-- 1. Tablas -------------------------------------------------------------
create table if not exists public.pm_planes (
  id                  uuid primary key default gen_random_uuid(),
  formato             text not null check (formato in ('PM_01_CGSC','F14_CGR','OTRO')),
  ente_id             bigint references public.entes(id),
  contraloria         text not null,
  entidad             text not null default 'Distrito Especial de Santiago de Cali',
  nit                 text not null default '',
  representante_legal text not null default '',
  ordenador_gasto     text not null default '',
  ejercicio           text not null check (length(trim(ejercicio)) > 3),
  tipo_ejercicio      text not null default '',
  modalidad           text not null default '',
  vigencia_pvcft      text not null default '',
  periodo_auditado    text not null default '',
  numero_informe      text not null default '',
  radicado_orfeo      text not null default '',
  fecha_informe       date,
  fecha_suscripcion   date not null,
  estado              text not null default 'en_ejecucion' check (estado in ('formulacion','en_ejecucion','cerrado')),
  observaciones       text not null default '',
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists public.pm_hallazgos (
  id            uuid primary key default gen_random_uuid(),
  plan_id       uuid not null references public.pm_planes(id) on delete cascade,
  numero        text not null check (length(trim(numero)) > 0),
  descripcion   text not null check (length(trim(descripcion)) > 3),
  causa         text not null default '',
  efecto        text not null default '',
  connotaciones text[] not null default '{}'
                check (connotaciones <@ array['administrativa','disciplinaria','fiscal','penal','sancionatoria']::text[]),
  cuantia       numeric(18,2) check (cuantia is null or cuantia >= 0),
  macroproceso  text not null default '',
  orden         int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint pm_hallazgos_numero_unq unique (plan_id, numero)
);

create table if not exists public.pm_acciones (
  id                  uuid primary key default gen_random_uuid(),
  plan_id             uuid not null references public.pm_planes(id) on delete cascade,
  hallazgo_id         uuid not null references public.pm_hallazgos(id) on delete cascade,
  dependencia_id      bigint references public.dependencias(id),
  responsable         text not null default '',
  accion              text not null check (length(trim(accion)) > 3),
  proposito           text not null default '',
  actividad           text not null default '',
  meta                text not null default '',
  unidad_medida       text not null default 'Porcentaje',
  cantidad            numeric(14,2) not null default 100 check (cantidad > 0),
  fuente_verificacion text not null default '',
  lugar_verificacion  text not null default '',
  fecha_inicio        date not null,
  fecha_fin           date not null,
  avance              numeric(14,2) not null default 0 check (avance >= 0),
  fecha_corte         date,
  orden               int not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint pm_acciones_fechas_ok check (fecha_fin >= fecha_inicio)
);

create table if not exists public.pm_avances (
  id              uuid primary key default gen_random_uuid(),
  accion_id       uuid not null references public.pm_acciones(id) on delete cascade,
  plan_id         uuid not null references public.pm_planes(id) on delete cascade,
  dependencia_id  bigint references public.dependencias(id),
  fecha_corte     date not null,
  cantidad        numeric(14,2) not null check (cantidad >= 0),
  descripcion     text not null check (length(trim(descripcion)) > 9),
  radicado_orfeo  text not null default '',
  soporte_path    text,
  soporte_hash    text,
  estado          text not null default 'reportado' check (estado in ('reportado','validado','devuelto')),
  observacion     text not null default '',
  reportado_por   uuid default auth.uid(),
  reportado_email text not null default '',
  revisado_por    uuid,
  revisado_email  text not null default '',
  revisado_at     timestamptz,
  created_at      timestamptz not null default now()
);

create index if not exists idx_pm_hall_plan   on public.pm_hallazgos (plan_id, orden);
create index if not exists idx_pm_acc_plan    on public.pm_acciones (plan_id, hallazgo_id, orden);
create index if not exists idx_pm_acc_dep     on public.pm_acciones (dependencia_id, fecha_fin);
create index if not exists idx_pm_av_accion   on public.pm_avances (accion_id, fecha_corte);
create index if not exists idx_pm_av_estado   on public.pm_avances (estado);

-- 2. Integridad --------------------------------------------------------
-- updated_at automático
create or replace function public.pm_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_pm_planes_touch on public.pm_planes;
create trigger trg_pm_planes_touch before update on public.pm_planes for each row execute function public.pm_touch();
drop trigger if exists trg_pm_hall_touch on public.pm_hallazgos;
create trigger trg_pm_hall_touch before update on public.pm_hallazgos for each row execute function public.pm_touch();

-- La acción debe pertenecer al mismo plan que su hallazgo; el avance solo lo cambian las funciones del módulo
create or replace function public.pm_acciones_guard()
returns trigger language plpgsql as $$
begin
  if (select plan_id from public.pm_hallazgos where id = new.hallazgo_id) is distinct from new.plan_id then
    raise exception 'La acción no corresponde al plan de su hallazgo';
  end if;
  if tg_op = 'INSERT' then
    if coalesce(current_setting('pm.interno', true), '') <> '1' then
      new.avance := 0; new.fecha_corte := null;
    end if;
  elsif (new.avance is distinct from old.avance or new.fecha_corte is distinct from old.fecha_corte)
        and coalesce(current_setting('pm.interno', true), '') <> '1' then
    raise exception 'El avance de una acción solo cambia validando un reporte de avance';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_pm_acciones_guard on public.pm_acciones;
create trigger trg_pm_acciones_guard before insert or update on public.pm_acciones
  for each row execute function public.pm_acciones_guard();

-- No se borra lo que ya tiene avances reportados (protege la trazabilidad)
create or replace function public.pm_borrado_guard()
returns trigger language plpgsql as $$
begin
  if tg_table_name = 'pm_acciones' and exists (select 1 from public.pm_avances where accion_id = old.id) then
    raise exception 'La acción tiene avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_hallazgos' and exists (
      select 1 from public.pm_avances v join public.pm_acciones a on a.id = v.accion_id where a.hallazgo_id = old.id) then
    raise exception 'El hallazgo tiene acciones con avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_planes' and exists (select 1 from public.pm_avances where plan_id = old.id)
        and coalesce(current_setting('pm.interno', true), '') <> '1' then
    raise exception 'El plan tiene avances reportados: no se puede eliminar';
  end if;
  return old;
end $$;
drop trigger if exists trg_pm_acc_del on public.pm_acciones;
create trigger trg_pm_acc_del before delete on public.pm_acciones for each row execute function public.pm_borrado_guard();
drop trigger if exists trg_pm_hall_del on public.pm_hallazgos;
create trigger trg_pm_hall_del before delete on public.pm_hallazgos for each row execute function public.pm_borrado_guard();
drop trigger if exists trg_pm_plan_del on public.pm_planes;
create trigger trg_pm_plan_del before delete on public.pm_planes for each row execute function public.pm_borrado_guard();

-- Auditoría encadenada (misma función de todo el sistema)
drop trigger if exists trg_audit_pm_planes on public.pm_planes;
create trigger trg_audit_pm_planes after insert or update or delete on public.pm_planes for each row execute function public.audit_trigger();
drop trigger if exists trg_audit_pm_hall on public.pm_hallazgos;
create trigger trg_audit_pm_hall after insert or update or delete on public.pm_hallazgos for each row execute function public.audit_trigger();
drop trigger if exists trg_audit_pm_acc on public.pm_acciones;
create trigger trg_audit_pm_acc after insert or update or delete on public.pm_acciones for each row execute function public.audit_trigger();
drop trigger if exists trg_audit_pm_av on public.pm_avances;
create trigger trg_audit_pm_av after insert or update or delete on public.pm_avances for each row execute function public.audit_trigger();

-- 3. Seguridad por filas -------------------------------------------------
alter table public.pm_planes    enable row level security;
alter table public.pm_hallazgos enable row level security;
alter table public.pm_acciones  enable row level security;
alter table public.pm_avances   enable row level security;

drop policy if exists pm_planes_read on public.pm_planes;
create policy pm_planes_read on public.pm_planes for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and exists (
      select 1 from public.pm_acciones a where a.plan_id = pm_planes.id and a.dependencia_id = public.current_dep()))
);
drop policy if exists pm_planes_write on public.pm_planes;
create policy pm_planes_write on public.pm_planes for all to authenticated
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));

drop policy if exists pm_hall_read on public.pm_hallazgos;
create policy pm_hall_read on public.pm_hallazgos for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and exists (
      select 1 from public.pm_acciones a where a.hallazgo_id = pm_hallazgos.id and a.dependencia_id = public.current_dep()))
);
drop policy if exists pm_hall_write on public.pm_hallazgos;
create policy pm_hall_write on public.pm_hallazgos for all to authenticated
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));

drop policy if exists pm_acc_read on public.pm_acciones;
create policy pm_acc_read on public.pm_acciones for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep())
);
drop policy if exists pm_acc_write on public.pm_acciones;
create policy pm_acc_write on public.pm_acciones for all to authenticated
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));

drop policy if exists pm_av_read on public.pm_avances;
create policy pm_av_read on public.pm_avances for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep())
);
-- pm_avances no tiene políticas de escritura: solo se escribe con las funciones de abajo.

revoke all on public.pm_planes, public.pm_hallazgos, public.pm_acciones, public.pm_avances from anon;
grant select, insert, update, delete on public.pm_planes, public.pm_hallazgos, public.pm_acciones to authenticated;
grant select on public.pm_avances to authenticated;

-- 4. Funciones del módulo ------------------------------------------------
-- Reportar avance (cantidad = avance físico ACUMULADO a la fecha de corte)
create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_fecha is null or p_fecha > current_date then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;

  if p_validar and v_rol in ('admin','control_interno') then
    perform public.pm_revisar_avance(v_id, 'validado', 'Registrado y validado por ' || v_mail);
  end if;
  return v_id;
end $$;

-- Validar o devolver un avance reportado
create or replace function public.pm_revisar_avance(p_id uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_avances%rowtype;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno validan avances';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into v from public.pm_avances where id = p_id for update;
  if not found then raise exception 'El avance no existe'; end if;
  if v.estado <> 'reportado' then raise exception 'Este avance ya fue revisado'; end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Indica a la dependencia por qué se devuelve el avance';
  end if;

  update public.pm_avances
     set estado = p_estado, observacion = coalesce(trim(p_observacion), ''),
         revisado_por = auth.uid(), revisado_email = v_mail, revisado_at = now()
   where id = p_id;

  if p_estado = 'validado' then
    perform set_config('pm.interno', '1', true);
    -- La acción toma el avance validado con la fecha de corte más reciente
    update public.pm_acciones a
       set avance = x.cantidad, fecha_corte = x.fecha_corte
      from (select cantidad, fecha_corte from public.pm_avances
             where accion_id = v.accion_id and estado = 'validado'
             order by fecha_corte desc, revisado_at desc limit 1) x
     where a.id = v.accion_id;
    perform set_config('pm.interno', '', true);
  end if;
end $$;

-- Importación atómica de un plan completo (desde el Excel PM_01 o F14/F14.1)
-- p = { plan:{...}, hallazgos:[{numero, descripcion, ..., acciones:[{..., avance, fecha_corte}]}], archivo:'nombre.xlsx' }
create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno importan planes';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          coalesce(nullif(pl->>'estado', ''), 'en_ejecucion'),
          coalesce(pl->>'observaciones', ''))
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh)
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden)
      values (v_plan, v_h, nullif(a->>'dependencia_id', '')::bigint, coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa)
      returning id into v_a;
      if nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;

-- Eliminar un plan importado por error (solo Super administrador; borra también sus avances)
create or replace function public.pm_eliminar_plan(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno eliminan planes';
  end if;
  if exists (select 1 from public.pm_avances where plan_id = p_id and reportado_por is not null
             and observacion not like 'Importado del archivo%') then
    raise exception 'El plan tiene avances reportados por las dependencias: no se puede eliminar';
  end if;
  perform set_config('pm.interno', '1', true);
  delete from public.pm_avances where plan_id = p_id;
  delete from public.pm_planes where id = p_id;
  perform set_config('pm.interno', '', true);
end $$;

revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
revoke all on function public.pm_revisar_avance(uuid, text, text) from public, anon;
revoke all on function public.pm_importar(jsonb) from public, anon;
revoke all on function public.pm_eliminar_plan(uuid) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
grant execute on function public.pm_revisar_avance(uuid, text, text) to authenticated;
grant execute on function public.pm_importar(jsonb) to authenticated;
grant execute on function public.pm_eliminar_plan(uuid) to authenticated;

-- Control Interno también puede adjuntar soportes de avances (carpeta pm/ del almacenamiento privado)
drop policy if exists soportes_ins_pm on storage.objects;
create policy soportes_ins_pm on storage.objects for insert to authenticated
  with check (bucket_id = 'soportes' and name like 'pm/%' and public.current_rol() = 'control_interno');

-- 5. Verificación ---------------------------------------------------------
select 'pm_planes' as tabla, count(*) as registros from public.pm_planes
union all select 'pm_hallazgos', count(*) from public.pm_hallazgos
union all select 'pm_acciones', count(*) from public.pm_acciones
union all select 'pm_avances', count(*) from public.pm_avances;

-- >>>>>>>>>>>>>>>>>>>> 14_seguridad_y_resumen.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 14 · Verificación en dos pasos y resumen semanal por correo
-- Es idempotente: se puede ejecutar más de una vez.
--
-- 1. Verificación en dos pasos (código de 6 dígitos de una app autenticadora).
--    Quien tenga un rol de supervisión (Super administrador, Alcalde, Control Interno) y ya haya
--    activado su verificación en dos pasos, solo actúa con ese rol si ingresó con el código.
--    Con solo la contraseña la base de datos no le reconoce el rol: así una contraseña robada
--    no basta. La app obliga al Super administrador a activarla en su primer ingreso.
-- 2. Resumen semanal por correo a cada secretario o director (Edge Function resumen-semanal).
-- =====================================================================

-- 1. Rol efectivo según el nivel de verificación de la sesión
create or replace function public.current_rol()
returns text language sql stable security definer set search_path = public as $$
  select case
           when p.rol in ('admin','alcalde','control_interno')
            and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
            and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
           then null
           else p.rol
         end
    from public.profiles p
   where p.id = auth.uid() and p.activo
$$;

-- 2. Parámetros del resumen semanal
alter table public.config add column if not exists resumen_activo boolean not null default false;
alter table public.config add column if not exists resumen_ultimo timestamptz;
alter table public.config add column if not exists resumen_ultimo_detalle text not null default '';

-- 3. Verificación
select public.current_rol() as rol_en_esta_sesion,
       (select resumen_activo from public.config where id = 1) as resumen_activo;

-- >>>>>>>>>>>>>>>>>>>> 16_carga_excel.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 16 · Carga de los Excel de control desde la app
-- Reemplaza, en una sola operación, los registros de una o varias vigencias del histórico con lo que
-- la app leyó del Excel, y deja el módulo operativo al día:
--   * Casos abiertos nuevos  → pasan a "Cargar respuesta ORFEO" (sembrar_desde_historico, script 12).
--   * Casos que el Excel ya trae respondidos y seguían abiertos en la app sin gestión → se retiran del
--     módulo operativo. Si ya tenían escalamientos registrados se conservan y se informan.
--   * Las respuestas registradas en la app (radicado ORFEO + PDF) no se tocan: se siguen mostrando
--     sobre el histórico porque se enlazan por la misma clave (vigencia|orfeo_entrada|radicación|organismo).
-- Cada carga queda en public.historico_cargas y en la cadena de auditoría.
-- Requiere los scripts 03, 09 y 12. Es idempotente.
-- =====================================================================

create table if not exists public.historico_cargas (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  usuario      text not null default '',
  archivos     text[] not null default '{}',
  vigencias    int[] not null,
  registros    int not null,
  corte        date,
  resultado    jsonb not null default '{}'::jsonb
);
alter table public.historico_cargas enable row level security;
drop policy if exists hcargas_read on public.historico_cargas;
create policy hcargas_read on public.historico_cargas for select to authenticated
  using (public.current_rol() in ('admin','alcalde','control_interno'));
revoke all on public.historico_cargas from anon;
grant select on public.historico_cargas to authenticated;
drop trigger if exists trg_audit_hcargas on public.historico_cargas;
create trigger trg_audit_hcargas after insert on public.historico_cargas
  for each row execute function public.audit_trigger();

create or replace function public.cargar_historico(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_vigs     int[] := array(select (jsonb_array_elements_text(p->'vigencias'))::int);
  v_mail     text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_n        int;
  v_ajenas   int;
  v_retirados int := 0;
  v_conserv  int := 0;
  v_sembrados int := 0;
  v_huerf    int := 0;
  v_antes    jsonb;
  v_despues  jsonb;
  v_res      jsonb;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede cargar el Excel de control';
  end if;
  if coalesce(array_length(v_vigs, 1), 0) = 0 then raise exception 'No se indicó la vigencia a cargar'; end if;
  if jsonb_array_length(coalesce(p->'filas', '[]'::jsonb)) = 0 then raise exception 'El archivo no trae registros'; end if;

  select count(*) into v_ajenas from jsonb_array_elements(p->'filas') f
   where not ((f->>'vigencia')::int = any(v_vigs));
  if v_ajenas > 0 then raise exception 'Hay % registros de una vigencia distinta a la que se está cargando', v_ajenas; end if;

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_antes
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  -- 1. Reemplazo del histórico de las vigencias cargadas
  delete from public.historico_requerimientos where vigencia = any(v_vigs);
  insert into public.historico_requerimientos (
      vigencia, hoja_excel, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel)
  select vigencia, coalesce(hoja_excel, 'CONTROL'), radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel
    from jsonb_to_recordset(p->'filas') as x(
      vigencia int, hoja_excel text, radicacion_ente text, ente text, orfeo_entrada text, fecha_recibo date, organismo text,
      tipo_organismo text, asunto text, termino_dias_habiles int, fecha_maxima date, orfeo_respuesta text, fecha_respuesta date,
      respondio text, tardia text, oportunidad text, retraso_dias_habiles int, dias_habiles_responder int, estado_excel text,
      observaciones text, fila_excel int);
  get diagnostics v_n = row_count;

  -- 2. Casos que estaban abiertos en la app (sembrados del histórico, sin respuesta registrada en la app)
  --    y que el Excel ya no trae abiertos
  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  ), viejos as (
    select r.id from public.requerimientos r
     where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
       and r.hist_key not in (select k from abiertos)
  ), borrados as (
    delete from public.requerimientos r
     where r.id in (select id from viejos)
       and not exists (select 1 from public.alertas_log a where a.requerimiento_id = r.id)
    returning 1
  )
  select count(*) into v_retirados from borrados;

  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  )
  select count(*) into v_conserv from public.requerimientos r
   where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
     and r.hist_key not in (select k from abiertos);

  -- 3. Casos abiertos nuevos al módulo operativo
  v_sembrados := public.sembrar_desde_historico();

  -- 4. Respuestas registradas en la app cuyo caso ya no aparece igual en el Excel
  select count(*) into v_huerf from public.requerimientos r
   where r.hist_key is not null and r.estado = 'cerrado' and r.vigencia = any(v_vigs)
     and not exists (select 1 from public.historico_requerimientos h
                      where h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo = r.hist_key);

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_despues
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  v_res := jsonb_build_object(
    'registros', v_n, 'antes', v_antes, 'despues', v_despues,
    'abiertos_retirados', v_retirados, 'abiertos_conservados_con_escalamiento', v_conserv,
    'abiertos_nuevos', v_sembrados, 'respuestas_app_sin_caso', v_huerf);

  insert into public.historico_cargas (usuario, archivos, vigencias, registros, corte, resultado)
  values (v_mail, array(select jsonb_array_elements_text(coalesce(p->'archivos', '[]'::jsonb))), v_vigs, v_n,
          nullif(p->>'corte', '')::date, v_res);
  return v_res;
end $$;
revoke all on function public.cargar_historico(jsonb) from public, anon;
grant execute on function public.cargar_historico(jsonb) to authenticated;

-- Verificación: registros por vigencia
select vigencia, count(*) as registros from public.historico_requerimientos group by vigencia order by vigencia;

-- >>>>>>>>>>>>>>>>>>>> 17_respaldos_y_monitoreo.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 17 · Copias de seguridad automáticas y monitoreo
--  * Bucket privado "respaldos": cada copia es un archivo .json.gz con todas las tablas de la app.
--    Solo el Super administrador puede verlas y descargarlas. Se conservan las 14 más recientes (script 38).
--  * Tabla eventos_sistema: errores y avisos de las funciones del servidor y de la app, para que
--    el Super administrador vea en Configuración si algo falló (sin revisar registros técnicos).
--  * La copia programada NO se programa aquí: la programa supabase/21_programar_tareas_boveda.sql (lee la
--    dirección y la clave de la bóveda, Vault) y el 38 la vuelve diaria (11:00 p. m. hora de Colombia).
-- Requiere: scripts 01 a 16.
-- Se puede ejecutar más de una vez.
-- =====================================================================

-- 1. Último respaldo en la configuración
alter table public.config add column if not exists respaldo_ultimo timestamptz;
alter table public.config add column if not exists respaldo_ultimo_detalle text not null default '';

-- 2. Bucket privado de respaldos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('respaldos', 'respaldos', false, 52428800, array['application/gzip', 'application/json'])
on conflict (id) do nothing;
drop policy if exists respaldos_leer on storage.objects;
create policy respaldos_leer on storage.objects for select to authenticated
  using (bucket_id = 'respaldos' and public.current_rol() = 'admin');
-- Escribir y borrar solo lo hace la función "respaldo" con la llave de servicio (no necesita política).

-- 3. Eventos del sistema (monitoreo)
create table if not exists public.eventos_sistema (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  origen     text not null,                       -- 'resumen-semanal', 'respaldo', 'app', ...
  nivel      text not null check (nivel in ('info', 'aviso', 'error')),
  mensaje    text not null,
  detalle    jsonb not null default '{}'::jsonb,
  usuario    text,
  revisado   boolean not null default false
);
create index if not exists eventos_sistema_fecha on public.eventos_sistema (created_at desc);
alter table public.eventos_sistema enable row level security;
drop policy if exists eventos_leer on public.eventos_sistema;
create policy eventos_leer on public.eventos_sistema for select to authenticated
  using (public.current_rol() = 'admin');
drop policy if exists eventos_revisar on public.eventos_sistema;
create policy eventos_revisar on public.eventos_sistema for update to authenticated
  using (public.current_rol() = 'admin') with check (public.current_rol() = 'admin');
revoke all on public.eventos_sistema from anon;
grant select, update (revisado) on public.eventos_sistema to authenticated;

-- Errores que ocurren en el navegador de cualquier usuario: se registran sin exponer la tabla.
-- Límite: 20 por usuario por hora, para que un error repetido no llene la tabla.
create or replace function public.registrar_error_app(p_mensaje text, p_detalle jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_mail text := (select email from public.profiles where id = auth.uid());
begin
  if auth.uid() is null then return; end if;
  if (select count(*) from public.eventos_sistema
       where origen = 'app' and usuario = v_mail and created_at > now() - interval '1 hour') >= 20 then
    return;
  end if;
  insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
  values ('app', 'error', left(coalesce(p_mensaje, ''), 500), coalesce(p_detalle, '{}'::jsonb), v_mail);
end $$;
revoke all on function public.registrar_error_app(text, jsonb) from public, anon;
grant execute on function public.registrar_error_app(text, jsonb) to authenticated;

-- 4. Copia semanal: se programa con supabase/21_programar_tareas_boveda.sql. Esta parte tenía escrita la
--    dirección fija del proyecto anterior y una clave para reemplazar a mano; ejecutarla habría reprogramado la
--    tarea hacia ese proyecto.
select 'La copia semanal se programa con supabase/21_programar_tareas_boveda.sql' as aviso;

-- >>>>>>>>>>>>>>>>>>>> 18_planes_pdf_y_traslados.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 18 · Planes de mejoramiento: hallazgos leídos del informe final, traslados y dependencia del hallazgo
--   * pm_hallazgos.dependencia_id / dependencia_texto: a quién corresponde el hallazgo aunque todavía
--     no tenga acciones (plan en formulación creado desde el PDF del informe).
--   * pm_traslados: traslados de hallazgos con incidencia disciplinaria, fiscal, penal o sancionatoria
--     (a quién, con qué radicado, cuándo y en qué estado va).
--   * pm_importar: guarda también la dependencia del hallazgo.
-- Requiere el script 13. Es idempotente y no borra datos.
-- =====================================================================

alter table public.pm_hallazgos add column if not exists dependencia_id bigint references public.dependencias(id);
alter table public.pm_hallazgos add column if not exists dependencia_texto text not null default '';

create table if not exists public.pm_traslados (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.pm_planes(id) on delete cascade,
  hallazgo_id    uuid not null references public.pm_hallazgos(id) on delete cascade,
  tipo           text not null check (tipo in ('disciplinaria','fiscal','penal','sancionatoria')),
  destino        text not null check (length(trim(destino)) > 2),
  radicado       text not null default '',
  fecha          date,
  estado         text not null default 'trasladado'
                 check (estado in ('trasladado','en_indagacion','en_investigacion','archivado','con_decision')),
  observaciones  text not null default '',
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists pm_traslados_hallazgo on public.pm_traslados(hallazgo_id);
alter table public.pm_traslados enable row level security;
drop policy if exists pm_tras_read on public.pm_traslados;
create policy pm_tras_read on public.pm_traslados for select to authenticated
  using (public.current_rol() in ('admin','alcalde','control_interno'));
drop policy if exists pm_tras_write on public.pm_traslados;
create policy pm_tras_write on public.pm_traslados for all to authenticated
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));
revoke all on public.pm_traslados from anon;
grant select, insert, update, delete on public.pm_traslados to authenticated;
drop trigger if exists trg_audit_pm_tras on public.pm_traslados;
create trigger trg_audit_pm_tras after insert or update or delete on public.pm_traslados
  for each row execute function public.audit_trigger();

create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno importan planes';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          coalesce(nullif(pl->>'estado', ''), 'en_ejecucion'),
          coalesce(pl->>'observaciones', ''))
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden)
      values (v_plan, v_h, nullif(a->>'dependencia_id', '')::bigint, coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa)
      returning id into v_a;
      if nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;
revoke all on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- Verificación
select (select count(*) from information_schema.columns where table_name = 'pm_hallazgos' and column_name = 'dependencia_id') as columna_dependencia,
       (select count(*) from public.pm_traslados) as traslados;

-- >>>>>>>>>>>>>>>>>>>> 19_planes_calificacion_cgsc.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 19 · Planes de mejoramiento: calificación de la CGSC, revisión de Control Interno y enlace con el oficio
--   * pm_acciones.cal_cumplimiento / cal_efectividad (0, 1 o 2): calificación de cada acción con la
--     metodología del formato PM_01 / PT 03-PF de la Contraloría General de Santiago de Cali
--     (cumplimiento 20 % + efectividad 80 %).
--   * pm_acciones.obs_ci / obs_ci_estado: observación de Control Interno a la formulación y si ya se atendió.
--   * pm_planes.requerimiento_id: oficio de la contraloría que remitió el informe (plazo y cierre).
--   * pm_planes.direccion_tecnica: dirección técnica de la contraloría responsable (columna O del PM_01).
--   * pm_importar: guarda también lo anterior.
--   * Corrección de seguridad en escalar_requerimiento, pm_revisar_avance, pm_importar y pm_eliminar_plan
--     (rechazan las sesiones sin rol) y Control Interno puede eliminar planes.
-- Requiere los scripts 13 y 18. Es idempotente y no borra datos.
-- =====================================================================

alter table public.pm_planes add column if not exists requerimiento_id uuid references public.requerimientos(id) on delete set null;
alter table public.pm_planes add column if not exists direccion_tecnica text not null default '';

alter table public.pm_acciones add column if not exists cal_cumplimiento smallint;
alter table public.pm_acciones add column if not exists cal_efectividad smallint;
alter table public.pm_acciones add column if not exists obs_ci text not null default '';
alter table public.pm_acciones add column if not exists obs_ci_estado text not null default '';
alter table public.pm_acciones add column if not exists obs_ci_at timestamptz;
alter table public.pm_acciones drop constraint if exists pm_acc_cal_ok;
alter table public.pm_acciones add constraint pm_acc_cal_ok check (
  (cal_cumplimiento is null or cal_cumplimiento between 0 and 2) and
  (cal_efectividad is null or cal_efectividad between 0 and 2) and
  obs_ci_estado in ('', 'pendiente', 'atendida'));
create index if not exists pm_planes_req on public.pm_planes(requerimiento_id);

create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno importan planes';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          coalesce(nullif(pl->>'estado', ''), 'en_ejecucion'),
          coalesce(pl->>'observaciones', ''), nullif(pl->>'requerimiento_id', '')::uuid,
          coalesce(pl->>'direccion_tecnica', ''))
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, nullif(a->>'dependencia_id', '')::bigint, coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              coalesce(a->>'obs_ci', ''), case when coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;
revoke all on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Corrección de seguridad: una sesión SIN rol (contraseña sin el código de verificación, cuenta
-- desactivada) daba NULL en current_rol() y «NULL not in (...)» no es verdadero, así que estas
-- funciones no la rechazaban. Ahora se compara con coalesce(current_rol(), '').
-- Además, Control Interno (responsable de los planes) también puede eliminar un plan.
-- ---------------------------------------------------------------------
create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_rol(), '') not in ('admin','alcalde','control_interno','enlace') then
    raise exception 'Tu rol no puede escalar alertas';
  end if;
  if not exists (select 1 from public.requerimientos where id = p_id and estado = 'abierto') then
    raise exception 'El requerimiento no existe o ya está cerrado';
  end if;
  insert into public.alertas_log (requerimiento_id, canal) values (p_id, p_canal);
  update public.requerimientos set escalado_at = now() where id = p_id;
end $$;

create or replace function public.pm_revisar_avance(p_id uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_avances%rowtype;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno validan avances';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into v from public.pm_avances where id = p_id for update;
  if not found then raise exception 'El avance no existe'; end if;
  if v.estado <> 'reportado' then raise exception 'Este avance ya fue revisado'; end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Indica a la dependencia por qué se devuelve el avance';
  end if;

  update public.pm_avances
     set estado = p_estado, observacion = coalesce(trim(p_observacion), ''),
         revisado_por = auth.uid(), revisado_email = v_mail, revisado_at = now()
   where id = p_id;

  if p_estado = 'validado' then
    perform set_config('pm.interno', '1', true);
    -- La acción toma el avance validado con la fecha de corte más reciente
    update public.pm_acciones a
       set avance = x.cantidad, fecha_corte = x.fecha_corte
      from (select cantidad, fecha_corte from public.pm_avances
             where accion_id = v.accion_id and estado = 'validado'
             order by fecha_corte desc, revisado_at desc limit 1) x
     where a.id = v.accion_id;
    perform set_config('pm.interno', '', true);
  end if;
end $$;

create or replace function public.pm_eliminar_plan(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno eliminan planes';
  end if;
  if exists (select 1 from public.pm_avances where plan_id = p_id and reportado_por is not null
             and observacion not like 'Importado del archivo%') then
    raise exception 'El plan tiene avances reportados por las dependencias: no se puede eliminar';
  end if;
  perform set_config('pm.interno', '1', true);
  delete from public.pm_avances where plan_id = p_id;
  delete from public.pm_planes where id = p_id;
  perform set_config('pm.interno', '', true);
end $$;

-- Verificación
select (select count(*) from information_schema.columns
         where table_name = 'pm_acciones' and column_name in ('cal_cumplimiento','cal_efectividad','obs_ci','obs_ci_estado')) as columnas_acciones,
       (select count(*) from information_schema.columns
         where table_name = 'pm_planes' and column_name in ('requerimiento_id','direccion_tecnica')) as columnas_planes;

-- >>>>>>>>>>>>>>>>>>>> 20_norma_cgsc_y_memoria.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 20 · Planes de mejoramiento según las Resoluciones Reglamentarias de la CGSC 1000.30.00.24.043 (17-jun-2024)
--      y 1000.30.00.24.003 (16-ene-2024), y memoria documental de la aplicación.
--
--   Norma
--   * pm_planes.resolucion: resolución aplicable ('' = la app la deduce de la fecha; '24.043', '24.003', 'anterior').
--   * Calificación por acción: la Res. 24.043 (art. 12) solo admite 0 o 2; la Res. 24.003 admite 0, 1 o 2.
--   * pm_planes.fecha_radicacion_informe: base de los 15 días hábiles para presentar el plan (art. 7).
--   * pm_prorrogas: prórroga de presentación del plan o de un informe semestral (art. 15) y de fecha de
--     finalización de una acción (art. 16),
--     una sola vez cada una; pm_acciones.fecha_fin_original conserva la fecha inicial.
--   * pm_informes_avance: informes semestrales con corte 30 de junio y 31 de diciembre (art. 11).
--   * pm_planes.plan_origen_id: nuevo plan por acciones con calificación inferior a 100 (art. 12, par. 5).
--   * Connotación y traslado «otra» (art. 2: DIAN, Ministerio de Salud, Superintendencias, ADRES…).
--
--   Memoria
--   * archivo_documentos + depósito privado «archivo»: informe final, plan en Excel, formatos exportados,
--     informes de avance y oficios, con huella SHA-256 y radicado ORFEO. Se envían a la papelera (no se borran).
--   * audit_log.txid + pm_restaurar(): papelera de planes, hallazgos, acciones y traslados a partir de la
--     bitácora de auditoría (que guarda la fila completa de todo lo eliminado).
--
-- Requiere los scripts 13, 18 y 19. Es idempotente y no borra datos.
-- =====================================================================

-- ---------- columnas nuevas ----------
alter table public.pm_planes add column if not exists resolucion text not null default '';
alter table public.pm_planes add column if not exists fecha_radicacion_informe date;
alter table public.pm_planes add column if not exists plan_origen_id uuid references public.pm_planes(id) on delete set null;
alter table public.pm_planes drop constraint if exists pm_planes_resolucion_ok;
alter table public.pm_planes add constraint pm_planes_resolucion_ok check (resolucion in ('', '24.043', '24.003', 'anterior'));
alter table public.pm_acciones add column if not exists fecha_fin_original date;

-- connotación «otra» (art. 2, parágrafo: otro hallazgo con presunta incidencia)
alter table public.pm_hallazgos drop constraint if exists pm_hallazgos_connotaciones_check;
alter table public.pm_hallazgos drop constraint if exists pm_hall_conn_ok;
alter table public.pm_hallazgos add constraint pm_hall_conn_ok
  check (connotaciones <@ array['administrativa','disciplinaria','fiscal','penal','sancionatoria','otra']::text[]);
alter table public.pm_traslados drop constraint if exists pm_traslados_tipo_check;
alter table public.pm_traslados drop constraint if exists pm_tras_tipo_ok;
alter table public.pm_traslados add constraint pm_tras_tipo_ok
  check (tipo in ('disciplinaria','fiscal','penal','sancionatoria','otra'));

-- ---------- resolución aplicable ----------
-- Art. 19 y 20 de la Res. 24.043: planes presentados del 24-ene-2024 al 31-dic-2024 → Res. 24.003;
-- planes de ejercicios iniciados desde el 1-ene-2025 → Res. 24.043 (se toma la fecha de suscripción).
create or replace function public.pm_resolucion_de(p_formato text, p_resolucion text, p_fecha date)
returns text language sql immutable as $$
  select case
    when coalesce(p_formato, '') <> 'PM_01_CGSC' then ''
    when coalesce(p_resolucion, '') <> '' then p_resolucion
    when p_fecha >= date '2025-01-01' then '24.043'
    when p_fecha >= date '2024-01-24' then '24.003'
    when p_fecha is null then '24.043'
    else 'anterior'
  end
$$;

-- La Res. 24.043 (art. 12) califica cada acción con 0 («no cumple») o 2 («sí cumple»)
create or replace function public.pm_calificacion_guard()
returns trigger language plpgsql as $$
declare v_res text;
begin
  if new.cal_cumplimiento is distinct from 1 and new.cal_efectividad is distinct from 1 then return new; end if;
  select public.pm_resolucion_de(p.formato, p.resolucion, p.fecha_suscripcion) into v_res
    from public.pm_planes p where p.id = new.plan_id;
  if v_res = '24.043' then
    raise exception 'La Resolución 24.043 (artículo 12) califica cada acción solo con 0 (no cumple) o 2 (sí cumple)';
  end if;
  return new;
end $$;
drop trigger if exists trg_pm_calificacion_guard on public.pm_acciones;
create trigger trg_pm_calificacion_guard before insert or update of cal_cumplimiento, cal_efectividad on public.pm_acciones
  for each row execute function public.pm_calificacion_guard();

-- ---------- prórrogas (arts. 15 y 16) ----------
create table if not exists public.pm_prorrogas (
  id                       uuid primary key default gen_random_uuid(),
  plan_id                  uuid not null references public.pm_planes(id) on delete cascade,
  accion_id                uuid references public.pm_acciones(id) on delete cascade,
  tipo                     text not null check (tipo in ('presentacion','informe','accion')),
  corte                    date,
  fecha_solicitud          date not null,
  radicado_solicitud       text not null default '',
  fecha_vencimiento_anterior date not null,
  fecha_nueva              date not null,
  estado                   text not null default 'solicitada' check (estado in ('solicitada','concedida','negada')),
  radicado_respuesta       text not null default '',
  fecha_respuesta          date,
  observaciones            text not null default '',
  created_by               uuid default auth.uid(),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  check ((tipo = 'accion') = (accion_id is not null)),
  check ((tipo = 'informe') = (corte is not null)),
  check (fecha_nueva > fecha_vencimiento_anterior)
);
-- «por una sola vez»
create unique index if not exists pm_prorrogas_una_accion on public.pm_prorrogas(accion_id) where tipo = 'accion' and estado <> 'negada';
create unique index if not exists pm_prorrogas_una_present on public.pm_prorrogas(plan_id) where tipo = 'presentacion' and estado <> 'negada';
create unique index if not exists pm_prorrogas_una_informe on public.pm_prorrogas(plan_id, corte) where tipo = 'informe' and estado <> 'negada';
alter table public.pm_prorrogas enable row level security;
drop policy if exists pm_pror_read on public.pm_prorrogas;
create policy pm_pror_read on public.pm_prorrogas for select to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','alcalde','control_interno'));
drop policy if exists pm_pror_write on public.pm_prorrogas;
create policy pm_pror_write on public.pm_prorrogas for all to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','control_interno'))
  with check (coalesce(public.current_rol(), '') in ('admin','control_interno'));
revoke all on public.pm_prorrogas from anon;
grant select, insert, update, delete on public.pm_prorrogas to authenticated;
drop trigger if exists trg_audit_pm_pror on public.pm_prorrogas;
create trigger trg_audit_pm_pror after insert or update or delete on public.pm_prorrogas
  for each row execute function public.audit_trigger();

-- Prórroga de una acción concedida: cambia la fecha de terminación y conserva la original.
-- Condiciones del art. 16 que se verifican aquí: una sola vez, más de la mitad de la meta con avance
-- validado y nuevo plazo no mayor al 30 % del inicialmente establecido. (Los 15 días hábiles de
-- anticipación los verifica la aplicación con el calendario de festivos.)
create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default current_date)
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_prorrogas;
  a public.pm_acciones;
  v_ini date; v_fin date; v_max date;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno registran prórrogas';
  end if;
  if p_estado not in ('concedida','negada') then raise exception 'Estado de prórroga no válido'; end if;
  select * into v from public.pm_prorrogas where id = p_id for update;
  if not found then raise exception 'La prórroga no existe'; end if;
  if v.estado <> 'solicitada' then raise exception 'La prórroga ya fue resuelta'; end if;
  if p_estado = 'concedida' and v.tipo = 'accion' then
    select * into a from public.pm_acciones where id = v.accion_id for update;
    if coalesce(a.cantidad, 0) <= 0 or coalesce(a.avance, 0) / a.cantidad <= 0.5 then
      raise exception 'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)';
    end if;
    v_ini := a.fecha_inicio; v_fin := coalesce(a.fecha_fin_original, a.fecha_fin);
    v_max := v_fin + ceil((v_fin - v_ini) * 0.3)::int;
    if v.fecha_nueva > v_max then
      raise exception 'Artículo 16: el nuevo plazo no puede superar el 30 %% del inicialmente establecido (máximo %)', to_char(v_max, 'DD/MM/YYYY');
    end if;
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
  end if;
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, current_date), updated_at = now()
   where id = p_id;
end $$;
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

-- ---------- memoria documental ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('archivo', 'archivo', false, 52428800, array[
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/csv'])
on conflict (id) do nothing;
drop policy if exists archivo_leer on storage.objects;
create policy archivo_leer on storage.objects for select to authenticated
  using (bucket_id = 'archivo' and coalesce(public.current_rol(), '') in ('admin','alcalde','control_interno'));
drop policy if exists archivo_subir on storage.objects;
create policy archivo_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'archivo' and coalesce(public.current_rol(), '') in ('admin','control_interno'));
drop policy if exists archivo_borrar on storage.objects;
create policy archivo_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'archivo' and coalesce(public.current_rol(), '') = 'admin');

create table if not exists public.archivo_documentos (
  id               uuid primary key default gen_random_uuid(),
  plan_id          uuid references public.pm_planes(id) on delete set null,
  requerimiento_id uuid references public.requerimientos(id) on delete set null,
  tipo             text not null check (tipo in ('informe_final','plan_excel','formato_exportado','informe_avance','oficio','soporte','otro')),
  nombre           text not null,
  path             text not null unique,
  mime             text not null default '',
  tamano           bigint not null default 0,
  sha256           text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  radicado_orfeo   text not null default '',
  observaciones    text not null default '',
  subido_por       uuid default auth.uid(),
  subido_email     text not null default '',
  created_at       timestamptz not null default now(),
  eliminado_at     timestamptz,
  eliminado_por    uuid
);
create index if not exists archivo_doc_plan on public.archivo_documentos(plan_id);
alter table public.archivo_documentos enable row level security;
drop policy if exists archivo_doc_leer on public.archivo_documentos;
create policy archivo_doc_leer on public.archivo_documentos for select to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','alcalde','control_interno'));
drop policy if exists archivo_doc_subir on public.archivo_documentos;
create policy archivo_doc_subir on public.archivo_documentos for insert to authenticated
  with check (coalesce(public.current_rol(), '') in ('admin','control_interno'));
drop policy if exists archivo_doc_papelera on public.archivo_documentos;
create policy archivo_doc_papelera on public.archivo_documentos for update to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','control_interno'))
  with check (coalesce(public.current_rol(), '') in ('admin','control_interno'));
-- borrar de verdad: solo el Super administrador y solo lo que ya está en la papelera
drop policy if exists archivo_doc_purgar on public.archivo_documentos;
create policy archivo_doc_purgar on public.archivo_documentos for delete to authenticated
  using (coalesce(public.current_rol(), '') = 'admin' and eliminado_at is not null);
revoke all on public.archivo_documentos from anon;
grant select, insert, update, delete on public.archivo_documentos to authenticated;
-- el contenido de un documento no cambia: solo se envía a la papelera o se restaura
create or replace function public.archivo_doc_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.path is distinct from old.path or new.sha256 is distinct from old.sha256 or new.tamano is distinct from old.tamano then
    raise exception 'El archivo de un documento no se puede reemplazar: suba uno nuevo';
  end if;
  new.eliminado_por := case when new.eliminado_at is null then null else coalesce(new.eliminado_por, auth.uid()) end;
  return new;
end $$;
drop trigger if exists trg_archivo_doc_guard on public.archivo_documentos;
create trigger trg_archivo_doc_guard before update on public.archivo_documentos
  for each row execute function public.archivo_doc_guard();
drop trigger if exists trg_audit_archivo_doc on public.archivo_documentos;
create trigger trg_audit_archivo_doc after insert or update or delete on public.archivo_documentos
  for each row execute function public.audit_trigger();

-- ---------- informes semestrales de avance (art. 11) ----------
create table if not exists public.pm_informes_avance (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.pm_planes(id) on delete cascade,
  corte          date not null check (to_char(corte, 'MM-DD') in ('06-30','12-31')),
  fecha_envio    date not null,
  radicado_orfeo text not null default '',
  documento_id   uuid references public.archivo_documentos(id) on delete set null,
  observaciones  text not null default '',
  created_by     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (plan_id, corte)
);
alter table public.pm_informes_avance enable row level security;
drop policy if exists pm_inf_read on public.pm_informes_avance;
create policy pm_inf_read on public.pm_informes_avance for select to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','alcalde','control_interno'));
drop policy if exists pm_inf_write on public.pm_informes_avance;
create policy pm_inf_write on public.pm_informes_avance for all to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','control_interno'))
  with check (coalesce(public.current_rol(), '') in ('admin','control_interno'));
revoke all on public.pm_informes_avance from anon;
grant select, insert, update, delete on public.pm_informes_avance to authenticated;
drop trigger if exists trg_audit_pm_inf on public.pm_informes_avance;
create trigger trg_audit_pm_inf after insert or update or delete on public.pm_informes_avance
  for each row execute function public.audit_trigger();

-- ---------- papelera: restaurar desde la bitácora ----------
-- txid agrupa lo que se eliminó en una misma operación (un plan con sus hallazgos, acciones y avances)
-- Sin valor por defecto al crearla: así los registros anteriores quedan en NULL (no comparten un mismo número)
alter table public.audit_log add column if not exists txid bigint;
alter table public.audit_log alter column txid set default txid_current();
create table if not exists public.pm_restauraciones (
  audit_id        bigint primary key references public.audit_log(id),
  restaurado_por  uuid default auth.uid(),
  restaurado_at   timestamptz not null default now()
);
alter table public.pm_restauraciones enable row level security;
drop policy if exists pm_rest_read on public.pm_restauraciones;
create policy pm_rest_read on public.pm_restauraciones for select to authenticated
  using (coalesce(public.current_rol(), '') in ('admin','control_interno'));
revoke all on public.pm_restauraciones from anon;
grant select on public.pm_restauraciones to authenticated;

-- Dos eliminaciones son de la misma operación si comparten txid; en registros anteriores a este script
-- (txid NULL), si son del mismo plan y ocurrieron en el mismo instante (± 2 segundos)
create or replace function public.pm_misma_operacion(a public.audit_log, b public.audit_log)
returns boolean language sql immutable as $$
  select case
    when a.txid is not null and b.txid is not null then a.txid = b.txid
    when a.txid is null and b.txid is null then
      abs(extract(epoch from (a.created_at - b.created_at))) <= 2
      and coalesce(a.payload->>'plan_id', a.registro_id) = coalesce(b.payload->>'plan_id', b.registro_id)
      and (a.tabla = 'pm_planes' or b.tabla <> 'pm_planes')
    else false
  end
$$;

-- Vuelve a insertar una fila tal como estaba, con las columnas que existan hoy (las nuevas toman su valor por defecto)
create or replace function public.pm_reinsertar(p_tabla text, p_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_cols text;
begin
  if p_tabla not in ('pm_planes','pm_hallazgos','pm_acciones','pm_avances','pm_traslados','pm_prorrogas','pm_informes_avance') then
    raise exception 'Tabla no restaurable: %', p_tabla;
  end if;
  select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into v_cols
    from information_schema.columns c
   where c.table_schema = 'public' and c.table_name = p_tabla and p_payload ? c.column_name;
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
                 p_tabla, v_cols, v_cols, p_tabla) using p_payload;
end $$;
revoke all on function public.pm_reinsertar(text, jsonb) from public, anon, authenticated;

-- Lo que hay en la papelera: eliminaciones «de primer nivel» aún no restauradas
create or replace function public.pm_papelera()
returns table (audit_id bigint, tabla text, registro_id text, plan_id text, descripcion text,
               eliminado_por text, eliminado_at timestamptz, dependientes int)
language sql security definer set search_path = public stable as $$
  select a.id, a.tabla, a.registro_id,
         coalesce(a.payload->>'plan_id', a.registro_id),
         case a.tabla
           when 'pm_planes' then coalesce(a.payload->>'ejercicio', '')
           when 'pm_hallazgos' then 'Hallazgo ' || coalesce(a.payload->>'numero', '') || ': ' || left(coalesce(a.payload->>'descripcion', ''), 140)
           when 'pm_acciones' then left(coalesce(a.payload->>'accion', ''), 160)
           when 'pm_traslados' then 'Traslado ' || coalesce(a.payload->>'tipo', '') || ' a ' || coalesce(a.payload->>'destino', '')
         end,
         a.usuario, a.created_at,
         (select count(*)::int from public.audit_log d
           where d.accion = 'DELETE' and d.id <> a.id and public.pm_misma_operacion(a, d)
             and d.tabla in ('pm_hallazgos','pm_acciones','pm_avances','pm_traslados','pm_prorrogas','pm_informes_avance'))
    from public.audit_log a
   where coalesce(public.current_rol(), '') in ('admin','control_interno')
     and a.accion = 'DELETE'
     and a.tabla in ('pm_planes','pm_hallazgos','pm_acciones','pm_traslados')
     and not exists (select 1 from public.pm_restauraciones r where r.audit_id = a.id)
     -- de primer nivel: su «padre» no se eliminó en la misma operación
     and not exists (
       select 1 from public.audit_log p
        where p.accion = 'DELETE' and p.id <> a.id and public.pm_misma_operacion(a, p)
          and ((p.tabla = 'pm_planes' and a.tabla <> 'pm_planes' and p.registro_id = a.payload->>'plan_id')
            or (p.tabla = 'pm_hallazgos' and a.tabla in ('pm_acciones','pm_traslados') and p.registro_id = a.payload->>'hallazgo_id')))
   order by a.created_at desc
   limit 500
$$;
revoke all on function public.pm_papelera() from public, anon;
grant execute on function public.pm_papelera() to authenticated;

-- Restaura lo eliminado en una operación: el elemento y todo lo que se eliminó con él (en orden)
create or replace function public.pm_restaurar(p_audit_id bigint)
returns text language plpgsql security definer set search_path = public as $$
declare
  a public.audit_log;
  d record;
  n int := 0;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno restauran desde la papelera';
  end if;
  select * into a from public.audit_log where id = p_audit_id;
  if not found or a.accion <> 'DELETE' or a.tabla not in ('pm_planes','pm_hallazgos','pm_acciones','pm_traslados') then
    raise exception 'No es un elemento de la papelera';
  end if;
  if exists (select 1 from public.pm_restauraciones where audit_id = p_audit_id) then
    raise exception 'Este elemento ya fue restaurado';
  end if;
  if a.tabla <> 'pm_planes' and not exists (select 1 from public.pm_planes where id = (a.payload->>'plan_id')::uuid) then
    raise exception 'Primero restaure el plan al que pertenece';
  end if;
  perform set_config('pm.interno', '1', true);
  for d in
    select x.* from public.audit_log x
     where x.accion = 'DELETE'
       and (x.id = a.id or (public.pm_misma_operacion(a, x)
            and x.tabla in ('pm_planes','pm_hallazgos','pm_acciones','pm_avances','pm_traslados','pm_prorrogas','pm_informes_avance')))
       and not exists (select 1 from public.pm_restauraciones r where r.audit_id = x.id)
     order by array_position(array['pm_planes','pm_hallazgos','pm_acciones','pm_avances','pm_traslados','pm_prorrogas','pm_informes_avance'], x.tabla), x.id
  loop
    begin
      perform public.pm_reinsertar(d.tabla, d.payload);
    exception when unique_violation then
      raise exception 'No se puede restaurar: ya existe un registro igual (por ejemplo, un hallazgo con el mismo número). Revíselo y vuelva a intentar.';
    end;
    insert into public.pm_restauraciones (audit_id) values (d.id);
    n := n + 1;
  end loop;
  perform set_config('pm.interno', '', true);
  return n || ' registro(s) restaurado(s)';
end $$;
revoke all on function public.pm_restaurar(bigint) from public, anon;
grant execute on function public.pm_restaurar(bigint) to authenticated;

create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno importan planes';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica,
         resolucion, fecha_radicacion_informe, plan_origen_id)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          coalesce(nullif(pl->>'estado', ''), 'en_ejecucion'),
          coalesce(pl->>'observaciones', ''), nullif(pl->>'requerimiento_id', '')::uuid,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, nullif(pl->>'plan_origen_id', '')::uuid)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, nullif(a->>'dependencia_id', '')::bigint, coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              coalesce(a->>'obs_ci', ''), case when coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;
revoke all on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- Verificación
select (select count(*) from information_schema.tables where table_schema = 'public'
         and table_name in ('pm_prorrogas','pm_informes_avance','archivo_documentos','pm_restauraciones')) as tablas_nuevas,
       (select count(*) from storage.buckets where id = 'archivo') as deposito_archivo;

-- >>>>>>>>>>>>>>>>>>>> 22_fecha_colombia.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 22 · Fecha de Colombia en lugar de la fecha del servidor (UTC)
-- El servidor está en UTC (verificado el 30-oct-2026): entre las 7:00 p. m. y la medianoche de Colombia,
-- current_date da el día siguiente. Este script reemplaza current_date por public.hoy_colombia() en:
--   * la vista v_requerimientos (días restantes y semáforo),
--   * el valor por defecto de requerimientos.fecha_radicacion,
--   * las funciones cerrar_requerimiento, sembrar_desde_historico, pm_reportar_avance y pm_resolver_prorroga.
-- No cambia la zona horaria de la base, ni las tareas programadas, ni ningún dato guardado.
-- Protección: antes de cambiar algo revisa que cada función sea la versión esperada (huella md5 del código sin CR:
-- la de producción al 2-nov-2026, la de los scripts 01, 12, 13 y 20 en una instalación nueva con
-- 00_instalar_todo.sql, o la que deja este script), que siga siendo security definer con
-- search_path=public, y que la vista tenga las 21 columnas esperadas. Si algo no coincide, se detiene sin cambiar
-- nada (todo va en una sola transacción). Se puede ejecutar más de una vez.
-- La vista y las funciones se reemplazan con "create or replace": conservan su dueño y sus permisos actuales.
-- Al final, la consulta de verificación (sirve a cualquier hora).
-- =====================================================================

-- 1. Protección
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (producción al 2-nov-2026, versión nueva de este script, scripts del repositorio en una instalación nueva)
    'cerrar_requerimiento',    jsonb_build_array('bdddb0081e6f671a41444cfce78e0613', '33f3daf9abb9a3d37db5be767bfaaec7', '404386d20d402fa91336060e8661fbc8'),
    'sembrar_desde_historico', jsonb_build_array('d9c8b62a695b77afc7c56caaf094a29e', '446824683ec4fdda1678e334baca06cd', 'ba665dd95bcb8cea98af763eaab7d8b1'),
    'pm_reportar_avance',      jsonb_build_array('1f2fe7b806ef75231e90283777947492', '9353a8d39696fa63eaeaeb1ac3b2ed35', 'b2cdc79c5971a82c068ac768723dbe02'),
    'pm_resolver_prorroga',    jsonb_build_array('c2e4461c895bdb6cb1bb5ec217309fb7', 'f913cd5e8167cf0ef77350f0ab0f4a5f', 'c2e4461c895bdb6cb1bb5ec217309fb7'));
  v_columnas constant text := 'id,radicado,vigencia,ente_id,dependencia_id,asunto,fecha_radicacion,fecha_limite,'
    || 'estado,orfeo_salida,fecha_cierre,soporte_path,soporte_hash,escalado_at,created_by,created_at,'
    || 'ente,ente_sigla,dependencia,dias_restantes,semaforo';
  r   record;
  v_n int;
  v_t text;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(replace(p.prosrc, E'\r', ''))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  select string_agg(column_name, ',' order by ordinal_position) into v_t
    from information_schema.columns where table_schema = 'public' and table_name = 'v_requerimientos';
  if v_t is distinct from v_columnas then
    raise exception 'La vista v_requerimientos no tiene las 21 columnas esperadas (tiene: %). No se cambió nada.', v_t;
  end if;
end $$;

-- 2. Fecha de Colombia (UTC-5 todo el año, sin horario de verano). fecha_colombia(ts) permite verificarla a cualquier hora.
create or replace function public.fecha_colombia(p_ts timestamptz)
returns date language sql stable set search_path = '' as $$ select (p_ts at time zone 'America/Bogota')::date $$;
create or replace function public.hoy_colombia()
returns date language sql stable set search_path = '' as $$ select public.fecha_colombia(now()) $$;
-- La vista usa security_invoker: quien la consulta (anon, authenticated o service_role) debe poder ejecutarlas.
revoke all on function public.fecha_colombia(timestamptz), public.hoy_colombia() from public;
grant execute on function public.fecha_colombia(timestamptz), public.hoy_colombia() to anon, authenticated, service_role;

-- 3. Valor por defecto de la fecha de radicación
alter table public.requerimientos alter column fecha_radicacion set default public.hoy_colombia();

-- 4. Vista: las mismas 21 columnas y en el mismo orden que en producción (sin hist_key), con la fecha de Colombia
create or replace view public.v_requerimientos with (security_invoker = true) as
select
  r.id, r.radicado, r.vigencia, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite,
  r.estado, r.orfeo_salida, r.fecha_cierre, r.soporte_path, r.soporte_hash, r.escalado_at, r.created_by, r.created_at,
  e.nombre as ente,
  e.sigla  as ente_sigla,
  d.nombre as dependencia,
  (r.fecha_limite - public.hoy_colombia()) as dias_restantes,
  case
    when r.estado = 'cerrado' then 'verde'
    when (r.fecha_limite - public.hoy_colombia()) <= (select dias_rojo from public.config where id = 1) then 'rojo'
    else 'amarillo'
  end as semaforo
from public.requerimientos r
join public.entes e        on e.id = r.ente_id
join public.dependencias d on d.id = r.dependencia_id;

-- 5. Funciones: copia de su definición en el repositorio (01, 12, 13 y 20), cambiando solo
--    current_date por public.hoy_colombia(). Sin grant ni revoke: conservan sus permisos actuales.
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if v_rol not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol <> 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > public.hoy_colombia() then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;

  begin
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;

create or replace function public.sembrar_desde_historico()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede sembrar casos desde el histórico';
  end if;

  -- Entes y dependencias que falten, con el nombre oficial del histórico
  insert into public.entes (nombre)
    select distinct h.ente from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
       and coalesce(trim(h.ente), '') <> ''
  on conflict (nombre) do nothing;
  insert into public.dependencias (nombre, activo)
    select distinct h.organismo, true from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  on conflict (nombre) do nothing;

  insert into public.requerimientos
    (hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, created_by)
  select
    k.hist_key,
    coalesce(nullif(trim(h.radicacion_ente), ''), nullif(trim(h.orfeo_entrada), ''), 'Sin número'),
    h.vigencia,
    e.id,
    d.id,
    case when length(trim(coalesce(h.asunto, ''))) > 3 then trim(h.asunto) else 'Sin asunto registrado' end,
    least(coalesce(h.fecha_recibo, h.fecha_maxima, public.hoy_colombia()), coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia())),
    coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia()),
    null
  from public.historico_requerimientos h
  cross join lateral (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as hist_key
  ) k
  join public.entes e on e.nombre = h.ente
  join public.dependencias d on d.nombre = h.organismo
  where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
    and not exists (select 1 from public.requerimientos r where r.hist_key = k.hist_key)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;

  if p_validar and v_rol in ('admin','control_interno') then
    perform public.pm_revisar_avance(v_id, 'validado', 'Registrado y validado por ' || v_mail);
  end if;
  return v_id;
end $$;

create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default public.hoy_colombia())
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_prorrogas;
  a public.pm_acciones;
  v_ini date; v_fin date; v_max date;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno registran prórrogas';
  end if;
  if p_estado not in ('concedida','negada') then raise exception 'Estado de prórroga no válido'; end if;
  select * into v from public.pm_prorrogas where id = p_id for update;
  if not found then raise exception 'La prórroga no existe'; end if;
  if v.estado <> 'solicitada' then raise exception 'La prórroga ya fue resuelta'; end if;
  if p_estado = 'concedida' and v.tipo = 'accion' then
    select * into a from public.pm_acciones where id = v.accion_id for update;
    if coalesce(a.cantidad, 0) <= 0 or coalesce(a.avance, 0) / a.cantidad <= 0.5 then
      raise exception 'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)';
    end if;
    v_ini := a.fecha_inicio; v_fin := coalesce(a.fecha_fin_original, a.fecha_fin);
    v_max := v_fin + ceil((v_fin - v_ini) * 0.3)::int;
    if v.fecha_nueva > v_max then
      raise exception 'Artículo 16: el nuevo plazo no puede superar el 30 %% del inicialmente establecido (máximo %)', to_char(v_max, 'DD/MM/YYYY');
    end if;
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
  end if;
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
end $$;


-- =====================================================================
-- Verificación (solo lectura; sirve a cualquier hora). Todas las columnas deben salir en true.
-- =====================================================================
select
  public.fecha_colombia('2026-10-31 04:00:00+00') = date '2026-10-30'   as las_11_pm_es_el_mismo_dia,     -- 30-oct 11:00 p. m. en Cali
  public.fecha_colombia('2026-10-30 04:59:59+00') = date '2026-10-29'   as las_11_59_pm_es_el_mismo_dia,  -- 29-oct 11:59:59 p. m.
  public.fecha_colombia('2026-10-30 05:00:00+00') = date '2026-10-30'   as medianoche_cambia_de_dia,      -- 30-oct 12:00 a. m.
  public.hoy_colombia() = (now() at time zone 'America/Bogota')::date   as hoy_colombia_ok,
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento','sembrar_desde_historico','pm_reportar_avance','pm_resolver_prorroga')
      and p.prosecdef and p.proowner = 'postgres'::regrole and p.proconfig = array['search_path=public']
      and p.prosrc not ilike '%current_date%'
      and pg_get_function_arguments(p.oid) not ilike '%current_date%') = 4 as funciones_ok,
  pg_get_viewdef('public.v_requerimientos'::regclass) not ilike '%current_date%' as vista_sin_current_date,
  (select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns
    where table_schema = 'public' and table_name = 'v_requerimientos')
    = 'id,radicado,vigencia,ente_id,dependencia_id,asunto,fecha_radicacion,fecha_limite,estado,orfeo_salida,'
      || 'fecha_cierre,soporte_path,soporte_hash,escalado_at,created_by,created_at,ente,ente_sigla,dependencia,'
      || 'dias_restantes,semaforo'                                         as vista_21_columnas,
  (select reloptions from pg_class where oid = 'public.v_requerimientos'::regclass)
    @> array['security_invoker=true']                                  as vista_security_invoker,
  (select column_default from information_schema.columns
    where table_schema = 'public' and table_name = 'requerimientos' and column_name = 'fecha_radicacion')
    ilike '%hoy_colombia%'                                             as default_fecha_ok;

-- Permisos (para comparar con los de antes del script; deben ser iguales):
--   vista: anon, authenticated, postgres y service_role con los 7 permisos;
--   cerrar_requerimiento: {=X/postgres, postgres, authenticated, service_role}; las otras 3 sin =X.
select 'vista'::text as objeto, grantee::text as rol_o_permisos,
       string_agg(privilege_type::text, ', ' order by privilege_type::text) as permisos
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'v_requerimientos'
group by grantee
union all
select proname::text, proacl::text, null::text from pg_proc
where pronamespace = 'public'::regnamespace
  and proname in ('cerrar_requerimiento','sembrar_desde_historico','pm_reportar_avance','pm_resolver_prorroga',
                  'hoy_colombia','fecha_colombia')
order by 1, 2;

-- >>>>>>>>>>>>>>>>>>>> 23_respaldo_texto.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 23 · Copias de seguridad que conservan los decimales exactos (formato 3)
-- La función "respaldo" leía las tablas como números de JavaScript, que no guardan los ceros de la derecha:
-- 100.00 quedaba como 100. Los datos se restauraban bien (las columnas tienen 2 decimales fijos), pero la copia
-- de cada fila que guarda la auditoría (audit_log.payload) cambiaba de texto y la cadena de huellas SHA-256
-- dejaba de verificar después de restaurar.
-- respaldo_lote() entrega cada lote de una tabla como el texto JSON que genera PostgreSQL, con los números tal
-- como están guardados. Solo lee; la usa la función "respaldo" con la llave de servicio (service_role).
-- Requiere: scripts 01 a 20. Se puede ejecutar más de una vez. No cambia ningún dato.
-- =====================================================================

create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  -- Solo las tablas de la copia (las mismas de supabase/functions/respaldo/index.ts)
  if p_tabla <> all (array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log',
      'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual',
      'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados',
      'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'eventos_sistema', 'audit_log',
      'pm_restauraciones']) then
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
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;

-- Verificación: debe dar true en las tres columnas.
select
  (select prosecdef from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure) as security_definer,
  has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')   as service_role_puede,
  not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as usuarios_no_pueden;

-- >>>>>>>>>>>>>>>>>>>> 24_avisos_planes.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 24 · Aviso diario de planes de mejoramiento (función avisos-planes)
--  * Configuración: casilla de activación (APAGADA por defecto), correo de copia a Control Interno (vacío o
--    @cali.gov.co) y el resultado del último envío.
--  * Tabla pm_avisos: un registro por aviso enviado (acción, tipo "previo" o "atraso" y fecha de terminación).
--    La regla única impide avisar dos veces lo mismo; si la acción recibe una prórroga, su fecha cambia y se avisa
--    de nuevo. Solo la escribe la función con la llave de servicio; la leen el Super administrador y Control Interno.
-- La programación de la tarea diaria va aparte, en supabase/25_programar_avisos.sql (siempre apagada).
-- Requiere: scripts 01 a 20. Se puede ejecutar más de una vez. No cambia ningún dato existente.
-- =====================================================================

-- 1. Configuración
alter table public.config add column if not exists avisos_activo boolean not null default false;
alter table public.config add column if not exists avisos_copia_correo text not null default '';
alter table public.config drop constraint if exists config_avisos_copia_ok;
alter table public.config add constraint config_avisos_copia_ok
  check (avisos_copia_correo = '' or lower(avisos_copia_correo) ~ '^[a-z0-9._%+-]+@cali\.gov\.co$');
alter table public.config add column if not exists avisos_ultimo timestamptz;
alter table public.config add column if not exists avisos_ultimo_detalle text not null default '';

-- 2. Avisos enviados
create table if not exists public.pm_avisos (
  id             bigint generated always as identity primary key,
  accion_id      uuid not null references public.pm_acciones(id) on delete cascade,
  tipo           text not null check (tipo in ('previo', 'atraso')),
  fecha_fin      date not null,
  dependencia_id bigint references public.dependencias(id),
  correo         text not null default '',
  copia          text not null default '',
  created_at     timestamptz not null default now(),
  constraint pm_avisos_unico unique (accion_id, tipo, fecha_fin)
);
create index if not exists idx_pm_avisos_fecha on public.pm_avisos (created_at desc);
alter table public.pm_avisos enable row level security;
drop policy if exists pm_avisos_leer on public.pm_avisos;
create policy pm_avisos_leer on public.pm_avisos for select to authenticated
  using (public.current_rol() in ('admin', 'control_interno'));
revoke all on public.pm_avisos from anon, authenticated;
grant select on public.pm_avisos to authenticated;

-- 3. Auditoría: cada aviso registrado (y cada reserva liberada si el correo falla) queda en la cadena
drop trigger if exists trg_audit_pm_avisos on public.pm_avisos;
create trigger trg_audit_pm_avisos after insert or delete on public.pm_avisos
  for each row execute function public.audit_trigger();

-- Verificación: debe dar true en las cuatro columnas
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'config'
     and column_name in ('avisos_activo', 'avisos_copia_correo', 'avisos_ultimo', 'avisos_ultimo_detalle')) = 4 as configuracion_ok,
  (select not avisos_activo from public.config where id = 1)                                                    as aviso_apagado,
  to_regclass('public.pm_avisos') is not null                                                                    as tabla_ok,
  (select relrowsecurity from pg_class where oid = 'public.pm_avisos'::regclass)                                 as rls_activo;

-- >>>>>>>>>>>>>>>>>>>> 26_permisos_sobrantes.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 26 · Quita permisos sobrantes (pendientes de seguridad detectados en producción el 2-nov-2026)
-- 1. La vista v_requerimientos daba a anon (sin sesión) los 7 permisos y a authenticated también los de escritura.
--    El repositorio solo le da SELECT a authenticated (01_schema.sql). Supabase agrega los demás por defecto.
--    Hoy no se podía abusar (la vista usa security_invoker y las tablas tienen RLS sin políticas para anon),
--    pero un permiso que no se usa no debe existir.
-- 2. cerrar_requerimiento tenía permiso de ejecución para PUBLIC (cualquier rol). La función revisa el rol por
--    dentro y rechaza a quien no tiene sesión, pero el permiso debe ser solo de authenticated (01_schema.sql).
-- service_role (la llave del servidor, nunca en el navegador) no se toca.
-- Requiere: scripts 01 a 22. Se puede ejecutar más de una vez. No cambia ningún dato.
-- =====================================================================

revoke all on public.v_requerimientos from anon;
revoke insert, update, delete, truncate, references, trigger on public.v_requerimientos from authenticated;
grant select on public.v_requerimientos to authenticated;

revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;

-- Verificación: todo debe salir en true.
select
  not exists (select 1 from information_schema.role_table_grants
              where table_schema = 'public' and table_name = 'v_requerimientos' and grantee = 'anon')
                                                                          as vista_sin_anon,
  (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'v_requerimientos' and grantee = 'authenticated')
    = 'SELECT'                                                            as vista_authenticated_solo_lectura,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
              where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure
                and a.grantee = 0 and a.privilege_type = 'EXECUTE')       as cerrar_sin_public,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
                                                                          as cerrar_sin_anon,
  has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
                                                                          as cerrar_con_authenticated;

-- >>>>>>>>>>>>>>>>>>>> 27_admin_exige_codigo.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 27 · El Super administrador SIEMPRE necesita el código de verificación en dos pasos en la base de datos
--
-- Antes (script 14): la base le quitaba el rol a una cuenta de supervisión que entrara solo con la contraseña,
-- pero SOLO si esa cuenta ya tenía la verificación activada. Un administrador que nunca la activó entraba
-- con la contraseña y, llamando a la base sin pasar por la pantalla de la app, actuaba como administrador.
-- Si alguien le robaba la contraseña, tenía el control completo.
--
-- Ahora:
--   · Super administrador: la base solo le reconoce el rol si la sesión viene con el código (aal2),
--     tenga o no la verificación activada. Sin código puede entrar, ver su propio perfil y activarla
--     (la app ya lo lleva a esa pantalla), pero no puede leer ni cambiar nada como administrador.
--   · Alcalde y Control Interno: igual que antes (recomendada; si la activaron, se exige el código).
--   · Secretarios y enlaces: igual que antes.
-- Las funciones Edge gestion-cuentas y respaldo aplican la misma regla.
--
-- Requiere: scripts 01 a 26. Se puede ejecutar más de una vez. No cambia ningún dato.
-- =====================================================================

-- 0. Antes de cambiar: administradores activos y si ya tienen la verificación activada.
--    Quien salga con tiene_codigo = false deberá activarla en su próximo ingreso (la app se lo pide).
select p.email, exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified') as tiene_codigo
  from public.profiles p
 where p.rol = 'admin' and p.activo
 order by p.email;

-- 1. Rol efectivo según el nivel de verificación de la sesión
create or replace function public.current_rol()
returns text language sql stable security definer set search_path = public as $$
  select case
           when p.rol = 'admin'
            and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
           then null
           when p.rol in ('alcalde','control_interno')
            and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
            and exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')
           then null
           else p.rol
         end
    from public.profiles p
   where p.id = auth.uid() and p.activo
$$;

-- 2. Verificación: en el editor SQL de Supabase no hay sesión de usuario, así que sale null (es lo esperado).
--    La prueba real: entrar a la app como administrador con el código y comprobar que todo funciona igual.
select public.current_rol() as rol_en_esta_sesion,
       position('p.rol = ''admin''' in pg_get_functiondef('public.current_rol()'::regprocedure)) > 0 as admin_exige_codigo;

-- >>>>>>>>>>>>>>>>>>>> 28_planes_quien_hace_que.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 28 · Planes de mejoramiento: QUIÉN HACE QUÉ (pedido de Control Interno, 17-nov-2026)
--
-- El hallazgo es de la dependencia: ella formula el análisis de causa y las acciones. Control Interno
-- verifica: valida o devuelve la formulación, observa y hace seguimiento; no formula. Quien califica
-- oficialmente es la Contraloría (se registra su evaluación).
--
--   · Dependencia (secretario o enlace): carga el informe con SUS hallazgos, formula el análisis de causa
--     (método de Calidad en Daruma: 5 porqués, espina de pescado o árbol de problema, con el formato
--     diligenciado en PDF) y las acciones, y los envía a Control Interno. Mientras no estén validados los
--     puede corregir; validados, ya no. Marca la fecha en que lo cargó en el SIA Contralorías.
--   · Control Interno: también carga el informe y asigna los hallazgos a su dependencia; ve todo; valida o
--     devuelve (con observación); deja observaciones y la calificación de seguimiento en las acciones;
--     registra la evaluación de la Contraloría. No escribe el análisis de causa ni las acciones.
--   · Alcalde / Despacho: solo consulta (igual que antes).
--   · Super administrador: todo, para corregir.
--
-- Los hallazgos que ya existen quedan «validado» (ya estaban formulados); los nuevos empiezan en «borrador».
-- Requiere: scripts 01 a 27. Se puede ejecutar más de una vez. No borra ni cambia datos existentes.
-- =====================================================================

-- 1. Columnas nuevas del hallazgo ---------------------------------------------------------------------------
-- Análisis de causa (lo formula la dependencia). «causa» (columna anterior) sigue siendo la causa que
-- describe la Contraloría en su informe.
alter table public.pm_hallazgos add column if not exists causa_metodo text not null default '';
alter table public.pm_hallazgos add column if not exists causa_raiz text not null default '';
alter table public.pm_hallazgos add column if not exists causa_documento text not null default '';
-- Lo que la dependencia diligencia en la app del formato de Calidad MEDE01.05.02.P019.F002 «Herramientas análisis
-- de causas para planes de mejoramiento por proceso» (sus 4 pestañas: lluvia de ideas, causa-efecto, 5 porqués y
-- árbol de problemas). La app lo exporta llenando el formato oficial, con su diseño.
alter table public.pm_hallazgos add column if not exists causa_detalle jsonb not null default '{}'::jsonb;
-- Formulación: borrador → enviado → validado | devuelto. Los hallazgos existentes quedan validados.
alter table public.pm_hallazgos add column if not exists formulacion_estado text not null default 'validado';
alter table public.pm_hallazgos alter column formulacion_estado set default 'borrador';
alter table public.pm_hallazgos add column if not exists formulacion_obs text not null default '';
alter table public.pm_hallazgos add column if not exists formulacion_enviado_por text not null default '';
alter table public.pm_hallazgos add column if not exists formulacion_enviado_at timestamptz;
alter table public.pm_hallazgos add column if not exists formulacion_revisado_por text not null default '';
alter table public.pm_hallazgos add column if not exists formulacion_revisado_at timestamptz;
alter table public.pm_hallazgos add column if not exists sia_cargado_at date;
-- Evaluación oficial de la Contraloría (la registra Control Interno)
alter table public.pm_hallazgos add column if not exists eval_cgsc text not null default '';
alter table public.pm_hallazgos add column if not exists eval_cgsc_obs text not null default '';
alter table public.pm_hallazgos add column if not exists eval_cgsc_fecha date;
alter table public.pm_planes add column if not exists puntaje_cgsc numeric(6,2);
alter table public.pm_planes add column if not exists eval_cgsc_fecha date;

alter table public.pm_hallazgos drop constraint if exists pm_hall_causa_metodo_ok;
alter table public.pm_hallazgos add constraint pm_hall_causa_metodo_ok
  check (causa_metodo in ('', 'cinco_porques', 'espina_pescado', 'arbol_problema', 'otro'));
alter table public.pm_hallazgos drop constraint if exists pm_hall_causa_detalle_ok;
alter table public.pm_hallazgos add constraint pm_hall_causa_detalle_ok
  check (jsonb_typeof(causa_detalle) = 'object' and pg_column_size(causa_detalle) < 200000);
alter table public.pm_hallazgos drop constraint if exists pm_hall_formulacion_ok;
alter table public.pm_hallazgos add constraint pm_hall_formulacion_ok
  check (formulacion_estado in ('borrador', 'enviado', 'validado', 'devuelto'));
alter table public.pm_hallazgos drop constraint if exists pm_hall_eval_cgsc_ok;
alter table public.pm_hallazgos add constraint pm_hall_eval_cgsc_ok
  check (eval_cgsc in ('', 'efectiva', 'parcialmente_efectiva', 'no_efectiva'));
alter table public.pm_planes drop constraint if exists pm_planes_puntaje_ok;
alter table public.pm_planes add constraint pm_planes_puntaje_ok
  check (puntaje_cgsc is null or (puntaje_cgsc >= 0 and puntaje_cgsc <= 100));

create index if not exists pm_hall_dep_idx on public.pm_hallazgos (dependencia_id);

-- 2. Guardas: cada rol solo cambia lo suyo -------------------------------------------------------------------
-- pm.interno = '1' lo ponen las funciones del módulo (importar, revisar, etc.): ahí no se aplican estas reglas.
create or replace function public.pm_interno() returns boolean language sql stable as $$
  select coalesce(current_setting('pm.interno', true), '') = '1'
$$;

-- Plan: la dependencia que lo crea lo deja en formulación y no cambia su estado
create or replace function public.pm_planes_rol_guard()
returns trigger language plpgsql as $$
declare v_rol text := public.current_rol();
begin
  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then return new; end if;
  if v_rol in ('secretario', 'enlace') then
    if tg_op = 'INSERT' then
      new.estado := 'formulacion';
    elsif new.estado is distinct from old.estado then
      raise exception 'El estado del plan lo cambia Control Interno';
    end if;
    if new.puntaje_cgsc is distinct from (case when tg_op = 'INSERT' then null else old.puntaje_cgsc end)
       or new.eval_cgsc_fecha is distinct from (case when tg_op = 'INSERT' then null else old.eval_cgsc_fecha end) then
      raise exception 'La evaluación de la Contraloría la registra Control Interno';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_pm_planes_rol_guard on public.pm_planes;
create trigger trg_pm_planes_rol_guard before insert or update on public.pm_planes
  for each row execute function public.pm_planes_rol_guard();

-- Hallazgo
create or replace function public.pm_hallazgos_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_estado_plan text;
begin
  if tg_op = 'INSERT' then
    select estado into v_estado_plan from public.pm_planes where id = new.plan_id;
    -- Importado o creado por el admin: formulado si el plan ya está en ejecución
    if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then
      if new.formulacion_estado = 'borrador' and v_estado_plan is distinct from 'formulacion' then
        new.formulacion_estado := 'validado';
      end if;
      return new;
    end if;
    -- Dependencia o Control Interno: todo hallazgo nuevo empieza en borrador y sin evaluación
    new.formulacion_estado := 'borrador';
    new.formulacion_obs := ''; new.formulacion_enviado_por := ''; new.formulacion_enviado_at := null;
    new.formulacion_revisado_por := ''; new.formulacion_revisado_at := null; new.sia_cargado_at := null;
    if v_rol in ('secretario', 'enlace') then
      new.eval_cgsc := ''; new.eval_cgsc_obs := ''; new.eval_cgsc_fecha := null;
    elsif v_rol = 'control_interno' then
      new.causa_metodo := ''; new.causa_raiz := ''; new.causa_documento := ''; new.causa_detalle := '{}'::jsonb;
    end if;
    return new;
  end if;

  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then return new; end if;
  -- El estado de la formulación y la fecha del SIA solo cambian con las funciones del módulo
  if new.formulacion_estado is distinct from old.formulacion_estado
     or new.formulacion_obs is distinct from old.formulacion_obs
     or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
     or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
     or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
     or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
     or new.sia_cargado_at is distinct from old.sia_cargado_at then
    raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
  end if;
  if v_rol in ('secretario', 'enlace') then
    if old.formulacion_estado not in ('borrador', 'devuelto') then
      raise exception 'El hallazgo ya fue enviado a Control Interno o validado: no se puede modificar';
    end if;
    if new.eval_cgsc is distinct from old.eval_cgsc or new.eval_cgsc_obs is distinct from old.eval_cgsc_obs
       or new.eval_cgsc_fecha is distinct from old.eval_cgsc_fecha then
      raise exception 'La evaluación de la Contraloría la registra Control Interno';
    end if;
  elsif v_rol = 'control_interno' then
    if new.causa_metodo is distinct from old.causa_metodo or new.causa_raiz is distinct from old.causa_raiz
       or new.causa_documento is distinct from old.causa_documento
       or new.causa_detalle is distinct from old.causa_detalle then
      raise exception 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_pm_hallazgos_rol_guard on public.pm_hallazgos;
create trigger trg_pm_hallazgos_rol_guard before insert or update on public.pm_hallazgos
  for each row execute function public.pm_hallazgos_rol_guard();

-- Acción: Control Interno no la formula (solo observación, estado de la observación, calificación de
-- seguimiento y traslado a otra dependencia); la dependencia no cambia la observación ni la calificación.
create or replace function public.pm_acciones_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_dif text[];
begin
  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if v_rol = 'control_interno' then
    -- Puede quitar una acción mal cargada (o al borrar su hallazgo), pero no crearla ni reescribirla
    if tg_op = 'DELETE' then return old; end if;
    if tg_op = 'INSERT' then
      raise exception 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
    end if;
    select array_agg(k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and k not in ('obs_ci', 'obs_ci_estado', 'obs_ci_at', 'cal_cumplimiento', 'cal_efectividad',
                     'dependencia_id', 'updated_at');
    if v_dif is not null then
      raise exception 'Control Interno no modifica la acción (%): déjelo en la observación', array_to_string(v_dif, ', ');
    end if;
  elsif v_rol in ('secretario', 'enlace') and tg_op = 'UPDATE' then
    if new.obs_ci is distinct from old.obs_ci or new.obs_ci_at is distinct from old.obs_ci_at
       or new.cal_cumplimiento is distinct from old.cal_cumplimiento
       or new.cal_efectividad is distinct from old.cal_efectividad then
      raise exception 'La observación y la calificación de seguimiento las registra Control Interno';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists trg_pm_acciones_rol_guard on public.pm_acciones;
create trigger trg_pm_acciones_rol_guard before insert or update or delete on public.pm_acciones
  for each row execute function public.pm_acciones_rol_guard();

-- 3. Permisos (RLS) -----------------------------------------------------------------------------------------
-- La dependencia ve los planes donde tiene hallazgos o acciones, y los que ella misma creó.
drop policy if exists pm_planes_read on public.pm_planes;
create policy pm_planes_read on public.pm_planes for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and (
        created_by = auth.uid()
     or exists (select 1 from public.pm_hallazgos h where h.plan_id = pm_planes.id and h.dependencia_id = public.current_dep())
     or exists (select 1 from public.pm_acciones a where a.plan_id = pm_planes.id and a.dependencia_id = public.current_dep())))
);
drop policy if exists pm_planes_write on public.pm_planes;
drop policy if exists pm_planes_ins on public.pm_planes;
create policy pm_planes_ins on public.pm_planes for insert to authenticated
  with check (public.current_rol() in ('admin','control_interno','secretario','enlace'));
drop policy if exists pm_planes_upd on public.pm_planes;
create policy pm_planes_upd on public.pm_planes for update to authenticated
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and created_by = auth.uid() and estado = 'formulacion'))
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and created_by = auth.uid()));
drop policy if exists pm_planes_del on public.pm_planes;
create policy pm_planes_del on public.pm_planes for delete to authenticated
  using (public.current_rol() in ('admin','control_interno'));

drop policy if exists pm_hall_read on public.pm_hallazgos;
create policy pm_hall_read on public.pm_hallazgos for select to authenticated using (
  public.current_rol() in ('admin','alcalde','control_interno')
  or (public.current_rol() in ('secretario','enlace') and (
        dependencia_id = public.current_dep()
     or exists (select 1 from public.pm_acciones a where a.hallazgo_id = pm_hallazgos.id and a.dependencia_id = public.current_dep())))
);
drop policy if exists pm_hall_write on public.pm_hallazgos;
drop policy if exists pm_hall_ins on public.pm_hallazgos;
create policy pm_hall_ins on public.pm_hallazgos for insert to authenticated
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()));
drop policy if exists pm_hall_upd on public.pm_hallazgos;
create policy pm_hall_upd on public.pm_hallazgos for update to authenticated
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()))
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()));
drop policy if exists pm_hall_del on public.pm_hallazgos;
create policy pm_hall_del on public.pm_hallazgos for delete to authenticated
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and formulacion_estado in ('borrador','devuelto')));

-- Acciones: la dependencia las formula mientras su hallazgo esté en borrador o devuelto
drop policy if exists pm_acc_write on public.pm_acciones;
drop policy if exists pm_acc_ins on public.pm_acciones;
create policy pm_acc_ins on public.pm_acciones for insert to authenticated
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.dependencia_id = public.current_dep() and h.formulacion_estado in ('borrador','devuelto'))));
drop policy if exists pm_acc_upd on public.pm_acciones;
create policy pm_acc_upd on public.pm_acciones for update to authenticated
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))))
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()));
drop policy if exists pm_acc_del on public.pm_acciones;
create policy pm_acc_del on public.pm_acciones for delete to authenticated
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));

-- 4. Funciones del flujo de formulación ----------------------------------------------------------------------
-- La dependencia envía el análisis de causa y las acciones de un hallazgo a Control Interno
create or replace function public.pm_enviar_formulacion(p_hallazgo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if not (v_rol = 'admin' or (v_rol in ('secretario','enlace') and h.dependencia_id = public.current_dep())) then
    raise exception 'Solo la dependencia responsable del hallazgo envía su formulación';
  end if;
  if h.formulacion_estado not in ('borrador','devuelto') then
    raise exception 'Este hallazgo ya fue enviado o validado';
  end if;
  if h.causa_metodo = '' or length(trim(h.causa_raiz)) < 10 then
    raise exception 'Falta el análisis de causa: elija el método y escriba la causa raíz';
  end if;
  if not exists (select 1 from public.pm_acciones where hallazgo_id = h.id) then
    raise exception 'Falta formular al menos una acción para este hallazgo';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = 'enviado', formulacion_enviado_por = v_mail, formulacion_enviado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- Control Interno valida o devuelve (con observación) la formulación de un hallazgo
create or replace function public.pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  if coalesce(v_rol, '') not in ('admin','control_interno') then
    raise exception 'Solo Control Interno valida o devuelve la formulación';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if h.formulacion_estado <> 'enviado' then
    raise exception 'La dependencia aún no ha enviado este hallazgo a revisión';
  end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Para devolverlo escriba la observación con los ajustes que debe hacer la dependencia';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = p_estado, formulacion_obs = coalesce(trim(p_observacion), ''),
         formulacion_revisado_por = v_mail, formulacion_revisado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- La dependencia (o Control Interno) registra la fecha en que cargó en el SIA los hallazgos validados
create or replace function public.pm_marcar_sia(p_plan uuid, p_fecha date)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_n int;
begin
  if coalesce(v_rol, '') not in ('admin','control_interno','secretario','enlace') then
    raise exception 'Sin permiso para registrar el cargue en el SIA';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'Fecha de cargue no válida'; end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set sia_cargado_at = p_fecha
   where plan_id = p_plan and formulacion_estado = 'validado'
     and (v_rol in ('admin','control_interno') or dependencia_id = public.current_dep());
  get diagnostics v_n = row_count;
  perform set_config('pm.interno', '', true);
  if v_n = 0 then raise exception 'No hay hallazgos validados de su dependencia en este plan'; end if;
  return v_n;
end $$;

-- ¿Ya se cargó este informe? (evita planes duplicados aunque el plan sea de otra dependencia)
create or replace function public.pm_buscar_informe(p_contraloria text, p_numero text)
returns table (plan_id uuid, ejercicio text, creado_por text, fecha_suscripcion date)
language sql stable security definer set search_path = public as $$
  select p.id, p.ejercicio, coalesce(pr.email, ''), p.fecha_suscripcion
    from public.pm_planes p
    left join public.profiles pr on pr.id = p.created_by
   where public.current_rol() is not null
     and length(trim(coalesce(p_numero, ''))) > 0
     and lower(trim(p.numero_informe)) = lower(trim(p_numero))
     and lower(trim(p.contraloria)) = lower(trim(coalesce(p_contraloria, '')))
$$;

revoke execute on function public.pm_enviar_formulacion(uuid), public.pm_revisar_formulacion(uuid, text, text),
  public.pm_marcar_sia(uuid, date), public.pm_buscar_informe(text, text) from public, anon;
grant execute on function public.pm_enviar_formulacion(uuid), public.pm_revisar_formulacion(uuid, text, text),
  public.pm_marcar_sia(uuid, date), public.pm_buscar_informe(text, text) to authenticated;

-- 5. Verificación: todo debe salir en true -------------------------------------------------------------------
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pm_hallazgos'
     and column_name in ('causa_metodo','causa_raiz','causa_documento','causa_detalle','formulacion_estado',
                         'sia_cargado_at','eval_cgsc')) = 7
                                                                                   as columnas_nuevas,
  not exists (select 1 from pg_policies where tablename in ('pm_planes','pm_hallazgos','pm_acciones')
                and policyname in ('pm_planes_write','pm_hall_write','pm_acc_write'))  as politicas_reemplazadas,
  (select count(*) from pg_trigger where tgname in ('trg_pm_planes_rol_guard','trg_pm_hallazgos_rol_guard',
     'trg_pm_acciones_rol_guard')) = 3                                                  as guardas_instaladas,
  (select count(*) from public.pm_hallazgos where formulacion_estado = 'borrador') = 0
    or exists (select 1 from public.pm_planes where estado = 'formulacion')            as existentes_quedan_validados;

-- >>>>>>>>>>>>>>>>>>>> 29_planes_importa_dependencia.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 29 · Planes de mejoramiento: la DEPENDENCIA también carga el informe desde el archivo de la Contraloría
-- (pedido de Control Interno, 17-nov-2026; complementa el script 28 «quién hace qué»).
--
-- pm_importar (scripts 13, 18, 19 y 20) solo dejaba importar al Super administrador y a Control Interno.
-- Ahora también al secretario y al enlace, con estas reglas:
--   · el plan que importa una dependencia queda «en formulación» (sus hallazgos, en borrador, para formular);
--   · el número del informe final es obligatorio y, si ya está cargado (mismo número y misma contraloría), se
--     rechaza y se dice quién lo cargó;
--   · del archivo solo se importan las acciones de SU dependencia; las demás no (las formula cada dependencia);
--   · los avances del archivo no se importan (los avances se reportan con soporte y los valida Control Interno).
-- Para el Super administrador y Control Interno no cambia nada.
-- Requiere: scripts 01 a 28. Se puede ejecutar más de una vez. No cambia datos existentes.
-- =====================================================================

create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_es_dep boolean;
  v_dup record;
begin
  if auth.uid() is not null and v_rol not in ('admin','control_interno','secretario','enlace') then
    raise exception 'Su rol no puede importar planes de mejoramiento';
  end if;
  v_es_dep := auth.uid() is not null and v_rol in ('secretario','enlace');
  if v_es_dep and v_dep is null then
    raise exception 'Su cuenta no tiene dependencia asignada: pida al Super administrador que la asigne';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  -- Sin el número del informe no se puede saber si ya lo cargó otra dependencia
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) = 0 then
    raise exception 'Escriba el número del informe final de la Contraloría';
  end if;
  -- Informe ya cargado (la dependencia no puede verlo si es de otra, por eso se busca aquí)
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) > 0 then
    select p2.ejercicio, coalesce(pr.email, '') as quien into v_dup
      from public.pm_planes p2 left join public.profiles pr on pr.id = p2.created_by
     where lower(trim(p2.numero_informe)) = lower(trim(pl->>'numero_informe'))
       and lower(trim(p2.contraloria)) = lower(trim(coalesce(pl->>'contraloria', '')))
     limit 1;
    if found then
      raise exception 'Este informe ya fue cargado (plan «%»%). Pida a Control Interno que le asigne sus hallazgos.',
        v_dup.ejercicio, case when v_dup.quien <> '' then ', por ' || v_dup.quien else '' end;
    end if;
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica,
         resolucion, fecha_radicacion_informe, plan_origen_id)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          case when v_es_dep then 'formulacion' else coalesce(nullif(pl->>'estado', ''), 'en_ejecucion') end,
          coalesce(pl->>'observaciones', ''), nullif(pl->>'requerimiento_id', '')::uuid,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, nullif(pl->>'plan_origen_id', '')::uuid)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      -- La dependencia solo trae sus propias acciones (las demás las formula cada dependencia)
      if v_es_dep and coalesce(nullif(a->>'dependencia_id', '')::bigint, v_dep) <> v_dep then
        continue;
      end if;
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, case when v_es_dep then v_dep else nullif(a->>'dependencia_id', '')::bigint end,
              coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              case when v_es_dep then '' else coalesce(a->>'obs_ci', '') end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if not v_es_dep and nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;

revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- Archivo documental (script 20): la dependencia guarda el archivo original del informe que carga en el plan, y
-- ve solo los documentos que ella misma subió. Lo de Control Interno y de otras dependencias sigue sin verlo.
drop policy if exists archivo_doc_subir_dep on public.archivo_documentos;
create policy archivo_doc_subir_dep on public.archivo_documentos for insert to authenticated
  with check (coalesce(public.current_rol(), '') in ('secretario','enlace')
              and subido_por = auth.uid() and plan_id is not null
              and exists (select 1 from public.pm_planes p where p.id = plan_id));
drop policy if exists archivo_doc_leer_dep on public.archivo_documentos;
create policy archivo_doc_leer_dep on public.archivo_documentos for select to authenticated
  using (coalesce(public.current_rol(), '') in ('secretario','enlace') and subido_por = auth.uid());
drop policy if exists archivo_subir_dep on storage.objects;
create policy archivo_subir_dep on storage.objects for insert to authenticated
  with check (bucket_id = 'archivo' and coalesce(public.current_rol(), '') in ('secretario','enlace')
              and exists (select 1 from public.pm_planes p where p.id::text = split_part(name, '/', 1)));
drop policy if exists archivo_leer_dep on storage.objects;
create policy archivo_leer_dep on storage.objects for select to authenticated
  using (bucket_id = 'archivo' and coalesce(public.current_rol(), '') in ('secretario','enlace')
         and exists (select 1 from public.archivo_documentos d where d.path = name and d.subido_por = auth.uid()));

-- Verificación: debe salir true
select position('v_es_dep' in pg_get_functiondef('public.pm_importar(jsonb)'::regprocedure)) > 0 as dependencia_puede_importar;

-- >>>>>>>>>>>>>>>>>>>> 30_proyectar_respuesta.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 30 · «Proyectar respuesta»: oficio de respuesta en la plantilla Word de cada dependencia
-- (aprobado por la responsable el 24-nov-2026).
--
-- La app arma el borrador del oficio de respuesta a un requerimiento sobre la plantilla ORFEO de la dependencia
-- (membrete, pie de página y recuadro de radicado *RAD_S*, que llena ORFEO al radicar). Para eso:
--   · entes: nombre y cargo del titular (el destinatario del oficio), que mantiene el Super administrador;
--   · dependencias: cargo de quien firma (el nombre del secretario ya existe en secretario_nombre);
--   · depósito privado «plantillas»: un .docx por dependencia (oficio/dep-<id>.docx). Lo LEEN todas las cuentas
--     activas (cada dependencia descarga su membrete); solo el Super administrador lo sube, reemplaza o borra.
-- Nada se envía a servicios externos. La app no radica en ORFEO: solo prepara el borrador.
-- Requiere: scripts 01 a 29. Se puede ejecutar más de una vez. No cambia datos existentes.
-- =====================================================================

alter table public.entes add column if not exists titular_nombre text not null default '';
alter table public.entes add column if not exists titular_cargo text not null default '';
alter table public.dependencias add column if not exists cargo_remitente text not null default '';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plantillas', 'plantillas', false, 5242880,
  array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

drop policy if exists plantillas_leer on storage.objects;
create policy plantillas_leer on storage.objects for select to authenticated
  using (bucket_id = 'plantillas' and public.current_rol() is not null);
drop policy if exists plantillas_subir on storage.objects;
create policy plantillas_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'plantillas' and coalesce(public.current_rol(), '') = 'admin');
drop policy if exists plantillas_reemplazar on storage.objects;
create policy plantillas_reemplazar on storage.objects for update to authenticated
  using (bucket_id = 'plantillas' and coalesce(public.current_rol(), '') = 'admin')
  with check (bucket_id = 'plantillas' and coalesce(public.current_rol(), '') = 'admin');
drop policy if exists plantillas_borrar on storage.objects;
create policy plantillas_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'plantillas' and coalesce(public.current_rol(), '') = 'admin');

-- >>>>>>>>>>>>>>>>>>>> 31_seguimiento_daci_metas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 31 · Seguimiento del DACI (Control Interno) a las metas cumplidas
-- (pedido verbal de Control Interno, aprobado por la responsable el 24-nov-2026).
--
-- En la ficha del plan, debajo de «Cumplimiento de metas vencidas» y antes de la calificación CGSC, Control Interno
-- registra su verificación de cada meta cumplida: Verificada / No verificada (sin registro = pendiente), con fecha,
-- observación y quién la hizo. La app muestra el resumen «X de Y metas cumplidas verificadas por el DACI».
--   · Solo Control Interno y el Super administrador registran la verificación;
--   · la dependencia no la puede escribir ni cambiar (ni al crear ni al editar la acción).
-- Requiere: scripts 01 a 30. Se puede ejecutar más de una vez. No cambia datos existentes.
-- =====================================================================

alter table public.pm_acciones add column if not exists daci_verificacion text;
alter table public.pm_acciones add column if not exists daci_fecha date;
alter table public.pm_acciones add column if not exists daci_observacion text not null default '';
alter table public.pm_acciones add column if not exists daci_por text not null default '';
alter table public.pm_acciones drop constraint if exists pm_acciones_daci_verificacion_check;
alter table public.pm_acciones add constraint pm_acciones_daci_verificacion_check
  check (daci_verificacion is null or daci_verificacion in ('verificada', 'no_verificada'));

-- Guardián de la acción (script 28) con los campos del DACI
create or replace function public.pm_acciones_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_dif text[];
begin
  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if v_rol = 'control_interno' then
    -- Puede quitar una acción mal cargada (o al borrar su hallazgo), pero no crearla ni reescribirla
    if tg_op = 'DELETE' then return old; end if;
    if tg_op = 'INSERT' then
      raise exception 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
    end if;
    select array_agg(k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and k not in ('obs_ci', 'obs_ci_estado', 'obs_ci_at', 'cal_cumplimiento', 'cal_efectividad',
                     'dependencia_id', 'updated_at',
                     'daci_verificacion', 'daci_fecha', 'daci_observacion', 'daci_por');
    if v_dif is not null then
      raise exception 'Control Interno no modifica la acción (%): déjelo en la observación', array_to_string(v_dif, ', ');
    end if;
  elsif v_rol in ('secretario', 'enlace') then
    if tg_op = 'INSERT' and (new.daci_verificacion is not null or new.daci_fecha is not null
       or coalesce(new.daci_observacion, '') <> '' or coalesce(new.daci_por, '') <> '') then
      raise exception 'La verificación de las metas la registra Control Interno';
    end if;
    if tg_op = 'UPDATE' then
      if new.obs_ci is distinct from old.obs_ci or new.obs_ci_at is distinct from old.obs_ci_at
         or new.cal_cumplimiento is distinct from old.cal_cumplimiento
         or new.cal_efectividad is distinct from old.cal_efectividad then
        raise exception 'La observación y la calificación de seguimiento las registra Control Interno';
      end if;
      if new.daci_verificacion is distinct from old.daci_verificacion or new.daci_fecha is distinct from old.daci_fecha
         or new.daci_observacion is distinct from old.daci_observacion or new.daci_por is distinct from old.daci_por then
        raise exception 'La verificación de las metas la registra Control Interno';
      end if;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists trg_pm_acciones_rol_guard on public.pm_acciones;
create trigger trg_pm_acciones_rol_guard before insert or update or delete on public.pm_acciones
  for each row execute function public.pm_acciones_rol_guard();

-- >>>>>>>>>>>>>>>>>>>> 32_ids_dependencia_ente.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 32 · Llaves foráneas por pasos compatibles · PASO 1: columnas con el id, llenado inicial y disparadores
-- (hoja de ruta del 1-dic-2026, Fase 1, bloque B: pasos 1, 2 y 3; ver docs/HOJA_DE_RUTA_README.md y P20 a P22
--  en docs/LEY_1581_README.md).
--
-- Hoy el histórico, el directorio, las notificaciones y los informes guardan el NOMBRE de la dependencia (y el
-- histórico también el del ente) como texto. Una llave foránea haría que la base rechace un nombre que no existe
-- y que el nombre se corrija en un solo lugar (Ley 1581, art. 4 d y art. 8 b). Pero la app publicada (2.x en la
-- raíz y 3.0 en /v3/) sigue escribiendo SOLO el texto. Por eso este paso NO quita ni cambia el texto:
--   1. Agrega columnas con el id, VACÍAS y OPCIONALES (sin llave todavía; la llave es el script 33):
--        historico_requerimientos.dependencia_id y .ente_id · directorio.dependencia_id ·
--        notificaciones.dependencia_id · informes.dependencia_id (vacío = «todas las dependencias»).
--   2. Las llena emparejando el texto con los catálogos. Lo que no empareje queda en null (no es un error:
--      una fila con null no viola la llave). Para ver la lista de lo que no empareja, ejecutar de nuevo
--      supabase/consultas/medir_p20_nombres.sql.
--   3. Un disparador por tabla rellena el id cuando la app inserta o cambia el texto (la app no se entera).
--      Reglas: al insertar, si no viene id se calcula desde el texto; al actualizar, si el texto cambió y nadie
--      tocó el id, se recalcula; si alguien (la app nueva) escribe el id, se respeta y la llave lo vigila.
-- Cómo se empareja (funciones dependencia_id_de y ente_id_de): primero el nombre exacto; si no, por el nombre
-- normalizado de org_key() (sin tildes, minúsculas, sin paréntesis ni signos; 06_directorio_validaciones.sql:16-20),
-- solo si hay una única pareja. Es lo mismo que busca org_oficial() (06:24-29: nombre del histórico o de
-- dependencias con la misma org_key) y luego ubicar esa dependencia, sin recorrer el histórico en cada fila.
--
-- Qué NO hace: no toca el texto, ni los permisos (RLS) ni las políticas; no toca audit_log, requerimientos.hist_key,
-- tema_manual.row_key ni cruce_revision.clave; no apunta al id del histórico.
-- Auditoría: el llenado del directorio queda en la cadena (disparador trg_audit_dir). Las notificaciones y los
-- informes solo se auditan al insertar (04:56 y 05:42), así que su llenado no genera filas de auditoría; las filas
-- de auditoría ya escritas no se tocan y la cadena sigue íntegra. El histórico no se audita.
-- El llenado del directorio apaga unos instantes trg_dir_validar para no revalidar ni cambiar updated_at (solo se
-- agrega el id). Si algo falla, PostgreSQL deshace todo el bloque (también el apagado), así que la validación no
-- queda apagada; mientras dura, las demás sesiones no pueden escribir en el directorio (candado de la tabla).
-- Requiere: scripts 01 a 31. Se puede ejecutar más de una vez. No cambia el texto de ningún dato existente.
-- =====================================================================

-- 1. Columnas nuevas (vacías y opcionales, sin llave todavía) ------------------------------------------------
alter table public.historico_requerimientos add column if not exists dependencia_id bigint;
alter table public.historico_requerimientos add column if not exists ente_id bigint;
alter table public.directorio               add column if not exists dependencia_id bigint;
alter table public.notificaciones           add column if not exists dependencia_id bigint;
alter table public.informes                 add column if not exists dependencia_id bigint;

-- 2. Funciones de emparejamiento ----------------------------------------------------------------------------
-- Devuelven el id del catálogo o null si no hay pareja (o si hay más de una por el nombre normalizado).
create or replace function public.dependencia_id_de(t text)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare
  v_id bigint;
  v_k  text;
begin
  if length(trim(coalesce(t, ''))) = 0 then return null; end if;
  select d.id into v_id from public.dependencias d where d.nombre = t;          -- exacto (nombre es único)
  if v_id is not null then return v_id; end if;
  v_k := public.org_key(t);
  if v_k = '' then return null; end if;
  select min(d.id) into v_id from public.dependencias d where public.org_key(d.nombre) = v_k
   having count(*) = 1;                                                         -- sin pareja o con varias: null
  return v_id;
end $$;

create or replace function public.ente_id_de(t text)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare
  v_id bigint;
  v_k  text;
begin
  if length(trim(coalesce(t, ''))) = 0 then return null; end if;
  select e.id into v_id from public.entes e where e.nombre = t;
  if v_id is not null then return v_id; end if;
  v_k := public.org_key(t);
  if v_k = '' then return null; end if;
  select min(e.id) into v_id from public.entes e where public.org_key(e.nombre) = v_k
   having count(*) = 1;
  return v_id;
end $$;

-- 3. Disparadores que rellenan el id desde el texto -----------------------------------------------------------
-- Histórico: organismo -> dependencia_id y ente -> ente_id
create or replace function public.hist_ids_desde_texto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.organismo); end if;
    if new.ente_id is null then new.ente_id := public.ente_id_de(new.ente); end if;
  else
    if new.organismo is distinct from old.organismo and new.dependencia_id is not distinct from old.dependencia_id then
      new.dependencia_id := public.dependencia_id_de(new.organismo);   -- cambió el texto y nadie tocó el id
    elsif new.dependencia_id is null then
      new.dependencia_id := public.dependencia_id_de(new.organismo);
    end if;
    if new.ente is distinct from old.ente and new.ente_id is not distinct from old.ente_id then
      new.ente_id := public.ente_id_de(new.ente);
    elsif new.ente_id is null then
      new.ente_id := public.ente_id_de(new.ente);
    end if;
  end if;
  return new;
end $$;

-- Directorio y notificaciones: organismo -> dependencia_id
create or replace function public.dependencia_desde_organismo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.organismo); end if;
  elsif new.organismo is distinct from old.organismo and new.dependencia_id is not distinct from old.dependencia_id then
    new.dependencia_id := public.dependencia_id_de(new.organismo);     -- cambió el texto y nadie tocó el id
  elsif new.dependencia_id is null then
    new.dependencia_id := public.dependencia_id_de(new.organismo);
  end if;
  return new;
end $$;

-- Informes: alcance -> dependencia_id ('Todas las dependencias' no tiene pareja: queda vacío, que significa «todas»)
create or replace function public.informe_dependencia_desde_alcance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.alcance); end if;
  elsif new.alcance is distinct from old.alcance and new.dependencia_id is not distinct from old.dependencia_id then
    new.dependencia_id := public.dependencia_id_de(new.alcance);
  elsif new.dependencia_id is null then
    new.dependencia_id := public.dependencia_id_de(new.alcance);
  end if;
  return new;
end $$;

-- Estas funciones solo las usan los disparadores: nadie las llama desde la API (Supabase da ejecución a anon y
-- authenticated por defecto en las funciones nuevas; se quita, como en el script 26)
revoke execute on function public.dependencia_id_de(text), public.ente_id_de(text), public.hist_ids_desde_texto(),
  public.dependencia_desde_organismo(), public.informe_dependencia_desde_alcance() from public, anon, authenticated;

drop trigger if exists trg_hist_ids on public.historico_requerimientos;
create trigger trg_hist_ids before insert or update on public.historico_requerimientos
  for each row execute function public.hist_ids_desde_texto();
drop trigger if exists trg_dir_ids on public.directorio;
create trigger trg_dir_ids before insert or update on public.directorio
  for each row execute function public.dependencia_desde_organismo();
drop trigger if exists trg_notif_ids on public.notificaciones;
create trigger trg_notif_ids before insert or update on public.notificaciones
  for each row execute function public.dependencia_desde_organismo();
drop trigger if exists trg_informes_ids on public.informes;
create trigger trg_informes_ids before insert or update on public.informes
  for each row execute function public.informe_dependencia_desde_alcance();

-- 4. Llenado inicial: solo donde hay pareja; el resto queda en null ------------------------------------------
update public.historico_requerimientos h
   set dependencia_id = coalesce(h.dependencia_id, public.dependencia_id_de(h.organismo)),
       ente_id        = coalesce(h.ente_id, public.ente_id_de(h.ente))
 where (h.dependencia_id is null and public.dependencia_id_de(h.organismo) is not null)
    or (h.ente_id is null and public.ente_id_de(h.ente) is not null);

-- Directorio: sin revalidar ni cambiar updated_at (la validación de 07_correo_institucional.sql:44 pone updated_at en now() en cada update)
do $$
begin
  alter table public.directorio disable trigger trg_dir_validar;
  update public.directorio d
     set dependencia_id = public.dependencia_id_de(d.organismo)
   where d.dependencia_id is null and public.dependencia_id_de(d.organismo) is not null;
  alter table public.directorio enable trigger trg_dir_validar;
end $$;

update public.notificaciones n
   set dependencia_id = public.dependencia_id_de(n.organismo)
 where n.dependencia_id is null and public.dependencia_id_de(n.organismo) is not null;

update public.informes i
   set dependencia_id = public.dependencia_id_de(i.alcance)
 where i.dependencia_id is null and public.dependencia_id_de(i.alcance) is not null;

-- 5. Verificación -------------------------------------------------------------------------------------------
-- Las primeras cuatro columnas deben salir en true. Las de «sin_pareja» son INFORMATIVAS (cuántas filas quedaron
-- con el id vacío porque su texto no empareja con el catálogo; no es un error y no impide el script 33).
-- Para ver cuáles son: supabase/consultas/medir_p20_nombres.sql
select
  (select count(*) from information_schema.columns where table_schema = 'public' and is_nullable = 'YES'
     and (table_name, column_name) in (('historico_requerimientos', 'dependencia_id'), ('historico_requerimientos', 'ente_id'),
          ('directorio', 'dependencia_id'), ('notificaciones', 'dependencia_id'), ('informes', 'dependencia_id'))) = 5
                                                                                  as columnas_opcionales,
  (select count(*) from pg_trigger where not tgisinternal
     and tgname in ('trg_hist_ids', 'trg_dir_ids', 'trg_notif_ids', 'trg_informes_ids')) = 4
                                                                                  as disparadores_instalados,
  (select tgenabled = 'O' from pg_trigger where tgname = 'trg_dir_validar' and tgrelid = 'public.directorio'::regclass)
                                                                                  as validacion_directorio_encendida,
  not (has_function_privilege('anon', 'public.dependencia_id_de(text)', 'execute')
       or has_function_privilege('authenticated', 'public.dependencia_id_de(text)', 'execute')
       or has_function_privilege('anon', 'public.ente_id_de(text)', 'execute')
       or has_function_privilege('authenticated', 'public.ente_id_de(text)', 'execute'))
                                                                                  as funciones_cerradas,
  (select count(*) from public.historico_requerimientos where dependencia_id is null)  as hist_organismo_sin_pareja,
  (select count(*) from public.historico_requerimientos where ente_id is null and coalesce(ente, '') <> '') as hist_ente_sin_pareja,
  (select count(*) from public.directorio where dependencia_id is null)                as directorio_sin_pareja,
  (select count(*) from public.notificaciones where dependencia_id is null)            as notificaciones_sin_pareja,
  (select count(*) from public.informes where dependencia_id is null and alcance <> 'Todas las dependencias')
                                                                                  as informes_sin_pareja;

-- >>>>>>>>>>>>>>>>>>>> 33_llaves_dependencia_ente.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 33 · Llaves foráneas por pasos compatibles · PASO 2: las llaves (primero «not valid», luego «validate»)
-- (hoja de ruta del 1-dic-2026, Fase 1, bloque B: paso 4; ver docs/HOJA_DE_RUTA_README.md).
--
-- Crea la llave foránea de cada columna que agregó el script 32 y la valida:
--   historico_requerimientos.dependencia_id -> dependencias(id)    historico_requerimientos.ente_id -> entes(id)
--   directorio.dependencia_id               -> dependencias(id)    notificaciones.dependencia_id    -> dependencias(id)
--   informes.dependencia_id                 -> dependencias(id)
-- Desde ahora la base rechaza un id que no exista en el catálogo (error 23503). Una fila con el id VACÍO (null) no
-- viola la llave: las filas cuyo nombre no emparejó en el script 32 no impiden crearla ni validarla. La app
-- publicada sigue escribiendo solo el texto, y los disparadores del 32 completan el id: no cambia su comportamiento.
-- La llave no lleva «on delete»: las dependencias y los entes no se borran (authenticated solo recibe
-- select, insert y update sobre ellas: 01_schema.sql:378) y, si algún día se intentara, la base lo impide mientras existan filas que los usan.
-- Nota: en el editor SQL de Supabase todo el script va en una sola transacción, así que «not valid» y «validate»
-- no se separan en el tiempo; con unos miles de filas por tabla el bloqueo dura una fracción de segundo.
-- Requiere: scripts 01 a 32. Se puede ejecutar más de una vez (no repite una llave que ya existe). No cambia datos.
-- =====================================================================

do $$
declare
  r record;
  v_nombre text;
begin
  for r in
    select * from (values
      ('historico_requerimientos', 'dependencia_id', 'dependencias'),
      ('historico_requerimientos', 'ente_id',        'entes'),
      ('directorio',               'dependencia_id', 'dependencias'),
      ('notificaciones',           'dependencia_id', 'dependencias'),
      ('informes',                 'dependencia_id', 'dependencias')
    ) as v (tabla, columna, destino)
  loop
    v_nombre := r.tabla || '_' || r.columna || '_fkey';
    if not exists (select 1 from pg_constraint
                    where conrelid = format('public.%I', r.tabla)::regclass and conname = v_nombre) then
      execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (id) not valid',
                     r.tabla, v_nombre, r.columna, r.destino);
    end if;
    -- Si ya estaba validada, no hace nada
    execute format('alter table public.%I validate constraint %I', r.tabla, v_nombre);
  end loop;
end $$;

-- Verificación: las dos primeras columnas deben salir en true. Las «sin_pareja» son INFORMATIVAS (filas con el id
-- vacío; no son un error). La lista de cuáles son: supabase/consultas/medir_p20_nombres.sql
select
  (select count(*) from pg_constraint
    where contype = 'f' and convalidated
      and conname in ('historico_requerimientos_dependencia_id_fkey', 'historico_requerimientos_ente_id_fkey',
                      'directorio_dependencia_id_fkey', 'notificaciones_dependencia_id_fkey',
                      'informes_dependencia_id_fkey')) = 5                          as cinco_llaves_validadas,
  not exists (select 1 from pg_constraint where contype = 'f' and not convalidated
               and connamespace = 'public'::regnamespace)                           as ninguna_llave_sin_validar,
  (select count(*) from public.historico_requerimientos where dependencia_id is null)   as hist_organismo_sin_pareja,
  (select count(*) from public.historico_requerimientos where ente_id is null and coalesce(ente, '') <> '') as hist_ente_sin_pareja,
  (select count(*) from public.directorio where dependencia_id is null)                 as directorio_sin_pareja,
  (select count(*) from public.notificaciones where dependencia_id is null)             as notificaciones_sin_pareja,
  (select count(*) from public.informes where dependencia_id is null and alcance <> 'Todas las dependencias')
                                                                                   as informes_sin_pareja;

-- >>>>>>>>>>>>>>>>>>>> 34_indices_llaves.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 34 · Índices en las columnas con llave foránea (P22; hoja de ruta del 1-dic-2026, Fase 1, bloque B, paso 5)
--
-- PostgreSQL no crea solo el índice de una llave foránea. Sin él, borrar o cambiar la fila del catálogo obliga a
-- recorrer toda la tabla que la usa, y las uniones por esa columna se vuelven lentas al crecer los datos.
-- Este script crea el índice de cada una de estas columnas, SOLO si todavía no existe un índice completo (sin
-- condición «where») que empiece por esa columna (así no deja índices repetidos si ya se creó alguno a mano):
--   · las 5 columnas nuevas del script 32 (historico_requerimientos.dependencia_id y .ente_id,
--     directorio.dependencia_id, notificaciones.dependencia_id, informes.dependencia_id);
--   · las llaves que la lectura de los scripts 01 a 31 deja sin índice (comprobado con
--     supabase/consultas/medir_p22_indices.sql sobre una instalación completa): requerimientos.ente_id,
--     alertas_log.requerimiento_id, profiles.dependencia_id, pm_planes.ente_id, pm_planes.plan_origen_id,
--     pm_avances.plan_id, pm_avances.dependencia_id, pm_avisos.dependencia_id, pm_traslados.plan_id,
--     pm_informes_avance.documento_id, archivo_documentos.requerimiento_id, pm_acciones.hallazgo_id, y
--     pm_prorrogas.plan_id y .accion_id (hoy solo tienen índices parciales, que no sirven para toda la llave).
-- TABLA OPCIONAL: pm_avisos la crea el script 24 (avisos diarios de planes), que en producción NO está instalado a
-- propósito (medido el 4-dic-2026: to_regclass('public.pm_avisos') es null). Por eso este script SALTA toda tabla de
-- la lista que no exista (hoy solo puede faltar pm_avisos): no da error y no crea nada para ella. Si el 24 se instala
-- después, basta con volver a ejecutar este script y crea el índice de pm_avisos.dependencia_id.
-- No cambia datos ni permisos. Se puede ejecutar más de una vez.
-- En producción conviene ejecutar antes supabase/consultas/medir_p22_indices.sql: si allí ya hay una llave
-- «cubierta», este script no crea nada para ella.
-- Requiere: scripts 01 a 33.
-- =====================================================================

do $$
declare
  r record;
  v_tabla regclass;
begin
  for r in
    select * from (values
      ('historico_requerimientos', 'dependencia_id'),
      ('historico_requerimientos', 'ente_id'),
      ('directorio',               'dependencia_id'),
      ('notificaciones',           'dependencia_id'),
      ('informes',                 'dependencia_id'),
      ('requerimientos',           'ente_id'),
      ('alertas_log',              'requerimiento_id'),
      ('profiles',                 'dependencia_id'),
      ('pm_planes',                'ente_id'),
      ('pm_planes',                'plan_origen_id'),
      ('pm_acciones',              'hallazgo_id'),
      ('pm_avances',               'plan_id'),
      ('pm_avances',               'dependencia_id'),
      ('pm_avisos',                'dependencia_id'),
      ('pm_traslados',             'plan_id'),
      ('pm_informes_avance',       'documento_id'),
      ('archivo_documentos',       'requerimiento_id'),
      ('pm_prorrogas',             'plan_id'),
      ('pm_prorrogas',             'accion_id')
    ) as v (tabla, columna)
  loop
    -- Tabla opcional que no existe en esta base (pm_avisos sin el script 24): se omite.
    v_tabla := to_regclass(format('public.%I', r.tabla));
    if v_tabla is null then
      continue;
    end if;
    if not exists (
      select 1
        from pg_index i
        join pg_attribute a on a.attrelid = i.indrelid
                           and a.attnum = (string_to_array(i.indkey::text, ' ')::int2[])[1]
       where i.indrelid = v_tabla
         and i.indisvalid and i.indpred is null and i.indexprs is null
         and a.attname = r.columna
    ) then
      execute format('create index if not exists %I on public.%I (%I)',
                     'idx_' || r.tabla || '_' || r.columna, r.tabla, r.columna);
    end if;
  end loop;
end $$;

-- Verificación: debe salir true (ninguna llave foránea del esquema public queda sin un índice completo que la cubra).
select
  not exists (
    select 1
      from pg_constraint c
     where c.contype = 'f' and c.connamespace = 'public'::regnamespace
       and not exists (
         select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indisvalid and i.indpred is null and i.indexprs is null
            and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] @> c.conkey
            and c.conkey @> (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)])
  )                                                                       as ninguna_llave_sin_indice;

-- >>>>>>>>>>>>>>>>>>>> 36_rol_nulo_niega.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 36 · Una sesión SIN rol se niega (hallazgos O6 y O7 de la revisión del 2-dic-2026)
--
-- Qué pasaba: current_rol() devuelve NULL cuando la cuenta está desactivada o cuando es de Super administrador y la
-- sesión no trae el código de verificación de dos pasos (aal1; supabase/27_admin_exige_codigo.sql:28-42). En SQL,
-- «NULL not in (...)» y «NULL <> 'admin'» dan NULL, y un «if» con NULL no entra: la verificación se saltaba.
-- Como las dos funciones de abajo son security definer (se ejecutan con permisos del dueño), una sesión sin rol
-- podía usarlas. El script 19 ya había corregido escalar_requerimiento, pm_revisar_avance, etc. con
-- coalesce(public.current_rol(), '') (19_planes_calificacion_cgsc.sql:99-106); estas dos quedaron sin corregir:
--   O6 · cerrar_requerimiento (22_fecha_colombia.sql:99 y :105): `v_rol not in (...)` y `v_rol <> 'admin'` no
--        rechazaban un rol nulo; esa sesión cerraba el requerimiento de CUALQUIER dependencia.
--   O7 · pm_enviar_formulacion (28_planes_quien_hace_que.sql:275): `not (v_rol = 'admin' or (v_rol in (...) and
--        h.dependencia_id = public.current_dep()))` da NULL con rol nulo (y también con una cuenta de dependencia
--        que no tiene dependencia asignada, porque `x = NULL` es NULL): esa sesión enviaba a Control Interno la
--        formulación de CUALQUIER hallazgo.
--
-- Qué cambia: SOLO la comparación. Cada función queda igual que su última versión vigente (cerrar_requerimiento del
-- 22, pm_enviar_formulacion del 28); el rol nulo (y la falta de dependencia) se niega.
--   · cerrar_requerimiento:    `coalesce(v_rol, '') not in (...)` y `v_rol is distinct from 'admin'`.
--   · pm_enviar_formulacion:   `not coalesce(<la misma condición>, false)`.
--
-- Qué NO cambia ni se toca (revisado el 2-dic-2026, ver el informe del encargo): las funciones que ya usan
-- coalesce, `is distinct from` o `v_rol is null`, las políticas RLS (un rol nulo no entra en `in (...)` ni en `= ...`) y
-- los disparadores de guarda (pm_*_rol_guard), que limitan QUÉ campos cambia cada rol pero no autorizan: con rol
-- nulo las políticas RLS ya niegan el cambio antes.
--
-- Protección: antes de cambiar algo revisa que cada función sea una versión conocida (huella md5 del código sin CR:
-- la de los scripts 22 y 28, o la que deja este script) y que siga siendo security definer con search_path=public.
-- Si algo no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final se prueba una
-- sesión sin rol: debe ser rechazada, y si no lo es, todo se deshace.
-- Los permisos son los vigentes (01_schema.sql:381 y 26_permisos_sobrantes.sql:17-18 para cerrar_requerimiento;
-- 28_planes_quien_hace_que.sql:357-360 para pm_enviar_formulacion): se reaplican tal cual, sin dar ninguno más;
-- service_role no se toca.
-- Requiere: scripts 01 a 34 (el 35 es del cifrado del celular y no es requisito). Se puede ejecutar más de una vez.
-- No cambia datos. NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- =====================================================================

-- 1. Protección
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión de los scripts 22 y 28, versión de este script)
    'cerrar_requerimiento',  jsonb_build_array('33f3daf9abb9a3d37db5be767bfaaec7', '37c894c82b4b753b3e4eb41059c7d462'),
    'pm_enviar_formulacion', jsonb_build_array('de0c4046d23fb5a08b74602002e8a613', '20ffa30b49872d61f9e3cc867c3f0818'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(replace(p.prosrc, E'\r', ''))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- 2. O6 · cerrar_requerimiento: copia de la del script 22; cambian solo las dos comparaciones con el rol.
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if coalesce(v_rol, '') not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol is distinct from 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > public.hoy_colombia() then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;

  begin
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;

-- 3. O7 · pm_enviar_formulacion: copia de la del script 28; cambia solo la condición del permiso.
create or replace function public.pm_enviar_formulacion(p_hallazgo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if not coalesce(v_rol = 'admin' or (v_rol in ('secretario','enlace') and h.dependencia_id = public.current_dep()), false) then
    raise exception 'Solo la dependencia responsable del hallazgo envía su formulación';
  end if;
  if h.formulacion_estado not in ('borrador','devuelto') then
    raise exception 'Este hallazgo ya fue enviado o validado';
  end if;
  if h.causa_metodo = '' or length(trim(h.causa_raiz)) < 10 then
    raise exception 'Falta el análisis de causa: elija el método y escriba la causa raíz';
  end if;
  if not exists (select 1 from public.pm_acciones where hallazgo_id = h.id) then
    raise exception 'Falta formular al menos una acción para este hallazgo';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = 'enviado', formulacion_enviado_por = v_mail, formulacion_enviado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- 4. Permisos vigentes (sin dar ninguno más)
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;
revoke execute on function public.pm_enviar_formulacion(uuid) from public, anon;
grant execute on function public.pm_enviar_formulacion(uuid) to authenticated;

-- 5. Autoprueba: una sesión sin rol (aquí, el editor SQL no tiene sesión de usuario: auth.uid() es NULL y
--    current_rol() también) debe ser rechazada por cerrar_requerimiento. Si no, se deshace todo.
do $$
declare v_msg text;
begin
  begin
    perform public.cerrar_requerimiento(gen_random_uuid(), '00000000000000', public.hoy_colombia());
    v_msg := 'NO SE RECHAZÓ';
  exception when others then
    v_msg := sqlerrm;
  end;
  if v_msg is distinct from 'Tu rol no puede registrar respuestas ORFEO' then
    raise exception 'Autoprueba fallida: una sesión sin rol debía ser rechazada y dio «%». Se deshace todo.', v_msg;
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento', 'pm_enviar_formulacion')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2        as funciones_security_definer,
  position('coalesce(v_rol, '''') not in (''admin'',''secretario'',''enlace'')' in
           (select p.prosrc from pg_proc p where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)) > 0
  and position('v_rol is distinct from ''admin''' in
           (select p.prosrc from pg_proc p where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)) > 0
                                                                                  as cerrar_niega_rol_nulo,
  position('if not coalesce(v_rol = ''admin'' or' in
           (select p.prosrc from pg_proc p where p.oid = 'public.pm_enviar_formulacion(uuid)'::regprocedure)) > 0
                                                                                  as enviar_niega_rol_nulo,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure,
                               'public.pm_enviar_formulacion(uuid)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')              as sin_permiso_public,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_enviar_formulacion(uuid)', 'execute')
                                                                                  as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_enviar_formulacion(uuid)', 'execute')
                                                                                  as authenticated_puede;

-- >>>>>>>>>>>>>>>>>>>> 37_rol_aplicacion.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 37 · Rol de la aplicación del backend: ce_app (paso B-20; DISENO_BACKEND §4.2 y observaciones V-01 a V-05)
--
-- Para qué: el backend (FastAPI) se conectará a la base con un rol PROPIO en lugar de usar la llave de servicio.
-- Ese rol no puede nada por sí mismo: para trabajar, el backend abre una transacción, fija el usuario de la petición
-- (request.jwt.claims y request.jwt.claim.sub, con alcance local) y se CAMBIA al rol authenticated (set local role).
-- Así las políticas RLS, current_rol() y las funciones siguen decidiendo igual que hoy con la Data API. Si un error del
-- backend olvidara el cambio de rol, la consulta falla con «permiso denegado» en lugar de ejecutarse sin control.
--
-- Qué crea (SOLO esto; no cambia tablas, políticas, funciones, permisos ni datos existentes):
--   · el rol ce_app: con inicio de sesión (LOGIN), sin SUPERUSER, sin BYPASSRLS, sin CREATEDB, sin CREATEROLE, sin
--     REPLICATION, y NOINHERIT (no hereda los permisos de los roles de los que es miembro);
--   · una sola pertenencia: ce_app es miembro de authenticated (para poder hacer SET ROLE authenticated) SIN heredar
--     sus permisos. Cómo se declara depende de la versión de PostgreSQL:
--       - PostgreSQL 16 o más nuevo: GRANT authenticated TO ce_app WITH INHERIT FALSE, SET TRUE (opciones por
--         concesión; página GRANT de la documentación de PostgreSQL 17);
--       - PostgreSQL 15 o anterior: no existen esas opciones; vale el atributo NOINHERIT del rol, que desde siempre
--         impide heredar permisos (GRANT authenticated TO ce_app a secas).
--     Producción y control-entes-prueba son PostgreSQL 17.11 (medido el 4-dic-2026; CLAUDE.md, sección del proyecto de
--     prueba): se usa la primera forma.
--   · Quién puede ejecutar el GRANT (documentación de PostgreSQL 17, GRANT: «The ADMIN option allows the member to in
--     turn grant membership in the role to others [...] Without the admin option, ordinary users cannot do that [...]
--     Database superusers can grant or revoke membership in any role to anyone»): hace falta ser superusuario o tener
--     ADMIN OPTION sobre authenticated; el atributo CREATEROLE solo NO basta (comprobado en PostgreSQL 17.12 local:
--     «permission denied to grant role [...] Only roles with the ADMIN option [...] may grant this role»).
--     En producción, postgres tiene admin_option = true sobre authenticated (lectura del 4-dic-2026,
--     docs/backend/PLAN_CONSTRUCCION.md, punto 4 de «Hallazgos del bloque B1»); en control-entes-prueba: POR VERIFICAR con
--     supabase/consultas/lectura_previa_37.sql. La documentación de Supabase solo dice que postgres «has admin
--     privileges» (guides/database/postgres/roles), sin precisar esto. Por eso el paso 0 de abajo lo comprueba ANTES de
--     tocar nada y, si falta, se detiene con un mensaje claro; todo va en una sola transacción: no queda nada a medias.
--
-- NO incluye contraseña. El rol queda con LOGIN pero SIN contraseña: nadie puede iniciar sesión con él hasta que Erika
-- la fije, por separado, en el SQL Editor de ese proyecto, con una contraseña larga y aleatoria que se guarda SOLO en
-- los secretos de GitHub Actions o del alojamiento del backend (nunca en el repositorio ni en un mensaje). Paso a paso:
-- docs/backend/GUIA_PRUEBA_REAL_B41.md.
-- Conexión por el pooler compartido de Supabase (documentación «Connect to your database»: «If you connect as a custom
-- role through the shared pooler, the username is [ROLE].[PROJECT-REF]»; modo transacción en el puerto 6543): el usuario
-- de conexión es ce_app.<ref del proyecto>.
--
-- Lo que ce_app puede hacer sin cambiar de rol (observación V-03): desde el script 45 PUBLIC ya no ejecuta ninguna
-- función security definer de public (las 6 que la app necesita quedaron solo para authenticated), y ce_app NO hereda
-- los permisos de authenticated. Por eso la columna funciones_ejecutables_conocidas exige que ce_app no ejecute NINGUNA
-- función security definer de public (salvo las de disparador, que PostgreSQL no deja llamar a mano). Sí ejecuta las
-- funciones sin security definer que PUBLIC conserva (audit_hash, org_key, pm_interno, pm_misma_operacion,
-- pm_resolucion_de: no leen tablas con privilegios). Supabase además da a PUBLIC TODOS los permisos (leer, insertar,
-- cambiar, borrar) sobre net.http_request_queue y net._http_response cuando pg_net está activo (base de conocimiento de
-- Supabase «Custom role inherits privileges that were not explicitly granted» y «Revoking access to pg_net objects has
-- no effect»): mientras una llamada espera en la cola, cualquier rol que inicie sesión, también ce_app, puede leer sus
-- cabeceras, y las tareas programadas mandan ahí x-cron-clave (21:27, :33; 25:22). No se puede revocar desde aquí: el
-- dueño es supabase_admin y PostgreSQL no excluye a un rol de lo dado a PUBLIC (mismas fuentes). Riesgo y mitigaciones:
-- docs/backend/VALIDACION_SCRIPT_37.md, sección «pg_net».
--
-- Requiere: scripts 01 a 46 (en especial el 45) y el rol authenticated (lo crea Supabase). Se puede ejecutar más de una
-- vez. No cambia datos. Antes: supabase/consultas/lectura_previa_37.sql (solo lectura).
-- NO ejecutar en producción sin el «sí» expreso de Erika (B-53b): primero en control-entes-prueba (paso B-40).
-- Para deshacerlo: supabase/consultas/deshacer_37.sql (quita la pertenencia y el inicio de sesión; el rol no es dueño de
-- objetos). Eliminar el rol por completo es un paso aparte, a mano y con aprobación de Erika (ver ese archivo).
-- =====================================================================

-- 0. ¿Puede quien ejecuta dar la pertenencia a authenticated? (si no, se detiene ANTES de crear o cambiar nada)
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    raise exception 'No existe el rol authenticated (lo crea Supabase). No se cambió nada.';
  end if;
  if current_setting('server_version_num')::int >= 160000
     and not pg_has_role(current_user, 'authenticated', 'MEMBER WITH ADMIN OPTION') then
    raise exception 'El usuario % no tiene ADMIN OPTION sobre authenticated (ni es superusuario): PostgreSQL no le dejaría dar la pertenencia. No se cambió nada. Revise la lectura previa (supabase/consultas/lectura_previa_37.sql).', current_user;
  end if;
end $$;

-- 1. El rol (si ya existe, se deja con los mismos atributos; si trae privilegios de más, se detiene SIN cambiar nada)
do $$
declare r pg_roles;
begin
  select * into r from pg_roles where rolname = 'ce_app';
  if not found then
    -- Los valores por omisión de CREATE ROLE ya son NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
    -- no se escriben para que un usuario sin esos atributos tampoco necesite permiso para nombrarlos.
    create role ce_app login noinherit;
  else
    if r.rolsuper or r.rolbypassrls or r.rolcreatedb or r.rolcreaterole or r.rolreplication then
      raise exception 'El rol ce_app ya existe con privilegios de más (superusuario, bypassrls, createdb, createrole o replication). Revíselo a mano: no se cambió nada.';
    end if;
    alter role ce_app login noinherit;
  end if;
end $$;

-- 2. Pertenencias: solo authenticated y sin ADMIN OPTION (si no es así, se detiene SIN cambiar nada)
do $$
declare v_otros text;
begin
  select string_agg(g.rolname, ', ' order by g.rolname) into v_otros
    from pg_auth_members m
    join pg_roles g on g.oid = m.roleid
    join pg_roles u on u.oid = m.member
   where u.rolname = 'ce_app' and g.rolname <> 'authenticated';
  if v_otros is not null then
    raise exception 'El rol ce_app ya es miembro de otros roles (%). Revíselo a mano: no se cambió nada.', v_otros;
  end if;
  -- Con ADMIN OPTION, ce_app podría dar o quitar authenticated a otros roles (por ejemplo, quitárselo al de la Data API).
  if exists (select 1 from pg_auth_members m join pg_roles u on u.oid = m.member
              where u.rolname = 'ce_app' and m.admin_option) then
    raise exception 'El rol ce_app tiene ADMIN OPTION sobre authenticated. Revíselo a mano: no se cambió nada.';
  end if;

  if current_setting('server_version_num')::int >= 160000 then
    execute 'grant authenticated to ce_app with inherit false, set true';
  else
    execute 'grant authenticated to ce_app';  -- sin opciones por concesión: manda el NOINHERIT del rol
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from pg_roles where rolname = 'ce_app')                                    as rol_existe,
  (select rolcanlogin from pg_roles where rolname = 'ce_app')                                 as puede_iniciar_sesion,
  (select not (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit)
     from pg_roles where rolname = 'ce_app')                                                  as sin_privilegios_de_mas,
  (select coalesce(array_agg(g.rolname order by g.rolname), '{}') = array['authenticated']::name[]
          and not coalesce(bool_or(m.admin_option), false)
     from pg_auth_members m
     join pg_roles g on g.oid = m.roleid
     join pg_roles u on u.oid = m.member
    where u.rolname = 'ce_app')                                                               as solo_miembro_de_authenticated,
  pg_has_role('ce_app', 'authenticated', 'member')                                            as puede_cambiarse_a_authenticated,
  -- Validación del 7-dic-2026: SET ROLE sigue la cadena de pertenencias. Si authenticated fuera miembro de otro rol, ce_app
  -- podría cambiarse también a ese; y quien pueda cambiarse a ce_app (o herede de él) podría luego cambiarse a
  -- authenticated. Se exige que ce_app solo llegue a authenticated y que ningún rol que no sea superusuario llegue a
  -- ce_app. (En PostgreSQL 16+, quien crea un rol sin ser superusuario queda como miembro con ADMIN, pero sin SET ni
  -- herencia salvo que createrole_self_grant diga otra cosa: documentación de PostgreSQL 17, CREATE ROLE.)
  not exists (
    select 1 from pg_roles r
     where r.rolname not in ('ce_app', 'authenticated')
       and pg_has_role('ce_app', r.oid, case when current_setting('server_version_num')::int >= 160000 then 'SET' else 'MEMBER' end)
  ) and not exists (
    select 1 from pg_roles r
     where r.rolname <> 'ce_app' and not r.rolsuper
       and pg_has_role(r.oid, 'ce_app', case when current_setting('server_version_num')::int >= 160000 then 'SET' else 'MEMBER' end)
  )                                                                                           as solo_llega_a_authenticated,
  not pg_has_role('ce_app', 'authenticated', 'usage')                                         as no_hereda_permisos,
  not exists (
    select 1 from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and case when c.relkind in ('r', 'p', 'v', 'm', 'f')
                then has_table_privilege('ce_app', c.oid, 'select, insert, update, delete, truncate, references, trigger') end
  )                                                                                           as sin_permisos_sobre_tablas,
  not exists (
    select 1 from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'S'
       and case when c.relkind = 'S' then has_sequence_privilege('ce_app', c.oid, 'usage, select, update') end
  )                                                                                           as sin_permisos_sobre_secuencias,
  not has_schema_privilege('ce_app', 'public', 'create')                                      as sin_crear_en_public,
  -- Desde el script 45, ce_app no debe poder ejecutar NINGUNA función security definer de public sin cambiar de rol
  -- (salvo las de disparador, que PostgreSQL no deja llamar a mano). Antes del 45 se aceptaban seis (current_dep,
  -- current_dep_name, current_rol, escalar_requerimiento, org_oficial y verificar_cadena_auditoria); el 45 se las quitó a
  -- PUBLIC. Si esta columna sale false: falta el 45 o una función nueva quedó para PUBLIC; revisar (observación V-03).
  not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('ce_app', p.oid, 'execute')
  )                                                                                           as funciones_ejecutables_conocidas,
  -- Las funciones que NUNCA deben poder ejecutarse sin ser authenticated (las cinco que se saltan su control sin
  -- usuario, V-01, más las dos del script 36).
  not exists (
    select 1 from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in ('cargar_historico', 'sembrar_desde_historico', 'pm_importar', 'pm_revisar_avance',
                         'pm_eliminar_plan', 'cerrar_requerimiento', 'pm_enviar_formulacion')
       and has_function_privilege('ce_app', p.oid, 'execute')
  )                                                                                           as sin_ejecucion_privilegiada,
  -- Ajustes PERSISTENTES por rol (pg_db_role_setting; los que crea «alter role ... set»). Un «alter role authenticated set
  -- search_path = pg_temp, public» (hallazgo del 2.º validador, 2-dic-2026) quedaría para TODOS los usuarios futuros.
  -- ce_app no debe tener ninguno propio.
  not exists (
    select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole where r.rolname = 'ce_app'
  )                                                                                           as ce_app_sin_ajustes_propios,
  -- authenticated lo crea Supabase y PUEDE traer ajustes propios (p. ej. statement_timeout): POR VERIFICAR en producción.
  -- Aquí se aceptan solo los tiempos máximos; cualquier otro (search_path, role, session_authorization, request.*...)
  -- hace que esta columna salga false. Antes de ejecutar el script, Erika corre la consulta de solo lectura del final
  -- (la segunda) para ver qué ajustes trae hoy authenticated.
  not exists (
    select 1
      from pg_db_role_setting s
      join pg_roles r on r.oid = s.setrole
      cross join lateral unnest(s.setconfig) as c
     where r.rolname = 'authenticated'
       and lower(split_part(c, '=', 1)) not in ('statement_timeout', 'lock_timeout', 'idle_in_transaction_session_timeout')
  )                                                                                           as authenticated_sin_ajustes_peligrosos,
  -- Ajustes persistentes que valen para TODOS los roles (setrole = 0: «alter role all set ...» o «alter database ... set ...»)
  -- en esta base: se aplican también a ce_app y a authenticated aunque ellos no tengan fila propia (ronda 3, 4-dic-2026).
  -- Se rechazan los que cambian la ruta de búsqueda o la identidad (search_path, role, session_authorization, request.*,
  -- pm.* y, desde el 7-dic-2026, req.*: la marca req.interno del script 39, 39:208 y :214) y, desde la ronda 5
  -- (4-dic-2026, observación O-6), los que cambian cómo se leen y se escriben las fechas
  -- (timezone, datestyle: el backend cuenta días hábiles y fechas de Colombia); los demás (p. ej. app.settings.* que
  -- Supabase pueda traer) no. Si Supabase fija timezone o datestyle a nivel de base (por verificar, P-19), esta columna
  -- saldrá false: se revisa que el valor sea el esperado (UTC / ISO) y se decide; no se pasa por alto. Si sale false,
  -- mire la última consulta del script.
  -- Los nombres de ajustes no distinguen mayúsculas ("PM.interno" y pm.interno son el mismo ajuste), pero pg_db_role_setting
  -- guarda el texto tal cual se escribió: por eso se compara con lower() (ronda 4, 4-dic-2026).
  not exists (
    select 1
      from pg_db_role_setting s
      cross join lateral unnest(s.setconfig) as c
     where s.setrole = 0
       and (s.setdatabase = 0 or s.setdatabase = (select d.oid from pg_database d where d.datname = current_database()))
       and (lower(split_part(c, '=', 1)) in ('search_path', 'role', 'session_authorization', 'timezone', 'datestyle')
            or lower(split_part(c, '=', 1)) like 'request.%' or lower(split_part(c, '=', 1)) like 'pm.%'
            or lower(split_part(c, '=', 1)) like 'req.%')
  )                                                                                           as sin_ajustes_peligrosos_para_todos_los_roles,
  -- ce_app no debe poder crear objetos en NINGÚN esquema (sin_crear_en_public solo mira public; ronda 3, 4-dic-2026).
  not exists (
    select 1 from pg_namespace n
     where n.nspname not in ('public', 'information_schema') and left(n.nspname, 3) <> 'pg_'
       and has_schema_privilege('ce_app', n.oid, 'create')
  )                                                                                           as sin_crear_en_otros_esquemas;

-- Lista (V-03): funciones de public que ce_app puede ejecutar sin cambiar de rol. Es información, no una prueba.
select p.oid::regprocedure::text as funcion,
       p.prosecdef               as security_definer,
       (p.prorettype = 'trigger'::regtype) as es_disparador
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
   and has_function_privilege('ce_app', p.oid, 'execute')
 order by 1;

-- Información (ronda 3): tablas, vistas y vistas materializadas de OTROS esquemas (auth, storage...) sobre las que ce_app
-- tiene algún permiso sin cambiar de rol (por el permiso por defecto de PUBLIC). Lo esperado es que no salga ninguna fila.
-- POR VERIFICAR en Supabase (P-19): no se sabe qué da Supabase a PUBLIC en esos esquemas.
select n.nspname::text as esquema, c.relname::text as objeto, c.relkind::text as tipo
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname not in ('public', 'information_schema') and left(n.nspname, 3) <> 'pg_'
   and c.relkind in ('r', 'p', 'v', 'm', 'f')
   and has_table_privilege('ce_app', c.oid, 'select, insert, update, delete, truncate, references, trigger')
 order by 1, 2;

-- Información (V-05, P-14): ajustes persistentes por rol y por base de datos (pg_db_role_setting). De solo lectura, se
-- puede correr ANTES de instalar el script. En Supabase, authenticated puede traer, por ejemplo, statement_timeout: por
-- verificar. Lo que no debe aparecer jamás: search_path, role, session_authorization ni nombres que empiecen por request., pm. o req.
select coalesce(r.rolname::text, '(todos los roles)') as rol,
       coalesce(d.datname::text, '(todas las bases)') as base,
       s.setconfig                                    as ajustes
  from pg_db_role_setting s
  left join pg_roles r on r.oid = s.setrole
  left join pg_database d on d.oid = s.setdatabase
 order by 1, 2;

-- >>>>>>>>>>>>>>>>>>>> 39_alinear_permisos_planes.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 39 · Planes de mejoramiento y requerimientos: que lo que PERMITE la base concuerde con lo que MUESTRA la pantalla
-- (pedido de Erika, 5-dic-2026; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md, hallazgos H2, H4, H5, H7, H8, H10 y H13).
-- Criterio: los permisos por rol acordados con Control Interno el 17-nov-2026. Si el rol DEBE poder hacerlo, la
-- pantalla lo muestra; si NO debe, la base lo niega.
--
--   H2  · Control Interno ya no reporta avances en la base (la pantalla nunca se lo ofreció); y un avance solo se
--         reporta con el plan suscrito y el hallazgo validado por Control Interno.
--   H4  · Control Interno ya no borra acciones sueltas (borrar un hallazgo completo sigue funcionando: sus acciones
--         se van en cascada).
--   H5  · La dependencia ya no crea ni borra planes o hallazgos «a mano»: solo entran por el cargue del informe
--         (pm_importar, que es security definer y no pasa por estas políticas).
--   H7  · El mensaje de pm_revisar_formulacion dice quién valida de verdad (Control Interno y el Super administrador).
--   H8  · El aviso de «informe ya cargado» ya no muestra el correo de quien lo cargó: muestra la dependencia (o
--         «Control Interno») y la fecha.
--   H10 · La base exige el soporte: un avance se reporta con el PDF del soporte o con el radicado ORFEO; un
--         requerimiento solo se cierra con la función de cierre, que exige el PDF (no se puede crear ya cerrado ni
--         cerrar con un update directo, tampoco el Super administrador).
--   H13 · Nadie (tampoco el Super administrador) escribe directo el estado de la formulación ni la fecha del SIA:
--         cambian solo con las funciones del módulo (enviar, validar o devolver, anotar el SIA).
--   H15 · Control Interno registra las prórrogas (decisión de Erika, 5-dic-2026: las concede la Contraloría y en la app las
--         registra Control Interno; el Super administrador, como respaldo). Corrige un error que ya existía: la función
--         pm_resolver_prorroga cambia el plazo de la acción (fecha_fin y fecha_fin_original) sin la marca pm.interno, y la
--         guarda de acciones del script 31 se lo rechazaba a Control Interno («Control Interno no modifica la acción»).
--         Ahora la función activa pm.interno solo alrededor de ese cambio, como las demás funciones del módulo; la revisión
--         del rol y todas las reglas del artículo 16 siguen antes y no cambian.
--
-- Lo que NO cambia: el 40 trae lo que depende de la decisión sobre H1 y H3 (suscribir con todo validado y que nadie
-- valide su propio trabajo). Este script no toca datos existentes: las reglas se aplican hacia adelante.
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida (huella md5 del
-- código sin CR: la vigente de los scripts 22, 28, 29 y 36, o la que deja este script) y que siga siendo security
-- definer con search_path=public (la función del disparador de hallazgos solo se revisa por su huella). Si algo no
-- coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final prueba, dentro de la misma
-- transacción y deshaciendo cada prueba, que el disparador de requerimientos y la guarda de hallazgos negaron lo
-- que debían; si alguna falla, se deshace todo.
-- Un efecto que se avisa: ejecutar este script DESPUÉS del 40 se detiene en la protección (el 40 vuelve a
-- reemplazar tres de estas funciones): es lo correcto, el 39 no debe pisar al 40.
-- Los permisos de ejecución son los vigentes (13:380-387, 22, 26:17-18, 28:357-360, 29:113-114, 36): se reaplican
-- tal cual, sin dar ninguno más; service_role no se toca.
-- Requiere: scripts 01 a 37. Se puede ejecutar más de una vez (antes del 40). No cambia datos.
-- NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- Reversa: supabase/consultas/deshacer_39.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente de los scripts 22, 28, 29 y 36; versión de este script)
    'pm_reportar_avance',     jsonb_build_array('9353a8d39696fa63eaeaeb1ac3b2ed35', '0691154ee2bb0abc65c18911b9911629'),
    'cerrar_requerimiento',   jsonb_build_array('37c894c82b4b753b3e4eb41059c7d462', 'dfdde9a1a4670d9d9e734f5c37be7bed'),
    'pm_revisar_formulacion', jsonb_build_array('a7550573cd7ffc912805f6d79adf153b', 'f95484faaab010ed060edfa42aac3bb2'),
    'pm_buscar_informe',      jsonb_build_array('1fde0bd1f88b481ae553c3323f8708fe', 'df489c1313aedc61a97d118e61965480'),
    'pm_importar',            jsonb_build_array('b63c6f87d5f93c6762858d44b1b28d40', '674747ef175345c06f160954e727a949'),
    'pm_resolver_prorroga',   jsonb_build_array('f913cd5e8167cf0ef77350f0ab0f4a5f', 'a425c1497b564d0b86206c41ac34320b'));
  v_guarda constant jsonb := jsonb_build_object(
    -- función de disparador (no es security definer): solo la huella
    'pm_hallazgos_rol_guard', jsonb_build_array('3877332cb8c8710cf0e98f93fcf25462', '56f7c1f11277551593d538a9f4164ea9'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas, true as definer from jsonb_each(v_esperadas)
           union all
           select key, value, false from jsonb_each(v_guarda) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(replace(p.prosrc, E'\r', ''))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if r.definer and not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  -- Las políticas que se cambian deben existir (si no, no es la base que este script espera)
  if (select count(*) from pg_policies
       where (schemaname = 'public' and tablename = 'pm_acciones' and policyname = 'pm_acc_del')
          or (schemaname = 'public' and tablename = 'pm_planes' and policyname in ('pm_planes_ins', 'pm_planes_upd'))
          or (schemaname = 'public' and tablename = 'pm_hallazgos' and policyname in ('pm_hall_ins', 'pm_hall_del'))
          or (schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_ins_pm')) <> 6 then
    raise exception 'Faltan políticas que este script cambia (pm_acc_del, pm_planes_ins, pm_planes_upd, pm_hall_ins, pm_hall_del, soportes_ins_pm). No se cambió nada.';
  end if;
end $$;

-- 2. Políticas (RLS): solo cambian los roles que pueden ---------------------------------------------------------
-- H4 · las acciones sueltas las borra el Super administrador o la dependencia (en borrador o devuelto); Control
-- Interno ya no. Borrar un hallazgo completo sigue funcionando para Control Interno: las acciones se van en cascada
-- y la cascada no pasa por esta política (se prueba en tests/rls.test.mjs).
alter policy pm_acc_del on public.pm_acciones
  using (public.current_rol() = 'admin'
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));

-- H5 · planes y hallazgos nuevos: solo el Super administrador y Control Interno directamente; la dependencia
-- los trae cargando el informe (pm_importar). La dependencia sigue leyendo el plan que cargó (pm_planes_read) y
-- sigue actualizando sus hallazgos (análisis de causa, pm_hall_upd).
alter policy pm_planes_ins on public.pm_planes
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_planes_upd on public.pm_planes
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_ins on public.pm_hallazgos
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_del on public.pm_hallazgos
  using (public.current_rol() in ('admin','control_interno'));

-- H2 (complemento) · la política que dejaba a Control Interno subir soportes de avances (carpeta pm/) ya no se
-- usa: Control Interno no reporta avances. Se cierra (no se borra, para poder revertir con el mismo nombre).
alter policy soportes_ins_pm on storage.objects
  with check (false);

-- 3. Funciones ---------------------------------------------------------------------------------------------------
-- H2 y H10 · pm_reportar_avance: copia de la del script 22. Cambios: (a) Control Interno no reporta; (b) el plan debe
-- estar suscrito y el hallazgo validado por Control Interno; (c) soporte obligatorio: el PDF o el radicado ORFEO.
-- Las revisiones nuevas de soporte van DESPUÉS de todas las anteriores y justo antes de escribir, para no cambiar
-- los mensajes que ya esperan las pruebas.
create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if coalesce(v_rol, '') not in ('admin','secretario','enlace') then
    raise exception 'Los avances los reporta la dependencia responsable; Control Interno los valida';
  end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if (select estado from public.pm_planes where id = v_a.plan_id) = 'formulacion' then
    raise exception 'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución';
  end if;
  if coalesce((select formulacion_estado from public.pm_hallazgos where id = v_a.hallazgo_id), 'validado') <> 'validado' then
    raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;
  -- Soporte obligatorio (H10): el radicado ORFEO (10 a 20 dígitos) o el PDF subido a pm/<plan>/ con su huella SHA-256
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos';
  end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;

  if p_validar and v_rol in ('admin','control_interno') then
    perform public.pm_revisar_avance(v_id, 'validado', 'Registrado y validado por ' || v_mail);
  end if;
  return v_id;
end $$;

-- H10 · cerrar_requerimiento: copia de la del script 36. Cambios: (a) exige el PDF del soporte (la ruta empieza por la
-- vigencia del requerimiento y trae la huella SHA-256), después de todas las revisiones anteriores; (b) pone la marca
-- interna req.interno solo durante su update, para que el disparador de abajo la deje pasar.
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if coalesce(v_rol, '') not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol is distinct from 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > public.hoy_colombia() then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;
  if p_path is null or p_path not like v_req.vigencia::text || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Adjunta el soporte en PDF';
  end if;

  begin
    perform set_config('req.interno', '1', true);
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
    perform set_config('req.interno', '', true);
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;

-- H7 · pm_revisar_formulacion: copia de la del script 28; cambia solo el texto del permiso.
create or replace function public.pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  if coalesce(v_rol, '') not in ('admin','control_interno') then
    raise exception 'Solo Control Interno o el Super administrador validan o devuelven la formulación';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if h.formulacion_estado <> 'enviado' then
    raise exception 'La dependencia aún no ha enviado este hallazgo a revisión';
  end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Para devolverlo escriba la observación con los ajustes que debe hacer la dependencia';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = p_estado, formulacion_obs = coalesce(trim(p_observacion), ''),
         formulacion_revisado_por = v_mail, formulacion_revisado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- H8 · pm_buscar_informe: copia de la del script 28; «creado_por» pasa a ser «quién y cuándo», sin correo.
-- (Las columnas que devuelve no cambian: la app las conoce.) Usa el rol y la dependencia ACTUALES de la cuenta.
create or replace function public.pm_buscar_informe(p_contraloria text, p_numero text)
returns table (plan_id uuid, ejercicio text, creado_por text, fecha_suscripcion date)
language sql stable security definer set search_path = public as $$
  select p.id, p.ejercicio,
         coalesce(case when pr.rol in ('secretario','enlace') then d.nombre
                       when pr.rol = 'control_interno' then 'Control Interno'
                       when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta')
           || ' el ' || to_char((p.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY'),
         p.fecha_suscripcion
    from public.pm_planes p
    left join public.profiles pr on pr.id = p.created_by
    left join public.dependencias d on d.id = pr.dependencia_id
   where public.current_rol() is not null
     and length(trim(coalesce(p_numero, ''))) > 0
     and lower(trim(p.numero_informe)) = lower(trim(p_numero))
     and lower(trim(p.contraloria)) = lower(trim(coalesce(p_contraloria, '')))
$$;

-- H8 · pm_importar: copia de la del script 29; cambia solo el aviso de informe repetido (sin correo).
create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_es_dep boolean;
  v_dup record;
begin
  if auth.uid() is not null and v_rol not in ('admin','control_interno','secretario','enlace') then
    raise exception 'Su rol no puede importar planes de mejoramiento';
  end if;
  v_es_dep := auth.uid() is not null and v_rol in ('secretario','enlace');
  if v_es_dep and v_dep is null then
    raise exception 'Su cuenta no tiene dependencia asignada: pida al Super administrador que la asigne';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  -- Sin el número del informe no se puede saber si ya lo cargó otra dependencia
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) = 0 then
    raise exception 'Escriba el número del informe final de la Contraloría';
  end if;
  -- Informe ya cargado (la dependencia no puede verlo si es de otra, por eso se busca aquí)
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) > 0 then
    select p2.ejercicio,
           coalesce(case when pr.rol in ('secretario','enlace') then d2.nombre
                         when pr.rol = 'control_interno' then 'Control Interno'
                         when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta') as quien,
           to_char((p2.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY') as cuando into v_dup
      from public.pm_planes p2
      left join public.profiles pr on pr.id = p2.created_by
      left join public.dependencias d2 on d2.id = pr.dependencia_id
     where lower(trim(p2.numero_informe)) = lower(trim(pl->>'numero_informe'))
       and lower(trim(p2.contraloria)) = lower(trim(coalesce(pl->>'contraloria', '')))
     limit 1;
    if found then
      raise exception 'Este informe ya fue cargado (plan «%», por % el %). Pida a Control Interno que le asigne sus hallazgos.',
        v_dup.ejercicio, v_dup.quien, v_dup.cuando;
    end if;
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica,
         resolucion, fecha_radicacion_informe, plan_origen_id)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          case when v_es_dep then 'formulacion' else coalesce(nullif(pl->>'estado', ''), 'en_ejecucion') end,
          coalesce(pl->>'observaciones', ''), nullif(pl->>'requerimiento_id', '')::uuid,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, nullif(pl->>'plan_origen_id', '')::uuid)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      -- La dependencia solo trae sus propias acciones (las demás las formula cada dependencia)
      if v_es_dep and coalesce(nullif(a->>'dependencia_id', '')::bigint, v_dep) <> v_dep then
        continue;
      end if;
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, case when v_es_dep then v_dep else nullif(a->>'dependencia_id', '')::bigint end,
              coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              case when v_es_dep then '' else coalesce(a->>'obs_ci', '') end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if not v_es_dep and nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;

-- H13 · pm_hallazgos_rol_guard: copia de la del script 28 con dos cambios y nada más:
--   (1) UPDATE: la revisión «el estado de la formulación y la fecha del SIA solo cambian con las funciones del módulo»
--       pasa a ir ANTES de la salida del Super administrador (antes lo dejaba escribir esas columnas directo);
--   (2) INSERT: a quien tiene usuario y no usa las funciones del módulo (también el Super administrador) se le reinician
--       las mismas columnas que a los demás. Se conserva, por ahora, la regla «si el plan ya no está en formulación, el
--       hallazgo del Super administrador queda validado» (el script 40 la quita junto con H1).
-- Las funciones del módulo activan pm.interno antes de su update y las tareas del servidor y el SQL Editor no tienen
-- usuario (auth.uid() nulo): siguen pasando.
create or replace function public.pm_hallazgos_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_estado_plan text;
begin
  if tg_op = 'INSERT' then
    select estado into v_estado_plan from public.pm_planes where id = new.plan_id;
    -- Importado por la función del módulo o creado sin usuario: formulado si el plan ya está en ejecución
    if public.pm_interno() or auth.uid() is null then
      if new.formulacion_estado = 'borrador' and v_estado_plan is distinct from 'formulacion' then
        new.formulacion_estado := 'validado';
      end if;
      return new;
    end if;
    -- Con usuario (dependencia, Control Interno o Super administrador): todo hallazgo nuevo empieza en borrador, sin
    -- estado de formulación escrito a mano ni fecha del SIA
    new.formulacion_estado := 'borrador';
    new.formulacion_obs := ''; new.formulacion_enviado_por := ''; new.formulacion_enviado_at := null;
    new.formulacion_revisado_por := ''; new.formulacion_revisado_at := null; new.sia_cargado_at := null;
    if v_rol = 'admin' then
      if v_estado_plan is distinct from 'formulacion' then
        new.formulacion_estado := 'validado';
      end if;
      return new;
    end if;
    if v_rol in ('secretario', 'enlace') then
      new.eval_cgsc := ''; new.eval_cgsc_obs := ''; new.eval_cgsc_fecha := null;
    elsif v_rol = 'control_interno' then
      new.causa_metodo := ''; new.causa_raiz := ''; new.causa_documento := ''; new.causa_detalle := '{}'::jsonb;
    end if;
    return new;
  end if;

  -- El estado de la formulación y la fecha del SIA solo cambian con las funciones del módulo (para TODOS los roles)
  if not (public.pm_interno() or auth.uid() is null) then
    if new.formulacion_estado is distinct from old.formulacion_estado
       or new.formulacion_obs is distinct from old.formulacion_obs
       or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
       or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
       or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
       or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
       or new.sia_cargado_at is distinct from old.sia_cargado_at then
      raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
    end if;
  end if;
  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then return new; end if;
  if v_rol in ('secretario', 'enlace') then
    if old.formulacion_estado not in ('borrador', 'devuelto') then
      raise exception 'El hallazgo ya fue enviado a Control Interno o validado: no se puede modificar';
    end if;
    if new.eval_cgsc is distinct from old.eval_cgsc or new.eval_cgsc_obs is distinct from old.eval_cgsc_obs
       or new.eval_cgsc_fecha is distinct from old.eval_cgsc_fecha then
      raise exception 'La evaluación de la Contraloría la registra Control Interno';
    end if;
  elsif v_rol = 'control_interno' then
    if new.causa_metodo is distinct from old.causa_metodo or new.causa_raiz is distinct from old.causa_raiz
       or new.causa_documento is distinct from old.causa_documento
       or new.causa_detalle is distinct from old.causa_detalle then
      raise exception 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    end if;
  end if;
  return new;
end $$;

-- H15 · pm_resolver_prorroga: copia de la del script 22; el único cambio es que activa pm.interno (y lo apaga) solo alrededor
-- del cambio de plazo de la acción. Las guardas de rol de las acciones saltan con esa marca; la función revisa antes que la
-- sesión sea del Super administrador o de Control Interno (la dependencia no llega), y las reglas del artículo 16 (más de la
-- mitad de la meta, hasta el 30 % del plazo inicial) se aplican antes de escribir.
create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default public.hoy_colombia())
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_prorrogas;
  a public.pm_acciones;
  v_ini date; v_fin date; v_max date;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno registran prórrogas';
  end if;
  if p_estado not in ('concedida','negada') then raise exception 'Estado de prórroga no válido'; end if;
  select * into v from public.pm_prorrogas where id = p_id for update;
  if not found then raise exception 'La prórroga no existe'; end if;
  if v.estado <> 'solicitada' then raise exception 'La prórroga ya fue resuelta'; end if;
  if p_estado = 'concedida' and v.tipo = 'accion' then
    select * into a from public.pm_acciones where id = v.accion_id for update;
    if coalesce(a.cantidad, 0) <= 0 or coalesce(a.avance, 0) / a.cantidad <= 0.5 then
      raise exception 'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)';
    end if;
    v_ini := a.fecha_inicio; v_fin := coalesce(a.fecha_fin_original, a.fecha_fin);
    v_max := v_fin + ceil((v_fin - v_ini) * 0.3)::int;
    if v.fecha_nueva > v_max then
      raise exception 'Artículo 16: el nuevo plazo no puede superar el 30 %% del inicialmente establecido (máximo %)', to_char(v_max, 'DD/MM/YYYY');
    end if;
    perform set_config('pm.interno', '1', true);
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
    perform set_config('pm.interno', '', true);
  end if;
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
end $$;

-- 4. Permisos de ejecución vigentes (sin dar ninguno más) -------------------------------------------------------
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;
revoke execute on function public.pm_revisar_formulacion(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_formulacion(uuid, text, text) to authenticated;
revoke execute on function public.pm_buscar_informe(text, text) from public, anon;
grant execute on function public.pm_buscar_informe(text, text) to authenticated;
revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

-- 5. H10 · el requerimiento solo se cierra con la función de cierre -------------------------------------------------
-- Función y disparador NUEVOS (no reemplazan nada). Pasan: el SQL Editor y las tareas del servidor (sin usuario) y
-- la función cerrar_requerimiento (marca req.interno durante su update). Un requerimiento nuevo nace abierto y
-- ninguna escritura directa toca el estado, el radicado de salida, la fecha de cierre ni el soporte. Si algún día hay
-- que reabrir uno, se hace por el SQL Editor (queda en la bitácora de auditoría).
create or replace function public.req_cierre_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null or coalesce(current_setting('req.interno', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.estado <> 'abierto' or new.orfeo_salida is not null or new.fecha_cierre is not null
       or new.soporte_path is not null or new.soporte_hash is not null then
      raise exception 'Un requerimiento nuevo empieza abierto: la respuesta ORFEO se registra al cerrarlo, con su PDF.';
    end if;
  elsif new.estado is distinct from old.estado or new.orfeo_salida is distinct from old.orfeo_salida
        or new.fecha_cierre is distinct from old.fecha_cierre or new.soporte_path is distinct from old.soporte_path
        or new.soporte_hash is distinct from old.soporte_hash then
    raise exception 'La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF.';
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard'
                   and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_cierre_guard before insert or update on public.requerimientos
      for each row execute function public.req_cierre_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.requerimientos enable trigger trg_req_cierre_guard;

-- 6. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) sin tocar datos reales: cada prueba crea sus propias filas
-- dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo que hizo el bloque.
do $$
declare
  v_msg text;
  v_ente bigint := (select min(id) from public.entes);
  v_dep  bigint := (select min(id) from public.dependencias);
  v_uid  constant text := '00000000-0000-4000-8000-00000000f039';
  v_plan uuid; v_h uuid;
begin
  -- H10 (a): una sesión con usuario no puede crear un requerimiento ya cerrado
  begin
    perform set_config('request.jwt.claim.sub', v_uid, true);
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre)
    values ('2026ZZ00003901', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30',
            'cerrado', '20269999999999', '2026-01-10');
    v_msg := 'NO SE RECHAZÓ';
  exception when others then
    v_msg := sqlerrm;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  if v_msg is distinct from 'Un requerimiento nuevo empieza abierto: la respuesta ORFEO se registra al cerrarlo, con su PDF.' then
    raise exception 'Autoprueba H10 (crear cerrado) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H10 (b): una sesión con usuario no cierra un requerimiento con un update directo
  begin
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
    values ('2026ZZ00003902', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.requerimientos set estado = 'cerrado', orfeo_salida = '20269999999998', fecha_cierre = '2026-01-10'
       where radicado = '2026ZZ00003902';
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  if v_msg is distinct from 'La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF.' then
    raise exception 'Autoprueba H10 (cerrar directo) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H10 (c): sin usuario (SQL Editor, tareas del servidor) la puerta de mantenimiento sigue abierta
  begin
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre)
    values ('2026ZZ00003903', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30',
            'cerrado', '20269999999997', '2026-01-10');
    v_msg := 'PASÓ';
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then v_msg := sqlerrm; end if;
  end;
  if v_msg is distinct from 'PASÓ' then
    raise exception 'Autoprueba H10 (sin usuario) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H13: una sesión con usuario no escribe directo el estado de la formulación ni la fecha del SIA, y un hallazgo
  -- nuevo con esas columnas llenas queda en borrador y sin fecha
  begin
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 39', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_hallazgos (plan_id, numero, descripcion)
    values (v_plan, '1', 'AUTOPRUEBA del script 39') returning id into v_h;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H13 (estado) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    begin
      update public.pm_hallazgos set sia_cargado_at = '2026-01-20' where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H13 (SIA) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, formulacion_estado, sia_cargado_at)
    values (v_plan, '2', 'AUTOPRUEBA del script 39', 'validado', '2026-01-20') returning id into v_h;
    if (select formulacion_estado || '/' || coalesce(sia_cargado_at::text, 'nulo') from public.pm_hallazgos where id = v_h)
       is distinct from 'borrador/nulo' then
      raise exception 'Autoprueba H13 (alta) fallida: el hallazgo nuevo no quedó en borrador y sin fecha del SIA. Se deshace todo.';
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_reportar_avance', 'cerrar_requerimiento', 'pm_revisar_formulacion', 'pm_buscar_informe', 'pm_importar', 'pm_resolver_prorroga')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 6                    as funciones_security_definer,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '0691154ee2bb0abc65c18911b9911629'                                                           as huella_reportar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)
    = 'dfdde9a1a4670d9d9e734f5c37be7bed'                                                         as huella_cerrar_requerimiento,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure)
    = 'f95484faaab010ed060edfa42aac3bb2'                                                       as huella_revisar_formulacion,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_buscar_informe(text, text)'::regprocedure)
    = 'df489c1313aedc61a97d118e61965480'                                                            as huella_buscar_informe,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure)
    = '674747ef175345c06f160954e727a949'                                                                  as huella_importar,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure)
    = 'a425c1497b564d0b86206c41ac34320b'                                                                   as huella_resolver_prorroga,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    = '56f7c1f11277551593d538a9f4164ea9'                                                       as huella_guarda_hallazgos,
  (select qual not like '%control_interno%' from pg_policies where tablename = 'pm_acciones' and policyname = 'pm_acc_del')
                                                                                            as acciones_ci_no_borra,
  (select with_check like '%control_interno%' and with_check not like '%secretario%' from pg_policies where tablename = 'pm_planes' and policyname = 'pm_planes_ins')
  and (select qual not like '%secretario%' and with_check not like '%secretario%' from pg_policies where tablename = 'pm_planes' and policyname = 'pm_planes_upd')
  and (select with_check not like '%secretario%' from pg_policies where tablename = 'pm_hallazgos' and policyname = 'pm_hall_ins')
  and (select qual not like '%secretario%' from pg_policies where tablename = 'pm_hallazgos' and policyname = 'pm_hall_del')
                                                                                            as dependencia_no_crea_planes_ni_hallazgos,
  (select with_check = 'false' from pg_policies where tablename = 'objects' and policyname = 'soportes_ins_pm')
                                                                                            as soportes_ins_pm_cerrada,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and not tgisinternal and tgenabled <> 'D')                                      as disparador_requerimientos,
  position('pr.email' in (select prosrc from pg_proc where oid = 'public.pm_buscar_informe(text, text)'::regprocedure)) = 0
  and position('pr.email' in (select prosrc from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure)) = 0
                                                                                            as informe_repetido_sin_correo,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure,
                               'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure,
                               'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure,
                               'public.pm_buscar_informe(text, text)'::regprocedure,
                               'public.pm_importar(jsonb)'::regprocedure,
                               'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                        as sin_permiso_public,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_buscar_informe(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_importar(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute') as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_buscar_informe(text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_importar(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute') as authenticated_puede;

-- >>>>>>>>>>>>>>>>>>>> 40_suscribir_y_autovalidacion.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 40 · Planes de mejoramiento: suscribir solo con todo validado (H1) y que nadie valide su propio trabajo (H3, variante A)
-- (decisiones de Erika del 5-dic-2026; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md, §1, §2 y §2.3).
--
--   H1  · Un plan NO entra a «en ejecución» (desde formulación, desde cerrado o al crearlo) mientras no tenga acciones,
--         tenga un hallazgo sin acciones, tenga observaciones de Control Interno pendientes o tenga algún hallazgo que
--         Control Interno no haya validado. Vale para todos los roles, también el Super administrador. Los textos son
--         los mismos de la ventana «Aprobar y suscribir» (frontend/src/dominio/planes-oficio.ts). Un plan creado desde
--         la app nace en formulación (para registrar uno ya suscrito está «Importar Excel», que no cambia).
--   H3-A· Nadie valida ni devuelve lo que él mismo envió o reportó. El Super administrador sigue pudiendo validar como
--         respaldo, pero no lo suyo: pm_revisar_formulacion y pm_revisar_avance lo comprueban, y pm_reportar_avance ya no
--         valida «de inmediato»; y el Super administrador ya NO reporta avances (decisión de Erika, 5-dic-2026: reporta solo
--         la dependencia y Control Interno revisa; «Importar Excel» no cambia). Para la formulación se guarda el id de quien la envió (columna nueva
--         pm_hallazgos.formulacion_enviado_uid, que solo maneja la guarda del hallazgo).
--   2.3 · El análisis de causa y las acciones (en sus columnas de formulación) los formula SOLO la dependencia: el Super
--         administrador no los crea, cambia ni borra en ningún estado del hallazgo (decisión de Erika del 5-dic-2026:
--         «el que cambia la causa o las acciones es la dependencia; Control Interno revisa, valida y devuelve»). Si hay
--         un error, Control Interno devuelve el hallazgo y la dependencia lo corrige y lo vuelve a enviar. Esto
--         REEMPLAZA la idea anterior de que un hallazgo validado modificado por el Super administrador volviera a
--         «enviado». Un hallazgo que el Super administrador agrega a mano nace en borrador y con la causa vacía.
--         Siguen pudiendo: las columnas de seguimiento de las acciones (observación y calificación de Control Interno,
--         verificación del DACI, avance y fecha de corte), las funciones del módulo (entre ellas pm_resolver_prorroga, que
--         desde el 39 activa pm.interno al cambiar el plazo) (importar, restaurar de la papelera), el SQL Editor y las tareas sin usuario, y borrar un plan o un
--         hallazgo completo (sus acciones se van en cascada).
--
-- Qué NO cambia: las funciones del módulo (importar, restaurar de la papelera, enviar, validar, anotar el SIA),
-- el SQL Editor y las tareas del servidor (sin usuario) siguen pasando; «Importar Excel» queda como está (decisión de
-- Erika). No se cambian datos existentes: las reglas se aplican hacia adelante (un plan que ya está en ejecución no se
-- toca; solo se mira la ENTRADA a ejecución). Los hallazgos enviados antes de este script se comparan por correo
-- (no tienen id): si esa cuenta cambia de correo, la comparación no la reconoce (hallazgo H14, decisión de Erika:
-- no se hace nada).
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida (huella md5 del
-- código sin CR: la del script 39 o 19 o 31, según la función, o la que deja este script) y que siga siendo security
-- definer con search_path=public (las funciones de disparador solo por su huella). Esto exige que el 39 ya esté
-- ejecutado. Si algo no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final prueba,
-- dentro de la misma transacción y deshaciendo cada prueba, las reglas nuevas; si alguna falla, se deshace todo.
-- Los permisos de ejecución son los vigentes (19:155-158, 13, 22): se reaplican tal cual; service_role no se toca.
-- Requiere: scripts 01 a 37 y el 39. Se puede ejecutar más de una vez. No cambia datos.
-- NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- Reversa: supabase/consultas/deshacer_40.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión que deja el script 39 o la de los scripts 19; versión de este script)
    'pm_reportar_avance',     jsonb_build_array('0691154ee2bb0abc65c18911b9911629', '78dfb855dfbcc28ed4c46d8203179c92'),
    'pm_revisar_formulacion', jsonb_build_array('f95484faaab010ed060edfa42aac3bb2', 'f14d1bb645a14ae577bb91df74b6bc38'),
    'pm_revisar_avance',      jsonb_build_array('68c86973f0bb03be81d98feb9dd7b4f1', 'f585a19ef5ecf982f62659cacb01a121'));
  v_guardas constant jsonb := jsonb_build_object(
    -- funciones de disparador (no son security definer): solo la huella
    'pm_hallazgos_rol_guard', jsonb_build_array('56f7c1f11277551593d538a9f4164ea9', '680257d178e2a23968a80b6e58420c7c'),
    'pm_acciones_rol_guard',  jsonb_build_array('7a2357f9f2dd65f1991e435f43388d19', 'f82e28da6fbe0ed8ca1e31678027ef0f'));
  -- Variantes de la versión previa que solo difieren en espacios (se aceptan además de las de arriba).
  -- pm_revisar_avance en producción (lectura del 6-dic-2026): el texto del 19 con saltos de línea de Windows (CRLF) y
  -- un espacio en las 2 líneas vacías; sin espacios es idéntico al del 19, comentarios incluidos (f64b96da…).
  v_variantes constant jsonb := jsonb_build_object(
    'pm_revisar_avance',      jsonb_build_array('34f959a698bb66f957e17ae51543815b'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas, true as definer from jsonb_each(v_esperadas)
           union all
           select key, value, false from jsonb_each(v_guardas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and (r.huellas ? md5(replace(p.prosrc, E'\r', ''))
                           or coalesce(v_variantes -> r.nombre, '[]'::jsonb) ? md5(replace(p.prosrc, E'\r', '')))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿falta ejecutar el script 39?). No se cambió nada.', r.nombre;
    end if;
    if r.definer and not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- 2. Columna nueva: quién envió la formulación (id de la cuenta) --------------------------------------------------------
-- Sin valor por defecto. Solo la maneja pm_hallazgos_rol_guard (ver abajo): ninguna escritura directa la cambia.
alter table public.pm_hallazgos add column if not exists formulacion_enviado_uid uuid;

-- 3. Funciones ---------------------------------------------------------------------------------------------------
-- pm_hallazgos_rol_guard: copia de la del script 39 con estos cambios:
--   (1) formulacion_enviado_uid se llena ANTES de cualquier salida (pm_enviar_formulacion activa pm.interno y la guarda
--       saldría sin llenarla); es el id de la sesión (auth.uid()) también dentro de una función security definer;
--   (2) nadie la escribe directo: está en la lista de columnas que solo cambian con las funciones del módulo;
--   (3) al crear con usuario queda nula (con pm.interno, por ejemplo al restaurar de la papelera, conserva la de la fila);
--   (4) el hallazgo que el Super administrador agrega a mano ya no queda «validado» solo porque el plan no esté en
--       formulación (H1): sigue el camino de todos (borrador); solo lo importado por la función del módulo y lo que crean
--       las tareas sin usuario se conservan como antes;
--   (5) §2.3 (decisión de Erika del 5-dic-2026): el Super administrador nunca cambia el análisis de causa (se rechaza en
--       cualquier estado) y el hallazgo que agrega a mano nace con la causa vacía, como el de Control Interno: la formula la
--       dependencia.
create or replace function public.pm_hallazgos_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_estado_plan text;
begin
  if tg_op = 'INSERT' then
    select estado into v_estado_plan from public.pm_planes where id = new.plan_id;
    -- Importado por la función del módulo o creado sin usuario: formulado si el plan ya está en ejecución
    if public.pm_interno() or auth.uid() is null then
      if new.formulacion_estado = 'borrador' and v_estado_plan is distinct from 'formulacion' then
        new.formulacion_estado := 'validado';
      end if;
      return new;
    end if;
    -- Con usuario (dependencia, Control Interno o Super administrador): todo hallazgo nuevo empieza en borrador, sin
    -- estado de formulación escrito a mano, sin fecha del SIA y sin quién lo envió
    new.formulacion_estado := 'borrador';
    new.formulacion_obs := ''; new.formulacion_enviado_por := ''; new.formulacion_enviado_at := null;
    new.formulacion_revisado_por := ''; new.formulacion_revisado_at := null; new.sia_cargado_at := null;
    new.formulacion_enviado_uid := null;
    if v_rol in ('secretario', 'enlace') then
      new.eval_cgsc := ''; new.eval_cgsc_obs := ''; new.eval_cgsc_fecha := null;
    elsif v_rol in ('control_interno', 'admin') then
      new.causa_metodo := ''; new.causa_raiz := ''; new.causa_documento := ''; new.causa_detalle := '{}'::jsonb;
    end if;
    return new;
  end if;

  -- Quién envió: se guarda al pasar a «enviado» (lo hacen las funciones del módulo, con pm.interno)
  if new.formulacion_estado = 'enviado' and old.formulacion_estado is distinct from 'enviado' then
    new.formulacion_enviado_uid := auth.uid();
  end if;
  -- El estado de la formulación, la fecha del SIA y quién envió solo cambian con las funciones del módulo (TODOS los roles)
  if not (public.pm_interno() or auth.uid() is null) then
    if new.formulacion_estado is distinct from old.formulacion_estado
       or new.formulacion_obs is distinct from old.formulacion_obs
       or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
       or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
       or new.formulacion_enviado_uid is distinct from old.formulacion_enviado_uid
       or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
       or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
       or new.sia_cargado_at is distinct from old.sia_cargado_at then
      raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
    end if;
  end if;
  if public.pm_interno() or auth.uid() is null then return new; end if;
  if v_rol = 'admin' then
    if new.causa_metodo is distinct from old.causa_metodo or new.causa_raiz is distinct from old.causa_raiz
       or new.causa_documento is distinct from old.causa_documento
       or new.causa_detalle is distinct from old.causa_detalle then
      raise exception 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    end if;
    return new;
  end if;
  if v_rol in ('secretario', 'enlace') then
    if old.formulacion_estado not in ('borrador', 'devuelto') then
      raise exception 'El hallazgo ya fue enviado a Control Interno o validado: no se puede modificar';
    end if;
    if new.eval_cgsc is distinct from old.eval_cgsc or new.eval_cgsc_obs is distinct from old.eval_cgsc_obs
       or new.eval_cgsc_fecha is distinct from old.eval_cgsc_fecha then
      raise exception 'La evaluación de la Contraloría la registra Control Interno';
    end if;
  elsif v_rol = 'control_interno' then
    if new.causa_metodo is distinct from old.causa_metodo or new.causa_raiz is distinct from old.causa_raiz
       or new.causa_documento is distinct from old.causa_documento
       or new.causa_detalle is distinct from old.causa_detalle then
      raise exception 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    end if;
  end if;
  return new;
end $$;

-- pm_acciones_rol_guard: copia de la del script 31; se agrega, antes de la salida del Super administrador, la regla de
-- §2.3 (decisión de Erika del 5-dic-2026) para el Super administrador con usuario y sin pm.interno: no crea, no borra y no
-- cambia las columnas de formulación de una acción, en ningún estado del hallazgo; la dependencia las formula y Control
-- Interno las valida o las devuelve. Las columnas de seguimiento (observación y calificación de Control Interno,
-- verificación del DACI, avance y fecha de corte) no cuentan. El plazo (fecha_fin y fecha_fin_original) SÍ cuenta: lo
-- cambia la resolución de una prórroga, que es una función del módulo (pm_resolver_prorroga activa pm.interno desde el 39) y
-- por eso no pasa por esta regla; una escritura directa del plazo se rechaza.
-- Al borrar un plan o un hallazgo completo, sus acciones se van en cascada: el plan o el hallazgo ya no existe y la
-- regla no actúa.
create or replace function public.pm_acciones_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_dif text[];
  v_cambia boolean;
  v_hallazgo uuid;
begin
  if v_rol = 'admin' and not (public.pm_interno() or auth.uid() is null) then
    v_hallazgo := case when tg_op = 'DELETE' then old.hallazgo_id else new.hallazgo_id end;
    -- Con el hallazgo y el plan vivos (si ya no existen, es la cascada de borrar el plan o el hallazgo completo)
    if exists (select 1 from public.pm_hallazgos where id = v_hallazgo)
       and (tg_op <> 'DELETE' or exists (select 1 from public.pm_planes where id = old.plan_id)) then
      if tg_op = 'UPDATE' then
        select count(*) > 0 into v_cambia
          from jsonb_each(to_jsonb(new)) n(k, v)
         where n.v is distinct from to_jsonb(old) -> n.k
           and k not in ('obs_ci', 'obs_ci_estado', 'obs_ci_at', 'cal_cumplimiento', 'cal_efectividad',
                         'dependencia_id', 'updated_at', 'daci_verificacion', 'daci_fecha', 'daci_observacion',
                         'daci_por', 'avance', 'fecha_corte');
      else
        v_cambia := true;
      end if;
      if v_cambia then
        raise exception 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
      end if;
    end if;
  end if;
  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if v_rol = 'control_interno' then
    -- Puede quitar una acción mal cargada (o al borrar su hallazgo), pero no crearla ni reescribirla
    if tg_op = 'DELETE' then return old; end if;
    if tg_op = 'INSERT' then
      raise exception 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
    end if;
    select array_agg(k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and k not in ('obs_ci', 'obs_ci_estado', 'obs_ci_at', 'cal_cumplimiento', 'cal_efectividad',
                     'dependencia_id', 'updated_at',
                     'daci_verificacion', 'daci_fecha', 'daci_observacion', 'daci_por');
    if v_dif is not null then
      raise exception 'Control Interno no modifica la acción (%): déjelo en la observación', array_to_string(v_dif, ', ');
    end if;
  elsif v_rol in ('secretario', 'enlace') then
    if tg_op = 'INSERT' and (new.daci_verificacion is not null or new.daci_fecha is not null
       or coalesce(new.daci_observacion, '') <> '' or coalesce(new.daci_por, '') <> '') then
      raise exception 'La verificación de las metas la registra Control Interno';
    end if;
    if tg_op = 'UPDATE' then
      if new.obs_ci is distinct from old.obs_ci or new.obs_ci_at is distinct from old.obs_ci_at
         or new.cal_cumplimiento is distinct from old.cal_cumplimiento
         or new.cal_efectividad is distinct from old.cal_efectividad then
        raise exception 'La observación y la calificación de seguimiento las registra Control Interno';
      end if;
      if new.daci_verificacion is distinct from old.daci_verificacion or new.daci_fecha is distinct from old.daci_fecha
         or new.daci_observacion is distinct from old.daci_observacion or new.daci_por is distinct from old.daci_por then
        raise exception 'La verificación de las metas la registra Control Interno';
      end if;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- H3-A · pm_revisar_formulacion: copia de la del script 39; agrega que nadie valida ni devuelve lo que él mismo envió.
-- Compara por id (formulacion_enviado_uid); si es nulo (hallazgos enviados antes de este script), por correo.
create or replace function public.pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  if coalesce(v_rol, '') not in ('admin','control_interno') then
    raise exception 'Solo Control Interno o el Super administrador validan o devuelven la formulación';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if h.formulacion_estado <> 'enviado' then
    raise exception 'La dependencia aún no ha enviado este hallazgo a revisión';
  end if;
  if (h.formulacion_enviado_uid is not null and h.formulacion_enviado_uid = auth.uid())
     or (h.formulacion_enviado_uid is null and h.formulacion_enviado_por <> ''
         and lower(h.formulacion_enviado_por) = lower(v_mail)) then
    raise exception 'No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno';
  end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Para devolverlo escriba la observación con los ajustes que debe hacer la dependencia';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = p_estado, formulacion_obs = coalesce(trim(p_observacion), ''),
         formulacion_revisado_por = v_mail, formulacion_revisado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- H3-A · pm_revisar_avance: copia de la del script 19; agrega que nadie valida ni devuelve un avance que él mismo reportó.
create or replace function public.pm_revisar_avance(p_id uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_avances%rowtype;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
begin
  if auth.uid() is not null and coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno validan avances';
  end if;
  if p_estado not in ('validado','devuelto') then raise exception 'Estado de revisión no válido'; end if;
  select * into v from public.pm_avances where id = p_id for update;
  if not found then raise exception 'El avance no existe'; end if;
  if v.estado <> 'reportado' then raise exception 'Este avance ya fue revisado'; end if;
  if v.reportado_por is not null and v.reportado_por = auth.uid() then
    raise exception 'Un avance no lo valida quien lo reportó';
  end if;
  if p_estado = 'devuelto' and length(trim(coalesce(p_observacion, ''))) < 5 then
    raise exception 'Indica a la dependencia por qué se devuelve el avance';
  end if;

  update public.pm_avances
     set estado = p_estado, observacion = coalesce(trim(p_observacion), ''),
         revisado_por = auth.uid(), revisado_email = v_mail, revisado_at = now()
   where id = p_id;

  if p_estado = 'validado' then
    perform set_config('pm.interno', '1', true);
    -- La acción toma el avance validado con la fecha de corte más reciente
    update public.pm_acciones a
       set avance = x.cantidad, fecha_corte = x.fecha_corte
      from (select cantidad, fecha_corte from public.pm_avances
             where accion_id = v.accion_id and estado = 'validado'
             order by fecha_corte desc, revisado_at desc limit 1) x
     where a.id = v.accion_id;
    perform set_config('pm.interno', '', true);
  end if;
end $$;

-- H3-A · pm_reportar_avance: copia de la del script 39; «validar de inmediato» ya no existe (el parámetro p_validar se
-- deja para no cambiar la firma que usan las apps: si viene en verdadero, se rechaza).
create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if coalesce(v_rol, '') not in ('secretario','enlace') then
    raise exception 'Los avances los reporta la dependencia responsable; Control Interno los valida';
  end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_validar then
    raise exception 'Un avance lo valida otra persona: envíelo y Control Interno lo revisa';
  end if;
  if (select estado from public.pm_planes where id = v_a.plan_id) = 'formulacion' then
    raise exception 'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución';
  end if;
  if coalesce((select formulacion_estado from public.pm_hallazgos where id = v_a.hallazgo_id), 'validado') <> 'validado' then
    raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;
  -- Soporte obligatorio (H10): el radicado ORFEO (10 a 20 dígitos) o el PDF subido a pm/<plan>/ con su huella SHA-256
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos';
  end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;
  return v_id;
end $$;

-- 4. Permisos de ejecución vigentes (sin dar ninguno más) -------------------------------------------------------
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
revoke execute on function public.pm_revisar_formulacion(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_formulacion(uuid, text, text) to authenticated;
revoke all on function public.pm_revisar_avance(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_avance(uuid, text, text) to authenticated;

-- 5. H1 · suscribir solo con todo validado -----------------------------------------------------------------------
-- Función y disparador NUEVOS (no reemplazan nada). Se llama «trg_pm_planes_suscribir_guard» para que, en el orden
-- alfabético en que PostgreSQL ejecuta los disparadores, quede entre el del rol (trg_pm_planes_rol_guard) y el de la
-- fecha de actualización (trg_pm_planes_touch). Los textos y el orden son los de la ventana «Aprobar y suscribir»
-- (frontend/src/dominio/planes-oficio.ts); la base se detiene en el primero que encuentra. Las funciones del módulo
-- (importar, restaurar de la papelera) y las tareas sin usuario no pasan por esta regla.
create or replace function public.pm_planes_suscribir_guard()
returns trigger language plpgsql as $$
declare v_n int; v_lista text;
begin
  if public.pm_interno() or auth.uid() is null then return new; end if;
  -- Un plan creado desde la app nace en formulación (para un plan ya suscrito: «Importar Excel», que usa pm.interno)
  if tg_op = 'INSERT' then
    if new.estado = 'en_ejecucion' then
      raise exception 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».';
    end if;
    return new;
  end if;
  -- Cualquier ENTRADA a ejecución (desde formulación, desde cerrado, en uno o en dos pasos)
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if not exists (select 1 from public.pm_acciones where plan_id = new.id) then
      raise exception 'El plan no tiene acciones.';
    end if;
    select count(*), string_agg(h.numero, ', ' order by h.orden, h.numero collate "C") into v_n, v_lista
      from public.pm_hallazgos h
     where h.plan_id = new.id and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = h.id);
    if v_n > 0 then
      raise exception 'Hallazgos sin acciones: %.', v_lista;
    end if;
    select count(*) into v_n from public.pm_acciones where plan_id = new.id and obs_ci_estado = 'pendiente';
    if v_n > 0 then
      raise exception '% observación(es) de Control Interno pendientes.', v_n;
    end if;
    select count(*), string_agg(h.numero, ', ' order by h.orden, h.numero collate "C") into v_n, v_lista
      from public.pm_hallazgos h where h.plan_id = new.id and h.formulacion_estado <> 'validado';
    if v_n > 0 then
      raise exception 'Faltan % hallazgo(s) por validar por Control Interno: %.', v_n, v_lista;
    end if;
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_planes_suscribir_guard before insert or update of estado on public.pm_planes
      for each row execute function public.pm_planes_suscribir_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.pm_planes enable trigger trg_pm_planes_suscribir_guard;

-- 6. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) sin tocar datos reales: cada prueba crea sus propias filas
-- dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo que hizo el bloque.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f040';
  v_plan uuid; v_h uuid;
begin
  begin
    -- H1 · crear un plan ya en ejecución con usuario
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
      values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 40', '2026-01-15', 'en_ejecucion');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».' then
      raise exception 'Autoprueba H1 (crear en ejecución) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H1 · plan en formulación con un hallazgo en borrador y una acción: no entra a ejecución
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 40', '2026-01-15', 'formulacion')
    returning id into v_plan;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El plan no tiene acciones.' then
      raise exception 'Autoprueba H1 (sin acciones) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 40')
    returning id into v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 40', '2026-02-01', '2026-12-31');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'Faltan 1 hallazgo(s) por validar por Control Interno: 1.' then
      raise exception 'Autoprueba H1 (hallazgo sin validar) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H3-A · nadie escribe directo quién envió la formulación
    begin
      update public.pm_hallazgos set formulacion_enviado_uid = v_uid::uuid where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H3-A (columna protegida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H3-A · un hallazgo nuevo con usuario nace con esa columna nula
    insert into public.pm_hallazgos (plan_id, numero, descripcion, formulacion_enviado_uid)
    values (v_plan, '2', 'AUTOPRUEBA del script 40', v_uid::uuid) returning id into v_h;
    if (select formulacion_enviado_uid from public.pm_hallazgos where id = v_h) is not null then
      raise exception 'Autoprueba H3-A (alta) fallida: el hallazgo nuevo conservó formulacion_enviado_uid. Se deshace todo.';
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_reportar_avance', 'pm_revisar_formulacion', 'pm_revisar_avance')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 3                    as funciones_security_definer,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '78dfb855dfbcc28ed4c46d8203179c92'                                                           as huella_reportar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure)
    = 'f14d1bb645a14ae577bb91df74b6bc38'                                                       as huella_revisar_formulacion,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_avance(uuid, text, text)'::regprocedure)
    = 'f585a19ef5ecf982f62659cacb01a121'                                                            as huella_revisar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    = '680257d178e2a23968a80b6e58420c7c'                                                       as huella_guarda_hallazgos,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_acciones_rol_guard()'::regprocedure)
    = 'f82e28da6fbe0ed8ca1e31678027ef0f'                                                        as huella_guarda_acciones,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pm_hallazgos'
            and column_name = 'formulacion_enviado_uid' and data_type = 'uuid')            as columna_enviado_uid,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard' and tgrelid = 'public.pm_planes'::regclass
            and not tgisinternal and tgenabled <> 'D')                                      as disparador_suscribir,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'          as orden_de_disparadores,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure,
                               'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure,
                               'public.pm_revisar_avance(uuid, text, text)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                        as sin_permiso_public,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_avance(uuid, text, text)', 'execute') as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_avance(uuid, text, text)', 'execute') as authenticated_puede;

-- >>>>>>>>>>>>>>>>>>>> 41_auditoria_oculta_celular.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 41 · La auditoría deja de guardar el celular en claro (hoja de ruta, Fase 1, tarea C9; decisión de Erika, 5-dic-2026)
--
-- Qué pasaba: audit_trigger() guarda la fila completa en audit_log.payload (to_jsonb(new), 01_schema.sql:195) y, en un
-- cambio, el valor anterior y el nuevo de cada columna en audit_log.cambios (01_schema.sql:198-202). Los disparadores
-- de auditoría están en directorio (04:54), notificaciones (04:56) y dependencias (01:245), tres tablas con la columna
-- «telefono». Por eso el celular completo quedaba copiado en la auditoría, que no se puede editar ni borrar
-- (audit_block_changes), y seguiría ahí aunque después se cifre y se vacíe la columna de la tabla.
--
-- Qué cambia, desde ahora (solo hacia adelante):
--   · Dos funciones nuevas: ocultar_celular(texto) deja visibles solo los últimos 4 caracteres (los demás, «*»;
--     vacío sigue vacío y nulo sigue nulo) y audit_ocultar_celular(jsonb) la aplica a la clave «telefono» de un
--     payload ({"telefono": "..."}) o de un cambio ({"telefono": {"de": "...", "a": "..."}}). Cualquier otra clave
--     pasa igual. Son solo para el disparador: no tienen permiso para PUBLIC, anon ni authenticated.
--   · audit_trigger(): igual que la de 01_schema.sql:178-210, con dos líneas más que ocultan el celular en
--     v_payload y en v_cambios ANTES de calcular el hash. Los cambios se calculan con los valores reales y luego
--     se ocultan, así que un cambio de celular sigue quedando registrado (de «****» a «****», con quién y cuándo).
--
-- Qué NO cambia ni se toca:
--   · Ninguna fila ya guardada en audit_log (no se puede y no se debe: se rompería la cadena). Los celulares que ya
--     están en la auditoría SIGUEN ahí; qué hacer con eso es una decisión pendiente de Erika, DATIC y Jurídica
--     (plan, tarea C9, punto b).
--   · audit_hash(), verificar_cadena_auditoria(), audit_block_changes() y los disparadores de cada tabla: el
--     verificador recalcula el hash con lo que está guardado, así que las filas nuevas (con el celular oculto) y las
--     viejas (en claro) se verifican igual.
--   · Otros datos personales del payload (nombre, correo): fuera de este script; ver la propuesta de minimización.
--
-- Protección: antes de cambiar algo revisa que audit_trigger() sea una versión conocida (huella md5 del código SIN
-- los CR ni los espacios o tabuladores al final de cada línea: la de 01_schema.sql o la que deja este script; así se
-- acepta igual con saltos de línea de Windows o espacios al final de las líneas, que es como está en producción:
-- lectura del 5-dic-2026; un espacio dentro de un texto o entre palabras SÍ cambia la huella), que siga siendo security definer con
-- search_path=public, extensions y que la cadena de auditoría actual esté íntegra (se recalcula igual que
-- verificar_cadena_auditoria(), pero sin pedir sesión: el editor SQL no tiene usuario). Si algo no coincide, se detiene
-- sin cambiar nada (todo va en una sola transacción). Al final se prueban las funciones nuevas: si fallan, se deshace todo.
-- Requiere: scripts 01 a 34 (el 35 no existe; 36 a 40 no son requisito). Se puede ejecutar más de una vez.
-- No cambia datos. NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- =====================================================================

-- 1. Protección
do $$
declare
  v_esperadas constant text[] := array[
    'e50562251ba8aa32a9adb5388ac660a6',     -- la de 01_schema.sql, sin CR ni espacios al final de línea (producción y prueba de hoy)
    '3cfe6b1b2602b36808813c5a7e256306'];    -- la que deja este script, igual de normalizada
  v_n    int;
  r      record;
  v_prev text := repeat('0', 64);
  v_filas bigint := 0;
begin
  select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = 'audit_trigger';
  if v_n <> 1 then
    raise exception 'Se esperaba una sola función public.audit_trigger y hay %. No se cambió nada.', v_n;
  end if;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = any (v_esperadas)) then
    raise exception 'La función public.audit_trigger no coincide con ninguna versión esperada. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
                    and p.prosecdef and p.proconfig = array['search_path=public, extensions']) then
    raise exception 'La función public.audit_trigger no es security definer con search_path=public, extensions. No se cambió nada.';
  end if;
  -- La cadena actual debe estar íntegra (misma cuenta que verificar_cadena_auditoria(), sin pedir sesión de usuario).
  for r in select * from public.audit_log order by id loop
    v_filas := v_filas + 1;
    if r.prev_hash <> v_prev
       or r.hash <> public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios) then
      raise exception 'La cadena de auditoría ya estaba rota en la fila % (id %) ANTES de este script. No se cambió nada: investigar primero.',
        v_filas, r.id;
    end if;
    v_prev := r.hash;
  end loop;
end $$;

-- 2. Funciones nuevas
create or replace function public.ocultar_celular(p text)
returns text language sql immutable set search_path = public as $$
  select case when p is null then null
              when p = '' then ''
              else repeat('*', greatest(length(p) - 4, 0)) || right(p, 4) end
$$;

create or replace function public.audit_ocultar_celular(p jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' or not (p ? 'telefono') then
    return p;
  end if;
  v := p -> 'telefono';
  if jsonb_typeof(v) = 'string' then
    -- payload: {"telefono": "573001234567"}
    return jsonb_set(p, '{telefono}', to_jsonb(public.ocultar_celular(v #>> '{}')));
  elsif jsonb_typeof(v) = 'object' then
    -- cambios: {"telefono": {"de": "...", "a": "..."}}; un valor nulo de JSON se deja nulo
    return jsonb_set(p, '{telefono}', jsonb_build_object(
      'de', case when jsonb_typeof(v -> 'de') = 'string' then to_jsonb(public.ocultar_celular(v ->> 'de')) else v -> 'de' end,
      'a',  case when jsonb_typeof(v -> 'a')  = 'string' then to_jsonb(public.ocultar_celular(v ->> 'a'))  else v -> 'a'  end));
  end if;
  return p;
end $$;

revoke execute on function public.ocultar_celular(text) from public, anon, authenticated;
revoke execute on function public.audit_ocultar_celular(jsonb) from public, anon, authenticated;

-- 3. audit_trigger(): copia de la de 01_schema.sql:178-210; solo se agregan las dos líneas que ocultan el celular.
create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev    text;
  v_payload jsonb;
  v_cambios jsonb := '{}'::jsonb;
  v_id      text;
  v_user    text := coalesce(auth.uid()::text, 'sistema');
  v_ts      timestamptz := date_trunc('microseconds', clock_timestamp());
begin
  perform pg_advisory_xact_lock(727001);   -- serializa la cadena
  select hash into v_prev from public.audit_log order by id desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));

  if tg_op = 'DELETE' then
    v_payload := to_jsonb(old);  v_id := old.id::text;
  else
    v_payload := to_jsonb(new);  v_id := new.id::text;
  end if;
  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(n.key, jsonb_build_object('de', o.value, 'a', n.value)), '{}'::jsonb)
      into v_cambios
      from jsonb_each(to_jsonb(new)) n
      left join jsonb_each(to_jsonb(old)) o on o.key = n.key
     where n.value is distinct from o.value;
  end if;

  -- El celular no se guarda en claro en la auditoria (script 41): los cambios ya se calcularon con los valores reales.
  v_payload := public.audit_ocultar_celular(v_payload);
  v_cambios := public.audit_ocultar_celular(v_cambios);

  insert into public.audit_log (tabla, registro_id, accion, usuario, payload, cambios, prev_hash, hash, created_at)
  values (tg_table_name, v_id, tg_op, v_user, v_payload, v_cambios, v_prev,
          public.audit_hash(v_prev, tg_table_name, tg_op, v_id, v_user, v_ts, v_payload, v_cambios), v_ts);

  return coalesce(new, old);
end $$;

-- 4. Autoprueba: si las funciones no hacen lo esperado, se deshace todo.
do $$
begin
  if public.ocultar_celular('573001234567') is distinct from '********4567'
     or public.ocultar_celular('') is distinct from ''
     or public.ocultar_celular(null) is not null
     or public.audit_ocultar_celular('{"id": 1, "telefono": "573001234567"}'::jsonb) is distinct from '{"id": 1, "telefono": "********4567"}'::jsonb
     or public.audit_ocultar_celular('{"telefono": {"de": "573001234567", "a": null}}'::jsonb) is distinct from '{"telefono": {"de": "********4567", "a": null}}'::jsonb
     or public.audit_ocultar_celular('{"id": 1, "nombre": "x"}'::jsonb) is distinct from '{"id": 1, "nombre": "x"}'::jsonb then
    raise exception 'Autoprueba fallida: las funciones que ocultan el celular no dieron lo esperado. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
      and p.prosecdef and p.proconfig = array['search_path=public, extensions']) = 1     as audit_trigger_security_definer,
  position('audit_ocultar_celular(v_payload)' in (select p.prosrc from pg_proc p where p.oid = 'public.audit_trigger()'::regprocedure)) > 0
  and position('audit_ocultar_celular(v_cambios)' in (select p.prosrc from pg_proc p where p.oid = 'public.audit_trigger()'::regprocedure)) > 0
                                                                                  as audit_trigger_oculta_celular,
  public.ocultar_celular('573001234567') = '********4567'
  and public.audit_ocultar_celular('{"telefono": "573001234567"}'::jsonb) = '{"telefono": "********4567"}'::jsonb
                                                                                  as mascara_ok,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.ocultar_celular(text)'::regprocedure, 'public.audit_ocultar_celular(jsonb)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                  as sin_permiso_public,
  not has_function_privilege('anon', 'public.ocultar_celular(text)', 'execute')
  and not has_function_privilege('anon', 'public.audit_ocultar_celular(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.ocultar_celular(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.audit_ocultar_celular(jsonb)', 'execute')
                                                                                  as sin_permiso_anon_ni_authenticated,
  (select count(*) from pg_trigger t
    where t.tgfoid = 'public.audit_trigger()'::regprocedure
      and t.tgname in ('trg_audit_dir', 'trg_audit_notif', 'trg_audit_deps')
      and not t.tgisinternal) = 3                                                  as disparadores_de_las_3_tablas_intactos;

-- >>>>>>>>>>>>>>>>>>>> 43_registrar_suscripcion.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 43 · Planes de mejoramiento: «Registrar la suscripción» con nombre y cargo de quien firmó el plan
-- (decisión de Erika del 5-dic-2026 tras el informe del experto en Control Interno, docs/datic/CONTROL_INTERNO_QUE_HACE.md;
-- brecha B1 de docs/datic/MATRIZ_PERMISOS_ROLES.md; plan en docs/backend/SCRIPT_43.md).
--
--   Antes: suscribir era pasar el plan a «en ejecución» con un update directo de pm_planes (estado, fecha_suscripcion y
--          radicado_orfeo: frontend/src/features/planes/Oficio.tsx:136-140). No quedaba quién firmó el plan, y la
--          pantalla decía «Aprobar y suscribir», aunque Control Interno no aprueba ni refrenda (Ley 87 de 1993, art. 12,
--          parágrafo): suscribe el representante legal o su delegado.
--   Ahora: cuatro columnas nuevas en pm_planes (con valor por defecto: los planes de hoy no cambian):
--            suscrito_nombre, suscrito_cargo      nombre y cargo de quien FIRMÓ el plan (representante legal o delegado);
--            suscripcion_registrada_uid, _at      quién lo REGISTRÓ en la app y cuándo (las llena la base).
--          La fecha de la firma es la columna que ya existe, fecha_suscripcion.
--          Firmante por defecto (decisión de Erika del 8-dic-2026: los planes los firma el Alcalde, REG-ORG-0073 de 2026,
--          art. 65): dos columnas nuevas en public.config, firmante_planes_nombre (vacío hasta que el Super administrador
--          lo escriba en Configuración) y firmante_planes_cargo («Alcalde Distrital de Santiago de Cali»). La 3.0 las
--          propone al registrar la suscripción; otro firmante (delegado) es la excepción. La base no las impone.
--          Una función y un disparador NUEVOS (no reemplazan ninguno): public.pm_planes_suscripcion_guard() y
--          trg_pm_suscripcion_registro, BEFORE INSERT OR UPDATE OF estado, fecha_suscripcion, suscrito_nombre,
--          suscrito_cargo, suscripcion_registrada_uid, suscripcion_registrada_at. Con usuario y sin pm.interno:
--            · al ENTRAR a «en ejecución» exige nombre (5 a 200 caracteres) y cargo (3 a 200) de quien firmó y que la
--              fecha de suscripción no sea futura; anota quién registró (auth.uid()) y cuándo (now());
--            · en un plan ya suscrito o cerrado, el nombre y el cargo se pueden corregir pero no dejar vacíos (los planes
--              de antes, vacíos, no se tocan mientras nadie cambie esas columnas);
--            · nadie escribe directo quién registró ni cuándo.
--          El nombre del disparador NO empieza por «trg_pm_planes_»: así la verificación «orden_de_disparadores» del 40
--          (40_suscribir_y_autovalidacion.sql:536-539) sigue en true, y en el orden alfabético en que PostgreSQL ejecuta
--          los disparadores corre DESPUÉS de la guarda H1 (trg_pm_planes_suscribir_guard): primero salen los bloqueos de
--          H1 con sus textos de hoy y después lo del firmante.
--   Sigue igual: quién puede registrar (Control Interno y el Super administrador como respaldo: política pm_planes_upd,
--          39_alinear_permisos_planes.sql:107-109; la dependencia no cambia el estado, 28:73-90); la regla H1 (40:391-434);
--          las funciones del módulo con pm.interno («Importar Excel» y restaurar de la papelera: decisión de Erika, el
--          Excel queda como está) y las sesiones sin usuario (SQL Editor, tareas) no pasan por esta regla. La auditoría
--          (trg_audit_pm_planes, 13:171) guarda el cambio como cualquier otro.
--
-- La función del disparador no la llama nadie a mano: se le quita EXECUTE a PUBLIC, anon y authenticated (igual que el 48).
--
-- Protección: antes de cambiar algo revisa que exista pm_planes con fecha_suscripcion y estado; que el 40 esté aplicado
-- (función pm_planes_suscribir_guard y su disparador); que, si ya existen, las columnas nuevas tengan el tipo esperado; que,
-- si la función nueva ya existe, sea la de este script (huella md5 del código SIN los CR ni los espacios al final de cada
-- línea, como el 41, el 44, el 45 y el 48); y que, si el disparador ya existe, use esa función con el mismo tipo y las mismas
-- columnas. Si algo no coincide, se detiene sin cambiar nada (una sola transacción). Al final prueba las reglas dentro de la
-- misma transacción con filas propias que se deshacen; si alguna falla, se deshace todo.
-- Requiere: scripts 01 a 40 (22 por hoy_colombia; 39 y 40 por la regla H1). Se puede ejecutar más de una vez. No cambia
-- datos (las filas de hoy toman el valor por defecto de las columnas nuevas).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Orden recomendado: publicar antes la 3.0 que pide
-- nombre y cargo (la 3.0 de hoy no los manda y la base rechazaría su «Aprobar y suscribir» con un mensaje claro).
-- Lectura previa: supabase/consultas/lectura_previa_43.sql. Reversa: supabase/consultas/deshacer_43.sql (desactiva el
-- disparador; no lo borra; las columnas quedan).
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- versión de este script, huella md5 sin CR ni espacios al final de línea
  v_huella constant text := '5fb8d024ab3cd656dbecd9e22473ad78';
  v_esperado constant jsonb := jsonb_build_object(
    'suscrito_nombre', 'text', 'suscrito_cargo', 'text',
    'suscripcion_registrada_uid', 'uuid', 'suscripcion_registrada_at', 'timestamp with time zone');
  r record;
begin
  if to_regclass('public.pm_planes') is null then
    raise exception 'No existe la tabla public.pm_planes. No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'pm_planes'
         and ((column_name = 'fecha_suscripcion' and data_type = 'date')
              or (column_name = 'estado' and data_type = 'text'))) <> 2 then
    raise exception 'La tabla public.pm_planes no tiene fecha_suscripcion (date) y estado (text). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscribir_guard()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass
                      and tgname = 'trg_pm_planes_suscribir_guard') then
    raise exception 'Falta la regla H1 del script 40 (pm_planes_suscribir_guard y su disparador): ejecute antes el 40. No se cambió nada.';
  end if;
  if to_regprocedure('public.hoy_colombia()') is null or to_regprocedure('public.pm_interno()') is null then
    raise exception 'Faltan public.hoy_colombia() (script 22) o public.pm_interno() (script 28). No se cambió nada.';
  end if;
  for r in select c.column_name, c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'pm_planes' and v_esperado ? c.column_name loop
    if r.data_type <> v_esperado ->> r.column_name then
      raise exception 'La columna pm_planes.% ya existe con el tipo % (se esperaba %). No se cambió nada.',
        r.column_name, r.data_type, v_esperado ->> r.column_name;
    end if;
  end loop;
  if to_regclass('public.config') is null then
    raise exception 'No existe la tabla public.config. No se cambió nada.';
  end if;
  for r in select c.column_name, c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'config'
              and c.column_name in ('firmante_planes_nombre', 'firmante_planes_cargo') loop
    if r.data_type <> 'text' then
      raise exception 'La columna config.% ya existe con el tipo % (se esperaba text). No se cambió nada.', r.column_name, r.data_type;
    end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'pm_planes_suscripcion_guard') > 1 then
    raise exception 'Hay más de una función public.pm_planes_suscripcion_guard. No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscripcion_guard()') is not null
     and not exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()')
                        and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = v_huella) then
    raise exception 'Ya existe public.pm_planes_suscripcion_guard y no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
                and (t.tgfoid <> coalesce(to_regprocedure('public.pm_planes_suscripcion_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más)
                     or t.tgtype <> (1 + 2 + 4 + 16)
                     or (select array_agg(a.attname::text order by a.attname)
                           from pg_attribute a
                          where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr::int2[]))
                        is distinct from array['estado', 'fecha_suscripcion', 'suscripcion_registrada_at',
                                               'suscripcion_registrada_uid', 'suscrito_cargo', 'suscrito_nombre'])) then
    raise exception 'Ya existe un disparador trg_pm_suscripcion_registro en pm_planes que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Columnas nuevas (modo compatible: con valor por defecto o nulas) ----------------------------------------------
alter table public.pm_planes add column if not exists suscrito_nombre text not null default '';
alter table public.pm_planes add column if not exists suscrito_cargo text not null default '';
alter table public.pm_planes add column if not exists suscripcion_registrada_uid uuid;
alter table public.pm_planes add column if not exists suscripcion_registrada_at timestamptz;
comment on column public.pm_planes.suscrito_nombre is
  'Nombre de quien firmó el plan (representante legal o su delegado). Lo registra Control Interno (script 43).';
comment on column public.pm_planes.suscrito_cargo is
  'Cargo de quien firmó el plan (representante legal o su delegado) (script 43).';
comment on column public.pm_planes.suscripcion_registrada_uid is
  'Cuenta que registró la suscripción en la app; la llena la base (script 43).';
comment on column public.pm_planes.suscripcion_registrada_at is
  'Cuándo se registró la suscripción en la app; la llena la base (script 43).';
-- Firmante por defecto de los planes (lo edita el Super administrador en Configuración: política config_write, 01:339)
alter table public.config add column if not exists firmante_planes_nombre text not null default '';
alter table public.config add column if not exists firmante_planes_cargo text not null
  default 'Alcalde Distrital de Santiago de Cali';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.config'::regclass
                   and conname = 'config_firmante_planes_largo') then
    alter table public.config add constraint config_firmante_planes_largo
      check (char_length(firmante_planes_nombre) <= 200 and char_length(firmante_planes_cargo) <= 200);
  end if;
end $$;
comment on column public.config.firmante_planes_nombre is
  'Nombre del Alcalde Distrital, firmante por defecto de los planes de mejoramiento (script 43; decisión del 8-dic-2026).';
comment on column public.config.firmante_planes_cargo is
  'Cargo del firmante por defecto de los planes de mejoramiento (script 43).';

-- 3. Función del disparador (NO es security definer) --------------------------------------------------------------
create or replace function public.pm_planes_suscripcion_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Funciones del módulo (importar, restaurar de la papelera) y sesiones sin usuario: como antes
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un plan nuevo nace en formulación (regla H1 del 40): nadie lo crea como ya registrado
    new.suscripcion_registrada_uid := null;
    new.suscripcion_registrada_at := null;
    return new;
  end if;
  -- Quién registró y cuándo solo lo anota la base
  if new.suscripcion_registrada_uid is distinct from old.suscripcion_registrada_uid
     or new.suscripcion_registrada_at is distinct from old.suscripcion_registrada_at then
    raise exception 'Quién registró la suscripción y cuándo lo anota la base';
  end if;
  new.suscrito_nombre := trim(coalesce(new.suscrito_nombre, ''));
  new.suscrito_cargo := trim(coalesce(new.suscrito_cargo, ''));
  -- Entrada a ejecución (desde formulación o desde cerrado) o corrección del firmante de un plan suscrito o cerrado
  if (new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion')
     or (new.estado <> 'formulacion'
         and (new.suscrito_nombre is distinct from old.suscrito_nombre
              or new.suscrito_cargo is distinct from old.suscrito_cargo)) then
    if length(new.suscrito_nombre) < 5 then
      raise exception 'Indique el nombre de quien firmó el plan (representante legal o su delegado)';
    end if;
    if length(new.suscrito_cargo) < 3 then
      raise exception 'Indique el cargo de quien firmó el plan';
    end if;
    if length(new.suscrito_nombre) > 200 or length(new.suscrito_cargo) > 200 then
      raise exception 'El nombre y el cargo de quien firmó admiten hasta 200 caracteres';
    end if;
  end if;
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if new.fecha_suscripcion > public.hoy_colombia() then
      raise exception 'La fecha de suscripción no puede ser futura';
    end if;
    new.suscripcion_registrada_uid := auth.uid();
    new.suscripcion_registrada_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.pm_planes_suscripcion_guard() from public, anon, authenticated;
grant execute on function public.pm_planes_suscripcion_guard() to service_role;

-- 4. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_suscripcion_registro'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_suscripcion_registro
      before insert or update of estado, fecha_suscripcion, suscrito_nombre, suscrito_cargo,
                                 suscripcion_registrada_uid, suscripcion_registrada_at
      on public.pm_planes
      for each row execute function public.pm_planes_suscripcion_guard();
  end if;
end $$;
alter table public.pm_planes enable trigger trg_pm_suscripcion_registro;

-- 5. Autopruebas dentro de la transacción (todo se deshace: el bloque termina siempre con un error propio) ------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) con filas propias; no tocan datos reales.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f043';
  v_plan uuid; v_h uuid;
  v_fila public.pm_planes;
begin
  begin
    -- Plan en formulación con un hallazgo validado y una acción (cumple H1), creado sin usuario
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 43', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 43')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 43', '2026-02-01', '2026-12-31');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) sin nombre
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el nombre de quien firmó el plan (representante legal o su delegado)' then
      raise exception 'Autoprueba 43 (sin nombre) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) sin cargo
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el cargo de quien firmó el plan' then
      raise exception 'Autoprueba 43 (sin cargo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) fecha futura
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', fecha_suscripcion = public.hoy_colombia() + 1 where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La fecha de suscripción no puede ser futura' then
      raise exception 'Autoprueba 43 (fecha futura) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) quién registró no se escribe directo
    begin
      update public.pm_planes set suscripcion_registrada_uid = v_uid::uuid where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Quién registró la suscripción y cuándo lo anota la base' then
      raise exception 'Autoprueba 43 (columna protegida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) con todo: entra a ejecución y la base anota quién y cuándo
    update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = '  Nombre de autoprueba ',
           suscrito_cargo = 'Cargo de autoprueba' where id = v_plan;
    select * into v_fila from public.pm_planes where id = v_plan;
    if v_fila.estado <> 'en_ejecucion' or v_fila.suscrito_nombre <> 'Nombre de autoprueba'
       or v_fila.suscripcion_registrada_uid is distinct from v_uid::uuid or v_fila.suscripcion_registrada_at is null then
      raise exception 'Autoprueba 43 (registrar) fallida. Se deshace todo.';
    end if;
    -- (f) no se deja vacío el firmante de un plan suscrito
    begin
      update public.pm_planes set suscrito_cargo = '' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el cargo de quien firmó el plan' then
      raise exception 'Autoprueba 43 (vaciar el cargo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'pm_planes'
      and ((column_name = 'suscrito_nombre' and data_type = 'text' and is_nullable = 'NO' and column_default = '''''::text')
           or (column_name = 'suscrito_cargo' and data_type = 'text' and is_nullable = 'NO' and column_default = '''''::text')
           or (column_name = 'suscripcion_registrada_uid' and data_type = 'uuid' and column_default is null)
           or (column_name = 'suscripcion_registrada_at' and data_type = 'timestamp with time zone'
               and column_default is null))) = 4                                                as columnas_nuevas,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_planes_suscripcion_guard()'::regprocedure) = '5fb8d024ab3cd656dbecd9e22473ad78' as huella_guarda_suscripcion,
  exists (select 1 from pg_proc where oid = 'public.pm_planes_suscripcion_guard()'::regprocedure and not prosecdef) as guarda_no_es_security_definer,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
             and t.tgfoid = 'public.pm_planes_suscripcion_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A')
             and cardinality(t.tgattr::int2[]) = 6)                                             as disparador_activo,
  not has_function_privilege('anon', 'public.pm_planes_suscripcion_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_planes_suscripcion_guard()', 'execute') as guarda_sin_execute_de_usuarios,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')                                                               as regla_h1_sigue,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'               as orden_del_40_intacto,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'config' and data_type = 'text' and is_nullable = 'NO'
      and ((column_name = 'firmante_planes_nombre' and column_default = '''''::text')
           or (column_name = 'firmante_planes_cargo'
               and column_default = '''Alcalde Distrital de Santiago de Cali''::text'))) = 2
  and exists (select 1 from pg_constraint where conrelid = 'public.config'::regclass
                and conname = 'config_firmante_planes_largo')                                  as firmante_por_defecto;

-- >>>>>>>>>>>>>>>>>>>> 44_prorrogas_y_escalar.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 44 · Prórrogas solo por las funciones del módulo y escalar solo lo propio (matriz de permisos por rol,
-- docs/datic/MATRIZ_PERMISOS_ROLES.md, brechas B11 y B12; confirmadas con prueba en PGlite el 7-dic-2026).
--
--   B11 · La política pm_pror_write (20_norma_cgsc_y_memoria.sql:106-108) deja al Super administrador y a Control
--         Interno escribir CUALQUIER columna de pm_prorrogas por la API: marcar «concedida» una prórroga que
--         pm_resolver_prorroga negaría por el artículo 16, cambiar el nuevo plazo pedido o borrar la prórroga. (El plazo
--         de la acción no cambiaba: lo impide la guarda de acciones, 40_suscribir_y_autovalidacion.sql:183-229.)
--         Ahora, con una sesión de usuario y sin la marca pm.interno, un disparador nuevo (pm_prorrogas_guard) exige:
--           · Crear: la prórroga nace «solicitada», sin radicado ni fecha de respuesta (como la crean hoy la 3.0,
--             frontend/src/features/planes/Norma.tsx:307-318, y la 2.6.2, src/js/19-planes-norma-y-memoria.js:357-371).
--             created_by queda siempre con la cuenta que la registra (no se puede poner a nombre de otra).
--           · Modificar: el estado, la respuesta (radicado_respuesta, fecha_respuesta), el nuevo plazo (fecha_nueva) y lo
--             que identifica la solicitud (plan, acción, tipo, corte, vencimiento anterior, quién y cuándo la registró)
--             no se escriben directo; el estado y la respuesta los registra solo pm_resolver_prorroga, que ahora activa
--             pm.interno también alrededor de ese cambio (antes solo alrededor del plazo de la acción, 39:474-477). Si el
--             plazo pedido quedó mal, se quita la solicitud y se registra de nuevo. Mientras está «solicitada» se pueden
--             corregir el radicado y la fecha de la solicitud y las observaciones. Una prórroga ya resuelta (concedida o
--             negada) no se modifica.
--           · Borrar (DECISIÓN de este script, la más segura): una prórroga ya resuelta NO se borra (es la constancia de
--             lo que decidió la Contraloría y, si fue concedida, del cambio de plazo de la acción); una «solicitada» la
--             puede quitar quien la registró o Control Interno (quien registra las prórrogas, decisión de Erika del
--             5-dic-2026). Al borrar un plan, un hallazgo o una acción, sus prórrogas se van en cascada: el padre ya no
--             existe y la regla no actúa (igual que la guarda de acciones, 40:183-195). Ninguna pantalla borra hoy una
--             prórroga directamente (solo pm_eliminar_plan y las cascadas).
--         Pasan sin cambios: las funciones del módulo (pm.interno: pm_resolver_prorroga, restaurar de la papelera) y las
--         sesiones sin usuario (SQL Editor, tareas del servidor), como en las demás guardas del módulo.
--   B12 · escalar_requerimiento (versión vigente: 19_planes_calificacion_cgsc.sql:103-113, security definer) admitía al
--         enlace sin revisar la dependencia: por la API podía escalar un requerimiento de OTRA dependencia. Ahora el
--         enlace solo escala requerimientos de su dependencia (public.current_dep(), la misma regla de lectura de
--         01_schema.sql:354-357); si no es de la suya, recibe el mismo mensaje que si no existiera (no revela que existe).
--         El Super administrador, el Alcalde y Control Interno siguen como hoy. El secretario sigue sin poder escalar.
--
-- Lo que NO cambia: las políticas de pm_prorrogas (pm_pror_read y pm_pror_write siguen iguales), las reglas del
-- artículo 16 dentro de pm_resolver_prorroga, los permisos de ejecución de escalar_requerimiento (create or replace los
-- conserva; el script 37 cuenta con ellos), los datos existentes (las reglas se aplican hacia adelante).
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida: huella md5 del código
-- SIN los CR ni los espacios o tabuladores al final de cada línea (como el 41: así se acepta igual con saltos de línea de
-- Windows o espacios al final de línea, como están algunas funciones en producción; un espacio dentro de un texto o entre
-- palabras SÍ cambia la huella). Versiones aceptadas: pm_resolver_prorroga del 39 o la de este script; escalar_requerimiento
-- del 19 (igual a la del 01) o la de este script. Revisa también que sigan siendo security definer con search_path=public y
-- que, si el disparador nuevo ya existe, use la función de este script. Si algo no coincide, se detiene sin cambiar nada
-- (todo va en una sola transacción). Al final prueba, dentro de la misma transacción y deshaciendo cada prueba, que la
-- guarda niega lo que debe y deja pasar lo que debe; si alguna prueba falla, se deshace todo.
-- Importante para una reversa: si alguna vez se deshace el 39 (deshacer_39.sql), antes se deshace este (deshacer_44.sql):
-- la versión vieja de pm_resolver_prorroga no activa pm.interno y la guarda nueva la rechazaría.
-- Requiere: scripts 01 a 40 (el 39 deja la pm_resolver_prorroga que se reemplaza; 41 a 43 no son requisito).
-- Se puede ejecutar más de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_44.sql. Reversa: supabase/consultas/deshacer_44.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente; versión de este script), huella md5 sin CR ni espacios al final de línea
    'pm_resolver_prorroga',  jsonb_build_array('349141bb3f6fc1bd78ab68e912759718', '759f2fa6e8bb3de2517718d395fc1fe7'),
    'escalar_requerimiento', jsonb_build_array('d7596d3d4008f1675516bcf9aa469d43', '1e1803c975037f1bf10d363ba5c093f7'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if to_regclass('public.pm_prorrogas') is null then
    raise exception 'No existe la tabla public.pm_prorrogas (script 20). No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgname = 'trg_pm_prorrogas_guard' and t.tgrelid = 'public.pm_prorrogas'::regclass
                and t.tgfoid <> coalesce(to_regprocedure('public.pm_prorrogas_guard()')::oid, 0)) then
    raise exception 'Ya existe un disparador trg_pm_prorrogas_guard que no usa public.pm_prorrogas_guard(). No se cambió nada.';
  end if;
end $$;

-- 2. B11 · pm_resolver_prorroga: copia de la del 39 (39:450-482); el único cambio es que activa pm.interno también
--    alrededor del registro de la respuesta en pm_prorrogas (y lo apaga después), para que la guarda nueva la deje
--    pasar. La revisión del rol y las reglas del artículo 16 siguen antes de escribir y no cambian.
create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default public.hoy_colombia())
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_prorrogas;
  a public.pm_acciones;
  v_ini date; v_fin date; v_max date;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno registran prórrogas';
  end if;
  if p_estado not in ('concedida','negada') then raise exception 'Estado de prórroga no válido'; end if;
  select * into v from public.pm_prorrogas where id = p_id for update;
  if not found then raise exception 'La prórroga no existe'; end if;
  if v.estado <> 'solicitada' then raise exception 'La prórroga ya fue resuelta'; end if;
  if p_estado = 'concedida' and v.tipo = 'accion' then
    select * into a from public.pm_acciones where id = v.accion_id for update;
    if coalesce(a.cantidad, 0) <= 0 or coalesce(a.avance, 0) / a.cantidad <= 0.5 then
      raise exception 'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)';
    end if;
    v_ini := a.fecha_inicio; v_fin := coalesce(a.fecha_fin_original, a.fecha_fin);
    v_max := v_fin + ceil((v_fin - v_ini) * 0.3)::int;
    if v.fecha_nueva > v_max then
      raise exception 'Artículo 16: el nuevo plazo no puede superar el 30 %% del inicialmente establecido (máximo %)', to_char(v_max, 'DD/MM/YYYY');
    end if;
    perform set_config('pm.interno', '1', true);
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
    perform set_config('pm.interno', '', true);
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
  perform set_config('pm.interno', '', true);
end $$;
-- Permisos de ejecución vigentes (39:497-498), sin dar ninguno más
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

-- 3. B12 · escalar_requerimiento: copia de la del 19 (19:103-113); el único cambio es que el enlace solo escala
--    requerimientos abiertos de su dependencia. Los permisos de ejecución no se tocan (create or replace los conserva).
create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_rol(), '') not in ('admin','alcalde','control_interno','enlace') then
    raise exception 'Tu rol no puede escalar alertas';
  end if;
  -- El enlace solo ve los requerimientos de su dependencia (01_schema.sql:354-357): uno de otra dependencia se trata
  -- como inexistente (mismo mensaje), así no se revela que existe.
  if not exists (select 1 from public.requerimientos
                  where id = p_id and estado = 'abierto'
                    and (coalesce(public.current_rol(), '') <> 'enlace'
                         or dependencia_id = public.current_dep())) then
    raise exception 'El requerimiento no existe o ya está cerrado';
  end if;
  insert into public.alertas_log (requerimiento_id, canal) values (p_id, p_canal);
  update public.requerimientos set escalado_at = now() where id = p_id;
end $$;

-- 4. B11 · guarda de pm_prorrogas (función y disparador NUEVOS; no es security definer, como las demás guardas) -------
create or replace function public.pm_prorrogas_guard()
returns trigger language plpgsql as $$
declare
  v_dif text[];
begin
  -- Pasan las funciones del módulo (pm.interno) y las sesiones sin usuario (SQL Editor, tareas del servidor)
  if public.pm_interno() or auth.uid() is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if new.estado is distinct from 'solicitada' or coalesce(new.radicado_respuesta, '') <> '' or new.fecha_respuesta is not null then
      raise exception 'Una prórroga se registra como «solicitada»; la respuesta de la Contraloría se registra después con su función';
    end if;
    new.created_by := auth.uid();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.k <> 'updated_at' and n.v is distinct from to_jsonb(old) -> n.k;
    if v_dif is null then return new; end if;
    if old.estado <> 'solicitada' then
      raise exception 'La prórroga ya fue resuelta: no se modifica';
    end if;
    if v_dif && array['estado', 'radicado_respuesta', 'fecha_respuesta', 'fecha_nueva', 'plan_id', 'accion_id', 'tipo',
                      'corte', 'fecha_vencimiento_anterior', 'created_by', 'created_at', 'id'] then
      raise exception 'La respuesta de una prórroga se registra solo con su función y el plazo pedido no se cambia: si quedó mal, se quita la solicitud y se registra de nuevo';
    end if;
    return new;
  end if;

  -- DELETE. Cascada de borrar el plan, el hallazgo o la acción: el padre ya no existe y la regla no actúa.
  if not exists (select 1 from public.pm_planes where id = old.plan_id)
     or (old.accion_id is not null and not exists (select 1 from public.pm_acciones where id = old.accion_id)) then
    return old;
  end if;
  if old.estado <> 'solicitada' then
    raise exception 'Una prórroga ya resuelta no se borra: es la constancia de la respuesta de la Contraloría';
  end if;
  if coalesce(public.current_rol(), '') = 'control_interno' or old.created_by = auth.uid() then
    return old;
  end if;
  raise exception 'Una prórroga solicitada solo la quita quien la registró o Control Interno';
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard'
                   and tgrelid = 'public.pm_prorrogas'::regclass) then
    create trigger trg_pm_prorrogas_guard before insert or update or delete on public.pm_prorrogas
      for each row execute function public.pm_prorrogas_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.pm_prorrogas enable trigger trg_pm_prorrogas_guard;

-- 5. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, cuenta inventada sin perfil) sin tocar datos reales: crean sus
-- propias filas dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo del bloque.
do $$
declare
  v_msg  text;
  v_uid  constant text := '00000000-0000-4000-8000-00000000f044';
  v_plan uuid; v_pr uuid;
  v_esperado text;
begin
  begin
    -- Sin usuario (como el SQL Editor): se crea un plan y una prórroga ya resuelta y otra solicitada
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 44', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_prorrogas (plan_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
    values (v_plan, 'presentacion', '2026-01-02', '2026-01-30', '2026-02-15', 'solicitada')
    returning id into v_pr;

    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) con usuario no se marca «concedida» directo
    begin
      update public.pm_prorrogas set estado = 'concedida', fecha_respuesta = '2026-01-10' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    v_esperado := 'La respuesta de una prórroga se registra solo con su función y el plazo pedido no se cambia: si quedó mal, se quita la solicitud y se registra de nuevo';
    if v_msg is distinct from v_esperado then
      raise exception 'Autoprueba B11 (marcar concedida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) con usuario no se cambia el plazo pedido
    begin
      update public.pm_prorrogas set fecha_nueva = '2026-03-30' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from v_esperado then
      raise exception 'Autoprueba B11 (fecha_nueva) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) con usuario no se crea una prórroga ya concedida
    begin
      insert into public.pm_prorrogas (plan_id, tipo, corte, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
      values (v_plan, 'informe', '2026-06-30', '2026-06-01', '2026-07-15', '2026-07-30', 'concedida');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga se registra como «solicitada»; la respuesta de la Contraloría se registra después con su función' then
      raise exception 'Autoprueba B11 (crear concedida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) una cuenta sin rol que no la registró no la borra
    begin
      delete from public.pm_prorrogas where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga solicitada solo la quita quien la registró o Control Interno' then
      raise exception 'Autoprueba B11 (borrar ajena) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) con pm.interno (como pm_resolver_prorroga) sí se registra la respuesta; ya resuelta, no se borra ni se cambia
    perform set_config('pm.interno', '1', true);
    update public.pm_prorrogas set estado = 'negada', radicado_respuesta = '20269999999944', fecha_respuesta = '2026-01-10'
     where id = v_pr;
    perform set_config('pm.interno', '', true);
    if (select estado from public.pm_prorrogas where id = v_pr) is distinct from 'negada' then
      raise exception 'Autoprueba B11 (con pm.interno) fallida: no se registró la respuesta. Se deshace todo.';
    end if;
    begin
      delete from public.pm_prorrogas where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga ya resuelta no se borra: es la constancia de la respuesta de la Contraloría' then
      raise exception 'Autoprueba B11 (borrar resuelta) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    begin
      update public.pm_prorrogas set observaciones = 'cambio' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La prórroga ya fue resuelta: no se modifica' then
      raise exception 'Autoprueba B11 (modificar resuelta) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('pm.interno', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_resolver_prorroga', 'escalar_requerimiento')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure) = '759f2fa6e8bb3de2517718d395fc1fe7' as huella_resolver_prorroga,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.escalar_requerimiento(uuid, text)'::regprocedure) = '1e1803c975037f1bf10d363ba5c093f7'         as huella_escalar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_prorrogas_guard()'::regprocedure) = 'ca9f929307f23b6c407341ff26c3facc'                       as huella_guarda_prorrogas,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard' and tgrelid = 'public.pm_prorrogas'::regclass
            and not tgisinternal and tgenabled <> 'D'
            and tgfoid = 'public.pm_prorrogas_guard()'::regprocedure)                         as disparador_prorrogas,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')
  and not has_function_privilege('anon', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute')
                                                                                            as permisos_resolver,
  has_function_privilege('authenticated', 'public.escalar_requerimiento(uuid, text)', 'execute') as authenticated_escala,
  (select qual like '%admin%' and qual like '%control_interno%' from pg_policies
    where tablename = 'pm_prorrogas' and policyname = 'pm_pror_write')                      as politica_pror_sin_cambios;

-- >>>>>>>>>>>>>>>>>>>> 45_cuentas_nuevas_inactivas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 45 · Toda cuenta nueva nace INACTIVA y el rol anon ya no ejecuta funciones security definer (hallazgos del 7-dic-2026).
--
--   S-2 (alta) · El registro público de Supabase Auth está ABIERTO en producción (GET /auth/v1/settings: disable_signup =
--         false; leído por el coordinador el 7-dic-2026). public.handle_new_user() (01_schema.sql:56-69) crea el perfil de
--         toda cuenta nueva con rol 'enlace' (valor por defecto de la columna, 01_schema.sql:49) y lo deja ACTIVO si el correo
--         termina en @cali.gov.co (01_schema.sql:66). Cualquiera que se registre por la API con un correo @cali.gov.co (con
--         la clave publicable, sin invitación) queda como enlace activo. Reproducido en PGlite
--         (tests/cuentas-nuevas-45.test.mjs): esa cuenta, sin dependencia asignada, ve los 10 entes, las 30 dependencias y
--         la configuración (políticas «current_rol() is not null», 01_schema.sql:338-343); no ve requerimientos, directorio,
--         histórico ni planes porque current_dep() es null. Con una dependencia asignada por error vería mucho más.
--         Ahora toda cuenta nueva nace con activo = false, sin importar el dominio del correo. La activa SOLO el Super
--         administrador desde Gestión de cuentas (función gestion-cuentas, que ya pone activo = true al invitar,
--         supabase/functions/gestion-cuentas/index.ts:109-111, y al activar, :152 y :241; al preparar deja false, :136-138).
--         Una cuenta inactiva no tiene rol: current_rol() y current_dep() filtran por «activo» (01_schema.sql:76-84), todas
--         las políticas exigen un rol (01_schema.sql:338-371 y las de los demás scripts) y las funciones del negocio niegan
--         con rol nulo (script 36). Solo ve su propio perfil (profiles_read, 01_schema.sql:348-349).
--   Advisors (media) · 11 funciones security definer de public se podían ejecutar como anon (sin iniciar sesión):
--         01_schema.sql:375 quitó el permiso a anon solo de las funciones que existían entonces, PostgreSQL da EXECUTE a
--         PUBLIC en toda función nueva y Supabase además lo da a anon por sus privilegios por defecto. Ahora:
--           · funciones de disparador (archivo_doc_guard, audit_trigger, directorio_validar, firmar_decision,
--             handle_new_user): nadie las llama a mano (PostgreSQL no lo permite fuera de un disparador) y un disparador se
--             ejecuta SIN revisar el permiso EXECUTE de quien hace el cambio (el permiso se pide solo al crear el
--             disparador): se les quita EXECUTE a PUBLIC, anon y authenticated; service_role lo conserva (como hoy).
--           · las que la app y las políticas usan con sesión (current_rol, current_dep, current_dep_name, org_oficial,
--             escalar_requerimiento, verificar_cadena_auditoria): se les quita a PUBLIC y anon, y se confirma
--             explícitamente para authenticated y service_role (en producción ya lo tienen explícito; en una instalación
--             nueva lo tenían solo por PUBLIC). Las políticas RLS se evalúan con los permisos de quien consulta: por eso
--             authenticated SÍ necesita EXECUTE de current_rol, current_dep y current_dep_name.
--         hoy_colombia() y fecha_colombia() NO son security definer y no se tocan: anon las sigue ejecutando (la consulta
--         diaria de scripts/mantener-activo.mjs:19-21 llama a hoy_colombia con la clave publicable; 22_fecha_colombia.sql:65).
--
-- Lo que NO cambia: los perfiles que ya existen (no se activa ni se desactiva a nadie: la lectura previa lista las
-- cuentas activas que no pasaron por Gestión de cuentas para que se revisen a mano), las políticas, las demás funciones,
-- los permisos de authenticated sobre las 6 funciones que usa con sesión y los de service_role.
-- Por decisión de este script NO se fija search_path en las 15 funciones que el asesor marca con search_path mutable: no
-- son security definer (no hay escalamiento), varias son SQL inmutables que se usan en guardas y consultas (org_key,
-- pm_resolucion_de, pm_misma_operacion, pm_interno) y fijarles search_path impide que PostgreSQL las expanda en línea.
-- Queda como recomendación para un script aparte, con su propia prueba (supabase/README.md).
-- La causa de raíz de S-2 está en la configuración de autenticación (registro abierto): se recomienda cerrarlo
-- (panel de Supabase, Authentication, opción «Allow new users to sign up» apagada; nombre exacto de la pantalla: por
-- verificar en el panel). Es configuración de autenticación: la hace Erika o requiere su «sí». Que la invitación de
-- gestion-cuentas (inviteUserByEmail con la llave de servicio) y «preparar» (createUser) sigan funcionando con el registro
-- cerrado: POR VERIFICAR (no se encontró en la documentación consultada el 7-dic-2026); se ensaya primero en
-- control-entes-prueba. Este script deja la base segura aunque el registro siga abierto.
--
-- Por qué no hay autoprueba con una cuenta inventada: probarlo exigiría insertar en auth.users de producción (aunque se
-- deshaga). No se hace; la prueba completa está en tests/cuentas-nuevas-45.test.mjs (PGlite). Aquí se comprueba la huella
-- de handle_new_user y los permisos con has_function_privilege, que no cambia nada.
--
-- Protección: antes de cambiar algo revisa que handle_new_user sea una versión conocida (huella md5 del código SIN los CR
-- ni los espacios o tabuladores al final de cada línea, como el 41 y el 44: la del 01 o la de este script), que siga
-- siendo security definer con search_path=public, que el disparador on_auth_user_created de auth.users la use, que
-- existan las 11 funciones, y que no haya OTRA función security definer de public ejecutable por anon (si la hay, es un
-- estado desconocido: se detiene para revisarla). Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Requiere: scripts 01 a 41 (41 deja audit_trigger; 42 y 43 no son requisito). Se puede ejecutar más de una vez. No cambia
-- datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_45.sql. Reversa: supabase/consultas/deshacer_45.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- (versión del 01; versión de este script), huella md5 sin CR ni espacios al final de línea
  v_huellas constant text[] := array['e86488a96395e0db53f89f3f47733f44', '6531d85c2fb2d540a43b7b836cddc0a3'];
  v_firmas  constant text[] := array[
    'public.archivo_doc_guard()', 'public.audit_trigger()', 'public.directorio_validar()', 'public.firmar_decision()',
    'public.handle_new_user()', 'public.current_rol()', 'public.current_dep()', 'public.current_dep_name()',
    'public.org_oficial(text)', 'public.escalar_requerimiento(uuid, text)', 'public.verificar_cadena_auditoria()'];
  v_f    text;
  v_otra text;
begin
  foreach v_f in array v_firmas loop
    if to_regprocedure(v_f) is null then
      raise exception 'No existe la función %. No se cambió nada.', v_f;
    end if;
    if not (select prosecdef from pg_proc where oid = to_regprocedure(v_f)) then
      raise exception 'La función % no es security definer (estado desconocido). No se cambió nada.', v_f;
    end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'handle_new_user') <> 1 then
    raise exception 'Se esperaba una sola función public.handle_new_user. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.handle_new_user()'::regprocedure
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = any (v_huellas)) then
    raise exception 'La función public.handle_new_user no coincide con ninguna versión esperada. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.handle_new_user()'::regprocedure
                    and p.proconfig = array['search_path=public']) then
    raise exception 'La función public.handle_new_user no tiene search_path=public. No se cambió nada.';
  end if;
  if to_regclass('auth.users') is null
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'auth.users'::regclass and t.tgname = 'on_auth_user_created'
                       and t.tgfoid = 'public.handle_new_user()'::regprocedure) then
    raise exception 'El disparador on_auth_user_created de auth.users no existe o no usa public.handle_new_user(). No se cambió nada.';
  end if;
  select string_agg(p.oid::regprocedure::text, ', ' order by 1) into v_otra
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
     and has_function_privilege('anon', p.oid, 'execute')
     and p.oid <> all (select to_regprocedure(x) from unnest(v_firmas) x);
  if v_otra is not null then
    raise exception 'Hay otras funciones security definer ejecutables por anon que este script no conoce: %. Revisarlas antes. No se cambió nada.', v_otra;
  end if;
end $$;

-- 2. S-2 · handle_new_user: copia de la del 01 (01_schema.sql:58-69); el único cambio es que el perfil nace inactivo.
--    El rol sigue siendo el valor por defecto de la columna ('enlace', 01_schema.sql:49) y lo cambia el Super administrador.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Toda cuenta nueva nace INACTIVA, cualquiera que sea su correo (script 45): la activa el Super administrador desde
  -- Gestión de cuentas. Así una cuenta creada por el registro público no queda con acceso.
  insert into public.profiles (id, email, nombre, activo)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    false
  );
  return new;
end $$;

-- 3. Advisors · permisos de ejecución ----------------------------------------------------------------------------
-- 3a. Funciones de disparador: nadie las ejecuta a mano; el disparador no revisa EXECUTE de quien hace el cambio.
revoke execute on function public.archivo_doc_guard(), public.audit_trigger(), public.directorio_validar(),
  public.firmar_decision(), public.handle_new_user() from public, anon, authenticated;
grant execute on function public.archivo_doc_guard(), public.audit_trigger(), public.directorio_validar(),
  public.firmar_decision(), public.handle_new_user() to service_role;
-- 3b. Funciones que se usan con sesión (políticas, app 2.6.2 y 3.0, backend con set local role authenticated)
revoke execute on function public.current_rol(), public.current_dep(), public.current_dep_name(), public.org_oficial(text),
  public.escalar_requerimiento(uuid, text), public.verificar_cadena_auditoria() from public, anon;
grant execute on function public.current_rol(), public.current_dep(), public.current_dep_name(), public.org_oficial(text),
  public.escalar_requerimiento(uuid, text), public.verificar_cadena_auditoria() to authenticated, service_role;

-- 4. Autopruebas (solo lectura de permisos y huella; si alguna falla, se deshace todo) -----------------------------
do $$
declare
  v_f text;
begin
  if (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
       where oid = 'public.handle_new_user()'::regprocedure) <> '6531d85c2fb2d540a43b7b836cddc0a3' then
    raise exception 'Autoprueba S-2 fallida: handle_new_user no quedó con la versión del 45. Se deshace todo.';
  end if;
  foreach v_f in array array['public.current_rol()', 'public.current_dep()', 'public.current_dep_name()',
                             'public.org_oficial(text)', 'public.escalar_requerimiento(uuid, text)',
                             'public.verificar_cadena_auditoria()'] loop
    if has_function_privilege('anon', v_f, 'execute') then
      raise exception 'Autoprueba fallida: anon todavía ejecuta %. Se deshace todo.', v_f;
    end if;
    if not has_function_privilege('authenticated', v_f, 'execute') then
      raise exception 'Autoprueba fallida: authenticated ya no ejecuta % (la necesita). Se deshace todo.', v_f;
    end if;
  end loop;
  if exists (select 1 from pg_proc p
              where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
                and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'Autoprueba fallida: queda alguna función security definer de public ejecutable por anon. Se deshace todo.';
  end if;
  if not has_function_privilege('anon', 'public.hoy_colombia()', 'execute') then
    raise exception 'Autoprueba fallida: anon ya no ejecuta hoy_colombia (la usa scripts/mantener-activo.mjs). Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.handle_new_user()'::regprocedure) = '6531d85c2fb2d540a43b7b836cddc0a3'                 as huella_handle_new_user,
  exists (select 1 from pg_proc where oid = 'public.handle_new_user()'::regprocedure
            and prosecdef and proconfig = array['search_path=public'])                               as handle_new_user_security_definer,
  exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created'
            and tgenabled <> 'D' and tgfoid = 'public.handle_new_user()'::regprocedure)              as disparador_alta_activo,
  not exists (select 1 from pg_proc p
               where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.prosecdef
                 and has_function_privilege('anon', p.oid, 'execute'))                              as anon_sin_security_definer,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.archivo_doc_guard()'::regprocedure, 'public.audit_trigger()'::regprocedure,
                               'public.directorio_validar()'::regprocedure, 'public.firmar_decision()'::regprocedure,
                               'public.handle_new_user()'::regprocedure, 'public.current_rol()'::regprocedure,
                               'public.current_dep()'::regprocedure, 'public.current_dep_name()'::regprocedure,
                               'public.org_oficial(text)'::regprocedure, 'public.escalar_requerimiento(uuid, text)'::regprocedure,
                               'public.verificar_cadena_auditoria()'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                                 as public_sin_execute,
  has_function_privilege('authenticated', 'public.current_rol()', 'execute')
  and has_function_privilege('authenticated', 'public.current_dep()', 'execute')
  and has_function_privilege('authenticated', 'public.current_dep_name()', 'execute')
  and has_function_privilege('authenticated', 'public.org_oficial(text)', 'execute')
  and has_function_privilege('authenticated', 'public.escalar_requerimiento(uuid, text)', 'execute')
  and has_function_privilege('authenticated', 'public.verificar_cadena_auditoria()', 'execute')       as authenticated_conserva_las_6,
  not has_function_privilege('authenticated', 'public.archivo_doc_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.audit_trigger()', 'execute')
  and not has_function_privilege('authenticated', 'public.directorio_validar()', 'execute')
  and not has_function_privilege('authenticated', 'public.firmar_decision()', 'execute')
  and not has_function_privilege('authenticated', 'public.handle_new_user()', 'execute')              as disparadores_sin_execute,
  has_function_privilege('anon', 'public.hoy_colombia()', 'execute')                                 as anon_sigue_con_hoy_colombia;

-- >>>>>>>>>>>>>>>>>>>> 46_soportes_por_dependencia.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 46 · Los PDF del depósito «soportes» solo los lee quien puede ver el registro al que pertenecen (hallazgo S-1, alta,
-- docs/datic/SEGURIDAD.md §4.3; confirmado en PGlite el 7-dic-2026).
--
--   Antes: la política soportes_read (01_schema.sql:393-394; ningún script posterior la cambió) solo pedía tener un rol:
--          `bucket_id = 'soportes' and public.current_rol() is not null`. Cualquier cuenta activa podía leer, listar y
--          pedir URL firmadas de TODOS los PDF del depósito: respuestas de requerimientos (`<vigencia>/<radicado>_<hora>.pdf`,
--          frontend/src/dominio/requerimientos.ts:208-215; src/js/04-capa-de-datos.js:398) y soportes de avances de
--          planes (`pm/<plan>/<acción>_<hora>.pdf`, frontend/src/datos/supabase/index.ts:662;
--          src/js/19-planes-de-mejoramiento.js:840), de cualquier dependencia.
--   Ahora (misma política, mismo nombre, con `alter policy`): con un rol activo, se lee un objeto de «soportes» si
--     (a) la persona es Super administrador (public.current_rol() = 'admin': ya exige el código de verificación, script 27);
--         solo él ve además los archivos sin registro (huérfanos: subidos cuando el cierre o el avance falló después);
--     (b) o el objeto es el soporte (soporte_path) de un requerimiento que la persona puede ver;
--     (c) o el objeto es el soporte (soporte_path) de un avance de plan que la persona puede ver;
--     (d) o la persona subió ese objeto (columna owner de storage.objects = auth.uid()).
--   (b) y (c) son subconsultas que se ejecutan CON los permisos de quien lee, así que heredan la RLS vigente de
--   requerimientos (req_read, 01_schema.sql:354-357) y de pm_avances (pm_av_read, 13_planes_mejoramiento.sql:218-221):
--   Alcalde y Control Interno ven todos los registros y por eso todos los soportes registrados; secretario y enlace, los de
--   su dependencia. Si mañana cambia la RLS de esas tablas, la de los PDF la sigue sola.
--   (d) cubre el momento entre subir el PDF y registrar el cierre o el avance (la app sube primero y registra después:
--   frontend/src/datos/supabase/index.ts:1040-1050 y :660-678) y deja a cada quien ver lo que él mismo subió.
--
-- Lo que NO cambia: subir (soportes_ins, 01_schema.sql:395-396; soportes_ins_pm sigue cerrada por el 39:115-117), que no
-- hay políticas de reemplazar ni borrar en «soportes», los demás depósitos, la RLS de las tablas, las funciones
-- cerrar_requerimiento y pm_reportar_avance, ni los datos. La función `respaldo` y la copia externa usan la clave de servicio
-- (service_role salta la RLS): no las afecta. Las descargas de la 3.0 y la 2.6.2 (URL firmada de 300 s,
-- frontend/src/datos/supabase/index.ts:1064; src/js/04-capa-de-datos.js:624) solo se ofrecen sobre registros que la
-- persona ya ve, así que siguen funcionando; el inventario de archivos de la copia lo descarga el Super administrador.
-- Índices NUEVOS (parciales, solo filas con PDF) en requerimientos.soporte_path y pm_avances.soporte_path, para que la
-- comprobación (b)/(c) no recorra las tablas por cada objeto al listar.
--
-- Protección: antes de cambiar algo revisa que soportes_read exista, sea de lectura (SELECT), permisiva y para
-- authenticated, y que su condición sea la del 01 o la de este script (texto de pg_policies sin «public.» ni espacios).
-- Revisa además que existan requerimientos.soporte_path, pm_avances.soporte_path y storage.objects.owner (uuid). Si algo
-- no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final, una autoprueba (que se deshace)
-- lee el depósito como una sesión «authenticated» para comprobar que la condición nueva se puede evaluar con sus permisos.
-- Requiere: scripts 01 y 13 (tablas y políticas que usa) y 27 (current_rol del admin con código); no depende de 39 a 45.
-- Se puede ejecutar más de una vez. No cambia datos. No borra objetos de la base (el conector rechaza esa orden).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Lectura previa: supabase/consultas/lectura_previa_46.sql. Reversa: supabase/consultas/deshacer_46.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_qual text;
  v_cmd  text;
  v_roles text;
  v_perm text;
  -- Condición de soportes_read en pg_policies sin «public.» ni espacios: la del 01 y la de este script
  v_conocidas constant text[] := array[
    $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL))$q$,
    $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$];
begin
  select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g'), cmd, roles::text, permissive
    into v_qual, v_cmd, v_roles, v_perm
    from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read';
  if not found then
    raise exception 'No existe la política soportes_read en storage.objects (script 01). No se cambió nada.';
  end if;
  if v_cmd <> 'SELECT' or v_roles <> '{authenticated}' or v_perm <> 'PERMISSIVE' then
    raise exception 'La política soportes_read no es de lectura, permisiva y para authenticated (es %, %, %). No se cambió nada.',
      v_cmd, v_roles, v_perm;
  end if;
  if not (v_qual = any (v_conocidas)) then
    raise exception 'La condición de soportes_read no es la del script 01 ni la de este script: «%». No se cambió nada.', v_qual;
  end if;
  if (select count(*) from information_schema.columns
       where (table_schema, table_name, column_name) in (('public', 'requerimientos', 'soporte_path'),
                                                         ('public', 'pm_avances', 'soporte_path'))) <> 2 then
    raise exception 'Faltan las columnas soporte_path de requerimientos o pm_avances (scripts 01 y 13). No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
end $$;

-- 2. S-1 · la lectura de «soportes» sigue al registro --------------------------------------------------------------
alter policy soportes_read on storage.objects
  using (
    bucket_id = 'soportes'
    and public.current_rol() is not null
    and (
      public.current_rol() = 'admin'
      or exists (select 1 from public.requerimientos r where r.soporte_path = objects.name)
      or exists (select 1 from public.pm_avances v where v.soporte_path = objects.name)
      or owner = auth.uid()
    )
  );

-- 3. Índices parciales para la comprobación (nuevos; no cambian datos) ---------------------------------------------
create index if not exists idx_req_soporte_path on public.requerimientos (soporte_path) where soporte_path is not null;
create index if not exists idx_pm_av_soporte_path on public.pm_avances (soporte_path) where soporte_path is not null;

-- 4. Autoprueba dentro de la transacción (se deshace sola; si falla, se deshace todo) ------------------------------
-- Lee el depósito como «authenticated» con una cuenta inventada sin perfil (sin rol): la condición se evalúa con los
-- permisos de esa sesión (si authenticated no pudiera leer requerimientos o pm_avances, aquí daría error) y no debe ver
-- ningún objeto. No crea ni toca datos. (Si authenticated no tuviera permiso de lectura sobre storage.objects, nadie
-- leería el depósito por la API y no hay nada que probar: lo avisa y sigue.)
do $$
declare
  v_n int;
begin
  if not has_table_privilege('authenticated', 'storage.objects', 'select') then
    raise notice 'authenticated no tiene permiso de lectura sobre storage.objects: autoprueba omitida.';
    return;
  end if;
  begin
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000f046', true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from storage.objects where bucket_id = 'soportes';
    if v_n <> 0 then
      raise exception 'Autoprueba fallida: una cuenta sin rol ve % objetos de soportes. Se deshace todo.', v_n;
    end if;
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g') from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read')
    = $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$
                                                                                            as lectura_por_registro,
  (select cmd = 'SELECT' and roles::text = '{authenticated}' and permissive = 'PERMISSIVE' from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read') as politica_de_lectura,
  -- Ninguna OTRA política de lectura de storage.objects deja ver «soportes» (todas se limitan a su propio depósito)
  not exists (select 1 from pg_policies
               where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
                 and policyname <> 'soportes_read'
                 and (qual is null or qual like '%''soportes''%'
                      or regexp_replace(qual, '\s+', '', 'g') !~ '^\(\(bucket_id=''[a-z_]+''::text\)AND'))
                                                                                            as sin_otra_lectura_de_soportes,
  to_regclass('public.idx_req_soporte_path') is not null
  and to_regclass('public.idx_pm_av_soporte_path') is not null                               as indices_soporte_path,
  (select with_check from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_ins') like '%soportes%' as subida_sin_cambios;

-- >>>>>>>>>>>>>>>>>>>> 47_soporte_path_propio.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 47 · El PDF del soporte que se registra al cerrar un requerimiento o al reportar un avance tiene que ser uno que la
-- misma cuenta acaba de subir para ese registro (riesgo residual del script 46, gravedad media,
-- docs/backend/VALIDACION_SCRIPT_46.md §5; reproducido en PGlite por el validador del 46).
--
--   Antes: cerrar_requerimiento (versión del 39, 39_alinear_permisos_planes.sql:181-219) solo exigía que la ruta empezara
--          por la vigencia del requerimiento (39:202) y pm_reportar_avance (versión del 40, 40_suscribir_y_autovalidacion.sql:
--          325-375) que empezara por pm/<plan>/ y SOLO cuando no se daba radicado ORFEO (40:364-367): con radicado, cualquier
--          ruta. Ninguna comprobaba que el archivo existiera ni quién lo subió. Como la política soportes_read del 46 deja leer
--          el PDF de todo registro que la persona ve, un usuario de la dependencia A que conociera la ruta exacta de un PDF de
--          la dependencia B podía «colgarlo» de un registro suyo (cerrar su requerimiento o reportar su avance con esa ruta)
--          y desde ese momento leerlo; además su registro quedaba con un soporte equivocado.
--   Ahora, en las dos funciones, si se da una ruta (p_path no nulo ni vacío), además de lo de antes se exige:
--     (a) que exista en storage.objects, depósito 'soportes', con owner = auth.uid() (la cuenta que registra es la que lo
--         subió; el 46 ya se apoya en esa misma columna para su cláusula (d), 46:16. Que Storage llene owner al subir
--         con la sesión del usuario: POR VERIFICAR en control-entes-prueba antes de producción; la lectura previa (4)
--         cuenta los objetos sin owner);
--     (b) que ningún requerimiento ni ningún avance tenga ya esa ruta como soporte_path (un PDF es soporte de un solo
--         registro);
--     (c) el formato con el que la app arma la ruta al subir:
--           requerimiento: <vigencia>/<radicado limpio>_<milisegundos>.pdf, donde el radicado limpio solo trae letras sin
--             tilde, dígitos, punto, guion y guion bajo (3.0: frontend/src/dominio/requerimientos.ts:208-215, que llama
--             frontend/src/datos/supabase/index.ts:1040; 2.6.2: src/js/04-capa-de-datos.js:393-398) → patrón
--             ^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$;
--           avance: pm/<plan>/<acción>_<milisegundos>.pdf (3.0: frontend/src/datos/supabase/index.ts:662; 2.6.2:
--             src/js/19-planes-de-mejoramiento.js:840) → patrón ^pm/<plan de la acción>/<acción>_[0-9]+[.]pdf$.
--     Si algo de esto falla, el mismo mensaje para todos los casos («El PDF del soporte no es válido…»): así la función
--     no sirve para averiguar si existe un archivo ajeno.
--   Sin ruta (p_path nulo) todo sigue igual: el cierre sigue pidiendo el PDF con el mensaje de siempre (39:202-204) y el
--   avance con radicado ORFEO y sin PDF sigue entrando (40:364-367). Una ruta vacía ('') en un avance con radicado tampoco
--   cambia (se trata como sin PDF, igual que hoy).
--   Super administrador: cerrar_requerimiento le deja cerrar requerimientos de cualquier dependencia (39:190 y 39:196), y la app
--   sube el PDF y llama a la función en la MISMA sesión (3.0: frontend/src/datos/supabase/index.ts:1038-1056; 2.6.2:
--   src/js/04-capa-de-datos.js:391-415): el PDF queda con owner = su propia cuenta, así que (a) se cumple. No hay en el
--   código ninguna pantalla en la que una cuenta suba el PDF y otra registre el cierre o el avance (las únicas subidas a
--   «soportes» son esas dos y las de avances: index.ts:663 y 1042; 04-capa-de-datos.js:400; 19-planes-de-mejoramiento.js:842).
--   pm_reportar_avance ya no admite al Super administrador (40:339-341). Cada intento sube un archivo nuevo con la hora en
--   milisegundos (index.ts:662 y 1040), así que reintentar tras un error no reutiliza una ruta.
--   Otras funciones que escriben soporte_path: ninguna con una ruta que dé el usuario. pm_importar no escribe soporte_path
--   (39:360-363) y pm_restaurar copia filas de la bitácora de auditoría (20_norma_cgsc_y_memoria.sql:334-373; solo Super administrador o Control Interno); el
--   disparador req_cierre_guard (39:503-518) impide cambiar soporte_path de un requerimiento por la API, y authenticated
--   solo tiene SELECT sobre pm_avances (13_planes_mejoramiento.sql:226).
--
-- Lo que NO cambia: los permisos de ejecución (se reaplican los vigentes: 39:487-488 y 40:378-379), la firma de las
-- funciones (la 3.0, la 2.6.2 y el backend las llaman igual), las demás revisiones y sus mensajes y su orden (lo nuevo va
-- al final, justo antes de escribir), las políticas y los datos existentes (la regla se aplica hacia adelante; la lectura
-- previa cuenta cuántas rutas ya guardadas no cumplirían el formato, solo como información).
-- Las dos funciones son security definer y su dueño lee storage.objects sin pasar por la RLS (en producción postgres tiene
-- bypassrls según lo leyó el coordinador el 7-dic-2026; la lectura previa lo vuelve a mostrar en dueno_bypassrls).
--
-- Protección: antes de cambiar algo revisa que cada función sea una versión conocida (huella md5 del código SIN los CR ni
-- los espacios o tabuladores al final de cada línea, como el 41, el 44 y el 45): cerrar_requerimiento del 39 o la de este
-- script; pm_reportar_avance del 40 o la de este script. Revisa también que sigan siendo security definer con
-- search_path=public y que existan storage.objects.owner (uuid) y las columnas soporte_path. Si algo no coincide, se
-- detiene sin cambiar nada (todo va en una sola transacción).
-- Por qué no hay autoprueba con cuentas: probar el cierre exige una cuenta con rol, es decir, insertar en auth.users de
-- producción (aunque se deshaga), lo mismo que evitó el 45. No se hace; la prueba completa (el ataque del validador, el
-- camino de la app, ruta ajena, inexistente, ya usada, nula) está en tests/soporte-path-propio-47.test.mjs (PGlite). Aquí
-- la huella confirma que el código instalado es exactamente el probado.
-- Reversa: si alguna vez se deshace el 40 o el 39, antes se deshace este (deshacer_47.sql): sus guardas no reconocen la
-- versión del 47.
-- Requiere: scripts 01 a 40 (39 y 40 dejan las versiones que se reemplazan); se recomienda después del 46 (sus índices
-- parciales en soporte_path hacen rápida la comprobación (b)); no depende de 41 a 46 ni del 24.
-- Se puede ejecutar más de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_47.sql. Reversa: supabase/consultas/deshacer_47.sql.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente: 39 y 40; versión de este script), huella md5 sin CR ni espacios al final de línea
    'cerrar_requerimiento', jsonb_build_array('72cdc857b380ebc130aae2d32b59bf2f', '496adffa7773249c59097e68ce106af3'),
    'pm_reportar_avance',   jsonb_build_array('e2deb0b76519667ad09f21eee788cc24', '1666d07794bfff07dc12c07e10e7c567'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿faltan los scripts 39 y 40?). No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where (table_schema, table_name, column_name) in (('public', 'requerimientos', 'soporte_path'),
                                                         ('public', 'pm_avances', 'soporte_path'))) <> 2 then
    raise exception 'Faltan las columnas soporte_path de requerimientos o pm_avances (scripts 01 y 13). No se cambió nada.';
  end if;
end $$;

-- 2. cerrar_requerimiento: copia de la del 39 (39:181-219); el único cambio es la revisión nueva del PDF, al final de
--    las revisiones y justo antes de escribir.
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if coalesce(v_rol, '') not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol is distinct from 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > public.hoy_colombia() then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;
  if p_path is null or p_path not like v_req.vigencia::text || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Adjunta el soporte en PDF';
  end if;
  -- 47 · el PDF tiene que ser uno que esta misma cuenta subió (formato de la app) y que ningún otro registro usa
  if p_path !~ ('^' || v_req.vigencia::text || '/[A-Za-z0-9._-]*_[0-9]+[.]pdf$')
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'soportes' and o.name = p_path and o.owner = auth.uid())
     or exists (select 1 from public.requerimientos x where x.soporte_path = p_path)
     or exists (select 1 from public.pm_avances x where x.soporte_path = p_path) then
    raise exception 'El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación';
  end if;

  begin
    perform set_config('req.interno', '1', true);
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
    perform set_config('req.interno', '', true);
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;
-- Permisos de ejecución vigentes (39:487-488), sin dar ninguno más
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;

-- 3. pm_reportar_avance: copia de la del 40 (40:325-375); el único cambio es la revisión nueva del PDF (también cuando
--    viene junto con el radicado ORFEO), al final de las revisiones y justo antes de escribir.
create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if coalesce(v_rol, '') not in ('secretario','enlace') then
    raise exception 'Los avances los reporta la dependencia responsable; Control Interno los valida';
  end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_validar then
    raise exception 'Un avance lo valida otra persona: envíelo y Control Interno lo revisa';
  end if;
  if (select estado from public.pm_planes where id = v_a.plan_id) = 'formulacion' then
    raise exception 'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución';
  end if;
  if coalesce((select formulacion_estado from public.pm_hallazgos where id = v_a.hallazgo_id), 'validado') <> 'validado' then
    raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;
  -- Soporte obligatorio (H10): el radicado ORFEO (10 a 20 dígitos) o el PDF subido a pm/<plan>/ con su huella SHA-256
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos';
  end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO';
  end if;
  -- 47 · si se adjunta un PDF (con o sin radicado), tiene que ser uno que esta misma cuenta subió para esta acción
  --      (formato de la app) y que ningún otro registro usa
  if coalesce(p_path, '') <> ''
     and (p_path !~ ('^pm/' || v_a.plan_id::text || '/' || v_a.id::text || '_[0-9]+[.]pdf$')
          or not exists (select 1 from storage.objects o
                          where o.bucket_id = 'soportes' and o.name = p_path and o.owner = auth.uid())
          or exists (select 1 from public.requerimientos x where x.soporte_path = p_path)
          or exists (select 1 from public.pm_avances x where x.soporte_path = p_path)) then
    raise exception 'El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;
  return v_id;
end $$;
-- Permisos de ejecución vigentes (40:378-379), sin dar ninguno más
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento', 'pm_reportar_avance')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)
    = '496adffa7773249c59097e68ce106af3'                                                       as huella_cerrar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '1666d07794bfff07dc12c07e10e7c567'                                                       as huella_reportar,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                   where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure
                     and a.grantee = 0 and a.privilege_type = 'EXECUTE')                       as permisos_cerrar,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                   where p.oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure
                     and a.grantee = 0 and a.privilege_type = 'EXECUTE')                       as permisos_reportar,
  exists (select 1 from information_schema.columns
           where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid')
                                                                                            as storage_tiene_owner;

-- >>>>>>>>>>>>>>>>>>>> 48_activar_solo_por_funcion.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 48 · Una cuenta inactiva solo se ACTIVA por la función gestion-cuentas (o por el dueño de la base), nunca escribiendo
-- directo en profiles con una sesión de usuario (observación O1 de docs/backend/VALIDACION_PR_113.md §3).
--
--   Antes: la política profiles_upd (01_schema.sql:350-351) deja al Super administrador cambiar CUALQUIER columna de
--          public.profiles, y authenticated tiene UPDATE sobre la tabla (01_schema.sql:379). Con eso, un Super
--          administrador podía poner activo = true por la API (PostgREST) sin pasar por la función gestion-cuentas, y así
--          se saltaba el aseguramiento de L-53: antes de activar una cuenta que no nació por invitación, la función le
--          pone una contraseña aleatoria, le quita los factores de dos pasos y la desbloquea
--          (supabase/functions/gestion-cuentas/index.ts:100-122 «asegurar», llamada en :140, :184, :212 y :309; la regla
--          de quién es «de confianza» en reglas.js). La 2.6.2 lo hacía así (src/js/04-capa-de-datos.js:579-580), pero está
--          retirada (src/index.html:5-23 redirige a /v3/). La 3.0 ya no lo hace: «Otras cuentas» guarda rol y dependencia
--          con la cuenta aún inactiva y activa con la acción 'activar' de la función (frontend/src/dominio/cuentas.ts:
--          101-124). Quedaba abierto el camino directo por la API.
--   Ahora: un disparador nuevo, trg_profiles_activar_guard (BEFORE INSERT OR UPDATE en public.profiles, función
--          public.profiles_activar_guard), rechaza el PASO A ACTIVO (un UPDATE de activo false → true, o un INSERT con
--          activo = true) salvo que quien hace el cambio sea:
--            · service_role: el rol con el que PostgREST atiende la llave de servicio, que es la que usa gestion-cuentas
--              para escribir profiles (index.ts:57-59 crea el cliente con SUPABASE_SERVICE_ROLE_KEY; escribe activo en
--              :152-153, :215, :241 y :312);
--            · postgres o supabase_admin: el dueño de la base (SQL Editor, tareas del servidor);
--            · un superusuario (instalación propia, p. ej. la base de prueba del backend, .github/workflows/backend.yml:67).
--          Se identifica con current_user. Como la función del disparador NO es security definer, current_user es el rol
--          con el que corre la orden: con PostgREST, el rol del token (authenticated para una sesión de usuario,
--          service_role con la llave de servicio); en el SQL Editor, postgres. Es el mismo criterio con el que el backend
--          trabaja (`set local role authenticated`, tests/rol-aplicacion.test.mjs:140). (Los scripts 39, 40 y 44 usan
--          «auth.uid() is null» para dejar pasar las sesiones sin usuario; aquí no basta: lo que se busca es negar a
--          authenticated aunque traiga usuario, y dejar pasar a service_role, que tampoco trae usuario.)
--          Una función security definer cuyo dueño sea postgres que escribiera activo también pasaría (corre como su
--          dueño). Hoy ninguna lo hace: ningún script de supabase/ hace «update public.profiles» y el único «insert into
--          public.profiles» es handle_new_user, que crea la cuenta INACTIVA (45_cuentas_nuevas_inactivas.sql:118-124). La
--          lectura previa (7) las lista por si apareciera una.
--   Sigue igual (con sesión de Super administrador, por la API): desactivar (true → false; «Otras cuentas» de la 3.0,
--          frontend/src/datos/supabase/index.ts:1009-1012, observación O3), cambiar rol, dependencia, nombre o correo, y
--          guardar una cuenta YA activa con activo = true (no es un paso a activo). Toda la función gestion-cuentas
--          (service_role). handle_new_user (crea inactivo). El backend solo LEE profiles
--          (backend/src/control_entes/core/perfiles_bd.py:27, modules/identidad/infraestructura/repositorio_bd.py:22,
--          modules/actividad/infraestructura/repositorio_bd.py:38). Las políticas, los permisos de la tabla y los datos no
--          cambian. Restaurar una copia (scripts/restaurar-respaldo.mjs) corre con session_replication_role = replica, que
--          no dispara este disparador.
--   Qué ve el usuario si lo intenta: el error «Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas…»
--          (código 42501, sin permiso). La 3.0 muestra el mensaje tal cual (frontend/src/datos/supabase/index.ts:96-106).
--
-- La función del disparador no la llama nadie a mano: se le quita EXECUTE a PUBLIC, anon y authenticated y lo conserva
-- service_role (igual que las funciones de disparador del 45, 45_cuentas_nuevas_inactivas.sql:131-134). Un disparador se
-- ejecuta sin revisar EXECUTE de quien hace el cambio (lo prueba tests/cuentas-nuevas-45.test.mjs y la prueba del 48).
--
-- Protección: antes de cambiar algo revisa que exista public.profiles con la columna activo boolean; que, si la función
-- profiles_activar_guard ya existe, sea la de este script (huella md5 del código SIN los CR ni los espacios o tabuladores
-- al final de cada línea, como el 41, el 44 y el 45); y que, si el disparador trg_profiles_activar_guard ya existe, use esa
-- función y esté definido BEFORE INSERT OR UPDATE por fila. Si algo no coincide, se detiene sin cambiar nada (una sola
-- transacción). Al final se prueba la función dentro de la misma transacción, sobre una tabla temporal que se deshace
-- (sin tocar profiles ni datos reales): el dueño activa; authenticated no activa (UPDATE ni INSERT), sí desactiva y sí
-- cambia otra columna. Si alguna prueba falla, se deshace todo.
-- Requiere: scripts 01 a 45 (el 45 deja handle_new_user creando inactivo; 46 y 47 no son requisito). Se puede ejecutar más
-- de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_48.sql. Reversa: supabase/consultas/deshacer_48.sql (desactiva el
-- disparador; no lo borra).
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- versión de este script, huella md5 sin CR ni espacios al final de línea
  v_huella constant text := '11637ffcf7aa5e165626beb03545aa98';
begin
  if to_regclass('public.profiles') is null then
    raise exception 'No existe la tabla public.profiles. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'activo'
                    and data_type = 'boolean') then
    raise exception 'La tabla public.profiles no tiene la columna activo de tipo boolean. No se cambió nada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'profiles_activar_guard') > 1 then
    raise exception 'Hay más de una función public.profiles_activar_guard. No se cambió nada.';
  end if;
  if to_regprocedure('public.profiles_activar_guard()') is not null
     and not exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.profiles_activar_guard()')
                        and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = v_huella) then
    raise exception 'Ya existe public.profiles_activar_guard y no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
                and (t.tgfoid <> coalesce(to_regprocedure('public.profiles_activar_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más: 8 DELETE, 32 TRUNCATE)
                     or t.tgtype <> (1 + 2 + 4 + 16))) then
    raise exception 'Ya existe un disparador trg_profiles_activar_guard en profiles que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Función del disparador (NO es security definer: current_user es el rol de quien hace el cambio) -----------------
create or replace function public.profiles_activar_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Solo interesa el PASO A ACTIVO: crear una cuenta ya activa o pasar una inactiva a activa.
  if new.activo is not true or (tg_op = 'UPDATE' and old.activo is true) then
    return new;
  end if;
  -- Pasan: gestion-cuentas (llave de servicio = rol service_role), el dueño de la base (SQL Editor) y un superusuario.
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce((select r.rolsuper from pg_catalog.pg_roles r where r.rolname = current_user), false) then
    return new;
  end if;
  raise exception using
    errcode = '42501',
    message = 'Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas',
    hint = 'La activación pasa por la función gestion-cuentas, que asegura la cuenta antes de activarla (script 48).';
end $$;
revoke execute on function public.profiles_activar_guard() from public, anon, authenticated;
grant execute on function public.profiles_activar_guard() to service_role;

-- 3. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_profiles_activar_guard'
                   and tgrelid = 'public.profiles'::regclass) then
    create trigger trg_profiles_activar_guard before insert or update on public.profiles
      for each row execute function public.profiles_activar_guard();
  end if;
end $$;
alter table public.profiles enable trigger trg_profiles_activar_guard;

-- 4. Autopruebas dentro de la transacción, sobre una tabla temporal con el mismo disparador (no se toca profiles). Todo
--    va en un bloque que termina siempre con un error propio: PostgreSQL deshace la tabla, los permisos y el cambio de rol.
--    La parte con authenticated se hace solo si quien ejecuta puede tomar ese rol (en Supabase, postgres: por verificar en
--    la lectura previa (8)); si no puede, se avisa con un NOTICE y queda la prueba de PGlite.
do $$
declare
  v_msg  text;
  v_rol  boolean := pg_has_role(current_user, 'authenticated', 'member')
                    and has_database_privilege('authenticated', current_database(), 'TEMPORARY');
  v_esperado constant text := 'Una cuenta inactiva solo se activa con «Activar» en Gestión de cuentas';
begin
  begin
    create temporary table ce48_autoprueba (id int primary key, rol text, activo boolean not null default false);
    create trigger trg_ce48_autoprueba before insert or update on ce48_autoprueba
      for each row execute function public.profiles_activar_guard();
    insert into ce48_autoprueba values (1, 'enlace', false), (2, 'enlace', true);
    -- (a) el dueño de la base sí activa
    update ce48_autoprueba set activo = true where id = 1;
    if not (select activo from ce48_autoprueba where id = 1) then
      raise exception 'Autoprueba 48 (el dueño activa) fallida. Se deshace todo.';
    end if;
    update ce48_autoprueba set activo = false where id = 1;
    if v_rol then
      grant select, insert, update on ce48_autoprueba to authenticated;
      execute 'set local role authenticated';
      -- (b) authenticated no activa por UPDATE
      begin
        update ce48_autoprueba set activo = true where id = 1;
        v_msg := 'NO SE RECHAZÓ';
      exception when others then v_msg := sqlerrm; end;
      if v_msg is distinct from v_esperado then
        raise exception 'Autoprueba 48 (activar por UPDATE) fallida: dio «%». Se deshace todo.', v_msg;
      end if;
      -- (c) authenticated no crea una fila ya activa
      begin
        insert into ce48_autoprueba values (3, 'enlace', true);
        v_msg := 'NO SE RECHAZÓ';
      exception when others then v_msg := sqlerrm; end;
      if v_msg is distinct from v_esperado then
        raise exception 'Autoprueba 48 (crear activa) fallida: dio «%». Se deshace todo.', v_msg;
      end if;
      -- (d) authenticated sí desactiva, sí cambia el rol y sí guarda una fila ya activa con activo = true
      update ce48_autoprueba set rol = 'secretario', activo = true where id = 2;
      update ce48_autoprueba set activo = false where id = 2;
      update ce48_autoprueba set rol = 'secretario' where id = 1;
      execute 'reset role';
      if (select string_agg(id || ':' || rol || ':' || activo, ',' order by id) from ce48_autoprueba)
         is distinct from '1:secretario:false,2:secretario:false' then
        raise exception 'Autoprueba 48 (desactivar y cambiar el rol) fallida. Se deshace todo.';
      end if;
    else
      raise notice 'Autoprueba 48: % no puede tomar el rol authenticated en esta base; la parte con sesión de usuario la cubre tests/activar-solo-por-funcion-48.test.mjs.', current_user;
    end if;
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.profiles_activar_guard()'::regprocedure) = '11637ffcf7aa5e165626beb03545aa98'                  as huella_profiles_activar_guard,
  exists (select 1 from pg_proc where oid = 'public.profiles_activar_guard()'::regprocedure and not prosecdef) as guarda_no_es_security_definer,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.profiles'::regclass and t.tgname = 'trg_profiles_activar_guard'
             and t.tgfoid = 'public.profiles_activar_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A'))                            as disparador_activo,
  not has_function_privilege('anon', 'public.profiles_activar_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.profiles_activar_guard()', 'execute')        as guarda_sin_execute_de_usuarios,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'profiles'
            and policyname = 'profiles_upd')                                                        as profiles_upd_sigue,
  exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created'
            and tgenabled <> 'D')                                                                   as alta_de_cuentas_sigue;

-- >>>>>>>>>>>>>>>>>>>> 49_politicas_rls_rapidas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 49 · Políticas RLS rápidas: cada política evalúa current_rol(), current_dep(), current_dep_name() y auth.uid() UNA
-- vez por consulta, y no una vez por fila. Quién ve y quién hace qué NO cambia.
--
--   Por qué: la prueba de carga de B-44 (docs/backend/PRUEBA_CARGA_B44.md §8.3 y docs/backend/VALIDACION_B44.md §4, rama
--          feat/backend-b44-prueba-carga) midió con `explain analyze`, sobre 36 510 filas de histórico (volumen ×10), que
--          la política hist_read (03_historico.sql:44) llama a current_rol() y current_dep_name() POR CADA FILA: 73 022
--          llamadas para un secretario; leer el histórico tardó 2169 ms y la consulta de organismos 3565 ms. Con la misma
--          política escrita con (select …) las funciones se llaman de 1 a 4 veces y bajan a 18 y 19 ms. Con carga, las
--          consultas pasaban del límite de 8 s por sentencia y el backend respondía 5xx. La 3.0 lee las mismas tablas
--          directo de Supabase con las mismas políticas, así que también se beneficia.
--   Antes: 72 de las 73 políticas de los esquemas public y storage escriben las llamadas «a pelo», p. ej.
--          `current_rol() = any (array['admin', …])`. PostgreSQL no sabe que el resultado es el mismo en toda la consulta
--          y llama la función (security definer, que lee profiles) en cada fila que revisa.
--   Ahora: 71 de esas 72 expresiones, con cada llamada envuelta en una subconsulta: `(select public.current_rol())`,
--          `(select public.current_dep())`, `(select public.current_dep_name())` y `(select auth.uid())`. PostgreSQL la
--          calcula una sola vez por consulta (InitPlan) y reutiliza el valor. Es el patrón que recomienda la guía de
--          rendimiento de RLS de Supabase. Se usa `alter policy … using (…) with check (…)`: cambia solo la expresión;
--          la política no se borra ni se vuelve a crear, y conserva su nombre, su orden (SELECT, INSERT, UPDATE, DELETE
--          o ALL), sus roles (authenticated) y su tipo (permisiva).
--   Por qué no cambia quién ve qué: las cuatro funciones no reciben argumentos y son STABLE (01_schema.sql:76-84,
--          03_historico.sql:35-39, 27_admin_exige_codigo.sql:28-42; auth.uid() de Supabase), es decir, PostgreSQL
--          garantiza que dentro de una misma consulta devuelven siempre lo mismo. Evaluarlas una vez o en cada fila da el
--          mismo valor; la protección (paso 1) se detiene si alguna dejara de ser STABLE. El resto de cada expresión
--          (columnas, listas de roles, subconsultas EXISTS) queda letra por letra igual: el texto nuevo se obtuvo del texto
--          vigente de cada política reemplazando solo esas cuatro llamadas, y tests/politicas-rls-rapidas-49.test.mjs lo
--          comprueba, además de probar con PostgreSQL real (PGlite) que cada rol ve y escribe exactamente las mismas filas.
--   Sin cambio: soportes_ins_pm (storage.objects, `with check (false)`): no llama ninguna función. Y pm_acc_read
--          (pm_acciones, SELECT) se deja A PROPÓSITO como está: PostgreSQL solo revisa la recursión de políticas cuando la
--          política tiene subconsultas, y escribir en pm_acciones recorre pm_acc_ins/upd/del → EXISTS pm_hallazgos →
--          pm_hall_read → EXISTS pm_acciones → pm_acc_read; con (select …) en pm_acc_read, todo UPDATE, DELETE o INSERT en
--          pm_acciones fallaría con «infinite recursion detected in policy for relation "pm_acciones"» (lo detectó la
--          prueba; ver docs/backend/SCRIPT_49.md §2). pm_acciones tiene pocas filas (una por acción de un plan), así que su
--          lectura fila por fila no pesa. Tablas, columnas, funciones, disparadores, permisos y datos tampoco cambian.
--
-- Protección: antes de cambiar nada revisa que las cuatro funciones existan y sean STABLE, y que cada una de las 71
-- políticas exista con el mismo orden, roles (authenticated) y tipo (permisiva), y con el texto de antes del 49 o el del
-- 49 (huella md5 del texto de pg_policies sin espacios ni saltos de línea y sin el prefijo «public.»). Si alguna no
-- coincide, se detiene sin cambiar nada (una sola transacción). Solo cambia las que están «antes del 49»; las que ya tienen
-- el patrón las deja (se puede ejecutar más de una vez). La política pm_avisos_leer se omite si no existe la tabla
-- pm_avisos (script 24, que producción no tiene a propósito; ver CLAUDE.md).
-- Bloqueo: `alter policy` toma un bloqueo exclusivo breve de cada tabla hasta el final de la transacción (milisegundos);
-- conviene ejecutarlo en un momento de poco uso.
-- Requiere: scripts 01 a 48 (las 71 políticas en su versión vigente; la última definición de cada una va anotada al lado
-- en la lista). Se puede ejecutar más de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por
-- control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_49.sql. Reversa: supabase/consultas/deshacer_49.sql (vuelve a dejar
-- las expresiones de antes, también con alter policy). Explicación: docs/backend/SCRIPT_49.md.
-- =====================================================================

-- Las expresiones nombran tablas sin esquema (p. ej. `from pm_hallazgos h`, como las guarda PostgreSQL): se resuelven en
-- public, igual que cuando se crearon.
set local search_path = public, pg_catalog;

-- 1. Protección y cambio ------------------------------------------------------------------------------------------
do $$
declare
  r          record;
  v_hq       text;
  v_hw       text;
  v_fn       text;
  v_orden    text;
  v_ordenes  text[] := '{}';
  v_omitidas text[] := '{}';
  v_ya       int := 0;
begin
  -- (a) las cuatro funciones existen y son STABLE (o IMMUTABLE): es lo que hace equivalente calcularlas una vez
  foreach v_fn in array array['public.current_rol()', 'public.current_dep()', 'public.current_dep_name()', 'auth.uid()'] loop
    if to_regprocedure(v_fn) is null then
      raise exception 'No existe la función %. No se cambió nada.', v_fn;
    end if;
    if (select p.provolatile from pg_proc p where p.oid = to_regprocedure(v_fn)) not in ('s', 'i') then
      raise exception 'La función % no es STABLE: calcularla una vez por consulta podría cambiar el resultado. No se cambió nada.', v_fn;
    end if;
  end loop;

  -- (b) cada política, en el estado de antes del 49 o en el del 49
  --     columnas: esquema, tabla, política, orden; huellas de antes (using, with check) y del 49 (using, with check);
  --     textos nuevos (using, with check). Huella de una expresión ausente = md5('') = d41d8cd9….
  for r in
    select * from (values
    ('public', 'accesos', 'acc_ins', 'INSERT',                          -- 05_actividad_informes.sql:28
     'd41d8cd98f00b204e9800998ecf8427e', '7052742a9df243198d9a089f269811a2', 'd41d8cd98f00b204e9800998ecf8427e', '90d0bf00c5b837beca51db14c2959de8',
     null,
     $e$((user_id = (select auth.uid())) AND ((select public.current_rol()) IS NOT NULL))$e$),
    ('public', 'accesos', 'acc_read', 'SELECT',                         -- 05_actividad_informes.sql:29
     '438a63dd3ca5dad54082fd9f93307027', 'd41d8cd98f00b204e9800998ecf8427e', '8faed779712feee7e2508ada37116006', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (user_id = (select auth.uid())))$e$,
     null),
    ('public', 'alertas_log', 'alertas_read', 'SELECT',                 -- 01_schema.sql:366
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_leer', 'SELECT',      -- 20_norma_cgsc_y_memoria.sql:193
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_leer_dep', 'SELECT',  -- 29_planes_importa_dependencia.sql:124
     '8c5d5a2c61bb7539001e8cc51caf8f07', 'd41d8cd98f00b204e9800998ecf8427e', '49928777915a8ea6edc5e0dcd38f87fa', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (subido_por = (select auth.uid())))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_papelera', 'UPDATE',  -- 20_norma_cgsc_y_memoria.sql:199
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'archivo_documentos', 'archivo_doc_purgar', 'DELETE',    -- 20_norma_cgsc_y_memoria.sql:204
     '673e10ba3d6ded84753ed47ecdf5ea51', 'd41d8cd98f00b204e9800998ecf8427e', 'c5b055a798244908d5fd0553ae9c0d78', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((COALESCE((select public.current_rol()), ''::text) = 'admin'::text) AND (eliminado_at IS NOT NULL))$e$,
     null),
    ('public', 'archivo_documentos', 'archivo_doc_subir', 'INSERT',     -- 20_norma_cgsc_y_memoria.sql:196
     'd41d8cd98f00b204e9800998ecf8427e', '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740',
     null,
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'archivo_documentos', 'archivo_doc_subir_dep', 'INSERT', -- 29_planes_importa_dependencia.sql:119
     'd41d8cd98f00b204e9800998ecf8427e', '5dbf0afe837384d550faa11188963045', 'd41d8cd98f00b204e9800998ecf8427e', '864e10de780fe5a0402beebdb70c0132',
     null,
     $e$((COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (subido_por = (select auth.uid())) AND (plan_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM pm_planes p
  WHERE (p.id = archivo_documentos.plan_id))))$e$),
    ('public', 'audit_log', 'audit_read', 'SELECT',                     -- 01_schema.sql:368
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'config', 'config_read', 'SELECT',                       -- 01_schema.sql:338
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) IS NOT NULL)$e$,
     null),
    ('public', 'config', 'config_write', 'UPDATE',                      -- 01_schema.sql:339
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'cruce_revision', 'cruce_read', 'SELECT',                -- 08_cruces_temas.sql:60
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) IS NOT NULL)$e$,
     null),
    ('public', 'cruce_revision', 'cruce_write', 'ALL',                  -- 08_cruces_temas.sql:61
     '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('public', 'cuentas_eventos', 'cuentas_eventos_read', 'SELECT',     -- 10_cuentas.sql:16
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'dependencias', 'deps_ins', 'INSERT',                    -- 01_schema.sql:344
     'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601',
     null,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'dependencias', 'deps_read', 'SELECT',                   -- 01_schema.sql:343
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) IS NOT NULL)$e$,
     null),
    ('public', 'dependencias', 'deps_upd', 'UPDATE',                    -- 01_schema.sql:345
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'directorio', 'dir_ins', 'INSERT',                       -- 04_directorio_notificaciones.sql:39
     'd41d8cd98f00b204e9800998ecf8427e', '9cea72a90c45babf138e6db10aaff08b', 'd41d8cd98f00b204e9800998ecf8427e', '63436a1b54cdffbb732367855556f7af',
     null,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$),
    ('public', 'directorio', 'dir_read', 'SELECT',                      -- 04_directorio_notificaciones.sql:36
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = (select public.current_dep_name()))))$e$,
     null),
    ('public', 'directorio', 'dir_upd', 'UPDATE',                       -- 04_directorio_notificaciones.sql:40
     '9cea72a90c45babf138e6db10aaff08b', '9cea72a90c45babf138e6db10aaff08b', '63436a1b54cdffbb732367855556f7af', '63436a1b54cdffbb732367855556f7af',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text]))$e$),
    ('public', 'entes', 'entes_ins', 'INSERT',                          -- 01_schema.sql:341
     'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601',
     null,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'entes', 'entes_read', 'SELECT',                         -- 01_schema.sql:340
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) IS NOT NULL)$e$,
     null),
    ('public', 'entes', 'entes_upd', 'UPDATE',                          -- 01_schema.sql:342
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'eventos_sistema', 'eventos_leer', 'SELECT',             -- 17_respaldos_y_monitoreo.sql:40
     '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     null),
    ('public', 'eventos_sistema', 'eventos_revisar', 'UPDATE',          -- 17_respaldos_y_monitoreo.sql:43
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'historico_cargas', 'hcargas_read', 'SELECT',            -- 16_carga_excel.sql:26
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'historico_requerimientos', 'hist_read', 'SELECT',       -- 03_historico.sql:44
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = (select public.current_dep_name()))))$e$,
     null),
    ('public', 'informes', 'inf_ins', 'INSERT',                         -- 05_actividad_informes.sql:30
     'd41d8cd98f00b204e9800998ecf8427e', '79070fea6d7b3cbdc2d76bcd8c3000b5', 'd41d8cd98f00b204e9800998ecf8427e', '7d92a94c3371a8d40cfbc6120b42c996',
     null,
     $e$((generado_por = (select auth.uid())) AND ((select public.current_rol()) IS NOT NULL))$e$),
    ('public', 'informes', 'inf_read', 'SELECT',                        -- 05_actividad_informes.sql:31
     '4c60d155d915fee463e6a852af6f4b79', 'd41d8cd98f00b204e9800998ecf8427e', '51772ace6c48d600b0183e026c1ea099', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (generado_por = (select auth.uid())))$e$,
     null),
    ('public', 'notificaciones', 'notif_ins', 'INSERT',                 -- 04_directorio_notificaciones.sql:46
     'd41d8cd98f00b204e9800998ecf8427e', '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37',
     null,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('public', 'notificaciones', 'notif_read', 'SELECT',                -- 04_directorio_notificaciones.sql:43
     '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (organismo = (select public.current_dep_name()))))$e$,
     null),
    ('public', 'pm_acciones', 'pm_acc_del', 'DELETE',                   -- 39_alinear_permisos_planes.sql:96
     'a9226d7526e7b644e8a11d269d676189', 'd41d8cd98f00b204e9800998ecf8427e', '1a6574ffa570c3faef866c4920d496a3', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = 'admin'::text) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep())) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$,
     null),
    ('public', 'pm_acciones', 'pm_acc_ins', 'INSERT',                   -- 28_planes_quien_hace_que.sql:244
     'd41d8cd98f00b204e9800998ecf8427e', '1aafa9e0a9cd9e7a1309225c18fe1e37', 'd41d8cd98f00b204e9800998ecf8427e', '65485d3840f643468481ad27533fcd95',
     null,
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep())) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.dependencia_id = (select public.current_dep())) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$),
    ('public', 'pm_acciones', 'pm_acc_upd', 'UPDATE',                   -- 28_planes_quien_hace_que.sql:250
     '8b81fcdc7b8a90617c277d33afb084b6', 'f344b07e1bc462a7d5f3f6fc73262f59', '1681b8f14cd32c0ef5e151cb1d06534c', '5f90a2918dff1d2cbb6bacc65bcd02ba',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep())) AND (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.id = pm_acciones.hallazgo_id) AND (h.formulacion_estado = ANY (ARRAY['borrador'::text, 'devuelto'::text])))))))$e$,
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep()))))$e$),
    ('public', 'pm_avances', 'pm_av_read', 'SELECT',                    -- 13_planes_mejoramiento.sql:218
     'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep()))))$e$,
     null),
    ('public', 'pm_avisos', 'pm_avisos_leer', 'SELECT',                 -- 24_avisos_planes.sql:36
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_del', 'DELETE',                 -- 39_alinear_permisos_planes.sql:112
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_ins', 'INSERT',                 -- 39_alinear_permisos_planes.sql:110
     'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f',
     null,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_hallazgos', 'pm_hall_read', 'SELECT',                -- 28_planes_quien_hace_que.sql:218
     '856a168af05d932288e2461ff1dce209', 'd41d8cd98f00b204e9800998ecf8427e', 'f041fd18fa557213d138c33a0fbe660a', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND ((dependencia_id = (select public.current_dep())) OR (EXISTS ( SELECT 1
   FROM pm_acciones a
  WHERE ((a.hallazgo_id = pm_hallazgos.id) AND (a.dependencia_id = (select public.current_dep()))))))))$e$,
     null),
    ('public', 'pm_hallazgos', 'pm_hall_upd', 'UPDATE',                 -- 28_planes_quien_hace_que.sql:230
     'f344b07e1bc462a7d5f3f6fc73262f59', 'f344b07e1bc462a7d5f3f6fc73262f59', '5f90a2918dff1d2cbb6bacc65bcd02ba', '5f90a2918dff1d2cbb6bacc65bcd02ba',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep()))))$e$,
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep()))))$e$),
    ('public', 'pm_informes_avance', 'pm_inf_read', 'SELECT',           -- 20_norma_cgsc_y_memoria.sql:240
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_informes_avance', 'pm_inf_write', 'ALL',             -- 20_norma_cgsc_y_memoria.sql:243
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_planes', 'pm_planes_del', 'DELETE',                  -- 28_planes_quien_hace_que.sql:214
     '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_planes', 'pm_planes_ins', 'INSERT',                  -- 39_alinear_permisos_planes.sql:105
     'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f',
     null,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_planes', 'pm_planes_read', 'SELECT',                 -- 28_planes_quien_hace_que.sql:196
     '9ec7d16adfdcd682ddce307752c668db', 'd41d8cd98f00b204e9800998ecf8427e', '282a49e293feb9cc0cbc316876bd64de', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND ((created_by = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM pm_hallazgos h
  WHERE ((h.plan_id = pm_planes.id) AND (h.dependencia_id = (select public.current_dep()))))) OR (EXISTS ( SELECT 1
   FROM pm_acciones a
  WHERE ((a.plan_id = pm_planes.id) AND (a.dependencia_id = (select public.current_dep()))))))))$e$,
     null),
    ('public', 'pm_planes', 'pm_planes_upd', 'UPDATE',                  -- 39_alinear_permisos_planes.sql:107
     '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_prorrogas', 'pm_pror_read', 'SELECT',                -- 20_norma_cgsc_y_memoria.sql:103
     'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_prorrogas', 'pm_pror_write', 'ALL',                  -- 20_norma_cgsc_y_memoria.sql:106
     '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'pm_restauraciones', 'pm_rest_read', 'SELECT',           -- 20_norma_cgsc_y_memoria.sql:264
     '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_traslados', 'pm_tras_read', 'SELECT',                -- 18_planes_pdf_y_traslados.sql:32
     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     null),
    ('public', 'pm_traslados', 'pm_tras_write', 'ALL',                  -- 18_planes_pdf_y_traslados.sql:35
     '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'control_interno'::text]))$e$),
    ('public', 'profiles', 'profiles_read', 'SELECT',                   -- 05_actividad_informes.sql:35
     '716f4563ed70bf91ceb4670296c958aa', 'd41d8cd98f00b204e9800998ecf8427e', 'f44f3f282dca775f7df34c5112376b65', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((id = (select auth.uid())) OR ((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])))$e$,
     null),
    ('public', 'profiles', 'profiles_upd', 'UPDATE',                    -- 01_schema.sql:350
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'requerimientos', 'req_ins', 'INSERT',                   -- 01_schema.sql:358
     'd41d8cd98f00b204e9800998ecf8427e', '5ea83706af32c5f64193be55799a7d9f', 'd41d8cd98f00b204e9800998ecf8427e', '753d4121696d7dc2919605b929f2e225',
     null,
     $e$(((select public.current_rol()) = 'admin'::text) OR (((select public.current_rol()) = 'enlace'::text) AND (dependencia_id = (select public.current_dep()))))$e$),
    ('public', 'requerimientos', 'req_read', 'SELECT',                  -- 01_schema.sql:354
     'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$(((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])) OR (((select public.current_rol()) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (dependencia_id = (select public.current_dep()))))$e$,
     null),
    ('public', 'requerimientos', 'req_upd', 'UPDATE',                   -- 01_schema.sql:362
     '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601',
     $e$((select public.current_rol()) = 'admin'::text)$e$,
     $e$((select public.current_rol()) = 'admin'::text)$e$),
    ('public', 'tema_manual', 'tema_read', 'SELECT',                    -- 08_cruces_temas.sql:58
     'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((select public.current_rol()) IS NOT NULL)$e$,
     null),
    ('public', 'tema_manual', 'tema_write', 'ALL',                      -- 08_cruces_temas.sql:59
     '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37',
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$,
     $e$((select public.current_rol()) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text]))$e$),
    ('storage', 'objects', 'archivo_borrar', 'DELETE',                  -- 20_norma_cgsc_y_memoria.sql:169
     'adf335837f25fd455ac98c3798dddd96', 'd41d8cd98f00b204e9800998ecf8427e', 'df18649b288df497b10a8d3bff26b647', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE((select public.current_rol()), ''::text) = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'archivo_leer', 'SELECT',                    -- 20_norma_cgsc_y_memoria.sql:163
     'f17ffe9afa14950eb1d2225dabbc0d1e', 'd41d8cd98f00b204e9800998ecf8427e', '51299fe7cadc5abdc8a380d4b3140494', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'alcalde'::text, 'control_interno'::text])))$e$,
     null),
    ('storage', 'objects', 'archivo_leer_dep', 'SELECT',                -- 29_planes_importa_dependencia.sql:131
     '9976fca15210646fd6c9f01d3a87239b', 'd41d8cd98f00b204e9800998ecf8427e', 'd4515f78c07a8f1a05d77d09d9d86043', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'archivo'::text) AND (COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (EXISTS ( SELECT 1
   FROM archivo_documentos d
  WHERE ((d.path = objects.name) AND (d.subido_por = (select auth.uid()))))))$e$,
     null),
    ('storage', 'objects', 'archivo_subir', 'INSERT',                   -- 20_norma_cgsc_y_memoria.sql:166
     'd41d8cd98f00b204e9800998ecf8427e', '139d1146f6b2029130352226e0e2136d', 'd41d8cd98f00b204e9800998ecf8427e', '587d40ccfbe0532acd2d5534c9509249',
     null,
     $e$((bucket_id = 'archivo'::text) AND (COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['admin'::text, 'control_interno'::text])))$e$),
    ('storage', 'objects', 'archivo_subir_dep', 'INSERT',               -- 29_planes_importa_dependencia.sql:127
     'd41d8cd98f00b204e9800998ecf8427e', '99dd04370debbe97e6bf07181ac10309', 'd41d8cd98f00b204e9800998ecf8427e', 'd0cfb74900d503d23edb455154d8d18e',
     null,
     $e$((bucket_id = 'archivo'::text) AND (COALESCE((select public.current_rol()), ''::text) = ANY (ARRAY['secretario'::text, 'enlace'::text])) AND (EXISTS ( SELECT 1
   FROM pm_planes p
  WHERE ((p.id)::text = split_part(objects.name, '/'::text, 1)))))$e$),
    ('storage', 'objects', 'plantillas_borrar', 'DELETE',               -- 30_proyectar_respuesta.sql:35
     'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE((select public.current_rol()), ''::text) = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'plantillas_leer', 'SELECT',                 -- 30_proyectar_respuesta.sql:25
     '379767391458638e5759e82bbe0c513e', 'd41d8cd98f00b204e9800998ecf8427e', 'a8da32b0121c9dd6e245a7b46d2406ce', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'plantillas'::text) AND ((select public.current_rol()) IS NOT NULL))$e$,
     null),
    ('storage', 'objects', 'plantillas_reemplazar', 'UPDATE',           -- 30_proyectar_respuesta.sql:31
     'e8fd77f416949c4b4797ee60616dc578', 'e8fd77f416949c4b4797ee60616dc578', '8f0c0c72c7a77ea354b997fb9bd39652', '8f0c0c72c7a77ea354b997fb9bd39652',
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE((select public.current_rol()), ''::text) = 'admin'::text))$e$,
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE((select public.current_rol()), ''::text) = 'admin'::text))$e$),
    ('storage', 'objects', 'plantillas_subir', 'INSERT',                -- 30_proyectar_respuesta.sql:28
     'd41d8cd98f00b204e9800998ecf8427e', 'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652',
     null,
     $e$((bucket_id = 'plantillas'::text) AND (COALESCE((select public.current_rol()), ''::text) = 'admin'::text))$e$),
    ('storage', 'objects', 'respaldos_leer', 'SELECT',                  -- 17_respaldos_y_monitoreo.sql:22
     'd095f0e1e432f31d3c76174176bd55c9', 'd41d8cd98f00b204e9800998ecf8427e', 'cffaf53cc289b26255d17e18fef6cb12', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'respaldos'::text) AND ((select public.current_rol()) = 'admin'::text))$e$,
     null),
    ('storage', 'objects', 'soportes_ins', 'INSERT',                    -- 01_schema.sql:395
     'd41d8cd98f00b204e9800998ecf8427e', '37115bd4b7dad19337f14afaada4b0b5', 'd41d8cd98f00b204e9800998ecf8427e', '7dfb735cb14cfe240fa57c5824e8929b',
     null,
     $e$((bucket_id = 'soportes'::text) AND ((select public.current_rol()) = ANY (ARRAY['admin'::text, 'secretario'::text, 'enlace'::text])))$e$),
    ('storage', 'objects', 'soportes_read', 'SELECT',                   -- 46_soportes_por_dependencia.sql:81
     '7a9f1f306f7aaf61208912a8166558aa', 'd41d8cd98f00b204e9800998ecf8427e', '7f8a27192e93c9f05da9d477fd5bba81', 'd41d8cd98f00b204e9800998ecf8427e',
     $e$((bucket_id = 'soportes'::text) AND ((select public.current_rol()) IS NOT NULL) AND (((select public.current_rol()) = 'admin'::text) OR (EXISTS ( SELECT 1
   FROM requerimientos r
  WHERE (r.soporte_path = objects.name))) OR (EXISTS ( SELECT 1
   FROM pm_avances v
  WHERE (v.soporte_path = objects.name))) OR (owner = (select auth.uid()))))$e$,
     null)
    ) as v(esquema, tabla, politica, orden, usando_antes, verif_antes, usando_nuevo, verif_nuevo, usando, verificando)
  loop
    if to_regclass(format('%I.%I', r.esquema, r.tabla)) is null then
      if r.esquema = 'public' and r.tabla = 'pm_avisos' then
        v_omitidas := v_omitidas || r.politica;
        continue;
      end if;
      raise exception 'No existe la tabla %.%. No se cambió nada.', r.esquema, r.tabla;
    end if;
    select md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')),
           md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g'))
      into v_hq, v_hw
      from pg_policies p
     where p.schemaname = r.esquema and p.tablename = r.tabla and p.policyname = r.politica
       and p.cmd = r.orden and p.roles = array['authenticated']::name[] and p.permissive = 'PERMISSIVE';
    if not found then
      raise exception 'La política % de %.% no existe o cambió de orden, roles o tipo (se esperaba % para authenticated, permisiva). No se cambió nada.',
        r.politica, r.esquema, r.tabla, r.orden;
    end if;
    if v_hq = r.usando_nuevo and v_hw = r.verif_nuevo then
      v_ya := v_ya + 1;
    elsif v_hq = r.usando_antes and v_hw = r.verif_antes then
      v_ordenes := v_ordenes || (format('alter policy %I on %I.%I', r.politica, r.esquema, r.tabla)
                                 || coalesce(' using (' || r.usando || ')', '')
                                 || coalesce(' with check (' || r.verificando || ')', ''));
    else
      raise exception 'La política % de %.% no tiene el texto esperado (ni el de antes del 49 ni el del 49): huellas % / %. No se cambió nada.',
        r.politica, r.esquema, r.tabla, v_hq, v_hw;
    end if;
  end loop;

  -- (c) todo revisado: recién ahora se cambian las que faltan
  foreach v_orden in array v_ordenes loop
    execute v_orden;
  end loop;
  raise notice 'Script 49: % políticas cambiadas, % ya tenían el patrón, % omitidas (%).',
    coalesce(array_length(v_ordenes, 1), 0), v_ya, coalesce(array_length(v_omitidas, 1), 0), array_to_string(v_omitidas, ', ');
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las filas deben salir con ok = true. Las dos primeras son el resumen; después, una
-- fila por política. Si no existe la tabla pm_avisos, su política sale «(tabla ausente: omitida)» y cuenta como true.
-- =====================================================================
with esperado(esquema, tabla, politica, orden, usando_antes, verif_antes, usando_nuevo, verif_nuevo) as (values
    ('public', 'accesos', 'acc_ins', 'INSERT',                          'd41d8cd98f00b204e9800998ecf8427e', '7052742a9df243198d9a089f269811a2', 'd41d8cd98f00b204e9800998ecf8427e', '90d0bf00c5b837beca51db14c2959de8'),
    ('public', 'accesos', 'acc_read', 'SELECT',                         '438a63dd3ca5dad54082fd9f93307027', 'd41d8cd98f00b204e9800998ecf8427e', '8faed779712feee7e2508ada37116006', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'alertas_log', 'alertas_read', 'SELECT',                 '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_leer', 'SELECT',      'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_leer_dep', 'SELECT',  '8c5d5a2c61bb7539001e8cc51caf8f07', 'd41d8cd98f00b204e9800998ecf8427e', '49928777915a8ea6edc5e0dcd38f87fa', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_papelera', 'UPDATE',  '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'archivo_documentos', 'archivo_doc_purgar', 'DELETE',    '673e10ba3d6ded84753ed47ecdf5ea51', 'd41d8cd98f00b204e9800998ecf8427e', 'c5b055a798244908d5fd0553ae9c0d78', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'archivo_documentos', 'archivo_doc_subir', 'INSERT',     'd41d8cd98f00b204e9800998ecf8427e', '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'archivo_documentos', 'archivo_doc_subir_dep', 'INSERT', 'd41d8cd98f00b204e9800998ecf8427e', '5dbf0afe837384d550faa11188963045', 'd41d8cd98f00b204e9800998ecf8427e', '864e10de780fe5a0402beebdb70c0132'),
    ('public', 'audit_log', 'audit_read', 'SELECT',                     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'config', 'config_read', 'SELECT',                       'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'config', 'config_write', 'UPDATE',                      '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'cruce_revision', 'cruce_read', 'SELECT',                'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'cruce_revision', 'cruce_write', 'ALL',                  '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('public', 'cuentas_eventos', 'cuentas_eventos_read', 'SELECT',     '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'dependencias', 'deps_ins', 'INSERT',                    'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'dependencias', 'deps_read', 'SELECT',                   'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'dependencias', 'deps_upd', 'UPDATE',                    '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'directorio', 'dir_ins', 'INSERT',                       'd41d8cd98f00b204e9800998ecf8427e', '9cea72a90c45babf138e6db10aaff08b', 'd41d8cd98f00b204e9800998ecf8427e', '63436a1b54cdffbb732367855556f7af'),
    ('public', 'directorio', 'dir_read', 'SELECT',                      '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'directorio', 'dir_upd', 'UPDATE',                       '9cea72a90c45babf138e6db10aaff08b', '9cea72a90c45babf138e6db10aaff08b', '63436a1b54cdffbb732367855556f7af', '63436a1b54cdffbb732367855556f7af'),
    ('public', 'entes', 'entes_ins', 'INSERT',                          'd41d8cd98f00b204e9800998ecf8427e', '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'entes', 'entes_read', 'SELECT',                         'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'entes', 'entes_upd', 'UPDATE',                          '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'eventos_sistema', 'eventos_leer', 'SELECT',             '75a77403573b35d60ce8a7c6ab2b47c7', 'd41d8cd98f00b204e9800998ecf8427e', 'a194a9e9cfb1487e57cc650cfae18601', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'eventos_sistema', 'eventos_revisar', 'UPDATE',          '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'historico_cargas', 'hcargas_read', 'SELECT',            '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'historico_requerimientos', 'hist_read', 'SELECT',       '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'informes', 'inf_ins', 'INSERT',                         'd41d8cd98f00b204e9800998ecf8427e', '79070fea6d7b3cbdc2d76bcd8c3000b5', 'd41d8cd98f00b204e9800998ecf8427e', '7d92a94c3371a8d40cfbc6120b42c996'),
    ('public', 'informes', 'inf_read', 'SELECT',                        '4c60d155d915fee463e6a852af6f4b79', 'd41d8cd98f00b204e9800998ecf8427e', '51772ace6c48d600b0183e026c1ea099', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'notificaciones', 'notif_ins', 'INSERT',                 'd41d8cd98f00b204e9800998ecf8427e', '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('public', 'notificaciones', 'notif_read', 'SELECT',                '00f9b2bc5e7687d6a6d9c48cd27def69', 'd41d8cd98f00b204e9800998ecf8427e', '0efb4b994fb977e14daa71d2b7fa1af1', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_acciones', 'pm_acc_del', 'DELETE',                   'a9226d7526e7b644e8a11d269d676189', 'd41d8cd98f00b204e9800998ecf8427e', '1a6574ffa570c3faef866c4920d496a3', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_acciones', 'pm_acc_ins', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '1aafa9e0a9cd9e7a1309225c18fe1e37', 'd41d8cd98f00b204e9800998ecf8427e', '65485d3840f643468481ad27533fcd95'),
    ('public', 'pm_acciones', 'pm_acc_upd', 'UPDATE',                   '8b81fcdc7b8a90617c277d33afb084b6', 'f344b07e1bc462a7d5f3f6fc73262f59', '1681b8f14cd32c0ef5e151cb1d06534c', '5f90a2918dff1d2cbb6bacc65bcd02ba'),
    ('public', 'pm_avances', 'pm_av_read', 'SELECT',                    'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_avisos', 'pm_avisos_leer', 'SELECT',                 '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_del', 'DELETE',                 '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_ins', 'INSERT',                 'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_hallazgos', 'pm_hall_read', 'SELECT',                '856a168af05d932288e2461ff1dce209', 'd41d8cd98f00b204e9800998ecf8427e', 'f041fd18fa557213d138c33a0fbe660a', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_hallazgos', 'pm_hall_upd', 'UPDATE',                 'f344b07e1bc462a7d5f3f6fc73262f59', 'f344b07e1bc462a7d5f3f6fc73262f59', '5f90a2918dff1d2cbb6bacc65bcd02ba', '5f90a2918dff1d2cbb6bacc65bcd02ba'),
    ('public', 'pm_informes_avance', 'pm_inf_read', 'SELECT',           'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_informes_avance', 'pm_inf_write', 'ALL',             '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'pm_planes', 'pm_planes_del', 'DELETE',                  '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_planes', 'pm_planes_ins', 'INSERT',                  'd41d8cd98f00b204e9800998ecf8427e', '47b917606f4354ebff59921b87fc1210', 'd41d8cd98f00b204e9800998ecf8427e', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_planes', 'pm_planes_read', 'SELECT',                 '9ec7d16adfdcd682ddce307752c668db', 'd41d8cd98f00b204e9800998ecf8427e', '282a49e293feb9cc0cbc316876bd64de', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_planes', 'pm_planes_upd', 'UPDATE',                  '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'pm_prorrogas', 'pm_pror_read', 'SELECT',                'dcc9e68f315a128094c82674ccec3325', 'd41d8cd98f00b204e9800998ecf8427e', '3ed4653dd8ffbabd1bb6f0a2839fab3f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_prorrogas', 'pm_pror_write', 'ALL',                  '7f50090c3d09d37740afbb8101fb78cc', '7f50090c3d09d37740afbb8101fb78cc', '0509590de8f3daadf4802fe26667a740', '0509590de8f3daadf4802fe26667a740'),
    ('public', 'pm_restauraciones', 'pm_rest_read', 'SELECT',           '7f50090c3d09d37740afbb8101fb78cc', 'd41d8cd98f00b204e9800998ecf8427e', '0509590de8f3daadf4802fe26667a740', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_traslados', 'pm_tras_read', 'SELECT',                '001211eaa404ee594c9d0973c74df4b3', 'd41d8cd98f00b204e9800998ecf8427e', 'ab2c1f02d10b5166b2df1fb80837bf37', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'pm_traslados', 'pm_tras_write', 'ALL',                  '47b917606f4354ebff59921b87fc1210', '47b917606f4354ebff59921b87fc1210', '63d33fb03faad0c22727f6be7985718f', '63d33fb03faad0c22727f6be7985718f'),
    ('public', 'profiles', 'profiles_read', 'SELECT',                   '716f4563ed70bf91ceb4670296c958aa', 'd41d8cd98f00b204e9800998ecf8427e', 'f44f3f282dca775f7df34c5112376b65', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'profiles', 'profiles_upd', 'UPDATE',                    '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'requerimientos', 'req_ins', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '5ea83706af32c5f64193be55799a7d9f', 'd41d8cd98f00b204e9800998ecf8427e', '753d4121696d7dc2919605b929f2e225'),
    ('public', 'requerimientos', 'req_read', 'SELECT',                  'e607a935f3858554067f861fdd5d4aa2', 'd41d8cd98f00b204e9800998ecf8427e', '4e4902ea53c659634b6bbaa832c3ca6f', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'requerimientos', 'req_upd', 'UPDATE',                   '75a77403573b35d60ce8a7c6ab2b47c7', '75a77403573b35d60ce8a7c6ab2b47c7', 'a194a9e9cfb1487e57cc650cfae18601', 'a194a9e9cfb1487e57cc650cfae18601'),
    ('public', 'tema_manual', 'tema_read', 'SELECT',                    'f0374458f999d63af7cdd4accaaf100d', 'd41d8cd98f00b204e9800998ecf8427e', 'b3edb0e3c6cb1056d0c63a08349f2e71', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('public', 'tema_manual', 'tema_write', 'ALL',                      '001211eaa404ee594c9d0973c74df4b3', '001211eaa404ee594c9d0973c74df4b3', 'ab2c1f02d10b5166b2df1fb80837bf37', 'ab2c1f02d10b5166b2df1fb80837bf37'),
    ('storage', 'objects', 'archivo_borrar', 'DELETE',                  'adf335837f25fd455ac98c3798dddd96', 'd41d8cd98f00b204e9800998ecf8427e', 'df18649b288df497b10a8d3bff26b647', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_leer', 'SELECT',                    'f17ffe9afa14950eb1d2225dabbc0d1e', 'd41d8cd98f00b204e9800998ecf8427e', '51299fe7cadc5abdc8a380d4b3140494', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_leer_dep', 'SELECT',                '9976fca15210646fd6c9f01d3a87239b', 'd41d8cd98f00b204e9800998ecf8427e', 'd4515f78c07a8f1a05d77d09d9d86043', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'archivo_subir', 'INSERT',                   'd41d8cd98f00b204e9800998ecf8427e', '139d1146f6b2029130352226e0e2136d', 'd41d8cd98f00b204e9800998ecf8427e', '587d40ccfbe0532acd2d5534c9509249'),
    ('storage', 'objects', 'archivo_subir_dep', 'INSERT',               'd41d8cd98f00b204e9800998ecf8427e', '99dd04370debbe97e6bf07181ac10309', 'd41d8cd98f00b204e9800998ecf8427e', 'd0cfb74900d503d23edb455154d8d18e'),
    ('storage', 'objects', 'plantillas_borrar', 'DELETE',               'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'plantillas_leer', 'SELECT',                 '379767391458638e5759e82bbe0c513e', 'd41d8cd98f00b204e9800998ecf8427e', 'a8da32b0121c9dd6e245a7b46d2406ce', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'plantillas_reemplazar', 'UPDATE',           'e8fd77f416949c4b4797ee60616dc578', 'e8fd77f416949c4b4797ee60616dc578', '8f0c0c72c7a77ea354b997fb9bd39652', '8f0c0c72c7a77ea354b997fb9bd39652'),
    ('storage', 'objects', 'plantillas_subir', 'INSERT',                'd41d8cd98f00b204e9800998ecf8427e', 'e8fd77f416949c4b4797ee60616dc578', 'd41d8cd98f00b204e9800998ecf8427e', '8f0c0c72c7a77ea354b997fb9bd39652'),
    ('storage', 'objects', 'respaldos_leer', 'SELECT',                  'd095f0e1e432f31d3c76174176bd55c9', 'd41d8cd98f00b204e9800998ecf8427e', 'cffaf53cc289b26255d17e18fef6cb12', 'd41d8cd98f00b204e9800998ecf8427e'),
    ('storage', 'objects', 'soportes_ins', 'INSERT',                    'd41d8cd98f00b204e9800998ecf8427e', '37115bd4b7dad19337f14afaada4b0b5', 'd41d8cd98f00b204e9800998ecf8427e', '7dfb735cb14cfe240fa57c5824e8929b'),
    ('storage', 'objects', 'soportes_read', 'SELECT',                   '7a9f1f306f7aaf61208912a8166558aa', 'd41d8cd98f00b204e9800998ecf8427e', '7f8a27192e93c9f05da9d477fd5bba81', 'd41d8cd98f00b204e9800998ecf8427e')
), estado as (
  select e.esquema, e.tabla, e.politica,
         to_regclass(format('%I.%I', e.esquema, e.tabla)) is null and e.tabla = 'pm_avisos' as omitida,
         coalesce(p.cmd = e.orden and p.roles = array['authenticated']::name[] and p.permissive = 'PERMISSIVE'
           and md5(regexp_replace(regexp_replace(coalesce(p.qual, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.usando_nuevo
           and md5(regexp_replace(regexp_replace(coalesce(p.with_check, ''), '\s', '', 'g'), 'public\.', '', 'g')) = e.verif_nuevo,
           false) as con_patron
    from esperado e
    left join pg_policies p on p.schemaname = e.esquema and p.tablename = e.tabla and p.policyname = e.politica
), filas as (
  select 0 as n, '(resumen) las 71 políticas tienen el patrón (select …)' as politica,
         bool_and(con_patron or omitida) as ok
    from estado
  union all
  select 1, '(resumen) ninguna política de public ni storage llama las funciones fila por fila (salvo pm_acc_read)',
         not exists (select 1 from pg_policies p
                      where p.schemaname in ('public', 'storage')
                        and not (p.schemaname = 'public' and p.tablename = 'pm_acciones' and p.policyname = 'pm_acc_read')
                        and regexp_count(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''),
                                         '(current_rol|current_dep_name|current_dep|auth\.uid)\(\)')
                            <> regexp_count(coalesce(p.qual, '') || ' ' || coalesce(p.with_check, ''),
                                            'SELECT (public\.)?(current_rol|current_dep_name|current_dep|auth\.uid)\(\)'))
  union all
  select 2, esquema || '.' || tabla || ' · ' || politica || case when omitida then ' (tabla ausente: omitida)' else '' end,
         con_patron or omitida
    from estado
  union all
  -- pm_acc_read debe seguir SIN subconsultas: con una, escribir en pm_acciones daría «infinite recursion detected in policy»
  select 1, '(resumen) pm_acc_read sigue sin subconsultas (evita la recursión al escribir en pm_acciones)',
         coalesce((select position('SELECT' in upper(coalesce(p.qual, '') || coalesce(p.with_check, ''))) = 0
                     from pg_policies p
                    where p.schemaname = 'public' and p.tablename = 'pm_acciones' and p.policyname = 'pm_acc_read'), false)
)
select politica, ok from filas order by n, politica;

-- >>>>>>>>>>>>>>>>>>>> 50_integridad_planes.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 50 · Planes de mejoramiento: integridad del hallazgo y de la acción
-- (auditoría experta del módulo de planes, docs/datic/AUDITORIA_EXPERTA_PLANES.md §3 y §7 tarea 1; hallazgos A-1 en la
-- base, A-2, A-3, M-1, M-2, B-1 y B-2; reproducidos en PGlite sobre main ccf4d49 por tests/integridad-planes-50.test.mjs).
--
--   A-1 · La dependencia responsable de un hallazgo la asignan o la cambian SOLO Control Interno o el Super administrador,
--         y solo con el hallazgo en borrador o devuelto. Antes, Control Interno y el Super administrador podían cambiarla
--         también con el hallazgo enviado o validado (pm_hall_upd 28:230-234 y la guarda del 40 no lo miraban).
--   A-2 · La dependencia solo cambia las columnas de SU formulación del hallazgo: causa_metodo, causa_raiz,
--         causa_documento y causa_detalle (el análisis de causa). El número, la descripción, la causa y el efecto que
--         escribió la Contraloría, la connotación, la cuantía, el macroproceso y el plan son del informe: los corrige
--         Control Interno. Antes la dependencia podía reescribirlos en borrador o devuelto (la guarda 40:157-164 no
--         limitaba columnas). Además, NADIE (con usuario y fuera de las funciones del módulo) pasa un hallazgo a otro
--         plan: el plan suscrito no gana ni pierde hallazgos por un update. Control Interno y el Super administrador
--         siguen corrigiendo la descripción (decisión de Erika: corregir el texto no obliga a revalidar).
--   A-3 · NADIE (con usuario y fuera de las funciones del módulo) pasa una acción a otro hallazgo ni a otro plan. Antes la
--         dependencia podía mover su acción, en borrador o devuelto, a un hallazgo ya validado o a otro plan suyo
--         (pm_acc_upd 28:255-256 solo pedía su dependencia en el «with check»).
--   M-1 · La dependencia no cambia el estado de la observación de Control Interno (obs_ci_estado) ni crea una acción con
--         una observación ya escrita. Antes podía marcarla «atendida» (la guarda 40:236-240 no lo revisaba).
--   M-2 · Las fechas y firmas de Control Interno las pone la base, no el navegador: obs_ci_at = ahora cuando cambia la
--         observación o su estado (nula si se quita; si no cambian, se conserva la de antes); daci_por = el correo de la
--         sesión cuando cambia la verificación del DACI (vacío si se quita; si no cambia, se conserva); daci_fecha no
--         puede ser posterior a hoy (hoy_colombia) y, si no se indica, es hoy.
--   B-1 · Documentos del archivo que registra la dependencia (archivo_documentos): el plan debe ser uno en el que participa
--         (mismo criterio de pm_planes_read), el requerimiento (si lo indica) debe ser de su dependencia, y la ruta debe
--         empezar por «<plan_id>/» y ser un objeto del depósito «archivo» que subió la misma cuenta (patrón del 47). Antes
--         podía enlazar un requerimiento de otra dependencia y registrar la ruta de un archivo ajeno sin registro (por
--         ejemplo, uno que subió Control Interno) y desde ahí leerlo (política archivo_leer_dep 29:131-133). El plan que no
--         ve ya lo frenaba la política (su subconsulta pasa por la RLS): ahora sale un mensaje claro.
--   B-2 · pm_importar: cuando importa una dependencia, un hallazgo del archivo asignado a OTRA dependencia queda sin
--         dependencia (lo asigna después Control Interno, A-1), y el requerimiento y el plan de origen solo se enlazan si
--         ella los ve (si no, quedan vacíos). Lo que importan Control Interno y el Super administrador no cambia
--         (decisión de Erika: «Importar Excel» puede traer planes ya suscritos y avances validados).
--
-- Cómo: TRES disparadores nuevos (BEFORE, por fila) en vez de reescribir políticas o las guardas del 40, para no tocar las
-- 71 políticas del 49 ni sus huellas:
--   trg_pm_hallazgos_z50_integridad  (UPDATE en pm_hallazgos; función pm_hallazgos_integridad_guard)
--   trg_pm_acciones_z50_integridad   (INSERT o UPDATE en pm_acciones; función pm_acciones_integridad_guard)
--   trg_archivo_doc_z50_integridad   (INSERT en archivo_documentos; función archivo_doc_integridad_guard, security definer
--                                     porque lee storage.objects y los planes sin la RLS de quien registra)
-- El «z50» del nombre hace que corran DESPUÉS de las guardas del 13 y del 40 (PostgreSQL ordena los disparadores por
-- nombre): los mensajes que ya existen no cambian. Igual que las guardas del 40, dejan pasar a las funciones del módulo
-- (pm.interno) y a lo que corre sin usuario (SQL Editor, tareas del servidor). Y una sola función se reemplaza:
-- pm_importar (copia de la del 39 con el cambio de B-2).
--
-- Qué NO cambia: las políticas (RLS) y sus huellas del 49 (pm_acc_read incluida); la dependencia sigue formulando su
-- análisis de causa y sus acciones; Control Interno sigue validando, devolviendo, observando, calificando y verificando
-- el DACI; Control Interno y el Super administrador siguen asignando la dependencia en borrador o devuelto; la 3.0 manda
-- el mismo plan y hallazgo al editar una acción (frontend/src/features/planes/Formularios.tsx:524-525) y eso no cuenta como
-- cambio. No se cambian datos existentes: las reglas valen hacia adelante.
--
-- Protección: antes de cambiar algo revisa que pm_importar sea la del 39 o la de este script (huella md5 del código sin CR,
-- cruda o sin espacios al final de línea) y siga security definer con search_path=public; que las guardas del 40
-- (pm_hallazgos_rol_guard y pm_acciones_rol_guard) sean las del 40, porque este script se apoya en ellas; que, si ya
-- existen las funciones y los disparadores nuevos, sean los de este script; y que storage.objects tenga la columna owner.
-- Si algo no coincide, se detiene sin cambiar nada (una sola transacción). Al final prueba, dentro de la misma transacción
-- y deshaciéndolo todo, las reglas que valen para cualquier sesión con usuario; si alguna falla, se deshace todo.
-- Requiere: scripts 01 a 40. Va bien sobre producción (43, 49 y 51 puestos) y con o sin 52 y 53. Se puede repetir. No cambia
-- datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_50.sql. Reversa: supabase/consultas/deshacer_50.sql (desactiva los
-- disparadores y devuelve pm_importar a la versión del 39).
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- huellas md5 del código sin CR: cruda y sin espacios ni tabuladores al final de cada línea
  v_esperadas constant jsonb := jsonb_build_object(
    -- pm_importar: la del 39 (cruda, normalizada) y la de este script (normalizada)
    'pm_importar',            jsonb_build_array('674747ef175345c06f160954e727a949', '6a296d9f6f714701fa5ac54e7c28db6a',
                                                '2b48ce1412c24b79263bf48dff093d7c'),
    -- guardas del 40 (cruda, normalizada): este script no las cambia, pero se apoya en ellas
    'pm_hallazgos_rol_guard', jsonb_build_array('680257d178e2a23968a80b6e58420c7c', '4b1713f5a01eecdc9570bd061eaca1ed'),
    'pm_acciones_rol_guard',  jsonb_build_array('f82e28da6fbe0ed8ca1e31678027ef0f', '0ee0889fa8d0fe42ea7754a0ab7a38a9'));
  -- funciones nuevas de este script (si ya existen): huella normalizada
  v_nuevas constant jsonb := jsonb_build_object(
    'pm_hallazgos_integridad_guard', 'd397f40f53ed4bfecef474a8442f9644',
    'pm_acciones_integridad_guard',  'a9b876d8a8a7f013f73870b71d1e1bbe',
    'archivo_doc_integridad_guard',  '834d531702a458ea7ffee7314025ab5d');
  -- disparadores nuevos: tabla, función y tgtype (1 por fila + 2 BEFORE + 4 INSERT + 16 UPDATE)
  v_disp constant jsonb := jsonb_build_array(
    jsonb_build_array('trg_pm_hallazgos_z50_integridad', 'public.pm_hallazgos',       'pm_hallazgos_integridad_guard', 1 + 2 + 16),
    jsonb_build_array('trg_pm_acciones_z50_integridad',  'public.pm_acciones',        'pm_acciones_integridad_guard',  1 + 2 + 4 + 16),
    jsonb_build_array('trg_archivo_doc_z50_integridad',  'public.archivo_documentos', 'archivo_doc_integridad_guard',  1 + 2 + 4));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and (r.huellas ? md5(replace(p.prosrc, E'\r', ''))
                           or r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿faltan los scripts 39 y 40?). No se cambió nada.', r.nombre;
    end if;
  end loop;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'pm_importar'
                    and p.prosecdef and p.proconfig = array['search_path=public']) then
    raise exception 'La función public.pm_importar no es security definer con search_path=public. No se cambió nada.';
  end if;
  for r in select key as nombre, value #>> '{}' as huella from jsonb_each(v_nuevas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) > 1 then
      raise exception 'Hay más de una función public.%. No se cambió nada.', r.nombre;
    end if;
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre)
       and not exists (select 1 from pg_proc p
                        where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                          and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = r.huella) then
      raise exception 'Ya existe public.% y no es la de este script. No se cambió nada.', r.nombre;
    end if;
  end loop;
  for r in select e ->> 0 as disp, e ->> 1 as tabla, e ->> 2 as funcion, (e ->> 3)::int as tipo
             from jsonb_array_elements(v_disp) e loop
    if exists (select 1 from pg_trigger t
                where t.tgrelid = r.tabla::regclass and t.tgname = r.disp
                  and (t.tgfoid <> coalesce(to_regprocedure('public.' || r.funcion || '()')::oid, 0) or t.tgtype <> r.tipo)) then
      raise exception 'Ya existe el disparador % en % y no es el de este script. No se cambió nada.', r.disp, r.tabla;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner') then
    raise exception 'storage.objects no tiene la columna owner. No se cambió nada.';
  end if;
end $$;

-- 2. Funciones de los disparadores --------------------------------------------------------------------------------
-- A-1 y A-2 · hallazgos (no es security definer: current_rol y current_dep son los de quien hace el cambio)
create or replace function public.pm_hallazgos_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text := coalesce(public.current_rol(), '');
  v_dif text[];
begin
  -- Las funciones del módulo (pm.interno) y lo que corre sin usuario (SQL Editor, tareas del servidor) pasan
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  -- A-2 · nadie pasa un hallazgo a otro plan
  if new.plan_id is distinct from old.plan_id then
    raise exception 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto';
  end if;
  -- A-1 · la dependencia la asignan Control Interno o el Super administrador, en borrador o devuelto
  if new.dependencia_id is distinct from old.dependencia_id
     and (v_rol not in ('admin', 'control_interno') or old.formulacion_estado not in ('borrador', 'devuelto')) then
    raise exception 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';
  end if;
  -- A-2 · la dependencia solo cambia su análisis de causa
  if v_rol in ('secretario', 'enlace') then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and n.k not in ('causa_metodo', 'causa_raiz', 'causa_documento', 'causa_detalle', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El texto del hallazgo es el del informe de la Contraloría: lo corrige Control Interno',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
  end if;
  return new;
end $$;

-- A-3, M-1 y M-2 · acciones (no es security definer)
create or replace function public.pm_acciones_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text := coalesce(public.current_rol(), '');
  v_hoy date;
begin
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- M-1 · la dependencia no crea una acción con una observación de Control Interno ya escrita
    if v_rol in ('secretario', 'enlace')
       and (coalesce(new.obs_ci, '') <> '' or coalesce(new.obs_ci_estado, '') <> '' or new.obs_ci_at is not null) then
      raise exception 'La observación de Control Interno la registra y la cierra Control Interno';
    end if;
    return new;
  end if;
  -- A-3 · nadie pasa una acción a otro hallazgo ni a otro plan
  if new.plan_id is distinct from old.plan_id or new.hallazgo_id is distinct from old.hallazgo_id then
    raise exception 'Una acción no se pasa a otro hallazgo ni a otro plan: bórrela y formúlela de nuevo en el hallazgo correcto';
  end if;
  -- M-1 · la dependencia no cambia el estado de la observación (obs_ci y obs_ci_at ya los frena la guarda del 40)
  if v_rol in ('secretario', 'enlace') and new.obs_ci_estado is distinct from old.obs_ci_estado then
    raise exception 'La observación de Control Interno la registra y la cierra Control Interno';
  end if;
  -- M-2 · la fecha de la observación la pone la base
  if new.obs_ci is distinct from old.obs_ci or new.obs_ci_estado is distinct from old.obs_ci_estado then
    new.obs_ci_at := case when coalesce(new.obs_ci, '') = '' and coalesce(new.obs_ci_estado, '') = '' then null else now() end;
  else
    new.obs_ci_at := old.obs_ci_at;
  end if;
  -- M-2 · quién verificó las metas (DACI) y la fecha
  if new.daci_verificacion is distinct from old.daci_verificacion or new.daci_fecha is distinct from old.daci_fecha
     or new.daci_observacion is distinct from old.daci_observacion then
    if new.daci_verificacion is null then
      new.daci_fecha := null;
      new.daci_por := '';
    else
      v_hoy := public.hoy_colombia();
      new.daci_fecha := coalesce(new.daci_fecha, v_hoy);
      if new.daci_fecha > v_hoy then
        raise exception 'La fecha de la verificación del DACI no puede ser posterior a hoy';
      end if;
      new.daci_por := coalesce((select p.email from public.profiles p where p.id = auth.uid()), '');
    end if;
  else
    new.daci_por := old.daci_por;
  end if;
  return new;
end $$;

-- B-1 · documentos del archivo que registra la dependencia (security definer: lee storage.objects, los planes y los
-- requerimientos sin la RLS de quien registra; auth.uid(), current_rol y current_dep siguen siendo los de la sesión)
create or replace function public.archivo_doc_integridad_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_dep bigint;
begin
  if auth.uid() is null or coalesce(public.current_rol(), '') not in ('secretario', 'enlace') then
    return new;
  end if;
  v_dep := public.current_dep();
  -- el plan: uno en el que participa su dependencia (mismo criterio de pm_planes_read, 28:196-202)
  if new.plan_id is null or not exists (
       select 1 from public.pm_planes p
        where p.id = new.plan_id
          and (p.created_by = auth.uid()
               or exists (select 1 from public.pm_hallazgos h where h.plan_id = p.id and h.dependencia_id = v_dep)
               or exists (select 1 from public.pm_acciones a where a.plan_id = p.id and a.dependencia_id = v_dep))) then
    raise exception 'Solo puede guardar documentos de un plan en el que participa su dependencia';
  end if;
  -- el requerimiento (si lo indica): de su dependencia
  if new.requerimiento_id is not null
     and not exists (select 1 from public.requerimientos r where r.id = new.requerimiento_id and r.dependencia_id = v_dep) then
    raise exception 'El requerimiento del documento no es de su dependencia';
  end if;
  -- la ruta: dentro de la carpeta del plan y un objeto del depósito «archivo» que subió la misma cuenta
  if left(new.path, 37) is distinct from new.plan_id::text || '/'
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'archivo' and o.name = new.path and o.owner = auth.uid()) then
    raise exception 'El archivo del documento no es válido: vuelva a subirlo desde la aplicación';
  end if;
  return new;
end $$;

-- Nadie las llama a mano: los disparadores se ejecutan sin revisar EXECUTE de quien hace el cambio (como el 45 y el 48)
revoke execute on function public.pm_hallazgos_integridad_guard(), public.pm_acciones_integridad_guard(),
  public.archivo_doc_integridad_guard() from public, anon, authenticated;
grant execute on function public.pm_hallazgos_integridad_guard(), public.pm_acciones_integridad_guard(),
  public.archivo_doc_integridad_guard() to service_role;

-- 3. B-2 · pm_importar: copia de la del script 39 (39:270-371) con estos cambios y nada más, solo cuando importa una
--    dependencia (v_es_dep): el requerimiento y el plan de origen se enlazan solo si ella los ve (si no, quedan vacíos), y un
--    hallazgo asignado a otra dependencia queda sin dependencia.
create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_es_dep boolean;
  v_dup record;
  v_req uuid := nullif(p->'plan'->>'requerimiento_id', '')::uuid;
  v_origen uuid := nullif(p->'plan'->>'plan_origen_id', '')::uuid;
begin
  if auth.uid() is not null and v_rol not in ('admin','control_interno','secretario','enlace') then
    raise exception 'Su rol no puede importar planes de mejoramiento';
  end if;
  v_es_dep := auth.uid() is not null and v_rol in ('secretario','enlace');
  if v_es_dep and v_dep is null then
    raise exception 'Su cuenta no tiene dependencia asignada: pida al Super administrador que la asigne';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  -- Sin el número del informe no se puede saber si ya lo cargó otra dependencia
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) = 0 then
    raise exception 'Escriba el número del informe final de la Contraloría';
  end if;
  -- Informe ya cargado (la dependencia no puede verlo si es de otra, por eso se busca aquí)
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) > 0 then
    select p2.ejercicio,
           coalesce(case when pr.rol in ('secretario','enlace') then d2.nombre
                         when pr.rol = 'control_interno' then 'Control Interno'
                         when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta') as quien,
           to_char((p2.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY') as cuando into v_dup
      from public.pm_planes p2
      left join public.profiles pr on pr.id = p2.created_by
      left join public.dependencias d2 on d2.id = pr.dependencia_id
     where lower(trim(p2.numero_informe)) = lower(trim(pl->>'numero_informe'))
       and lower(trim(p2.contraloria)) = lower(trim(coalesce(pl->>'contraloria', '')))
     limit 1;
    if found then
      raise exception 'Este informe ya fue cargado (plan «%», por % el %). Pida a Control Interno que le asigne sus hallazgos.',
        v_dup.ejercicio, v_dup.quien, v_dup.cuando;
    end if;
  end if;
  -- B-2 (script 50) · la dependencia solo enlaza el requerimiento y el plan de origen que ve (req_read 01:354-357 y
  -- pm_planes_read 28:196-202); si no, quedan vacíos
  if v_es_dep then
    if v_req is not null and not exists (select 1 from public.requerimientos r where r.id = v_req and r.dependencia_id = v_dep) then
      v_req := null;
    end if;
    if v_origen is not null and not exists (
         select 1 from public.pm_planes po
          where po.id = v_origen
            and (po.created_by = auth.uid()
                 or exists (select 1 from public.pm_hallazgos hh where hh.plan_id = po.id and hh.dependencia_id = v_dep)
                 or exists (select 1 from public.pm_acciones aa where aa.plan_id = po.id and aa.dependencia_id = v_dep))) then
      v_origen := null;
    end if;
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica,
         resolucion, fecha_radicacion_informe, plan_origen_id)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          case when v_es_dep then 'formulacion' else coalesce(nullif(pl->>'estado', ''), 'en_ejecucion') end,
          coalesce(pl->>'observaciones', ''), v_req,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, v_origen)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            -- B-2 (script 50) · la dependencia no asigna hallazgos a otra dependencia: quedan sin dependencia
            case when v_es_dep and nullif(h->>'dependencia_id', '')::bigint is distinct from v_dep then null
                 else nullif(h->>'dependencia_id', '')::bigint end,
            coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      -- La dependencia solo trae sus propias acciones (las demás las formula cada dependencia)
      if v_es_dep and coalesce(nullif(a->>'dependencia_id', '')::bigint, v_dep) <> v_dep then
        continue;
      end if;
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, case when v_es_dep then v_dep else nullif(a->>'dependencia_id', '')::bigint end,
              coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              case when v_es_dep then '' else coalesce(a->>'obs_ci', '') end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if not v_es_dep and nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;
-- Permisos de ejecución: los vigentes (39:493-494), tal cual
revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- 4. Disparadores (se crean solo si no existen; si una reversa los desactivó, se vuelven a activar) ----------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_hallazgos_z50_integridad' and tgrelid = 'public.pm_hallazgos'::regclass) then
    create trigger trg_pm_hallazgos_z50_integridad before update on public.pm_hallazgos
      for each row execute function public.pm_hallazgos_integridad_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_acciones_z50_integridad' and tgrelid = 'public.pm_acciones'::regclass) then
    create trigger trg_pm_acciones_z50_integridad before insert or update on public.pm_acciones
      for each row execute function public.pm_acciones_integridad_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_archivo_doc_z50_integridad' and tgrelid = 'public.archivo_documentos'::regclass) then
    create trigger trg_archivo_doc_z50_integridad before insert on public.archivo_documentos
      for each row execute function public.archivo_doc_integridad_guard();
  end if;
end $$;
alter table public.pm_hallazgos enable trigger trg_pm_hallazgos_z50_integridad;
alter table public.pm_acciones enable trigger trg_pm_acciones_z50_integridad;
alter table public.archivo_documentos enable trigger trg_archivo_doc_z50_integridad;

-- 5. Autopruebas dentro de la transacción (se deshacen solas; si alguna falla, se deshace todo) -------------------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, sin perfil: las reglas que valen para cualquier rol) sobre filas
-- propias que crea el bloque, que termina siempre con un error propio: PostgreSQL deshace todo lo que hizo. Lo que depende
-- del rol (dependencia, Control Interno) lo cubre tests/integridad-planes-50.test.mjs.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f050';
  v_plan uuid; v_plan2 uuid; v_h uuid; v_h2 uuid; v_a uuid;
  v_at timestamptz;
begin
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 50', '2026-01-15', 'formulacion') returning id into v_plan;
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 50 (2)', '2026-01-15', 'formulacion') returning id into v_plan2;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 50') returning id into v_h;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '2', 'AUTOPRUEBA del script 50') returning id into v_h2;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 50', '2026-02-01', '2026-12-31') returning id into v_a;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- A-2 · un hallazgo no pasa a otro plan
    begin
      update public.pm_hallazgos set plan_id = v_plan2 where id = v_h2;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto' then
      raise exception 'Autoprueba 50 (hallazgo a otro plan) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- A-1 · una cuenta sin rol de Control Interno ni de Super administrador no asigna la dependencia
    begin
      update public.pm_hallazgos set dependencia_id = (select min(id) from public.dependencias) where id = v_h2;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto' then
      raise exception 'Autoprueba 50 (asignar dependencia) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- A-3 · una acción no pasa a otro hallazgo
    begin
      update public.pm_acciones set hallazgo_id = v_h2 where id = v_a;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una acción no se pasa a otro hallazgo ni a otro plan: bórrela y formúlela de nuevo en el hallazgo correcto' then
      raise exception 'Autoprueba 50 (acción a otro hallazgo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- M-2 · la fecha de la observación y quién verificó las metas los pone la base
    update public.pm_acciones set obs_ci = 'AUTOPRUEBA', obs_ci_estado = 'pendiente', obs_ci_at = '2020-01-01',
           daci_verificacion = 'verificada', daci_fecha = null, daci_por = 'otra.persona@autoprueba.test' where id = v_a;
    select obs_ci_at into v_at from public.pm_acciones where id = v_a;
    if v_at is distinct from now()
       or (select daci_por from public.pm_acciones where id = v_a) <> ''
       or (select daci_fecha from public.pm_acciones where id = v_a) is distinct from public.hoy_colombia() then
      raise exception 'Autoprueba 50 (fecha y firma de la base) fallida. Se deshace todo.';
    end if;
    begin
      update public.pm_acciones set daci_fecha = public.hoy_colombia() + 1 where id = v_a;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La fecha de la verificación del DACI no puede ser posterior a hoy' then
      raise exception 'Autoprueba 50 (fecha futura del DACI) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_importar(jsonb)'::regprocedure) = '2b48ce1412c24b79263bf48dff093d7c'                       as huella_importar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure) = 'd397f40f53ed4bfecef474a8442f9644'         as huella_guarda_hallazgos,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_acciones_integridad_guard()'::regprocedure) = 'a9b876d8a8a7f013f73870b71d1e1bbe'           as huella_guarda_acciones,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.archivo_doc_integridad_guard()'::regprocedure) = '834d531702a458ea7ffee7314025ab5d'            as huella_guarda_archivo,
  exists (select 1 from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure
            and prosecdef and proconfig = array['search_path=public'])                                   as importar_security_definer,
  exists (select 1 from pg_proc where oid = 'public.archivo_doc_integridad_guard()'::regprocedure
            and prosecdef and proconfig = array['search_path=""'])                                      as guarda_archivo_security_definer,
  (select count(*) from pg_trigger t
    where not t.tgisinternal and t.tgenabled in ('O', 'A')
      and ((t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
            and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 16)
        or (t.tgrelid = 'public.pm_acciones'::regclass and t.tgname = 'trg_pm_acciones_z50_integridad'
            and t.tgfoid = 'public.pm_acciones_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 4 + 16)
        or (t.tgrelid = 'public.archivo_documentos'::regclass and t.tgname = 'trg_archivo_doc_z50_integridad'
            and t.tgfoid = 'public.archivo_doc_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 4))) = 3 as disparadores_activos,
  -- corren después de las guardas del 13 y del 40 (orden por nombre)
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_acciones'::regclass and not tgisinternal and (tgtype & 2) = 2 and (tgtype & 16) = 16)
    like '%trg_pm_acciones_rol_guard,trg_pm_acciones_z50_integridad%'                                 as orden_acciones,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_hallazgos'::regclass and not tgisinternal and (tgtype & 2) = 2 and (tgtype & 16) = 16)
    like '%trg_pm_hallazgos_rol_guard,trg_pm_hallazgos_z50_integridad'                                as orden_hallazgos,
  not has_function_privilege('anon', 'public.archivo_doc_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.archivo_doc_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_hallazgos_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_acciones_integridad_guard()', 'execute')  as guardas_sin_execute_de_usuarios,
  not has_function_privilege('anon', 'public.pm_importar(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_importar(jsonb)', 'execute')                as permisos_importar,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    in ('680257d178e2a23968a80b6e58420c7c')
  or (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
       where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure) = '4b1713f5a01eecdc9570bd061eaca1ed' as guardas_del_40_intactas;

-- >>>>>>>>>>>>>>>>>>>> 51_suscripcion_dos_firmas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 51 · Planes de mejoramiento: la suscripción de un plan PM_01 (CGSC) se registra con las DOS firmas y el plan firmado
-- (decisión de Erika del 8-dic-2026; dictamen docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md, validado; plan y forma de
-- ejecutarlo en docs/backend/SCRIPT_51.md).
--
--   El flujo (Erika, 8-dic-2026): cuando Control Interno valida la formulación de todos los hallazgos, el plan VUELVE A LA
--   DEPENDENCIA. La dependencia imprime el PM_01; lo firman el secretario de la dependencia (ordenador del gasto) y el
--   Alcalde (representante legal); la firma del Alcalde la consigue la dependencia, en físico. La dependencia CARGA el PDF
--   firmado. Control Interno revisa y REGISTRA la suscripción (no aprueba ni refrenda: Ley 87 de 1993, art. 12,
--   parágrafo); el Super administrador lo puede hacer como respaldo. El Despacho del Alcalde solo consulta.
--   Planes de la CGR (F14_CGR) y «OTRO»: se suscriben en SIRECI y firma solo el representante legal: basta el firmante del 43.
--
--   Antes (43): registrar la suscripción pedía UN firmante (suscrito_nombre y suscrito_cargo, 43:121-122) para cualquier
--          formato; el PM_01 vigente de la CGSC trae dos firmas (plantilla base B43 y B46,
--          frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx; Res. 1000.30.00.24.043 de 2024, art. 4) y la app no
--          pedía la segunda ni el documento firmado.
--   Ahora, sin cambiar el 43 (su función, su disparador y su verificación siguen iguales):
--     · Firma 1, representante legal (el Alcalde o su delegado): la del 43, suscrito_nombre y suscrito_cargo, para todo plan.
--     · Firma 2, ordenador del gasto de la dependencia (el secretario): la columna que ya existe, pm_planes.ordenador_gasto
--       (13_planes_mejoramiento.sql:27), la misma que imprime el PM_01. Se exige solo en los planes PM_01_CGSC.
--     · El plan firmado: un PDF en el depósito «archivo» (el del archivo documental del plan, script 20) registrado en
--       archivo_documentos (20:172-189, tipo 'soporte', porque la lista de tipos de 20:176 no se puede ampliar sin quitar
--       su restricción) y enlazado al plan por UNA columna nueva, pm_planes.plan_firmado_doc_id (uuid, nula, llave a
--       archivo_documentos con «on delete set null»). Por qué una columna: el plan puede tener varios documentos y el
--       registro tiene que señalar EXACTAMENTE cuál es la constancia firmada, con su huella, y la auditoría de pm_planes
--       (trg_audit_pm_planes, 13:171) deja escrito cuál fue.
--   Quién hace qué:
--     · La DEPENDENCIA del plan (secretario o enlace de una dependencia que participa en él: mismo criterio de
--       pm_planes_read, 28:196-202) carga el PDF con la función NUEVA public.pm_cargar_plan_firmado(plan, ruta, huella,
--       tamaño, ordenador del gasto), igual que un soporte de avance (47): primero sube el PDF y luego llama a la función,
--       que exige que la ruta tenga el formato <plan>/plan_firmado_<milisegundos>.pdf, que el objeto exista en el depósito
--       «archivo» subido por la MISMA cuenta (owner = auth.uid(), regla (a) del 47) y que ningún documento la use ya
--       (regla (b) del 47); los cuatro casos dan el mismo mensaje, para no revelar si existe un archivo ajeno. Solo con
--       el plan en formulación y todos sus hallazgos validados por Control Interno (el plan «en firmas»). El Super
--       administrador también puede cargarlo (respaldo). Control Interno NO lo carga: lo revisa y registra.
--     · Control Interno (o el Super administrador) REGISTRA la suscripción como hoy (update de pm_planes; política
--       pm_planes_upd, 39:107-109: la dependencia y el alcalde no pueden). Un disparador NUEVO,
--       trg_pm_suscripcion_registro_firmas (función public.pm_planes_firmas_guard), exige al pasar un plan PM_01 de
--       «formulación» a «en ejecución»: el nombre del ordenador del gasto (5 a 200 caracteres) y el plan firmado vigente
--       (el documento enlazado es de ese plan, no está en la papelera y su archivo existe, subido por quien lo registró).
--       Regla H3 del 40 (nadie valida lo que él mismo envió): quien cargó el plan firmado no registra su suscripción; si
--       el Super administrador lo cargó como respaldo, la registra Control Interno (validador del PR #162, 9-dic-2026).
--       Nadie (con usuario, fuera de las funciones del módulo) cambia plan_firmado_doc_id directamente; en un plan PM_01
--       ya suscrito el ordenador del gasto se puede corregir pero no dejar vacío; y el PDF firmado de un plan suscrito no
--       se puede borrar (la llave lo dejaría vacío).
--   Orden de los mensajes: PostgreSQL ejecuta los disparadores por nombre. trg_pm_suscripcion_registro_firmas corre
--   DESPUÉS de la regla H1 (trg_pm_planes_suscribir_guard, 40) y del firmante (trg_pm_suscripcion_registro, 43): primero
--   salen los mensajes de hoy y al final lo de la segunda firma y el PDF. El nombre no empieza por «trg_pm_planes_»: la
--   verificación del 40 (orden_de_disparadores) y la del 43 (orden_del_40_intacto) siguen en true.
--   Sigue igual: la regla H1; el firmante del 43; reabrir un plan cerrado (de cerrado a en ejecución) no pide el PDF (los
--   planes suscritos antes del 51 no lo tienen); «Importar Excel» y restaurar de la papelera (pm.interno) y lo que corre sin
--   usuario (SQL Editor, tareas) no pasan por esta regla; las políticas (las 74 del 49) no se tocan.
--
-- Las dos funciones son security definer (leen storage.objects y archivo_documentos sin la RLS de quien registra, como el
-- 47 y el 50) con search_path vacío y nombres completos. La guarda no la llama nadie a mano: sin EXECUTE para PUBLIC, anon
-- ni authenticated. pm_cargar_plan_firmado: EXECUTE solo para authenticated (y service_role).
--
-- Protección: antes de cambiar algo revisa que existan pm_planes (formato, estado, ordenador_gasto), archivo_documentos
-- (path, plan_id, subido_por, eliminado_at), storage.objects.owner (uuid) y las funciones de apoyo; que el 43 esté aplicado
-- (su función y su disparador); que, si ya existe, plan_firmado_doc_id sea uuid; que, si ya existen las funciones nuevas,
-- sean las de este script (huella md5 del código SIN los CR ni los espacios al final de cada línea, como el 43); y que, si
-- el disparador ya existe, use esa función con el mismo tipo y las mismas columnas. Si algo no coincide, se detiene sin
-- cambiar nada (una sola transacción). Al final prueba las reglas dentro de la misma transacción con filas propias que se
-- deshacen; si alguna falla, se deshace todo. No inserta en auth.users ni en storage.objects (como el 47): la prueba
-- completa, con cuentas y archivos ficticios, está en tests/suscripcion-dos-firmas-51.test.mjs (PGlite).
-- Requiere: scripts 01 a 43 (20 por archivo_documentos; 28 por pm_interno y current_dep; 40 por H1; 43 por el firmante).
-- Se recomienda después del 50 (integridad de planes) si ya está; no depende de él. Se puede ejecutar más de una vez. No
-- cambia datos (la columna nueva queda nula en los planes de hoy).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Orden: 43 → (50) → 51, el mismo día; después,
-- publicar la 3.0 que carga el plan firmado y muestra las dos firmas (la 3.0 de hoy no carga el PDF: sin ella, Control
-- Interno no podría registrar un PM_01 nuevo y vería el mensaje claro de la base).
-- Lectura previa: supabase/consultas/lectura_previa_51.sql. Reversa: supabase/consultas/deshacer_51.sql (desactiva el
-- disparador y quita EXECUTE de la función de carga; no borra nada; la columna queda).
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- funciones de este script: huella md5 sin CR ni espacios al final de línea
  v_huellas constant jsonb := jsonb_build_object(
    'pm_planes_firmas_guard', 'bdb42f8902d91eae3d6222ae3ac4a3c7',
    'pm_cargar_plan_firmado', '75100d2bedd0d5f8c3023729b3e80813');
  r record;
begin
  if to_regclass('public.pm_planes') is null or to_regclass('public.archivo_documentos') is null then
    raise exception 'Faltan las tablas public.pm_planes o public.archivo_documentos (scripts 13 y 20). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'pm_planes'
         and ((column_name in ('formato', 'estado', 'ordenador_gasto') and data_type = 'text'))) <> 3 then
    raise exception 'La tabla public.pm_planes no tiene formato, estado y ordenador_gasto (text). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'archivo_documentos'
         and ((column_name = 'path' and data_type = 'text') or (column_name = 'plan_id' and data_type = 'uuid')
              or (column_name = 'subido_por' and data_type = 'uuid')
              or (column_name = 'eliminado_at' and data_type = 'timestamp with time zone'))) <> 4 then
    raise exception 'La tabla public.archivo_documentos no tiene path, plan_id, subido_por y eliminado_at con su tipo. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_interno()') is null or to_regprocedure('public.current_rol()') is null
     or to_regprocedure('public.current_dep()') is null then
    raise exception 'Faltan public.pm_interno(), public.current_rol() o public.current_dep() (scripts 14 y 28). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscripcion_guard()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass
                      and tgname = 'trg_pm_suscripcion_registro') then
    raise exception 'Falta el script 43 (pm_planes_suscripcion_guard y su disparador): ejecute antes el 43. No se cambió nada.';
  end if;
  for r in select c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'pm_planes' and c.column_name = 'plan_firmado_doc_id' loop
    if r.data_type <> 'uuid' then
      raise exception 'La columna pm_planes.plan_firmado_doc_id ya existe con el tipo % (se esperaba uuid). No se cambió nada.', r.data_type;
    end if;
  end loop;
  for r in select key as nombre, value #>> '{}' as huella from jsonb_each(v_huellas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) > 1 then
      raise exception 'Hay más de una función public.%. No se cambió nada.', r.nombre;
    end if;
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                 and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) <> r.huella) then
      raise exception 'Ya existe public.% y no es la de este script. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
                and (t.tgfoid <> coalesce(to_regprocedure('public.pm_planes_firmas_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más)
                     or t.tgtype <> (1 + 2 + 4 + 16)
                     or (select array_agg(a.attname::text order by a.attname)
                           from pg_attribute a
                          where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr::int2[]))
                        is distinct from array['estado', 'formato', 'ordenador_gasto', 'plan_firmado_doc_id'])) then
    raise exception 'Ya existe un disparador trg_pm_suscripcion_registro_firmas en pm_planes que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Columna nueva (modo compatible: nula; los planes de hoy no cambian) -------------------------------------------
alter table public.pm_planes add column if not exists plan_firmado_doc_id uuid
  references public.archivo_documentos(id) on delete set null;
comment on column public.pm_planes.plan_firmado_doc_id is
  'Documento del archivo con el plan firmado (PDF con las dos firmas del PM_01). Lo enlaza pm_cargar_plan_firmado (script 51).';
-- Toda llave foránea con su índice (regla del 34; mismo nombre que le daría el 34): purgar un documento no recorre
-- pm_planes entera.
create index if not exists idx_pm_planes_plan_firmado_doc_id on public.pm_planes (plan_firmado_doc_id);

-- 3. Guarda del registro (NO la llama nadie a mano) ---------------------------------------------------------------
create or replace function public.pm_planes_firmas_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_pm01 boolean;
begin
  -- Funciones del módulo (cargar el plan firmado, importar, restaurar de la papelera) y sesiones sin usuario: como antes
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un plan nuevo nace en formulación (regla H1 del 40): sin plan firmado
    new.plan_firmado_doc_id := null;
    return new;
  end if;
  -- El plan firmado solo lo enlaza pm_cargar_plan_firmado. Única excepción: la llave lo deja vacío porque el documento
  -- se borró de verdad (purga desde la papelera) y el plan sigue en formulación.
  if new.plan_firmado_doc_id is distinct from old.plan_firmado_doc_id then
    if new.plan_firmado_doc_id is null and old.plan_firmado_doc_id is not null
       and not exists (select 1 from public.archivo_documentos d where d.id = old.plan_firmado_doc_id) then
      if old.estado <> 'formulacion' then
        raise exception 'El plan firmado de un plan suscrito no se puede borrar';
      end if;
    else
      raise exception 'El plan firmado lo carga la dependencia desde la aplicación';
    end if;
  end if;
  v_pm01 := 'PM_01_CGSC' in (new.formato, old.formato);
  if not v_pm01 then
    return new;
  end if;
  new.ordenador_gasto := trim(coalesce(new.ordenador_gasto, ''));
  -- Registrar la suscripción de un PM_01: de formulación a en ejecución
  if new.estado = 'en_ejecucion' and old.estado = 'formulacion' then
    if length(new.ordenador_gasto) < 5 then
      raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
    end if;
    if length(new.ordenador_gasto) > 200 then
      raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
    end if;
    if new.plan_firmado_doc_id is null
       or not exists (select 1
                        from public.archivo_documentos d
                        join storage.objects o on o.bucket_id = 'archivo' and o.name = d.path and o.owner = d.subido_por
                       where d.id = new.plan_firmado_doc_id and d.plan_id = new.id and d.eliminado_at is null) then
      raise exception 'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción';
    end if;
    -- Regla H3 (40): nadie registra lo que él mismo cargó. Si el Super administrador cargó el plan firmado (respaldo),
    -- la suscripción la registra Control Interno.
    if exists (select 1 from public.archivo_documentos d
                where d.id = new.plan_firmado_doc_id and d.subido_por = auth.uid()) then
      raise exception 'Quien cargó el plan firmado no registra su suscripción: la registra Control Interno';
    end if;
  -- PM_01 ya suscrito o cerrado: el ordenador del gasto se corrige, pero no se deja vacío
  elsif new.estado <> 'formulacion' and new.ordenador_gasto is distinct from trim(coalesce(old.ordenador_gasto, '')) then
    if length(new.ordenador_gasto) < 5 then
      raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
    end if;
    if length(new.ordenador_gasto) > 200 then
      raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.pm_planes_firmas_guard() from public, anon, authenticated;
grant execute on function public.pm_planes_firmas_guard() to service_role;

-- 4. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_suscripcion_registro_firmas'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_suscripcion_registro_firmas
      before insert or update of estado, formato, ordenador_gasto, plan_firmado_doc_id
      on public.pm_planes
      for each row execute function public.pm_planes_firmas_guard();
  end if;
end $$;
alter table public.pm_planes enable trigger trg_pm_suscripcion_registro_firmas;

-- 5. La dependencia carga el plan firmado ---------------------------------------------------------------------------
-- La app sube antes el PDF al depósito «archivo» en <plan>/plan_firmado_<milisegundos>.pdf con la sesión de quien carga
-- (política archivo_subir_dep, 29:127-129) y luego llama a esta función. Devuelve el id del documento.
create or replace function public.pm_cargar_plan_firmado(p_plan uuid, p_path text, p_sha256 text, p_tamano bigint,
                                                         p_ordenador_gasto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_plan public.pm_planes;
  v_ord text := trim(coalesce(p_ordenador_gasto, ''));
  v_doc uuid;
begin
  select * into v_plan from public.pm_planes where id = p_plan for update;
  -- Quién: la dependencia que participa en el plan (criterio de pm_planes_read, 28:196-202) o el Super administrador
  if v_uid is null or v_plan.id is null
     or not (v_rol = 'admin'
             or (v_rol in ('secretario', 'enlace')
                 and (coalesce(v_plan.created_by = v_uid, false)
                      or exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan and h.dependencia_id = v_dep)
                      or exists (select 1 from public.pm_acciones a where a.plan_id = p_plan and a.dependencia_id = v_dep)))) then
    raise exception 'Solo la dependencia del plan carga el plan firmado';
  end if;
  -- Cuándo: plan en formulación con todos sus hallazgos validados por Control Interno (el plan «en firmas»)
  if v_plan.estado <> 'formulacion' then
    raise exception 'El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción';
  end if;
  if not exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan)
     or exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan and h.formulacion_estado <> 'validado') then
    raise exception 'El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos';
  end if;
  -- La segunda firma del PM_01: el ordenador del gasto de la dependencia
  if v_plan.formato = 'PM_01_CGSC' and length(v_ord) < 5 then
    raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
  end if;
  if length(v_ord) > 200 then
    raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
  end if;
  -- El PDF: formato de la ruta, subido por la misma cuenta y sin usar (reglas del 47); un solo mensaje para todo
  if p_path is null
     or p_path !~ ('^' || p_plan::text || '/plan_firmado_[0-9]+[.]pdf$')
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'archivo' and o.name = p_path and o.owner = v_uid)
     or exists (select 1 from public.archivo_documentos d where d.path = p_path) then
    raise exception 'El PDF del plan firmado no es válido: vuelva a cargarlo desde la aplicación';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_tamano is null or p_tamano <= 0 then
    raise exception 'La huella o el tamaño del PDF no son válidos: vuelva a cargarlo desde la aplicación';
  end if;
  insert into public.archivo_documentos (plan_id, tipo, nombre, path, mime, tamano, sha256, subido_por, subido_email,
                                         observaciones)
  values (p_plan, 'soporte', 'Plan de mejoramiento firmado.pdf', p_path, 'application/pdf', p_tamano, p_sha256, v_uid,
          coalesce((select u.email from auth.users u where u.id = v_uid), ''),
          'Plan firmado por el representante legal y el ordenador del gasto (script 51)')
  returning id into v_doc;
  perform set_config('pm.interno', '1', true);
  update public.pm_planes
     set plan_firmado_doc_id = v_doc,
         ordenador_gasto = case when v_ord <> '' then v_ord else ordenador_gasto end
   where id = p_plan;
  perform set_config('pm.interno', '', true);
  return v_doc;
end $$;
revoke execute on function public.pm_cargar_plan_firmado(uuid, text, text, bigint, text) from public, anon;
grant execute on function public.pm_cargar_plan_firmado(uuid, text, text, bigint, text) to authenticated, service_role;

-- 6. Autopruebas dentro de la transacción (todo se deshace: el bloque termina siempre con un error propio) ------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, sin perfil) con filas propias; no tocan datos reales ni insertan
-- en auth.users ni en storage.objects.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f051';
  v_plan uuid; v_f14 uuid; v_h uuid; v_doc uuid;
begin
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    -- Un PM_01 y un F14 en formulación, cada uno con un hallazgo validado y una acción (cumplen H1), creados sin usuario
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 51', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('F14_CGR', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 51 (F14)', '2026-01-15', 'formulacion')
    returning id into v_f14;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 51')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 51', '2026-02-01', '2026-12-31');
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_f14, '1', 'AUTOPRUEBA del script 51')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_f14, v_h, 'AUTOPRUEBA del script 51', '2026-02-01', '2026-12-31');
    -- Un documento del plan (sin archivo en el depósito: así no se puede usar como plan firmado)
    insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256)
    values (v_plan, 'soporte', 'AUTOPRUEBA del script 51', v_plan::text || '/plan_firmado_1.pdf', repeat('a', 64))
    returning id into v_doc;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) PM_01 sin ordenador del gasto (con el firmante del 43)
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)' then
      raise exception 'Autoprueba 51 (sin ordenador del gasto) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) PM_01 con ordenador del gasto y sin plan firmado
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', ordenador_gasto = 'Ordenador de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from
       'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción' then
      raise exception 'Autoprueba 51 (sin plan firmado) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) nadie enlaza el plan firmado directamente
    begin
      update public.pm_planes set plan_firmado_doc_id = v_doc where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'El plan firmado lo carga la dependencia desde la aplicación' then
      raise exception 'Autoprueba 51 (enlace directo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) enlazado como lo hace la función del módulo, pero sin archivo en el depósito: sigue faltando
    perform set_config('pm.interno', '1', true);
    update public.pm_planes set plan_firmado_doc_id = v_doc where id = v_plan;
    perform set_config('pm.interno', '', true);
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', ordenador_gasto = 'Ordenador de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from
       'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción' then
      raise exception 'Autoprueba 51 (documento sin archivo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) un F14 (CGR) se registra solo con el firmante del 43
    update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
           suscrito_cargo = 'Cargo de autoprueba' where id = v_f14;
    if (select estado from public.pm_planes where id = v_f14) <> 'en_ejecucion' then
      raise exception 'Autoprueba 51 (F14 con un firmante) fallida. Se deshace todo.';
    end if;
    -- (f) una cuenta sin rol no carga el plan firmado
    begin
      perform public.pm_cargar_plan_firmado(v_plan, v_plan::text || '/plan_firmado_2.pdf', repeat('b', 64), 10,
                                            'Ordenador de autoprueba');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Solo la dependencia del plan carga el plan firmado' then
      raise exception 'Autoprueba 51 (carga sin rol) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('pm.interno', '', true);
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'pm_planes' and column_name = 'plan_firmado_doc_id'
             and data_type = 'uuid' and is_nullable = 'YES' and column_default is null)            as columna_plan_firmado,
  exists (select 1 from pg_constraint c
           where c.conrelid = 'public.pm_planes'::regclass and c.contype = 'f'
             and c.confrelid = 'public.archivo_documentos'::regclass and c.confdeltype = 'n'
             and c.conkey = array[(select attnum from pg_attribute where attrelid = 'public.pm_planes'::regclass
                                     and attname = 'plan_firmado_doc_id')]::int2[])             as llave_al_archivo,
  exists (select 1 from pg_index i
           where i.indrelid = 'public.pm_planes'::regclass and i.indisvalid and i.indpred is null and i.indexprs is null
             and i.indkey[0] = (select attnum from pg_attribute where attrelid = 'public.pm_planes'::regclass
                                  and attname = 'plan_firmado_doc_id'))                          as indice_de_la_llave,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_planes_firmas_guard()'::regprocedure) = 'bdb42f8902d91eae3d6222ae3ac4a3c7'              as huella_guarda_firmas,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)'::regprocedure)
    = '75100d2bedd0d5f8c3023729b3e80813'                                                                           as huella_carga,
  (select bool_and(prosecdef and proconfig = array['search_path=""']) from pg_proc
    where oid in ('public.pm_planes_firmas_guard()'::regprocedure,
                  'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)'::regprocedure)) as security_definer_sin_ruta,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
             and t.tgfoid = 'public.pm_planes_firmas_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A')
             and cardinality(t.tgattr::int2[]) = 4)                                               as disparador_activo,
  not has_function_privilege('anon', 'public.pm_planes_firmas_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_planes_firmas_guard()', 'execute')
  and not has_function_privilege('anon', 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)', 'execute')
                                                                                                   as permisos_de_ejecucion,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')
  and exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_suscripcion_registro'
                and tgenabled <> 'D')                                                              as h1_y_43_siguen,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'                 as orden_del_40_intacto;

-- >>>>>>>>>>>>>>>>>>>> 52_auditoria_configuracion.sql <<<<<<<<<<<<<<<<<<<<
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

-- >>>>>>>>>>>>>>>>>>>> 53_registro_descargas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 53 · Registro de descargas de archivos (hallazgo S-3, segunda parte: «la auditoría no registra descargas»,
-- docs/datic/SEGURIDAD.md)
--
-- Qué pasaba: la 3.0 y la 2.6.2 descargan los PDF y documentos DIRECTO de Supabase Storage con la sesión de la persona:
-- URL firmadas de los soportes (frontend/src/datos/supabase/index.ts:1103; src/js/04-capa-de-datos.js:624), descarga
-- de documentos del archivo (index.ts:797 y :889) y de copias de seguridad (index.ts:963). Storage no escribe nada en
-- public.audit_log, así que no quedaba rastro de quién descargó qué.
--
-- Qué cambia (solo hacia adelante; nada se activa solo: la app debe llamar a la función, ver «Cómo se usa»):
--   · Tabla nueva public.descargas (id, deposito, ruta, usuario, creado). Cada fila entra a la pista de auditoría
--     encadenada SHA-256 por el disparador de siempre (trg_audit_descargas → public.audit_trigger(), 01 y 41).
--   · Función nueva public.registrar_descarga(p_deposito text, p_ruta text) → bigint (id de la fila).
--     Es SECURITY INVOKER con search_path fijo A PROPÓSITO: comprueba que el objeto exista en storage.objects leyendo
--     con los permisos de quien llama, así que se aplican EXACTAMENTE las mismas políticas de lectura vigentes de cada
--     depósito (soportes_read del 46 con el ajuste del 49, archivo_leer y archivo_leer_dep de 20 y 29, plantillas_leer
--     del 30, respaldos_leer del 17). Una función SECURITY DEFINER no puede tomar el rol de quien llama (PostgreSQL
--     prohíbe SET ROLE dentro de ella) y tendría que COPIAR esas condiciones, que se desactualizarían con el próximo
--     cambio de política; por eso no se usa. Si la persona no puede ver el objeto (o no existe), la función responde
--     42501 «No tiene acceso a ese archivo» y no escribe nada.
--   · La tabla solo acepta inserciones de cuentas activas (current_rol() no nulo) y SOLO de objetos que esa misma
--     sesión puede ver (política descargas_registrar, misma comprobación); usuario y fecha los pone la base (disparador
--     BEFORE descargas_sellar: usuario = auth.uid(), creado = now()), así que nadie registra a nombre de otro ni con
--     otra fecha. No hay permisos de UPDATE ni DELETE para nadie de la app. La leen completa Super administrador,
--     Alcalde y Control Interno (como audit_log, 01_schema.sql:368-369); cada cuenta activa ve solo SUS registros (lo
--     necesita el INSERT … RETURNING de la función: PostgreSQL exige que la fila devuelta pase la política de lectura).
--
-- Cómo se usa (lo conecta la 3.0, tarea aparte; este script no cambia la app):
--   antes de pedir la URL firmada o descargar, `await sb.rpc('registrar_descarga', { p_deposito: 'soportes',
--   p_ruta: path })`; si devuelve error, no descargar y mostrar el mensaje. Ver docs/datic/SEGURIDAD.md §S-3.
--   Límite conocido: el registro lo hace la app; quien use la API de Storage a mano con su sesión puede descargar sin
--   registrar (Storage no avisa a la base en cada lectura). Lo que sí queda siempre: la política decide QUÉ puede leer.
--
-- Copia de seguridad: la tabla nueva NO está en la lista de la copia (27 tablas, functions/respaldo/index.ts); cada
-- descarga queda igual en audit_log, que sí se copia. Agregarla a la copia es una tarea aparte.
-- Protección: revisa audit_trigger (una sola, security definer con search_path=public, extensions), que existan
-- storage.objects y public.current_rol(), y que, si public.descargas ya existe, tenga exactamente las columnas de este
-- script; si algo no coincide se detiene sin cambiar nada. Todo va en una sola transacción. Se puede ejecutar más de
-- una vez (create … if not exists, create or replace y políticas creadas o ajustadas con alter policy). No cambia datos.
-- Requiere: 01, 27 y 41. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_53.sql. Reversa: supabase/consultas/deshacer_53.sql.
-- =====================================================================

-- 1. Protección
do $$
declare
  v_cols text;
begin
  if (select count(*) from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger'
         and p.prosecdef and p.proconfig = array['search_path=public, extensions']) <> 1 then
    raise exception 'public.audit_trigger no existe una sola vez como security definer con search_path=public, extensions. No se cambió nada.';
  end if;
  if to_regclass('storage.objects') is null then
    raise exception 'No existe storage.objects. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null then
    raise exception 'No existe public.current_rol(). No se cambió nada.';
  end if;
  if to_regclass('public.descargas') is not null then
    select string_agg(column_name || ':' || data_type, ',' order by ordinal_position) into v_cols
      from information_schema.columns where table_schema = 'public' and table_name = 'descargas';
    if v_cols <> 'id:bigint,deposito:text,ruta:text,usuario:uuid,creado:timestamp with time zone' then
      raise exception 'public.descargas ya existe con otras columnas (%). No se cambió nada.', v_cols;
    end if;
  end if;
end $$;

-- 2. Tabla
create table if not exists public.descargas (
  id       bigint generated always as identity primary key,
  deposito text not null check (deposito in ('soportes', 'archivo', 'plantillas', 'respaldos')),
  ruta     text not null check (length(ruta) between 1 and 1024),
  usuario  uuid not null,
  creado   timestamptz not null default now()
);
create index if not exists idx_descargas_usuario_creado on public.descargas (usuario, creado desc);
create index if not exists idx_descargas_objeto on public.descargas (deposito, ruta);
alter table public.descargas enable row level security;

-- 3. Usuario y fecha los pone la base
create or replace function public.descargas_sellar()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Solo una sesión de usuario registra descargas.' using errcode = '42501';
  end if;
  new.usuario := auth.uid();
  new.creado  := now();
  return new;
end $$;

create or replace trigger trg_descargas_sellar
  before insert on public.descargas
  for each row execute function public.descargas_sellar();

create or replace trigger trg_audit_descargas
  after insert on public.descargas
  for each row execute function public.audit_trigger();

-- 4. Políticas (crear o ajustar, sin borrar)
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'descargas' and policyname = 'descargas_registrar') then
    create policy descargas_registrar on public.descargas for insert to authenticated
      with check (
        usuario = (select auth.uid())
        and (select public.current_rol()) is not null
        and exists (select 1 from storage.objects o where o.bucket_id = descargas.deposito and o.name = descargas.ruta)
      );
  else
    alter policy descargas_registrar on public.descargas to authenticated
      with check (
        usuario = (select auth.uid())
        and (select public.current_rol()) is not null
        and exists (select 1 from storage.objects o where o.bucket_id = descargas.deposito and o.name = descargas.ruta)
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'descargas' and policyname = 'descargas_leer') then
    create policy descargas_leer on public.descargas for select to authenticated
      using ((select public.current_rol()) in ('admin', 'alcalde', 'control_interno')
             or ((select public.current_rol()) is not null and usuario = (select auth.uid())));
  else
    alter policy descargas_leer on public.descargas to authenticated
      using ((select public.current_rol()) in ('admin', 'alcalde', 'control_interno')
             or ((select public.current_rol()) is not null and usuario = (select auth.uid())));
  end if;
end $$;

revoke all on public.descargas from public, anon, authenticated;
grant select on public.descargas to authenticated;
grant insert (deposito, ruta) on public.descargas to authenticated;

-- 5. Función que llama la app
create or replace function public.registrar_descarga(p_deposito text, p_ruta text)
returns bigint language plpgsql security invoker set search_path = public as $$
declare
  v_id bigint;
begin
  if auth.uid() is null or (select public.current_rol()) is null then
    raise exception 'Sesión no válida o cuenta inactiva.' using errcode = '42501';
  end if;
  if p_deposito is null or p_ruta is null
     or p_deposito not in ('soportes', 'archivo', 'plantillas', 'respaldos')
     or length(p_ruta) not between 1 and 1024 then
    raise exception 'Depósito o ruta no válidos.' using errcode = '22023';
  end if;
  -- Se lee storage.objects con los permisos de quien llama: deciden las políticas de lectura vigentes del depósito.
  if not exists (select 1 from storage.objects o where o.bucket_id = p_deposito and o.name = p_ruta) then
    raise exception 'No tiene acceso a ese archivo.' using errcode = '42501';
  end if;
  insert into public.descargas (deposito, ruta) values (p_deposito, p_ruta) returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.registrar_descarga(text, text) from public, anon;
grant execute on function public.registrar_descarga(text, text) to authenticated;
revoke execute on function public.descargas_sellar() from public, anon, authenticated;


-- 6. Verificación (todas deben salir en true)
select
  (select relrowsecurity from pg_class where oid = 'public.descargas'::regclass)                    as rls_activa,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'descargas') = 2   as dos_politicas,
  exists (select 1 from pg_trigger t where t.tgrelid = 'public.descargas'::regclass and t.tgname = 'trg_audit_descargas'
           and t.tgenabled = 'O' and t.tgfoid = 'public.audit_trigger()'::regprocedure)          as auditada,
  exists (select 1 from pg_trigger t where t.tgrelid = 'public.descargas'::regclass and t.tgname = 'trg_descargas_sellar'
           and t.tgenabled = 'O')                                                                as sella_usuario_y_fecha,
  (select not p.prosecdef and p.proconfig = array['search_path=public']
     from pg_proc p where p.oid = 'public.registrar_descarga(text,text)'::regprocedure)          as funcion_invoker_con_search_path,
  not has_function_privilege('anon', 'public.registrar_descarga(text,text)', 'execute')          as anon_sin_funcion,
  has_function_privilege('authenticated', 'public.registrar_descarga(text,text)', 'execute')     as authenticated_con_funcion,
  not has_table_privilege('authenticated', 'public.descargas', 'update')
    and not has_table_privilege('authenticated', 'public.descargas', 'delete')
    and not has_table_privilege('anon', 'public.descargas', 'select')                            as sin_cambiar_ni_borrar;

-- >>>>>>>>>>>>>>>>>>>> 54_permisos_minimos.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 54 · Permisos mínimos para la sesión anónima y para las cuentas, y search_path fijo en las funciones de disparador
-- (hallazgos QA-2 y QA-5, docs/datic/evidencias/PRUEBAS_INTEGRALES_2026-12-08.md; permisos por defecto de Supabase)
--
-- Qué pasa (leído en producción y en control-entes-prueba el 16-dic-2026):
--   · anon (la clave pública, sin sesión) conserva TODOS los permisos en config, dependencias, entes, profiles,
--     requerimientos y la vista v_cumplimiento_organismo, y sobre las secuencias. Las políticas (RLS) no le dejan ver ni
--     cambiar filas, pero el permiso sobra: la app no lee ninguna tabla sin sesión.
--   · authenticated (las cuentas con sesión) tiene TRUNCATE, REFERENCES, TRIGGER y MAINTAIN en casi todas las tablas, y
--     UPDATE en las secuencias. TRUNCATE (vaciar una tabla) NO pasa por las políticas ni deja rastro en la auditoría. La API
--     de Supabase no ofrece esa orden, así que hoy no se puede usar desde la app, pero el rol del backend (ce_app, script 37)
--     actúa como authenticated: se quita antes de conectarlo.
--   · 11 funciones de disparador no tienen search_path fijo (aviso del asesor de Supabase) y cualquiera las puede ejecutar.
--
-- Qué cambia:
--   1. anon: ningún permiso sobre tablas, vistas ni secuencias de public.
--   2. authenticated: sin TRUNCATE, REFERENCES, TRIGGER ni MAINTAIN en las tablas y vistas, y sin UPDATE en las secuencias.
--      Conserva SELECT, INSERT, UPDATE y DELETE tal como los tenga cada tabla: los gobierna la RLS.
--   3. Lo mismo para las tablas y secuencias que cree postgres en adelante (permisos por defecto).
--   4. Las 11 funciones de disparador: search_path = public y sin EXECUTE de public, anon ni authenticated (un disparador no
--      revisa EXECUTE de quien hace el cambio). service_role conserva el suyo, escrito de forma expresa.
--
-- Qué NO cambia: las políticas, el código de las funciones (sus huellas md5 quedan iguales), los datos, los permisos de
-- service_role, ni hoy_colombia() y fecha_colombia() para anon (las usa la consulta diaria, scripts/mantener-activo.mjs:19).
-- org_key, pm_interno, pm_misma_operacion y pm_resolucion_de siguen sin search_path fijo, por la decisión del script 45
-- (45:36-39): no son security definer y fijárselo impide que PostgreSQL las expanda en línea.
-- Las funciones del esquema net (pg_net) no se pueden limitar aquí: son de supabase_admin y postgres no puede revocarlas.
--
-- Protección: revisa que las 11 funciones existan, una sola de cada una, de tipo disparador y sin security definer, y que
-- authenticated tenga SELECT en requerimientos. Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Al final, dentro de la transacción, comprueba que no quedó ningún permiso sobrante (postgres solo puede quitar los que dio
-- el dueño de cada objeto: si alguno viniera de otro rol, REVOKE avisaría sin quitarlo) y que authenticated conserva
-- exactamente los SELECT, INSERT, UPDATE y DELETE que tenía; si no, se deshace todo. Se puede repetir. No cambia datos.
-- Si después se vuelve a ejecutar un script que reemplaza alguna de las 11 funciones (01, 13, 20, 28, 31, 39, 40 o 44, o las
-- reversas del 39 y del 40), esa función pierde el search_path fijo: hay que repetir el 54.
-- Requiere: 01 a 51. Lectura previa: supabase/consultas/lectura_previa_54.sql. Reversa: supabase/consultas/deshacer_54.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

do $$
declare
  v_funciones constant text[] := array['audit_block_changes', 'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard',
    'pm_calificacion_guard', 'pm_hallazgos_rol_guard', 'pm_planes_rol_guard', 'pm_planes_suscribir_guard',
    'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard'];
  v_lista text;
  v_antes text;
  v_despues text;
  v_mantener text := case when current_setting('server_version_num')::int >= 170000 then ', maintain' else '' end;
  f text;
  r record;
begin
  -- 1. Protección
  foreach f in array v_funciones loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = f) <> 1
       or not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = f
                         and prorettype = 'trigger'::regtype and not prosecdef) then
      raise exception 'La función de disparador public.% no está como se esperaba. No se cambió nada.', f;
    end if;
  end loop;
  if not has_table_privilege('authenticated', 'public.requerimientos', 'select') then
    raise exception 'authenticated no tiene SELECT en requerimientos: estado inesperado. No se cambió nada.';
  end if;

  -- Lo que authenticated puede hacer con los datos, antes
  select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) into v_antes
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');

  -- 2. Permisos sobre tablas, vistas y secuencias
  revoke all on all tables in schema public from anon;
  revoke all on all sequences in schema public from anon;
  execute 'revoke truncate, references, trigger' || v_mantener || ' on all tables in schema public from authenticated';
  revoke update on all sequences in schema public from authenticated;

  -- 3. Permisos por defecto de lo que cree postgres en adelante
  alter default privileges for role postgres in schema public revoke all on tables from anon;
  alter default privileges for role postgres in schema public revoke all on sequences from anon;
  execute 'alter default privileges for role postgres in schema public revoke truncate, references, trigger' || v_mantener
          || ' on tables from authenticated';
  alter default privileges for role postgres in schema public revoke update on sequences from authenticated;

  -- 4. Funciones de disparador
  foreach f in array v_funciones loop
    execute format('alter function public.%I() set search_path = public', f);
    execute format('revoke execute on function public.%I() from public, anon, authenticated', f);
    execute format('grant execute on function public.%I() to service_role', f);
  end loop;

  -- 5. Comprobación antes de confirmar
  select string_agg(distinct c.relname || ' (' || a.grantee::regrole || ')', ', ') into v_lista
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
     and (a.grantee = 'anon'::regrole
          or (a.grantee = 'authenticated'::regrole
              and (case when c.relkind = 'S' then a.privilege_type = 'UPDATE'
                        else a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE') end)));
  if v_lista is not null then
    raise exception 'Quedaron permisos sin quitar en: %. Se deshace todo.', v_lista;
  end if;
  select string_agg(c.relname || ':' || a.privilege_type, ',' order by c.relname, a.privilege_type) into v_despues
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') and a.grantee = 'authenticated'::regrole
     and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE');
  if v_antes is distinct from v_despues then
    raise exception 'Cambiaron los permisos de datos de authenticated. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
with rel as (
  select c.oid, c.relname, c.relkind, a.grantee, a.privilege_type
    from pg_class c, lateral aclexplode(c.relacl) a
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
), fn as (
  select p.* from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('audit_block_changes',
    'pm_acciones_guard', 'pm_acciones_rol_guard', 'pm_borrado_guard', 'pm_calificacion_guard', 'pm_hallazgos_rol_guard',
    'pm_planes_rol_guard', 'pm_planes_suscribir_guard', 'pm_prorrogas_guard', 'pm_touch', 'req_cierre_guard')
)
select
  not exists (select 1 from rel where grantee = 'anon'::regrole)                                        as anon_sin_permisos,
  not exists (select 1 from rel where grantee = 'authenticated'::regrole and relkind <> 'S'
                and privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))                      as cuentas_solo_datos,
  not exists (select 1 from rel where grantee = 'authenticated'::regrole and relkind = 'S'
                and privilege_type = 'UPDATE')                                                          as secuencias_sin_update,
  not exists (select 1 from rel where grantee = 0)                                                      as public_sin_permisos,
  (select count(*) from fn where proconfig = array['search_path=public']) = 11                         as once_con_search_path,
  not exists (select 1 from fn where has_function_privilege('anon', oid, 'execute')
                 or has_function_privilege('authenticated', oid, 'execute'))                            as once_sin_execute,
  not exists (select 1 from pg_default_acl d, lateral aclexplode(d.defaclacl) a
               where d.defaclnamespace = 'public'::regnamespace and d.defaclrole = 'postgres'::regrole
                 and d.defaclobjtype in ('r', 'S')
                 and (a.grantee = 'anon'::regrole
                      or (a.grantee = 'authenticated'::regrole and d.defaclobjtype = 'r'
                          and a.privilege_type not in ('SELECT', 'INSERT', 'UPDATE', 'DELETE'))
                      or (a.grantee = 'authenticated'::regrole and d.defaclobjtype = 'S'
                          and a.privilege_type = 'UPDATE')))                                            as por_defecto_limpios,
  has_function_privilege('anon', 'public.hoy_colombia()', 'execute')                                    as consulta_diaria_intacta;

-- >>>>>>>>>>>>>>>>>>>> 55_dependencia_validado_y_funciones.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 55 · Completar la dependencia que le falta a un hallazgo validado, y funciones nuevas sin ejecución para todos
-- (docs/backend/DEPENDENCIA_DEL_HALLAZGO.md §3; observación final de docs/backend/VALIDACION_SCRIPT_54.md)
--
-- A · Dependencia del hallazgo
--   Antes: la dependencia de un hallazgo solo se asigna o se cambia en borrador o devuelto (50:148-152). Lo que se importa en
--          un plan ya suscrito entra validado; si entró sin dependencia, nadie la puede completar.
--   Ahora: Control Interno o el Super administrador pueden COMPLETARLA en un hallazgo validado, y solo así:
--          (1) estaba vacía y queda con valor (cambiar o quitar una ya puesta sigue prohibido);
--          (2) en esa misma operación no cambia ningún otro dato del hallazgo;
--          (3) si el hallazgo tiene acciones, la dependencia es una de las que tienen acciones en él; si no tiene, cualquiera.
--   El estado de la formulación no cambia y las acciones tampoco. Un hallazgo «enviado» sigue igual: Control Interno lo
--   devuelve y la asigna. El cambio queda en la auditoría, como todos.
--   Cómo: se reemplaza pm_hallazgos_integridad_guard (la del 50); lo único distinto es esa regla. Mismo disparador.
--   Este script NO llena ningún dato: solo permite hacerlo, hallazgo por hallazgo.
--
-- C · Funciones nuevas
--   Antes: toda función que crea postgres en public nace ejecutable por cualquiera: PostgreSQL se lo da a PUBLIC y Supabase, por
--          defecto, a anon y authenticated. Cada script debía acordarse de quitarlo.
--   Ahora: nace ejecutable solo por su dueño y service_role. Un script que cree una función para la app debe darle el permiso
--          de forma expresa: grant execute on function … to authenticated. Si se olvida, falla a la vista («permission denied»)
--          en la base de prueba, en lugar de quedar abierta sin que nadie lo note.
--   Quitar PUBLIC exige hacerlo para todos los esquemas: lo que se quita solo en public no anula el permiso que PostgreSQL da
--   de fábrica (documentación de ALTER DEFAULT PRIVILEGES). Alcanza únicamente a las funciones que cree postgres.
--
-- Qué NO cambia: las funciones que ya existen conservan sus permisos (el script lo comprueba y si no, deshace todo), las
-- políticas, los demás disparadores, los datos, y los permisos por defecto de supabase_admin (postgres no los puede cambiar).
--
-- Protección: revisa que pm_hallazgos_integridad_guard sea la del 50 o la de este script (huella md5 sin CR ni espacios al
-- final de línea), que no sea security definer, que tenga search_path vacío y que su disparador esté activo. Si algo no
-- coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Después de este script, el 50 y su reversa ya no se pueden repetir: no reconocen la función y se detienen sin cambiar nada.
-- Si hiciera falta, antes se ejecuta la reversa del 55.
-- Requiere: 01 a 50. Va bien con o sin 24, 37 y 42, y con 43 a 54 puestos.
-- Lectura previa: supabase/consultas/lectura_previa_55.sql. Reversa: supabase/consultas/deshacer_55.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'pm_hallazgos_integridad_guard') <> 1 then
    raise exception 'Se esperaba una sola función public.pm_hallazgos_integridad_guard (script 50). No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_hallazgos_integridad_guard()')
                    and not p.prosecdef and p.proconfig = array['search_path=""']
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        in ('d397f40f53ed4bfecef474a8442f9644', '56818cdc2b4c4bd7d88101ba29a95d3a')) then
    raise exception 'La función public.pm_hallazgos_integridad_guard no es la del script 50 ni la de este. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
                    and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure
                    and t.tgtype = 1 + 2 + 16 and t.tgenabled in ('O', 'A')) then
    raise exception 'El disparador trg_pm_hallazgos_z50_integridad del script 50 no está activo. No se cambió nada.';
  end if;
  -- Permisos de todas las funciones de public antes de empezar (se comparan al final)
  perform set_config('ce55.permisos', (select md5(string_agg(p.oid::text || coalesce(p.proacl::text, '-'), ',' order by p.oid))
                                         from pg_proc p where p.pronamespace = 'public'::regnamespace), true);
end $$;

-- 2. A · copia de la función del 50 (50:134-166); lo único que cambia es el bloque de la dependencia (A-1 y 55) -----
create or replace function public.pm_hallazgos_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text := coalesce(public.current_rol(), '');
  v_dif text[];
begin
  -- Las funciones del módulo (pm.interno) y lo que corre sin usuario (SQL Editor, tareas del servidor) pasan
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  -- A-2 · nadie pasa un hallazgo a otro plan
  if new.plan_id is distinct from old.plan_id then
    raise exception 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto';
  end if;
  -- A-1 · la dependencia la asignan Control Interno o el Super administrador, en borrador o devuelto
  -- 55 · o la completan, si el hallazgo ya está validado y no la tiene
  if new.dependencia_id is distinct from old.dependencia_id
     and (v_rol not in ('admin', 'control_interno') or old.formulacion_estado not in ('borrador', 'devuelto')) then
    if v_rol not in ('admin', 'control_interno') or old.formulacion_estado <> 'validado' or old.dependencia_id is not null then
      raise exception 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';
    end if;
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k and n.k not in ('dependencia_id', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
    if exists (select 1 from public.pm_acciones a where a.hallazgo_id = old.id)
       and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = old.id and a.dependencia_id = new.dependencia_id) then
      raise exception 'La dependencia del hallazgo validado debe ser una de las que tienen acciones en él';
    end if;
  end if;
  -- A-2 · la dependencia solo cambia su análisis de causa
  if v_rol in ('secretario', 'enlace') then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and n.k not in ('causa_metodo', 'causa_raiz', 'causa_documento', 'causa_detalle', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El texto del hallazgo es el del informe de la Contraloría: lo corrige Control Interno',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
  end if;
  return new;
end $$;

-- 3. C · permisos por defecto de las funciones que cree postgres en adelante ------------------------------------------
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- Supabase ya lo da; se escribe para otro servidor PostgreSQL (ahí service_role lo recibía de PUBLIC)
alter default privileges for role postgres in schema public grant execute on functions to service_role;

-- 4. Comprobación antes de confirmar --------------------------------------------------------------------------------
do $$
declare
  f oid;
  v_bien boolean;
begin
  if current_setting('ce55.permisos') is distinct from
     (select md5(string_agg(p.oid::text || coalesce(p.proacl::text, '-'), ',' order by p.oid))
        from pg_proc p where p.pronamespace = 'public'::regnamespace) then
    raise exception 'Cambiaron los permisos de alguna función que ya existía. Se deshace todo.';
  end if;
  -- Una función de ensayo (se deshace sola) nace sin ejecución para nadie más que su dueño y service_role
  if current_user <> 'postgres' then
    raise notice 'La sesión no es de postgres: no se hace el ensayo de la función nueva.';
    return;
  end if;
  begin
    create function public.autoprueba_55() returns int language sql as 'select 1';
    f := 'public.autoprueba_55()'::regprocedure;
    v_bien := not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
              and has_function_privilege('service_role', f, 'execute')
              and not exists (select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where p.oid = f and a.grantee = 0);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  if v_bien is not true then
    raise exception 'Una función nueva sigue naciendo ejecutable por todos. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
with defecto as (
  -- Lo que recibe una función nueva de postgres en public: lo general (o lo de fábrica) más lo del esquema
  select a.grantee from aclexplode(coalesce((select d.defaclacl from pg_default_acl d
                                              where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
                                            acldefault('f', 'postgres'::regrole))) a
  union
  select a.grantee from pg_default_acl d, lateral aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'f'
)
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure) = '56818cdc2b4c4bd7d88101ba29a95d3a'           as huella_guarda_hallazgos,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure)                                        as guarda_como_antes,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
             and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure and t.tgenabled in ('O', 'A'))   as disparador_activo,
  not has_function_privilege('anon', 'public.pm_hallazgos_integridad_guard()', 'execute')
    and not has_function_privilege('authenticated', 'public.pm_hallazgos_integridad_guard()', 'execute')         as guarda_sin_execute_de_usuarios,
  not exists (select 1 from defecto where grantee = 0)                                                        as funcion_nueva_sin_public,
  not exists (select 1 from defecto where grantee in ('anon'::regrole, 'authenticated'::regrole))             as funcion_nueva_sin_usuarios,
  exists (select 1 from defecto where grantee = 'service_role'::regrole)                                      as funcion_nueva_con_service_role;

-- >>>>>>>>>>>>>>>>>>>> 56_copia_incluye_descargas.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 56 · La tabla «descargas» entra en la copia de seguridad (hallazgo AD-43)
--
-- Qué pasaba: el script 53 creó public.descargas (quién descargó qué archivo y cuándo), pero la función del servidor
-- «respaldo» solo copia las tablas de su lista y respaldo_lote() (script 23) solo entrega las de la suya. «descargas» no
-- estaba en ninguna: al restaurar una copia en un servidor nuevo, la tabla quedaba vacía.
--
-- Qué cambia: respaldo_lote() admite también «descargas». Nada más: la misma función, con los mismos permisos (solo
-- service_role), que solo lee. No cambia datos, tablas, políticas ni disparadores.
--
-- Orden: este script ANTES de desplegar la función «respaldo» nueva. Al revés no se daña nada: la función hace la copia sin
-- esa tabla y deja un aviso en Salud del sistema.
-- Protección: si respaldo_lote() no es la del script 23 ni la de este, se detiene sin cambiar nada. Una sola transacción.
-- Se puede ejecutar más de una vez. Requiere: 23. La tabla «descargas» (53) puede no existir: la copia sigue sin ella.
-- Lectura previa: supabase/consultas/lectura_previa_56.sql. Reversa: supabase/consultas/deshacer_56.sql.
-- =====================================================================

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)');
  if v_huella is null then
    raise exception 'No existe public.respaldo_lote: ejecute antes el script 23. No se cambió nada.';
  end if;
  if v_huella not in ('ea62405b700c8feb07f24cba51abd613', '1697653f187d02a135d87fffa23cbb9f') then
    raise exception 'public.respaldo_lote no es la del script 23 ni la del 56 (huella %). No se cambió nada.', v_huella;
  end if;
end $$;

create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  -- Solo las tablas de la copia (las mismas de supabase/functions/respaldo/index.ts; lo exige tests/respaldo.test.cjs)
  if p_tabla <> all (array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log',
      'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual',
      'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados',
      'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'descargas', 'eventos_sistema',
      'audit_log', 'pm_restauraciones']) then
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
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;


-- Verificación (solo lectura): las cuatro columnas deben dar true. La última: ninguna tabla de public queda fuera de la lista.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '1697653f187d02a135d87fffa23cbb9f'
          and prosecdef and provolatile = 's' and proconfig = array['search_path=""']
     from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure) as lote_del_56,
  has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as service_role_puede,
  not has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as usuarios_no_pueden,
  not exists (select 1 from pg_class c, pg_proc p
               where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
                 and p.oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure
                 and position('''' || c.relname || '''' in p.prosrc) = 0) as ninguna_tabla_fuera;

-- >>>>>>>>>>>>>>>>>>>> 58_candado_cargar_historico.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 58 · La carga del Excel de control toma el mismo candado que el backend (hallazgo AD-35)
--
-- Qué pasaba: el backend toma el candado de aviso de transacción (7270, 1) antes de llamar a cargar_historico y responde
-- 409 si otra copia lo tiene (backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py). Pero la 3.0
-- llama a cargar_historico directamente desde el navegador (frontend/src/datos/supabase/index.ts, cargarVigencias) y no
-- pasa por ese candado. Dos cargas a la vez (la 3.0 y el backend, o dos navegadores) podían cruzarse: cada una borra y
-- vuelve a insertar las vigencias (16:63-76) y siembra casos abiertos (16:106).
--
-- Qué cambia: cargar_historico, justo después de comprobar que quien carga es el Super administrador y antes de leer o
-- borrar nada, toma pg_try_advisory_xact_lock(7270, 1). Si otra sesión lo tiene, se detiene al instante con el mismo
-- mensaje del backend: «Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos.».
-- Se eligió «intentar sin esperar» (y no pg_advisory_xact_lock, que espera): es lo que hace el backend (409 inmediato), no
-- deja a nadie esperando sin límite ni ocupa conexiones mientras espera, y la persona recibe un mensaje claro.
-- El candado se suelta solo al terminar la transacción (bien o mal). Si la misma sesión ya lo tiene (el backend lo toma
-- antes de llamar a la función), PostgreSQL lo concede otra vez: la carga por el backend sigue igual.
-- Lo demás de la función es IGUAL al script 16: firma, cuerpo, security definer, search_path = public, dueño y permisos
-- (create or replace los conserva; el revoke y el grant de abajo son los mismos del 16 y no tocan a service_role).
--
-- Protección: si cargar_historico no es la del 16 ni la del 58 (huella del código sin comentarios ni espacios), se detiene
-- sin cambiar nada. Una sola transacción. Se puede ejecutar más de una vez. No cambia datos, tablas ni políticas.
-- Requiere: 16. Lectura previa: supabase/consultas/lectura_previa_58.sql. Reversa: supabase/consultas/deshacer_58.sql.
-- Detalle: docs/backend/SCRIPT_58.md.
-- =====================================================================

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)');
  if v_huella is null then
    raise exception 'No existe public.cargar_historico: ejecute antes el script 16. No se cambió nada.';
  end if;
  if v_huella not in ('dea00bd67df25a653fbbae23e170b2a0', '477f05308727d9840664e2cd1d8ee40e') then
    raise exception 'public.cargar_historico no es la del script 16 ni la del 58 (huella %). No se cambió nada.', v_huella;
  end if;
end $$;

create or replace function public.cargar_historico(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_vigs     int[] := array(select (jsonb_array_elements_text(p->'vigencias'))::int);
  v_mail     text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_n        int;
  v_ajenas   int;
  v_retirados int := 0;
  v_conserv  int := 0;
  v_sembrados int := 0;
  v_huerf    int := 0;
  v_antes    jsonb;
  v_despues  jsonb;
  v_res      jsonb;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede cargar el Excel de control';
  end if;
  -- Script 58 (AD-35): una sola carga a la vez. El mismo candado de aviso que toma el backend antes de llamar a esta
  -- función (espacio 7270, operación 1: CandadoDeAviso.CARGA_HISTORICO). Si otra sesión lo tiene, se rechaza al instante
  -- (sin esperar) y sin haber leído ni borrado nada. Se suelta solo al terminar la transacción. Si la misma sesión ya lo
  -- tiene (el backend lo toma primero), PostgreSQL lo concede otra vez.
  if not pg_catalog.pg_try_advisory_xact_lock(7270, 1) then
    raise exception 'Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos.';
  end if;
  if coalesce(array_length(v_vigs, 1), 0) = 0 then raise exception 'No se indicó la vigencia a cargar'; end if;
  if jsonb_array_length(coalesce(p->'filas', '[]'::jsonb)) = 0 then raise exception 'El archivo no trae registros'; end if;

  select count(*) into v_ajenas from jsonb_array_elements(p->'filas') f
   where not ((f->>'vigencia')::int = any(v_vigs));
  if v_ajenas > 0 then raise exception 'Hay % registros de una vigencia distinta a la que se está cargando', v_ajenas; end if;

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_antes
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  -- 1. Reemplazo del histórico de las vigencias cargadas
  delete from public.historico_requerimientos where vigencia = any(v_vigs);
  insert into public.historico_requerimientos (
      vigencia, hoja_excel, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel)
  select vigencia, coalesce(hoja_excel, 'CONTROL'), radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel
    from jsonb_to_recordset(p->'filas') as x(
      vigencia int, hoja_excel text, radicacion_ente text, ente text, orfeo_entrada text, fecha_recibo date, organismo text,
      tipo_organismo text, asunto text, termino_dias_habiles int, fecha_maxima date, orfeo_respuesta text, fecha_respuesta date,
      respondio text, tardia text, oportunidad text, retraso_dias_habiles int, dias_habiles_responder int, estado_excel text,
      observaciones text, fila_excel int);
  get diagnostics v_n = row_count;

  -- 2. Casos que estaban abiertos en la app (sembrados del histórico, sin respuesta registrada en la app)
  --    y que el Excel ya no trae abiertos
  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  ), viejos as (
    select r.id from public.requerimientos r
     where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
       and r.hist_key not in (select k from abiertos)
  ), borrados as (
    delete from public.requerimientos r
     where r.id in (select id from viejos)
       and not exists (select 1 from public.alertas_log a where a.requerimiento_id = r.id)
    returning 1
  )
  select count(*) into v_retirados from borrados;

  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  )
  select count(*) into v_conserv from public.requerimientos r
   where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
     and r.hist_key not in (select k from abiertos);

  -- 3. Casos abiertos nuevos al módulo operativo
  v_sembrados := public.sembrar_desde_historico();

  -- 4. Respuestas registradas en la app cuyo caso ya no aparece igual en el Excel
  select count(*) into v_huerf from public.requerimientos r
   where r.hist_key is not null and r.estado = 'cerrado' and r.vigencia = any(v_vigs)
     and not exists (select 1 from public.historico_requerimientos h
                      where h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo = r.hist_key);

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_despues
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  v_res := jsonb_build_object(
    'registros', v_n, 'antes', v_antes, 'despues', v_despues,
    'abiertos_retirados', v_retirados, 'abiertos_conservados_con_escalamiento', v_conserv,
    'abiertos_nuevos', v_sembrados, 'respuestas_app_sin_caso', v_huerf);

  insert into public.historico_cargas (usuario, archivos, vigencias, registros, corte, resultado)
  values (v_mail, array(select jsonb_array_elements_text(coalesce(p->'archivos', '[]'::jsonb))), v_vigs, v_n,
          nullif(p->>'corte', '')::date, v_res);
  return v_res;
end $$;
revoke all on function public.cargar_historico(jsonb) from public, anon;
grant execute on function public.cargar_historico(jsonb) to authenticated;


-- Verificación (solo lectura): las cinco columnas deben dar true.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '477f05308727d9840664e2cd1d8ee40e'
          and prosecdef and proconfig = array['search_path=public'] and prorettype = 'jsonb'::regtype
     from pg_proc where oid = 'public.cargar_historico(jsonb)'::regprocedure) as funcion_del_58,
  (select position('pg_try_advisory_xact_lock(7270, 1)' in prosrc) > 0
     from pg_proc where oid = 'public.cargar_historico(jsonb)'::regprocedure) as toma_el_candado,
  has_function_privilege('authenticated', 'public.cargar_historico(jsonb)', 'execute') as authenticated_puede,
  not has_function_privilege('anon', 'public.cargar_historico(jsonb)', 'execute') as anon_no_puede,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = 'public.cargar_historico(jsonb)'::regprocedure and a.grantee = 0) as public_no_puede;

-- >>>>>>>>>>>>>>>>>>>> 60_motivo_cierre_y_eliminacion.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 60 · Planes de mejoramiento: cerrar un plan y eliminar un plan, un hallazgo o una acción exigen un MOTIVO escrito
-- (decisión de Erika del 20-dic-2026, reglas 1 y 2; diseño y orden de despliegue en docs/backend/SCRIPT_60.md)
--
--   Antes: Control Interno (o el Super administrador) cerraba un plan sin escribir por qué; un plan, un hallazgo o una
--          acción se eliminaban sin explicar la razón. La auditoría guardaba quién, cuándo y qué decía el registro, pero no
--          el porqué.
--   Ahora (mismos roles y estados de hoy: este script NO cambia ninguna política ni da permisos a nadie):
--     A · Cerrar un plan: al pasar a «cerrado» se exige cierre_motivo (10 a 1000 caracteres). La base anota sola quién
--         (cierre_por, cierre_por_email) y cuándo (cierre_at). Reabrir el plan los deja vacíos (el cierre anterior queda en
--         la auditoría); el motivo no se cambia después de cerrar. Columnas nuevas, nulas: los planes de hoy no cambian.
--     B · Eliminar: pm_borrado_guard (13:148-160, la que ya corre ANTES de borrar en pm_planes, pm_hallazgos y
--         pm_acciones) exige además el motivo cuando hay usuario. El motivo llega por la función NUEVA
--         public.pm_eliminar_con_motivo(tipo, id, motivo) (security INVOKER: borra con los permisos y las políticas de
--         quien la llama, exactamente como hoy; el plan, con pm_eliminar_plan del 19, igual que hoy). Cada fila borrada
--         (también las que se van en cascada) deja una fila en la tabla NUEVA public.pm_motivos con el motivo, quién y la
--         descripción; esa fila entra a la auditoría encadenada en la misma transacción que el DELETE (mismo txid), así
--         que el audit_log guarda juntos qué decía el registro (DELETE) y por qué se borró (INSERT en pm_motivos).
--     C · La papelera muestra el motivo: función NUEVA public.pm_papelera_con_motivo() = pm_papelera() del 20 más el
--         motivo y quién lo escribió, leídos de la auditoría (que entra en la copia de seguridad).
--     D · Copia de seguridad: respaldo_lote (la del 56) admite también pm_motivos, como hizo el 56 con «descargas»
--         (hallazgo AD-43: ninguna tabla queda fuera de la copia). La función «respaldo» que la pide va DESPUÉS de este
--         script; al revés no se daña nada (la copia sale sin pm_motivos y deja un aviso en Salud del sistema).
--   Sin usuario (SQL Editor, tareas del servidor) todo sigue como antes. «Importar Excel» y restaurar de la papelera
--   (pm.interno) no cierran ni borran por esta vía: un plan restaurado vuelve con su motivo de cierre, si lo tenía.
--   Una llamada directa a la API (PATCH a cerrado sin motivo, DELETE directo o pm_eliminar_plan sin motivo) se rechaza con
--   un mensaje que pide el motivo y, si la pantalla no lo pide, recargar la aplicación (versión vieja en caché).
--
-- Qué NO cambia: las políticas (las 74 del 49), los demás disparadores y su orden, pm_eliminar_plan, pm_papelera,
-- pm_restaurar, audit_trigger, los datos. pm_borrado_guard conserva sus tres reglas, sigue sin security definer y con
-- search_path=public (lo que dejó el 54): el 54 se puede repetir después.
-- La guarda de pm_borrado_guard NO lleva pm.interno: pm_eliminar_plan lo activa y aun así se pide el motivo.
--
-- Protección: revisa que pm_borrado_guard sea la del 13 o la de este script (huella del texto sin comentarios ni
-- espacios), que siga con search_path=public y sin security definer, que sus tres disparadores estén activos, que existan
-- pm_eliminar_plan, pm_papelera, pm_interno, audit_trigger y current_rol, que respaldo_lote sea la del 56 o la de este
-- script, y que, si ya existen, las columnas, la tabla y las
-- funciones nuevas sean las de este script. Si algo no coincide, se detiene sin cambiar nada (una sola transacción).
-- Se puede repetir. No cambia datos. Requiere: 01 a 58 (va bien con o sin 24, 37, 42 y 57).
-- Lectura previa: supabase/consultas/lectura_previa_60.sql. Reversa: supabase/consultas/deshacer_60.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba y sin publicar antes la 3.0 que pide el motivo.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_huella text;
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'pm_borrado_guard') <> 1 then
    raise exception 'Se esperaba una sola función public.pm_borrado_guard (script 13). No se cambió nada.';
  end if;
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.pm_borrado_guard()');
  if v_huella not in ('6f3324a0878c9a3ce47efb50bb4b972c', 'f26601687b65223d1c1be4a37c96abf1') then
    raise exception 'public.pm_borrado_guard no es la del script 13 ni la de este (huella %). No se cambió nada.', v_huella;
  end if;
  if exists (select 1 from pg_proc where oid = 'public.pm_borrado_guard()'::regprocedure and prosecdef) then
    raise exception 'public.pm_borrado_guard es security definer: estado inesperado. No se cambió nada.';
  end if;
  if (select count(*) from pg_trigger t
       where t.tgfoid = 'public.pm_borrado_guard()'::regprocedure and t.tgenabled in ('O', 'A')
         and (t.tgrelid, t.tgname) in (('public.pm_planes'::regclass, 'trg_pm_plan_del'),
                                       ('public.pm_hallazgos'::regclass, 'trg_pm_hall_del'),
                                       ('public.pm_acciones'::regclass, 'trg_pm_acc_del'))) <> 3 then
    raise exception 'Los disparadores trg_pm_plan_del, trg_pm_hall_del y trg_pm_acc_del del 13 no están activos. No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_eliminar_plan(uuid)') is null or to_regprocedure('public.pm_papelera()') is null
     or to_regprocedure('public.pm_interno()') is null or to_regprocedure('public.audit_trigger()') is null
     or to_regprocedure('public.current_rol()') is null or to_regclass('public.audit_log') is null then
    raise exception 'Faltan funciones o tablas de los scripts 01, 19, 20 o 28. No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'pm_planes'
                and ((column_name = 'cierre_motivo' and data_type <> 'text')
                  or (column_name = 'cierre_por' and data_type <> 'uuid')
                  or (column_name = 'cierre_por_email' and data_type <> 'text')
                  or (column_name = 'cierre_at' and data_type <> 'timestamp with time zone'))) then
    raise exception 'pm_planes ya tiene una columna del cierre con otro tipo. No se cambió nada.';
  end if;
  if to_regclass('public.pm_motivos') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'pm_motivos'
             and column_name in ('id', 'operacion', 'tabla', 'registro_id', 'plan_id', 'descripcion', 'motivo',
                                 'usuario', 'usuario_email', 'txid', 'created_at')) <> 11 then
    raise exception 'Ya existe una tabla public.pm_motivos que no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo' and tgrelid = 'public.pm_planes'::regclass
               and tgfoid <> coalesce(to_regprocedure('public.pm_planes_cierre_guard()'), 0)) then
    raise exception 'Ya existe un disparador trg_pm_z60_cierre_motivo que no es el de este script. No se cambió nada.';
  end if;
  -- La copia de seguridad: respaldo_lote debe ser la del 56 (o la de este script)
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)');
  if v_huella is null or v_huella not in ('1697653f187d02a135d87fffa23cbb9f', 'e6cc851d341c46fc8a649838f8cf0d06') then
    raise exception 'public.respaldo_lote no es la del script 56 ni la de este (huella %). Ejecute antes el 56. No se cambió nada.', v_huella;
  end if;
end $$;

-- 2. A · columnas del cierre (nulas: los planes de hoy no cambian) ---------------------------------------------------
alter table public.pm_planes add column if not exists cierre_motivo text;
alter table public.pm_planes add column if not exists cierre_por uuid;
alter table public.pm_planes add column if not exists cierre_por_email text;
alter table public.pm_planes add column if not exists cierre_at timestamptz;
comment on column public.pm_planes.cierre_motivo is 'Por qué se cerró el plan (obligatorio al cerrarlo; script 60).';
comment on column public.pm_planes.cierre_por is 'Quién cerró el plan (lo anota la base; script 60).';
comment on column public.pm_planes.cierre_at is 'Cuándo se cerró el plan (lo anota la base; script 60).';

-- 3. A · guarda del cierre (NO la llama nadie a mano) -------------------------------------------------------------
create or replace function public.pm_planes_cierre_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Funciones del módulo (importar, restaurar de la papelera) y sesiones sin usuario: como antes
  if v_uid is null or public.pm_interno() then
    return new;
  end if;
  if new.estado = 'cerrado' and (tg_op = 'INSERT' or old.estado is distinct from 'cerrado') then
    new.cierre_motivo := btrim(coalesce(new.cierre_motivo, ''));
    if length(new.cierre_motivo) < 10 then
      raise exception 'Escriba el motivo del cierre del plan (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
    end if;
    if length(new.cierre_motivo) > 1000 then
      raise exception 'El motivo del cierre admite hasta 1000 caracteres';
    end if;
    new.cierre_por := v_uid;
    new.cierre_por_email := coalesce((select u.email from auth.users u where u.id = v_uid), '');
    new.cierre_at := now();
  elsif new.estado is distinct from 'cerrado' then
    -- Abierto (o reabierto): sin datos de cierre; el cierre anterior queda en la auditoría
    new.cierre_motivo := null;
    new.cierre_por := null;
    new.cierre_por_email := null;
    new.cierre_at := null;
  elsif (new.cierre_motivo, new.cierre_por, new.cierre_por_email, new.cierre_at)
        is distinct from (old.cierre_motivo, old.cierre_por, old.cierre_por_email, old.cierre_at) then
    raise exception 'El motivo del cierre se escribe al cerrar el plan y no se cambia después';
  end if;
  return new;
end $$;
revoke all on function public.pm_planes_cierre_guard() from public, anon, authenticated, service_role;
grant execute on function public.pm_planes_cierre_guard() to service_role;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo' and tgrelid = 'public.pm_planes'::regclass) then
    -- El nombre no empieza por «trg_pm_planes_»: las verificaciones del 40, 43 y 51 (orden de disparadores) siguen en true
    create trigger trg_pm_z60_cierre_motivo before insert or update on public.pm_planes
      for each row execute function public.pm_planes_cierre_guard();
  end if;
end $$;
alter table public.pm_planes enable trigger trg_pm_z60_cierre_motivo;

-- 4. B · tabla de motivos (solo la escribe la base; se lee como la auditoría) ---------------------------------------
create table if not exists public.pm_motivos (
  id            bigint generated always as identity primary key,
  operacion     text not null check (operacion in ('eliminar')),
  tabla         text not null check (tabla in ('pm_planes', 'pm_hallazgos', 'pm_acciones')),
  registro_id   text not null,
  plan_id       text,
  descripcion   text not null default '',
  motivo        text not null check (length(btrim(motivo)) between 10 and 1000),
  usuario       uuid default auth.uid(),
  usuario_email text not null default '',
  txid          bigint not null default txid_current(),
  created_at    timestamptz not null default now()
);
alter table public.pm_motivos enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pm_motivos' and policyname = 'pm_motivos_read') then
    create policy pm_motivos_read on public.pm_motivos for select to authenticated
      using ((select public.current_rol()) in ('admin', 'alcalde', 'control_interno'));
  end if;
end $$;
revoke all on public.pm_motivos from public, anon, authenticated;
grant select on public.pm_motivos to authenticated;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_pm_motivos' and tgrelid = 'public.pm_motivos'::regclass) then
    create trigger trg_audit_pm_motivos after insert on public.pm_motivos
      for each row execute function public.audit_trigger();
  end if;
end $$;

-- Anota el motivo de una fila que se está borrando. Lee el motivo de la sesión (pm.motivo_eliminar), que solo pone
-- pm_eliminar_con_motivo: llamada sola desde la API no encuentra motivo y se niega. Además solo la acepta dentro del
-- disparador de borrado (pg_trigger_depth() > 0): ni con el ajuste puesto a mano se anota un motivo de algo que no se borró.
create or replace function public.pm_motivo_anotar(p_tabla text, p_registro text, p_plan text, p_descripcion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := btrim(coalesce(current_setting('pm.motivo_eliminar', true), ''));
begin
  if pg_catalog.pg_trigger_depth() = 0 then
    raise exception 'El motivo de una eliminación lo anota la base al eliminar, no se escribe aparte';
  end if;
  if auth.uid() is null or length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
  end if;
  insert into public.pm_motivos (operacion, tabla, registro_id, plan_id, descripcion, motivo, usuario_email)
  values ('eliminar', p_tabla, p_registro, p_plan, left(coalesce(p_descripcion, ''), 300), v_motivo,
          coalesce((select u.email from auth.users u where u.id = auth.uid()), ''));
end $$;
revoke all on function public.pm_motivo_anotar(text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pm_motivo_anotar(text, text, text, text) to authenticated, service_role;

-- 5. B · pm_borrado_guard: las tres reglas del 13, iguales, y al final el motivo (con usuario) ------------------------
create or replace function public.pm_borrado_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'pm_acciones' and exists (select 1 from public.pm_avances where accion_id = old.id) then
    raise exception 'La acción tiene avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_hallazgos' and exists (
      select 1 from public.pm_avances v join public.pm_acciones a on a.id = v.accion_id where a.hallazgo_id = old.id) then
    raise exception 'El hallazgo tiene acciones con avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_planes' and exists (select 1 from public.pm_avances where plan_id = old.id)
        and coalesce(current_setting('pm.interno', true), '') <> '1' then
    raise exception 'El plan tiene avances reportados: no se puede eliminar';
  end if;
  -- Script 60: con usuario, el borrado lleva motivo (también lo que se va en cascada con su plan o su hallazgo)
  if auth.uid() is not null then
    perform public.pm_motivo_anotar(
      tg_table_name, old.id::text,
      case when tg_table_name = 'pm_planes' then old.id::text else to_jsonb(old) ->> 'plan_id' end,
      case tg_table_name
        when 'pm_planes' then to_jsonb(old) ->> 'ejercicio'
        when 'pm_hallazgos' then 'Hallazgo ' || coalesce(to_jsonb(old) ->> 'numero', '') || ': ' || coalesce(to_jsonb(old) ->> 'descripcion', '')
        else to_jsonb(old) ->> 'accion'
      end);
  end if;
  return old;
end $$;
revoke execute on function public.pm_borrado_guard() from public, anon, authenticated;
grant execute on function public.pm_borrado_guard() to service_role;

-- 6. B · eliminar con motivo (security INVOKER: mismas políticas y roles que el borrado de hoy) ----------------------
create or replace function public.pm_eliminar_con_motivo(p_tipo text, p_id uuid, p_motivo text)
returns void language plpgsql set search_path = '' as $$
declare
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_n int;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_tipo not in ('plan', 'hall', 'acc') then
    raise exception 'Tipo de registro no válido';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres)';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la eliminación admite hasta 1000 caracteres';
  end if;
  perform set_config('pm.motivo_eliminar', v_motivo, true);
  if p_tipo = 'plan' then
    if not exists (select 1 from public.pm_planes where id = p_id) then
      raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
    end if;
    perform public.pm_eliminar_plan(p_id);
  elsif p_tipo = 'hall' then
    delete from public.pm_hallazgos where id = p_id;
    get diagnostics v_n = row_count;
  else
    delete from public.pm_acciones where id = p_id;
    get diagnostics v_n = row_count;
  end if;
  if p_tipo <> 'plan' and v_n = 0 then
    raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
  end if;
  perform set_config('pm.motivo_eliminar', '', true);
end $$;
revoke all on function public.pm_eliminar_con_motivo(text, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pm_eliminar_con_motivo(text, uuid, text) to authenticated, service_role;

-- 7. C · papelera con el motivo (leído de la auditoría: entra en la copia de seguridad) ------------------------------
create or replace function public.pm_papelera_con_motivo()
returns table (audit_id bigint, tabla text, registro_id text, plan_id text, descripcion text,
               eliminado_por text, eliminado_at timestamptz, dependientes int, motivo text, motivo_por text)
language sql security definer set search_path = '' stable as $$
  select p.audit_id, p.tabla, p.registro_id, p.plan_id, p.descripcion, p.eliminado_por, p.eliminado_at, p.dependientes,
         m.payload ->> 'motivo', m.payload ->> 'usuario_email'
    from public.pm_papelera() p
    join public.audit_log d on d.id = p.audit_id
    left join lateral (
      select x.payload from public.audit_log x
       where x.tabla = 'pm_motivos' and x.accion = 'INSERT' and x.txid = d.txid
         and x.payload ->> 'tabla' = p.tabla and x.payload ->> 'registro_id' = p.registro_id
       order by x.id desc limit 1) m on true
   order by p.eliminado_at desc
$$;
revoke all on function public.pm_papelera_con_motivo() from public, anon, authenticated, service_role;
grant execute on function public.pm_papelera_con_motivo() to authenticated, service_role;

-- 7b. La tabla pm_motivos entra en la copia de seguridad (como «descargas» con el 56, hallazgo AD-43) ----------------
-- La misma respaldo_lote del 56 con «pm_motivos» en la lista. Mismos permisos (solo service_role); solo lee.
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
      'eventos_sistema', 'audit_log', 'pm_restauraciones']) then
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
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;

-- 8. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
        from pg_proc where oid = 'public.pm_borrado_guard()'::regprocedure) <> 'f26601687b65223d1c1be4a37c96abf1' then
    raise exception 'pm_borrado_guard no quedó como la de este script. Se deshace todo.';
  end if;
  if has_table_privilege('authenticated', 'public.pm_motivos', 'insert')
     or has_table_privilege('authenticated', 'public.pm_motivos', 'update')
     or has_table_privilege('authenticated', 'public.pm_motivos', 'delete') then
    raise exception 'authenticated puede escribir en pm_motivos. Se deshace todo.';
  end if;
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
        from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure) <> 'e6cc851d341c46fc8a649838f8cf0d06' then
    raise exception 'respaldo_lote no quedó como la de este script. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'pm_planes'
      and column_name in ('cierre_motivo', 'cierre_por', 'cierre_por_email', 'cierre_at')) = 4                  as columnas_cierre,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo' and tgrelid = 'public.pm_planes'::regclass
            and tgfoid = 'public.pm_planes_cierre_guard()'::regprocedure and tgenabled in ('O', 'A'))           as disparador_cierre,
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
     from pg_proc where oid = 'public.pm_borrado_guard()'::regprocedure) = 'f26601687b65223d1c1be4a37c96abf1'
    and (select not prosecdef and proconfig = array['search_path=public'] from pg_proc
          where oid = 'public.pm_borrado_guard()'::regprocedure)                                                  as guarda_borrado_con_motivo,
  (select count(*) from pg_trigger where tgfoid = 'public.pm_borrado_guard()'::regprocedure and tgenabled in ('O', 'A')) = 3
                                                                                                                  as disparadores_borrado_activos,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_pm_motivos' and tgrelid = 'public.pm_motivos'::regclass)
                                                                                                                  as motivos_en_auditoria,
  has_table_privilege('authenticated', 'public.pm_motivos', 'select')
    and not has_table_privilege('authenticated', 'public.pm_motivos', 'insert')
    and not has_table_privilege('anon', 'public.pm_motivos', 'select')                                           as motivos_solo_lectura,
  (select not prosecdef from pg_proc where oid = 'public.pm_eliminar_con_motivo(text,uuid,text)'::regprocedure)
    and has_function_privilege('authenticated', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')          as eliminar_con_motivo,
  has_function_privilege('authenticated', 'public.pm_papelera_con_motivo()', 'execute')
    and not has_function_privilege('anon', 'public.pm_papelera_con_motivo()', 'execute')                       as papelera_con_motivo,
  not has_function_privilege('authenticated', 'public.pm_planes_cierre_guard()', 'execute')
    and not has_function_privilege('anon', 'public.pm_motivo_anotar(text,text,text,text)', 'execute')
    and position('pg_trigger_depth' in (select prosrc from pg_proc
          where oid = 'public.pm_motivo_anotar(text,text,text,text)'::regprocedure)) > 0                        as guardas_sin_execute,
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'e6cc851d341c46fc8a649838f8cf0d06'
          and prosecdef and proconfig = array['search_path=""']
     from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure)
    and has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
    and not has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')    as copia_con_motivos;

-- >>>>>>>>>>>>>>>>>>>> 61_formatos_radicado.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 61 · La base acepta los tres formatos del radicado de entrada (decisión de Erika del 20-dic-2026)
--
-- Qué pasaba: la restricción requerimientos_radicado_fmt (12_operativo_desde_historico.sql:24-25; antes 01_schema.sql:110)
-- solo acepta el formato 2026EE004812 (^[0-9]{4}[A-Z]{2}[0-9]{4,10}$) en los requerimientos creados en la app (hist_key
-- nulo). Erika confirmó el 20-dic-2026 que los radicados de entrada también llegan como «E-2026-123456» y como 16 dígitos
-- seguidos sin letras. La 3.0 y el backend ya los aceptan con la lista FORMATOS_RADICADO (PR #250:
-- frontend/src/dominio/requerimientos.ts y backend/.../requerimientos/dominio/modelos.py), pero la base los rechazaría.
--
-- Qué cambia: SOLO esa restricción. Queda con el mismo nombre (el backend reconoce los errores por el nombre) y acepta,
-- además de los casos del histórico (hist_key no nulo, texto libre, como siempre), exactamente estos tres patrones, los
-- mismos de FORMATOS_RADICADO y en el mismo orden:
--     ^[0-9]{4}[A-Z]{2}[0-9]{4,10}$     2026EE004812 (el de siempre)
--     ^E-[0-9]{4}-[0-9]{6}$             E-2026-123456
--     ^[0-9]{16}$                       16 dígitos seguidos
-- La base NO normaliza: no pasa a mayúsculas ni quita espacios (nunca lo hizo; lo hacen la 3.0 y el backend antes de
-- guardar). «e-2026-123456» o un radicado con un espacio al final siguen siendo rechazados, como hoy «2026ee004812».
-- Lo demás queda igual: el índice único requerimientos_radicado_app_unq (12:27-28; un radicado no se repite entre los
-- creados en la app), los permisos, las políticas, las funciones y los datos.
--
-- Por qué lleva la palabra que el conector de Supabase rechaza: PostgreSQL 17 no permite cambiar la condición de una
-- restricción CHECK ni desactivarla; «ALTER CONSTRAINT» sirve solo para llaves foráneas y «RENAME CONSTRAINT» solo cambia
-- el nombre (https://www.postgresql.org/docs/17/sql-altertable.html). La única forma es quitarla y crearla de nuevo, en la
-- MISMA transacción: si algo falla, se deshace todo y la restricción vieja sigue como estaba (no hay un momento sin ella).
-- Por eso este script NO se puede ejecutar con el conector: va en el SQL Editor del panel y, como reemplaza un objeto que
-- existe, requiere el «sí» expreso de Erika (CLAUDE.md, regla 6 de Supabase). Detalle: docs/backend/SCRIPT_61.md.
--
-- Protección: si la restricción no existe o su condición no es la del 12 ni la del 61, se detiene sin cambiar nada. Si
-- alguna fila creada en la app no cumpliera la regla nueva (no debería: la regla nueva incluye la vieja), también. La
-- condición se compara quitando los espacios SOLO fuera de los textos entre comillas (así un patrón con un espacio adentro
-- no se confunde con otro sin él). Después de crearla, dentro de la misma transacción, se comprueba que quedó exactamente
-- la esperada y validada; si no, se deshace todo. Espera como máximo 10 s el candado de la tabla (lock_timeout): si otra
-- sesión la tiene ocupada, se detiene sin cambiar nada en vez de dejar en fila a los usuarios; basta repetirlo después.
-- Se puede ejecutar más de una vez: si ya está la del 61, no cambia nada.
--
-- PARA CAMBIAR UN FORMATO (p. ej., la cantidad de dígitos finales de «E-2026-123456», por confirmar con Erika): ANTES de
-- ejecutarlo en Supabase, cambiar la lista c_formatos de abajo (único lugar del bloque) y la misma lista en la verificación
-- del final, en consultas/lectura_previa_61.sql y en consultas/deshacer_61.sql; y FORMATOS_RADICADO de la 3.0 y del
-- backend. La prueba tests/formatos-radicado-61.test.mjs falla si no coinciden. Ya ejecutado, un cambio es un script nuevo.
-- Requiere: 12. Lectura previa: supabase/consultas/lectura_previa_61.sql. Reversa: supabase/consultas/deshacer_61.sql.
-- =====================================================================
set local lock_timeout = '10s';

do $$
declare
  -- Único lugar de los formatos en este bloque: iguales y en el mismo orden que FORMATOS_RADICADO de la 3.0
  -- (frontend/src/dominio/requerimientos.ts) y del backend (backend/.../requerimientos/dominio/modelos.py).
  c_formatos constant text[] := array[
    '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$',   -- 2026EE004812 (el de siempre)
    '^E-[0-9]{4}-[0-9]{6}$',           -- E-2026-123456
    '^[0-9]{16}$'                      -- 16 dígitos seguidos
  ];
  -- La del 12, como la escribe pg_get_constraintdef (igual en PostgreSQL 17 y 18) sin espacios fuera de las comillas
  c_del_12 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))';
  -- Espacios que NO están dentro de un texto entre comillas (después de ellos queda un número par de comillas)
  c_espacios constant text := '\s+(?=([^'']*''[^'']*'')*[^'']*$)';
  v_del_61 text;
  v_def    text;
  v_fuera  int;
begin
  -- La del 61, escrita como la escribe pg_get_constraintdef, a partir de c_formatos
  select 'CHECK(((hist_keyISNOTNULL)OR'
         || string_agg('(radicado~''' || replace(f, '''', '''''') || '''::text)', 'OR' order by i) || '))'
    into v_del_61
    from unnest(c_formatos) with ordinality as u(f, i);

  select regexp_replace(regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g'), 'NOTVALID$', '') into v_def
    from pg_constraint
   where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt' and contype = 'c';
  if v_def is null then
    raise exception 'No existe la restricción requerimientos_radicado_fmt en public.requerimientos: ejecute antes el script 12. No se cambió nada.';
  end if;
  if v_def = v_del_61 then
    raise notice 'La restricción ya es la del 61: no se cambia nada.';
    return;
  end if;
  if v_def <> c_del_12 then
    raise exception 'requerimientos_radicado_fmt no es la del script 12 ni la del 61 (%). No se cambió nada.', v_def;
  end if;

  select count(*) into v_fuera from public.requerimientos
   where hist_key is null and not (radicado ~ any (c_formatos));
  if v_fuera > 0 then
    raise exception 'Hay % requerimientos creados en la app con un radicado fuera de los tres formatos. No se cambió nada.', v_fuera;
  end if;

  -- Quitar y crear en la MISMA transacción: ninguna otra sesión ve la tabla sin regla; si algo falla, queda la del 12.
  alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
  execute format('alter table public.requerimientos add constraint requerimientos_radicado_fmt check (hist_key is not null or %s)',
                 (select string_agg(format('radicado ~ %L', f), ' or ' order by i) from unnest(c_formatos) with ordinality as u(f, i)));

  -- Antes del commit: quedó exactamente la del 61 y validada; si no, se deshace todo (y queda la del 12).
  select regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g') into v_def
    from pg_constraint
   where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c'
     and convalidated;
  if v_def is distinct from v_del_61 then
    raise exception 'La restricción creada no es la esperada (%). Se deshizo todo; sigue la del 12.', v_def;
  end if;
end $$;


-- Verificación (solo lectura): las cinco columnas deben dar true. MISMA lista de formatos que c_formatos.
with f(formatos) as (values (array['^[0-9]{4}[A-Z]{2}[0-9]{4,10}$', '^E-[0-9]{4}-[0-9]{6}$', '^[0-9]{16}$']))
select
  (select regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+(?=([^'']*''[^'']*'')*[^'']*$)', '', 'g'), 'NOTVALID$', '')
          = (select 'CHECK(((hist_keyISNOTNULL)OR'
                    || string_agg('(radicado~''' || replace(x, '''', '''''') || '''::text)', 'OR' order by i) || '))'
               from f, unnest(f.formatos) with ordinality as u(x, i))
     from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c') as restriccion_del_61,
  (select convalidated from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt')           as validada,
  (select count(*) = 1 from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%radicado ~%')                                                    as una_sola_regla_de_formato,
  (select indexdef = 'CREATE UNIQUE INDEX requerimientos_radicado_app_unq ON public.requerimientos USING btree (radicado) WHERE (hist_key IS NULL)'
     from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq')         as sigue_sin_repetidos,
  (select count(*) = 0 from public.requerimientos, f
    where hist_key is null and not (radicado ~ any (f.formatos)))                                          as filas_actuales_cumplen;

-- >>>>>>>>>>>>>>>>>>>> 62_corregir_requerimiento.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 62 · Corregir un requerimiento mal registrado: solo el Super administrador, con MOTIVO escrito
-- (decisión de Erika del 27-dic-2026; falla 9 de docs/datic/REVISION_POR_ROL_20DIC.md; diseño en docs/backend/SCRIPT_62.md)
--
--   Antes: un requerimiento registrado a mano con un dato equivocado (radicado, ente, dependencia, asunto o fechas) no se
--          podía corregir desde la aplicación. La base sí dejaba al Super administrador cambiarlo con una escritura directa
--          (política req_upd, 01_schema.sql:362-363), sin pedir por qué y sin que la 3.0 tuviera cómo hacerlo.
--   Ahora:
--     A · Función NUEVA public.corregir_requerimiento(id, radicado, ente, dependencia, asunto, fecha de recibo, fecha de
--         vencimiento, motivo): security definer, search_path vacío, grant execute a authenticated (regla del 55). Exige
--         Super administrador ACTIVO y con su código de verificación (current_rol() = 'admin', que ya lo exige: script 27),
--         motivo de 10 a 1000 caracteres, que el requerimiento sea uno registrado en la app (hist_key nulo: los que vienen
--         del Excel se corrigen en el Excel y se vuelven a cargar), los formatos de radicado del 61 y que el radicado no
--         esté en otro requerimiento de la app (índice requerimientos_radicado_app_unq, 12:27-28), una dependencia activa
--         si se cambia, fecha de recibo no futura (hora de Colombia, hoy_colombia del 22) y vencimiento no anterior al
--         recibo. Corrige SOLO esos siete datos: el estado de cierre, quién cerró, el ORFEO de salida y el PDF de soporte
--         no se tocan (sigue la guarda req_cierre_guard del 39). La vigencia tampoco.
--     B · Columnas NUEVAS en requerimientos, nulas (los requerimientos de hoy no cambian): correccion_motivo, corregido_por,
--         corregido_por_email y corregido_at. Las llena la base al corregir. Como la auditoría encadenada ya guarda en cada
--         UPDATE el valor anterior y el nuevo de cada campo que cambió (audit_trigger del 41, «cambios» = {de, a}), el
--         MISMO registro de auditoría guarda el antes, el después y el porqué (el motivo y quién lo escribió).
--     C · Disparador NUEVO trg_req_z62_correccion (antes de insertar o actualizar): con usuario, esos siete datos, el
--         enlace con el histórico, la vigencia y las columnas de la corrección solo cambian por la función (que marca
--         req.corregir durante su update, como cerrar_requerimiento marca req.interno en el 39). Una escritura directa por
--         la API se rechaza con un mensaje que pide usar «Corregir». Sin usuario (SQL Editor, tareas del servidor), igual
--         que antes. Al registrar uno nuevo, las columnas de la corrección quedan vacías aunque la app mande otra cosa.
--   Qué NO cambia: las políticas (las 74 del 49), la restricción de formatos del 61, el índice único del 12, los demás
--   disparadores (el nombre «trg_req_z62_…» lo deja después de trg_req_cierre_guard), cerrar_requerimiento, escalar, la
--   vista v_requerimientos (las columnas nuevas no aparecen en ella), la copia de seguridad (requerimientos ya va completa)
--   y los datos.
--   Pendiente fuera de este script: reabrir un requerimiento cerrado por error NO existe hoy en la base ni en la app (el
--   39 lo deja al SQL Editor); no se inventa aquí.
--
-- Protección: revisa que existan requerimientos, la restricción del 61, el índice único del 12, req_cierre_guard con su
-- disparador activo, current_rol, hoy_colombia, audit_trigger y trg_audit_req; que, si ya existen, las columnas sean de
-- este script y el disparador trg_req_z62_correccion llame a la guarda de este script. Si algo no coincide, se detiene sin
-- cambiar nada (una sola transacción). Se puede repetir. No cambia datos. Requiere: 01 a 61 (va bien con o sin 24 y 37).
-- Sin la palabra que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_62.sql. Reversa: supabase/consultas/deshacer_62.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.dependencias') is null
     or to_regclass('public.entes') is null or to_regclass('public.audit_log') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.hoy_colombia()') is null
     or to_regprocedure('public.audit_trigger()') is null or to_regprocedure('public.req_cierre_guard()') is null then
    raise exception 'Faltan funciones de los scripts 01, 22, 27 o 39. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La auditoría de requerimientos (trg_audit_req, script 01) no está activa. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
                   and tgenabled in ('O', 'A')) then
    raise exception 'La guarda del cierre (trg_req_cierre_guard, script 39) no está activa. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_constraint
                  where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt'
                    and contype = 'c' and convalidated
                    and pg_get_constraintdef(oid) like '%E-[0-9]{4}-[0-9]{6}%'
                    and pg_get_constraintdef(oid) like '%[0-9]{16}%') then
    raise exception 'La restricción de formatos del radicado no es la del script 61: ejecute antes el 61. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq') then
    raise exception 'Falta el índice único requerimientos_radicado_app_unq del script 12. No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'requerimientos'
                and ((column_name = 'correccion_motivo' and data_type <> 'text')
                  or (column_name = 'corregido_por' and data_type <> 'uuid')
                  or (column_name = 'corregido_por_email' and data_type <> 'text')
                  or (column_name = 'corregido_at' and data_type <> 'timestamp with time zone'))) then
    raise exception 'requerimientos ya tiene una columna de la corrección con otro tipo. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass
               and tgfoid <> coalesce(to_regprocedure('public.req_correccion_guard()'), 0)) then
    raise exception 'Ya existe un disparador trg_req_z62_correccion que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. B · columnas de la corrección (nulas: los requerimientos de hoy no cambian) -------------------------------------
alter table public.requerimientos add column if not exists correccion_motivo text;
alter table public.requerimientos add column if not exists corregido_por uuid;
alter table public.requerimientos add column if not exists corregido_por_email text;
alter table public.requerimientos add column if not exists corregido_at timestamptz;
comment on column public.requerimientos.correccion_motivo is 'Por qué se corrigió por última vez (obligatorio al corregir; script 62). Las anteriores quedan en la auditoría.';
comment on column public.requerimientos.corregido_por is 'Quién lo corrigió por última vez (lo anota la base; script 62).';
comment on column public.requerimientos.corregido_at is 'Cuándo se corrigió por última vez (lo anota la base; script 62).';

-- 3. C · guarda: los datos corregibles solo cambian por la función (NO la llama nadie a mano) -------------------------
create or replace function public.req_correccion_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(current_setting('req.corregir', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.correccion_motivo := null;
    new.corregido_por := null;
    new.corregido_por_email := null;
    new.corregido_at := null;
    return new;
  end if;
  if (new.radicado, new.vigencia, new.ente_id, new.dependencia_id, new.asunto, new.fecha_radicacion, new.fecha_limite,
      new.hist_key, new.correccion_motivo, new.corregido_por, new.corregido_por_email, new.corregido_at)
     is distinct from
     (old.radicado, old.vigencia, old.ente_id, old.dependencia_id, old.asunto, old.fecha_radicacion, old.fecha_limite,
      old.hist_key, old.correccion_motivo, old.corregido_por, old.corregido_por_email, old.corregido_at) then
    raise exception 'Los datos de un requerimiento se corrigen solo con «Corregir», que exige el motivo. Si la pantalla no lo ofrece, recargue la aplicación.';
  end if;
  return new;
end $$;
revoke all on function public.req_correccion_guard() from public, anon, authenticated, service_role;
grant execute on function public.req_correccion_guard() to service_role;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_z62_correccion before insert or update on public.requerimientos
      for each row execute function public.req_correccion_guard();
  end if;
end $$;
alter table public.requerimientos enable trigger trg_req_z62_correccion;

-- 4. A · corregir (Super administrador, con motivo) -----------------------------------------------------------------
create or replace function public.corregir_requerimiento(
  p_id uuid, p_radicado text, p_ente_id bigint, p_dependencia_id bigint, p_asunto text,
  p_fecha_radicacion date, p_fecha_limite date, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  v_rad    text := upper(btrim(coalesce(p_radicado, '')));
  v_asunto text := btrim(coalesce(p_asunto, ''));
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador corrige un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la corrección (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la corrección admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere corregir.';
  end if;
  if r.hist_key is not null then
    raise exception 'Este requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo.';
  end if;
  if length(v_asunto) < 4 then
    raise exception 'Escriba el asunto del requerimiento.';
  end if;
  if p_ente_id is null or not exists (select 1 from public.entes where id = p_ente_id) then
    raise exception 'Elija un ente de control de la lista.';
  end if;
  if p_dependencia_id is null or not exists (select 1 from public.dependencias where id = p_dependencia_id) then
    raise exception 'Elija una dependencia de la lista.';
  end if;
  if p_dependencia_id is distinct from r.dependencia_id
     and not exists (select 1 from public.dependencias where id = p_dependencia_id and activo) then
    raise exception 'La dependencia elegida está inactiva.';
  end if;
  if p_fecha_radicacion is null or p_fecha_limite is null then
    raise exception 'Complete las fechas.';
  end if;
  if p_fecha_radicacion > public.hoy_colombia() then
    raise exception 'La fecha de recibo no puede ser futura.';
  end if;
  if p_fecha_limite < p_fecha_radicacion then
    raise exception 'La fecha de vencimiento no puede ser anterior a la de recibo.';
  end if;
  if (v_rad, p_ente_id, p_dependencia_id, v_asunto, p_fecha_radicacion, p_fecha_limite)
     is not distinct from (r.radicado, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite) then
    raise exception 'No hay cambios para guardar.';
  end if;
  if exists (select 1 from public.requerimientos x where x.hist_key is null and x.radicado = v_rad and x.id <> p_id) then
    raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end if;
  perform set_config('req.corregir', '1', true);
  begin
    update public.requerimientos
       set radicado = v_rad, ente_id = p_ente_id, dependencia_id = p_dependencia_id, asunto = v_asunto,
           fecha_radicacion = p_fecha_radicacion, fecha_limite = p_fecha_limite,
           correccion_motivo = v_motivo, corregido_por = v_uid,
           corregido_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
           corregido_at = now()
     where id = p_id;
  exception
    when check_violation then
      perform set_config('req.corregir', '', true);
      if sqlerrm like '%requerimientos_radicado_fmt%' then
        raise exception 'Radicado inválido. Formatos aceptados: 2026EE004812, E-2026-123456 o 16 dígitos seguidos.';
      end if;
      raise;
    when unique_violation then
      perform set_config('req.corregir', '', true);
      raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end;
  perform set_config('req.corregir', '', true);
end $$;
revoke all on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from public, anon, authenticated, service_role;
grant execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) to authenticated, service_role;

-- 5. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where oid = 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""']) then
    raise exception 'corregir_requerimiento no quedó security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
     or has_function_privilege('authenticated', 'public.req_correccion_guard()', 'execute') then
    raise exception 'Permisos de ejecución inesperados. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('correccion_motivo', 'corregido_por', 'corregido_por_email', 'corregido_at')) = 4           as columnas_correccion,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)'::regprocedure)
    and has_function_privilege('authenticated', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
    and not has_function_privilege('anon', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
                                                                                                                    as funcion_corregir,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = 'public.req_correccion_guard()'::regprocedure and tgenabled in ('O', 'A'))                as guarda_activa,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.req_correccion_guard()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.req_correccion_guard()', 'execute')                 as guarda_sin_execute,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))                                                                         as cierre_y_auditoria_siguen,
  (select count(*) = 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
      and conname = 'requerimientos_radicado_fmt' and pg_get_constraintdef(oid) like '%[0-9]{16}%')
    and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq')
                                                                                                                    as formatos_y_unicidad_siguen;

-- >>>>>>>>>>>>>>>>>>>> 63_reabrir_requerimiento.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 63 · Reabrir un requerimiento cerrado por error: solo el Super administrador, con MOTIVO escrito
-- (decisión de Erika del 27-dic-2026: «un cierre errado se reabre con motivo»; diseño en docs/backend/SCRIPT_63.md)
--
--   Antes: un requerimiento cerrado con la respuesta equivocada (otro ORFEO, otro PDF o el requerimiento que no era) no se
--          podía reabrir desde la aplicación. La guarda del cierre (req_cierre_guard, 39:503-518) rechaza toda escritura
--          directa del estado, el ORFEO de salida, la fecha de cierre y el PDF; cerrar_requerimiento (47:108-154) solo
--          cierra. Quedaba el SQL Editor, sin motivo.
--   Ahora:
--     A · Función NUEVA public.reabrir_requerimiento(id, motivo): security definer, search_path vacío, grant execute a
--         authenticated (regla del 55). Exige Super administrador ACTIVO y con su código de verificación
--         (current_rol() = 'admin', que ya lo exige: script 27), motivo de 10 a 1000 caracteres (los mismos del 62) y
--         que el requerimiento esté cerrado. Vuelve a dejar ABIERTOS los cinco datos que pone cerrar_requerimiento
--         (47:144-146): estado 'abierto', orfeo_salida, fecha_cierre, soporte_path y soporte_hash vacíos. Así cumple la
--         regla requerimientos_cierre_ok (01:112-116: abierto = sin ORFEO y sin fecha de cierre). «Quién cerró» no es una
--         columna de requerimientos (01:88-117): está en la auditoría.
--         Aplica a todo requerimiento cerrado: los registrados en la app y los que vinieron del Excel (hist_key). Los dos
--         se cierran solo en la app (cerrar_requerimiento no mira hist_key; sembrar_desde_historico, 12:51-71, los crea
--         abiertos), así que todo cierre es de la app y se puede reabrir. Al reabrir uno del Excel, el histórico deja de
--         mostrar el cierre de la app (solo aplica los cerrados, frontend/src/datos/supabase/index.ts y el backend) y la
--         próxima carga del Excel lo trata como cualquier abierto sembrado (cargar_historico, 58:93-108).
--         El PDF NO se borra del depósito: la fila deja de apuntarlo y la auditoría encadenada guarda en el mismo registro
--         el antes y el después de cada dato (incluida la ruta del PDF y el ORFEO), el motivo y quién reabrió. La
--         consulta pdf_sueltos.sql lo marca «conservar: tuvo registro» (lee cambios -> soporte_path -> de).
--         El ORFEO de salida queda libre: puede usarse para cerrar otro requerimiento (regla única requerimientos_orfeo_unq).
--     B · Columnas NUEVAS en requerimientos, nulas (los requerimientos de hoy no cambian): reapertura_motivo, reabierto_por,
--         reabierto_por_email y reabierto_at. Las llena la base al reabrir (la última reapertura; las anteriores quedan en
--         la auditoría). Volver a cerrar no las borra.
--     C · Disparador NUEVO trg_req_z63_reapertura (antes de insertar o actualizar): con usuario, esas cuatro columnas solo
--         cambian por la función (marca req.reabrir durante su update). Al registrar uno nuevo quedan vacías aunque la
--         app mande otra cosa. Sin usuario (SQL Editor, tareas del servidor), igual que antes.
--   Cerrar otra vez: cerrar_requerimiento funciona igual tras reabrir (47:126 solo rechaza el que ya está cerrado). El PDF
--   anterior ya no lo usa ningún registro (47:137), pero la app siempre sube un PDF nuevo con su propia ruta (rutaSoporte
--   con la hora, frontend/src/dominio/requerimientos.ts y supabase/index.ts, «cerrar») y el 47 exige que lo haya subido la
--   misma cuenta (47:135-136). Ver docs/backend/SCRIPT_63.md, «Cerrar otra vez».
--   Qué NO cambia: las políticas, cerrar_requerimiento, la guarda del 39 (sigue rechazando toda escritura directa del
--   cierre; la función la pasa con la marca req.interno del 39, como cerrar), la guarda del 62 (no se toca ninguno de sus
--   datos), escalar (escalado_at se conserva), la vista v_requerimientos, la copia de seguridad (requerimientos ya va
--   completa) y los datos.
--
-- Protección: revisa que existan requerimientos y audit_log, current_rol, audit_trigger con trg_audit_req activo,
-- req_cierre_guard con su disparador activo y cerrar_requerimiento; que, si ya existen, las columnas sean de este script y
-- el disparador trg_req_z63_reapertura llame a la guarda de este script. Si algo no coincide, se detiene sin cambiar nada
-- (una sola transacción). Se puede repetir. No cambia datos. Requiere: 01 a 39 y 47 (va bien con o sin 24, 37 y 62).
-- Sin la palabra que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_63.sql. Reversa: supabase/consultas/deshacer_63.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.audit_log') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.audit_trigger()') is null
     or to_regprocedure('public.req_cierre_guard()') is null
     or to_regprocedure('public.cerrar_requerimiento(uuid,text,date,text,text)') is null then
    raise exception 'Faltan funciones de los scripts 01, 27, 39 o 47. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La auditoría de requerimientos (trg_audit_req, script 01) no está activa. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.req_cierre_guard()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La guarda del cierre (trg_req_cierre_guard, script 39) no está activa. No se cambió nada.';
  end if;
  -- La guarda del 39 deja pasar la marca req.interno: este script la usa igual que cerrar_requerimiento
  if position('req.interno' in (select prosrc from pg_proc where oid = 'public.req_cierre_guard()'::regprocedure)) = 0 then
    raise exception 'La guarda del cierre no es la del script 39 (no reconoce la marca req.interno). No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'requerimientos'
                and ((column_name = 'reapertura_motivo' and data_type <> 'text')
                  or (column_name = 'reabierto_por' and data_type <> 'uuid')
                  or (column_name = 'reabierto_por_email' and data_type <> 'text')
                  or (column_name = 'reabierto_at' and data_type <> 'timestamp with time zone'))) then
    raise exception 'requerimientos ya tiene una columna de la reapertura con otro tipo. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgrelid = 'public.requerimientos'::regclass
               and tgfoid <> coalesce(to_regprocedure('public.req_reapertura_guard()'), 0)) then
    raise exception 'Ya existe un disparador trg_req_z63_reapertura que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. B · columnas de la reapertura (nulas: los requerimientos de hoy no cambian) -------------------------------------
alter table public.requerimientos add column if not exists reapertura_motivo text;
alter table public.requerimientos add column if not exists reabierto_por uuid;
alter table public.requerimientos add column if not exists reabierto_por_email text;
alter table public.requerimientos add column if not exists reabierto_at timestamptz;
comment on column public.requerimientos.reapertura_motivo is 'Por qué se reabrió por última vez (obligatorio al reabrir; script 63). Las anteriores quedan en la auditoría.';
comment on column public.requerimientos.reabierto_por is 'Quién lo reabrió por última vez (lo anota la base; script 63).';
comment on column public.requerimientos.reabierto_at is 'Cuándo se reabrió por última vez (lo anota la base; script 63).';

-- 3. C · guarda: las columnas de la reapertura solo cambian por la función (NO la llama nadie a mano) -----------------
create or replace function public.req_reapertura_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(current_setting('req.reabrir', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.reapertura_motivo := null;
    new.reabierto_por := null;
    new.reabierto_por_email := null;
    new.reabierto_at := null;
    return new;
  end if;
  if (new.reapertura_motivo, new.reabierto_por, new.reabierto_por_email, new.reabierto_at)
     is distinct from
     (old.reapertura_motivo, old.reabierto_por, old.reabierto_por_email, old.reabierto_at) then
    raise exception 'Un requerimiento se reabre solo con «Reabrir», que exige el motivo. Si la pantalla no lo ofrece, recargue la aplicación.';
  end if;
  return new;
end $$;
revoke all on function public.req_reapertura_guard() from public, anon, authenticated, service_role;
grant execute on function public.req_reapertura_guard() to service_role;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_z63_reapertura before insert or update on public.requerimientos
      for each row execute function public.req_reapertura_guard();
  end if;
end $$;
alter table public.requerimientos enable trigger trg_req_z63_reapertura;

-- 4. A · reabrir (Super administrador, con motivo) ------------------------------------------------------------------
create or replace function public.reabrir_requerimiento(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := btrim(coalesce(p_motivo, ''));
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador reabre un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la reapertura (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la reapertura admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere reabrir.';
  end if;
  if r.estado is distinct from 'cerrado' then
    raise exception 'Este requerimiento no está cerrado: no hay nada que reabrir.';
  end if;
  perform set_config('req.interno', '1', true);
  perform set_config('req.reabrir', '1', true);
  update public.requerimientos
     set estado = 'abierto', orfeo_salida = null, fecha_cierre = null, soporte_path = null, soporte_hash = null,
         reapertura_motivo = v_motivo, reabierto_por = v_uid,
         reabierto_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
         reabierto_at = now()
   where id = p_id;
  perform set_config('req.interno', '', true);
  perform set_config('req.reabrir', '', true);
end $$;
revoke all on function public.reabrir_requerimiento(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.reabrir_requerimiento(uuid, text) to authenticated, service_role;

-- 5. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where oid = 'public.reabrir_requerimiento(uuid,text)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""']) then
    raise exception 'reabrir_requerimiento no quedó security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.reabrir_requerimiento(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.req_reapertura_guard()', 'execute') then
    raise exception 'Permisos de ejecución inesperados. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('reapertura_motivo', 'reabierto_por', 'reabierto_por_email', 'reabierto_at')) = 4          as columnas_reapertura,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.reabrir_requerimiento(uuid,text)'::regprocedure)
    and has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.reabrir_requerimiento(uuid,text)', 'execute')               as funcion_reabrir,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z63_reapertura' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = 'public.req_reapertura_guard()'::regprocedure and tgenabled in ('O', 'A'))              as guarda_activa,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.req_reapertura_guard()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.req_reapertura_guard()', 'execute')               as guarda_sin_execute,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))                                                                       as cierre_y_auditoria_siguen,
  has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid,text,date,text,text)', 'execute')
    and not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid,text,date,text,text)', 'execute')  as cerrar_sigue_igual;

-- >>>>>>>>>>>>>>>>>>>> 64_sembrar_sin_duplicar.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 64 · La siembra desde el histórico no repite un radicado que ya se registró a mano en la app
-- (hallazgo del validador del PR #265: docs/backend/VALIDACION_PR_265.md §3, «sembrar_desde_historico»)
--
-- Qué pasaba: sembrar_desde_historico (la del 22, que llama cargar_historico al cargar el Excel de control: 58:121) solo
-- evitaba repetir el enlace con el histórico (hist_key, 22:164). La unicidad del radicado vale solo entre los
-- requerimientos registrados en la app (índice requerimientos_radicado_app_unq … where hist_key is null, 12:27-28). Por eso,
-- si alguien registró a mano 2026EE004812 y después el Excel trae ese radicado abierto, la siembra creaba OTRA fila en
-- requerimientos con hist_key: la lista operativa (Requerimientos, Cargar respuesta ORFEO) mostraba el mismo caso dos veces.
-- En el histórico y los informes no había doble conteo: la 3.0 y el backend ya unen por número de radicado
-- (radicadoComparable, frontend/src/dominio/historico.ts:193-196; radicado_comparable, backend …/historico/dominio/modelos.py).
--
-- Qué cambia: la siembra SALTA la fila abierta del histórico cuyo ORFEO de entrada o radicado del ente, comparado como lo
-- compara la app (sin espacios y en mayúsculas), es el radicado de un requerimiento registrado en la app (hist_key nulo).
-- Es la MISMA regla de unión del histórico (completarHistorico, historico.ts:213-219): manda lo registrado a mano y el caso
-- no se repite. «Sin espacios» quita los MISMOS caracteres que \s de JavaScript (la lista explícita del patrón; no se usa
-- [[:space:]], que depende de la configuración regional de la base).
-- Lo demás es IGUAL a la del 22: firma, devuelve integer, la comprobación del Super administrador, los entes y las
-- dependencias que se crean, las columnas y los valores que se siembran, el «on conflict do nothing», security definer,
-- search_path = public, dueño y permisos (create or replace los conserva; el revoke y el grant de abajo son los del 12).
-- Qué NO hace: no borra ni cambia las filas que ya se hubieran sembrado repetidas (la lectura previa las cuenta:
-- «repetidos_hoy»); no cambia cargar_historico, ni el registro a mano, ni tablas, índices, políticas o datos.
--
-- Protección: si sembrar_desde_historico no es la del 22 ni la del 64 (huella del código sin comentarios ni espacios), se
-- detiene sin cambiar nada. Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de
-- Supabase rechaza. Requiere: 12 y 22. Lectura previa: supabase/consultas/lectura_previa_64.sql. Reversa:
-- supabase/consultas/deshacer_64.sql. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()');
  if v_huella is null then
    raise exception 'No existe public.sembrar_desde_historico: ejecute antes los scripts 12 y 22. No se cambió nada.';
  end if;
  if v_huella not in ('85880bb460d82f457cbc38125d83c01f', 'bbb176fa41a7bc16d332c302265125fc') then
    raise exception 'public.sembrar_desde_historico no es la del script 22 ni la del 64 (huella %). No se cambió nada.', v_huella;
  end if;
  if to_regprocedure('public.hoy_colombia()') is null then
    raise exception 'Falta public.hoy_colombia (script 22). No se cambió nada.';
  end if;
end $$;

create or replace function public.sembrar_desde_historico()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede sembrar casos desde el histórico';
  end if;

  -- Entes y dependencias que falten, con el nombre oficial del histórico
  insert into public.entes (nombre)
    select distinct h.ente from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
       and coalesce(trim(h.ente), '') <> ''
  on conflict (nombre) do nothing;
  insert into public.dependencias (nombre, activo)
    select distinct h.organismo, true from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  on conflict (nombre) do nothing;

  -- Script 64: los radicados registrados a mano en la app (hist_key nulo), comparados como la app (radicadoComparable:
  -- sin los espacios de \s de JavaScript y en mayúsculas). Un caso del histórico con ese número no se siembra otra vez.
  with en_app as (
    select distinct upper(regexp_replace(r.radicado, '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')) as k
      from public.requerimientos r
     where r.hist_key is null
  )
  insert into public.requerimientos
    (hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, created_by)
  select
    k.hist_key,
    coalesce(nullif(trim(h.radicacion_ente), ''), nullif(trim(h.orfeo_entrada), ''), 'Sin número'),
    h.vigencia,
    e.id,
    d.id,
    case when length(trim(coalesce(h.asunto, ''))) > 3 then trim(h.asunto) else 'Sin asunto registrado' end,
    least(coalesce(h.fecha_recibo, h.fecha_maxima, public.hoy_colombia()), coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia())),
    coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia()),
    null
  from public.historico_requerimientos h
  cross join lateral (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as hist_key
  ) k
  join public.entes e on e.nombre = h.ente
  join public.dependencias d on d.nombre = h.organismo
  where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
    and not exists (select 1 from public.requerimientos r where r.hist_key = k.hist_key)
    -- Dos comparaciones de igualdad por separado (no «in (a, b)»): así PostgreSQL las resuelve con una tabla hash y la
    -- siembra no crece como histórico × registrados en la app (validador del PR #268)
    and not exists (
      select 1 from en_app a
       where a.k = upper(regexp_replace(coalesce(h.orfeo_entrada, ''), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')))
    and not exists (
      select 1 from en_app a
       where a.k = upper(regexp_replace(coalesce(h.radicacion_ente, ''), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.sembrar_desde_historico() from public, anon;
grant execute on function public.sembrar_desde_historico() to authenticated;


-- Verificación (solo lectura): todas las columnas deben dar true.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'bbb176fa41a7bc16d332c302265125fc'
          and prosecdef and proconfig = array['search_path=public'] and prorettype = 'integer'::regtype
     from pg_proc where oid = 'public.sembrar_desde_historico()'::regprocedure)            as funcion_del_64,
  (select position('with en_app as' in prosrc) > 0 and prosrc not ilike '%current_date%'
     from pg_proc where oid = 'public.sembrar_desde_historico()'::regprocedure)            as salta_los_de_la_app,
  has_function_privilege('authenticated', 'public.sembrar_desde_historico()', 'execute')   as authenticated_puede,
  not has_function_privilege('anon', 'public.sembrar_desde_historico()', 'execute')        as anon_no_puede,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = 'public.sembrar_desde_historico()'::regprocedure and a.grantee = 0) as public_no_puede;

-- >>>>>>>>>>>>>>>>>>>> 65_motivos_sin_espacios_en_blanco.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 65 · Un motivo hecho solo de saltos de línea, tabuladores u otros espacios en blanco ya no cuenta como motivo
-- (observación O-2 de docs/backend/VALIDACION_PR_266.md; diseño en docs/backend/SCRIPT_65.md)
--
--   Antes: las funciones que exigen un motivo lo recortaban con btrim(), que solo quita el espacio común (« »). Por la API
--          directa se podía guardar un «motivo» de diez saltos de línea, tabuladores o espacios Unicode: la 3.0 (trim de
--          JavaScript) y el backend (strip de Python) ya los quitaban, la base no. Lugares (texto de hoy):
--            · cierre de un plan: pm_planes_cierre_guard (60:120-121), disparador trg_pm_z60_cierre_motivo;
--            · eliminar plan, hallazgo o acción: pm_eliminar_con_motivo (60:238, :247) y pm_motivo_anotar (60:190, :195),
--              y la restricción pm_motivos_motivo_check de la tabla pm_motivos (60:162);
--            · corregir un requerimiento: corregir_requerimiento (62:137, :148);
--            · reabrir un requerimiento: reabrir_requerimiento (63:134, :143).
--   Ahora: esas cinco funciones recortan el motivo quitando al principio y al final TODO espacio en blanco: los de \s y
--          trim() de JavaScript (\t \n \v \f \r, espacio, \u00a0, \u1680, \u2000-\u200a, \u2028, \u2029, \u202f, \u205f,
--          \u3000, \ufeff) y además los que quita strip() de Python (\u001c-\u001f, \u0085). Es una lista explícita, como en
--          el 64: no se usa [[:space:]], que depende de la configuración regional de la base. Después miden el largo igual
--          que hoy (10 a 1000 caracteres) y con los MISMOS mensajes de error. Lo que se guarda es el motivo recortado.
--          Además, restricción NUEVA pm_motivos_motivo_con_texto en pm_motivos con la misma regla (la del 60 se conserva).
--          Si ya hubiera filas que no la cumplen, se agrega «not valid» (vale para las nuevas, no toca las viejas) y la
--          lectura previa las cuenta.
--   Qué NO cambia: firmas, security definer o invoker, search_path, dueño y permisos de cada función (create or replace los
--   conserva; el revoke y el grant son los mismos del 60, 62 y 63), los disparadores, las políticas, las columnas y los
--   datos. Lo demás de cada función es letra por letra igual (lo comprueban las huellas y tests/motivos-sin-blancos-65.test.mjs).
--   Si se vuelve a ejecutar el 60, el 62 o el 63, se vuelve a ejecutar el 65 después (esos scripts reponen su versión).
--
-- Protección: cada función debe ser la del 60, 62 o 63, o ya la de este script (huella del código sin comentarios ni
-- espacios). Si una existe y es otra, se detiene sin cambiar nada (una sola transacción). Una función que no existe se
-- salta (instalación parcial); la verificación final la marca en false. Se puede repetir. No cambia datos.
-- Requiere: 60, 62 y 63. Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_65.sql. Reversa: supabase/consultas/deshacer_65.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  f record;
  v_huella text;
begin
  for f in
    select * from (values
      ('public.pm_planes_cierre_guard()', '623d213e05a0c3c247a8966d60330073', '1f191740296161b9c29e4478a8143220', true),
      ('public.pm_motivo_anotar(text,text,text,text)', '9a997edb2784b5c6813459b2fd833cce', 'a58e2aecfe06a4d431e4164020445296', true),
      ('public.pm_eliminar_con_motivo(text,uuid,text)', '8a7eea92fa2f157e1c65a28b39e59fcc', '43192cea56faa14c559628c93688ac05', false),
      ('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'c62663e4f76f44162b0090194318dee4', '015767e5e14c0c352a622f25b5079042', true),
      ('public.reabrir_requerimiento(uuid,text)', '2f679fb3e54a98ba66d9e2848281938e', 'cd1761760d00fcd2a7f1dfda5ec8510a', true)
    ) as x(firma, origen, nueva, definer)
  loop
    if to_regprocedure(f.firma) is not null then
      select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
        from pg_proc where oid = to_regprocedure(f.firma);
      if v_huella not in (f.origen, f.nueva) then
        raise exception '% no es la del script 60, 62 o 63 ni la de este (huella %). No se cambió nada.', f.firma, v_huella;
      end if;
      if (select prosecdef from pg_proc where oid = to_regprocedure(f.firma)) is distinct from f.definer
         or (select proconfig from pg_proc where oid = to_regprocedure(f.firma)) is distinct from array['search_path=""'] then
        raise exception '% no tiene la seguridad o el search_path esperados. No se cambió nada.', f.firma;
      end if;
    end if;
  end loop;
  if to_regclass('public.pm_motivos') is not null
     and exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
                   and conname = 'pm_motivos_motivo_con_texto'
                   and position('u205f' in pg_get_constraintdef(oid)) = 0) then
    raise exception 'Ya existe una restricción pm_motivos_motivo_con_texto que no es la de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Cierre de un plan (disparador del 60; NO la llama nadie a mano) -----------------------------------------------
do $d$ begin
  if to_regprocedure('public.pm_planes_cierre_guard()') is not null then
    execute $f$
create or replace function public.pm_planes_cierre_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.pm_interno() then
    return new;
  end if;
  if new.estado = 'cerrado' and (tg_op = 'INSERT' or old.estado is distinct from 'cerrado') then
    new.cierre_motivo := pg_catalog.regexp_replace(coalesce(new.cierre_motivo, ''),
      '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
    if length(new.cierre_motivo) < 10 then
      raise exception 'Escriba el motivo del cierre del plan (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
    end if;
    if length(new.cierre_motivo) > 1000 then
      raise exception 'El motivo del cierre admite hasta 1000 caracteres';
    end if;
    new.cierre_por := v_uid;
    new.cierre_por_email := coalesce((select u.email from auth.users u where u.id = v_uid), '');
    new.cierre_at := now();
  elsif new.estado is distinct from 'cerrado' then
    new.cierre_motivo := null;
    new.cierre_por := null;
    new.cierre_por_email := null;
    new.cierre_at := null;
  elsif (new.cierre_motivo, new.cierre_por, new.cierre_por_email, new.cierre_at)
        is distinct from (old.cierre_motivo, old.cierre_por, old.cierre_por_email, old.cierre_at) then
    raise exception 'El motivo del cierre se escribe al cerrar el plan y no se cambia después';
  end if;
  return new;
end $$
$f$;
    revoke all on function public.pm_planes_cierre_guard() from public, anon, authenticated, service_role;
    grant execute on function public.pm_planes_cierre_guard() to service_role;
  end if;
end $d$;

-- 3. Anotar el motivo de una eliminación (la llama el disparador de borrado del 60) ----------------------------------
do $d$ begin
  if to_regprocedure('public.pm_motivo_anotar(text,text,text,text)') is not null then
    execute $f$
create or replace function public.pm_motivo_anotar(p_tabla text, p_registro text, p_plan text, p_descripcion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := pg_catalog.regexp_replace(coalesce(current_setting('pm.motivo_eliminar', true), ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
begin
  if pg_catalog.pg_trigger_depth() = 0 then
    raise exception 'El motivo de una eliminación lo anota la base al eliminar, no se escribe aparte';
  end if;
  if auth.uid() is null or length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
  end if;
  insert into public.pm_motivos (operacion, tabla, registro_id, plan_id, descripcion, motivo, usuario_email)
  values ('eliminar', p_tabla, p_registro, p_plan, left(coalesce(p_descripcion, ''), 300), v_motivo,
          coalesce((select u.email from auth.users u where u.id = auth.uid()), ''));
end $$
$f$;
    revoke all on function public.pm_motivo_anotar(text, text, text, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_motivo_anotar(text, text, text, text) to authenticated, service_role;
  end if;
end $d$;

-- 4. Eliminar plan, hallazgo o acción con motivo (security INVOKER, como en el 60) -----------------------------------
do $d$ begin
  if to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)') is not null then
    execute $f$
create or replace function public.pm_eliminar_con_motivo(p_tipo text, p_id uuid, p_motivo text)
returns void language plpgsql set search_path = '' as $$
declare
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_n int;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_tipo not in ('plan', 'hall', 'acc') then
    raise exception 'Tipo de registro no válido';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres)';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la eliminación admite hasta 1000 caracteres';
  end if;
  perform set_config('pm.motivo_eliminar', v_motivo, true);
  if p_tipo = 'plan' then
    if not exists (select 1 from public.pm_planes where id = p_id) then
      raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
    end if;
    perform public.pm_eliminar_plan(p_id);
  elsif p_tipo = 'hall' then
    delete from public.pm_hallazgos where id = p_id;
    get diagnostics v_n = row_count;
  else
    delete from public.pm_acciones where id = p_id;
    get diagnostics v_n = row_count;
  end if;
  if p_tipo <> 'plan' and v_n = 0 then
    raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
  end if;
  perform set_config('pm.motivo_eliminar', '', true);
end $$
$f$;
    revoke all on function public.pm_eliminar_con_motivo(text, uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_eliminar_con_motivo(text, uuid, text) to authenticated, service_role;
  end if;
end $d$;

-- 5. Corregir un requerimiento (Super administrador, con motivo; script 62) -------------------------------------------
do $d$ begin
  if to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null then
    execute $f$
create or replace function public.corregir_requerimiento(
  p_id uuid, p_radicado text, p_ente_id bigint, p_dependencia_id bigint, p_asunto text,
  p_fecha_radicacion date, p_fecha_limite date, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_rad    text := upper(btrim(coalesce(p_radicado, '')));
  v_asunto text := btrim(coalesce(p_asunto, ''));
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador corrige un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la corrección (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la corrección admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere corregir.';
  end if;
  if r.hist_key is not null then
    raise exception 'Este requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo.';
  end if;
  if length(v_asunto) < 4 then
    raise exception 'Escriba el asunto del requerimiento.';
  end if;
  if p_ente_id is null or not exists (select 1 from public.entes where id = p_ente_id) then
    raise exception 'Elija un ente de control de la lista.';
  end if;
  if p_dependencia_id is null or not exists (select 1 from public.dependencias where id = p_dependencia_id) then
    raise exception 'Elija una dependencia de la lista.';
  end if;
  if p_dependencia_id is distinct from r.dependencia_id
     and not exists (select 1 from public.dependencias where id = p_dependencia_id and activo) then
    raise exception 'La dependencia elegida está inactiva.';
  end if;
  if p_fecha_radicacion is null or p_fecha_limite is null then
    raise exception 'Complete las fechas.';
  end if;
  if p_fecha_radicacion > public.hoy_colombia() then
    raise exception 'La fecha de recibo no puede ser futura.';
  end if;
  if p_fecha_limite < p_fecha_radicacion then
    raise exception 'La fecha de vencimiento no puede ser anterior a la de recibo.';
  end if;
  if (v_rad, p_ente_id, p_dependencia_id, v_asunto, p_fecha_radicacion, p_fecha_limite)
     is not distinct from (r.radicado, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite) then
    raise exception 'No hay cambios para guardar.';
  end if;
  if exists (select 1 from public.requerimientos x where x.hist_key is null and x.radicado = v_rad and x.id <> p_id) then
    raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end if;
  perform set_config('req.corregir', '1', true);
  begin
    update public.requerimientos
       set radicado = v_rad, ente_id = p_ente_id, dependencia_id = p_dependencia_id, asunto = v_asunto,
           fecha_radicacion = p_fecha_radicacion, fecha_limite = p_fecha_limite,
           correccion_motivo = v_motivo, corregido_por = v_uid,
           corregido_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
           corregido_at = now()
     where id = p_id;
  exception
    when check_violation then
      perform set_config('req.corregir', '', true);
      if sqlerrm like '%requerimientos_radicado_fmt%' then
        raise exception 'Radicado inválido. Formatos aceptados: 2026EE004812, E-2026-123456 o 16 dígitos seguidos.';
      end if;
      raise;
    when unique_violation then
      perform set_config('req.corregir', '', true);
      raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end;
  perform set_config('req.corregir', '', true);
end $$
$f$;
    revoke all on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from public, anon, authenticated, service_role;
    grant execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) to authenticated, service_role;
  end if;
end $d$;

-- 6. Reabrir un requerimiento (Super administrador, con motivo; script 63) --------------------------------------------
do $d$ begin
  if to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null then
    execute $f$
create or replace function public.reabrir_requerimiento(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador reabre un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la reapertura (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la reapertura admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere reabrir.';
  end if;
  if r.estado is distinct from 'cerrado' then
    raise exception 'Este requerimiento no está cerrado: no hay nada que reabrir.';
  end if;
  perform set_config('req.interno', '1', true);
  perform set_config('req.reabrir', '1', true);
  update public.requerimientos
     set estado = 'abierto', orfeo_salida = null, fecha_cierre = null, soporte_path = null, soporte_hash = null,
         reapertura_motivo = v_motivo, reabierto_por = v_uid,
         reabierto_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
         reabierto_at = now()
   where id = p_id;
  perform set_config('req.interno', '', true);
  perform set_config('req.reabrir', '', true);
end $$
$f$;
    revoke all on function public.reabrir_requerimiento(uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.reabrir_requerimiento(uuid, text) to authenticated, service_role;
  end if;
end $d$;

-- 7. La tabla pm_motivos rechaza también un motivo de solo espacios en blanco ---------------------------------------
-- Se agrega validada si ninguna fila la incumple; si alguna la incumple, «not valid» (vale para las filas nuevas y no toca
-- las viejas; la lectura previa las cuenta). La restricción del 60 (pm_motivos_motivo_check) se conserva.
do $d$
declare
  v_malas int;
begin
  if to_regclass('public.pm_motivos') is not null
     and not exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
                       and conname = 'pm_motivos_motivo_con_texto') then
    select count(*) into v_malas from public.pm_motivos
     where length(pg_catalog.regexp_replace(motivo,
             '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
           not between 10 and 1000;
    execute 'alter table public.pm_motivos add constraint pm_motivos_motivo_con_texto check (length(pg_catalog.regexp_replace(motivo, '
      || quote_literal('^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$')
      || ', '''', ''g'')) between 10 and 1000)' || case when v_malas > 0 then ' not valid' else '' end;
  end if;
end $d$;

-- 8. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select * from (values
      ('public.pm_planes_cierre_guard()', '1f191740296161b9c29e4478a8143220'),
      ('public.pm_motivo_anotar(text,text,text,text)', 'a58e2aecfe06a4d431e4164020445296'),
      ('public.pm_eliminar_con_motivo(text,uuid,text)', '43192cea56faa14c559628c93688ac05'),
      ('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', '015767e5e14c0c352a622f25b5079042'),
      ('public.reabrir_requerimiento(uuid,text)', 'cd1761760d00fcd2a7f1dfda5ec8510a')
    ) as x(firma, nueva)
  loop
    if to_regprocedure(f.firma) is not null
       and (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
              from pg_proc where oid = to_regprocedure(f.firma)) <> f.nueva then
      raise exception '% no quedó como la de este script. Se deshace todo.', f.firma;
    end if;
    if to_regprocedure(f.firma) is not null and has_function_privilege('anon', f.firma, 'execute') then
      raise exception 'anon puede ejecutar %. Se deshace todo.', f.firma;
    end if;
  end loop;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '1f191740296161b9c29e4478a8143220'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_planes_cierre_guard()')), false)
    and not has_function_privilege('authenticated', 'public.pm_planes_cierre_guard()', 'execute')               as cierre_plan,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'a58e2aecfe06a4d431e4164020445296'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_motivo_anotar(text,text,text,text)')), false)
    and not has_function_privilege('anon', 'public.pm_motivo_anotar(text,text,text,text)', 'execute')          as anotar_motivo,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '43192cea56faa14c559628c93688ac05'
                   and not prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)')), false)
    and has_function_privilege('authenticated', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')         as eliminar_con_motivo,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '015767e5e14c0c352a622f25b5079042'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)')), false)
    and has_function_privilege('authenticated', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
    and not has_function_privilege('anon', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
                                                                                                                    as corregir_requerimiento,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'cd1761760d00fcd2a7f1dfda5ec8510a'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.reabrir_requerimiento(uuid,text)')), false)
    and has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.reabrir_requerimiento(uuid,text)', 'execute')               as reabrir_requerimiento,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid in (to_regprocedure('public.pm_planes_cierre_guard()'),
                               to_regprocedure('public.pm_motivo_anotar(text,text,text,text)'),
                               to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)'),
                               to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)'),
                               to_regprocedure('public.reabrir_requerimiento(uuid,text)'))
                 and a.grantee = 0)                                                                             as public_no_ejecuta,
  exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
            and conname = 'pm_motivos_motivo_con_texto' and position('u205f' in pg_get_constraintdef(oid)) > 0)
    and exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
            and conname = 'pm_motivos_motivo_check')                                                            as restriccion_motivos;

-- >>>>>>>>>>>>>>>>>>>> 66_avisos_requerimientos.sql <<<<<<<<<<<<<<<<<<<<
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

-- >>>>>>>>>>>>>>>>>>>> 68_avisos_solo_control_interno.sql <<<<<<<<<<<<<<<<<<<<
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

-- >>>>>>>>>>>>>>>>>>>> 69_copia_ci_vencidos.sql <<<<<<<<<<<<<<<<<<<<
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

-- >>>>>>>>>>>>>>>>>>>> 70_cerrar_con_radicado_orfeo.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 70 · Cerrar requerimientos con el NÚMERO DE RADICADO DE RESPUESTA de ORFEO, sin PDF: solo el Super administrador,
--      con MOTIVO escrito, uno o varios en un solo paso (todo o nada)
-- (decisión de Erika del 29-dic-2026: «necesito que sea sencillo»; diseño en docs/backend/SCRIPT_70.md)
--
--   Antes: un requerimiento solo se cerraba con cerrar_requerimiento (47:108-154), que exige el PDF de la respuesta
--          subido por la misma cuenta. Para cerrar decenas de requerimientos viejos que en ORFEO YA tienen radicado de
--          respuesta había que descargar y subir un PDF por cada uno.
--   Ahora:
--     A · Función NUEVA public.revisar_cierre_orfeo(lineas) (solo lee): para cada línea {entrada | id, salida, fecha}
--         busca el requerimiento ABIERTO (por su id o por el ORFEO de entrada: el 2.º campo de hist_key, 12:57-58, o
--         el radicado de uno registrado en la app) y dice si se puede cerrar o por qué no: no_encontrado, ya_cerrado,
--         ambiguo (más de un abierto con ese ORFEO de entrada), salida_mal_escrita (el radicado de respuesta debe tener
--         de 10 a 20 dígitos, la misma regla de requerimientos_cierre_ok, 01:112-116, y de cerrar_requerimiento,
--         47:127), salida_usada (ya está en otro requerimiento: regla única requerimientos_orfeo_unq, 01:109),
--         salida_repetida o repetido (dos líneas con la misma respuesta o el mismo requerimiento), fecha_invalida e
--         incompleta. Devuelve también radicado, ente, dependencia, asunto y vigencia para la vista previa.
--     B · Función NUEVA public.cerrar_con_orfeo(lineas, motivo): exige que TODAS las líneas estén «lista» (si una no lo
--         está, no cierra ninguna: una sola transacción) y cierra cada requerimiento con estado 'cerrado',
--         orfeo_salida = el radicado de respuesta, fecha_cierre = la fecha de la línea o, si no trae, hoy en Colombia
--         (hoy_colombia, 22) y SIN PDF (soporte_path y soporte_hash vacíos). Devuelve cuántos y cuáles cerró.
--         Las dos: security definer, search_path vacío, grant execute a authenticated (regla del 55). Exigen Super
--         administrador ACTIVO y con su código de verificación (current_rol() = 'admin', script 27). El motivo, de 10 a
--         1000 caracteres, se recorta quitando todo espacio en blanco de los lados (la misma lista del 65). Hasta 200
--         líneas por llamada. TAMBIÉN se pueden ejecutar SIN usuario (SQL Editor o conector de Supabase, como postgres o
--         service_role), igual que el 57: sin revisar el rol, pero con el mismo motivo obligatorio; la auditoría queda
--         como «sistema», cierre_orfeo_por vacío, cierre_orfeo_por_email = 'sistema' y un evento 'script-70' en
--         eventos_sistema con cuántos y cuáles cerró. Por la API sin usuario (authenticated o anon) se rechazan.
--     C · Columnas NUEVAS en requerimientos, nulas (los requerimientos de hoy no cambian): cierre_orfeo_motivo,
--         cierre_orfeo_por, cierre_orfeo_por_email y cierre_orfeo_at. Las llena la base al cerrar así. La auditoría
--         encadenada (audit_trigger del 41) guarda en el MISMO registro el antes y el después de cada dato que cambia
--         (estado, ORFEO de salida, fecha de cierre) y el motivo con quién lo escribió.
--     D · Disparador NUEVO trg_req_z70_cierre_orfeo (antes de insertar o actualizar): con usuario, esas cuatro columnas
--         solo cambian por la función (marca req.cerrar_orfeo durante su update). Al registrar uno nuevo quedan vacías
--         aunque la app mande otra cosa. Sin usuario (SQL Editor, tareas del servidor), igual que antes.
--     E · SIN RADICADO DE SALIDA (decisión de Erika del 30-dic-2026): un requerimiento respondido en ORFEO como ANEXO,
--         sin radicado de salida, se cierra en el mismo lote con salida = 'SIN_RADICADO' y una NOTA propia por línea
--         (obligatoria, de 10 a 1000 caracteres; p. ej. «Respondido en ORFEO como anexo, sin radicado de salida»). Queda
--         orfeo_salida NULO y la nota en la columna NUEVA cierre_orfeo_nota (y en la auditoría). No hace falta cambiar
--         la regla requerimientos_cierre_ok (01:112-116): con orfeo_salida nulo su comparación da NULL y PostgreSQL
--         acepta un CHECK que da NULL, así que NUNCA rechazó un cerrado sin radicado (hueco de la 01, comprobado en
--         PGlite). Para que ese hueco no quede abierto, la guarda del 70 (D) rechaza, para todos y también desde el SQL
--         Editor, dejar un requerimiento cerrado sin radicado de salida y sin nota. No borra ni quita nada: se puede
--         ejecutar con el conector.
--   La carga del Excel NO reabre ni pisa un requerimiento cerrado así: cargar_historico (58:93-108) solo retira los
--   ABIERTOS que el Excel ya no trae y sembrar_desde_historico (64) solo agrega los que no tienen hist_key en la app; uno
--   cerrado conserva su hist_key y su cierre (lo prueba tests/cerrar-con-orfeo-70.test.mjs).
--   Reabrir (63) funciona igual con uno cerrado así: deja vacíos estado, ORFEO y fecha; estas columnas quedan como la
--   última vez (como las de la reapertura, 63:28-29) y la auditoría guarda el resto.
--   Qué NO cambia: las políticas, cerrar_requerimiento (el cierre con PDF sigue igual para todos los roles), la guarda
--   del 39 (sigue rechazando toda escritura directa del cierre; la función la pasa con la marca req.interno, como
--   cerrar y reabrir), la del 62 y la del 63 (no se toca ninguno de sus datos), la vista v_requerimientos, la copia de
--   seguridad (requerimientos ya va completa) y los datos.
--
-- Protección: revisa que existan requerimientos, entes, dependencias y audit_log, current_rol, hoy_colombia, audit_trigger
-- con trg_audit_req activo y req_cierre_guard (la del 39, con la marca req.interno) con su disparador activo; que, si ya
-- existen, las columnas sean de este script y el disparador trg_req_z70_cierre_orfeo llame a la guarda de este script. Si
-- algo no coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Requiere: 01 a 39, con el 17 (va bien con o sin 24, 37, 62 y 63). Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_70.sql. Reversa: supabase/consultas/deshacer_70.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.audit_log') is null
     or to_regclass('public.entes') is null or to_regclass('public.dependencias') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regclass('public.eventos_sistema') is null then
    raise exception 'Falta la tabla eventos_sistema del script 17. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.hoy_colombia()') is null
     or to_regprocedure('public.audit_trigger()') is null or to_regprocedure('public.req_cierre_guard()') is null then
    raise exception 'Faltan funciones de los scripts 01, 22, 27 o 39. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La auditoría de requerimientos (trg_audit_req, script 01) no está activa. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.req_cierre_guard()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La guarda del cierre (trg_req_cierre_guard, script 39) no está activa. No se cambió nada.';
  end if;
  if position('req.interno' in (select prosrc from pg_proc where oid = 'public.req_cierre_guard()'::regprocedure)) = 0 then
    raise exception 'La guarda del cierre no es la del script 39 (no reconoce la marca req.interno). No se cambió nada.';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
                   and conname = 'requerimientos_orfeo_unq' and contype = 'u') then
    raise exception 'Falta la regla única del ORFEO de salida (requerimientos_orfeo_unq, script 01). No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'requerimientos'
                and ((column_name = 'cierre_orfeo_motivo' and data_type <> 'text')
                  or (column_name = 'cierre_orfeo_por' and data_type <> 'uuid')
                  or (column_name = 'cierre_orfeo_por_email' and data_type <> 'text')
                  or (column_name = 'cierre_orfeo_at' and data_type <> 'timestamp with time zone')
                  or (column_name = 'cierre_orfeo_nota' and data_type <> 'text'))) then
    raise exception 'requerimientos ya tiene una columna del cierre con ORFEO con otro tipo. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
                   and conname = 'requerimientos_cierre_ok' and contype = 'c') then
    raise exception 'Falta la regla del cierre (requerimientos_cierre_ok, script 01). No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
               and tgfoid <> coalesce(to_regprocedure('public.req_cierre_orfeo_guard()'), 0)) then
    raise exception 'Ya existe un disparador trg_req_z70_cierre_orfeo que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. C · columnas del cierre con ORFEO (nulas: los requerimientos de hoy no cambian) --------------------------------
alter table public.requerimientos add column if not exists cierre_orfeo_motivo text;
alter table public.requerimientos add column if not exists cierre_orfeo_por uuid;
alter table public.requerimientos add column if not exists cierre_orfeo_por_email text;
alter table public.requerimientos add column if not exists cierre_orfeo_at timestamptz;
alter table public.requerimientos add column if not exists cierre_orfeo_nota text;
comment on column public.requerimientos.cierre_orfeo_nota is 'Nota propia de la línea en «Cerrar con ORFEO»; obligatoria si se cerró SIN radicado de salida (respondido como anexo; script 70).';
comment on column public.requerimientos.cierre_orfeo_motivo is 'Por qué se cerró con el radicado ORFEO de respuesta y sin PDF (obligatorio; script 70). Las anteriores quedan en la auditoría.';
comment on column public.requerimientos.cierre_orfeo_por is 'Quién lo cerró con el radicado ORFEO de respuesta, sin PDF (lo anota la base; script 70).';
comment on column public.requerimientos.cierre_orfeo_at is 'Cuándo se cerró con el radicado ORFEO de respuesta, sin PDF (lo anota la base; script 70).';

-- 3. D · guarda: las columnas del cierre con ORFEO solo cambian por la función (NO la llama nadie a mano) ----------
create or replace function public.req_cierre_orfeo_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- E · para TODOS (también el SQL Editor): un cerrado sin radicado de salida lleva nota (tapa el hueco de la regla 01)
  if new.estado = 'cerrado' and new.orfeo_salida is null
     and pg_catalog.length(pg_catalog.btrim(coalesce(new.cierre_orfeo_nota, ''))) = 0 then
    raise exception 'Un requerimiento cerrado sin radicado ORFEO de salida debe tener la nota del cierre (respondido como anexo). No se guardó.';
  end if;
  if auth.uid() is null or coalesce(current_setting('req.cerrar_orfeo', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.cierre_orfeo_motivo := null;
    new.cierre_orfeo_por := null;
    new.cierre_orfeo_por_email := null;
    new.cierre_orfeo_at := null;
    new.cierre_orfeo_nota := null;
    return new;
  end if;
  if (new.cierre_orfeo_motivo, new.cierre_orfeo_por, new.cierre_orfeo_por_email, new.cierre_orfeo_at, new.cierre_orfeo_nota)
     is distinct from
     (old.cierre_orfeo_motivo, old.cierre_orfeo_por, old.cierre_orfeo_por_email, old.cierre_orfeo_at, old.cierre_orfeo_nota) then
    raise exception 'Un requerimiento se cierra sin PDF solo con «Cerrar con ORFEO», que exige el motivo. Si la pantalla no lo ofrece, recargue la aplicación.';
  end if;
  return new;
end $$;
revoke all on function public.req_cierre_orfeo_guard() from public, anon, authenticated, service_role;
grant execute on function public.req_cierre_orfeo_guard() to service_role;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_z70_cierre_orfeo before insert or update on public.requerimientos
      for each row execute function public.req_cierre_orfeo_guard();
  end if;
end $$;
alter table public.requerimientos enable trigger trg_req_z70_cierre_orfeo;

-- 4. A · revisar la lista (solo lee; Super administrador) ---------------------------------------------------------
create or replace function public.revisar_cierre_orfeo(p_lineas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hoy      date;
  v_lineas   jsonb := '[]'::jsonb;
  v_ids      uuid[] := '{}';
  v_salidas  text[] := '{}';
  v_validas  int := 0;
  v_sin_rad  int := 0;
  v_nota     text;
  v_sin      boolean;
  e          jsonb;
  i          int;
  v_ent      text;
  v_idtxt    text;
  v_sal      text;
  v_ftxt     text;
  v_fecha    date;
  v_estado   text;
  v_detalle  text;
  v_total    int;
  v_abiertos int;
  r          public.requerimientos%rowtype;
  v_ente     text;
  v_dep      text;
begin
  -- Sin usuario (SQL Editor o conector, como postgres o service_role; script 57): se permite. Con el rol de la API
  -- (authenticated o anon) y sin usuario, no.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador cierra requerimientos con el radicado ORFEO (con su código de verificación).';
  end if;
  if p_lineas is null or pg_catalog.jsonb_typeof(p_lineas) <> 'array' or pg_catalog.jsonb_array_length(p_lineas) = 0 then
    raise exception 'Pegue al menos una línea con el ORFEO de entrada y el radicado de respuesta.';
  end if;
  if pg_catalog.jsonb_array_length(p_lineas) > 200 then
    raise exception 'Se pueden cerrar hasta 200 requerimientos por vez.';
  end if;
  v_hoy := public.hoy_colombia();

  for e, i in select x.v, x.n::int from pg_catalog.jsonb_array_elements(p_lineas) with ordinality as x(v, n) loop
    v_estado := 'lista';
    v_detalle := '';
    r := null;
    v_ente := null;
    v_dep := null;
    v_fecha := null;
    if pg_catalog.jsonb_typeof(e) is distinct from 'object' then
      e := '{}'::jsonb;
    end if;
    v_ent := pg_catalog.btrim(coalesce(e ->> 'entrada', ''));
    v_idtxt := pg_catalog.btrim(coalesce(e ->> 'id', ''));
    v_sal := pg_catalog.btrim(coalesce(e ->> 'salida', ''));
    v_ftxt := pg_catalog.btrim(coalesce(e ->> 'fecha', ''));
    v_nota := pg_catalog.regexp_replace(coalesce(e ->> 'nota', ''), '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
    -- Respondido como anexo, sin radicado de salida (E): salida = 'SIN_RADICADO' y nota obligatoria
    v_sin := pg_catalog.upper(v_sal) = 'SIN_RADICADO';

    -- El requerimiento: por su id o por el ORFEO de entrada
    if v_idtxt <> '' then
      if v_idtxt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_estado := 'no_encontrado';
        v_detalle := 'No existe el requerimiento.';
      else
        select * into r from public.requerimientos q where q.id = v_idtxt::uuid;
        if not found then
          v_estado := 'no_encontrado';
          v_detalle := 'No existe el requerimiento.';
        elsif r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    elsif v_ent = '' or v_sal = '' then
      v_estado := 'incompleta';
      v_detalle := 'Falta el ORFEO de entrada o el radicado de respuesta.';
    else
      -- El 2.º campo de hist_key puede traer DOS ORFEO de entrada separados por « - » (p. ej. «<orfeo1> - <orfeo2>»):
      -- se compara con cada uno, no con el campo entero. Si el ORFEO está en más de un abierto, la línea es «ambiguo».
      select count(*), count(*) filter (where q.estado = 'abierto') into v_total, v_abiertos
        from public.requerimientos q
       where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
          or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent));
      if v_total = 0 then
        v_estado := 'no_encontrado';
        v_detalle := 'No hay ningún requerimiento con el ORFEO de entrada ' || v_ent || '.';
      elsif v_abiertos > 1 then
        v_estado := 'ambiguo';
        v_detalle := 'Hay ' || v_abiertos || ' requerimientos abiertos con ese ORFEO de entrada: ciérrelos uno por uno desde su detalle.';
      else
        select * into r from public.requerimientos q
         where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
            or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent))
         order by (q.estado = 'abierto') desc, q.fecha_cierre desc nulls last
         limit 1;
        if r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    end if;

    if r.id is not null then
      select x.nombre into v_ente from public.entes x where x.id = r.ente_id;
      select x.nombre into v_dep from public.dependencias x where x.id = r.dependencia_id;
    end if;

    -- El radicado de respuesta y la fecha
    if v_estado = 'lista' then
      if v_sal = '' then
        v_estado := 'incompleta';
        v_detalle := 'Falta el radicado de respuesta.';
      elsif not v_sin and v_sal !~ '^[0-9]{10,20}$' then
        v_estado := 'salida_mal_escrita';
        v_detalle := 'El radicado de respuesta debe tener entre 10 y 20 dígitos, sin letras ni espacios (o SIN_RADICADO con una nota).';
      elsif v_sin and pg_catalog.length(v_nota) < 10 then
        v_estado := 'nota_faltante';
        v_detalle := 'Sin radicado de salida hace falta una nota de la línea (mínimo 10 caracteres), p. ej. «Respondido en ORFEO como anexo».';
      elsif pg_catalog.length(v_nota) > 1000 then
        v_estado := 'nota_faltante';
        v_detalle := 'La nota de la línea admite hasta 1000 caracteres.';
      elsif r.id = any (v_ids) then
        v_estado := 'repetido';
        v_detalle := 'Este requerimiento ya está en otra línea de la lista.';
      elsif not v_sin and v_sal = any (v_salidas) then
        v_estado := 'salida_repetida';
        v_detalle := 'Ese radicado de respuesta ya está en otra línea de la lista.';
      elsif not v_sin and exists (select 1 from public.requerimientos q where q.orfeo_salida = v_sal and q.id <> r.id) then
        v_estado := 'salida_usada';
        v_detalle := 'Ese radicado de respuesta ya cerró otro requerimiento.';
      elsif v_ftxt <> '' then
        if v_ftxt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
          v_estado := 'fecha_invalida';
          v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
        else
          begin
            v_fecha := v_ftxt::date;
          exception when others then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
          end;
          if v_estado = 'lista' and v_fecha > v_hoy then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser futura.';
          elsif v_estado = 'lista' and v_fecha < r.fecha_radicacion then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser anterior a la de recibo.';
          end if;
        end if;
      elsif v_hoy < r.fecha_radicacion then
        v_estado := 'fecha_invalida';
        v_detalle := 'La fecha de recibo es posterior a hoy: escriba la fecha de respuesta.';
      end if;
    end if;

    if v_estado = 'lista' then
      v_validas := v_validas + 1;
      v_ids := v_ids || r.id;
      if v_sin then
        v_sin_rad := v_sin_rad + 1;
      else
        v_salidas := v_salidas || v_sal;
      end if;
    end if;
    v_lineas := v_lineas || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', i, 'entrada', v_ent, 'salida', case when v_sin then null else v_sal end, 'sin_radicado', v_sin,
      'nota', nullif(v_nota, ''), 'fecha', coalesce(v_fecha, case when v_estado = 'lista' then v_hoy end),
      'estado', v_estado, 'detalle', v_detalle, 'id', r.id, 'radicado', r.radicado, 'vigencia', r.vigencia,
      'ente', v_ente, 'dependencia', v_dep, 'asunto', r.asunto));
  end loop;

  return pg_catalog.jsonb_build_object('revisadas', pg_catalog.jsonb_array_length(p_lineas), 'validas', v_validas,
                                       'sin_radicado', v_sin_rad, 'hoy', v_hoy, 'lineas', v_lineas);
end $$;
revoke all on function public.revisar_cierre_orfeo(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.revisar_cierre_orfeo(jsonb) to authenticated, service_role;

-- 5. B · cerrar con ORFEO (Super administrador, con motivo; todo o nada) ------------------------------------------
create or replace function public.cerrar_con_orfeo(p_lineas jsonb, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_email  text;
  v_rev    jsonb;
  l        jsonb;
  v_estado text;
  v_n      int := 0;
  v_sin    int := 0;
  v_out    jsonb := '[]'::jsonb;
begin
  -- Sin usuario: como en revisar_cierre_orfeo (SQL Editor o conector sí; la API sin usuario no). La auditoría lo anota
  -- como «sistema» (audit_trigger, 41) y queda un evento 'script-70' en eventos_sistema con lo que se cerró.
  if v_uid is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador cierra requerimientos con el radicado ORFEO (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo del cierre con ORFEO admite hasta 1000 caracteres.';
  end if;
  v_rev := public.revisar_cierre_orfeo(p_lineas);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    if l ->> 'estado' <> 'lista' then
      raise exception 'Línea % (%): %. No se cerró ninguno.', l ->> 'linea',
        coalesce(nullif(l ->> 'entrada', ''), l ->> 'radicado', 'sin ORFEO'), pg_catalog.rtrim(l ->> 'detalle', '.');
    end if;
  end loop;
  v_email := case when v_uid is null then 'sistema' else coalesce((select u.email from auth.users u where u.id = v_uid), '') end;

  perform set_config('req.interno', '1', true);
  perform set_config('req.cerrar_orfeo', '1', true);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    -- Se vuelve a mirar con el candado de la fila: otra sesión pudo cerrarlo entre la revisión y aquí
    select q.estado into v_estado from public.requerimientos q where q.id = (l ->> 'id')::uuid for update;
    if v_estado is distinct from 'abierto' then
      raise exception 'Línea % (%): otra persona acaba de cerrarlo. No se cerró ninguno.', l ->> 'linea', l ->> 'radicado';
    end if;
    begin
      update public.requerimientos
         set estado = 'cerrado', orfeo_salida = l ->> 'salida', fecha_cierre = (l ->> 'fecha')::date,
             cierre_orfeo_nota = l ->> 'nota',
             soporte_path = null, soporte_hash = null,
             cierre_orfeo_motivo = v_motivo, cierre_orfeo_por = v_uid, cierre_orfeo_por_email = v_email,
             cierre_orfeo_at = now()
       where id = (l ->> 'id')::uuid;
    exception when unique_violation then
      raise exception 'Línea %: el radicado ORFEO % ya fue registrado en otro requerimiento. No se cerró ninguno.',
        l ->> 'linea', l ->> 'salida';
    end;
    v_n := v_n + 1;
    if (l ->> 'sin_radicado')::boolean then
      v_sin := v_sin + 1;
    end if;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', (l ->> 'linea')::int, 'id', l ->> 'id', 'radicado', l ->> 'radicado', 'entrada', l ->> 'entrada',
      'salida', l ->> 'salida', 'sin_radicado', (l ->> 'sin_radicado')::boolean, 'nota', l ->> 'nota', 'fecha', l ->> 'fecha'));
  end loop;
  perform set_config('req.interno', '', true);
  perform set_config('req.cerrar_orfeo', '', true);
  if v_uid is null then
    insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
    values ('script-70', 'info', 'Cerrados ' || v_n || ' requerimiento(s) con ORFEO, sin PDF (' || v_sin || ' sin radicado de salida)',
            pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'motivo', v_motivo, 'requerimientos', v_out), 'sistema');
  end if;
  return pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'requerimientos', v_out);
end $$;
revoke all on function public.cerrar_con_orfeo(jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.cerrar_con_orfeo(jsonb, text) to authenticated, service_role;

-- 6. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""'])
     or not exists (select 1 from pg_proc where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""']) then
    raise exception 'cerrar_con_orfeo o revisar_cierre_orfeo no quedaron security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.revisar_cierre_orfeo(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.req_cierre_orfeo_guard()', 'execute') then
    raise exception 'Permisos de ejecución inesperados. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('cierre_orfeo_motivo', 'cierre_orfeo_por', 'cierre_orfeo_por_email', 'cierre_orfeo_at',
                          'cierre_orfeo_nota')) = 5                       as columnas_cierre_orfeo,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)
    and has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
    and not has_function_privilege('anon', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')                as funcion_cerrar,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure)
    and has_function_privilege('authenticated', 'public.revisar_cierre_orfeo(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.revisar_cierre_orfeo(jsonb)', 'execute')                 as funcion_revisar,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = 'public.req_cierre_orfeo_guard()'::regprocedure and tgenabled in ('O', 'A'))        as guarda_activa,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.req_cierre_orfeo_guard()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.req_cierre_orfeo_guard()', 'execute')         as guarda_sin_execute,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid,text,date,text,text)', 'execute')
                                                                                                         as cierre_y_auditoria_siguen;

-- >>>>>>>>>>>>>>>>>>>> 71_conectar_con_orfeo.sql <<<<<<<<<<<<<<<<<<<<
-- =====================================================================
-- 71 · «Conectar con ORFEO»: el Super administrador o Control Interno PIDEN una revisión de los requerimientos abiertos
--      en ORFEO, y Control Interno también puede «Cerrar con ORFEO»
-- (pedido de Erika del 30-dic-2026; diseño en docs/backend/SCRIPT_71.md)
--
--   Antes: la revisión en ORFEO la pedía Erika en la conversación con el asistente y nadie más la veía. «Cerrar con
--          ORFEO» (70) era solo del Super administrador (70:195-196, :368-369).
--   Por qué así: la aplicación NO se conecta a ORFEO (no hay acceso oficial; la solicitud a DATIC está en
--          docs/datic/SOLICITUD_DATIC_CONSULTA_ORFEO.md). La revisión la hace el asistente (Claude) en el equipo de la
--          administradora, con su cuenta de ORFEO abierta en el navegador. La base solo guarda la SOLICITUD y su resultado.
--   Ahora:
--     A · Tabla NUEVA public.orfeo_solicitudes: quién pidió la revisión (cuenta, correo y rol), cuándo, su estado
--         (pendiente → en_curso → terminada o fallida), cuándo empezó y terminó, cuántos requerimientos se revisaron y
--         cuántos se cerraron, y una nota. RLS activo; la LEEN solo el Super administrador (con su código: current_rol(),
--         27) y Control Interno; NADIE la escribe directo por la API (sin permisos de escritura ni políticas de escritura):
--         solo por las funciones de abajo. Índice único parcial: a lo sumo UNA solicitud pendiente o en curso a la vez.
--         Auditoría encadenada (audit_trigger, 41) de cada alta y cada cambio de estado.
--     B · Función NUEVA public.solicitar_revision_orfeo() (security definer): con sesión de Super administrador (con su
--         código) o de Control Interno, deja una solicitud «pendiente». Si ya hay una pendiente o en curso, NO crea otra:
--         devuelve esa (con nueva = false). Otros roles, cuentas inactivas y sin sesión: rechazados. Ejecutable por
--         authenticated (regla del 55).
--     C · Funciones NUEVAS del asistente public.tomar_solicitud_orfeo() y public.terminar_solicitud_orfeo(id, revisados,
--         cerrados, nota, estado): SOLO sin usuario (SQL Editor o conector de Supabase, como postgres, o service_role; el
--         mismo criterio que cerrar_con_orfeo en el 70: auth.uid() nulo y rol distinto de authenticated y anon). Tomar pasa
--         la pendiente a «en_curso» (o devuelve la que ya está en curso, para retomar); terminar la deja «terminada» con
--         las cifras o «fallida» con una nota obligatoria. Sin permiso de ejecución para la app.
--     D · revisar_cierre_orfeo y cerrar_con_orfeo (70) se reponen IGUALES salvo el rol: además del Super administrador,
--         Control Interno. Mismo motivo obligatorio (10 a 1000 caracteres), mismas validaciones, todo o nada y la misma
--         auditoría (cierre_orfeo_por = quien cerró, con su correo).
--     E · Copia de seguridad: respaldo_lote (la del 66) admite también orfeo_solicitudes, como hicieron el 60 y el 66
--         (AD-43: toda tabla de la base va en la copia). Después del 71 se vuelve a desplegar la función respaldo
--         (supabase/functions/respaldo/index.ts), que ya la incluye; si la función se despliega antes, la copia sale con
--         el aviso «Copia SIN orfeo_solicitudes». Si respaldo_lote no es la del 66, la parte E no se hace y la
--         verificación final lo dice (copia_con_solicitudes en false).
--   Qué NO cambia: las columnas y la guarda del 70 (trg_req_z70_cierre_orfeo), cerrar_requerimiento (con PDF), las
--   políticas de requerimientos y los datos.
--   Si se vuelve a ejecutar el 70, se vuelve a ejecutar el 71 después (el 70 repone sus funciones solo para el Super
--   administrador).
--
-- Protección: revisa que existan requerimientos, audit_log, current_rol, hoy_colombia y audit_trigger; que
-- revisar_cierre_orfeo y cerrar_con_orfeo sean las del 70 o ya las de este script (huella del código sin comentarios ni
-- espacios), security definer y con search_path vacío; y que, si ya existe, orfeo_solicitudes sea la de este script. Si
-- algo no coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Requiere: 01 a 41 y el 70. Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_71.sql. Reversa: supabase/consultas/deshacer_71.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  f record;
  v_huella text;
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.audit_log') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.hoy_colombia()') is null
     or to_regprocedure('public.audit_trigger()') is null then
    raise exception 'Faltan funciones de los scripts 01, 22 o 27. No se cambió nada.';
  end if;
  for f in
    select * from (values
      ('public.revisar_cierre_orfeo(jsonb)', '154e18e4762152305f7d9caec2c93cae', 'ec69f07f27e6141fe4925620af305831'),
      ('public.cerrar_con_orfeo(jsonb,text)', '2fcd185e91a71a40f78a43236d351651', 'be155f4b424e5c1e9fecf86df18941a5')
    ) as x(firma, origen, nueva)
  loop
    if to_regprocedure(f.firma) is null then
      raise exception 'Falta % (script 70). Ejecute primero el 70. No se cambió nada.', f.firma;
    end if;
    select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
      from pg_proc where oid = to_regprocedure(f.firma);
    if v_huella not in (f.origen, f.nueva) then
      raise exception '% no es la del script 70 ni la de este (huella %). No se cambió nada.', f.firma, v_huella;
    end if;
    if not (select prosecdef from pg_proc where oid = to_regprocedure(f.firma))
       or (select proconfig from pg_proc where oid = to_regprocedure(f.firma)) is distinct from array['search_path=""'] then
      raise exception '% no tiene la seguridad o el search_path esperados. No se cambió nada.', f.firma;
    end if;
  end loop;
  if to_regclass('public.orfeo_solicitudes') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'orfeo_solicitudes'
             and (column_name, data_type) in (('id', 'bigint'), ('pedido_por', 'uuid'), ('pedido_por_email', 'text'),
                   ('rol', 'text'), ('pedido_at', 'timestamp with time zone'), ('estado', 'text'),
                   ('iniciada_at', 'timestamp with time zone'), ('terminada_at', 'timestamp with time zone'),
                   ('revisados', 'integer'), ('cerrados', 'integer'), ('nota', 'text'))) <> 11 then
    raise exception 'Ya existe una tabla public.orfeo_solicitudes que no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
               and tgrelid = coalesce(to_regclass('public.orfeo_solicitudes'), 0)
               and tgfoid <> 'public.audit_trigger()'::regprocedure) then
    raise exception 'Ya existe un disparador trg_audit_orfeo_solicitudes que no es el de la auditoría. No se cambió nada.';
  end if;
end $$;

-- 2. A · la tabla de solicitudes ------------------------------------------------------------------------------------
create table if not exists public.orfeo_solicitudes (
  id               bigint generated always as identity primary key,
  pedido_por       uuid,
  pedido_por_email text not null default '',
  rol              text not null,
  pedido_at        timestamptz not null default now(),
  estado           text not null default 'pendiente',
  iniciada_at      timestamptz,
  terminada_at     timestamptz,
  revisados        integer,
  cerrados         integer,
  nota             text,
  constraint orfeo_solicitudes_estado_ok check (estado in ('pendiente', 'en_curso', 'terminada', 'fallida')),
  constraint orfeo_solicitudes_rol_ok check (rol in ('admin', 'control_interno')),
  constraint orfeo_solicitudes_cifras_ok check ((revisados is null or revisados >= 0) and (cerrados is null or cerrados >= 0)
                                                and (revisados is null or cerrados is null or cerrados <= revisados)),
  constraint orfeo_solicitudes_nota_ok check (nota is null or length(nota) <= 2000)
);
comment on table public.orfeo_solicitudes is 'Solicitudes de «Conectar con ORFEO» (script 71): las pide el Super administrador o Control Interno; las atiende el asistente con la cuenta de ORFEO abierta en el equipo de la administradora. La app no se conecta a ORFEO.';
create unique index if not exists orfeo_solicitudes_una_activa on public.orfeo_solicitudes ((true))
  where estado in ('pendiente', 'en_curso');
create index if not exists idx_orfeo_solicitudes_pedido on public.orfeo_solicitudes (pedido_at desc);
alter table public.orfeo_solicitudes enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes'
                   and policyname = 'orfeo_solicitudes_leer') then
    create policy orfeo_solicitudes_leer on public.orfeo_solicitudes for select to authenticated
      using ((select public.current_rol()) in ('admin', 'control_interno'));
  end if;
end $$;
revoke all on public.orfeo_solicitudes from public, anon, authenticated;
grant select on public.orfeo_solicitudes to authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
                   and tgrelid = 'public.orfeo_solicitudes'::regclass) then
    create trigger trg_audit_orfeo_solicitudes after insert or update or delete on public.orfeo_solicitudes
      for each row execute function public.audit_trigger();
  end if;
end $$;
alter table public.orfeo_solicitudes enable trigger trg_audit_orfeo_solicitudes;

-- 3. B · pedir la revisión (Super administrador con su código, o Control Interno) -----------------------------------
create or replace function public.solicitar_revision_orfeo()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rol text;
  r     public.orfeo_solicitudes%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  v_rol := public.current_rol();
  if coalesce(v_rol, '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno piden la revisión de ORFEO.';
  end if;
  select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso') order by s.id limit 1;
  if found then
    return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', false);
  end if;
  begin
    insert into public.orfeo_solicitudes (pedido_por, pedido_por_email, rol)
    values (v_uid, coalesce((select u.email from auth.users u where u.id = v_uid), ''), v_rol)
    returning * into r;
  exception when unique_violation then
    -- Otra persona la pidió en el mismo instante: se devuelve la suya
    select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso') order by s.id limit 1;
    return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', false);
  end;
  return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', true);
end $$;
revoke all on function public.solicitar_revision_orfeo() from public, anon, authenticated, service_role;
grant execute on function public.solicitar_revision_orfeo() to authenticated, service_role;

-- 4. C · el asistente toma la solicitud (solo sin usuario) ----------------------------------------------------------
create or replace function public.tomar_solicitud_orfeo()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.orfeo_solicitudes%rowtype;
begin
  if auth.uid() is not null or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    raise exception 'La solicitud de ORFEO la toma solo el asistente, sin usuario (SQL Editor o conector de Supabase).';
  end if;
  select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso')
   order by s.id limit 1 for update;
  if not found then
    return null;
  end if;
  if r.estado = 'pendiente' then
    update public.orfeo_solicitudes set estado = 'en_curso', iniciada_at = now() where id = r.id returning * into r;
  end if;
  return pg_catalog.to_jsonb(r);
end $$;
revoke all on function public.tomar_solicitud_orfeo() from public, anon, authenticated, service_role;
grant execute on function public.tomar_solicitud_orfeo() to service_role;

-- 5. C · el asistente termina la solicitud con el resultado (solo sin usuario) --------------------------------------
create or replace function public.terminar_solicitud_orfeo(p_id bigint, p_revisados integer, p_cerrados integer,
                                                           p_nota text, p_estado text default 'terminada')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r      public.orfeo_solicitudes%rowtype;
  v_nota text := nullif(pg_catalog.regexp_replace(coalesce(p_nota, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'), '');
begin
  if auth.uid() is not null or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    raise exception 'La solicitud de ORFEO la termina solo el asistente, sin usuario (SQL Editor o conector de Supabase).';
  end if;
  if p_estado is null or p_estado not in ('terminada', 'fallida') then
    raise exception 'El estado final de la solicitud es «terminada» o «fallida».';
  end if;
  if p_estado = 'fallida' and pg_catalog.length(coalesce(v_nota, '')) < 10 then
    raise exception 'Si la revisión no se pudo hacer, escriba en la nota por qué (mínimo 10 caracteres).';
  end if;
  if pg_catalog.length(coalesce(v_nota, '')) > 2000 then
    raise exception 'La nota de la solicitud admite hasta 2000 caracteres.';
  end if;
  if p_estado = 'terminada' and (p_revisados is null or p_cerrados is null) then
    raise exception 'Indique cuántos requerimientos se revisaron y cuántos se cerraron.';
  end if;
  if coalesce(p_revisados, 0) < 0 or coalesce(p_cerrados, 0) < 0 or coalesce(p_cerrados, 0) > coalesce(p_revisados, p_cerrados, 0) then
    raise exception 'Las cifras de la revisión no son válidas (no negativas y cerrados no mayor que revisados).';
  end if;
  select * into r from public.orfeo_solicitudes s where s.id = p_id for update;
  if not found then
    raise exception 'No existe la solicitud de ORFEO %.', p_id;
  end if;
  if r.estado not in ('pendiente', 'en_curso') then
    raise exception 'La solicitud de ORFEO % ya está %.', p_id, r.estado;
  end if;
  update public.orfeo_solicitudes
     set estado = p_estado, iniciada_at = coalesce(iniciada_at, now()), terminada_at = now(),
         revisados = p_revisados, cerrados = p_cerrados, nota = v_nota
   where id = p_id
  returning * into r;
  return pg_catalog.to_jsonb(r);
end $$;
revoke all on function public.terminar_solicitud_orfeo(bigint, integer, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.terminar_solicitud_orfeo(bigint, integer, integer, text, text) to service_role;

-- 6. D · revisar la lista de «Cerrar con ORFEO» (la del 70; ahora también Control Interno) --------------------------
create or replace function public.revisar_cierre_orfeo(p_lineas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hoy      date;
  v_lineas   jsonb := '[]'::jsonb;
  v_ids      uuid[] := '{}';
  v_salidas  text[] := '{}';
  v_validas  int := 0;
  v_sin_rad  int := 0;
  v_nota     text;
  v_sin      boolean;
  e          jsonb;
  i          int;
  v_ent      text;
  v_idtxt    text;
  v_sal      text;
  v_ftxt     text;
  v_fecha    date;
  v_estado   text;
  v_detalle  text;
  v_total    int;
  v_abiertos int;
  r          public.requerimientos%rowtype;
  v_ente     text;
  v_dep      text;
begin
  -- Sin usuario (SQL Editor o conector, como postgres o service_role; script 57): se permite. Con el rol de la API
  -- (authenticated o anon) y sin usuario, no.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif coalesce(public.current_rol(), '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno cierran requerimientos con el radicado ORFEO.';
  end if;
  if p_lineas is null or pg_catalog.jsonb_typeof(p_lineas) <> 'array' or pg_catalog.jsonb_array_length(p_lineas) = 0 then
    raise exception 'Pegue al menos una línea con el ORFEO de entrada y el radicado de respuesta.';
  end if;
  if pg_catalog.jsonb_array_length(p_lineas) > 200 then
    raise exception 'Se pueden cerrar hasta 200 requerimientos por vez.';
  end if;
  v_hoy := public.hoy_colombia();

  for e, i in select x.v, x.n::int from pg_catalog.jsonb_array_elements(p_lineas) with ordinality as x(v, n) loop
    v_estado := 'lista';
    v_detalle := '';
    r := null;
    v_ente := null;
    v_dep := null;
    v_fecha := null;
    if pg_catalog.jsonb_typeof(e) is distinct from 'object' then
      e := '{}'::jsonb;
    end if;
    v_ent := pg_catalog.btrim(coalesce(e ->> 'entrada', ''));
    v_idtxt := pg_catalog.btrim(coalesce(e ->> 'id', ''));
    v_sal := pg_catalog.btrim(coalesce(e ->> 'salida', ''));
    v_ftxt := pg_catalog.btrim(coalesce(e ->> 'fecha', ''));
    v_nota := pg_catalog.regexp_replace(coalesce(e ->> 'nota', ''), '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
    -- Respondido como anexo, sin radicado de salida (E): salida = 'SIN_RADICADO' y nota obligatoria
    v_sin := pg_catalog.upper(v_sal) = 'SIN_RADICADO';

    -- El requerimiento: por su id o por el ORFEO de entrada
    if v_idtxt <> '' then
      if v_idtxt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_estado := 'no_encontrado';
        v_detalle := 'No existe el requerimiento.';
      else
        select * into r from public.requerimientos q where q.id = v_idtxt::uuid;
        if not found then
          v_estado := 'no_encontrado';
          v_detalle := 'No existe el requerimiento.';
        elsif r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    elsif v_ent = '' or v_sal = '' then
      v_estado := 'incompleta';
      v_detalle := 'Falta el ORFEO de entrada o el radicado de respuesta.';
    else
      -- El 2.º campo de hist_key puede traer DOS ORFEO de entrada separados por « - » (p. ej. «<orfeo1> - <orfeo2>»):
      -- se compara con cada uno, no con el campo entero. Si el ORFEO está en más de un abierto, la línea es «ambiguo».
      select count(*), count(*) filter (where q.estado = 'abierto') into v_total, v_abiertos
        from public.requerimientos q
       where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
          or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent));
      if v_total = 0 then
        v_estado := 'no_encontrado';
        v_detalle := 'No hay ningún requerimiento con el ORFEO de entrada ' || v_ent || '.';
      elsif v_abiertos > 1 then
        v_estado := 'ambiguo';
        v_detalle := 'Hay ' || v_abiertos || ' requerimientos abiertos con ese ORFEO de entrada: ciérrelos uno por uno desde su detalle.';
      else
        select * into r from public.requerimientos q
         where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
            or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent))
         order by (q.estado = 'abierto') desc, q.fecha_cierre desc nulls last
         limit 1;
        if r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    end if;

    if r.id is not null then
      select x.nombre into v_ente from public.entes x where x.id = r.ente_id;
      select x.nombre into v_dep from public.dependencias x where x.id = r.dependencia_id;
    end if;

    -- El radicado de respuesta y la fecha
    if v_estado = 'lista' then
      if v_sal = '' then
        v_estado := 'incompleta';
        v_detalle := 'Falta el radicado de respuesta.';
      elsif not v_sin and v_sal !~ '^[0-9]{10,20}$' then
        v_estado := 'salida_mal_escrita';
        v_detalle := 'El radicado de respuesta debe tener entre 10 y 20 dígitos, sin letras ni espacios (o SIN_RADICADO con una nota).';
      elsif v_sin and pg_catalog.length(v_nota) < 10 then
        v_estado := 'nota_faltante';
        v_detalle := 'Sin radicado de salida hace falta una nota de la línea (mínimo 10 caracteres), p. ej. «Respondido en ORFEO como anexo».';
      elsif pg_catalog.length(v_nota) > 1000 then
        v_estado := 'nota_faltante';
        v_detalle := 'La nota de la línea admite hasta 1000 caracteres.';
      elsif r.id = any (v_ids) then
        v_estado := 'repetido';
        v_detalle := 'Este requerimiento ya está en otra línea de la lista.';
      elsif not v_sin and v_sal = any (v_salidas) then
        v_estado := 'salida_repetida';
        v_detalle := 'Ese radicado de respuesta ya está en otra línea de la lista.';
      elsif not v_sin and exists (select 1 from public.requerimientos q where q.orfeo_salida = v_sal and q.id <> r.id) then
        v_estado := 'salida_usada';
        v_detalle := 'Ese radicado de respuesta ya cerró otro requerimiento.';
      elsif v_ftxt <> '' then
        if v_ftxt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
          v_estado := 'fecha_invalida';
          v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
        else
          begin
            v_fecha := v_ftxt::date;
          exception when others then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
          end;
          if v_estado = 'lista' and v_fecha > v_hoy then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser futura.';
          elsif v_estado = 'lista' and v_fecha < r.fecha_radicacion then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser anterior a la de recibo.';
          end if;
        end if;
      elsif v_hoy < r.fecha_radicacion then
        v_estado := 'fecha_invalida';
        v_detalle := 'La fecha de recibo es posterior a hoy: escriba la fecha de respuesta.';
      end if;
    end if;

    if v_estado = 'lista' then
      v_validas := v_validas + 1;
      v_ids := v_ids || r.id;
      if v_sin then
        v_sin_rad := v_sin_rad + 1;
      else
        v_salidas := v_salidas || v_sal;
      end if;
    end if;
    v_lineas := v_lineas || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', i, 'entrada', v_ent, 'salida', case when v_sin then null else v_sal end, 'sin_radicado', v_sin,
      'nota', nullif(v_nota, ''), 'fecha', coalesce(v_fecha, case when v_estado = 'lista' then v_hoy end),
      'estado', v_estado, 'detalle', v_detalle, 'id', r.id, 'radicado', r.radicado, 'vigencia', r.vigencia,
      'ente', v_ente, 'dependencia', v_dep, 'asunto', r.asunto));
  end loop;

  return pg_catalog.jsonb_build_object('revisadas', pg_catalog.jsonb_array_length(p_lineas), 'validas', v_validas,
                                       'sin_radicado', v_sin_rad, 'hoy', v_hoy, 'lineas', v_lineas);
end $$;
revoke all on function public.revisar_cierre_orfeo(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.revisar_cierre_orfeo(jsonb) to authenticated, service_role;

-- 7. D · cerrar con ORFEO (la del 70; ahora también Control Interno; con motivo; todo o nada) -----------------------
create or replace function public.cerrar_con_orfeo(p_lineas jsonb, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_email  text;
  v_rev    jsonb;
  l        jsonb;
  v_estado text;
  v_n      int := 0;
  v_sin    int := 0;
  v_out    jsonb := '[]'::jsonb;
begin
  -- Sin usuario: como en revisar_cierre_orfeo (SQL Editor o conector sí; la API sin usuario no). La auditoría lo anota
  -- como «sistema» (audit_trigger, 41) y queda un evento 'script-70' en eventos_sistema con lo que se cerró.
  if v_uid is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif coalesce(public.current_rol(), '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno cierran requerimientos con el radicado ORFEO.';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo del cierre con ORFEO admite hasta 1000 caracteres.';
  end if;
  v_rev := public.revisar_cierre_orfeo(p_lineas);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    if l ->> 'estado' <> 'lista' then
      raise exception 'Línea % (%): %. No se cerró ninguno.', l ->> 'linea',
        coalesce(nullif(l ->> 'entrada', ''), l ->> 'radicado', 'sin ORFEO'), pg_catalog.rtrim(l ->> 'detalle', '.');
    end if;
  end loop;
  v_email := case when v_uid is null then 'sistema' else coalesce((select u.email from auth.users u where u.id = v_uid), '') end;

  perform set_config('req.interno', '1', true);
  perform set_config('req.cerrar_orfeo', '1', true);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    -- Se vuelve a mirar con el candado de la fila: otra sesión pudo cerrarlo entre la revisión y aquí
    select q.estado into v_estado from public.requerimientos q where q.id = (l ->> 'id')::uuid for update;
    if v_estado is distinct from 'abierto' then
      raise exception 'Línea % (%): otra persona acaba de cerrarlo. No se cerró ninguno.', l ->> 'linea', l ->> 'radicado';
    end if;
    begin
      update public.requerimientos
         set estado = 'cerrado', orfeo_salida = l ->> 'salida', fecha_cierre = (l ->> 'fecha')::date,
             cierre_orfeo_nota = l ->> 'nota',
             soporte_path = null, soporte_hash = null,
             cierre_orfeo_motivo = v_motivo, cierre_orfeo_por = v_uid, cierre_orfeo_por_email = v_email,
             cierre_orfeo_at = now()
       where id = (l ->> 'id')::uuid;
    exception when unique_violation then
      raise exception 'Línea %: el radicado ORFEO % ya fue registrado en otro requerimiento. No se cerró ninguno.',
        l ->> 'linea', l ->> 'salida';
    end;
    v_n := v_n + 1;
    if (l ->> 'sin_radicado')::boolean then
      v_sin := v_sin + 1;
    end if;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', (l ->> 'linea')::int, 'id', l ->> 'id', 'radicado', l ->> 'radicado', 'entrada', l ->> 'entrada',
      'salida', l ->> 'salida', 'sin_radicado', (l ->> 'sin_radicado')::boolean, 'nota', l ->> 'nota', 'fecha', l ->> 'fecha'));
  end loop;
  perform set_config('req.interno', '', true);
  perform set_config('req.cerrar_orfeo', '', true);
  if v_uid is null then
    insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
    values ('script-70', 'info', 'Cerrados ' || v_n || ' requerimiento(s) con ORFEO, sin PDF (' || v_sin || ' sin radicado de salida)',
            pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'motivo', v_motivo, 'requerimientos', v_out), 'sistema');
  end if;
  return pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'requerimientos', v_out);
end $$;
revoke all on function public.cerrar_con_orfeo(jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.cerrar_con_orfeo(jsonb, text) to authenticated, service_role;

-- 7b. E · la copia de seguridad incluye las solicitudes ----------------------------------------------------------
-- La misma respaldo_lote del 66 con «orfeo_solicitudes» en la lista (como hizo el 66 con req_avisos y el 60 con
-- pm_motivos). Mismos permisos (solo service_role); solo lee. Solo si respaldo_lote es la del 66 (o ya la de este
-- script). Si es otra, no se toca: el resto del 71 se instala, la verificación final marca copia_con_solicitudes en
-- false y la función respaldo deja el aviso «Copia SIN orfeo_solicitudes»; basta repetir el 71 después del 66.
-- Si se repite el 66 después del 71, el 66 se detiene (su guarda no reconoce esta respaldo_lote): no hace falta.
-- Después del 71 se vuelve a desplegar la función respaldo (supabase/functions/respaldo/index.ts), que ya la incluye.
do $do$
declare
  v_huella text := (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
                      from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)'));
begin
  if v_huella is null or v_huella not in ('d9db29a96e66d48459f09976265306a2', '251c35d9024b088c0a177980db190210') then
    raise notice 'respaldo_lote no es la del 66 ni la del 71 (huella %): no se cambia; orfeo_solicitudes queda fuera de la copia hasta repetir el 71 después del 66.', v_huella;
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
      'req_avisos', 'orfeo_solicitudes', 'eventos_sistema', 'audit_log',
      'pm_restauraciones']) then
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

-- 8. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc where oid in ('public.solicitar_revision_orfeo()'::regprocedure,
                 'public.tomar_solicitud_orfeo()'::regprocedure,
                 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)'::regprocedure,
                 'public.revisar_cierre_orfeo(jsonb)'::regprocedure, 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)
               and not (prosecdef and proconfig = array['search_path=""'])) then
    raise exception 'Una función del 71 no quedó security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.solicitar_revision_orfeo()', 'execute')
     or has_function_privilege('authenticated', 'public.tomar_solicitud_orfeo()', 'execute')
     or has_function_privilege('anon', 'public.tomar_solicitud_orfeo()', 'execute')
     or has_function_privilege('authenticated', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
     or has_function_privilege('anon', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'insert')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'update')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'delete')
     or has_table_privilege('anon', 'public.orfeo_solicitudes', 'select') then
    raise exception 'Permisos inesperados en las solicitudes de ORFEO. Se deshace todo.';
  end if;
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
        from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) = '251c35d9024b088c0a177980db190210'
     and (has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
          or has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
          or not has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')) then
    raise exception 'respaldo_lote quedó con permisos que no son los de la copia. Se deshace todo.';
  end if;
end $$;


-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select relrowsecurity from pg_class where oid = 'public.orfeo_solicitudes'::regclass)
    and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes'
                  and policyname = 'orfeo_solicitudes_leer' and cmd = 'SELECT')
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes') = 1 as tabla_solicitudes,
  exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'orfeo_solicitudes'
            and indexname = 'orfeo_solicitudes_una_activa' and indexdef like '%UNIQUE%')                 as una_sola_activa,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
            and tgrelid = 'public.orfeo_solicitudes'::regclass
            and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A'))              as auditoria_solicitudes,
  has_function_privilege('authenticated', 'public.solicitar_revision_orfeo()', 'execute')
    and not has_function_privilege('anon', 'public.solicitar_revision_orfeo()', 'execute')               as solicitar_para_la_app,
  not has_function_privilege('authenticated', 'public.tomar_solicitud_orfeo()', 'execute')
    and not has_function_privilege('authenticated', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
    and has_function_privilege('service_role', 'public.tomar_solicitud_orfeo()', 'execute')              as asistente_sin_app,
  not has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'insert')
    and not has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'update')
    and has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'select')                       as app_solo_lee,
  position('control_interno' in (select prosrc from pg_proc where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)) > 0
    and position('control_interno' in (select prosrc from pg_proc where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure)) > 0
    and has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')        as cierre_orfeo_con_ci,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))                                                               as guarda_del_70_sigue,
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
     from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) = '251c35d9024b088c0a177980db190210'
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as copia_con_solicitudes;

-- >>>>>>>>>>>>>>>>>>>> 72_avisos_resumen_cada_5_dias.sql <<<<<<<<<<<<<<<<<<<<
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

commit;

-- >>>>>>>>>>>>>>>>>>>> Verificación de la instalación <<<<<<<<<<<<<<<<<<<<
select
  (select count(*) from unnest(array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log', 'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual', 'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados', 'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'descargas', 'pm_motivos', 'req_avisos', 'orfeo_solicitudes', 'eventos_sistema', 'audit_log', 'pm_restauraciones']) as t
    where to_regclass('public.' || t) is null) as tablas_faltantes,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('verificar_cadena_auditoria', 'hoy_colombia', 'respaldo_lote')) = 3 as funciones_ok;
