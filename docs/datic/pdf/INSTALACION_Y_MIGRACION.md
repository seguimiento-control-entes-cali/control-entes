# Instalación y migración · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Explica cómo instalar la aplicación desde cero, qué
variables y secretos necesita (solo nombres), las opciones de alojamiento, cómo trasladar los datos sin perder nada, y los
respaldos.

## 1. Qué se instala

| Pieza                  | Qué es                                                                                  | Dónde vive hoy                               |
| ---------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------- |
| Interfaz 3.0           | React + TypeScript; archivos estáticos (PWA)                                            | GitHub Pages, ruta `/v3/`                    |
| Base de datos          | PostgreSQL con RLS, funciones, disparadores y auditoría encadenada                      | Supabase                                     |
| Autenticación          | Contraseña, código de dos pasos (TOTP), invitaciones y recuperación por correo          | Supabase Auth                                |
| Archivos               | Depósitos privados `soportes`, `respaldos`, `archivo` y `plantillas`                    | Supabase Storage                             |
| Funciones del servidor | 4 Edge Functions (Deno) en producción: `respaldo`, `gestion-cuentas`, `resumen-semanal`, `avisos-requerimientos` | Supabase                                     |
| Tareas programadas     | `pg_cron` + `pg_net` (copia diaria y aviso de vencimiento) y GitHub Actions (mantener activo, copia externa) | Supabase y GitHub                            |
| Backend                | FastAPI en contenedor                                                                   | Render (real y de ensayos); imagen en `ghcr.io` |

La 3.0 no depende del backend para funcionar: los grupos encendidos (hoy lectura y requerimientos) pasan por el servidor
propio y, si este falla, la 3.0 vuelve sola a hablar con Supabase desde el navegador.

## 2. Opciones de alojamiento y requisitos

| Opción                                      | Requisitos                                                                                                                                                                                        | Estado                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| **A · Supabase en la nube** (como hoy)      | Ninguno propio; plan de pago de Supabase (copias del proveedor)                                                                                                                                   | **En uso**                 |
| **B1 · Supabase autoalojado**               | Servidor con Docker, dominio y TLS, PostgreSQL 17, los componentes de §2.1, correo SMTP. Los datos son pequeños: una copia completa pesa 352 a 414 KB                                             | Opción                     |
| **B2 · PostgreSQL propio + backend propio** | Servidor Linux con Docker, proxy HTTPS y PostgreSQL. Para **240 usuarios a la vez** (meta): 2 procesos del backend y 20 conexiones por proceso cumplieron con los datos de hoy y con 10 veces más | Opción; backend construido |

### 2.1 Componentes de Supabase que la aplicación usa

PostgreSQL con `pgcrypto`; Auth (contraseña, TOTP, nivel `aal2`, invitaciones, recuperación); Data API (tablas y funciones
RPC); Storage (4 depósitos privados, URL firmadas); Edge Functions; `pg_cron` y `pg_net`; Vault (bóveda de secretos).
**Realtime no se usa.**

## 3. Instalación desde cero (paso a paso)

Orden pensado para una base vacía. El instalador se probó en el proyecto de prueba de Supabase y se prueba en cada cambio en
PostgreSQL real (PGlite).

### 3.1 Antes de empezar

Proyecto de Supabase vacío con PostgreSQL 17, panel en inglés (la traducción automática del navegador lo rompe), repositorio
clonado y Node 22.

### 3.2 Base de datos

1. `node scripts/generar-instalador.mjs` une los scripts numerados en `supabase/00_instalar_todo.sql`, en **una sola
   transacción** (si algo falla, no queda nada a medias). No se edita a mano.
2. Ejecutarlo una vez en el SQL Editor o con
   `psql "<cadena del rol postgres>" -v ON_ERROR_STOP=1 -f supabase/00_instalar_todo.sql`. Debe terminar con
   `tablas_faltantes = 0` y `funciones_ok = true`.
3. El `00` trae el script 24 (avisos de planes), que producción no tiene a propósito; para una copia fiel de producción,
   `node scripts/generar-instalador.mjs --como-produccion` arma el mismo instalador sin el 24 (el 37, rol del backend, sí
   va: ya está en producción). El `00` deja fuera a propósito el 11 (datos reales), el 15, el 21, el 25 y el 38 (tareas
   programadas, §3.6), el 42 (cifrado del celular: se ejecuta después de crear `ce_clave_celular` en Vault) y el 57
   (completa datos de una base en uso).
4. Datos iniciales: el `00` carga solo los catálogos de entes y dependencias. Los datos reales vienen de la migración (§5),
   nunca del repositorio.

### 3.3 Depósitos de archivos

Los crea el propio `00`, privados y con sus 13 políticas: `soportes` (PDF, 10 MB), `respaldos` (50 MB), `archivo` (50 MB) y
`plantillas` (Word, 5 MB).

### 3.4 Autenticación (panel de Supabase)

1. **URL Configuration:** Site URL y Redirect URLs con la dirección publicada de la app.
2. **MFA:** TOTP habilitado; el Super administrador está obligado a activarlo.
3. **SMTP:** correo institucional (el de Supabase solo permite unos pocos envíos por hora); plantillas en español.
4. **Registro público: apagado** («Allow new users to sign up» apagado). Verificación: `/auth/v1/settings` debe devolver
   `"disable_signup": true` y un registro de prueba debe responder HTTP 422 `signup_disabled`. Las cuentas se crean solo
   por invitación, y toda cuenta nueva nace inactiva.

### 3.5 Funciones del servidor (Edge Functions)

| Función           | Verificación JWT del panel               | Secretos que lee                                             |
| ----------------- | ---------------------------------------- | ------------------------------------------------------------ |
| `respaldo`        | Apagada (valida por su cuenta)           | `RESUMEN_CLAVE`, `RESPALDO_CLAVE` (opcional: cifra la copia) |
| `gestion-cuentas` | Apagada (valida la sesión por su cuenta) | `SITIO_URL`                                                  |
| `resumen-semanal` | Apagada                                  | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL`       |
| `avisos-requerimientos` | Apagada (valida la clave o la sesión por su cuenta) | `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL` |

Se despliegan con la CLI de Supabase o pegando el código en el panel. `gestion-cuentas` y `respaldo` tienen dos archivos:
para pegarlas se genera uno solo con `node scripts/funcion-para-pegar.mjs <función>`.

### 3.6 Tareas programadas

Crear en Vault `ce_proyecto_url` y `ce_resumen_clave`; ejecutar `supabase/21_programar_tareas_boveda.sql` (copia diaria
activa y resumen semanal desactivado; si falta un secreto, se detiene sin cambiar nada). Comprobar con «Crear copia ahora»
en Configuración. El aviso de vencimiento de requerimientos se programa aparte con `supabase/67_programar_avisos_requerimientos.sql`
(lunes a viernes, 8:00 a. m.; la tarea nace apagada) y se enciende en Configuración, con `SMTP_USER` y `SMTP_PASS` ya creados.

### 3.7 Construir y publicar la interfaz

Se publica con `node scripts/publicar-pages.mjs`, que corre todas las pruebas en UTC y America/Bogota,
publica la 3.0 en `/v3/` y la demo con datos ficticios en `/prueba/`, y verifica el sitio. En otro servidor web con HTTPS:
en `frontend/`, `npm ci`, variables `VITE_VARIANTE=institucional`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` y
`VITE_REMITENTE`, `npm run build` y copiar `dist/`.

### 3.8 Backend

Imagen Docker en `ghcr.io` (bases fijadas por huella, usuario sin privilegios, puerto 8000, chequeo `/salud`), con un
archivo de variables fuera del repositorio. El servidor descarga la imagen con una credencial de solo lectura del paquete. Para
240 usuarios a la vez se arranca con 2 procesos (`CE_PROCESOS=2`) y `CE_BD_POOL_MAX=20`. Hoy corre en Render, región Virginia, en dos
servicios: `control-entes-backend` atiende la base real, con los grupos **lectura** y **requerimientos** encendidos (planes y
sistema y cuentas, apagados); `control-entes-backend-prueba` queda para ensayos con la base de prueba. Si el servidor real
falla, la 3.0 vuelve sola a Supabase.

### 3.9 Primer ingreso: el primer Super administrador

En una base recién instalada nadie puede administrar (toda cuenta nace como `enlace` inactiva). Se hace una sola vez:

1. Crear el usuario en Auth desde el panel, preferiblemente por invitación, con el correo `@cali.gov.co`.
2. Darle el rol en el SQL Editor (rol `postgres`), dentro de una transacción:
   `update public.profiles set rol = 'admin', activo = true, dependencia_id = null where lower(email) = lower('<correo>');`
   (debe decir `UPDATE 1`). El cambio queda en la auditoría con actor «sistema».
3. Primer ingreso: la app lo lleva a activar el código de dos pasos; sin él la base no le reconoce el rol.
4. Las demás cuentas, desde la app (Cuentas y roles), nunca con SQL.
5. Datos iniciales: revisar catálogos, umbral del semáforo y correo disciplinario; cargar el Excel de control.
6. Comprobar: cada rol entra y ve solo lo suyo; «Verificar integridad» de la auditoría sale íntegra.

## 4. Variables de entorno y secretos (solo nombres)

| Nombre                                                                                    | Dónde                                        | ¿Secreto?                   |
| ----------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------- |
| `VITE_VARIANTE`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_REMITENTE`          | Construcción de la 3.0                       | No (pública)                |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`                                               | Entorno de las funciones (los pone Supabase) | **Sí**                      |
| `RESUMEN_CLAVE`, `SITIO_URL`, `SMTP_USER`, `SMTP_PASS`                                    | Secretos de las funciones                    | **Sí** (salvo `SITIO_URL`)  |
| `ce_proyecto_url`, `ce_resumen_clave`, `ce_clave_celular` (script 42) | Vault de la base | **Sí** (salvo `ce_proyecto_url`) |
| `SUPABASE_SERVICE_ROLE_KEY`, `RESPALDO_CLAVE_CIFRADO`                                     | Secretos de GitHub Actions                   | **Sí**                      |
| `CE_ENTORNO`, `CE_ORIGENES_PERMITIDOS`, `CE_SUPABASE_URL`, `CE_SUPABASE_CLAVE_PUBLICABLE` | Entorno del backend                          | No                          |
| `CE_BD_URL` (rol `ce_app`)                                                                | Entorno del backend                          | **Sí**                      |
| `CE_AUTH_*`, `CE_ALMACEN_MODO`, `CE_FUNCIONES_MODO`                                       | Entorno del backend (apagados por defecto)   | No                          |

Nunca se escriben valores en el repositorio; la única clave permitida en el código es la publicable.

## 5. Migración segura de los datos

**Estado:** la restauración de datos se probó **en el mismo proyecto de prueba** (huellas de datos y de auditoría idénticas
antes y después). El traslado **a otro servidor**, cuentas incluidas, está probado en PostgreSQL con datos ficticios y una base
que simula el esquema de autenticación, hacia Supabase y hacia un servidor propio.

### 5.1 Qué hay que trasladar y con qué

| Qué                                               | Herramienta                                                                                           | Probado                                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Datos de las tablas                               | Copia de la función `respaldo` → `scripts/restaurar-respaldo.mjs` → `restaurar.sql` (una transacción) | Sí, en el mismo proyecto                |
| Archivos de `soportes` y `archivo`                | ZIP con manifiesto o copia externa → `scripts/restaurar-archivos.mjs` (comprueba cada huella)         | Sí, por huella                          |
| Cuentas (`auth.users`, identidades, factores MFA) | `scripts/trasladar-cuentas/`: exportar → importar (antes de los datos) → verificar                    | Sí, en PostgreSQL con cuentas ficticias |

### 5.2 Las cuentas: se trasladan con sus mismos identificadores

Cada perfil usa el identificador (`uuid`) de su cuenta, 17 columnas guardan el `uuid` de quien actuó y la auditoría lo incluye
en la huella SHA-256 de cada fila. Si las cuentas se recrearan por invitación tendrían identificadores nuevos: los datos
quedarían huérfanos y la cadena de auditoría no se podría corregir. Por eso las cuentas **se trasladan, no se recrean**, con
el método que documenta Supabase (el esquema `auth` viaja con la huella (hash) de las contraseñas y nadie tiene que cambiarlas):

| Paso | Herramienta (`scripts/trasladar-cuentas/`)      | Qué hace                                                                                                                                                                  |
| ---- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `exportar.sql` (origen, solo lectura)           | Cuentas, identidades y segundos factores verificados, con su `uuid`, la huella bcrypt de la contraseña y la semilla TOTP. Sin sesiones ni tokens.                         |
| 2    | `armar-importar.mjs` + `importar.sql` (destino) | Inserta en una transacción conservando los `uuid`, sin disparar la creación automática de perfiles; idempotente; se detiene si encuentra cuentas creadas con otro `uuid`. |
| 3    | `restaurar.sql` (destino)                       | Perfiles y datos, con los mismos `uuid` de autoría.                                                                                                                       |
| 4    | `verificar.sql` (origen y destino)              | Misma fila en los dos lados: 0 perfiles sin cuenta, 0 cuentas sin perfil, 0 autorías huérfanas y cadena íntegra.                                                          |

**Prueba:** en PostgreSQL (PGlite) con cuentas ficticias, hacia un destino Supabase y hacia un servidor propio sin Supabase
(con un esquema mínimo que el repositorio incluye): mismos identificadores, contraseñas y segundo factor válidos, cadena de
auditoría íntegra y verificación idéntica al origen; el caso de cuentas recreadas con identificadores nuevos se detecta; cada guarda de la importación
se prueba por separado. 93 verificaciones correctas en las dos zonas horarias.

**Seguridad:** el archivo exportado es **secreto** (huellas de contraseñas y semillas TOTP): solo en el computador de quien
traslada, nunca en el repositorio ni por correo, y se borra al terminar.

### 5.3 Procedimiento (primero en un servidor de prueba)

1. Congelar el uso y hacer una copia al cerrar la ventana.
2. Medir «antes»: conteos, huellas, verificación de la cadena de auditoría y `verificar.sql` de cuentas.
3. Descargar la copia de datos, el ZIP de archivos con su manifiesto y las plantillas.
4. Instalar la base vacía en el destino (§3.2).
5. Trasladar las cuentas **antes** de los datos (§5.2); no crear ninguna cuenta en el destino antes de este paso.
6. Restaurar datos y archivos.
7. Medir «después»: mismos conteos, 0 huellas distintas, 0 eslabones rotos y la misma fila de `verificar.sql` que en el origen.
8. Configurar funciones, secretos, tareas y Auth; reconstruir la 3.0 apuntando al destino.
9. Probar con usuarios reales de cada rol antes de abrir; dejar el origen en solo lectura.

Volver atrás: mientras el origen no se haya modificado, basta con volver a publicar la interfaz apuntando a él.

## 6. Respaldos

| Respaldo                      | Frecuencia                          | Dónde                                   | Conserva                      |
| ----------------------------- | ----------------------------------- | --------------------------------------- | ----------------------------- |
| Copia de datos                | **Diaria**, 11:00 p. m. de Colombia | Depósito privado del **mismo** proyecto | 14 (cifrada con AES-256)      |
| Copia externa                 | **Semanal**, lunes 7:00 a. m.       | Artefacto de GitHub Actions             | 90 días (cifrada con AES-256) |
| Archivos (ZIP con manifiesto) | Desde Configuración                 | Donde lo guarde quien lo descarga       | —                             |

- La copia diaria protege de errores y borrados; la copia externa, guardada fuera de Supabase, protege el proyecto completo.
- **RPO:** hasta 1 día con la copia diaria.
