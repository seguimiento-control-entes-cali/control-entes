-- =====================================================================
-- PDF sueltos de los depósitos «soportes» y «archivo» (SOLO LECTURA: no cambia ni borra nada).
-- Un archivo queda suelto cuando se sube y después no se registra: la base rechazó el cierre, el avance o el documento, o se
-- cortó la conexión entre los dos pasos. Nadie lo ve en la aplicación y no hace parte de ningún trámite.
-- Cómo leer la columna «que_es»:
--   suelto                  ningún registro lo usa ni lo usó. Es el único que se puede proponer para borrar.
--   conservar: tuvo registro   hoy ningún registro lo usa, pero la auditoría dice que sí lo tuvo (por ejemplo, un avance
--                           eliminado con su plan, que se puede restaurar desde la papelera). No se borra.
--   conservar: lo descargaron  nunca tuvo registro, pero alguien lo abrió (script 53). Se revisa antes de decidir.
--   reciente: esperar       lleva menos de un día: puede estar terminando de registrarse.
-- Borrar un archivo es borrar un dato: requiere la aprobación expresa de Erika, archivo por archivo, y se hace en el panel de
-- Supabase (Storage), nunca por SQL: Storage lo bloquea, y por SQL quedaría el archivo sin su ficha.
-- =====================================================================
with usados as (
  select soporte_path as ruta from public.requerimientos where soporte_path is not null
  union select soporte_path from public.pm_avances where soporte_path is not null
  union select path from public.archivo_documentos            -- incluye la papelera y los planes firmados (script 51)
), usados_antes as (
  select a.payload ->> 'soporte_path' as ruta from public.audit_log a where a.payload ? 'soporte_path'
  union select a.payload ->> 'path' from public.audit_log a where a.tabla = 'archivo_documentos'
  union select a.cambios #>> '{soporte_path,de}' from public.audit_log a where a.cambios ? 'soporte_path'
)
select o.bucket_id as deposito, o.name as ruta, o.created_at at time zone 'America/Bogota' as subido, p.email as subido_por,
       pg_size_pretty((o.metadata ->> 'size')::bigint) as tamano,
       case when exists (select 1 from usados_antes u where u.ruta = o.name) then 'conservar: tuvo registro'
            when o.created_at > now() - interval '1 day' then 'reciente: esperar'
            when exists (select 1 from public.descargas d where d.deposito = o.bucket_id and d.ruta = o.name)
              then 'conservar: lo descargaron'
            else 'suelto' end as que_es
  from storage.objects o
  left join public.profiles p on p.id = o.owner
 where o.bucket_id in ('soportes', 'archivo')
   and not exists (select 1 from usados u where u.ruta = o.name)
 order by o.bucket_id, o.created_at;
