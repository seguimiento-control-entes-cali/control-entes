-- =====================================================================
-- REVERSA del script 40 (suscribir con todo validado y que nadie valide su propio trabajo). SOLO si algo sale mal
-- después de aplicarlo. Devuelve las funciones a las versiones del script 39 (pm_reportar_avance, pm_revisar_formulacion,
-- pm_hallazgos_rol_guard), del 19 (pm_revisar_avance) y del 31 (pm_acciones_rol_guard). El disparador nuevo de planes se
-- DESACTIVA (no se borra: la función pm_planes_suscribir_guard queda, sin uso). La columna
-- pm_hallazgos.formulacion_enviado_uid se deja (no estorba y conserva quién envió). No cambia datos.
-- Requiere la aprobación expresa de Erika antes de ejecutarlo. Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

alter table public.pm_planes disable trigger trg_pm_planes_suscribir_guard;

-- pm_reportar_avance: versión del script 39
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

-- pm_revisar_formulacion: versión del script 39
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

-- pm_hallazgos_rol_guard: versión del script 39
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

-- pm_revisar_avance: versión del script 19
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

-- pm_acciones_rol_guard: versión del script 31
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

revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
revoke execute on function public.pm_revisar_formulacion(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_formulacion(uuid, text, text) to authenticated;
revoke all on function public.pm_revisar_avance(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_avance(uuid, text, text) to authenticated;

commit;

-- Verificación (solo lectura): todo debe salir en true
select
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure) = '0691154ee2bb0abc65c18911b9911629' as reportar_avance_del_39,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure) = 'f95484faaab010ed060edfa42aac3bb2' as revisar_formulacion_del_39,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure) = '56f7c1f11277551593d538a9f4164ea9' as guarda_hallazgos_del_39,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_avance(uuid, text, text)'::regprocedure) = '68c86973f0bb03be81d98feb9dd7b4f1' as revisar_avance_del_19,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_acciones_rol_guard()'::regprocedure) = '7a2357f9f2dd65f1991e435f43388d19' as guarda_acciones_del_31,
  (select tgenabled = 'D' from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard' and tgrelid = 'public.pm_planes'::regclass) as disparador_planes_desactivado;
