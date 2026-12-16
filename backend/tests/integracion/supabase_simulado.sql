-- Lo mínimo de Supabase que necesitan los scripts, para una base PostgreSQL de PRUEBA (datos ficticios).
-- Copia de lo que hace tests/ayuda-pglite.mjs:22-28 (que es lo que usa tests/rls.test.mjs), adaptado a un PostgreSQL
-- real: los roles son del clúster, así que se crean solo si faltan. NO es Supabase: Auth, Storage y el pooler reales
-- solo se prueban en control-entes-prueba (DISENO_BACKEND §10).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema extensions; create schema auth; create schema storage;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid,
  created_at timestamptz default now());
alter table storage.objects enable row level security;
-- Lo que da Supabase (migraciones de Storage): las políticas de los scripts deciden las filas. Lo necesita
-- registrar_descarga (script 53), que lee storage.objects con los permisos de quien llama.
grant select, insert, update, delete on storage.objects to authenticated;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
