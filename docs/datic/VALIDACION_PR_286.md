# Validación del PR #286 · Grupo «planes» listo para encender

Validador distinto del implementador, 29-dic-2026. Rama `fix/listo-grupo-planes` (commit revisado del implementador `ab4917e`;
commits del validador `5cd07a9` y `37e214a`). No se tocó Supabase, Render, el interruptor ni producción. El PR **no** se unió.

## Veredicto

**VALIDADO CON CORRECCIONES** (una de proceso y dos pruebas nuevas; ningún cambio en el código de la app ni del servidor).

1. **Corrección de proceso:** la rama chocaba con `main` (`222622e`) en `docs/datic/REGISTRO_AGENTES.md`. Se unió `main` y se
   resolvió conservando todas las filas (las 4 de `main` y la del implementador) → `5cd07a9`.
2. **Pruebas nuevas** en `backend/tests/integracion/test_planes_escrituras_api.py` → `37e214a`:
   - `test_version_vigente_sin_permiso_de_escritura_es_403_y_no_409`: la dependencia ve la acción validada con su versión vigente
     y la política no la deja cambiar: 403 con el texto de siempre, no el aviso de «otra persona».
   - `test_la_version_que_entrega_el_backend_no_da_falso_409_ni_en_otra_zona`: fija `updated_at` en `…12.12+00` (microsegundos con
     ceros a la derecha), lee la versión de `GET /planes/datos` (`"2026-12-20T15:30:12.12+00:00"`, el texto recortado de
     `shared/fechas.py:8-17`), comprueba que un microsegundo menos es 409, que el texto recortado guarda (200) y que la misma hora
     escrita en `-05:00` también guarda (200).

## Comparación con el camino directo a Supabase

| Caso | 3.0 → Supabase (`frontend/src/datos/supabase/index.ts:933-951`) | 3.0 → servidor (este PR) |
|---|---|---|
| Con versión vigente y permiso | `update … eq updated_at` toca la fila | `… and ($n::timestamptz is null or updated_at = $n)` (`escrituras_bd.py:103-104`, `:128-129`, `:162-163`, `:186-187`) → 200 |
| Versión vieja | lee `updated_at`, distinto → `ErrorDatos('otro', MENSAJE_CONFLICTO)` (`:944-947`) | `_sin_filas_con_version` (`escrituras_bd.py:295-302`) → `Conflicto` (`aplicacion/escrituras.py:34-35`) → 409; la 3.0 lo convierte en `ErrorDatos('otro', …)` (`datos/api/cliente.ts:106-107`, `:134`) |
| Versión igual, sin permiso de escritura | cae en `exigirFila` → «sin_permiso» (`:166-177`) | 403 `MENSAJE_SIN_PERMISO` (nueva prueba del validador) |
| No existe o no la ve | `exigirFila` → «sin_permiso» | 404 `MENSAJE_NO_EXISTE` (igual que antes del PR sin versión; regla de paridad ya aceptada) |
| Sin versión, al crear, traslados | sin filtro | no se manda (`datos/api/index.ts:349-355`); el servidor guarda como siempre |

- Texto: `MENSAJE_CONFLICTO` del servidor (`dominio/escrituras.py:88-91`) es idéntico al de `frontend/src/datos/contratos/index.ts:35-36`;
  lo compara `test_el_conflicto_tiene_el_texto_de_la_3_0` (`backend/tests/unit/test_planes_escrituras.py:380`).
- Codificación: `consultaUrl` usa `encodeURIComponent` (`frontend/src/datos/api/http.ts:121-126`): el «+» de la zona viaja como `%2B`
  (lo comprueba `frontend/pruebas/planes-version-backend.test.ts`).
- Precisión y zona: la comparación es entre `timestamptz` en la base y entre `datetime` con zona en Python
  (`escrituras_bd.py:302`); no compara textos. La versión que lee la 3.0 sale de `marca_como_postgresql` (`shared/fechas.py:8-17`),
  que conserva los microsegundos. Comprobado con la prueba nueva (sin falso 409 con texto recortado ni con `-05:00`).
- Script 60: la guarda exige el motivo también al insertar (`supabase/60_motivo_cierre_y_eliminacion.sql:119-123`) y lo recorta
  (`btrim`); la ventana manda `cierre_motivo` al crear (`frontend/src/features/planes/Formularios.tsx:181-183`, `:251`).
  El servidor ahora lo acepta (`api/esquemas_escritura.py:70-72`, `dominio/escrituras.py:119-126`, `escrituras_bd.py:311-315`).
- Scripts 40, 50 y 65: el PR no cambia sus guardas; las pruebas de integración existentes (guarda del 40 y H3, motivos) siguen en verde.

## Por qué no corrían Backend ni paridad B-51

`backend.yml` (líneas 10-13) corre en todo `pull_request` y `backend-paridad.yml` (líneas 6-15) en `pull_request` con `backend/**` y
`frontend/src/datos/**`, que este PR toca: los filtros **sí** aplicaban. La API de GitHub mostraba el PR #286 con
`mergeable_state: "dirty"` (choque con `main` en `REGISTRO_AGENTES.md`): con el PR en conflicto GitHub no crea la unión de prueba y
no dispara los flujos de `pull_request` (en `ab4917e` solo había ejecuciones `push` y una manual). Tras resolver el choque
(`5cd07a9`) corrieron todos en `pull_request`: Backend 52666808184 **success**, paridad B-51 52666808274 **success**, Pruebas
52666808107, Frontend 3.0 52666808171, Secretos 52666808116 y Vulnerabilidades 52666808123, todos **success**. Estado de `37e214a`:
ver el informe final.

## Mutaciones (todas detectadas)

| # | Mutación | La detecta |
|---|---|---|
| M1 | sin filas con versión → siempre «conflicto» | unidad `test_sin_filas_con_version_distingue…[sin_permiso]` y la nueva `…403_y_no_409` |
| M2 | nunca «conflicto» | unidad `…[conflicto]` |
| M3 | fila invisible → 403 en vez de 404 | unidad `…[no_visible]` |
| M4 | `update` del plan sin filtro de versión | integración `test_plan_con_la_version_vigente…_409…` |
| M5 | el PUT del hallazgo no pasa la versión | integración `test_hallazgo_y_accion_con_version_vieja_son_409` |
| M6 | `PlanNuevo` sin `cierre_motivo` | contrato `test_los_modelos_son_las_columnas_del_dominio[plan]` |
| M7 | comparar la versión al segundo (sin microsegundos) | la nueva `…no_da_falso_409_ni_en_otra_zona` (403 en vez de 409) e integración del hallazgo |
| M8 | la 3.0 nunca manda `?version=` | `frontend/pruebas/planes-version-backend.test.ts` (1 de 3 falla) |
| M9 | la 3.0 manda la versión también en traslados | `frontend/pruebas/planes-version-backend.test.ts` (1 de 3 falla) |

Todos los archivos se restauraron después de cada mutación (`git status` limpio).

## Pruebas ejecutadas en el equipo (salida real)

| Comando | Resultado |
|---|---|
| pytest unidad + contrato + integración de escrituras de planes (PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`), antes de las pruebas nuevas | `148 passed in 162.73s` |
| pytest integración `-k version` con las pruebas nuevas | `5 passed, 33 deselected in 70.78s` |
| `ruff check .`, `ruff format --check .`, `mypy src tests` (backend) | `All checks passed!`, `300 files already formatted`, `Success: no issues found in 299 source files` |
| pytest `tests/unit tests/contrato` (incluye `openapi.json` al día) | `3501 passed, 4 skipped, 9 xfailed in 423.63s` |
| frontend `npm run formato:revisar`, `npm run lint`, `npm test` | Prettier sin cambios; ESLint solo con el aviso conocido de `boundaries` (`mode`); `145 passed` archivos, `951 passed` pruebas |

## Hallazgos (no bloquean)

- **O-1 (baja, ya existía):** `Motivo` admite hasta 1000 caracteres antes de recortar (`api/esquemas_escritura.py:28`); la base cuenta
  después del `btrim` (60:121-127). Un motivo de 1000 letras con espacios alrededor lo rechaza el servidor (422 de contrato → la 3.0
  lo repite en Supabase) y la base lo aceptaría. Caso muy raro; igual en `PlanCambios`.
- **O-2 (baja):** una versión mal escrita o sin zona da 422; la de contrato (`errores`) la 3.0 la toma como fallo y la repite en
  Supabase (`cliente.ts:123-127`), donde se aplica el mismo control de versión. No pisa nada.
- Para encender `planes:completo` siguen haciendo falta, como dice `docs/backend/LISTO_GRUPO_PLANES.md`: unir, *Manual Deploy* del
  servidor real y publicar la 3.0 desde el mismo commit, y el «sí» de Erika.
