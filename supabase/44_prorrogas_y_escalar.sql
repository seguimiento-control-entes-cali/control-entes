-- =====================================================================
-- 44 · Prórrogas solo por las funciones del módulo y escalar solo lo propio (matriz de permisos por rol,
-- docs/datic/MATRIZ_PERMISOS_ROLES.md, brechas B11 y B12; confirmadas con prueba en PGlite el 7-dic-2026).
--
--   B11 · La política pm_pror_write (20_norma_cgsc_y_memoria.sql:106-108) deja al Super administrador y a Control
--         Interno escribir CUALQUIER columna de pm_prorrogas por la API: marcar «concedida» una prórroga que
--         pm_resolver_prorroga negaría por el artículo 16, cambiar el nuevo plazo pedido o borrar la prórroga. (El plazo
--         de la acción no cambiaba: lo impide la guarda de acciones, 40_suscribir_y_autovalidacion.sql:183-229.)
--         Ahora, con una sesión de usuario y sin la marca pm.interno, un disparador nuevo (pm_prorrogas_guard) exige:
--           · Crear: la prórroga nace «solicitada», sin radicado ni fecha de respuesta (como la crean hoy la 3.0,
--             frontend/src/features/planes/Norma.tsx:307-318, y la 2.6.2, src/js/19-planes-norma-y-memoria.js:357-371).
--             created_by queda siempre con la cuenta que la registra (no se puede poner a nombre de otra).
--           · Modificar: el estado, la respuesta (radicado_respuesta, fecha_respuesta), el nuevo plazo (fecha_nueva) y lo
--             que identifica la solicitud (plan, acción, tipo, corte, vencimiento anterior, quién y cuándo la registró)
--             no se escriben directo; el estado y la respuesta los registra solo pm_resolver_prorroga, que ahora activa
--             pm.interno también alrededor de ese cambio (antes solo alrededor del plazo de la acción, 39:474-477). Si el
--             plazo pedido quedó mal, se quita la solicitud y se registra de nuevo. Mientras está «solicitada» se pueden
--             corregir el radicado y la fecha de la solicitud y las observaciones. Una prórroga ya resuelta (concedida o
--             negada) no se modifica.
--           · Borrar (DECISIÓN de este script, la más segura): una prórroga ya resuelta NO se borra (es la constancia de
--             lo que decidió la Contraloría y, si fue concedida, del cambio de plazo de la acción); una «solicitada» la
--             puede quitar quien la registró o Control Interno (quien registra las prórrogas, decisión de Erika del
--             5-dic-2026). Al borrar un plan, un hallazgo o una acción, sus prórrogas se van en cascada: el padre ya no
--             existe y la regla no actúa (igual que la guarda de acciones, 40:183-195). Ninguna pantalla borra hoy una
--             prórroga directamente (solo pm_eliminar_plan y las cascadas).
--         Pasan sin cambios: las funciones del módulo (pm.interno: pm_resolver_prorroga, restaurar de la papelera) y las
--         sesiones sin usuario (SQL Editor, tareas del servidor), como en las demás guardas del módulo.
--   B12 · escalar_requerimiento (versión vigente: 19_planes_calificacion_cgsc.sql:103-113, security definer) admitía al
--         enlace sin revisar la dependencia: por la API podía escalar un requerimiento de OTRA dependencia. Ahora el
--         enlace solo escala requerimientos de su dependencia (public.current_dep(), la misma regla de lectura de
--         01_schema.sql:354-357); si no es de la suya, recibe el mismo mensaje que si no existiera (no revela que existe).
--         El Super administrador, el Alcalde y Control Interno siguen como hoy. El secretario sigue sin poder escalar.
--
-- Lo que NO cambia: las políticas de pm_prorrogas (pm_pror_read y pm_pror_write siguen iguales), las reglas del
-- artículo 16 dentro de pm_resolver_prorroga, los permisos de ejecución de escalar_requerimiento (create or replace los
-- conserva; el script 37 cuenta con ellos), los datos existentes (las reglas se aplican hacia adelante).
--
-- Protección: antes de cambiar algo revisa que cada función que reemplaza sea una versión conocida: huella md5 del código
-- SIN los CR ni los espacios o tabuladores al final de cada línea (como el 41: así se acepta igual con saltos de línea de
-- Windows o espacios al final de línea, como están algunas funciones en producción; un espacio dentro de un texto o entre
-- palabras SÍ cambia la huella). Versiones aceptadas: pm_resolver_prorroga del 39 o la de este script; escalar_requerimiento
-- del 19 (igual a la del 01) o la de este script. Revisa también que sigan siendo security definer con search_path=public y
-- que, si el disparador nuevo ya existe, use la función de este script. Si algo no coincide, se detiene sin cambiar nada
-- (todo va en una sola transacción). Al final prueba, dentro de la misma transacción y deshaciendo cada prueba, que la
-- guarda niega lo que debe y deja pasar lo que debe; si alguna prueba falla, se deshace todo.
-- Importante para una reversa: si alguna vez se deshace el 39 (deshacer_39.sql), antes se deshace este (deshacer_44.sql):
-- la versión vieja de pm_resolver_prorroga no activa pm.interno y la guarda nueva la rechazaría.
-- Requiere: scripts 01 a 40 (el 39 deja la pm_resolver_prorroga que se reemplaza; 41 a 43 no son requisito).
-- Se puede ejecutar más de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_44.sql. Reversa: supabase/consultas/deshacer_44.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente; versión de este script), huella md5 sin CR ni espacios al final de línea
    'pm_resolver_prorroga',  jsonb_build_array('349141bb3f6fc1bd78ab68e912759718', '759f2fa6e8bb3de2517718d395fc1fe7'),
    'escalar_requerimiento', jsonb_build_array('d7596d3d4008f1675516bcf9aa469d43', '1e1803c975037f1bf10d363ba5c093f7'));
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
                      and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada. No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if to_regclass('public.pm_prorrogas') is null then
    raise exception 'No existe la tabla public.pm_prorrogas (script 20). No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger t
              where t.tgname = 'trg_pm_prorrogas_guard' and t.tgrelid = 'public.pm_prorrogas'::regclass
                and t.tgfoid <> coalesce(to_regprocedure('public.pm_prorrogas_guard()')::oid, 0)) then
    raise exception 'Ya existe un disparador trg_pm_prorrogas_guard que no usa public.pm_prorrogas_guard(). No se cambió nada.';
  end if;
end $$;

-- 2. B11 · pm_resolver_prorroga: copia de la del 39 (39:450-482); el único cambio es que activa pm.interno también
--    alrededor del registro de la respuesta en pm_prorrogas (y lo apaga después), para que la guarda nueva la deje
--    pasar. La revisión del rol y las reglas del artículo 16 siguen antes de escribir y no cambian.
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
  perform set_config('pm.interno', '1', true);
  update public.pm_prorrogas set estado = p_estado, radicado_respuesta = coalesce(p_radicado, ''),
         fecha_respuesta = coalesce(p_fecha, public.hoy_colombia()), updated_at = now()
   where id = p_id;
  perform set_config('pm.interno', '', true);
end $$;
-- Permisos de ejecución vigentes (39:497-498), sin dar ninguno más
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

-- 3. B12 · escalar_requerimiento: copia de la del 19 (19:103-113); el único cambio es que el enlace solo escala
--    requerimientos abiertos de su dependencia. Los permisos de ejecución no se tocan (create or replace los conserva).
create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_rol(), '') not in ('admin','alcalde','control_interno','enlace') then
    raise exception 'Tu rol no puede escalar alertas';
  end if;
  -- El enlace solo ve los requerimientos de su dependencia (01_schema.sql:354-357): uno de otra dependencia se trata
  -- como inexistente (mismo mensaje), así no se revela que existe.
  if not exists (select 1 from public.requerimientos
                  where id = p_id and estado = 'abierto'
                    and (coalesce(public.current_rol(), '') <> 'enlace'
                         or dependencia_id = public.current_dep())) then
    raise exception 'El requerimiento no existe o ya está cerrado';
  end if;
  insert into public.alertas_log (requerimiento_id, canal) values (p_id, p_canal);
  update public.requerimientos set escalado_at = now() where id = p_id;
end $$;

-- 4. B11 · guarda de pm_prorrogas (función y disparador NUEVOS; no es security definer, como las demás guardas) -------
create or replace function public.pm_prorrogas_guard()
returns trigger language plpgsql as $$
declare
  v_dif text[];
begin
  -- Pasan las funciones del módulo (pm.interno) y las sesiones sin usuario (SQL Editor, tareas del servidor)
  if public.pm_interno() or auth.uid() is null then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'INSERT' then
    if new.estado is distinct from 'solicitada' or coalesce(new.radicado_respuesta, '') <> '' or new.fecha_respuesta is not null then
      raise exception 'Una prórroga se registra como «solicitada»; la respuesta de la Contraloría se registra después con su función';
    end if;
    new.created_by := auth.uid();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.k <> 'updated_at' and n.v is distinct from to_jsonb(old) -> n.k;
    if v_dif is null then return new; end if;
    if old.estado <> 'solicitada' then
      raise exception 'La prórroga ya fue resuelta: no se modifica';
    end if;
    if v_dif && array['estado', 'radicado_respuesta', 'fecha_respuesta', 'fecha_nueva', 'plan_id', 'accion_id', 'tipo',
                      'corte', 'fecha_vencimiento_anterior', 'created_by', 'created_at', 'id'] then
      raise exception 'La respuesta de una prórroga se registra solo con su función y el plazo pedido no se cambia: si quedó mal, se quita la solicitud y se registra de nuevo';
    end if;
    return new;
  end if;

  -- DELETE. Cascada de borrar el plan, el hallazgo o la acción: el padre ya no existe y la regla no actúa.
  if not exists (select 1 from public.pm_planes where id = old.plan_id)
     or (old.accion_id is not null and not exists (select 1 from public.pm_acciones where id = old.accion_id)) then
    return old;
  end if;
  if old.estado <> 'solicitada' then
    raise exception 'Una prórroga ya resuelta no se borra: es la constancia de la respuesta de la Contraloría';
  end if;
  if coalesce(public.current_rol(), '') = 'control_interno' or old.created_by = auth.uid() then
    return old;
  end if;
  raise exception 'Una prórroga solicitada solo la quita quien la registró o Control Interno';
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard'
                   and tgrelid = 'public.pm_prorrogas'::regclass) then
    create trigger trg_pm_prorrogas_guard before insert or update or delete on public.pm_prorrogas
      for each row execute function public.pm_prorrogas_guard();
  end if;
end $$;
-- Si una reversa lo desactivó, se vuelve a activar
alter table public.pm_prorrogas enable trigger trg_pm_prorrogas_guard;

-- 5. Autopruebas dentro de la transacción (cada una se deshace sola; si alguna falla, se deshace todo) ----------------
-- Simulan una sesión CON usuario (auth.uid() no nulo, cuenta inventada sin perfil) sin tocar datos reales: crean sus
-- propias filas dentro de un bloque que termina siempre con un error propio, y PostgreSQL deshace todo lo del bloque.
do $$
declare
  v_msg  text;
  v_uid  constant text := '00000000-0000-4000-8000-00000000f044';
  v_plan uuid; v_pr uuid;
  v_esperado text;
begin
  begin
    -- Sin usuario (como el SQL Editor): se crea un plan y una prórroga ya resuelta y otra solicitada
    insert into public.pm_planes (formato, contraloria, ejercicio, fecha_suscripcion, estado)
    values ('PM_01_CGSC', 'Contraloría de autoprueba', 'AUTOPRUEBA del script 44', '2026-01-15', 'formulacion')
    returning id into v_plan;
    insert into public.pm_prorrogas (plan_id, tipo, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
    values (v_plan, 'presentacion', '2026-01-02', '2026-01-30', '2026-02-15', 'solicitada')
    returning id into v_pr;

    perform set_config('request.jwt.claim.sub', v_uid, true);
    -- (a) con usuario no se marca «concedida» directo
    begin
      update public.pm_prorrogas set estado = 'concedida', fecha_respuesta = '2026-01-10' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    v_esperado := 'La respuesta de una prórroga se registra solo con su función y el plazo pedido no se cambia: si quedó mal, se quita la solicitud y se registra de nuevo';
    if v_msg is distinct from v_esperado then
      raise exception 'Autoprueba B11 (marcar concedida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (b) con usuario no se cambia el plazo pedido
    begin
      update public.pm_prorrogas set fecha_nueva = '2026-03-30' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from v_esperado then
      raise exception 'Autoprueba B11 (fecha_nueva) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (c) con usuario no se crea una prórroga ya concedida
    begin
      insert into public.pm_prorrogas (plan_id, tipo, corte, fecha_solicitud, fecha_vencimiento_anterior, fecha_nueva, estado)
      values (v_plan, 'informe', '2026-06-30', '2026-06-01', '2026-07-15', '2026-07-30', 'concedida');
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga se registra como «solicitada»; la respuesta de la Contraloría se registra después con su función' then
      raise exception 'Autoprueba B11 (crear concedida) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (d) una cuenta sin rol que no la registró no la borra
    begin
      delete from public.pm_prorrogas where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga solicitada solo la quita quien la registró o Control Interno' then
      raise exception 'Autoprueba B11 (borrar ajena) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    -- (e) con pm.interno (como pm_resolver_prorroga) sí se registra la respuesta; ya resuelta, no se borra ni se cambia
    perform set_config('pm.interno', '1', true);
    update public.pm_prorrogas set estado = 'negada', radicado_respuesta = '20269999999944', fecha_respuesta = '2026-01-10'
     where id = v_pr;
    perform set_config('pm.interno', '', true);
    if (select estado from public.pm_prorrogas where id = v_pr) is distinct from 'negada' then
      raise exception 'Autoprueba B11 (con pm.interno) fallida: no se registró la respuesta. Se deshace todo.';
    end if;
    begin
      delete from public.pm_prorrogas where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'Una prórroga ya resuelta no se borra: es la constancia de la respuesta de la Contraloría' then
      raise exception 'Autoprueba B11 (borrar resuelta) fallida: dio «%». Se deshace todo.', v_msg;
    end if;
    begin
      update public.pm_prorrogas set observaciones = 'cambio' where id = v_pr;
      v_msg := 'NO SE RECHAZÓ';
    exception when others then v_msg := sqlerrm; end;
    if v_msg is distinct from 'La prórroga ya fue resuelta: no se modifica' then
      raise exception 'Autoprueba B11 (modificar resuelta) fallida: dio «%». Se deshace todo.', v_msg;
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
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_resolver_prorroga', 'escalar_requerimiento')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure) = '759f2fa6e8bb3de2517718d395fc1fe7' as huella_resolver_prorroga,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.escalar_requerimiento(uuid, text)'::regprocedure) = '1e1803c975037f1bf10d363ba5c093f7'         as huella_escalar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_prorrogas_guard()'::regprocedure) = 'ca9f929307f23b6c407341ff26c3facc'                       as huella_guarda_prorrogas,
  exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard' and tgrelid = 'public.pm_prorrogas'::regclass
            and not tgisinternal and tgenabled <> 'D'
            and tgfoid = 'public.pm_prorrogas_guard()'::regprocedure)                         as disparador_prorrogas,
  not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
               where p.oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure
                 and a.grantee = 0 and a.privilege_type = 'EXECUTE')
  and not has_function_privilege('anon', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_resolver_prorroga(uuid, text, text, date)', 'execute')
                                                                                            as permisos_resolver,
  has_function_privilege('authenticated', 'public.escalar_requerimiento(uuid, text)', 'execute') as authenticated_escala,
  (select qual like '%admin%' and qual like '%control_interno%' from pg_policies
    where tablename = 'pm_prorrogas' and policyname = 'pm_pror_write')                      as politica_pror_sin_cambios;
