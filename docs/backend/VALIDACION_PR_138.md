# Validación del PR #138 · tope de bytes del cuerpo (O2, DISENO_BACKEND §22)

- Validador independiente (no lo construyó), 8-dic-2026. Rama validada `fix/backend-tope-cuerpo` (cabeza 2dce66c,
  sale de main c261bed). Rama del validador `validar/pr-138` (worktree `pruebas-ramas/validar-138`).
- No se tocó `frontend/`, `src/`, `supabase/` ni Supabase.

## Veredicto: APROBADO CON CORRECCIONES (ya aplicadas en `validar/pr-138`)

El diseño es correcto y cumple lo que pide O2: con `uvicorn` real en producción, un POST de 50 MB sin sesión pasa de
~0,2-0,4 s (leyendo los 50 MB) a ~0,01 s (413 sin leerlo). El 413 sale en el formato RFC 9457 de siempre, con
`X-Request-ID` y cabeceras CORS. Se encontró UN defecto real (500 con un `Content-Length` de dígitos no ASCII) y dos
huecos de prueba; los tres quedan corregidos con pruebas que fallan sin la corrección. Para unir: llevar los commits de
`validar/pr-138` al PR (o unir esta rama en su lugar).

## 1. Salidas reales (8-dic-2026)

| Comando (desde `backend/`) | Resultado |
|---|---|
| `uv run ruff check` | `All checks passed!` |
| `uv run ruff format --check` | `246 files already formatted` (245 antes de la prueba nueva) |
| `uv run mypy` | `Success: no issues found in 245 source files` |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `python -m control_entes.herramientas.openapi --revisar` | `openapi.json está al día.` |
| `python -m control_entes.herramientas.esquema_conocido --revisar` | `core/esquema_conocido.py está al día con supabase/huella_esquema.json.` |
| `pytest tests/unit tests/contrato tests/permisos` (cabeza 2dce66c, con el candado) | `2854 passed, 4 skipped, 9 xfailed in 328.76s` (igual al implementador; xfailed no son fallas) |
| `pytest tests/unit/test_tope_cuerpo_validacion.py tests/unit/test_tope_cuerpo.py tests/contrato/test_topes_cuerpo.py` (con las correcciones) | `65 passed` (58 del implementador + 7 nuevas) |
| Integración `test_planes_parte4_api.py` + `test_matriz_endpoint_rol_bd.py` (PostgreSQL portátil 54329, `CE_EXIGIR_BD=1`, con el candado; código con la corrección H-1) | `98 passed in 198.17s` (0 omitidas) |
| `pytest tests/unit tests/contrato tests/permisos` (con las correcciones, commit 783e164, con el candado) | `2861 passed, 4 skipped, 9 xfailed in 242.80s` (2854 + 7 nuevas) |

## 2. Medición con `uvicorn` real (CE_ENTORNO=produccion, h11 0.16.0, uvicorn 0.55.0)

`uvicorn` es el del contenedor (`Dockerfile:40`; `httptools` no está instalado, así que corre con h11). Para el
«antes» se lanzó la MISMA app con `MiddlewareTopeCuerpo` reemplazado por un paso directo (simula main c261bed).
`POST /api/v1/requerimientos` (JSON, tope por defecto) con 50 000 000 bytes, sin sesión, `curl --data-binary`:

| Caso | Antes (sin tope) | Después (con tope) |
|---|---|---|
| con `Expect: 100-continue` (lo que hace curl) | 422 en 0,280 / 0,348 / 0,437 s, subidos 50 000 000 | **413 en 0,011 / 0,009 / 0,015 s, subidos 0** |
| sin `Expect` | 422 en 0,337 / 0,217 / 0,214 s, subidos 50 000 000 | **413 en 0,013 / 0,010 / 0,010 s** (el cliente alcanzó a enviar 0,6-0,9 MB) |
| por partes (`Transfer-Encoding: chunked`) | — | **413 en 0,021 s** (subidos 5,4 MB; corte al contar) |

La auditoría AD-27 midió ~0,73 s en su equipo; aquí el «antes» dio 0,21-0,44 s (otra máquina y otra carga). En los
tres intentos con tope el cliente recibió el 413 completo (curl salió con 0, sin «connection reset»).

El 413 con `Origin` permitido (`POST /api/v1/planes/importaciones`, 50 MB):
`HTTP/1.1 413`, `content-type: application/problem+json`, `access-control-allow-origin: https://app.ejemplo.test`,
`access-control-expose-headers: X-Request-ID`, `x-request-id: aa53cd39…` (solo se leyeron las cabeceras). Cuerpo del
413 en `POST /api/v1/requerimientos`: `type …/errores/datos_invalidos`, `title «Archivo demasiado grande»`,
`status 413`, `detail «El contenido enviado supera el tamaño máximo permitido para esta operación (2 MB).»`,
`instance`, `codigo datos_invalidos`, `id_peticion`. `GET /openapi.json` en producción → 404 (el contrato con
`x-tope-cuerpo-bytes` no se publica en producción, `main.py:157`).

## 3. Ataques probados contra `uvicorn` real (socket crudo, `scratchpad/v138/sondas.py`)

| Ataque | Resultado |
|---|---|
| `Content-Length: -1` | 400 de h11 («Invalid HTTP request received»), no llega a la app |
| `Content-Length: abc` | 400 de h11 |
| `Content-Length: ²` (byte 0xB2) | 400 de h11 (pero ver hallazgo H-1: sin h11 daba 500) |
| `Content-Length` duplicado distinto (5 y 9 999 999) | 400 de h11 |
| `Content-Length` duplicado igual (9 999 999 dos veces) y `9999999, 9999999` | 413 en 0,002 s |
| `Transfer-Encoding: chunked` + `Content-Length: 2`, 3 MB por trozos | 413 en 0,011 s (cuenta los bytes reales) |
| chunked sin `Content-Length`, 3 MB | 413 en 0,012 s |
| exactamente 2 097 152 bytes (el tope) | 422 (pasa el tope; el JSON no es válido) |
| tope + 1 (`Content-Length`) | 413 en 0,002 s |
| ruta no declarada (`POST /no/existe`, 3 MB) | 413 (tope por defecto) |
| `GET /salud` con `Content-Length` 3 MB | 413 (tope por defecto); con 100 bytes de cuerpo → 200 |
| histórico 3 MB sin sesión | 401 (3 MB cabe en su tope de 48,8 MB; el cuerpo se lee y luego se pide la sesión) |
| cierre de requerimiento con PDF de 11 MB sin sesión | 413 «El PDF supera los 10 MB» en 0,002 s |
| `/api/v1/historico/cargas/` (barra final) 3 MB | 413 (tope por defecto, no el de la carga; ver H-5) |

## 4. Hallazgos

- **H-1 (media; CORREGIDO).** `_content_length` (`core/tope_cuerpo.py:124` en 2dce66c) usaba `texto.isdigit()`:
  `"²".isdigit()` es `True` pero `int("²")` lanza `ValueError`. Con un `Content-Length: ²` (byte 0xB2 en latin-1) por
  ASGI directo la app respondía **500** (registro: `error_no_controlado`, `ValueError`, `tope_cuerpo.py:124`). Con
  uvicorn+h11 no se alcanza (h11 da 400 antes), pero el middleware no debe depender del servidor. Igual en
  `core/config.py:176`: `CE_TOPE_CUERPO_BYTES=²²²²²²²` salía con `ValueError` en vez de `ErrorConfiguracion`.
  Corrección: `isascii() and isdigit()` en los dos lugares. Pruebas que fallaban antes (`500 == 401` y `ValueError`)
  y pasan después: `test_content_length_con_digitos_no_ascii_no_tumba_el_middleware`,
  `test_configuracion_del_tope_con_digitos_no_ascii_da_mensaje_claro`.
- **H-2 (baja; preexistente, NO corregido aquí).** El mismo patrón `declarado.isdigit() and int(declarado)` está en
  `catalogos/api/rutas.py:272`, `planes/api/rutas_avances_documentos.py:123` y `requerimientos/api/rutas.py:190`
  (lecturas binarias que ya existían). Con h11 no se alcanza. Recomendación: misma corrección en una tarea aparte.
- **H-3 (baja; observabilidad).** Cuando el 413 sale por `Content-Length`, la ruta no se resolvió y el registro anota
  `"ruta": "(sin_ruta)"` (`core/registro.py:67-70`), igual que un 404: en los registros no se distingue a qué ruta
  iba. El cuerpo del 413 sí lleva `instance`. Sugerencia: anotar la plantilla que encontró `TablaDeTopes.para`.
- **H-4 (baja; texto).** El título del 413 es «Archivo demasiado grande» (`core/errores.py:75`) también para cuerpos
  JSON; el `detail` sí es correcto («El contenido enviado supera…»).
- **H-5 (muy baja).** `_ruta_de` no es idéntica a `starlette._utils.get_route_path` (cuando la ruta es igual a la
  raíz da «/» y no «»; recorta aunque el carácter siguiente no sea «/»). No cambia ningún tope real. Una dirección con
  barra final (`/historico/cargas/`) usa el tope por defecto: con un cuerpo grande el cliente recibe 413 en vez de la
  redirección 307. La 3.0 todavía no llama a estas rutas del backend (búsqueda de `historico/cargas` y
`planes/importaciones` en `frontend/src`: 0 resultados; la conexión es el bloque E): revisar al conectarla.
- **H-6 (documentación; CORREGIDO).** §22.3 y el comentario de `TOPE_BYTES_IMPORTACION` decían «acción de 420-472
  bytes, hallazgo 226, plan 537». Medido por el validador en `tests/unit/paridad_importar.json`: acción 336-442
  (compacto) / 367-473 (con espacios), hallazgo sin acciones 193-308, plan 542-923. La conclusión (4 KiB por acción
  ≈ 9 veces) no cambia; se corrigieron las cifras.
- **H-7 (observación).** El cálculo de 601 848 bytes de `PUT /planes/plan/{plan_id}` es correcto (recalculado: 23
  campos, suma de `maxLength` 601 000 + llaves, comillas y nulos; los `pattern` de fecha y uuid son todos acotados) y
  2 MiB lo cubre con tildes (2 bytes). NO lo cubre en el caso extremo de texto todo en emojis (4 bytes por carácter:
  ~2,4 MB) o caracteres de control escapados (`\u0001`, 6 bytes): un cuerpo válido para el esquema podría recibir 413.
  No es realista en un plan; queda anotado.

## 5. Justificación de los topes (revisada)

- **Por defecto 2 MiB**: ver H-7. Las 33 rutas JSON con tope por defecto caben (prueba de contrato, salida en §1).
- **Importación 24 641 536** = 5000×4096 + 500×8192 + 65 536 (comprobado con Python: igual). Con las medidas de H-6,
  un plan con el máximo de acciones y textos ~9 veces la paridad cabe. Por verificar: tamaño de un F14 real.
- **Histórico 51 200 000** = 50 000 × 1024. Los demo (`datos/demo/historico.json`) son 2568 filas en ARREGLOS de 177
  bytes de media; con las 21 llaves de `FilaHistoricoEntrada` (342 bytes de llaves por fila) da ~580 bytes por fila
  (el implementador midió 658). 3568 registros ≈ 2,07-2,35 MB: **más que el tope por defecto (2 097 152)**, por eso
  hace falta el tope propio, y caben con margen ~22-25 veces (con 3568 filas cada una puede pesar hasta 14 349 bytes).
  Por verificar: largo real de `asunto`/`observaciones` en los Excel reales (no se usaron datos reales).
- **Word 5 MiB, PDF 10 MiB (avances y cierre), archivo 50 MiB**: son los mismos topes que ya tenían
  (`TAMANO_MAXIMO_*`), con los mismos mensajes; la lectura por partes de cada ruta sigue como segunda barrera.

## 6. Cambio visible: 413 en vez de 401/403 en las 4 rutas binarias

Aceptable. El 413 solo dice el tope (el mismo mensaje que ya mostraba la 3.0, p. ej. «El PDF supera los 10 MB»); no
revela si el recurso existe (el id de la ruta no se consulta), ni el rol, ni datos. Un cliente sin sesión con un
cuerpo dentro del tope sigue recibiendo 401/403 (comprobado: histórico 3 MB → 401). Lo que gana: sin sesión ya no se
hace leer el archivo entero.

## 7. Mutaciones del validador (distintas de M1-M5; cada una restaurada con `git checkout`; `git status` limpio)

Sobre las 58 pruebas del implementador (`test_tope_cuerpo.py` + `test_topes_cuerpo.py`) y las nuevas del validador:

| Mutación | Originales | Nuevas del validador |
|---|---|---|
| V1 `declarado > tope` → `>=` | 1 failed | 6 passed |
| V2 sin la revisión al pedir el trozo siguiente (`tope_cuerpo.py:154-155`) | **58 passed (viva)** | 6 passed (viva) → con la prueba agregada después: **1 failed** |
| V3 `_ruta_de` ignora `root_path` | **58 passed (viva)** | **1 failed** |
| V4 la tabla ignora el método | 3 failed | 1 failed |
| V5 tope por FUERA del registro y del CORS | 5 failed | 1 failed |
| V6 (= M2) sin cortar al contar el trozo | 1 failed (débil, como dijo el implementador) | **3 failed** (refuerzo) |
| V7 cuenta solo los trozos con `more_body` | 1 failed | 3 failed |

Pruebas agregadas (`backend/tests/unit/test_tope_cuerpo_validacion.py`, 7): un solo trozo final mayor que el tope sin
`Content-Length` (refuerza M2/V6); el último trozo cruza por 1 byte; `root_path` conserva el tope propio (mata V3);
el tope va por método; `Content-Length` con dígitos no ASCII (H-1); configuración con dígitos no ASCII (H-1); una app
que se traga el 413 y vuelve a pedir el cuerpo no recibe un trozo más (mata V2).

## 8. Por verificar

- Tamaño de un plan F14 real y de una carga del histórico real (largo de textos); no se usaron datos reales.
- Tope del proxy de DATIC (`client_max_body_size` de nginx, 1 MB por defecto) frente a esta tabla (§22.5).
- Cómo muestra la 3.0 un 413 cuando el navegador no alcanza a leer la respuesta (con `fetch` y cuerpos grandes sin
  `Expect`, el servidor cierra la conexión tras responder; curl la leyó bien, un navegador no se probó).
- `causa_detalle` sin tope en su esquema (§22.5, sigue abierto).
