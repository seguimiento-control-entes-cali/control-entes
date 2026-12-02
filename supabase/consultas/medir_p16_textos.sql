-- =====================================================================
-- Medir P16 · ¿Hay datos de particulares, sensibles o de menores en los textos libres? (hoja de ruta, Fase 1, tarea C8)
-- SOLO LECTURA: es un único «select»; no cambia nada. Se puede ejecutar en producción (SQL Editor de Supabase)
-- las veces que haga falta. Requiere los scripts 01 a 31 (usa columnas de los scripts 28 y 31). Ver docs/PROPUESTA_MINIMIZACION_DATOS.md (P12 y P16).
--
-- DEVUELVE SOLO CONTEOS. Nunca devuelve el texto de ninguna fila, ni parte de él, ni el nombre de un archivo:
-- cada fila del resultado es «cuántas filas de tal columna coinciden con tal patrón». Por eso se puede pegar el
-- resultado en el repositorio y en un documento sin exponer datos de nadie.
--
-- Qué mide: recorre las columnas de texto libre de la aplicación (asuntos, observaciones, descripciones, el texto
-- completo de los mensajes de WhatsApp y correo, observaciones de planes, de archivos, etc.) y cuenta cuántas filas
-- contienen alguna de estas señales:
--   · documento_con_etiqueta   → «C.C.», «cédula», «documento (de identidad)» o «T.I.» seguido de un número
--   · numero_con_puntos        → un número con puntos de miles (1.234.567). OJO: también coincide con valores en
--                                pesos; sirve para saber dónde mirar, no es una prueba de que sea una cédula
--   · celular                  → un celular colombiano (3xx xxx xxxx, con o sin 57)
--   · correo_no_cali           → un correo que no es @cali.gov.co (puede ser de un ente de control o de un particular)
--   · menor_de_edad            → «menor (de edad)», «niño/niña», «adolescente», «infante», «tarjeta de identidad», ICBF,
--                                comisaría de familia
--   · salud                    → diagnóstico, enfermedad, incapacidad, discapacidad, historia clínica, VIH, cáncer,
--                                salud mental, embarazo, medicamentos, cirugía, EPS
--   · otros_sensibles          → afiliación sindical, orientación sexual o política, etnia, indígena, afrodescendiente,
--                                religión, datos biométricos, víctima, violencia o abuso sexual
--   · nombre_con_tratamiento   → «señor/señora/doctor/doctora» seguido de dos palabras con mayúscula inicial
--                                (posible nombre de persona)
-- Es una señal, no un veredicto: una coincidencia puede ser un falso positivo (por ejemplo «salud mental» en el
-- nombre de un programa) y un texto sin coincidencias puede traer datos con otra redacción. Sirve para decidir dónde
-- hay que revisar a mano y con qué prioridad.
--
-- Cómo leer el resultado (una sola tabla, ordenada por parte):
--   parte 1 = filas revisadas (con texto) por tabla y columna;
--   parte 2 = por patrón: cuántas filas coinciden en total, sumando todas las columnas;
--   parte 3 = detalle: tabla, columna y patrón con al menos una fila coincidente;
--   parte 4 = archivos (solo cantidades): documentos del archivo por tipo, depósitos de Storage y soportes de avances.
--             El contenido de los PDF no se puede leer desde la base: ver docs/PROPUESTA_MINIMIZACION_DATOS.md, parte B.
-- Pegar el resultado en docs/PROPUESTA_MINIMIZACION_DATOS.md (sección «Resultado de la medición»).
-- =====================================================================
with textos as (
  select 'requerimientos' as tabla, 'asunto' as columna, asunto as valor from public.requerimientos
  union all select 'historico_requerimientos', 'asunto', asunto from public.historico_requerimientos
  union all select 'historico_requerimientos', 'observaciones', observaciones from public.historico_requerimientos
  union all select 'notificaciones', 'mensaje', mensaje from public.notificaciones
  union all select 'pm_planes', 'observaciones', observaciones from public.pm_planes
  union all select 'pm_hallazgos', 'descripcion', descripcion from public.pm_hallazgos
  union all select 'pm_hallazgos', 'causa', causa from public.pm_hallazgos
  union all select 'pm_hallazgos', 'efecto', efecto from public.pm_hallazgos
  union all select 'pm_hallazgos', 'causa_raiz', causa_raiz from public.pm_hallazgos
  union all select 'pm_hallazgos', 'causa_detalle', causa_detalle::text from public.pm_hallazgos
  union all select 'pm_hallazgos', 'formulacion_obs', formulacion_obs from public.pm_hallazgos
  union all select 'pm_hallazgos', 'eval_cgsc_obs', eval_cgsc_obs from public.pm_hallazgos
  union all select 'pm_acciones', 'accion', accion from public.pm_acciones
  union all select 'pm_acciones', 'proposito', proposito from public.pm_acciones
  union all select 'pm_acciones', 'actividad', actividad from public.pm_acciones
  union all select 'pm_acciones', 'meta', meta from public.pm_acciones
  union all select 'pm_acciones', 'fuente_verificacion', fuente_verificacion from public.pm_acciones
  union all select 'pm_acciones', 'obs_ci', obs_ci from public.pm_acciones
  union all select 'pm_acciones', 'daci_observacion', daci_observacion from public.pm_acciones
  union all select 'pm_avances', 'descripcion', descripcion from public.pm_avances
  union all select 'pm_avances', 'observacion', observacion from public.pm_avances
  union all select 'pm_traslados', 'observaciones', observaciones from public.pm_traslados
  union all select 'pm_prorrogas', 'observaciones', observaciones from public.pm_prorrogas
  union all select 'pm_informes_avance', 'observaciones', observaciones from public.pm_informes_avance
  union all select 'archivo_documentos', 'observaciones', observaciones from public.archivo_documentos
  union all select 'archivo_documentos', 'nombre', nombre from public.archivo_documentos
),
-- Patrones: (nombre, expresión regular, ¿sin distinguir mayúsculas?)
patrones(patron, expresion, sin_mayusculas) as (
  values
    ('documento_con_etiqueta',
     '(\mc\.?\s?c\.?|\mc[eé]dula|\mdocumento( de identidad)?|\mt\.?\s?i\.?)\s*(n[oº°.]*\s*)?[:#]?\s*[0-9][0-9. ]{5,}', true),
    ('numero_con_puntos', '\m[0-9]{1,3}(\.[0-9]{3}){2,3}\M', true),
    ('celular', '\m(\+?57[ -]?)?3[0-9]{2}[ -]?[0-9]{3}[ -]?[0-9]{4}\M', true),
    ('correo_no_cali', '[a-z0-9._%+-]+@(?!cali\.gov\.co)[a-z0-9.-]+\.[a-z]{2,}', true),
    ('menor_de_edad',
     '\m(menor(es)?( de edad)?|ni[ñn][oa]s?|adolescentes?|infantes?|tarjeta de identidad|icbf|comisar[ií]a de familia)\M', true),
    ('salud',
     '(diagn[oó]stic|enfermedad|incapacidad|discapacidad|historia cl[ií]nica|\mvih\M|c[aá]ncer|salud mental|embarazo|medicament|cirug[ií]a|\meps\M)', true),
    ('otros_sensibles',
     '(afiliaci[oó]n sindical|orientaci[oó]n (sexual|pol[ií]tica)|\metnia\M|ind[ií]gena|afrodescendiente|religi[oó]n|biom[eé]tric|huella dactilar|v[ií]ctima|violencia sexual|abuso sexual)', true),
    ('nombre_con_tratamiento',
     '\m(se[ñn]or(a|es)?|doctor(a)?|dr\.?|dra\.?)\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+', false)
),
con_texto as (
  select tabla, columna, valor from textos where length(trim(coalesce(valor, ''))) > 0
),
coincidencias as (
  select t.tabla, t.columna, p.patron, count(*) as filas
    from con_texto t
    join patrones p on case when p.sin_mayusculas then t.valor ~* p.expresion else t.valor ~ p.expresion end
   group by t.tabla, t.columna, p.patron
)
select 1 as parte, tabla, columna, 'filas con texto'::text as patron, count(*) as filas
  from con_texto group by tabla, columna
union all
select 2, 'todas las tablas', 'todas las columnas', patron, sum(filas)::bigint
  from coincidencias group by patron
union all
select 3, tabla, columna, patron, filas from coincidencias
union all
select 4, 'archivo_documentos', 'tipo = ' || tipo, 'documentos (eliminados o no)', count(*)
  from public.archivo_documentos group by tipo
union all
select 4, 'storage.objects', 'depósito = ' || bucket_id, 'archivos', count(*)
  from storage.objects group by bucket_id
union all
select 4, 'pm_avances', 'soporte_path', 'avances con soporte', count(*)
  from public.pm_avances where soporte_path is not null
union all
select 4, 'requerimientos', 'soporte_path', 'requerimientos con soporte', count(*)
  from public.requerimientos where soporte_path is not null
order by 1, 2, 3, 4;
