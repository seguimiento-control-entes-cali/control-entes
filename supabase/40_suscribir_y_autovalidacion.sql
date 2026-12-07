-- =====================================================================
-- 40 · Planes de mejoramiento: suscribir solo con todo validado (H1) y que nadie valide su propio trabajo (H3, variante A)
-- (decisiones de Erika del 5-dic-2026; plan docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md, §1, §2 y §2.3).
--
--   H1  · Un plan NO entra a «en ejecución» (desde formulación, desde cerrado o al crearlo) mientras no tenga acciones,
--         tenga un hallazgo sin acciones, tenga observaciones de Control Interno pendientes o tenga algún hallazgo que
--         Control Interno no haya validado. Vale para todos los roles, también el Super administrador. Los textos son
--         los mismos de la ventana «Aprobar y suscribir» (frontend/src/dominio/planes-oficio.ts). Un plan creado desde
--         la app nace en formulación (para registrar uno ya suscrito está «Importar Excel», que no cambia).
--   H3-A· Nadie valida ni devuelve lo que él mismo envió o reportó. El Super administrador sigue pudiendo validar como
--         respaldo, pero no lo suyo: pm_revisar_formulacion y pm_revisar_avance lo comprueban, y pm_reportar_avance ya no
--         valida «de inmediato»; y el Super administrador ya NO reporta avances (decisión de Erika, 5-dic-2026: reporta solo
--         la dependencia y Control Interno revisa; «Importar Excel» no cambia). Para la formulación se guarda el id de quien la envió (columna nueva
--         pm_hallazgos.formulacion_enviado_uid, que solo maneja la guarda del hallazgo).
--   2.3 · El análisis de causa y las acciones (en sus columnas de formulación) los formula SOLO la dependencia: el Super
--         administrador no los crea, cambia ni borra en ningún estado del hallazgo (decisión de Erika del 5-dic-2026:
--         «el que cambia la causa o las acciones es la dependencia; Control Interno revisa, valida y devuelve»). Si hay
--         un error, Control Interno devuelve el hallazgo y la dependencia lo corrige y lo vuelve a enviar. Esto
--         REEMPLAZA la idea anterior de que un hallazgo validado modificado por el Super administrador volviera a
--         «enviado». Un hallazgo que el Super administrador agrega a mano nace en borrador y con la causa vacía.
--         Siguen pudiendo: las columnas de seguimiento de las acciones (observación y calificación de Control Interno,
--         verificación del DACI, avance y fecha de corte), las funciones del módulo (entre ellas pm_resolver_prorroga, que
--         desde el 39 activa pm.interno al cambiar el plazo) (importar, restaurar de la papelera), el SQL Editor y las tareas sin usuario, y borrar un plan o un
--         hallazgo completo (sus acciones se van en cascada).
--
-- Qué NO cambia: las funciones del módulo (importar, restaurar de la papelera, enviar, validar, anotar el SIA),
-- el SQL Editor y las tareas del servidor (sin usuario) siguen pasando; «Importar Excel» queda como está (decisión de
-- Erika). No se cambian datos existentes: las reglas se aplican hacia adelante (un plan que ya está en ejecución no se
-- toca; solo se mira la ENTRADA a ejecución). Los hallazgos enviados antes de este script se comparan por correo
-- (no tienen id): si esa cuenta cambia de correo, la comparación no la reconoce (hallazgo H14, decisión de Erika:
-- no se hace nada).
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida (huella md5 del
-- código sin CR: la del script 39 o 19 o 31, según la función, o la que deja este script) y que siga siendo security
-- definer con search_path=public (las funciones de disparador solo por su huella). Esto exige que el 39 ya esté
-- ejecutado. Si algo no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final prueba,
-- dentro de la misma transacción y deshaciendo cada prueba, las reglas nuevas; si alguna falla, se deshace todo.
-- Los permisos de ejecución son los vigentes (19:155-158, 13, 22): se reaplican tal cual; service_role no se toca.
-- Requiere: scripts 01 a 37 y el 39. Se puede ejecutar más de una vez. No cambia datos.
-- NO ejecutar en producción sin aprobación de Erika: primero en control-entes-prueba.
-- Reversa: supabase/consultas/deshacer_40.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión que deja el script 39 o la de los scripts 19; versión de este script)
    'pm_reportar_avance',     jsonb_build_array('0691154ee2bb0abc65c18911b9911629', '78dfb855dfbcc28ed4c46d8203179c92'),
    'pm_revisar_formulacion', jsonb_build_array('f95484faaab010ed060edfa42aac3bb2', 'f14d1bb645a14ae577bb91df74b6bc38'),
    'pm_revisar_avance',      jsonb_build_array('68c86973f0bb03be81d98feb9dd7b4f1', 'f585a19ef5ecf982f62659cacb01a121'));
  v_guardas constant jsonb := jsonb_build_object(
    -- funciones de disparador (no son security definer): solo la huella
    'pm_hallazgos_rol_guard', jsonb_build_array('56f7c1f11277551593d538a9f4164ea9', '680257d178e2a23968a80b6e58420c7c'),
    'pm_acciones_rol_guard',  jsonb_build_array('7a2357f9f2dd65f1991e435f43388d19', 'f82e28da6fbe0ed8ca1e31678027ef0f'));
  -- Variantes de la versión previa que solo difieren en espacios (se aceptan además de las de arriba).
  -- pm_revisar_avance en producción (lectura del 6-dic-2026): el texto del 19 con saltos de línea de Windows (CRLF) y
  -- un espacio en las 2 líneas vacías; sin espacios es idéntico al del 19, comentarios incluidos (f64b96da…).
  v_variantes constant jsonb := jsonb_build_object(
    'pm_revisar_avance',      jsonb_build_array('34f959a698bb66f957e17ae51543815b'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas, true as definer from jsonb_each(v_esperadas)
           union all
           select key, value, false from jsonb_each(v_guardas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and (r.huellas ? md5(replace(p.prosrc, E'\r', ''))
                           or coalesce(v_variantes -> r.nombre, '[]'::jsonb) ? md5(replace(p.prosrc, E'\r', '')))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿falta ejecutar el script 39?). No se cambió nada.', r.nombre;
    end if;
    if r.definer and not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- 2. Columna nueva: quién envió la formulación (id de la cuenta) --------------------------------------------------------
-- Sin valor por defecto. Solo la maneja pm_hallazgos_rol_guard (ver abajo): ninguna escritura directa la cambia.
alter table public.pm_hallazgos add column if not exists formulacion_enviado_uid uuid;

-- 3. Funciones ---------------------------------------------------------------------------------------------------
-- pm_hallazgos_rol_guard: copia de la del script 39 con estos cambios:
--   (1) formulacion_enviado_uid se llena ANTES de cualquier salida (pm_enviar_formulacion activa pm.interno y la guarda
--       saldría sin llenarla); es el id de la sesión (auth.uid()) también dentro de una función security definer;
--   (2) nadie la escribe directo: está en la lista de columnas que solo cambian con las funciones del módulo;
--   (3) al crear con usuario queda nula (con pm.interno, por ejemplo al restaurar de la papelera, conserva la de la fila);
--   (4) el hallazgo que el Super administrador agrega a mano ya no queda «validado» solo porque el plan no esté en
--       formulación (H1): sigue el camino de todos (borrador); solo lo importado por la función del módulo y lo que crean
--       las tareas sin usuario se conservan como antes;
--   (5) §2.3 (decisión de Erika del 5-dic-2026): el Super administrador nunca cambia el análisis de causa (se rechaza en
--       cualquier estado) y el hallazgo que agrega a mano nace con la causa vacía, como el de Control Interno: la formula la
--       dependencia.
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
    -- estado de formulación escrito a mano, sin fecha del SIA y sin quién lo envió
    new.formulacion_estado := 'borrador';
    new.formulacion_obs := ''; new.formulacion_enviado_por := ''; new.formulacion_enviado_at := null;
    new.formulacion_revisado_por := ''; new.formulacion_revisado_at := null; new.sia_cargado_at := null;
    new.formulacion_enviado_uid := null;
    if v_rol in ('secretario', 'enlace') then
      new.eval_cgsc := ''; new.eval_cgsc_obs := ''; new.eval_cgsc_fecha := null;
    elsif v_rol in ('control_interno', 'admin') then
      new.causa_metodo := ''; new.causa_raiz := ''; new.causa_documento := ''; new.causa_detalle := '{}'::jsonb;
    end if;
    return new;
  end if;

  -- Quién envió: se guarda al pasar a «enviado» (lo hacen las funciones del módulo, con pm.interno)
  if new.formulacion_estado = 'enviado' and old.formulacion_estado is distinct from 'enviado' then
    new.formulacion_enviado_uid := auth.uid();
  end if;
  -- El estado de la formulación, la fecha del SIA y quién envió solo cambian con las funciones del módulo (TODOS los roles)
  if not (public.pm_interno() or auth.uid() is null) then
    if new.formulacion_estado is distinct from old.formulacion_estado
       or new.formulacion_obs is distinct from old.formulacion_obs
       or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
       or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
       or new.formulacion_enviado_uid is distinct from old.formulacion_enviado_uid
       or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
       or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
       or new.sia_cargado_at is distinct from old.sia_cargado_at then
      raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
    end if;
  end if;
  if public.pm_interno() or auth.uid() is null then return new; end if;
  if v_rol = 'admin' then
    if new.causa_metodo is distinct from old.causa_metodo or new.causa_raiz is distinct from old.causa_raiz
       or new.causa_documento is distinct from old.causa_documento
       or new.causa_detalle is distinct from old.causa_detalle then
      raise exception 'El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve';
    end if;
    return new;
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

-- pm_acciones_rol_guard: copia de la del script 31; se agrega, antes de la salida del Super administrador, la regla de
-- §2.3 (decisión de Erika del 5-dic-2026) para el Super administrador con usuario y sin pm.interno: no crea, no borra y no
-- cambia las columnas de formulación de una acción, en ningún estado del hallazgo; la dependencia las formula y Control
-- Interno las valida o las devuelve. Las columnas de seguimiento (observación y calificación de Control Interno,
-- verificación del DACI, avance y fecha de corte) no cuentan. El plazo (fecha_fin y fecha_fin_original) SÍ cuenta: lo
-- cambia la resolución de una prórroga, que es una función del módulo (pm_resolver_prorroga activa pm.interno desde el 39) y
-- por eso no pasa por esta regla; una escritura directa del plazo se rechaza.
-- Al borrar un plan o un hallazgo completo, sus acciones se van en cascada: el plan o el hallazgo ya no existe y la
-- regla no actúa.
create or replace function public.pm_acciones_rol_guard()
returns trigger language plpgsql as $$
declare
  v_rol text := public.current_rol();
  v_dif text[];
  v_cambia boolean;
  v_hallazgo uuid;
begin
  if v_rol = 'admin' and not (public.pm_interno() or auth.uid() is null) then
    v_hallazgo := case when tg_op = 'DELETE' then old.hallazgo_id else new.hallazgo_id end;
    -- Con el hallazgo y el plan vivos (si ya no existen, es la cascada de borrar el plan o el hallazgo completo)
    if exists (select 1 from public.pm_hallazgos where id = v_hallazgo)
       and (tg_op <> 'DELETE' or exists (select 1 from public.pm_planes where id = old.plan_id)) then
      if tg_op = 'UPDATE' then
        select count(*) > 0 into v_cambia
          from jsonb_each(to_jsonb(new)) n(k, v)
         where n.v is distinct from to_jsonb(old) -> n.k
           and k not in ('obs_ci', 'obs_ci_estado', 'obs_ci_at', 'cal_cumplimiento', 'cal_efectividad',
                         'dependencia_id', 'updated_at', 'daci_verificacion', 'daci_fecha', 'daci_observacion',
                         'daci_por', 'avance', 'fecha_corte');
      else
        v_cambia := true;
      end if;
      if v_cambia then
        raise exception 'Las acciones las formula la dependencia; Control Interno las valida o las devuelve';
      end if;
    end if;
  end if;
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

-- H3-A · pm_revisar_formulacion: copia de la del script 39; agrega que nadie valida ni devuelve lo que él mismo envió.
-- Compara por id (formulacion_enviado_uid); si es nulo (hallazgos enviados antes de este script), por correo.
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
  if (h.formulacion_enviado_uid is not null and h.formulacion_enviado_uid = auth.uid())
     or (h.formulacion_enviado_uid is null and h.formulacion_enviado_por <> ''
         and lower(h.formulacion_enviado_por) = lower(v_mail)) then
    raise exception 'No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno';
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

-- H3-A · pm_revisar_avance: copia de la del script 19; agrega que nadie valida ni devuelve un avance que él mismo reportó.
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
  if v.reportado_por is not null and v.reportado_por = auth.uid() then
    raise exception 'Un avance no lo valida quien lo reportó';
  end if;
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

-- H3-A · pm_reportar_avance: copia de la del script 39; «validar de inmediato» ya no existe (el parámetro p_validar se
-- deja para no cambiar la firma que usan las apps: si viene en verdadero, se rechaza).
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

-- 4. Permisos de ejecución vigentes (sin dar ninguno más) -------------------------------------------------------
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;
revoke execute on function public.pm_revisar_formulacion(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_formulacion(uuid, text, text) to authenticated;
revoke all on function public.pm_revisar_avance(uuid, text, text) from public, anon;
grant execute on function public.pm_revisar_avance(uuid, text, text) to authenticated;

-- 5. H1 · suscribir solo con todo validado -----------------------------------------------------------------------
-- Función y disparador NUEVOS (no reemplazan nada). Se llama «trg_pm_planes_suscribir_guard» para que, en el orden
-- alfabético en que PostgreSQL ejecuta los disparadores, quede entre el del rol (trg_pm_planes_rol_guard) y el de la
-- fecha de actualización (trg_pm_planes_touch). Los textos y el orden son los de la ventana «Aprobar y suscribir»
-- (frontend/src/dominio/planes-oficio.ts); la base se detiene en el primero que encuentra. Las funciones del módulo
-- (importar, restaurar de la papelera) y las tareas sin usuario no pasan por esta regla.
create or replace function public.pm_planes_suscribir_guard()
returns trigger language plpgsql as $$
declare v_n int; v_lista text;
begin
  if public.pm_interno() or auth.uid() is null then return new; end if;
  -- Un plan creado desde la app nace en formulación (para un plan ya suscrito: «Importar Excel», que usa pm.interno)
  if tg_op = 'INSERT' then
    if new.estado = 'en_ejecucion' then
      raise exception 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».';
    end if;
    return new;
  end if;
  -- Cualquier ENTRADA a ejecución (desde formulación, desde cerrado, en uno o en dos pasos)
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if not exists (select 1 from public.pm_acciones where plan_id = new.id) then
      raise exception 'El plan no tiene acciones.';
    end if;
    select count(*), string_agg(h.numero, ', ' order by h.orden, h.numero collate "C") into v_n, v_lista
      from public.pm_hallazgos h
     where h.plan_id = new.id and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = h.id);
    if v_n > 0 then
      raise exception 'Hallazgos sin acciones: %.', v_lista;
    end if;
    select count(*) into v_n from public.pm_acciones where plan_id = new.id and obs_ci_estado = 'pendiente';
    if v_n > 0 then
      raise exception '% observación(es) de Control Interno pendientes.', v_n;
    end if;
    select count(*), string_agg(h.numero, ', ' order by h.orden, h.numero collate "C") into v_n, v_lista
      from public.pm_hallazgos h where h.plan_id = new.id and h.formulacion_estado <> 'validado';
    if v_n > 0 then
      raise exception 'Faltan % hallazgo(s) por validar por Control Interno: %.', v_n, v_lista;
    end if;
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_planes_suscribir_guard before insert or update of estado on public.pm_planes
      for each row execute function public.pm_planes_suscribir_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.pm_planes enable trigger trg_pm_planes_suscribir_guard;

-- 6. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) sin tocar datos reales: cada prueba crea sus propias filas
-- dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo que hizo el bloque.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f040';
  v_plan uuid; v_h uuid;
begin
  begin
    -- H1 · crear un plan ya en ejecución con usuario
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
      values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 40', '2026-01-15', 'en_ejecucion');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».' then
      raise exception 'Autoprueba H1 (crear en ejecución) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H1 · plan en formulación con un hallazgo en borrador y una acción: no entra a ejecución
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 40', '2026-01-15', 'formulacion')
    returning id into v_plan;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El plan no tiene acciones.' then
      raise exception 'Autoprueba H1 (sin acciones) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 40')
    returning id into v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 40', '2026-02-01', '2026-12-31');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'Faltan 1 hallazgo(s) por validar por Control Interno: 1.' then
      raise exception 'Autoprueba H1 (hallazgo sin validar) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H3-A · nadie escribe directo quién envió la formulación
    begin
      update public.pm_hallazgos set formulacion_enviado_uid = v_uid::uuid where id = v_h;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then
      v_msg := sqlerrm;
    end;
    if v_msg is distinct from 'El estado de la formulación cambia al enviarla, validarla o devolverla' then
      raise exception 'Autoprueba H3-A (columna protegida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- H3-A · un hallazgo nuevo con usuario nace con esa columna nula
    insert into public.pm_hallazgos (plan_id, numero, descripcion, formulacion_enviado_uid)
    values (v_plan, '2', 'AUTOPRUEBA del script 40', v_uid::uuid) returning id into v_h;
    if (select formulacion_enviado_uid from public.pm_hallazgos where id = v_h) is not null then
      raise exception 'Autoprueba H3-A (alta) fallida: el hallazgo nuevo conservó formulacion_enviado_uid. Se deshace todo.';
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
      and p.proname in ('pm_reportar_avance', 'pm_revisar_formulacion', 'pm_revisar_avance')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 3                    as funciones_security_definer,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '78dfb855dfbcc28ed4c46d8203179c92'                                                           as huella_reportar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure)
    = 'f14d1bb645a14ae577bb91df74b6bc38'                                                       as huella_revisar_formulacion,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_revisar_avance(uuid, text, text)'::regprocedure)
    = 'f585a19ef5ecf982f62659cacb01a121'                                                            as huella_revisar_avance,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    = '680257d178e2a23968a80b6e58420c7c'                                                       as huella_guarda_hallazgos,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_acciones_rol_guard()'::regprocedure)
    = 'f82e28da6fbe0ed8ca1e31678027ef0f'                                                        as huella_guarda_acciones,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'pm_hallazgos'
            and column_name = 'formulacion_enviado_uid' and data_type = 'uuid')            as columna_enviado_uid,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard' and tgrelid = 'public.pm_planes'::regclass
            and not tgisinternal and tgenabled <> 'D')                                      as disparador_suscribir,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'          as orden_de_disparadores,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid in ('public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure,
                               'public.pm_revisar_formulacion(uuid, text, text)'::regprocedure,
                               'public.pm_revisar_avance(uuid, text, text)'::regprocedure)
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')                        as sin_permiso_public,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.pm_revisar_avance(uuid, text, text)', 'execute') as sin_permiso_anon,
  has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_formulacion(uuid, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_revisar_avance(uuid, text, text)', 'execute') as authenticated_puede;
