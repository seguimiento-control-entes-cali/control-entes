-- =====================================================================
-- Lectura previa del script 71 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 71, primero en
-- control-entes-prueba.
--   estado: «antes del 71» (o «con el 71» si ya se ejecutó). «A MEDIAS» o «sin el 70»: NO ejecutar y avisar.
--   «revertido (deshacer_71)»: se ejecutó la reversa (la app no puede pedir revisiones; «Cerrar con ORFEO» vuelve a ser
--   solo del Super administrador; la tabla y sus solicitudes se conservan).
--   funciones_70: true antes y después (el 71 las necesita). cierre_orfeo_huella: «la del 70» antes, «la del 71» después.
--   tabla_solicitudes: false antes, true después. solicitudes y activas: 0 antes y después (el 71 no crea solicitudes).
--   copia: «la del 66» antes, «la del 71» después (respaldo_lote ya admite orfeo_solicitudes; después del 71 se vuelve
--   a desplegar la función respaldo). «otra: …»: avisar.
--   requerimientos, abiertos, cerrados, cerrados_con_orfeo, auditoria y eslabones_rotos: iguales antes y después (el 71
--   no cambia datos).
-- =====================================================================
with h as (
  select
    (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
       from pg_proc where oid = to_regprocedure('public.cerrar_con_orfeo(jsonb,text)'))  as cerrar,
    (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
       from pg_proc where oid = to_regprocedure('public.revisar_cierre_orfeo(jsonb)'))   as revisar,
    (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
       from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) as lote
)
select
  case
    when to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is null then 'sin el 70'
    when to_regclass('public.orfeo_solicitudes') is null
         and to_regprocedure('public.solicitar_revision_orfeo()') is null
         and h.cerrar = '2fcd185e91a71a40f78a43236d351651' and h.revisar = '154e18e4762152305f7d9caec2c93cae' then 'antes del 71'
    when to_regclass('public.orfeo_solicitudes') is not null
         and to_regprocedure('public.solicitar_revision_orfeo()') is not null
         and has_function_privilege('authenticated', 'public.solicitar_revision_orfeo()', 'execute')
         and to_regprocedure('public.tomar_solicitud_orfeo()') is not null
         and to_regprocedure('public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)') is not null
         and h.cerrar = 'be155f4b424e5c1e9fecf86df18941a5' and h.revisar = 'ec69f07f27e6141fe4925620af305831' then 'con el 71'
    when to_regclass('public.orfeo_solicitudes') is not null
         and (to_regprocedure('public.solicitar_revision_orfeo()') is null
              or not has_function_privilege('authenticated', 'public.solicitar_revision_orfeo()', 'execute'))
         and h.cerrar = '2fcd185e91a71a40f78a43236d351651' and h.revisar = '154e18e4762152305f7d9caec2c93cae' then 'revertido (deshacer_71)'
    else 'A MEDIAS'
  end                                                                                               as estado,
  to_regprocedure('public.cerrar_con_orfeo(jsonb,text)') is not null
    and to_regprocedure('public.revisar_cierre_orfeo(jsonb)') is not null                          as funciones_70,
  case when h.cerrar = '2fcd185e91a71a40f78a43236d351651' and h.revisar = '154e18e4762152305f7d9caec2c93cae' then 'la del 70'
       when h.cerrar = 'be155f4b424e5c1e9fecf86df18941a5' and h.revisar = 'ec69f07f27e6141fe4925620af305831' then 'la del 71'
       else 'otra: ' || coalesce(h.cerrar, 'no existe') || ' / ' || coalesce(h.revisar, 'no existe') end as cierre_orfeo_huella,
  to_regclass('public.orfeo_solicitudes') is not null                                               as tabla_solicitudes,
  case when to_regclass('public.orfeo_solicitudes') is null then 0
       else (xpath('/table/row/c/text()', query_to_xml('select count(*) as c from public.orfeo_solicitudes', false, false, '')))[1]::text::int
  end                                                                                               as solicitudes,
  case when to_regclass('public.orfeo_solicitudes') is null then 0
       else (xpath('/table/row/c/text()', query_to_xml(
              'select count(*) as c from public.orfeo_solicitudes where estado in (''pendiente'', ''en_curso'')',
              false, false, '')))[1]::text::int
  end                                                                                               as activas,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgenabled in ('O', 'A')) as guarda_del_70,
  case h.lote when 'd9db29a96e66d48459f09976265306a2' then 'la del 66' when '251c35d9024b088c0a177980db190210' then 'la del 71'
       else 'otra: ' || coalesce(h.lote, 'no existe') end                                          as copia,
  (select count(*) from public.requerimientos)                                                      as requerimientos,
  (select count(*) from public.requerimientos where estado = 'abierto')                             as abiertos,
  (select count(*) from public.requerimientos where estado = 'cerrado')                             as cerrados,
  (select count(*) from public.requerimientos r where to_jsonb(r) ->> 'cierre_orfeo_at' is not null)  as cerrados_con_orfeo,
  (select count(*) from public.audit_log)                                                           as auditoria,
  (select count(*) from (select id, prev_hash, lag(hash) over (order by id) as anterior from public.audit_log) x
    where x.anterior is not null and x.prev_hash <> x.anterior)                                     as eslabones_rotos
from h;
