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
begin;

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

commit;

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
