# Rendimiento con volumen ×100 (B-44)

Rama `perf/b44-volumen-x100`. Meta de Erika: 240 usuarios a la vez y respuesta por pantalla con p95 < 2 s y 0 % de 5xx
(`docs/backend/PRUEBA_CARGA_B44.md` §6). Con el volumen de hoy (×1) y con ×10 ya se cumplía; con ×100 no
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
respuestas 4xx son la regla «Esta acción ya tiene un avance pendiente de validar» (esperadas, PRUEBA_CARGA_B44.md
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

Con ×100, lo único que no cumple es el histórico de supervisión: cada respuesta mide **117,7 MB** y la base tarda
~1,8 s en armarla sin carga (más con carga). El p95 de la pantalla «histórico» (2,067 s) lo ponen esas respuestas
(supervisión es el 6 % de los usuarios). Bajarlo de verdad exige **cambiar el contrato** de `GET /historico/radicados`
(hoy la lista completa, como la lee la 3.0: `frontend/src/datos/supabase/index.ts:530-560`, en páginas de 1000), por
ejemplo leer por vigencia o por páginas. Eso cambia la 3.0 y la paridad B-51, así que NO se hizo: queda para decisión
(por la regla del encargo, «si el contrato de alguna respuesta debe cambiar, documéntalo y detente»). Contexto: ×100
del histórico son 365 100 radicados; la Alcaldía tiene hoy 3651 (los 3 Excel reales suman 3568, CLAUDE.md).

Repetición del validador (`50283925242`, mismo código, `docs/backend/VALIDACION_PR_226.md` §7): de nuevo 0 respuestas
5xx, pero el p95 del histórico fue 2,758 s y el máximo 7,756 s. El p95 varía entre corridas (2,07-2,76 s) y el máximo
queda cerca del límite de 8 s por sentencia (`TIMEOUT_SENTENCIA_MS`, `backend/src/control_entes/core/contexto_bd.py:77`):
con ×100 el histórico de supervisión NO está «casi» resuelto; lo resuelve el cambio de contrato de arriba. Memoria
(medida por el validador, §4 de su informe): una respuesta de 117 MB sube el proceso a ~390 MB (el camino viejo,
~940 MB); en Render Starter (512 MB) no caben dos a la vez.

Por verificar: el tamaño de 117 MB también pesa en la red y en el navegador (la 3.0 hoy lee lo mismo desde Supabase);
la prueba de carga corre todo dentro del runner y no lo mide.
