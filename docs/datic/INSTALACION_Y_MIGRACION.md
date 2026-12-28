# Instalación y migración · Control de Entes

Documento del expediente técnico para DATIC (**estado al 16 de diciembre de 2026**). Explica **cómo instalar la aplicación desde cero**,
qué variables y secretos necesita (solo nombres), las **opciones de alojamiento**, cómo **trasladar los datos del piloto**
sin perder nada, cómo funcionan los **respaldos** y qué **llaves rotar** después del traslado.

- Cada afirmación lleva el archivo de donde se tomó (líneas en el «Anexo: evidencias»); las rutas son relativas a la raíz
  del repositorio `seguimiento-control-entes-cali/control-entes`.
- Este documento describe los procedimientos; no ejecuta nada. Lo que ya se probó se dice con su fuente; lo que nunca se
  probó dice **«no probado»**; lo que depende del servidor de la
  Alcaldía o de Supabase y no está en el repositorio dice **«por verificar»**. Las recomendaciones que no existen en el
  repositorio se marcan **[Recomendación]**.
- No contiene valores de claves, contraseñas ni correos reales: solo **nombres** de variables.
- Documentos hermanos: `ARQUITECTURA.md` (piezas y versiones), `MODELO_DE_DATOS.md`, `SEGURIDAD.md`,
  `FUNCIONALIDADES.md` (qué hace cada función y tarea programada) y `CALIDAD_Y_PRUEBAS.md`. La guía del backend está en
  `docs/backend/INSTALACION_SERVIDOR.md`.

---

## 1. Qué se instala (resumen)

| Pieza                     | Qué es                                                                                                                                                       | Dónde vive hoy                             | Fuente                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Interfaz 3.0              | React + TypeScript; archivos estáticos (PWA)                                                                                                                 | GitHub Pages, ruta `/v3/`                  | `.github/workflows/publicar.yml`                                                                                                                 |
| Interfaz 2.6.2 (retirada) | JavaScript en un solo `index.html`; desde el 20-nov-2026 solo redirige a `/v3/` (`src/index.html`)                                                           | GitHub Pages, raíz del sitio (redirección) | `.github/workflows/publicar.yml`; `docs/DESPLIEGUE.md`                                                                                           |
| Base de datos             | PostgreSQL con RLS, funciones, disparadores y auditoría encadenada                                                                                           | Supabase (plan gratuito)                   | `supabase/00_instalar_todo.sql`; `docs/DESPLIEGUE.md`                                                                                            |
| Autenticación             | Supabase Auth: contraseña, MFA con app autenticadora (TOTP), invitaciones y recuperación por correo                                                          | Supabase                                   | `frontend/src/datos/supabase/index.ts`; `docs/DESPLIEGUE.md`                                                                                     |
| Archivos                  | Supabase Storage: depósitos privados `soportes`, `respaldos`, `archivo` y `plantillas`                                                                       | Supabase                                   | `supabase/01_schema.sql`; `supabase/17_respaldos_y_monitoreo.sql`; `supabase/20_norma_cgsc_y_memoria.sql`; `supabase/30_proyectar_respuesta.sql` |
| Funciones del servidor    | 4 Edge Functions (Deno): `respaldo`, `gestion-cuentas`, `resumen-semanal`, `avisos-planes`                                                                   | Supabase                                   | `supabase/functions/*/index.ts`                                                                                                                  |
| Tareas programadas        | `pg_cron` + `pg_net` (copia diaria) y GitHub Actions (mantener activo, copia externa)                                                                        | Supabase y GitHub                          | `supabase/21_programar_tareas_boveda.sql`; `.github/workflows/mantener-activo.yml`; `.github/workflows/copia-externa.yml`                        |
| Backend (en construcción) | FastAPI en contenedor; 11 módulos construidos y probados con datos ficticios, con todo lo de Supabase apagado por defecto; **no da servicio a los usuarios** | Imagen en `ghcr.io`; sin servidor asignado | `docs/backend/INSTALACION_SERVIDOR.md`; `backend/Dockerfile`                                                                                     |

La 3.0 y la 2.6.2 **no dependen del backend** (`docs/backend/INSTALACION_SERVIDOR.md`). Hoy la aplicación habla
directamente con Supabase desde el navegador (detalle en `ARQUITECTURA.md`).

---

## 2. Opciones de alojamiento y requisitos

Las tres opciones ya están descritas en `docs/ENTREGA_DATIC.md`; aquí se agregan los requisitos.

> **Hoy solo la opción A funciona sin desarrollo.** B1 requiere el cambio de código de §2.2 (direcciones propias en la 3.0,
> los scripts y el backend) y un ensayo completo en un servidor de prueba; B2 requiere terminar el backend (módulos de
> negocio y autenticación propia). Lo que falta para cada una está en `LIMITACIONES_Y_PENDIENTES.md` (L-13, L-35, L-36,
> L-54).

| Opción                                                      | Requisitos del servidor                                                                                                                                                                                                                                                                                                                                                                                                       | Estado                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A · Supabase en la nube** (como hoy)                      | Ninguno propio. Recomendable pasar del plan gratuito a uno de pago (copias del proveedor, sin pausa por inactividad); costo: **por verificar**.                                                                                                                                                                                                                                                                               | **En uso** desde octubre de 2026 (`docs/ENTREGA_DATIC.md`)                                                                                                                                                                                                                                                                                                                                                                            |
| **B1 · Supabase autoalojado** en un servidor de la Alcaldía | Servidor con Docker; certificado TLS y dominio; PostgreSQL de la misma versión mayor que producción (17; `ARQUITECTURA.md` §2.3); los componentes de Supabase que usa la app (§2.1); correo SMTP; salida a internet solo si se usan GitHub Actions o `ghcr.io`. CPU, memoria y disco: **por verificar** (no hay prueba de carga; hoy los datos son pequeños: una copia completa pesa unos 352 a 414 KB, `docs/RESPALDOS.md`). | **No probado** y **no ejecutable sin desarrollo:** la 3.0 rechaza direcciones que no sean `*.supabase.co` (§2.2, L-54). Nunca se instaló Supabase autoalojado en este proyecto.                                                                                                                                                                                                                                                       |
| **B2 · PostgreSQL propio + backend propio**                 | Servidor Linux x86_64 con Docker (o Python 3.12 + `uv` 0.13.17), proxy HTTPS, PostgreSQL; para 240 usuarios a la vez (meta; el triple de las unas 80 personas de hoy): la prueba de carga B-44 (8-dic-2026) cumplió con 2 procesos del backend y 20 conexiones por proceso con los datos de hoy (4 de 5 corridas) y con ×10 el volumen; con ×100 el histórico completo no cumple y por vigencia sí (`docs/backend/PRUEBA_CARGA_B44.md` §8; contra Render, §12.1).                              | **No disponible todavía**: el backend tiene sus módulos de negocio construidos y probados con datos ficticios, contra la base de prueba (B-43) y con carga (B-44, §8 de `docs/backend/PRUEBA_CARGA_B44.md`), y corre en preproducción en un servidor propio provisional (Render, Virginia; `ARQUITECTURA.md` §1), pero la 3.0 no está conectada y el alojamiento definitivo no está decidido (`docs/backend/INSTALACION_SERVIDOR.md`) |

### 2.1 Componentes de Supabase que la aplicación usa de verdad

Verificado en el código. Es la lista mínima que debe ofrecer cualquier instalación (opción A o
B1).

| Componente                        | Para qué lo usa                                                                                           | Fuente                                                                                                 |
| --------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| PostgreSQL + `pgcrypto`           | Tablas, RLS, funciones, huellas SHA-256 de la auditoría                                                   | `supabase/01_schema.sql`                                                                               |
| Esquema `auth` (GoTrue)           | Ingreso con contraseña, MFA TOTP, nivel de sesión `aal2`, invitaciones, recuperación, clave temporal      | `frontend/src/datos/supabase/index.ts`; `supabase/27_admin_exige_codigo.sql`; `supabase/01_schema.sql` |
| API de datos (PostgREST)          | Lectura y escritura de tablas y llamadas `rpc` (por ejemplo `cerrar_requerimiento`, `pm_reportar_avance`) | `frontend/src/datos/supabase/index.ts`                                                                 |
| Storage                           | Los 4 depósitos privados, con URL firmadas de 5 minutos para ver soportes                                 | `frontend/src/datos/supabase/index.ts`                                                                 |
| Edge Functions (Deno)             | Las 4 funciones; usan `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` del entorno                            | `supabase/functions/respaldo/index.ts`; `supabase/functions/gestion-cuentas/index.ts`                  |
| `pg_cron` y `pg_net`              | Programar la copia diaria y llamar a la función por HTTP                                                  | `supabase/21_programar_tareas_boveda.sql`                                                              |
| Vault (`vault.decrypted_secrets`) | Guardar la dirección del proyecto y la clave de las tareas, para que no estén escritas en el SQL          | `supabase/21_programar_tareas_boveda.sql`                                                              |
| Realtime                          | **No se usa** (no hay `channel(` ni `realtime` en `frontend/src` ni en `src/js`)                          | —                                                                                                      |

Las funciones de correo usan además la librería `denomailer` 1.6.0 descargada de `deno.land` en el arranque
(`supabase/functions/resumen-semanal/index.ts`): un servidor sin salida a internet necesitaría tenerla en caché o
empaquetada (**por verificar**).

### 2.2 Lo que cambia en la opción B1 (Supabase autoalojado)

- **La 3.0 se reconstruye**: su dirección y su clave se fijan al construir (`VITE_SUPABASE_URL`,
  `VITE_SUPABASE_ANON_KEY`), no en un archivo editable (`.github/workflows/publicar.yml`;
  `frontend/src/features/configuracion/PantallaConfiguracion.tsx`). La 2.6.2, en cambio, solo necesita editar
  `config.js`.
- Las tareas de GitHub leen la dirección de producción de `configuracion.json` (`scripts/copia-externa.mjs`;
  `scripts/mantener-activo.mjs`): hay que cambiarla allí. `mantener-activo.yml` existe solo por el plan gratuito y se
  puede desactivar.
- `publicar.yml` exige que la clave sea `sb_publishable_…` (`.github/workflows/publicar.yml`). Si la instalación
  autoalojada entrega otro formato de clave pública: **por verificar** y ajustar esa comprobación con un cambio revisado.
- El backend hoy solo acepta direcciones de Supabase en la nube (hallazgo AD-14, citado en
  `docs/datic/DOCUMENTO_DATIC.md`; la regla está en `backend/src/control_entes/core/config.py`): habría
  que adaptarlo.
- **Bloqueo para B1 (hallazgo C-2 de la auditoría del expediente): la 3.0 no arranca con una dirección propia.** La
  variante institucional exige que `VITE_SUPABASE_URL` tenga la forma exacta `https://<20 letras o números>.supabase.co` y,
  si no, lanza `ErrorEntorno` («VITE_SUPABASE_URL debe ser https://<proyecto>.supabase.co…»; aparte solo admite `http://127.0.0.1:<puerto>`, para pruebas) antes de mostrar la pantalla
  de ingreso (`frontend/src/config/entorno.ts`). Un Supabase autoalojado en un dominio de la Alcaldía (por ejemplo
  `https://api.<algo>.cali.gov.co`) **no pasa esa comprobación**. La misma regla está en `scripts/mantener-activo.mjs`
  y `scripts/copia-externa.mjs` (la copia externa fallaría). La 2.6.2, ya retirada, sí aceptaba cualquier `https`. **Cambio de código necesario (no hecho):** aceptar una lista de dominios permitidos fijada al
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
   el proyecto; **por verificar** si sigue pasando).
3. Repositorio clonado y Node 22 (lo que usan las tareas de GitHub: `.github/workflows/publicar.yml`); el mínimo
   declarado es Node 18 para la 2.6.2 y Node 20 para la 3.0 (`package.json`; `frontend/package.json`).

### 3.2 Base de datos

1. **Generar o revisar el instalador.** `node scripts/generar-instalador.mjs` une en orden los scripts numerados en
   `supabase/00_instalar_todo.sql`, en **una sola transacción** (si algo falla, no queda nada a medias); con `--revisar`
   solo comprueba que esté al día (`scripts/generar-instalador.mjs`). No se edita a mano.
2. **Qué contiene hoy:** de los **61 scripts** numerados del 01 al 64 (sin 11, 35 ni 59), todos salvo los excluidos (`supabase/00_instalar_todo.sql`).
   **No contiene:** 11 (datos reales; no está en el repositorio), 15 (ya no hace nada), 21, 25 y 38 (programan tareas), 42 (cifrado del celular: necesita
   el secreto `ce_clave_celular` de Vault, que se crea aparte, y se ejecuta después del `00`; `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md`)
   y 57 (completa datos de una base en uso; en una vacía no haría nada).
   El número 35 **no existe** (reservado).
3. **Ejecutarlo una vez** en el SQL Editor o con `psql`, deteniéndose en el primer error:
   `psql "<cadena de conexión del rol postgres>" -v ON_ERROR_STOP=1 -f supabase/00_instalar_todo.sql` (la cadena está en
   Supabase → Connect; la forma general la muestra `docs/RESPALDOS.md`; la contraseña nunca se escribe en un
   archivo del repositorio). Versión de `psql` o de la CLI de Supabase usada hasta hoy: **no registrada** (las
   instalaciones se hicieron en el SQL Editor del panel). Al final debe dar `tablas_faltantes = 0` y
   `funciones_ok = true` (`scripts/generar-instalador.mjs`). Supabase puede avisar «Potential issues» por RLS; se
   elige «Run without RLS» (**por verificar** en la versión actual del panel).
4. **Ojo: el `00` instala más que producción.** Trae el **24** (tabla `pm_avisos` y columnas `avisos_*`), que en
   producción **no** está (evidencia del 7-dic-2026, `docs/datic/evidencias/produccion_conteos_2026-12-07.md`). El **37**
   (rol `ce_app`) tampoco estaba entonces; se ejecutó en producción el 27-dic-2026 (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9, paso 4). Para una copia fiel de
   producción no estorban (el aviso queda apagado: `supabase/24_avisos_planes.sql`; `ce_app` no puede iniciar sesión
   sin contraseña: `supabase/37_rol_aplicacion.sql`), pero **[Recomendación]** decidir antes si se quieren.
   **Instalar sin el 24 y el 37 (hallazgo I-8):** el generador no tiene una opción para eso (`scripts/generar-instalador.mjs`
   solo excluye 11, 15, 21, 25, 38 y 42). La forma posible hoy es ejecutar los scripts **uno por uno**, en el orden de
   `supabase/00_instalar_todo.sql`, saltando el 24 y el 37, con la verificación final de cada uno. Así está producción
   (sin 24 ni 37; evidencia de producción), pero ojo: los encabezados del 39 y del 40 dicen «Requiere: scripts 01 a 37»
   (`supabase/39_alinear_permisos_planes.sql`; `supabase/40_suscribir_y_autovalidacion.sql`) aunque en producción se
   ejecutaron sin el 37 con todas sus verificaciones en verdadero. Una
   instalación limpia así **no se ha probado** en Supabase. El generador tiene la opción `node scripts/generar-instalador.mjs --como-produccion`, que arma el instalador sin el 24 (desde el 28-dic-2026 trae el 37, ya ejecutado en producción; `scripts/generar-instalador.mjs:9-16`, `:35-38`; probada en PostgreSQL con `tests/instalar-como-produccion.test.mjs`); el ensayo en un proyecto vacío sigue pendiente (`LIMITACIONES_Y_PENDIENTES.md` L-56).
5. **Datos iniciales:** el 02 carga solo los catálogos de entes y dependencias (`supabase/00_instalar_todo.sql`). Los
   datos reales vienen de la migración (sección 5), nunca del repositorio.

Antecedente probado: en `control-entes-prueba` se instaló el `00` (versión de entonces, 01 a 24) con 0 tablas faltantes
y `funciones_ok` en verdadero (resumido en `docs/datic/DOCUMENTO_DATIC.md`). Con los scripts 25 a 54 incluidos **no se ha repetido** la
instalación desde cero en Supabase; las pruebas automáticas sí instalan el `00` en PGlite (`tests/instalador.test.cjs`;
ver `CALIDAD_Y_PRUEBAS.md`).

### 3.3 Depósitos de archivos (Storage)

Los crea el propio `00`; no hay que crearlos a mano:

| Depósito     | Privado | Límite por archivo | Tipos                       | Fuente                                  |
| ------------ | ------- | ------------------ | --------------------------- | --------------------------------------- |
| `soportes`   | Sí      | 10 MB              | PDF                         | `supabase/01_schema.sql`                |
| `respaldos`  | Sí      | 50 MB              | gzip, JSON                  | `supabase/17_respaldos_y_monitoreo.sql` |
| `archivo`    | Sí      | 50 MB              | varios (lista en el script) | `supabase/20_norma_cgsc_y_memoria.sql`  |
| `plantillas` | Sí      | 5 MB               | Word (.docx)                | `supabase/30_proyectar_respuesta.sql`   |

Las 13 políticas de `storage.objects` vienen en los scripts (evidencia de producción: 13 en producción y 13 en el `00`).

### 3.4 Autenticación (panel de Supabase)

1. **URL Configuration:** Site URL y Redirect URLs con la dirección publicada de la app (`docs/DESPLIEGUE.md`).
   Al cambiar de dirección: agregar la nueva sin quitar la vieja, probar, y solo después cambiar la Site URL y
   `SITIO_URL`.
2. **MFA:** TOTP habilitado (`docs/DESPLIEGUE.md`). El Super administrador está obligado a activarlo.
3. **SMTP:** configurar el correo institucional; el correo por defecto de Supabase solo permite unos pocos envíos por
   hora (`docs/DESPLIEGUE.md`). Traducir las plantillas «Invite user» y «Reset password» (misma fuente).
4. **Firma de los tokens:** producción y prueba firman con una clave asimétrica ES256 publicada en JWKS
   (`backend/.env.example`). En una instalación nueva: **por verificar** cómo se configura.
5. **Registro público (sign up): apagarlo.** Las cuentas se crean **solo por invitación** desde Gestión de cuentas; la app
   no tiene pantalla de registro (`SEGURIDAD.md` §1.1). En producción y en `control-entes-prueba` está cerrado
   (`GOBIERNO_Y_OPERACION.md` §6.1; salidas en `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Notas
   posteriores»). En una instalación nueva:
   - **Paso:** panel → Authentication → Sign In / Providers → «Allow new users to sign up» **apagado**; dejar «Confirm
     email» encendido y la vinculación manual y el ingreso anónimo apagados (así quedó producción).
   - **Verificación:** `GET https://<proyecto>.supabase.co/auth/v1/settings` con la clave publicable debe devolver
     `"disable_signup": true`; un intento de registro con un correo ficticio debe responder **HTTP 422** con el código
     `signup_disabled`. Después, invitar una cuenta de prueba y comprobar que
     llega con `invited_at` y con el perfil **inactivo** (así se comprobó en prueba con «Send invitation»
     del panel). Que «invitar» y «preparar» de `gestion-cuentas` funcionen con el registro cerrado: **por verificar** con
     un caso de prueba (la invitación del panel sí funcionó; `supabase/45_cuentas_nuevas_inactivas.sql`).
   - **Segunda barrera:** el script 45, incluido en el `00`: toda cuenta nueva nace **inactiva** y sin rol
     (`supabase/45_cuentas_nuevas_inactivas.sql`) hasta que el Super administrador la active; más la revisión
     periódica de cuentas (`GOBIERNO_Y_OPERACION.md` §6).
6. **Valores que faltan por anotar** (hallazgo I-7): duración del token, mínimo de contraseña del servidor (la app pide 10
   caracteres con letras y números, `frontend/src/dominio/seguridad.ts`) y límites de intentos: **por verificar** con
   una lectura del panel de producción (`LIMITACIONES_Y_PENDIENTES.md` L-55).

### 3.5 Funciones del servidor (Edge Functions)

| Función           | Verificación JWT del panel                                         | Secretos que lee (además de `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, que pone Supabase) | Fuente                                                              |
| ----------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `respaldo`        | **Apagada** (valida por su cuenta)                                 | `RESUMEN_CLAVE`, `RESPALDO_CLAVE` (opcional: cifra la copia)                                 | `docs/RESPALDOS.md`; `supabase/functions/respaldo/index.ts`         |
| `gestion-cuentas` | **Apagada** (la función valida la sesión con `auth.getUser`) | `SITIO_URL`                                                                                  | `supabase/functions/gestion-cuentas/index.ts`                       |
| `resumen-semanal` | **Apagada**                                                        | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL`                                       | `docs/DESPLIEGUE.md`; `supabase/functions/resumen-semanal/index.ts` |
| `avisos-planes`   | **Apagada**                                                        | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL`                                       | `docs/DESPLIEGUE.md`; `supabase/functions/avisos-planes/index.ts`   |

Despliegue: con la CLI (`supabase functions deploy <nombre>`) o pegando el código en el editor del panel; las que tienen dos archivos
(`gestion-cuentas`, `respaldo` y `avisos-planes`) se unen antes en uno solo con
`node scripts/funcion-para-pegar.mjs <función>` (queda en `build/funciones/<función>/index.ts`)
(`docs/DESPLIEGUE.md`). **[Recomendación]** descargar antes la versión desplegada, como se hizo en
producción.

### 3.6 Tareas programadas

1. Crear en **Vault** (desde el panel, no con SQL, para que el valor no quede en el historial) `ce_proyecto_url` y
   `ce_resumen_clave` (el mismo texto de `RESUMEN_CLAVE`) (`docs/RESPALDOS.md`).
2. Ejecutar `supabase/21_programar_tareas_boveda.sql`: instala `pg_cron` y `pg_net`, programa la copia **diaria**
   (`0 4 * * *` UTC, activa) y el resumen semanal **desactivado**; si falta un secreto, se detiene sin cambiar nada
   (`supabase/21_programar_tareas_boveda.sql`). En un proyecto donde la tarea ya existe como
   semanal se usa el 38.
3. Cifrado del celular (producción lo tiene desde el 18-dic-2026: `docs/backend/EJECUCION_SCRIPT_42.md`): crear en Vault `ce_clave_celular` y ejecutar
   `supabase/42_cifrado_celular.sql` (`docs/backend/SCRIPT_42_CIFRADO_CELULAR.md`).
4. Opcional y apagado: `24` + `25` para el aviso diario de planes (`docs/DESPLIEGUE.md`). Activarlo exige la
   autorización del piloto y los secretos SMTP.
5. En la app (admin): Configuración → «Crear copia ahora» y comprobar que aparece (`docs/RESPALDOS.md`).

### 3.7 Construir y publicar las interfaces

**Hoy (GitHub Pages):** solo a mano, con `node scripts/publicar-pages.mjs` o Actions → «Publicar en GitHub Pages». La
tarea corre todas las pruebas en UTC y America/Bogota, construye la 2.6.2 en la raíz, la 3.0 institucional en `/v3/`
y la demo con datos ficticios en `/prueba/`, y el script verifica el sitio después
(`scripts/publicar-pages.mjs`; `.github/workflows/publicar.yml`; `docs/DESPLIEGUE.md`).

**En otro servidor web (cualquier hosting estático con HTTPS):**

| Interfaz | Comandos                                                                                                                                                                             | Resultado                             | Fuente                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------ |
| 2.6.2    | `npm ci` y `node scripts/build.mjs --variante institucional` (con `configuracion.json` ya apuntando al servidor nuevo)                                                               | `dist/institucional/` con `config.js` | `.github/workflows/publicar.yml`; `docs/DESPLIEGUE.md` |
| 3.0      | En `frontend/`: `npm ci`; variables `VITE_VARIANTE=institucional`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_REMITENTE`; `npm run build`; copiar `dist/` a la ruta `/v3/` | `frontend/dist/`                      | `.github/workflows/publicar.yml`                       |

La 3.0 se construye con rutas relativas (`base: './'`) para poder publicarse en una subcarpeta sin reconstruir
(`frontend/vite.config.ts`); la variante institucional enlaza la app de prueba en la carpeta hermana
`../prueba/`. Servirla en otra ruta: **no probado** (solo se ha publicado en `/v3/`).

Al publicar una versión nueva de la 2.6.2 se cambia `version` en `package.json` y `CACHE` en `public/sw.js` para que los
celulares la descarguen (`docs/DESPLIEGUE.md`).

### 3.8 Backend (opcional; hoy no da servicio)

Docker: `docker pull ghcr.io/seguimiento-control-entes-cali/control-entes/backend:sha-XXXXXXX` y `docker run` con un
archivo de variables fuera del repositorio (`docs/backend/INSTALACION_SERVIDOR.md`). La imagen usa bases fijadas
por **digest**, corre como usuario sin privilegios `ce`,
expone el puerto 8000 con chequeo `/salud` y se publica en `ghcr.io` solo en envíos a `main`. El paquete está publicado y
**pide credencial para descargarse** (token de solo lectura o volverlo público, a elegir con DATIC). Arranca un proceso por defecto: para
240 usuarios a la vez se usan `CE_PROCESOS=2` y `CE_BD_POOL_MAX=20` (`docs/backend/INSTALACION_SERVIDOR.md` §4).

**No hay `docker-compose`** en el repositorio (búsqueda de archivos `*compose*`, sin resultados).
**[Recomendación]** agregar un `compose.yaml` con el backend, un proxy HTTPS y, solo
para ensayos, un PostgreSQL de prueba; para Supabase autoalojado, usar la distribución oficial de Supabase con Docker
(no está en este repositorio; **no probado**).

### 3.9 Primer ingreso: el primer Super administrador, las cuentas y los datos iniciales

Hallazgo C-1 de la auditoría del expediente. **No probado en una instalación nueva de punta a punta**; cada paso se apoya
en el código citado. En una base recién instalada **nadie puede administrar**: el disparador `on_auth_user_created` crea
el perfil de toda cuenta nueva con el rol por defecto `enlace` (`supabase/01_schema.sql`) e **inactivo**
desde el script 45, que el `00` ya incluye, y la función `gestion-cuentas` solo atiende a un `admin` activo con sesión `aal2`. Por eso el primer administrador se crea a mano, **una sola vez**.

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
   (`supabase/41_auditoria_oculta_celular.sql`; disparador `trg_audit_profiles`, `supabase/01_schema.sql`).
   Es la misma actualización (rol, dependencia y `activo`) que hacen las pruebas automáticas (`tests/cuentas-nuevas-45.test.mjs`):

   ```sql
   begin;
   update public.profiles
      set rol = 'admin', activo = true, dependencia_id = null
    where lower(email) = lower('<correo-institucional>');
   -- Debe decir UPDATE 1. Si dice UPDATE 0, el correo no coincide: ROLLBACK y revisar el paso 2.
   select email, rol, activo from public.profiles where rol = 'admin';
   commit;
   ```

   Roles válidos: `admin`, `alcalde`, `secretario`, `enlace` y `control_interno` (`supabase/01_schema.sql`).

4. **Primer ingreso y código de verificación.** La persona entra a la 3.0 con su correo y contraseña. Sin código de dos
   pasos (`aal2`) la base **no** le reconoce el rol de administrador (`supabase/27_admin_exige_codigo.sql`) y la app
   la lleva a activar la verificación. Se activa con una app
   autenticadora; desde ese momento ya administra. Si pierde el celular: Authentication → Users → la persona → borrar su
   factor MFA y volver a activarlo. **[Recomendación]** crear desde el comienzo un
   **segundo** Super administrador de respaldo (por la app, paso 5) para no depender de una sola persona.
5. **Las demás cuentas, desde la app** (Cuentas y roles; solo la ve el Super administrador,
   `frontend/src/features/cuentas/PantallaCuentas.tsx`). Nada de esto se hace con SQL:
   - Cuentas de **secretario o director** de cada dependencia: «Preparar cuentas sin activar» (quedan bloqueadas y sin
     correo) y luego «Activar e invitar» una por una, o «Crear e invitar ya» (`PantallaCuentas.tsx`).
   - **Alcalde, Control Interno, enlaces** y otro Super administrador: «Invitar usuario» (`PantallaCuentas.tsx`).
   - La **dependencia** se asigna al invitar: es obligatoria para secretario y enlace, y si el nombre no existe en el
     catálogo la función la crea (`supabase/functions/gestion-cuentas/index.ts`). Para una cuenta que ya
     existe, el rol, la dependencia y el estado se cambian en «Otras cuentas», que escribe
     en `profiles` con la política que solo permite al administrador.
   - Con el registro público apagado (paso 5 de §3.4) no deberían aparecer cuentas que nadie pidió. Si aparece una
     **inactiva** como `enlace` en «Otras cuentas», solo se activa si se confirma quién es la persona (procedimiento en
     `GOBIERNO_Y_OPERACION.md` §6). Desplegar antes la versión de `gestion-cuentas` con la corrección de L-53 (`main`
     b86071c), que al activar una cuenta que no nació por invitación le reinicia la contraseña
     (`LIMITACIONES_Y_PENDIENTES.md` L-53).
6. **Datos iniciales.**
   - **Catálogos:** el `00` trae los entes de control y las dependencias del script 02 (`supabase/02_seed.sql`;
     `supabase/00_instalar_todo.sql`). Se revisan y completan en la app (Entes y Dependencias, solo el administrador
     escribe: `supabase/01_schema.sql`).
   - **Configuración:** días del semáforo rojo y correo disciplinario (`public.config`, `supabase/01_schema.sql`), en
     la pantalla Configuración.
   - **Histórico de requerimientos:** Configuración → «Cargar Excel de control»; se ve una vista previa antes de guardar
     (`frontend/src/features/configuracion/PantallaConfiguracion.tsx`; `docs/DESPLIEGUE.md`). Usa la
     función del script 16, que también deja al día el módulo operativo.
   - **Directorio de contactos:** el script 11 con los correos reales **no** está en el repositorio (`docs/DESPLIEGUE.md`);
     el directorio se diligencia en la app o se importa desde `datos_privados/`.
   - En una **migración** (no instalación nueva) los datos vienen de la copia (§5) y este paso 6 no se hace.
7. **Comprobar:** el administrador ve Cuentas y roles y Configuración; un usuario de prueba de cada rol entra y ve solo
   lo suyo; la pantalla Auditoría → «Verificar integridad» sale íntegra
   (`frontend/src/features/auditoria/PantallaAuditoria.tsx`).

---

## 4. Variables de entorno y secretos (solo nombres)

**Nunca** se escriben valores en el repositorio (`backend/.env.example`; `frontend/.env.example`). La única clave
que puede ir en el código es la **publicable** (`sb_publishable_…`), pública por diseño y protegida por RLS; la
construcción rechaza una `service_role`.

| Nombre                                                                                                                                                                                                                                  | Dónde se pone                                         | Para qué                                                                                    | ¿Secreto?                   | Fuente                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------ |
| `supabaseUrl`, `supabaseAnonKey`, `remitente`                                                                                                                                                                                           | `configuracion.json` (raíz) → `config.js` de la 2.6.2 | Dirección del proyecto, clave publicable y correo remitente que muestra la app              | No (pública)                | `configuracion.json`; `scripts/build.mjs`                                      |
| `VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`                                                                                                                                                                          | `frontend/.env.local` o el entorno de construcción    | Variante (`demo` o `institucional`) y conexión de la 3.0                                    | No (pública)                | `frontend/.env.example`; `frontend/src/main.tsx`                               |
| `VITE_REMITENTE`                                                                                                                                                                                                                        | Entorno de construcción de la 3.0                     | Correo remitente. **No figura en `frontend/.env.example`** (falta documentarlo ahí)         | No                          | `frontend/src/main.tsx`; `.github/workflows/publicar.yml`                      |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                                                                                                                                                                                             | Entorno de las Edge Functions (los pone Supabase)     | Conexión con privilegio de servicio                                                         | **Sí** (`service_role`)     | `supabase/functions/resumen-semanal/index.ts`                                  |
| `RESUMEN_CLAVE`                                                                                                                                                                                                                         | Secretos de las Edge Functions                        | Clave que deben traer las tareas programadas (`x-cron-clave`)                               | **Sí**                      | `supabase/functions/respaldo/index.ts`                                         |
| `SITIO_URL`                                                                                                                                                                                                                             | Secretos de las Edge Functions                        | Dirección a la que llevan los enlaces de los correos                                        | No, pero sensible           | `supabase/functions/gestion-cuentas/index.ts`                                  |
| `SMTP_USER`, `SMTP_PASS`                                                                                                                                                                                                                | Secretos de las Edge Functions                        | Cuenta de correo que envía resumen y avisos. **No configurados** (pendiente de DATIC)       | **Sí** (`SMTP_PASS`)        | `supabase/functions/resumen-semanal/index.ts`; `docs/datic/DOCUMENTO_DATIC.md` |
| `ce_proyecto_url`, `ce_resumen_clave`                                                                                                                                                                                                   | Vault de la base                                      | Dirección del proyecto y copia de `RESUMEN_CLAVE` para las tareas de `pg_cron`              | **Sí** (`ce_resumen_clave`) | `docs/RESPALDOS.md`                                                            |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESPALDO_CLAVE_CIFRADO`                                                                                                                                                                                   | Secretos de GitHub Actions                            | Copia externa: descargar y cifrar (frase de 20 caracteres o más)                            | **Sí**                      | `.github/workflows/copia-externa.yml`                                          |
| `CE_PRUEBA_URL`, `CE_PRUEBA_CLAVE_PUBLICABLE`                                                                                                                                                                                           | **Variables** (no secretos) de GitHub Actions         | Mantener activo el proyecto de prueba                                                       | No                          | `.github/workflows/mantener-activo.yml`                                        |
| `CE_URL`, `CE_CLAVE`                                                                                                                                                                                                                    | Entorno de `scripts/mantener-activo.mjs`              | Consultar otro proyecto (los pone el flujo)                                                 | No                          | `scripts/mantener-activo.mjs`                                                  |
| `CE_ENTORNO`, `CE_ORIGENES_PERMITIDOS`                                                                                                                                                                                                  | Entorno del backend                                   | Obligatorias: entorno y orígenes CORS                                                       | No                          | `backend/.env.example`                                                         |
| `CE_SUPABASE_URL`, `CE_SUPABASE_CLAVE_PUBLICABLE`                                                                                                                                                                                       | Entorno del backend                                   | Opcionales                                                                                  | No                          | `backend/.env.example`                                                         |
| `CE_BD_URL`                                                                                                                                                                                                                             | Entorno del backend                                   | Conexión con el rol `ce_app` (incluye su contraseña)                                        | **Sí**                      | `backend/.env.example`                                                         |
| `CE_NIVEL_REGISTRO`, `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`                                                                                                                                                                          | Entorno del backend                                   | Registro y verificación extra (esta última prohibida en producción)                         | No                          | `backend/.env.example`                                                         |
| `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`                                                                                                                                                                                                  | Entorno del backend                                   | Archivos (Storage) y funciones del servidor con el token del usuario (apagados por defecto) | No                          | `backend/.env.example`                                                         |
| `CE_AUTH_MODO`, `CE_AUTH_EMISOR`, `CE_AUTH_AUDIENCIA`, `CE_AUTH_JWKS_URL`, `CE_AUTH_ALGORITMOS`, `CE_AUTH_JWKS_INTERVALO_S`, `CE_AUTH_JWKS_MAX_EDAD_S`, `CE_AUTH_JWKS_ESPERA_MIN_S`, `CE_AUTH_TOLERANCIA_S`, `CE_AUTH_RESPALDO_CACHE_S` | Entorno del backend                                   | Validación del token (apagada por defecto)                                                  | No                          | `backend/.env.example`                                                         |
| `RESPALDO_CLAVE_CIFRADO` (al descifrar), contraseña del rol `postgres`                                                                                                                                                                  | Computador de quien restaura                          | Abrir la copia externa y ejecutar `restaurar.sql` con `psql`                                | **Sí**                      | `docs/RESPALDOS.md`                                                            |

No hay archivo `.env.example` en la raíz del repositorio (la 2.6.2 se configura con `configuracion.json`).

---

## 5. Migración segura de los datos del piloto

**Estado:** la restauración de datos se probó **dentro del mismo proyecto** (`docs/RESPALDOS.md`;
`scripts/restaurar-respaldo.mjs`). El traslado **a otro servidor** (cuentas con sus mismos identificadores y luego los
datos) está probado de punta a punta en PostgreSQL (PGlite) con datos ficticios, hacia un destino Supabase y hacia un
servidor propio sin Supabase (§5.2). Además, un ensayo automático borra una Supabase y la recupera en otra vacía, con datos,
cuentas y archivos ficticios, dentro de GitHub Actions (`docs/backend/ENSAYO_RECUPERACION.md`). El ensayo contra un proyecto real se hace
en el traslado con DATIC.

### 5.1 Qué hay que trasladar y con qué

| Qué                                                         | Herramienta del repositorio                                                                                                                                                                                                                                                                                 | Probado                                                                                                                                      | Fuente                                                                                            |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Datos de las 29 tablas (28 en producción, sin `pm_avisos`); `descargas` entra con el script 56 y la función `respaldo`, ya en producción (`LIMITACIONES_Y_PENDIENTES.md` L-60) | Copia formato 3 de la función `respaldo` → `node scripts/restaurar-respaldo.mjs <copia>` → `restaurar.sql` (una transacción; borra y vuelve a insertar; reajusta los contadores; compara conteos al final)                                                                                                  | Sí, en el **mismo** proyecto de prueba: huellas de datos y de auditoría idénticas antes y después                                            | `scripts/restaurar-respaldo.mjs`; `docs/datic/DOCUMENTO_DATIC.md`; `docs/RESPALDOS.md`            |
| Archivos de `soportes` y `archivo`                          | ZIP de Configuración («Descargar archivos») o la copia externa → `node scripts/restaurar-archivos.mjs <carpeta> --url … ` (comprueba la huella SHA-256 de cada archivo antes de subirlo)                                                                                                                    | Sí, con 25 PDF ficticios en una Supabase nueva (`docs/backend/ENSAYO_RECUPERACION.md`); con archivos reales, por verificar                                                                         | `scripts/restaurar-archivos.mjs`; `docs/RESPALDOS.md`                                             |
| Plantillas de oficio (`plantillas`)                         | **Ninguna**: no están en la copia de datos, ni en el ZIP, ni en la copia externa (solo `soportes` y `archivo`)                                                                                                                                                                                              | —                                                                                                                                            | `scripts/copia-externa.mjs`; `frontend/src/dominio/respaldo-archivos.ts`                          |
| Cuentas de acceso (`auth.users`, identidades, factores MFA) | `scripts/trasladar-cuentas/`: `exportar.sql` (origen) → `armar-importar.mjs` → `importar.sql` (destino, **antes** de los datos) → `verificar.sql` (origen y destino). Conserva `uuid`, huella bcrypt de la contraseña y segundo factor (§5.2). La copia de datos no incluye contraseñas ni usuarios de Auth | Sí, en PostgreSQL (PGlite) con cuentas ficticias, hacia Supabase y hacia un servidor propio; contra un proyecto real: en el ensayo con DATIC | `tests/trasladar-cuentas.test.mjs`; `scripts/trasladar-cuentas/importar.sql`; `docs/RESPALDOS.md` |
| Copias antiguas del depósito `respaldos`                    | Ninguna específica (la copia externa solo toma la más reciente)                                                                                                                                                                                                                                             | —                                                                                                                                            | `scripts/copia-externa.mjs`                                                                       |

### 5.2 Las cuentas: se trasladan con sus mismos identificadores

**El problema.** `profiles.id` es la llave de `auth.users` con borrado en cascada (`supabase/01_schema.sql`) y el
perfil lo crea el disparador `on_auth_user_created` al dar de alta la cuenta (`supabase/01_schema.sql`; versión
vigente en `supabase/45_cuentas_nuevas_inactivas.sql`, que la deja inactiva). Además, 17 columnas guardan el `uuid` de quien
actuó y la auditoría guarda ese `uuid` como texto dentro de la huella SHA-256 de cada fila
(`supabase/01_schema.sql`; `supabase/41_auditoria_oculta_celular.sql`). Si las cuentas se recrean por
invitación (`supabase/functions/gestion-cuentas/index.ts`), nacen con `uuid` nuevos: los perfiles restaurados quedan sin
cuenta, las cuentas nuevas sin perfil y todas las autorías huérfanas; y reescribir los `uuid` en `audit_log` rompería la
cadena. Por eso las cuentas **se trasladan** o, si el origen ya no existe, **se recrean con su mismo `uuid`**
(`recrear-desde-copia.mjs`, abajo); nunca por invitación.

**Inventario de lo que apunta a una persona** (fuente: `supabase/huella_esquema.json` y los scripts):

| Tipo                     | Columnas                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Llave                    | `profiles.id` → `auth.users(id)`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `uuid` de autoría (17)   | `accesos.user_id`, `alertas_log.enviado_por`, `archivo_documentos.subido_por` y `eliminado_por`, `directorio.updated_by`, `informes.generado_por`, `notificaciones.enviado_por`, `pm_avances.reportado_por` y `revisado_por`, `pm_hallazgos.formulacion_enviado_uid`, `pm_informes_avance.created_by`, `pm_planes.created_by` y `suscripcion_registrada_uid`, `pm_prorrogas.created_by`, `pm_restauraciones.restaurado_por`, `pm_traslados.created_by`, `requerimientos.created_by` |
| `uuid` como texto        | `audit_log.usuario` (`auth.uid()::text` o `'sistema'`; entra en la huella de la fila)                                                                                                                                                                                                                                                                                                                                                                                               |
| `uuid` fuera de `public` | `storage.objects.owner` (lo usan las políticas y funciones de archivos de los scripts 46 y 47); `auth.mfa_factors.user_id` (lo lee `current_rol()`, script 27)                                                                                                                                                                                                                                                                                                                      |
| Correo (no `uuid`)       | `cuentas_eventos.actor`, `eventos_sistema.usuario`, `tema_manual.usuario` y `cruce_revision.usuario`, `pm_hallazgos.formulacion_enviado_por` y `formulacion_revisado_por`: siguen valiendo mientras el correo no cambie. `historico_cargas.usuario` y `pm_acciones.daci_por` son texto libre                                                                                                                                                                                        |

**El método.** Es el que Supabase documenta: el esquema `auth` se puede migrar entre proyectos «incluidos los usuarios y
la huella (hash) de sus contraseñas», sin que nadie tenga que restablecer su contraseña
([guía oficial](https://supabase.com/docs/guides/troubleshooting/migrating-auth-users-between-projects)); las contraseñas
están en `auth.users.encrypted_password` y Supabase Auth usa bcrypt para toda contraseña nueva y lee bcrypt y Argon2
([guía de migración desde Auth0](https://supabase.com/docs/guides/platform/migrating-to-supabase/auth0)); y la restauración
oficial corre con `session_replication_role = replica` para no disparar los disparadores
([respaldo y restauración](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)). El
repositorio lo reduce a las tres tablas que la aplicación necesita, en `scripts/trasladar-cuentas/`:

| Archivo                           | Dónde                        | Qué hace                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `exportar.sql`                    | Origen, solo lectura         | Devuelve un JSON con `auth.users`, `auth.identities` y los factores **verificados** de `auth.mfa_factors`: mismo `uuid`, correo, huella bcrypt, confirmaciones, metadatos y semilla TOTP. No lleva sesiones, tokens de renovación, desafíos MFA ni códigos pendientes (se exportan vacíos).                                                                                                |
| `armar-importar.mjs`              | Computador de quien traslada | Valida el JSON (formato, conteos, cada factor con su cuenta) y lo pone en la plantilla `importar.sql`. No se conecta a ninguna base.                                                                                                                                                                                                                                                       |
| `importar.sql` (plantilla)        | Destino                      | En **una** transacción con `session_replication_role = replica`: inserta conservando `uuid` solo las columnas que existen en el destino y no son generadas; es idempotente; se detiene sin cambiar nada si hay una cuenta con el mismo correo y otro `uuid` (por ejemplo, creada por invitación), si el destino tiene cuentas que no vienen del origen o si se creó o cambió algún perfil. |
| `verificar.sql`                   | Origen y destino             | Una fila de conteos y huellas: cuentas, perfiles, perfiles sin cuenta, cuentas sin perfil, autorías (las 18 columnas) y autorías sin cuenta, factores, huellas de cuentas, factores y perfiles, y la cadena de auditoría.                                                                                                                                                                  |
| `esquema_minimo_sin_supabase.sql` | Servidor propio              | Las piezas de Supabase que la base necesita (roles, `auth.users`, `auth.mfa_factors`, `auth.uid()`, `auth.jwt()`, `storage`) para instalar el 00 e importar las cuentas sin Supabase.                                                                                                                                                                                                      |

**Si el proyecto de origen se perdió** y no se alcanzó a exportar las cuentas, la copia de datos trae los perfiles con el `uuid` y el
correo de cada persona. `recrear-desde-copia.mjs` crea con ellos las cuentas en el destino por la API de administración de Auth, con el mismo
`uuid`, sin contraseña y sin enviar correos; se detiene si el servidor devuelve otro identificador. Va en el mismo lugar que `importar.sql`:

```
node scripts/trasladar-cuentas/recrear-desde-copia.mjs <copia> --url https://<proyecto>.supabase.co
```

(llave de servicio en `SUPABASE_SERVICE_ROLE_KEY` y frase de la copia en `RESPALDO_CLAVE`). Se pierden la contraseña y el segundo
factor: cada persona usa «¿Olvidó su contraseña?» y el Super administrador inscribe de nuevo su verificación en dos pasos.

**El orden** (definido y probado): (1) base instalada y vacía en el destino, sin ninguna cuenta creada a mano ni por
invitación; (2) `importar.sql`: cuentas primero; (3) `restaurar.sql`: perfiles y datos; (4) `verificar.sql` en ambos
lados. Las cuentas van antes porque así nunca hay perfiles sin cuenta, y entre (2) y (3) las cuentas aún no tienen perfil,
de modo que `current_rol()` es nulo y nadie puede actuar (`supabase/36_rol_nulo_niega.sql`). El disparador
`on_auth_user_created` no corre durante la importación (modo `replica`); si corriera, crearía perfiles inactivos con rol
`enlace` que `importar.sql` detecta y deshace. El disparador `trg_profiles_activar_guard` del script 48 tampoco corre
durante la restauración, por la misma razón.

**Aceptación:** en el destino, 0 perfiles sin cuenta, 0 cuentas sin perfil, 0 huellas distintas y 0 eslabones rotos, y la
fila de `verificar.sql` **idéntica** a la del origen (mismas huellas de cuentas, factores y perfiles, mismas autorías y la
misma cantidad de autorías sin cuenta, que en el origen es 0 salvo que se haya borrado alguna cuenta).

**Prueba.** `tests/trasladar-cuentas.test.mjs` (PostgreSQL real en PGlite, sin red, cuentas `@ficticio.test` con
contraseñas de ejemplo en bcrypt; se ejecuta con las demás pruebas de PGlite, `tests/ejecutar-pruebas.cjs`) arma un origen
con un esquema `auth` que simula el de Supabase (columnas generadas, códigos pendientes, sesiones, factores TOTP),
perfiles con rol, actividad con autoría y auditoría; exporta; y traslada a tres destinos instalados desde cero con el 00:

- **A, Supabase** (con una columna de Auth que el origen no tiene): `uuid` idénticos, importar dos veces no cambia nada,
  la fila de `verificar.sql` es idéntica a la del origen, `verificar_cadena_auditoria()` íntegra con la sesión del
  administrador trasladado, cada contraseña de ejemplo valida contra su huella y una equivocada no, el vector de prueba
  público de bcrypt también valida, el administrador sigue necesitando su segundo factor y el de Control Interno viajó.
- **B, servidor propio sin Supabase** (`esquema_minimo_sin_supabase.sql`): lo mismo, sin `auth.identities`.
- **C, caso negativo:** las cuentas se recrean con `uuid` nuevos. `importar.sql` se niega a mezclarlas; y si se restauran
  los datos sobre ellas, la verificación lo detecta (5 perfiles sin cuenta, 5 cuentas sin perfil, todas las autorías
  huérfanas) y la prueba demuestra que reescribir el `uuid` en `audit_log` cambiaría la huella de la fila.
- **D, cada guarda por separado:** `importar.sql` se detiene sin cambiar nada si el destino tiene el mismo `uuid` con otro
  correo, una cuenta que no viene del origen, una cuenta con otra huella de contraseña o un factor del mismo identificador
  sin verificar; si un disparador crea perfiles aun en modo `replica`; y si el archivo trae conteos que no cuadran. Tras
  importar, `session_replication_role` vuelve a `origin`. `armar-importar.mjs` rechaza un factor de una cuenta que no viene
  en el archivo, y los metadatos con `$cuentas$`, comillas o `$$` llegan iguales.

Resultado en UTC y en America/Bogota: 93 verificaciones correctas. La prueba falla si se quita el modo `replica` de
`importar.sql` o se deja fuera de la transacción, si se quita cualquiera de sus guardas, si `verificar.sql` deja de
incluir una columna de autoría o si la exportación cambia los `uuid`, lleva factores sin verificar o códigos pendientes.

**Lo que solo se puede comprobar con un proyecto real** (en el ensayo del traslado con DATIC): las columnas exactas de
`auth.users`, `auth.identities` y `auth.mfa_factors` de la versión de Auth del destino (la importación se adapta a las que
existan); que el usuario del SQL Editor o de `psql` pueda insertar en `auth` con `session_replication_role = replica` en
la versión de Supabase de ese momento; si Auth tiene disparadores propios en esas tablas que el modo `replica` omitiría;
y si la semilla TOTP se guarda cifrada con una llave del proyecto de origen (si los códigos no sirven en el destino, la
persona registra su segundo factor de nuevo; «Activar» en Gestión de cuentas quita los factores,
`supabase/functions/gestion-cuentas/index.ts`).

**Manejo del archivo exportado.** El JSON y el `importar-listo.sql` son **secretos**: traen la huella de cada contraseña y
la semilla TOTP de cada segundo factor (con la semilla se generan los códigos de esa persona). Viven solo en el computador
de quien traslada (`datos_privados/` o una carpeta cifrada), no se envían por correo ni por chat y se borran al terminar;
`.gitignore` excluye `cuentas_*.json` e `importar-listo*.sql`.

**Sesiones.** No se trasladan: todos vuelven a ingresar en el destino. Si el destino tiene otras claves de firma, los
tokens del origen dejan de valer (guía oficial citada arriba; §7).

#### Servidor propio sin Supabase (PostgreSQL + `backend/`)

La base sigue necesitando `auth.users` (llave de los perfiles), `auth.mfa_factors` (segundo factor en `current_rol()`),
`auth.uid()` y `auth.jwt()` (políticas y funciones) y `storage.objects` (políticas de archivos). `esquema_minimo_sin_supabase.sql`
las crea con los mismos nombres; `auth.uid()` lee las mismas variables que el backend fija en cada transacción
(`backend/src/control_entes/core/contexto_bd.py`). Con eso el 00 instala, `importar.sql` deja las cuentas con sus
mismos `uuid` y huellas bcrypt (caso B de la prueba) y la verificación es idéntica al origen.

Lo que falta es **quién valida la contraseña y emite el token**. Hoy el backend **no** emite tokens: solo verifica los de
Supabase con sus claves públicas (JWKS) (`backend/src/control_entes/core/supabase_auth.py`; modos en
`core/auth_config.py`) y del token solo toma `sub`, `aal` y `exp`
(`core/sesion.py`). La 3.0 ingresa con el cliente de Supabase (`frontend/src/datos/supabase/index.ts`). **Diseño** (no implementado; requiere aprobación y su propia prueba):

1. **Ingreso** en el backend (correo y contraseña): compara con `encrypted_password` usando una librería bcrypt que acepte
   los prefijos `$2a$`/`$2b$`; rechaza cuentas con `banned_until` futuro o `deleted_at`; limita intentos por correo y por
   dirección (ya existe un limitador en `core/limite_frecuencia.py`). Solo un rol propio del servicio de ingreso lee
   `auth.users` y `auth.mfa_factors`; `ce_app` sigue sin acceso a `auth`.
2. **Segundo factor:** si la cuenta tiene factor verificado, pide el código TOTP (RFC 6238) y lo valida con
   `mfa_factors.secret`; solo entonces emite `aal2`, que es lo que exige `current_rol()` al administrador.
3. **Token:** firmado con una clave propia ES256 (el verificador solo admite ES256 y RS256, `core/auth_config.py`),
   con `sub` = `uuid` de la cuenta, `aal`, `exp`, `role = authenticated` y emisor y audiencia propios; la clave pública se
   publica como JWKS y el backend la usa con `CE_AUTH_MODO=jwks` y `CE_AUTH_JWKS_URL`: la verificación de hoy no cambia.
4. **Renovación y cierre de sesión:** tabla propia de sesiones y tokens de renovación (las de Supabase no se trasladan).
5. **Invitación, recuperación y bloqueo** por correo (SMTP de DATIC), en reemplazo de Supabase Auth y de la parte de Auth
   de `gestion-cuentas`; cada evento en `cuentas_eventos`.
6. **La 3.0:** cambiar el ingreso, el segundo factor y la recuperación del cliente de Supabase por llamadas al backend
   (las tres llamadas de `frontend/src/datos/supabase/index.ts` citadas arriba); el resto ya puede pasar por el backend en la conexión por grupos.

Alternativa sin código nuevo: Supabase autoalojado (opción B1, §2.2), donde Auth sigue siendo Supabase y aplica el
procedimiento de Supabase tal cual.

### 5.3 Procedimiento propuesto (ensayar primero en un servidor de prueba)

1. **Congelar:** anunciar la ventana y pedir que nadie use la app (o poner un aviso); la copia diaria puede perder hasta
   un día de trabajo (`docs/RESPALDOS.md`), así que la copia de la migración se hace **a mano** al cerrar la
   ventana: Configuración → «Crear copia ahora».
2. **Medir «antes»** en el origen con `tests/sql/verificar_respaldo.sql` (solo lectura: conteos y huellas, incluidos
   `huellas_distintas` y `eslabones_rotos`) (`docs/RESPALDOS.md`), la verificación de la cadena
   (`verificar_cadena_auditoria`, `frontend/src/datos/supabase/index.ts`), los conteos por tabla y
   `scripts/trasladar-cuentas/verificar.sql` (cuentas, perfiles, autorías y sus huellas; §5.2).
3. **Descargar** la copia de datos y el ZIP de archivos con su `MANIFIESTO.csv` (`docs/RESPALDOS.md`), y copiar
   a mano las plantillas de oficio del depósito `plantillas`.
4. **Instalar** la base vacía en el destino (sección 3.2) y verificar `tablas_faltantes = 0`. **No** crear ninguna cuenta en el
   destino (ni el primer Super administrador de §3.9): las cuentas llegan con el paso 5.
5. **Cuentas** (§5.2), **antes** de los datos: en el origen, `psql "<origen>" -At -f scripts/trasladar-cuentas/exportar.sql >
datos_privados/cuentas_AAAA-MM-DD.json` (archivo **secreto**); luego `node scripts/trasladar-cuentas/armar-importar.mjs
datos_privados/cuentas_AAAA-MM-DD.json --salida datos_privados/importar-listo.sql` y ejecutarlo en el destino con
   `psql --variable ON_ERROR_STOP=1`. Debe terminar con las mismas cuentas y `perfiles = 0` (los perfiles llegan en el paso 6).
6. **Datos:** `node scripts/restaurar-respaldo.mjs <copia>` y ejecutar `restaurar.sql` con `psql` en una sola
   transacción (`docs/RESPALDOS.md`). Si la copia es anterior al script 32, volver a ejecutar el 32 **después**
   de comparar las huellas.
7. **Archivos:** primero `restaurar-archivos.mjs <carpeta> --prueba` (solo verifica huellas) y luego la subida real
   (`docs/RESPALDOS.md`). **[Recomendación]** pasar la llave de servicio por la variable de entorno
   `SUPABASE_SERVICE_ROLE_KEY` (que el script acepta, `scripts/restaurar-archivos.mjs`) en lugar de `--clave`,
   para que no quede en el historial de la terminal. Los archivos subidos con la llave de servicio quedan con el dueño
   (`storage.objects.owner`) que Storage asigne a esa llave, no el de quien los subió (por verificar en el ensayo): los PDF
   ya ligados a un requerimiento o a un avance se siguen viendo, porque la política de lectura también los permite por el
   registro (`supabase/46_soportes_por_dependencia.sql`).
8. **Medir «después»** con las mismas consultas: las dos filas de `verificar_respaldo.sql` deben ser **idénticas**, con
   0 huellas distintas y 0 eslabones rotos (`docs/RESPALDOS.md`), y «Verificar archivos» en Configuración debe
   dar todas las huellas iguales. `scripts/trasladar-cuentas/verificar.sql` debe dar la misma fila que en el origen, con
   0 perfiles sin cuenta y 0 cuentas sin perfil (criterio de §5.2).
9. **Funciones, secretos y tareas** en el destino (secciones 3.5 y 3.6), y una copia de prueba con HTTP 200.
10. **Interfaces** reconstruidas apuntando al destino (sección 3.7) y Site URL / Redirect URLs del destino (3.4).
11. **Prueba con usuarios reales** de cada rol (ingreso, MFA, recuperación, un requerimiento y un plan) antes de abrir.
12. **Origen en solo lectura** y conservado hasta pasar el período acordado; luego rotar o revocar sus llaves (§7).

Volver atrás: mientras el origen no se haya modificado, basta con volver a publicar las interfaces apuntando a él.

---

## 6. Respaldos

| Respaldo                      | Frecuencia                                                                     | Dónde                                               | Conserva      | Cifrado                                             | Fuente                                                      |
| ----------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------- | ------------- | --------------------------------------------------- | ----------------------------------------------------------- |
| Copia de datos (formato 3)    | **Diaria**, 11:00 p. m. de Colombia (`0 4 * * *` UTC); copia diaria verificada | Depósito privado `respaldos` del **mismo** proyecto | **14** copias | No (depósito privado)                               | `supabase/functions/respaldo/index.ts`; `docs/RESPALDOS.md` |
| Copia externa                 | **Semanal**, lunes 7:00 a. m.                                                  | Artefacto de GitHub Actions                         | 90 días       | **AES-256-GCM** (`scripts/cifrar-copia.mjs`, PBKDF2 200.000 iteraciones) | `.github/workflows/copia-externa.yml`                       |
| Archivos (ZIP con manifiesto) | **A mano** desde Configuración (recomendado al menos mensual)                  | Donde lo guarde quien lo descarga                   | —             | No                                                  | `docs/RESPALDOS.md`                                         |

- La copia diaria vive en el mismo proyecto: protege de errores y borrados, **no de la pérdida del proyecto**; para eso
  está la copia externa (`docs/RESPALDOS.md`). El plan gratuito de Supabase no tiene copias propias.
- La copia externa falla y avisa por correo si la copia de datos más reciente tiene más de 3 días
  (`scripts/copia-externa.mjs`).
- **RPO** (cuánto se puede perder): hasta 1 día con la copia diaria (`docs/RESPALDOS.md`). **RTO** (en cuánto se
  recupera) y **simulacro periódico**: **no acordados**; pendientes con DATIC. El ensayo automático da el tiempo de máquina
  (10 a 13 segundos), no el RTO (`docs/backend/ENSAYO_RECUPERACION.md` §5).
- **Huecos conocidos:** el depósito `plantillas` no tiene respaldo (§5.1); la frase `RESPALDO_CLAVE_CIFRADO` debe
  guardarse fuera de GitHub o las copias no se pueden abrir (`.github/workflows/copia-externa.yml`); el último
  artefacto externo vive 90 días en un repositorio público (cifrado).

Restaurar desde la copia externa: descargar el artefacto, abrirlo con `scripts/cifrar-copia.mjs` (sirve
para las copias nuevas y las anteriores) y seguir `docs/RESPALDOS.md`.

---

## 7. Rotación de llaves después de la migración

**[Recomendación]** completa (no existe un procedimiento escrito en el repositorio; **no probado**). Principio: cada
llave del origen que haya salido del proyecto (en GitHub, en un computador, en un mensaje) se considera expuesta y se
reemplaza en el destino; el origen se revoca al final.

| Orden | Llave o secreto                                                    | Qué se hace                                                                                                                                                                                                                                    | Dónde vive                             |
| ----- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1     | Clave de **servicio** (`service_role` / secreta) del destino       | Generar propia del destino; nunca reutilizar la del origen. Actualizar el secreto de GitHub `SUPABASE_SERVICE_ROLE_KEY`.                                                                                                                       | Funciones (automática), GitHub Actions |
| 2     | Claves de **firma de tokens** (JWKS)                               | Las del destino; las sesiones del origen dejan de valer (todos ingresan de nuevo). Si se usa el backend: `CE_AUTH_JWKS_URL` y `CE_AUTH_EMISOR` (`backend/.env.example`).                                                                       | Auth del destino                       |
| 3     | Clave **publicable**                                               | La del destino en `configuracion.json`; reconstruir la 3.0 y la 2.6.2 y publicar.                                                                                                                                                              | `configuracion.json`, construcción     |
| 4     | `RESUMEN_CLAVE` y `ce_resumen_clave`                               | Un valor nuevo, **idéntico** en los dos lugares (si no coinciden, la tarea recibe 401, como pasó en prueba).                                                                                                                                   | Secretos de funciones y Vault          |
| 5     | `ce_proyecto_url`, `SITIO_URL`                                     | Dirección del destino.                                                                                                                                                                                                                         | Vault, secretos de funciones           |
| 6     | `SMTP_USER`, `SMTP_PASS`                                           | Los que entregue DATIC (hoy no existen).                                                                                                                                                                                                       | Secretos de funciones; SMTP de Auth    |
| 7     | Contraseña del rol `ce_app` (si se usa el backend) y de `postgres` | Nuevas, largas y aleatorias, solo en el entorno del servidor (`supabase/37_rol_aplicacion.sql`).                                                                                                                                               | Servidor                               |
| 8     | `RESPALDO_CLAVE_CIFRADO`                                           | Nueva para las copias siguientes; **conservar la vieja** hasta que venzan los artefactos cifrados con ella (90 días).                                                                                                                          | GitHub Actions y custodio              |
| 9     | Contraseñas de usuarios y MFA                                      | Se trasladan con su huella bcrypt y su segundo factor (§5.2): nadie tiene que cambiarlas. Opcional pedir cambio si la política de DATIC lo exige. Si algún código TOTP no sirve en el destino, la persona registra de nuevo su segundo factor. | Auth                                   |
| 10    | Origen                                                             | Quitar del origen las Redirect URLs, revocar sus claves de servicio y de firma, y pausarlo o borrarlo cuando DATIC lo autorice (borrar datos exige autorización expresa).                                                                      | Panel del origen                       |
| 11    | Variables de GitHub `CE_PRUEBA_*`                                  | Actualizar si cambia el proyecto de prueba.                                                                                                                                                                                                    | GitHub Actions                         |

---

## 8. Qué se necesita de DATIC

Coherente con `docs/datic/DOCUMENTO_DATIC.md`; aquí, solo lo de instalación.

| #   | Necesidad                                                                                                                                                                                                                                                                                           | Para qué                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 1   | Decisión de **dónde vive la producción** (A, B1 o B2)                                                                                                                                                                                                                                               | Todo lo demás depende de esto (hallazgo F-1)                                             |
| 1b  | Decisión sobre el **servidor del backend**: hoy corre provisional, en preproducción, en Render (`control-entes-backend-prueba`, Virginia, plan Starter, base de prueba y datos ficticios; despliegue automático desde `main` cuando las pruebas de GitHub terminan en verde; `ARQUITECTURA.md` §1). ¿Sigue ahí o pasa a servidores de la Alcaldía? | Pasar a datos reales y conectar la 3.0 (además, aviso de Ley 1581 antes de datos reales) |
| 2   | **Servidor** (si B1 o B2): sistema, CPU, memoria, disco, Docker; política de parches                                                                                                                                                                                                                | Alojar Supabase o el backend                                                             |
| 3   | **Dominio** institucional (por ejemplo un subdominio de `cali.gov.co`) y **certificado TLS**                                                                                                                                                                                                        | Publicar la app y la API con HTTPS                                                       |
| 4   | **Cuenta SMTP** institucional para envío                                                                                                                                                                                                                                                            | Invitaciones, recuperación de contraseña, resumen y avisos                               |
| 5   | **Custodio de secretos** y bóveda institucional                                                                                                                                                                                                                                                     | `service_role`, `RESUMEN_CLAVE`, `RESPALDO_CLAVE_CIFRADO`, `ce_app`                      |
| 6   | **RTO, RPO y simulacro** acordados; almacenamiento institucional para la copia externa                                                                                                                                                                                                              | Continuidad                                                                              |
| 7   | **Monitoreo** y conservación de registros                                                                                                                                                                                                                                                           | Operación                                                                                |
| 8   | Política de **contraseñas y MFA** (hoy 10 caracteres con letras y números, `frontend/src/dominio/seguridad.ts`)                                                                                                                                                                                     | Confirmar o ajustar                                                                      |
| 9   | **Directorio activo / inicio de sesión único**: **no está integrado**; la app usa cuentas propias de Supabase Auth con correo `@cali.gov.co` (`supabase/functions/gestion-cuentas/index.ts`)                                                                                                        | Decidir si se integra (no hay código para ello)                                          |
| 10  | Ventana de mantenimiento y responsable de soporte                                                                                                                                                                                                                                                   | Hacer la migración y atender incidentes                                                  |
| 11  | Salida a internet del servidor (o proxy) si se mantienen GitHub Actions, `ghcr.io` o librerías de `deno.land`                                                                                                                                                                                       | Construir, descargar imágenes y enviar correo (`docs/backend/INSTALACION_SERVIDOR.md`)   |
| 12  | **Cuentas institucionales** para administrar la organización de GitHub y el proyecto de Supabase (hoy dependen de la cuenta de la responsable), con al menos dos administradores                                                                                                                    | Traspaso descrito en `GOBIERNO_Y_OPERACION.md` §9 (hallazgo I-10)                        |
| 13  | Si se elige **B1**: aceptar el cambio de código que permita direcciones propias en la 3.0, los scripts y el backend (§2.2; `LIMITACIONES_Y_PENDIENTES.md` L-54)                                                                                                                                     | Que la app arranque con un Supabase en dominio de la Alcaldía                            |

## 9. Por verificar

1. Instalación completa desde cero con los scripts 25 a 53 en un Supabase vacío (solo se ha hecho en PGlite).
2. Supabase autoalojado: versión, cómo se configuran las claves de firma y el formato de la clave pública, y si
   `pg_cron`, `pg_net` y Vault vienen incluidos.
3. Traslado de cuentas (§5.2) contra un proyecto real: columnas de `auth` de esa versión, permiso para insertar en `auth`
   con `session_replication_role = replica`, disparadores propios de Auth y si la semilla TOTP viaja cifrada (probado en PGlite).
4. Restaurar archivos reales con `restaurar-archivos.mjs` en un proyecto real (con ficticios: `docs/backend/ENSAYO_RECUPERACION.md`).
5. Versión desplegada de `resumen-semanal` en producción. (`gestion-cuentas`: la del repositorio, con «Verify JWT» apagado.)
6. Recursos del servidor para 240 usuarios a la vez con 100 veces el volumen de hoy (con ×100 el histórico completo no cumple) y repetir B-44 en el servidor definitivo (en el de prueba de Render ya se hizo, §12.1) (`docs/backend/PRUEBA_CARGA_B44.md`).
7. Que el paquete del backend esté publicado y visible en `ghcr.io`.
8. Servir la 3.0 fuera de la ruta `/v3/` (rutas relativas; no probado).
9. **Comprobado en el código (no es «por verificar», es un bloqueo):** la 3.0 institucional solo arranca con direcciones
   `https://<20 letras o números>.supabase.co` (`frontend/src/config/entorno.ts`); igual `scripts/mantener-activo.mjs`,
   `scripts/copia-externa.mjs` y el backend. Para B1 hace falta el cambio
   de §2.2 (L-54).
10. Primer Super administrador en una instalación nueva (§3.9): pasos escritos desde el código, **no ensayados** en un
    Supabase vacío.
11. Valores de Supabase Auth en producción (§3.4 punto 6; L-55).
