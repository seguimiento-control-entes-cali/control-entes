-- =====================================================================
-- REVERSA del script 65. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · Las cinco funciones vuelven, letra por letra, a la del 60 (pm_planes_cierre_guard, pm_motivo_anotar,
--     pm_eliminar_con_motivo), la del 62 (corregir_requerimiento) y la del 63 (reabrir_requerimiento), con los mismos
--     permisos de esos scripts. La observación O-2 queda abierta otra vez: por la API directa se podría guardar un motivo
--     de solo saltos de línea o tabuladores.
--   · La restricción pm_motivos_motivo_con_texto de la tabla pm_motivos SE CONSERVA (quitarla pediría la palabra que el
--     conector de Supabase rechaza, y no estorba: solo rechaza un motivo sin texto, que la 3.0 y el backend tampoco
--     mandan). Si se quiere quitar, se hace aparte en el SQL Editor con el «sí» de Erika.
--   · Los motivos ya guardados no cambian. Para volver a corregir, ejecutar el 65 otra vez.
--   · Una función que no existe se salta. Si alguna existe y no es ni la del 60, 62 o 63 ni la del 65, se detiene sin
--     cambiar nada.
-- =====================================================================
begin;

do $$
declare
  f record;
  v_huella text;
begin
  for f in
    select * from (values
      ('public.pm_planes_cierre_guard()', '623d213e05a0c3c247a8966d60330073', '1f191740296161b9c29e4478a8143220'),
      ('public.pm_motivo_anotar(text,text,text,text)', '9a997edb2784b5c6813459b2fd833cce', 'a58e2aecfe06a4d431e4164020445296'),
      ('public.pm_eliminar_con_motivo(text,uuid,text)', '8a7eea92fa2f157e1c65a28b39e59fcc', '43192cea56faa14c559628c93688ac05'),
      ('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'c62663e4f76f44162b0090194318dee4', '015767e5e14c0c352a622f25b5079042'),
      ('public.reabrir_requerimiento(uuid,text)', '2f679fb3e54a98ba66d9e2848281938e', 'cd1761760d00fcd2a7f1dfda5ec8510a')
    ) as x(firma, origen, nueva)
  loop
    if to_regprocedure(f.firma) is not null then
      select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
        from pg_proc where oid = to_regprocedure(f.firma);
      if v_huella not in (f.origen, f.nueva) then
        raise exception '% no es la del script 60, 62 o 63 ni la del 65 (huella %). No se cambió nada.', f.firma, v_huella;
      end if;
    end if;
  end loop;
end $$;

-- pm_planes_cierre_guard(): la del 60, letra por letra
do $d$ begin
  if to_regprocedure('public.pm_planes_cierre_guard()') is not null then
    execute $f$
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
end $$
$f$;
    revoke all on function public.pm_planes_cierre_guard() from public, anon, authenticated, service_role;
    grant execute on function public.pm_planes_cierre_guard() to service_role;
  end if;
end $d$;

-- pm_motivo_anotar(text,text,text,text): la del 60, letra por letra
do $d$ begin
  if to_regprocedure('public.pm_motivo_anotar(text,text,text,text)') is not null then
    execute $f$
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
end $$
$f$;
    revoke all on function public.pm_motivo_anotar(text, text, text, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_motivo_anotar(text, text, text, text) to authenticated, service_role;
  end if;
end $d$;

-- pm_eliminar_con_motivo(text,uuid,text): la del 60, letra por letra
do $d$ begin
  if to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)') is not null then
    execute $f$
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
end $$
$f$;
    revoke all on function public.pm_eliminar_con_motivo(text, uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_eliminar_con_motivo(text, uuid, text) to authenticated, service_role;
  end if;
end $d$;

-- corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text): la del 62, letra por letra
do $d$ begin
  if to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null then
    execute $f$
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
end $$
$f$;
    revoke all on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from public, anon, authenticated, service_role;
    grant execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) to authenticated, service_role;
  end if;
end $d$;

-- reabrir_requerimiento(uuid,text): la del 63, letra por letra
do $d$ begin
  if to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null then
    execute $f$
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
end $$
$f$;
    revoke all on function public.reabrir_requerimiento(uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.reabrir_requerimiento(uuid, text) to authenticated, service_role;
  end if;
end $d$;

commit;

-- Verificación (solo lectura): todas las columnas deben dar true (una función que no existe cuenta como true)
select
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '623d213e05a0c3c247a8966d60330073'
              from pg_proc where oid = to_regprocedure('public.pm_planes_cierre_guard()')), true)                        as cierre_del_60,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '9a997edb2784b5c6813459b2fd833cce'
              from pg_proc where oid = to_regprocedure('public.pm_motivo_anotar(text,text,text,text)')), true)            as anotar_del_60,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '8a7eea92fa2f157e1c65a28b39e59fcc'
              from pg_proc where oid = to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)')), true)           as eliminar_del_60,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'c62663e4f76f44162b0090194318dee4'
              from pg_proc where oid = to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)')), true)
                                                                                                                         as corregir_del_62,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '2f679fb3e54a98ba66d9e2848281938e'
              from pg_proc where oid = to_regprocedure('public.reabrir_requerimiento(uuid,text)')), true)                 as reabrir_del_63,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid in (to_regprocedure('public.pm_planes_cierre_guard()'),
                               to_regprocedure('public.pm_motivo_anotar(text,text,text,text)'),
                               to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)'),
                               to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)'),
                               to_regprocedure('public.reabrir_requerimiento(uuid,text)'))
                 and (a.grantee = 0 or a.grantee = 'anon'::regrole))                                                     as sin_anon_ni_public;
