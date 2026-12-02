-- =====================================================================
-- 36 · Una sesión SIN rol se niega (hallazgos O6 y O7 de la revisión del 2-dic-2026)
--
-- Qué pasaba: current_rol() devuelve NULL cuando la cuenta está desactivada o cuando es de Super administrador y la
-- sesión no trae el código de verificación de dos pasos (aal1; supabase/27_admin_exige_codigo.sql:28-42). En SQL,
-- «NULL not in (...)» y «NULL <> 'admin'» dan NULL, y un «if» con NULL no entra: la verificación se saltaba.
-- Como las dos funciones de abajo son security definer (se ejecutan con permisos del dueño), una sesión sin rol
-- podía usarlas. El script 19 ya había corregido escalar_requerimiento, pm_revisar_avance, etc. con
-- coalesce(public.current_rol(), '') (19_planes_calificacion_cgsc.sql:99-106); estas dos quedaron sin corregir:
--   O6 · cerrar_requerimiento (22_fecha_colombia.sql:99 y :105): `v_rol not in (...)` y `v_rol <> 'admin'` no
--        rechazaban un rol nulo; esa sesión cerraba el requerimiento de CUALQUIER dependencia.
--   O7 · pm_enviar_formulacion (28_planes_quien_hace_que.sql:275): `not (v_rol = 'admin' or (v_rol in (...) and
--        h.dependencia_id = public.current_dep()))` da NULL con rol nulo (y también con una cuenta de dependencia
--        que no tiene dependencia asignada, porque `x = NULL` es NULL): esa sesión enviaba a Control Interno la
--        formulación de CUALQUIER hallazgo.
--
-- Qué cambia: SOLO la comparación. Cada función queda igual que su última versión vigente (cerrar_requerimiento del
-- 22, pm_enviar_formulacion del 28); el rol nulo (y la falta de dependencia) se niega.
--   · cerrar_requerimiento:    `coalesce(v_rol, '') not in (...)` y `v_rol is distinct from 'admin'`.
--   · pm_enviar_formulacion:   `not coalesce(<la misma condición>, false)`.
--
-- Qué NO cambia ni se toca (revisado el 2-dic-2026, ver el informe del encargo): las funciones que ya usan
-- coalesce, `is distinct from` o `v_rol is null`, las políticas RLS (un rol nulo no entra en `in (...)` ni en `= ...`) y
-- los disparadores de guarda (pm_*_rol_guard), que limitan QUÉ campos cambia cada rol pero no autorizan: con rol
-- nulo las políticas RLS ya niegan el cambio antes.
--
-- Protección: antes de cambiar algo revisa que cada función sea una versión conocida (huella md5 del código sin CR:
-- la de los scripts 22 y 28, o la que deja este script) y que siga siendo security definer con search_path=public.
-- Si algo no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final se prueba una
-- sesión sin rol: debe ser rechazada, y si no lo es, todo se deshace.
-- Los permisos son los vigentes (01_schema.sql:381 y 26_permisos_sobrantes.sql:17-18 para cerrar_requerimiento;
-- 28_planes_quien_hace_que.sql:357-360 para pm_enviar_formulacion): se reaplican tal cual, sin dar ninguno más;
-- service_role no se toca.
-- Requiere: scripts 01 a 34 (el 35 es del cifrado del celular y no es requisito). Se puede ejecutar más de una vez.
-- No cambia datos. NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión de los scripts 22 y 28, versión de este script)
    'cerrar_requerimiento',  jsonb_build_array('33f3daf9abb9a3d37db5be767bfaaec7', '37c894c82b4b753b3e4eb41059c7d462'),
    'pm_enviar_formulacion', jsonb_build_array('de0c4046d23fb5a08b74602002e8a613', '20ffa30b49872d61f9e3cc867c3f0818'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(replace(p.prosrc, E'\r', ''))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- 2. O6 · cerrar_requerimiento: copia de la del script 22; cambian solo las dos comparaciones con el rol.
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

-- 3. O7 · pm_enviar_formulacion: copia de la del script 28; cambia solo la condición del permiso.
create or replace function public.pm_enviar_formulacion(p_hallazgo uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  h public.pm_hallazgos;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into h from public.pm_hallazgos where id = p_hallazgo for update;
  if h.id is null then raise exception 'Hallazgo no encontrado'; end if;
  if not coalesce(v_rol = 'admin' or (v_rol in ('secretario','enlace') and h.dependencia_id = public.current_dep()), false) then
    raise exception 'Solo la dependencia responsable del hallazgo envía su formulación';
  end if;
  if h.formulacion_estado not in ('borrador','devuelto') then
    raise exception 'Este hallazgo ya fue enviado o validado';
  end if;
  if h.causa_metodo = '' or length(trim(h.causa_raiz)) < 10 then
    raise exception 'Falta el análisis de causa: elija el método y escriba la causa raíz';
  end if;
  if not exists (select 1 from public.pm_acciones where hallazgo_id = h.id) then
    raise exception 'Falta formular al menos una acción para este hallazgo';
  end if;
  perform set_config('pm.interno', '1', true);
  update public.pm_hallazgos
     set formulacion_estado = 'enviado', formulacion_enviado_por = v_mail, formulacion_enviado_at = now()
   where id = h.id;
  perform set_config('pm.interno', '', true);
end $$;

-- 4. Permisos vigentes (sin dar ninguno más)
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;
revoke execute on function public.pm_enviar_formulacion(uuid) from public, anon;
grant execute on function public.pm_enviar_formulacion(uuid) to authenticated;

-- 5. Autoprueba: una sesión sin rol (aquí, el editor SQL no tiene sesión de usuario: auth.uid() es NULL y
--    current_rol() también) debe ser rechazada por cerrar_requerimiento. Si no, se deshace todo.
do $$
declare v_msg text;
begin
  begin
    perform public.cerrar_requerimiento(gen_random_uuid(), '00000000000000', public.hoy_colombia());
    v_msg := 'NO SE RECHAZÓ';
  exception when others then
    v_msg := sqlerrm;
  end;
  if v_msg is distinct from 'Tu rol no puede registrar respuestas ORFEO' then
    raise exception 'Autoprueba fallida: una sesión sin rol debía ser rechazada y dio «%». Se deshace todo.', v_msg;
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento', 'pm_enviar_formulacion')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2        as funciones_security_definer,
  position('coalesce(v_rol, '''') not in (''admin'',''secretario'',''enlace'')' in
           (select p.prosrc from pg_proc p where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)) > 0
  and position('v_rol is distinct from ''admin''' in
           (select p.prosrc from pg_proc p where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)) > 0
                                                                                  as cerrar_niega_rol_nulo,
  position('if not coalesce(v_rol = ''admin'' or' in
           (select p.prosrc from pg_proc p where p.oid = 'public.pm_enviar_formulacion(uuid)'::regprocedure)) > 0
                                                                                  as enviar_niega_rol_nulo,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure,
                               'public.pm_enviar_formulacion(uuid)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')              as sin_permiso_public,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_enviar_formulacion(uuid)', 'execute')
                                                                                  as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_enviar_formulacion(uuid)', 'execute')
                                                                                  as authenticated_puede;
