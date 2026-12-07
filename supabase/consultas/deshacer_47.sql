-- =====================================================================
-- REVERSA del script 47 (el PDF del soporte debe ser uno que la misma cuenta subió). SOLO si algo sale mal después de
-- aplicarlo (por ejemplo, si una dependencia ya no puede cerrar ni reportar con su PDF). Devuelve cerrar_requerimiento a la
-- versión del script 39 (39_alinear_permisos_planes.sql:181-219) y pm_reportar_avance a la del script 40
-- (40_suscribir_y_autovalidacion.sql:325-375). OJO: eso vuelve a abrir el riesgo de docs/backend/VALIDACION_SCRIPT_46.md §5
-- (colgar de un registro propio la ruta de un PDF ajeno para leerlo). No cambia datos. Requiere la aprobación expresa de
-- Erika antes de ejecutarlo. Si después hubiera que deshacer también el 40 o el 39, este se ejecuta ANTES.
-- Guardia: si alguna de las dos funciones no es la del 47 ni la que esta reversa deja (huella md5 sin CR ni espacios al
-- final de línea), se detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión del 47; versión que deja esta reversa: la del 39 y la del 40)
    'cerrar_requerimiento', jsonb_build_array('496adffa7773249c59097e68ce106af3', '72cdc857b380ebc130aae2d32b59bf2f'),
    'pm_reportar_avance',   jsonb_build_array('1666d07794bfff07dc12c07e10e7c567', 'e2deb0b76519667ad09f21eee788cc24'));
  r record;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) <> 1
       or not exists (select 1 from pg_proc p
                       where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                         and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no es la del script 47 ni la de esta reversa. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- cerrar_requerimiento: versión del script 39 (copia exacta de 39:181-219)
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
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;

-- pm_reportar_avance: versión del script 40 (copia exacta de 40:325-375)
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
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)
    = '72cdc857b380ebc130aae2d32b59bf2f'                                                       as cerrar_como_el_39,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = 'e2deb0b76519667ad09f21eee788cc24'                                                       as reportar_como_el_40,
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento', 'pm_reportar_avance')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
                                                                                            as permisos_como_antes;
