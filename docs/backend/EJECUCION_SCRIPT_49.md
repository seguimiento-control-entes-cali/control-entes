# Ejecución del script 49 (políticas RLS rápidas) en Supabase

Fecha: 8-dic-2026 (hora de Colombia). Ejecutor: agente de Claude con el conector de Supabase (`execute_sql`).
Script: `supabase/49_politicas_rls_rapidas.sql` de `origin/main` ccf4d49 (PR #149, validado en
`docs/backend/VALIDACION_SCRIPT_49.md`). Autorización: permanente de Erika para scripts validados (CLAUDE.md, regla de
Supabase del 4-dic-2026): primero `control-entes-prueba`, luego producción con lectura previa.
Guía seguida: `docs/backend/SCRIPT_49.md` §4 y §5.
Revisión del 16-dic-2026 (otro agente, solo lectura del repositorio): las líneas, los conteos esperados (71 políticas, 12 de
`storage.objects`, 74 y 72 filas de verificación) y las guías citadas coinciden con `main`. Los resultados de Supabase
son los que anotó el ejecutor; no se volvieron a consultar.

Resultado: **ejecutado sin errores en prueba y en producción; todas las verificaciones en true; conteos iguales antes y
después.** Una diferencia con lo esperado en la lectura previa (consulta 6, `storage.objects`), explicada abajo.

## Cómo se envió el script

- `grep -ci drop` sobre el 49, la lectura previa y la reversa: 0 en los tres (el conector no necesitó ajuste).
- El 49 se envió en UNA llamada con la transacción completa (`begin` … `commit`, líneas 50-428), **sin los comentarios**
  (las líneas `--`); el código es el del archivo. La verificación final (líneas 434-539) se envió aparte, con la misma
  CTE y solo el `select` final resumido (cuenta de filas, cuántas true, cuáles false, cuáles omitidas), porque el
  conector devuelve un solo resultado. Las huellas md5 de la verificación prueban que el texto aplicado es el del 49.
- El aviso `raise notice` («N políticas cambiadas…») no lo devuelve el conector. Se reemplazó por evidencia equivalente:
  el estado de las políticas antes/después (consulta 3) y, para la idempotencia, la huella de `xmin` de `pg_policy`.

## A. `control-entes-prueba` (znyodmfsuqegjhaknggt)

### A.1 Lectura previa (`supabase/consultas/lectura_previa_49.sql`)

| # | Resultado real | Esperado (§4) |
|---|---|---|
| 1 | PostgreSQL 17.11 (aarch64) | 17.x — ok |
| 2 | `auth.uid`, `current_dep`, `current_dep_name`, `current_rol`: sin argumentos, volatilidad `s`; security definer false/true/true/true | `s` en las 4 — ok |
| 3 | una fila: `antes del 49` = 71 (la prueba SÍ tiene `pm_avisos`) | 71 — ok |
| 4 | 0 filas (se deduce de la 3: ninguna política fuera de «antes»/«con el 49») | 0 — ok |
| 5 | 0 filas (ninguna política propia del panel) | 0 — ok |
| 6 | 28 tablas; `puede_cambiar` = true en 27 y **false en `storage.objects`** (dueño `supabase_storage_admin`) | true en todas — **DIFERENCIA** (ver abajo) |
| 7 | histórico 0, directorio 0, requerimientos 1 (+ auditoría 66, planes 1) | informativo |

**Diferencia de la consulta 6.** `postgres` no es miembro de `supabase_storage_admin`, así que `pg_has_role` da false.
Pero en Supabase la extensión `supautils` concede a `postgres` gestionar las políticas de `storage.objects`: el parámetro
`supautils.policy_grants` (leído con `pg_settings`) incluye `"postgres":[…, "storage.objects", …]`, en prueba y en
producción. Por eso el 46 pudo hacer `alter policy` sobre `storage.objects` y por eso el 49 también pudo (comprobado:
las 12 políticas de `storage.objects` quedaron con el patrón). La consulta 6 da un falso negativo para `storage.objects`;
**por corregir en la lectura previa y en §4 de SCRIPT_49.md** (que consulte también `supautils.policy_grants`). Como el
49 es todo o nada, si no hubiera tenido el permiso no habría cambiado nada.

### A.2 Ejecución del 49 y verificación

- 49: sin error (la llamada devolvió `[]`).
- Verificación: **74 filas, 74 true**, 0 false, 0 omitidas. Resúmenes: «las 71 políticas tienen el patrón» true;
  «ninguna política … llama las funciones fila por fila (salvo pm_acc_read)» true; «pm_acc_read sigue sin subconsultas»
  true.

### A.3 Lectura previa otra vez

- Consulta 3: una fila, `con el 49` = 71.

### A.4 Idempotencia

- Huella de `pg_policy` (`md5(string_agg(oid:xmin))`): antes de repetir `9aaba7f597ec0227f7c9116b57616655`, 75 políticas.
- 49 repetido: sin error.
- Huella después: **la misma** `9aaba7f597ec0227f7c9116b57616655`, 75 políticas: ninguna política se reescribió
  (0 cambiadas, 71 ya tenían el patrón).

### A.5 Ensayo de la reversa (solo en prueba)

- `supabase/consultas/deshacer_49.sql` (cabecera :6 pide aprobación expresa de Erika; se ejecutó como ensayo en
  prueba, por indicación del coordinador y dentro de la autorización permanente para scripts validados en
  `control-entes-prueba`; **no se ejecutó en producción**): sin error.
- Verificación de la reversa: **72 filas** (1 resumen + 71), todas true («71 de 71 true»).
- Consulta 3: `antes del 49` = 71.
- 49 reaplicado: sin error; verificación **74 filas, 74 true**, 0 omitidas. La prueba queda con el 49 puesto.

### A.6 Conteos

Antes: histórico 0, directorio 0, requerimientos 1, auditoría 66, planes 1.
Después (tras 49, repetición, reversa y reaplicación): **iguales** (0 / 0 / 1 / 66 / 1).

### A.7 Medición

No se midió en prueba: el histórico tiene 0 filas, una medición ahí no dice nada. Se midió en producción (B.4).

## B. Producción `control-entes` (xnerfqmjgunqddpwpoep)

Ejecutado el 8-dic-2026 entre las 6:17 p. m. y las 6:23 p. m. (hora de Colombia, leída con `now()` en la base).

### B.1 Lectura previa

| # | Resultado real | Esperado |
|---|---|---|
| 1 | PostgreSQL 17.11 (x86_64) | 17.x — ok |
| 2 | 4 funciones, sin argumentos, volatilidad `s` (auth.uid no security definer; las 3 `current_*` sí) | ok |
| 3 | `antes del 49` = 70; `tabla ausente` = 1 (`pm_avisos_leer`) | ok |
| 4 | 0 filas (se deduce de la 3) | ok |
| 5 | 0 filas | ok |
| 6 | 27 tablas; false solo en `storage.objects` (misma diferencia que en prueba); `supautils.policy_grants` incluye `storage.objects` para `postgres`: true | ver A.1 |
| 7 | histórico 3651, directorio 31, requerimientos 204, auditoría 513, planes 3, 74 políticas en `pg_policy` | informativo |

### B.2 Ejecución y verificación

- 49: sin error.
- Verificación: **74 filas, 74 true**; omitida: `public.pm_avisos · pm_avisos_leer (tabla ausente: omitida)`, que cuenta
  como true. Los 3 resúmenes true.

### B.3 Lectura previa otra vez y conteos

- Consulta 3: `con el 49` = 70, `tabla ausente` = 1.
- Conteos: histórico 3651, directorio 31, requerimientos 204, auditoría 513, planes 3, 74 políticas: **iguales**.
- La reversa NO se ejecutó en producción.

### B.4 Efecto medido (solo lectura)

Consulta: `explain (analyze, costs off, summary on) select count(*) from public.historico_requerimientos;` simulando la
sesión del único secretario activo: en la misma llamada (una transacción implícita) `set_config('request.jwt.claims',
'{"sub": <id del secretario>, "role": "authenticated"}', true)` y `set_config('role', 'authenticated', true)`; los valores
son locales a esa transacción (comprobado después: `current_user` = postgres y sin claims). No escribe datos; el id no
se mostró.

| | Antes del 49 | Con el 49 |
|---|---|---|
| Tiempo de ejecución | **438,1 ms** | **7,0 ms** |
| Filas visibles para el secretario | 61 (3590 filtradas) | 61 (3590 filtradas) |
| Plan | `Filter: current_rol() … current_dep_name()` (por fila) | `InitPlan 1-3` (una vez) |

Con los datos de hoy (3651 filas) la lectura del histórico de un secretario es unas 60 veces más rápida y ve las mismas
filas. La prueba de carga B-44 se repitió con el 49: con 10 veces el volumen y 240 usuarios cumple (p95 de 0,546 s, 0
respuestas 5xx); con 100 veces todavía no (`docs/backend/PRUEBA_CARGA_B44.md` §8.2b, que advierte que en esas corridas
cambiaron además las copias, el pool y RS-1). **Por verificar:** la escritura real de la dependencia en la app
(SCRIPT_49.md §7.2).

## Diferencias encontradas

1. Consulta 6 de la lectura previa: `puede_cambiar` false en `storage.objects` en ambos proyectos (esperado true). Causa:
   el permiso viene de `supautils.policy_grants`, no de la pertenencia al rol dueño. No impidió la ejecución. Propuesta:
   ajustar la consulta 6 y SCRIPT_49.md §4 (tarea aparte, con su validación).
2. El `raise notice` del 49 no llega por el conector; se usó la evidencia equivalente descrita arriba.

## Pendiente

- Corregir la consulta 6 de `lectura_previa_49.sql` y la fila 6 de SCRIPT_49.md §4 (diferencia 1).
- Actualizar la huella del esquema de producción y «Qué falta» de `VALIDACION_SCRIPT_49.md` (SCRIPT_49.md §7.8).
- Comprobar en la app una escritura real de la dependencia: reportar un avance y formular (SCRIPT_49.md §7.2).
