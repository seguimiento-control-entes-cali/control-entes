-- =====================================================================
-- 64 · La siembra desde el histórico no repite un radicado que ya se registró a mano en la app
-- (hallazgo del validador del PR #265: docs/backend/VALIDACION_PR_265.md §3, «sembrar_desde_historico»)
--
-- Qué pasaba: sembrar_desde_historico (la del 22, que llama cargar_historico al cargar el Excel de control: 58:121) solo
-- evitaba repetir el enlace con el histórico (hist_key, 22:164). La unicidad del radicado vale solo entre los
-- requerimientos registrados en la app (índice requerimientos_radicado_app_unq … where hist_key is null, 12:27-28). Por eso,
-- si alguien registró a mano 2026EE004812 y después el Excel trae ese radicado abierto, la siembra creaba OTRA fila en
-- requerimientos con hist_key: la lista operativa (Requerimientos, Cargar respuesta ORFEO) mostraba el mismo caso dos veces.
-- En el histórico y los informes no había doble conteo: la 3.0 y el backend ya unen por número de radicado
-- (radicadoComparable, frontend/src/dominio/historico.ts:193-196; radicado_comparable, backend …/historico/dominio/modelos.py).
--
-- Qué cambia: la siembra SALTA la fila abierta del histórico cuyo ORFEO de entrada o radicado del ente, comparado como lo
-- compara la app (sin espacios y en mayúsculas), es el radicado de un requerimiento registrado en la app (hist_key nulo).
-- Es la MISMA regla de unión del histórico (completarHistorico, historico.ts:213-219): manda lo registrado a mano y el caso
-- no se repite. «Sin espacios» quita los MISMOS caracteres que \s de JavaScript (la lista explícita del patrón; no se usa
-- [[:space:]], que depende de la configuración regional de la base).
-- Lo demás es IGUAL a la del 22: firma, devuelve integer, la comprobación del Super administrador, los entes y las
-- dependencias que se crean, las columnas y los valores que se siembran, el «on conflict do nothing», security definer,
-- search_path = public, dueño y permisos (create or replace los conserva; el revoke y el grant de abajo son los del 12).
-- Qué NO hace: no borra ni cambia las filas que ya se hubieran sembrado repetidas (la lectura previa las cuenta:
-- «repetidos_hoy»); no cambia cargar_historico, ni el registro a mano, ni tablas, índices, políticas o datos.
--
-- Protección: si sembrar_desde_historico no es la del 22 ni la del 64 (huella del código sin comentarios ni espacios), se
-- detiene sin cambiar nada. Una sola transacción. Se puede ejecutar más de una vez. Sin las palabras que el conector de
-- Supabase rechaza. Requiere: 12 y 22. Lectura previa: supabase/consultas/lectura_previa_64.sql. Reversa:
-- supabase/consultas/deshacer_64.sql. NO ejecutar en producción sin pasar antes por control-entes-prueba.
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

  -- Script 64: los radicados registrados a mano en la app (hist_key nulo), comparados como la app (radicadoComparable:
  -- sin los espacios de \s de JavaScript y en mayúsculas). Un caso del histórico con ese número no se siembra otra vez.
  with en_app as (
    select distinct upper(regexp_replace(r.radicado, '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')) as k
      from public.requerimientos r
     where r.hist_key is null
  )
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
    -- Dos comparaciones de igualdad por separado (no «in (a, b)»): así PostgreSQL las resuelve con una tabla hash y la
    -- siembra no crece como histórico × registrados en la app (validador del PR #268)
    and not exists (
      select 1 from en_app a
       where a.k = upper(regexp_replace(coalesce(h.orfeo_entrada, ''), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')))
    and not exists (
      select 1 from en_app a
       where a.k = upper(regexp_replace(coalesce(h.radicacion_ente, ''), '[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', '', 'g')))
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.sembrar_desde_historico() from public, anon;
grant execute on function public.sembrar_desde_historico() to authenticated;

commit;

-- Verificación (solo lectura): todas las columnas deben dar true.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'bbb176fa41a7bc16d332c302265125fc'
          and prosecdef and proconfig = array['search_path=public'] and prorettype = 'integer'::regtype
     from pg_proc where oid = 'public.sembrar_desde_historico()'::regprocedure)            as funcion_del_64,
  (select position('with en_app as' in prosrc) > 0 and prosrc not ilike '%current_date%'
     from pg_proc where oid = 'public.sembrar_desde_historico()'::regprocedure)            as salta_los_de_la_app,
  has_function_privilege('authenticated', 'public.sembrar_desde_historico()', 'execute')   as authenticated_puede,
  not has_function_privilege('anon', 'public.sembrar_desde_historico()', 'execute')        as anon_no_puede,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = 'public.sembrar_desde_historico()'::regprocedure and a.grantee = 0) as public_no_puede;
