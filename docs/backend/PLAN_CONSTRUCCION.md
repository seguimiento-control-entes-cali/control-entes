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
| `[x]` B-00b | **Decidido por Erika el 2-dic-2026:** meta de **menos de 2 segundos** de respuesta para una pantalla normal con **80 usuarios simultáneos** (P-05 respondida). Falta definir cómo se mide «pantalla normal» al preparar B-44. **8-dic-2026:** Erika amplió la meta a **240 usuarios a la vez** (3 × 80); «pantalla» definida en [PRUEBA_CARGA_B44.md](PRUEBA_CARGA_B44.md) §6 (sin validar) | Decidido | B-44 y B-60 |
| `[x]` B-00c | **Decidido el 2-dic-2026** (Erika delegó en Claude con la condición «rápido, ágil, eficaz y seguro, que no trabe al usuario»; P-01 respondida): **verificar la firma del token EN EL SERVIDOR con las claves públicas del proyecto (JWKS)**, guardadas en memoria y renovadas cada cierto tiempo, sin llamar a Supabase en cada petición. Requiere «JWT signing keys» asimétricas: **por verificar en el panel**; si el proyecto usa el secreto legacy, Erika cambiaría a signing keys (pasos **por verificar** en la documentación de Supabase). Mientras tanto, respaldo: preguntar a Supabase Auth con caché corta por token. El `aal` sale del token ya validado. **B-23 todavía no se implementa** | Decidido (queda el dato del panel) | B-23 |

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
| `[x]` B-12 | Publicar la imagen del contenedor en `ghcr.io` **solo en un envío a `main`** (no en solicitudes de cambios), con permisos mínimos (`packages: write` solo en el trabajo `publicar`), etiquetas por commit (`sha-…`) y `latest`, sin secretos propios (usa el `GITHUB_TOKEN` del flujo) | `.github/workflows/backend.yml` (trabajo `publicar`) | `tests/unit/test_empaquetado.py` revisa el texto del flujo; la publicación real solo se comprueba en Actions al unir a `main`. **Hecho (dato del coordinador, 2-dic-2026):** al unir el PR #73 el trabajo «publicar» terminó en success sobre `f3cbe1d`; la **visibilidad del paquete queda por verificar** (el token del equipo no puede listar paquetes: respuesta 403) | Bajo-medio (publica un paquete) | Sí: confirmar visibilidad del paquete en GitHub |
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
| B-12, B-13 | Ver filas de arriba; la publicación en `ghcr.io` corrió con éxito el 2-dic-2026 al unir el PR #73 (dato del coordinador); la visibilidad del paquete sigue **por verificar** |

**Validación del bloque A** (agente validador, 2-dic-2026; repitió todo, commit `51a4ae3`): B-01 a B-11 y B-13 en `[x]`; B-12 sigue en `[~]` hasta ver la primera publicación en `ghcr.io` al unir a `main`. Evidencia: `uv sync --locked` ok; `ruff check` All checks passed; `ruff format --check` 30 files already formatted; `mypy` Success (29 archivos); `lint-imports` 4 kept, 0 broken; `openapi --revisar` al día; `pytest` 146 passed en UTC y en America/Bogota; `npm test` (raíz, `CE_PGLITE`) exit 0. Actions del PR #73 (commit dd153eb): `calidad (UTC)`, `calidad (America/Bogota)`, `contenedor` en success y `publicar` skipped; el registro de `contenedor` muestra UID 10001, salida 2 sin configuración y `/salud` → `{"estado":"ok","version":"0.1.0"}`. Sensibilidad (revertida): quitar la negación por defecto, no revisar `exp`, dar rol a admin sin `aal2`, registrar `Authorization`, aceptar `sb_secret_`/`service_role` o tomar el rol del token hacen fallar las pruebas. Corregido: un `exp` fuera de rango (1e20, NaN, inf) daba 500; ahora 401 (3 pruebas nuevas). Observaciones (no bloquean): un `app.mount` hecho FUERA de `crear_app` no pasa por la guardia (dentro de `crear_app` lo detiene el arranque); un websocket se rechaza por un error de tipo de la guardia, no por diseño; acciones de Docker fijadas por etiqueta y no por huella.

Totales: `uv run pytest` → **143 passed** (también con `TZ=America/Bogota`: 143 passed). En la raíz, `npm ci` y
`npm test` (con `CE_PGLITE` apuntando a `control-entes/frontend`) → «Todas las pruebas pasaron en UTC y America/Bogota»,
172 verificaciones de permisos RLS incluidas; no se modificó `src/`, `frontend/`, `supabase/`, `tests/` ni los flujos existentes.

## Bloque B · Base local con RLS (PostgreSQL 17 portátil, datos ficticios)

| Paso | Qué se hace | Archivos | Prueba | Riesgo | Erika |
|---|---|---|---|---|---|
| `[x]` B-20 | Script **37** del rol `ce_app` (sin contraseña), idempotente, con verificación; instalador y huella regenerados | `supabase/37_rol_aplicacion.sql` (nombre a confirmar), `supabase/00_instalar_todo.sql`, `supabase/huella_esquema.json` | Prueba en PGlite/PostgreSQL local: el rol existe, sin `BYPASSRLS`, sin permisos directos; sin cambiar al rol `authenticated` no puede leer tablas **ni** ejecutar `cargar_historico`, `sembrar_desde_historico`, `pm_importar`, `pm_revisar_avance`, `pm_eliminar_plan`; lista de las funciones que `ce_app` **sí** puede ejecutar por el permiso por defecto de PUBLIC y comprobación de que ninguna se salta su control sin usuario (Observación V-03 de DISENO); RLS 172 sin cambios. **Depende de** B-21 (base local) y de P-14 (sintaxis «cambiarse sin heredar» según la versión de producción) | Medio (toca `supabase/`, aditivo) | Sí: aprobar; luego `[E]` ejecutar en `control-entes-prueba` (B-40). **Validado en local por el validador el 2-dic-2026. Aprobado por Erika el 7-dic-2026 («si», CLAUDE.md). Ajustes del 7-dic-2026 (rama `fix/script-37-listo-prueba`; validadas por otro agente, ver abajo): rechaza `req.%`; sin la palabra que el conector de Supabase rechaza; paso 0 que se detiene sin cambiar nada si quien ejecuta no tiene ADMIN OPTION sobre `authenticated` (PostgreSQL 17, GRANT); tras el script 45, ninguna security definer ejecutable por `ce_app` sin cambiar de rol; lectura previa y reversa nuevas. PGlite 189 verificaciones, PostgreSQL 17.12 local 64 passed; mutaciones (sin `req.%`: 3 failed en PostgreSQL y falla en PGlite; con la lista vieja de seis funciones: falla en PGlite). Suite del 7-dic-2026: `npm run formato:revisar` ok, `npm run lint` salida 0, `npm test` con PGlite salida 0 (UTC y America/Bogota); backend ruff/format/mypy (159 archivos)/lint-imports (4 kept) ok y `pytest tests/unit` 1344 passed, 9 xfailed; huella y tipos de la base al día sin regenerar (el 37 no cambia la forma del esquema). Tras unir main 0d23404 (script 47): 00 al día, `npm test` con CE_PGLITE=frontend salida 0 y 0 omitidas («Todas las pruebas pasaron en UTC y America/Bogota»; 37: 189, 47: 231); backend 95 passed y 6 omitidas (las reales, sin secreto) en las pruebas tocadas. **Validación de otro agente (7-dic-2026, rama `validar/script-37`): APROBADO CON CORRECCIONES, ya hechas en esa rama: columna nueva `solo_llega_a_authenticated` (16 columnas), lectura previa (8) y `createrole_self_grant`, riesgo de pg_net documentado; informe `docs/backend/VALIDACION_SCRIPT_37.md`.** Ejecutado en `control-entes-prueba` el 7-dic-2026 (B-40): 16/16 true.** |
| `[x]` B-21 | Preparar la base local: instalar `00_instalar_todo.sql` con los esquemas de Supabase simulados (como `tests/ayuda-pglite.mjs:22-28`) y datos ficticios | `backend/tests/integracion/preparar_bd.py`, `supabase_simulado.sql`, `conftest.py` | La instalación termina sin error; `verificar_cadena_auditoria()` `ok = true` | Bajo | No |
| `[x]` B-22 | Conexión y **usuario por transacción** (DISENO §4.2): fijar claims (`sub`, `role`, `aal`) y `request.jwt.claim.sub`, cambiar a `authenticated`; nada se ejecuta sin esto | `core/bd.py`, `core/contexto_bd.py` | Pruebas: sin usuario → permiso denegado; con usuario → `current_rol()` correcto; admin sin `aal2` → `null`; **`sub` vacío o nulo → el contexto se niega a cambiar de rol** (V-01); tras `commit` y tras error, la conexión devuelta al pool ya no tiene rol ni claims (V-02); en modo «autocommit» nada se ejecuta como usuario | **Alto** (corazón de la seguridad) | No |
| `[x]` B-22b | **Candados de código** (V-04): prueba que falla si aparece `set role`, `set_config(` o `request.jwt` fuera de `core/contexto_bd.py`, o SQL armado con cadenas (f-strings/concatenación) en vez de parámetros | `backend/tests/unit/test_candados_sql.py` | La prueba detecta un ejemplo prohibido sembrado a propósito | Bajo | No |
| `[~]` B-22c | **Ronda 2 del bloque B1** (segundo validador, 2-dic-2026): (A) `DISCARD ALL` al devolver la conexión y descarte si queda el esquema temporal; (B) lista blanca de SQL en el candado y en ejecución; (C) marcador de transacción contra `commit and chain`; (D) el 37 verifica `pg_db_role_setting`; (E) opción de pruebas que verifica la identidad tras cada sentencia (apagada en producción); (F) modelo de amenaza | `core/sql_permitido.py`, `core/bd.py`, `core/contexto_bd.py`, `core/config.py`, `supabase/37_rol_aplicacion.sql`, `tests/unit/test_candados_sql.py`, `tests/integracion/test_ronda2_restos_y_cadenas.py`, `tests/integracion/test_sql_en_ejecucion.py` | Cada ataque de `.validacion/ataques_b1*.py` está sembrado como prueba que falla sin la corrección; los 5 scripts, vueltos a correr, ya no logran el efecto (DISENO_BACKEND §13.3) | **Alto** (corazón de la seguridad) | No; falta la validación por otro agente. Por verificar en Supabase: DISENO_BACKEND §13.6, P-18 y P-19. Ronda 3 (4-dic-2026): DISENO_BACKEND §13.7. Ronda 4 (4-dic-2026): DISENO_BACKEND §13.8 (N2 cerrado con lista blanca; sigue sin validar) |
| `[x]` B-23 | **VALIDADO por otro agente el 5-dic-2026 (PR #85, sha 4706d74; APROBADO CON OBSERVACIONES, ver la bitácora de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md`). El código queda terminado y APAGADO por defecto; ENCENDER `CE_AUTH_MODO=jwks` en un servidor sigue exigiendo P-26 (2) y (3)** (`iss`/`aud` de un token real y clave *standby*). Validación real del token: **verificación local de la firma con las claves públicas (JWKS) en memoria, renovadas periódicamente** (B-00c, decidido el 2-dic-2026; respaldo: preguntar a Auth con caché corta). **Hecho en el repositorio el 5-dic-2026 (diseño: `DISENO_BACKEND.md` §14), sin validar; apagado por defecto (`CE_AUTH_MODO=apagado`)**. **Terminado el 5-dic-2026 (segunda sesión, sin validar)**: `pyjwt[crypto]` agregada con la aprobación de Erika (PyJWT 2.15.1, cryptography 51.0.1 en `uv.lock`), pruebas de firmas sin omitir, mutaciones ampliadas a M22 (§14.10); el tipo de claves de los dos proyectos es ES256 (dato del coordinador, P-26 (1)). Para pasar a `[x]` faltan: la validación por otro agente y P-26 (2) a (4) (`iss`/`aud` reales, clave *standby*; `/auth/v1/user` solo si se enciende el respaldo) | `core/supabase_auth.py`, `core/auth_config.py` | Pruebas con tokens ficticios (firma válida, inválida, vencido, sin `aal`) | Alto | Depende de B-00c |
| `[x]` B-24 | **Validado por otro agente y unido a main (PR #100; anotado el 7-dic-2026).** Módulo `identidad`: `GET /api/v1/identidad/yo`, `POST /api/v1/identidad/acceso`. **Hecho el 5-dic-2026, sin validar** (rama `feat/backend-b24-27`; detalle y salidas en `DISENO_BACKEND.md` §15.1). Incluye: perfiles leídos de la base para la matriz (`core/perfiles_bd.py`, compara con `current_rol()`), `core/transacciones.py`, `CE_BD_URL` y pool al arrancar, 503/403 de la base, y la observación O1 de B-23 (tokens anónimos rechazados) | `modules/identidad/...`, `core/perfiles_bd.py`, `core/transacciones.py`, `core/bd.py`, `core/config.py`, `core/sesion.py`, `main.py` | Contrato contra `RepositorioIdentidad` (`contratos/index.ts:97-101`); `accesos.user_id` queda con el usuario real. `tests/integracion/test_identidad_api.py`, `tests/unit/test_identidad.py`, `tests/unit/test_sesion_anonimos.py` | Medio | No |
| `[x]` B-25 | **Validado por otro agente y unido a main (PR #100; anotado el 7-dic-2026).** Módulo `auditoria`: `GET /api/v1/auditoria/eventos` (300) y `POST /api/v1/auditoria/verificar`. **Hecho el 5-dic-2026, sin validar** (detalle y salidas en `DISENO_BACKEND.md` §15.2). Límite de frecuencia provisional (P-28); quién ve el contenido de los eventos queda como hoy hasta que Erika decida (P-27) | `modules/auditoria/...`, `core/limite_frecuencia.py` | Permisos: Sup ve eventos, Dep 403; verificación con límite de frecuencia. `tests/integracion/test_auditoria_api.py`, `tests/unit/test_limite_frecuencia.py` | Medio | Solo si quiere otro criterio (P-27, P-28) |
| `[x]` B-26 | **Validado por otro agente y unido a main (PR #100; anotado el 7-dic-2026).** **Matriz endpoint × rol** automatizada (5 roles + sin sesión + admin sin `aal2`). **Hecho el 5-dic-2026, sin validar** (10 perfiles × 5 rutas; detalle y salidas en `DISENO_BACKEND.md` §15.3) | `backend/tests/permisos/` | Todas las combinaciones con el código esperado | Bajo | No |
| `[x]` B-27 | **Validado por otro agente y unido a main (PR #100; anotado el 7-dic-2026).** **Hecho el 5-dic-2026, sin validar**: las 172 verificaciones del JS por `contexto_de_usuario` como `ce_app` (detalle y salidas en `DISENO_BACKEND.md` §15.4). **RLS a través del backend**: repetir las verificaciones de `tests/rls.test.mjs` usando el contexto de usuario del backend (`core/contexto_bd.py`, conectado como `ce_app`), no la API: muchas de esas verificaciones son operaciones SQL sin endpoint propio (V-07). Las que sí tienen endpoint se cubren además en B-26 | `backend/tests/integracion/` | Mismo resultado que en PGlite | Medio | No |

**Nota de CI (validador):** desde el bloque B, el flujo `backend.yml` (B-10) necesita un PostgreSQL de servicio en
Actions para correr B-20 a B-27; si no, esas pruebas solo correrían en el equipo. **Hecho en la parte 1 del bloque B** (ver la evidencia de abajo; la ejecución en Actions queda **por verificar**).

**Nota de CI, comprobación obligatoria de `main` (hallazgo AD-11 de `AUDITORIA_DATIC.md`; implementado en el PR #90, 5-dic-2026; la validación de otro agente queda pendiente):**
- Problema: con el filtro `paths` el flujo «Backend» no corría en los PR que no tocan `backend/`, así que ninguno de sus
  trabajos podía exigirse en `main` (un check obligatorio cuyo flujo no corre queda «Pending» para siempre).
- Cambio en `.github/workflows/backend.yml`: se quitó `paths`; el flujo corre en todo PR y en todo envío a `main`.
  El trabajo `cambios` (detector `scripts/detectar-cambios-backend.mjs`, solo git y Node) responde `backend=true` si el
  rango toca `backend/**`, el propio `backend.yml` o el detector (y, desde la validación del PR #100, también
  `supabase/**`, `frontend/src/datos/contratos/` y `tests/rls.test.mjs`, que las pruebas del backend leen); ante cualquier duda (huella inválida, `before` = 0000…
  en un primer envío o rama nueva, evento no previsto, error de git) responde `true`. `calidad` (UTC y America/Bogota) y
  `contenedor` solo corren si es `true`.
- El trabajo `backend-puerta` corre SIEMPRE (`if: always()`) y depende de `cambios`, `calidad`, `contenedor` y
  `publicar`: falla si `cambios` no terminó en éxito, si cualquier trabajo falló o se canceló, si el backend cambió y
  calidad o contenedor no terminaron en éxito, o si no cambió y no se omitieron. `publicar` (solo en envío a `main`)
  puede estar en éxito u omitido, por eso no hace fallar la puerta en un PR.
- Pruebas: `tests/detectar-cambios-backend.test.mjs` (39 verificaciones con un repositorio de git temporal; 46 desde la validación del PR #100, ejecutadas en las dos zonas; entra en
  `npm test`) y `backend/tests/unit/test_empaquetado.py` (reemplaza `test_el_flujo_solo_corre_con_cambios_en_backend`,
  que exigía el filtro `paths`, por dos pruebas: flujo sin `paths` con trabajo `cambios`, y puerta con `always()`).
- Verificado en GitHub (5-dic-2026, commits b79df78 y 953c519): PR que toca el backend (PR #90): `cambios` true, `calidad` ×2, `contenedor` y `backend-puerta` en éxito, `publicar` omitido. PR que solo toca un `.md` (PR temporal #93, cerrado sin unir): `cambios` false, `calidad`, `contenedor` y `publicar` omitidos, `backend-puerta` en éxito. **Por verificar:** el comportamiento en un envío a `main` (primera unión del PR #90: `before` válido, `publicar` debe quedar en éxito).
- **Pendiente de Erika (no lo hace el agente):** agregar SOLO `backend-puerta` como comprobación obligatoria de `main`.
  No agregar `calidad (UTC)`, `calidad (America/Bogota)` ni `contenedor` (quedarían esperando en los PR sin cambios del
  backend). La protección de `main` no se tocó en este trabajo.

## Evidencia del bloque B, parte 1 (agente implementador, 2-dic-2026; **validada el 2-dic-2026**, ver «Validación del bloque B1»)

Rama `feat/backend-bloque-b1` desde `main` f3cbe1d. PostgreSQL 17.12 portátil (`127.0.0.1:54329`), Python 3.12.16, uv 0.13.12.
Librería de base: **asyncpg 0.32.0** (más `asyncpg-stubs` 0.32.0 para `mypy --strict`), versiones de `backend/uv.lock`. Se eligió asyncpg
por el SQL explícito que pide el diseño (§4.2), su modo asíncrono y porque funciona con el bucle de eventos por defecto de Windows.

| Paso | Qué se hizo | Evidencia |
|---|---|---|
| B-14 | `guardia_negar_por_defecto` recibe `HTTPConnection`; en un websocket cierra con el código 1008 y registra `metodo=WEBSOCKET` (`core/permisos.py`, `core/errores.py`) | Antes: `TypeError guardia_negar_por_defecto() missing 1 required positional argument: 'request'`. Ahora `tests/permisos/test_guardia_conexiones.py` (3 pruebas de websocket) |
| B-15 | Candado: todo `mount`, `Mount`, `add_route`, `add_websocket_route` o `routes.append` de `src/` debe estar dentro de `crear_app` (revisión del árbol sintáctico) | `tests/unit/test_candados_codigo.py` (3 pruebas): pasa en `src/`, detecta 5 montajes sembrados y una prueba muestra el hueco (un montaje posterior responde sin guardia) |
| B-16 | **Decisión:** una regla `publico` escondida en una dependencia auxiliar NO cuenta (solo vale declarada directamente en la ruta o su `APIRouter`); las restrictivas (`sesion`, `cualquier_rol`, `roles`) sí cuentan, porque solo pueden restringir | `tests/permisos/test_guardia_conexiones.py` (4 pruebas); sensibilidad: con `or True` en el cálculo, 2 de ellas fallan |
| B-17 | Las 3 líneas `FROM` del Dockerfile llevan etiqueta y digest: `python:3.12.16-slim@sha256:5b5fe805…5016` (consultado en la API pública de Docker Hub `/v2/repositories/library/python/tags/3.12.16-slim` y comprobado en `registry-1.docker.io`, mismo valor) y `ghcr.io/astral-sh/uv:0.13.12@sha256:9a080616…6fbb` (cabecera `docker-content-digest` del registro ghcr.io). **No se pudo construir la imagen aquí (sin Docker): por verificar en Actions** | `tests/unit/test_empaquetado.py::test_las_imagenes_base_estan_fijadas_por_digest`. `httpx2` (publicado el 30-nov-2026) sigue siendo solo de desarrollo (grupo `dev` de `pyproject.toml`): vigilar al actualizar |
| B-20 | `supabase/37_rol_aplicacion.sql`: rol `ce_app` con `LOGIN` y **sin contraseña**, sin superusuario/BYPASSRLS/CREATEDB/CREATEROLE/REPLICATION y `NOINHERIT`, miembro solo de `authenticated`: en PostgreSQL 16+ con `grant authenticated to ce_app with inherit false, set true` y en 15 o anterior con el `grant` a secas (el atributo NOINHERIT del rol impide heredar). Se detiene sin cambiar nada si el rol ya existe con privilegios de más o con otras pertenencias. Verificación final de 11 columnas y lista de funciones ejecutables (V-03). `00_instalar_todo.sql` regenerado; `huella_esquema.json` y los tipos **no cambian** (`npm run bd:huella` no deja diferencias en git) | PostgreSQL 17.12: `tests/integracion/test_rol_aplicacion.py` (17 pruebas: 11/11 en true, idempotente, atributos, sin leer 27 tablas ni vistas, sin las 7 funciones privilegiadas, solo `set role authenticated` con un inicio de sesión real, ambos caminos de «sin heredar», se detiene ante privilegios de más). PGlite: `tests/rol-aplicacion.test.mjs` (93 verificaciones, registrada en `ejecutar-pruebas.cjs`). La rama de PostgreSQL ≤ 15 solo se probó imitando su `grant` a secas en PostgreSQL 17: **por verificar en un PostgreSQL 15** y la versión de producción (P-14) |
| B-21 | Fixture de sesión (`tests/integracion/conftest.py`, `preparar_bd.py`): crea una base temporal `ce_prueba_<aleatorio>`, instala los esquemas de Supabase simulados y el `00_instalar_todo.sql` (incluye 36 y 37), 7 cuentas ficticias (una por rol, un inactivo, factores verificados para alcalde y control interno), datos ficticios, fija una contraseña aleatoria a `ce_app` (solo en memoria) y borra todo al terminar. Sin `CE_PG_ADMIN_URL` se omite; con `CE_EXIGIR_BD=1` (Actions) falla | `tests/integracion/test_base_local.py` (4 pruebas): 27 tablas con RLS, `verificar_cadena_auditoria()` con `ok = true` y total > 0; tras correr no queda base ni rol `ce_app` en el servidor |
| B-22 | `core/bd.py` (pool asyncpg: `statement_cache_size=0`, comprueba al abrir que es `ce_app` y no superusuario ni BYPASSRLS, verifica y descarta una conexión contaminada al devolverla) y `core/contexto_bd.py` (**la única puerta**: transacción explícita; `set_config(..., true)` de `request.jwt.claims` con el payload completo y `sub`/`role`/`aal` impuestos, de `request.jwt.claim.sub` y de `statement_timeout`; `set local role authenticated`; comprueba `auth.uid()`, rol y `pm.interno` al empezar y **otra vez antes de confirmar**; se niega si `sub` no es un UUID canónico no nulo o `aal` no es aal1/aal2, sin pedir conexión a la base) | `tests/integracion/test_contexto_bd.py` (77 pruebas): sin usuario → permiso denegado; `current_rol()` correcto para los 5 roles y con aal1/aal2 (admin aal1, alcalde y control interno aal1 con factor, inactivo → nulo); 15 `sub`, 6 `aal`, 8 tiempos y 3 claims inválidos rechazados; tras commit, tras excepción y tras error de SQL la **misma conexión física** (mismo `pg_backend_pid`) vuelve como `ce_app` con claims vacíos, también con un pool cuyo `reset` no hace nada; 4 tipos de contaminación sembrados (`set_config` de sesión, `set role`, `pm.interno`) hacen que el pool descarte la conexión; cambiar de rol, de usuario o encender `pm.interno` dentro del contexto impide confirmar; `statement_timeout` corta y es local; usuarios simultáneos no se mezclan; pool saturado → `BdNoDisponible`; las funciones del 36 rechazan sin usuario y a un admin sin aal2; la auditoría firma con el id real y sigue íntegra. Sensibilidad (revertida): `set_config(..., false)`, no validar `sub` y quitar la verificación final hacen fallar pruebas |
| B-22b | `tests/unit/test_candados_sql.py` (25 pruebas): lee el árbol sintáctico de `src/` y falla con `set role`, `set session authorization`, `reset role`, `set_config(`, `request.jwt` o `pm.interno` fuera de `core/contexto_bd.py`; con SQL armado con f-string, `+`, `%` o `.format()` (también dentro de `contexto_bd.py`); y con una consulta no literal en `fetch/execute`, salvo la marca `# sql-literal-ok` (solo en `bd.py` y `contexto_bd.py`) | 15 ejemplos prohibidos sembrados detectados, 5 ejemplos correctos sin falsas alarmas, y una copia del árbol de `src/` con un archivo prohibido hace fallar la revisión |
| CI | `.github/workflows/backend.yml`: servicio `postgres:17.12@sha256:97fb5337…f1a9` (versión exacta y digest; digest comprobado en la API de Docker Hub y en el registro) en el trabajo `calidad`, `CE_PG_ADMIN_URL` y `CE_EXIGIR_BD=1` (sin base, las pruebas de integración fallan en vez de omitirse). **Verificado en Actions (validador, commit `56c0a5a`): «281 passed» en las dos zonas con el servicio PostgreSQL** | `tests/unit/test_empaquetado.py::test_el_flujo_levanta_postgresql_17_fijado_y_exige_las_pruebas_de_integracion` |

**Comprobación final** (2-dic-2026, esta rama): `uv sync --locked` ok; `ruff check` All checks passed; `ruff format --check` ok; `mypy` Success;
`lint-imports` 4 kept, 0 broken; `openapi --revisar` al día; `pytest` **281 passed** en UTC y en America/Bogota con PostgreSQL 17.12 encendido;
raíz: `generar-instalador --revisar` al día, `npm run formato:revisar` ok, `npm run lint` ok, `npm test` con `CE_PGLITE` «Todas las pruebas pasaron en UTC y
America/Bogota» (incluye `rol-aplicacion` 93); `frontend`: `npm run verificar` ok (97 archivos, 390 pruebas de vitest, tipos y huella al día, build).

### Hallazgos del bloque B1 (para el validador y para Erika)

1. **V-03, función `org_oficial(text)`** (security definer, PUBLIC): **no exige usuario**. `ce_app` la ejecuta sin cambiar de rol y lee
   `historico_requerimientos` y `dependencias` saltándose la RLS, pero solo devuelve el nombre oficial de un organismo cuyo nombre ya se
   conoce. Las otras 5 security definer ejecutables (`current_dep`, `current_dep_name`, `current_rol`, `escalar_requerimiento`,
   `verificar_cadena_auditoria`) niegan o devuelven nulo sin usuario. No se corrigió (cambiaría permisos de producción): pregunta
   **P-17**. La prueba fija la lista exacta; una función nueva ejecutable por PUBLIC la hace fallar.
2. **V-01 demostrado:** como `authenticated` sin `sub`, `pm_eliminar_plan` (`19:154`, `auth.uid() is not null and ...`) **borra un plan sin
   rol** (la prueba lo deshace). Con un `sub` válido sin perfil sí rechaza. Por eso el contexto se niega antes de cambiar de rol.
3. **El script 37 crea un objeto de clúster** (un rol). Para una base de pruebas, el `00_instalar_todo.sql` lo crea al instalar; el rol
   vive más que la base, así que el fixture lo borra al terminar (solo si no existía antes).
4. **Por verificar en Supabase** (`control-entes-prueba`, B-40/B-43): que el usuario del SQL Editor pueda ejecutar
   `grant authenticated to ce_app` (en PostgreSQL 16+ exige ADMIN OPTION sobre `authenticated`); el nombre de usuario de conexión del
   pooler para un rol propio; que `set local role` y las consultas con parámetros funcionen en el pooler en modo transacción
   (`statement_cache_size=0` aplicado; comportamiento real sin comprobar); la definición real de `auth.uid()`; el `statement_timeout` del
   rol `authenticated` (el contexto usa 8000 ms **provisionales**; P-14). **Medido el 4-dic-2026 en producción** (Claude con el «sí»
   de Erika, conector de Supabase, solo lectura; sin validar): `authenticated` tiene `statement_timeout = 8s`, así que el valor
   coincide; PostgreSQL 17.11; `admin_option` de `postgres` sobre `authenticated` = true. **Verificado en `control-entes-prueba` el 7-dic-2026 (B-40, `VALIDACION_SCRIPT_37.md` §9):** el `grant authenticated to ce_app` funcionó con el usuario del SQL Editor. Lo demás de este punto (pooler, `set local role`, `auth.uid()`) sigue por verificar.
5. **Limitación de PGlite:** su sesión es de superusuario y `SET ROLE` se decide por el usuario de la sesión, por eso «ce_app no puede
   pasar a otro rol» solo se prueba con un inicio de sesión real (PostgreSQL 17).
6. Si el código dentro de `contexto_de_usuario` atrapa un error de SQL y sigue, la transacción ya está abortada: el contexto lanza
   `TransaccionAbortada` al salir y no confirma nada (comportamiento deliberado, con prueba).

### Validación del bloque B1 (agente validador, 2-dic-2026)

Ejecutado por el validador, sin Supabase, con PostgreSQL 17.12 portátil y datos ficticios (scripts en `.validacion/`, fuera de
git). Veredicto: **aprobado con las correcciones de abajo** (commits `18dfa30` y `f69c251`). Ataques y resultado real:

- **ce_app sin contexto:** 30 tablas y vistas de `public` → 0 legibles; sin USAGE en `auth`, `storage` ni `extensions`; `set role`
  a postgres, service_role y anon → `permission denied`; `set session authorization postgres` → negado; `set_config('role', ...)` →
  negado; `create table public.x` y `create schema` → negados. Sí puede: `set role authenticated`, crear tablas temporales y
  funciones en `pg_temp`, `prepare`, y ejecutar `current_rol/current_dep/current_dep_name/pm_interno` (nulo o false sin usuario),
  `org_oficial` (P-17); `verificar_cadena_auditoria` → «Sin permiso». `RESET ALL` **no** deshace un `set role` de sesión: la
  revisión de `_al_devolver` antes del reinicio es imprescindible. Claims fijados a nivel de sesión antes del contexto: dentro
  manda el usuario del contexto (secA, secretario) y al devolver la conexión se descarta.
- **Dentro del contexto:** SAVEPOINT + `set local role none` + ROLLBACK TO → vuelve a authenticated y confirma; con RELEASE →
  `IdentidadNoVerificada`; excepción de SQL atrapada → `TransaccionAbortada`; ROLLBACK del llamador → `IdentidadNoVerificada`;
  cancelación con `wait_for` y con `task.cancel()` a mitad de `pg_sleep` → misma conexión (mismo `pg_backend_pid`) y limpia;
  `statement_timeout` corta `pg_sleep(20)` a los 8,0 s; `update pg_settings` sobre `request.jwt.claim.sub` o `pm.interno` no
  cambia nada (no aparecen en `pg_settings`).
- **Huecos encontrados y corregidos:** (1) **tabla temporal entre usuarios**: secA creó una tabla temporal con su requerimiento y
  secB, en la misma conexión, la leyó (`RESET ALL` no la borra) → ahora la conexión con tablas temporales o sentencias
  preparadas se descarta (prueba nueva; después del arreglo, secB recibe «relation pg_temp.robado does not exist»). (2) **COMMIT
  del llamador**: la escritura quedó confirmada sin la verificación final y lo siguiente corría como ce_app fuera de la
  transacción → `TransaccionTerminada` en esa misma sentencia; lo ya ejecutado sigue confirmado (límite documentado) y el
  candado prohíbe `commit/rollback/begin/end/abort/discard`. (3) **Candado de SQL**: pasaban `set/**/role`, `set local "role"`,
  `reset "role"`, `"set_config"(...)`, `set local U&"request\002Ejwt\002Eclaim\002Esub" = ...` (secA se volvió admin y leyó los
  7 perfiles, restauró el usuario y la transacción se confirmó), `do $$ ... execute 'se'||'t ro'||'le none' $$`, `pg_settings`,
  `query=`, `getattr` y `prepare/cursor/fetchmany/copy_from_query` → todos detectados ahora (ejemplos sembrados). (4) **Script 37
  con ADMIN OPTION**: con `grant authenticated to ce_app with admin option` la verificación salía 11/11 en true → ahora se
  detiene sin cambiar nada y `solo_miembro_de_authenticated` sale false. (5) **Prueba ausente**: quitar la revisión de
  superusuario/BYPASSRLS de `core/bd.py` no hacía fallar nada → prueba nueva.
- **Script 37:** dos ejecuciones seguidas sin error (la segunda con NOTICE «already been granted»); catálogo de permisos (286
  líneas: tablas, funciones, esquemas, base, roles, pertenencias, políticas, permisos por defecto) sin ce_app y después del 37:
  solo 2 líneas nuevas (el rol y su pertenencia `f,f,t`); ce_app con CREATEDB, o con herencia y miembro de anon → se detiene y
  el catálogo queda idéntico; con SELECT sobre una tabla → `sin_permisos_sobre_tablas` false; contraseña existente se conserva.
  Simulación del SQL Editor (rol con CREATEROLE sin ADMIN OPTION sobre authenticated): «permission denied to grant role
  "authenticated"» y no queda ce_app; con ADMIN OPTION funciona. **Por verificar en `control-entes-prueba`** si el usuario
  `postgres` de Supabase tiene ADMIN OPTION sobre `authenticated` (**medido el 4-dic-2026 en producción: true**; en
  `control-entes-prueba` no se midió); consulta de solo lectura para antes de ejecutar:
  `select admin_option from pg_auth_members where roleid = 'authenticated'::regrole and member = current_user::regrole;`
- **Mutaciones (revertidas, `git diff` vacío):** claims de sesión, sin verificación final, sin revisar temporales, `execute` sin
  revisar la transacción, pool que acepta un rol privilegiado (sobrevivió hasta agregar la prueba nueva), candado sin quitar
  comentarios, 37 sin detenerse por ADMIN OPTION y UUID nulo aceptado → cada una hace fallar al menos una prueba.
- **Riesgo residual (sin corregir):** el cambio de identidad a mitad de transacción con SQL ofuscado solo lo frena el candado
  (estático); la base lo detecta únicamente si sigue cambiado al confirmar. Propuesta: revisar `auth.uid()` también después de
  cada sentencia de escritura, o aceptar el riesgo porque el SQL es código revisado. Pendiente P-17 (`org_oficial`).
- **Comandos:** backend `pytest` **309 passed** en UTC y en America/Bogota; ruff, formato, mypy, lint-imports y openapi en verde;
  raíz y frontend en verde (ver la fila de la bitácora). Actions del commit `56c0a5a`: Backend (calidad UTC y Bogotá con
  «281 passed» y PostgreSQL 17.12 por digest, contenedor success, publicar skipped), Pruebas (script 37: 93 verificaciones en las
  dos zonas) y Frontend 3.0 en success.

### Ronda 2 del bloque B1 (agente implementador, 2-dic-2026) · por validar

Respuesta a los huecos del segundo validador (A a F; detalle, límites y costos en
`docs/backend/DISENO_BACKEND.md` §13). Commits de la rama: lista blanca y candado (`2c34513`), ``DISCARD ALL``, marcador y
verificación por sentencia (`7379340`), script 37 (`056ecd3`) y los que siguen en el historial. Sin Supabase.

- **A** restos entre usuarios: al devolver la conexión, verificación → `DISCARD ALL` → verificación; si `pg_my_temp_schema() <> 0` se descarta
  (`core/bd.py:44-72`, `core/contexto_bd.py:326-347`). 13 restos × 3 formas de comprobarlo en `tests/integracion/test_ronda2_restos_y_cadenas.py`: la
  misma conexión física queda limpia tras `reiniciar_conexion`; el reinicio anterior de asyncpg NO limpiaba funciones, tipos, dominios (incluido
  `pg_temp.int4`), vistas, secuencias, tablas temporales ni sentencias preparadas (la prueba lo demuestra); con el pool completo el usuario
  siguiente no ve nada (conexión descartada si hubo objetos temporales, reutilizada si no).
- **B** lista blanca: `core/sql_permitido.py`; `tests/unit/test_candados_sql.py` pasó de 25 a 168 pruebas: 81 ataques sembrados que
  antes pasaban, 18 SQL correctos sin falsas alarmas y casos de constantes reasignadas, ``**``, ``eval`` y acceso a internos.
  En ejecución: `tests/integracion/test_sql_en_ejecucion.py` manda esos mismos 81 ataques con la revisión encendida y ninguno llega a la base.
- **C** cadenas de transacción: `TransaccionEncadenada` para `commit and chain`, `rollback and chain`, `end and chain` y `commit; begin`, también con el rol y el
  usuario restablecidos después. Límite: lo confirmado antes de la cadena queda confirmado (DISENO §13.4).
- **D** el 37 sale con 13 columnas en true; con `alter role ... set` de `ce_app` o peligroso de `authenticated` la columna correspondiente sale
  false (PGlite 105 verificaciones y PostgreSQL 17.12). **Medido el 4-dic-2026 en producción (P-18, sin validar):** `authenticated` solo trae `statement_timeout = 8s`; el resto de P-18 (TEMP, CREATE en `public`, objetos grandes, `DISCARD ALL` con el pooler) sigue por verificar.
- **E** `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`: apagada por defecto, se rechaza con `CE_ENTORNO=produccion`; cuesta 0,68 ms por sentencia (×2,3 con 20
  inserciones).
- **F** modelo de amenaza: DISENO_BACKEND §13.1.
- **Ronda 3 (4-dic-2026, respuesta al validador de la ronda 2; hecho en el repositorio, SIN validar)**, detalle en DISENO_BACKEND §13.7:
  - **E conectada:** `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` llega a `contexto_de_usuario` por `main.crear_app` y
    `configurar_verificacion_por_sentencia` (`core/contexto_bd.py:204-209`, `:418-420`; `main.py:62-67`); pruebas en `tests/unit/test_config.py` y
    `tests/integracion/test_ronda2_restos_y_cadenas.py`. Mutaciones: sin el valor por defecto o sin la llamada de `crear_app`, fallan.
  - **Candado:** texto corregido (protege contra errores y descuidos, no contra código malicioso) y `_revisar_acceso_a_la_bd`
    (`tests/unit/test_candados_sql.py:237`) con las formas A1 a A9 del validador como casos que fallan sin la regla (mutación C-2: 9 failed) más 46
    variantes y 10 ejemplos correctos; `tests/unit/test_candados_sql.py` pasó de 168 a 250 pruebas.
  - **N2** (`t.row_to_json`): `tests/integracion/test_sql_notacion_de_atributo.py` (20 pruebas) y regla 7 con 17 funciones; límite documentado.
    **N3** (cadenas seguidas): regla 6. **N4:** documentado (`statement_timeout`).
  - **Script 37:** 15 columnas (dos nuevas) y una consulta de información; PGlite 126 verificaciones (antes 105); `00_instalar_todo.sql` regenerado;
    `bd:huella:revisar` y `tipos:bd:revisar` al día. Pregunta nueva P-19.
  - **Por verificar:** permisos de PUBLIC fuera de `public` en Supabase (P-19). **Medido el 4-dic-2026 en producción (sin validar):** PostgreSQL 17.11 (P-14); extensiones con su esquema (`pg_net` en `public`, `pg_cron` en `pg_catalog`, `pg_stat_statements`, `pgcrypto` y `uuid-ossp` en `extensions`, `supabase_vault` en `vault`) y pgTAP no instalado (P-19).
- **Ronda 4 (4-dic-2026, respuesta al validador de la ronda 3; hecho en el repositorio, SIN validar)**, detalle en DISENO_BACKEND §13.8:
  - **N2 cerrado de verdad:** la lista negra `FUNCIONES_DE_UNA_FILA` se eliminó. Regla 7 (`core/sql_permitido.py:469`): cada «.» va entre dos
    palabras (se admite `.*`) y tras un alias solo una columna o tabla conocida, de `core/esquema_conocido.py` (generado desde
    `supabase/huella_esquema.json` con `herramientas/esquema_conocido.py`, con `--revisar`). Pruebas: módulo == huella
    (`tests/unit/test_esquema_conocido.py`), módulo == esquema vivo en PostgreSQL y colisiones con funciones (`tests/integracion/test_esquema_conocido_en_bd.py`),
    toda función de un argumento en todas las formas (`tests/integracion/test_sql_notacion_de_atributo.py`) y las 8 formas del validador y variantes en `ATAQUES_SQL`
    (claves «N2r4 ...», `tests/unit/test_candados_sql.py:791-823`).
  - **Script 37:** `lower(split_part(...))` (`"PM.interno"` ahora detectado); `00_instalar_todo.sql` regenerado; PGlite 146 verificaciones.
  - **Candado:** asyncpg fuera de `core/` solo tipos; métodos de consulta sobre el pool; prefijo único `_cebd_` en `ConexionUsuario` (sin falsas alarmas
    con `_verificar`, `_cerrar`, `_activa` ni `asyncio.Lock().acquire()`); formas baratas de mala intención; `ctypes`, `psycopg` y `subprocess` como límite
    conocido (`xfail` estricto).
  - **Mutaciones M1 a M11** (`.validacion/ronda4/mutaciones.txt`): 10 detectadas; M8 (regla de `.decode()` de `bytes`) no tiene prueba propia porque otra
    regla detecta lo mismo (dicho en §13.8).
  - **Comprobación:** `pytest` 873 passed y 3 xfailed con base y `CE_EXIGIR_BD=1` (UTC y America/Bogota); ruff, mypy, lint-imports, openapi y `esquema_conocido --revisar` en verde.
  - **Por verificar:** permisos de Supabase fuera de `public` (P-19); falta la validación por otro agente. Versión de PostgreSQL (17.11) y extensiones: medidas el 4-dic-2026 en producción (P-14, P-19; ver `PREGUNTAS_ABIERTAS.md`).
- **Ronda 5 (4-dic-2026, respuesta a las observaciones O-1 a O-6 del validador de la ronda 4; rama `feat/backend-b1-observaciones`; hecho en el repositorio, SIN validar)**, detalle en DISENO_BACKEND §13.9:
  - **O-1:** las palabras con «(» se separaron en 35 siempre válidas y 10 que solo valen en su lugar de la sintaxis (`over`, `filter`, `overlaps`, `by`, `conflict`, `materialized`, `join`, `like`, `ilike`, `set`); `is` y `partition` ya no se aceptan. Pruebas: lista congelada, matriz de ataques y 7 pruebas contra PostgreSQL. La mutación M12 del validador (`ts_stat` en la lista) ahora se detecta.
  - **O-2:** `backend/tests/mutaciones.py` rehace las mutaciones exigiendo que pytest ejecute pruebas (la evidencia anterior decía «no tests ran» para M1 a M3). 35 corridas: el control (M0) y 34 mutaciones (M1 a M33 y M12b), las 34 DETECTADAS (M8 también). Dos huecos propios que el script destapó (M23 y M26) se corrigieron.
  - **O-3:** coincidencia columna = función: solo inmutables y lista explícita (`path`, `sha256`); frase sobre extensiones corregida; pgTAP y `search_path` como «por verificar» en P-20.
  - **O-4:** candado de código: `core.bd` y `crear_pool` solo en `core/` y `main.py`; todo nombre anotado `asyncpg.Pool` es un pool; sin las 3 falsas alarmas; 6 pools sin anotar como límite conocido (`xfail`).
  - **O-5:** columnas calculadas documentadas con ejemplos; `with c(a, b) as (...)`, `overlaps (` y `collation for (` admitidos con prueba.
  - **O-6:** el 37 también rechaza `timezone` y `datestyle` (PGlite 158 verificaciones, antes 146); `00_instalar_todo.sql` regenerado; huella y tipos al día. Correos de prueba pasaron a `@ficticio.test`.
  - **Comprobación:** `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy` (52 archivos), `lint-imports` (4 kept), `openapi --revisar` y `esquema_conocido --revisar` en verde; `pytest` 1288 passed y 9 xfailed con base y `CE_EXIGIR_BD=1`, con `TZ=UTC` y con `TZ=America/Bogota`; en la raíz `npm run formato:revisar`, `npm run lint`, `npm test` (UTC y Bogotá), `generar-instalador --revisar`, `bd:huella:revisar` y `tipos:bd:revisar` en verde.
  - **Por verificar:** extensiones de Supabase, su esquema y el `search_path` de los roles, y si Supabase fija `timezone`/`datestyle` (P-20); versión de PostgreSQL de producción (P-14); falta la validación por otro agente.
- **Ronda 6 (4-dic-2026, respuesta a los bloqueantes del validador de la ronda 5; misma rama `feat/backend-b1-observaciones`, rebasada sobre `main` 2433b58 con los PR #75, #76 y #77; hecho en el repositorio, SIN validar; `[~]`)**, detalle en DISENO_BACKEND §13.10:
  - **Bloqueante 1:** `fetch first like($1, $2)`, `fetch next join(1)` y `fetch first ilike(1)` pasaban porque `first` y `next` (no reservadas) parecían un nombre. Ahora ninguna de las 491 palabras de `pg_get_keywords()` termina una expresión (salvo valores, tipos, nombre calificado y tipo tras `::`).
  - **Bloqueante 2:** `join ... on conflict(e.id)` pasaba: `conflict (` solo vale en el `on conflict` de un `insert into` del mismo nivel, sin `join` ni `using` en medio.
  - **Hallazgos propios:** `select e.nombre insert into zzz from ...` (alias `insert`) CREA una tabla y pasaba la regla de `into` (comprobado en PostgreSQL local); el signo Kelvin (U+212A) pasaba la regla 7 como la columna `ok`. Ahora `into` solo vale en un `insert into` que empieza la sentencia y los identificadores no ASCII se rechazan.
  - **Prueba diferencial contra PostgreSQL** (`tests/integracion/test_sql_diferencial_en_bd.py`): funciones trampa con los nombres de las palabras de sintaxis; 226 452 combinaciones (491 palabras de PostgreSQL y 10 nombres como palabra anterior, 47 palabras trampa, 26 plantillas), 82 343 ejecuciones en PostgreSQL, 0 trampas ejecutadas; con controles positivos y los 4 ataques del validador ejecutados en crudo.
  - **Mutaciones:** `tests/mutaciones.py` con 46 corridas (2 controles y 44 mutaciones): los controles pasan y las 44 salen DETECTADAS; el control M0 corre la unión de todas las pruebas de las mutaciones (antes 3 archivos). Nuevas M34 a M40 (incluidas M34b, M36b y M39b: solo la prueba diferencial).
  - **Documentación:** P-20 actualizada con lo medido en P-18 y P-19 (pgTAP no instalado, `pg_net` 0.20.4 en `public`, único ajuste para todos los roles `app.settings.jwt_exp=3600`); por verificar si `pg_net` trae funciones de un argumento con nombre de columna conocida. Cita de §13.8 corregida (`test_candados_sql.py:1437`).
  - **Comprobación:** ver el informe de la ronda en el PR #78; `pytest` 1348 passed y 9 xfailed con base y `CE_EXIGIR_BD=1`, con `TZ=UTC` y con `TZ=America/Bogota`.
  - **Por verificar:** funciones de `pg_net` y de las demás extensiones, `search_path` de `authenticated` y `ce_app` (P-20); versión y lista de palabras de PostgreSQL de producción (17.11 medida, P-14) frente a la 17.12 local; falta la validación por otro agente.

## Bloque C · Módulos (orden de `docs/HOJA_DE_RUTA_README.md:148-150`)

Cada paso: casos de uso + endpoints de DISENO §11 + pruebas de contrato, permisos, integración y auditoría.

| Paso | Módulo | Riesgo principal | Erika |
|---|---|---|---|
| `[x]` B-30 | **Validado por otro agente y unido a main (PR #103; anotado el 7-dic-2026).** `catalogos` (incluye plantillas en Storage, simulado en local). **Hecho, sin validar** (6-dic-2026, rama `feat/backend-b30-31`; DISENO_BACKEND §16.1): 10 rutas; plantillas con `core/almacen.py` (simulación en memoria con las reglas del script 30; en producción 503 hasta B-34) | Bajo | No |
| `[x]` B-31 | **Validado por otro agente y unido a main (PR #103; anotado el 7-dic-2026).** `directorio`. **Hecho, sin validar** (6-dic-2026, rama `feat/backend-b30-31`; DISENO_BACKEND §16.2): 3 rutas; el riesgo de la dependencia por nombre (`04:36`) queda igual que hoy y probado | Bajo (dependencia por nombre, `04:36`) | No |
| `[x]` B-32 | **Validado por otro agente y unido a main (PR #109; anotado el 7-dic-2026).** `historico` (lectura + carga). **Hecho, sin validar** (7-dic-2026, rama `feat/backend-b32-33`; DISENO_BACKEND §17.3): 2 rutas; la carga solo por admin, siempre con el usuario fijado y en una transacción (probado: una carga fallida no borra nada) | **Alto**: `cargar_historico` borra y reinserta por vigencia (`16_carga_excel.sql:63`) y salta su control sin usuario (`16:49`) | No |
| `[x]` B-33 | **Validado por otro agente y unido a main (PR #109; anotado el 7-dic-2026).** `actividad` y `cruces` (analitica, notificaciones). **Hecho, sin validar** (7-dic-2026, rama `feat/backend-b32-33`; DISENO_BACKEND §17.1 y §17.2): 6 + 4 rutas | Bajo | No |
| `[x]` B-34 | `archivo` (adaptador de Storage con el token del usuario). **Hecho y validado** (`docs/backend/VALIDACION_B34_B35.md`; unido en el PR #119) (7-dic-2026, rama `feat/backend-b34-35`; DISENO_BACKEND §18.1): `core/almacen_supabase.py` con `CE_ALMACEN_MODO` (apagado por defecto), el token verificado llega por `ContextoAcceso`; pruebas con transporte falso, servidor HTTP local y un doble con las políticas RLS reales de `storage.objects`. Estados reales de Storage y `owner`: por verificar en B-43 | Medio (no se puede simular Storage completo en local: por verificar cómo) | No |
| `[x]` B-35 | `requerimientos` (lista, crear, cierre con PDF, escalar, enlace). **Hecho y validado** (`docs/backend/VALIDACION_B34_B35.md`; unido en el PR #119) (7-dic-2026, rama `feat/backend-b34-35`; DISENO_BACKEND §18.2): 5 rutas; paridad con el TypeScript de la 3.0; integración 22/22 con la base local (2 de ellas con el 47 en base aparte). HALLAZGO: «soportes» no tiene política de borrado (el PDF de un cierre rechazado queda) | Medio: cierre en dos pasos (Storage + RPC) y borrar el PDF si falla, igual que `frontend/src/datos/supabase/index.ts:1042-1055` | No |
| `[x]` B-36 | **Las 4 partes validadas y unidas (PR #126, #128, #133 y #134; 8-dic-2026).** `planes` en 4 partes: lectura → escrituras → avances y documentos → importación, papelera, prórrogas, formulación. **Parte 1 (lectura) hecha y validada** (PR #126, `docs/backend/VALIDACION_B36_PARTE1.md`) (7-dic-2026, rama `feat/backend-b36-planes`; DISENO_BACKEND §19 y `docs/backend/B36_PLANES.md`): 3 rutas (`/datos` = `datos()` de la 3.0, lista y detalle), siempre como el usuario; todas las columnas como `select *` y cada fila igual a `to_jsonb` de la base. **Parte 2 (escrituras de plan, hallazgo, acción y traslado) hecha y validada** (`docs/backend/VALIDACION_B36_PARTE2.md`; rama `feat/backend-b36-p2`; B36_PLANES.md §3): 12 rutas como el usuario, cuerpos cerrados por tipo, la base decide. **Parte 3 (avances y documentos) hecha y validada** (`docs/backend/VALIDACION_B36_PARTE3.md`) (8-dic-2026, rama `feat/backend-b36-p3`; DISENO_BACKEND §19.2 y B36_PLANES.md §4): 8 rutas, Storage con el token del usuario + RPC de los scripts 47 y 40. **Parte 4 (importación, papelera, prórrogas, informes, formulación y SIA) hecha y validada** (`docs/backend/VALIDACION_B36_PARTE4.md`) (8-dic-2026, rama `feat/backend-b36-p4`; B36_PLANES.md §5, DISENO §19.3): 12 rutas como el usuario, la base decide | Alto (el más grande; políticas del script 28) | No |
| `[x]` B-37 | **Unido (PR #124).** `sistema` y `cuentas` como **proxy a las Edge Functions** con el token del usuario. **Hecho y validado** (`docs/backend/VALIDACION_B37.md`) (7-dic-2026, rama `feat/backend-b37`; DISENO_BACKEND §20 y `docs/backend/B37_SISTEMA_CUENTAS.md`): 15 rutas; `CE_FUNCIONES_MODO` (apagado por defecto); nunca `service_role`, `RESUMEN_CLAVE` ni `x-cron-clave`; tablas por la base como el usuario; paridad con supabase-js 2.118.0 (14 casos). Pasarela, tiempos reales y listado de respaldos: por verificar en B-43 | Medio | No |
| `[x]` B-38 | **Unido (PR #132); P-09 sigue abierta para Erika con Jurídica (no bloquea: hoy da lo mismo).** Enmascarado en el servidor (P13) con paridad contra `maskPII` de la 2.x. **Hecho (celular C0 y mecanismo de asunto; P-09 pendiente), validado** (`docs/backend/VALIDACION_B38.md`: 519 casos de paridad) (7-dic-2026, rama `feat/backend-b38`; `docs/backend/B38_ENMASCARADO.md`) | Medio | Sí: quién ve el dato completo (P-09) |

## Bloque D · Prueba real (necesita a Erika)

| Paso | Qué | Erika |
|---|---|---|
| `[E]` B-40 | Ejecutar el script 37 en `control-entes-prueba` y fijar la contraseña de `ce_app` allí (fuera del repositorio). **«Sí» de Erika del 7-dic-2026** (CLAUDE.md). Validado y unido (PR #121, main 4aa2189). **Script ejecutado por Claude el 7-dic-2026 en la noche: 16/16 true, `ce_app` sin contraseña; resultado en `docs/backend/VALIDACION_SCRIPT_37.md` §9 (PR #122).** Antes `supabase/consultas/lectura_previa_37.sql` (solo lectura); reversa `supabase/consultas/deshacer_37.sql`; contraseña la fija Erika con `docs/backend/GUIA_PRUEBA_REAL_B41.md` §1 (desde la validación del 7-dic-2026: al SQL Editor va la huella SCRAM, no la contraseña). Falta solo la contraseña, que la fija Erika | Sí (dado) |
| `[E]` B-41 | Dar al backend de prueba los secretos de conexión de `control-entes-prueba` (en el alojamiento de prueba o en Actions), nunca en el repositorio. **«Sí» de Erika del 7-dic-2026: secretos de GitHub Actions + flujo manual.** Un solo secreto: `CE_PRUEBA_BD_URL` = `postgresql://ce_app.znyodmfsuqegjhaknggt:<contraseña>@<host del pooler>:6543/postgres?sslmode=require` (usuario `[ROLE].[PROJECT-REF]` y puerto 6543 según «Connect to your database» de Supabase). Guía: `docs/backend/GUIA_PRUEBA_REAL_B41.md` §2. Desde la validación del 7-dic-2026 la guarda exige además `sslmode=require` (o verify-ca/verify-full), un solo servidor del pooler y la base `/postgres`. Secreto sin crear | Sí (dado; lo crea Erika) |
| `[B]` B-42 | Alojamiento de preproducción (D-19, `docs/migracion/README.md:135`) | Sí, con DATIC |
| `[~]` B-43 | Ingreso real con `aal2`, Storage real, pooler real en `control-entes-prueba`. **Parte de base de datos preparada (7-dic-2026, sin correr):** `.github/workflows/backend-prueba-real.yml` (solo `workflow_dispatch`, `contents: read`, acciones por huella, secreto solo en sus dos pasos, se detiene si la cadena trae el ref de producción o no trae el de prueba) y `backend/tests/prueba_real/` (6 pruebas de solo lectura: sesión como `ce_app` por el pooler, parámetros sin sentencias preparadas, sin leer tablas ni ejecutar security definer sin cambiar de rol, solo `set role authenticated`, `auth.uid()` real con claims locales, pool + `contexto_de_usuario` con reutilización); guardas con 12 pruebas unitarias y forma del flujo con 6. Validación del 7-dic-2026: el flujo oculta también la contraseña sola (`::add-mask::`) y pytest corre con `--tb=short` (con el formato largo imprimía los argumentos de asyncpg con la contraseña; repositorio público); las 6 pruebas pasaron contra PostgreSQL 17.12 local con la guarda de servidor apagada solo para esa corrida (no prueba el pooler real). **Falta:** la contraseña de `ce_app` (el script de B-40 ya está ejecutado en prueba), el secreto y la primera corrida en verde; ingreso real con `aal2` y Storage real siguen sin prueba | Supervisión de Erika |
| `[~]` B-44 | **Hecho, sin validar (8-dic-2026, rama `feat/backend-b44-prueba-carga`; [PRUEBA_CARGA_B44.md](PRUEBA_CARGA_B44.md)).** Meta nueva de Erika (8-dic-2026): **240 usuarios a la vez** con respuesta < 2 s, medida con 80, 150 y 240. Dos partes en GitHub Actions (`.github/workflows/backend-carga.yml`): (1) solo lectura contra `control-entes-prueba` por el pooler (necesita el secreto de B-41 y 7 cuentas ficticias activas que requieren el «sí» de Erika, §5); (2) base desechable del runner con volumen ×1, ×10 y ×100 (P28), escrituras y `verificar_cadena_auditoria()` (P25). Sesiones con una llave de prueba en memoria y JWKS en 127.0.0.1; `core/auth_config.py` rechaza ese JWKS local junto al proyecto de producción. Resultados: parte 2 **corrida** en Actions (corrida 48091131296, `b0eaddb`): con el volumen de hoy (×1) **cumple 240 usuarios** (1 copia, pool 10; p95 peor 1,212 s, 0 5xx); con ×10 y ×100 **no cumple** con ninguna carga (consultas que leen todo el histórico pasan el límite de 8 s; hipótesis por verificar en PRUEBA_CARGA_B44 §8.3); candado de auditoría sin esperas y cadena íntegra en los 9 trabajos. Parte 1: **por medir**. Texto original: Prueba de carga 80 usuarios, datos ficticios ×10 y ×100 (P28) y medición del candado de auditoría (P25). Nota (8-dic-2026): O2 (tope de bytes del cuerpo antes de leerlo) corregido en DISENO_BACKEND §22, rama `fix/backend-tope-cuerpo`, validado con correcciones (`VALIDACION_PR_138.md`, rama `validar/pr-138`); la prueba de carga debe incluir cuerpos en el tope de cada ruta (2 MB por defecto; importación 23,5 MB; histórico 48,8 MB) | Sí (usa el proyecto de prueba) |

## Bloque E · Conexión de la 3.0 al backend: semana y media (8 días hábiles), cuatro grupos (decisión de Erika, 5-dic-2026)

> **Cambio del 5-dic-2026:** antes este bloque encendía un módulo a la vez con una semana de observación cada uno
> (B-51… del 1-dic). Ahora la conexión se hace **en semana y media (8 días hábiles)**, en cuatro grupos, con
> 2, 2, 3 y 1 días de uso real y vigilancia por grupo (se había anotado antes como «una semana»; Erika lo cambió el mismo
> 5-dic para dar a cada grupo al menos dos días y a planes uno más); la vigilancia larga y los ensayos pasan **antes** (B-51 a B-55). Detalle y razones:
> [CONVIVENCIA_SIN_RIESGO.md](CONVIVENCIA_SIN_RIESGO.md) §4.3 a §4.9 y §6 (etapa E). Todos los pasos nuevos están
> pendientes (`[ ]`): nada de esto existe en el código hoy. Las preguntas abiertas nuevas son P-21 a P-25 de
> [PREGUNTAS_ABIERTAS.md](PREGUNTAS_ABIERTAS.md).

| Paso | Qué | Erika |
|---|---|---|
| `[ ]` B-50 | `frontend/src/datos/api/` y **lectura del interruptor por módulo en tiempo de ejecución** (todos apagados = igual que hoy). Es **la única publicación** de la 3.0 que exige el bloque E. **Dependencia oculta:** la 3.0 institucional se construye con las variables que arma `publicar.yml` desde `configuracion.json` (`.github/workflows/publicar.yml:66-72`), así que este paso también cambia `publicar.yml` (y quizá `configuracion.json`). Resuelve la observación V-08 de `DISENO_BACKEND.md:368` (interruptor que no exige publicar). Dónde vive el interruptor y quién puede encender (no cualquier administrador): P-22 | Aprobar el cambio en `frontend/` y en `publicar.yml` y la publicación |
| `[ ]` B-51 | **Comparación automática previa (paridad):** un programa ejecuta las mismas operaciones por el backend y directo a Supabase en `control-entes-prueba` con datos ficticios y compara respuesta por respuesta. Salida: informe con 0 diferencias fuera de la tolerancia acordada (orden, fechas, campos calculados: por definir) para los cuatro grupos, incluidas las escrituras del grupo 1 si se deciden ahí (P-24) | Supervisión de Erika (usa el proyecto de prueba) |
| `[ ]` B-52 | **Ensayo previo de procesos poco frecuentes**, con datos ficticios en `control-entes-prueba`: carga del Excel del histórico, cortes de planes, prórrogas, importación de planes, papelera y restauración; cada uno deja `verificar_cadena_auditoria()` en ok | Supervisión de Erika |
| `[ ]` B-53 | **Monitor automático con apagado:** vigila errores, lentitud y `verificar_cadena_auditoria()`; si supera el límite apaga solo ese módulo y la 3.0 vuelve a Supabase directo. Umbrales y canal de aviso: P-23 (por definir). Prueba: simular el fallo y comprobar el apagado | Aprobar los umbrales (P-23) |
| `[E]` B-53b | **Script 37 / rol `ce_app` en producción, paso previo a B-54.** Según CLAUDE.md el script 37 / rol del backend exige «sí» expreso de Erika aparte (la autorización permanente de scripts validados no lo cubre). Primero ya en `control-entes-prueba` (B-40); en producción solo con ese «sí». Revisión de Ley 1581 por DATIC y Planeación antes de la sombra: por verificar | Sí, «sí» expreso aparte |
| `[ ]` B-54 | **Modo sombra de solo lectura en producción**, durante las semanas previas (no suma días a los 8): el backend recibe copia de las consultas de LECTURA reales y compara con Supabase, sin que el usuario lo note; **nunca escrituras en sombra**. Cómo se implementa: por diseñar. Riesgos de privacidad y de carga: por verificar (P-21). Necesita el backend leyendo producción y el rol `ce_app` (script 37) allí. **Aprobada en principio por Erika (5-dic-2026)**: después del bloque D; solo lectura; el informe diario lee los registros del backend; el día de encenderla, Claude le muestra el estado y ella lo confirma; si no lo confirma, comparación más larga en `control-entes-prueba` (P-21). Antes: B-53b y la revisión de Ley 1581 por DATIC y Planeación (por verificar) | Sí, confirmación del día de encenderla |
| `[ ]` B-55 | **Vuelta atrás ensayada:** apagar un módulo (a mano y por el monitor) y comprobar que la 3.0 vuelve a Supabase directo sin publicar; medir en cuánto tiempo lo nota una pestaña abierta | Supervisión de Erika |
| `[ ]` B-55b | **Informe diario durante los 8 días:** agentes revisan cada mañana los registros del día anterior (errores, lentitud, `verificar_cadena_auditoria()` en ok, diferencias de la comparación) y entregan un informe a Erika **antes de encender el siguiente grupo**. Lee los registros del backend y del monitor; si necesitara Supabase de producción, solo lectura y bajo la regla de Supabase de CLAUDE.md. Quién y formato: por definir (P-25). Prueba: ensayo del informe con los registros de la comparación previa (B-51) | Recibe el informe y aprueba cada encendido |
| `[E]` B-56 | **Grupo 1 · 2 días hábiles (días 1 y 2), lectura:** `catalogos`, `auditoria`, `directorio`, `historico`, `actividad`, `cruces`. **No es solo lectura:** sus contratos tienen escrituras (`catalogos.guardarEnte` y `guardarDependencia`, `directorio.guardar`, carga del Excel `cargarVigencias`, `actividad.registrarNotificacion`, `cruces.guardarTema` y `guardarRevision`; `frontend/src/datos/contratos/index.ts:134`, `:136`, `:154`, `:161-164`, `:211`, `:229`, `:231`). **Por verificar con Erika (P-24):** (A) van en el grupo 1, o (B) se separan y la API delega esas escrituras a Supabase hasta otro grupo. Dos días de uso real con el monitor vigilando; sale sin errores | Sí, antes de encender; decide A o B |
| `[E]` B-57 | **Grupo 2 · 2 días hábiles (días 3 y 4), requerimientos** (incluye archivo y cierre). Dos días de uso real con vigilancia; antes, informe diario de B-55b | Sí, antes de encender |
| `[E]` B-58 | **Grupo 3 · 3 días hábiles (días 5 a 7), planes** (el contrato más grande). Tres días de uso real con vigilancia, **uno de ellos con escrituras de avances y prórrogas** (cuál: por definir); antes, informe diario de B-55b | Sí, antes de encender |
| `[E]` B-59 | **Grupo 4 · 1 día hábil (día 8), sistema y cuentas** (proxy a las Edge Functions, B-37). Un día de uso real con vigilancia; quién vigila el día siguiente y el fin de semana: por verificar (P-24); antes, informe diario de B-55b | Sí, antes de encender |
| `[ ]` B-59b | **`auth` (cookie httpOnly, D-21) aparte, al final**, como ya decía el plan (P-02): no entra en los 8 días. Verificar y conservar ese orden. `identidad` no figura en ningún grupo de la decisión del 5-dic: por verificar con Erika (P-24) | Sí |
| `[B]` B-60 | Cierre (F7): Data API pública, claves rotadas; requiere la 2.x retirada y otra forma de mantener activo el proyecto | Sí |

## Riesgos del plan (resumen)

1. **B-22** mal hecho = acceso sin control (por eso `ce_app` sin permisos propios y pruebas de «sin usuario → negado»).
2. **Diferencias local vs. producción** (versión de PostgreSQL por verificar; huella con 5 funciones distintas,
   `docs/migracion/README.md:728`).
3. **Storage y Auth no se pueden simular del todo en local**: sus pruebas reales dependen de B-40/B-41.
4. **Calendario:** ya no hay ventana sin cambios y se entiende que tampoco rige la pausa de fin de año (Erika, 7-dic-2026: «voy a trabajar todo el
   tiempo»; `docs/backend/CONVIVENCIA_SIN_RIESGO.md:17`): los bloques avanzan en orden y cada paso en producción sigue
   con sus aprobaciones.

## Pendientes del validador del bloque A (2-dic-2026) · resolver al empezar el bloque B

| Paso | Qué | Origen |
|---|---|---|
| `[x]` B-14 | La guardia de permisos debe aceptar `HTTPConnection` (hoy un websocket se rechaza por un error de tipo, no por diseño: `core/permisos.py:275`) y una prueba que lo demuestre | Observación 2 |
| `[x]` B-15 | Regla de código: todo `app.mount` va dentro de `crear_app` (uno hecho después salta la guardia); agregar una prueba o candado que lo detecte | Observación 1 |
| `[x]` B-16 | Revisar si una regla pública declarada dentro de una dependencia auxiliar debe contar como «declarada» (`core/permisos.py:261-272`) | Observación 3 |
| `[x]` B-17 | Fijar la imagen base del Dockerfile por digest; vigilar `httpx2` (publicado el 30-nov-2026, solo desarrollo) | Observaciones 5 y 6 |
| `[x]` B-18 | Acciones de GitHub de `backend.yml` fijadas por huella SHA (antes por etiqueta; el trabajo `publicar` tiene `packages: write`). Huellas consultadas por la API de GitHub el 2-dic-2026: checkout v4.4.0, setup-buildx v4.4.1, build-push v7.4.0, login v4.8.0, metadata v6.2.0 | Observación 4 (corregida por el coordinador) |
