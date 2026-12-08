-- =====================================================================
-- 50 · Planes de mejoramiento: integridad del hallazgo y de la acción
-- (auditoría experta del módulo de planes, docs/datic/AUDITORIA_EXPERTA_PLANES.md §3 y §7 tarea 1; hallazgos A-1 en la
-- base, A-2, A-3, M-1, M-2, B-1 y B-2; reproducidos en PGlite sobre main ccf4d49 por tests/integridad-planes-50.test.mjs).
--
--   A-1 · La dependencia responsable de un hallazgo la asignan o la cambian SOLO Control Interno o el Super administrador,
--         y solo con el hallazgo en borrador o devuelto. Antes, Control Interno y el Super administrador podían cambiarla
--         también con el hallazgo enviado o validado (pm_hall_upd 28:230-234 y la guarda del 40 no lo miraban).
--   A-2 · La dependencia solo cambia las columnas de SU formulación del hallazgo: causa_metodo, causa_raiz,
--         causa_documento y causa_detalle (el análisis de causa). El número, la descripción, la causa y el efecto que
--         escribió la Contraloría, la connotación, la cuantía, el macroproceso y el plan son del informe: los corrige
--         Control Interno. Antes la dependencia podía reescribirlos en borrador o devuelto (la guarda 40:157-164 no
--         limitaba columnas). Además, NADIE (con usuario y fuera de las funciones del módulo) pasa un hallazgo a otro
--         plan: el plan suscrito no gana ni pierde hallazgos por un update. Control Interno y el Super administrador
--         siguen corrigiendo la descripción (decisión de Erika: corregir el texto no obliga a revalidar).
--   A-3 · NADIE (con usuario y fuera de las funciones del módulo) pasa una acción a otro hallazgo ni a otro plan. Antes la
--         dependencia podía mover su acción, en borrador o devuelto, a un hallazgo ya validado o a otro plan suyo
--         (pm_acc_upd 28:255-256 solo pedía su dependencia en el «with check»).
--   M-1 · La dependencia no cambia el estado de la observación de Control Interno (obs_ci_estado) ni crea una acción con
--         una observación ya escrita. Antes podía marcarla «atendida» (la guarda 40:236-240 no lo revisaba).
--   M-2 · Las fechas y firmas de Control Interno las pone la base, no el navegador: obs_ci_at = ahora cuando cambia la
--         observación o su estado (nula si se quita; si no cambian, se conserva la de antes); daci_por = el correo de la
--         sesión cuando cambia la verificación del DACI (vacío si se quita; si no cambia, se conserva); daci_fecha no
--         puede ser posterior a hoy (hoy_colombia) y, si no se indica, es hoy.
--   B-1 · Documentos del archivo que registra la dependencia (archivo_documentos): el plan debe ser uno en el que participa
--         (mismo criterio de pm_planes_read), el requerimiento (si lo indica) debe ser de su dependencia, y la ruta debe
--         empezar por «<plan_id>/» y ser un objeto del depósito «archivo» que subió la misma cuenta (patrón del 47). Antes
--         podía enlazar un requerimiento de otra dependencia y registrar la ruta de un archivo ajeno sin registro (por
--         ejemplo, uno que subió Control Interno) y desde ahí leerlo (política archivo_leer_dep 29:131-133). El plan que no
--         ve ya lo frenaba la política (su subconsulta pasa por la RLS): ahora sale un mensaje claro.
--   B-2 · pm_importar: cuando importa una dependencia, un hallazgo del archivo asignado a OTRA dependencia queda sin
--         dependencia (lo asigna después Control Interno, A-1), y el requerimiento y el plan de origen solo se enlazan si
--         ella los ve (si no, quedan vacíos). Lo que importan Control Interno y el Super administrador no cambia
--         (decisión de Erika: «Importar Excel» puede traer planes ya suscritos y avances validados).
--
-- Cómo: TRES disparadores nuevos (BEFORE, por fila) en vez de reescribir políticas o las guardas del 40, para no tocar las
-- 71 políticas del 49 ni sus huellas:
--   trg_pm_hallazgos_z50_integridad  (UPDATE en pm_hallazgos; función pm_hallazgos_integridad_guard)
--   trg_pm_acciones_z50_integridad   (INSERT o UPDATE en pm_acciones; función pm_acciones_integridad_guard)
--   trg_archivo_doc_z50_integridad   (INSERT en archivo_documentos; función archivo_doc_integridad_guard, security definer
--                                     porque lee storage.objects y los planes sin la RLS de quien registra)
-- El «z50» del nombre hace que corran DESPUÉS de las guardas del 13 y del 40 (PostgreSQL ordena los disparadores por
-- nombre): los mensajes que ya existen no cambian. Igual que las guardas del 40, dejan pasar a las funciones del módulo
-- (pm.interno) y a lo que corre sin usuario (SQL Editor, tareas del servidor). Y una sola función se reemplaza:
-- pm_importar (copia de la del 39 con el cambio de B-2).
--
-- Qué NO cambia: las políticas (RLS) y sus huellas del 49 (pm_acc_read incluida); la dependencia sigue formulando su
-- análisis de causa y sus acciones; Control Interno sigue validando, devolviendo, observando, calificando y verificando
-- el DACI; Control Interno y el Super administrador siguen asignando la dependencia en borrador o devuelto; la 3.0 manda
-- el mismo plan y hallazgo al editar una acción (frontend/src/features/planes/Formularios.tsx:524-525) y eso no cuenta como
-- cambio. No se cambian datos existentes: las reglas valen hacia adelante.
--
-- Protección: antes de cambiar algo revisa que pm_importar sea la del 39 o la de este script (huella md5 del código sin CR,
-- cruda o sin espacios al final de línea) y siga security definer con search_path=public; que las guardas del 40
-- (pm_hallazgos_rol_guard y pm_acciones_rol_guard) sean las del 40, porque este script se apoya en ellas; que, si ya
-- existen las funciones y los disparadores nuevos, sean los de este script; y que storage.objects tenga la columna owner.
-- Si algo no coincide, se detiene sin cambiar nada (una sola transacción). Al final prueba, dentro de la misma transacción
-- y deshaciéndolo todo, las reglas que valen para cualquier sesión con usuario; si alguna falla, se deshace todo.
-- Requiere: scripts 01 a 40 (el 41 a 49 no son requisito; el 49 no se toca). Se puede ejecutar más de una vez. No cambia
-- datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_50.sql. Reversa: supabase/consultas/deshacer_50.sql (desactiva los
-- disparadores y devuelve pm_importar a la versión del 39).
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- huellas md5 del código sin CR: cruda y sin espacios ni tabuladores al final de cada línea
  v_esperadas constant jsonb := jsonb_build_object(
    -- pm_importar: la del 39 (cruda, normalizada) y la de este script (normalizada)
    'pm_importar',            jsonb_build_array('674747ef175345c06f160954e727a949', '6a296d9f6f714701fa5ac54e7c28db6a',
                                                '2b48ce1412c24b79263bf48dff093d7c'),
    -- guardas del 40 (cruda, normalizada): este script no las cambia, pero se apoya en ellas
    'pm_hallazgos_rol_guard', jsonb_build_array('680257d178e2a23968a80b6e58420c7c', '4b1713f5a01eecdc9570bd061eaca1ed'),
    'pm_acciones_rol_guard',  jsonb_build_array('f82e28da6fbe0ed8ca1e31678027ef0f', '0ee0889fa8d0fe42ea7754a0ab7a38a9'));
  -- funciones nuevas de este script (si ya existen): huella normalizada
  v_nuevas constant jsonb := jsonb_build_object(
    'pm_hallazgos_integridad_guard', 'c073804c4b1a03bf3e2cd1bb325facff',
    'pm_acciones_integridad_guard',  '6549c99c1ea1d46cd5a5e54b960cc8d7',
    'archivo_doc_integridad_guard',  '834d531702a458ea7ffee7314025ab5d');
  -- disparadores nuevos: tabla, función y tgtype (1 por fila + 2 BEFORE + 4 INSERT + 16 UPDATE)
  v_disp constant jsonb := jsonb_build_array(
    jsonb_build_array('trg_pm_hallazgos_z50_integridad', 'public.pm_hallazgos',       'pm_hallazgos_integridad_guard', 1 + 2 + 16),
    jsonb_build_array('trg_pm_acciones_z50_integridad',  'public.pm_acciones',        'pm_acciones_integridad_guard',  1 + 2 + 4 + 16),
    jsonb_build_array('trg_archivo_doc_z50_integridad',  'public.archivo_documentos', 'archivo_doc_integridad_guard',  1 + 2 + 4));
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
                      and (r.huellas ? md5(replace(p.prosrc, E'\r', ''))
                           or r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿faltan los scripts 39 y 40?). No se cambió nada.', r.nombre;
    end if;
  end loop;
  if not exists (select 1 from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname = 'pm_importar'
                    and p.prosecdef and p.proconfig = array['search_path=public']) then
    raise exception 'La función public.pm_importar no es security definer con search_path=public. No se cambió nada.';
  end if;
  for r in select key as nombre, value #>> '{}' as huella from jsonb_each(v_nuevas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) > 1 then
      raise exception 'Hay más de una función public.%. No se cambió nada.', r.nombre;
    end if;
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre)
       and not exists (select 1 from pg_proc p
                        where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                          and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = r.huella) then
      raise exception 'Ya existe public.% y no es la de este script. No se cambió nada.', r.nombre;
    end if;
  end loop;
  for r in select e ->> 0 as disp, e ->> 1 as tabla, e ->> 2 as funcion, (e ->> 3)::int as tipo
             from jsonb_array_elements(v_disp) e loop
    if exists (select 1 from pg_trigger t
                where t.tgrelid = r.tabla::regclass and t.tgname = r.disp
                  and (t.tgfoid <> coalesce(to_regprocedure('public.' || r.funcion || '()')::oid, 0) or t.tgtype <> r.tipo)) then
      raise exception 'Ya existe el disparador % en % y no es el de este script. No se cambió nada.', r.disp, r.tabla;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner') then
    raise exception 'storage.objects no tiene la columna owner. No se cambió nada.';
  end if;
end $$;

-- 2. Funciones de los disparadores --------------------------------------------------------------------------------
-- A-1 y A-2 · hallazgos (no es security definer: current_rol y current_dep son los de quien hace el cambio)
create or replace function public.pm_hallazgos_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text;
  v_dif text[];
begin
  -- Las funciones del módulo (pm.interno) y lo que corre sin usuario (SQL Editor, tareas del servidor) pasan
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  v_rol := coalesce(public.current_rol(), '');
  -- A-2 · nadie pasa un hallazgo a otro plan
  if new.plan_id is distinct from old.plan_id then
    raise exception 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto';
  end if;
  -- A-1 · la dependencia la asignan Control Interno o el Super administrador, en borrador o devuelto
  if new.dependencia_id is distinct from old.dependencia_id
     and (v_rol not in ('admin', 'control_interno') or old.formulacion_estado not in ('borrador', 'devuelto')) then
    raise exception 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';
  end if;
  -- A-2 · la dependencia solo cambia su análisis de causa
  if v_rol in ('secretario', 'enlace') then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and n.k not in ('causa_metodo', 'causa_raiz', 'causa_documento', 'causa_detalle', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El texto del hallazgo es el del informe de la Contraloría: lo corrige Control Interno',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
  end if;
  return new;
end $$;

-- A-3, M-1 y M-2 · acciones (no es security definer)
create or replace function public.pm_acciones_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text;
  v_hoy date;
begin
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  v_rol := coalesce(public.current_rol(), '');
  if tg_op = 'INSERT' then
    -- M-1 · la dependencia no crea una acción con una observación de Control Interno ya escrita
    if v_rol in ('secretario', 'enlace')
       and (coalesce(new.obs_ci, '') <> '' or coalesce(new.obs_ci_estado, '') <> '' or new.obs_ci_at is not null) then
      raise exception 'La observación de Control Interno la registra y la cierra Control Interno';
    end if;
    return new;
  end if;
  -- A-3 · nadie pasa una acción a otro hallazgo ni a otro plan
  if new.plan_id is distinct from old.plan_id or new.hallazgo_id is distinct from old.hallazgo_id then
    raise exception 'Una acción no se pasa a otro hallazgo ni a otro plan: bórrela y formúlela de nuevo en el hallazgo correcto';
  end if;
  -- M-1 · la dependencia no cambia el estado de la observación (obs_ci y obs_ci_at ya los frena la guarda del 40)
  if v_rol in ('secretario', 'enlace') and new.obs_ci_estado is distinct from old.obs_ci_estado then
    raise exception 'La observación de Control Interno la registra y la cierra Control Interno';
  end if;
  -- M-2 · la fecha de la observación la pone la base
  if new.obs_ci is distinct from old.obs_ci or new.obs_ci_estado is distinct from old.obs_ci_estado then
    new.obs_ci_at := case when coalesce(new.obs_ci, '') = '' and coalesce(new.obs_ci_estado, '') = '' then null else now() end;
  else
    new.obs_ci_at := old.obs_ci_at;
  end if;
  -- M-2 · quién verificó las metas (DACI) y la fecha
  if new.daci_verificacion is distinct from old.daci_verificacion or new.daci_fecha is distinct from old.daci_fecha
     or new.daci_observacion is distinct from old.daci_observacion then
    if new.daci_verificacion is null then
      new.daci_fecha := null;
      new.daci_por := '';
    else
      v_hoy := public.hoy_colombia();
      new.daci_fecha := coalesce(new.daci_fecha, v_hoy);
      if new.daci_fecha > v_hoy then
        raise exception 'La fecha de la verificación del DACI no puede ser posterior a hoy';
      end if;
      new.daci_por := coalesce((select p.email from public.profiles p where p.id = auth.uid()), '');
    end if;
  else
    new.daci_por := old.daci_por;
  end if;
  return new;
end $$;

-- B-1 · documentos del archivo que registra la dependencia (security definer: lee storage.objects, los planes y los
-- requerimientos sin la RLS de quien registra; auth.uid(), current_rol y current_dep siguen siendo los de la sesión)
create or replace function public.archivo_doc_integridad_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_dep bigint;
begin
  if auth.uid() is null or coalesce(public.current_rol(), '') not in ('secretario', 'enlace') then
    return new;
  end if;
  v_dep := public.current_dep();
  -- el plan: uno en el que participa su dependencia (mismo criterio de pm_planes_read, 28:196-202)
  if new.plan_id is null or not exists (
       select 1 from public.pm_planes p
        where p.id = new.plan_id
          and (p.created_by = auth.uid()
               or exists (select 1 from public.pm_hallazgos h where h.plan_id = p.id and h.dependencia_id = v_dep)
               or exists (select 1 from public.pm_acciones a where a.plan_id = p.id and a.dependencia_id = v_dep))) then
    raise exception 'Solo puede guardar documentos de un plan en el que participa su dependencia';
  end if;
  -- el requerimiento (si lo indica): de su dependencia
  if new.requerimiento_id is not null
     and not exists (select 1 from public.requerimientos r where r.id = new.requerimiento_id and r.dependencia_id = v_dep) then
    raise exception 'El requerimiento del documento no es de su dependencia';
  end if;
  -- la ruta: dentro de la carpeta del plan y un objeto del depósito «archivo» que subió la misma cuenta
  if left(new.path, 37) is distinct from new.plan_id::text || '/'
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'archivo' and o.name = new.path and o.owner = auth.uid()) then
    raise exception 'El archivo del documento no es válido: vuelva a subirlo desde la aplicación';
  end if;
  return new;
end $$;

-- Nadie las llama a mano: los disparadores se ejecutan sin revisar EXECUTE de quien hace el cambio (como el 45 y el 48)
revoke execute on function public.pm_hallazgos_integridad_guard(), public.pm_acciones_integridad_guard(),
  public.archivo_doc_integridad_guard() from public, anon, authenticated;
grant execute on function public.pm_hallazgos_integridad_guard(), public.pm_acciones_integridad_guard(),
  public.archivo_doc_integridad_guard() to service_role;

-- 3. B-2 · pm_importar: copia de la del script 39 (39:270-371) con estos cambios y nada más, solo cuando importa una
--    dependencia (v_es_dep): el requerimiento y el plan de origen se enlazan solo si ella los ve (si no, quedan vacíos), y un
--    hallazgo asignado a otra dependencia queda sin dependencia.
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
  v_req uuid := nullif(p->'plan'->>'requerimiento_id', '')::uuid;
  v_origen uuid := nullif(p->'plan'->>'plan_origen_id', '')::uuid;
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
  -- B-2 (script 50) · la dependencia solo enlaza el requerimiento y el plan de origen que ve (req_read 01:354-357 y
  -- pm_planes_read 28:196-202); si no, quedan vacíos
  if v_es_dep then
    if v_req is not null and not exists (select 1 from public.requerimientos r where r.id = v_req and r.dependencia_id = v_dep) then
      v_req := null;
    end if;
    if v_origen is not null and not exists (
         select 1 from public.pm_planes po
          where po.id = v_origen
            and (po.created_by = auth.uid()
                 or exists (select 1 from public.pm_hallazgos hh where hh.plan_id = po.id and hh.dependencia_id = v_dep)
                 or exists (select 1 from public.pm_acciones aa where aa.plan_id = po.id and aa.dependencia_id = v_dep))) then
      v_origen := null;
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
          coalesce(pl->>'observaciones', ''), v_req,
          coalesce(pl->>'direccion_tecnica', ''),
          coalesce(pl->>'resolucion', ''), nullif(pl->>'fecha_radicacion_informe', '')::date, v_origen)
  returning id into v_plan;

  for h in select * from jsonb_array_elements(p->'hallazgos') loop
    v_oh := v_oh + 1;
    insert into public.pm_hallazgos (plan_id, numero, descripcion, causa, efecto, connotaciones, cuantia, macroproceso, orden,
           dependencia_id, dependencia_texto)
    values (v_plan, h->>'numero', h->>'descripcion', coalesce(h->>'causa', ''), coalesce(h->>'efecto', ''),
            coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(h->'connotaciones', '[]'::jsonb)) x), '{}'),
            nullif(h->>'cuantia', '')::numeric, coalesce(h->>'macroproceso', ''), v_oh,
            -- B-2 (script 50) · la dependencia no asigna hallazgos a otra dependencia: quedan sin dependencia
            case when v_es_dep and nullif(h->>'dependencia_id', '')::bigint is distinct from v_dep then null
                 else nullif(h->>'dependencia_id', '')::bigint end,
            coalesce(h->>'dependencia_texto', ''))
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
-- Permisos de ejecución: los vigentes (39:493-494), tal cual
revoke execute on function public.pm_importar(jsonb) from public, anon;
grant execute on function public.pm_importar(jsonb) to authenticated;

-- 4. Disparadores (se crean solo si no existen; si una reversa los desactivó, se vuelven a activar) ----------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_hallazgos_z50_integridad' and tgrelid = 'public.pm_hallazgos'::regclass) then
    create trigger trg_pm_hallazgos_z50_integridad before update on public.pm_hallazgos
      for each row execute function public.pm_hallazgos_integridad_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_acciones_z50_integridad' and tgrelid = 'public.pm_acciones'::regclass) then
    create trigger trg_pm_acciones_z50_integridad before insert or update on public.pm_acciones
      for each row execute function public.pm_acciones_integridad_guard();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_archivo_doc_z50_integridad' and tgrelid = 'public.archivo_documentos'::regclass) then
    create trigger trg_archivo_doc_z50_integridad before insert on public.archivo_documentos
      for each row execute function public.archivo_doc_integridad_guard();
  end if;
end $$;
alter table public.pm_hallazgos enable trigger trg_pm_hallazgos_z50_integridad;
alter table public.pm_acciones enable trigger trg_pm_acciones_z50_integridad;
alter table public.archivo_documentos enable trigger trg_archivo_doc_z50_integridad;

-- 5. Autopruebas dentro de la transacción (se deshacen solas; si alguna falla, se deshace todo) -------------------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, sin perfil: las reglas que valen para cualquier rol) sobre filas
-- propias que crea el bloque, que termina siempre con un error propio: PostgreSQL deshace todo lo que hizo. Lo que depende
-- del rol (dependencia, Control Interno) lo cubre tests/integridad-planes-50.test.mjs.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f050';
  v_plan uuid; v_plan2 uuid; v_h uuid; v_h2 uuid; v_a uuid;
  v_at timestamptz;
begin
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 50', '2026-01-15', 'formulacion') returning id into v_plan;
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 50 (2)', '2026-01-15', 'formulacion') returning id into v_plan2;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 50') returning id into v_h;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '2', 'AUTOPRUEBA del script 50') returning id into v_h2;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 50', '2026-02-01', '2026-12-31') returning id into v_a;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- A-2 · un hallazgo no pasa a otro plan
    begin
      update public.pm_hallazgos set plan_id = v_plan2 where id = v_h2;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto' then
      raise exception 'Autoprueba 50 (hallazgo a otro plan) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- A-1 · una cuenta sin rol de Control Interno ni de Super administrador no asigna la dependencia
    begin
      update public.pm_hallazgos set dependencia_id = (select min(id) from public.dependencias) where id = v_h2;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto' then
      raise exception 'Autoprueba 50 (asignar dependencia) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- A-3 · una acción no pasa a otro hallazgo
    begin
      update public.pm_acciones set hallazgo_id = v_h2 where id = v_a;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una acción no se pasa a otro hallazgo ni a otro plan: bórrela y formúlela de nuevo en el hallazgo correcto' then
      raise exception 'Autoprueba 50 (acción a otro hallazgo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- M-2 · la fecha de la observación y quién verificó las metas los pone la base
    update public.pm_acciones set obs_ci = 'AUTOPRUEBA', obs_ci_estado = 'pendiente', obs_ci_at = '2020-01-01',
           daci_verificacion = 'verificada', daci_fecha = null, daci_por = 'otra.persona@autoprueba.test' where id = v_a;
    select obs_ci_at into v_at from public.pm_acciones where id = v_a;
    if v_at is distinct from now()
       or (select daci_por from public.pm_acciones where id = v_a) <> ''
       or (select daci_fecha from public.pm_acciones where id = v_a) is distinct from public.hoy_colombia() then
      raise exception 'Autoprueba 50 (fecha y firma de la base) fallida. Se deshace todo.';
    end if;
    begin
      update public.pm_acciones set daci_fecha = public.hoy_colombia() + 1 where id = v_a;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La fecha de la verificación del DACI no puede ser posterior a hoy' then
      raise exception 'Autoprueba 50 (fecha futura del DACI) fallida: dio «%». Se deshace todo.', v_msg;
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
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_importar(jsonb)'::regprocedure) = '2b48ce1412c24b79263bf48dff093d7c'                       as huella_importar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure) = 'c073804c4b1a03bf3e2cd1bb325facff'         as huella_guarda_hallazgos,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_acciones_integridad_guard()'::regprocedure) = '6549c99c1ea1d46cd5a5e54b960cc8d7'           as huella_guarda_acciones,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.archivo_doc_integridad_guard()'::regprocedure) = '834d531702a458ea7ffee7314025ab5d'            as huella_guarda_archivo,
  exists (select 1 from pg_proc where oid = 'public.pm_importar(jsonb)'::regprocedure
            and prosecdef and proconfig = array['search_path=public'])                                   as importar_security_definer,
  exists (select 1 from pg_proc where oid = 'public.archivo_doc_integridad_guard()'::regprocedure
            and prosecdef and proconfig = array['search_path=""'])                                      as guarda_archivo_security_definer,
  (select count(*) from pg_trigger t
    where not t.tgisinternal and t.tgenabled in ('O', 'A')
      and ((t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
            and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 16)
        or (t.tgrelid = 'public.pm_acciones'::regclass and t.tgname = 'trg_pm_acciones_z50_integridad'
            and t.tgfoid = 'public.pm_acciones_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 4 + 16)
        or (t.tgrelid = 'public.archivo_documentos'::regclass and t.tgname = 'trg_archivo_doc_z50_integridad'
            and t.tgfoid = 'public.archivo_doc_integridad_guard()'::regprocedure and t.tgtype = 1 + 2 + 4))) = 3 as disparadores_activos,
  -- corren después de las guardas del 13 y del 40 (orden por nombre)
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_acciones'::regclass and not tgisinternal and (tgtype & 2) = 2 and (tgtype & 16) = 16)
    like '%trg_pm_acciones_rol_guard,trg_pm_acciones_z50_integridad%'                                 as orden_acciones,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_hallazgos'::regclass and not tgisinternal and (tgtype & 2) = 2 and (tgtype & 16) = 16)
    like '%trg_pm_hallazgos_rol_guard,trg_pm_hallazgos_z50_integridad'                                as orden_hallazgos,
  not has_function_privilege('anon', 'public.archivo_doc_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.archivo_doc_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_hallazgos_integridad_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_acciones_integridad_guard()', 'execute')  as guardas_sin_execute_de_usuarios,
  not has_function_privilege('anon', 'public.pm_importar(jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_importar(jsonb)', 'execute')                as permisos_importar,
  (select md5(replace(prosrc, E'\r', '')) from pg_proc where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure)
    in ('680257d178e2a23968a80b6e58420c7c')
  or (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
       where oid = 'public.pm_hallazgos_rol_guard()'::regprocedure) = '4b1713f5a01eecdc9570bd061eaca1ed' as guardas_del_40_intactas;
