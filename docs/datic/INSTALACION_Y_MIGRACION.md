# Instalación y migración · Control de Entes

Documento del expediente técnico para DATIC (cita del 11-dic-2026). Explica **cómo instalar la aplicación desde cero**,
qué variables y secretos necesita (solo nombres), las **opciones de alojamiento**, cómo **trasladar los datos del piloto**
sin perder nada, cómo funcionan los **respaldos** y qué **llaves rotar** después del traslado.

- Autor: agente redactor (Claude), 7-dic-2026, a pedido de la responsable del proyecto.
- Código leído en `origin/main` **a772665** (7-dic-2026). Cada afirmación lleva `archivo:línea` de ese commit; las
  rutas son relativas a la raíz del repositorio `seguimiento-control-entes-cali/control-entes`.
- **Nada de este documento se ejecutó en esta tarea** (ni Supabase, ni Docker, ni instalaciones). Lo que ya se probó en
  otra fecha se dice con su fuente; lo que nunca se probó dice **«no probado»**; lo que depende del servidor de la
  Alcaldía o de Supabase y no está en el repositorio dice **«por verificar»**. Las recomendaciones que no existen en el
  repositorio se marcan **[Recomendación]**.
- No contiene valores de claves, contraseñas ni correos reales: solo **nombres** de variables.
- **Actualizado el 7-dic-2026** tras la auditoría del expediente (`AUDITORIA_EXPEDIENTE_DATIC.md`): §2.2 (bloqueo de B1,
  C-2), §3.2 (`psql`, instalar sin 24/37), §3.4 (registro público apagado y valores por anotar), §3.9 nueva (primer Super
  administrador, C-1), §8 y §9. Esas partes se leyeron en `main` **e16397e** (incluye el script 45).
- Documentos hermanos: `ARQUITECTURA.md` (piezas y versiones), `MODELO_DE_DATOS.md`, `SEGURIDAD.md`,
  `FUNCIONALIDADES.md` (qué hace cada función y tarea programada) y `CALIDAD_Y_PRUEBAS.md`. La guía del backend está en
  `docs/backend/INSTALACION_SERVIDOR.md`.

---

## 1. Qué se instala (resumen)

| Pieza                     | Qué es                                                                                                  | Dónde vive hoy                             | Fuente                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interfaz 3.0              | React + TypeScript; archivos estáticos (PWA)                                                            | GitHub Pages, ruta `/v3/`                  | `.github/workflows/publicar.yml:63-80`                                                                                                                                       |
| Interfaz 2.6.2 (retirada) | JavaScript en un solo `index.html`; desde el 20-nov-2026 solo redirige a `/v3/` (`src/index.html:5-23`) | GitHub Pages, raíz del sitio (redirección) | `.github/workflows/publicar.yml:48-49`; `docs/DESPLIEGUE.md:68-70`                                                                                                           |
| Base de datos             | PostgreSQL con RLS, funciones, disparadores y auditoría encadenada                                      | Supabase (plan gratuito)                   | `supabase/00_instalar_todo.sql:1-10`; `docs/DESPLIEGUE.md:178-185`                                                                                                           |
| Autenticación             | Supabase Auth: contraseña, MFA con app autenticadora (TOTP), invitaciones y recuperación por correo     | Supabase                                   | `frontend/src/datos/supabase/index.ts:150-273`; `docs/DESPLIEGUE.md:108-114`                                                                                                 |
| Archivos                  | Supabase Storage: depósitos privados `soportes`, `respaldos`, `archivo` y `plantillas`                  | Supabase                                   | `supabase/01_schema.sql:389-390`; `supabase/17_respaldos_y_monitoreo.sql:18-19`; `supabase/20_norma_cgsc_y_memoria.sql:154-155`; `supabase/30_proyectar_respuesta.sql:19-20` |
| Funciones del servidor    | 4 Edge Functions (Deno): `respaldo`, `gestion-cuentas`, `resumen-semanal`, `avisos-planes`              | Supabase                                   | `supabase/functions/*/index.ts:1-17`                                                                                                                                         |
| Tareas programadas        | `pg_cron` + `pg_net` (copia diaria) y GitHub Actions (mantener activo, copia externa)                   | Supabase y GitHub                          | `supabase/21_programar_tareas_boveda.sql:17-18`; `.github/workflows/mantener-activo.yml:18-21`; `.github/workflows/copia-externa.yml:15-17`                                  |
| Backend (en construcción) | FastAPI en contenedor; 11 módulos construidos y probados con datos ficticios, con todo lo de Supabase apagado por defecto; **no da servicio a los usuarios**                   | Imagen en `ghcr.io`; sin servidor asignado | `docs/backend/INSTALACION_SERVIDOR.md:3-6`, `:11-43`, `:47-56`; `backend/Dockerfile:1-40`                                                                                             |

La 3.0 y la 2.6.2 **no dependen del backend** (`docs/backend/INSTALACION_SERVIDOR.md:42-43`). Hoy la aplicación habla
directamente con Supabase desde el navegador (detalle en `ARQUITECTURA.md`).

---

## 2. Opciones de alojamiento y requisitos

Las tres opciones ya están descritas en `docs/ENTREGA_DATIC.md:134-180`; aquí se agregan los requisitos.

> **Hoy solo la opción A funciona sin desarrollo.** B1 requiere el cambio de código de §2.2 (direcciones propias en la 3.0,
> los scripts y el backend) y un ensayo completo en un servidor de prueba; B2 requiere terminar el backend (módulos de
> negocio y autenticación propia). Lo que falta para cada una está en `LIMITACIONES_Y_PENDIENTES.md` (L-13, L-35, L-36,
> L-54).

| Opción                                                      | Requisitos del servidor                                                                                                                                                                                                                                                                                                                                                                                                                 | Estado                                                                                                                                                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A · Supabase en la nube** (como hoy)                      | Ninguno propio. Recomendable pasar del plan gratuito a uno de pago (copias del proveedor, sin pausa por inactividad); costo: **por verificar**.                                                                                                                                                                                                                                                                                         | **En uso** desde octubre de 2026 (`docs/ENTREGA_DATIC.md:138-146`)                                                                                                              |
| **B1 · Supabase autoalojado** en un servidor de la Alcaldía | Servidor con Docker; certificado TLS y dominio; PostgreSQL de la misma versión mayor que producción (17; `ARQUITECTURA.md` §2.3); los componentes de Supabase que usa la app (§2.1); correo SMTP; salida a internet solo si se usan GitHub Actions o `ghcr.io`. CPU, memoria y disco: **por verificar** (no hay prueba de carga; hoy los datos son pequeños: una copia completa pesa unos 352 a 414 KB, `docs/RESPALDOS.md:27`, `:85`). | **No probado** y **no ejecutable sin desarrollo:** la 3.0 rechaza direcciones que no sean `*.supabase.co` (§2.2, L-54). Nunca se instaló Supabase autoalojado en este proyecto. |
| **B2 · PostgreSQL propio + backend propio**                 | Servidor Linux x86_64 con Docker (o Python 3.12 + `uv` 0.13.12), proxy HTTPS, PostgreSQL; para 240 usuarios a la vez (meta; el triple de las unas 80 personas de hoy): la prueba de carga B-44 (8-dic-2026) cumplió con 2 procesos del backend y 20 conexiones por proceso con los datos de hoy (4 de 5 corridas) y con ×10 el volumen; con ×100 aún no (`docs/backend/PRUEBA_CARGA_B44.md` §8).                                                                                                                                                                                                                                                      | **No disponible todavía**: el backend tiene sus módulos de negocio construidos y probados con datos ficticios, pero ya se probó contra la base de prueba (B-43) y con carga (B-44, §8 de `docs/backend/PRUEBA_CARGA_B44.md`) y corre en preproducción en un servidor propio provisional (Render, Virginia; `ARQUITECTURA.md` §1), pero la 3.0 no está conectada y el alojamiento definitivo no está decidido (`docs/backend/INSTALACION_SERVIDOR.md:47-56`, `:279-290`)                            |

### 2.1 Componentes de Supabase que la aplicación usa de verdad

Verificado en el código (búsqueda del 7-dic-2026). Es la lista mínima que debe ofrecer cualquier instalación (opción A o
B1).

| Componente                        | Para qué lo usa                                                                                           | Fuente                                                                                                                               |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL + `pgcrypto`           | Tablas, RLS, funciones, huellas SHA-256 de la auditoría                                                   | `supabase/01_schema.sql:11`                                                                                                          |
| Esquema `auth` (GoTrue)           | Ingreso con contraseña, MFA TOTP, nivel de sesión `aal2`, invitaciones, recuperación, clave temporal      | `frontend/src/datos/supabase/index.ts:150-273`; `supabase/27_admin_exige_codigo.sql:32-35`; `supabase/01_schema.sql:45-46`, `:71-74` |
| API de datos (PostgREST)          | Lectura y escritura de tablas y llamadas `rpc` (por ejemplo `cerrar_requerimiento`, `pm_reportar_avance`) | `frontend/src/datos/supabase/index.ts:510-1060`                                                                                      |
| Storage                           | Los 4 depósitos privados, con URL firmadas de 5 minutos para ver soportes                                 | `frontend/src/datos/supabase/index.ts:353`, `:663`, `:731`, `:1064`                                                                  |
| Edge Functions (Deno)             | Las 4 funciones; usan `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno                            | `supabase/functions/respaldo/index.ts:64-66`; `supabase/functions/gestion-cuentas/index.ts:49-51`                                    |
| `pg_cron` y `pg_net`              | Programar la copia diaria y llamar a la función por HTTP                                                  | `supabase/21_programar_tareas_boveda.sql:17-18`, `:30-33`                                                                            |
| Vault (`vault.decrypted_secrets`) | Guardar la dirección del proyecto y la clave de las tareas, para que no estén escritas en el SQL          | `supabase/21_programar_tareas_boveda.sql:25-47`                                                                                      |
| Realtime                          | **No se usa** (no hay `channel(` ni `realtime` en `frontend/src` ni en `src/js`; búsqueda del 7-dic-2026) | —                                                                                                                                    |

Las funciones de correo usan además la librería `denomailer` 1.6.0 descargada de `deno.land` en el arranque
(`supabase/functions/resumen-semanal/index.ts:21`): un servidor sin salida a internet necesitaría tenerla en caché o
empaquetada (**por verificar**).

### 2.2 Lo que cambia en la opción B1 (Supabase autoalojado)

- **La 3.0 se reconstruye**: su dirección y su clave se fijan al construir (`VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`), no en un archivo editable (`.github/workflows/publicar.yml:66-77`;
  `frontend/src/features/configuracion/PantallaConfiguracion.tsx:4-6`). La 2.6.2, en cambio, solo necesita editar
  `config.js` (`docs/DESPLIEGUE.md:72-78`; `scripts/build.mjs:82-104`).
- Las tareas de GitHub leen la dirección de producción de `configuracion.json` (`scripts/copia-externa.mjs:88-92`;
  `scripts/mantener-activo.mjs:5`): hay que cambiarla allí. `mantener-activo.yml` existe solo por el plan gratuito y se
  puede desactivar (`docs/DESPLIEGUE.md:185`).
- `publicar.yml` exige que la clave sea `sb_publishable_…` (`.github/workflows/publicar.yml:73-76`). Si la instalación
  autoalojada entrega otro formato de clave pública: **por verificar** y ajustar esa comprobación con un cambio revisado.
- El backend hoy solo acepta direcciones de Supabase en la nube (hallazgo AD-14, citado en
  `docs/datic/DOCUMENTO_DATIC.md:712`; la regla está en `backend/src/control_entes/core/config.py:43` y `:110-112`): habría
  que adaptarlo.
- **Bloqueo para B1 (hallazgo C-2 de la auditoría del expediente): la 3.0 no arranca con una dirección propia.** La
  variante institucional exige que `VITE_SUPABASE_URL` tenga la forma exacta `https://<20 letras o números>.supabase.co` y,
  si no, lanza `ErrorEntorno` («VITE_SUPABASE_URL debe ser https://<proyecto>.supabase.co») antes de mostrar la pantalla
  de ingreso (`frontend/src/config/entorno.ts:43-44`). Un Supabase autoalojado en un dominio de la Alcaldía (por ejemplo
  `https://api.<algo>.cali.gov.co`) **no pasa esa comprobación**. La misma regla está en `scripts/mantener-activo.mjs:12`
  y `scripts/copia-externa.mjs:98` (la copia externa fallaría). La 2.6.2, ya retirada, sí aceptaba cualquier `https`
  (`scripts/build.mjs:54-56`). **Cambio de código necesario (no hecho):** aceptar una lista de dominios permitidos fijada al
  construir, sin dejar de exigir `https` ni de rechazar claves secretas, con prueba en `frontend/src/config/entorno.test.ts`;
  lo mismo en los dos scripts y en el backend. Esfuerzo estimado: 1-2 días-persona con validación
  (`LIMITACIONES_Y_PENDIENTES.md` L-54). Solo hace falta si DATIC elige B1.

---

## 3. Instalación desde cero (paso a paso)

Orden pensado para una base **vacía**. Cada paso indica su fuente. **No probado completo de punta a punta en un
servidor propio**; sí se instaló el `00` en el proyecto de prueba de Supabase en noviembre de 2026 (fuente en el paso
3.2).

### 3.1 Antes de empezar

1. Proyecto de Supabase vacío (nube o autoalojado) con PostgreSQL 17 (**[Recomendación]**: la misma versión mayor que
   producción).
2. Usar el panel en inglés: la traducción automática del navegador rompe el panel de Supabase (aprendizaje anotado por
   el proyecto el 7-nov-2026; **por verificar** si sigue pasando).
3. Repositorio clonado y Node 22 (lo que usan las tareas de GitHub: `.github/workflows/publicar.yml:43`); el mínimo
   declarado es Node 18 para la 2.6.2 y Node 20 para la 3.0 (`package.json:7-9`; `frontend/package.json:7-9`).

### 3.2 Base de datos

1. **Generar o revisar el instalador.** `node scripts/generar-instalador.mjs` une en orden los scripts numerados en
   `supabase/00_instalar_todo.sql`, en **una sola transacción** (si algo falla, no queda nada a medias); con `--revisar`
   solo comprueba que esté al día (`scripts/generar-instalador.mjs:1-15`). No se edita a mano.
2. **Qué contiene hoy** (`main` e0007f8, 9-dic-2026): de los **47 scripts** numerados del 01 al 51, todos salvo los excluidos (`supabase/00_instalar_todo.sql:4-5`). **No
   contiene:** 11 (datos reales; no está en el repositorio), 15 (ya no hace nada), 21, 25 y 38 (programan tareas)
   (`scripts/generar-instalador.mjs:24`). Los números 35, 42 y 50 **no existen** en `main` (42 reservado para el cifrado del celular; 50 en el PR #158, sin unir).
3. **Ejecutarlo una vez** en el SQL Editor o con `psql`, deteniéndose en el primer error:
   `psql "<cadena de conexión del rol postgres>" -v ON_ERROR_STOP=1 -f supabase/00_instalar_todo.sql` (la cadena está en
   Supabase → Connect; la forma general la muestra `docs/RESPALDOS.md:200-203`; la contraseña nunca se escribe en un
   archivo del repositorio). Versión de `psql` o de la CLI de Supabase usada hasta hoy: **no registrada** (las
   instalaciones se hicieron en el SQL Editor del panel). Al final debe dar `tablas_faltantes = 0` y
   `funciones_ok = true` (`scripts/generar-instalador.mjs:46`, `:51-59`). Supabase puede avisar «Potential issues» por RLS; se
   elige «Run without RLS» (aprendizaje del 7-nov-2026; **por verificar** en la versión actual del panel).
4. **Ojo: el `00` instala más que producción.** Trae el **24** (tabla `pm_avisos` y columnas `avisos_*`) y el **37**
   (rol `ce_app` sin contraseña), que en producción **no** están (evidencia del 7-dic-2026,
   `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, rama `docs/expediente-datic`). Para una copia fiel de
   producción no estorban (el aviso queda apagado: `supabase/24_avisos_planes.sql:13`; `ce_app` no puede iniciar sesión
   sin contraseña: `supabase/37_rol_aplicacion.sql:24-27`), pero **[Recomendación]** decidir antes si se quieren.
   **Instalar sin el 24 y el 37 (hallazgo I-8):** el generador no tiene una opción para eso (`scripts/generar-instalador.mjs:24`
   solo excluye 11, 15, 21, 25 y 38). La forma posible hoy es ejecutar los scripts **uno por uno**, en el orden de
   `supabase/00_instalar_todo.sql:4`, saltando el 24 y el 37, con la verificación final de cada uno. Así está producción
   (sin 24 ni 37; evidencia del 7-dic-2026), pero ojo: los encabezados del 39 y del 40 dicen «Requiere: scripts 01 a 37»
   (`supabase/39_alinear_permisos_planes.sql:41`; `supabase/40_suscribir_y_autovalidacion.sql:39`) aunque en producción se
   ejecutaron sin el 37 con todas sus verificaciones en verdadero (CLAUDE.md, «EJECUTADOS EN PRODUCCIÓN», 7-dic-2026). Una
   instalación limpia así **no se ha probado**; la opción del generador queda como tarea (`LIMITACIONES_Y_PENDIENTES.md` L-56).
5. **Datos iniciales:** el 02 carga solo los catálogos de entes y dependencias (`supabase/00_instalar_todo.sql:7`). Los
   datos reales vienen de la migración (sección 5), nunca del repositorio (`docs/DESPLIEGUE.md:14`).

Antecedente probado: en `control-entes-prueba` se instaló el `00` (versión de entonces, 01 a 24) con 0 tablas faltantes
y `funciones_ok` en verdadero, el 7-nov-2026 (registro del proyecto, CLAUDE.md, «Antes de instalar en la Alcaldía»,
punto 5; resumido en `docs/datic/DOCUMENTO_DATIC.md:622`). Con los scripts 25 a 44 incluidos **no se ha repetido** la
instalación desde cero en Supabase; las pruebas automáticas sí instalan el `00` en PGlite (`tests/instalador.test.cjs`;
ver `CALIDAD_Y_PRUEBAS.md`).

### 3.3 Depósitos de archivos (Storage)

Los crea el propio `00`; no hay que crearlos a mano:

| Depósito     | Privado | Límite por archivo | Tipos                       | Fuente                                         |
| ------------ | ------- | ------------------ | --------------------------- | ---------------------------------------------- |
| `soportes`   | Sí      | 10 MB              | PDF                         | `supabase/01_schema.sql:389-390`               |
| `respaldos`  | Sí      | 50 MB              | gzip, JSON                  | `supabase/17_respaldos_y_monitoreo.sql:18-19`  |
| `archivo`    | Sí      | 50 MB              | varios (lista en el script) | `supabase/20_norma_cgsc_y_memoria.sql:154-155` |
| `plantillas` | Sí      | 5 MB               | Word (.docx)                | `supabase/30_proyectar_respuesta.sql:19-20`    |

Las 13 políticas de `storage.objects` vienen en los scripts (evidencia del 7-dic-2026: 13 en producción y 13 en el `00`).

### 3.4 Autenticación (panel de Supabase)

1. **URL Configuration:** Site URL y Redirect URLs con la dirección publicada de la app (`docs/DESPLIEGUE.md:146-148`).
   Al cambiar de dirección: agregar la nueva sin quitar la vieja, probar, y solo después cambiar la Site URL y
   `SITIO_URL` (`docs/DESPLIEGUE.md:173-174`).
2. **MFA:** TOTP habilitado (`docs/DESPLIEGUE.md:112-114`). El Super administrador está obligado a activarlo
   (`frontend/src/features/sesion/PantallasCuenta.tsx:1-3`).
3. **SMTP:** configurar el correo institucional; el correo por defecto de Supabase solo permite unos pocos envíos por
   hora (`docs/DESPLIEGUE.md:149-151`). Traducir las plantillas «Invite user» y «Reset password» (misma fuente).
4. **Firma de los tokens:** producción y prueba firman con una clave asimétrica ES256 publicada en JWKS
   (`backend/.env.example:44-47`). En una instalación nueva: **por verificar** cómo se configura.
5. **Registro público (sign up): apagarlo.** Las cuentas se crean **solo por invitación** desde Gestión de cuentas; la app
   no tiene pantalla de registro (`SEGURIDAD.md` §1.1). En producción y en `control-entes-prueba` se cerró el 7-dic-2026
   (`GOBIERNO_Y_OPERACION.md` §6.1; salidas en `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Notas
   posteriores»). En una instalación nueva:
   - **Paso:** panel → Authentication → Sign In / Providers → «Allow new users to sign up» **apagado**; dejar «Confirm
     email» encendido y la vinculación manual y el ingreso anónimo apagados (así quedó producción).
   - **Verificación:** `GET https://<proyecto>.supabase.co/auth/v1/settings` con la clave publicable debe devolver
     `"disable_signup": true`; un intento de registro con un correo ficticio debe responder **HTTP 422** con el código
     `signup_disabled`. Después, invitar una cuenta de prueba y comprobar que
     llega con `invited_at` y con el perfil **inactivo** (así se comprobó en prueba el 7-dic-2026 con «Send invitation»
     del panel). Que «invitar» y «preparar» de `gestion-cuentas` funcionen con el registro cerrado: **por verificar** con
     un caso de prueba (la invitación del panel sí funcionó; `supabase/45_cuentas_nuevas_inactivas.sql:40-45`).
   - **Segunda barrera:** el script 45, incluido en el `00`: toda cuenta nueva nace **inactiva** y sin rol
     (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`) hasta que el Super administrador la active; más la revisión
     periódica de cuentas (`GOBIERNO_Y_OPERACION.md` §6).
6. **Valores que faltan por anotar** (hallazgo I-7): duración del token, mínimo de contraseña del servidor (la app pide 10
   caracteres con letras y números, `frontend/src/dominio/seguridad.ts:8`) y límites de intentos: **por verificar** con
   una lectura del panel de producción (`LIMITACIONES_Y_PENDIENTES.md` L-55).

### 3.5 Funciones del servidor (Edge Functions)

| Función           | Verificación JWT del panel                                         | Secretos que lee (además de `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, que pone Supabase) | Fuente                                                                                    |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `respaldo`        | **Apagada** (valida por su cuenta)                                 | `RESUMEN_CLAVE`                                                                              | `docs/RESPALDOS.md:157-158`; `supabase/functions/respaldo/index.ts:64-66`                 |
| `gestion-cuentas` | **Por verificar** (la función valida la sesión con `auth.getUser`) | `SITIO_URL`                                                                                  | `supabase/functions/gestion-cuentas/index.ts:49-57`                                       |
| `resumen-semanal` | **Apagada**                                                        | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL`                                       | `docs/DESPLIEGUE.md:116-119`; `supabase/functions/resumen-semanal/index.ts:113-118`       |
| `avisos-planes`   | **Apagada**                                                        | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL`                                       | `docs/DESPLIEGUE.md:48-52`; `supabase/functions/avisos-planes/index.ts:47-50`, `:109-110` |

Despliegue: con la CLI (`supabase functions deploy <nombre>`) o pegando el código en el editor del panel; para
`avisos-planes`, que tiene dos archivos, `node scripts/funcion-para-pegar.mjs avisos-planes` genera uno solo
(`docs/DESPLIEGUE.md:48-52`, `:143-145`). **[Recomendación]** descargar antes la versión desplegada, como se hizo en
producción (`docs/RESPALDOS.md:38-39`).

### 3.6 Tareas programadas

1. Crear en **Vault** (desde el panel, no con SQL, para que el valor no quede en el historial) `ce_proyecto_url` y
   `ce_resumen_clave` (el mismo texto de `RESUMEN_CLAVE`) (`docs/RESPALDOS.md:164-191`).
2. Ejecutar `supabase/21_programar_tareas_boveda.sql`: instala `pg_cron` y `pg_net`, programa la copia **diaria**
   (`0 4 * * *` UTC, activa) y el resumen semanal **desactivado**; si falta un secreto, se detiene sin cambiar nada
   (`supabase/21_programar_tareas_boveda.sql:1-16`, `:57`, `:66-68`). En un proyecto donde la tarea ya existe como
   semanal se usa el 38 (`docs/RESPALDOS.md:160-161`).
3. Opcional y apagado: `24` + `25` para el aviso diario de planes (`docs/DESPLIEGUE.md:46-57`). Activarlo exige la
   autorización del piloto y los secretos SMTP.
4. En la app (admin): Configuración → «Crear copia ahora» y comprobar que aparece (`docs/RESPALDOS.md:162`).

### 3.7 Construir y publicar las interfaces

**Hoy (GitHub Pages):** solo a mano, con `node scripts/publicar-pages.mjs` o Actions → «Publicar en GitHub Pages». La
tarea corre todas las pruebas en UTC y America/Bogota, construye la 2.6.2 en la raíz, la 3.0 institucional en `/v3/`
y la demo con datos ficticios en `/prueba/`, y el script verifica el sitio después
(`scripts/publicar-pages.mjs:1-10`; `.github/workflows/publicar.yml:40-101`; `docs/DESPLIEGUE.md:161-176`).

**En otro servidor web (cualquier hosting estático con HTTPS):**

| Interfaz | Comandos                                                                                                                                                                             | Resultado                             | Fuente                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | ---------------------------------------------------------------------------- |
| 2.6.2    | `npm ci` y `node scripts/build.mjs --variante institucional` (con `configuracion.json` ya apuntando al servidor nuevo)                                                               | `dist/institucional/` con `config.js` | `.github/workflows/publicar.yml:45-49`; `docs/DESPLIEGUE.md:155-159`, `:176` |
| 3.0      | En `frontend/`: `npm ci`; variables `VITE_VARIANTE=institucional`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_REMITENTE`; `npm run build`; copiar `dist/` a la ruta `/v3/` | `frontend/dist/`                      | `.github/workflows/publicar.yml:53-80`                                       |

La 3.0 se construye con rutas relativas (`base: './'`) para poder publicarse en una subcarpeta sin reconstruir
(`frontend/vite.config.ts:3`, `:17`); la variante institucional enlaza la app de prueba en la carpeta hermana
`../prueba/` (`frontend/src/main.tsx:22-25`). Servirla en otra ruta: **no probado** (solo se ha publicado en `/v3/`).

Al publicar una versión nueva de la 2.6.2 se cambia `version` en `package.json` y `CACHE` en `public/sw.js` para que los
celulares la descarguen (`docs/DESPLIEGUE.md:200-203`).

### 3.8 Backend (opcional; hoy no da servicio)

Docker: `docker pull ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX` y `docker run` con un
archivo de variables fuera del repositorio (`docs/backend/INSTALACION_SERVIDOR.md:146-165`). La imagen usa bases fijadas
por **digest** (`backend/Dockerfile:10`, `:12`, `:26`), corre como usuario sin privilegios `ce` (`backend/Dockerfile:28-34`),
expone el puerto 8000 con chequeo `/salud` (`backend/Dockerfile:35-37`) y se publica en `ghcr.io` solo en envíos a `main`
(`.github/workflows/backend.yml:2`, `:149-157`). Por verificar: que el paquete ya esté publicado y visible para el
servidor (`docs/backend/INSTALACION_SERVIDOR.md:139-144`).

**No hay `docker-compose`** en el repositorio (búsqueda de archivos `*compose*` del 7-dic-2026, sin resultados).
**[Recomendación]** cuando el backend tenga módulos, agregar un `compose.yaml` con el backend, un proxy HTTPS y, solo
para ensayos, un PostgreSQL de prueba; para Supabase autoalojado, usar la distribución oficial de Supabase con Docker
(no está en este repositorio; **no probado**).

### 3.9 Primer ingreso: el primer Super administrador, las cuentas y los datos iniciales

Hallazgo C-1 de la auditoría del expediente. **No probado en una instalación nueva de punta a punta**; cada paso se apoya
en el código citado. En una base recién instalada **nadie puede administrar**: el disparador `on_auth_user_created` crea
el perfil de toda cuenta nueva con el rol por defecto `enlace` (`supabase/01_schema.sql:49`, `:72-74`) e **inactivo**
desde el script 45, que el `00` ya incluye (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`;
`supabase/00_instalar_todo.sql:4`), y la función `gestion-cuentas` solo atiende a un `admin` activo con sesión `aal2`
(`supabase/functions/gestion-cuentas/index.ts:54-62`). Por eso el primer administrador se crea a mano, **una sola vez**.

1. **Crear el usuario en Supabase Auth** desde el panel: Authentication → Users → agregar usuario, con el correo
   institucional `@cali.gov.co` de quien será Super administrador. Preferible la opción de **invitación** (la persona
   define su propia contraseña desde el correo; requiere SMTP y la Site URL de §3.4). Si se crea con contraseña, la
   entrega quien la crea en persona y se cambia al primer ingreso; **nunca** se escribe en un archivo, correo o chat.
   Nombres exactos de las opciones del panel: **por verificar** en la versión instalada.
2. **Comprobar que el disparador creó el perfil** (SQL Editor, rol `postgres`; solo lectura):

   ```sql
   select id, email, rol, activo, dependencia_id
     from public.profiles
    where lower(email) = lower('<correo-institucional>');
   -- Debe salir 1 fila con rol = 'enlace' y activo = false.
   ```

3. **Darle el rol de Super administrador y activarlo** (SQL Editor, rol `postgres`, que no está sujeto a RLS). El cambio
   queda en la auditoría con actor `sistema`, porque no hay sesión de usuario
   (`supabase/41_auditoria_oculta_celular.sql:116`; disparador `trg_audit_profiles`, `supabase/01_schema.sql:232-234`).
   Es la misma actualización (rol, dependencia y `activo`) que hacen las pruebas automáticas (`tests/cuentas-nuevas-45.test.mjs:80`):

   ```sql
   begin;
   update public.profiles
      set rol = 'admin', activo = true, dependencia_id = null
    where lower(email) = lower('<correo-institucional>');
   -- Debe decir UPDATE 1. Si dice UPDATE 0, el correo no coincide: ROLLBACK y revisar el paso 2.
   select email, rol, activo from public.profiles where rol = 'admin';
   commit;
   ```

   Roles válidos: `admin`, `alcalde`, `secretario`, `enlace` y `control_interno` (`supabase/01_schema.sql:49-50`).

4. **Primer ingreso y código de verificación.** La persona entra a la 3.0 con su correo y contraseña. Sin código de dos
   pasos (`aal2`) la base **no** le reconoce el rol de administrador (`supabase/27_admin_exige_codigo.sql:28-42`) y la app
   la lleva a activar la verificación (`frontend/src/features/sesion/PantallasCuenta.tsx:1-3`). Se activa con una app
   autenticadora; desde ese momento ya administra. Si pierde el celular: Authentication → Users → la persona → borrar su
   factor MFA y volver a activarlo (`docs/DESPLIEGUE.md:113-114`). **[Recomendación]** crear desde el comienzo un
   **segundo** Super administrador de respaldo (por la app, paso 5) para no depender de una sola persona.
5. **Las demás cuentas, desde la app** (Cuentas y roles; solo la ve el Super administrador,
   `frontend/src/features/cuentas/PantallaCuentas.tsx:1-3`). Nada de esto se hace con SQL:
   - Cuentas de **secretario o director** de cada dependencia: «Preparar cuentas sin activar» (quedan bloqueadas y sin
     correo) y luego «Activar e invitar» una por una, o «Crear e invitar ya» (`PantallaCuentas.tsx:431-460`, `:579-606`).
   - **Alcalde, Control Interno, enlaces** y otro Super administrador: «Invitar usuario» (`PantallaCuentas.tsx:194`, `:651`).
   - La **dependencia** se asigna al invitar: es obligatoria para secretario y enlace, y si el nombre no existe en el
     catálogo la función la crea (`supabase/functions/gestion-cuentas/index.ts:73-82`, `:97-99`). Para una cuenta que ya
     existe, el rol, la dependencia y el estado se cambian en «Otras cuentas» (`PantallaCuentas.tsx:327-375`), que escribe
     en `profiles` con la política que solo permite al administrador (`supabase/01_schema.sql:350-351`).
   - Con el registro público apagado (paso 5 de §3.4) no deberían aparecer cuentas que nadie pidió. Si aparece una
     **inactiva** como `enlace` en «Otras cuentas», solo se activa si se confirma quién es la persona (procedimiento en
     `GOBIERNO_Y_OPERACION.md` §6). Desplegar antes la versión de `gestion-cuentas` con la corrección de L-53 (`main`
     b86071c), que al activar una cuenta que no nació por invitación le reinicia la contraseña
     (`LIMITACIONES_Y_PENDIENTES.md` L-53).
6. **Datos iniciales.**
   - **Catálogos:** el `00` trae los entes de control y las dependencias del script 02 (`supabase/02_seed.sql`;
     `supabase/00_instalar_todo.sql:7`). Se revisan y completan en la app (Entes y Dependencias, solo el administrador
     escribe: `supabase/01_schema.sql:341-345`).
   - **Configuración:** días del semáforo rojo y correo disciplinario (`public.config`, `supabase/01_schema.sql:16-21`), en
     la pantalla Configuración.
   - **Histórico de requerimientos:** Configuración → «Cargar Excel de control»; se ve una vista previa antes de guardar
     (`frontend/src/features/configuracion/PantallaConfiguracion.tsx:299-305`; `docs/DESPLIEGUE.md:98-104`). Usa la
     función del script 16 (`supabase/16_carga_excel.sql:1-11`), que también deja al día el módulo operativo.
   - **Directorio de contactos:** el script 11 con los correos reales **no** está en el repositorio (`docs/DESPLIEGUE.md:133-134`);
     el directorio se diligencia en la app o se importa desde `datos_privados/` (`docs/DESPLIEGUE.md:16-23`).
   - En una **migración** (no instalación nueva) los datos vienen de la copia (§5) y este paso 6 no se hace.
7. **Comprobar:** el administrador ve Cuentas y roles y Configuración; un usuario de prueba de cada rol entra y ve solo
   lo suyo; la pantalla Auditoría → «Verificar integridad» sale íntegra
   (`frontend/src/features/auditoria/PantallaAuditoria.tsx:26-29`, `:93`).

---

## 4. Variables de entorno y secretos (solo nombres)

**Nunca** se escriben valores en el repositorio (`backend/.env.example:1-3`; `frontend/.env.example:4`). La única clave
que puede ir en el código es la **publicable** (`sb_publishable_…`), pública por diseño y protegida por RLS; la
construcción rechaza una `service_role` (`scripts/build.mjs:52-53`).

| Nombre                                                                                                                                                                                                                                  | Dónde se pone                                         | Para qué                                                                              | ¿Secreto?                   | Fuente                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------- |
| `supabaseUrl`, `supabaseAnonKey`, `remitente`                                                                                                                                                                                           | `configuracion.json` (raíz) → `config.js` de la 2.6.2 | Dirección del proyecto, clave publicable y correo remitente que muestra la app        | No (pública)                | `configuracion.json:1-5`; `scripts/build.mjs:101-104`                                    |
| `VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`                                                                                                                                                                          | `frontend/.env.local` o el entorno de construcción    | Variante (`demo` o `institucional`) y conexión de la 3.0                              | No (pública)                | `frontend/.env.example:1-6`; `frontend/src/main.tsx:27-31`                               |
| `VITE_REMITENTE`                                                                                                                                                                                                                        | Entorno de construcción de la 3.0                     | Correo remitente. **No figura en `frontend/.env.example`** (falta documentarlo ahí)   | No                          | `frontend/src/main.tsx:31`; `.github/workflows/publicar.yml:72`                          |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                                                                                                                                                                                             | Entorno de las Edge Functions (los pone Supabase)     | Conexión con privilegio de servicio                                                   | **Sí** (`service_role`)     | `supabase/functions/resumen-semanal/index.ts:16-17`                                      |
| `RESUMEN_CLAVE`                                                                                                                                                                                                                         | Secretos de las Edge Functions                        | Clave que deben traer las tareas programadas (`x-cron-clave`)                         | **Sí**                      | `supabase/functions/respaldo/index.ts:7-8`, `:66`                                        |
| `SITIO_URL`                                                                                                                                                                                                                             | Secretos de las Edge Functions                        | Dirección a la que llevan los enlaces de los correos                                  | No, pero sensible           | `supabase/functions/gestion-cuentas/index.ts:51`                                         |
| `SMTP_USER`, `SMTP_PASS`                                                                                                                                                                                                                | Secretos de las Edge Functions                        | Cuenta de correo que envía resumen y avisos. **No configurados** (pendiente de DATIC) | **Sí** (`SMTP_PASS`)        | `supabase/functions/resumen-semanal/index.ts:14-16`; `docs/datic/DOCUMENTO_DATIC.md:714` |
| `ce_proyecto_url`, `ce_resumen_clave`                                                                                                                                                                                                   | Vault de la base                                      | Dirección del proyecto y copia de `RESUMEN_CLAVE` para las tareas de `pg_cron`        | **Sí** (`ce_resumen_clave`) | `docs/RESPALDOS.md:164-171`                                                              |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESPALDO_CLAVE_CIFRADO`                                                                                                                                                                                   | Secretos de GitHub Actions                            | Copia externa: descargar y cifrar (frase de 20 caracteres o más)                      | **Sí**                      | `.github/workflows/copia-externa.yml:7-10`, `:30-39`                                     |
| `CE_PRUEBA_URL`, `CE_PRUEBA_CLAVE_PUBLICABLE`                                                                                                                                                                                           | **Variables** (no secretos) de GitHub Actions         | Mantener activo el proyecto de prueba                                                 | No                          | `.github/workflows/mantener-activo.yml:12-15`, `:44-47`                                  |
| `CE_URL`, `CE_CLAVE`                                                                                                                                                                                                                    | Entorno de `scripts/mantener-activo.mjs`              | Consultar otro proyecto (los pone el flujo)                                           | No                          | `scripts/mantener-activo.mjs:5-6`, `:43-44`                                              |
| `CE_ENTORNO`, `CE_ORIGENES_PERMITIDOS`                                                                                                                                                                                                  | Entorno del backend                                   | Obligatorias: entorno y orígenes CORS                                                 | No                          | `backend/.env.example:5-10`                                                              |
| `CE_SUPABASE_URL`, `CE_SUPABASE_CLAVE_PUBLICABLE`                                                                                                                                                                                       | Entorno del backend                                   | Opcionales                                                                            | No                          | `backend/.env.example:12-16`                                                             |
| `CE_BD_URL`                                                                                                                                                                                                                             | Entorno del backend                                   | Conexión con el rol `ce_app` (incluye su contraseña)                                  | **Sí**                      | `backend/.env.example:18-22`                                                             |
| `CE_NIVEL_REGISTRO`, `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`                                                                                                                                                                          | Entorno del backend                                   | Registro y verificación extra (esta última prohibida en producción)                   | No                          | `backend/.env.example:37-42`                                                             |
| `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`                                                                                                                                                                                                  | Entorno del backend                                   | Archivos (Storage) y funciones del servidor con el token del usuario (apagados por defecto) | No                          | `backend/.env.example:28`, `:35`                                                         |
| `CE_AUTH_MODO`, `CE_AUTH_EMISOR`, `CE_AUTH_AUDIENCIA`, `CE_AUTH_JWKS_URL`, `CE_AUTH_ALGORITMOS`, `CE_AUTH_JWKS_INTERVALO_S`, `CE_AUTH_JWKS_MAX_EDAD_S`, `CE_AUTH_JWKS_ESPERA_MIN_S`, `CE_AUTH_TOLERANCIA_S`, `CE_AUTH_RESPALDO_CACHE_S` | Entorno del backend                                   | Validación del token (apagada por defecto)                                            | No                          | `backend/.env.example:44-64`                                                             |
| `RESPALDO_CLAVE_CIFRADO` (al descifrar), contraseña del rol `postgres`                                                                                                                                                                  | Computador de quien restaura                          | Abrir la copia externa y ejecutar `restaurar.sql` con `psql`                          | **Sí**                      | `docs/RESPALDOS.md:200-202`, `:272-276`                                                  |

No hay archivo `.env.example` en la raíz del repositorio (la 2.6.2 se configura con `configuracion.json`).

---

## 5. Migración segura de los datos del piloto

**Estado honesto:** existe la herramienta y se probó **dentro del mismo proyecto**; el traslado **a otro servidor no se
ha probado nunca**. La propia documentación dice que la restauración está pensada para el mismo proyecto
(`docs/RESPALDOS.md:226-227`; `scripts/restaurar-respaldo.mjs:11`).

### 5.1 Qué hay que trasladar y con qué

| Qué                                                        | Herramienta del repositorio                                                                                                                                                                                | Probado                                                                                                        | Fuente                                                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Datos de las 27 tablas (26 en producción, sin `pm_avisos`) | Copia formato 3 de la función `respaldo` → `node scripts/restaurar-respaldo.mjs <copia>` → `restaurar.sql` (una transacción; borra y vuelve a insertar; reajusta los contadores; compara conteos al final) | Sí, en el **mismo** proyecto de prueba (7-nov-2026): huellas de datos y de auditoría idénticas antes y después | `scripts/restaurar-respaldo.mjs:1-17`, `:89-112`; `docs/datic/DOCUMENTO_DATIC.md:622`; `docs/RESPALDOS.md:193-210` |
| Archivos de `soportes` y `archivo`                         | ZIP de Configuración («Descargar archivos») o la copia externa → `node scripts/restaurar-archivos.mjs <carpeta> --url … ` (comprueba la huella SHA-256 de cada archivo antes de subirlo)                   | Por verificar (no hay registro de una restauración real de archivos)                                           | `scripts/restaurar-archivos.mjs:1-15`; `docs/RESPALDOS.md:235-252`                                                 |
| Plantillas de oficio (`plantillas`)                        | **Ninguna**: no están en la copia de datos, ni en el ZIP, ni en la copia externa (solo `soportes` y `archivo`)                                                                                             | —                                                                                                              | `scripts/copia-externa.mjs:20`; `frontend/src/dominio/respaldo-archivos.ts:7`                                      |
| Cuentas de acceso (`auth.users`, factores MFA)             | **Ninguna**: la copia no incluye contraseñas ni usuarios de Auth                                                                                                                                           | —                                                                                                              | `docs/RESPALDOS.md:20-21`; `scripts/restaurar-respaldo.mjs:11`                                                     |
| Copias antiguas del depósito `respaldos`                   | Ninguna específica (la copia externa solo toma la más reciente)                                                                                                                                            | —                                                                                                              | `scripts/copia-externa.mjs:102-105`                                                                                |

### 5.2 El problema de las cuentas (debe resolverse antes de migrar)

- `profiles.id` es la llave de `auth.users` (`supabase/01_schema.sql:45-46`) y el perfil se crea con un disparador al
  crear el usuario (`supabase/01_schema.sql:58-74`). Varias tablas guardan además el identificador de quien actuó (por
  ejemplo `formulacion_enviado_uid`, `frontend/src/dominio/formulacion.ts:69-77`).
- `restaurar.sql` apaga los disparadores y las comprobaciones de llaves con `session_replication_role = replica`
  (`scripts/restaurar-respaldo.mjs:94`). En un servidor nuevo, los perfiles restaurados **quedarían sin su usuario de
  Auth**, y si las cuentas se recrean por invitación (`gestion-cuentas`, `inviteUserByEmail`,
  `supabase/functions/gestion-cuentas/index.ts:101-106`) tendrían **identificadores nuevos** que no coinciden.
- **[Recomendación]**, **no probado**: trasladar el esquema `auth` conservando los identificadores (por ejemplo con
  `pg_dump`/`pg_restore` de PostgreSQL entre las dos bases, si la instalación de destino lo permite) **antes** de
  ejecutar `restaurar.sql`; así se conservan identificadores, contraseñas cifradas y factores MFA. Alternativa: recrear
  las cuentas y escribir un script de equivalencias de identificadores (no existe). Cuál aplica: **por verificar** con
  DATIC y en un ensayo.
- Las sesiones abiertas no sobreviven al traslado si cambian las claves de firma (§7): todos vuelven a ingresar.

### 5.3 Procedimiento propuesto (ensayar primero en un servidor de prueba)

1. **Congelar:** anunciar la ventana y pedir que nadie use la app (o poner un aviso); la copia diaria puede perder hasta
   un día de trabajo (`docs/RESPALDOS.md:63-66`), así que la copia de la migración se hace **a mano** al cerrar la
   ventana: Configuración → «Crear copia ahora» (`docs/RESPALDOS.md:162`).
2. **Medir «antes»** en el origen con `tests/sql/verificar_respaldo.sql` (solo lectura: conteos y huellas, incluidos
   `huellas_distintas` y `eslabones_rotos`) (`docs/RESPALDOS.md:207-209`), la verificación de la cadena
   (`verificar_cadena_auditoria`, `frontend/src/datos/supabase/index.ts:510`) y los conteos por tabla.
3. **Descargar** la copia de datos y el ZIP de archivos con su `MANIFIESTO.csv` (`docs/RESPALDOS.md:240-241`), y copiar
   a mano las plantillas de oficio del depósito `plantillas`.
4. **Instalar** la base vacía en el destino (sección 3.2) y verificar `tablas_faltantes = 0`.
5. **Cuentas** (§5.2), con el método que se haya ensayado.
6. **Datos:** `node scripts/restaurar-respaldo.mjs <copia>` y ejecutar `restaurar.sql` con `psql` en una sola
   transacción (`docs/RESPALDOS.md:200-205`). Si la copia es anterior al script 32, volver a ejecutar el 32 **después**
   de comparar las huellas (`docs/RESPALDOS.md:211-221`).
7. **Archivos:** primero `restaurar-archivos.mjs <carpeta> --prueba` (solo verifica huellas) y luego la subida real
   (`docs/RESPALDOS.md:244-252`). **[Recomendación]** pasar la llave de servicio por la variable de entorno
   `SUPABASE_SERVICE_ROLE_KEY` (que el script acepta, `scripts/restaurar-archivos.mjs:26-27`) en lugar de `--clave`,
   para que no quede en el historial de la terminal.
8. **Medir «después»** con las mismas consultas: las dos filas de `verificar_respaldo.sql` deben ser **idénticas**, con
   0 huellas distintas y 0 eslabones rotos (`docs/RESPALDOS.md:207-209`), y «Verificar archivos» en Configuración debe
   dar todas las huellas iguales (`docs/RESPALDOS.md:240`).
9. **Funciones, secretos y tareas** en el destino (secciones 3.5 y 3.6), y una copia de prueba con HTTP 200.
10. **Interfaces** reconstruidas apuntando al destino (sección 3.7) y Site URL / Redirect URLs del destino (3.4).
11. **Prueba con usuarios reales** de cada rol (ingreso, MFA, recuperación, un requerimiento y un plan) antes de abrir.
12. **Origen en solo lectura** y conservado hasta pasar el período acordado; luego rotar o revocar sus llaves (§7).

Volver atrás: mientras el origen no se haya modificado, basta con volver a publicar las interfaces apuntando a él.

---

## 6. Respaldos

| Respaldo                      | Frecuencia                                                                                     | Dónde                                               | Conserva      | Cifrado                                             | Fuente                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Copia de datos (formato 3)    | **Diaria**, 11:00 p. m. de Colombia (`0 4 * * *` UTC); primera diaria verificada el 6-dic-2026 | Depósito privado `respaldos` del **mismo** proyecto | **14** copias | No (depósito privado)                               | `supabase/functions/respaldo/index.ts:1-16`, `:40`; `docs/RESPALDOS.md:23-27`, `:68-77` |
| Copia externa                 | **Semanal**, lunes 7:00 a. m.                                                                  | Artefacto de GitHub Actions                         | 90 días       | **AES-256** (`openssl`, PBKDF2 200.000 iteraciones) | `.github/workflows/copia-externa.yml:1-17`, `:44-60`                                    |
| Archivos (ZIP con manifiesto) | **A mano** desde Configuración (recomendado al menos mensual)                                  | Donde lo guarde quien lo descarga                   | —             | No                                                  | `docs/RESPALDOS.md:240-241`                                                             |

- La copia diaria vive en el mismo proyecto: protege de errores y borrados, **no de la pérdida del proyecto**; para eso
  está la copia externa (`docs/RESPALDOS.md:63-66`). El plan gratuito de Supabase no tiene copias propias
  (`docs/RESPALDOS.md:266-267`).
- La copia externa falla y avisa por correo si la copia de datos más reciente tiene más de 3 días
  (`scripts/copia-externa.mjs:8`, `:33`, `:134`).
- **RPO** (cuánto se puede perder): hasta 1 día con la copia diaria (`docs/RESPALDOS.md:63-64`). **RTO** (en cuánto se
  recupera) y **simulacro periódico**: **no acordados**; pendientes con DATIC (`docs/RESPALDOS.md:64-65`;
  `docs/datic/DOCUMENTO_DATIC.md:716`).
- **Huecos conocidos:** el depósito `plantillas` no tiene respaldo (§5.1); la frase `RESPALDO_CLAVE_CIFRADO` debe
  guardarse fuera de GitHub o las copias no se pueden abrir (`.github/workflows/copia-externa.yml:9-10`); el último
  artefacto externo vive 90 días en un repositorio público (cifrado) (`.github/workflows/copia-externa.yml:4`, `:59`).

Restaurar desde la copia externa: descargar el artefacto, descifrar con `openssl` y seguir `docs/RESPALDOS.md:272-278`.

---

## 7. Rotación de llaves después de la migración

**[Recomendación]** completa (no existe un procedimiento escrito en el repositorio; **no probado**). Principio: cada
llave del origen que haya salido del proyecto (en GitHub, en un computador, en un mensaje) se considera expuesta y se
reemplaza en el destino; el origen se revoca al final.

| Orden | Llave o secreto                                                    | Qué se hace                                                                                                                                                                    | Dónde vive                             |
| ----- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------- |
| 1     | Clave de **servicio** (`service_role` / secreta) del destino       | Generar propia del destino; nunca reutilizar la del origen. Actualizar el secreto de GitHub `SUPABASE_SERVICE_ROLE_KEY`.                                                       | Funciones (automática), GitHub Actions |
| 2     | Claves de **firma de tokens** (JWKS)                               | Las del destino; las sesiones del origen dejan de valer (todos ingresan de nuevo). Si se usa el backend: `CE_AUTH_JWKS_URL` y `CE_AUTH_EMISOR` (`backend/.env.example:36-40`). | Auth del destino                       |
| 3     | Clave **publicable**                                               | La del destino en `configuracion.json`; reconstruir la 3.0 y la 2.6.2 y publicar.                                                                                              | `configuracion.json`, construcción     |
| 4     | `RESUMEN_CLAVE` y `ce_resumen_clave`                               | Un valor nuevo, **idéntico** en los dos lugares (si no coinciden, la tarea recibe 401, como pasó en prueba el 5-dic-2026).                                                     | Secretos de funciones y Vault          |
| 5     | `ce_proyecto_url`, `SITIO_URL`                                     | Dirección del destino.                                                                                                                                                         | Vault, secretos de funciones           |
| 6     | `SMTP_USER`, `SMTP_PASS`                                           | Los que entregue DATIC (hoy no existen).                                                                                                                                       | Secretos de funciones; SMTP de Auth    |
| 7     | Contraseña del rol `ce_app` (si se usa el backend) y de `postgres` | Nuevas, largas y aleatorias, solo en el entorno del servidor (`supabase/37_rol_aplicacion.sql:24-27`).                                                                         | Servidor                               |
| 8     | `RESPALDO_CLAVE_CIFRADO`                                           | Nueva para las copias siguientes; **conservar la vieja** hasta que venzan los artefactos cifrados con ella (90 días).                                                          | GitHub Actions y custodio              |
| 9     | Contraseñas de usuarios y MFA                                      | Si se trasladó `auth` con sus contraseñas cifradas: opcional pedir cambio. Si se recrearon las cuentas: cada usuario define la suya (invitación o clave temporal).             | Auth                                   |
| 10    | Origen                                                             | Quitar del origen las Redirect URLs, revocar sus claves de servicio y de firma, y pausarlo o borrarlo cuando DATIC lo autorice (borrar datos exige autorización expresa).      | Panel del origen                       |
| 11    | Variables de GitHub `CE_PRUEBA_*`                                  | Actualizar si cambia el proyecto de prueba.                                                                                                                                    | GitHub Actions                         |

---

## 8. Qué se necesita de DATIC

Coherente con `docs/datic/DOCUMENTO_DATIC.md:708-724`; aquí, solo lo de instalación.

| #   | Necesidad                                                                                                                                                                                       | Para qué                                                                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Decisión de **dónde vive la producción** (A, B1 o B2)                                                                                                                                           | Todo lo demás depende de esto (hallazgo F-1)                                                   |
| 1b  | Decisión sobre el **servidor del backend**: hoy corre provisional, en preproducción, en Render (`control-entes-backend-prueba`, Virginia, plan Starter, despliegue automático desde `main`, base de prueba y datos ficticios; `ARQUITECTURA.md` §1). ¿Sigue ahí o pasa a servidores de la Alcaldía? | Pasar a datos reales y conectar la 3.0 (además, aviso de Ley 1581 antes de datos reales)        |
| 2   | **Servidor** (si B1 o B2): sistema, CPU, memoria, disco, Docker; política de parches                                                                                                            | Alojar Supabase o el backend                                                                   |
| 3   | **Dominio** institucional (por ejemplo un subdominio de `cali.gov.co`) y **certificado TLS**                                                                                                    | Publicar la app y la API con HTTPS                                                             |
| 4   | **Cuenta SMTP** institucional para envío                                                                                                                                                        | Invitaciones, recuperación de contraseña, resumen y avisos                                     |
| 5   | **Custodio de secretos** y bóveda institucional                                                                                                                                                 | `service_role`, `RESUMEN_CLAVE`, `RESPALDO_CLAVE_CIFRADO`, `ce_app`                            |
| 6   | **RTO, RPO y simulacro** acordados; almacenamiento institucional para la copia externa                                                                                                          | Continuidad                                                                                    |
| 7   | **Monitoreo** y conservación de registros                                                                                                                                                       | Operación                                                                                      |
| 8   | Política de **contraseñas y MFA** (hoy 10 caracteres con letras y números, `frontend/src/dominio/seguridad.ts:8`)                                                                               | Confirmar o ajustar                                                                            |
| 9   | **Directorio activo / inicio de sesión único**: **no está integrado**; la app usa cuentas propias de Supabase Auth con correo `@cali.gov.co` (`supabase/functions/gestion-cuentas/index.ts:21`) | Decidir si se integra (no hay código para ello)                                                |
| 10  | Ventana de mantenimiento y responsable de soporte                                                                                                                                               | Hacer la migración y atender incidentes                                                        |
| 11  | Salida a internet del servidor (o proxy) si se mantienen GitHub Actions, `ghcr.io` o librerías de `deno.land`                                                                                   | Construir, descargar imágenes y enviar correo (`docs/backend/INSTALACION_SERVIDOR.md:52`, `:219-229`) |
| 12  | **Cuentas institucionales** para administrar la organización de GitHub y el proyecto de Supabase (hoy dependen de la cuenta de la responsable), con al menos dos administradores                | Traspaso descrito en `GOBIERNO_Y_OPERACION.md` §9 (hallazgo I-10)                              |
| 13  | Si se elige **B1**: aceptar el cambio de código que permita direcciones propias en la 3.0, los scripts y el backend (§2.2; `LIMITACIONES_Y_PENDIENTES.md` L-54)                                 | Que la app arranque con un Supabase en dominio de la Alcaldía                                  |

## 9. Por verificar

1. Instalación completa desde cero con los scripts 25 a 51 en un Supabase vacío (solo se ha hecho en PGlite).
2. Supabase autoalojado: versión, cómo se configuran las claves de firma y el formato de la clave pública, y si
   `pg_cron`, `pg_net` y Vault vienen incluidos.
3. Método para trasladar `auth.users` y los factores MFA conservando identificadores (§5.2).
4. Una restauración real de archivos con `restaurar-archivos.mjs`.
5. Configuración «Verify JWT» de `gestion-cuentas` en producción y versión desplegada de cada función.
6. Recursos del servidor para 240 usuarios a la vez con 100 veces el volumen de hoy (B-44 no cumple aún con ×100) y repetir B-44 con el backend en el servidor (no en la máquina de GitHub) (`docs/backend/PRUEBA_CARGA_B44.md:431`).
7. Que el paquete del backend esté publicado y visible en `ghcr.io`.
8. Servir la 3.0 fuera de la ruta `/v3/` (rutas relativas; no probado).
9. **Comprobado en el código (no es «por verificar», es un bloqueo):** la 3.0 institucional solo arranca con direcciones
   `https://<20 letras o números>.supabase.co` (`frontend/src/config/entorno.ts:43-44`); igual `scripts/mantener-activo.mjs:12`,
   `scripts/copia-externa.mjs:98` y el backend (`backend/src/control_entes/core/config.py:43`). Para B1 hace falta el cambio
   de §2.2 (L-54).
10. Primer Super administrador en una instalación nueva (§3.9): pasos escritos desde el código, **no ensayados** en un
    Supabase vacío.
11. Valores de Supabase Auth y «Verify JWT» de `gestion-cuentas` en producción (§3.4 punto 6; L-55).
