-- =====================================================================
-- REVERSA del script 39 (alinear permisos de planes y requerimientos). SOLO si algo sale mal después de aplicarlo.
-- Si el 40 ya se ejecutó, primero se ejecuta supabase/consultas/deshacer_40.sql.
-- Devuelve las funciones a las versiones de los scripts 22 (pm_reportar_avance), 36 (cerrar_requerimiento), 28
-- (pm_revisar_formulacion, pm_buscar_informe, pm_hallazgos_rol_guard), 29 (pm_importar) y 22 (pm_resolver_prorroga), y las políticas a su texto del
-- script 28 y del 13 (soportes_ins_pm). El disparador nuevo de requerimientos se DESACTIVA (no se borra: la función
-- req_cierre_guard queda, sin uso). No cambia datos. Requiere la aprobación expresa de Erika antes de ejecutarlo.
-- Al final, la verificación: todo debe salir en true.
-- Guardia de orden: si el 40 sigue puesto (alguna de sus cinco funciones tiene la huella del 40, o su disparador de
-- planes está activo), se detiene SIN cambiar nada y pide ejecutar antes deshacer_40.sql. Igual con el 44 (su guarda de
-- prórrogas activa): pide ejecutar antes deshacer_44.sql.
-- =====================================================================
begin;

do $$
declare r record;
begin
  for r in
    select p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and md5(replace(p.prosrc, E'\r', '')) in (
             '78dfb855dfbcc28ed4c46d8203179c92',   -- pm_reportar_avance del 40
             'f14d1bb645a14ae577bb91df74b6bc38',   -- pm_revisar_formulacion del 40
             'f585a19ef5ecf982f62659cacb01a121',   -- pm_revisar_avance del 40
             '680257d178e2a23968a80b6e58420c7c',   -- pm_hallazgos_rol_guard del 40
             'f82e28da6fbe0ed8ca1e31678027ef0f')   -- pm_acciones_rol_guard del 40
  loop
    raise exception 'El script 40 sigue puesto (función %): primero se ejecuta supabase/consultas/deshacer_40.sql. No se cambió nada.', r.proname;
  end loop;
  if exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard'
               and tgrelid = 'public.pm_planes'::regclass and tgenabled <> 'D') then
    raise exception 'El disparador del script 40 sigue activo: primero se ejecuta supabase/consultas/deshacer_40.sql. No se cambió nada.';
  end if;
  -- El 44 (guarda de prórrogas) cuenta con la pm_resolver_prorroga que activa pm.interno: con la del 22 la guarda la rechazaría
  if exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard'
               and tgrelid = 'public.pm_prorrogas'::regclass and tgenabled <> 'D') then
    raise exception 'El script 44 sigue puesto (guarda de prórrogas activa): primero se ejecuta supabase/consultas/deshacer_44.sql. No se cambió nada.';
  end if;
end $$;

alter policy pm_acc_del on public.pm_acciones
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));
alter policy pm_planes_ins on public.pm_planes
  with check (public.current_rol() in ('admin','control_interno','secretario','enlace'));
alter policy pm_planes_upd on public.pm_planes
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and created_by = auth.uid() and estado = 'formulacion'))
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and created_by = auth.uid()));
alter policy pm_hall_ins on public.pm_hallazgos
  with check (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()));
alter policy pm_hall_del on public.pm_hallazgos
  using (public.current_rol() in ('admin','control_interno')
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and formulacion_estado in ('borrador','devuelto')));
alter policy soportes_ins_pm on storage.objects
  with check (bucket_id = 'soportes' and name like 'pm/%' and public.current_rol() = 'control_interno');

alter table public.requerimientos disable trigger trg_req_cierre_guard;

-- pm_reportar_avance: versión del script 22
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
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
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

-- cerrar_requerimiento: versión del script 36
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

  begin
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;

-- pm_revisar_formulacion: versión del script 28
create or replace function public.pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  if coalesce(v_rol, '') not in ('admin','control_interno') then
    raise exception 'Solo Control Interno valida o devuelve la formulación';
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

-- pm_buscar_informe: versión del script 28
create or replace function public.pm_buscar_informe(p_contraloria text, p_numero text)
returns table (plan_id uuid, ejercicio text, creado_por text, fecha_suscripcion date)
language sql stable security definer set search_path = public as $$
  select p.id, p.ejercicio, coalesce(pr.email, ''), p.fecha_suscripcion
    from public.pm_planes p
    left join public.profiles pr on pr.id = p.created_by
   where public.current_rol() is not null
     and length(trim(coalesce(p_numero, ''))) > 0
     and lower(trim(p.numero_informe)) = lower(trim(p_numero))
     and lower(trim(p.contraloria)) = lower(trim(coalesce(p_contraloria, '')))
$$;

-- pm_resolver_prorroga: versión del script 22
create or replace function public.pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text default '', p_fecha date default public.hoy_colombia())
returns void language plpgsql security definer set search_path = public as $$
declare
  v public.pm_prorrogas;
  a public.pm_acciones;
  v_ini date; v_fin date; v_max date;
begin
  if coalesce(public.current_rol(), '') not in ('admin','control_interno') then
    raise exception 'Solo el Super administrador o Control Interno registran prórrogas';
  end if;
  if p_estado not in ('concedida','negada') then raise exception 'Estado de prórroga no válido'; end if;
  select * into v from public.pm_prorrogas where id = p_id for update;
  if not found then raise exception 'La prórroga no existe'; end if;
  if v.estado <> 'solicitada' then raise exception 'La prórroga ya fue resuelta'; end if;
  if p_estado = 'concedida' and v.tipo = 'accion' then
    select * into a from public.pm_acciones where id = v.accion_id for update;
    if coalesce(a.cantidad, 0) <= 0 or coalesce(a.avance, 0) / a.cantidad <= 0.5 then
      raise exception 'Artículo 16: la prórroga exige haber cumplido más de la mitad de la meta (avance validado)';
    end if;
    v_ini := a.fecha_inicio; v_fin := coalesce(a.fecha_fin_original, a.fecha_fin);
    v_max := v_fin + ceil((v_fin - v_ini) * 0.3)::int;
    if v.fecha_nueva > v_max then
      raise exception 'Artículo 16: el nuevo plazo no puede superar el 30 %% del inicialmente establecido (máximo %)', to_char(v_max, 'DD/MM/YYYY');
    end if;
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
  end if;
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
end $$;

-- pm_importar: versión del script 29
create or replace function public.pm_importar(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_plan uuid; v_h uuid; v_a uuid; h jsonb; a jsonb; pl jsonb := p->'plan';
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_oh int := 0; v_oa int := 0;
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_es_dep boolean;
  v_dup record;
begin
  if auth.uid() is not null and v_rol not in ('admin','control_interno','secretario','enlace') then
    raise exception 'Su rol no puede importar planes de mejoramiento';
  end if;
  v_es_dep := auth.uid() is not null and v_rol in ('secretario','enlace');
  if v_es_dep and v_dep is null then
    raise exception 'Su cuenta no tiene dependencia asignada: pida al Super administrador que la asigne';
  end if;
  if jsonb_array_length(coalesce(p->'hallazgos', '[]'::jsonb)) = 0 then
    raise exception 'El archivo no trae hallazgos';
  end if;
  -- Sin el número del informe no se puede saber si ya lo cargó otra dependencia
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) = 0 then
    raise exception 'Escriba el número del informe final de la Contraloría';
  end if;
  -- Informe ya cargado (la dependencia no puede verlo si es de otra, por eso se busca aquí)
  if v_es_dep and length(trim(coalesce(pl->>'numero_informe', ''))) > 0 then
    select p2.ejercicio, coalesce(pr.email, '') as quien into v_dup
      from public.pm_planes p2 left join public.profiles pr on pr.id = p2.created_by
     where lower(trim(p2.numero_informe)) = lower(trim(pl->>'numero_informe'))
       and lower(trim(p2.contraloria)) = lower(trim(coalesce(pl->>'contraloria', '')))
     limit 1;
    if found then
      raise exception 'Este informe ya fue cargado (plan «%»%). Pida a Control Interno que le asigne sus hallazgos.',
        v_dup.ejercicio, case when v_dup.quien <> '' then ', por ' || v_dup.quien else '' end;
    end if;
  end if;
  perform set_config('pm.interno', '1', true);

  insert into public.pm_planes (formato, ente_id, contraloria, entidad, nit, representante_legal, ordenador_gasto,
         ejercicio, tipo_ejercicio, modalidad, vigencia_pvcft, periodo_auditado, numero_informe, radicado_orfeo,
         fecha_informe, fecha_suscripcion, estado, observaciones, requerimiento_id, direccion_tecnica,
         resolucion, fecha_radicacion_informe, plan_origen_id)
  values (pl->>'formato', nullif(pl->>'ente_id', '')::bigint, pl->>'contraloria',
          coalesce(nullif(pl->>'entidad', ''), 'Distrito Especial de Santiago de Cali'),
          coalesce(pl->>'nit', ''), coalesce(pl->>'representante_legal', ''), coalesce(pl->>'ordenador_gasto', ''),
          pl->>'ejercicio', coalesce(pl->>'tipo_ejercicio', ''), coalesce(pl->>'modalidad', ''),
          coalesce(pl->>'vigencia_pvcft', ''), coalesce(pl->>'periodo_auditado', ''), coalesce(pl->>'numero_informe', ''),
          coalesce(pl->>'radicado_orfeo', ''), nullif(pl->>'fecha_informe', '')::date, (pl->>'fecha_suscripcion')::date,
          case when v_es_dep then 'formulacion' else coalesce(nullif(pl->>'estado', ''), 'en_ejecucion') end,
          coalesce(pl->>'observaciones', ''), nullif(pl->>'requerimiento_id', '')::uuid,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, nullif(pl->>'plan_origen_id', '')::uuid)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            nullif(h->>'dependencia_id', '')::bigint, coalesce(h->>'dependencia_texto', ''))
    returning id into v_h;
    for a in select * from jsonb_array_elements(coalesce(h->'acciones', '[]'::jsonb)) loop
      -- La dependencia solo trae sus propias acciones (las demás las formula cada dependencia)
      if v_es_dep and coalesce(nullif(a->>'dependencia_id', '')::bigint, v_dep) <> v_dep then
        continue;
      end if;
      v_oa := v_oa + 1;
      insert into public.pm_acciones (plan_id, hallazgo_id, dependencia_id, responsable, accion, proposito, actividad, meta,
             unidad_medida, cantidad, fuente_verificacion, lugar_verificacion, fecha_inicio, fecha_fin, orden,
             obs_ci, obs_ci_estado, obs_ci_at)
      values (v_plan, v_h, case when v_es_dep then v_dep else nullif(a->>'dependencia_id', '')::bigint end,
              coalesce(a->>'responsable', ''), a->>'accion',
              coalesce(a->>'proposito', ''), coalesce(a->>'actividad', ''), coalesce(a->>'meta', ''),
              coalesce(nullif(a->>'unidad_medida', ''), 'Porcentaje'), coalesce(nullif(a->>'cantidad', '')::numeric, 100),
              coalesce(a->>'fuente_verificacion', ''), coalesce(a->>'lugar_verificacion', ''),
              (a->>'fecha_inicio')::date, (a->>'fecha_fin')::date, v_oa,
              case when v_es_dep then '' else coalesce(a->>'obs_ci', '') end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then '' else 'pendiente' end,
              case when v_es_dep or coalesce(trim(a->>'obs_ci'), '') = '' then null else now() end)
      returning id into v_a;
      if not v_es_dep and nullif(a->>'avance', '') is not null and nullif(a->>'fecha_corte', '') is not null then
        insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion, estado,
               observacion, reportado_email, revisado_por, revisado_email, revisado_at)
        values (v_a, v_plan, nullif(a->>'dependencia_id', '')::bigint, (a->>'fecha_corte')::date, (a->>'avance')::numeric,
                coalesce(nullif(trim(a->>'descripcion_avance'), ''), 'Avance importado del archivo ' || coalesce(p->>'archivo', '')),
                'validado', 'Importado del archivo ' || coalesce(p->>'archivo', ''), v_mail, auth.uid(), v_mail, now());
        update public.pm_acciones set avance = (a->>'avance')::numeric, fecha_corte = (a->>'fecha_corte')::date where id = v_a;
      end if;
    end loop;
  end loop;
  perform set_config('pm.interno', '', true);
  return v_plan;
end $$;

-- pm_hallazgos_rol_guard: versión del script 28
create or replace function public.pm_hallazgos_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_estado_plan text;
begin
  if tg_op = 'INSERT' then
    select estado into v_estado_plan from public.pm_planes where id = new.plan_id;
    -- Importado o creado por el admin: formulado si el plan ya está en ejecución
    if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then
      if new.formulacion_estado = 'borrador' and v_estado_plan is distinct from 'formulacion' then
        new.formulacion_estado := 'validado';
      end if;
      return new;
    end if;
    -- Dependencia o Control Interno: todo hallazgo nuevo empieza en borrador y sin evaluación
    new.formulacion_estado := 'borrador';
    new.formulacion_obs := ''; new.formulacion_enviado_por := ''; new.formulacion_enviado_at := null;
    new.formulacion_revisado_por := ''; new.formulacion_revisado_at := null; new.sia_cargado_at := null;
    if v_rol in ('secretario', 'enlace') then
      new.eval_cgsc := ''; new.eval_cgsc_obs := ''; new.eval_cgsc_fecha := null;
    elsif v_rol = 'control_interno' then
      new.causa_metodo := ''; new.causa_raiz := ''; new.causa_documento := ''; new.causa_detalle := '{}'::jsonb;
    end if;
    return new;
  end if;

  if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then return new; end if;
  -- El estado de la formulación y la fecha del SIA solo cambian con las funciones del módulo
  if new.formulacion_estado is distinct from old.formulacion_estado
     or new.formulacion_obs is distinct from old.formulacion_obs
     or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
     or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
     or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
     or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
     or new.sia_cargado_at is distinct from old.sia_cargado_at then
    raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
  end if;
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

revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;
revoke execute on function public.pm_revisar_formulacion(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_formulacion(uuid, text, text) to authenticated;
revoke execute on function public.pm_buscar_informe(text, text) from public, anon;
grant execute on function public.pm_buscar_informe(text, text) to authenticated;
revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

commit;

-- Verificación (solo lectura): todo debe salir en true
select
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure) = '9353a8d39696fa63eaeaeb1ac3b2ed35' as reportar_avance_del_22,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure) = '37c894c82b4b753b3e4eb41059c7d462' as cerrar_del_36,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure) = 'a7550573cd7ffc912805f6d79adf153b' as revisar_formulacion_del_28,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_buscar_informe(text, text)'::regprocedure) = '1fde0bd1f88b481ae553c3323f8708fe' as buscar_informe_del_28,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure) = 'b63c6f87d5f93c6762858d44b1b28d40' as importar_del_29,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure) = 'f913cd5e8167cf0ef77350f0ab0f4a5f' as resolver_prorroga_del_22,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure) = '3877332cb8c8710cf0e98f93fcf25462' as guarda_hallazgos_del_28,
  (select tgenabled = 'D' from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass) as disparador_requerimientos_desactivado,
  (select qual like '%control_interno%' from pg_policies where tablename = 'pm_acciones' and policyname = 'pm_acc_del') as politica_acciones_del_28;
