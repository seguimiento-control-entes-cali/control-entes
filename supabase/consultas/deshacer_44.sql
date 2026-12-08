-- =====================================================================
-- REVERSA del script 44 (prórrogas solo por las funciones del módulo y escalar solo lo propio). SOLO si algo sale mal
-- después de aplicarlo. Devuelve pm_resolver_prorroga a la versión del script 39 (39:450-482) y escalar_requerimiento a
-- la del script 19 (19:103-113). El disparador nuevo de pm_prorrogas se DESACTIVA (no se borra: la función
-- pm_prorrogas_guard queda, sin uso). No cambia datos. Requiere la aprobación expresa de Erika antes de ejecutarlo.
-- Si después hubiera que deshacer también el 39, este se ejecuta ANTES de deshacer_39.sql.
-- Guardia: si alguna de las dos funciones no es la del 44 ni la que esta reversa deja (huella md5 sin CR ni espacios al
-- final de línea), se detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión del 44; versión que deja esta reversa)
    'pm_resolver_prorroga',  jsonb_build_array('759f2fa6e8bb3de2517718d395fc1fe7', '349141bb3f6fc1bd78ab68e912759718'),
    'escalar_requerimiento', jsonb_build_array('1e1803c975037f1bf10d363ba5c093f7', 'd7596d3d4008f1675516bcf9aa469d43'));
  r record;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre) <> 1
       or not exists (select 1 from pg_proc p
                       where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                         and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no es la del script 44 ni la de esta reversa. No se cambió nada.', r.nombre;
    end if;
  end loop;
end $$;

-- El disparador primero: así la versión vieja de pm_resolver_prorroga (sin pm.interno al registrar la respuesta) funciona
do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard'
               and tgrelid = 'public.pm_prorrogas'::regclass) then
    alter table public.pm_prorrogas disable trigger trg_pm_prorrogas_guard;
  end if;
end $$;

-- pm_resolver_prorroga: versión del script 39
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
revoke all on function public.pm_resolver_prorroga(uuid, text, text, date) from public, anon;
grant execute on function public.pm_resolver_prorroga(uuid, text, text, date) to authenticated;

-- escalar_requerimiento: versión del script 19 (los permisos de ejecución no se tocan)
create or replace function public.escalar_requerimiento(p_id uuid, p_canal text default 'registro')
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.current_rol(), '') not in ('admin','alcalde','control_interno','enlace') then
    raise exception 'Tu rol no puede escalar alertas';
  end if;
  if not exists (select 1 from public.requerimientos where id = p_id and estado = 'abierto') then
    raise exception 'El requerimiento no existe o ya está cerrado';
  end if;
  insert into public.alertas_log (requerimiento_id, canal) values (p_id, p_canal);
  update public.requerimientos set escalado_at = now() where id = p_id;
end $$;

commit;

-- Verificación (solo lectura): todo en true
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_resolver_prorroga(uuid, text, text, date)'::regprocedure) = '349141bb3f6fc1bd78ab68e912759718' as resolver_del_39,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.escalar_requerimiento(uuid, text)'::regprocedure) = 'd7596d3d4008f1675516bcf9aa469d43'          as escalar_del_19,
  not exists (select 1 from pg_trigger where tgname = 'trg_pm_prorrogas_guard'
                and tgrelid = 'public.pm_prorrogas'::regclass and tgenabled <> 'D')                       as guarda_prorrogas_apagada,
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('pm_resolver_prorroga', 'escalar_requerimiento')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer;
