# Validación del PR #228 · histórico por partes (vigencia y páginas)

Validador independiente (no lo implementó), 18-dic-2026. Rama `perf/historico-por-vigencia`, cabeza revisada
`dedfb5b` (su `backend/src` es igual al de `560b31f`, el que midió la corrida `50346883174`: `git diff --stat 560b31f
dedfb5b` solo muestra 4 documentos). Trabajo en el worktree `pruebas-ramas/validar-228` (rama `validar/pr-228`).

**Veredicto: VALIDADO** (sin correcciones al código ni a las pruebas; el validador agregó su corrida repetida y una
precisión sobre supervisión a los documentos, §6-§7).

## 1. Qué cambia el PR (leído en el código)

* `GET /api/v1/historico/radicados` acepta `vigencia` (1-9999), `desde` (0-2 147 483 647) y `limite` (1-100 000)
  opcionales (`modules/historico/api/rutas.py:68-79`, `:206-208`). Si los tres faltan, `parte = None`
  (`rutas.py:212-216`) y se llama EXACTAMENTE lo de antes (`casos.radicados_json` o `casos.radicados`, `:220-226`);
  con alguno, `Parte(vigencia, desde or 0, limite or LIMITE_MAXIMO)` (`:215`).
* Camino rápido (sin asunto que ocultar, `entrega_completo`, `:217`): `_SQL_HISTORICO_JSON_PARTE`
  (`infraestructura/repositorio_bd.py:115-153`). La subconsulta `w` numera con `row_number() over (order by x.id) - 1`
  TODAS las filas que la RLS deja ver al usuario (`:150`), filtra `pos >= $3` y la vigencia DESPUÉS de numerar
  (`:151`; la ventana impide empujar esos filtros por debajo de ella), toma las primeras `$5` por `id` y solo esas se
  leen enteras por la llave primaria (`:152`). La parte de la fila JSON es el mismo texto que la lista completa
  (`:72-106`), lo vigila `tests/unit/test_historico_partes.py` (`test_la_consulta_de_la_parte_arma_cada_fila…`).
  Parámetros: `leer_json_parte` (`:223-232`) pasa `$1..$5` como parámetros de asyncpg; el texto SQL es fijo.
* Camino fila por fila (cuando hay asunto que ocultar): `recortar` (`dominio/modelos.py:277-281`), sobre la lista
  completa YA filtrada por la RLS y ya con cierres.
* Herramienta de carga: `--historico por-vigencia` (`tests/carga/escenario.py`, `HISTORICO_POR_VIGENCIA`) y entrada
  `historico` en `.github/workflows/backend-carga.yml`.

## 2. Sin parámetros: lo de siempre

* La rama sin parámetros llama a las mismas funciones que `main` (diff de `rutas.py`: solo se sacó
  `_repositorio(...)` a una variable). Las pruebas de bytes del PR #226 (`x100`, `validador_226`) siguen pasando en
  PostgreSQL real (§4).
* `openapi.json`: el diff contra `origin/main` solo AGREGA líneas (0 líneas quitadas): los 3 parámetros opcionales y la
  descripción; la respuesta sigue siendo `RadicadosRespuesta`. `openapi --revisar`: «openapi.json está al día».
* GitHub en `dedfb5b` (API, 18-dic): las 19 comprobaciones en `success` (backend-puerta, contenedor, calidad UTC y
  Bogotá, **paridad (B-51)**, Trivy, npm audit ×2, pip-audit, gitleaks, pruebas, frontend…), `publicar` omitido;
  PR `mergeable_state: clean`.

## 3. Seguridad

* **La `i` no revela filas ajenas**: la numeración es una ventana sobre `public.historico_requerimientos` leída por el
  usuario de la petición (`:150`), así que la RLS (`hist_read`, `supabase/03_historico.sql:44`) se aplica ANTES de
  numerar. Lo comprueban en PostgreSQL real `test_partes_un_rol_no_ve_mas_filas_que_en_su_lista_completa` (toda parte
  ⊆ la lista completa del rol; `desde = len(propias)` da vacío) y `test_partes_unir_las_paginas…` (la `i` de las partes
  = la de la lista del rol, 0..n-1). Mutación M3 (posición por `id`, como si se numerara sin RLS): fallan las 3.
* Desde enorme, vigencia sin filas: `{"filas":[],"corte":""}` (integración, `test_partes_los_dos_caminos…`).
* Valores inválidos → 422 con el contrato de errores (`application/problem+json`, `codigo: datos_invalidos`) y sin
  tocar la base (prueba del PR, 10 casos). Bordes propios del validador (prueba suelta, no se dejó en el repositorio):
  `vigencia=` / `desde=` / `limite=` vacíos → 422; `vigencia=2026&vigencia=abc` → 422 (toma la última); `limite=1e3`
  → 422; `desde=+5` → 200 con `desde=5`; `vigencia=%202026` → 200 con 2026; `limite=100000` y `desde=2147483647` → 200.
* SQL fijo, parametrizado y solo lectura: `revisar_sql(_SQL_HISTORICO_JSON_PARTE)` → `[]` (lista blanca), transacción
  `abrir(solo_lectura=True)` (`:226`).

## 4. Corrección (filas, orden, NULL)

* Unir páginas (límites 1, 2, 7, n−1, n, n+1) y vigencias = lista completa byte a byte para 6 roles, con comillas,
  barra invertida, acentos y la marca U+0001 en los datos (`_cargar_bordes_del_validador` del #226 + vigencias
  intercaladas), y un cierre de la app que aplica en 2025: integración del PR, repetida aquí.
* Orden estable: el orden es por `id`, llave primaria (única): no hay empates posibles.
* Vigencia NULL: imposible, `vigencia int not null` (`supabase/03_historico.sql:9`). Ninguna fila se pierde al pedir
  por vigencia (la integración une todas las vigencias y obtiene la lista completa).
* El `corte` de una parte es el de sus filas (no el de la lista completa); el de la lista es el máximo de los cortes
  de sus partes (documentado en la descripción de la ruta y comprobado por las pruebas).
* El cursor vale mientras el histórico no cambie entre páginas (solo cambia con una carga del Excel del Super
  administrador): documentado en `dominio/modelos.py` («Lectura por partes»).

## 5. Herramientas y pruebas (salidas reales, desde `backend/`, 18-dic-2026)

| Revisión | Salida |
|---|---|
| `uv run ruff check .` | `All checks passed!` |
| `uv run ruff format --check .` | `294 files already formatted` |
| `uv run mypy` | `Success: no issues found in 293 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `openapi --revisar` | `openapi.json está al día.` |
| `pytest tests/unit/test_historico_partes.py tests/unit/test_historico.py tests/unit/test_carga_b44.py` | `158 passed in 11.96s` |
| `pytest tests/integracion/test_historico_api.py -k partes` (PostgreSQL 17.12 portátil, `CE_EXIGIR_BD=1`) | `3 passed, 27 deselected in 83.92s` |
| `pytest tests/integracion/test_historico_api.py` (archivo completo) | `30 passed in 610.71s (0:10:10)` (las 27 de antes + 3 de partes) |
| `pytest tests/unit tests/contrato` | `3170 passed, 4 skipped, 9 xfailed in 253.26s` |

### Mutaciones propias (13; todas detectadas)

Script del validador en la carpeta temporal; cada mutación se aplica a una copia del archivo, se corren
`tests/unit/test_historico_partes.py`, `tests/unit/test_historico.py`, `tests/contrato/test_openapi.py` y
`tests/contrato/test_contratos_actividad_cruces_historico.py` (y, para las de SQL, la integración `-k partes`), y se
restaura el archivo (árbol limpio al final, `git status` vacío).

| # | Mutación | Unidad/contrato | Integración (`-k partes`) |
|---|---|---|---|
| M1 | SQL sin filtro de vigencia (`or true`) | falla (texto SQL) | 2 fallan |
| M2 | SQL `pos > $3` (desde corrido en uno) | falla (texto SQL) | 2 fallan |
| M3 | SQL posición = `x.id - 1` (numerar sin RLS) | falla (texto SQL) | **3 fallan** (también la de seguridad) |
| M4 | SQL `order by nid desc limit $5` (las últimas) | falla (texto SQL) | 2 fallan |
| M5 | `leer_json_parte` pasa `None` como vigencia | **pasa** (146) | 2 fallan |
| M6 | `LIMITE_MAXIMO` 100 000 → 200 000 | falla (`test_openapi`, archivo versionado) | — |
| M7 | `limite` por defecto 1000 | falla (ruta) | — |
| M8 | `recortar` con `r.i > desde` | falla (dos caminos) | — |
| M9 | `recortar` con el corte de la lista completa | falla (dos caminos) | — |
| M10 | `recortar` aplica `limite` antes de la vigencia | falla (dos caminos) | — |
| M11 | `desde=0` sin más = lista completa | falla (ruta) | — |
| M12 | `radicados_parte` ignora la parte | falla (dos caminos) | — |
| M13 | SQL numera DESPUÉS de filtrar la vigencia | falla (texto SQL) | **3 fallan** |

M5 solo la detecta la integración, que en GitHub corre obligatoria (`CE_EXIGIR_BD=1`, job «Backend»): suficiente.
Las mutaciones de SQL M1-M4 y M13 las detecta primero la prueba de TEXTO; la integración las detecta además por
comportamiento (no depende solo del texto).

## 6. Corrida repetida en GitHub Actions (×100, 240 usuarios, 2 copias × 20 conexiones, 300 s, por vigencia)

Lanzada por el validador sobre `dedfb5b` (solo parte `local`, base desechable del runner; nada en Supabase):
**`50354697298`, success, CUMPLE**. Del registro descargado de la API:

* 21 072 peticiones en la meseta (68,69/s), **0 5xx**, 105 4xx (la regla «avance pendiente de validar»).
* Pantalla «historico»: n 1 378, p50 0,184 s, **p95 0,681 s**, p99 1,188 s, **máx. 2,138 s**. Peor pantalla = histórico.
  Las demás: p95 0,049 (registrar acceso) a 0,393 s (directorio).
* Por petición: lista completa de las dependencias (1 304) p95 0,529 s, máx. 1,246 s; **por vigencia de supervisión
  (74) p50 0,701 s, p95 1,49 s, máx. 2,138 s**.
* En frío (mediana de 3): admin lista completa 1,786 s (117 705 117 bytes), admin por vigencia 0,397 s (19 550 877
  bytes), enlace 0,106 s.
* Conexiones del backend máx. 40 (activas 20; promedio 2,72), 0 esperando candado. Cadena de auditoría íntegra antes
  (32 767) y después (33 869).

Contraste con la del implementador (`50346883174`, `560b31f`, registro descargado): 21 149 peticiones (68,97/s), 0 5xx,
89 4xx, histórico p95 0,599 s / máx. 1,326 s, por vigencia (86) p95 1,062 s, calibración admin por vigencia 0,464 s,
cadena 32 767 → 33 831, activas máx. 9 (promedio 2,27): **todo coincide con `RENDIMIENTO_X100.md` §5.4**.

## 7. Hallazgos

* **H-1 (bajo, documentado; sin cambio de código)**: el p95 de la pantalla «historico» mezcla las listas de las
  dependencias (muchas y livianas) con la de supervisión (pocas y pesadas). Lo que vive supervisión es su propia
  petición: p95 1,06-1,49 s y máx. 1,33-2,14 s en las dos corridas, con poco margen frente a los 2 s. Cumple el
  criterio acordado (por pantalla); agregado a `RENDIMIENTO_X100.md` §5.5 y `PRUEBA_CARGA_B44.md` §8.2d. Si se quiere
  más margen: pedir por páginas (p. ej. `limite=20000`) en la 3.0 al conectarse (bloque E).
* **H-2 (observación)**: la calibración en frío ahora pide SIEMPRE también `historico/radicados?vigencia`
  (`tests/carga/ejecutar.py:309`), incluso con `--historico completo` y en la parte `real` contra
  `control-entes-prueba` (3 lecturas más de admin). Son solo lecturas; útil para comparar. Sin cambio.
* **H-3 (observación)**: un `vigencia` repetido toma el último valor; un valor vacío da 422. Comportamiento estándar
  de FastAPI, coherente con el contrato de errores.

## 8. Por verificar

* Memoria del proceso con la parte por vigencia ×100 (no medida; el #226 midió ~390 MB con la lista completa).
* Que la 3.0 pida por vigencia o por páginas (bloque E), con su prueba.
* Red y navegador (la carga corre dentro del runner).
