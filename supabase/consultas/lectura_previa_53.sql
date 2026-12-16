-- =====================================================================
-- Lectura previa del script 53 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES del 53, primero en control-entes-prueba
-- y luego en producción, y se compara con lo esperado.
-- Qué mirar:
--   (1) public.descargas y public.registrar_descarga: antes del 53, ninguna existe (null / 0 filas). Si existen con otra
--       forma, el 53 se detiene solo; revisar antes.
--   (2) authenticated puede leer storage.objects (lo da Supabase; sin esto la comprobación de la función siempre
--       negaría): debe salir true.
--   (3) políticas de LECTURA de storage.objects (informativo): son las que decidirán qué descargas se pueden registrar
--       (soportes_read, archivo_leer, archivo_leer_dep, plantillas_leer, respaldos_leer).
--   (4) audit_trigger: una sola, security definer con search_path=public, extensions.
--   (5) auditoría: filas (informativo; el 53 no cambia datos).
-- =====================================================================
select to_regclass('public.descargas') as tabla_descargas,
       to_regprocedure('public.registrar_descarga(text,text)') as funcion_registrar_descarga;

select has_table_privilege('authenticated', 'storage.objects', 'select') as authenticated_lee_storage_objects;

select policyname, cmd, roles, qual
  from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
 order by policyname;

select p.proname, p.prosecdef, p.proconfig
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger';

select count(*) as filas_auditoria from public.audit_log;
