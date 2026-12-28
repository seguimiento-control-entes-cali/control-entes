-- =====================================================================
-- REVERSA del script 62. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · La guarda req_correccion_guard se REEMPLAZA por una versión reducida y el disparador trg_req_z62_correccion SIGUE
--     ACTIVO (no se desactiva ni se quita):
--       - los siete datos corregibles (radicado, ente, dependencia, asunto, fechas), la vigencia y el enlace con el
--         histórico vuelven a ser como antes del 62: el Super administrador puede cambiarlos con una escritura directa
--         (política req_upd, 01_schema.sql), sin motivo;
--       - las columnas de la corrección (correccion_motivo, corregido_por, corregido_por_email, corregido_at) siguen sin
--         poder escribirse a mano por la API (al registrar uno nuevo quedan vacías). Así nadie puede dejar en ellas un
--         motivo o una persona falsos mientras dure la reversa (observación O-1 de docs/backend/VALIDACION_PR_266.md).
--     Sin usuario (SQL Editor, tareas del servidor), igual que siempre.
--   · La función corregir_requerimiento deja de estar disponible para la app (se le quita el permiso de ejecución a
--     authenticated): el botón «Corregir» de la 3.0 mostrará el error de permisos.
--   · Se CONSERVAN las columnas de la corrección con lo que tengan (los motivos ya escritos siguen en ellas y en la
--     auditoría). Para volver a pedir el motivo, ejecutar el 62 otra vez: vuelve a poner la guarda completa y el permiso.
--   · Versiones anteriores de esta reversa desactivaban el disparador: si se ejecutó una de ellas, esta lo vuelve a activar.
--   · Si el 62 no está instalado (no existe la guarda), no crea nada.
-- =====================================================================
begin;

do $do$ begin
  if to_regprocedure('public.req_correccion_guard()') is not null then
    execute $f$
      create or replace function public.req_correccion_guard()
      returns trigger language plpgsql set search_path = '' as $g$
      begin
        -- Versión reducida de deshacer_62.sql: solo protege las columnas de la corrección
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
        if (new.correccion_motivo, new.corregido_por, new.corregido_por_email, new.corregido_at)
           is distinct from
           (old.correccion_motivo, old.corregido_por, old.corregido_por_email, old.corregido_at) then
          raise exception 'Las columnas de la corrección las anota solo la base al usar «Corregir». No se escriben a mano.';
        end if;
        return new;
      end $g$
    $f$;
    revoke all on function public.req_correccion_guard() from public, anon, authenticated, service_role;
    grant execute on function public.req_correccion_guard() to service_role;
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass) then
    alter table public.requerimientos enable trigger trg_req_z62_correccion;
  end if;
  if to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null then
    revoke execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from authenticated;
  end if;
end $do$;

commit;

-- Verificación (solo lectura): las tres columnas deben dar true
select
  exists (select 1 from pg_trigger where tgname = 'trg_req_z62_correccion' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = to_regprocedure('public.req_correccion_guard()') and tgenabled in ('O', 'A'))
    or not exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'requerimientos' and column_name = 'correccion_motivo')                as columnas_protegidas,
  to_regprocedure('public.req_correccion_guard()') is null
    or (position('new.correccion_motivo' in (select prosrc from pg_proc where oid = to_regprocedure('public.req_correccion_guard()'))) > 0
        and position('new.radicado' in (select prosrc from pg_proc where oid = to_regprocedure('public.req_correccion_guard()'))) = 0)
                                                                                                             as datos_como_antes_del_62,
  to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is null
    or not has_function_privilege('authenticated',
             'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')          as sin_permiso_app;
