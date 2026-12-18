# Validación del PR #226 · rendimiento con volumen ×100 (B-44)

Validador independiente (no lo implementó), 18-dic-2026. Rama `perf/b44-volumen-x100`, cabeza revisada `34e15e6`
(el código de `backend/src` es igual al de `cf56d9a`, el que midieron las corridas: `git diff --stat cf56d9a 34e15e6`
solo muestra pruebas y documentos). Trabajo en el worktree `pruebas-ramas/validar-226` (rama `validar/pr-226`).

**Veredicto: VALIDADO CON CORRECCIONES** (las correcciones son pruebas y documentos; el código del PR no cambió).

## 1. Qué cambia el PR (leído en el código)

* `GET /api/v1/historico/radicados` usa el camino nuevo cuando
  `POLITICA_ASUNTO_VIGENTE.entrega_completo(ruta, rol)` (`modules/historico/api/rutas.py:181-186`): la base arma el
  JSON (`_SQL_HISTORICO_JSON`, `infraestructura/repositorio_bd.py:72-106`; `leer_json`, `:167-190`) y Python solo
  recalcula las filas con un cierre de la app (`dominio/modelos.py`, `radicados_en_json`, `:222-247`), separadas por la
  marca U+0001 (`MARCA_DE_CIERRE`, `:206`).
* Precisión frente a lo que se dijo: con la política vigente (`POLITICA_ASUNTO_VIGENTE = POLITICA_PARIDAD_HOY`,
  `shared/enmascarado.py:223`, que entrega el asunto completo a TODOS los roles, `:104-107`) el camino nuevo lo usan
  **todos los roles**, no solo supervisión. Así lo dice bien `RENDIMIENTO_X100.md` §2.2 (la calibración del enlace
  también bajó, 0,262 → 0,107 s).
* `entrega_completo` (`shared/enmascarado.py:187-191`) es exactamente la condición con la que `asunto_para`
  devuelve el valor sin cambios (`:184-185`): mismo `rol is not None and rol in self.completo.get(...)`.

## 2. Igualdad de bytes entre los dos caminos

### 2.1 Prueba nueva (en esta rama)

`tests/integracion/test_historico_api.py::test_validador_226_bytes_identicos_entre_los_dos_caminos_para_cada_rol`
compara **los bytes** (no el JSON leído, como hace la prueba del implementador con `_pares`) de las dos respuestas
para admin, alcalde, Control Interno, secretario A, enlace A y secretario B, sobre los casos del implementador más:

* U+0001 (la marca) dentro de `rad`, `orfeo_entrada`, `ente`, `tipo_organismo`, `asunto` y `orfeo_respuesta`,
  **incluida la llave de una fila con cierre que aplica** (`2026|OE\x01|Y\x01-1|…`);
* U+0002, U+001F, DEL (U+007F), U+2028, U+2029, BOM, `</script>`, la secuencia literal `\u0001`, `\r \n \t \b \f`,
  comillas, barra invertida, emoji y U+10FFFD;
* enteros −2 147 483 648 y 2 147 483 647, fecha con año de 3 cifras (0999), texto vacío;
* dos filas con la MISMA llave y un cierre que aplica a las dos, una de ellas con una `fecha_respuesta` del Excel
  (2030-01-01) que el cierre reemplaza: no debe contar para el corte (corte esperado `2026-12-02`);
* RLS: el secretario B no recibe las filas de A en ningún camino.

Salida real (PostgreSQL 17.12 portátil, `CE_EXIGIR_BD=1`, lista blanca de SQL encendida por el fixture
`sql_revisado_como_en_produccion`, `tests/integracion/conftest.py:102-105`):
`1 passed, 26 deselected in 53.06s`. Los dos caminos dan **los mismos bytes** también con todos esos caracteres: la
marca no puede aparecer suelta en el texto porque `to_jsonb(...)::text` la escribe `\u0001` (lo mismo que hacen
pydantic/FastAPI en el camino lento).

### 2.2 Igualdad con volumen real de carga

Base ficticia de B-44 creada en local con `tests/carga/preparar_local.crear_base_de_carga` (×10 = 36 510 filas y
×100 = 365 100 filas), leída como superusuario (sin RLS = vista de supervisión), camino viejo serializado con
`RadicadosRespuesta.model_dump_json()` (aproximación de FastAPI; la comparación con FastAPI real es la de 2.1):

| Volumen | Bytes | md5 (12) viejo | md5 (12) nuevo |
|---|---|---|---|
| ×10 | 11 697 526 | `09cb07d64973` | `09cb07d64973` |
| ×100 | 117 705 117 | `a966b651d891` | `a966b651d891` |

117 705 117 bytes es la misma cifra de la calibración de Actions (`RENDIMIENTO_X100.md` §1.2 y §3).

### 2.3 Único caso que difiere (bajo, no corregido)

Una fecha `infinity` (la columna es `date`, `supabase/03_historico.sql:13`; la carga del Excel no la puede escribir,
solo el SQL Editor): asyncpg la lee como `9999-12-31` (comprobado: `datetime.date(9999, 12, 31)`) y `to_char`
devuelve NULL (comprobado en PostgreSQL 17.12: `<null>`). El camino viejo diría `"9999-12-31"` y el nuevo `null` (y
el corte también cambia). Ninguno de los dos es «correcto» (la 3.0 recibiría `"infinity"` de PostgREST): **H-4**.

## 3. Seguridad

* El camino nuevo solo se toma cuando el asunto no se oculta (§1); con una política que oculta, la ruta vuelve al
  camino fila por fila (prueba del implementador `test_x100_si_hay_asunto_que_ocultar…` y la unitaria
  `test_entrega_completo_es_verdadero_solo_si_asunto_para_no_cambia_nada`, que cubre todos los roles, `None` y las 3
  políticas). Las mutaciones M1 y M7 (§5) lo confirman.
* La ruta no lleva celular ni otro campo enmascarado: `RadicadoRespuesta` (`api/rutas.py:79-100`) solo tiene `asu`
  sujeto a la política (B-38).
* Filas: la consulta corre en la MISMA transacción de usuario de solo lectura (`transacciones.abrir(solo_lectura=True)`,
  `repositorio_bd.py:170`), sobre la misma tabla con `hist_read` (`03_historico.sql:44-48`); la prueba con
  `ce_app` muestra que el secretario B no ve las filas de A.
* Inyección: el SQL es constante; las llaves y la marca van como parámetros `$1::text[]` y `$2`. Pasa `revisar_sql`
  (lista blanca encendida en la prueba; las funciones usadas están en `core/sql_permitido.py:190-232`).

## 4. Memoria y límites

Medido en el portátil (pico del conjunto de trabajo del proceso con `GetProcessMemoryInfo`, cada camino en un
proceso aparte, base local; guion en la carpeta temporal del validador):

| Volumen | Camino | Segundos | Pico WS | Antes | Aumento |
|---|---|---|---|---|---|
| ×10 | viejo | 1,08 | 147,6 MB | 52,0 MB | ~96 MB |
| ×10 | nuevo | 0,51 | 85,6 MB | 51,9 MB | ~34 MB |
| ×100 | viejo | 12,22 | 936,9 MB (privada 1097 MB) | 52,2 MB | ~885 MB |
| ×100 | nuevo | 4,52 / 4,61 | 388,1 / 388,5 MB | 51,8 MB | ~336 MB |

Conclusiones:

* El camino nuevo usa **~2,6 veces menos** memoria que el viejo, pero con ×100 una sola petición de 117 MB sube el
  proceso a ~390 MB (≈ 2,9 veces el tamaño de la respuesta: texto de asyncpg, `str` de Python —2 bytes por carácter
  porque hay «—» y tildes—, codificación y unión). En Render Starter (512 MB para TODO el contenedor) **dos peticiones
  de supervisión a la vez en la misma copia, o 2 copias (`CE_PROCESOS=2`) con una cada una, no caben con ×100**
  (riesgo de que el sistema mate el proceso). Con el volumen de hoy (×1, 1,16 MB por respuesta) el efecto es de ~3 MB.
  **H-2 (medio, a futuro)**: lo resuelve la paginación o la lectura por vigencia que el PR deja pendiente (§4 de
  `RENDIMIENTO_X100.md`); hasta entonces no subir el volumen sin medir memoria.
* En PostgreSQL el texto completo se arma en memoria del proceso de la base (`string_agg` en un solo valor `text`):
  estimado (por verificar, no medido) 1-2 veces 117 MB por petición de supervisión concurrente, en una base Nano de
  0,5 GB. El límite de un valor `text` en PostgreSQL es 1 GB: con ~322 bytes por fila, el camino nuevo fallaría hacia
  ~3,3 millones de filas (≈ ×900 del volumen de hoy), cuando el viejo seguiría (por filas). **H-3 (bajo, lejano)**.
* asyncpg no tiene un tope propio de tamaño de mensaje que aplique aquí (lo leyó sin error con 117 MB).

## 5. Mutaciones (12; pruebas unitarias del histórico y del enmascarado + integración `-k "x100 or validador_226"`)

| # | Mutación | Resultado | Qué la detecta |
|---|---|---|---|
| M1 | `if True:` en vez de `entrega_completo` (rutas.py) | DETECTADA | 5 unitarias + integración del implementador |
| M2 | orden de llaves (`org` antes de `rec`) | DETECTADA | integración del implementador y la del validador |
| M3 | quitar la columna `tiem` | DETECTADA (500 `TypeError`) | ambas integraciones |
| M4 | `asu` sin `to_jsonb` (sin escapes JSON) | DETECTADA (500 `ValueError`) | ambas integraciones |
| M5 | cierre solo con «Sin respuesta (vencida)» | DETECTADA | ambas integraciones |
| M6 | `max(fecha_respuesta)` sin `filter (where not cierra)` | DETECTADA **solo por la prueba del validador** | validador |
| M7 | `entrega_completo` siempre `True` | DETECTADA | 6 unitarias + integración del implementador |
| M8 | fila con cierre con `ensure_ascii=True` | DETECTADA **solo por la prueba del validador** (bytes) | validador |
| M9 | llave con `ente` en vez de `organismo` | DETECTADA | ambas integraciones |
| M10 | marca U+0002 en vez de U+0001 | NO detectada: **equivalente** (cualquier carácter de control sirve de marca; la prueba del validador tiene U+0002 en los datos y sigue igual) | — |
| M11 | `string_agg … order by hid desc` | DETECTADA | ambas integraciones |
| M12 | `coalesce(ente, '—')` sin `nullif` | DETECTADA | ambas integraciones |

Cada mutación se deshizo después de correr (`git status` limpio al final). **H-1 (medio, corregido)**: sin la prueba
del validador, M6 (un corte distinto si una fila con cierre tenía fecha de respuesta del Excel) y M8 (escapes
distintos) pasaban todas las pruebas del PR.

`analyze` en `tests/carga/preparar_local.py:112-115`: no lo detecta ninguna prueba funcional (solo cambia planes de
consulta); su efecto está en las corridas de Actions. Observación (sin severidad): las corridas «después» llevan a la
vez el código nuevo y el `analyze`, y la de main ×1 (`50276144688`) ninguno de los dos; no hay una corrida ×100 con
código viejo + `analyze`, así que no se puede separar cuánto mejora cada uno (el bloqueo del bucle de eventos sí está
demostrado por la medición de §4: 12,2 s contra 4,5 s en el mismo equipo).

## 6. Herramientas y pruebas repetidas (salidas reales, desde `backend/` con la prueba nueva)

| Revisión | Salida |
|---|---|
| `uv run ruff check .` | `All checks passed!` |
| `uv run ruff format --check .` | `293 files already formatted` |
| `uv run mypy` | `Success: no issues found in 292 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `openapi --revisar` | `openapi.json está al día.` (contrato OpenAPI sin cambios) |
| `esquema_conocido --revisar` | `core/esquema_conocido.py está al día con supabase/huella_esquema.json.` |
| `pytest tests/unit tests/contrato tests/permisos tests/paridad` | `3218 passed, 4 skipped, 9 xfailed in 306.08s` |
| `pytest tests/integracion/test_historico_api.py` (PostgreSQL 17.12 portátil, `CE_EXIGIR_BD=1`) | `27 passed in 411.83s (0:06:51)` (las 26 de antes + la del validador) |

GitHub en `34e15e6` (consulta de la API, 18-dic): Pruebas, Backend, Backend · paridad de los dos caminos (B-51),
Secretos, Vulnerabilidades y Frontend 3.0 en `success`. La batería de integración completa del backend (todas las
demás pruebas de `tests/integracion`) no se repitió en el portátil por memoria: la corre GitHub («Backend») sobre el
commit del validador en la rama del PR.

## 7. Corridas y documentos

Cifras de `RENDIMIENTO_X100.md` §3 contrastadas con el registro de cada corrida (descargado de la API de GitHub):
`50274524130` (`cf56d9a`, ×100): NO, histórico p95 2.067 s, 21 119 peticiones (68.88/s), 0 5xx, 111 4xx, admin
117 705 117 bytes 1,778 s, enlace 3 989 150 bytes 0,107 s; `50274565408` (`cf56d9a`, ×1): SÍ, 21 821 (71.24/s),
admin 1 162 475 bytes 0,026 s; `50276144688` (main `d740fa9`, ×1): SÍ, 21 827 (71.24/s); `50265817273` (`1c87a8e`):
1470 5xx de 11 714, admin 6,69 s; `50269485479` (`17bb12c`): 50 5xx de 18 432, admin 500 a los 8,006 s. **Todo
coincide.**

**Repetición del validador** (`50283925242`, `34e15e6`, ×100, 240 usuarios, 2 copias × 20 conexiones, 300 s):
NO cumple; 20 803 peticiones (67.82/s), **0 5xx**, 114 4xx (la regla del avance pendiente); histórico p95 **2.758 s**
(p99 5.069, **máx. 7.756 s**); las otras 12 pantallas con p95 ≤ 0.422 s; calibración admin 1,988 s, enlace 0,112 s;
conexiones del backend 40 máx., 17 activas máx., 0 esperando candado.

**H-5 (medio, corregido en los documentos)**: `RENDIMIENTO_X100.md` decía «NO (solo histórico, por 0,067 s)». La
repetición da 2,758 s: el p95 del histórico varía de una corrida a otra (2,07-2,76 s) y el máximo (7,76 s) queda
cerca del límite de 8 s por sentencia (`TIMEOUT_SENTENCIA_MS`, `core/contexto_bd.py:77`), que en la 1.ª versión ya
causó 500. Se agregó la corrida y esta advertencia a `RENDIMIENTO_X100.md` y a `PRUEBA_CARGA_B44.md` §8.2c. El
pendiente (cambiar el contrato: leer por vigencia o por páginas) queda escrito con honestidad en §4 de ese documento.

Observación (sin severidad): la calibración en frío (`tests/carga/ejecutar.py`, `--calibrar`, por defecto 3) corre
también en la parte «real» contra `control-entes-prueba` (solo lecturas) y calienta cachés antes de la meseta; las
corridas viejas no la tenían.

## 8. Hallazgos

| Id | Severidad | Hallazgo | Estado |
|---|---|---|---|
| H-1 | Medio | Las pruebas del PR no detectaban un corte distinto (M6) ni escapes distintos (M8): comparaban JSON leído, no bytes, y no tenían caracteres de control ni la marca en los datos | Corregido: prueba nueva del validador |
| H-2 | Medio (a futuro) | Con ×100 una petición de supervisión sube el proceso a ~390 MB; Render Starter tiene 512 MB | Abierto: lo resuelve la paginación pendiente |
| H-3 | Bajo | `string_agg` arma un solo `text`; tope de 1 GB (~3,3 millones de filas) y memoria de la base por petición (por verificar) | Abierto |
| H-4 | Bajo | Fecha `infinity` (solo por SQL Editor): viejo `"9999-12-31"`, nuevo `null` | Abierto (no alcanzable por la app) |
| H-5 | Medio | El documento presentaba el p95 como «a 0,067 s» de cumplir; la repetición da 2,758 s y máx. 7,76 s (cerca del límite de 8 s) | Corregido en los documentos |

## 9. Por verificar

* Memoria del proceso de PostgreSQL por petición de supervisión con ×100 (solo estimada).
* Medición de memoria en el contenedor real (Linux, Render) en lugar del portátil Windows.
* Peso de 117 MB en la red y el navegador (ya anotado por el implementador).
