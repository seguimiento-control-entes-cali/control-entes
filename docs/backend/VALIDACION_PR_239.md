# Validación del PR #239 · volumen ficticio de producción en control-entes-prueba (B-44 parte 3, §12.1)

Validador: agente distinto del implementador (19-dic-2026). Rama `perf/volumen-produccion-en-prueba`, commits del
implementador de09fe5, dad45d5 y 03127fd. Nada se ejecutó en Supabase (ni prueba ni producción), ni en Render.

**Veredicto: VALIDADO CON CORRECCIONES.** Las guardas contra producción funcionan; se corrigieron un error de datos
(fechas de respuesta en el futuro), un caso en que la limpieza podía modificar filas sin marca y tres huecos de la
prueba (mutaciones que pasaban inadvertidas).

## 1. Qué se revisó

- `backend/tests/carga/sql/volumen_produccion_prueba.sql` y `limpiar_volumen_produccion_prueba.sql` (completos).
- `tests/volumen-produccion-prueba.test.mjs`, `backend/tests/unit/test_carga_b44.py` (prueba nueva) y
  `docs/backend/PRUEBA_CARGA_B44.md` §12.1.
- Llaves foráneas reales hacia las tablas que se cargan o se borran (`supabase/*.sql`):
  - `alertas_log.requerimiento_id` sin cascada (01_schema.sql:142): la limpieza la borra antes; bien.
  - En cascada desde un plan marcado (13_planes_mejoramiento.sql:46, :63-64, :87-88; 18_planes_pdf_y_traslados.sql:16-17;
    20_norma_cgsc_y_memoria.sql:78-79, :228; 24_avisos_planes.sql:24): solo filas que cuelgan de lo marcado; bien.
  - **«on delete set null» que tocarían filas SIN marca**: `pm_planes.requerimiento_id` (19_planes_calificacion_cgsc.sql:15),
    `pm_planes.plan_origen_id` (20:28), `archivo_documentos.plan_id` y `requerimiento_id` (20:174-175). Ver H-2.
- Disparadores: la prueba PGlite instala el 00 (todos los scripts de `supabase/` salvo 11, 15, 21, 25, 38, 42 y 57,
  `scripts/generar-instalador.mjs:32`) más el 42: incluye las guardas de 40, 43, 50, 51, 55, el cifrado del 42 y la
  auditoría. El 57 solo completa datos (por eso está excluido) y el 38 programa tareas: no agregan disparadores que
  afecten la carga. `pm_borrado_guard` (13:148-160) solo respeta `pm.interno` para borrar planes con avances; la limpieza
  borra antes los avances, así que `pm.interno` no es necesario ahí (mutación V7, equivalente).
- Palabras que el conector rechaza: ninguno de los dos SQL contiene `drop` ni `truncate` (comprobado por
  `test_carga_b44.py` y por la prueba PGlite, «sin palabras que el conector de Supabase rechaza»).
- LIKE: el patrón `'[CARGA B-44 ficticio]%'` no tiene `_` ni `%` internos; en PostgreSQL los corchetes no son especiales
  en LIKE. Requerimientos y directorio llevan además una segunda marca (radicado `AAAAZZnnnnnnnn`, cargo «· carga B-44»).
  Las cuentas `e2e.*` y `carga.render.*` viven en `profiles`/`auth.users`, que ninguno de los dos scripts toca.

## 2. Hallazgos y correcciones

**H-1 (medio, corregido) · fechas de respuesta del histórico en el futuro.** El histórico repartía la fecha de recibo
hasta el 15-dic-2026 y ponía la respuesta en recibo + 10 o + 30 días (`volumen_produccion_prueba.sql:123`, :131-132 del
commit 03127fd). Medido en PGlite con hoy = 19-dic-2026: 25 filas con `fecha_respuesta` posterior a hoy (máxima
2027-01-13), 67 con `fecha_maxima` posterior. Corrección: la ventana de recibo termina el 15-nov-2026; la respuesta más
tardía cae el 15-dic-2026. Prueba nueva 2c (hoy) y 6f ampliada (5 años, también la respuesta); con los SQL del
implementador la prueba falla: `2c. histórico cargado sin fechas en el futuro (recibo 2026-12-15, respuesta 2027-01-13,
máxima 2027-01-05)`. Encabezado del script y §12.1 actualizados.

**H-2 (medio, corregido) · la limpieza podía modificar filas SIN marca.** Por las llaves «on delete set null» de §1, si
un plan o un documento sin marca quedara ligado a un requerimiento o plan marcado (p. ej. un ensayo manual o del robot
durante la prueba de carga), borrar lo marcado le dejaría ese dato en nulo sin aviso. Corrección: guarda 4 en la
limpieza (se detiene con «Hay planes o documentos SIN marca ligados a filas marcadas…», sin cambiar nada). Pruebas
nuevas 2e (plan ligado a un requerimiento marcado), 2f (plan cuyo plan de origen está marcado) y 2g (documento de un plan
marcado).

**H-3 (prueba, corregido) · tres mutaciones peligrosas pasaban.** La base de la prueba no tenía hallazgos, acciones,
avances ni alertas propios: borrar TODOS los avances (V5), todos los hallazgos (V6) o quitar el borrado de alertas (V4)
no se detectaba. Ahora `nuevaBase` crea un hallazgo, una acción y un avance propios (sin marca) y una alerta de un
requerimiento propio, y antes de la limpieza se agrega una alerta de un requerimiento marcado.

**Observaciones (sin corregir, no afectan la seguridad ni la carga de lectura):**

- O-1 · Coherencia del histórico: con la ventana nueva, las filas «Pendiente en término» tienen `fecha_maxima` ya
  vencida (era así también antes para la mayoría: 597 de 609 en PGlite). La oportunidad es un texto cargado, no se
  recalcula en la base; para una prueba de lectura no importa.
- O-2 · Requerimientos: la vigencia (2025 o 2026 según par/impar) no siempre coincide con el año de radicación (102 de
  204). Sin restricción que lo exija; solo realismo.
- O-3 · `orfeo_salida` es único (01_schema.sql:109): si la prueba tuviera un requerimiento con `9999nnnnnnnnnn`, la carga
  fallaría entera (se deshace sola; seguro).
- O-4 · `set_config('ce_carga.anios', '5', false)` queda en la SESIÓN: si el conector reutiliza la conexión, una carga
  posterior «de hoy» podría salir con 5 años. La verificación muestra `anios`: revisarlo en cada ejecución, o poner
  `'0'` explícitamente.
- O-5 · La guarda de tamaño (100 requerimientos / 500 del histórico sin marca) depende de lo que tenga hoy la prueba
  (robot E2E, cargas de Excel de vigencia 2019): por verificar en la lectura previa.

## 3. Mutaciones del validador (distintas de las del implementador)

Cada una se aplicó al archivo, se corrió `node tests/volumen-produccion-prueba.test.mjs` con PGlite 0.5.15 y se restauró
el archivo (comprobado con `cmp`: idénticos a la versión corregida).

| # | Mutación | Resultado |
|---|---|---|
| V1 | limpieza: `delete from historico_requerimientos where true` | DETECTADA (3c) |
| V2 | limpieza: directorio `where nombre like '%'` | DETECTADA (3c) |
| V3 | limpieza: cambiar el id de producción de la guarda por otro | DETECTADA (4, limpieza con bóveda de producción) |
| V4 | limpieza: quitar el borrado de `alertas_log` | DETECTADA (3a, llave alertas_log_requerimiento_id_fkey) — antes NO |
| V4b | limpieza: alertas sin la condición de requerimiento marcado | DETECTADA (3c) |
| V5 | limpieza: `delete from pm_avances` (todos) | DETECTADA (3c) — antes NO |
| V6 | limpieza: `delete from pm_hallazgos` (todos) | DETECTADA (3a) — antes NO |
| V6b | limpieza: `delete from pm_acciones` (todas) | DETECTADA (3a) |
| V7 | limpieza: sin `pm.interno` | NO DETECTADA: equivalente (13:148-160, ver §1) |
| V8 | carga: guarda del histórico sin `coalesce` (no cuenta asunto nulo) | DETECTADA (5d) |
| V9 | limpieza: `delete from pm_planes where ejercicio like '%'` | DETECTADA (3a) |
| V10 | limpieza: quitar la guarda 4 (H-2) | DETECTADA (2e) |
| V11 | carga: volver a la ventana hasta el 15-dic (H-1) | DETECTADA (2c) |
| V12 | limpieza: requerimientos `where asunto like '%'` | DETECTADA (3a) |
| V13 | carga: quitar la comprobación de que la bóveda nombra la prueba | DETECTADA (4, bóveda «otro») |
| ORIG | SQL del implementador (03127fd) con la prueba nueva | FALLA (2c), como debe |

Mutaciones del implementador (`CE_MUTAR`) repetidas con la versión corregida: `sin_guarda`, `sin_guarda_limpieza`,
`sin_tamano`, `sin_produccion`, `sin_crecimiento` y `sin_rango_anios`: las 6 DETECTADAS.

## 4. Salidas reales

- `node tests/volumen-produccion-prueba.test.mjs` (CE_PGLITE con pglite 0.5.15, la de `pruebas.yml:20`):
  antes de corregir `OK: … 75 verificaciones.`; después `OK: … 83 verificaciones.`
- `npm run formato:revisar`: «All matched files use Prettier code style!»; `npm run lint`: salida 0.
- backend: `uv run ruff check` «All checks passed!»; `uv run ruff format --check` «296 files already formatted»;
  `uv run pytest tests/unit/test_carga_b44.py -q` «33 passed».
- `npm test` completo con PGlite (sobre 042b4c6): «Todas las pruebas pasaron en UTC y America/Bogota.», salida 0, 0
  pruebas omitidas; la prueba nueva da 83 verificaciones en cada zona.
- GitHub sobre 042b4c6: todas las comprobaciones en verde (publicar: omitida, como en todo PR).

## 5. Lectura previa recomendada en control-entes-prueba (solo lectura, antes de la carga)

```sql
-- (1) proyecto: debe salir es_prueba = true y es_produccion = false (no imprime la dirección)
select position('znyodmfsuqegjhaknggt' in decrypted_secret) > 0 as es_prueba,
       position('xnerfqmjgunqddpwpoep' in decrypted_secret) > 0 as es_produccion
  from vault.decrypted_secrets where name = 'ce_proyecto_url';
-- (2) tamaños: sin marca ≤ 100 y ≤ 500; con marca = 0; dependencias activas y entes > 0
select (select count(*) from public.requerimientos) as req_total,
       (select count(*) from public.requerimientos where asunto not like '[CARGA B-44 ficticio]%') as req_sin_marca,
       (select count(*) from public.historico_requerimientos) as hist_total,
       (select count(*) from public.historico_requerimientos where coalesce(asunto, '') not like '[CARGA B-44 ficticio]%') as hist_sin_marca,
       (select count(*) from public.requerimientos where asunto like '[CARGA B-44 ficticio]%')
     + (select count(*) from public.historico_requerimientos where asunto like '[CARGA B-44 ficticio]%')
     + (select count(*) from public.directorio where nombre like '[CARGA B-44 ficticio]%')
     + (select count(*) from public.pm_planes where ejercicio like '[CARGA B-44 ficticio]%') as con_marca,
       (select count(*) from public.directorio) as directorio,
       (select count(*) from public.pm_planes) as planes,
       (select count(*) from public.pm_hallazgos) as hallazgos,
       (select count(*) from public.pm_acciones) as acciones,
       (select count(*) from public.pm_avances) as avances,
       (select count(*) from public.alertas_log) as alertas,
       (select count(*) from public.archivo_documentos) as documentos,
       (select count(*) from public.dependencias where activo) as dependencias_activas,
       (select count(*) from public.entes) as entes,
       (select count(*) from public.requerimientos where orfeo_salida like '9999%') as orfeo_9999;
-- (3) cadena de auditoría (la misma de supabase/consultas/lectura_previa_57.sql (3)): eslabones_rotos = 0
select count(*) as filas, count(*) filter (where not bien) as eslabones_rotos, max(id) as ultima_fila
  from (select l.id, l.prev_hash = coalesce(lag(l.hash) over (order by l.id), repeat('0', 64))
                     and l.hash = public.audit_hash(l.prev_hash, l.tabla, l.accion, l.registro_id, l.usuario, l.created_at, l.payload, l.cambios) as bien
          from public.audit_log l) c;
-- (4) valor de sesión: debe salir vacío (o el que se quiera usar)
select current_setting('ce_carga.anios', true) as anios_en_sesion;
```

Después de la carga: `volumen_ok = true`, totales = lectura previa + 204 / 3.651 / 31 / 3 y la consulta (3) con 0
eslabones rotos y `filas` = antes + 257. Después de la limpieza: `limpio_ok = true`, totales iguales a la lectura previa
(salvo `audit_log`, + 226) y 0 eslabones rotos.

## 6. Por verificar en la base real (no se puede en PGlite)

- Que `postgres` lea `vault.decrypted_secrets` desde el conector o el SQL Editor (CLAUDE.md lo registra el 16-dic para
  ambas bases, sin probar con este script).
- Que el conector acepte el script entero con `begin`/`commit` y `analyze`, y que `set_config` y el script vayan en la
  misma sesión.
- Tiempo de la carga a 5 años en el plan gratuito (en PGlite la batería completa tarda ~1,5 min).
- Que el robot E2E o una persona no haya ligado planes o documentos a filas marcadas (si pasa, la guarda 4 lo dirá).
