-- =====================================================================
-- ESQUEMA MÍNIMO PARA UN SERVIDOR PROPIO SIN SUPABASE (PostgreSQL 15 o superior + backend/)
-- Control de Entes · Alcaldía de Santiago de Cali · DISEÑO PROBADO SOLO EN PGlite (tests/trasladar-cuentas.test.mjs)
--
-- Para qué: los scripts de la base (supabase/00_instalar_todo.sql) dependen de unas pocas piezas que en Supabase
-- trae la plataforma. Este archivo crea SOLO esas piezas, con los mismos nombres, para que el 00 instale igual y
-- para que importar.sql deje las cuentas con sus mismos uuid y su misma huella bcrypt:
--   * roles anon, authenticated y service_role (las políticas RLS y los permisos los nombran);
--   * esquemas auth, storage y extensions (pgcrypto se instala en extensions: 01_schema.sql:23);
--   * auth.users: id, correo, huella de contraseña (bcrypt), confirmación, bloqueo y metadatos (profiles.id es su
--     llave, 01_schema.sql:46; el disparador on_auth_user_created lo crea el 00, 01_schema.sql:71-74);
--   * auth.mfa_factors: lo lee current_rol() para exigir el segundo factor (27_admin_exige_codigo.sql:28-42);
--   * auth.uid() y auth.jwt(): leen las variables que el backend fija en cada transacción
--     (backend/src/control_entes/core/contexto_bd.py:105-106: request.jwt.claims y request.jwt.claim.sub);
--   * storage.buckets y storage.objects (con owner uuid): los usan las políticas de archivos (46 y 47).
-- No crea auth.identities: sin Supabase Auth no hay proveedores; importar.sql las omite con un aviso.
--
-- Lo que NO resuelve (diseño en docs/datic/INSTALACION_Y_MIGRACION.md §5.3): quién valida la contraseña y emite el
-- token. Hoy el backend NO emite tokens: solo verifica los de Supabase con sus claves públicas (JWKS)
-- (backend/src/control_entes/core/supabase_auth.py:1-8; CE_AUTH_JWKS_URL en core/auth_config.py:99). Sin Supabase hace
-- falta un servicio de ingreso propio que compare la contraseña con encrypted_password (bcrypt), el código TOTP con
-- mfa_factors.secret, y firme el token con una clave propia publicada como JWKS.
-- Idempotente. Ejecutar ANTES del 00 y de importar.sql, como dueño de la base.
-- =====================================================================
begin;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
  alter role service_role bypassrls;
end $$;

create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;

create table if not exists auth.users (
  id                  uuid primary key,
  email               text unique,
  encrypted_password  text,                         -- huella bcrypt ($2a$/$2b$…), la misma que guardaba Supabase
  email_confirmed_at  timestamptz,
  invited_at          timestamptz,
  last_sign_in_at     timestamptz,
  banned_until        timestamptz,                  -- bloqueo de ingreso (gestion-cuentas usa ban_duration, index.ts:109)
  raw_app_meta_data   jsonb not null default '{}',
  raw_user_meta_data  jsonb not null default '{}',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  deleted_at          timestamptz
);

create table if not exists auth.mfa_factors (
  id             uuid primary key,
  user_id        uuid not null references auth.users(id) on delete cascade,
  friendly_name  text,
  factor_type    text not null default 'totp',
  status         text not null check (status in ('unverified', 'verified')),
  secret         text,                              -- semilla TOTP: dato SECRETO (ver exportar.sql)
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists mfa_factors_user_id_idx on auth.mfa_factors (user_id);

-- Mismas reglas de lectura que usan las funciones de la base: primero la variable del usuario, luego el claim «sub».
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                  nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;

create table if not exists storage.buckets (
  id text primary key, name text, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text,
  owner uuid, created_at timestamptz not null default now(), unique (bucket_id, name)
);
alter table storage.objects enable row level security;

grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
-- Las funciones security definer de la base (dueño: quien instala) leen auth.mfa_factors; nadie más necesita leerla.
revoke all on auth.users, auth.mfa_factors from anon, authenticated;

commit;

select to_regclass('auth.users') is not null        as auth_users,
       to_regclass('auth.mfa_factors') is not null  as auth_mfa_factors,
       to_regprocedure('auth.uid()') is not null    as auth_uid,
       to_regclass('storage.objects') is not null   as storage_objects;
