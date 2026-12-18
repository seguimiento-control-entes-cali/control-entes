# Auditoría de recepción · mirada de DATIC (ronda 2: bloque C del backend)

> **Fecha:** 8-dic-2026 · **Autor:** agente auditor (Claude), con el papel de un ingeniero de DATIC que recibe el backend
> el viernes 11-dic-2026. **Base revisada:** `origin/main` en `c261bed` (rama `docs/auditoria-datic-bloque-c`).
> **Alcance:** módulos B-30 a B-38 y lo que los sostiene (`core/`, contenedor, flujos, documentación de operación).
> Continúa la numeración de la ronda 1 (`docs/backend/AUDITORIA_DATIC.md`: AD-1 a AD-26 y F-1 a F-8); la auditoría
> completa del 7-dic (`docs/datic/AUDITORIA_COMPLETA_7DIC.md`) no usa números propios.
> **Regla:** cada afirmación lleva `archivo:línea` leída en esta tarea o la salida real de un comando de esta tarea. Lo
> que no se pudo comprobar dice **«por verificar»**. No se tocó código ni Supabase; no se unió nada a `main`.

## 1. Resumen para Erika (en sencillo)

1. El backend ya tiene **todos sus módulos** (85 rutas), cada ruta con su regla de permisos y **2796 pruebas que pasan**
   en este equipo sin base, más las de GitHub con base; para la cita del viernes se puede mostrar con orgullo.
2. Lo más importante que falta es un **tope de tamaño** para lo que se le envía: hoy cualquiera, **sin entrar**, puede
   mandarle un paquete enorme y el servidor lo lee entero antes de rechazarlo (lo medí: 50 MB leídos y luego «no autenticado»).
3. La **guía de instalación y el README** todavía dicen que el backend «solo responde /salud»: DATIC leería algo viejo.
   Hay que ponerlos al día antes del viernes (es solo documentación).
4. **Nada del backend se ha probado todavía contra Supabase real** (ni el ingreso, ni los archivos, ni las funciones):
   eso es el bloque D y depende de la contraseña de `ce_app` y del secreto de GitHub que crea usted.
5. Para conectar la 3.0 (bloque E) faltan además: el interruptor por módulo, el monitor con apagado y algunos ajustes de
   forma (fechas, errores, datos en la dirección). Nada de esto toca lo que hoy usan las personas.

## 2. Qué se ejecutó en esta tarea (salidas reales)

| Comando | Resultado |
|---|---|
| `uv run pytest -q tests/unit tests/contrato tests/permisos` (sin base; con el candado del equipo) | `2796 passed, 4 skipped, 9 xfailed in 298.66s` |
| Script propio (`crear_app` + `app.openapi()` + `tests/permisos/matriz_esperada.MATRIZ`) | `openapi en vivo: 85 \| openapi.json en disco igual: True` · `filas matriz: 85 únicas: 85` · `en openapi y no en matriz: []` · `en matriz y no en openapi: []` · `rutas con cuerpo JSON: 35` · `rutas con cuerpo crudo: 4` |
| `TestClient`, sin sesión, cuerpo `{esto no es json` a 4 rutas | `422 datos_invalidos` en `/planes/importaciones`, `/sistema/errores`, `/requerimientos`, `/historico/cargas` (el cuerpo se lee y analiza ANTES de pedir la sesión) |
| uvicorn real, `CE_ENTORNO=produccion`, `curl` | `GET /salud` → 200 con cabeceras `date`, `server: uvicorn`, `content-length`, `content-type`, `vary`, `x-request-id` (ninguna de seguridad); `/docs` → 404; `/openapi.json` → 404 |
| uvicorn real, `POST /api/v1/sistema/errores` sin sesión | cuerpo JSON de 50 MB → `401` en `0.727 s`; cuerpo de 9 bytes → `401` en `0.011 s` |
| API pública de GitHub, ejecuciones de «Backend» en `main` | `c261bed`: calidad/contenedor/publicar **omitidos** (no cambió `backend/`); `a87b46a`: `calidad (UTC)`, `calidad (America/Bogota)`, `contenedor`, `publicar` y `backend-puerta` en `success`. `git diff --stat a87b46a c261bed -- backend supabase` vacío: el código del backend es el mismo. Los registros de los trabajos piden sesión (HTTP 403): número de pruebas con base en Actions **por verificar** |

No se corrieron las pruebas de integración con PostgreSQL local (pesadas para el portátil; las corre Actions con
`CE_EXIGIR_BD=1`, `.github/workflows/backend.yml:65-69`).

## 3. Tabla de hallazgos nuevos

Severidad: **Alta** (antes de exponer el backend o de conectar la 3.0) · **Media** (antes o durante el bloque E) ·
**Baja** (mejora). Columna «Bloquea»: **Cita** = conviene resolverlo antes del viernes 11-dic; **E** = antes del bloque
E; **—** = no bloquea.

| Id | Severidad | Fuente | Qué falta | Tarea propuesta | Bloquea |
|---|---|---|---|---|---|
| AD-27 · **corregido en §22 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_138.md`; PR #138) | **Alta** | O2 de `DISENO_BACKEND.md:1463-1467` y H-V2 de `VALIDACION_B36_PARTE4.md:145-150`, **confirmados y medidos** (§2). Alcance: **35 de las 39 rutas que reciben cuerpo** (todas las JSON) no tienen tope de bytes; `main.py:173-181` solo agrega CORS y registro; `grep` de `content-length` en `src/` solo halla las 3 copias de la lectura con tope (`_cuerpo_con_limite` en `modules/catalogos/api/rutas.py:268-278` y en `modules/planes/api/rutas_avances_documentos.py:119-130`; `_pdf_con_limite` en `modules/requerimientos/api/rutas.py:186-196`), que protegen las 4 de cuerpo crudo. Peor caso: la importación admite 500 hallazgos × 200 acciones (`planes/api/esquemas_parte4.py:86`, `:127`) con textos de 50 000 caracteres (`planes/api/esquemas_escritura.py:22`), y el total se revisa después de leer todo (`planes/aplicacion/parte4.py:47`) | Tope global de cuerpo. Sin sesión el servidor lee 50 MB (0,73 s frente a 0,011 s) antes de responder 401; un JSON roto se analiza antes de pedir la sesión (422 sin sesión) | (1) Intermedio ASGI en `core/` que rechace con 413 por `content-length` y por lectura en trozos, con tope por defecto (p. ej. 1 MiB) y excepciones declaradas por ruta (importación, carga del histórico, archivos); (2) unificar las 3 copias de la lectura con tope en `core/`; (3) prueba que envíe un cuerpo mayor al tope a CADA ruta de `openapi.json` sin sesión y exija 413; (4) `client_max_body_size` (o equivalente) en el ejemplo de proxy de `INSTALACION_SERVIDOR.md:107-114` | E (y antes de cualquier exposición, incluso preproducción) |
| AD-28 · **corregido, validado** (8-dic-2026, `VALIDACION_PR_136.md`; PR #136) | **Alta** | `docs/backend/INSTALACION_SERVIDOR.md:3-4` («Estado: bloque A… solo responde que está vivo»), `:11-13` («No se conecta a Supabase ni a PostgreSQL»), `:143` (`/salud/lista` «llegará con el bloque B»), `:174-181` (módulos «Bloque C», B-23 «depende de P-01»); la tabla de variables (`:32-42`) no trae `CE_FUNCIONES_MODO` ni las 9 `CE_AUTH_*` de ajuste (conteo con `grep -c`: 0 apariciones de cada una, todas presentes en `backend/.env.example`; la guía sí trae `CE_AUTH_MODO`, `CE_ALMACEN_MODO` y `CE_BD_URL`, y manda a `.env.example` para las demás, `:39`, así que está **desactualizada en parte**, no es de otro sistema); `backend/README.md:3` («Bloques A y B (parte 1)») y `:40` (`modules/` «vacío»); `backend/pyproject.toml:4` («bloque A (esqueleto sin base de datos)»); versión `0.1.0` (`pyproject.toml:3`, respuesta real de `/salud`) | Documentación de operación al día. Un técnico de DATIC instalaría con una guía que en su encabezado y su §1 aún dice «bloque A» | Reescribir la guía: qué hace hoy, las 19 variables `CE_*`, cuáles son secretas, orden de encendido (`CE_BD_URL` → `CE_AUTH_MODO` → `CE_ALMACEN_MODO` → `CE_FUNCIONES_MODO`), ejemplo de proxy con tope de cuerpo y cabeceras, cómo se apaga y se vuelve atrás con base conectada; README y descripción del paquete al día; decidir la versión (p. ej. `0.9.0` «bloque C») | **Cita** |
| AD-29 | **Alta** | B-43 `[~]` «preparada, sin correr» y B-41 «Secreto sin crear» (`PLAN_CONSTRUCCION.md:293`, `:295`); B-44 `[B]` (`:296`); P-26 (2) `iss`/`aud` reales, (3) clave en espera y (4) `/auth/v1/user` «por verificar» (`PREGUNTAS_ABIERTAS.md:34`); Storage y Edge Functions solo contra dobles (`VALIDACION_B34_B35.md:172-183`, `VALIDACION_B37.md:119-125`) | Ninguna ruta probada contra Supabase real (token con `aal2`, pooler, Storage, funciones) | Ejecutar B-41/B-43 en `control-entes-prueba` en cuanto Erika fije la contraseña de `ce_app` y cree `CE_PRUEBA_BD_URL`; añadir a B-43 un recorrido por módulo (una lectura y una escritura por módulo con cuentas ficticias) | E (a DATIC se presenta como pendiente con fecha) |
| AD-30 | **Alta** (para E) | B-50 a B-55b sin hacer (`PLAN_CONSTRUCCION.md:310-317`: todos `[ ]` salvo B-53b, `[E]`, a la espera del «sí» de Erika); P-22 interruptor, P-23 umbrales, P-24 calendario y P-25 informe «por diseñar» (`PREGUNTAS_ABIERTAS.md:30-33`); la 3.0 vacía el celular oculto (`DISENO_BACKEND.md` §21, efecto en la 3.0; `VALIDACION_B38.md:140-143`) | El bloque E no tiene diseño ejecutable: sin interruptor, sin comparación automática, sin monitor ni vuelta atrás ensayada | Diseñar y validar B-50/B-51/B-53/B-55 antes de fijar fechas; tarea de la 3.0 para mostrar `********2233` | E |
| AD-31 · **corregido en §23 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_139.md`; solo la base: JWKS, almacén y funciones quedan pendientes) | Media | `GET /salud` no consulta nada (`main.py:79`: «`/salud/lista` llega con el bloque B»); ningún paso del plan la crea (`grep -n lista PLAN_CONSTRUCCION.md` sin un paso B-xx); `HEALTHCHECK` solo mira `/salud` (`Dockerfile:36-37`); P-12 cuenta con ella (`PREGUNTAS_ABIERTAS.md:19`) | Ruta de «listo» que compruebe base (como `ce_app`), JWKS cargado, almacén y funciones configurados, sin datos | `GET /salud/lista` pública solo con estados («ok»/«falla» por componente, sin detalles), con prueba; el monitor B-53 y el proxy la usan | E |
| AD-32 · **corregido en §24 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_140.md`) | Media | `openapi.json`: 85 operaciones, **0** declaran 401/403/404/409/429/503 y **0** usan `application/problem+json`; 55 declaran 422 con `HTTPValidationError` en `application/json`, pero la respuesta real es `application/problem+json` con `errores: [{campo, tipo}]` (`core/errores.py:155-162`; salida de §2); sin `securitySchemes` (Bearer) | El contrato publicado no describe los errores ni la autenticación reales | Declarar en `crear_app` el esquema Bearer y las respuestas de error comunes con el modelo del problema; prueba que compare el 422 documentado con el real | E (si la 3.0 o DATIC generan clientes desde el contrato) |
| AD-33 · **corregido en §26.1 de `DISENO_BACKEND.md`** (16-dic-2026, validado en el PR #194) | Media | Fechas-hora con `isoformat()` en `actividad/infraestructura/repositorio_bd.py:61`, `auditoria/…:29`, `cruces/…:39`, `requerimientos/…:76`, `sistema/…:74`; `planes` usa la forma de PostgreSQL (`planes/dominio/modelos.py:64`). Ya reportado y no decidido (`DISENO_BACKEND.md:1557-1561`, §19: «se reporta para decidir») | Un solo formato en toda la API, igual al de PostgREST | Pasar la función de `planes` a `shared/` y usarla en los 5 módulos, con la prueba de paridad `to_jsonb` en cada uno | E (la comparación B-51 lo marcaría como diferencia) |
| AD-34 · **corregido en §26.2 de `DISENO_BACKEND.md`** (16-dic-2026, validado en el PR #194) | Media | Textos libres en la dirección (query) en las subidas de archivo: `descripcion` (hasta 2000), `radicado_orfeo` (`planes/api/rutas_avances_documentos.py:164-167`), `nombre`, `observaciones` (`:210-215`); `orfeo` y `fecha` en el cierre (`requerimientos/api/rutas.py:212-213`). El backend no registra la consulta (`INSTALACION_SERVIDOR.md:150-151`), pero un proxy inverso suele registrar la dirección completa (**práctica habitual, por confirmar con el proxy de DATIC**). Decisión de formato aplazada a B-44 (`B36_PLANES.md:263-265`) | Texto que puede traer datos personales fuera del cuerpo (Ley 1581) y límite de largo de la dirección por verificar | Opción A: `multipart` (agregar `python-multipart`, aprobación de dependencia); opción B: subir el PDF y luego enviar los datos en JSON; mínimo: documentar que el proxy no registre la consulta en esas rutas | E |
| AD-35 · **corregido en §24 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_140.md`) | Media | O1 de `DISENO_BACKEND.md:1456-1461` sigue abierto: dos cargas de la misma vigencia en dos copias dejan las dos tandas; `grep advisory` en `supabase/` solo halla `01_schema.sql`, `41_auditoria_oculta_celular.sql` (auditoría) y el instalador generado `00_instalar_todo.sql`, no `16_carga_excel.sql`; los límites de frecuencia son por copia (`main.py:165`) | Candado de la carga del histórico entre copias | Script nuevo con `pg_advisory_xact_lock` dentro de `cargar_historico` (o en el backend), con prueba de dos sesiones; mientras tanto, documentar «una sola copia» en la guía | E (antes de usar 2 copias o `--workers`) |
| AD-36 · **corregido en §26.3 de `DISENO_BACKEND.md`** (16-dic-2026, validado en el PR #194) | Media | AD-7 solo **en parte**: hay límite en 4 rutas (`modules/auditoria/api/rutas.py:66-67`, `modules/historico/api/rutas.py:162-163`, `modules/sistema/api/rutas.py:196`); la importación de planes, que AD-7 pedía expresamente, no tiene (`grep limitador` en `planes/` sin resultados) ni hay límite general por usuario | Límite por usuario en las escrituras costosas y uno general | Agregar la importación y las subidas al registro de limitadores; límite general en el proxy (por confirmar con DATIC) | E |
| AD-37 · **corregido en §23 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_139.md`; HSTS va en el proxy) | Media | Respuestas con datos personales sin `Cache-Control: no-store`: solo lo ponen `cuentas` (`modules/cuentas/api/rutas.py:36`) y `sistema` (`modules/sistema/api/rutas.py:60`); la respuesta real trae `server: uvicorn` (§2). AD-8 (cabeceras) sigue abierto | `no-store` en toda la API, `nosniff` global (hoy solo lo trae la descarga de documentos, `planes/api/rutas_avances_documentos.py:142`), sin cabecera `server` | En el mismo intermedio de AD-27: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `--no-server-header` en el `CMD` (`Dockerfile:40`); HSTS en el proxy | E |
| AD-38 · **corregido en §24 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_140.md`) | Baja | Pool fijo en el código: `crear_pool(config.bd_url)` sin tamaños (`main.py:89`), máximo 10 (`core/bd.py:85`); el límite del pooler del plan gratuito sigue «por verificar» (P-06, `PREGUNTAS_ABIERTAS.md:13`) | Ajustar conexiones sin cambiar código | Variables `CE_BD_POOL_MIN/MAX` validadas, documentadas, medidas en B-44 | — |
| AD-39 · **manual en `INSTALACION_SERVIDOR.md` §8.1; borrar o no, por decidir** (16-dic-2026, validado en el PR #194) | Baja | (Consulta para listarlos: `supabase/consultas/pdf_sueltos.sql`; por qué no hay política de borrado: `docs/backend/SCRIPT_55.md` §B.) PDF que quedan sueltos en Storage cuando la base rechaza: solo se anotan en el registro (`modules/requerimientos/infraestructura/soportes_almacen.py:29-32`, `modules/planes/infraestructura/archivos_almacen.py:47-53`); política de borrado «decisión aparte» (`DISENO_BACKEND.md:1540`, §18.2) | Procedimiento de operación para limpiarlos | Manual corto: cómo buscar `soporte_sin_borrar` / `archivo_de_planes_sin_borrar` y quién borra; o el script con política de borrado del dueño | — |
| AD-40 · **corregido en §26.5 de `DISENO_BACKEND.md`** (16-dic-2026, validado en el PR #194) | Baja | Nombres de rutas mezclados en `planes`: `/planes/acc`, `/planes/hall`, `/planes/tras`, `/planes/plan` (abreviados) junto a `/planes/acciones/{id}/avances` y `/planes/hallazgos/{id}/envio` (salida de §2); P-03 decidió «rutas por contrato» (`PREGUNTAS_ABIERTAS.md:10`) | Una convención explicada | Si es a propósito (espejo de la 3.0), anotarlo en DISENO §19; si no, renombrar ANTES del bloque E (después cuesta) | E (decisión) |
| AD-41 · **corregido en §23 de `DISENO_BACKEND.md`, validado** (8-dic-2026, `VALIDACION_PR_139.md`; AD-25, versión pública, sigue abierto) | Baja | Ruta inexistente responde `"detail":"Not Found"` en inglés (salida de §2); `/salud` público con la versión (AD-25 sigue abierto) | Mensajes en español en todos los errores | Traducir el `detail` de los 404/405 de Starlette en `core/errores.py` | — |
| AD-42 | Baja | Orden del repositorio: en `docs/backend/` hay documentos de **scripts de Supabase**, no del backend: `SCRIPT_48.md`, `VALIDACION_SCRIPT_44.md` a `VALIDACION_SCRIPT_48.md`, `VALIDACION_PR_113.md` (función `gestion-cuentas`). Además `SCRIPT_48.md:3-4` dice «sin validar… sin ejecutar», cuando el 48 se validó y ejecutó el 7-dic (instrucciones del proyecto, «SCRIPT 48») | Cada documento en su carpeta y con su estado al día | **Solo propuesta** (§6); corregir el estado de `SCRIPT_48.md` | — |

## 4. Estado de hallazgos anteriores tocados por el bloque C

| Id | Estado hoy | Fuente |
|---|---|---|
| AD-1 (sin módulos) | **Cerrado**: 85 rutas en 11 módulos de `modules/` más `/salud` (13 routers), todas en la matriz | §2; `main.py:183-195` |
| AD-2 (autenticación) | **Cerrado en código** (B-23 `[x]`, `PLAN_CONSTRUCCION.md:80`); por defecto `apagado` (`.env.example:48`); falta probarlo con un token real (AD-29) | |
| AD-3 (conexión) | **Cerrado en código** (`CE_BD_URL`, `main.py:88-90`); sin probar contra Supabase (AD-29) | |
| AD-7 (límite de peticiones) | Parcial → AD-36, corregido el 16-dic-2026 (validado en el PR #194) | |
| AD-8 (cabeceras) | **Cerrado con AD-37** (corregido en §23 de `DISENO_BACKEND.md`, validado, 8-dic-2026, `VALIDACION_PR_139.md`; PR #139). Al auditar estaba abierto | §2 |
| AD-9 (dependencias) | **Abierto**: `.github/` solo tiene `workflows/`; sin Dependabot, `pip-audit` ni escáner de imagen (`grep` sin resultados) | |
| AD-12 (B-22c) | **Abierto**: sigue `[~]` (`PLAN_CONSTRUCCION.md:79`) | |
| AD-15 / P-16 (paridad de 5 funciones) | **Por verificar**: P-16 sigue «Resolverlas antes del bloque C» (`PREGUNTAS_ABIERTAS.md:23`), aunque las instrucciones del proyecto anotan que `pm_revisar_avance` solo difería en espacios (PR #101) y que el 41 cambió `audit_trigger`. Falta una comparación nueva de huellas (solo lectura) y cerrar P-16 por escrito | |
| AD-16 (enmascarado) | **Parcial**: celular hecho (B-38); asunto según P-09, abierta (`PLAN_CONSTRUCCION.md:286`) | |
| AD-20 (cobertura) | **Abierto**: sin `pytest-cov` (`grep -c cov backend/pyproject.toml` = 0) | |
| AD-21 (licencia) | **Abierto**: sin `LICENSE` en la raíz (`git ls-files`) | |
| F-7 (SECURITY.md) | **Parcial**: `SECURITY.md` ya existe en la raíz; `CODEOWNERS` no (`git ls-files`) | |

## 5. Lo que está bien (con fuente)

- **Matriz endpoint × rol completa y exacta**: 85 rutas, 85 filas, sin sobrantes ni faltantes, y `openapi.json` igual a
  la app (§2); la prueba sin base falla si se agrega una ruta sin su fila (`tests/permisos/test_matriz_endpoint_rol.py:3-5`)
  y la de integración recorre las mismas 85 (`tests/integracion/test_matriz_endpoint_rol_bd.py:41`).
- **Siempre como el usuario**: Storage y Edge Functions con la clave publicable y el token del usuario, nunca
  `service_role` ni `RESUMEN_CLAVE` (`DISENO_BACKEND.md` §20; `main.py:102-118`); el pool se niega a arrancar si el rol
  no es `ce_app` (`main.py:89`).
- **Errores sin filtrar datos**: el 422 solo dice campo y tipo, nunca el valor (`core/errores.py:156-159`; salida de §2);
  formato único `application/problem+json` con `id_peticion`.
- **Registros sin datos personales**: las líneas reales de §2 llevan método, plantilla de ruta, estado, duración y rol;
  las del registro de archivos sueltos solo la ruta del depósito (`soportes_almacen.py:29-30` explica por qué no es dato
  personal).
- **Subidas de archivo bien hechas**: se pide la sesión antes de leer el cuerpo y se corta por tamaño en trozos
  (`catalogos/api/rutas.py:268-278`); descargas de Storage con tope (`core/almacen_supabase.py:82-91`, `:277`).
- **Tiempo máximo por sentencia** en cada transacción (`core/contexto_bd.py:82`, `:414`).
- **Producción sin documentación expuesta**: `/docs` y `/openapi.json` dan 404 con `CE_ENTORNO=produccion` (§2).
- **Contenedor**: base fijada por huella, sin root, con comprobación de salud (`Dockerfile:10-40`); el flujo prueba que no
  corre como root, que sin configuración sale con código 2 y que responde `/salud` (`backend.yml:111-134`); GitHub en
  verde con este mismo código (§2).
- **Rigor de pruebas**: 2796 pruebas sin base en verde en este equipo (§2), paridad con la 3.0 por generadores `.mjs`
  (`tests/unit/generar_paridad_*.mjs`), mutaciones detectadas en cada parte (`DISENO_BACKEND.md` §19-§21).

## 6. Propuesta de orden (NO ejecutada; requiere el «sí» de Erika)

| Qué | A dónde | Por qué | Referencias a ajustar (búsqueda `grep -rl` de esta tarea) |
|---|---|---|---|
| `docs/backend/SCRIPT_48.md`, `VALIDACION_SCRIPT_44.md`, `VALIDACION_SCRIPT_45.md`, `VALIDACION_SCRIPT_46.md`, `VALIDACION_SCRIPT_47.md`, `VALIDACION_SCRIPT_48.md`, `VALIDACION_PR_113.md` | `docs/supabase/validaciones/` (carpeta nueva) | Son de scripts de la base y de una Edge Function, no del backend; DATIC buscaría ahí la evidencia de la base | los propios documentos movidos que se citan entre sí (`VALIDACION_SCRIPT_46/47/48.md`, `SCRIPT_48.md`), `docs/datic/` (AUDITORIA_EXPEDIENTE_DATIC, CALIDAD_Y_PRUEBAS, GOBIERNO_Y_OPERACION, LIMITACIONES_Y_PENDIENTES, PREGUNTAS_FRECUENTES_TI, RESUMEN_EJECUTIVO, SEGURIDAD, `evidencias/produccion_conteos_2026-12-07.md`). **No** hay que ajustar `GUIA_PRUEBA_REAL_B41.md`, `PLAN_CONSTRUCCION.md`, `DOCUMENTO_DATIC.md` ni `VALIDACION_PR_135.md`: solo citan `VALIDACION_SCRIPT_37.md`, que se queda (validado por otro agente el 8-dic-2026, `VALIDACION_AUDITORIA_BLOQUE_C.md`), `docs/presentacion/` (CHULETA, GUION_PRESENTACION, PREGUNTAS_DIFICILES), `supabase/README.md`, `supabase/47_*.sql`, `supabase/48_*.sql`, `supabase/00_instalar_todo.sql` (se regenera), `supabase/consultas/deshacer_47.sql` y `deshacer_48.sql`, `tests/*-47.test.mjs` y `tests/*-48.test.mjs`. El PDF del expediente se regenera después |
| `VALIDACION_SCRIPT_37.md` | se queda en `docs/backend/` | Es el rol del backend (`ce_app`) | — |

Recomendación: hacerlo **después** de la cita del 11-dic (el expediente y la presentación citan las rutas actuales).

## 7. Por verificar

1. Número de pruebas con base en GitHub Actions para `a87b46a` (los registros piden sesión: HTTP 403).
2. Qué registra el proxy de DATIC (dirección completa o sin consulta) y qué largo de dirección acepta (AD-34).
3. Cuánta memoria usa una copia ante varios cuerpos grandes a la vez (solo se midió el tiempo de uno de 50 MB).
4. `iss`/`aud` reales, Storage y Edge Functions reales (AD-29, B-43).
5. Si `ghcr.io/.../backend` está visible para el servidor (ya «por verificar» en la ronda 1).
6. Si P-16 quedó resuelta en producción (AD-15).

## 8. Estado de los hallazgos al 8-dic-2026 (`main` 156b004)

Anotado por el agente de documentos «Expediente al día y registro» (8-dic-2026); no cambia lo que la auditoría encontró, solo
dice qué pasó después. Cada cierre se comprobó leyendo `main` 156b004 en esa tarea.

| Id | Estado | Comprobación en `main` 156b004 |
|---|---|---|
| AD-27 | Cerrado (PR #138, validado: `VALIDACION_PR_138.md`) | `backend/src/control_entes/core/tope_cuerpo.py`; `main.py:228-230`; `core/config.py:50-57` (`CE_TOPE_CUERPO_BYTES`) |
| AD-28 | Cerrado (PR #136, validado: `VALIDACION_PR_136.md`) | `docs/backend/INSTALACION_SERVIDOR.md:3-9`; citas de línea revisadas otra vez contra 156b004 el 8-dic-2026 |
| AD-31 | Cerrado (PR #139, validado: `VALIDACION_PR_139.md`) | `main.py:94-130` (`/salud/lista`); `core/bd.py:150-201` |
| AD-37 y AD-8 | Cerrados (PR #139) | `core/cabeceras_seguridad.py:34` (`Cache-Control: no-store`); `main.py:240-241`; `backend/Dockerfile:41` (`--no-server-header`) |
| AD-41 | Cerrado (PR #139) | `core/errores.py:83-89` (404 y 405 en español) |
| AD-32 | Cerrado (PR #140, validado: `VALIDACION_PR_140.md`) | `core/contrato_openapi.py`; `main.py:258`; `backend/openapi.json`: 401 y 403 declarados en 84 de 86 operaciones, esquema `bearerAuth` (conteo con node) |
| AD-35 | Cerrado (PR #140) | `core/contexto_bd.py:96-97` (`pg_try_advisory_xact_lock`, espacio 7270). Pendiente aparte: el mismo candado dentro de `cargar_historico` para la carga que hace la 3.0 directo → script 58 (`docs/backend/SCRIPT_58.md`; ejecutado en prueba y producción el 18-dic-2026, `docs/backend/EJECUCION_SCRIPT_58.md`) |
| AD-38 | Cerrado (PR #140) | `core/config.py:58-67`, `:195-199`; `main.py:140` |
| AD-33, AD-34, AD-36, AD-40 | Corregidos el 16-dic-2026 (PR #194, validado) | `DISENO_BACKEND.md` §26: `shared/fechas.py`, `core/datos_y_archivo.py`, `core/limite_peticiones.py`, rutas en `backend/openapi.json` |
| AD-39 | Procedimiento escrito (16-dic-2026, validado en el PR #194); falta decidir si se borra | `INSTALACION_SERVIDOR.md` §8.1 |
| AD-33, AD-34, AD-36, AD-39, AD-40 (estado al 8-dic-2026) | Abiertos en 156b004 | `DISENO_BACKEND.md:1848` («No toca AD-33, AD-34, AD-36, AD-39 ni AD-40»); p. ej. AD-33 `modules/actividad/infraestructura/repositorio_bd.py:61` sigue con `isoformat()`; AD-40 `/api/v1/planes/acc` y `/api/v1/planes/hall` siguen en `openapi.json` |
| AD-29 | Abierto; depende de Erika | B-43 `[~]` y B-41 `[E]` (`PLAN_CONSTRUCCION.md:293`, `:295`): contraseña de `ce_app` y secreto de GitHub |
| AD-30 | Abierto; se presenta a DATIC como siguiente paso | B-50 `[ ]` (`PLAN_CONSTRUCCION.md:310`) |
| AD-42 | Abierto; propuesta de §6 para después del 11-dic | §6 |

Cifras al 8-dic-2026: `backend/openapi.json` en 156b004 tiene **70 rutas y 86 operaciones** (conteo con node; §1 dice 85
porque se contó en c261bed, antes de `/salud/lista`). Última corrida completa sin base: **2951 passed, 4 skipped, 9 xfailed**
(`VALIDACION_PR_140.md:202`).
