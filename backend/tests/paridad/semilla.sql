-- B-51: datos FICTICIOS que completan el volumen de B-44 y las cuentas de preparar_bd con lo que más diferencias de
-- formato puede dar entre PostgREST y el backend: nulos, decimales, horas con y sin fracción, texto con tildes,
-- comillas y saltos de línea, listas vacías y json. Corre una vez en el molde; las dos bases quedan idénticas.
begin;
select set_config('pm.interno', '1', true);

insert into public.historico_requerimientos (vigencia, radicacion_ente, ente, orfeo_entrada, fecha_recibo, organismo,
  tipo_organismo, asunto, termino_dias_habiles, fecha_maxima, orfeo_respuesta, fecha_respuesta, respondio, tardia,
  oportunidad, retraso_dias_habiles, dias_habiles_responder)
select 2026, 'PAR-' || n, 'Ente ficticio «Ñandú»',
       case when n % 4 = 0 then null else '2026411000' || lpad(n::text, 6, '0') end,
       date '2026-03-01' + n, d.nombre, (array['Secretaría', 'Departamento', null, ''])[1 + n % 4],
       (array['PRUEBA · asunto con "comillas" y tilde: gestión', null, E'PRUEBA · dos\nlíneas', ''])[1 + n % 4],
       (array[15, null, 10, 0])[1 + n % 4], case when n % 3 = 0 then null else date '2026-03-20' + n end,
       case when n % 2 = 0 then '20264120' || lpad(n::text, 6, '0') end,
       case when n % 2 = 0 then date '2026-03-10' + n end,
       (array['Sí', 'No', 'No aplica', null])[1 + n % 4], (array['No', 'Sí', null, 'No aplica'])[1 + n % 4],
       (array['A tiempo', 'Tardía', 'Sin respuesta (vencida)', 'Pendiente en término',
              'Respondida (sin fecha para medir)', 'No requiere respuesta'])[1 + n % 6],
       case when n % 5 = 0 then n end, case when n % 2 = 0 then 7 end
  from generate_series(1, 24) n
  join lateral (select nombre from public.dependencias order by id offset (n % 2) limit 1) d on true;

insert into public.directorio (organismo, cargo, nombre, telefono, correo)
select nombre, 'Enlace', 'María Ñungo O''Higgins', '57300111223' || orden, 'maria.ficticia' || orden || '@cali.gov.co'
  from (select nombre, row_number() over (order by id) as orden from public.dependencias order by id limit 2) d
on conflict (organismo, cargo) do nothing;

insert into public.notificaciones (organismo, destinatario, telefono, plantilla, n_items, mensaje, enviado_por, created_at)
select nombre, 'Persona inventada', '573004445566', 'vencidos', 3, E'PRUEBA · mensaje\ncon salto de línea',
       '00000000-0000-4000-8000-0000000000a1', h::timestamptz + make_interval(secs => orden)
  from (select nombre, row_number() over (order by id) as orden from public.dependencias order by id limit 2) d
 cross join (values ('2026-11-01 10:00:00+00'), ('2026-11-01 10:10:00.5+00'), ('2026-11-01 23:49:59.123456-05')) t(h);

insert into public.informes (generado_por, alcance, vigencias, corte, n_registros, huella, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'Todas las dependencias', '2025, 2026', '2026-10-31', 10, 'HUELLA-1',
   '2026-11-02 08:00:00+00'),
  ('00000000-0000-4000-8000-0000000000a4', 'Dependencia ficticia', '2026', null, 0, 'HUELLA-2',
   '2026-11-02 08:00:00.25+00');

insert into public.accesos (user_id, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', '2026-11-03 08:00:00+00'),
  ('00000000-0000-4000-8000-0000000000a1', '2026-11-04 08:00:00.1+00'),
  ('00000000-0000-4000-8000-0000000000a4', '2026-11-04 09:30:00.654321+00');

insert into public.tema_manual (row_key, tema, usuario, updated_at) values
  ('2026|2026411000000001|PAR-1|Organismo ficticio', 'fiscal', 'ci.ficticio@ficticio.test', '2026-11-05 08:00:00+00'),
  ('2026||PAR-4|Organismo «ficticio»', 'sin', 'sistema', '2026-11-05 08:00:00.75+00')
on conflict (row_key) do nothing;

insert into public.cruce_revision (clave, estado, nota, usuario, updated_at) values
  ('PAR|1', 'confirmado', '', 'ci.ficticio@ficticio.test', '2026-11-05 09:00:00+00'),
  ('PAR|2', 'descartado', 'nota con "comillas"', 'sistema', '2026-11-05 09:00:00.5+00')
on conflict (clave) do nothing;

insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario, revisado, created_at) values
  ('app', 'error', 'PRUEBA · error ficticio', '{"z": 1, "a": {"b": [1, 2.50, null]}}', 'enla.ficticio@ficticio.test',
   false, '2026-11-06 08:00:00+00'),
  ('respaldo', 'aviso', 'PRUEBA · aviso ficticio', '{}', null, false, '2026-11-06 08:00:00.5+00'),
  ('respaldo', 'info', 'PRUEBA · informativo', '{}', null, false, '2026-11-06 09:00:00+00'),
  ('app', 'error', 'PRUEBA · ya revisado', '{}', null, true, '2026-11-06 10:00:00+00');

insert into public.historico_cargas (usuario, archivos, vigencias, registros, corte, resultado, created_at) values
  ('admin.ficticio@ficticio.test', '{"uno.xlsx","dos ñ.xlsx"}', '{2025,2026}', 100, '2026-10-31',
   '{"registros": 100, "abiertos_nuevos": 0}', '2026-11-07 08:00:00+00'),
  ('', '{}', '{2026}', 1, null, '{}', '2026-11-07 08:00:00.125+00');

-- Un plan en ejecución con todo lo que una fila puede traer y otro en formulación (el flujo de las dos firmas).
-- Hallazgos 1 y 3: dependencia A; 2 y 4: dependencia B.
insert into public.pm_planes (id, formato, contraloria, ejercicio, fecha_suscripcion, estado, fecha_informe, created_at,
                              updated_at) values
  ('00000000-0000-4000-8000-0000000001b1', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · paridad en ejecución',
   '2026-01-15', 'en_ejecucion', '2025-12-01', '2026-01-10 10:00:00.5+00', '2026-01-11 10:00:00+00'),
  ('00000000-0000-4000-8000-0000000001b2', 'PM_01_CGSC', 'Contraloría ficticia', 'PRUEBA · paridad en formulación',
   '2026-01-16', 'formulacion', null, '2026-01-10 11:00:00+00', '2026-01-11 11:00:00+00');

insert into public.pm_hallazgos (id, plan_id, numero, descripcion, connotaciones, cuantia, dependencia_id,
                                 formulacion_estado, orden, created_at)
select ('00000000-0000-4000-8000-0000000001c' || n)::uuid,
       case when n <= 2 then '00000000-0000-4000-8000-0000000001b1'::uuid
            else '00000000-0000-4000-8000-0000000001b2'::uuid end,
       n::text, 'PRUEBA · hallazgo de paridad ' || n,
       case n when 1 then array['administrativa', 'fiscal'] when 2 then '{}'::text[] else array['administrativa'] end,
       case n when 1 then 1234567.50 when 2 then 100 end,
       (select id from public.dependencias order by id offset ((n + 1) % 2) limit 1),
       case when n <= 2 then 'validado' else 'borrador' end, n, timestamptz '2026-01-12 10:00:00+00' + n * interval '1 h'
  from generate_series(1, 4) n;

insert into public.pm_acciones (id, plan_id, hallazgo_id, dependencia_id, accion, cantidad, fecha_inicio, fecha_fin,
                                orden, created_at)
select ('00000000-0000-4000-8000-0000000001d' || n)::uuid, h.plan_id, h.id, h.dependencia_id,
       'PRUEBA · acción de paridad ' || n, (array[100, 2.5, 3, 1])[n], '2026-02-01', '2026-12-31', n,
       timestamptz '2026-01-13 10:00:00+00' + n * interval '1 h'
  from generate_series(1, 4) n
  join public.pm_hallazgos h on h.id = ('00000000-0000-4000-8000-0000000001c' || n)::uuid;

insert into public.pm_avances (id, accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                               radicado_orfeo, estado, created_at)
select '00000000-0000-4000-8000-0000000001e1', a.id, a.plan_id, a.dependencia_id, '2026-06-30', 12.25,
       'PRUEBA · avance de paridad', '20264110000001', 'validado', '2026-07-01 08:00:00.5+00'
  from public.pm_acciones a where a.id = '00000000-0000-4000-8000-0000000001d1';

insert into public.pm_traslados (id, plan_id, hallazgo_id, tipo, destino, fecha, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000001f1', '00000000-0000-4000-8000-0000000001b1',
   '00000000-0000-4000-8000-0000000001c1', 'fiscal', 'Destino ficticio', null, '2026-02-01 08:00:00+00',
   '2026-02-01 08:00:00+00');
-- Copias de seguridad ficticias: solo la ficha en el depósito (la lista y el enlace firmado no leen el contenido)
insert into storage.objects (bucket_id, name, metadata, created_at, updated_at)
select 'respaldos', nombre, jsonb_build_object('size', tamano, 'mimetype', 'application/gzip'),
       '2026-12-01 04:00:00+00', '2026-12-01 04:00:00+00'
  from (values ('respaldo_2026-11-29_2300.json.gz', 423936), ('respaldo_2026-11-30_2300.json.gz', 500),
               ('nota.txt', 10)) c(nombre, tamano);
commit;
