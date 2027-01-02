# Rendimiento con volumen ×100 (B-44)

Rama `perf/b44-volumen-x100`. Meta de Erika: 240 usuarios a la vez y respuesta por pantalla con p95 < 2 s y 0 % de 5xx
(`docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §6). Con el volumen de hoy (×1) y con ×10 ya se cumplía; con ×100 no
(§8.2b de ese documento, corrida `48196552958`).

Todas las mediciones de este documento son de la **parte 2 (local)** del flujo «Backend · prueba de carga (B-44)»
(`.github/workflows/backend-carga.yml`): base PostgreSQL 17.12 desechable en el runner de GitHub (4 núcleos, 16 GB),
240 usuarios, rampa 60 s, meseta 300 s, **2 copias del backend (workers) y 20 conexiones por copia**. Volumen ×100 =
365 100 filas del histórico, 20 400 requerimientos, 300 planes, 10 000 notificaciones y 32 767 filas de auditoría.

## 1. Diagnóstico (con fuentes)

### 1.1 Síntoma

Corrida `48196552958` (main `ccf4d49`, 9-dic-2026) y su repetición `50265817273` (esta rama, `1c87a8e`, solo agrega la
medición): **todas** las pantallas lentas por igual, incluso las que no tocan tablas grandes (p. ej. «inicio»,
catálogos de 4 KB: p95 8,7 s y 13,1 s), 1667 y 1470 respuestas 5xx. La mediana era baja (0,4-1 s en la primera) y el
p95 muy alto: el servidor se **detenía a ratos**, no era una consulta lenta en particular.

Pruebas de que el bucle de eventos del backend quedaba bloqueado (registro de la corrida `48196552958`):

* decenas de `conexion_descartada … error_al_devolver … TimeoutError` con **la misma marca de tiempo** (p. ej. 7 a
  las 00:33:33.970 y 9 a las 00:33:46.082): son relojes de 5 s (`ESPERA_POR_CONEXION_S`,
  `backend/src/control_entes/core/contexto_bd.py:79`; asyncpg usa el mismo tiempo al devolver la conexión,
  `pool.py` `release` → `ch._timeout`) que vencen todos juntos cuando el bucle vuelve a correr;
* los 503 dicen «La base de datos no está disponible» (`core/bd.py:120-123`): no había conexión libre a tiempo;
* `QueryCanceledError` en `historico/radicados` (500): pasó el límite de 8 s por sentencia
  (`TIMEOUT_SENTENCIA_MS`, `core/contexto_bd.py:77`).

### 1.2 Causa: el costo en frío de cada ruta

Se agregó a la herramienta de carga una **calibración** (`backend/tests/carga/ejecutar.py`, `_calibrar`): antes de la
carga, una cuenta de supervisión y una de dependencia piden cada ruta de lectura 3 veces, una tras otra, y se anota el
tiempo y el TAMAÑO de la respuesta. Corrida `50265817273` (código de main, ×100):

| Rol | Petición | Bytes | Mediana s |
|---|---|---|---|
| admin | historico/radicados | **117 705 117** | **6,690** |
| admin | requerimientos (vigencia) | 5 244 726 | 0,174 |
| admin | planes/datos | 1 525 949 | 0,055 |
| admin | directorio/organismos | 2 131 | 0,090 |
| enlace | historico/radicados | 3 989 150 | 0,262 |
| (resto) | catálogos, identidad, actividad, auditoría, cruces, plan | ≤ 191 000 | ≤ 0,031 |

`GET /historico/radicados` entrega la lista COMPLETA (contrato de la 3.0, DISENO_BACKEND §8 «Paginación»;
`modules/historico/infraestructura/repositorio_bd.py`, docstring). Para supervisión son 365 100 filas y 117,7 MB. El
código armaba cada fila en Python tres veces (`FilaHistoricoBd` → `RadicadoHistorico` → `RadicadoRespuesta` de
pydantic) y luego el JSON: medido en el portátil con 36 510 filas, 0,28 s + 0,17 s + 0,28 s + 0,14 s. Todo eso corre
en el **bucle de eventos** de la copia del backend: mientras tanto esa copia no atiende a nadie. Con 14 de los 240
usuarios en supervisión (la herramienta reparte las 97 cuentas en orden: `ejecutar.py`, `_usuario`) y el peso del
histórico en la mezcla, el histórico de supervisión pedía más CPU que la que tienen las 2 copias. Las dependencias
(12 170 filas, 4 MB, 0,26 s cada vez) sumaban otra parte grande porque abren el histórico mucho más a menudo.

No era la base: con el script 49 las políticas ya son rápidas, el pico de conexiones activas fue 38 de 40 pero el
promedio 6,6, y la espera por candado (hasta 6) era de la auditoría de las escrituras, que se destrabó sola al quitar
el bloqueo (ver §3: 0 esperas después).

## 2. Cambios

1. **La lista del histórico se arma en PostgreSQL** (`modules/historico/infraestructura/repositorio_bd.py`,
   `_SQL_HISTORICO_JSON` y `leer_json`). Una consulta entrega UN texto con todas las filas ya en el JSON de
   `RadicadoHistorico` (`desde_base_de_datos` hecho en SQL: posición `i`, ente vacío o nulo = «—», `niv` nulo = vacío,
   `resp` y `opo` como números, fechas `AAAA-MM-DD`). Las filas con un cierre de la app que aplica
   (`aplicar_cierres`: llave `hist_key` y oportunidad «Sin respuesta (vencida)» o «Pendiente en término») van con una
   marca U+0001 en su lugar y llegan aparte; Python les aplica `aplicar_cierre` (días hábiles) y calcula la fecha de
   corte (`dominio/modelos.py`, `radicados_en_json`). La lectura de los cierres es la misma de antes
   (`_SQL_CIERRES`), en la misma transacción de solo lectura, y sus llaves van como parámetro. La consulta usa solo
   funciones de la lista blanca (`to_jsonb`, `concat`, `to_char`, `coalesce`, `string_agg`, `array_agg`,
   `row_number`, `max`); `revisar_sql` no le encuentra nada.
2. **Mismo contenido, mismo orden de claves.** La ruta (`modules/historico/api/rutas.py`, `radicados`) usa este camino
   solo cuando la política del asunto entrega el asunto COMPLETO a ese rol (`PoliticaAsunto.entrega_completo`,
   `shared/enmascarado.py`); si algún día se oculta (P-09), vuelve sola al camino fila por fila. El contrato OpenAPI no
   cambia (`response_model` igual; las pruebas de `tests/contrato` pasan).
3. **Herramienta de carga:** calibración en frío por ruta y rol (tiempo y bytes, en el JSON y en el resumen) y
   `analyze` después de cargar el volumen ficticio (`tests/carga/preparar_local.py`), como el autovacuum deja una base
   viva: sin estadísticas, PostgreSQL elegía planes que la base real no usaría (la primera versión de la consulta pasó
   el límite de 8 s en la calibración de la corrida `50269485479`).

Lo que se probó y se descartó (medido en el portátil con 365 100 filas, base local):

* armar la fila con `||` encadenado: 3,3 s contra 2,0 s con `concat` (cada `||` copia la fila);
* una ventana `sum() over` y un JOIN con `requerimientos` para partir la lista en tramos: obligaba a ordenar filas
  anchas en disco (y sin estadísticas pasaba de 180 s);
* una rama aparte por dependencia para usar el índice `idx_hist_org`: con 12 170 filas solo bajó de 321 a 257 ms
  (casi todo el costo es armar el JSON, no leer): no compensa la complejidad.

## 3. Resultados (GitHub Actions, 240 usuarios, 2 copias × 20 conexiones, 300 s)

| Corrida | Código | Volumen | p95 pantalla (peor) | Pantallas con p95 ≥ 2 s | 5xx (de cuántas) | Peticiones/s | Conexiones del backend máx. (activas máx.; promedio) | ¿Cumple? |
|---|---|---|---|---|---|---|---|---|
| 48196552958 | main `ccf4d49` | ×100 | 10,23 s (crear y cerrar) | 13 de 13 | 1667 de 14 760 | 48,18 | 40 (38; 6,62) | NO |
| 50265817273 | rama `1c87a8e` (solo medición) | ×100 | 17,20 s (crear y cerrar) | 13 de 13 | 1470 de 11 714 | 38,19 | 40 (27; 10,03) | NO |
| 50269485479 | rama `17bb12c` (1.ª versión) | ×100 | 5,94 s (histórico) | 4 de 13 | 50 de 18 432 (todas del histórico) | 60,07 | 40 (39; 22,7) | NO |
| **50274524130** | rama `cf56d9a` | ×100 | **2,067 s (histórico)** | **1 de 13** | **0 de 21 119** | **68,88** | 40 (18; 3,54) | NO (solo histórico) |
| **50274565408** | rama `cf56d9a` | ×1 | 0,051 s (crear y cerrar) | 0 | 0 de 21 821 | 71,24 | 27 (5; 0,36) | **SÍ** |
| 50276144688 | main `d740fa9` (comparación) | ×1 | 0,068 s (crear y cerrar) | 0 | 0 de 21 827 | 71,24 | 24 (3; 0,28) | **SÍ** |
| 50283925242 | rama `34e15e6` (repetición del validador, mismo código que `cf56d9a`) | ×100 | 2,758 s (histórico; máx. 7,756 s) | 1 de 13 | 0 de 20 803 | 67,82 | 40 (17; 3,83) | NO |

Costo en frío de `historico/radicados` (calibración, mediana de 3):

| Rol | Antes (`50265817273`) | Después (`50274524130`) | Bytes (iguales) |
|---|---|---|---|
| admin (×100) | 6,690 s | **1,778 s** | 117 705 117 |
| enlace (×100) | 0,262 s | **0,107 s** | 3 989 150 |
| admin (×1, `50274565408`) | — | 0,026 s | 1 162 475 |

Detalle por pantalla con ×100 después (`50274524130`): p95 actividad 0,189 s; auditoría 0,117; crear y cerrar
0,389; cruces 0,131; directorio 0,36; **histórico 2,067** (p50 0,219, p99 4,192, máx. 6,205); inicio 0,171; plan
0,154; planes 0,408; registrar acceso 0,129; reportar avance 0,17; requerimientos 0,219; supervisión 0,031. Las 111
respuestas 4xx son la regla «Esta acción ya tiene un avance pendiente de validar» (esperadas, `docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos)
§8.2). Cadena de auditoría íntegra antes y después en todas las corridas (lo exige la herramienta para dar la corrida
por válida).

### 3.1 ×1 en main con la misma configuración

Para comprobar que con el volumen de hoy no empeora, la misma configuración con el código de main (`d740fa9`, sin
este cambio ni el `analyze`), corrida `50276144688`, contra la rama (`50274565408`):

| Pantalla | p95 main | p95 rama |
|---|---|---|
| histórico | 0,023 s | 0,025 s |
| requerimientos | 0,013 s | 0,011 s |
| planes | 0,024 s | 0,020 s |
| inicio | 0,018 s | 0,015 s |
| crear y cerrar | 0,068 s | 0,051 s |
| peticiones/s | 71,24 | 71,24 |

Las diferencias son de milésimas y en los dos sentidos (ruido del runner): con ×1 no empeora. Costo en frío del
histórico de supervisión con ×1 en la rama: 0,026 s (1 162 475 bytes).

## 4. Lo que queda: el histórico completo de supervisión (contrato)

> Actualización: §5 agrega al backend la lectura por partes (vigencia y páginas, sin cambiar la respuesta sin
> parámetros). Con supervisión pidiendo por vigencia, ×100 y 240 usuarios cumple (corrida `50346883174`).

Con ×100, lo único que no cumple es el histórico de supervisión: cada respuesta mide **117,7 MB** y la base tarda
~1,8 s en armarla sin carga (más con carga). El p95 de la pantalla «histórico» (2,067 s) lo ponen esas respuestas
(supervisión es el 6 % de los usuarios). Bajarlo de verdad exige **cambiar el contrato** de `GET /historico/radicados`
(hoy la lista completa, como la lee la 3.0: `frontend/src/datos/supabase/index.ts:530-560`, en páginas de 1000), por
ejemplo leer por vigencia o por páginas. Eso cambia la 3.0 y la paridad B-51, así que NO se hizo: queda para decisión
(por la regla del encargo, «si el contrato de alguna respuesta debe cambiar, documéntalo y detente»). Contexto: ×100
del histórico son 365 100 radicados; la Alcaldía tiene hoy 3651 (los 3 Excel reales suman 3568, CLAUDE.md).

Repetición del validador (`50283925242`, mismo código, `docs/backend/VALIDACION_PR_226.md` (repositorio privado control-entes-documentos) §7): de nuevo 0 respuestas
5xx, pero el p95 del histórico fue 2,758 s y el máximo 7,756 s. El p95 varía entre corridas (2,07-2,76 s) y el máximo
queda cerca del límite de 8 s por sentencia (`TIMEOUT_SENTENCIA_MS`, `backend/src/control_entes/core/contexto_bd.py:77`):
con ×100 el histórico de supervisión NO está «casi» resuelto; lo resuelve el cambio de contrato de arriba. Memoria
(medida por el validador, §4 de su informe): una respuesta de 117 MB sube el proceso a ~390 MB (el camino viejo,
~940 MB); en Render Starter (512 MB) no caben dos a la vez.

Por verificar: el tamaño de 117 MB también pesa en la red y en el navegador (la 3.0 hoy lee lo mismo desde Supabase);
la prueba de carga corre todo dentro del runner y no lo mide.

## 5. Histórico por partes: vigencia y páginas (rama `perf/historico-por-vigencia`)

### 5.1 Qué cambia (aditivo; sin parámetros, la respuesta es la de siempre)

`GET /api/v1/historico/radicados` acepta tres parámetros **opcionales**: `vigencia` (año), `desde` (primera posición
`i` de la lista completa) y `limite` (1 a 100 000; por defecto 100 000). Sin ninguno de los tres la respuesta es la
lista completa de siempre (contrato de la 3.0, `frontend/src/datos/contratos/index.ts:159-160`), byte a byte. Con
alguno, la respuesta es una **parte exacta** de esa lista: las mismas filas, con la misma `i` y los mismos bytes; la
siguiente página empieza en la última `i` + 1; el `corte` es el de las filas de la parte (el de la lista completa es
el mayor de los cortes de sus partes).

* Ruta y parámetros: `backend/src/control_entes/modules/historico/api/rutas.py` (`LIMITE_MAXIMO`, `VigenciaParte`,
  `DesdeParte`, `LimiteParte` y la función `radicados`).
* Camino rápido (sin asunto que ocultar): `_SQL_HISTORICO_JSON_PARTE` en
  `backend/src/control_entes/modules/historico/infraestructura/repositorio_bd.py`. La fila se arma con el MISMO texto
  que `_SQL_HISTORICO_JSON` (lo vigila `backend/tests/unit/test_historico_partes.py`); una subconsulta numera todas las
  filas visibles por `id` (misma RLS, misma `i`) leyendo solo `id` y `vigencia`, se queda con las de la parte y solo
  esas se leen enteras (por la llave primaria) y se arman en JSON.
* Camino fila por fila (si algún día hay asunto que ocultar): `recortar` en
  `backend/src/control_entes/modules/historico/dominio/modelos.py`.
* Herramienta de carga: `--historico por-vigencia` (`backend/tests/carga/escenario.py`, `HISTORICO_POR_VIGENCIA`:
  supervisión pide `?vigencia=` del año en curso en la misma pantalla «historico», con el mismo peso; las dependencias
  siguen pidiendo su lista completa) y entrada `historico` en `.github/workflows/backend-carga.yml`.

**La 3.0 todavía NO usa estos parámetros**: lee el histórico directo de Supabase en páginas de 1000
(`frontend/src/datos/supabase/index.ts:711-741`). Que la pantalla del histórico de supervisión pida por vigencia es un
cambio de la 3.0 que va con la conexión al backend (bloque E), con su propia prueba y validación.

### 5.2 Pruebas (salida real, 18-dic-2026)

* Backend, en el equipo: `ruff check` «All checks passed!»; `ruff format --check` «294 files already formatted»;
  `mypy` «Success: no issues found in 293 source files»; `lint-imports` «Contracts: 4 kept, 0 broken»;
  `pytest tests/unit tests/contrato`: **3170 passed, 4 skipped, 9 xfailed** (incluye `test_historico_partes.py` y
  `test_carga_b44.py`).
* Integración con PostgreSQL 17.12 real (portátil, base desechable):
  `pytest tests/integracion/test_historico_api.py -k "partes or x100 or validador_226"` → **7 passed**:
  - `test_partes_unir_las_paginas_y_las_vigencias_da_la_lista_completa_byte_a_byte_por_rol`: para 6 roles (admin,
    alcalde, control interno, secretario y enlace de una dependencia, secretario de otra), con vigencias intercaladas
    por `id` y un cierre de la app, unir las páginas (límites 1, 2, 7, n−1, n, n+1) da el texto EXACTO de la lista
    completa; cada vigencia trae exactamente sus filas (misma `i`, mismos bytes) y juntas son la lista completa;
  - `test_partes_los_dos_caminos_dan_los_mismos_bytes_por_rol`: camino rápido y fila por fila, mismos bytes en 6
    pedidos por rol (incluidos `desde` más allá del final y una vigencia sin filas: `{"filas":[],"corte":""}`);
  - `test_partes_un_rol_no_ve_mas_filas_que_en_su_lista_completa`: una dependencia que pide cualquier posición o
    vigencia solo recibe filas de SU lista (la RLS se aplica igual);
  - y las 4 anteriores del PR #226 (`x100` y `validador_226`) siguen pasando.

### 5.3 EXPLAIN (ANALYZE, BUFFERS) con ×100 (base desechable local, 365 100 filas, 60 850 por vigencia 2021-2026)

Como `authenticated` con el usuario fijado igual que el backend (`set local role authenticated` y
`request.jwt.claims`), tiempos de la consulta sola (sin red):

| Pedido | Rol | Tiempo | Texto armado |
|---|---|---|---|
| Lista completa (antes) | alcalde | 4870 ms (EXPLAIN 4296 ms) | 116,54 MB |
| `desde=0&limite=100000` | alcalde | 1495 ms | 32,99 MB |
| `desde=300000&limite=100000` (última página) | alcalde | 1200 ms | 21,26 MB |
| `vigencia=2026` | alcalde | 1078 ms | 19,36 MB |
| `limite=1000` | alcalde | 166 ms | 0,32 MB |
| Lista completa | secretario | 315 ms | 3,94 MB |
| `vigencia=2026` | secretario | 132 ms | 0 filas (ver nota) |

Lo que muestra el plan:

* **El trabajo caro es proporcional a la parte**: el `join` con la llave primaria (`Index Scan using
  historico_requerimientos_pkey`) se ejecuta una vez por fila de la parte (`loops=1000` con `limite=1000`,
  `loops=100000` con 100 000) y el armado del JSON solo sobre esas filas. La lista completa ordena 365 100 filas
  anchas en disco (`external merge Disk: 65424kB`); la parte ordena solo `id` (`Disk: 4296kB`).
* **Lo que sí recorre entero**: la numeración (`WindowAgg` sobre `Seq Scan` de las ~10 000 páginas de la tabla, con la
  RLS) para saber la posición `i` de cada fila. Es inevitable con este contrato (la `i` es la posición en la lista
  completa del rol) y cuesta ~120-180 ms con ×100 (con ×1, por verificar). **No se agregó índice**: un índice no evita
  contar todas las filas visibles antes de la parte (la posición depende de la RLS de cada rol), y el costo dominante
  (armar el texto) ya es proporcional a la parte. Por eso NO hay script SQL nuevo (el siguiente libre sigue siendo el 59).
* Nota de los datos ficticios: `backend/tests/carga/sql/volumen_ficticio.sql` reparte el histórico con `2021 + (n % 6)`
  para la vigencia y `n % 30` para la dependencia; como 6 divide a 30, cada dependencia queda con UNA sola vigencia
  (por eso el secretario medido tiene 0 filas en 2026). No afecta la medición de supervisión; para una dependencia, la
  lista completa ya es pequeña (3,94 MB con ×100).

### 5.4 Medición en GitHub Actions: ×100, 240 usuarios, 2 copias × 20 conexiones, 300 s

| Corrida | Código | Histórico de supervisión | p95 histórico (máx.) | p95 peor pantalla | 5xx (de cuántas) | Peticiones/s | Conexiones del backend máx. (activas máx.; promedio) | ¿Cumple? |
|---|---|---|---|---|---|---|---|---|
| 50283925242 | rama `34e15e6` (antes; validador del #226) | lista completa (117,7 MB) | 2,758 s (7,756 s) | 2,758 s (histórico) | 0 de 20 803 | 67,82 | 40 (17; 3,83) | NO |
| **50346883174** | rama `560b31f` | **por vigencia** (19,55 MB) | **0,599 s (1,326 s)** | **0,599 s (histórico)** | **0 de 21 149** | **68,97** | 40 (9; 2,27) | **SÍ** |
| 50354697298 | rama `dedfb5b` (repetición del validador; mismo `backend/src` que `560b31f`) | por vigencia (19,55 MB) | 0,681 s (2,138 s) | 0,681 s (histórico) | 0 de 21 072 | 68,69 | 40 (20; 2,72) | SÍ |

p95 / máximo por pantalla en `50346883174`: actividad 0,086 / 0,265 s; auditoría 0,053 / 0,057; crear y cerrar
0,192 / 0,48; cruces 0,068 / 0,276; directorio 0,226 / 0,668; **histórico 0,599 / 1,326**; inicio 0,102 / 0,351;
plan 0,089 / 0,324; planes 0,251 / 0,713; registrar acceso 0,047 / 0,233; reportar avance 0,074 / 0,181;
requerimientos 0,163 / 0,466; supervisión 0,042 / 0,34. Por petición: el histórico por vigencia de supervisión
(86 peticiones) p95 1,062 s y máx. 1,326 s; la lista completa de las dependencias (1326) p95 0,375 s. En frío
(calibración, mediana de 3): admin lista completa 2,104 s (117 705 117 bytes), admin por vigencia **0,464 s**
(19 550 877 bytes), enlace 0,110 s. Las 89 respuestas 4xx son la regla «Esta acción ya tiene un avance pendiente de
validar» (esperadas). Cadena de auditoría íntegra antes (32 767) y después (33 831). En la corrida de referencia
`50283925242`, con la misma configuración, el resto de pantallas tuvo p95 de 0,103 a 0,422 s: no empeoran.

**Conclusión**: con ×100 y 240 usuarios el backend cumple la meta (p95 < 2 s y 0 % de 5xx en las 13 pantallas)
**si supervisión pide el histórico por vigencia**. La lista completa sigue disponible y con el mismo contenido para
quien la pida (la 3.0 de hoy), con el costo de §4.

### 5.5 Por verificar

* La memoria del proceso con una parte por vigencia ×100 (~20 MB) no se midió aquí (el validador del #226 midió
  ~390 MB con la lista completa).
* Que la 3.0 pida por vigencia (o por páginas) al conectarse al backend: cambio de la 3.0, aparte (bloque E).
* La carga corre dentro del runner: red y navegador no se miden (§4).
* Repetición del validador (`50354697298`, `docs/backend/VALIDACION_PR_228.md` (repositorio privado control-entes-documentos) §6): vuelve a CUMPLIR (0 5xx de
  21 072; histórico p95 0,681 s). Pero lo que vive SUPERVISIÓN es más lento que el p95 de la pantalla (que mezcla las
  1 304 listas completas de las dependencias, p95 0,529 s): su petición por vigencia (74) tuvo p95 **1,49 s** y máx.
  **2,138 s** (en `50346883174`: 1,062 / 1,326 s). Cumple el criterio por pantalla, con poco margen para supervisión;
  la variación entre corridas sigue (dos corridas no bastan para fijar el p95 de supervisión).

## 6. Lectura condicional: la 3.0 no vuelve a bajar lo que no cambió (paso a4 de `docs/backend/DIAGNOSTICO_CONEXION_18DIC.md` (repositorio privado control-entes-documentos))

### 6.1 Por qué no se pide por vigencia

Todas las pantallas que usan el histórico piden la misma lista completa y la comparten en memoria 5 minutos (llave
`['historico']`, `staleTime`); solo Actividad la pedía siempre de nuevo, dentro de su propia consulta
(`PantallaActividad.tsx:55`). Se revisó cuáles podrían mostrar sus cifras con una sola vigencia:

| Pantalla | Por qué necesita todas las vigencias |
|---|---|
| Centro de mando | tablero por ventanas de 3, 6 y 12 meses que cruzan el año (`mesesTablero`, `estadisticasVentana`) y alertas de cruces sobre toda la lista |
| Histórico, Cumplimiento, Informe | abren en «Todas las vigencias» (`INICIAL`, `useState('todas')`) |
| Expediente | tendencia mensual y vigencias con datos de toda la historia de la dependencia |
| Cruces | compara radicados entre años; usa la posición `i` de la lista completa como llave |
| Notificaciones, Cuentas, Cargar Excel | la lista de dependencias y la comparación con lo ya cargado |
| Actividad | solo cuenta pendientes de 2026, pero con la lista ya en memoria preguntar si cambió cuesta menos que bajar un año |

Pedir todas las vigencias por separado no ahorra nada. Lo que sí sobra es **armar y enviar otra vez la misma lista**: el
histórico solo cambia con una carga del Excel, un cierre en la app o una corrección en la base.

### 6.2 Qué se hizo

* **Backend** (`modules/historico`): la lista completa lleva `ETag`. Si el cliente la devuelve en `If-None-Match` y nada
  cambió para ese usuario, responde `304` sin cuerpo. Sin esa cabecera la respuesta es la de siempre, byte a byte. La
  etiqueta sale de qué filas ve el usuario y en qué versión (`id` y `xmin`, con su RLS: `_SQL_HUELLA`), de los cierres de
  la app y de la consulta que arma las filas. Con la misma etiqueta la base **no arma la lista**. Las partes (§5) y el
  camino con asunto oculto (P-09) no llevan etiqueta. `md5` entró a la lista blanca de SQL (inmutable, sin efectos).
* **3.0** (`datos/api/cliente.ts`, opción `condicional`; solo la usa `historico.radicados`): guarda la última lista en la
  memoria de la pestaña. Siempre pregunta, así que nunca muestra algo viejo. Nada va al disco (`no-store` en la petición
  y en la respuesta) y se borra al salir o al quedar sin sesión. Con el módulo apagado nada cambia: va directo a Supabase.
* **Sin cambios** en contratos, pantallas, cifras ni textos, ni script SQL.

### 6.3 Medición local (20-dic-2026, portátil, PostgreSQL 17.12, mediana de 60 peticiones seguidas, sin red ni TLS)

| Filas | Rol | Pedido | Bytes | CPU de Python | Tiempo total |
|---|---|---|---|---|---|
| 8.651 | admin | lista completa | 3.976.724 | 35,4 ms | 215,4 ms |
| 8.651 | admin | una vigencia (1.000 filas) | 460.088 | 11,5 ms | 39,1 ms |
| 8.651 | admin | **condicional, sin cambios (304)** | **0** | **8,1 ms** | **19,0 ms** |
| 8.651 | enlace | lista completa / 304 | 143.562 / 0 | 9,4 / 6,0 ms | 27,5 / 14,4 ms |
| 3.651 | admin | lista completa / 304 | 1.676.380 / 0 | 26,0 / 8,1 ms | 96,6 / 20,0 ms |

En la base, con 8.651 filas: armar la lista 174,9 ms; calcular la huella 11,8 ms (es lo que paga de más la primera
petición). Comprimir la respuesta en el backend se descartó: 62,5 ms más de CPU por lista (gzip 6), justo lo que escasea
en un servidor de 0,5 CPU; si conviene por la red, va en el intermediario. Los datos ficticios de esta medición pesan unos
460 bytes por fila; los de la carga contra Render, unos 346 (2.990.782 bytes / 8.651 filas).

Comprobado en Edge real sin ventana (dos orígenes locales, la misma petición de `cliente.ts`): el permiso previo (CORS)
acepta `If-None-Match`, la página lee el `ETag` y recibe el `304`. Cuesta un permiso previo más, sin cuerpo, porque la
petición lleva una cabecera nueva.

### 6.4 Alcance y lo que falta verificar

* **La primera lectura de cada sesión sigue siendo la lista completa** (y también al recargar la página). El ahorro es de
  ahí en adelante.
* La herramienta de carga, en modo `completo`, vuelve a bajar la lista cada vez y no imita a la 3.0. Se agregó
  `--historico condicional` (y la opción en `backend-carga.yml`): cada usuario virtual manda la etiqueta que recibió.
  **Medido el 20-dic-2026** contra Render con 8.651 filas y 240 usuarios (ejecución 50604892173): cumple, p95 peor 0,298 s;
  1.528 de 1.679 lecturas del histórico fueron 304. Alcance y límites en `docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §12.1.
* Por verificar: la causa exacta del p95 de 2,0-2,3 s en Render con la lista completa (CPU, red o base); aquí solo se
  midió el costo de cada petición. El cambio baja los tres.
