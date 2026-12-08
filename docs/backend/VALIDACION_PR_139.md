# Validación del PR #139 · `/salud/lista`, cabeceras de seguridad, errores en español (AD-31, AD-37, AD-41; H-2 a H-4 del PR #138)

Validador independiente (no lo construyó), 8-dic-2026. Rama validada `fix/backend-auditoria-c-medios` (cabeza `0dd5bb1`,
sale de main `63063e3`); rama del validador `validar/pr-139` (worktree `pruebas-ramas/validar-139`). Windows, uv,
PostgreSQL portátil 54329 con `CE_EXIGIR_BD=1`, pruebas pesadas con el candado. Sin tocar `frontend/`, `src/`,
`supabase/` ni Supabase.

## Veredicto: **APROBADO CON CORRECCIONES**

El código del implementador hace lo que dice y sus pruebas detectan 10 de 11 mutaciones propias. Se corrigió un hallazgo
medio (H-V1: `/salud/lista`, pública, podía ocupar TODO el pool de conexiones y dar falsos 503) y la prueba que faltaba
para la mutación sobreviviente (V10), más citas de línea desfasadas en la documentación. Con las correcciones, todas
las comprobaciones pasan (salidas abajo).

## 1. Salidas reales (código del implementador, `0dd5bb1`)

| Comprobación | Salida |
| --- | --- |
| `uv sync --locked` | sin cambios (`+ uvicorn==0.55.0` instalado en el entorno del worktree) |
| `ruff check` | `All checks passed!` |
| `ruff format --check` | `251 files already formatted` (el implementador escribió 250; diferencia sin efecto) |
| `mypy` | `Success: no issues found in 250 source files` |
| `lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `openapi --revisar` | `openapi.json está al día.` |
| `esquema_conocido --revisar` | `core/esquema_conocido.py está al día con supabase/huella_esquema.json.` |
| Recuento con node sobre `paths` de `backend/openapi.json` | rama: **70 rutas, 86 operaciones**; `origin/main`: 69 y 85 (coincide con §23 e INSTALACION §1) |
| `pytest tests/unit tests/contrato tests/permisos` | `2900 passed, 4 skipped, 9 xfailed in 241.55s` (4 omitidas: `test_flujo_prueba_real.py:86`, «se ejecuta con bash») |
| Integración (`test_salud_lista_bd`, `test_matriz_endpoint_rol_bd`, `test_planes_avances_api`, `test_catalogos_api`, `test_requerimientos_api`) | `180 passed in 289.86s` |

### 1.1 uvicorn real (`CE_ENTORNO=produccion`, `--no-server-header`, puerto 8765; script del validador en la carpeta temporal)

Sin `CE_BD_URL` y con `CE_BD_URL` de `ce_app` sobre una base ficticia creada con `tests/integracion/preparar_bd.py`
(y borrada al final). En las dos pasadas, las 7 respuestas traen `x-content-type-options: nosniff`,
`referrer-policy: no-referrer`, `cache-control: no-store` (una vez cada una) y **ninguna** trae `server`:

| Petición | Sin base | Con base |
| --- | --- | --- |
| `GET /salud` | 200 `{"estado":"ok","version":"0.1.0"}` | 200 igual |
| `GET /salud/lista` | 200 `{"estado":"lista","base":"no_configurada"}` | 200 `{"estado":"lista","base":"ok"}` |
| `GET /no/existe` | 404 `title «No encontrado»`, `detail «La dirección solicitada no existe.»` | igual |
| `DELETE /salud` | 405 `title «Método no permitido»`, `allow: GET` | igual |
| `POST /api/v1/catalogos/entes` con 3 000 000 bytes | 413 `title «Contenido demasiado grande»` | igual |
| `GET /api/v1/identidad/yo` sin sesión | 401 `title «No autenticado»` | igual |
| `OPTIONS /salud` (preflight CORS) | 200 | igual |

### 1.2 Carga sobre `/salud/lista` (código del implementador) → hallazgo H-V1

Ráfagas de peticiones simultáneas sin sesión; conexiones contadas en `pg_stat_activity` (`application_name =
'control-entes-backend'`) cada 10 ms:

```
  50 simultáneas: códigos {200: 50}; total 2.59s; mediana 419 ms; p95 1861 ms; máx 2024 ms; conexiones del backend máx 10
  200 simultáneas: códigos {200: 200}; total 2.50s; mediana 1698 ms; p95 2136 ms; máx 2476 ms; conexiones del backend máx 10
  1000 simultáneas: códigos {200: 739, 503: 261}; total 7.01s; mediana 4713 ms; p95 5225 ms; máx 5781 ms; conexiones del backend máx 10
  tras la ráfaga: GET /salud/lista: 200 {"estado":"lista","base":"ok"}
```

Ya con 50 peticiones la ruta pública ocupa las 10 conexiones del pool (`core/bd.py:85-86`, máximo 10); con 1000 da 261
**falsos** 503 con la base sana. Efectos: (a) cualquiera sin sesión deja sin conexiones a los usuarios reales mientras
dure la ráfaga (sus rutas esperan conexión y pueden responder 503 por `BdNoDisponible`, `core/bd.py:116-120`); (b) el
proxy o el monitor sacarían del reparto una copia sana. Es la ÚNICA ruta sin sesión que llega a la base (las demás se
rechazan antes con 401, `core/permisos.py`).

## 2. Hallazgos

| # | Gravedad | Hallazgo | Estado |
| --- | --- | --- | --- |
| H-V1 | **Media** | `/salud/lista` pública toma una conexión por petición (§1.2) | **Corregido por el validador**: `core/bd.py:159-190` `PruebaDeLaBaseCompartida` (una sola prueba en curso; las simultáneas esperan la misma, con `asyncio.shield` para que un cliente que se va no la cancele; el resultado vale 1 s); `main.py:115-116` y `:205-206`. 4 pruebas nuevas en `tests/contrato/test_salud_lista.py` |
| H-V2 | Baja | Mutación V10 sobrevivía: `la_base_responde` devolvía `True` aunque `select 1` no diera 1 | **Corregido**: prueba `test_una_respuesta_distinta_de_1_no_es_lista` |
| H-V3 | Baja (documentación) | Citas de línea desfasadas por las 36 líneas nuevas de `main.py`: en INSTALACION_SERVIDOR.md 15 citas (`main.py:226-233`, `:203-207` ×2, `183-195`, `197-199`, `:76`, `210-213`, `229-230`, `88-89`, `102-109`, `112-118`, `143-145`, `210-223`, `93-115`, `222-223`) y `core/bd.py:84-85` (ahora 85-86); `core/bd.py:136-162` no existe (el archivo tenía 156 líneas); DISENO §23 `rutas_avances_documentos.py:143` (es `:144`) y DISENO:1460 `Dockerfile:40` (el `CMD` ahora es `:41`). Varias ya estaban desfasadas en main | **Corregidas** con las líneas de esta rama (grep -n) |
| H-V4 | Baja (opinión, sin cambio) | `no_configurada` responde **200** | Ver §3. Se deja como decidió el implementador; recomendación para el coordinador |

No se halló filtración de versión, errores ni datos en `/salud/lista` (cuerpo con solo `estado` y `base`; el registro
anota solo el tipo de la excepción: `core/bd.py:154-156`, prueba `test_la_falla_se_registra_sin_el_mensaje`).

## 3. Opiniones pedidas

- **`no_configurada`: ¿200 o 503?** El argumento del implementador es cierto (arrancar sin base está admitido,
  `main.py:11-13`, y `Config` no exige `CE_BD_URL` en producción, `core/config.py:151`). Pero «listo» significa «puede
  atender»: sin base casi todas las rutas responden 503, y la mayoría de los balanceadores (comprobación de salud por
  código) solo miran el código, no el cuerpo. La guía ya dice que «solo `base = "ok"` es listo para producción»
  (INSTALACION §7). **Recomendación**: 503 en `produccion` (200 en `desarrollo`/`prueba`), o que DATIC configure el
  monitor leyendo el cuerpo. No bloquea: hoy no hay proxy ni monitor (B-53 sin hacer). Queda para decisión del
  coordinador; no se cambió.
- **`HEALTHCHECK` en `/salud`**: correcto. «Vivo» no debe depender de la base: si la base cae, reiniciar el contenedor
  no arregla nada (INSTALACION §7). Además la prueba de la base tarda hasta 2 s y el `HEALTHCHECK` tiene `timeout=3`
  en `urlopen` (`Dockerfile:37`).
- **Sin HSTS ni CSP**: justificado. El contenedor escucha HTTP (`Dockerfile:35`, `:41`) y HSTS solo vale sobre HTTPS:
  va en el proxy (INSTALACION §7.1 trae el ejemplo de nginx). CSP: el backend responde JSON y descargas con
  `Content-Disposition: attachment` y `nosniff`; `/docs` (solo fuera de producción) carga Swagger del CDN
  (`fastapi/openapi/docs.py:79`, versión instalada). Mejora opcional, no exigible: `Content-Security-Policy:
  default-src 'none'; frame-ancestors 'none'` solo en producción (donde `/docs` no existe).
- **Cambio en `tests/integracion/test_planes_avances_api.py:633`**: legítimo. Esperaba el texto por defecto de
  Starlette «Not Found», que AD-41 sustituye a propósito; sigue comprobando el 404 de una ruta manipulada (`..%2F..`).
- **H-4 / la 3.0**: `grep` de «demasiado grande», «Archivo demasiado» y «Not Found» en `frontend/src`: 0 resultados.
  Los `detail` de negocio no cambian (`test_el_titulo_del_413_sirve_para_archivos_y_para_json`).
- **Cabeceras de la ruta respetadas**: la descarga de documentos fija `nosniff` y `Content-Disposition`
  (`rutas_avances_documentos.py:144`); cuentas y sistema fijan `Cache-Control: no-store`
  (`modules/cuentas/api/rutas.py:36`, `modules/sistema/api/rutas.py:60`): la función compara sin mayúsculas y no
  duplica (mutación V1 detectada). El intermedio es el más externo de los del usuario; fuera de él solo queda el
  `ServerErrorMiddleware` de Starlette, al que no llega nada porque `MiddlewareRegistro` captura `Exception` y arma el
  500 (`core/registro.py:123-137`).

## 4. Mutaciones propias (distintas de M1-M10)

Aplicadas una a una con reemplazo exacto y restauradas (worktree limpio después: `git status --short` vacío).

| # | Mutación | Resultado |
| --- | --- | --- |
| V1 | nombres de cabecera comparados sin minúsculas | DETECTADA (`test_una_cabecera_que_fija_la_ruta_se_respeta_y_no_se_duplica`) |
| V2 | `except OSError` en vez de `Exception` en la prueba de la base | DETECTADA (integración `test_con_el_pool_cerrado_responde_503`; ninguna prueba unitaria la ve: `TimeoutError` es subclase de `OSError`) |
| V3 | `Content-Length` sin `strip()` | DETECTADA (`test_entero_de_content_length_solo_digitos_ascii[ 12 -12]`) |
| V4 | pool sin abrir con `CE_BD_URL` → «no_configurada» | DETECTADA (`test_con_base_configurada_pero_sin_pool_abierto_503`) |
| V5 | el 405 pierde `Allow` | DETECTADA (`test_metodo_no_permitido_405_en_espanol_y_con_allow`) |
| V6 | cabeceras solo en respuestas < 400 | DETECTADA (`test_toda_ruta_del_contrato_…[sin_sesion]`) |
| V7 | un 404 con detalle propio se sobrescribe | DETECTADA (`test_el_detalle_propio_de_una_ruta_no_se_cambia`) |
| V8 | 503 sin `Retry-After` | DETECTADA (`test_con_la_base_caida_503_sin_detalles`) |
| V9 | el 413 anota la dirección escrita en vez de la plantilla | DETECTADA (`test_el_413_por_content_length_registra_la_plantilla_de_la_ruta`) |
| V10 | la prueba de la base acepta cualquier valor | **SOBREVIVÍA** (`40 passed`) → prueba nueva (H-V2) |
| V11 | (sobre la corrección H-V1) la ruta prueba la base en cada petición | DETECTADA (`test_la_ruta_comparte_la_prueba_entre_peticiones_simultaneas`) |

## 5. Con las correcciones del validador

Salidas reales tras las correcciones (commit `a6834fc` y siguientes; mismas máquinas y candado):

- `ruff check` `All checks passed!`; `ruff format --check` `251 files already formatted`; `mypy` `Success: no issues
  found in 250 source files`; `lint-imports` `Contracts: 4 kept, 0 broken.`; `openapi --revisar` `openapi.json está
  al día.` (regenerado: solo cambia la descripción de `/salud/lista`).
- `pytest tests/unit tests/contrato tests/permisos`: `2904 passed, 4 skipped, 9 xfailed in 231.70s` (4 pruebas nuevas).
- Integración (los mismos 5 archivos): `180 passed in 291.16s`.
- uvicorn real, misma medición de §1.1 y §1.2: las 15 respuestas con las 3 cabeceras y 0 con `server`; ráfagas:

```
  50 simultáneas: códigos {200: 50}; total 0.33s; mediana 121 ms; p95 126 ms; máx 305 ms; conexiones del backend máx 1
  200 simultáneas: códigos {200: 200}; total 0.57s; mediana 444 ms; p95 470 ms; máx 474 ms; conexiones del backend máx 1
  1000 simultáneas: códigos {200: 1000}; total 8.35s; mediana 5436 ms; p95 6683 ms; máx 6775 ms; conexiones del backend máx 1
```

  De 10 conexiones a 1 y de 261 falsos 503 a 0. La demora con 1000 es del único proceso de uvicorn atendiendo 1000
  conexiones HTTP, no de la base (una sola conexión en uso).

## 6. Documentación revisada

- DISENO §23: exacta salvo las citas de H-V3 (corregidas) y sin H-V1 (agregado en §23.1). Marcada como validada.
- AUDITORIA_DATIC_BLOQUE_C.md: AD-31 (solo la base; JWKS, almacén y funciones siguen pendientes, bien dicho), AD-37
  (HSTS en el proxy) y AD-41 (AD-25 sigue abierto) y AD-8 en §4: textos correctos; cambiadas de «sin validar» a
  «validado» con referencia a este documento.
- INSTALACION_SERVIDOR.md §1, §5 (comando sin Docker con `--no-server-header`, `:179`), §7 y §7.1: exactas salvo las
  citas de H-V3 (corregidas); §7 agrega la prueba compartida.

## 7. Por verificar

- `/salud/lista` contra el pooler real de Supabase (`control-entes-prueba`, B-43): no se probó (solo PostgreSQL local).
- Comportamiento de un proxy real (HSTS, tope de cuerpo, comprobación de salud): depende de DATIC.
- La medición de carga es de un portátil con 1 proceso de uvicorn y base local; en el servidor de DATIC: por medir (B-44).
