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
begin;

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

commit;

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
