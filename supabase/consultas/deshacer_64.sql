-- =====================================================================
-- REVERSA del script 64. SOLO si algo sale mal. sembrar_desde_historico vuelve a ser la del script 22, letra por letra: la
-- siembra desde el histórico vuelve a poder repetir un radicado que ya se registró a mano en la app (el hallazgo del PR #265
-- queda abierto otra vez).
-- No cambia datos (no borra lo que se haya sembrado). Requiere la aprobación expresa de Erika. Se puede ejecutar más de una vez.
-- =====================================================================
begin;

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.sembrar_desde_historico()');
  if v_huella is null then
    raise exception 'No existe public.sembrar_desde_historico: ejecute antes los scripts 12 y 22. No se cambió nada.';
  end if;
  if v_huella not in ('85880bb460d82f457cbc38125d83c01f', 'bbb176fa41a7bc16d332c302265125fc') then
    raise exception 'public.sembrar_desde_historico no es la del script 22 ni la del 64 (huella %). No se cambió nada.', v_huella;
  end if;
  if to_regprocedure('public.hoy_colombia()') is null then
    raise exception 'Falta public.hoy_colombia (script 22). No se cambió nada.';
  end if;
end $$;

create or replace function public.sembrar_desde_historico()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_n integer;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede sembrar casos desde el histórico';
  end if;

  -- Entes y dependencias que falten, con el nombre oficial del histórico
  insert into public.entes (nombre)
    select distinct h.ente from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
       and coalesce(trim(h.ente), '') <> ''
  on conflict (nombre) do nothing;
  insert into public.dependencias (nombre, activo)
    select distinct h.organismo, true from public.historico_requerimientos h
     where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  on conflict (nombre) do nothing;

  insert into public.requerimientos
    (hist_key, radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite, created_by)
  select
    k.hist_key,
    coalesce(nullif(trim(h.radicacion_ente), ''), nullif(trim(h.orfeo_entrada), ''), 'Sin número'),
    h.vigencia,
    e.id,
    d.id,
    case when length(trim(coalesce(h.asunto, ''))) > 3 then trim(h.asunto) else 'Sin asunto registrado' end,
    least(coalesce(h.fecha_recibo, h.fecha_maxima, public.hoy_colombia()), coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia())),
    coalesce(h.fecha_maxima, h.fecha_recibo + 15, public.hoy_colombia()),
    null
  from public.historico_requerimientos h
  cross join lateral (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as hist_key
  ) k
  join public.entes e on e.nombre = h.ente
  join public.dependencias d on d.nombre = h.organismo
  where h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
    and not exists (select 1 from public.requerimientos r where r.hist_key = k.hist_key)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.sembrar_desde_historico() from public, anon;
grant execute on function public.sembrar_desde_historico() to authenticated;

commit;

-- Verificación (solo lectura): todas las columnas deben dar true.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '85880bb460d82f457cbc38125d83c01f'
          and prosecdef and proconfig = array['search_path=public'] and prorettype = 'integer'::regtype
     from pg_proc where oid = 'public.sembrar_desde_historico()'::regprocedure)            as funcion_del_22,
  has_function_privilege('authenticated', 'public.sembrar_desde_historico()', 'execute')   as authenticated_puede,
  not has_function_privilege('anon', 'public.sembrar_desde_historico()', 'execute')        as anon_no_puede,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = 'public.sembrar_desde_historico()'::regprocedure and a.grantee = 0) as public_no_puede;
