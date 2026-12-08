# Validación del PR #136 · guía de instalación del backend y documentos de operación

> **Validador:** agente independiente (no escribió el PR). **Fecha:** 8-dic-2026. **Rama validada:** `docs/operacion-backend`,
> cabeza `b65b827`, sobre main `c261bed` (`git merge-base` = `c261bed`; main no se había movido).
> **Alcance:** `git diff origin/main...HEAD`: `docs/backend/INSTALACION_SERVIDOR.md` (reescrita), `backend/README.md`,
> `backend/pyproject.toml` (solo la descripción), `docs/datic/ARQUITECTURA.md:111` y la fila nueva de
> `docs/datic/INSTALACION_Y_MIGRACION.md` (`CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`).
> **Método:** cada cita se leyó en esta tarea contra `backend/src` y los archivos citados; los conteos se hicieron con node.
> No se tocó código Python ni Supabase. No se corrió la suite de pytest.

## Veredicto: APROBADO CON CORRECCIONES (hechas en esta rama, `validar/pr-136`)

El contenido de fondo es exacto: los conteos de rutas, las 19 variables `CE_*` con sus valores por defecto y rangos, el
pool, el Dockerfile, el orden de encendido y el comportamiento con todo apagado coinciden con el código. Se encontraron
**11 defectos**, todos de precisión (citas con la línea corrida, una afirmación a medias, una referencia a un archivo que
no está en main, dos aseveraciones «por verificar» que sí se podían verificar y referencias cruzadas rotas en
`INSTALACION_Y_MIGRACION.md` por haber movido las líneas de la guía). Ninguno promete algo no hecho. Corregidos abajo.

## 1. Comprobaciones

| # | Afirmación | Resultado | Fuente leída |
|---|---|---|---|
| 1 | 69 rutas y 85 operaciones en `backend/openapi.json` | **Exacto** (node sobre `paths`: 69 / 85) | `backend/openapi.json` |
| 2 | Operaciones por módulo: salud 1, identidad 2, auditoría 2, catálogos 10, directorio 3, actividad 6, cruces 4, histórico 2, requerimientos 5, sistema 11, cuentas 4, planes 35 (suma 85) | **Exacto** en los 12 renglones; rutas por módulo: 1, 2, 2, 7, 2, 4, 2, 2, 4, 9, 4, 30 (= 69) | node sobre `openapi.json` |
| 3 | Prefijo del módulo planes «`/api/v1/planes` y otras» | **Error**: las 35 operaciones de planes están bajo `/api/v1/planes` (no hay otro prefijo en el contrato); `rutas_parte4.py:59` no tiene prefijo pero no está montado en `main.py:183-195`. Corregido | `openapi.json`, `main.py:183-195`, `modules/planes/api/rutas.py:51`, `rutas_avances_documentos.py:67` |
| 4 | 19 variables `CE_*`: 9 en `config.py:27-47` y 10 en `auth_config.py:26-35`; no falta ni sobra ninguna | **Exacto**. Búsqueda `CE_[A-Z_]+` en `backend/src`: solo esas 19 son variables de entorno (el resto de coincidencias son `CE_FIRMADO`, `CE_NO_EXISTE`, etc., constantes de pruebas o de texto, no variables). Las 19 están en `backend/.env.example` | `core/config.py:27-47`, `core/auth_config.py:26-35`, `.env.example` |
| 5 | Valores por defecto y rangos de las 19 | **Exacto**: `CE_NIVEL_REGISTRO` INFO (`config.py:131`); `CE_BD_VERIFICAR…` apagada, acepta `1/true/si/sí` y `0/false/no` (`:50-51`, `:135-140`), en producción encendida no arranca (`:139-140`, `main.py:143-145`); modos `apagado` (`:146`, `:154`); `CE_AUTH_*`: modo apagado, audiencia `authenticated`, algoritmos `ES256,RS256`, intervalo 600 (60-3600), edad máxima 3600 (intervalo-86400), espera 30 (5-600), tolerancia 30 (0-120), caché 30 (1-60) (`auth_config.py:72-104`) | los archivos citados |
| 6 | «Con `CE_AUTH_MODO=apagado` las otras nueve se ignoran» (`auth_config.py:77-80`) | **Exacto** | `auth_config.py:77-80` |
| 7 | Con `apagado` el backend rechaza todo token y solo responde `/salud` | **Exacto**: `_verificador_real` devuelve `None` (`main.py:212-213`), se instala `VerificadorRechazaTodo` (`main.py:161`, `sesion.py:82-86`), que da 401 (`permisos.py:132-133`); la única ruta pública es `/salud` (`main.py:76`, única aparición de `acceso_publico()` en `backend/src`) | citados |
| 8 | Sin `CE_BD_URL`: arranca, nadie tiene perfil (403), rutas con base 503; con `CE_BD_URL` y rol distinto de `ce_app` o privilegiado: no arranca | **Exacto** | `main.py:10-13`, `:88-89`, `:166-167`; `core/transacciones.py:46-47`; `core/bd.py:61-66` |
| 9 | `CE_ALMACEN_MODO` / `CE_FUNCIONES_MODO`: 503 si apagado; con `supabase` exigen URL y clave publicable o no arrancan | **Exacto**, pero las citas de `main.py` estaban corridas una línea (`:101-108` → `:102-109`; `:111-117` → `:112-118`) y la de funciones también (`core/funciones.py:68-72` → `:69-73`). Corregido | `main.py:102-118`, `config.py:146-162`, `funciones.py:69-73` |
| 10 | `CE_ORIGENES_PERMITIDOS` «obligatoria» | **Incompleto**: debe existir pero puede ir vacía (ningún origen). Aclarado | `config.py:115-121`, `:179-194` |
| 11 | Pool de 1 a 10 conexiones fijo en el código; sin caché de sentencias | **Exacto**: `min_size=1`, `max_size=10` por defecto (`bd.py:84-85`), `statement_cache_size=0` (`bd.py:102`); `main.py:89` llama `crear_pool(config.bd_url)` sin cambiarlos | citados |
| 12 | Dockerfile: puerto 8000 (`:35`, `:40`), tres etapas con huella (`:10-12`, `:26`), dependencias de `uv.lock` sin desarrollo (`:20-24`), usuario `ce` uid 10001 (`:28-34`), healthcheck 30 s (`:36-37`), sin claves (`:38-39`), uv 0.13.12 (`:10`) | **Exacto** | `backend/Dockerfile` |
| 13 | `pyjwt[crypto]` forma parte de la imagen (`pyproject.toml:9`) | **Exacto**: es dependencia normal, no de desarrollo; está en `uv.lock` (`pyjwt` con extra `crypto`, líneas 158 y 178). Nota: el comentario `main.py:216` aún dice «hoy es solo de desarrollo»: comentario desactualizado en código (no se tocó; ver hallazgos) | `pyproject.toml:5-10`, `uv.lock` |
| 14 | `backend.yml`: citas de líneas | **Corregido**: tareas `calidad` = `:41-93` (no `:44-95`), `contenedor` = `:95-134` (no `:98-134`), publicar `:136-167` (no `:136-166`), puerta `:170-181` (no `:177-181`). Además faltaba decir que los trabajos pesados solo corren si cambió `backend/**` (`:20-43`, `:97`) y que las pruebas corren en UTC y America/Bogota (`:47-48`) | `.github/workflows/backend.yml` |
| 15 | Publicación en `ghcr.io/…/backend` con etiquetas `sha-<commit>` y `latest`, solo en `push` a `main` | **Exacto** (`backend.yml:139`, `:157-160`) | citados |
| 16 | `backend-puerta` comprobación obligatoria de `main` | Exacto según `CLAUDE.md` (5-dic-2026: agregado y verificado con la API de GitHub); se agregó esa fuente en el texto. No se re-verificó contra GitHub desde esta tarea | `backend.yml:170-181`, `CLAUDE.md` |
| 17 | «0 sentencias de esquema en `backend/src`» | **Exacto**, incluso con una búsqueda más amplia que la de la guía (`create table/function`, `or replace`, `alter table`, `create index`, `drop table`, sin distinguir mayúsculas): 0 coincidencias | `grep -rniE` sobre `backend/src` |
| 18 | `uvicorn` solo confía en `X-Forwarded-*` de `127.0.0.1,::1` por defecto | **Exacto**, reverificado hoy con `uvicorn --help` del entorno bloqueado: «Defaults to the $FORWARDED_ALLOW_IPS environment variable if available, or '127.0.0.1,::1'» | salida de `uv run --no-dev --offline uvicorn --help` |
| 19 | Proxy de salida: `urllib` respeta `HTTPS_PROXY`; Storage y funciones «si respetan: por verificar» | **Mejorable y corregido**: Storage usa también `urllib.request.build_opener` (`almacen_supabase.py:155`) y las funciones reutilizan `pedir_http` (`funciones_supabase.py:41`): mismo mecanismo; se dice «en principio sí; no probado con proxy real» | citados |
| 20 | Ejemplo nginx `client_max_body_size 55m` | **Sin justificación en el texto** («en revisión aparte, por verificar»). La justificación existe en el código y se agregó: el backend corta con 413 cuatro rutas de subida: plantilla 5 MB (`catalogos/api/rutas.py:294`, `dominio/modelos.py:24`), PDF de cierre 10 MB (`requerimientos/api/rutas.py:216`, `modelos.py:30`), PDF de avance 10 MB y documento 50 MB (`planes/api/rutas_avances_documentos.py:169`, `:217`; `dominio/avances_documentos.py:40-41`); `request.stream` aparece solo en esos tres archivos. 55 MB = margen sobre 50 MB. El tamaño de los cuerpos JSON (importación de planes, histórico) sigue **por verificar**; el valor es un ejemplo, no se probó contra nginx real. También se corrigió `core/almacen.py:200-251` → `:200-254` | citados |
| 21 | Registros: una línea JSON por petición, plantilla de ruta, UTC, sin datos personales, `X-Request-ID` | **Exacto** (`registro.py:1-8`, `:28`, `:36-47`); se añadió que además salen eventos propios (p. ej. `bd_pool_abriendo`, `bd.py:96`) | `core/registro.py`, `core/bd.py:96` |
| 22 | Orden de encendido (`CE_BD_URL` → `CE_AUTH_MODO` → `CE_ALMACEN_MODO` → `CE_FUNCIONES_MODO`) y «apagar = quitar la variable y reiniciar; rutas afectadas vuelven a 503 o 403» | **Exacto** con el código: sin pool, `PerfilesVacios` → 403 (`main.py:166-167`); modos apagados → 503 (`almacen.py:158-162`, `funciones.py:69-73`) | citados |
| 23 | `GET /salud/lista` «no existe en main» | **Exacto** (no figura en `openapi.json`; `main.py:79` lo dice) | `openapi.json`, `main.py:79` |
| 24 | Pendientes de §10 vs. `PLAN_CONSTRUCCION.md` en main: B-40 `:292`, B-41 `:293`, B-42 `:294`, B-43 `:295`, B-44 `:296`, B-53b `:314` | **Exactas** (cada línea es la fila de ese paso, estado `[E]`/`[B]`/`[~]` como se afirma). Bloque E: la cita `:298, :310` era imprecisa (`:310` es B-50, no la aprobación por grupo); corregida a `:298-306` y B-50 `:310`. Se agregó que «funciones reales y tiempos» están por verificar en B-43 (`:285`) | `PLAN_CONSTRUCCION.md:285`, `:292-298`, `:310`, `:314` |
| 25 | `backend-prueba-real.yml` solo `workflow_dispatch`, solo lectura, sin correr | **Exacto** (`:10-11`; cabecera `:1-7`); `tests/prueba_real/` existe | `.github/workflows/backend-prueba-real.yml`, `backend/tests/prueba_real/` |
| 26 | `backend/README.md`: carpetas, archivos de `core/`, `shared/`, `herramientas/`, 11 módulos con 4 capas | **Exacto** (todos los archivos listados existen; los 11 módulos tienen `api`, `aplicacion`, `dominio`, `infraestructura`). `tests/carga/` no existe, como dice | `ls` de `backend/src/control_entes`, `backend/tests` |
| 27 | «Bloques A, B y C construidos y probados» (README y guía) | **Demasiado absoluto**: el plan marca B-22c `[~]` («falta la validación por otro agente», `PLAN_CONSTRUCCION.md:79`; hallazgo AD-12, `AUDITORIA_DATIC.md:82`). Se agregó la salvedad en ambos y una fila en §10 | `PLAN_CONSTRUCCION.md:79`, `AUDITORIA_DATIC.md:82` |
| 28 | `pyproject.toml`: solo cambia la descripción; `uv.lock` al día | **Exacto**: el diff toca una línea (`description`); `uv lock --check` salió con código 0 (sin mensaje de cambio) | `git diff`, `uv lock --check` |
| 29 | `ARQUITECTURA.md:111`: 69 rutas, 85 operaciones, planes 35 | **Exacto**; la cita `main.py:182-193` estaba corrida (los routers están en `:183-195`). Corregida | `main.py:183-195` |
| 30 | Fila nueva de `INSTALACION_Y_MIGRACION.md` (`CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`) cita `.env.example:28`, `:35` | **Exacto** (`.env.example:28` y `:35`). Pero las filas vecinas citaban `.env.example:24-29` y `:31-51` (ya no coincidían: ahora `:37-42` y `:44-64`) y `:33` (JWKS: `:44-47`). Corregidas | `backend/.env.example` |
| 31 | Referencias cruzadas de `INSTALACION_Y_MIGRACION.md` a `INSTALACION_SERVIDOR.md` (`:3-14`, `:13`, `:16-26`, `:49-81`, `:55-60`, `:123-135`) | **Rotas** por la reescritura (apuntaban a texto de la versión vieja) y dos frases ya falsas («hoy solo responde `/salud`»; «el backend no tiene módulos de negocio ni autenticación propia»). Reapuntadas y reescritas | `INSTALACION_Y_MIGRACION.md:35`, `:37`, `:55`, `:248`, `:252`, `:493` |
| 32 | Referencia a `AUDITORIA_DATIC_BLOQUE_C.md` (hallazgo AD-28) | **El archivo no está en main**: vive en las ramas `docs/auditoria-datic-bloque-c` y `validar/auditoria-bloque-c` (AD-28 en su línea 47). Se agregó esa aclaración | `git ls-tree`, `git grep` en las ramas |
| 33 | Que nada prometa algo no hecho (B-43, alojamiento, conexión de la 3.0) | **Cumple**: §10 dice «sin correr», «bloqueado», «sin empezar»; la guía concluye que sirve para ensayar el despliegue y no para dar servicio. Lo no verificable queda como «por verificar» (Windows Server, memoria/CPU, versión de Docker, visibilidad del paquete en `ghcr.io`, proxy real, rotación de registros, systemd) | `INSTALACION_SERVIDOR.md` §2, §4, §10 |

## 2. Correcciones hechas en `validar/pr-136`

1. Tabla de módulos: planes ya no dice «y otras».
2. Citas de `main.py` (`:102-109`, `:112-118`), `core/funciones.py:69-73`, `core/almacen.py:200-254`.
3. Citas y alcance de `backend.yml` (calidad, contenedor, publicar, puerta; condición «solo si cambió `backend/**`»; dos zonas horarias).
4. Tope de cuerpo del proxy: justificación sacada del código y lo que sigue por verificar dicho con precisión.
5. Proxy de salida de Storage y funciones: mecanismo identificado (`urllib`), «no probado con proxy real».
6. `CE_ORIGENES_PERMITIDOS`: puede ir vacía.
7. Registros: eventos propios además de una línea por petición.
8. Pendientes: cita del bloque E, funciones reales en B-43 y fila nueva para B-22c; salvedad de B-22c en la guía y el README.
9. Encabezado: dónde está `AUDITORIA_DATIC_BLOQUE_C.md`.
10. `docs/datic/ARQUITECTURA.md:111`: `main.py:183-195`.
11. `docs/datic/INSTALACION_Y_MIGRACION.md`: citas a `.env.example` y a `INSTALACION_SERVIDOR.md` reapuntadas; dos frases desactualizadas del backend corregidas (renglón «Backend (en construcción)» y «B2»).

## 3. Hallazgos que NO se corrigieron aquí (fuera del alcance del PR o dependen de otro agente)

- **Otros documentos del expediente siguen con cifras viejas**: `docs/datic/LIMITACIONES_Y_PENDIENTES.md:64` (L-13) y
  `docs/datic/PREGUNTAS_FRECUENTES_TI.md:241` dicen «42 rutas con 53 operaciones», «planes solo con lectura» y que B-36 partes 2 a 4 están
  pendientes; el contrato en main tiene 69 rutas y 85 operaciones y las cuatro partes unidas
  (`PLAN_CONSTRUCCION.md:284`). Un técnico de DATIC que lea esos documentos verá cifras distintas a las de la guía. Pendiente para quien
  mantiene esos archivos (puede estar en otra rama).
- `backend/src/control_entes/main.py:216` (comentario): «PyJWT … hoy es solo de desarrollo»; ya no es cierto (`pyproject.toml:9`). Cambio
  de comentario en código Python: no se tocó.
- `PLAN_CONSTRUCCION.md:295` (B-43) dice «Falta: unir el PR»; el flujo y las pruebas ya están en main. El plan debe actualizarse.
- Las citas de `docs/backend/AUDITORIA_DATIC.md` y `docs/datic/AUDITORIA_COMPLETA_7DIC.md` a líneas de `INSTALACION_SERVIDOR.md` son históricas
  (describen la versión anterior); no se modificaron.
- No se verificó contra GitHub que `backend-puerta` siga como comprobación obligatoria de `main` (se confía en `CLAUDE.md`).
- No se verificó el contenido real de `ghcr.io` (publicación y visibilidad del paquete): sigue «por verificar», como la guía dice.

## 4. Salidas reales usadas

- `node` sobre `backend/openapi.json`: `69 85`; por módulo (rutas/operaciones): actividad 4/6, auditoria 2/2, catalogos 7/10, cruces 2/4,
  cuentas 4/4, directorio 2/3, historico 2/2, identidad 2/2, planes 30/35, requerimientos 4/5, sistema 9/11, salud 1/1; ninguna ruta fuera de esos prefijos.
- `uv lock --check` (desde `backend/`): código de salida 0.
- `uvicorn --help`: «…or '127.0.0.1,::1'».
- Búsqueda de sentencias de esquema en `backend/src`: sin coincidencias.

## 5. Revisión adicional del commit 1ccaa18 (8-dic-2026)

Veredicto: **APROBADO CON CORRECCIONES MÍNIMAS**. Se comprobó el diff `50fd403..1ccaa18` (INSTALACION_SERVIDOR.md:8, PLAN_CONSTRUCCION.md B-43, LIMITACIONES_Y_PENDIENTES.md L-13, PREGUNTAS_FRECUENTES_TI.md:241-243): cifras 69 rutas / 85 operaciones iguales a `openapi.json`; PR #128, #132, #133, #134 y #137 existen en `git log origin/main` (main dc792c6, #137 = auditoría del bloque C); los `VALIDACION_B36_PARTE2` a `_PARTE4` y `VALIDACION_B38` existen; las frases quedan bien construidas. Pendiente que se detectó y se corrigió aquí: seguían con «planes solo lectura» o con el estado del 7-dic `docs/datic/ARQUITECTURA.md` (diagrama `:62`, tabla `:239`, «Backend incompleto» `:386-390`), `docs/datic/PRESENTACION_DATIC.md:78-85` y `docs/datic/RESUMEN_EJECUTIVO.md:29`; actualizados al estado de main dc792c6 (planes completo, B-38 unido, faltan B-43, B-44 y bloque E). Ya no hay «42 rutas» ni «53 operaciones» en `docs/` (salvo esta validación). No corregido: `B37_SISTEMA_CUENTAS.md:3-4` aún dice «SIN validar» (existe `VALIDACION_B37.md`) y los encabezados «actualizado con f0c4519» de ARQUITECTURA.md:7, LIMITACIONES_Y_PENDIENTES.md:15, RESUMEN_EJECUTIVO.md:4 y SEGURIDAD.md:24 son de la fecha de esas secciones.
