# Validación independiente · Auditoría DATIC del bloque C (`AUDITORIA_DATIC_BLOQUE_C.md`)

> **Fecha:** 8-dic-2026 · **Validador:** agente aparte (no escribió la auditoría) · **Rama revisada:** `docs/auditoria-datic-bloque-c`
> en `6eef8d6` (base `origin/main` `c261bed`). **Alcance:** hallazgos AD-27 a AD-42, §2 (salidas), §4 (hallazgos viejos), §5 y §6.
> **Regla:** cada afirmación lleva `archivo:línea` leída en esta tarea o la salida real de un comando de esta tarea; lo no
> comprobado dice «por verificar». No se tocó código ni Supabase; no se unió nada a `main`.

## Veredicto: **APROBADO CON CORRECCIONES**

Los números clave se reprodujeron (85 rutas, 85 filas, 39 rutas con cuerpo = 35 JSON + 4 archivo) y las citas son, en su
inmensa mayoría, exactas. Se hallaron **9 errores menores** (un nombre de función, un conteo, una lista de referencias
equivocada, un estado de plan, etc.); ninguno cambia una severidad ni una conclusión. Todos quedaron corregidos en
`AUDITORIA_DATIC_BLOQUE_C.md` (sección «Correcciones hechas»).

## 1. Recálculo de cifras (salida real de un script de `node`)

Script en la carpeta temporal (no en el repositorio): lee `backend/openapi.json` y extrae con una expresión regular los
`FilaMatriz("MÉTODO", "ruta"` de `backend/tests/permisos/matriz_esperada.py`.

| Dato de la auditoría | Salida real | Resultado |
|---|---|---|
| 85 operaciones en `openapi.json` | `ops 85` | Confirmado |
| 85 filas únicas en la matriz | `matriz 85 85` | Confirmado |
| Sin sobrantes ni faltantes | `solo openapi []` · `solo matriz []` | Confirmado |
| 39 rutas con cuerpo = 35 JSON + 4 crudo | `cuerpo 39 json 35 otros 4` (plantilla `PUT …/dependencias/{id}/plantilla` docx; `POST …/acciones/{id}/avances` pdf; `POST /planes/documentos` `*/*`; `POST …/requerimientos/{id}/cierre` pdf) | Confirmado |
| AD-32: 0 operaciones declaran 401/403/404/409/429/503, 0 `problem+json`, 55 con 422, sin `securitySchemes` | `declaran 401-503 0 con 422 55 problem+json 0 securitySchemes false` | Confirmado |
| 85 filas y la prueba de integración recorre las mismas | `tests/permisos/test_matriz_endpoint_rol.py:3-5` y `tests/integracion/test_matriz_endpoint_rol_bd.py:41` (`parametrize("fila", MATRIZ…)`) | Confirmado |
| `git diff --stat a87b46a c261bed -- backend supabase` vacío | `0` líneas (también con `.github`) | Confirmado |

Ejecución corta propia (`TestClient` con el entorno `uv` de otra rama, mismo código; bajo el candado del equipo; sin la suite
completa): cuerpo `{esto no es json` sin sesión a `/planes/importaciones`, `/sistema/errores`, `/requerimientos` y
`/historico/cargas` → **422 `datos_invalidos`** en las cuatro; cuerpo de 5 MB a `/sistema/errores` sin sesión → 401 en 0,031 s
(solo confirma que no hay 413; la medición de 50 MB con uvicorn real **no se repitió**); ruta inexistente → `'detail': 'Not Found'`
(AD-41 confirmado); `/salud` sin cabeceras de seguridad (solo `content-length`, `content-type`, `vary`, `x-request-id`).
**No se repitieron:** las 2796 pruebas (por indicación, no se corre la suite completa), las mediciones con uvicorn y las
ejecuciones de GitHub (la API pública respondió «rate limit exceeded» y no hay `gh`): ese renglón de §2 queda **por verificar**
en lo que toca al estado de los trabajos de Actions; lo que sí se confirmó es que el código de `backend/` y `.github/` es idéntico entre
`a87b46a` y `c261bed`.

## 2. Hallazgo por hallazgo

| Id | Veredicto | Fuente leída / observación |
|---|---|---|
| AD-27 (Alta) | **Confirmado, con corrección** | `main.py:173-181` (confirmado: `app.add_middleware` de CORS y de `MiddlewareRegistro`, sin tope de cuerpo); `grep content-length` en `src/` da exactamente 3 sitios: `modules/catalogos/api/rutas.py:270`, `modules/planes/api/rutas_avances_documentos.py:121`, `modules/requerimientos/api/rutas.py:188`. **Error:** la copia de requerimientos no se llama `_cuerpo_con_limite` sino `_pdf_con_limite` (`rutas.py:186`); corregido. Las tres cubren 4 rutas crudas (plantilla, cierre, avances, documentos) = las 4 de `openapi.json`. Topes: `MAX_HALLAZGOS = 500`, `MAX_ACCIONES_POR_HALLAZGO = 200` (`planes/dominio/parte4.py:136-137`, usados en `esquemas_parte4.py:86` y `:127`), `LARGO_TEXTO = 50_000` (`esquemas_escritura.py:22`), total de 5000 revisado en `revisar_carga` tras el análisis (`aplicacion/parte4.py:47`; `dominio/parte4.py:161`). Origen O2: `DISENO_BACKEND.md:1463-1467` y H-V2: `VALIDACION_B36_PARTE4.md:145-150` leídos y coinciden. 422 sin sesión reproducido (§1). Severidad Alta: razonable |
| AD-28 (Alta) | **Confirmado, con correcciones** | `INSTALACION_SERVIDOR.md:3-4` («Estado: bloque A… solo responde que está vivo»), `:11-13` («no se conecta a Supabase ni a PostgreSQL»), `:143` (`/salud/lista` «aún no existe… bloque B»), `:174-181` («Bloque C», B-23 «depende de P-01»), proxy de ejemplo `:107-114` sin tope: todo exacto. `backend/README.md:3` («Bloques A y B (parte 1)») y `:40` («vacío»), `pyproject.toml:3-4` (`0.1.0`, «bloque A…»): exactos. **Errores:** (1) las `CE_AUTH_*` de ajuste son **9** (emisor, audiencia, JWKS_URL, algoritmos, intervalo, edad máxima, espera mínima, tolerancia, caché de respaldo; `.env.example:50-64`), no 10; (2) la tabla de variables empieza en `:32`, no `:31`; (3) la guía no «describe otro sistema»: sí trae `CE_AUTH_MODO` (`:39`), `CE_ALMACEN_MODO` (`:38`) y `CE_BD_URL` (`:42`) y remite a `.env.example` para el resto; está desactualizada en parte. Corregidos. Verificado: 19 variables `CE_*` en `core/*.py` (20 coincidencias incluyen el prefijo suelto `"CE_"`), `CE_FUNCIONES_MODO` y las 9 `CE_AUTH_*` con 0 apariciones en la guía y 1 en `.env.example`. Severidad Alta con «Bloquea: Cita»: aceptable (es documentación, pero DATIC la lee primero) |
| AD-29 (Alta) | **Confirmado, con precisión** | `PLAN_CONSTRUCCION.md:293` (B-41 «Secreto sin crear»), `:295` (B-43 `[~]` «sin correr»), `:296` (B-44 `[B]`); `PREGUNTAS_ABIERTAS.md:34` (P-26): las pendientes son (2) `iss`/`aud`, (3) clave en espera y (4) `GET /auth/v1/user`, no solo «iss/aud»; corregido. `VALIDACION_B34_B35.md:172-183` y `VALIDACION_B37.md:119-125` no se releyeron línea por línea: **por verificar** |
| AD-30 (Alta para E) | **Confirmado, con corrección** | `PLAN_CONSTRUCCION.md:310-317`: B-50, B-51, B-52, B-53, B-54, B-55, B-55b `[ ]`; **B-53b es `[E]`** (no `[ ]`); corregido. `PREGUNTAS_ABIERTAS.md:30-33` (P-22 a P-25: «por diseñar/por definir») exacto |
| AD-31 (Media) | **Confirmado** | `main.py:79` (docstring «`/salud/lista` llega con el bloque B»); `grep salud/lista` en `PLAN_CONSTRUCCION.md` sin resultados (ningún paso la crea); `Dockerfile:36-37` HEALTHCHECK solo `/salud`; `PREGUNTAS_ABIERTAS.md:19` (P-12) |
| AD-32 (Media) | **Confirmado** | Cifras en §1; `core/errores.py:153-162` (422 con `errores: [{campo, tipo}]`, `respuesta_problema`) |
| AD-33 (Media) | **Confirmado** | `isoformat()` en `actividad/…/repositorio_bd.py:61`, `auditoria/…:29`, `cruces/…:39`, `requerimientos/…:76`, `sistema/…:74`; `planes/dominio/modelos.py:59-68` (`marca_como_postgresql`); `DISENO_BACKEND.md:1557-1561` («se reporta para decidir»). Nota: `historico` (`:58`) y `requerimientos` (`:69`) usan `isoformat()` solo para fechas sin hora, sin efecto |
| AD-34 (Media) | **Confirmado, con ajuste de línea** | `rutas_avances_documentos.py:164-167` (`descripcion` con `LARGO_TEXTO = 2000`, definido en `:69` de ese archivo, distinto del 50 000 de `esquemas_escritura.py`), `:210-215`; `requerimientos/api/rutas.py:212-213` (`orfeo`, `fecha`); `B36_PLANES.md:263-265` (formato aplazado a B-44). «No registra la consulta» está en `INSTALACION_SERVIDOR.md:150-151` (la auditoría decía `:151`); corregido. La parte del proxy está marcada «por confirmar», bien |
| AD-35 (Media) | **Confirmado, con precisión** | `DISENO_BACKEND.md:1456-1461` (O1) leído; `grep advisory` halla `01_schema.sql:188`, `41_auditoria_oculta_celular.sql:119` y el instalador generado `00_instalar_todo.sql` (que la auditoría no nombró; corregido); `16_carga_excel.sql` sin candado. `main.py:165` (limitadores por copia) |
| AD-36 (Media) | **Confirmado** | Limitadores en `auditoria/api/rutas.py:65-67` (usado `:106`), `historico/api/rutas.py:161-163` (`:222`), `sistema/api/rutas.py:195-196` (dos usos, `:273` y `:313`) = 4 rutas; `grep limitador` en `modules/planes` sin resultados |
| AD-37 (Media) | **Confirmado, con precisión** | `no-store` solo en `cuentas/api/rutas.py:36` y `sistema/api/rutas.py:60`; sin HSTS/CSP. **Precisión:** `X-Content-Type-Options: nosniff` sí existe en una ruta (descarga de documentos, `planes/api/rutas_avances_documentos.py:142`); lo que falta es el global; anotado. `Dockerfile:40` (`CMD` sin `--no-server-header`) |
| AD-38 (Baja) | **Confirmado** | `main.py:89` (`crear_pool(config.bd_url)`), `core/bd.py:84-85` (`min_size=1`, `max_size=10`), P-06 `PREGUNTAS_ABIERTAS.md:13` |
| AD-39 (Baja) | **Confirmado** | `soportes_almacen.py:29-32` (advertencia `soporte_sin_borrar`, «no hay política de borrado»), `archivos_almacen.py:47-53` (`archivo_de_planes_sin_borrar`), `DISENO_BACKEND.md:1540` |
| AD-40 (Baja) | **Confirmado** | `openapi.json` trae `/planes/acc`, `/planes/hall`, `/planes/tras`, `/planes/plan` junto a `/planes/acciones/{id}/avances` y `/planes/hallazgos/{id}/envio`; `PREGUNTAS_ABIERTAS.md:10` (P-03 «rutas por contrato») |
| AD-41 (Baja) | **Confirmado** | `404 … 'detail': 'Not Found'` reproducido (§1); AD-25 sigue abierto en `AUDITORIA_DATIC.md` |
| AD-42 (Baja) | **Confirmado, con corrección en §6** | Los 8 archivos existen en `docs/backend/`; `SCRIPT_48.md:3-4` dice «sin validar… sin ejecutar» y las instrucciones del proyecto (CLAUDE.md, «SCRIPT 48») dicen validado y ejecutado el 7-dic. **Error en la lista de referencias de §6:** `GUIA_PRUEBA_REAL_B41.md`, `PLAN_CONSTRUCCION.md`, `DOCUMENTO_DATIC.md` y `VALIDACION_PR_135.md` solo citan `VALIDACION_SCRIPT_37.md` (que se queda), no los 7 movidos (`grep` de esta tarea); corregido. Los demás (docs/datic/…, docs/presentacion/…, `supabase/README.md`, `47_*.sql`, `48_*.sql`, `consultas/deshacer_47/48.sql`, `tests/*-47/48.test.mjs`, `00_instalar_todo.sql`) sí aparecen en el `grep` |

**Numeración:** `grep -rhoE "AD-[0-9]+" docs CLAUDE.md` da AD-1 a AD-26 en la ronda 1 (`AUDITORIA_DATIC.md:71-96`) y AD-27 a AD-42 solo en
el documento nuevo; no hay choques ni saltos. F-1 a F-8 no se renumeran. La continuidad declarada (`AUDITORIA_DATIC_BLOQUE_C.md:6`) es correcta.

## 3. Estado dado a hallazgos viejos (§4 de la auditoría)

| Id | Estado según la auditoría | Veredicto | Fuente |
|---|---|---|---|
| AD-1 | Cerrado | **Correcto, con corrección** del «12 módulos»: `modules/` tiene 11 carpetas (actividad, auditoria, catalogos, cruces, cuentas, directorio, historico, identidad, planes, requerimientos, sistema) más `/salud` en `main.py:69-72`; 13 routers en `main.py:183-195`. Corregido | `ls modules`, `main.py:183-195` |
| AD-2 | Cerrado en código | Correcto | `PLAN_CONSTRUCCION.md:80` (B-23 `[x]`, validado el 5-dic), `.env.example:48` (`# CE_AUTH_MODO=apagado`) |
| AD-3 | Cerrado en código | Correcto | `main.py:88-90` (`crear_pool` si hay `CE_BD_URL`) |
| AD-7 | Parcial | Correcto | 4 rutas con limitador; importación sin él (ver AD-36) |
| AD-8 | Abierto | Correcto | `grep` de HSTS/`nosniff`/CSP en `backend/src` y `Dockerfile`: solo `rutas_avances_documentos.py:142` |
| AD-9 | Abierto | Correcto | `.github/` solo contiene `workflows/`; `find` sin `dependabot*`; `grep -i` de pip-audit/trivy/codeql/dependabot/grype/npm audit en `.github` sin resultados |
| AD-12 | Abierto | Correcto | `PLAN_CONSTRUCCION.md:79` (B-22c `[~]`) |
| AD-15 / P-16 | Por verificar | Correcto (prudente) | `PREGUNTAS_ABIERTAS.md:23`; las instrucciones del proyecto dan por resuelta `pm_revisar_avance` (PR #101) pero no una comparación nueva de las 5 funciones |
| AD-16 | Parcial | Correcto | `PLAN_CONSTRUCCION.md:286` (B-38 `[x]`, «P-09 sigue abierta») |
| AD-20 | Abierto | Correcto | `grep -c cov backend/pyproject.toml` = 0 |
| AD-21 | Abierto | Correcto | `git ls-files`: ningún `LICENSE` en la raíz (solo `vendor/web/…LICENSE.txt`, `pdfjs-LICENSE.txt`, `LICENCIAS-TERCEROS.md`) |
| F-7 | Parcial | Correcto | `git ls-files`: `SECURITY.md` existe; ningún `CODEOWNERS` |

## 4. Correcciones hechas en `AUDITORIA_DATIC_BLOQUE_C.md`

1. AD-27: nombre real de la tercera copia (`_pdf_con_limite`, `requerimientos/api/rutas.py:186-196`).
2. AD-28: 9 (no 10) variables `CE_AUTH_*` de ajuste; tabla desde `:32`; la guía está desactualizada en parte (sí trae `CE_AUTH_MODO`, `CE_ALMACEN_MODO`, `CE_BD_URL`).
3. AD-29: P-26 (2), (3) y (4) pendientes (no solo `iss`/`aud`).
4. AD-30: B-53b es `[E]`, no `[ ]`.
5. AD-34: «no registra la consulta» en `INSTALACION_SERVIDOR.md:150-151`.
6. AD-35: el `grep advisory` también halla `00_instalar_todo.sql` (generado).
7. AD-37: `nosniff` ya existe en la descarga de documentos (`rutas_avances_documentos.py:142`); falta el global.
8. §4 AD-1: «11 módulos más `/salud` (13 routers)» en lugar de «12 módulos».
9. §6: lista de referencias a ajustar sin los cuatro documentos que solo citan `VALIDACION_SCRIPT_37.md`, y con los documentos movidos que se citan entre sí.

## 5. Por verificar (no resuelto aquí)

1. `2796 passed, 4 skipped, 9 xfailed` y la medición de 50 MB con uvicorn real: no se repitieron (poca memoria; solo una ejecución corta con `TestClient`).
2. Estado de los trabajos de GitHub Actions para `a87b46a` y `c261bed`: la API pública devolvió «rate limit exceeded» y no hay `gh` en el equipo.
3. `VALIDACION_B34_B35.md:172-183` y `VALIDACION_B37.md:119-125` (citados en AD-29): no se releyeron.
4. Que el 11-dic el proxy de DATIC registre o no la dirección completa (AD-34): depende de DATIC.
