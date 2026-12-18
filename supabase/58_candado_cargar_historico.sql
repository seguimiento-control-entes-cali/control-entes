-- =====================================================================
-- 58 · La carga del Excel de control toma el mismo candado que el backend (hallazgo AD-35)
--
-- Qué pasaba: el backend toma el candado de aviso de transacción (7270, 1) antes de llamar a cargar_historico y responde
-- 409 si otra copia lo tiene (backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py). Pero la 3.0
-- llama a cargar_historico directamente desde el navegador (frontend/src/datos/supabase/index.ts, cargarVigencias) y no
-- pasa por ese candado. Dos cargas a la vez (la 3.0 y el backend, o dos navegadores) podían cruzarse: cada una borra y
-- vuelve a insertar las vigencias (16:63-76) y siembra casos abiertos (16:106).
--
-- Qué cambia: cargar_historico, justo después de comprobar que quien carga es el Super administrador y antes de leer o
-- borrar nada, toma pg_try_advisory_xact_lock(7270, 1). Si otra sesión lo tiene, se detiene al instante con el mismo
-- mensaje del backend: «Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos.».
-- Se eligió «intentar sin esperar» (y no pg_advisory_xact_lock, que espera): es lo que hace el backend (409 inmediato), no
-- deja a nadie esperando sin límite ni ocupa conexiones mientras espera, y la persona recibe un mensaje claro.
-- El candado se suelta solo al terminar la transacción (bien o mal). Si la misma sesión ya lo tiene (el backend lo toma
-- antes de llamar a la función), PostgreSQL lo concede otra vez: la carga por el backend sigue igual.
-- Lo demás de la función es IGUAL al script 16: firma, cuerpo, security definer, search_path = public, dueño y permisos
-- (create or replace los conserva; el revoke y el grant de abajo son los mismos del 16 y no tocan a service_role).
--
-- Protección: si cargar_historico no es la del 16 ni la del 58 (huella del código sin comentarios ni espacios), se detiene
-- sin cambiar nada. Una sola transacción. Se puede ejecutar más de una vez. No cambia datos, tablas ni políticas.
-- Requiere: 16. Lectura previa: supabase/consultas/lectura_previa_58.sql. Reversa: supabase/consultas/deshacer_58.sql.
-- Detalle: docs/backend/SCRIPT_58.md.
-- =====================================================================
begin;

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.cargar_historico(jsonb)');
  if v_huella is null then
    raise exception 'No existe public.cargar_historico: ejecute antes el script 16. No se cambió nada.';
  end if;
  if v_huella not in ('dea00bd67df25a653fbbae23e170b2a0', '477f05308727d9840664e2cd1d8ee40e') then
    raise exception 'public.cargar_historico no es la del script 16 ni la del 58 (huella %). No se cambió nada.', v_huella;
  end if;
end $$;

create or replace function public.cargar_historico(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_vigs     int[] := array(select (jsonb_array_elements_text(p->'vigencias'))::int);
  v_mail     text := coalesce((select email from public.profiles where id = auth.uid()), 'sistema');
  v_n        int;
  v_ajenas   int;
  v_retirados int := 0;
  v_conserv  int := 0;
  v_sembrados int := 0;
  v_huerf    int := 0;
  v_antes    jsonb;
  v_despues  jsonb;
  v_res      jsonb;
begin
  if auth.uid() is not null and public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador puede cargar el Excel de control';
  end if;
  -- Script 58 (AD-35): una sola carga a la vez. El mismo candado de aviso que toma el backend antes de llamar a esta
  -- función (espacio 7270, operación 1: CandadoDeAviso.CARGA_HISTORICO). Si otra sesión lo tiene, se rechaza al instante
  -- (sin esperar) y sin haber leído ni borrado nada. Se suelta solo al terminar la transacción. Si la misma sesión ya lo
  -- tiene (el backend lo toma primero), PostgreSQL lo concede otra vez.
  if not pg_catalog.pg_try_advisory_xact_lock(7270, 1) then
    raise exception 'Hay otra carga del Excel de control en curso; intente de nuevo en unos segundos.';
  end if;
  if coalesce(array_length(v_vigs, 1), 0) = 0 then raise exception 'No se indicó la vigencia a cargar'; end if;
  if jsonb_array_length(coalesce(p->'filas', '[]'::jsonb)) = 0 then raise exception 'El archivo no trae registros'; end if;

  select count(*) into v_ajenas from jsonb_array_elements(p->'filas') f
   where not ((f->>'vigencia')::int = any(v_vigs));
  if v_ajenas > 0 then raise exception 'Hay % registros de una vigencia distinta a la que se está cargando', v_ajenas; end if;

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_antes
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  -- 1. Reemplazo del histórico de las vigencias cargadas
  delete from public.historico_requerimientos where vigencia = any(v_vigs);
  insert into public.historico_requerimientos (
      vigencia, hoja_excel, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel)
  select vigencia, coalesce(hoja_excel, 'CONTROL'), radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo, tipo_organismo, asunto,
      termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia, oportunidad,
      retraso_dias_habiles, dias_habiles_responder, estado_excel, observaciones, fila_excel
    from jsonb_to_recordset(p->'filas') as x(
      vigencia int, hoja_excel text, radicacion_ente text, ente text, orfeo_entrada text, fecha_recibo date, organismo text,
      tipo_organismo text, asunto text, termino_dias_habiles int, fecha_maxima date, orfeo_respuesta text, fecha_respuesta date,
      respondio text, tardia text, oportunidad text, retraso_dias_habiles int, dias_habiles_responder int, estado_excel text,
      observaciones text, fila_excel int);
  get diagnostics v_n = row_count;

  -- 2. Casos que estaban abiertos en la app (sembrados del histórico, sin respuesta registrada en la app)
  --    y que el Excel ya no trae abiertos
  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  ), viejos as (
    select r.id from public.requerimientos r
     where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
       and r.hist_key not in (select k from abiertos)
  ), borrados as (
    delete from public.requerimientos r
     where r.id in (select id from viejos)
       and not exists (select 1 from public.alertas_log a where a.requerimiento_id = r.id)
    returning 1
  )
  select count(*) into v_retirados from borrados;

  with abiertos as (
    select h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo as k
      from public.historico_requerimientos h
     where h.vigencia = any(v_vigs) and h.oportunidad in ('Sin respuesta (vencida)', 'Pendiente en término')
  )
  select count(*) into v_conserv from public.requerimientos r
   where r.hist_key is not null and r.estado = 'abierto' and r.vigencia = any(v_vigs)
     and r.hist_key not in (select k from abiertos);

  -- 3. Casos abiertos nuevos al módulo operativo
  v_sembrados := public.sembrar_desde_historico();

  -- 4. Respuestas registradas en la app cuyo caso ya no aparece igual en el Excel
  select count(*) into v_huerf from public.requerimientos r
   where r.hist_key is not null and r.estado = 'cerrado' and r.vigencia = any(v_vigs)
     and not exists (select 1 from public.historico_requerimientos h
                      where h.vigencia::text || '|' || coalesce(h.orfeo_entrada, '') || '|' || coalesce(h.radicacion_ente, '') || '|' || h.organismo = r.hist_key);

  select coalesce(jsonb_object_agg(oportunidad, n), '{}'::jsonb) into v_despues
    from (select oportunidad, count(*) n from public.historico_requerimientos where vigencia = any(v_vigs) group by 1) x;

  v_res := jsonb_build_object(
    'registros', v_n, 'antes', v_antes, 'despues', v_despues,
    'abiertos_retirados', v_retirados, 'abiertos_conservados_con_escalamiento', v_conserv,
    'abiertos_nuevos', v_sembrados, 'respuestas_app_sin_caso', v_huerf);

  insert into public.historico_cargas (usuario, archivos, vigencias, registros, corte, resultado)
  values (v_mail, array(select jsonb_array_elements_text(coalesce(p->'archivos', '[]'::jsonb))), v_vigs, v_n,
          nullif(p->>'corte', '')::date, v_res);
  return v_res;
end $$;
revoke all on function public.cargar_historico(jsonb) from public, anon;
grant execute on function public.cargar_historico(jsonb) to authenticated;

commit;

-- Verificación (solo lectura): las cinco columnas deben dar true.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '477f05308727d9840664e2cd1d8ee40e'
          and prosecdef and proconfig = array['search_path=public'] and prorettype = 'jsonb'::regtype
     from pg_proc where oid = 'public.cargar_historico(jsonb)'::regprocedure) as funcion_del_58,
  (select position('pg_try_advisory_xact_lock(7270, 1)' in prosrc) > 0
     from pg_proc where oid = 'public.cargar_historico(jsonb)'::regprocedure) as toma_el_candado,
  has_function_privilege('authenticated', 'public.cargar_historico(jsonb)', 'execute') as authenticated_puede,
  not has_function_privilege('anon', 'public.cargar_historico(jsonb)', 'execute') as anon_no_puede,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid = 'public.cargar_historico(jsonb)'::regprocedure and a.grantee = 0) as public_no_puede;
