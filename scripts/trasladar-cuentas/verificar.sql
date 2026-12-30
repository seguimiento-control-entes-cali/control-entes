-- =====================================================================
-- TRASLADO DE CUENTAS · paso 3 de 3 · VERIFICAR (ORIGEN y DESTINO, SOLO LECTURA)
-- Control de Entes · Alcaldía de Santiago de Cali
--
-- Ejecutar en el ORIGEN antes del traslado (con la app congelada) y en el DESTINO después de importar.sql y
-- restaurar.sql. No muestra datos personales: solo conteos y huellas md5. Sirve sin sesión de la app (SQL Editor o psql).
--
-- Criterio de aceptación (lo aplica tests/trasladar-cuentas.test.mjs):
--   * DESTINO: perfiles_sin_cuenta = 0, cuentas_sin_perfil = 0, huellas_distintas = 0, eslabones_rotos = 0;
--   * las dos filas (origen y destino) son IGUALES en todas las columnas; en particular autorias_sin_cuenta del destino
--     es la del origen (lo normal es 0; si en el origen se borró alguna cuenta, sus autorías ya estaban huérfanas allá).
--
-- Columnas que guardan el uuid de una persona (inventario de supabase/huella_esquema.json; la prueba falla si aparece
-- una columna nueva con valor por defecto auth.uid() que no esté aquí):
--   accesos.user_id (05:8) · alertas_log.enviado_por (01:144) · archivo_documentos.subido_por y eliminado_por (20:184, :188)
--   descargas.usuario (53:75) · directorio.updated_by (04:13) · informes.generado_por (05:16) · notificaciones.enviado_por (04:27)
--   pm_avances.reportado_por y revisado_por (13:98, :100) · pm_hallazgos.formulacion_enviado_uid (40:88)
--   pm_informes_avance.created_by (20:234) · pm_planes.created_by (13:39) y suscripcion_registrada_uid (43:123)
--   pm_motivos.usuario y pm_planes.cierre_por (60: tabla y columna del script 60; verificar.sql requiere el 60)
--   orfeo_solicitudes.pedido_por (71: quien pidió la revisión de ORFEO; verificar.sql requiere el 71)
--   pm_prorrogas.created_by (20:90) · pm_restauraciones.restaurado_por (20:259) · pm_traslados.created_by (18:25)
--   requerimientos.created_by (01:104), corregido_por (62:89), reabierto_por (63) y cierre_orfeo_por (70; verificar.sql requiere el 62, el 63 y el 70) · audit_log.usuario (texto: auth.uid()::text o 'sistema', 01:158, :185; 41:116)
-- Además profiles.id es la llave de auth.users (01:46).
-- =====================================================================
with
autorias (columna, uid) as (
            select 'accesos.user_id', user_id from public.accesos
  union all select 'alertas_log.enviado_por', enviado_por from public.alertas_log
  union all select 'archivo_documentos.subido_por', subido_por from public.archivo_documentos
  union all select 'archivo_documentos.eliminado_por', eliminado_por from public.archivo_documentos
  union all select 'descargas.usuario', usuario from public.descargas
  union all select 'directorio.updated_by', updated_by from public.directorio
  union all select 'informes.generado_por', generado_por from public.informes
  union all select 'notificaciones.enviado_por', enviado_por from public.notificaciones
  union all select 'pm_avances.reportado_por', reportado_por from public.pm_avances
  union all select 'pm_avances.revisado_por', revisado_por from public.pm_avances
  union all select 'pm_hallazgos.formulacion_enviado_uid', formulacion_enviado_uid from public.pm_hallazgos
  union all select 'pm_informes_avance.created_by', created_by from public.pm_informes_avance
  union all select 'pm_planes.created_by', created_by from public.pm_planes
  union all select 'pm_planes.suscripcion_registrada_uid', suscripcion_registrada_uid from public.pm_planes
  union all select 'pm_motivos.usuario', usuario from public.pm_motivos
  union all select 'pm_planes.cierre_por', cierre_por from public.pm_planes
  union all select 'orfeo_solicitudes.pedido_por', pedido_por from public.orfeo_solicitudes
  union all select 'pm_prorrogas.created_by', created_by from public.pm_prorrogas
  union all select 'pm_restauraciones.restaurado_por', restaurado_por from public.pm_restauraciones
  union all select 'pm_traslados.created_by', created_by from public.pm_traslados
  union all select 'requerimientos.created_by', created_by from public.requerimientos
  union all select 'requerimientos.corregido_por', corregido_por from public.requerimientos
  union all select 'requerimientos.reabierto_por', reabierto_por from public.requerimientos
  union all select 'requerimientos.cierre_orfeo_por', cierre_orfeo_por from public.requerimientos
  union all select 'audit_log.usuario', usuario::uuid from public.audit_log
             where usuario ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
),
huerfanas as (
  select a.columna, count(*) as n
    from autorias a
   where a.uid is not null and not exists (select 1 from auth.users u where u.id = a.uid)
   group by a.columna
),
c as (
  select id, hash, prev_hash,
         coalesce(lag(hash) over (order by id), repeat('0', 64)) as anterior,
         public.audit_hash(prev_hash, tabla, accion, registro_id, usuario, created_at, payload, cambios) as calculada
    from public.audit_log
)
select
  (select count(*) from auth.users)                                                        as cuentas,
  (select count(*) from public.profiles)                                                   as perfiles,
  (select count(*) from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id))
                                                                                           as perfiles_sin_cuenta,
  (select count(*) from auth.users u where not exists (select 1 from public.profiles p where p.id = u.id))
                                                                                           as cuentas_sin_perfil,
  (select count(*) from autorias where uid is not null)                                    as autorias,
  (select count(distinct uid) from autorias where uid is not null)                         as personas_con_autoria,
  (select coalesce(sum(n), 0) from huerfanas)                                              as autorias_sin_cuenta,
  (select coalesce(jsonb_object_agg(columna, n order by columna), '{}'::jsonb) from huerfanas)::text
                                                                                           as detalle_sin_cuenta,
  (select count(*) from auth.mfa_factors where status::text = 'verified')                  as factores_verificados,
  (select md5(coalesce(string_agg(u.id::text || '|' || lower(coalesce(u.email, '')) || '|' ||
                                  coalesce(u.encrypted_password, ''), '#' order by u.id), ''))
     from auth.users u)                                                                    as huella_cuentas,
  (select md5(coalesce(string_agg(f.id::text || '|' || f.user_id::text, '#' order by f.id), ''))
     from auth.mfa_factors f where f.status::text = 'verified')                            as huella_factores,
  (select md5(coalesce(string_agg(p.id::text || '|' || coalesce(p.email, '') || '|' || p.rol || '|' || p.activo::text
                                  || '|' || coalesce(p.dependencia_id::text, ''), '#' order by p.id), ''))
     from public.profiles p)                                                               as huella_perfiles,
  (select count(*) from c)                                                                 as registros_auditoria,
  (select count(*) from c where calculada <> hash)                                         as huellas_distintas,
  (select count(*) from c where prev_hash <> anterior)                                     as eslabones_rotos;
