-- =====================================================================
-- Lectura previa de los scripts 39 y 40 (SOLO LECTURA: no cambia nada; sirve para el proyecto de prueba y, con el «sí»
-- que corresponda, para producción). Se ejecuta ANTES de los scripts 39 y 40 y se compara con lo esperado.
-- Plan: docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) funciones: cada una de las 9 funciones debe salir con estado «antes del 39» (si sale «dejada por el 39» o
--       «dejada por el 40», el script ya se ejecutó; si sale «DESCONOCIDA», NO ejecutar: alguien la cambió a mano y
--       hay que revisar antes). Las 8 deben ser security definer con search_path=public, salvo las dos guardas de
--       disparador (pm_hallazgos_rol_guard y pm_acciones_rol_guard), que no lo son.
--   (3) politicas: las 6 que el 39 cambia deben existir (6 filas).
--   (4) columna: formulacion_enviado_uid debe NO existir antes del 40 (0 filas).
--   (5) disparadores: trg_req_cierre_guard no debe existir antes del 39 y trg_pm_planes_suscribir_guard no debe
--       existir antes del 40.
-- Las huellas son md5(replace(prosrc, E'\r','')) del código de cada función, las mismas que usan los scripts.
-- Nota para quien ejecute en producción: la tabla pm_avisos (script 24) no existe allí a propósito; estos scripts no
-- la usan.
-- =====================================================================
select version() as version_postgres;

-- (2) funciones
with conocidas(nombre, antes_39, huella_39, huella_40) as (
  values
    ('pm_reportar_avance',     '9353a8d39696fa63eaeaeb1ac3b2ed35', '0691154ee2bb0abc65c18911b9911629', '78dfb855dfbcc28ed4c46d8203179c92'),
    ('cerrar_requerimiento',   '37c894c82b4b753b3e4eb41059c7d462', 'dfdde9a1a4670d9d9e734f5c37be7bed', null),
    ('pm_revisar_formulacion', 'a7550573cd7ffc912805f6d79adf153b', 'f95484faaab010ed060edfa42aac3bb2', 'f14d1bb645a14ae577bb91df74b6bc38'),
    ('pm_buscar_informe',      '1fde0bd1f88b481ae553c3323f8708fe', 'df489c1313aedc61a97d118e61965480', null),
    ('pm_importar',            'b63c6f87d5f93c6762858d44b1b28d40', '674747ef175345c06f160954e727a949', null),
    ('pm_resolver_prorroga',   'f913cd5e8167cf0ef77350f0ab0f4a5f', 'a425c1497b564d0b86206c41ac34320b', null),
    ('pm_hallazgos_rol_guard', '3877332cb8c8710cf0e98f93fcf25462', '56f7c1f11277551593d538a9f4164ea9', '680257d178e2a23968a80b6e58420c7c'),
    ('pm_revisar_avance',      '68c86973f0bb03be81d98feb9dd7b4f1', null, 'f585a19ef5ecf982f62659cacb01a121'),
    ('pm_acciones_rol_guard',  '7a2357f9f2dd65f1991e435f43388d19', null, 'f82e28da6fbe0ed8ca1e31678027ef0f'))
select c.nombre,
       (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = c.nombre) as cuantas,
       md5(replace(p.prosrc, E'\r', '')) as huella_actual,
       case when md5(replace(p.prosrc, E'\r', '')) = c.antes_39 then 'antes del 39'
            -- pm_revisar_avance de producción: el texto del 19 con CRLF y un espacio en las líneas vacías (la acepta el 40)
            when c.nombre = 'pm_revisar_avance' and md5(replace(p.prosrc, E'\r', '')) = '34f959a698bb66f957e17ae51543815b'
              then 'antes del 39 (solo difiere en espacios)'
            when md5(replace(p.prosrc, E'\r', '')) = c.huella_39 then 'dejada por el 39'
            when md5(replace(p.prosrc, E'\r', '')) = c.huella_40 then 'dejada por el 40'
            else 'DESCONOCIDA' end as estado,
       p.prosecdef as security_definer,
       p.proconfig as configuracion
  from conocidas c
  left join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = c.nombre
 order by c.nombre;

-- (3) políticas que cambia el 39 (deben ser 6)
select schemaname, tablename, policyname, cmd, roles
  from pg_policies
 where (schemaname = 'public' and tablename = 'pm_acciones' and policyname = 'pm_acc_del')
    or (schemaname = 'public' and tablename = 'pm_planes' and policyname in ('pm_planes_ins', 'pm_planes_upd'))
    or (schemaname = 'public' and tablename = 'pm_hallazgos' and policyname in ('pm_hall_ins', 'pm_hall_del'))
    or (schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_ins_pm')
 order by schemaname, tablename, policyname;

-- (4) columna nueva del 40 (0 filas antes del 40)
select table_name, column_name
  from information_schema.columns
 where table_schema = 'public' and table_name = 'pm_hallazgos' and column_name = 'formulacion_enviado_uid';

-- (5) disparadores nuevos (0 filas antes del 39 y del 40, respectivamente)
select c.relname as tabla, t.tgname as disparador, t.tgenabled as activado
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where not t.tgisinternal and t.tgname in ('trg_req_cierre_guard', 'trg_pm_planes_suscribir_guard')
 order by c.relname, t.tgname;
