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
begin;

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

commit;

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
