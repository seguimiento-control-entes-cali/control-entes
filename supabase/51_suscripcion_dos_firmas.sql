-- =====================================================================
-- 51 · Planes de mejoramiento: la suscripción de un plan PM_01 (CGSC) se registra con las DOS firmas y el plan firmado
-- (decisión de Erika del 8-dic-2026; dictamen docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md, validado; plan y forma de
-- ejecutarlo en docs/backend/SCRIPT_51.md).
--
--   El flujo (Erika, 8-dic-2026): cuando Control Interno valida la formulación de todos los hallazgos, el plan VUELVE A LA
--   DEPENDENCIA. La dependencia imprime el PM_01; lo firman el secretario de la dependencia (ordenador del gasto) y el
--   Alcalde (representante legal); la firma del Alcalde la consigue la dependencia, en físico. La dependencia CARGA el PDF
--   firmado. Control Interno revisa y REGISTRA la suscripción (no aprueba ni refrenda: Ley 87 de 1993, art. 12,
--   parágrafo); el Super administrador lo puede hacer como respaldo. El Despacho del Alcalde solo consulta.
--   Planes de la CGR (F14_CGR) y «OTRO»: se suscriben en SIRECI y firma solo el representante legal: basta el firmante del 43.
--
--   Antes (43): registrar la suscripción pedía UN firmante (suscrito_nombre y suscrito_cargo, 43:121-122) para cualquier
--          formato; el PM_01 vigente de la CGSC trae dos firmas (plantilla base B43 y B46,
--          frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx; Res. 1000.30.00.24.043 de 2024, art. 4) y la app no
--          pedía la segunda ni el documento firmado.
--   Ahora, sin cambiar el 43 (su función, su disparador y su verificación siguen iguales):
--     · Firma 1, representante legal (el Alcalde o su delegado): la del 43, suscrito_nombre y suscrito_cargo, para todo plan.
--     · Firma 2, ordenador del gasto de la dependencia (el secretario): la columna que ya existe, pm_planes.ordenador_gasto
--       (13_planes_mejoramiento.sql:27), la misma que imprime el PM_01. Se exige solo en los planes PM_01_CGSC.
--     · El plan firmado: un PDF en el depósito «archivo» (el del archivo documental del plan, script 20) registrado en
--       archivo_documentos (20:172-189, tipo 'soporte', porque la lista de tipos de 20:176 no se puede ampliar sin quitar
--       su restricción) y enlazado al plan por UNA columna nueva, pm_planes.plan_firmado_doc_id (uuid, nula, llave a
--       archivo_documentos con «on delete set null»). Por qué una columna: el plan puede tener varios documentos y el
--       registro tiene que señalar EXACTAMENTE cuál es la constancia firmada, con su huella, y la auditoría de pm_planes
--       (trg_audit_pm_planes, 13:171) deja escrito cuál fue.
--   Quién hace qué:
--     · La DEPENDENCIA del plan (secretario o enlace de una dependencia que participa en él: mismo criterio de
--       pm_planes_read, 28:196-202) carga el PDF con la función NUEVA public.pm_cargar_plan_firmado(plan, ruta, huella,
--       tamaño, ordenador del gasto), igual que un soporte de avance (47): primero sube el PDF y luego llama a la función,
--       que exige que la ruta tenga el formato <plan>/plan_firmado_<milisegundos>.pdf, que el objeto exista en el depósito
--       «archivo» subido por la MISMA cuenta (owner = auth.uid(), regla (a) del 47) y que ningún documento la use ya
--       (regla (b) del 47); los cuatro casos dan el mismo mensaje, para no revelar si existe un archivo ajeno. Solo con
--       el plan en formulación y todos sus hallazgos validados por Control Interno (el plan «en firmas»). El Super
--       administrador también puede cargarlo (respaldo). Control Interno NO lo carga: lo revisa y registra.
--     · Control Interno (o el Super administrador) REGISTRA la suscripción como hoy (update de pm_planes; política
--       pm_planes_upd, 39:107-109: la dependencia y el alcalde no pueden). Un disparador NUEVO,
--       trg_pm_suscripcion_registro_firmas (función public.pm_planes_firmas_guard), exige al pasar un plan PM_01 de
--       «formulación» a «en ejecución»: el nombre del ordenador del gasto (5 a 200 caracteres) y el plan firmado vigente
--       (el documento enlazado es de ese plan, no está en la papelera y su archivo existe, subido por quien lo registró).
--       Regla H3 del 40 (nadie valida lo que él mismo envió): quien cargó el plan firmado no registra su suscripción; si
--       el Super administrador lo cargó como respaldo, la registra Control Interno (validador del PR #162, 9-dic-2026).
--       Nadie (con usuario, fuera de las funciones del módulo) cambia plan_firmado_doc_id directamente; en un plan PM_01
--       ya suscrito el ordenador del gasto se puede corregir pero no dejar vacío; y el PDF firmado de un plan suscrito no
--       se puede borrar (la llave lo dejaría vacío).
--   Orden de los mensajes: PostgreSQL ejecuta los disparadores por nombre. trg_pm_suscripcion_registro_firmas corre
--   DESPUÉS de la regla H1 (trg_pm_planes_suscribir_guard, 40) y del firmante (trg_pm_suscripcion_registro, 43): primero
--   salen los mensajes de hoy y al final lo de la segunda firma y el PDF. El nombre no empieza por «trg_pm_planes_»: la
--   verificación del 40 (orden_de_disparadores) y la del 43 (orden_del_40_intacto) siguen en true.
--   Sigue igual: la regla H1; el firmante del 43; reabrir un plan cerrado (de cerrado a en ejecución) no pide el PDF (los
--   planes suscritos antes del 51 no lo tienen); «Importar Excel» y restaurar de la papelera (pm.interno) y lo que corre sin
--   usuario (SQL Editor, tareas) no pasan por esta regla; las políticas (las 74 del 49) no se tocan.
--
-- Las dos funciones son security definer (leen storage.objects y archivo_documentos sin la RLS de quien registra, como el
-- 47 y el 50) con search_path vacío y nombres completos. La guarda no la llama nadie a mano: sin EXECUTE para PUBLIC, anon
-- ni authenticated. pm_cargar_plan_firmado: EXECUTE solo para authenticated (y service_role).
--
-- Protección: antes de cambiar algo revisa que existan pm_planes (formato, estado, ordenador_gasto), archivo_documentos
-- (path, plan_id, subido_por, eliminado_at), storage.objects.owner (uuid) y las funciones de apoyo; que el 43 esté aplicado
-- (su función y su disparador); que, si ya existe, plan_firmado_doc_id sea uuid; que, si ya existen las funciones nuevas,
-- sean las de este script (huella md5 del código SIN los CR ni los espacios al final de cada línea, como el 43); y que, si
-- el disparador ya existe, use esa función con el mismo tipo y las mismas columnas. Si algo no coincide, se detiene sin
-- cambiar nada (una sola transacción). Al final prueba las reglas dentro de la misma transacción con filas propias que se
-- deshacen; si alguna falla, se deshace todo. No inserta en auth.users ni en storage.objects (como el 47): la prueba
-- completa, con cuentas y archivos ficticios, está en tests/suscripcion-dos-firmas-51.test.mjs (PGlite).
-- Requiere: scripts 01 a 43 (20 por archivo_documentos; 28 por pm_interno y current_dep; 40 por H1; 43 por el firmante).
-- Se recomienda después del 50 (integridad de planes) si ya está; no depende de él. Se puede ejecutar más de una vez. No
-- cambia datos (la columna nueva queda nula en los planes de hoy).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Orden: 43 → (50) → 51, el mismo día; después,
-- publicar la 3.0 que carga el plan firmado y muestra las dos firmas (la 3.0 de hoy no carga el PDF: sin ella, Control
-- Interno no podría registrar un PM_01 nuevo y vería el mensaje claro de la base).
-- Lectura previa: supabase/consultas/lectura_previa_51.sql. Reversa: supabase/consultas/deshacer_51.sql (desactiva el
-- disparador y quita EXECUTE de la función de carga; no borra nada; la columna queda).
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- funciones de este script: huella md5 sin CR ni espacios al final de línea
  v_huellas constant jsonb := jsonb_build_object(
    'pm_planes_firmas_guard', 'bdb42f8902d91eae3d6222ae3ac4a3c7',
    'pm_cargar_plan_firmado', '75100d2bedd0d5f8c3023729b3e80813');
  r record;
begin
  if to_regclass('public.pm_planes') is null or to_regclass('public.archivo_documentos') is null then
    raise exception 'Faltan las tablas public.pm_planes o public.archivo_documentos (scripts 13 y 20). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'pm_planes'
         and ((column_name in ('formato', 'estado', 'ordenador_gasto') and data_type = 'text'))) <> 3 then
    raise exception 'La tabla public.pm_planes no tiene formato, estado y ordenador_gasto (text). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'archivo_documentos'
         and ((column_name = 'path' and data_type = 'text') or (column_name = 'plan_id' and data_type = 'uuid')
              or (column_name = 'subido_por' and data_type = 'uuid')
              or (column_name = 'eliminado_at' and data_type = 'timestamp with time zone'))) <> 4 then
    raise exception 'La tabla public.archivo_documentos no tiene path, plan_id, subido_por y eliminado_at con su tipo. No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_interno()') is null or to_regprocedure('public.current_rol()') is null
     or to_regprocedure('public.current_dep()') is null then
    raise exception 'Faltan public.pm_interno(), public.current_rol() o public.current_dep() (scripts 14 y 28). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscripcion_guard()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass
                      and tgname = 'trg_pm_suscripcion_registro') then
    raise exception 'Falta el script 43 (pm_planes_suscripcion_guard y su disparador): ejecute antes el 43. No se cambió nada.';
  end if;
  for r in select c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'pm_planes' and c.column_name = 'plan_firmado_doc_id' loop
    if r.data_type <> 'uuid' then
      raise exception 'La columna pm_planes.plan_firmado_doc_id ya existe con el tipo % (se esperaba uuid). No se cambió nada.', r.data_type;
    end if;
  end loop;
  for r in select key as nombre, value #>> '{}' as huella from jsonb_each(v_huellas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) > 1 then
      raise exception 'Hay más de una función public.%. No se cambió nada.', r.nombre;
    end if;
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                 and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) <> r.huella) then
      raise exception 'Ya existe public.% y no es la de este script. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
                and (t.tgfoid <> coalesce(to_regprocedure('public.pm_planes_firmas_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más)
                     or t.tgtype <> (1 + 2 + 4 + 16)
                     or (select array_agg(a.attname::text order by a.attname)
                           from pg_attribute a
                          where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr::int2[]))
                        is distinct from array['estado', 'formato', 'ordenador_gasto', 'plan_firmado_doc_id'])) then
    raise exception 'Ya existe un disparador trg_pm_suscripcion_registro_firmas en pm_planes que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Columna nueva (modo compatible: nula; los planes de hoy no cambian) -------------------------------------------
alter table public.pm_planes add column if not exists plan_firmado_doc_id uuid
  references public.archivo_documentos(id) on delete set null;
comment on column public.pm_planes.plan_firmado_doc_id is
  'Documento del archivo con el plan firmado (PDF con las dos firmas del PM_01). Lo enlaza pm_cargar_plan_firmado (script 51).';
-- Toda llave foránea con su índice (regla del 34; mismo nombre que le daría el 34): purgar un documento no recorre
-- pm_planes entera.
create index if not exists idx_pm_planes_plan_firmado_doc_id on public.pm_planes (plan_firmado_doc_id);

-- 3. Guarda del registro (NO la llama nadie a mano) ---------------------------------------------------------------
create or replace function public.pm_planes_firmas_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_pm01 boolean;
begin
  -- Funciones del módulo (cargar el plan firmado, importar, restaurar de la papelera) y sesiones sin usuario: como antes
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un plan nuevo nace en formulación (regla H1 del 40): sin plan firmado
    new.plan_firmado_doc_id := null;
    return new;
  end if;
  -- El plan firmado solo lo enlaza pm_cargar_plan_firmado. Única excepción: la llave lo deja vacío porque el documento
  -- se borró de verdad (purga desde la papelera) y el plan sigue en formulación.
  if new.plan_firmado_doc_id is distinct from old.plan_firmado_doc_id then
    if new.plan_firmado_doc_id is null and old.plan_firmado_doc_id is not null
       and not exists (select 1 from public.archivo_documentos d where d.id = old.plan_firmado_doc_id) then
      if old.estado <> 'formulacion' then
        raise exception 'El plan firmado de un plan suscrito no se puede borrar';
      end if;
    else
      raise exception 'El plan firmado lo carga la dependencia desde la aplicación';
    end if;
  end if;
  v_pm01 := 'PM_01_CGSC' in (new.formato, old.formato);
  if not v_pm01 then
    return new;
  end if;
  new.ordenador_gasto := trim(coalesce(new.ordenador_gasto, ''));
  -- Registrar la suscripción de un PM_01: de formulación a en ejecución
  if new.estado = 'en_ejecucion' and old.estado = 'formulacion' then
    if length(new.ordenador_gasto) < 5 then
      raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
    end if;
    if length(new.ordenador_gasto) > 200 then
      raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
    end if;
    if new.plan_firmado_doc_id is null
       or not exists (select 1
                        from public.archivo_documentos d
                        join storage.objects o on o.bucket_id = 'archivo' and o.name = d.path and o.owner = d.subido_por
                       where d.id = new.plan_firmado_doc_id and d.plan_id = new.id and d.eliminado_at is null) then
      raise exception 'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción';
    end if;
    -- Regla H3 (40): nadie registra lo que él mismo cargó. Si el Super administrador cargó el plan firmado (respaldo),
    -- la suscripción la registra Control Interno.
    if exists (select 1 from public.archivo_documentos d
                where d.id = new.plan_firmado_doc_id and d.subido_por = auth.uid()) then
      raise exception 'Quien cargó el plan firmado no registra su suscripción: la registra Control Interno';
    end if;
  -- PM_01 ya suscrito o cerrado: el ordenador del gasto se corrige, pero no se deja vacío
  elsif new.estado <> 'formulacion' and new.ordenador_gasto is distinct from trim(coalesce(old.ordenador_gasto, '')) then
    if length(new.ordenador_gasto) < 5 then
      raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
    end if;
    if length(new.ordenador_gasto) > 200 then
      raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.pm_planes_firmas_guard() from public, anon, authenticated;
grant execute on function public.pm_planes_firmas_guard() to service_role;

-- 4. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_suscripcion_registro_firmas'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_suscripcion_registro_firmas
      before insert or update of estado, formato, ordenador_gasto, plan_firmado_doc_id
      on public.pm_planes
      for each row execute function public.pm_planes_firmas_guard();
  end if;
end $$;
alter table public.pm_planes enable trigger trg_pm_suscripcion_registro_firmas;

-- 5. La dependencia carga el plan firmado ---------------------------------------------------------------------------
-- La app sube antes el PDF al depósito «archivo» en <plan>/plan_firmado_<milisegundos>.pdf con la sesión de quien carga
-- (política archivo_subir_dep, 29:127-129) y luego llama a esta función. Devuelve el id del documento.
create or replace function public.pm_cargar_plan_firmado(p_plan uuid, p_path text, p_sha256 text, p_tamano bigint,
                                                         p_ordenador_gasto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rol text := coalesce(public.current_rol(), '');
  v_dep bigint := public.current_dep();
  v_plan public.pm_planes;
  v_ord text := trim(coalesce(p_ordenador_gasto, ''));
  v_doc uuid;
begin
  select * into v_plan from public.pm_planes where id = p_plan for update;
  -- Quién: la dependencia que participa en el plan (criterio de pm_planes_read, 28:196-202) o el Super administrador
  if v_uid is null or v_plan.id is null
     or not (v_rol = 'admin'
             or (v_rol in ('secretario', 'enlace')
                 and (coalesce(v_plan.created_by = v_uid, false)
                      or exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan and h.dependencia_id = v_dep)
                      or exists (select 1 from public.pm_acciones a where a.plan_id = p_plan and a.dependencia_id = v_dep)))) then
    raise exception 'Solo la dependencia del plan carga el plan firmado';
  end if;
  -- Cuándo: plan en formulación con todos sus hallazgos validados por Control Interno (el plan «en firmas»)
  if v_plan.estado <> 'formulacion' then
    raise exception 'El plan ya no está en formulación: el plan firmado se carga antes de registrar la suscripción';
  end if;
  if not exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan)
     or exists (select 1 from public.pm_hallazgos h where h.plan_id = p_plan and h.formulacion_estado <> 'validado') then
    raise exception 'El plan se imprime y se firma cuando Control Interno haya validado todos los hallazgos';
  end if;
  -- La segunda firma del PM_01: el ordenador del gasto de la dependencia
  if v_plan.formato = 'PM_01_CGSC' and length(v_ord) < 5 then
    raise exception 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)';
  end if;
  if length(v_ord) > 200 then
    raise exception 'El nombre del ordenador del gasto admite hasta 200 caracteres';
  end if;
  -- El PDF: formato de la ruta, subido por la misma cuenta y sin usar (reglas del 47); un solo mensaje para todo
  if p_path is null
     or p_path !~ ('^' || p_plan::text || '/plan_firmado_[0-9]+[.]pdf$')
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'archivo' and o.name = p_path and o.owner = v_uid)
     or exists (select 1 from public.archivo_documentos d where d.path = p_path) then
    raise exception 'El PDF del plan firmado no es válido: vuelva a cargarlo desde la aplicación';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_tamano is null or p_tamano <= 0 then
    raise exception 'La huella o el tamaño del PDF no son válidos: vuelva a cargarlo desde la aplicación';
  end if;
  insert into public.archivo_documentos (plan_id, tipo, nombre, path, mime, tamano, sha256, subido_por, subido_email,
                                         observaciones)
  values (p_plan, 'soporte', 'Plan de mejoramiento firmado.pdf', p_path, 'application/pdf', p_tamano, p_sha256, v_uid,
          coalesce((select u.email from auth.users u where u.id = v_uid), ''),
          'Plan firmado por el representante legal y el ordenador del gasto (script 51)')
  returning id into v_doc;
  perform set_config('pm.interno', '1', true);
  update public.pm_planes
     set plan_firmado_doc_id = v_doc,
         ordenador_gasto = case when v_ord <> '' then v_ord else ordenador_gasto end
   where id = p_plan;
  perform set_config('pm.interno', '', true);
  return v_doc;
end $$;
revoke execute on function public.pm_cargar_plan_firmado(uuid, text, text, bigint, text) from public, anon;
grant execute on function public.pm_cargar_plan_firmado(uuid, text, text, bigint, text) to authenticated, service_role;

-- 6. Autopruebas dentro de la transacción (todo se deshace: el bloque termina siempre con un error propio) ------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, sin perfil) con filas propias; no tocan datos reales ni insertan
-- en auth.users ni en storage.objects.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f051';
  v_plan uuid; v_f14 uuid; v_h uuid; v_doc uuid;
begin
  begin
    perform set_config('request.jwt.claim.sub', '', true);
    -- Un PM_01 y un F14 en formulación, cada uno con un hallazgo validado y una acción (cumplen H1), creados sin usuario
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 51', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('F14_CGR', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 51 (F14)', '2026-01-15', 'formulacion')
    returning id into v_f14;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 51')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 51', '2026-02-01', '2026-12-31');
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_f14, '1', 'AUTOPRUEBA del script 51')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_f14, v_h, 'AUTOPRUEBA del script 51', '2026-02-01', '2026-12-31');
    -- Un documento del plan (sin archivo en el depósito: así no se puede usar como plan firmado)
    insert into public.archivo_documentos (plan_id, tipo, nombre, path, sha256)
    values (v_plan, 'soporte', 'AUTOPRUEBA del script 51', v_plan::text || '/plan_firmado_1.pdf', repeat('a', 64))
    returning id into v_doc;
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) PM_01 sin ordenador del gasto (con el firmante del 43)
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el nombre del ordenador del gasto que firmó el plan (segunda firma del PM_01)' then
      raise exception 'Autoprueba 51 (sin ordenador del gasto) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) PM_01 con ordenador del gasto y sin plan firmado
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', ordenador_gasto = 'Ordenador de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from
       'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción' then
      raise exception 'Autoprueba 51 (sin plan firmado) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) nadie enlaza el plan firmado directamente
    begin
      update public.pm_planes set plan_firmado_doc_id = v_doc where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'El plan firmado lo carga la dependencia desde la aplicación' then
      raise exception 'Autoprueba 51 (enlace directo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) enlazado como lo hace la función del módulo, pero sin archivo en el depósito: sigue faltando
    perform set_config('pm.interno', '1', true);
    update public.pm_planes set plan_firmado_doc_id = v_doc where id = v_plan;
    perform set_config('pm.interno', '', true);
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', ordenador_gasto = 'Ordenador de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from
       'Falta el plan firmado (PDF con las dos firmas): la dependencia debe cargarlo antes de registrar la suscripción' then
      raise exception 'Autoprueba 51 (documento sin archivo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) un F14 (CGR) se registra solo con el firmante del 43
    update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
           suscrito_cargo = 'Cargo de autoprueba' where id = v_f14;
    if (select estado from public.pm_planes where id = v_f14) <> 'en_ejecucion' then
      raise exception 'Autoprueba 51 (F14 con un firmante) fallida. Se deshace todo.';
    end if;
    -- (f) una cuenta sin rol no carga el plan firmado
    begin
      perform public.pm_cargar_plan_firmado(v_plan, v_plan::text || '/plan_firmado_2.pdf', repeat('b', 64), 10,
                                            'Ordenador de autoprueba');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Solo la dependencia del plan carga el plan firmado' then
      raise exception 'Autoprueba 51 (carga sin rol) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    perform set_config('request.jwt.claim.sub', '', true);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('pm.interno', '', true);
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'pm_planes' and column_name = 'plan_firmado_doc_id'
             and data_type = 'uuid' and is_nullable = 'YES' and column_default is null)            as columna_plan_firmado,
  exists (select 1 from pg_constraint c
           where c.conrelid = 'public.pm_planes'::regclass and c.contype = 'f'
             and c.confrelid = 'public.archivo_documentos'::regclass and c.confdeltype = 'n'
             and c.conkey = array[(select attnum from pg_attribute where attrelid = 'public.pm_planes'::regclass
                                     and attname = 'plan_firmado_doc_id')]::int2[])             as llave_al_archivo,
  exists (select 1 from pg_index i
           where i.indrelid = 'public.pm_planes'::regclass and i.indisvalid and i.indpred is null and i.indexprs is null
             and i.indkey[0] = (select attnum from pg_attribute where attrelid = 'public.pm_planes'::regclass
                                  and attname = 'plan_firmado_doc_id'))                          as indice_de_la_llave,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_planes_firmas_guard()'::regprocedure) = 'bdb42f8902d91eae3d6222ae3ac4a3c7'              as huella_guarda_firmas,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)'::regprocedure)
    = '75100d2bedd0d5f8c3023729b3e80813'                                                                           as huella_carga,
  (select bool_and(prosecdef and proconfig = array['search_path=""']) from pg_proc
    where oid in ('public.pm_planes_firmas_guard()'::regprocedure,
                  'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)'::regprocedure)) as security_definer_sin_ruta,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro_firmas'
             and t.tgfoid = 'public.pm_planes_firmas_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A')
             and cardinality(t.tgattr::int2[]) = 4)                                               as disparador_activo,
  not has_function_privilege('anon', 'public.pm_planes_firmas_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_planes_firmas_guard()', 'execute')
  and not has_function_privilege('anon', 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_cargar_plan_firmado(uuid, text, text, bigint, text)', 'execute')
                                                                                                   as permisos_de_ejecucion,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')
  and exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_suscripcion_registro'
                and tgenabled <> 'D')                                                              as h1_y_43_siguen,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'                 as orden_del_40_intacto;
