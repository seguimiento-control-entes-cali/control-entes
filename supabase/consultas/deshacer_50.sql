-- =====================================================================
-- REVERSA del script 50 (integridad del hallazgo y de la acción). SOLO si algo sale mal después de aplicarlo.
-- Qué hace: DESACTIVA los tres disparadores del 50 (no los borra; sus funciones quedan, sin uso) y devuelve pm_importar a
-- la versión del 39 (copia exacta de 39_alinear_permisos_planes.sql:270-371, con sus permisos 39:493-494). Con eso vuelven
-- a abrirse A-1, A-2, A-3, M-1, M-2, B-1 y B-2 de docs/datic/AUDITORIA_EXPERTA_PLANES.md. No cambia datos: lo que se guardó
-- mientras el 50 estuvo activo se queda como está. Requiere la aprobación expresa de Erika.
-- Volver a aplicar el 50 los activa de nuevo (50, paso 4) y vuelve a poner su pm_importar.
-- Guardia: si pm_importar no es la del 50 ni la del 39, o si alguna función de los disparadores no es la del 50, se
-- detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
declare
  r record;
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_importar(jsonb)')
                    and (md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                           in ('2b48ce1412c24b79263bf48dff093d7c', '6a296d9f6f714701fa5ac54e7c28db6a')
                         or md5(replace(p.prosrc, E'\r', '')) = '674747ef175345c06f160954e727a949')) then
    raise exception 'La función public.pm_importar no es la del script 50 ni la del 39. No se cambió nada.';
  end if;
  for r in select * from (values ('pm_hallazgos_integridad_guard', 'd397f40f53ed4bfecef474a8442f9644'),
                                 ('pm_acciones_integridad_guard',  'a9b876d8a8a7f013f73870b71d1e1bbe'),
                                 ('archivo_doc_integridad_guard',  '834d531702a458ea7ffee7314025ab5d')) v(nombre, huella) loop
    if not exists (select 1 from pg_proc p
                    where p.oid = to_regprocedure('public.' || r.nombre || '()')
                      and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = r.huella) then
      raise exception 'La función public.% no existe o no es la del script 50: el 50 no está aplicado. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if (select count(*) from pg_trigger t
       where (t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
              and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure)
          or (t.tgrelid = 'public.pm_acciones'::regclass and t.tgname = 'trg_pm_acciones_z50_integridad'
              and t.tgfoid = 'public.pm_acciones_integridad_guard()'::regprocedure)
          or (t.tgrelid = 'public.archivo_documentos'::regclass and t.tgname = 'trg_archivo_doc_z50_integridad'
              and t.tgfoid = 'public.archivo_doc_integridad_guard()'::regprocedure)) <> 3 then
    raise exception 'Faltan disparadores del 50 o no usan sus funciones. No se cambió nada.';
  end if;
end $$;

alter table public.pm_hallazgos disable trigger trg_pm_hallazgos_z50_integridad;
alter table public.pm_acciones disable trigger trg_pm_acciones_z50_integridad;
alter table public.archivo_documentos disable trigger trg_archivo_doc_z50_integridad;

-- pm_importar: versión del 39 (copia exacta de 39_alinear_permisos_planes.sql:270-371)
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
revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

commit;

-- Verificación (solo lectura): todo en true
select
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure)
    = '674747ef175345c06f160954e727a949'                                                          as importar_del_39,
  (select count(*) from pg_trigger
    where tgname in ('trg_pm_hallazgos_z50_integridad', 'trg_pm_acciones_z50_integridad', 'trg_archivo_doc_z50_integridad')
      and tgenabled = 'D') = 3                                                                   as disparadores_50_desactivados,
  not has_function_privilege('anon', 'public.pm_importar(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_importar(jsonb)', 'execute')           as permisos_importar,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_hallazgos'::regclass and tgname = 'trg_pm_hallazgos_rol_guard'
            and tgenabled <> 'D')
  and exists (select 1 from pg_trigger where tgrelid = 'public.pm_acciones'::regclass and tgname = 'trg_pm_acciones_rol_guard'
            and tgenabled <> 'D')                                                                as guardas_del_40_siguen;
