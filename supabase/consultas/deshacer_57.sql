-- =====================================================================
-- REVERSA del script 57. SOLO si algo sale mal después de aplicarlo. Requiere la aprobación expresa de Erika (cambia datos reales).
-- Qué hace: vuelve a dejar SIN dependencia los hallazgos que completó el 57, y nada más. Los identifica por el evento que el 57 dejó
-- en public.eventos_sistema (origen 'script-57', detalle.hallazgos = lista de {hallazgo, dependencia}).
-- Solo toca un hallazgo si HOY sigue validado y con exactamente la dependencia que le puso el 57: si alguien la cambió después,
-- se respeta y no se toca. Sin usuario (SQL Editor o conector): pasa por las mismas guardas que el 57; la auditoría registra
-- cada cambio y la cadena sigue. Deja un evento 'script-57-reversa' con lo que devolvió.
-- Guardia: se detiene sin cambiar nada si hay usuario en la sesión, si la cadena de auditoría está rota o si devolvería más de 10.
-- Se puede ejecutar más de una vez (la segunda no encuentra nada) y volver a aplicar el 57 después.
-- =====================================================================
begin;

do $$
declare
  v_lista jsonb;
  v_n     int;
  v_filas bigint;
  v_audit bigint;
  v_prev  text := repeat('0', 64);
  r       record;
begin
  if auth.uid() is not null then
    raise exception 'La reversa se ejecuta sin usuario (SQL Editor o conector). No se cambió nada.';
  end if;
  perform pg_advisory_xact_lock(727001);
  for r in select * from public.audit_log order by id loop
    if r.prev_hash <> v_prev
       or r.hash <> public.audit_hash(v_prev, r.tabla, r.accion, r.registro_id, r.usuario, r.created_at, r.payload, r.cambios) then
      raise exception 'La cadena de auditoría está rota en la fila id %. No se cambió nada: investigar primero.', r.id;
    end if;
    v_prev := r.hash;
  end loop;

  select coalesce(jsonb_agg(distinct x.e), '[]'::jsonb) into v_lista
    from public.eventos_sistema ev, jsonb_array_elements(ev.detalle -> 'hallazgos') x(e)
   where ev.origen = 'script-57'
     and exists (select 1 from public.pm_hallazgos h
                  where h.id = (x.e ->> 'hallazgo')::uuid and h.formulacion_estado = 'validado'
                    and h.dependencia_id = (x.e ->> 'dependencia')::bigint);
  v_n := jsonb_array_length(v_lista);
  if v_n > 10 then
    raise exception 'La reversa devolvería % hallazgos (máximo 10). No se cambió nada.', v_n;
  end if;
  if v_n = 0 then
    raise notice 'No hay hallazgos completados por el 57 que devolver. No se cambió nada.';
    return;
  end if;

  v_audit := coalesce((select max(id) from public.audit_log), 0);
  update public.pm_hallazgos h set dependencia_id = null
    from jsonb_array_elements(v_lista) e
   where h.id = (e ->> 'hallazgo')::uuid and h.dependencia_id = (e ->> 'dependencia')::bigint;
  get diagnostics v_filas = row_count;
  if v_filas <> v_n or (select count(*) from public.audit_log where id > v_audit) <> v_n then
    raise exception 'Se esperaban % cambios con su fila de auditoría y hubo % (auditoría: %). Se deshace todo.',
      v_n, v_filas, (select count(*) from public.audit_log where id > v_audit);
  end if;
  insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
  values ('script-57-reversa', 'info', 'Reversa del 57: ' || v_n || ' hallazgo(s) vuelven a quedar sin dependencia',
          jsonb_build_object('hallazgos', v_lista), 'sistema');
end $$;

commit;

-- Verificación (solo lectura). Todas en true.
select
  not exists (select 1 from public.eventos_sistema ev, jsonb_array_elements(ev.detalle -> 'hallazgos') x(e)
               join public.pm_hallazgos h on h.id = (x.e ->> 'hallazgo')::uuid
              where ev.origen = 'script-57' and h.formulacion_estado = 'validado'
                and h.dependencia_id = (x.e ->> 'dependencia')::bigint)                                         as ninguno_con_la_del_57,
  not exists (select 1 from (select l.prev_hash = coalesce(lag(l.hash) over (order by l.id), repeat('0', 64))
                                    and l.hash = public.audit_hash(l.prev_hash, l.tabla, l.accion, l.registro_id, l.usuario,
                                                                   l.created_at, l.payload, l.cambios) as bien
                               from public.audit_log l) c where not bien)                                       as cadena_auditoria_integra;
