# Anexo: evidencias

Detalle de las fuentes (archivo y líneas) de lo afirmado en los documentos anteriores. En el cuerpo de cada documento cada afirmación lleva, como máximo, una referencia corta al archivo; aquí está el detalle línea por línea, agrupado por documento y por sección. Las líneas corresponden a los archivos del repositorio en el estado descrito en la portada del expediente. Lo que no se pudo comprobar se marca «por verificar» en el documento correspondiente.

## Resumen ejecutivo


**Resumen ejecutivo · Control de Entes**

- Usuarios y roles → `supabase/01_schema.sql:49-50`; `docs/migracion/README.md:752`
- Meta de 240 usuarios y prueba de carga → `docs/backend/PLAN_CONSTRUCCION.md:23`; `docs/HOJA_DE_RUTA_README.md:148, 207-223, 301, 302, 311-314`
- App 2.6.2 retirada → `src/index.html:5-23`
- Backend propio y servidor provisional → `docs/backend/SCRIPT_51.md:90-93`
- Cuentas solo por invitación; toda cuenta nueva nace inactiva → `supabase/45_cuentas_nuevas_inactivas.sql:113-126`
- Dónde vive la producción (opciones A, B1 y B2) → `frontend/src/config/entorno.ts:43-44`
- Revisión de Ley 1581 → `docs/backend/PREGUNTAS_ABIERTAS.md:16, 35`
- Las demás cifras del Resumen (rutas, pruebas, copias, agentes) tienen sus fuentes en las secciones de este anexo dedicadas a Arquitectura, Seguridad, Calidad y pruebas, Limitaciones y pendientes, Gobierno y operación y Preguntas frecuentes de TI.

## Arquitectura


**1. Vista general**

- 3.0 (React + TypeScript, carpeta frontend/), publicada en /v3/ de GitHub Pages (cp -r dist… → `.github/workflows/publicar.yml:80`
- 2.6.2 (JavaScript sin módulos, carpeta src/): retirada desde el 20-nov-2026 (decisión de la responsable). Se sigue… → `.github/workflows/publicar.yml:49, 99`; `src/index.html:5-23`
- Servidor propio del backend (preproducción, provisional). Por decisión de la responsable («lo… → `docs/backend/PREGUNTAS_ABIERTAS.md:22`; `docs/backend/SCRIPT_51.md:90-93`; `docs/backend/VALIDACION_SCRIPT_43.md:42`
- Hosting: la aplicación se publica en GitHub Pages («Publicar en GitHub Pages»). No se usa Vercel ni otro… → `.github/workflows/publicar.yml:5`; `scripts/publicar-pages.mjs:1-9`
- 3.0 publicada en /v3/, app de prueba en /prueba/ → `.github/workflows/publicar.yml:80, 95`
- Service worker 3.0: solo guarda la app; respuestas de Supabase nunca → `frontend/vite.config.ts:30-32, 51-55`
- Service worker 2.6.2 (caché control-entes-v21-datic) → `public/sw.js:9`
- supabase-js 2.118.0 (3.0) y 2.45.4 (2.6.2, servido desde vendor/) → `vendor/web/LEEME.md:7`; `scripts/build.mjs:83`
- Cliente único de Supabase en la 3.0 (con sesión persistente y renovación automática) → `frontend/src/datos/supabase/index.ts:1, 51-53`
- Ingreso con contraseña y segundo factor TOTP → `frontend/src/datos/supabase/index.ts:167, 192`; `supabase/27_admin_exige_codigo.sql:28-42`
- 4 depósitos privados → `supabase/01_schema.sql:389-390`; `17_respaldos_y_monitoreo.sql:18-19`; `20_norma_cgsc_y_memoria.sql:154-155`; `30_proyectar_respuesta.sql:19-20`
- 4 Edge Functions → `supabase/functions/*/index.ts:1-6`
- Edge Functions usan la llave de servicio (variable de entorno, no en el código) → `supabase/functions/respaldo/index.ts:70-72`; `gestion-cuentas/index.ts:49-51`
- Tareas pg_cron y su estado en producción → `supabase/21_programar_tareas_boveda.sql:17-18, 57`; `supabase/38_respaldo_diario.sql:107-108`
- Correo SMTP no configurado → `supabase/functions/avisos-planes/index.ts:109-112`; `resumen-semanal/index.ts:15-16`
- Mantener activo (8:00 a. m. y 8:00 p. m. de Colombia) → `.github/workflows/mantener-activo.yml:20-21`; `scripts/mantener-activo.mjs:2, 19`
- Copia externa cifrada, lunes 7:00 a. m. → `.github/workflows/copia-externa.yml:1-4, 17`
- Imagen del backend en ghcr.io solo en envíos a main → `.github/workflows/backend.yml:2, 149, 157`
- Backend: rutas existentes → `backend/src/control_entes/main.py:243-255`
- Backend: archivos y funciones del servidor con el token del usuario → `backend/.env.example:28, 35`
- Backend: rol ce_app y cambio a authenticated por transacción → `supabase/37_rol_aplicacion.sql:2-7`; `backend/src/control_entes/core/contexto_bd.py:80-84`

**2. Tecnologías y versiones exactas**

- Versiones de los paquetes instalados (campo version de cada paquete)… → `docs/migracion/README.md:117-142`

**2.1 Interfaz 3.0 (`frontend/`)**

- Lenguaje: TypeScript (modo estricto) → `docs/migracion/README.md:119`
- Vite (construcción y servidor de desarrollo) → `frontend/vite.config.ts:3, 17`
- React Router (HashRouter) → `frontend/src/app/App.tsx:6, 144`
- TanStack Query (caché de consultas) → `docs/migracion/README.md:155`
- @supabase/supabase-js → `docs/migracion/README.md:126, 128, 140`
- vite-plugin-pwa (con workbox-build 7.4.1) → `docs/migracion/README.md:162`
- SheetJS (xlsx) → `vendor/web/LEEME.md:13`
-  · 3.11.174 (archivo de vendor/web/, no de npm) → `frontend/src/features/planes/leer-plan.ts:3-6`
- Pruebas: Vitest + Testing Library + jsdom → `docs/migracion/README.md:165`
- PGlite (PostgreSQL en memoria para tipos, huella y pruebas) → `frontend/scripts/tipos-bd.mjs:1-3`; `frontend/scripts/huella-bd.mjs:1-3`
- ESLint + eslint-plugin-boundaries + typescript-eslint → `docs/migracion/README.md:236-237`
- requerido · >=20 (on, engines`); la integración continua usa Node 22 → `.github/workflows/frontend.yml:21`
- Previsto en el plan pero no usado hoy: React Hook Form y Zod (no figuran en on). La validación de entorno se… → `docs/migracion/README.md:156`; `frontend/src/config/entorno.ts:1, 29-50`

**2.2 Interfaz 2.6.2 (`src/`)**

- JavaScript del navegador, sin módulos: 22 archivos unidos en un único → `docs/ARQUITECTURA.md:7-12`
- supabase-js → `vendor/web/LEEME.md:7`; `scripts/build.mjs:83`
- SheetJS · 0.20.3 → `vendor/web/LEEME.md:8, 13`
- pdf.js 3.11.174 → `vendor/web/LEEME.md:10`; `src/js/19-planes-de-mejoramiento.js:2673`
- Font Awesome (íconos) → `vendor/web/LEEME.md:9`
- requerido · >=18 (on, engines`); CI con Node 22 → `.github/workflows/pruebas.yml:13`

**2.3 Base de datos y servicios (Supabase)**

- pgcrypto → `supabase/01_schema.sql:11`
- Por qué Supabase → `docs/migracion/README.md:121`

**2.4 Backend (`backend/`, en construcción)**

- Python · 3.12 (requires-python = ">=3.12,<3.13"); imagen python:3.12.16-slim fijada por huella → `backend/pyproject.toml:5`; `backend/Dockerfile:12, 26`; `docs/migracion/README.md:117`
- uvicorn (servidor ASGI) → `backend/Dockerfile:47`
- asyncpg (conexión a PostgreSQL) → `docs/backend/DISENO_BACKEND.md:159-160`; `docs/migracion/README.md:169`
- uv (gestor de paquetes) → `backend/Dockerfile:10`; `docs/migracion/README.md:169`
- Contenedor · Docker multi-etapa, usuario sin privilegios ce, puerto 8000, chequeo /salud → `backend/Dockerfile:12-47`

**2.5 Integración continua y tareas (GitHub Actions)**

-  · cada envío y PR → `.github/workflows/pruebas.yml:4-13`
-  · cada envío y PR → `.github/workflows/frontend.yml:6-21`
-  · envíos y PR; trabajo backend-puerta siempre → `.github/workflows/backend.yml:23, 41, 79, 95, 137, 177`
-  · solo a mano → `.github/workflows/publicar.yml:1-7, 47-99`
-  · 13:00 y 01:00 UTC → `.github/workflows/mantener-activo.yml:20-21`
-  · lunes 12:00 UTC → `.github/workflows/copia-externa.yml:1-17`

**2.6 Otras piezas**

- ETL en Python (etl/) → `etl/requirements.txt:1-4`
- Pruebas de extremo a extremo → `tests/e2e/recorrido.py:5`

**3. Estructura de carpetas**

- datos_privados/ (datos reales) existe solo en el equipo y está excluido de git («Seguridad»). → `README.md:54`
- src/ · (plantilla con marcadores), css/ (14 hojas 01-14), js/ (22 archivos, dos con el número 19, que… → `docs/ARQUITECTURA.md:14-17`
- frontend/src/app/ → `frontend/src/app/arranque.ts:3-8`
- frontend/src/dominio/ → `docs/migracion/README.md:230`
- frontend/src/datos/ → `frontend/src/datos/index.ts:1-11`
- frontend/src/shared/, config/, styles/ → `frontend/src/config/entorno.ts:1`
- supabase/ · 61 scripts numerados del 01 al 64, sin 11, 35 ni 59 → `supabase/00_instalar_todo.sql:4-5`
- vendor/ · web/ (supabase-js, SheetJS, Font Awesome, fuentes) y npm/ (SheetJS para las pruebas) → `vendor/web/LEEME.md:5-10`

**3.1 Capas de la 3.0**

- Fuente:. Las pantallas no pueden importar supabase-js; lo verifican eslint-plugin-boundaries y… → `docs/migracion/README.md:221-234, 236-237`; `frontend/src/datos/index.ts:7-11`

**3.2 Capas del backend**

- api → aplicacion → dominio ← infraestructura, vigiladas con contratos de import-linter: el dominio y la… → `docs/backend/DISENO_BACKEND.md:41-55`

**4. Flujo de una petición: registrar un requerimiento en la 3.0 (hoy)**

- 1 · El botón «Nuevo» solo aparece para admin y enlace. → `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:437-440`; `frontend/src/features/requerimientos/comun.tsx:81`
- 2 · La ventana propone la fecha de hoy en Colombia y la fecha límite sumando 10 días hábiles. → `PantallaRequerimientos.tsx:227, 235-236`
- 3 · Al guardar, el radicado se pasa a mayúsculas y se valida en el navegador: formato AAAA + 2 letras + 4-10… → `PantallaRequerimientos.tsx:244-247`; `frontend/src/dominio/requerimientos.ts:143, 151-164`
- 4 · La pantalla llama al contrato requerimientos.crear con radicado, vigencia, ente, dependencia, asunto y… → `PantallaRequerimientos.tsx:250-258`
- 5 · La capa de datos (único lugar con supabase-js) hace sb.from('requerimientos').insert. → `frontend/src/datos/supabase/index.ts:1034-1037`
- 6 · supabase-js envía la petición a la Data API de Supabase (PostgREST) con la clave publicable y el token de… → `scripts/mantener-activo.mjs:19`; `frontend/src/datos/supabase/index.ts:51-53`
- 7 · La base ejecuta el INSERT con el rol authenticated. La política req_ins solo deja insertar a admin o a… → `supabase/01_schema.sql:358-361`
- 8 · current_rol devuelve el rol solo si el perfil está activo, y lo anula si el admin no trae el segundo… → `supabase/27_admin_exige_codigo.sql:28-42`
- 9 · Valores que pone el servidor: id (gen_random_uuid), created_by (auth.uid), estado = abierto, created_at;… → `supabase/01_schema.sql:89-104`; `supabase/22_fecha_colombia.sql:68`
- 10 · Disparador trg_req_cierre_guard (antes de insertar): un requerimiento nuevo debe nacer abierto, sin… → `supabase/39_alinear_permisos_planes.sql:503-525`
- 11 · Restricciones: asunto de más de 3 caracteres; formato del radicado (salvo casos sembrados del… → `supabase/01_schema.sql:93-95, 111-116`; `supabase/12_operativo_desde_historico.sql:24-28`
- 12 · Disparador trg_audit_req (después de insertar): audit_trigger toma un candado, lee el hash anterior,… → `supabase/01_schema.sql:229-230`; `supabase/41_auditoria_oculta_celular.sql:109-145`
- 13 · Si algo falla, PostgreSQL deshace todo y la capa de datos traduce el error: radicado u ORFEO duplicado,… → `frontend/src/datos/supabase/index.ts:96-106`
- 14 · Si salió bien: aviso «Requerimiento … registrado» y se invalida la consulta ['requerimientos'] de… → `PantallaRequerimientos.tsx:259-261`
- 15 · La lista se vuelve a leer de la vista v_requerimientos, por páginas de 1000, ordenada por fecha límite. → `frontend/src/features/requerimientos/comun.tsx:44-50`; `frontend/src/datos/supabase/index.ts:1015-1033`
- 16 · La vista se consulta con los permisos del usuario (security_invoker): la política req_read deja ver todo… → `supabase/22_fecha_colombia.sql:71`; `supabase/01_schema.sql:354-357`
- 17 · Semáforo: la 3.0 lo calcula en el navegador con la fecha de Colombia y el umbral dias_rojo de config (5… → `comun.tsx:53-58`; `frontend/src/dominio/semaforo.ts:27-37`; `supabase/22_fecha_colombia.sql:79-83`
- Cerrar el requerimiento (responder) sigue otro camino: se sube el PDF al depósito soportes y se llama a la… → `frontend/src/datos/supabase/index.ts:1038-1055`; `supabase/39_alinear_permisos_planes.sql:181-215`

**5. Flujo cuando se conecte el backend (la ruta existe; la 3.0 todavía no la usa)**

- 1. La 3.0 sigue iniciando sesión con supabase-js y envía su token al backend en Authorization: Bearer. → `docs/backend/DISENO_BACKEND.md:109-125`
- 2. El backend valida la firma del token con las claves públicas JWKS del proyecto (ES256; verificado por curl… → `docs/backend/DISENO_BACKEND.md:117-118`
- 3. Ruta: POST /api/v1/requerimientos, permitida a admin y enlace, igual que req_ins. → `docs/backend/DISENO_BACKEND.md:308-314, 1502`
- 4. En una transacción corta, el backend se conecta con el rol ce_app (sin BYPASSRLS), fija el usuario con… → `supabase/37_rol_aplicacion.sql:2-7`; `backend/src/control_entes/core/contexto_bd.py:80-84`; `docs/backend/DISENO_BACKEND.md:144-156`

**6. Lo que esta arquitectura todavía no resuelve (resumen; detalle en LIMITACIONES_Y_PENDIENTES.md)**

- Supabase en plan gratuito, sin garantía de servicio ni copias del proveedor; por eso existen la copia diaria… → `mantener-activo.yml:20-21`
- La interfaz habla directo con la base (Data API pública). El objetivo es que el backend sea el único… → `docs/migracion/README.md:136, 138`
- Código de la 2.6.2 todavía en el repositorio (src/) y en el publicado en la raíz, aunque la página redirige a… → `src/index.html:5-23`
- Estado del backend: bloques B-24 a B-33 hechos… → `docs/backend/DISENO_BACKEND.md:1848`; `docs/migracion/README.md:135`

**7. Por verificar**

- Playwright para Python, sin versión fijada → `tests/e2e/recorrido.py:5, 13`
- La 2.6.2 está retirada desde el 20-nov-2026 → `src/index.html:5-23`

## Modelo de datos


**Modelo de datos · Control de Entes**

- Este documento describe la base de datos tal como la dejan los scripts del repositorio en main (commit… → `docs/MODELO_DE_DATOS.md:3-4`

**1. De dónde sale cada dato de este documento**

- es la unión generada de esos scripts (no se edita a mano). Contiene 01-10, 12-14, 16-20, 22-24, 26-34, 36,… → `supabase/00_instalar_todo.sql:4-5`
- Los nombres, tipos, llaves, índices, disparadores, funciones y políticas de las tablas de abajo se tomaron de… → `frontend/scripts/huella-bd.mjs:1-5, 22-40`; `supabase/consultas/huella_esquema.sql:1-3`

**2. Resumen en cifras (esquema `public`, scripts del repositorio)**

- Disparadores (triggers) → `supabase/01_schema.sql:72`
- Cifra de : el archivo de tipos de la 3.0 se genera de los mismos scripts con PGlite y la integración continua… → `frontend/scripts/tipos-bd.mjs:1-6`

**3. Convenciones del modelo (decisiones de diseño visibles en los scripts)**

- Quién y cuándo. Las columnas de autor (created_by, enviado_por, reportado_por, subido_por, …) toman auth.uid… → `docs/LEY_1581_README.md:210`
- Fechas de Colombia. hoy_colombia y fecha_colombia reemplazan current_date (que usaba la zona UTC del… → `supabase/22_fecha_colombia.sql:59-62`
- Reglas del negocio dentro de la base. Además de check y llaves, hay «guardas» (disparadores *_guard) que… → `supabase/39_alinear_permisos_planes.sql:503-506`

**accesos**

- Para qué sirve. Registro de ingresos: quién entró y cuándo. Solo se inserta, no se edita. La… → `supabase/05_actividad_informes.sql:5`; `frontend/src/datos/supabase/index.ts:289`
- Tabla con RLS activo. user_id no tiene llave foránea a profiles ni a auth.users (decisión pendiente… → `supabase/05_actividad_informes.sql:6`; `docs/LEY_1581_README.md:210`
- Índices: accesos_pkey, idx_accesos_user. → `05_actividad_informes.sql:11`
- Políticas RLS: acc_ins (INSERT), acc_read (SELECT). → `05_actividad_informes.sql:28, 29`

**alertas_log**

- Para qué sirve. Escalamientos de requerimientos (canal WhatsApp, correo, registro o disciplinario). La… → `supabase/44_prorrogas_y_escalar.sql:148`
- Tabla con RLS activo. enviado_por sin llave foránea (P23). → `supabase/01_schema.sql:140`
- Disparadores: trg_audit_alertas (after insert → audit_trigger). → `01_schema.sql:237`
- Políticas RLS: alertas_read (SELECT). → `01_schema.sql:366`

**archivo_documentos**

- Para qué sirve. Memoria documental: informe final, plan en Excel, formatos exportados, informes de avance,… → `supabase/20_norma_cgsc_y_memoria.sql:17-18, 208`
- Tabla con RLS activo. subido_por y eliminado_por sin llave foránea (P23). → `supabase/20_norma_cgsc_y_memoria.sql:172`
- Índices: archivo_doc_plan, archivo_documentos_path_key, archivo_documentos_pkey,… → `20_norma_cgsc_y_memoria.sql:190`
- Disparadores: trg_archivo_doc_guard (before update → archivo_doc_guard); trg_audit_archivo_doc (after insert… → `20_norma_cgsc_y_memoria.sql:219, 222`
- Políticas RLS: archivo_doc_leer (SELECT), archivo_doc_leer_dep (SELECT), archivo_doc_papelera (UPDATE),… → `20_norma_cgsc_y_memoria.sql:193, 199, 204, 196`; `29_planes_importa_dependencia.sql:124, 119`

**audit_log**

- Para qué sirve. Bitácora de auditoría inmutable en cadena SHA-256: cada fila guarda el hash de la anterior;… → `supabase/01_schema.sql:149-151`; `supabase/41_auditoria_oculta_celular.sql:13-20`
- Tabla con RLS activo. No tiene políticas de escritura; los disparadores trg_audit_immutable* impiden… → `supabase/01_schema.sql:153`
- txid · bigint → `supabase/20_norma_cgsc_y_memoria.sql:255`
- Disparadores: trg_audit_immutable (before delete or update → audit_block_changes); trg_audit_immutable_trunc… → `01_schema.sql:219, 224`
- Políticas RLS: audit_read (SELECT). → `01_schema.sql:368`

**config**

- Tabla con RLS activo. Sin disparador de auditoría: los cambios de configuración no quedan en audit_log… → `supabase/01_schema.sql:16`
- avisos_activo · boolean → `supabase/24_avisos_planes.sql:13`
- avisos_copia_correo → `supabase/24_avisos_planes.sql:14`
- avisos_ultimo · timestamp with time zone → `supabase/24_avisos_planes.sql:18`
- avisos_ultimo_detalle → `supabase/24_avisos_planes.sql:19`
- respaldo_ultimo → `supabase/17_respaldos_y_monitoreo.sql:14`
- respaldo_ultimo_detalle → `supabase/17_respaldos_y_monitoreo.sql:15`
- resumen_activo → `supabase/14_seguridad_y_resumen.sql:28`
- resumen_ultimo → `supabase/14_seguridad_y_resumen.sql:29`
- resumen_ultimo_detalle → `supabase/14_seguridad_y_resumen.sql:30`
- Políticas RLS: config_read (SELECT), config_write (UPDATE). → `01_schema.sql:338, 339`

**cruce_revision**

- Para qué sirve. Confirmación o descarte de un «cruce» (mismo tema pedido por varios entes). Escriben Super… → `supabase/08_cruces_temas.sql:8-11`
- Tabla con RLS activo. La llave primaria es clave (texto); id es un consecutivo agregado después. → `supabase/08_cruces_temas.sql:21, 40`
- id · bigint → `supabase/08_cruces_temas.sql:40`
- Disparadores: trg_audit_cruce (after insert or delete or update → audit_trigger); trg_firma_cruce (before… → `08_cruces_temas.sql:49, 45`
- Políticas RLS: cruce_read (SELECT), cruce_write (ALL). → `08_cruces_temas.sql:60, 61`

**cuentas_eventos**

- Para qué sirve. Bitácora de acciones sobre cuentas: invitar, cambiar correo por cambio de titular, reenviar… → `supabase/10_cuentas.sql:3-6`
- Tabla con RLS activo. actor es texto, sin llave foránea. → `supabase/10_cuentas.sql:7`
- Disparadores: trg_audit_cuentas (after insert → audit_trigger). → `10_cuentas.sql:21`
- Políticas RLS: cuentas_eventos_read (SELECT). → `10_cuentas.sql:16`

**dependencias**

- Tabla con RLS activo. → `supabase/01_schema.sql:32`
- cargo_remitente → `supabase/30_proyectar_respuesta.sql:17`
- Disparadores: trg_audit_deps (after insert or update → audit_trigger). → `01_schema.sql:245`
- Políticas RLS: deps_ins (INSERT), deps_read (SELECT), deps_upd (UPDATE). → `01_schema.sql:344, 343, 345`

**directorio**

- Tabla con RLS activo. updated_by sin llave foránea (P23). dependencia_id lo llena el disparador… → `supabase/04_directorio_notificaciones.sql:7`
- correo · text → `supabase/07_correo_institucional.sql:8`
- dependencia_id → `supabase/32_ids_dependencia_ente.sql:38`
- Índices: directorio_organismo_cargo_key, directorio_pkey, idx_directorio_dependencia_id, ux_directorio_correo… → `07_correo_institucional.sql:49`; `06_directorio_validaciones.sql:62`
- Disparadores: trg_audit_dir (after insert or update → audit_trigger); trg_dir_ids (before insert or update →… → `04_directorio_notificaciones.sql:54`; `32_ids_dependencia_ente.sql:136`; `06_directorio_validaciones.sql:58`
- Políticas RLS: dir_ins (INSERT), dir_read (SELECT), dir_upd (UPDATE). → `04_directorio_notificaciones.sql:39, 36, 40`

**entes**

- Tabla con RLS activo. → `supabase/01_schema.sql:23`
- titular_cargo · text → `supabase/30_proyectar_respuesta.sql:16`
- titular_nombre → `supabase/30_proyectar_respuesta.sql:15`
- Disparadores: trg_audit_entes (after insert or update → audit_trigger). → `01_schema.sql:241`
- Políticas RLS: entes_ins (INSERT), entes_read (SELECT), entes_upd (UPDATE). → `01_schema.sql:341, 340, 342`

**eventos_sistema**

- Para qué sirve. Monitoreo: eventos del sistema (copias de seguridad, errores del navegador registrados con… → `supabase/17_respaldos_y_monitoreo.sql:26-27, 47-49`
- Tabla con RLS activo. Sin disparador de auditoría. → `supabase/17_respaldos_y_monitoreo.sql:27`
- Índices: eventos_sistema_fecha, eventos_sistema_pkey. → `17_respaldos_y_monitoreo.sql:37`
- Políticas RLS: eventos_leer (SELECT), eventos_revisar (UPDATE). → `17_respaldos_y_monitoreo.sql:40, 43`

**historico_cargas**

- Para qué sirve. Registro de cada carga del Excel de control al histórico (archivos, vigencias, registros y… → `supabase/16_carga_excel.sql:10`
- Tabla con RLS activo. usuario es texto, sin llave foránea. → `supabase/16_carga_excel.sql:14`
- Disparadores: trg_audit_hcargas (after insert → audit_trigger). → `16_carga_excel.sql:31`
- Políticas RLS: hcargas_read (SELECT). → `16_carga_excel.sql:26`

**historico_requerimientos**

- Para qué sirve. Histórico de requerimientos 2024-2026 tomado de los Excel de control (hoja CONTROL y hoja NO… → `supabase/03_historico.sql:3-4`; `supabase/16_carga_excel.sql:63`
- Tabla con RLS activo. Columnas de texto tal como vienen del Excel; dependencia_id y ente_id se… → `supabase/03_historico.sql:7`
- dependencia_id → `supabase/32_ids_dependencia_ente.sql:36`
- ente_id · bigint → `supabase/32_ids_dependencia_ente.sql:37`
- hoja_excel · text → `supabase/09_hoja_excel.sql:9`
- Índices: historico_requerimientos_pkey, idx_hist_org, idx_historico_requerimientos_dependencia_id,… → `03_historico.sql:32`
- Disparadores: trg_hist_ids (before insert or update → hist_ids_desde_texto). → `32_ids_dependencia_ente.sql:133`
- Políticas RLS: hist_read (SELECT). → `03_historico.sql:44`

**informes**

- Para qué sirve. Informes ejecutivos generados desde la app, con la huella SHA-256 de los datos usados. → `supabase/05_actividad_informes.sql:13`
- Tabla con RLS activo. generado_por sin llave foránea (P23). → `supabase/05_actividad_informes.sql:14`
- dependencia_id → `supabase/32_ids_dependencia_ente.sql:40`
- Disparadores: trg_audit_informes (after insert → audit_trigger); trg_informes_ids (before insert or update →… → `05_actividad_informes.sql:42`; `32_ids_dependencia_ente.sql:142`
- Políticas RLS: inf_ins (INSERT), inf_read (SELECT). → `05_actividad_informes.sql:30, 31`

**notificaciones**

- Para qué sirve. Bitácora de mensajes enviados a los responsables (WhatsApp o correo), con plantilla,… → `supabase/functions/resumen-semanal/index.ts:5-6`
- Tabla con RLS activo. enviado_por sin llave foránea (P23). → `supabase/04_directorio_notificaciones.sql:18`
- correo · text → `supabase/07_correo_institucional.sql:13`
- dependencia_id → `supabase/32_ids_dependencia_ente.sql:39`
- Índices: idx_notif_org, idx_notificaciones_dependencia_id, notificaciones_pkey. → `04_directorio_notificaciones.sql:30`
- Disparadores: trg_audit_notif (after insert → audit_trigger); trg_notif_ids (before insert or update →… → `04_directorio_notificaciones.sql:56`; `32_ids_dependencia_ente.sql:139`
- Políticas RLS: notif_ins (INSERT), notif_read (SELECT). → `04_directorio_notificaciones.sql:46, 43`

**pm_acciones**

- Tabla con RLS activo. El avance solo lo cambian las funciones del módulo. → `supabase/13_planes_mejoramiento.sql:61, 125`
- cal_cumplimiento → `supabase/19_planes_calificacion_cgsc.sql:18`
- cal_efectividad → `supabase/19_planes_calificacion_cgsc.sql:19`
- daci_fecha · date → `supabase/31_seguimiento_daci_metas.sql:14`
- daci_observacion → `supabase/31_seguimiento_daci_metas.sql:15`
- daci_por · text → `supabase/31_seguimiento_daci_metas.sql:16`
- daci_verificacion → `supabase/31_seguimiento_daci_metas.sql:13`
- fecha_fin_original → `supabase/20_norma_cgsc_y_memoria.sql:31`
- obs_ci · text → `supabase/19_planes_calificacion_cgsc.sql:20`
- obs_ci_at · timestamp with time zone → `supabase/19_planes_calificacion_cgsc.sql:22`
- obs_ci_estado · text → `supabase/19_planes_calificacion_cgsc.sql:21`
- Índices: idx_pm_acc_dep, idx_pm_acc_plan, idx_pm_acciones_hallazgo_id, pm_acciones_pkey. → `13_planes_mejoramiento.sql:108, 107`
- Disparadores: trg_audit_pm_acc (after insert or delete or update → audit_trigger); trg_pm_acc_del (before… → `13_planes_mejoramiento.sql:175, 163, 144`; `31_seguimiento_daci_metas.sql:66`; `20_norma_cgsc_y_memoria.sql:72`
- Políticas RLS: pm_acc_del (DELETE), pm_acc_ins (INSERT), pm_acc_read (SELECT), pm_acc_upd (UPDATE). → `28_planes_quien_hace_que.sql:258, 244, 250`; `13_planes_mejoramiento.sql:208`

**pm_avances**

- Tabla con RLS activo. reportado_por y revisado_por sin llave foránea (P23). → `supabase/13_planes_mejoramiento.sql:85`
- Índices: idx_pm_av_accion, idx_pm_av_estado, idx_pm_avances_dependencia_id, idx_pm_avances_plan_id,… → `13_planes_mejoramiento.sql:109, 110`
- Disparadores: trg_audit_pm_av (after insert or delete or update → audit_trigger). → `13_planes_mejoramiento.sql:177`
- Políticas RLS: pm_av_read (SELECT). → `13_planes_mejoramiento.sql:218`

**pm_avisos**

- Para qué sirve. Avisos diarios de planes ya enviados (previo o atraso) para no repetir un aviso con la misma… → `supabase/24_avisos_planes.sql:21-31`
- Tabla con RLS activo. No existe en producción: el script 24 no se instaló allí a propósito («Qué es la… → `supabase/24_avisos_planes.sql:22`
- Índices: idx_pm_avisos_dependencia_id, idx_pm_avisos_fecha, pm_avisos_pkey, pm_avisos_unico. → `24_avisos_planes.sql:33`
- Disparadores: trg_audit_pm_avisos (after insert or delete → audit_trigger). → `24_avisos_planes.sql:43`
- Políticas RLS: pm_avisos_leer (SELECT). → `24_avisos_planes.sql:36`

**pm_hallazgos**

- Tabla con RLS activo. formulacion_enviado_uid (script 40) sin llave foránea; sirve para que nadie… → `supabase/13_planes_mejoramiento.sql:44`
- causa_detalle · jsonb → `supabase/28_planes_quien_hace_que.sql:31`
- causa_documento → `supabase/28_planes_quien_hace_que.sql:27`
- causa_metodo · text → `supabase/28_planes_quien_hace_que.sql:25`
- causa_raiz · text → `supabase/28_planes_quien_hace_que.sql:26`
- dependencia_id → `supabase/18_planes_pdf_y_traslados.sql:11`
- dependencia_texto → `supabase/18_planes_pdf_y_traslados.sql:12`
- eval_cgsc · text → `supabase/28_planes_quien_hace_que.sql:42`
- eval_cgsc_fecha → `supabase/28_planes_quien_hace_que.sql:44`
- eval_cgsc_obs · text → `supabase/28_planes_quien_hace_que.sql:43`
- formulacion_enviado_at → `supabase/28_planes_quien_hace_que.sql:37`
- formulacion_enviado_por → `supabase/28_planes_quien_hace_que.sql:36`
- formulacion_enviado_uid → `supabase/40_suscribir_y_autovalidacion.sql:88`
- formulacion_estado → `supabase/28_planes_quien_hace_que.sql:33`
- formulacion_obs → `supabase/28_planes_quien_hace_que.sql:35`
- formulacion_revisado_at → `supabase/28_planes_quien_hace_que.sql:39`
- formulacion_revisado_por → `supabase/28_planes_quien_hace_que.sql:38`
- sia_cargado_at → `supabase/28_planes_quien_hace_que.sql:40`
- Índices: idx_pm_hall_plan, pm_hall_dep_idx, pm_hallazgos_numero_unq, pm_hallazgos_pkey. → `13_planes_mejoramiento.sql:106`; `28_planes_quien_hace_que.sql:64`
- Disparadores: trg_audit_pm_hall (after insert or delete or update → audit_trigger); trg_pm_hall_del (before… → `13_planes_mejoramiento.sql:173, 165, 123`; `28_planes_quien_hace_que.sql:152`
- Políticas RLS: pm_hall_del (DELETE), pm_hall_ins (INSERT), pm_hall_read (SELECT), pm_hall_upd (UPDATE). → `28_planes_quien_hace_que.sql:236, 226, 218, 230`

**pm_informes_avance**

- Para qué sirve. Informes semestrales de avance de un plan, con corte 30 de junio o 31 de diciembre. → `supabase/20_norma_cgsc_y_memoria.sql:12, 225`
- Tabla con RLS activo. created_by sin llave foránea (P23). → `supabase/20_norma_cgsc_y_memoria.sql:226`
- Disparadores: trg_audit_pm_inf (after insert or delete or update → audit_trigger). → `20_norma_cgsc_y_memoria.sql:249`
- Políticas RLS: pm_inf_read (SELECT), pm_inf_write (ALL). → `20_norma_cgsc_y_memoria.sql:240, 243`

**pm_planes**

- Tabla con RLS activo. created_by sin llave foránea (P23). ente_id admite nulo (P21). → `supabase/13_planes_mejoramiento.sql:19`; `docs/LEY_1581_README.md:208`
- direccion_tecnica → `supabase/19_planes_calificacion_cgsc.sql:16`
- eval_cgsc_fecha → `supabase/28_planes_quien_hace_que.sql:46`
- fecha_radicacion_informe → `supabase/20_norma_cgsc_y_memoria.sql:27`
- plan_origen_id → `supabase/20_norma_cgsc_y_memoria.sql:28`
- puntaje_cgsc · numeric(6,2) → `supabase/28_planes_quien_hace_que.sql:45`
- requerimiento_id → `supabase/19_planes_calificacion_cgsc.sql:15`
- resolucion · text → `supabase/20_norma_cgsc_y_memoria.sql:26`
- Índices: idx_pm_planes_ente_id, idx_pm_planes_plan_origen_id, pm_planes_pkey, pm_planes_req. → `19_planes_calificacion_cgsc.sql:28`
- Disparadores: trg_audit_pm_planes (after insert or delete or update → audit_trigger); trg_pm_plan_del (before… → `13_planes_mejoramiento.sql:171, 167, 121`; `28_planes_quien_hace_que.sql:92`; `40_suscribir_y_autovalidacion.sql:429`
- Políticas RLS: pm_planes_del (DELETE), pm_planes_ins (INSERT), pm_planes_read (SELECT), pm_planes_upd… → `28_planes_quien_hace_que.sql:214, 205, 196, 208`

**pm_prorrogas**

- Para qué sirve. Prórrogas de presentación del plan, de un informe semestral o del plazo de una acción, una… → `supabase/20_norma_cgsc_y_memoria.sql:9-11`; `supabase/44_prorrogas_y_escalar.sql:5-29`
- Tabla con RLS activo. created_by sin llave foránea (P23). → `supabase/20_norma_cgsc_y_memoria.sql:76`
- Índices: idx_pm_prorrogas_accion_id, idx_pm_prorrogas_plan_id, pm_prorrogas_pkey, pm_prorrogas_una_accion,… → `20_norma_cgsc_y_memoria.sql:98, 100, 99`
- Disparadores: trg_audit_pm_pror (after insert or delete or update → audit_trigger); trg_pm_prorrogas_guard… → `20_norma_cgsc_y_memoria.sql:112`; `44_prorrogas_y_escalar.sql:202`
- Políticas RLS: pm_pror_read (SELECT), pm_pror_write (ALL). → `20_norma_cgsc_y_memoria.sql:103, 106`

**pm_restauraciones**

- Para qué sirve. Marca qué registro de la auditoría ya se restauró desde la papelera de planes, para no… → `supabase/20_norma_cgsc_y_memoria.sql:257-261`
- Tabla con RLS activo. Llave primaria = llave foránea a audit_log(id) (relación uno a uno). → `supabase/20_norma_cgsc_y_memoria.sql:257`
- Políticas RLS: pm_rest_read (SELECT). → `20_norma_cgsc_y_memoria.sql:264`

**pm_traslados**

- Para qué sirve. Traslados de hallazgos con incidencia disciplinaria, fiscal, penal, sancionatoria u otra: a… → `supabase/18_planes_pdf_y_traslados.sql:5-6`
- Tabla con RLS activo. created_by sin llave foránea (P23). → `supabase/18_planes_pdf_y_traslados.sql:14`
- Índices: idx_pm_traslados_plan_id, pm_traslados_hallazgo, pm_traslados_pkey. → `18_planes_pdf_y_traslados.sql:29`
- Disparadores: trg_audit_pm_tras (after insert or delete or update → audit_trigger). → `18_planes_pdf_y_traslados.sql:41`
- Políticas RLS: pm_tras_read (SELECT), pm_tras_write (ALL). → `18_planes_pdf_y_traslados.sql:32, 35`

**profiles**

- Para qué sirve. Cuenta de cada usuario: rol (admin, alcalde, secretario, enlace, control_interno),… → `supabase/01_schema.sql:56-57, 58-74`
- Tabla con RLS activo. Guarda datos personales (nombre y correo). id es a la vez llave primaria y llave… → `supabase/01_schema.sql:45`
- Disparadores: trg_audit_profiles (after delete or update → audit_trigger). → `01_schema.sql:233`
- Políticas RLS: profiles_read (SELECT), profiles_upd (UPDATE). → `05_actividad_informes.sql:35`; `01_schema.sql:350`

**requerimientos**

- Para qué sirve. Módulo operativo: requerimientos vivos de los entes de control (radicado de entrada, ente,… → `supabase/39_alinear_permisos_planes.sql:497-525`
- Tabla con RLS activo. created_by sin llave foránea (P23). hist_key (script 12) enlaza los casos… → `supabase/01_schema.sql:89`
- hist_key · text → `supabase/12_operativo_desde_historico.sql:17`
- Índices: idx_req_dep, idx_req_vigencia, idx_requerimientos_ente_id, requerimientos_hist_key_unq,… → `01_schema.sql:119, 118`; `12_operativo_desde_historico.sql:18, 27`
- Disparadores: trg_audit_req (after insert or delete or update → audit_trigger); trg_req_cierre_guard (before… → `01_schema.sql:229`; `39_alinear_permisos_planes.sql:522`
- Políticas RLS: req_ins (INSERT), req_read (SELECT), req_upd (UPDATE). → `01_schema.sql:358, 354, 362`

**tema_manual**

- Para qué sirve. Corrección manual del tema de un requerimiento del histórico (contractual, fiscal,… → `supabase/08_cruces_temas.sql:8-11`
- Tabla con RLS activo. La llave primaria es row_key (texto que identifica la fila del histórico); no hay… → `supabase/08_cruces_temas.sql:14`
- id · bigint → `supabase/08_cruces_temas.sql:39`
- Disparadores: trg_audit_tema (after insert or delete or update → audit_trigger); trg_firma_tema (before… → `08_cruces_temas.sql:47, 43`
- Políticas RLS: tema_read (SELECT), tema_write (ALL). → `08_cruces_temas.sql:58, 59`

**6. Disparadores (triggers), por tipo**

- Fuera de public: on_auth_user_created sobre auth.users llama a handle_new_user y crea el perfil. → `supabase/01_schema.sql:58-74`

**7. Vistas**

- v_requerimientos → `supabase/22_fecha_colombia.sql:71-86`; `frontend/src/datos/supabase/index.ts:1015-1033`
- v_cumplimiento_organismo → `supabase/03_historico.sql:54-75`
- v_directorio_verificacion → `supabase/07_correo_institucional.sql:52`
- security_invoker = true significa que la vista se consulta con los permisos y el RLS de quien la llama, no… → `supabase/01_schema.sql:380`

**8. Funciones**

- archivo_doc_guard → `supabase/20_norma_cgsc_y_memoria.sql:209`; `supabase/20_*.sql:208`
- audit_block_changes → `supabase/01_schema.sql:212`
- audit_hash(p_prev text, p_tabla text, p_accion text, p_registro text, p_usuario text, p_ts timestamp with… → `supabase/01_schema.sql:166`
- audit_ocultar_celular(p jsonb) → `supabase/41_auditoria_oculta_celular.sql:85`
- audit_trigger · trigger → `supabase/41_auditoria_oculta_celular.sql:109`; `supabase/41_*.sql:119`
- cargar_historico(p jsonb) → `supabase/16_carga_excel.sql:34`
- cerrar_requerimiento(p_id uuid, p_orfeo text, p_fecha date, p_path text, p_hash text) → `supabase/39_alinear_permisos_planes.sql:181`; `supabase/39_*.sql:181-215`
- current_dep · bigint → `supabase/01_schema.sql:81`
- current_dep_name → `supabase/03_historico.sql:35`
- current_rol · text → `supabase/27_admin_exige_codigo.sql:28`; `supabase/27_*.sql:28-42`
- dependencia_desde_organismo → `supabase/32_ids_dependencia_ente.sql:100`
- dependencia_id_de(t text) → `supabase/32_ids_dependencia_ente.sql:44`
- directorio_validar → `supabase/07_correo_institucional.sql:18`
- ente_id_de(t text) → `supabase/32_ids_dependencia_ente.sql:60`
- escalar_requerimiento(p_id uuid, p_canal text) → `supabase/44_prorrogas_y_escalar.sql:134`; `supabase/44_*.sql:134-151`
- fecha_colombia(p_ts timestamp with time zone) → `supabase/22_fecha_colombia.sql:59`
- firmar_decision → `supabase/08_cruces_temas.sql:30`
- handle_new_user → `supabase/01_schema.sql:58`
- hist_ids_desde_texto → `supabase/32_ids_dependencia_ente.sql:78`
- hoy_colombia · date → `supabase/22_fecha_colombia.sql:61`; `supabase/22_*.sql:61`
- informe_dependencia_desde_alcance → `supabase/32_ids_dependencia_ente.sql:114`
- ocultar_celular(p text) → `supabase/41_auditoria_oculta_celular.sql:78`
- org_key(t text) → `supabase/06_directorio_validaciones.sql:16`
- org_oficial(t text) → `supabase/06_directorio_validaciones.sql:24`
- pm_acciones_guard → `supabase/13_planes_mejoramiento.sql:126`
- pm_acciones_rol_guard → `supabase/40_suscribir_y_autovalidacion.sql:184`
- pm_borrado_guard → `supabase/13_planes_mejoramiento.sql:148`
- pm_buscar_informe(p_contraloria text, p_numero text) → `supabase/39_alinear_permisos_planes.sql:251`
- pm_calificacion_guard → `supabase/20_norma_cgsc_y_memoria.sql:59`
- pm_eliminar_plan(p_id uuid) → `supabase/19_planes_calificacion_cgsc.sql:151`
- pm_enviar_formulacion(p_hallazgo uuid) → `supabase/36_rol_nulo_niega.sql:104`
- pm_hallazgos_rol_guard → `supabase/40_suscribir_y_autovalidacion.sql:102`
- pm_importar(p jsonb) → `supabase/39_alinear_permisos_planes.sql:270`; `supabase/39_*.sql:270`
- pm_interno · boolean → `supabase/28_planes_quien_hace_que.sql:68`
- pm_marcar_sia(p_plan uuid, p_fecha date) → `supabase/28_planes_quien_hace_que.sql:323`
- pm_misma_operacion(a audit_log, b audit_log) → `supabase/20_norma_cgsc_y_memoria.sql:271`
- pm_papelera · TABLE(audit_id bigint, tabla text, registro_id text, plan_id text, descripcion text,… → `supabase/20_norma_cgsc_y_memoria.sql:300`
- pm_planes_rol_guard → `supabase/28_planes_quien_hace_que.sql:73`
- pm_planes_suscribir_guard → `supabase/40_suscribir_y_autovalidacion.sql:391`
- pm_prorrogas_guard → `supabase/44_prorrogas_y_escalar.sql:153`
- pm_reinsertar(p_tabla text, p_payload jsonb) → `supabase/20_norma_cgsc_y_memoria.sql:284`
- pm_reportar_avance(p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text, p_orfeo text, p_path… → `supabase/40_suscribir_y_autovalidacion.sql:325`; `supabase/40_*.sql:325`
- pm_resolucion_de(p_formato text, p_resolucion text, p_fecha date) → `supabase/20_norma_cgsc_y_memoria.sql:46`
- pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text, p_fecha date) → `supabase/44_prorrogas_y_escalar.sql:93`; `supabase/44_*.sql:93`
- pm_restaurar(p_audit_id bigint) → `supabase/20_norma_cgsc_y_memoria.sql:334`
- pm_revisar_avance(p_id uuid, p_estado text, p_observacion text) → `supabase/40_suscribir_y_autovalidacion.sql:285`; `supabase/40_*.sql:285`
- pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text) → `supabase/40_suscribir_y_autovalidacion.sql:252`; `supabase/40_*.sql:252`
- pm_touch · trigger → `supabase/13_planes_mejoramiento.sql:114`
- registrar_error_app(p_mensaje text, p_detalle jsonb) → `supabase/17_respaldos_y_monitoreo.sql:50`; `supabase/17_*.sql:47-49`
- req_cierre_guard → `supabase/39_alinear_permisos_planes.sql:503`; `supabase/39_*.sql:497-525`
- respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer) → `supabase/23_respaldo_texto.sql:12`; `supabase/23_*.sql:40-41`
- sembrar_desde_historico → `supabase/22_fecha_colombia.sql:125`
- verificar_cadena_auditoria → `supabase/01_schema.sql:248`

**9. Archivos (Supabase Storage)**

- Depósito soportes → `supabase/01_schema.sql:389-390`
- Depósito respaldos → `supabase/17_respaldos_y_monitoreo.sql:18-19`
- Depósito archivo → `supabase/20_norma_cgsc_y_memoria.sql:154-155`
- Depósito plantillas → `supabase/30_proyectar_respuesta.sql:19-20`
- Políticas sobre storage.objects (13, en el 00): soportes_read, soportes_ins, soportes_ins_pm (ajustada… → `supabase/01_*.sql:393, 395`; `supabase/13_*.sql:391`; `00_instalar_todo.sql:4299`; `supabase/17_*.sql:22`; `supabase/20_*.sql:163, 166, 169`; `supabase/29_*.sql:127, 131`; `supabase/30_*.sql:25, 28, 31, 35`; `supabase/17_respaldos_y_monitoreo.sql:26`

**10. Diferencias conocidas entre el repositorio y producción**

- Extensión pg_net → `supabase/21_programar_tareas_boveda.sql:17-18`; `supabase/01_schema.sql:11`
- Texto de funciones → `docs/backend/PREGUNTAS_ABIERTAS.md:23`
- Scripts 27 a 31 → `frontend/scripts/huella-bd.mjs:6`
- Cómo comparar con producción sin cambiar nada: correr (solo lectura) en el editor SQL del proyecto, guardar… → `frontend/scripts/huella-bd.mjs:1-6, 44-52`

**11. Debilidades del modelo (dichas con claridad)**

- 1. Columnas de autor sin llave foránea (P23): created_by, user_id, reportado_por, etc. no apuntan a profiles;… → `docs/LEY_1581_README.md:210`
- 3. La carga del histórico borra y reinserta por vigencia : los id cambian en cada carga; por eso tema_manual… → `supabase/16_carga_excel.sql:63`; `docs/LEY_1581_README.md:211`
- 4. Textos que duplican catálogos. historico_requerimientos.organismo/ente, directorio.organismo y… → `supabase/32_ids_dependencia_ente.sql:42-44`
- 6. Candado global de la auditoría: cada escritura auditada espera su turno (pg_advisory_xact_lock(727001)).… → `supabase/41_auditoria_oculta_celular.sql:119`; `docs/LEY_1581_README.md:212`

## Seguridad


**Seguridad · Control de Entes (expediente técnico para DATIC)**

- Cómo se leyó la base: además de leer los scripts, se instaló en un PostgreSQL real (PGlite 0.5.15, la misma… → `.github/workflows/pruebas.yml:20`; `tests/rls.test.mjs:28-40`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md:51`

**0. Resumen en una página**

- S-1 · Alta (corregido). La política soportes_read dejaba leer todo el depósito soportes a… → `supabase/01_schema.sql:393-394`
- S-2 · Alta. El registro público de… → `supabase/01_schema.sql:56-69`; `supabase/45_*.sql:113-126`
- S-4 · Baja. ignora .env pero no frontend/.env.local, que es justamente el archivo que pide crear (comprobado… → `.gitignore:14`; `frontend/.env.example:1`
- S-5 · Baja. (2.6.2) rechaza service_role pero no el prefijo sb_secret_ de las claves secretas nuevas; la 3.0… → `scripts/build.mjs:52-53`; `frontend/src/config/entorno.ts:37`; `backend/src/control_entes/core/config.py:167`

**1.1 Método**

- Proveedor: Supabase Auth (GoTrue), con correo y contraseña. La 3.0 llama a sb.auth.signInWithPassword; la… → `frontend/src/datos/supabase/index.ts:167`; `src/js/21-arranque.js:118`
- La app no guarda contraseñas: profiles no tiene columna de clave; las maneja Supabase Auth, que guarda solo… → `supabase/01_schema.sql:45-53`

**1.2 Sesiones**

- El cliente se crea con persistSession: true y autoRefreshToken: true. Sin un almacenamiento… → `frontend/src/datos/supabase/index.ts:52`; `src/js/21-arranque.js:140`; `dist/main/GoTrueClient.js:254-255`; `dist/main/lib/constants.js:23`
- Cada petición a la base y a las funciones va con el token en la cabecera Authorization: Bearer (lo leen las… → `supabase/functions/gestion-cuentas/index.ts:55`; `backend/src/control_entes/core/permisos.py:64`

**1.3 Código de verificación en dos pasos (MFA)**

- Tipo: TOTP (aplicación de autenticación). Alta: sb.auth.mfa.enroll({ factorType: 'totp' }); verificación al… → `frontend/src/datos/supabase/index.ts:239, 192, 150`
- Lo exige la base, no solo la pantalla (script 27): current_rol devuelve nulo para el Super administrador si… → `supabase/27_admin_exige_codigo.sql:28-42`; `supabase/36_rol_nulo_niega.sql:4-25`; `supabase/functions/gestion-cuentas/index.ts:33-43, 61-62`; `supabase/functions/respaldo/index.ts:81-82`
- Por rol : obligatoria para el Super administrador; recomendada para Alcalde y Control Interno; opcional para… → `frontend/src/dominio/seguridad.ts:14-18`; `docs/LEY_1581_README.md:189`

**1.4 Contraseñas**

- Regla de la app: mínimo 10 caracteres, con letras y números. ASVS pide 12; la responsable decidió… → `frontend/src/dominio/seguridad.ts:6-8`; `src/js/08-vistas-catalogos-y-seguridad.js:412`
- Límite: esa regla la aplica la pantalla. El mínimo configurado en Supabase Auth está por verificar : quien… → `docs/datic/DOCUMENTO_DATIC.md:685-689`
- Cambio de contraseña: desde «Mi cuenta» (sb.auth.updateUser). → `frontend/src/datos/supabase/index.ts:223`

**1.5 Recuperación de contraseña e invitaciones**

- Recuperación: «¿Olvidaste tu contraseña?» llama a resetPasswordForEmail con la dirección de regreso de la app… → `frontend/src/datos/supabase/index.ts:204, 208, 223`
- Cada acción queda en cuentas_eventos, tabla auditada. → `supabase/10_cuentas.sql:21`

**1.6 Creación automática del perfil (hallazgo S-2)**

- Un disparador en auth.users crea el perfil de toda cuenta nueva con rol enlace. Hasta el 7-dic-2026 lo dejaba… → `supabase/01_schema.sql:56-69, 72-74`; `supabase/45_cuentas_nuevas_inactivas.sql:113-126`
- Riesgo confirmado (mañana del 7-dic-2026): el registro público de producción estaba abierto (disable_signup:… → `supabase/05_actividad_informes.sql:35-36`
- Registro público cerrado (decisión de la responsable). Se cerró en el panel de Supabase… → `supabase/45_cuentas_nuevas_inactivas.sql:40-45`
- Defensa en profundidad que se mantiene: (1) el script 45: toda cuenta nueva nace inactiva; (2) la corrección… → `supabase/functions/gestion-cuentas/index.ts:95-121`; `gestion-cuentas/reglas.js:33`; `supabase/48_activar_solo_por_funcion.sql:95, 119`; `frontend/src/dominio/cuentas.ts:115-120`

**2.1 Roles**

- Cinco roles de usuario, fijados por una restricción de la columna profiles.rol : admin (Super administrador),… → `supabase/01_schema.sql:49-50, 81-84`; `supabase/37_rol_aplicacion.sql:4-8`; `frontend/src/dominio/roles.ts:2-3`

**2.3 Cambios de los scripts 39, 40, 41, 44, 48, 43 y 51 (todos ejecutados en producción)**

- 39 · El requerimiento solo se cierra con cerrar_requerimiento (PDF y huella obligatorios); Control Interno ya… → `supabase/39_alinear_permisos_planes.sql:181-219, 498-527, 115-117`
- 40 · Solo la dependencia formula causa y acciones y reporta avances; nadie valida lo que él mismo envió; el… → `supabase/40_suscribir_y_autovalidacion.sql:102-229, 252-320, 325-379`
- 41 · No cambia permisos: la auditoría deja de guardar el celular en claro → `supabase/41_auditoria_oculta_celular.sql:1-16`
- 44 · B11 cerrada: prórrogas solo por sus funciones (disparador trg_pm_prorrogas_guard). B12 cerrada: el… → `supabase/44_prorrogas_y_escalar.sql:153-207, 134-150`
- 48 · Una cuenta inactiva solo se activa por la acción «activar» de gestion-cuentas (o el SQL Editor); un… → `supabase/48_activar_solo_por_funcion.sql:95-119`
- 43 y 51 · Registrar la suscripción con quién firmó; en PM_01, dos firmas (representante legal y ordenador del… → `supabase/51_suscripcion_dos_firmas.sql:152, 198-202, 233`
- La matriz se escribió antes del 44: sus brechas B11 y B12 quedaron corregidas por este script. La… → `MATRIZ_PERMISOS_ROLES.md:46-49`; `supabase/51_suscripcion_dos_firmas.sql:198-202`

**3. Políticas RLS de cada tabla**

- requerimientos → `01_schema.sql:354-363`; `supabase/39_*.sql:498-527`
- alertas_log · Supervisión → `01_schema.sql:366, 373-374`; `supabase/44_*.sql:134-150`
- audit_log · Supervisión → `01_schema.sql:368-372, 212-226`
- profiles · Su propio perfil; supervisión todos → `05_actividad_informes.sql:35`; `01_schema.sql:350`
- config · Toda sesión con rol → `01_schema.sql:338-339`
- entes, dependencias → `01_schema.sql:340-345`
- historico_requerimientos → `03_historico.sql:44`; `16_carga_excel.sql:49-51`
- historico_cargas → `16_carga_excel.sql:26`
- directorio · Supervisión todo; secretario y enlace su dependencia → `04_directorio_notificaciones.sql:36-40`
- notificaciones → `supabase/04_*.sql:43-46`
- accesos · Supervisión todo; cada uno los suyos → `05_actividad_informes.sql:28-29`
- informes · Supervisión todo; cada uno los suyos → `supabase/05_*.sql:30-31`
- cuentas_eventos → `10_cuentas.sql:16`
- cruce_revision, tema_manual → `08_cruces_temas.sql:58-61`
- eventos_sistema → `17_respaldos_y_monitoreo.sql:40-44, 49-56`
- pm_planes · Supervisión todo; dependencia los que creó o donde tiene hallazgos → `28_planes_quien_hace_que.sql:196-214`; `supabase/39_*.sql:105-109`; `supabase/40_*.sql:391-425`
- pm_hallazgos · Supervisión todo; dependencia lo suyo → `supabase/28_*.sql:218-236`; `supabase/39_*.sql:110-113`; `supabase/40_*.sql:102-171`
- pm_acciones · Supervisión todo; dependencia lo suyo → `supabase/13_*.sql:208`; `supabase/28_*.sql:244-262`; `supabase/39_*.sql:96-100`; `supabase/40_*.sql:184-229`
- pm_avances · Supervisión todo; dependencia lo suyo → `supabase/13_*.sql:218`; `supabase/40_*.sql:285-379`
- pm_prorrogas · Supervisión → `20_norma_cgsc_y_memoria.sql:103-108`; `supabase/44_*.sql:153-207`
- pm_traslados · Supervisión → `18_planes_pdf_y_traslados.sql:32-37`
- pm_informes_avance → `supabase/20_*.sql:240-245`
- pm_restauraciones → `supabase/20_*.sql:264`
- archivo_documentos → `supabase/20_*.sql:193-205`; `29_planes_importa_dependencia.sql:119-126`
- pm_avisos (no existe en producción) → `24_avisos_planes.sql:36`
- Vistas. Las tres vistas (v_requerimientos, v_cumplimiento_organismo, v_directorio_verificacion) se crean con… → `22_fecha_colombia.sql:71`; `03_historico.sql:54`; `07_correo_institucional.sql:52`
- Funciones del negocio. Las escrituras sensibles (cerrar, escalar, reportar y revisar avances, enviar y… → `36_rol_nulo_niega.sql:4-25`
- Pruebas. Estas reglas se prueban rol por rol en PostgreSQL real en cada cambio:, permisos-sobrantes,… → `tests/ejecutar-pruebas.cjs:8-14`

**4.1 Depósitos**

- soportes · PDF de respuesta de requerimientos y soportes de avances de planes → `01_schema.sql:389-391`
- archivo · Archivo documental de planes → `20_norma_cgsc_y_memoria.sql:154-160`
- respaldos · Copias de seguridad diarias (.json.gz) → `17_respaldos_y_monitoreo.sql:18-20`
- plantillas · Hojas membretadas para «Proyectar respuesta» → `30_proyectar_respuesta.sql:19-21`

**4.2 Políticas de los archivos**

- soportes · Admin todo; los demás, el PDF de un registro que ven o que subieron (script 46; antes, S-1) → `01_schema.sql:393-396`; `supabase/39_*.sql:115-117`
- archivo · Supervisión; la dependencia solo lo que ella subió → `supabase/20_*.sql:163-170`; `supabase/29_*.sql:127-133`
- respaldos · Solo admin → `supabase/17_*.sql:22-23`; `functions/respaldo/index.ts:46, 163`
- plantillas · Toda sesión con rol → `supabase/30_*.sql:25-36`

**4.3 Hallazgo S-1: soportes visibles para cualquier dependencia (corregido)**

- Estado: corregido con el script 46 (alter policy en :81) y ejecutado en… → `supabase/46_soportes_por_dependencia.sql:1-31, 81`; `supabase/46_*.sql:11-22`
- Cómo era antes: la política de lectura solo pedía un rol: bucket_id = 'soportes' and public.current_rol is… → `01_schema.sql:393-394`
- Las rutas son previsibles: <vigencia>/<radicado>_<hora>.pdf y pm/<plan>/<acción>_<hora>.pdf; además, con… → `frontend/src/dominio/requerimientos.ts:208-215`; `frontend/src/datos/supabase/index.ts:662`
- Relacionado (Baja): soportes_ins deja subir a cualquier ruta del depósito y archivo_subir_dep a la carpeta de… → `01_schema.sql:395-396`; `supabase/29_*.sql:127-130`; `index.ts:663-666, 1041-1043`

**4.4 URL firmadas y descargas**

- PDF de soporte: URL firmada de 300 s. Copias de seguridad: 120 s. Archivo documental:… → `frontend/src/datos/supabase/index.ts:1103, 963, 797, 889`; `src/js/04-capa-de-datos.js:624`

**4.5 PDF obligatorio con huella al cerrar un requerimiento**

- cerrar_requerimiento exige ORFEO de 10 a 20 dígitos, fecha no futura ni anterior a la radicación, y un… → `supabase/39_alinear_permisos_planes.sql:200-205, 196-198`
- El disparador trg_req_cierre_guard impide cerrar o cambiar la respuesta por escritura directa. → `supabase/39_*.sql:503-527`
- Límite honesto: la huella la calcula el navegador (Web Crypto) y la base solo revisa su forma; el servidor no… → `frontend/src/dominio/huella-archivo.ts:10-13`; `frontend/src/dominio/requerimientos.ts:200`

**5. Llaves, secretos y variables de entorno**

- Dirección del proyecto y clave publicable (sb_publishable_…) → `frontend/.env.example:4-6`
- SUPABASE_SERVICE_ROLE_KEY (salta la RLS) → `.github/workflows/copia-externa.yml:32, 42`
- RESUMEN_CLAVE · Secreto de las funciones; la tarea programada lo envía en x-cron-clave → `functions/respaldo/index.ts:72, 80-81`
- ce_proyecto_url, ce_resumen_clave → `supabase/21_programar_tareas_boveda.sql:25-31`
- RESPALDO_CLAVE_CIFRADO → `.github/workflows/copia-externa.yml:33, 46`
- 2.6.2: se niega a construir si la clave contiene service_role o es un JWT con ese rol. No revisa el prefijo… → `scripts/build.mjs:52-53`
- 3.0: rechaza sb_secret_ y service_role; :44-52 exige la forma de la clave publicable y una dirección… → `frontend/src/config/entorno.ts:37-40, 44-52`
- Backend: rechaza al arrancar cualquier variable con una clave de servicio. → `backend/src/control_entes/core/config.py:165-182`
- excluye datos_privados/* y .env; el backend excluye .env y .env.*. No excluye frontend/.env.local… → `.gitignore:7-8, 14`; `backend/.gitignore:8-10`
- Rotación de llaves: quién rota cada secreto y cada cuánto está por definir con DATIC. El del proyecto… → `docs/datic/DOCUMENTO_DATIC.md:638`

**6.1 Cómo funciona**

- Tabla audit_log: tabla, registro, acción, usuario, fila completa (payload), cambios «de → a», huella anterior… → `supabase/01_schema.sql:153-164`
- Cadena SHA-256: cada huella incluye la huella anterior, la tabla, la acción, el registro, el usuario, la hora… → `01_schema.sql:166-176, 188`
- El usuario lo pone el servidor (auth.uid, o «sistema» si no hay sesión), no la app. → `01_schema.sql:185`
- Inmutable: disparadores que impiden UPDATE, DELETE y TRUNCATE sobre audit_log; nadie tiene política de… → `01_schema.sql:212-226, 368-372`
- Verificable: verificar_cadena_auditoria recorre la cadena y devuelve si está íntegra y el primer eslabón roto… → `01_schema.sql:248-268`
- Límite conocido: la fórmula no usa una clave secreta: alguien con acceso de administrador a la base podría… → `docs/LEY_1581_README.md:184`

**6.2 Qué tablas se auditan**

- Con el script 52: config con trg_audit_config y trg_audit_config_upd; excluye las marcas de cada corrida… → `supabase/52_auditoria_configuracion.sql:11-19`; `supabase/functions/respaldo/index.ts:168`; `supabase/functions/resumen-semanal/index.ts:271-272`; `supabase/functions/avisos-planes/index.ts:168-169`

**6.3 El celular, oculto desde el script 41**

- Desde el script 41, audit_trigger oculta la columna telefono (deja los últimos 4 dígitos) en la fila y en los… → `supabase/41_auditoria_oculta_celular.sql:10-16, 78-106`; `supabase/41_*.sql:24`

**6.4 Registro de descargas (script 53) y lo que no se registra**

- La 3.0 y la 2.6.2 descargan directo de Supabase Storage (soportes, archivo documental y copias); hoy solo quedan los ingresos… → `frontend/src/datos/supabase/index.ts:1103, 797, 889, 963`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md:83`
- Tabla descargas, disparador trg_descargas_sellar, auditoría trg_audit_descargas y función registrar_descarga (security invoker; 42501 si no puede leer)… → `supabase/53_registro_descargas.sql:12-20, 71, 84-94`

**7.1 Inyección SQL**

- Backend: asyncpg con consultas parametrizadas y candados que revisan el código. → `docs/datic/AUDITORIA_COMPLETA_7DIC.md:64`

**7.2 XSS (inyección de código en la página)**

- 2.6.2: parcial. 103 asignaciones de innerHTML en src/js y una función de escape esc usada 274 veces. Búsqueda… → `src/js/02-utilidades.js:12-16`; `src/js/08-vistas-catalogos-y-seguridad.js:177, 180`; `src/index.html:5-23`
- Lector de PDF: isEvalSupported: false cierra la ejecución de código de CVE-2024-4367. → `docs/datic/DOCUMENTO_DATIC.md:642`

**7.3 CSRF**

- No aplica a la base ni a las funciones: la sesión viaja en la cabecera Authorization: Bearer, no en cookies… → `supabase/functions/gestion-cuentas/index.ts:16-20`
- Backend: CORS con lista cerrada, sin credenciales (allow_credentials=False) y solo la cabecera Authorization. → `backend/src/control_entes/main.py:136-143`

**7.4 Acceso no autorizado**

- La 2.6.2 mostraba botones que la base ya rechaza; está retirada desde el 20-nov-2026 y no se puede abrir… → `MATRIZ_PERMISOS_ROLES.md:304-307`; `src/index.html:5-23`

**7.5 Validación de datos**

- La base valida aunque se salte la pantalla: formato y unicidad del radicado, fechas, cierre con ORFEO,… → `supabase/01_schema.sql:95-116`; `supabase/39_*.sql:200-205`; `07_correo_institucional.sql:9-11`
- Validación en pantalla: existe (por ejemplo); no se revisó formulario por formulario (por verificar). → `frontend/src/dominio/seguridad.ts:6-11`; `requerimientos.ts:200`

**7.6 Cabeceras de seguridad y CSP**

- No implementado. Búsqueda de Content-Security-Policy en src/, frontend/src, public/, scripts/ y .github/:… → `docs/datic/DOCUMENTO_DATIC.md:656`

**7.7 Fuerza bruta y límites de peticiones**

- El inicio de sesión y el código de dos pasos van directo de la app a Supabase Auth (signInWithPassword; mfa.challengeAndVerify). → `frontend/src/datos/supabase/index.ts:177, 202`
- Errores reportados por la app: máximo 20 por usuario por hora en la base. → `17_respaldos_y_monitoreo.sql:49-56`
- Backend: límite de frecuencia por copia del proceso para operaciones caras, usado en auditoría, histórico y sistema… → `backend/src/control_entes/core/limite_frecuencia.py:1-12, 35`; `modules/auditoria/api/rutas.py:66-67`; `modules/historico/api/rutas.py:168-169`; `modules/sistema/api/rutas.py:202`

**8. Dependencias vulnerables y secretos (revisión automática en GitHub Actions)**

- 8.1 · pip-audit sobre las dependencias exactas de backend/uv.lock sin las de desarrollo… → `.github/workflows/vulnerabilidades.yml:57`
- 8.1 · Librerías copiadas en vendor/: pdf.js con isEvalSupported: false, que cierra la CVE-2024-4367… → `src/js/19-planes-de-mejoramiento.js:2700-2703`; `frontend/src/features/planes/leer-plan.ts:84-87`
- 8.2 · Trivy 0.77.0 con SHA-256 fijado; repositorio e imagen con --severity HIGH,CRITICAL --ignore-unfixed… → `.github/workflows/vulnerabilidades.yml:23-25, 79, 87`
- 8.3 · gitleaks 8.30.1 con SHA-256 fijado, historial de todas las ramas, --redact, lunes 7:00 a. m.… → `.github/workflows/secretos.yml:9-11, 18, 23-24`; `.gitleaks.toml:19-27`
- 8.4 · Dependabot cada lunes 7:00 a. m. de Colombia, máximo 2 PR abiertos por carpeta… → `.github/dependabot.yml:12-13`

**9.3 `anon_security_definer_function_executable` (11) y `authenticated_security_definer_function_executable` (26)**

- Auxiliares de rol (current_rol, current_dep, current_dep_name): sin sesión devuelven nulo. → `01_schema.sql:76-84`; `03_historico.sql:35-39`
- verificar_cadena_auditoria: rechaza una sesión sin rol. → `01_schema.sql:257-259`
- escalar_requerimiento: revisa el rol y, desde el 44, la dependencia del enlace. → `supabase/44_*.sql:134-150`
- org_oficial(text): no revisa la sesión y lee el histórico y las dependencias con permisos del dueño : alguien… → `06_directorio_validaciones.sql:24-29`
- Las 15 del negocio para authenticated (cerrar_requerimiento, pm_*, cargar_historico, etc.): es el diseño;… → `supabase/39_*.sql:190-198`
- Por qué pasa: quita a anon la ejecución de las funciones que existían en ese momento; las creadas después… → `01_schema.sql:375`
- Qué se hizo (7-dic-2026): el script 45 quita EXECUTE a public y anon en las 11 funciones; a las 5 de… → `supabase/45_cuentas_nuevas_inactivas.sql:128-138`; `supabase/45_*.sql:164-166`

**9.5 `pg_net` y el rol `ce_app` del backend (riesgo para decidir con DATIC; `ce_app` ya está en producción)**

- Por qué importa con ce_app. ce_app es el primer rol pensado para entrar a la base desde fuera además de… → `supabase/21_programar_tareas_boveda.sql:26-27, 32-33`
- A. Aceptar el riesgo con controles → `backend/src/control_entes/core/sql_permitido.py:16-18, 37-49`

**10.1 Qué datos personales se guardan (columnas de la base instalada)**

- Funcionarios con cuenta → `01_schema.sql:45-53`
- Gabinete y titulares de dependencias → `07_correo_institucional.sql:8-14`
- Todo lo anterior, copiado → `01_schema.sql:153-164`
- Datos sensibles o de menores: no hay columnas propias; podrían venir en textos o PDF (punto P16, «por… → `docs/LEY_1581_README.md:191`

**10.2 Cómo se protegen hoy**

- Enmascarado en pantalla: ocultarDatosPersonales (3.0) y maskPII (2.6.2) ocultan cédulas y nombres de… → `frontend/src/dominio/historico.ts:201-230`; `src/js/10-historico-y-directorio-datos.js:395`; `docs/LEY_1581_README.md:188`
- Copia externa cifrada con AES-256-GCM, autenticado (hallazgo F-5). → `.github/workflows/copia-externa.yml:50`; `scripts/cifrar-copia.mjs`, `tests/cifrar-copia.test.mjs`

**10.3 Qué falta (con su gravedad)**

- Aviso de privacidad en la app (ingreso y donde se piden datos) → `AUDITORIA_COMPLETA_7DIC.md:187`
- Política de tratamiento de datos de la Alcaldía aplicada a esta app → `docs/LEY_1581_README.md:171`
- Enmascarado en el servidor → `docs/backend/PREGUNTAS_ABIERTAS.md:16, 35`
- Cifrado de las copias de Supabase (AES-256-GCM con RESPALDO_CLAVE) → `tests/respaldo.test.cjs:132-146`

**11. Debilidades que deben volverse tareas**

- §9.3 · Funciones security definer ejecutables por anon (incluida org_oficial) → `supabase/45_*.sql:128-138`
- S-5 · no rechaza sb_secret_ → `scripts/build.mjs:52`

**12. Lo que quedó «por verificar»**

- La 2.6.2 está retirada y no se puede abrir → `src/index.html:5-23`

**13. Cómo repetir la lectura de la base (para DATIC)**

- 1. Instalar PGlite aparte y crear la simulación de Supabase → `.github/workflows/pruebas.yml:17-21`; `tests/rls.test.mjs:28-40`

## Funcionalidades


**Funcionalidades · Control de Entes (versión 3.0, con notas de la 2.6.2)**

- Regla de lectura. La pantalla solo decide qué se muestra; quien permite o niega de verdad es la base de datos… → `frontend/src/dominio/menu.ts:1-3`; `frontend/src/dominio/roles.ts:1-3`

**1. Roles**

- admin · Super administrador → `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:9`
- alcalde · Alcalde / Despacho → `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:10`
- control_interno → `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:13`
- secretario · Secretario / Director → `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:11`
- enlace · Enlace operativo → `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:12`
- La columna profiles.rol solo admite esos cinco valores. Los tres primeros son «supervisión» y ven todo;… → `supabase/01_schema.sql:49-50`; `frontend/src/dominio/roles.ts:16-17, 23-26`
- En este documento «dependencia» agrupa a secretario y enlace cuando tienen los mismos permisos (en Planes son… → `docs/datic/MATRIZ_PERMISOS_ROLES.md:133-134`
- Verificación en dos pasos (MFA): sin el código en la sesión, la base no le reconoce el rol al Super… → `supabase/27_admin_exige_codigo.sql:28-42`; `MATRIZ_PERMISOS_ROLES.md:85`
- El rol ce_app del script 37 no es un rol de usuario: es la conexión técnica del futuro backend. En… → `supabase/37_rol_aplicacion.sql:4-8`

**2. Mapa de módulos de la 3.0**

- La 3.0 tiene 20 pantallas en el menú, organizadas en 7 grupos, cada una con su ruta (x:236-298`). Además hay… → `frontend/src/dominio/menu.ts:26-81`; `frontend/src/features/navegacion/Marco.tsx:236-298`
- Centro de mando → `menu.ts:30`
- Centro de mando → `menu.ts:31`
- Centro de mando → `menu.ts:32`
- Centro de mando → `menu.ts:33`
- Operación · Tablero y métricas (tablero) → `menu.ts:39`
- Operación · Requerimientos (requerimientos), con «Proyectar respuesta» → `menu.ts:40`
- Operación · Cargar respuesta ORFEO (carga) → `menu.ts:41`
- Operación · Alertas y escalamiento (alertas) → `menu.ts:42-46`
- Mejoramiento · Planes de mejoramiento / «Mis acciones de mejora» (planes) → `menu.ts:52`
- Directorio · Entes de control (entes) y Dependencias (dependencias) → `menu.ts:58-59`
- Directorio · Directorio del gabinete (directorio) → `menu.ts:60`
- Analítica · Cumplimiento por secretaría (cumplimiento) → `menu.ts:66`
- Analítica · Cruces y temas (cruces) → `menu.ts:67`
- Analítica · Histórico de radicados (historico) → `menu.ts:68`
- Analítica · Reportes y exportación (reportes) → `menu.ts:69`
- Seguridad · Actividad y cambios (actividad) → `menu.ts:75`
- Seguridad · Auditoría (auditoria) → `menu.ts:76`
- Seguridad · Cuentas y roles (cuentas) → `menu.ts:77`
- Sistema · Configuración (config) → `menu.ts:80`
- Pantalla inicial: supervisión abre el Centro de mando; secretario y enlace abren «Mi dependencia». En el… → `frontend/src/dominio/menu.ts:94-97, 166-179`

**3.1 Requerimientos de los entes de control (grupo Operación)**

- Consultar · Lista con filtros, semáforo y ficha de detalle. → `supabase/01_schema.sql:354-357`
- Registrar uno nuevo → `PantallaRequerimientos.tsx:270, 437`; `features/requerimientos/comun.tsx:81`; `supabase/01_schema.sql:358-361`
- Proyectar respuesta → `PantallaRequerimientos.tsx:27-71, 124-134`; `frontend/src/dominio/oficio-respuesta.ts:1-8`
- Cerrar con la respuesta ORFEO → `features/requerimientos/PantallaCarga.tsx:72-73, 149-150`; `supabase/39_alinear_permisos_planes.sql:190-205`
- Semáforo · Cerrado → verde; abierto con dias_rojo días o menos para la fecha límite (o vencido) → rojo… → `frontend/src/dominio/semaforo.ts:1-37`; `supabase/22_fecha_colombia.sql:80-83`
- Alertas y escalamiento → `features/requerimientos/PantallaAlertas.tsx:22, 42-48`; `frontend/src/dominio/requerimientos.ts:238-250`; `supabase/44_prorrogas_y_escalar.sql:134-145`
- Tablero y métricas → `features/requerimientos/PantallaTablero.tsx:1-2`; `menu.ts:139`
- Reportes y exportación → `features/requerimientos/PantallaReportes.tsx:21, 28`
- Borrar un requerimiento → `MATRIZ_PERMISOS_ROLES.md:107`; `01_schema.sql:353`

**3.2 Centro de mando, expediente, informe y notificaciones**

- Centro de mando → `features/mando/PantallaMando.tsx:1-4, 485`; `features/planes/ResumenPlanes.tsx:1-2`; `docs/REGLAS_DE_NEGOCIO.md:26`
- Expediente de dependencia → `features/dependencia/PantallaExpediente.tsx:1-3, 261`
- Informe ejecutivo → `features/informe/PantallaInforme.tsx:1-4, 274, 302-307, 366-369`
- Notificaciones WhatsApp → `features/notificaciones/PantallaNotificaciones.tsx:1-3`; `frontend/src/dominio/notificaciones.ts:131-133`; `supabase/04_directorio_notificaciones.sql:46`

**3.3 Directorio y catálogos**

- Entes de control y Dependencias → `features/catalogos/PantallaCatalogo.tsx:1-2, 35-66`; `supabase/01_schema.sql:340-345`
- Directorio del gabinete → `features/directorio/PantallaDirectorio.tsx:1-4`; `supabase/04_directorio_notificaciones.sql:39-40`

**3.4 Analítica**

- Cumplimiento por secretaría → `features/cumplimiento/PantallaCumplimiento.tsx:1-3`; `docs/REGLAS_DE_NEGOCIO.md:20-25`
- Cruces y temas → `features/cruces/PantallaCruces.tsx:1-3, 192`; `docs/REGLAS_DE_NEGOCIO.md:52-55`; `supabase/08_cruces_temas.sql:58-61`
- Histórico de radicados → `features/historico/PantallaHistorico.tsx:1-3`; `menu.ts:146`; `supabase/03_historico.sql:44-48`
- Cargar Excel de control → `features/configuracion/VentanaExcel.tsx:1-3`; `PantallaConfiguracion.tsx:299-307`; `supabase/16_carga_excel.sql:49-51`

**3.5 Planes de mejoramiento (grupo Mejoramiento)**

- Es el módulo más grande (13 archivos en frontend/src/features/planes/, unas 7.000 líneas). Estructura: plan →… → `CHANGELOG.md:147`
- Consultar · Resumen general, ficha de cada plan con medidor de cumplimiento, acciones, historial de avances;… → `PantallaPlanes.tsx:473, 892-934, 1018`; `MATRIZ_PERMISOS_ROLES.md:138`
- Crear plan o hallazgo a mano → `features/planes/Norma.tsx:592`; `Formularios.tsx:101, 378`; `MATRIZ_PERMISOS_ROLES.md:141`
- Importar · Desde Excel (formatos PM_01 CGSC y CGR) o desde el informe final en PDF; el archivo original… → `features/planes/Importar.tsx:1-4`; `CHANGELOG.md:100, 106`; `MATRIZ_PERMISOS_ROLES.md:139-140`
- Formular causa y acciones → `features/planes/Formulacion.tsx:1-7, 286`; `frontend/src/dominio/formulacion.ts:40-57`; `MATRIZ_PERMISOS_ROLES.md:143-144`
- Validar o devolver la formulación → `Formulacion.tsx:638`; `frontend/src/dominio/formulacion.ts:79-87`; `supabase/40_suscribir_y_autovalidacion.sql:259-272`
- Fecha de cargue en el SIA Contralorías → `Formulacion.tsx:680`; `MATRIZ_PERMISOS_ROLES.md:149`
- Cargar el plan firmado (PM_01) → `Oficio.tsx:406, 448-456`; `frontend/src/dominio/plan-firmado.ts:75`; `supabase/51_suscripcion_dos_firmas.sql:233`; `frontend/src/dominio/plantilla-cgsc.ts:120`
- Registrar la suscripción → `Oficio.tsx:206, 219`; `PantallaPlanes.tsx:1630`; `supabase/40_suscribir_y_autovalidacion.sql:404-422`; `supabase/51_suscripcion_dos_firmas.sql:152, 198-202`
- Reportar avance → `Formularios.tsx:682`; `frontend/src/datos/supabase/index.ts:663-679`; `supabase/40_suscribir_y_autovalidacion.sql:339-345`
- Validar o devolver un avance → `Formularios.tsx:838`; `frontend/src/datos/supabase/index.ts:685`; `MATRIZ_PERMISOS_ROLES.md:151`
- Observación de Control Interno → `Formularios.tsx:1037, 1098`; `MATRIZ_PERMISOS_ROLES.md:147`
- Calificación CGSC → `Formularios.tsx:955`; `PantallaPlanes.tsx:1146`; `MATRIZ_PERMISOS_ROLES.md:152`
- Seguimiento del DACI a metas → `features/planes/SeguimientoDaci.tsx:1-3`; `supabase/31_seguimiento_daci_metas.sql:8-9`
- Evaluación de la Contraloría → `features/planes/Evaluacion.tsx:1-4`; `supabase/28_planes_quien_hace_que.sql:42-46`
- Prórrogas · Registrar la solicitud y luego la decisión de la Contraloría (concedida o negada) con… → `features/planes/Norma.tsx:278, 386`; `PantallaPlanes.tsx:337`; `supabase/44_prorrogas_y_escalar.sql:5-25, 93, 153`
- Informes semestrales de avance → `features/planes/Norma.tsx:212, 459`; `MATRIZ_PERMISOS_ROLES.md:157`
- Traslados de hallazgos → `features/planes/Traslados.tsx:1-2, 103`; `MATRIZ_PERMISOS_ROLES.md:142`
- Oficio de remisión y notificar → `features/planes/Oficio.tsx:1-2, 35, 219`
- Exportar · El plan en el formato de cada contraloría; copia en el archivo documental. → `features/planes/Exportar.tsx:1-3, 51`
- Archivo documental → `features/planes/Memoria.tsx:1-2, 70, 199`; `MATRIZ_PERMISOS_ROLES.md:158`
- Papelera · Lo que se elimina (planes, hallazgos, acciones, traslados) se restaura con todo lo que se eliminó… → `PantallaPlanes.tsx:543-544`; `Memoria.tsx:277`; `docs/RESPALDOS.md:279-285`; `MATRIZ_PERMISOS_ROLES.md:159, 162`
- Alerta e informe de incumplimiento → `PantallaPlanes.tsx:794, 830`
- Indicadores (Formulario 14.1 de la CGR): CPM = Σ PLAVI / Σ PAAVI y AP = Σ PLAI / Σ plazo, solo con avances… → `docs/REGLAS_DE_NEGOCIO.md:57-61`

**3.6 Seguridad y sistema**

- Actividad y cambios → `features/actividad/PantallaActividad.tsx:1-2`; `supabase/05_actividad_informes.sql:28-31`
- Auditoría · Bitácora inmutable encadenada con SHA-256; botón «verificar» la cadena completa. Nadie la edita… → `features/auditoria/PantallaAuditoria.tsx:1-3, 26-34`; `frontend/src/datos/supabase/index.ts:510`; `MATRIZ_PERMISOS_ROLES.md:170`
- Cuentas y roles → `features/cuentas/PantallaCuentas.tsx:1-3, 194, 294, 491, 647`; `supabase/functions/gestion-cuentas/index.ts:93-239`
- Configuración · Parámetros del semáforo, resumen semanal por correo, aviso diario de planes, carga del Excel… → `features/configuracion/PantallaConfiguracion.tsx:1-7, 59, 125, 195, 299, 409, 490, 521`; `ArchivosRespaldo.tsx:1-2`
- Ingreso y mi cuenta → `features/sesion/PantallaIngreso.tsx:1-2`; `features/sesion/MiCuenta.tsx:1-3`; `frontend/src/dominio/seguridad.ts:8`

**4. Qué ve y qué hace cada rol (resumen)**

- Fuente: §3 (líneas 91-180), con el menú → `frontend/src/dominio/menu.ts:26-81`
- Super administrador → `supabase/40_*.sql:149-156, 192-210, 268-272`

**5.1 Un requerimiento, de la llegada al cierre**

- 1. Registrar. El enlace (de su dependencia) o el Super administrador abre Requerimientos → «Nuevo… → `PantallaRequerimientos.tsx:270, 437`; `docs/DESPLIEGUE.md:84-89, 98-103`
- 2. Seguimiento. El semáforo se calcula con la fecha de Colombia. → `supabase/22_fecha_colombia.sql:80-83`; `frontend/src/dominio/semaforo.ts:27-37`
- 3. Escalar (si está en rojo). Supervisión o el enlace registran el escalamiento y abren WhatsApp o el correo… → `PantallaAlertas.tsx:42-48`; `frontend/src/dominio/requerimientos.ts:238-250`
- 4. Proyectar respuesta. La dependencia descarga el borrador en su plantilla, completa lo resaltado y lo… → `PantallaRequerimientos.tsx:95-104`
- 5. Cerrar. En «Cargar respuesta ORFEO» escribe el radicado de salida, la fecha y adjunta el PDF; la base… → `supabase/39_alinear_permisos_planes.sql:190-205`; `PantallaCarga.tsx:72-73`
- 6. Medición. El cierre alimenta Cumplimiento, Tablero, Expediente e Informe. → `docs/REGLAS_DE_NEGOCIO.md:3-25`

**5.2 Un plan de mejoramiento**

- 1. Crear o importar. Control Interno (o el admin) crea el plan con «Nuevo plan» (x:592) o lo importa desde… → `Norma.tsx:592`; `Importar.tsx:1-4`; `CHANGELOG.md:100`; `MATRIZ_PERMISOS_ROLES.md:139, 140`
- 2. Formular. La dependencia ve el hallazgo en «Hallazgos por formular» (x:934, :1018), diligencia el análisis… → `PantallaPlanes.tsx:934, 1018`; `Formulacion.tsx:286`; `frontend/src/dominio/formulacion.ts:46-57`
- 3. Revisar. Control Interno ve «Pendientes de revisión» (x:550, :1094) y valida o devuelve con observación… → `PantallaPlanes.tsx:550, 1094`; `Formulacion.tsx:638`; `supabase/40_suscribir_y_autovalidacion.sql:259-272`
- 4. SIA. Con el hallazgo validado, la dependencia anota la fecha de cargue en el SIA Contralorías (x:680`). → `Formulacion.tsx:680`
- La dependencia lo imprime en el PM_01 oficial de la Contraloría de Cali (bloque de firmas una bajo otra) con… → `frontend/src/dominio/plantilla-cgsc.ts:120`
- La dependencia carga el PDF firmado (x:448-456`). → `Oficio.tsx:448-456`; `supabase/51_suscripcion_dos_firmas.sql:233`
- Control Interno registra la suscripción (x:206, :219`): no aprueba ni refrenda (Ley 87 de 1993, art. 12,… → `Oficio.tsx:206, 219`; `supabase/51_*.sql:198-202`
- La base exige acciones en todos los hallazgos y la formulación validada; en PM_01, además, el ordenador del… → `supabase/40_suscribir_y_autovalidacion.sql:404-422`; `supabase/51_*.sql:152, 186`
- Para la CGR basta una firma, la del representante legal: la app entrega la «Hoja de trabajo para SIRECI»… → `frontend/src/dominio/plan-firmado.ts:6`; `frontend/src/app/PlanesExportar.test.tsx:124`; `PantallaPlanes.tsx:288`; `docs/backend/SCRIPT_51.md:110`
- 6. Ejecutar y reportar. La dependencia reporta avances con soporte (x:682`); la base solo lo permite a la… → `Formularios.tsx:682`; `supabase/40_suscribir_y_autovalidacion.sql:339-345`
- 7. Revisar avances y calificar. Control Interno valida o devuelve (x:838), observa (x:1037), califica (x:955)… → `Formularios.tsx:838, 1037, 955`; `SeguimientoDaci.tsx:1-3`
- 8. Prórrogas. Las concede la Contraloría; Control Interno registra la solicitud y la decisión (x:278, :386`). → `Norma.tsx:278, 386`; `supabase/44_prorrogas_y_escalar.sql:93`
- 9. Evaluación y cierre. Control Interno registra la evaluación de la Contraloría (x:1-4`). Pasar el plan a… → `Evaluacion.tsx:1-4`; `MATRIZ_PERMISOS_ROLES.md:276-279`
- La app guarda esas connotaciones en cada hallazgo (la opción «otra» la agregó) y los traslados a otras… → `supabase/13_planes_mejoramiento.sql:51-52`; `supabase/20_norma_cgsc_y_memoria.sql:33-37`; `supabase/18_planes_pdf_y_traslados.sql:14`
- La app calcula una calificación estimada con la fórmula del PM_01 (umbral UMBRAL_CGSC = 80; cálculo 20 %… → `frontend/src/dominio/planes.ts:399, 431-434`

**5.3 Una cuenta nueva**

- 1. El Super administrador (con su código MFA) abre Cuentas y roles → «Invitar usuario» o «Crear cuentas… → `PantallaCuentas.tsx:194, 491`
- 2. La app llama a la función gestion-cuentas, que exige rol admin activo y sesión con código y solo acepta… → `supabase/functions/gestion-cuentas/index.ts:54-62`; `gestion-cuentas/index.ts:21, 95`
- 3. Supabase envía la invitación; el usuario define su contraseña. Si el filtro del correo institucional gasta… → `supabase/functions/gestion-cuentas/index.ts:200-203`
- 4. Cada acción queda en cuentas_eventos y en la auditoría. → `gestion-cuentas/index.ts:9-10, 70-71`

**6.1 Funciones del servidor (Edge Functions de Supabase, Deno)**

- respaldo · Copia de todas las tablas en.json.gz (formato 3) en el depósito privado respaldos; conserva las… → `supabase/functions/respaldo/index.ts:1-21, 46`; `docs/RESPALDOS.md:23-27, 38-44`
- gestion-cuentas → `supabase/functions/gestion-cuentas/index.ts:1-13, 93-239`
- resumen-semanal → `supabase/functions/resumen-semanal/index.ts:1-17`; `supabase/14_seguridad_y_resumen.sql:28`; `supabase/21_programar_tareas_boveda.sql:66-68`; `docs/RESPALDOS.md:55`
- avisos-planes · Aviso diario por dependencia con acciones que vencen el siguiente día hábil y las vencidas en… → `supabase/functions/avisos-planes/index.ts:1-17`; `supabase/25_programar_avisos.sql:41-44`

**6.2 Tareas programadas**

- respaldo-semanal (nombre histórico; hoy diaria) → `supabase/38_respaldo_diario.sql:107-108`; `supabase/21_programar_tareas_boveda.sql:30-33, 57`; `docs/RESPALDOS.md:52-58`
- resumen-semanal → `supabase/21_programar_tareas_boveda.sql:66-68`
- avisos-planes · pg_cron → `supabase/25_programar_avisos.sql:41-44`
- Mantener activo Supabase → `.github/workflows/mantener-activo.yml:1-21, 34-58`
- Copia externa cifrada → `.github/workflows/copia-externa.yml:1-17, 44-60`; `scripts/copia-externa.mjs:33`
- Las demás tareas de GitHub corren en cada envío o PR y solo a mano; se describen en. → `docs/DESPLIEGUE.md:169-172`

**7. Diferencias entre la 2.6.2 y la 3.0**

- Las dos están publicadas en el mismo sitio de GitHub Pages y usan la misma base. La 3.0 es un porte pantalla… → `.github/workflows/publicar.yml:48-80`; `features/cuentas/PantallaCuentas.tsx:1-4`; `frontend/src/dominio/menu.ts:1-2`
- Conexión a la base → `scripts/build.mjs:82-104`; `.github/workflows/publicar.yml:66-77`; `PantallaConfiguracion.tsx:4-6`
- Flujo de formulación (Planes) → `MATRIZ_PERMISOS_ROLES.md:306`
- Botones que la base ya rechaza → `MATRIZ_PERMISOS_ROLES.md:304-307`
- Proyectar respuesta → `PantallaRequerimientos.tsx:27-71`
- Versión · 2.6.2 → `package.json:3`; `frontend/package.json:3`
- Estado: la 2.6.2 está retirada desde el 20-nov-2026. La dirección… → `src/index.html:5-23`; `MATRIZ_PERMISOS_ROLES.md:337`

**8. Debilidades conocidas de las funciones (honestas)**

- 1 · Resuelto (9-dic-2026): el botón se llama «Registrar la suscripción» y guarda quién firmó (script 43) y… → `Oficio.tsx:206, 219`; `PantallaPlanes.tsx:1630`
- 2 · La nota «la revisión de Control Interno no aprueba ni refrenda» (D2) no está en la ayuda del estado… → `frontend/src/dominio/formulacion.ts:28-31`
- 3 · El Super administrador puede enviar la formulación en nombre de la dependencia (B3, decisión pendiente). → `frontend/src/dominio/formulacion.ts:89-97`
- 4 · Cerrar un plan y borrar hallazgos no piden requisito ni motivo (B7). → `MATRIZ_PERMISOS_ROLES.md:276-279`
- 5 · La dependencia no puede proponer una prórroga en la app (B9). → `MATRIZ_PERMISOS_ROLES.md:254-255`
- 6 · WhatsApp y correo de escalamiento se envían a mano; los correos automáticos… → `frontend/src/dominio/requerimientos.ts:238-250`
- 7 · El comentario de encabezado de x:6-7 dice que traslados, aprobación, prórrogas, informes y archivo… → `PantallaPlanes.tsx:6-7, 79-93`; `frontend/src/features/planes/PantallaPlanes.tsx:1-7, 79-93`
- 8 · B11 (prórrogas editables por la API) y B12 (el enlace escalaba requerimientos ajenos) se corrigieron con… → `supabase/44_prorrogas_y_escalar.sql:1-35`

**9. Por verificar**

- 3. (Resuelto: la 2.6.2 no se puede abrir desde el 5-dic-2026;.) → `src/index.html:5-23`
- 5. Texto oficial de la Res. 1000.30.00.24.043 de 2024 de la Contraloría de Cali (calificación 0 o 2,… → `MATRIZ_PERMISOS_ROLES.md:350-355`

## Instalación y migración


**1. Qué se instala (resumen)**

- Interfaz 3.0 · React + TypeScript; archivos estáticos (PWA) → `.github/workflows/publicar.yml:63-80`
- Interfaz 2.6.2 (retirada) → `src/index.html:5-23`; `.github/workflows/publicar.yml:48-49`; `docs/DESPLIEGUE.md:68-70`
- Base de datos · PostgreSQL con RLS, funciones, disparadores y auditoría encadenada → `supabase/00_instalar_todo.sql:1-10`; `docs/DESPLIEGUE.md:178-185`
- Autenticación · Supabase Auth: contraseña, MFA con app autenticadora (TOTP), invitaciones y recuperación por… → `frontend/src/datos/supabase/index.ts:150-273`; `docs/DESPLIEGUE.md:108-114`
- Archivos · Supabase Storage: depósitos privados soportes, respaldos, archivo y plantillas → `supabase/01_schema.sql:389-390`; `supabase/17_respaldos_y_monitoreo.sql:18-19`; `supabase/20_norma_cgsc_y_memoria.sql:154-155`; `supabase/30_proyectar_respuesta.sql:19-20`
- Funciones del servidor → `supabase/functions/*/index.ts:1-17`
- Tareas programadas → `supabase/21_programar_tareas_boveda.sql:17-18`; `.github/workflows/mantener-activo.yml:18-21`; `.github/workflows/copia-externa.yml:15-17`
- Backend (en construcción) → `docs/backend/INSTALACION_SERVIDOR.md:3-6, 11-43, 47-56`; `backend/Dockerfile:1-47`
- La 3.0 y la 2.6.2 no dependen del backend. Hoy la aplicación habla directamente con Supabase desde el… → `docs/backend/INSTALACION_SERVIDOR.md:42-43`

**2. Opciones de alojamiento y requisitos**

- Las tres opciones ya están descritas en; aquí se agregan los requisitos. → `docs/ENTREGA_DATIC.md:134-180`
- A · Supabase en la nube (como hoy) → `docs/ENTREGA_DATIC.md:138-146`
- B1 · Supabase autoalojado en un servidor de la Alcaldía → `docs/RESPALDOS.md:27, 85`
- B2 · PostgreSQL propio + backend propio → `docs/backend/INSTALACION_SERVIDOR.md:47-56, 279-290`

**2.1 Componentes de Supabase que la aplicación usa de verdad**

- PostgreSQL + pgcrypto → `supabase/01_schema.sql:11`
- Esquema auth (GoTrue) → `frontend/src/datos/supabase/index.ts:150-273`; `supabase/27_admin_exige_codigo.sql:32-35`; `supabase/01_schema.sql:45-46, 71-74`
- API de datos (PostgREST) → `frontend/src/datos/supabase/index.ts:510-1060`
- Storage · Los 4 depósitos privados, con URL firmadas de 5 minutos para ver soportes → `frontend/src/datos/supabase/index.ts:353, 663, 731, 1064`
- Edge Functions (Deno) → `supabase/functions/respaldo/index.ts:70-72`; `supabase/functions/gestion-cuentas/index.ts:49-51`
- pg_cron y pg_net → `supabase/21_programar_tareas_boveda.sql:17-18, 30-33`
- Vault (vault.decrypted_secrets) → `supabase/21_programar_tareas_boveda.sql:25-47`
- Las funciones de correo usan además la librería denomailer 1.6.0 descargada de deno.land en el arranque : un… → `supabase/functions/resumen-semanal/index.ts:21`

**2.2 Lo que cambia en la opción B1 (Supabase autoalojado)**

- La 3.0 se reconstruye: su dirección y su clave se fijan al construir (VITE_SUPABASE_URL,… → `.github/workflows/publicar.yml:66-77`; `frontend/src/features/configuracion/PantallaConfiguracion.tsx:4-6`; `docs/DESPLIEGUE.md:72-78`; `scripts/build.mjs:82-104`
- Las tareas de GitHub leen la dirección de producción de on` : hay que cambiarla allí. existe solo por el plan… → `scripts/copia-externa.mjs:88-92`; `scripts/mantener-activo.mjs:5`; `docs/DESPLIEGUE.md:185`
- exige que la clave sea sb_publishable_…. Si la instalación autoalojada entrega otro formato de clave… → `.github/workflows/publicar.yml:73-76`
- El backend hoy solo acepta direcciones de Supabase en la nube (hallazgo AD-14, citado en; la regla está en y… → `docs/datic/DOCUMENTO_DATIC.md:712`; `backend/src/control_entes/core/config.py:43, 110-112`
- Bloqueo para B1 (hallazgo C-2 de la auditoría del expediente): la 3.0 no arranca con una dirección propia. La… → `frontend/src/config/entorno.ts:43-44`; `scripts/mantener-activo.mjs:12`; `scripts/copia-externa.mjs:98`; `scripts/build.mjs:54-56`

**3.1 Antes de empezar**

- 3. Repositorio clonado y Node 22; el mínimo declarado es Node 18 para la… → `.github/workflows/publicar.yml:43`; `package.json:7-9`; `frontend/package.json:7-9`

**3.2 Base de datos**

- 1. Generar o revisar el instalador. node une en orden los scripts numerados en, en una sola transacción (si… → `scripts/generar-instalador.mjs:1-15`
- 2. Qué contiene hoy: de los 61 scripts numerados del 01 al 64, todos salvo los… → `supabase/00_instalar_todo.sql:4-5`; `scripts/generar-instalador.mjs:24`
- 3. Ejecutarlo una vez en el SQL Editor o con psql, deteniéndose en el primer error: psql "<cadena de conexión… → `docs/RESPALDOS.md:225-228`; `scripts/generar-instalador.mjs:46, 51-59`
- 4. Ojo: el 00 instala más que producción. Trae el 24 (tabla pm_avisos y columnas avisos_*) y el 37 (rol… → `supabase/24_avisos_planes.sql:13`; `supabase/37_rol_aplicacion.sql:24-27`; `scripts/generar-instalador.mjs:24`; `supabase/00_instalar_todo.sql:4`; `supabase/39_alinear_permisos_planes.sql:41`; `supabase/40_suscribir_y_autovalidacion.sql:39`
- 5. Datos iniciales: el 02 carga solo los catálogos de entes y dependencias. Los datos reales vienen de la… → `supabase/00_instalar_todo.sql:7`; `docs/DESPLIEGUE.md:14`
- Antecedente probado: en control-entes-prueba se instaló el 00 (versión de entonces, 01 a 24) con 0 tablas… → `docs/datic/DOCUMENTO_DATIC.md:622`

**3.3 Depósitos de archivos (Storage)**

- soportes · Sí → `supabase/01_schema.sql:389-390`
- respaldos · Sí → `supabase/17_respaldos_y_monitoreo.sql:18-19`
- archivo · Sí → `supabase/20_norma_cgsc_y_memoria.sql:154-155`
- plantillas · Sí → `supabase/30_proyectar_respuesta.sql:19-20`

**3.4 Autenticación (panel de Supabase)**

- 1. URL Configuration: Site URL y Redirect URLs con la dirección publicada de la app. Al cambiar de… → `docs/DESPLIEGUE.md:146-148, 173-174`
- 2. MFA: TOTP habilitado. El Super administrador está obligado a activarlo (x:1-3`). → `docs/DESPLIEGUE.md:112-114`; `frontend/src/features/sesion/PantallasCuenta.tsx:1-3`
- 3. SMTP: configurar el correo institucional; el correo por defecto de Supabase solo permite unos pocos envíos… → `docs/DESPLIEGUE.md:149-151`
- 4. Firma de los tokens: producción y prueba firman con una clave asimétrica ES256 publicada en JWKS. En una… → `backend/.env.example:44-47`
- Verificación: GET https://<proyecto>.supabase.co/auth/v1/settings con la clave publicable debe devolver… → `supabase/45_cuentas_nuevas_inactivas.sql:40-45`
- Segunda barrera: el script 45, incluido en el 00: toda cuenta nueva nace inactiva y sin rol hasta que el… → `supabase/45_cuentas_nuevas_inactivas.sql:113-126`
- 6. Valores que faltan por anotar (hallazgo I-7): duración del token, mínimo de contraseña del servidor (la… → `frontend/src/dominio/seguridad.ts:8`

**3.5 Funciones del servidor (Edge Functions)**

- respaldo · Apagada (valida por su cuenta) → `docs/RESPALDOS.md:157-158`; `supabase/functions/respaldo/index.ts:70-72`
- gestion-cuentas → `supabase/functions/gestion-cuentas/index.ts:49-57`
- resumen-semanal → `docs/DESPLIEGUE.md:116-119`; `supabase/functions/resumen-semanal/index.ts:113-118`
- avisos-planes · Apagada → `docs/DESPLIEGUE.md:48-52`; `supabase/functions/avisos-planes/index.ts:47-50, 109-110`
- Despliegue: con la CLI (supabase functions deploy <nombre>) o pegando el código en el editor del panel; para… → `docs/DESPLIEGUE.md:48-52, 143-145`; `docs/RESPALDOS.md:38-39`

**3.6 Tareas programadas**

- 1. Crear en Vault (desde el panel, no con SQL, para que el valor no quede en el historial) ce_proyecto_url y… → `docs/RESPALDOS.md:184-211`
- 2. Ejecutar : instala pg_cron y pg_net, programa la copia diaria (0 4 * * * UTC, activa) y el resumen semanal… → `supabase/21_programar_tareas_boveda.sql:1-16, 57, 66-68`; `docs/RESPALDOS.md:160-161`
- 3. Opcional y apagado: 24 + 25 para el aviso diario de planes. Activarlo exige la autorización del piloto y… → `docs/DESPLIEGUE.md:46-57`
- 4. En la app (admin): Configuración → «Crear copia ahora» y comprobar que aparece. → `docs/RESPALDOS.md:162`

**3.7 Construir y publicar las interfaces**

- Hoy (GitHub Pages): solo a mano, con node o Actions → «Publicar en GitHub Pages». La tarea corre todas las… → `scripts/publicar-pages.mjs:1-10`; `.github/workflows/publicar.yml:40-101`; `docs/DESPLIEGUE.md:161-176`
- 2.6.2 · npm ci y node --variante institucional (con on` ya apuntando al servidor nuevo) → `.github/workflows/publicar.yml:45-49`; `docs/DESPLIEGUE.md:155-159, 176`
- 3.0 · En frontend/: npm ci; variables VITE_VARIANTE=institucional, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY,… → `.github/workflows/publicar.yml:53-80`
- La 3.0 se construye con rutas relativas (base: './') para poder publicarse en una subcarpeta sin reconstruir… → `frontend/vite.config.ts:3, 17`; `frontend/src/main.tsx:22-25`
- Al publicar una versión nueva de la 2.6.2 se cambia version en on y CACHE` en para que los celulares la… → `docs/DESPLIEGUE.md:200-203`

**3.8 Backend (opcional; hoy no da servicio)**

- Docker: docker pull ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX y docker run con… → `docs/backend/INSTALACION_SERVIDOR.md:146-165, 139-144`; `backend/Dockerfile:10, 12, 26, 31-40, 41-43`; `.github/workflows/backend.yml:2, 149-157`

**3.9 Primer ingreso: el primer Super administrador, las cuentas y los datos iniciales**

- Hallazgo C-1 de la auditoría del expediente. No probado en una instalación nueva de punta a punta; cada paso… → `supabase/01_schema.sql:49, 72-74`; `supabase/45_cuentas_nuevas_inactivas.sql:113-126`; `supabase/00_instalar_todo.sql:4`; `supabase/functions/gestion-cuentas/index.ts:54-62`
- 3. Darle el rol de Super administrador y activarlo (SQL Editor, rol postgres, que no está sujeto a RLS). El… → `supabase/41_auditoria_oculta_celular.sql:116`; `supabase/01_schema.sql:232-234`; `tests/cuentas-nuevas-45.test.mjs:80`
- Roles válidos: admin, alcalde, secretario, enlace y control_interno. → `supabase/01_schema.sql:49-50`
- 4. Primer ingreso y código de verificación. La persona entra a la 3.0 con su correo y contraseña. Sin código… → `supabase/27_admin_exige_codigo.sql:28-42`; `frontend/src/features/sesion/PantallasCuenta.tsx:1-3`; `docs/DESPLIEGUE.md:113-114`
- 5. Las demás cuentas, desde la app (Cuentas y roles; solo la ve el Super administrador, x:1-3`). Nada de esto… → `frontend/src/features/cuentas/PantallaCuentas.tsx:1-3`
- Cuentas de secretario o director de cada dependencia: «Preparar cuentas sin activar» (quedan bloqueadas y sin… → `PantallaCuentas.tsx:431-460, 579-606`
- Alcalde, Control Interno, enlaces y otro Super administrador: «Invitar usuario» (x:194, :651`). → `PantallaCuentas.tsx:194, 651`
- La dependencia se asigna al invitar: es obligatoria para secretario y enlace, y si el nombre no existe en el… → `supabase/functions/gestion-cuentas/index.ts:73-82, 97-99`; `PantallaCuentas.tsx:327-375`; `supabase/01_schema.sql:350-351`
- Catálogos: el 00 trae los entes de control y las dependencias del script 02. Se revisan y completan en la… → `supabase/00_instalar_todo.sql:7`; `supabase/01_schema.sql:341-345`
- Configuración: días del semáforo rojo y correo disciplinario (public.config), en la pantalla Configuración. → `supabase/01_schema.sql:16-21`
- Histórico de requerimientos: Configuración → «Cargar Excel de control»; se ve una vista previa antes de… → `frontend/src/features/configuracion/PantallaConfiguracion.tsx:299-305`; `docs/DESPLIEGUE.md:98-104`; `supabase/16_carga_excel.sql:1-11`
- Directorio de contactos: el script 11 con los correos reales no está en el repositorio; el directorio se… → `docs/DESPLIEGUE.md:133-134, 16-23`
- 7. Comprobar: el administrador ve Cuentas y roles y Configuración; un usuario de prueba de cada rol entra y… → `frontend/src/features/auditoria/PantallaAuditoria.tsx:26-29, 93`

**4. Variables de entorno y secretos (solo nombres)**

- Nunca se escriben valores en el repositorio. La única clave que puede ir en el código es la publicable… → `backend/.env.example:1-3`; `frontend/.env.example:4`; `scripts/build.mjs:52-53`
- supabaseUrl, supabaseAnonKey, remitente → `configuracion.json:1-5`; `scripts/build.mjs:101-104`
- VITE_VARIANTE, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY → `frontend/.env.example:1-6`; `frontend/src/main.tsx:27-31`
- VITE_REMITENTE → `frontend/src/main.tsx:31`; `.github/workflows/publicar.yml:72`
- SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY → `supabase/functions/resumen-semanal/index.ts:16-17`
- RESUMEN_CLAVE · Secretos de las Edge Functions → `supabase/functions/respaldo/index.ts:7-8, 72`
- SITIO_URL · Secretos de las Edge Functions → `supabase/functions/gestion-cuentas/index.ts:51`
- SMTP_USER, SMTP_PASS → `supabase/functions/resumen-semanal/index.ts:14-16`; `docs/datic/DOCUMENTO_DATIC.md:714`
- ce_proyecto_url, ce_resumen_clave → `docs/RESPALDOS.md:184-191`
- SUPABASE_SERVICE_ROLE_KEY, RESPALDO_CLAVE_CIFRADO → `.github/workflows/copia-externa.yml:7-10, 30-39`
- CE_PRUEBA_URL, CE_PRUEBA_CLAVE_PUBLICABLE → `.github/workflows/mantener-activo.yml:12-15, 44-47`
- CE_URL, CE_CLAVE → `scripts/mantener-activo.mjs:5-6, 43-44`
- CE_ENTORNO, CE_ORIGENES_PERMITIDOS → `backend/.env.example:5-10`
- CE_SUPABASE_URL, CE_SUPABASE_CLAVE_PUBLICABLE → `backend/.env.example:12-16`
- CE_BD_URL · Entorno del backend → `backend/.env.example:18-22`
- CE_NIVEL_REGISTRO, CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA → `backend/.env.example:37-42`
- CE_ALMACEN_MODO, CE_FUNCIONES_MODO → `backend/.env.example:28, 35`
- CE_AUTH_MODO, CE_AUTH_EMISOR, CE_AUTH_AUDIENCIA, CE_AUTH_JWKS_URL, CE_AUTH_ALGORITMOS,… → `backend/.env.example:44-64`
- RESPALDO_CLAVE_CIFRADO (al descifrar), contraseña del rol postgres → `docs/RESPALDOS.md:225-227, 297-301`

**5. Migración segura de los datos del piloto**

- Estado: la restauración de datos se probó dentro del mismo proyecto; el traslado a otro servidor (cuentas y datos) está probado en PGlite… → `docs/RESPALDOS.md:251-252`; `scripts/restaurar-respaldo.mjs:11`; `tests/trasladar-cuentas.test.mjs`

**5.1 Qué hay que trasladar y con qué**

- Datos de las 29 tablas (28 en producción, sin pm_avisos) → `scripts/restaurar-respaldo.mjs:1-23, 104-127`; `docs/datic/DOCUMENTO_DATIC.md:622`; `docs/RESPALDOS.md:213-234`
- Archivos de soportes y archivo → `scripts/restaurar-archivos.mjs:1-15`; `docs/RESPALDOS.md:260-277`
- Plantillas de oficio (plantillas) → `scripts/copia-externa.mjs:20`; `frontend/src/dominio/respaldo-archivos.ts:7`
- Cuentas de acceso (auth.users, identidades, factores MFA): scripts/trasladar-cuentas/; la copia de datos no las incluye → `tests/trasladar-cuentas.test.mjs`; `scripts/trasladar-cuentas/importar.sql`; `docs/RESPALDOS.md:20-21`; `scripts/restaurar-respaldo.mjs:11`
- Copias antiguas del depósito respaldos → `scripts/copia-externa.mjs:102-105`

**5.2 Las cuentas: se trasladan con sus mismos identificadores**

- El problema: profiles.id es la llave de auth.users con borrado en cascada; el perfil lo crea on_auth_user_created; la auditoría guarda el uuid dentro de la huella… → `supabase/01_schema.sql:45-46, 58-74, 168-176, 185`; `supabase/41_auditoria_oculta_celular.sql:116`; `frontend/src/dominio/formulacion.ts:69-77`; `supabase/functions/gestion-cuentas/index.ts:101-106`
- restaurar.sql apaga los disparadores y las comprobaciones de llaves con session_replication_role = replica → `scripts/restaurar-respaldo.mjs:109`
- Inventario · llave → `01_schema.sql:46`
- Inventario · uuid de autoría (17) → `05:8`; `01:144`; `20:184, 188`; `04:13`; `05:16`; `04:27`; `13:98, 100`; `40:88`; `20:234`; `13:39`; `43:123`; `20:90`; `20:259`; `18:25`; `01:104`
- Inventario · uuid fuera de public → `46_soportes_por_dependencia.sql:89`; `47_soporte_path_propio.sql:136`; `27_admin_exige_codigo.sql:28-42`
- Inventario · correo (no uuid) → `10:10`; `17:34, 52`; `08:17, 25, 33`; `28:36, 38, 271, 300`; `16:17`; `31:16`
- «Activar» en Gestión de cuentas quita los factores → `supabase/functions/gestion-cuentas/index.ts:114-120`
- Servidor propio: auth.uid() lee las variables que fija el backend en cada transacción → `backend/src/control_entes/core/contexto_bd.py:105-106`
- El backend solo verifica tokens de Supabase (JWKS), modos, dirección de las claves, algoritmos ES256 y RS256, y toma sub, aal y exp → `backend/src/control_entes/core/supabase_auth.py:1-8`; `core/auth_config.py:22-23, 25, 99`; `core/sesion.py:7-9`
- La 3.0 ingresa, verifica el segundo factor y recupera la contraseña con el cliente de Supabase → `frontend/src/datos/supabase/index.ts:177, 202, 214`

**5.3 Procedimiento propuesto (ensayar primero en un servidor de prueba)**

- 1. Congelar: anunciar la ventana y pedir que nadie use la app (o poner un aviso); la copia diaria puede… → `docs/RESPALDOS.md:63-66, 162`
- 2. Medir «antes» en el origen con (solo lectura: conteos y huellas, incluidos huellas_distintas y… → `docs/RESPALDOS.md:232-234`; `frontend/src/datos/supabase/index.ts:520`; `scripts/trasladar-cuentas/verificar.sql`
- 3. Descargar la copia de datos y el ZIP de archivos con su MANIFIESTO.csv, y copiar a mano las plantillas de… → `docs/RESPALDOS.md:265-266`
- 6. Datos: node <copia> y ejecutar con psql en una sola transacción. Si la copia es anterior al script 32,… → `docs/RESPALDOS.md:225-230, 236-246`
- 7. Archivos: primero <carpeta> --prueba (solo verifica huellas) y luego la subida real. [Recomendación]… → `docs/RESPALDOS.md:269-277`; `scripts/restaurar-archivos.mjs:26-27`; `supabase/46_soportes_por_dependencia.sql:81-91`
- 8. Medir «después» con las mismas consultas: las dos filas de deben ser idénticas, con 0 huellas distintas y… → `docs/RESPALDOS.md:232-234, 265`

**6. Respaldos**

- Copia de datos (formato 3) → `supabase/functions/respaldo/index.ts:1-21, 46`; `docs/RESPALDOS.md:23-27, 68-77`
- Copia externa · Semanal, lunes 7:00 a. m. → `.github/workflows/copia-externa.yml:1-17, 44-60`
- Archivos (ZIP con manifiesto) → `docs/RESPALDOS.md:265-266`
- La copia diaria vive en el mismo proyecto: protege de errores y borrados, no de la pérdida del proyecto; para… → `docs/RESPALDOS.md:63-66, 291-292`
- La copia externa falla y avisa por correo si la copia de datos más reciente tiene más de 3 días. → `scripts/copia-externa.mjs:8, 33, 134`
- RPO (cuánto se puede perder): hasta 1 día con la copia diaria. RTO (en cuánto se recupera) y simulacro… → `docs/RESPALDOS.md:63-64, 64-65`; `docs/datic/DOCUMENTO_DATIC.md:716`
- Huecos conocidos: el depósito plantillas no tiene respaldo (§5.1); la frase RESPALDO_CLAVE_CIFRADO debe… → `.github/workflows/copia-externa.yml:9-10, 4, 59`
- Restaurar desde la copia externa: descargar el artefacto, abrirlo con `scripts/cifrar-copia.mjs` y seguir. → `docs/RESPALDOS.md`, «Copia externa cifrada»

**7. Rotación de llaves después de la migración**

- 2 · Claves de firma de tokens (JWKS) → `backend/.env.example:36-40`
- 7 · Contraseña del rol ce_app (si se usa el backend) y de postgres → `supabase/37_rol_aplicacion.sql:24-27`

**8. Qué se necesita de DATIC**

- Coherente con; aquí, solo lo de instalación. → `docs/datic/DOCUMENTO_DATIC.md:708-724`
- 8 · Política de contraseñas y MFA (hoy 10 caracteres con letras y números) → `frontend/src/dominio/seguridad.ts:8`
- 9 · Directorio activo / inicio de sesión único: no está integrado; la app usa cuentas propias de Supabase… → `supabase/functions/gestion-cuentas/index.ts:21`
- 11 · Salida a internet del servidor (o proxy) si se mantienen GitHub Actions, ghcr.io o librerías de deno.land → `docs/backend/INSTALACION_SERVIDOR.md:52, 219-229`

**9. Por verificar**

- 6. Recursos del servidor para 240 usuarios a la vez con 100 veces el volumen de hoy… → `docs/backend/PRUEBA_CARGA_B44.md` §8.2c, §8.2d y §12.1
- 9. Comprobado en el código (no es «por verificar», es un bloqueo): la 3.0 institucional solo arranca con… → `frontend/src/config/entorno.ts:43-44`; `scripts/mantener-activo.mjs:12`; `scripts/copia-externa.mjs:98`; `backend/src/control_entes/core/config.py:43`

## Calidad y pruebas


**1. Resumen**

- Lo más fuerte para DATIC: las reglas de permisos se prueban en PostgreSQL real, rol por rol, en cada cambio,… → `docs/backend/VALIDACION_SCRIPT_44.md:47-56`

**2. Cómo se contó**

- Límites del conteo: un caso con it.each o @pytest.mark.parametrize se ejecuta varias veces y aquí cuenta una… → `docs/backend/PLAN_CONSTRUCCION.md:269`

**3.1 Raíz (`tests/`): app 2.6.2, base de datos y funciones del servidor**

- Cómo corren: npm test construye la 2.6.2 y ejecuta (on, script test), que corre cada archivo dos veces, con… → `tests/ejecutar-pruebas.cjs:7-27`
- PostgreSQL real sin Supabase: las pruebas de base usan PGlite (PostgreSQL compilado para Node), indicado con… → `tests/rls.test.mjs:1-6, 19-21, 7-10, 28-40`; `.github/workflows/pruebas.yml:17-21`
- Los 25 archivos de la batería : → `tests/ejecutar-pruebas.cjs:8-14`
- Reglas de negocio 2.6.2 → `tests/reglas.test.cjs:1-3`
- Cifras reales de la última corrida registrada (script 44): «173 verificaciones»,… → `docs/backend/VALIDACION_SCRIPT_44.md:47-56`

**3.2 Frontend 3.0 (`frontend/`): Vitest**

- Configuración: Vitest incluye src//*.test.{ts,tsx} y, entorno node. → `frontend/vite.config.ts:66-70`
- Contra la base: las pruebas de Vitest no usan PostgreSQL (búsqueda de pglite en frontend/pruebas y… → `frontend/pruebas/permisos-planes-39-40.test.ts:1-4`

**3.3 Backend (`backend/`): pytest**

- Las de integración necesitan una base: sin CE_PG_ADMIN_URL se omiten; con CE_EXIGIR_BD=1 (lo pone GitHub) la… → `backend/tests/integracion/conftest.py:32-38`; `backend/README.md:22-23`
- pytest corre con --strict-markers --strict-config. → `backend/pyproject.toml:32-34`
- Candados del SQL: una prueba lee el árbol sintáctico de todo src/control_entes y falla si alguien arma SQL… → `backend/tests/unit/test_candados_sql.py:1-13`

**3.4 Recorrido de pantallas (E2E)**

- (Playwright): para cada rol abre todas las vistas permitidas de la 2.6.2 y pulsa cada botón, registrando… → `tests/e2e/recorrido.py:1-11`

**4. Cobertura: no medida**

- Estado: no hay medición de cobertura en ninguna capa. Búsqueda de coverage, --cov, pytest-cov y c8 en, on,… → `docs/datic/AUDITORIA_COMPLETA_7DIC.md:136`

**5.1 Flujos**

- Pruebas (trabajo pruebas) → `.github/workflows/pruebas.yml:3-29`
- Frontend 3.0 (trabajos frontend (UTC) y frontend (America/Bogota)) → `.github/workflows/frontend.yml:5-31`
- Backend (cambios, calidad ×2, contenedor, publicar, backend-puerta) → `.github/workflows/backend.yml:10-93, 95-134, 137-169, 170-211`
- Publicar en GitHub Pages → `.github/workflows/publicar.yml:6-7`
- Mantener activo → `.github/workflows/mantener-activo.yml:18-22`
- Copia externa cifrada → `.github/workflows/copia-externa.yml:15-18`
- Secretos (gitleaks) → `.github/workflows/secretos.yml:18, 23-24`
- Vulnerabilidades (npm audit, pip-audit, Trivy) → `.github/workflows/vulnerabilidades.yml:23-25, 57, 79, 87`
- Permisos mínimos: declara permissions: contents: read y solo el trabajo publicar escribe paquetes.… → `.github/workflows/backend.yml:15-17, 141-143`
- Acciones fijadas por huella: sí en (por ejemplo actions/checkout@11d5960…, :28); no en, y, que usan… → `pruebas.yml:10-11`; `frontend.yml:18-19`; `publicar.yml:40-41`; `copia-externa.yml:26-27`

**6. Herramientas de calidad**

- ESLint (2.6.2) → `.eslintrc.json:1-20`
- ESLint (3.0) · frontend/ → `frontend/eslint.config.js:9-23, 40-42, 75-103`
- TypeScript estricto → `frontend/tsconfig.app.json:14-19`
- ruff (lint y formato) → `backend/pyproject.toml:43-44`
- mypy estricto · backend/ → `backend/pyproject.toml:65-66`
- import-linter · backend/ → `backend/pyproject.toml:76-106`
- Detección de código muerto → `docs/datic/AUDITORIA_COMPLETA_7DIC.md:147`
- Accesibilidad automática → `docs/datic/AUDITORIA_COMPLETA_7DIC.md:125`

**7. Cómo ejecutar cada batería**

- Requisitos: Node 22 (el de GitHub); para el backend, uv y Python 3.12. Ninguna prueba usa Supabase ni datos… → `.github/workflows/pruebas.yml:13`; `backend/pyproject.toml:5`

**7.1 Raíz (2.6.2 y base de datos)**

- Comandos de las pruebas y de PGlite → `.github/workflows/pruebas.yml:17-21`

**7.3 Backend**

- Mismos pasos del backend en GitHub Actions → `backend/README.md:10-23`; `.github/workflows/backend.yml:80-93`

**7.4 Recorrido de pantallas (2.6.2, a mano)**

- (requiere playwright instalado aparte.) → `tests/e2e/recorrido.py:5-9`

## Limitaciones y pendientes


**2. Prioridad crítica**

- L-01 · Registro público de Supabase Auth abierto en producción (hasta el 7-dic-2026) y, hasta esa fecha, alta… → `supabase/01_schema.sql:56-69`; `supabase/45_cuentas_nuevas_inactivas.sql:113-126`
- L-02 · Hasta el 7-dic-2026, cualquier cuenta activa leía y listaba todos los PDF del depósito soportes… → `supabase/01_schema.sql:393-394`; `supabase/46_soportes_por_dependencia.sql:1-31`
- L-03 · Producción en el plan gratuito de Supabase: sin acuerdo de servicio, sin copias del proveedor y con… → `.github/workflows/mantener-activo.yml:20-21`
- L-04 · Ley 1581 incompleta para operar: el aviso de privacidad está construido en la 3.0, sin revisión de… → `docs/LEY_1581_README.md:171-177`
- L-05 · Recuperación en otro servidor ensayada solo dentro de GitHub Actions, con datos ficticios (13 de 13 comprobaciones en cada caso, 12-13 s de máquina); falta un servidor real, el RTO y el simulacro con personas… → `docs/backend/ENSAYO_RECUPERACION.md:48-91, 105-110`; `.github/workflows/ensayo-recuperacion.yml:1-8`; `tests/recuperacion/ensayo.mjs`; `docs/RESPALDOS.md:63-66`
- L-06 · El depósito plantillas (hojas membretadas de cada dependencia) no tiene respaldo: no está en la copia… → `scripts/copia-externa.mjs:20`; `frontend/src/dominio/respaldo-archivos.ts:7`

**3. Prioridad alta**

- L-07 · 11 funciones security definer ejecutables por anon (sin sesión). La mayoría no es explotable… → `supabase/45_cuentas_nuevas_inactivas.sql:128-138`; `supabase/06_directorio_validaciones.sql:24-29`
- L-13 · Backend construido y conectado solo en parte (grupos «lectura» y «requerimientos» encendidos): 11 módulos en… → `docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §3 y §9; `frontend/src/datos/api/combinar.ts:1-9`; `docs/backend/PLAN_CONSTRUCCION.md:280-286, 292-296, 310-323`
- L-14 · Prueba de carga B-44: el histórico completo es el punto débil cuando crecen los datos… → `docs/backend/PRUEBA_CARGA_B44.md` §8.1 a §8.2d y §12.1 (ejecuciones 50512120647, 50512863968, 50583292322, 50584709637, 50584018190, 50585462697, 50586149947 y 50604892173); `docs/backend/PLAN_CONSTRUCCION.md:23`
- L-16 · Código de la 2.6.2 todavía publicado, aunque retirada. La 2.6.2 se retiró el 20-nov-2026: la dirección… → `src/index.html:5-23`
- L-54 · La 3.0 solo acepta direcciones https://<20 letras o números>.supabase.co : con cualquier otra… → `frontend/src/config/entorno.ts:43-44`; `scripts/mantener-activo.mjs:12`; `scripts/copia-externa.mjs:98`; `backend/src/control_entes/core/config.py:43, 110-112`; `.github/workflows/publicar.yml:73-76`; `scripts/build.mjs:54-56`
- L-64 · Cuota de transferencia del plan gratuito superada, compartida por prueba y producción… → panel de Supabase, *Usage* (20-dic-2026: 5,288 de 5 GB; producción 0,07 GB); estado `disabled_manually` de `e2e-app-real.yml` y `backend-carga.yml` en GitHub; https://supabase.com/docs/guides/platform/billing-faq («Fair Use Policy»)

**4. Prioridad media**

- L-41 · Documentación atrasada: y (reemplazados para DATIC por los de esta carpeta), manuales del 23-nov;… → `PantallaPlanes.tsx:6-7`
- L-48 · Enmascarado de datos personales solo en el navegador (P13; B-38 en el servidor). B-38 está en curso… → `docs/backend/PREGUNTAS_ABIERTAS.md:16`; `PREGUNTAS_ABIERTAS.md:35`
- L-53 · «Invitar» activaba sin aviso una cuenta que ya existía por auto-registro (estado).… → `supabase/functions/gestion-cuentas/index.ts:95-121, 12-14, 126-167`; `gestion-cuentas/reglas.js:33`
- L-55 · Valores de Supabase Auth sin documentar con su valor real: duración del token, mínimo de contraseña… → `frontend/src/dominio/seguridad.ts:8`
- L-56 · Instalador «como producción» sin ensayar en Supabase (opción `--como-produccion`, sin el 24; el 37 ya está en producción y va incluido).… → `scripts/generar-instalador.mjs:9-16, 35-38`; `tests/instalar-como-produccion.test.mjs`
- L-60 · La copia diaria de producción trae `descargas` (resuelto; comprobado en la copia del 17-dic-2026, 11 p. m.).… → `supabase/functions/respaldo/index.ts:44-45`; `supabase/56_copia_incluye_descargas.sql`
- L-63 · Render no se actualizaba solo (corregido, por confirmar)… → `/salud` (campo `commit`) en las ejecuciones 50583292322 (`fd2701b`) y 50604892173 (`f4bbd33`); comprobaciones de GitHub de `fd2701b`, `f4bbd33` y `fd05979`; *Events* del panel, por confirmar
- L-57 · Ningún aviso de cuentas pendientes de activar: tras el 45, una cuenta nueva queda inactiva (con el… → `frontend/src/features/cuentas/PantallaCuentas.tsx:643-678`; `frontend/src/dominio/cuentas.ts:95-98`

## Gobierno y operación


**1. Inventario de activos de información y clasificación (I-3, D-2)**

- Copias diarias → `supabase/functions/respaldo/index.ts:46`
- Copia externa cifrada → `.github/workflows/copia-externa.yml:59`
- Carpeta datos_privados/ y portátil de la responsable → `.gitignore:7`

**2. Matriz de riesgos (I-3, D-1)**

- R-1 · Archivos · una cuenta activa lee PDF de otras dependencias (S-1; hoy, solo con una ruta ajena en p_path) → `supabase/46_soportes_por_dependencia.sql:11-22`
- R-2 · Base · pérdida o pausa del proyecto en el plan gratuito → `.github/workflows/mantener-activo.yml:20-21`
- R-4 · Cuentas · alguien se registra por la API con un correo institucional → `supabase/45_cuentas_nuevas_inactivas.sql:113-126`
- R-6 · Contraseñas · contraseñas débiles o filtradas → `supabase/27_admin_exige_codigo.sql:28-42`

**3.1 Lo que hay de verdad**

- Copia diaria · 11:00 p. m. de Colombia; formato 3; se conservan 14 en el depósito respaldos del mismo proyecto → `supabase/functions/respaldo/index.ts:46`; `docs/RESPALDOS.md:60-70`
- Copia externa · Semanal (lunes 7:00 a. m.): la copia de datos más reciente y los archivos de soportes y… → `.github/workflows/copia-externa.yml:17`
- Si el proyecto sigue vivo (error humano, borrado): hasta 1 día. → `docs/RESPALDOS.md:63-64`
- Si se pierde el proyecto de Supabase: la copia diaria se pierde con él y queda solo la copia externa semanal:… → `docs/RESPALDOS.md:65-66`; `copia-externa.yml:17`
- Las cuentas (auth.users, MFA) no están en ninguna copia : habría que recrearlas, y sus identificadores nuevos… → `docs/RESPALDOS.md:20-21`; `scripts/restaurar-respaldo.mjs:11`

**4. Gestión de incidentes de seguridad (I-5, D-6) [Propuesta]**

- 3. Contener · Según el caso: desactivar la cuenta comprometida; quitar el factor MFA y… → `supabase/functions/gestion-cuentas/index.ts:297-307`

**5. Gestión de cambios (I-5, D-7)**

- 4. Los cambios de base de datos son scripts numerados, que se pueden repetir, con guardas que se detienen si… → `supabase/45_cuentas_nuevas_inactivas.sql:51-58, 171-203`

**6.1 Registro público cerrado: decisión y controles**

- Desde entonces las cuentas se crean solo por invitación, desde Gestión de cuentas (§6.2). S-2 queda cerrado… → `supabase/45_cuentas_nuevas_inactivas.sql:40-45`
- 1. Script 45 (ejecutado el 7-dic-2026 en prueba y producción, 8/8 verificaciones): toda cuenta nueva nace… → `supabase/45_cuentas_nuevas_inactivas.sql:113-126`; `supabase/05_actividad_informes.sql:35-36`; `supabase/27_admin_exige_codigo.sql:41`
- 2. Solo el Super administrador activo, con código de dos pasos, gestiona cuentas (política… → `supabase/functions/gestion-cuentas/index.ts:60-68`; `supabase/01_schema.sql:350-351`
- Corrección de L-53: al activar o preparar una cuenta que no nació por invitación… → `gestion-cuentas/index.ts:95-121`; `gestion-cuentas/reglas.js:33`

**6.2 Procedimiento [Propuesta]**

- Alta de secretario o director → `frontend/src/features/cuentas/PantallaCuentas.tsx:431-460, 579, 598, 616`
- Alta de enlace, Control Interno, Alcalde → `PantallaCuentas.tsx:661`
- Cuenta inactiva que nadie pidió (creada antes del cierre del registro el 7-dic-2026, o desde el panel) → `PantallaCuentas.tsx:328-392`
- Cambio de titular (rotación) → `gestion-cuentas/index.ts:224-248`
- Baja (retiro, traslado) → `gestion-cuentas/index.ts:297-307`
- Pérdida del celular (MFA) → `docs/DESPLIEGUE.md:113-114`
- Cada acción de cuentas queda en cuentas_eventos, tabla auditada. → `gestion-cuentas/index.ts:76-77`; `supabase/10_cuentas.sql:21`

**7. Operación diaria (I-6)**

- Cada día · Que exista la copia de la noche anterior y no haya errores nuevos → `frontend/src/features/configuracion/PantallaConfiguracion.tsx:490`
- Cada día · Que la consulta para mantener activo el proyecto haya corrido → `.github/workflows/mantener-activo.yml:20-21`
- Cada lunes · Que la «Copia externa cifrada» haya terminado en verde (GitHub envía correo si falla) → `.github/workflows/copia-externa.yml:17`; `scripts/copia-externa.mjs:33`
- Cada semana · Integridad de la auditoría → `frontend/src/features/auditoria/PantallaAuditoria.tsx:26-29, 93`

**8. Registros (logs) (D-16)**

- audit_log · Cada cambio en las tablas auditadas, encadenado con SHA-256 → `supabase/01_schema.sql:153, 212-226`
- accesos · Ingresos a la app → `supabase/05_actividad_informes.sql:6`
- eventos_sistema → `supabase/17_respaldos_y_monitoreo.sql:5-6, 27`
- cuentas_eventos → `supabase/10_cuentas.sql:7`

**11. Uso de inteligencia artificial y datos de producción (I-2, D-5)**

- La app se desarrolló con IA, pero al funcionar no usa IA. Cómo se controló el desarrollo: cada cambio lo hace… → `backend/src/control_entes/core/auth_config.py:41`; `supabase/49_politicas_rls_rapidas.sql:41`

**13. Repositorio público (D-17)**

- Controles: sin secretos ni datos reales en el repositorio («Seguridad: prohibido sin excepción»); la… → `.gitignore:7`

## Preguntas frecuentes de TI


**1. ¿Qué hace y quién la usa?**

- Registra los requerimientos de los entes de control, los asigna a una dependencia, controla el plazo con un… → `supabase/01_schema.sql:49-50`

**2. ¿Con qué tecnologías está construida?**

- Una interfaz web instalable (PWA): la 3.0 (React 18.3.1, TypeScript 5.8.3, Vite 6.4.5, supabase-js 2.118.0),… → `src/index.html:5-23`

**3. ¿Funciona en celular y sin internet? ¿Qué navegadores?**

- Se instala como app y el diseño se adapta al celular (barra inferior con hasta 4 accesos por rol). El… → `frontend/src/dominio/menu.ts:166-179`; `frontend/vite.config.ts:30-32, 51-55`; `docs/migracion/README.md:752`

**4. ¿Se integra con ORFEO u otros sistemas?**

- No hay integración por API con ORFEO. La app solo guarda el número del radicado de salida (10 a 20 dígitos,… → `supabase/39_alinear_permisos_planes.sql:200-205`; `frontend/src/dominio/notificaciones.ts:133-136`; `frontend/src/dominio/requerimientos.ts:238`

**6. ¿Cómo ingresan los usuarios? ¿Hay doble factor (MFA)?**

- Supabase Auth con correo y contraseña. Código TOTP de app autenticadora. El MFA lo exige la… → `frontend/src/datos/supabase/index.ts:167, 239, 192`; `supabase/27_admin_exige_codigo.sql:28-42`; `frontend/src/dominio/seguridad.ts:14-18`; `supabase/functions/gestion-cuentas/index.ts:27-34, 60-68`; `supabase/45_cuentas_nuevas_inactivas.sql:113-126`

**8. ¿Cómo se guardan las contraseñas y las sesiones?**

- La app no guarda contraseñas (profiles no tiene columna de clave); Supabase Auth guarda la huella bcrypt… → `supabase/01_schema.sql:45-53`; `frontend/src/dominio/seguridad.ts:6-8`

**9. ¿Cómo se controla qué ve y qué cambia cada usuario?**

- En la base: RLS activo en todas las tablas (27 en el repositorio, 26 en producción), políticas solo para… → `frontend/src/dominio/roles.ts:2-3`

**11. ¿Está protegida contra inyección SQL, XSS y CSRF?**

- Inyección SQL: las apps no arman SQL, usan la API de Supabase con parámetros; el backend usa consultas… → `backend/tests/unit/test_candados_sql.py:1-13`

**12. ¿Hay claves o secretos en el código?**

- Solo la clave publicable de Supabase (sb_publishable_…), pública por diseño y protegida por RLS. La… → `frontend/src/config/entorno.ts:37-40`; `backend/src/control_entes/core/config.py:165-182`

**13. ¿Tiene dependencias vulnerables? ¿Se ha hecho prueba de penetración?**

- npm audit --omit=dev (lo que llega al navegador): 0 vulnerabilidades en las dos apps. Fuera de npm, 3.11.174… → `frontend/src/features/planes/leer-plan.ts:84-87`

**14. ¿Hay auditoría? ¿Se puede alterar?**

- Sí. audit_log guarda tabla, acción, usuario (lo pone el servidor), hora, fila completa y cambios «de → a»,… → `supabase/01_schema.sql:153-176, 212-226, 248-268`

**17. ¿Hay copias de seguridad? ¿Cuánto se puede perder y en cuánto se recupera?**

- Copia diaria de todas las tablas (11:00 p. m. de Colombia, se conservan 14) en un depósito privado del mismo… → `docs/RESPALDOS.md:63-65`

**19. ¿Qué disponibilidad tiene y quién da soporte?**

- No hay acuerdo de nivel de servicio. Hoy depende de GitHub Pages y del plan gratuito de Supabase, que no da… → `.github/workflows/mantener-activo.yml:20-21`

**20. ¿Soporta 240 usuarios a la vez?**

- Es la meta: hoy la usan unas 80 personas y, por decisión de la responsable, debe aguantar 240 a la vez… → `docs/backend/PLAN_CONSTRUCCION.md:23`; `docs/HOJA_DE_RUTA_README.md:148`

**28. ¿Cómo se probó? ¿Hay cobertura?**

- Tres baterías en GitHub Actions: raíz (reglas, permisos en PostgreSQL real con PGlite rol por rol, auditoría,… → `VALIDACION_PR_162.md:143-144`; `VALIDACION_PR_161.md:17-19, 102-105`

**29. ¿Quién la desarrolló y con qué herramientas? ¿Se usó inteligencia artificial?**

- La desarrolló Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus… → `backend/src/control_entes/core/auth_config.py:41`

