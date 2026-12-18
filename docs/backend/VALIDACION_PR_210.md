# Validación del PR #210 · Script 57 (completar la dependencia de hallazgos validados)

Validador: agente distinto del implementador, 18-dic-2026. Rama `feat/script-57-dependencia-hallazgos`, revisada desde
f422bd9. No se ejecutó nada en Supabase (ni prueba ni producción).

**Veredicto: VALIDADO CON CORRECCIONES** (el script 57 no cambia: md5 `1f1dc03aef001d988d75a398539c060e`, el mismo del
implementador; las correcciones son de la prueba, la lectura previa y los documentos).

## 1. Revisión del script (`supabase/57_completar_dependencia_hallazgos.sql`)

- **Huellas de las guardas.** Recalculadas por el validador con node a partir del cuerpo `$$…$$` de cada script, con la misma
  normalización del 57 (quitar `\r` y espacios o tabuladores al final de línea; 57:60, 57:65):
  `40_suscribir_y_autovalidacion.sql` `pm_hallazgos_rol_guard` → `4b1713f5a01eecdc9570bd061eaca1ed` (= 57:60);
  `50_integridad_planes.sql` `pm_hallazgos_integridad_guard` → `d397f40f53ed4bfecef474a8442f9644` y
  `55_dependencia_validado_y_funciones.sql` → `56818cdc2b4c4bd7d88101ba29a95d3a` (= 57:66). La del 39 (`0a7824b0…`) no se
  acepta, como debe ser. Las mismas huellas exige el 55 (55:48-50) y el 50 para la del 40, y ambos se ejecutaron en
  producción: la normalización ya funcionó allí. Si producción difiriera, el 57 se detiene sin cambiar nada.
- **Pasan sin usuario.** 40:111, 40:136 y 40:148 (`auth.uid() is null` → `return new`) y 55:72-74. Auditoría: 41:116
  (`usuario = 'sistema'`) y 41:119 (candado 727001, el mismo que toma el 57 en 57:74; así ninguna escritura auditada se cuela
  entre la lectura y el cambio).
- **El UPDATE** (57:110-113) solo asigna `dependencia_id`, solo a ids de la lista y solo si sigue nula. La lista (57:85-92)
  exige `formulacion_estado = 'validado'`, `dependencia_id is null`, al menos una acción (join interno), todas con dependencia
  (`count(*) = count(a.dependencia_id)`) y una sola distinta. `updated_at` lo pone `pm_touch` (13:122-123).
- **No puede tocar más.** Lo comprueba dentro de la transacción: huella de todos los hallazgos sin `dependencia_id` ni
  `updated_at`, huella completa de los no listados, huella de todas las acciones, una fila de auditoría por hallazgo con
  exactamente `{dependencia_id, updated_at}` y `de = null`, y la cadena completa (57:120-152). La mutación M7 (cambiar
  además `orden`) la detiene el propio script: «Cambió algo más que la dependencia…».
- **Papelera:** `pm_acciones` y `pm_hallazgos` no tienen columna de borrado lógico (13:44-83 y los `alter table` de 18, 19,
  20, 28, 31, 40, buscados con grep). No aplica.
- **Planes cerrados:** el 57 completa también hallazgos de planes `cerrado` (la prueba lo hace a propósito con H7). Es
  coherente con la regla del 55 (que no mira el estado del plan) y solo pone un dato faltante. Se dejó explícito en
  SCRIPT_57.md §5 para revisarlo en la lectura previa de producción.
- **Dependencia inactiva:** `dependencias.activo` existe (01_schema.sql, tabla dependencias) y ni el 57 ni el 55 lo miran.
  Corrección: la consulta (2) de la lectura previa muestra ahora `dependencia_activa` para cada hallazgo que se completaría.
- **Sin `drop` ni `truncate`** en el script, la lectura previa ni la reversa (grep: 0; la prueba lo comprueba). Una sola
  transacción (57:36 y 57:162). Idempotente: la segunda vez no encuentra nada (prueba §3).
- **Concurrencia:** las sentencias del `do` toman foto nueva en READ COMMITTED; con el candado 727001 cualquier escritura
  auditada de otra sesión espera al `commit`. Si una sesión ajena tuviera ya el candado, el 57 espera; no hay riesgo de datos.
- Detalle menor (sin corrección): en 57:141 `l.registro_id::uuid` se evalúa en filas nuevas de auditoría, que por el
  candado solo pueden ser de `pm_hallazgos` (uuid). Si no lo fueran, el cast falla y la transacción se deshace: seguro.

## 2. Reversa (`supabase/consultas/deshacer_57.sql`)

Solo toma hallazgos de eventos `script-57` que hoy siguen validados y con exactamente la dependencia que puso el 57
(deshacer:34-39) y el UPDATE repite esa condición (deshacer:50-52). Respeta un cambio posterior (prueba: H1 cambiado a C no
se devuelve). Comprueba una fila de auditoría por cambio, cadena íntegra antes y tope de 10. No verifica las huellas de las
guardas: si una guarda nueva bloqueara el cambio sin usuario, el UPDATE fallaría y todo se deshace (seguro). Límite conocido:
si después Control Interno pusiera a mano la MISMA dependencia, la reversa no puede distinguirlo (lo vería como del 57); por
eso la reversa pide el «sí» de Erika y se mira el registro antes. La mutación M9 (quitar la igualdad del UPDATE) es
**equivalente**: la lista ya viene filtrada por esa condición.

## 3. Prueba (`tests/completar-dependencia-57.test.mjs`, PGlite de `control-entes/frontend`)

- Antes de corregir: `OK … 75 verificaciones` (UTC, 48 s). Con `CE_PROBAR_COMO=antes`: falla
  («como producción (sin 24 ni 37): verificación del 57 en true»).
- Después de las correcciones: `OK … 80 verificaciones` en UTC y en America/Bogota; con `CE_PROBAR_COMO=antes` sigue fallando.

### Mutaciones del validador (archivo restaurado después de cada una; md5 final igual al original)

| # | Mutación | Resultado |
| --- | --- | --- |
| M1 | quitar el filtro `formulacion_estado = 'validado'` | detectada |
| M2 | permitir varias dependencias (`count(distinct) >= 1`) | detectada |
| M3 | tope 10 → 100 | detectada |
| M4 | quitar la comprobación de la auditoría (paso 4) | **NO detectada** → prueba nueva (abajo); después, detectada |
| M5 | aceptar usuario en la sesión | detectada |
| M6 | aceptar acciones sin dependencia | detectada |
| M7 | el UPDATE cambia también `orden` | detectada (la detiene el propio 57) |
| M8 | evento con otro origen | detectada |
| M9 | reversa: UPDATE sin igualdad de dependencia | equivalente (ver §2) |
| M10 | reversa: lista sin filtro de estado y dependencia | detectada |
| M11 | quitar la guarda de los cinco disparadores | detectada |

**Prueba nueva** (falla sin la comprobación del paso 4 del 57): se reemplaza `audit_trigger` por una función que no escribe
(los cinco disparadores siguen y la cadena está íntegra): el 57 debe fallar con «La auditoría no registró exactamente un
cambio de dependencia…» y no cambiar nada.

## 4. Instalador, formato y lint

`node scripts/generar-instalador.mjs --revisar` → «supabase/00_instalar_todo.sql está al día» (también tras unir main 023dfaa).
`node tests/instalador.test.cjs` → «OK: 67 verificaciones». `prettier --check "src/**/*.{js,css}"` → todo en estilo; lint
(build demo + extraer + eslint) sin errores. No se corrió `npm test` completo en local (equipo con poca memoria): se usa GitHub.

## 5. GitHub y conflicto

En f422bd9: 18 comprobaciones en verde (publicar omitido), pero el PR estaba `dirty` por `main` 023dfaa (#211). Se unió
origin/main: choque solo en `docs/datic/REGISTRO_AGENTES.md`, resuelto conservando todas las filas de ambos lados.

## 6. Correcciones de este validador

1. Prueba nueva de la auditoría (M4).
2. `lectura_previa_57.sql` (2): columna `dependencia_activa` (solo para los que se completarían) y su verificación en la prueba.
3. `SCRIPT_57.md`: en producción revisar `dependencia_activa` y el estado del plan; la prueba nueva; enlace a esta validación.
4. `supabase/README.md`: el 57 en la lista de excluidos del 00 (y la línea de `EXCLUIDOS`, hoy 32) y sus consultas.

## 7. Por verificar (no se puede en local)

- Que el SQL Editor y el conector ejecuten todo el texto en una sola sesión (las columnas «de esta corrida»); si salen null,
  confirmar con la lectura previa y el evento, como dice SCRIPT_57.md.
- Las huellas en producción: las muestra la lectura previa (se espera «la del 40» y «la del 55»).
