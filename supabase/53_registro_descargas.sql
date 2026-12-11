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
begin;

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

commit;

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
