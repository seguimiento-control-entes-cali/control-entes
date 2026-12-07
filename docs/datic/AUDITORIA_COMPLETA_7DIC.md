# Auditoría completa del repositorio · 7-dic-2026

Mirada de un ingeniero de DATIC que recibe aplicaciones. **Solo lectura:** no se cambió código, scripts,
configuración ni Supabase. Base revisada: `origin/main` **cb15971** («Matriz de permisos por rol y módulo…», 7-dic-2026
00:55). Ramas abiertas del backend leídas sin unir: `feat/backend-b24-27` (b7e5132, PR #100) y `feat/backend-b30-31`
(8795ce5, PR #103). La rama `feat/backend-b32-33` existe solo en la carpeta local (apunta a 8795ce5, sin subir a GitHub). **Actualización del validador (7-dic):** ya está en GitHub (`origin/feat/backend-b32-33`) y el PR #100 ya se unió (`main` 0eca619).

**Capas evaluadas** (cada fila dice a cuál se refiere):

- **[2.6.2]** la app vieja: `src/` unida en un solo `index.html` (PWA).
- **[3.0]** la app nueva: `frontend/` (React + TypeScript), publicada en `/v3/`, conectada a Supabase directo.
- **[Backend]** `backend/` (FastAPI). **Aún no conectado a ninguna app**; en `main` solo tiene `GET /salud`.
- **[BD]** Supabase/PostgreSQL: scripts `supabase/01` a `41` (sin 11 ni 35 en el repositorio).

**Estados:** Completo · Parcial · Falta · **Por verificar** (cuando no se pudo comprobar con un archivo o un comando en esta
tarea). Las fuentes van como `archivo:línea`. Lo que no está en el repositorio (panel de Supabase, ajustes de GitHub) no
se afirma: queda «por verificar».

Esta auditoría **no repite** la ronda 1 del auditor DATIC (`docs/backend/AUDITORIA_DATIC.md`, hallazgos AD-1 a AD-26 y
F-1 a F-8): la usa como punto de partida, comprueba si cada hallazgo sigue vigente en cb15971 y agrega lo que pide este
encargo (13 puntos).

---

## 1. Estructura

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Separación frontend / backend | **Completo** | Nada. | Carpetas raíz `frontend/`, `backend/`, `supabase/`, `src/` (`git ls-tree origin/main`); `README.md:55-56` las describe. |
| Organización por módulos [3.0] | **Completo** | Nada. | `frontend/src/features/` con 17 módulos (actividad, auditoria, catalogos, … planes, requerimientos, sesion); fronteras vigiladas por `eslint-plugin-boundaries` (`frontend/package.json`, devDependencies) y la prueba `frontend/pruebas/fronteras.test.ts`. |
| Organización por módulos [Backend] | **Parcial** | Unir los PR #100 (identidad, auditoría) y #103 (catálogos, directorio) cuando estén validados; faltan historico, actividad, cruces, archivo, requerimientos, planes, sistema/cuentas (B-32 a B-37). | En `main`, `backend/src/control_entes/modules/` solo tiene `__init__.py` (listado del árbol); en la rama `feat/backend-b30-31` hay `auditoria`, `catalogos`, `directorio`, `identidad`; `docs/backend/PLAN_CONSTRUCCION.md:81-84` y `:277-285` en `[ ]`. |
| Capas (controller / service / repository) [Backend] | **Completo (en diseño y candados) · Parcial (en código)** | Seguir el mismo patrón en cada módulo nuevo. | Contratos de import-linter: `backend/pyproject.toml:79-106` («api > aplicacion \| infraestructura > dominio»; dominio no conoce web ni base). En la rama b30-31 cada módulo trae `api/rutas.py` (controlador), `aplicacion/casos.py` (servicio), `infraestructura/repositorio_bd.py` (repositorio), `dominio/modelos.py`. |
| Capas [3.0] | **Completo** | Nada. | `frontend/src/` separa `features/` (pantallas), `dominio/`, `datos/contratos` (interfaces de repositorio), `datos/supabase` y `datos/demo` (implementaciones). |
| Capas [2.6.2] | **Parcial (aceptado)** | No invertir: la 2.6.2 se retira (no tiene módulos ES). | 22 archivos `src/js/NN-*.js` que comparten un solo ámbito (CLAUDE.md, «Qué es la aplicación»); capa de datos aparte en `src/js/04-capa-de-datos.js`. |
| Tipos compartidos | **Parcial** | Generar los modelos del backend (o validar su forma) a partir de `frontend/src/datos/contratos/index.ts` o del `openapi.json`, para que front y back no se separen. | [3.0] tipos de la base generados y revisados en CI: `frontend/package.json` scripts `tipos:bd` / `tipos:bd:revisar`, archivo `frontend/src/datos/supabase/tipos.generados.ts`. [Backend] solo se comparten los códigos de error (prueba B-04: `PLAN_CONSTRUCCION.md:55`). No hay un paquete de tipos común. |
| `.env.example` | **Completo** | Al conectar la base (bloque B), agregar las variables de conexión. | `backend/.env.example` (`CE_ENTORNO`, `CE_ORIGENES_PERMITIDOS`) y `frontend/.env.example` (`VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). La 2.6.2 usa `configuracion.json` (solo clave pública). |
| README | **Completo** | Mantenerlo al día. | `README.md` (105 líneas, actualizado 5-dic), `backend/README.md`, `frontend/README.md`, `docs/README.md` (índice), `scripts/README.md`, `supabase/functions/README.md`, `tests/README.md`. |
| Orden del repositorio | **Parcial** | Fijar versiones de `etl/requirements.txt` o retirarlo en F8 (AD-26, abierto). Subir a GitHub la rama local `feat/backend-b32-33` (regla «Nada se pierde»; **hecho después del corte**: `origin/feat/backend-b32-33` existe). | `AUDITORIA_DATIC.md:96`; `git branch --list "*b32*"` muestra la rama local sin `origin/feat/backend-b32-33`. |

## 2. Base de datos

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Migraciones versionadas | **Completo** | Nada (aprovechar para documentar a DATIC el método). | Scripts numerados `supabase/01` a `41` idempotentes, con verificación al final; instalador generado `supabase/00_instalar_todo.sql` (`scripts/generar-instalador.mjs`, prueba `tests/instalador.test.cjs`); huella del esquema `supabase/huella_esquema.json` revisada en CI (`frontend/package.json`, `bd:huella:revisar`); guiones de vuelta atrás `supabase/consultas/deshacer_28.sql`, `deshacer_39.sql`, `deshacer_40.sql`. No se usa el formato de migraciones de la CLI de Supabase (decisión de diseño, no defecto). |
| Seeds (datos iniciales y ficticios) | **Completo** | Nada. | `supabase/02_seed.sql` (catálogos de entes y dependencias); `tests/sql/datos_ficticios_respaldo.sql`; `datos/demo/` (datos ficticios de la demo). |
| Llaves foráneas | **Parcial** | Decidir P23 (llaves de `created_by`, `accesos.user_id`, etc. hacia `profiles`). | `requerimientos` con `references` a `entes` y `dependencias` (`supabase/01_schema.sql:93-94`); llaves de id en histórico, directorio y notificaciones (scripts 32 y 33, en producción según CLAUDE.md); prueba `tests/llaves-foraneas.test.mjs`. Pendiente P23 «Pendiente de decisión» (`docs/LEY_1581_README.md:210`). |
| Índices | **Completo (por verificar el rendimiento)** | Medirlos con la prueba de carga (B-44 / P28). | 34 `create index` en los scripts 01-41 (conteo con grep) más los índices de llaves del script 34 (55→73 en producción, CLAUDE.md); `tests/medir-p20-p22.test.mjs`. |
| Campos de auditoría en cada fila (creado_por, fecha_creacion, modificado_por, fecha_modificacion) | **Parcial** | Si DATIC lo exige, agregar `updated_at`/`updated_by` en `requerimientos` y planes con un script nuevo; hoy esa información está en `audit_log` (más completa, pero exige consultar la bitácora). | `requerimientos` tiene `created_by` y `created_at` pero **no** `updated_by`/`updated_at` (`01_schema.sql:89-104`); `profiles` solo `created_at` (`01_schema.sql:45-53`); `directorio` sí tiene `updated_by` (`00_instalar_todo.sql:551`). Cada cambio queda en `audit_log` con usuario, fecha y «de → a» (`01_schema.sql:153-164`, `:197-205`). |
| Borrado lógico | **Parcial (por diseño)** | Documentar a DATIC la regla: requerimientos no se borran; planes van a papelera restaurable desde la bitácora; documentos con `eliminado_at`. Definir con la TRD cuándo se borra de verdad (P11). | `requerimientos`: no existe política `for delete` (solo `req_read`, `req_ins`, `req_upd`, `01_schema.sql:354-362`): nadie la borra por la API. `archivo_documentos.eliminado_at`/`eliminado_por` (`00_instalar_todo.sql:2100-2101`); papelera y `pm_restaurar` (`00_instalar_todo.sql:2165-2259`). Planes, hallazgos y acciones sí tienen borrado físico (`28_planes_quien_hace_que.sql:214,236,258`), recuperable desde `audit_log`. |
| Copias de seguridad automáticas | **Completo (copia) · Falta (simulacro periódico y RTO)** | Acordar RTO con DATIC; simulacro de restauración programado (p. ej. trimestral); cifrar las copias de Supabase (P27). | Diaria: `supabase/38_respaldo_diario.sql`, `CONSERVAR = 14` (`supabase/functions/respaldo/index.ts:40`); externa semanal cifrada `.github/workflows/copia-externa.yml:15-18`; restauración `scripts/restaurar-respaldo.mjs` (probada una vez en `control-entes-prueba` el 7-nov, CLAUDE.md bloqueo 4). RPO de 1 día escrito (`docs/RESPALDOS.md:63`); RTO y simulacro «pendientes» (`RESPALDOS.md:64`). |
| Paridad repositorio ↔ producción | **Por verificar** | Nueva comparación de huellas de funciones (solo lectura) antes del bloque C (AD-15). | P-16: 5 funciones distintas (`docs/backend/PREGUNTAS_ABIERTAS.md:23`); los scripts 39/40 ajustaron `pm_revisar_avance` (commits a9731a9, d2f27b8). No se halló una comparación completa posterior. |
| RLS en todas las tablas | **Completo** | Nada. | Las 27 tablas `create table` de los scripts 01-41 tienen su `enable row level security` (recorrido con grep: 0 tablas sin RLS); 158 `create policy`. |

## 3. Seguridad

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Login seguro [2.6.2, 3.0, BD] | **Completo (Super administrador) · Parcial (otros roles)** | Decidir MFA obligatorio para Control Interno y Alcalde (P14, AD-18). | Ingreso con Supabase Auth; la base solo reconoce el rol de Super administrador con sesión `aal2` (código de dos pasos): `supabase/27_admin_exige_codigo.sql:1-10`; la función `gestion-cuentas` también lo exige (`supabase/functions/gestion-cuentas/index.ts:32,42`). Solo correos `@cali.gov.co` (`supabase/07_correo_institucional.sql:4`). P14 «Pendiente de decisión» (`docs/LEY_1581_README.md:189`). |
| Login [Backend] | **Parcial** | Conectar en preproducción (B-43) con `CE_AUTH_MODO=jwks`. | B-23 validado y unido (b0b2d92; `PLAN_CONSTRUCCION.md:80`); por defecto `CE_AUTH_MODO=apagado` niega todo (`backend/src/control_entes/main.py:7-9`, `:123-126`). |
| Contraseñas con hash | **Completo (delegado) · Por verificar (algoritmo)** | Pedir a Supabase/DATIC la confirmación del algoritmo y de la protección contra contraseñas filtradas (V2.1.7). | La app no guarda contraseñas: `profiles` no tiene columna de clave (`01_schema.sql:45-53`); las maneja Supabase Auth (fuera del repositorio). Política propia: 10 caracteres con letras y números (`docs/SEGURIDAD.md:19`), por debajo de ASVS V2.1.1 (12); se deja así por decisión de Erika del 5-dic (CLAUDE.md). |
| Roles y permisos por dependencia | **Completo (técnico) · Parcial (normativo)** | Hacer el script 43 «Registrar la suscripción»; actualizar citas a REG-ORG-0073; reglas para cerrar planes y borrar hallazgos; validar la matriz con el DACI y Jurídica. | 5 roles en la base (`01_schema.sql:49-50`); RLS por dependencia; matriz `docs/datic/MATRIZ_PERMISOS_ROLES.md` (5 brechas en `:44-60`); scripts 39 y 40 en producción (CLAUDE.md). |
| Políticas RLS | **Completo** | Medir rendimiento antes de optimizar (P26). | 27/27 tablas con RLS y 158 políticas (grep); pruebas por rol en PostgreSQL real (PGlite) en CI: `tests/rls.test.mjs`, `permisos-sobrantes`, `rol-nulo-niega`, `permisos-planes-39-40` (`tests/ejecutar-pruebas.cjs:10-13`; `CE_PGLITE` fijado en `.github/workflows/pruebas.yml:17-21`). |
| Validación de entradas | **Completo (base) · Parcial (pantallas)** | En el backend, validar cada entrada con modelos Pydantic al hacer cada módulo (ya es el patrón). | La base rechaza lo inválido aunque se salte la pantalla: formato de radicado, fechas, cierre con ORFEO (`01_schema.sql:95-116`), guardas de cierre (`39_alinear_permisos_planes.sql:522`). Validación en pantalla: no se revisó formulario por formulario (**por verificar**). |
| Inyección SQL | **Completo** | Mantener los candados. | [2.6.2/3.0] solo usan la API de Supabase con parámetros (`.from()`, `.rpc()`; 79 llamadas en `frontend/src/datos/supabase/index.ts`). [Backend] asyncpg con consultas parametrizadas y candado que revisa el árbol sintáctico del código (`backend/tests/unit/test_candados_sql.py`, B-22b en `PLAN_CONSTRUCCION.md:124`). |
| XSS [3.0] | **Completo** | Nada. | React escapa el texto; 0 usos de `dangerouslySetInnerHTML` en `frontend/src` (grep). |
| XSS [2.6.2] | **Parcial / por verificar** | Si la 2.6.2 sigue en uso, revisar uno a uno los 103 `innerHTML`; si se retira, no invertir. | Función de escape `esc` (`src/js/02-utilidades.js:12-16`) usada en las plantillas; no se comprobó que los 103 `innerHTML` (grep) la usen todos. |
| Política de contenido (CSP) | **Falta** | Agregar CSP con `<meta http-equiv>` en la 3.0 (GitHub Pages no permite cabeceras) y cabeceras de seguridad en el backend o en el proxy de DATIC (AD-8). | Búsqueda de `Content-Security-Policy` en `src/`, `frontend/index.html`, `public/`, `scripts/`: sin resultados. Sin cabeceras HSTS ni `X-Content-Type-Options` en `backend/src` de `main` ni de la rama b30-31 (`git grep`). |
| CORS [Backend] | **Completo** | Nada. | Lista cerrada, sin comodines, solo `https://` en producción: `backend/src/control_entes/core/config.py:42,142-148`; middleware con métodos y cabeceras limitados (`main.py:98-105`); prueba `backend/tests/unit/test_cors.py`. CORS de la API de Supabase: lo maneja Supabase (**por verificar**). |
| Límite de peticiones (rate limiting) | **Parcial** | Unir el limitador del PR #103; ampliarlo por usuario y ruta (carga de Excel, importación) (AD-7). Confirmar los límites de Supabase Auth en el panel. | `main`: ninguno en `backend/src`. Rama b30-31: `core/limite_frecuencia.py` solo para operaciones caras (verificación de la cadena), en memoria por copia (líneas 1-12). La base limita errores registrados a 20 por hora (`frontend/src/features/navegacion/reportar-errores.ts:1-2`). Límites de Supabase Auth: **por verificar** (no están en el repositorio). |
| Secretos fuera del código | **Completo** | Agregar un escáner de secretos en CI (p. ej. el de GitHub o gitleaks), junto con AD-9. | Solo la clave publicable en `configuracion.json`; `scripts/build.mjs:52-53` se niega a construir con una `service_role`; `backend/core/config.py` rechaza claves `sb_secret_` y `service_role` (prueba B-03, `PLAN_CONSTRUCCION.md:54`); `datos_privados/` en `.gitignore`. |
| HTTPS | **Completo (hoy) · Por verificar (backend)** | Definir con DATIC el proxy y su certificado. | GitHub Pages y Supabase se usan con `https://` (`docs/DESPLIEGUE.md`, CLAUDE.md); el backend exige `https://` en orígenes de producción (`config.py:42`) y se publica solo por proxy HTTPS (`docs/backend/INSTALACION_SERVIDOR.md:22,101-104`, ejemplo «por verificar contra el proxy real»). |
| Revisión de dependencias vulnerables | **Falta** | Dependabot, `npm audit`, `pip-audit` y escaneo de la imagen en CI (AD-9; PR #84 en borrador). Fijar por huella las acciones de 4 flujos (F-3) y `permissions:` en `pruebas.yml` y `frontend.yml` (F-4). | No existe `.github/dependabot.yml` (`ls .github` solo `workflows`); `pruebas.yml:10-11` y `frontend.yml:18-19` usan `actions/checkout@v4` por etiqueta; `pruebas.yml` y `frontend.yml` sin `permissions:` (grep de los flujos). |
| Protección de `main` | **Parcial (decidido así por ahora)** | Al terminar el trabajo con agentes: exigir aprobación humana y aplicar reglas a administradores (F-2). | Decisión de Erika del 5-dic (CLAUDE.md, «Decisiones de Erika sobre la auditoría DATIC»). |
| Canal para reportar vulnerabilidades | **Falta** | Agregar `SECURITY.md` (F-7). | `git ls-files` sin `SECURITY.md` ni `CODEOWNERS`. |

## 4. Auditoría (quién hizo qué)

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Quién crea, edita o elimina un requerimiento, con fecha y hora | **Completo** | Nada. | Disparador `trg_audit_req after insert or update or delete on public.requerimientos` (`supabase/01_schema.sql:229-230`); guarda usuario (puesto por el servidor, `auth.uid()`), hora y cambios «de → a» (`01_schema.sql:178-205`). |
| Bitácora inmutable y verificable | **Completo** | Guardar fuera de Supabase la huella del último eslabón (P9). | Cadena SHA-256 (`01_schema.sql:166-176`); disparadores que impiden modificar o borrar `audit_log` (`01_schema.sql:219-226`); `verificar_cadena_auditoria()`; pantalla Auditoría en la 3.0 (`frontend/src/features/auditoria/`). P9 pendiente (`docs/LEY_1581_README.md:184`). |
| Auditoría de las demás tablas sensibles | **Completo** | Nada. | Disparadores en profiles, alertas, entes, dependencias, directorio, notificaciones, informes, cruces, cuentas, planes, hallazgos, acciones, avances, traslados, prórrogas, documentos, informes de avance, avisos (`01_schema.sql:229-246`; `04:54-56`; `05:42`; `08:47-49`; `10:21`; `13:171-177`; `16:31`; `18:41`; `20:112,222,249`; `24:43`). |
| Quién **descarga** un soporte o documento | **Falta** | Registrar cada descarga (p. ej. una función `registrar_descarga` que firme la URL y escriba en una tabla auditada), o hacerlo en el backend (módulo `archivo`, B-34). Decidir con Jurídica si es obligatorio. | Las descargas usan `createSignedUrl` / `download` directo a Storage sin escribir nada: `src/js/04-capa-de-datos.js:624`, `frontend/src/datos/supabase/index.ts:758,850,924,1064`. Solo los informes ejecutivos generados quedan registrados (`supabase/05_actividad_informes.sql:14-23`) y los ingresos en `accesos` (`05:6-10`). |
| Celular en la auditoría | **Completo (desde el 41) · Parcial (lo antiguo)** | Jurídica y DATIC deciden sobre las 125 filas antiguas con celular (C9-b). | Script 41 en producción (CLAUDE.md); prueba `tests/auditoria-oculta-celular.test.mjs`. |

## 5. Funcionalidad del negocio

Se evalúa la app en uso (**[3.0]**, con la 2.6.2 igual). El backend todavía no ofrece ninguna de estas funciones.

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Registro de requerimientos por ente de control | **Completo** | Nada. | `requerimientos.ente_id` obligatorio con llave a `entes` (`supabase/01_schema.sql:93`); pantallas `frontend/src/features/requerimientos/PantallaRequerimientos.tsx` y `PantallaCarga.tsx`. |
| Radicados | **Completo** | Nada. | Formato y unicidad en la base: `requerimientos_radicado_fmt`, `requerimientos_radicado_unq`, `requerimientos_orfeo_unq` (`01_schema.sql:108-110`). |
| Fechas de vencimiento | **Completo** | Nada. | `fecha_limite` obligatoria y no anterior a la radicación (`01_schema.sql:97,111`); fecha de Colombia en el servidor (script 22, `tests/fecha-colombia.test.cjs`). |
| Responsables | **Completo** | Nada. | `dependencia_id` obligatorio (`01_schema.sql:94`); directorio de secretarios y directores (`04_directorio_notificaciones.sql:7`). |
| Estados | **Parcial (por diseño)** | Si el negocio pide más estados (p. ej. «en trámite», «prorrogado») para requerimientos, script nuevo; los planes ya tienen estados propios. | Requerimientos solo `abierto` / `cerrado` (`01_schema.sql:98`); el semáforo agrega la urgencia. |
| Adjuntos | **Completo** | Nada. | Cierre con PDF obligatorio y huella (`soporte_path`, `soporte_hash`, `01_schema.sql:101-102`; guarda `trg_req_cierre_guard`, `39_alinear_permisos_planes.sql:522`); archivo documental de planes (`20_norma_cgsc_y_memoria.sql:172`). |
| Alertas de vencimiento por correo | **Parcial (construido, apagado)** | Que DATIC entregue la cuenta SMTP (`SMTP_USER`, `SMTP_PASS`); autorizar el piloto; instalar el 24 y la función `avisos-planes` en producción. | Funciones `supabase/functions/resumen-semanal/index.ts:15-16` (pide SMTP) y `avisos-planes/` (72 verificaciones, `tests/avisos-planes.test.cjs`); resumen desactivado desde el 29-oct y el 24 no instalado en producción (CLAUDE.md). Hoy la alerta efectiva es la pantalla de Alertas y el envío manual por WhatsApp (`frontend/src/features/requerimientos/PantallaAlertas.tsx`, `notificaciones`). |
| Semáforo de cumplimiento | **Completo** | Nada. | Vista `v_requerimientos` (`01_schema.sql:124-138`, umbral `dias_rojo` configurable `:18`); recálculo en el navegador (`src/js/05-reglas-de-negocio.js:15`); pantalla Cumplimiento (`frontend/src/features/cumplimiento/`). |
| Historial de respuestas | **Parcial** | Si se necesita más de una respuesta por requerimiento (respuestas parciales, reiteraciones), diseñar una tabla de respuestas; hoy el historial está solo en la bitácora. | Un requerimiento guarda una sola respuesta (`orfeo_salida`, `fecha_cierre`, `01_schema.sql:99-100`); cada cambio queda en `audit_log`; «Proyectar respuesta» genera el oficio en Word (`supabase/30_proyectar_respuesta.sql:2`). Histórico 2024-2026 aparte (`03_historico.sql`). |
| Búsqueda y filtros | **Completo** | Nada. | `filtrarRequerimientos` (`frontend/src/features/requerimientos/PantallaRequerimientos.tsx:15,384`); filtros en histórico, cumplimiento, planes. |
| Exportación a Excel | **Parcial** | Requerimientos e histórico exportan **CSV** (abre en Excel); si DATIC o el usuario exige `.xlsx`, cambiarlo usando SheetJS, que ya está en el proyecto. | CSV: `PantallaReportes.tsx:28`, `PantallaHistorico.tsx:106-110`; `.xlsx` en Planes (`frontend/src/dominio/planes-exportar.ts`) con SheetJS 0.20.3 (`frontend/package.json`). |
| Exportación a PDF | **Parcial** | Se hace con «Imprimir → Guardar como PDF» del navegador; si se requiere un PDF generado con membrete y huella sin pasar por la impresora, agregarlo. | `window.print()` en `PantallaReportes.tsx:20` y `frontend/src/features/informe/PantallaInforme.tsx:320`; el informe ejecutivo registra su huella (`05_actividad_informes.sql:14-23`). |
| Tablero de indicadores | **Completo** | Nada. | Centro de mando (`frontend/src/features/mando/PantallaMando.tsx`), tablero (`requerimientos/PantallaTablero.tsx`), cumplimiento e informe ejecutivo. |
| Planes de mejoramiento | **Parcial** | Brechas normativas de la matriz (script 43, citas REG-ORG-0073, cierre y borrado con regla). | `docs/datic/MATRIZ_PERMISOS_ROLES.md:44-60`. |

## 6. Manejo de errores

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Formato único de respuesta [Backend] | **Completo** | Nada. | RFC 9457 `application/problem+json` con `codigo` estable (`backend/src/control_entes/core/errores.py:1,22`); prueba `backend/tests/unit/test_errores.py` (401 a 500, B-04). |
| Formato de error [3.0] | **Completo** | Nada. | Clase `ErrorDatos` con tipo en los contratos compartidos (`frontend/src/datos/contratos/index.ts:33`). |
| Mensajes claros al usuario | **Completo (2.6.2 y 3.0)** | Nada. | Traducción de errores de la base a frases (`src/js/04-capa-de-datos.js:629-636`: «Ese radicado ya existe…», «Tu rol no tiene permiso…»). |
| Páginas de error | **Parcial** | Una pantalla «no encontrada» con explicación (hoy redirige en silencio al inicio); el límite de errores ya existe. | Ruta `*` redirige a la pantalla inicial (`frontend/src/features/navegacion/Marco.tsx:298`); límite de errores de React (`frontend/src/shared/ui/LimiteErrores.tsx:17`). |
| Logs [Backend] | **Completo** | Definir con DATIC rotación y conservación (AD-10). | Registro en JSON por línea con id de petición, sin token ni cuerpo (`backend/src/control_entes/core/registro.py:12,47-56`; prueba `test_registro.py`, B-05). |
| Logs [2.6.2 / 3.0] | **Completo** | Nada. | Errores del navegador a «Configuración → Salud del sistema», máx. 5 por sesión y 20 por hora en el servidor (`frontend/src/features/navegacion/reportar-errores.ts:1-7`; `supabase/17_respaldos_y_monitoreo.sql:50`, `registrar_error_app`). |

## 7. Frontend

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Diseño responsive | **Completo** | Nada. | Las dos versiones usan los mismos estilos (`frontend/src/styles/diseno-2x.css:1-18`), con hoja de celular `src/css/10-celular.css` y 17 `@media` en `src/`; el recorrido automático usa ancho de celular 390 px (`tests/e2e/recorrido.py:16`). |
| Estados de carga y vacío | **Completo [3.0]** | Nada. | Clase `.cargando` (`frontend/src/styles/base.css`), 26 apariciones de «Cargando» y 81 de mensajes vacíos en `frontend/src` sin pruebas (grep). |
| Confirmación antes de eliminar | **Completo (por muestreo)** | Nada. | 93 apariciones de confirmación en la 3.0 y 55 en la 2.6.2 (grep); los requerimientos no se pueden borrar (§2). No se revisó botón por botón. |
| Accesibilidad (teclado, lectores) | **Parcial** | Agregar una prueba automática (p. ej. axe) y una revisión manual con teclado y lector de pantalla; revisar los diálogos (solo 3 con `role="dialog"`/`aria-modal`). | 121 atributos `aria-` y texto solo para lectores (`.solo-lector`, `base.css`) en la 3.0; 8 manejadores de teclado (grep). Sin herramienta de accesibilidad en el repositorio (búsqueda de `axe`, `pa11y`, `lighthouse`: solo dentro de `package-lock.json`). |
| Contraste | **Por verificar** | Medir los colores del diseño (`src/css/01-base-y-variables.css`) con una herramienta WCAG AA. | No hay medición en el repositorio. |
| Validación de formularios | **Parcial / por verificar** | Revisión formulario por formulario; la base valida igual (§3). | Ver fila «Validación de entradas». |

## 8. Pruebas

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Unitarias | **Completo** | Nada. | 3.0: 99 archivos de prueba en `frontend/` (Vitest); backend: 32 archivos `test_*.py` con 429 funciones `def test_` (conteo por grep, no por ejecución); raíz: 24 archivos `tests/*.test.*`. |
| Integración | **Completo** | Nada. | Permisos en PostgreSQL real (PGlite) en CI (`.github/workflows/pruebas.yml:17-21`); backend contra PostgreSQL local (`backend/tests/integracion/`, 10 archivos); paridad 2.x ↔ 3.0 (`frontend/pruebas/paridad-*.test.ts`, 22 archivos). |
| End-to-end | **Parcial** | Llevar el recorrido a CI y crear uno para la 3.0 (y luego con el backend) (AD-20). | `tests/e2e/recorrido.py` (Playwright, abre todas las vistas por rol) cubre solo la 2.6.2 y se corre a mano; búsqueda de `e2e`/`recorrido`/`playwright` en `.github/workflows`: sin resultados. |
| **Cobertura (porcentaje)** | **Falta · no medida** | Frontend: instalar `@vitest/coverage-v8` y correr `npx vitest run --coverage` en `frontend/`. Backend: agregar `pytest-cov` y correr `uv run pytest --cov=control_entes`. Raíz: `npx c8 node tests/ejecutar-pruebas.cjs`. Publicarla en CI (informativa al principio). | Búsqueda de `coverage`, `pytest-cov`, `--cov` en `frontend/vite.config.ts`, `frontend/package.json`, `backend/pyproject.toml` (main y ramas b24-27 y b30-31), `package.json` y los flujos: **sin resultados**. No se corrió nada pesado en esta tarea (restricción del encargo). |
| Pruebas obligatorias en GitHub | **Completo** | Nada. | Obligatorias en `main`: `pruebas`, `frontend` ×2 y `backend-puerta` (CLAUDE.md, «HECHO 5-dic»; AD-11 cerrado). |

## 9. Calidad del código

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| ESLint | **Completo** | Considerar `no-console` (ver abajo). | 2.6.2: `.eslintrc.json` (`npm run lint`); 3.0: `frontend/eslint.config.js` con `typescript-eslint`, `react-hooks`, `boundaries`; backend: `ruff check` (`.github/workflows/backend.yml:81`). |
| Prettier / formato | **Completo** | Nada. | `formato:revisar` en la raíz y en `frontend/package.json`; `ruff format --check` (`backend.yml:83`); en CI (`pruebas.yml:23`). |
| TypeScript estricto | **Completo** | Nada. | `frontend/tsconfig.app.json:14-18` (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`); 0 `as any`/`: any` y 1 `@ts-…`/`eslint-disable` fuera de pruebas (grep). Backend: `mypy` estricto (`backend.yml:85`; B-09). |
| Sin `console.log` | **Completo (con 7 `console.error` justificados)** | Opcional: regla `no-console` que permita solo `error`. | 0 `console.log`/`debug` en `src/js` y `frontend/src` (grep); 6 `console.error` en la 2.6.2 (`src/js/08:626`, `10:112,134`, `20:36`, `21:93,143`) y 1 en el límite de errores de la 3.0 (`LimiteErrores.tsx:17`). En el backend, `print` solo en la herramienta de desarrollo `herramientas/esquema_conocido.py:147-155`. |
| Sin código muerto | **Por verificar** | Correr una herramienta de detección (p. ej. `knip` en la 3.0 y `vulture` en el backend). | `noUnusedLocals` y la regla `no-unused-vars` cubren variables, no archivos ni exportaciones sin uso; no hay herramienta para eso en el repositorio. |

## 10. Despliegue

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Ambiente de desarrollo | **Completo** | Nada. | 2.6.2: `npm run dev` con datos ficticios (`package.json`, `scripts/servidor.mjs`); 3.0: `vite` con `VITE_VARIANTE=demo` por defecto (`frontend/vite.config.ts:14`); backend: `CE_ENTORNO=desarrollo` (`backend/.env.example`). |
| Ambiente de pruebas | **Parcial** | Alojamiento de preproducción del backend (B-42, bloqueado hasta decidir con DATIC el 11-dic); igualar la clave de la bóveda de prueba (lo hace Erika). | Base de prueba `control-entes-prueba` (CLAUDE.md); app de prueba en `/prueba/` con datos ficticios (`.github/workflows/publicar.yml:20-25`). Backend sin lugar donde correr: B-42 `[B]` (`PLAN_CONSTRUCCION.md:293`). |
| Ambiente de producción | **Parcial** | Decidir dónde vive la producción (plan gratuito de Supabase sin garantía ni copias del proveedor, F-1) en la cita del 11-dic. | 3.0 en GitHub Pages `/v3/` + Supabase `xnerfqmjgunqddpwpoep` (CLAUDE.md); `docs/RESPALDOS.md:247`; `.github/workflows/mantener-activo.yml:1-2` (evita que el plan gratuito se pause). |
| Docker | **Parcial** | Confirmar la visibilidad del paquete en `ghcr.io` o documentar el token de lectura (AD-19); un `docker-compose` de ejemplo para DATIC (por decidir). | `backend/Dockerfile` (imágenes fijadas por digest, B-17, `PLAN_CONSTRUCCION.md:120`); publicación en `ghcr.io` solo al unir a `main` (`.github/workflows/backend.yml:2,147`). Las apps web son archivos estáticos (no necesitan contenedor). |
| CI/CD | **Completo (CI) · Parcial (CD)** | Fijar por huella las acciones restantes (F-3); la publicación sigue manual a propósito. | 6 flujos (`.github/workflows/`: backend, copia-externa, frontend, mantener-activo, pruebas, publicar); publicar solo a mano (`publicar.yml:6-7`, `workflow_dispatch`) y con `node scripts/publicar-pages.mjs` (CLAUDE.md). |
| Variables por ambiente | **Completo** | Al conectar la base, agregar las del pool (AD-3). | `VITE_VARIANTE` / `VITE_SUPABASE_*` (`frontend/.env.example`); `configuracion.json` y variantes `institucional`/`demo`/`privada` (`package.json` scripts); `CE_*` validadas al arrancar (`backend/src/control_entes/core/config.py:27,80-148`). |

## 11. Monitoreo

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Logs estructurados | **Completo [Backend] · Parcial [Supabase/app]** | Definir con DATIC dónde se guardan los registros del backend y por cuánto tiempo (AD-10). | Backend en JSON (`core/registro.py:47`); app: tabla `eventos_sistema` (`supabase/17_respaldos_y_monitoreo.sql:27`) y `registrar_error_app` (`17:50`). Registros propios de Supabase: en su panel (**por verificar** cuánto los conserva el plan gratuito). |
| Alertas de errores | **Parcial** | Canal de aviso a un responsable (correo o chat) cuando falle la copia, haya errores repetidos o se rompa la cadena; métricas del backend (latencia, errores) con umbrales (AD-10). | Existen avisos dentro de la app («Salud del sistema») y en GitHub: la copia externa falla si la última copia tiene más de `MAX_DIAS` (3) (`scripts/copia-externa.mjs`, AD-6) y `mantener-activo.yml` avisa con `::warning` (`:58`). Búsqueda de `prometheus`/métricas en `backend/src`: sin código (AD-10). Nadie recibe un aviso automático fuera de GitHub. |

## 12. Documentación para la entrega a DATIC

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Manual técnico | **Parcial (desactualizado)** | Actualizar «4. Manual técnico de construcción» con la 3.0, el backend y los scripts 24-41, o declarar que `DOCUMENTO_DATIC.md` lo reemplaza. | `docs/manuales/4. Manual técnico de construcción.docx/.pdf`, último cambio 23-nov-2026 (`git log -- docs/manuales`), antes de los scripts 36-41 y de B-23. |
| Manual de usuario | **Parcial** | Revisar los manuales con las decisiones del 5-dic (permisos de planes 39/40, copia diaria). | Manuales 2 (manejo y administración), 3 (módulos) y 5 (planes) en Word y PDF, del 23-nov (`docs/manuales/`). |
| Diagrama de arquitectura | **Parcial** | Actualizar o retirar `docs/ARQUITECTURA.md` (no menciona la 3.0 ni el backend). El diagrama vigente está en `DOCUMENTO_DATIC.md`. | `docs/datic/DOCUMENTO_DATIC.md` §3.1-3.5 (8 bloques `mermaid`); `docs/ARQUITECTURA.md` del 28-oct con 0 menciones de `frontend`, `backend`, `FastAPI` o `React` (grep). |
| Modelo de datos | **Parcial (desactualizado)** | Actualizar `docs/MODELO_DE_DATOS.md` a los scripts 38-41 y agregar un diagrama entidad-relación. | `docs/MODELO_DE_DATOS.md:3-4` dice «hoy del 01 al 37»; el repositorio llega al 41. Sin diagrama ER (búsqueda de `mermaid` en ese archivo: 0). |
| Documentación de la API | **Parcial** | Backend: el `openapi.json` crecerá con cada módulo (ya se revisa en CI). Documentar las funciones RPC de Supabase que usan las apps (hoy la «API» real). | `backend/openapi.json` en `main` solo tiene `/salud` (`:32-33`); prueba `tests/contrato/test_openapi.py` (B-11). Las RPC están en los scripts SQL, sin un índice propio. |
| Guía de instalación y despliegue | **Parcial** | Completar los «por verificar» del servidor con DATIC (AD-19). | `docs/DESPLIEGUE.md` (apps y base), `docs/backend/INSTALACION_SERVIDOR.md` (con «por verificar» en `:20,24,97,118-119,139`), manual 1. |
| Inventario de dependencias | **Completo** | Nada. | Versiones fijadas: `package.json`, `frontend/package.json`, `backend/uv.lock`; `docs/backend/INVENTARIO.md`; `vendor/web/LEEME.md` (huellas). |
| Inventario de licencias | **Falta (parcial)** | Agregar la 3.0 y el backend a `LICENCIAS-TERCEROS.md` (generar desde `package-lock.json` y `uv.lock`); elegir la licencia del código propio (archivo `LICENSE`) con Jurídica (AD-21). | `LICENCIAS-TERCEROS.md` del 29-oct, 0 menciones de FastAPI, React o asyncpg (grep); no existe `LICENSE` en la raíz (`git ls-files`). |
| Documento de entrega | **Parcial** | Actualizar `docs/ENTREGA_DATIC.md` y `docs/LEY_1581_README.md` (P20-P22, P31) que contradicen el estado real (AD-13). | `docs/LEY_1581_README.md:216-218` (P29-P31 dicen que el backend no se construye aquí); `DOCUMENTO_DATIC.md` §11.2 lista los documentos desactualizados. |
| Operación y soporte (SLA) | **Falta** | Documento corto: quién atiende, horario, tiempos (AD-22). | `AUDITORIA_DATIC.md:92`. |

## 13. Normativa

| Elemento | Estado | Qué hay que hacer | Evidencia |
|---|---|---|---|
| Ley 1581 de 2012 (tratamiento de datos) | **Parcial** | Jurídica y DATIC: P1 (política de la Alcaldía, número del decreto **por verificar**), P4 (RNBD), P6 (contratos con Supabase, GitHub y correo; transmisión internacional a East US), P7 (incidentes). | `docs/LEY_1581_README.md:171-177` (P1 y P4 «Por verificar», P5 y P7 «Pendiente»); revisores definidos por Erika (CLAUDE.md, «Ley 1581»). |
| Política de privacidad / aviso en la app | **Falta** | Jurídica redacta el aviso; se agrega en la pantalla de ingreso y donde se piden datos (P2). | P2 «Pendiente» (`LEY_1581_README.md:172`); 0 menciones de «privacidad» o «tratamiento de datos» en `src/js` y `frontend/src` (grep). |
| Derechos de los titulares (consultas y reclamos) | **Falta** | Canal y registro con plazos de 10 y 15 días hábiles (P5, P15). | `LEY_1581_README.md:175,190`. |
| Retención documental | **Falta** | Definir con la TRD de la Alcaldía cuánto se guarda cada cosa y programar el borrado por antigüedad; decidir la auditoría frente a la supresión (P10, P11). | `LEY_1581_README.md:185-186` («Hoy no hay borrado por antigüedad»). |
| Cifrado de datos personales (celular) | **Parcial (decidido, sin hacer)** | Script 42 (pgcrypto + Vault) con ensayo en prueba; crear el secreto requiere el «sí» de Erika. | Decisión del 5-dic (CLAUDE.md, «Cifrado del celular»); en `supabase/` no existe un script 42 (listado). |
| Minimización y enmascarado en el servidor | **Parcial** | P13/B-38 tras decidir P-09 (quién ve el dato completo). | Hoy `maskPII` en el navegador (`docs/SEGURIDAD.md:9-11`); P13 «Pendiente» (`LEY_1581_README.md:188`). |
| Copias cifradas | **Parcial** | Cifrar las copias del depósito de Supabase (P27); la externa ya va cifrada (con AES-CBC, ver F-5). | `LEY_1581_README.md:214`; `.github/workflows/copia-externa.yml` (`openssl enc -aes-256-cbc -pbkdf2`, AUDITORIA_DATIC F-5). |
| Norma de planes (CGR) | **Parcial** | Actualizar citas de la REG-ORG-0066 a la REG-ORG-0073 de 2026; leer el texto oficial de la Resolución 1000.30.00.24.043 de 2024 de la Contraloría de Cali (no se pudo). | `docs/datic/MATRIZ_PERMISOS_ROLES.md:27-29,50-51`. |

---

## 14. Plan priorizado

### Crítico (seguridad y pérdida de datos) — antes de presentar la app como «lista» a DATIC

1. **Dónde vive la producción (F-1).** Hoy: plan gratuito de Supabase, sin copias del proveedor ni garantía. Decidirlo en
   la cita del 11-dic; de eso dependen copias, monitoreo y el alojamiento del backend.
2. **Restauración probada y RTO.** La copia diaria ya existe; falta acordar el RTO con DATIC y hacer un simulacro de
   restauración programado (la última prueba real fue el 7-nov en `control-entes-prueba`).
3. **Ley 1581 mínima para operar:** aviso de privacidad en la app (P2), política de la Alcaldía (P1), contratos y
   transmisión internacional (P6) y procedimiento de incidentes (P7). Los lidera Jurídica/DATIC.
4. **Cifrado del celular (script 42)** y de las copias de Supabase (P27), ya decididos o por decidir.
5. **Revisión automática de dependencias vulnerables y de secretos en CI** (AD-9): Dependabot, `npm audit`, `pip-audit`,
   escaneo de la imagen, escáner de secretos; fijar las acciones de GitHub por huella (F-3) y `permissions:` (F-4).
6. **CSP en la 3.0 y cabeceras de seguridad** del backend o del proxy (AD-8).
7. ~~**Subir a GitHub la rama local `feat/backend-b32-33`**~~ (hecho después del corte: `origin/feat/backend-b32-33` existe).

### Importante

8. Terminar y validar el backend por bloques: PR #100 (B-24 a B-27) **ya unido** (`main` 0eca619); unir #103 (B-30, B-31) con validación de otro
   agente; seguir con B-32 a B-38; preproducción (B-42) y prueba de carga (B-44).
9. Registrar las **descargas** de soportes y documentos en la auditoría (hoy no quedan).
10. **Cobertura medida** en las tres capas y el recorrido E2E en CI, con uno nuevo para la 3.0 (AD-20).
11. Alertas a una persona (correo o chat) ante copia fallida, errores repetidos o cadena rota (AD-10); activar el correo
    de vencimientos cuando DATIC entregue la cuenta SMTP.
12. MFA obligatorio para Control Interno y Alcalde (P14), y límite de peticiones ampliado (AD-7).
13. Brechas de permisos de Planes: script 43 «Registrar la suscripción», regla para cerrar planes y borrar hallazgos,
    citas a la REG-ORG-0073; validación de la matriz con el DACI y Jurídica.
14. Retención documental con la TRD (P10, P11) y canal de derechos de los titulares (P5, P15).
15. Actualizar documentos desactualizados: `ARQUITECTURA.md`, `MODELO_DE_DATOS.md` (con diagrama entidad-relación),
    manual técnico, `ENTREGA_DATIC.md`, `LEY_1581_README.md`; inventario de licencias de la 3.0 y el backend, y
    archivo `LICENSE`; `SECURITY.md`.
16. Comparación de funciones repositorio ↔ producción antes del bloque C (AD-15).

### Mejoras

17. Exportación `.xlsx` de requerimientos e histórico (hoy CSV) y PDF generado (hoy «Imprimir»), si los usuarios lo piden.
18. `updated_at`/`updated_by` en `requerimientos` si DATIC lo exige (hoy está en la bitácora).
19. Pantalla «no encontrada» explicada; prueba automática de accesibilidad y medición de contraste.
20. Detección de código muerto (`knip`, `vulture`) y regla `no-console` (solo `error`).
21. Documento de operación y soporte (AD-22); `docker-compose` de ejemplo; índice de las funciones RPC.
22. Protección de `main` con aprobación humana al terminar el trabajo con agentes (F-2, decidido así por ahora).

## 15. Por verificar (no se pudo comprobar en esta tarea)

- Algoritmo de las contraseñas y protección contra contraseñas filtradas en Supabase Auth; límites de peticiones de
  Supabase Auth; CORS de la API de Supabase; cuánto conserva Supabase sus registros en el plan actual (panel, fuera del
  repositorio).
- Que los 103 `innerHTML` de la 2.6.2 escapen todos los datos.
- Validación de cada formulario y confirmación de cada botón de borrar (solo se contó por búsqueda).
- Contraste de colores (WCAG AA).
- Código muerto (no hay herramienta).
- Porcentaje de cobertura (no medida; no se corrieron pruebas pesadas por la restricción de memoria del equipo).
- Visibilidad del paquete del backend en `ghcr.io`.
- Paridad de las funciones de producción con el repositorio (AD-15).

## 16. Resumen del conteo

De 103 filas (conteo con grep sobre este archivo): Completo 53 · Parcial 37 · Falta 10 · Por verificar 3 (las filas con doble estado se cuentan por el
primero que aparece). Lo fuerte para DATIC: RLS en todas las tablas con pruebas en PostgreSQL real, auditoría
inmutable con cadena de huellas, copia diaria, CI obligatoria, TypeScript y mypy estrictos, backend con capas vigiladas
por candados. Lo débil: plataforma de producción, normativa de datos personales, revisión de dependencias, cobertura sin
medir, documentación técnica atrasada y backend aún sin conectar.

## 17. Validación independiente (7-dic-2026)

Agente validador distinto del autor; solo lectura de `cb15971` y `origin/main` 0eca619 (sin correr pruebas pesadas ni
tocar Supabase).

- **Conteo:** 116 líneas de tabla − 13 encabezados = **103 filas**; por el primer estado: Completo 53, Parcial 37, Falta
  10, Por verificar 3. Coincide con §16.
- **Evidencias comprobadas contra `cb15971` (37):** `README.md:55-56`; `backend/pyproject.toml:79-106`;
  `27_admin_exige_codigo.sql:1-10`; `gestion-cuentas/index.ts:32,42`; `07_correo_institucional.sql:4`;
  `respaldo/index.ts:40` (`CONSERVAR = 14`); `RESPALDOS.md:63-64`; `scripts/build.mjs:52-53`; `main.py:7-9`, `:98-105`,
  `:123-126`; `config.py:42`, `:142-148`; `errores.py:1,22`; `backend.yml:81,83,85,147`; `01_schema.sql:18`, `:49-50`,
  `:219-226`, `:229-230`, `:354-362`; `28_planes_quien_hace_que.sql:214,236,258`; `39_alinear_permisos_planes.sql:522`;
  `pruebas.yml:10-23`; `ejecutar-pruebas.cjs:10-13`; `LimiteErrores.tsx:17`; `Marco.tsx:298`;
  `reportar-errores.ts:1-7`; `tsconfig.app.json:14-18`; `MODELO_DE_DATOS.md:3-4`; `LEY_1581_README.md:172,189,210,216-218`;
  `publicar.yml:6-7`; `02-utilidades.js:12-16`; `vite.config.ts:14`; `PantallaReportes.tsx:20,28`;
  `PantallaHistorico.tsx:106-110`; `PantallaInforme.tsx:320`; `05_actividad_informes.sql:14-23`;
  `AUDITORIA_DATIC.md:92,96`; `PLAN_CONSTRUCCION.md:80,293`; `openapi.json:32-33`; `mantener-activo.yml:58`;
  `30_proyectar_respuesta.sql:2`; `SEGURIDAD.md:19`; `05-reglas-de-negocio.js:15`. Todas existen y dicen lo afirmado,
  salvo lo corregido abajo.
- **Corregido por el validador:** números de línea de `supabase/01_schema.sql` en la tabla de `requerimientos`, que
  estaban corridos una línea (ente 93, dependencia 94, fecha límite 97 y su regla 111, estado 98, respuesta 99-100,
  soporte 101-102, únicos 108-109 y formato del radicado 110); `ErrorDatos` está en
  `frontend/src/datos/contratos/index.ts:33`, no en `datos/supabase/index.ts:1066`.
- **Desactualizado desde el corte cb15971 (anotado en el texto):** `feat/backend-b32-33` ya está en GitHub; el PR #100
  (B-24 a B-27) ya está unido en `main` 0eca619, así que la fila «Organización por módulos [Backend]» y §1 ya no
  describen `main` (allí ahora hay módulos de identidad y auditoría: por verificar en detalle). Además, si se unen los
  PR #105 (citas REG-ORG-0073 en `CONTROL_INTERNO_QUE_HACE.md`) y #108 (`SECURITY.md` y `.github/dependabot.yml`), las
  filas «Canal para reportar vulnerabilidades», «Revisión de dependencias vulnerables» (parte Dependabot) y «Norma de
  planes» pasan a Parcial o Completo.
- **Matiz:** la fila «Copias de seguridad» cita `copia-externa.yml:15-18` para «externa semanal cifrada»; esas líneas
  muestran el horario semanal, el cifrado está en otra parte del flujo.
- **Veredicto:** APROBADO CON OBSERVACIONES.
