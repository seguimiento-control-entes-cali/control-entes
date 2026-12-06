-- =====================================================================
-- 39 · Planes de mejoramiento y requerimientos: que lo que PERMITE la base concuerde con lo que MUESTRA la pantalla
-- (pedido de Erika, 5-dic-2026; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md, hallazgos H2, H4, H5, H7, H8, H10 y H13).
-- Criterio: los permisos por rol acordados con Control Interno el 17-nov-2026. Si el rol DEBE poder hacerlo, la
-- pantalla lo muestra; si NO debe, la base lo niega.
--
--   H2  · Control Interno ya no reporta avances en la base (la pantalla nunca se lo ofreció); y un avance solo se
--         reporta con el plan suscrito y el hallazgo validado por Control Interno.
--   H4  · Control Interno ya no borra acciones sueltas (borrar un hallazgo completo sigue funcionando: sus acciones
--         se van en cascada).
--   H5  · La dependencia ya no crea ni borra planes o hallazgos «a mano»: solo entran por el cargue del informe
--         (pm_importar, que es security definer y no pasa por estas políticas).
--   H7  · El mensaje de pm_revisar_formulacion dice quién valida de verdad (Control Interno y el Super administrador).
--   H8  · El aviso de «informe ya cargado» ya no muestra el correo de quien lo cargó: muestra la dependencia (o
--         «Control Interno») y la fecha.
--   H10 · La base exige el soporte: un avance se reporta con el PDF del soporte o con el radicado ORFEO; un
--         requerimiento solo se cierra con la función de cierre, que exige el PDF (no se puede crear ya cerrado ni
--         cerrar con un update directo, tampoco el Super administrador).
--   H13 · Nadie (tampoco el Super administrador) escribe directo el estado de la formulación ni la fecha del SIA:
--         cambian solo con las funciones del módulo (enviar, validar o devolver, anotar el SIA).
--   H15 · Control Interno registra las prórrogas (decisión de Erika, 5-dic-2026: las concede la Contraloría y en la app las
--         registra Control Interno; el Super administrador, como respaldo). Corrige un error que ya existía: la función
--         pm_resolver_prorroga cambia el plazo de la acción (fecha_fin y fecha_fin_original) sin la marca pm.interno, y la
--         guarda de acciones del script 31 se lo rechazaba a Control Interno («Control Interno no modifica la acción»).
--         Ahora la función activa pm.interno solo alrededor de ese cambio, como las demás funciones del módulo; la revisión
--         del rol y todas las reglas del artículo 16 siguen antes y no cambian.
--
-- Lo que NO cambia: el 40 trae lo que depende de la decisión sobre H1 y H3 (suscribir con todo validado y que nadie
-- valide su propio trabajo). Este script no toca datos existentes: las reglas se aplican hacia adelante.
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida (huella md5 del
-- código sin CR: la vigente de los scripts 22, 28, 29 y 36, o la que deja este script) y que siga siendo security
-- definer con search_path=public (la función del disparador de hallazgos solo se revisa por su huella). Si algo no
-- coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final prueba, dentro de la misma
-- transacción y deshaciendo cada prueba, que el disparador de requerimientos y la guarda de hallazgos negaron lo
-- que debían; si alguna falla, se deshace todo.
-- Un efecto que se avisa: ejecutar este script DESPUÉS del 40 se detiene en la protección (el 40 vuelve a
-- reemplazar tres de estas funciones): es lo correcto, el 39 no debe pisar al 40.
-- Los permisos de ejecución son los vigentes (13:380-387, 22, 26:17-18, 28:357-360, 29:113-114, 36): se reaplican
-- tal cual, sin dar ninguno más; service_role no se toca.
-- Requiere: scripts 01 a 37. Se puede ejecutar más de una vez (antes del 40). No cambia datos.
-- NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- Reversa: supabase/consultas/deshacer_39.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente de los scripts 22, 28, 29 y 36; versión de este script)
    'pm_reportar_avance',     jsonb_build_array('9353a8d39696fa63eaeaeb1ac3b2ed35', '0691154ee2bb0abc65c18911b9911629'),
    'cerrar_requerimiento',   jsonb_build_array('37c894c82b4b753b3e4eb41059c7d462', 'dfdde9a1a4670d9d9e734f5c37be7bed'),
    'pm_revisar_formulacion', jsonb_build_array('a7550573cd7ffc912805f6d79adf153b', 'f95484faaab010ed060edfa42aac3bb2'),
    'pm_buscar_informe',      jsonb_build_array('1fde0bd1f88b481ae553c3323f8708fe', 'df489c1313aedc61a97d118e61965480'),
    'pm_importar',            jsonb_build_array('b63c6f87d5f93c6762858d44b1b28d40', '674747ef175345c06f160954e727a949'),
    'pm_resolver_prorroga',   jsonb_build_array('f913cd5e8167cf0ef77350f0ab0f4a5f', 'a425c1497b564d0b86206c41ac34320b'));
  v_guarda constant jsonb := jsonb_build_object(
    -- función de disparador (no es security definer): solo la huella
    'pm_hallazgos_rol_guard', jsonb_build_array('3877332cb8c8710cf0e98f93fcf25462', '56f7c1f11277551593d538a9f4164ea9'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas, true as definer from jsonb_each(v_esperadas)
           union all
           select key, value, false from jsonb_each(v_guarda) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(replace(p.prosrc, E'\r', ''))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if r.definer and not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  -- Las políticas que se cambian deben existir (si no, no es la base que este script espera)
  if (select count(*) from pg_policies
       where (schemaname = 'public' and tablename = 'pm_acciones' and policyname = 'pm_acc_del')
          or (schemaname = 'public' and tablename = 'pm_planes' and policyname in ('pm_planes_ins', 'pm_planes_upd'))
          or (schemaname = 'public' and tablename = 'pm_hallazgos' and policyname in ('pm_hall_ins', 'pm_hall_del'))
          or (schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_ins_pm')) <> 6 then
    raise exception 'Faltan políticas que este script cambia (pm_acc_del, pm_planes_ins, pm_planes_upd, pm_hall_ins, pm_hall_del, soportes_ins_pm). No se cambió nada.';
  end if;
end $$;

-- 2. Políticas (RLS): solo cambian los roles que pueden ---------------------------------------------------------
-- H4 · las acciones sueltas las borra el Super administrador o la dependencia (en borrador o devuelto); Control
-- Interno ya no. Borrar un hallazgo completo sigue funcionando para Control Interno: las acciones se van en cascada
-- y la cascada no pasa por esta política (se prueba en tests/rls.test.mjs).
alter policy pm_acc_del on public.pm_acciones
  using (public.current_rol() = 'admin'
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));

-- H5 · planes y hallazgos nuevos: solo el Super administrador y Control Interno directamente; la dependencia
-- los trae cargando el informe (pm_importar). La dependencia sigue leyendo el plan que cargó (pm_planes_read) y
-- sigue actualizando sus hallazgos (análisis de causa, pm_hall_upd).
alter policy pm_planes_ins on public.pm_planes
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_planes_upd on public.pm_planes
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_ins on public.pm_hallazgos
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_del on public.pm_hallazgos
  using (public.current_rol() in ('admin','control_interno'));

-- H2 (complemento) · la política que dejaba a Control Interno subir soportes de avances (carpeta pm/) ya no se
-- usa: Control Interno no reporta avances. Se cierra (no se borra, para poder revertir con el mismo nombre).
alter policy soportes_ins_pm on storage.objects
  with check (false);

-- 3. Funciones ---------------------------------------------------------------------------------------------------
-- H2 y H10 · pm_reportar_avance: copia de la del script 22. Cambios: (a) Control Interno no reporta; (b) el plan debe
-- estar suscrito y el hallazgo validado por Control Interno; (c) soporte obligatorio: el PDF o el radicado ORFEO.
-- Las revisiones nuevas de soporte van DESPUÉS de todas las anteriores y justo antes de escribir, para no cambiar
-- los mensajes que ya esperan las pruebas.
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

-- H10 · cerrar_requerimiento: copia de la del script 36. Cambios: (a) exige el PDF del soporte (la ruta empieza por la
-- vigencia del requerimiento y trae la huella SHA-256), después de todas las revisiones anteriores; (b) pone la marca
-- interna req.interno solo durante su update, para que el disparador de abajo la deje pasar.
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

-- H7 · pm_revisar_formulacion: copia de la del script 28; cambia solo el texto del permiso.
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

-- H8 · pm_buscar_informe: copia de la del script 28; «creado_por» pasa a ser «quién y cuándo», sin correo.
-- (Las columnas que devuelve no cambian: la app las conoce.) Usa el rol y la dependencia ACTUALES de la cuenta.
create or replace function public.pm_buscar_informe(p_contraloria text, p_numero text)
returns table (plan_id uuid, ejercicio text, creado_por text, fecha_suscripcion date)
language sql stable security definer set search_path = public as $$
  select p.id, p.ejercicio,
         coalesce(case when pr.rol in ('secretario','enlace') then d.nombre
                       when pr.rol = 'control_interno' then 'Control Interno'
                       when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta')
           || ' el ' || to_char((p.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY'),
         p.fecha_suscripcion
    from public.pm_planes p
    left join public.profiles pr on pr.id = p.created_by
    left join public.dependencias d on d.id = pr.dependencia_id
   where public.current_rol() is not null
     and length(trim(coalesce(p_numero, ''))) > 0
     and lower(trim(p.numero_informe)) = lower(trim(p_numero))
     and lower(trim(p.contraloria)) = lower(trim(coalesce(p_contraloria, '')))
$$;

-- H8 · pm_importar: copia de la del script 29; cambia solo el aviso de informe repetido (sin correo).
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
    select p2.ejercicio,
           coalesce(case when pr.rol in ('secretario','enlace') then d2.nombre
                         when pr.rol = 'control_interno' then 'Control Interno'
                         when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta') as quien,
           to_char((p2.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY') as cuando into v_dup
      from public.pm_planes p2
      left join public.profiles pr on pr.id = p2.created_by
      left join public.dependencias d2 on d2.id = pr.dependencia_id
     where lower(trim(p2.numero_informe)) = lower(trim(pl->>'numero_informe'))
       and lower(trim(p2.contraloria)) = lower(trim(coalesce(pl->>'contraloria', '')))
     limit 1;
    if found then
      raise exception 'Este informe ya fue cargado (plan «%», por % el %). Pida a Control Interno que le asigne sus hallazgos.',
        v_dup.ejercicio, v_dup.quien, v_dup.cuando;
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

-- H13 · pm_hallazgos_rol_guard: copia de la del script 28 con dos cambios y nada más:
--   (1) UPDATE: la revisión «el estado de la formulación y la fecha del SIA solo cambian con las funciones del módulo»
--       pasa a ir ANTES de la salida del Super administrador (antes lo dejaba escribir esas columnas directo);
--   (2) INSERT: a quien tiene usuario y no usa las funciones del módulo (también el Super administrador) se le reinician
--       las mismas columnas que a los demás. Se conserva, por ahora, la regla «si el plan ya no está en formulación, el
--       hallazgo del Super administrador queda validado» (el script 40 la quita junto con H1).
-- Las funciones del módulo activan pm.interno antes de su update y las tareas del servidor y el SQL Editor no tienen
-- usuario (auth.uid() nulo): siguen pasando.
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

-- H15 · pm_resolver_prorroga: copia de la del script 22; el único cambio es que activa pm.interno (y lo apaga) solo alrededor
-- del cambio de plazo de la acción. Las guardas de rol de las acciones saltan con esa marca; la función revisa antes que la
-- sesión sea del Super administrador o de Control Interno (la dependencia no llega), y las reglas del artículo 16 (más de la
-- mitad de la meta, hasta el 30 % del plazo inicial) se aplican antes de escribir.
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
    perform set_config('pm.interno', '1', true);
    update public.pm_acciones set fecha_fin_original = coalesce(fecha_fin_original, fecha_fin), fecha_fin = v.fecha_nueva
     where id = a.id;
    perform set_config('pm.interno', '', true);
  end if;
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
end $$;

-- 4. Permisos de ejecución vigentes (sin dar ninguno más) -------------------------------------------------------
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

-- 5. H10 · el requerimiento solo se cierra con la función de cierre -------------------------------------------------
-- Función y disparador NUEVOS (no reemplazan nada). Pasan: el SQL Editor y las tareas del servidor (sin usuario) y
-- la función cerrar_requerimiento (marca req.interno durante su update). Un requerimiento nuevo nace abierto y
-- ninguna escritura directa toca el estado, el radicado de salida, la fecha de cierre ni el soporte. Si algún día hay
-- que reabrir uno, se hace por el SQL Editor (queda en la bitácora de auditoría).
create or replace function public.req_cierre_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null or coalesce(current_setting('req.interno', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.estado <> 'abierto' or new.orfeo_salida is not null or new.fecha_cierre is not null
       or new.soporte_path is not null or new.soporte_hash is not null then
      raise exception 'Un requerimiento nuevo empieza abierto: la respuesta ORFEO se registra al cerrarlo, con su PDF.';
    end if;
  elsif new.estado is distinct from old.estado or new.orfeo_salida is distinct from old.orfeo_salida
        or new.fecha_cierre is distinct from old.fecha_cierre or new.soporte_path is distinct from old.soporte_path
        or new.soporte_hash is distinct from old.soporte_hash then
    raise exception 'La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF.';
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard'
                   and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_cierre_guard before insert or update on public.requerimientos
      for each row execute function public.req_cierre_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.requerimientos enable trigger trg_req_cierre_guard;

-- 6. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) sin tocar datos reales: cada prueba crea sus propias filas
-- dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo que hizo el bloque.
do $$
declare
  v_msg text;
  v_ente bigint := (select min(id) from public.entes);
  v_dep  bigint := (select min(id) from public.dependencias);
  v_uid  constant text := '00000000-0000-4000-8000-00000000f039';
  v_plan uuid; v_h uuid;
begin
  -- H10 (a): una sesión con usuario no puede crear un requerimiento ya cerrado
  begin
    perform set_config('request.jwt.claim.sub', v_uid, true);
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre)
    values ('2026ZZ00003901', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30',
            'cerrado', '20269999999999', '2026-01-10');
    v_msg := 'NO SE RECHAZÓ';
  exception when others then
    v_msg := sqlerrm;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  if v_msg is distinct from 'Un requerimiento nuevo empieza abierto: la respuesta ORFEO se registra al cerrarlo, con su PDF.' then
    raise exception 'Autoprueba H10 (crear cerrado) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H10 (b): una sesión con usuario no cierra un requerimiento con un update directo
  begin
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite)
    values ('2026ZZ00003902', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.requerimientos set estado = 'cerrado', orfeo_salida = '20269999999998', fecha_cierre = '2026-01-10'
       where radicado = '2026ZZ00003902';
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  if v_msg is distinct from 'La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF.' then
    raise exception 'Autoprueba H10 (cerrar directo) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H10 (c): sin usuario (SQL Editor, tareas del servidor) la puerta de mantenimiento sigue abierta
  begin
    insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                       estado, orfeo_salida, fecha_cierre)
    values ('2026ZZ00003903', 2026, v_ente, v_dep, 'AUTOPRUEBA del script 39', '2026-01-02', '2026-01-30',
            'cerrado', '20269999999997', '2026-01-10');
    v_msg := 'PASÓ';
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then v_msg := sqlerrm; end if;
  end;
  if v_msg is distinct from 'PASÓ' then
    raise exception 'Autoprueba H10 (sin usuario) fallida: dio «%». Se deshace todo.', v_msg;
  end if;

  -- H13: una sesión con usuario no escribe directo el estado de la formulación ni la fecha del SIA, y un hallazgo
  -- nuevo con esas columnas llenas queda en borrador y sin fecha
  begin
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 39', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_hallazgos (plan_id, numero, descripcion)
    values (v_plan, '1', 'AUTOPRUEBA del script 39') returning id into v_h;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H13 (estado) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    begin
      update public.pm_hallazgos set sia_cargado_at = '2026-01-20' where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H13 (SIA) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, formulacion_estado, sia_cargado_at)
    values (v_plan, '2', 'AUTOPRUEBA del script 39', 'validado', '2026-01-20') returning id into v_h;
    if (select formulacion_estado || '/' || coalesce(sia_cargado_at::text, 'nulo') from public.pm_hallazgos where id = v_h)
       is distinct from 'borrador/nulo' then
      raise exception 'Autoprueba H13 (alta) fallida: el hallazgo nuevo no quedó en borrador y sin fecha del SIA. Se deshace todo.';
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_reportar_avance', 'cerrar_requerimiento', 'pm_revisar_formulacion', 'pm_buscar_informe', 'pm_importar', 'pm_resolver_prorroga')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 6                    as funciones_security_definer,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '0691154ee2bb0abc65c18911b9911629'                                                           as huella_reportar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)
    = 'dfdde9a1a4670d9d9e734f5c37be7bed'                                                         as huella_cerrar_requerimiento,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure)
    = 'f95484faaab010ed060edfa42aac3bb2'                                                       as huella_revisar_formulacion,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_buscar_informe(text, text)'::regprocedure)
    = 'df489c1313aedc61a97d118e61965480'                                                            as huella_buscar_informe,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure)
    = '674747ef175345c06f160954e727a949'                                                                  as huella_importar,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure)
    = 'a425c1497b564d0b86206c41ac34320b'                                                                   as huella_resolver_prorroga,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    = '56f7c1f11277551593d538a9f4164ea9'                                                       as huella_guarda_hallazgos,
  (select qual not like '%control_interno%' from pg_policies where tablename = 'pm_acciones' and policyname = 'pm_acc_del')
                                                                                            as acciones_ci_no_borra,
  (select with_check like '%control_interno%' and with_check not like '%secretario%' from pg_policies where tablename = 'pm_planes' and policyname = 'pm_planes_ins')
  and (select qual not like '%secretario%' and with_check not like '%secretario%' from pg_policies where tablename = 'pm_planes' and policyname = 'pm_planes_upd')
  and (select with_check not like '%secretario%' from pg_policies where tablename = 'pm_hallazgos' and policyname = 'pm_hall_ins')
  and (select qual not like '%secretario%' from pg_policies where tablename = 'pm_hallazgos' and policyname = 'pm_hall_del')
                                                                                            as dependencia_no_crea_planes_ni_hallazgos,
  (select with_check = 'false' from pg_policies where tablename = 'objects' and policyname = 'soportes_ins_pm')
                                                                                            as soportes_ins_pm_cerrada,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and not tgisinternal and tgenabled <> 'D')                                      as disparador_requerimientos,
  position('pr.email' in (select prosrc from pg_proc where oid = 'public.pm_buscar_informe(text, text)'::regprocedure)) = 0
  and position('pr.email' in (select prosrc from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure)) = 0
                                                                                            as informe_repetido_sin_correo,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure,
                               'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure,
                               'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure,
                               'public.pm_buscar_informe(text, text)'::regprocedure,
                               'public.pm_importar(jsonb)'::regprocedure,
                               'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                        as sin_permiso_public,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_buscar_informe(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_importar(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute') as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_buscar_informe(text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_importar(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute') as authenticated_puede;
