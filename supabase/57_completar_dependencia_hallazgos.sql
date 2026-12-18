-- =====================================================================
-- 57 · Completar la dependencia de los hallazgos validados que no la tienen, con la de sus acciones (CAMBIA DATOS)
-- (docs/backend/SCRIPT_57.md; consulta supabase/consultas/hallazgos_sin_dependencia.sql; regla del 55)
--
-- Antes: hay hallazgos VALIDADOS sin dependencia responsable (dependencia_id vacía). Sus acciones sí la tienen. La app solo
--        la deja completar hallazgo por hallazgo (script 55 y pantalla «Asignar dependencia»).
-- Ahora: a cada hallazgo que cumpla TODO esto se le pone como dependencia la de sus acciones:
--          (1) está validado y su dependencia está vacía;
--          (2) tiene al menos una acción, TODAS sus acciones tienen dependencia y es la MISMA en todas.
--        Es la misma «propuesta» que muestra hallazgos_sin_dependencia.sql y la misma regla que el 55 exige a Control Interno
--        (la dependencia debe ser una de las que tienen acciones en el hallazgo).
--        Solo cambia dependencia_id. updated_at lo pone el disparador de siempre (pm_touch), como en cualquier cambio.
--        Los demás hallazgos sin dependencia (no validados, sin acciones, con acciones de varias dependencias o con acciones sin
--        dependencia) NO se tocan: la verificación los lista como «sin resolver».
--
-- Sin usuario (SQL Editor o conector, como postgres): auth.uid() es nulo. Las guardas de pm_hallazgos dejan pasar lo que corre sin
-- usuario: pm_hallazgos_rol_guard (40:102-173, «if public.pm_interno() or auth.uid() is null then return new») y
-- pm_hallazgos_integridad_guard (50 y 55, «Las funciones del módulo (pm.interno) y lo que corre sin usuario … pasan»). No se
-- desactiva ningún disparador: la auditoría registra cada cambio con usuario «sistema» y la cadena de huellas sigue.
-- Queda además un evento en public.eventos_sistema (origen 'script-57') con la lista exacta de hallazgos y dependencias: es lo que
-- usa la reversa (supabase/consultas/deshacer_57.sql).
--
-- Protección (si algo no coincide, se detiene sin cambiar nada; una sola transacción):
--   · la sesión no tiene usuario (auth.uid() nulo);
--   · las dos guardas son las del repositorio (40 y 50/55; huella md5 del código sin CR ni espacios al final de línea);
--   · los disparadores de pm_hallazgos son exactamente los cinco conocidos y están activos;
--   · la cadena de auditoría está íntegra antes de empezar;
--   · se completarían como máximo 10 hallazgos (producción tenía 5 el 16-dic-2026): más indicaría una base distinta.
-- Comprobación antes de confirmar (si falla, se deshace todo): cambió solo dependencia_id (y updated_at) y solo en esos hallazgos;
-- ninguna acción cambió; hay exactamente una fila nueva de auditoría por hallazgo, de pm_hallazgos, solo con esas dos columnas;
-- la cadena sigue íntegra.
-- Se puede repetir: la segunda vez no encuentra nada que completar y no cambia nada.
-- Requiere: 01 a 55. Lectura previa: supabase/consultas/lectura_previa_57.sql. Reversa: supabase/consultas/deshacer_57.sql.
-- No va en el instalador 00 (completa datos de una base en uso). NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

do $$
declare
  v_n        int;
  v_audit    bigint;
  v_prev     text := repeat('0', 64);
  v_filas    bigint := 0;
  v_resto    text;
  v_misma    text;
  v_acciones text;
  v_lista    jsonb;
  r          record;
begin
  -- Lo que lee la verificación de abajo: se limpia al empezar, por si la sesión ya ejecutó el script
  perform set_config('ce57.completados', '', false);
  perform set_config('ce57.auditoria_desde', '', false);

  -- 1. Protección -------------------------------------------------------------------------------------------------
  if auth.uid() is not null then
    raise exception 'Este script se ejecuta sin usuario (SQL Editor o conector). No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_hallazgos_rol_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) = '4b1713f5a01eecdc9570bd061eaca1ed') then
    raise exception 'La función public.pm_hallazgos_rol_guard no es la del script 40. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_hallazgos_integridad_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        in ('d397f40f53ed4bfecef474a8442f9644', '56818cdc2b4c4bd7d88101ba29a95d3a')) then
    raise exception 'La función public.pm_hallazgos_integridad_guard no es la del script 50 ni la del 55. No se cambió nada.';
  end if;
  if (select string_agg(t.tgname || ':' || t.tgenabled::text, ',' order by t.tgname) from pg_trigger t
       where t.tgrelid = 'public.pm_hallazgos'::regclass and not t.tgisinternal)
     is distinct from 'trg_audit_pm_hall:O,trg_pm_hall_del:O,trg_pm_hall_touch:O,trg_pm_hallazgos_rol_guard:O,trg_pm_hallazgos_z50_integridad:O' then
    raise exception 'Los disparadores de pm_hallazgos no son los cinco esperados, activos. No se cambió nada.';
  end if;
  perform pg_advisory_xact_lock(727001);   -- el mismo candado de audit_trigger: nadie escribe en la auditoría mientras tanto
  for r in select * from public.audit_log order by id loop
    v_filas := v_filas + 1;
    if r.prev_hash <> v_prev
       or r.hash <> public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios) then
      raise exception 'La cadena de auditoría ya estaba rota en la fila % (id %) ANTES de este script. No se cambió nada.', v_filas, r.id;
    end if;
    v_prev := r.hash;
  end loop;

  -- 2. Qué se completa -----------------------------------------------------------------------------------------------
  select coalesce(jsonb_agg(jsonb_build_object('hallazgo', x.id, 'dependencia', x.dep) order by x.id), '[]'::jsonb)
    into v_lista
    from (select h.id, min(a.dependencia_id) as dep
            from public.pm_hallazgos h
            join public.pm_acciones a on a.hallazgo_id = h.id
           where h.dependencia_id is null and h.formulacion_estado = 'validado'
           group by h.id
          having count(*) = count(a.dependencia_id) and count(distinct a.dependencia_id) = 1) x;
  v_n := jsonb_array_length(v_lista);
  if v_n > 10 then
    raise exception 'Se completarían % hallazgos y el máximo esperado es 10: la base no es la esperada. No se cambió nada.', v_n;
  end if;
  if v_n = 0 then
    raise notice 'No hay hallazgos que completar. No se cambió nada.';
    return;
  end if;

  -- Fotos para comparar después
  v_audit := coalesce((select max(id) from public.audit_log), 0);
  select md5(string_agg((to_jsonb(h) - 'dependencia_id' - 'updated_at')::text, ',' order by h.id)),
         md5(string_agg(to_jsonb(h)::text, ',' order by h.id) filter (where not v_lista @> jsonb_build_array(jsonb_build_object('hallazgo', h.id))))
    into v_resto, v_misma from public.pm_hallazgos h;
  select md5(coalesce(string_agg(to_jsonb(a)::text, ',' order by a.id), '')) into v_acciones from public.pm_acciones a;

  -- 3. El cambio -----------------------------------------------------------------------------------------------------
  update public.pm_hallazgos h
     set dependencia_id = (e ->> 'dependencia')::bigint
    from jsonb_array_elements(v_lista) e
   where h.id = (e ->> 'hallazgo')::uuid and h.dependencia_id is null;
  get diagnostics v_filas = row_count;
  if v_filas <> v_n then
    raise exception 'Se esperaba completar % hallazgos y se completaron %. Se deshace todo.', v_n, v_filas;
  end if;

  -- 4. Comprobación antes de confirmar ---------------------------------------------------------------------------------
  if (select md5(string_agg((to_jsonb(h) - 'dependencia_id' - 'updated_at')::text, ',' order by h.id)) from public.pm_hallazgos h)
       is distinct from v_resto
     or (select md5(string_agg(to_jsonb(h)::text, ',' order by h.id)
                    filter (where not v_lista @> jsonb_build_array(jsonb_build_object('hallazgo', h.id)))) from public.pm_hallazgos h)
       is distinct from v_misma then
    raise exception 'Cambió algo más que la dependencia de los hallazgos completados. Se deshace todo.';
  end if;
  if (select md5(coalesce(string_agg(to_jsonb(a)::text, ',' order by a.id), '')) from public.pm_acciones a) is distinct from v_acciones then
    raise exception 'Cambió alguna acción. Se deshace todo.';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lista) e
              where not exists (select 1 from public.pm_hallazgos h
                                 where h.id = (e ->> 'hallazgo')::uuid and h.dependencia_id = (e ->> 'dependencia')::bigint)) then
    raise exception 'Algún hallazgo no quedó con la dependencia de sus acciones. Se deshace todo.';
  end if;
  if (select count(*) from public.audit_log l where l.id > v_audit) <> v_n
     or exists (select 1 from public.audit_log l
                 where l.id > v_audit
                   and (l.tabla <> 'pm_hallazgos' or l.accion <> 'UPDATE' or l.usuario <> 'sistema'
                        or (select array_agg(k order by k) from jsonb_object_keys(l.cambios) k) is distinct from array['dependencia_id', 'updated_at']
                        or l.cambios -> 'dependencia_id' -> 'de' is distinct from 'null'::jsonb
                        or not v_lista @> jsonb_build_array(jsonb_build_object('hallazgo', l.registro_id::uuid,
                                                                                'dependencia', (l.cambios -> 'dependencia_id' ->> 'a')::bigint)))) then
    raise exception 'La auditoría no registró exactamente un cambio de dependencia por hallazgo completado. Se deshace todo.';
  end if;
  v_prev := repeat('0', 64);
  for r in select * from public.audit_log order by id loop
    if r.prev_hash <> v_prev
       or r.hash <> public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios) then
      raise exception 'La cadena de auditoría quedaría rota en la fila id %. Se deshace todo.', r.id;
    end if;
    v_prev := r.hash;
  end loop;

  -- 5. Registro para la reversa y para la verificación de abajo (misma sesión) ------------------------------------------
  insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
  values ('script-57', 'info', 'Dependencia completada en ' || v_n || ' hallazgo(s) validado(s) con la de sus acciones',
          jsonb_build_object('hallazgos', v_lista, 'auditoria_desde_id', v_audit + 1), 'sistema');
  perform set_config('ce57.completados', v_n::text, false);
  perform set_config('ce57.auditoria_desde', (v_audit + 1)::text, false);
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Las columnas true/false deben salir en true. Las dos columnas «de_esta_corrida» salen vacías (null)
-- si la verificación se ejecuta en otra sesión o si no había nada que completar; «sin_resolver» lista lo que queda para Control
-- Interno (número del hallazgo · motivo).
-- =====================================================================
with cadena as (
  select l.id, l.prev_hash = coalesce(lag(l.hash) over (order by l.id), repeat('0', 64))
               and l.hash = public.audit_hash(l.prev_hash, l.tabla, l.accion, l.registro_id, l.usuario, l.created_at, l.payload, l.cambios) as bien
    from public.audit_log l
), sin_dep as (
  select h.id, h.numero, h.formulacion_estado, count(a.id) as acciones, count(a.dependencia_id) as con_dep,
         count(distinct a.dependencia_id) as distintas
    from public.pm_hallazgos h left join public.pm_acciones a on a.hallazgo_id = h.id
   where h.dependencia_id is null
   group by h.id
)
select
  not exists (select 1 from sin_dep
               where formulacion_estado = 'validado' and acciones > 0 and acciones = con_dep and distintas = 1)          as ninguno_resoluble_pendiente,
  not exists (select 1 from cadena where not bien)                                                                     as cadena_auditoria_integra,
  (select count(*) from pg_trigger t where t.tgrelid = 'public.pm_hallazgos'::regclass and not t.tgisinternal and t.tgenabled = 'O') = 5
                                                                                                                       as disparadores_activos,
  (select count(*) from public.audit_log l where l.id >= nullif(current_setting('ce57.auditoria_desde', true), '')::bigint
      and l.tabla = 'pm_hallazgos' and l.accion = 'UPDATE')
    = nullif(current_setting('ce57.completados', true), '')::int                                                       as auditoria_de_esta_corrida,
  case when nullif(current_setting('ce57.completados', true), '') is not null then
    not exists (select 1 from public.audit_log l where l.id >= nullif(current_setting('ce57.auditoria_desde', true), '')::bigint
                   and l.tabla = 'pm_hallazgos' and l.cambios ? 'formulacion_estado') end                              as estados_sin_cambio_de_esta_corrida,
  nullif(current_setting('ce57.completados', true), '')::int                                                           as completados,
  (select string_agg(numero || ' · ' || case when formulacion_estado = 'validado' and acciones > 0 and acciones = con_dep and distintas = 1
                                               then 'resoluble: no se completó'
                                             when formulacion_estado <> 'validado' then 'está ' || formulacion_estado
                                             when acciones = 0 then 'sin acciones'
                                             when con_dep < acciones then 'acciones sin dependencia'
                                             else 'acciones de varias dependencias' end, '; ' order by numero)
     from sin_dep)                                                                                                     as sin_resolver;
