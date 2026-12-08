-- =====================================================================
-- 43 · Planes de mejoramiento: «Registrar la suscripción» con nombre y cargo de quien firmó el plan
-- (decisión de Erika del 5-dic-2026 tras el informe del experto en Control Interno, docs/datic/CONTROL_INTERNO_QUE_HACE.md;
-- brecha B1 de docs/datic/MATRIZ_PERMISOS_ROLES.md; plan en docs/backend/SCRIPT_43.md).
--
--   Antes: suscribir era pasar el plan a «en ejecución» con un update directo de pm_planes (estado, fecha_suscripcion y
--          radicado_orfeo: frontend/src/features/planes/Oficio.tsx:136-140). No quedaba quién firmó el plan, y la
--          pantalla decía «Aprobar y suscribir», aunque Control Interno no aprueba ni refrenda (Ley 87 de 1993, art. 12,
--          parágrafo): suscribe el representante legal o su delegado.
--   Ahora: cuatro columnas nuevas en pm_planes (con valor por defecto: los planes de hoy no cambian):
--            suscrito_nombre, suscrito_cargo      nombre y cargo de quien FIRMÓ el plan (representante legal o delegado);
--            suscripcion_registrada_uid, _at      quién lo REGISTRÓ en la app y cuándo (las llena la base).
--          La fecha de la firma es la columna que ya existe, fecha_suscripcion.
--          Firmante por defecto (decisión de Erika del 8-dic-2026: los planes los firma el Alcalde, REG-ORG-0073 de 2026,
--          art. 65): dos columnas nuevas en public.config, firmante_planes_nombre (vacío hasta que el Super administrador
--          lo escriba en Configuración) y firmante_planes_cargo («Alcalde Distrital de Santiago de Cali»). La 3.0 las
--          propone al registrar la suscripción; otro firmante (delegado) es la excepción. La base no las impone.
--          Una función y un disparador NUEVOS (no reemplazan ninguno): public.pm_planes_suscripcion_guard() y
--          trg_pm_suscripcion_registro, BEFORE INSERT OR UPDATE OF estado, fecha_suscripcion, suscrito_nombre,
--          suscrito_cargo, suscripcion_registrada_uid, suscripcion_registrada_at. Con usuario y sin pm.interno:
--            · al ENTRAR a «en ejecución» exige nombre (5 a 200 caracteres) y cargo (3 a 200) de quien firmó y que la
--              fecha de suscripción no sea futura; anota quién registró (auth.uid()) y cuándo (now());
--            · en un plan ya suscrito o cerrado, el nombre y el cargo se pueden corregir pero no dejar vacíos (los planes
--              de antes, vacíos, no se tocan mientras nadie cambie esas columnas);
--            · nadie escribe directo quién registró ni cuándo.
--          El nombre del disparador NO empieza por «trg_pm_planes_»: así la verificación «orden_de_disparadores» del 40
--          (40_suscribir_y_autovalidacion.sql:536-539) sigue en true, y en el orden alfabético en que PostgreSQL ejecuta
--          los disparadores corre DESPUÉS de la guarda H1 (trg_pm_planes_suscribir_guard): primero salen los bloqueos de
--          H1 con sus textos de hoy y después lo del firmante.
--   Sigue igual: quién puede registrar (Control Interno y el Super administrador como respaldo: política pm_planes_upd,
--          39_alinear_permisos_planes.sql:107-109; la dependencia no cambia el estado, 28:73-90); la regla H1 (40:391-434);
--          las funciones del módulo con pm.interno («Importar Excel» y restaurar de la papelera: decisión de Erika, el
--          Excel queda como está) y las sesiones sin usuario (SQL Editor, tareas) no pasan por esta regla. La auditoría
--          (trg_audit_pm_planes, 13:171) guarda el cambio como cualquier otro.
--
-- La función del disparador no la llama nadie a mano: se le quita EXECUTE a PUBLIC, anon y authenticated (igual que el 48).
--
-- Protección: antes de cambiar algo revisa que exista pm_planes con fecha_suscripcion y estado; que el 40 esté aplicado
-- (función pm_planes_suscribir_guard y su disparador); que, si ya existen, las columnas nuevas tengan el tipo esperado; que,
-- si la función nueva ya existe, sea la de este script (huella md5 del código SIN los CR ni los espacios al final de cada
-- línea, como el 41, el 44, el 45 y el 48); y que, si el disparador ya existe, use esa función con el mismo tipo y las mismas
-- columnas. Si algo no coincide, se detiene sin cambiar nada (una sola transacción). Al final prueba las reglas dentro de la
-- misma transacción con filas propias que se deshacen; si alguna falla, se deshace todo.
-- Requiere: scripts 01 a 40 (22 por hoy_colombia; 39 y 40 por la regla H1). Se puede ejecutar más de una vez. No cambia
-- datos (las filas de hoy toman el valor por defecto de las columnas nuevas).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Orden recomendado: publicar antes la 3.0 que pide
-- nombre y cargo (la 3.0 de hoy no los manda y la base rechazaría su «Aprobar y suscribir» con un mensaje claro).
-- Lectura previa: supabase/consultas/lectura_previa_43.sql. Reversa: supabase/consultas/deshacer_43.sql (desactiva el
-- disparador; no lo borra; las columnas quedan).
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  -- versión de este script, huella md5 sin CR ni espacios al final de línea
  v_huella constant text := '5fb8d024ab3cd656dbecd9e22473ad78';
  v_esperado constant jsonb := jsonb_build_object(
    'suscrito_nombre', 'text', 'suscrito_cargo', 'text',
    'suscripcion_registrada_uid', 'uuid', 'suscripcion_registrada_at', 'timestamp with time zone');
  r record;
begin
  if to_regclass('public.pm_planes') is null then
    raise exception 'No existe la tabla public.pm_planes. No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'pm_planes'
         and ((column_name = 'fecha_suscripcion' and data_type = 'date')
              or (column_name = 'estado' and data_type = 'text'))) <> 2 then
    raise exception 'La tabla public.pm_planes no tiene fecha_suscripcion (date) y estado (text). No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscribir_guard()') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass
                      and tgname = 'trg_pm_planes_suscribir_guard') then
    raise exception 'Falta la regla H1 del script 40 (pm_planes_suscribir_guard y su disparador): ejecute antes el 40. No se cambió nada.';
  end if;
  if to_regprocedure('public.hoy_colombia()') is null or to_regprocedure('public.pm_interno()') is null then
    raise exception 'Faltan public.hoy_colombia() (script 22) o public.pm_interno() (script 28). No se cambió nada.';
  end if;
  for r in select c.column_name, c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'pm_planes' and v_esperado ? c.column_name loop
    if r.data_type <> v_esperado ->> r.column_name then
      raise exception 'La columna pm_planes.% ya existe con el tipo % (se esperaba %). No se cambió nada.',
        r.column_name, r.data_type, v_esperado ->> r.column_name;
    end if;
  end loop;
  if to_regclass('public.config') is null then
    raise exception 'No existe la tabla public.config. No se cambió nada.';
  end if;
  for r in select c.column_name, c.data_type from information_schema.columns c
            where c.table_schema = 'public' and c.table_name = 'config'
              and c.column_name in ('firmante_planes_nombre', 'firmante_planes_cargo') loop
    if r.data_type <> 'text' then
      raise exception 'La columna config.% ya existe con el tipo % (se esperaba text). No se cambió nada.', r.column_name, r.data_type;
    end if;
  end loop;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'pm_planes_suscripcion_guard') > 1 then
    raise exception 'Hay más de una función public.pm_planes_suscripcion_guard. No se cambió nada.';
  end if;
  if to_regprocedure('public.pm_planes_suscripcion_guard()') is not null
     and not exists (select 1 from pg_proc p
                      where p.oid = to_regprocedure('public.pm_planes_suscripcion_guard()')
                        and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = v_huella) then
    raise exception 'Ya existe public.pm_planes_suscripcion_guard y no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
                and (t.tgfoid <> coalesce(to_regprocedure('public.pm_planes_suscripcion_guard()')::oid, 0)
                     -- tgtype: 1 = por fila, 2 = BEFORE, 4 = INSERT, 16 = UPDATE (y nada más)
                     or t.tgtype <> (1 + 2 + 4 + 16)
                     or (select array_agg(a.attname::text order by a.attname)
                           from pg_attribute a
                          where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr::int2[]))
                        is distinct from array['estado', 'fecha_suscripcion', 'suscripcion_registrada_at',
                                               'suscripcion_registrada_uid', 'suscrito_cargo', 'suscrito_nombre'])) then
    raise exception 'Ya existe un disparador trg_pm_suscripcion_registro en pm_planes que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Columnas nuevas (modo compatible: con valor por defecto o nulas) ----------------------------------------------
alter table public.pm_planes add column if not exists suscrito_nombre text not null default '';
alter table public.pm_planes add column if not exists suscrito_cargo text not null default '';
alter table public.pm_planes add column if not exists suscripcion_registrada_uid uuid;
alter table public.pm_planes add column if not exists suscripcion_registrada_at timestamptz;
comment on column public.pm_planes.suscrito_nombre is
  'Nombre de quien firmó el plan (representante legal o su delegado). Lo registra Control Interno (script 43).';
comment on column public.pm_planes.suscrito_cargo is
  'Cargo de quien firmó el plan (representante legal o su delegado) (script 43).';
comment on column public.pm_planes.suscripcion_registrada_uid is
  'Cuenta que registró la suscripción en la app; la llena la base (script 43).';
comment on column public.pm_planes.suscripcion_registrada_at is
  'Cuándo se registró la suscripción en la app; la llena la base (script 43).';
-- Firmante por defecto de los planes (lo edita el Super administrador en Configuración: política config_write, 01:339)
alter table public.config add column if not exists firmante_planes_nombre text not null default '';
alter table public.config add column if not exists firmante_planes_cargo text not null
  default 'Alcalde Distrital de Santiago de Cali';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.config'::regclass
                   and conname = 'config_firmante_planes_largo') then
    alter table public.config add constraint config_firmante_planes_largo
      check (char_length(firmante_planes_nombre) <= 200 and char_length(firmante_planes_cargo) <= 200);
  end if;
end $$;
comment on column public.config.firmante_planes_nombre is
  'Nombre del Alcalde Distrital, firmante por defecto de los planes de mejoramiento (script 43; decisión del 8-dic-2026).';
comment on column public.config.firmante_planes_cargo is
  'Cargo del firmante por defecto de los planes de mejoramiento (script 43).';

-- 3. Función del disparador (NO es security definer) --------------------------------------------------------------
create or replace function public.pm_planes_suscripcion_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Funciones del módulo (importar, restaurar de la papelera) y sesiones sin usuario: como antes
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un plan nuevo nace en formulación (regla H1 del 40): nadie lo crea como ya registrado
    new.suscripcion_registrada_uid := null;
    new.suscripcion_registrada_at := null;
    return new;
  end if;
  -- Quién registró y cuándo solo lo anota la base
  if new.suscripcion_registrada_uid is distinct from old.suscripcion_registrada_uid
     or new.suscripcion_registrada_at is distinct from old.suscripcion_registrada_at then
    raise exception 'Quién registró la suscripción y cuándo lo anota la base';
  end if;
  new.suscrito_nombre := trim(coalesce(new.suscrito_nombre, ''));
  new.suscrito_cargo := trim(coalesce(new.suscrito_cargo, ''));
  -- Entrada a ejecución (desde formulación o desde cerrado) o corrección del firmante de un plan suscrito o cerrado
  if (new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion')
     or (new.estado <> 'formulacion'
         and (new.suscrito_nombre is distinct from old.suscrito_nombre
              or new.suscrito_cargo is distinct from old.suscrito_cargo)) then
    if length(new.suscrito_nombre) < 5 then
      raise exception 'Indique el nombre de quien firmó el plan (representante legal o su delegado)';
    end if;
    if length(new.suscrito_cargo) < 3 then
      raise exception 'Indique el cargo de quien firmó el plan';
    end if;
    if length(new.suscrito_nombre) > 200 or length(new.suscrito_cargo) > 200 then
      raise exception 'El nombre y el cargo de quien firmó admiten hasta 200 caracteres';
    end if;
  end if;
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if new.fecha_suscripcion > public.hoy_colombia() then
      raise exception 'La fecha de suscripción no puede ser futura';
    end if;
    new.suscripcion_registrada_uid := auth.uid();
    new.suscripcion_registrada_at := now();
  end if;
  return new;
end $$;
revoke execute on function public.pm_planes_suscripcion_guard() from public, anon, authenticated;
grant execute on function public.pm_planes_suscripcion_guard() to service_role;

-- 4. Disparador (se crea solo si no existe; si una reversa lo desactivó, se vuelve a activar) -------------------------
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_suscripcion_registro'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_suscripcion_registro
      before insert or update of estado, fecha_suscripcion, suscrito_nombre, suscrito_cargo,
                                 suscripcion_registrada_uid, suscripcion_registrada_at
      on public.pm_planes
      for each row execute function public.pm_planes_suscripcion_guard();
  end if;
end $$;
alter table public.pm_planes enable trigger trg_pm_suscripcion_registro;

-- 5. Autopruebas dentro de la transacción (todo se deshace: el bloque termina siempre con un error propio) ------------
-- Simulan una sesión CON usuario (auth.uid() no nulo) con filas propias; no tocan datos reales.
do $$
declare
  v_msg text;
  v_uid constant text := '00000000-0000-4000-8000-00000000f043';
  v_plan uuid; v_h uuid;
  v_fila public.pm_planes;
begin
  begin
    -- Plan en formulación con un hallazgo validado y una acción (cumple H1), creado sin usuario
    perform set_config('request.jwt.claim.sub', '', true);
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 43', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_hallazgos (plan_id, numero, descripcion) values (v_plan, '1', 'AUTOPRUEBA del script 43')
    returning id into v_h;
    update public.pm_hallazgos set formulacion_estado = 'validado' where id = v_h;
    insert into public.pm_acciones (plan_id, hallazgo_id, accion, fecha_inicio, fecha_fin)
    values (v_plan, v_h, 'AUTOPRUEBA del script 43', '2026-02-01', '2026-12-31');
    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) sin nombre
    begin
      update public.pm_planes set estado = 'en_ejecucion' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el nombre de quien firmó el plan (representante legal o su delegado)' then
      raise exception 'Autoprueba 43 (sin nombre) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) sin cargo
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el cargo de quien firmó el plan' then
      raise exception 'Autoprueba 43 (sin cargo) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) fecha futura
    begin
      update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = 'Nombre de autoprueba',
             suscrito_cargo = 'Cargo de autoprueba', fecha_suscripcion = public.hoy_colombia() + 1 where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La fecha de suscripción no puede ser futura' then
      raise exception 'Autoprueba 43 (fecha futura) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) quién registró no se escribe directo
    begin
      update public.pm_planes set suscripcion_registrada_uid = v_uid::uuid where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Quién registró la suscripción y cuándo lo anota la base' then
      raise exception 'Autoprueba 43 (columna protegida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) con todo: entra a ejecución y la base anota quién y cuándo
    update public.pm_planes set estado = 'en_ejecucion', suscrito_nombre = '  Nombre de autoprueba ',
           suscrito_cargo = 'Cargo de autoprueba' where id = v_plan;
    select * into v_fila from public.pm_planes where id = v_plan;
    if v_fila.estado <> 'en_ejecucion' or v_fila.suscrito_nombre <> 'Nombre de autoprueba'
       or v_fila.suscripcion_registrada_uid is distinct from v_uid::uuid or v_fila.suscripcion_registrada_at is null then
      raise exception 'Autoprueba 43 (registrar) fallida. Se deshace todo.';
    end if;
    -- (f) no se deja vacío el firmante de un plan suscrito
    begin
      update public.pm_planes set suscrito_cargo = '' where id = v_plan;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Indique el cargo de quien firmó el plan' then
      raise exception 'Autoprueba 43 (vaciar el cargo) fallida: dio «%». Se deshace todo.', v_msg;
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
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'pm_planes'
      and ((column_name = 'suscrito_nombre' and data_type = 'text' and is_nullable = 'NO' and column_default = '''''::text')
           or (column_name = 'suscrito_cargo' and data_type = 'text' and is_nullable = 'NO' and column_default = '''''::text')
           or (column_name = 'suscripcion_registrada_uid' and data_type = 'uuid' and column_default is null)
           or (column_name = 'suscripcion_registrada_at' and data_type = 'timestamp with time zone'
               and column_default is null))) = 4                                                as columnas_nuevas,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_planes_suscripcion_guard()'::regprocedure) = '5fb8d024ab3cd656dbecd9e22473ad78' as huella_guarda_suscripcion,
  exists (select 1 from pg_proc where oid = 'public.pm_planes_suscripcion_guard()'::regprocedure and not prosecdef) as guarda_no_es_security_definer,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_planes'::regclass and t.tgname = 'trg_pm_suscripcion_registro'
             and t.tgfoid = 'public.pm_planes_suscripcion_guard()'::regprocedure
             and t.tgtype = (1 + 2 + 4 + 16) and t.tgenabled in ('O', 'A')
             and cardinality(t.tgattr::int2[]) = 6)                                             as disparador_activo,
  not has_function_privilege('anon', 'public.pm_planes_suscripcion_guard()', 'execute')
  and not has_function_privilege('authenticated', 'public.pm_planes_suscripcion_guard()', 'execute') as guarda_sin_execute_de_usuarios,
  exists (select 1 from pg_trigger where tgrelid = 'public.pm_planes'::regclass and tgname = 'trg_pm_planes_suscribir_guard'
            and tgenabled <> 'D')                                                               as regla_h1_sigue,
  (select string_agg(tgname, ',' order by tgname) from pg_trigger
    where tgrelid = 'public.pm_planes'::regclass and not tgisinternal and tgname like 'trg\_pm\_planes\_%'
      and (tgtype & 2) = 2)
    = 'trg_pm_planes_rol_guard,trg_pm_planes_suscribir_guard,trg_pm_planes_touch'               as orden_del_40_intacto,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'config' and data_type = 'text' and is_nullable = 'NO'
      and ((column_name = 'firmante_planes_nombre' and column_default = '''''::text')
           or (column_name = 'firmante_planes_cargo'
               and column_default = '''Alcalde Distrital de Santiago de Cali''::text'))) = 2
  and exists (select 1 from pg_constraint where conrelid = 'public.config'::regclass
                and conname = 'config_firmante_planes_largo')                                  as firmante_por_defecto;
