-- Datos FICTICIOS del ensayo de recuperación (docs/backend/ENSAYO_RECUPERACION.md), del tamaño de la base real: 3.651 filas
-- del histórico, 204 requerimientos y hasta 31 contactos con celular. Van después de tests/sql/datos_ficticios_respaldo.sql
-- y de las cuentas e2e.*@ficticio.test. Solo lo ejecuta tests/recuperacion/ensayo.mjs, en una Supabase de este mismo equipo.
begin;
-- Con la identidad de Control Interno: la auditoría y las autorías guardan su uuid
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true) is not null
  from public.profiles where email = 'e2e.ci@ficticio.test';
-- Las filas ya cerradas se crean como lo hace cargar_historico(); por la aplicación un requerimiento nace abierto (script 39)
select set_config('req.interno', '1', true) is not null;

with d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, id from public.dependencias where activo),
e as (select row_number() over (order by id) - 1 as i, count(*) over () as ne, id from public.entes)
insert into public.requerimientos (radicado, vigencia, ente_id, dependencia_id, asunto, fecha_radicacion, fecha_limite,
                                   estado, orfeo_salida, fecha_cierre)
select '2026ZZ' || lpad(n::text, 8, '0'), 2026, e.id, d.id,
       format('ENSAYO ficticio %s · «comillas», ñ, $ce$ y ''apóstrofo''', n),
       date '2026-09-01' + n % 60, date '2026-09-22' + n % 60, case when n % 3 = 0 then 'abierto' else 'cerrado' end,
       case when n % 3 <> 0 then '9999' || lpad(n::text, 10, '0') end,
       case when n % 3 <> 0 then date '2026-09-12' + n % 60 end
from generate_series(1, 204) n join d on d.i = n % d.nd join e on e.i = n % e.ne;

with d as (select row_number() over (order by id) - 1 as i, count(*) over () as nd, id, nombre
             from public.dependencias where activo)
insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo,
       dependencia_id, asunto, termino_dias_habiles, fecha_maxima, fecha_respuesta, respondio, tardia, oportunidad, observaciones)
select 2023 + n % 3, 'ENSAYO-' || n, 'Ente ficticio', '8888' || lpad(n::text, 10, '0'), date '2023-01-01' + n % 1000,
       d.nombre, d.id, format('ENSAYO ficticio, histórico %s', n), 15, date '2023-01-22' + n % 1000,
       date '2023-01-11' + n % 1000, 'Sí', 'No', 'A tiempo', ''
from generate_series(1, 3651) n join d on d.i = n % d.nd;

with d as (select row_number() over (order by id) as n, nombre from public.dependencias where activo)
insert into public.directorio (organismo, cargo, nombre, telefono, correo)
select nombre, 'Cargo ficticio', 'Persona Ficticia ' || n, '300' || lpad(n::text, 7, '0'),
       format('ensayo.ficticio%s@cali.gov.co', n)
from d where n <= 31;
commit;
