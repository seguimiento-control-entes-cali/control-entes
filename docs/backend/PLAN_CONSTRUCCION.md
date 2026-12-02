# Plan de construcción del backend · pasos pequeños

> **Qué es:** la lista de pasos B-01, B-02… para construir el backend según [DISENO_BACKEND.md](DISENO_BACKEND.md) y
> [CONVIVENCIA_SIN_RIESGO.md](CONVIVENCIA_SIN_RIESGO.md). Cada paso dice qué se hace, qué archivos toca, qué prueba lo
> demuestra, su riesgo y si necesita a Erika.
> **Fecha:** 1-dic-2026 · **Autor:** agente arquitecto (Claude).
> **Marcas** (las mismas de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:10-16`): `[ ]` pendiente · `[~]` hecho sin validar ·
> `[x]` validado por el agente validador · `[E]` le toca a Erika · `[B]` bloqueado.
> **Regla:** ningún paso está «listo» sin la salida real de su prueba, y lo valida otro agente (CLAUDE.md, regla NO ALUCINAR).

**Requisitos del entorno** (dato del coordinador, 1-dic-2026): Python 3.12.16 y uv 0.13.12 instalados por usuario
(`C:\Users\erika.torres\Herramientas\...`); PostgreSQL 17.12 portátil en instalación (`localhost:54329`); Docker **no**
disponible sin administrador → el contenedor se construye en GitHub Actions. Las versiones de las librerías se fijan en
`backend/uv.lock` al crearlo; ninguna versión se da por buena sin la salida de instalación.

---

## Bloque 0 · Decisiones previas (no se escribe código)

| Paso | Qué | Necesita a Erika | Bloquea |
|---|---|---|---|
| `[E]` B-00a | Aprobar este diseño y la numeración 37+ para los scripts del backend (P-07; el 35 es el celular cifrado y el 36 la corrección O6) | Sí, decisión | B-20 |
| `[E]` B-00b | Confirmar la meta: 80 usuarios simultáneos y tiempos de respuesta aceptables (P-05) | Sí, decisión | B-60 |
| `[E]` B-00c | Decidir el método de validación del token (P-01): preguntar a Auth o verificar firma local | Sí, con dato del panel de Supabase | B-21 |

## Bloque A · Esqueleto que no toca ninguna base

| Paso | Qué se hace | Archivos | Prueba que lo demuestra | Riesgo | Erika |
|---|---|---|---|---|---|
| `[x]` B-01 | Proyecto Python con uv: dependencias fijadas (FastAPI, uvicorn, pytest; el resto se agrega cuando se use) | `backend/pyproject.toml`, `backend/uv.lock`, `backend/.python-version` | `uv sync` y `uv run pytest` con 0 pruebas sin error | Bajo | No (Python ya instalado) |
| `[x]` B-02 | `main.py` con `GET /salud` y versión de la app | `backend/src/control_entes/main.py`, `core/config.py` | Prueba con el cliente de pruebas de FastAPI: 200 y `{estado, version}` | Bajo | No |
| `[x]` B-03 | Configuración por variables de entorno validadas al arrancar; rechaza claves `service_role`/`sb_secret_` como hace `frontend/src/config/entorno.ts:37` | `core/config.py`, `backend/.env.example` (sin valores) | Pruebas: falta variable → error claro; clave secreta → rechazo | Bajo | No |
| `[x]` B-04 | Errores RFC 9457 con `codigo` estable alineado con `frontend/src/datos/contratos/index.ts:32` | `core/errores.py` | Pruebas: 401, 403, 404, 409, 422, 500 con el formato | Bajo | No |
| `[x]` B-05 | Registro estructurado con id de petición | `core/registro.py` | Prueba: cada respuesta trae el id y la línea de registro lo contiene; sin datos personales | Bajo | No |
| `[x]` B-06 | **Matriz de permisos que niega por defecto**: cada ruta declara sus roles; una ruta sin declaración responde 403 | `core/permisos.py` | Prueba que recorre todas las rutas registradas y falla si alguna no declara roles | Bajo | No |
| `[x]` B-07 | Sesión simulada para pruebas (token ficticio firmado en la prueba), con `sub`, `aal` y vencimiento | `core/sesion.py`, `tests/unit/` | Pruebas: sin token 401; vencido 401; admin sin `aal2` → sin rol (regla de `supabase/27_admin_exige_codigo.sql:30-39`) | Bajo | No |
| `[x]` B-08 | Reglas de capas (api → aplicacion → dominio ← infraestructura) verificadas automáticamente | configuración del verificador de importaciones | Prueba: una importación prohibida hace fallar la revisión | Bajo | No |
| `[x]` B-09 | Formato, lint y tipos de Python | `pyproject.toml` | Comandos en verde (herramientas del plan: `ruff`, `mypy --strict`, `docs/migracion/README.md:626`; versiones por verificar) | Bajo | No |
| `[x]` B-10 | Flujo de GitHub Actions solo para `backend/`: pruebas en UTC y America/Bogota (como la CI actual, `docs/migracion/README.md:503-505`) y construcción del contenedor | `.github/workflows/backend.yml`, `backend/Dockerfile` | Ejecución en verde en la rama; los flujos actuales intactos | Bajo-medio (CI nueva) | No para la rama; sí para volverlo obligatorio en `main` |
| `[x]` B-11 | Exportar OpenAPI a un archivo versionado | `backend/openapi.json` | Prueba: el archivo coincide con la app (falla si se olvida regenerar) | Bajo | No |
| `[~]` B-12 | Publicar la imagen del contenedor en `ghcr.io` **solo en un envío a `main`** (no en solicitudes de cambios), con permisos mínimos (`packages: write` solo en el trabajo `publicar`), etiquetas por commit (`sha-…`) y `latest`, sin secretos propios (usa el `GITHUB_TOKEN` del flujo) | `.github/workflows/backend.yml` (trabajo `publicar`) | `tests/unit/test_empaquetado.py` revisa el texto del flujo; la publicación real solo se comprueba en Actions al unir a `main` (**por verificar**) | Bajo-medio (publica un paquete) | Sí: confirmar visibilidad del paquete en GitHub |
| `[x]` B-13 | Guía de instalación para DATIC: requisitos, dos caminos (Docker con la imagen de `ghcr.io`; Python 3.12 + uv), variables (solo nombres), HTTPS con proxy inverso, ruta de salud, actualizar y volver atrás, registros y lo que falta | `docs/backend/INSTALACION_SERVIDOR.md` | Revisión de lectura por otro agente; lo que depende del servidor de la Alcaldía queda «por verificar» | Bajo | DATIC completa lo «por verificar» |

**Salida del bloque A:** `uv run pytest` en verde en el equipo y en Actions; contenedor construido en Actions; `npm test`
(raíz) y `npm run verificar` (`frontend/`) iguales que antes (no se tocaron).

**Evidencia del bloque A** (agente implementador, 2-dic-2026; **sin validar**: lo valida otro agente que repite las pruebas). En
`backend/` con Python 3.12.16 y uv 0.13.12:

| Paso | Evidencia (salida real) |
|---|---|
| B-01 | `uv sync --locked` ok; `uv.lock` con 39 paquetes (fastapi 0.165.0, uvicorn 0.55.0, pytest 9.2.0, ruff 0.17.6, mypy 2.4.1, import-linter 2.17, httpx2 2.17.0, pyjwt 2.15.1). Starlette 1.10.0 exige `httpx2` en lugar de `httpx` para su cliente de pruebas |
| B-02 | `tests/contrato/test_salud.py` (4 pruebas); arranque real con uvicorn: `GET /salud` → 200 `{"estado":"ok","version":"0.1.0"}` |
| B-03 | `tests/unit/test_config.py` (variable faltante, clave `sb_secret_`, texto `service_role`, JWT con rol `service_role`, sin comodines, `.env.example` válido); sin variables, uvicorn sale con código 2 |
| B-04 | `tests/unit/test_errores.py`: 401, 403, 404, 405, 409, 422, 500 en `application/problem+json`; los códigos compartidos coinciden con `CodigoError` de `frontend/src/datos/contratos/index.ts:32` (la prueba lee ese archivo) |
| B-05 | `tests/unit/test_registro.py` (15 pruebas): id en respuesta, errores y línea de registro; sin consulta, cuerpo, `Authorization`, id de usuario ni mensaje de excepciones |
| B-06 | `tests/permisos/test_matriz_negar_por_defecto.py`: recorre todas las rutas (3 entornos), detecta la ruta sembrada sin regla, esta responde 403 incluso para admin con `aal2`; `crear_app` no arranca con una ruta sin regla; matriz política × 5 roles |
| B-07 | `tests/unit/test_sesion.py` (44 pruebas): sin token 401, vencido 401, admin sin `aal2` 403, rol del token ignorado, `alg: none` 401, tabla de `rol_efectivo` |
| B-08 | `tests/unit/test_capas.py`: el paquete real cumple 4 contratos; 9 importaciones prohibidas sembradas hacen fallar `lint-imports` (1 contrato roto cada una) y una copia correcta pasa |
| B-09 | `ruff check` All checks passed; `ruff format --check` 29 files already formatted; `mypy` (strict) Success: no issues found in 29 source files |
| B-10 | `.github/workflows/backend.yml` y `backend/Dockerfile`; **por verificar**: ejecución en verde en Actions (no se pudo correr aquí, sin Docker); `tests/unit/test_empaquetado.py` (10 pruebas) revisa el texto |
| B-11 | `backend/openapi.json`; `tests/contrato/test_openapi.py` falla si no coincide; `--revisar` → «está al día» |
| B-12, B-13 | Ver filas de arriba; la primera publicación en `ghcr.io` queda **por verificar** |

**Validación del bloque A** (agente validador, 2-dic-2026; repitió todo, commit `51a4ae3`): B-01 a B-11 y B-13 en `[x]`; B-12 sigue en `[~]` hasta ver la primera publicación en `ghcr.io` al unir a `main`. Evidencia: `uv sync --locked` ok; `ruff check` All checks passed; `ruff format --check` 30 files already formatted; `mypy` Success (29 archivos); `lint-imports` 4 kept, 0 broken; `openapi --revisar` al día; `pytest` 146 passed en UTC y en America/Bogota; `npm test` (raíz, `CE_PGLITE`) exit 0. Actions del PR #73 (commit dd153eb): `calidad (UTC)`, `calidad (America/Bogota)`, `contenedor` en success y `publicar` skipped; el registro de `contenedor` muestra UID 10001, salida 2 sin configuración y `/salud` → `{"estado":"ok","version":"0.1.0"}`. Sensibilidad (revertida): quitar la negación por defecto, no revisar `exp`, dar rol a admin sin `aal2`, registrar `Authorization`, aceptar `sb_secret_`/`service_role` o tomar el rol del token hacen fallar las pruebas. Corregido: un `exp` fuera de rango (1e20, NaN, inf) daba 500; ahora 401 (3 pruebas nuevas). Observaciones (no bloquean): un `app.mount` hecho FUERA de `crear_app` no pasa por la guardia (dentro de `crear_app` lo detiene el arranque); un websocket se rechaza por un error de tipo de la guardia, no por diseño; acciones de Docker fijadas por etiqueta y no por huella.

Totales: `uv run pytest` → **143 passed** (también con `TZ=America/Bogota`: 143 passed). En la raíz, `npm ci` y
`npm test` (con `CE_PGLITE` apuntando a `control-entes/frontend`) → «Todas las pruebas pasaron en UTC y America/Bogota»,
172 verificaciones de permisos RLS incluidas; no se modificó `src/`, `frontend/`, `supabase/`, `tests/` ni los flujos existentes.

## Bloque B · Base local con RLS (PostgreSQL 17 portátil, datos ficticios)

| Paso | Qué se hace | Archivos | Prueba | Riesgo | Erika |
|---|---|---|---|---|---|
| `[ ]` B-20 | Script **37** del rol `ce_app` (sin contraseña), idempotente, con verificación; instalador y huella regenerados | `supabase/37_rol_aplicacion.sql` (nombre a confirmar), `supabase/00_instalar_todo.sql`, `supabase/huella_esquema.json` | Prueba en PGlite/PostgreSQL local: el rol existe, sin `BYPASSRLS`, sin permisos directos; sin cambiar al rol `authenticated` no puede leer tablas **ni** ejecutar `cargar_historico`, `sembrar_desde_historico`, `pm_importar`, `pm_revisar_avance`, `pm_eliminar_plan`; lista de las funciones que `ce_app` **sí** puede ejecutar por el permiso por defecto de PUBLIC y comprobación de que ninguna se salta su control sin usuario (Observación V-03 de DISENO); RLS 172 sin cambios. **Depende de** B-21 (base local) y de P-14 (sintaxis «cambiarse sin heredar» según la versión de producción) | Medio (toca `supabase/`, aditivo) | Sí: aprobar; luego `[E]` ejecutar en `control-entes-prueba` (B-40) |
| `[ ]` B-21 | Preparar la base local: instalar `00_instalar_todo.sql` con los esquemas de Supabase simulados (como `tests/ayuda-pglite.mjs:22-28`) y datos ficticios | `backend/tests/integracion/preparar_bd.*` | La instalación termina sin error; `verificar_cadena_auditoria()` `ok = true` | Bajo | No |
| `[ ]` B-22 | Conexión y **usuario por transacción** (DISENO §4.2): fijar claims (`sub`, `role`, `aal`) y `request.jwt.claim.sub`, cambiar a `authenticated`; nada se ejecuta sin esto | `core/bd.py`, `core/contexto_bd.py` | Pruebas: sin usuario → permiso denegado; con usuario → `current_rol()` correcto; admin sin `aal2` → `null`; **`sub` vacío o nulo → el contexto se niega a cambiar de rol** (V-01); tras `commit` y tras error, la conexión devuelta al pool ya no tiene rol ni claims (V-02); en modo «autocommit» nada se ejecuta como usuario | **Alto** (corazón de la seguridad) | No |
| `[ ]` B-22b | **Candados de código** (V-04): prueba que falla si aparece `set role`, `set_config(` o `request.jwt` fuera de `core/contexto_bd.py`, o SQL armado con cadenas (f-strings/concatenación) en vez de parámetros | `backend/tests/unit/test_candados_sql.py` | La prueba detecta un ejemplo prohibido sembrado a propósito | Bajo | No |
| `[ ]` B-23 | Validación real del token (método de B-00c) | `core/supabase_auth.py` | Pruebas con tokens ficticios (firma válida, inválida, vencido, sin `aal`) | Alto | Depende de B-00c |
| `[ ]` B-24 | Módulo `identidad`: `GET /identidad/yo`, `POST /identidad/acceso` | `modules/identidad/...` | Contrato contra `RepositorioIdentidad` (`contratos/index.ts:97-101`); `accesos.user_id` queda con el usuario real | Medio | No |
| `[ ]` B-25 | Módulo `auditoria`: eventos (300) y verificación | `modules/auditoria/...` | Permisos: Sup ve eventos, Dep 403; verificación con límite de frecuencia | Medio | No |
| `[ ]` B-26 | **Matriz endpoint × rol** automatizada (5 roles + sin sesión + admin sin `aal2`) | `backend/tests/permisos/` | Todas las combinaciones con el código esperado | Bajo | No |
| `[ ]` B-27 | **RLS a través del backend**: repetir las verificaciones de `tests/rls.test.mjs` usando el contexto de usuario del backend (`core/contexto_bd.py`, conectado como `ce_app`), no la API: muchas de esas verificaciones son operaciones SQL sin endpoint propio (V-07). Las que sí tienen endpoint se cubren además en B-26 | `backend/tests/integracion/` | Mismo resultado que en PGlite | Medio | No |

**Nota de CI (validador):** desde el bloque B, el flujo `backend.yml` (B-10) necesita un PostgreSQL de servicio en
Actions para correr B-20 a B-27; si no, esas pruebas solo correrían en el equipo. Agregarlo al pasar de A a B.

## Bloque C · Módulos (orden de `docs/HOJA_DE_RUTA_README.md:148-150`)

Cada paso: casos de uso + endpoints de DISENO §11 + pruebas de contrato, permisos, integración y auditoría.

| Paso | Módulo | Riesgo principal | Erika |
|---|---|---|---|
| `[ ]` B-30 | `catalogos` (incluye plantillas en Storage, simulado en local) | Bajo | No |
| `[ ]` B-31 | `directorio` | Bajo (dependencia por nombre, `04:36`) | No |
| `[ ]` B-32 | `historico` (lectura + carga) | **Alto**: `cargar_historico` borra y reinserta por vigencia (`16_carga_excel.sql:63`) y salta su control sin usuario (`16:49`) | No |
| `[ ]` B-33 | `actividad` y `cruces` (analitica, notificaciones) | Bajo | No |
| `[ ]` B-34 | `archivo` (adaptador de Storage con el token del usuario) | Medio (no se puede simular Storage completo en local: por verificar cómo) | No |
| `[ ]` B-35 | `requerimientos` (lista, crear, cierre con PDF, escalar, enlace) | Medio: cierre en dos pasos (Storage + RPC) y borrar el PDF si falla, igual que `frontend/src/datos/supabase/index.ts:1042-1055` | No |
| `[ ]` B-36 | `planes` en 4 partes: lectura → escrituras → avances y documentos → importación, papelera, prórrogas, formulación | Alto (el más grande; políticas del script 28) | No |
| `[ ]` B-37 | `sistema` y `cuentas` como **proxy a las Edge Functions** con el token del usuario | Medio | No |
| `[ ]` B-38 | Enmascarado en el servidor (P13) con paridad contra `maskPII` de la 2.x | Medio | Sí: quién ve el dato completo (P-09) |

## Bloque D · Prueba real (necesita a Erika)

| Paso | Qué | Erika |
|---|---|---|
| `[E]` B-40 | Ejecutar el script 37 en `control-entes-prueba` y fijar la contraseña de `ce_app` allí (fuera del repositorio) | Sí |
| `[E]` B-41 | Dar al backend de prueba los secretos de conexión de `control-entes-prueba` (en el alojamiento de prueba o en Actions), nunca en el repositorio | Sí |
| `[B]` B-42 | Alojamiento de preproducción (D-19, `docs/migracion/README.md:135`) | Sí, con DATIC |
| `[ ]` B-43 | Ingreso real con `aal2`, Storage real, pooler real en `control-entes-prueba` | Supervisión de Erika |
| `[B]` B-44 | Prueba de carga 80 usuarios, datos ficticios ×10 y ×100 (P28) y medición del candado de auditoría (P25) | Sí (usa el proyecto de prueba) |

## Bloque E · Conexión de la 3.0 por módulos (cada paso es una publicación)

| Paso | Qué | Erika |
|---|---|---|
| `[ ]` B-50 | `frontend/src/datos/api/` y variable con la lista de módulos por API (vacía = igual que hoy). **Dependencia oculta:** la 3.0 institucional se construye con las variables que arma `publicar.yml` desde `configuracion.json` (`.github/workflows/publicar.yml:66-72`), así que este paso también cambia `publicar.yml` (y quizá `configuracion.json`); ver V-08 sobre un interruptor que no exija publicar | Aprobar el cambio en `frontend/` y en `publicar.yml` |
| `[E]` B-51… | Encender un módulo a la vez en el orden de CONVIVENCIA §4.3; una semana de observación cada uno | Sí, cada módulo |
| `[B]` B-60 | Cierre (F7): Data API pública, claves rotadas; requiere la 2.x retirada y otra forma de mantener activo el proyecto | Sí |

## Riesgos del plan (resumen)

1. **B-22** mal hecho = acceso sin control (por eso `ce_app` sin permisos propios y pruebas de «sin usuario → negado»).
2. **Diferencias local vs. producción** (versión de PostgreSQL por verificar; huella con 5 funciones distintas,
   `docs/migracion/README.md:728`).
3. **Storage y Auth no se pueden simular del todo en local**: sus pruebas reales dependen de B-40/B-41.
4. **Calendario:** sin cambios en producción del 19-dic al 6-ene y pausa del 23-dic al 7-ene
   (`docs/migracion/README.md:469-473`): los bloques A a C se pueden avanzar; D y E esperan.

## Pendientes del validador del bloque A (2-dic-2026) · resolver al empezar el bloque B

| Paso | Qué | Origen |
|---|---|---|
| `[ ]` B-14 | La guardia de permisos debe aceptar `HTTPConnection` (hoy un websocket se rechaza por un error de tipo, no por diseño: `core/permisos.py:275`) y una prueba que lo demuestre | Observación 2 |
| `[ ]` B-15 | Regla de código: todo `app.mount` va dentro de `crear_app` (uno hecho después salta la guardia); agregar una prueba o candado que lo detecte | Observación 1 |
| `[ ]` B-16 | Revisar si una regla pública declarada dentro de una dependencia auxiliar debe contar como «declarada» (`core/permisos.py:261-272`) | Observación 3 |
| `[ ]` B-17 | Fijar la imagen base del Dockerfile por digest; vigilar `httpx2` (publicado el 30-nov-2026, solo desarrollo) | Observaciones 5 y 6 |
| `[x]` B-18 | Acciones de GitHub de `backend.yml` fijadas por huella SHA (antes por etiqueta; el trabajo `publicar` tiene `packages: write`). Huellas consultadas por la API de GitHub el 2-dic-2026: checkout v4.4.0, setup-buildx v4.4.1, build-push v7.4.0, login v4.8.0, metadata v6.2.0 | Observación 4 (corregida por el coordinador) |
