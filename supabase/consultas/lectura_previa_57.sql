-- =====================================================================
-- Lectura previa del script 57 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 57, primero en control-entes-prueba.
-- Qué mirar:
--   (1) estado: guardas «la del 40» y «la del 55» (o «la del 50»), disparadores = los cinco en O, sesión sin usuario, conteos.
--       Si una guarda dice DESCONOCIDA, o los disparadores no son esos, el 57 se detiene sin cambiar nada.
--       se_completarian: ANTES, los que el 57 completará (producción el 16-dic-2026: 5); DESPUÉS, 0. Si pasa de 10, el 57 se detiene.
--   (2) uno por fila: cada hallazgo sin dependencia, con la dependencia que le pondría el 57 o el motivo por el que no lo toca.
--   (3) cadena de auditoría: eslabones_rotos debe ser 0 antes y después; filas aumenta en «se_completarian» (una por hallazgo).
-- =====================================================================
-- (1)
select (select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                 when '4b1713f5a01eecdc9570bd061eaca1ed' then 'la del 40' else 'DESCONOCIDA' end
          from pg_proc p where p.oid = to_regprocedure('public.pm_hallazgos_rol_guard()'))               as guarda_rol,
       (select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                 when 'd397f40f53ed4bfecef474a8442f9644' then 'la del 50'
                 when '56818cdc2b4c4bd7d88101ba29a95d3a' then 'la del 55' else 'DESCONOCIDA' end
          from pg_proc p where p.oid = to_regprocedure('public.pm_hallazgos_integridad_guard()'))       as guarda_integridad,
       (select string_agg(t.tgname || ':' || t.tgenabled::text, ',' order by t.tgname) from pg_trigger t
         where t.tgrelid = 'public.pm_hallazgos'::regclass and not t.tgisinternal)                       as disparadores,
       auth.uid() is null                                                                               as sesion_sin_usuario,
       (select count(*) from (select h.id from public.pm_hallazgos h join public.pm_acciones a on a.hallazgo_id = h.id
                               where h.dependencia_id is null and h.formulacion_estado = 'validado'
                               group by h.id having count(*) = count(a.dependencia_id) and count(distinct a.dependencia_id) = 1) x)
                                                                                                        as se_completarian,
       (select count(*) from public.pm_hallazgos where dependencia_id is null)                          as hallazgos_sin_dependencia,
       (select count(*) from public.pm_hallazgos)                                                       as hallazgos,
       (select count(*) from public.pm_acciones)                                                        as acciones,
       (select md5(string_agg(id::text || formulacion_estado, ',' order by id)) from public.pm_hallazgos) as huella_estados,
       (select md5(coalesce(string_agg(to_jsonb(a)::text, ',' order by a.id), '')) from public.pm_acciones a) as huella_acciones,
       (select count(*) from public.eventos_sistema where origen = 'script-57')                         as eventos_del_57,
       current_user as sesion, current_setting('server_version') as version;

-- (2)
select p.ejercicio, p.estado as plan, h.numero, h.formulacion_estado, count(a.id) as acciones,
       count(a.dependencia_id) as acciones_con_dependencia,
       case when h.formulacion_estado = 'validado' and count(a.id) > 0 and count(a.id) = count(a.dependencia_id)
                 and count(distinct a.dependencia_id) = 1 then min(a.dependencia_id) end as dependencia_que_pone_el_57,
       (select d.nombre from public.dependencias d where d.id = min(a.dependencia_id) and count(distinct a.dependencia_id) = 1) as nombre,
       -- el 57 no mira si la dependencia está activa (tampoco la regla del 55): si sale false, revisarlo antes de ejecutar
       case when h.formulacion_estado = 'validado' and count(a.id) > 0 and count(a.id) = count(a.dependencia_id)
                 and count(distinct a.dependencia_id) = 1
            then (select d.activo from public.dependencias d where d.id = min(a.dependencia_id)) end as dependencia_activa,
       case when h.formulacion_estado <> 'validado' then 'no lo toca: está ' || h.formulacion_estado
            when count(a.id) = 0 then 'no lo toca: sin acciones'
            when count(a.dependencia_id) < count(a.id) then 'no lo toca: acciones sin dependencia'
            when count(distinct a.dependencia_id) > 1 then 'no lo toca: acciones de varias dependencias'
            else 'lo completa' end as que_hace_el_57,
       h.id
  from public.pm_hallazgos h
  join public.pm_planes p on p.id = h.plan_id
  left join public.pm_acciones a on a.hallazgo_id = h.id
 where h.dependencia_id is null
 group by p.id, h.id
 order by p.ejercicio, h.orden, h.numero;

-- (3)
select count(*) as filas,
       count(*) filter (where not bien) as eslabones_rotos,
       max(id) as ultima_fila
  from (select l.id, l.prev_hash = coalesce(lag(l.hash) over (order by l.id), repeat('0', 64))
                     and l.hash = public.audit_hash(l.prev_hash, l.tabla, l.accion, l.registro_id, l.usuario, l.created_at, l.payload, l.cambios) as bien
          from public.audit_log l) c;
