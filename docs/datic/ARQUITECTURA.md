# Arquitectura · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
Estado al 16 de diciembre de 2026.

Describe la aplicación tal como está en el repositorio (rama `main`). Cada afirmación lleva al lado el archivo de donde se
tomó; el detalle de líneas está en el «Anexo: evidencias». Lo que no se pudo comprobar dice «por verificar». Sustituye, para
DATIC, a `docs/ARQUITECTURA.md`, que describe solo la 2.x. El detalle de tablas está en `MODELO_DE_DATOS.md`.

## 1. Vista general

Control de Entes es una aplicación web instalable (PWA) que funciona en el navegador y habla directamente con
**Supabase** (PostgreSQL con RLS, autenticación, archivos y funciones de servidor). La **3.0 es la única interfaz en uso**;
la 2.6.2 está retirada y su dirección solo redirige a la 3.0:

- **3.0** (React + TypeScript, carpeta `frontend/`), publicada en `/v3/` de GitHub Pages (`.github/workflows/publicar.yml`,
  `cp -r dist ../dist/institucional/v3`). Es la versión que se entrega.
- **2.6.2** (JavaScript sin módulos, carpeta `src/`): **retirada desde el 20-nov-2026**. Se sigue
  construyendo en la raíz del sitio (`.github/workflows/publicar.yml` construye `dist/institucional` y publica esa
  carpeta), pero su `index.html` empieza con un script que redirige a `/v3/` con `location.replace` y conserva los
  enlaces de invitación y recuperación (`#access_token=…`); la salida de emergencia `?version=2` venció el 5-dic-2026
  (límite `2026-12-05T05:00:00Z`, `src/index.html`). El código queda en `src/` como referencia.

El **backend propio** (Python + FastAPI, carpeta `backend/`) está **construido y conectado a la 3.0 por grupos**. La 3.0
publicada trae la dirección del servidor propio `control-entes-backend` (`configuracion.json:5`) y le pregunta qué grupos
están encendidos (`GET /api/v1/interruptor`; vuelve a preguntar cada minuto, `frontend/src/datos/api/interruptor.ts:1-5`, `:38`). Hoy están
encendidos, completos (lectura y escritura), los grupos **«lectura»** (catálogos, auditoría, directorio, histórico,
actividad y cruces, `interruptor.ts:29-34`) y **«requerimientos»**: lo de esos grupos pasa por el servidor. Planes y
sistema y cuentas siguen directo a Supabase y se encienden uno por día hábil, cada uno tras revisar el anterior
(`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §3). **Vuelta sola a Supabase:** si el interruptor no responde, todo queda
apagado; si el servidor falla en una lectura, la 3.0 la repite directo en Supabase y apaga ese módulo en la pestaña por
5 minutos; una escritura sin respuesta no se repite sola y se le avisa al usuario (`frontend/src/datos/api/combinar.ts:1-9`,
`interruptor.ts:4-5`, `:40`). Cada vuelta queda en «Salud del sistema» (`combinar.ts:76-97`).

**Servidores propios del backend (provisionales).** Mientras DATIC decide dónde vive el backend
(P-15, `docs/backend/PREGUNTAS_ABIERTAS.md`), hay dos servicios web en **Render**, región Virginia (EE. UU.):
**`control-entes-backend`** (`https://control-entes-backend.onrender.com`), el que usa la 3.0, con la base de producción
por medio del rol `ce_app`, plan Starter y despliegue manual (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md`, paso 5); y el de
**ensayos**, `control-entes-backend-prueba` (`https://control-entes-backend-prueba.onrender.com`),
región **Virginia (EE. UU.)**, la misma región de Supabase (us-east-1), plan **Starter**, contenedor Docker con
despliegue automático desde `main`, configurado para hacerse solo cuando las pruebas de GitHub terminan en verde (`LIMITACIONES_Y_PENDIENTES.md` L-63); `/salud` muestra el commit que corre. Está en **preproducción**: apunta a la base
de **prueba** (`control-entes-prueba`) con **datos ficticios**; la 3.0 no lo usa. Comprobación de solo lectura al corte: `GET /salud/lista` → HTTP 200 `{"estado":"lista","base":"ok"}`. Es **provisional**: DATIC decide si sigue ahí o pasa a
servidores de la Alcaldía.

**Hosting:** la aplicación se publica en **GitHub Pages** (`.github/workflows/publicar.yml`, «Publicar en GitHub Pages»;
`scripts/publicar-pages.mjs`). **No se usa Vercel** ni otro hosting: no hay configuración de Vercel en el repositorio.
Dirección: `https://seguimiento-control-entes-cali.github.io/control-entes/`.

```mermaid
flowchart TB
    U["Usuario: funcionario de la Alcaldía<br/>roles admin, alcalde, control_interno, secretario, enlace"]

    subgraph NAV["Navegador (Chrome, Edge) · PWA instalable"]
        V3["App 3.0 · React 18 + TypeScript<br/>frontend/ · publicada en /v3/"]
        V2["App 2.6.2 · RETIRADA (20-nov-2026)<br/>src/ · la raíz solo redirige a /v3/"]
        SW["Service workers<br/>3.0: vite-plugin-pwa · 2.6.2: public/sw.js<br/>guardan solo la app, nunca datos"]
    end

    subgraph GH["GitHub (organización seguimiento-control-entes-cali)"]
        PAGES["GitHub Pages<br/>sitio estático: /, /v3/, /prueba/"]
        ACT["GitHub Actions<br/>pruebas · frontend · backend<br/>publicar (a mano) · mantener-activo (2 al día)<br/>copia-externa cifrada (lunes)"]
        GHCR["ghcr.io<br/>imagen del backend (solo en envíos a main)"]
    end

    subgraph SB["Supabase · plan gratuito · proyecto de producción (East US)"]
        AUTH["Supabase Auth<br/>correo + contraseña + TOTP (aal2)"]
        API["Data API (PostgREST)<br/>/rest/v1 · tablas, vistas y RPC"]
        PG[("PostgreSQL 17.11<br/>28 tablas con RLS · auditoría SHA-256<br/>(repositorio: 29, con la tabla pm_avisos del script 24)")]
        ST["Storage<br/>4 depósitos privados:<br/>soportes, archivo, respaldos, plantillas"]
        EF["Edge Functions (Deno)<br/>gestion-cuentas · respaldo<br/>resumen-semanal · avisos-planes"]
        CRON["pg_cron + pg_net<br/>respaldo diario 11:00 p. m.<br/>resumen-semanal desactivado"]
    end

    SMTP["Correo SMTP<br/>NO configurado<br/>(secretos SMTP_USER y SMTP_PASS pendientes)"]

    subgraph BK["Backend propio · PREPRODUCCIÓN en Render (Virginia) · la 3.0 NO lo usa aún"]
        FAPI["FastAPI 0.168 + uvicorn<br/>backend/ · Python 3.12 · asyncpg<br/>/api/v1: identidad, auditoría, catálogos, directorio,<br/>histórico, actividad, cruces, requerimientos,<br/>sistema, cuentas, planes"]
    end

    PRB[("Supabase · proyecto de PRUEBA<br/>control-entes-prueba · datos ficticios")]
    FAPI -- "hoy: rol ce_app (preproducción)" --> PRB
    RENDER["Render · contenedor desde backend/<br/>(despliegue automático<br/>con GitHub en verde)"]
    RENDER -- "despliega" --> FAPI

    U --> NAV
    PAGES -- "HTML, JS, CSS" --> NAV
    V3 -- "supabase-js 2.118.0 · HTTPS" --> AUTH
    V3 -- "supabase-js · JWT del usuario" --> API
    V3 -- "subir y descargar PDF" --> ST
    V3 -- "invocar con el JWT" --> EF
    V2 -- "supabase-js 2.45.4 (vendor/)" --> AUTH
    V2 --> API
    V2 --> ST
    V2 --> EF
    API --> PG
    AUTH --> PG
    ST --> PG
    EF -- "llave de servicio" --> PG
    EF -- "llave de servicio" --> ST
    CRON -- "net.http_post con clave de la bóveda" --> EF
    EF -. "envío de correo (sin configurar)" .-> SMTP
    ACT -- "publica" --> PAGES
    ACT -- "hoy_colombia() con clave publicable" --> API
    ACT -- "descarga copia y PDF, cifra AES-256" --> ST
    ACT -- "construye y publica imagen" --> GHCR
    V3 -. "conexión futura, por módulos" .-> FAPI
    FAPI -. "rol ce_app sin BYPASSRLS · set local role authenticated" .-> PG
    FAPI -. "valida el token con JWKS" .-> AUTH
    FAPI -. "archivos con el token del usuario<br/>(B-34, apagado por defecto)" .-> ST
    FAPI -. "reenvía con el token del usuario<br/>(B-37, apagado por defecto)" .-> EF
```

Fuentes del diagrama:

| Elemento                                                                             | Fuente                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.0 publicada en `/v3/`, app de prueba en `/prueba/`                                 | `.github/workflows/publicar.yml`                                                                                                                                                                                                                                                                                                                                                                      |
| Service worker 3.0: solo guarda la app; respuestas de Supabase nunca                 | `frontend/vite.config.ts`                                                                                                                                                                                                                                                                                                                                                                       |
| Service worker 2.6.2 (caché `control-entes-v21-datic`)                               | `public/sw.js`                                                                                                                                                                                                                                                                                                                                                                                                |
| supabase-js 2.118.0 (3.0) y 2.45.4 (2.6.2, servido desde `vendor/`)                  | `frontend/package-lock.json` (`node_modules/@supabase/supabase-js`), `vendor/web/LEEME.md`, `scripts/build.mjs`                                                                                                                                                                                                                                                                                            |
| Cliente único de Supabase en la 3.0 (con sesión persistente y renovación automática) | `frontend/src/datos/supabase/index.ts`                                                                                                                                                                                                                                                                                                                                                              |
| Ingreso con contraseña y segundo factor TOTP                                         | `frontend/src/datos/supabase/index.ts`; `current_rol()` exige `aal2` al admin (`supabase/27_admin_exige_codigo.sql`)                                                                                                                                                                                                                                                                          |
| 4 depósitos privados                                                                 | `supabase/01_schema.sql`, `17_respaldos_y_monitoreo.sql`, `20_norma_cgsc_y_memoria.sql`, `30_proyectar_respuesta.sql`                                                                                                                                                                                                                                                               |
| 4 Edge Functions                                                                     | `supabase/functions/*/index.ts` (encabezados)                                                                                                                                                                                                                                                                                                                                                               |
| Edge Functions usan la llave de servicio (variable de entorno, no en el código)      | `supabase/functions/respaldo/index.ts`, `gestion-cuentas/index.ts`                                                                                                                                                                                                                                                                                                                                  |
| Tareas `pg_cron` y su estado en producción                                           | `supabase/21_programar_tareas_boveda.sql`; `supabase/38_respaldo_diario.sql`; estado en producción: `respaldo-semanal` (jobid 2, `0 4 * * *`, diaria) activa y `resumen-semanal` desactivada                                                                                                                                                                                                                    |
| Correo SMTP no configurado                                                           | Secretos que exige el código: `supabase/functions/avisos-planes/index.ts`, `resumen-semanal/index.ts`; estado «no configurados, pendiente de DATIC»                                                                                                                                                                                                               |
| Mantener activo (8:00 a. m. y 8:00 p. m. de Colombia)                                | `.github/workflows/mantener-activo.yml`; llama a `/rest/v1/rpc/hoy_colombia` (`scripts/mantener-activo.mjs`)                                                                                                                                                                                                                                                                                     |
| Copia externa cifrada, lunes 7:00 a. m.                                              | `.github/workflows/copia-externa.yml`                                                                                                                                                                                                                                                                                                                                                                |
| Imagen del backend en ghcr.io solo en envíos a `main`                                | `.github/workflows/backend.yml`                                                                                                                                                                                                                                                                                                                                                               |
| Backend: rutas existentes                                                            | `backend/openapi.json`: 75 rutas con 93 operaciones (`/salud` y `/salud/lista`, `/api/v1/identidad/*`, `/api/v1/auditoria/*`, `/api/v1/catalogos/*`, `/api/v1/directorio/*`, `/api/v1/historico/*`, `/api/v1/actividad/*`, `/api/v1/cruces/*`, `/api/v1/requerimientos/*` (7), `/api/v1/sistema/*` (11), `/api/v1/cuentas/*` (4), `/api/v1/interruptor` (1) y `/api/v1/planes/*` (39 operaciones: lectura, escrituras, avances y documentos, importación, papelera, prórrogas, informes, formulación y SIA)); `backend/src/control_entes/main.py` |
| Backend: archivos y funciones del servidor con el token del usuario                  | B-34: `backend/src/control_entes/core/almacen_supabase.py`, `CE_ALMACEN_MODO`; B-37: `core/funciones_supabase.py`, `CE_FUNCIONES_MODO`; ambos apagados por defecto (`backend/.env.example`; `docs/backend/DISENO_BACKEND.md` §18 y §20). Nunca `service_role` ni `x-cron-clave` (`docs/backend/VALIDACION_B37.md` §2)                                                                                 |
| Backend: rol `ce_app` y cambio a `authenticated` por transacción                     | `supabase/37_rol_aplicacion.sql`; `backend/src/control_entes/core/contexto_bd.py`                                                                                                                                                                                                                                                                                                                     |
| Backend: validación del token con JWKS                                               | `docs/backend/DISENO_BACKEND.md` §14; variables `CE_AUTH_JWKS_URL`, `CE_AUTH_ALGORITMOS` en `backend/.env.example`                                                                                                                                                                                                                                                                                              |
| Plan gratuito de Supabase, sin garantía de servicio                                  | Registro de decisiones del proyecto (hallazgo F-1)                                                                                                                                                                                                                                                                                                                                                       |

## 2. Tecnologías y versiones exactas

Versiones leídas de `package.json`, `package-lock.json`, `frontend/package.json`,
`frontend/package-lock.json` (campo `version` de cada paquete instalado), `backend/pyproject.toml`, `backend/uv.lock`,
`backend/Dockerfile`, `.github/workflows/*.yml` y `vendor/web/LEEME.md`. «Por qué» cita la decisión escrita cuando
existe (decisiones D-xx de `docs/migracion/README.md`); si no está escrita, se dice «motivo no documentado» o se
marca como **valoración** (opinión técnica de quien redacta).

### 2.1 Interfaz 3.0 (`frontend/`)

| Pieza                                                       | Versión exacta                                                                                                         | Por qué                                                                                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lenguaje: TypeScript (modo estricto)                        | 5.8.3                                                                                                                  | D-03 React + TypeScript + Vite (`docs/migracion/README.md`).                                                                                              |
| React y React DOM                                           | 18.3.1                                                                                                                 | D-03.                                                                                                                                                         |
| Vite (construcción y servidor de desarrollo)                | 6.4.5                                                                                                                  | D-03. `base: './'` para publicar en una subcarpeta (`frontend/vite.config.ts`; D-26).                                                                |
| React Router (`HashRouter`)                                 | 7.18.5                                                                                                                 | Rutas con `#`, que funcionan en un sitio estático (`frontend/src/app/App.tsx`); **valoración**: evita configurar el servidor para rutas.            |
| TanStack Query (caché de consultas)                         | 5.80.7                                                                                                                 | Plan §5 «Datos del servidor» (`docs/migracion/README.md`).                                                                                                |
| `@supabase/supabase-js`                                     | 2.118.0                                                                                                                | D-10 y D-12: se mantienen Supabase Auth y Storage (`docs/migracion/README.md`); solo se importa en `frontend/src/datos/supabase/` (D-24). |
| `vite-plugin-pwa` (con `workbox-build` 7.4.1)               | 2.0.0                                                                                                                  | App instalable y sin conexión, como la 2.x (`docs/migracion/README.md`).                                                                                  |
| SheetJS (`xlsx`)                                            | 0.20.3 (desde `vendor/npm/xlsx-0.20.3.tgz`)                                                                            | Lectura y exportación de Excel; la 0.20.3 corrige CVE-2023-30533 y CVE-2024-22363 (`vendor/web/LEEME.md`).                                                 |
| pdf.js                                                      | 3.11.174 (archivo de `vendor/web/`, no de npm)                                                                         | Leer el PDF del informe final para crear el plan (`frontend/src/features/planes/leer-plan.ts`).                                                           |
| Pruebas: Vitest + Testing Library + jsdom                   | 4.1.12 · react 16.3.0 · dom 10.4.0 · jsdom 26.1.0                                                                      | Plan §5 «Pruebas» (`docs/migracion/README.md`).                                                                                                           |
| PGlite (PostgreSQL en memoria para tipos, huella y pruebas) | 0.5.15                                                                                                                 | Genera los tipos y la huella de la base sin conectarse a Supabase (`frontend/scripts/tipos-bd.mjs`, `frontend/scripts/huella-bd.mjs`).                |
| ESLint + `eslint-plugin-boundaries` + `typescript-eslint`   | 9.29.0 · 7.4.5 · 8.34.1                                                                                                | Hacer cumplir las capas (`docs/migracion/README.md`).                                                                                                 |
| Prettier                                                    | 3.3.3                                                                                                                  | Formato uniforme (motivo no documentado aparte de la configuración del repositorio, `.prettierrc.json`).                                                      |
| Node.js requerido                                           | `>=20` (`frontend/package.json`, `engines`); la integración continua usa Node 22 (`.github/workflows/frontend.yml`) | —                                                                                                                                                             |

Previsto en el plan pero **no usado** hoy: React Hook Form y Zod (`docs/migracion/README.md`; no figuran en
`frontend/package.json`). La validación de entorno se hace con código propio (`frontend/src/config/entorno.ts`).

### 2.2 Interfaz 2.6.2 (`src/`)

| Pieza                                                                                               | Versión exacta                                                                          | Por qué                                                                                        |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| JavaScript del navegador, sin módulos: 22 archivos `src/js/NN-*.js` unidos en un único `index.html` | 2.6.2 (`package.json`, `version`)                                                       | Funciona sin servidor propio y sin conexión con un solo archivo (`docs/ARQUITECTURA.md`). |
| supabase-js (servido desde `vendor/web/supabase.min.js`)                                            | 2.45.4                                                                                  | `vendor/web/LEEME.md`; cargado por `scripts/build.mjs`.                                   |
| SheetJS                                                                                             | 0.20.3                                                                                  | `vendor/web/LEEME.md`.                                                                |
| pdf.js                                                                                              | 3.11.174                                                                                | `vendor/web/LEEME.md`; `src/js/19-planes-de-mejoramiento.js`.                          |
| Font Awesome (íconos)                                                                               | 6.4.0                                                                                   | `vendor/web/LEEME.md`.                                                                       |
| Herramientas: ESLint · Prettier                                                                     | 8.57.0 · 3.3.3                                                                          | `package.json`, `devDependencies`.                                                             |
| Node.js requerido                                                                                   | `>=18` (`package.json`, `engines`); CI con Node 22 (`.github/workflows/pruebas.yml`) | —                                                                                              |

### 2.3 Base de datos y servicios (Supabase)

| Pieza                                | Versión                                                              | Fuente                                                                     |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| PostgreSQL                           | 17.11 en producción y en `control-entes-prueba`                      | Registro de decisiones del proyecto («PostgreSQL 17.11»)                                  |
| `pgcrypto` (SHA-256 de la auditoría) | 1.3 en producción                                                    | `supabase/01_schema.sql`; `evidencias/produccion_conteos_2026-12-07.md` |
| `pg_cron` / `pg_net`                 | 1.6.4 / 0.20.4 (instaladas en prueba; en producción `pg_cron` 1.6.4) | Registro de decisiones del proyecto   |
| Edge Functions                       | Deno (versión del entorno de Supabase: **por verificar**)            | `supabase/functions/`                                                      |
| Por qué Supabase                     | D-05: «Funciona bien; sin riesgo de traslado»                        | `docs/migracion/README.md`                                             |
| Plan contratado                      | Gratuito (sin garantía de servicio ni copias del proveedor)          | Registro de decisiones del proyecto (hallazgo F-1)                                                    |

### 2.4 Backend (`backend/`, en construcción)

| Pieza                                                    | Versión exacta (bloqueada en `backend/uv.lock`)                                                                                                        | Por qué                                                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python                                                   | 3.12 (`requires-python = ">=3.12,<3.13"`, `backend/pyproject.toml`); imagen `python:3.12.16-slim` fijada por huella (`backend/Dockerfile`) | D-01 Python + FastAPI (`docs/migracion/README.md`).                                                                                                                            |
| FastAPI · Starlette · Pydantic                           | 0.165.0 · 1.10.0 · 2.14.4                                                                                                                              | D-01.                                                                                                                                                                              |
| uvicorn (servidor ASGI)                                  | 0.55.0                                                                                                                                                 | Arranque del contenedor (`backend/Dockerfile`).                                                                                                                                 |
| asyncpg (conexión a PostgreSQL)                          | 0.32.0                                                                                                                                                 | SQL explícito, sin ORM, porque las reglas ya están en la base (`docs/backend/DISENO_BACKEND.md`). El plan nombraba SQLAlchemy (`docs/migracion/README.md`); no se usa. |
| PyJWT con `cryptography`                                 | 2.15.1 · 51.0.1                                                                                                                                        | Verificar la firma del token con las claves públicas JWKS; librería aprobada por la responsable.                                                       |
| uv (gestor de paquetes)                                  | 0.13.17 (imagen fijada por huella, `backend/Dockerfile`)                                                                                            | Plan §5 Etapa 2 (`docs/migracion/README.md`).                                                                                                                                  |
| Calidad: ruff · mypy (estricto) · import-linter · pytest | 0.17.6 · 2.4.1 · 2.17 · 9.2.0                                                                                                                          | `backend/pyproject.toml` (`[dependency-groups] dev`); capas vigiladas con import-linter (`backend/pyproject.toml`, `[tool.importlinter]`).                                         |
| Contenedor                                               | Docker multi-etapa, usuario sin privilegios `ce`, puerto 8000, chequeo `/salud`                                                                        | `backend/Dockerfile`                                                                                                                                                         |

### 2.5 Integración continua y tareas (GitHub Actions)

| Flujo                 | Cuándo corre                                  | Qué hace                                                                           | Fuente                                                                                                  |
| --------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pruebas.yml`         | cada envío y PR                               | Pruebas de la 2.6.2 y de la base (PGlite), Node 22                                 | `.github/workflows/pruebas.yml`                                                                    |
| `frontend.yml`        | cada envío y PR                               | Pruebas y construcción de la 3.0 en dos zonas horarias                             | `.github/workflows/frontend.yml`; zonas: «frontend (America/Bogota)» y «frontend (UTC)» |
| `backend.yml`         | envíos y PR; trabajo `backend-puerta` siempre | Calidad (Python 3.12), contenedor y, solo en `main`, imagen en ghcr.io             | `.github/workflows/backend.yml`                                 |
| `publicar.yml`        | **solo a mano**                               | Corre todas las pruebas y publica 2.6.2 (raíz), 3.0 (`/v3/`) y prueba (`/prueba/`) | `.github/workflows/publicar.yml`                                                          |
| `mantener-activo.yml` | 13:00 y 01:00 UTC                             | Consulta `hoy_colombia()` para que el proyecto gratuito no se pause                | `.github/workflows/mantener-activo.yml`                                                           |
| `copia-externa.yml`   | lunes 12:00 UTC                               | Descarga la copia y los PDF, cifra con AES-256 y guarda 90 días como artefacto     | `.github/workflows/copia-externa.yml`                                                              |

Comprobaciones obligatorias de `main`: `pruebas`, `frontend (America/Bogota)`, `frontend (UTC)` y `backend-puerta`.

### 2.6 Otras piezas

| Pieza                        | Versión                                                    | Nota                                                                                                                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ETL en Python (`etl/`)       | `openpyxl>=3.1`, `pandas>=2.0`, `numpy`, `holidays>=0.106` | Versiones **sin fijar** (`etl/requirements.txt`); es herramienta de la 2.x (hallazgo AD-26, abierto).                                                                                                   |
| Pruebas de extremo a extremo | `tests/e2e/recorrido.py` con Playwright para Python        | Recorre las pantallas de la **2.6.2** por rol; Playwright se instala aparte y su versión no está fijada en el repositorio (`tests/e2e/recorrido.py`); se corre a mano, no en CI. Para la 3.0 no hay E2E (`CALIDAD_Y_PRUEBAS.md` §3.4). |

Otros cinco flujos: `secretos.yml` (gitleaks), `vulnerabilidades.yml` (`npm audit`, `pip-audit`, Trivy), `backend-paridad.yml`
(los dos caminos de la 3.0), `backend-prueba-real.yml` y `backend-carga.yml` (a mano). Detalle en `CALIDAD_Y_PRUEBAS.md` §5.1.

## 3. Estructura de carpetas

```
control-entes/
├── configuracion.json   URL y clave PUBLICABLE de Supabase y remitente (lo único que configura la 2.6.2)
├── package.json         herramientas de la 2.6.2 (versión 2.6.2)
├── src/                 interfaz 2.6.2
├── public/              service worker, manifiesto e íconos de la 2.6.2
├── frontend/            interfaz 3.0 (React + TypeScript)
├── backend/             backend FastAPI (conectado a la 3.0 por grupos)
├── supabase/            base de datos: 61 scripts 01-64, instalador 00, consultas, Edge Functions, huella
├── scripts/             construcción, servidor local, publicación, instalador, copias y restauración
├── tests/               pruebas de la 2.6.2 y de la base (PGlite); e2e
├── vendor/              librerías, íconos y fuentes servidos sin internet
├── datos/demo/          datos ficticios de la demostración
├── etl/                 conversión de los Excel de control a CSV (Python, 2.x)
├── docs/                documentación (índice en docs/README.md)
└── .github/workflows/   integración continua, publicación y tareas programadas
```

`datos_privados/` (datos reales) existe solo en el equipo y está excluido de git (`README.md`).

| Carpeta                                      | Contenido                                                                                                                                                                                                                                                                                                                                                                        | Fuente                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| raíz                                         | `README.md`, `CHANGELOG.md`, `LICENCIAS-TERCEROS.md`, `configuracion.json`, `package.json`, configuración de ESLint y Prettier                                                                                                                                                                                                                                                   | listado de la raíz en esta tarea                          |
| `src/`                                       | `index.html` (plantilla con marcadores), `css/` (14 hojas `01`-`14`), `js/` (22 archivos `NN-*.js`, dos con el número 19, que comparten un único ámbito), `assets/`                                                                                                                                                                                                              | `ls src/js` = 22; `docs/ARQUITECTURA.md`            |
| `public/`                                    | `sw.js`, `manifest.webmanifest`, `icons/`                                                                                                                                                                                                                                                                                                                                        | `ls public`                                               |
| `frontend/src/app/`                          | `App.tsx` (proveedores, `HashRouter`), `arranque.ts` (lee el entorno y crea la capa de datos) y las pruebas de cada pantalla (`*.test.tsx`)                                                                                                                                                                                                                                      | `frontend/src/app/arranque.ts`                        |
| `frontend/src/features/`                     | 17 módulos de pantallas: `actividad`, `auditoria`, `catalogos`, `configuracion`, `cruces`, `cuentas`, `cumplimiento`, `dependencia`, `directorio`, `historico`, `informe`, `mando`, `navegacion`, `notificaciones`, `planes`, `requerimientos`, `sesion`                                                                                                                         | `ls frontend/src/features`                                |
| `frontend/src/dominio/`                      | Reglas puras en TypeScript: semáforo, días hábiles, fechas de Colombia, requerimientos, planes, cumplimiento, roles, menú, lector del Excel de control                                                                                                                                                                                                                           | `docs/migracion/README.md`; `ls frontend/src/dominio` |
| `frontend/src/datos/`                        | `contratos/` (interfaces), `supabase/` (única implementación real; `tipos.generados.ts`), `demo/` (implementación en memoria con datos ficticios), `index.ts` (elige según la variante)                                                                                                                                                                                          | `frontend/src/datos/index.ts`                        |
| `frontend/src/shared/`, `config/`, `styles/` | UI genérica y utilidades; lectura y validación de las variables `VITE_*`; estilos iguales a la 2.x                                                                                                                                                                                                                                                                               | `frontend/src/config/entorno.ts`                        |
| `frontend/scripts/`                          | `tipos-bd.mjs` (tipos de la base) y `huella-bd.mjs` (huella del esquema)                                                                                                                                                                                                                                                                                                         | encabezados de ambos archivos                             |
| `backend/src/control_entes/`                 | `main.py` (aplicación FastAPI), `core/` (configuración, conexión a la base, contexto del usuario por transacción, validación del token, permisos, errores, registro), `shared/`, `herramientas/`, `modules/`                                                                                                                                                                     | `ls backend/src/control_entes/core`                       |
| `backend/src/control_entes/modules/`         | 11 módulos: `identidad`, `auditoria`, `catalogos`, `directorio`, `historico`, `actividad`, `cruces`, `requerimientos`, `sistema`, `cuentas` y `planes` (completo: lectura, escrituras, avances y documentos, importación, papelera, prórrogas, informes, formulación y SIA); cada uno con `api/`, `aplicacion/`, `dominio/`, `infraestructura/`. Los archivos (B-34) van en `core/almacen_supabase.py`, no como módulo | `ls`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md` §1          |
| `backend/tests/`                             | `unit/`, `integracion/`, `contrato/`, `permisos/`, pruebas de mutación                                                                                                                                                                                                                                                                                                           | `ls backend/tests`                                        |
| `supabase/`                                  | **61 scripts** numerados del `01` al `64`, sin 11, 35 ni 59 (el instalador `supabase/00_instalar_todo.sql` tampoco trae 15, 21, 25, 38, 42 ni 57), `00_instalar_todo.sql` generado, `consultas/` (lecturas previas, huella, guiones de vuelta atrás), `functions/` (4 Edge Functions), `huella_esquema.json`                                                                                                                                                         | `ls supabase`; `supabase/00_instalar_todo.sql`        |
| `scripts/`                                   | `build.mjs` (une la 2.6.2), `servidor.mjs`, `publicar-pages.mjs`, `generar-instalador.mjs`, `copia-externa.mjs`, `restaurar-respaldo.mjs`, `restaurar-archivos.mjs`, `mantener-activo.mjs`, otros                                                                                                                                                                                | `ls scripts`                                              |
| `tests/`                                     | Pruebas de reglas, planes, Excel, RLS rol por rol en PGlite, instalador, respaldos y cada script reciente; `e2e/`; `fixtures/` (plantilla vacía)                                                                                                                                                                                                                                 | `ls tests`                                                |
| `vendor/`                                    | `web/` (supabase-js, SheetJS, pdf.js, Font Awesome, fuentes) y `npm/` (SheetJS para las pruebas)                                                                                                                                                                                                                                                                                 | `vendor/web/LEEME.md`                                |
| `datos/demo/`                                | Datos ficticios de la demostración (revisados: 0 de 5.135 radicados coinciden con los Excel reales)                                                                                                                                                                                                                                                                              | Revisión de la carpeta `datos/demo/`        |
| `etl/`                                       | `run_etl.py`, `clean.py`, `extract_directorio.py`, `load.py`                                                                                                                                                                                                                                                                                                                     | `ls etl`                                                  |
| `docs/`                                      | `datic/` (este expediente), `backend/`, `migracion/` (plan y ADR), `manuales/` (5 manuales en Word y PDF), `traslado/`, `diseno/`, `imagenes/`, y guías sueltas (`DESPLIEGUE.md`, `RESPALDOS.md`, `SEGURIDAD.md`, `LEY_1581_README.md`, …)                                                                                                                                       | `ls docs`                                                 |
| `.github/workflows/`                         | 11 flujos (ver §2.5) | `ls .github/workflows`                                    |

### 3.1 Capas de la 3.0

```
features/  ──►  dominio/  y  datos/contratos        (pantallas)
datos/supabase/, datos/demo/  ──►  datos/contratos  (implementaciones)
dominio/  ──►  nada (TypeScript puro)
```

Fuente: `docs/migracion/README.md`. Las pantallas no pueden importar `supabase-js`; lo verifican
`eslint-plugin-boundaries` y `no-restricted-imports` en la integración continua (`docs/migracion/README.md`).
`crearDatos` entrega la implementación demo o la real según `VITE_VARIANTE`.

### 3.2 Capas del backend

`api → aplicacion → dominio ← infraestructura` (`docs/backend/DISENO_BACKEND.md`), vigiladas con contratos de
import-linter: el dominio y la aplicación no pueden importar FastAPI, Starlette, asyncpg ni psycopg
(`backend/pyproject.toml`, `[tool.importlinter]`).

## 4. Flujo de una petición: registrar un requerimiento en la 3.0 (hoy)

Caso: un usuario con rol `enlace` (o `admin`) registra un requerimiento nuevo de un ente de control.

```mermaid
sequenceDiagram
    actor U as Usuario (enlace o admin)
    participant P as Pantalla Requerimientos
    participant D as Dominio (TypeScript)
    participant C as Capa de datos
    participant S as supabase-js
    participant R as Data API (PostgREST)
    participant B as PostgreSQL

    U->>P: Botón «Nuevo», llena el formulario y guarda
    P->>D: validarNuevo(radicado, asunto, fechas)
    D-->>P: sin error
    P->>C: requerimientos.crear(datos)
    C->>S: from('requerimientos').insert(datos)
    S->>R: POST /rest/v1/requerimientos con el JWT del usuario
    R->>B: INSERT como rol authenticated
    B->>B: política RLS req_ins (current_rol, current_dep)
    B->>B: valores por defecto (id, created_by, estado abierto)
    B->>B: disparador trg_req_cierre_guard (nace abierto)
    B->>B: restricciones check, únicas y llaves foráneas
    B->>B: disparador trg_audit_req escribe en audit_log
    B-->>R: fila insertada o error
    R-->>S: respuesta HTTP
    S-->>C: error o nada
    C-->>P: ok, o mensaje claro (errorRequerimiento)
    P->>C: invalidar la consulta ['requerimientos'] y volver a leer
    C->>R: GET v_requerimientos (vigencia, por páginas de 1000)
    R->>B: SELECT con RLS req_read (vista security_invoker)
    B-->>P: filas de la vigencia
    P->>D: decorar cada fila: calcularSemaforo
    D-->>U: lista con semáforo verde, amarillo o rojo
```

Paso por paso, con la fuente de cada uno:

| #   | Qué pasa                                                                                                                                                                                                                                                                                                          | Dónde                                                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | El botón «Nuevo» solo aparece para `admin` y `enlace`.                                                                                                                                                                                                                                                            | `frontend/src/features/requerimientos/PantallaRequerimientos.tsx`; `PUEDE_REGISTRAR = ['admin', 'enlace']` en `frontend/src/features/requerimientos/comun.tsx` |
| 2   | La ventana propone la fecha de hoy en Colombia y la fecha límite sumando 10 días hábiles.                                                                                                                                                                                                                         | `PantallaRequerimientos.tsx`                                                                                                                              |
| 3   | Al guardar, el radicado se pasa a mayúsculas y se valida en el navegador: formato `AAAA` + 2 letras + 4-10 dígitos, asunto de 4 o más letras, fechas completas, fecha límite no anterior a la radicación, radicado no repetido en la vigencia.                                                                    | `PantallaRequerimientos.tsx`; `frontend/src/dominio/requerimientos.ts`                                                                            |
| 4   | La pantalla llama al contrato `requerimientos.crear` con radicado, vigencia, ente, dependencia, asunto y fechas.                                                                                                                                                                                                  | `PantallaRequerimientos.tsx`                                                                                                                                      |
| 5   | La capa de datos (único lugar con supabase-js) hace `sb.from('requerimientos').insert(o)`.                                                                                                                                                                                                                        | `frontend/src/datos/supabase/index.ts`                                                                                                                          |
| 6   | supabase-js envía la petición a la Data API de Supabase (PostgREST) con la clave publicable y el token de acceso del usuario. **Comportamiento estándar de supabase-js**: la ruta exacta no está escrita en el repositorio; la misma API se ve en `scripts/mantener-activo.mjs` (`/rest/v1/rpc/hoy_colombia`). | `frontend/src/datos/supabase/index.ts`                                                                                                                              |
| 7   | La base ejecuta el INSERT con el rol `authenticated`. La política `req_ins` solo deja insertar a `admin` o a `enlace` en **su** dependencia.                                                                                                                                                                      | `supabase/01_schema.sql`                                                                                                                                          |
| 8   | `current_rol()` devuelve el rol solo si el perfil está activo, y lo anula si el admin no trae el segundo factor (`aal2`).                                                                                                                                                                                         | `supabase/27_admin_exige_codigo.sql`                                                                                                                                |
| 9   | Valores que pone el servidor: `id` (`gen_random_uuid()`), `created_by` (`auth.uid()`), `estado` = `abierto`, `created_at`; `fecha_radicacion` por defecto es `hoy_colombia()`.                                                                                                                                    | `supabase/01_schema.sql`; `supabase/22_fecha_colombia.sql`                                                                                                      |
| 10  | Disparador `trg_req_cierre_guard` (antes de insertar): un requerimiento nuevo debe nacer abierto, sin ORFEO de salida, fecha de cierre ni soporte.                                                                                                                                                                | `supabase/39_alinear_permisos_planes.sql`                                                                                                                         |
| 11  | Restricciones: asunto de más de 3 caracteres; formato del radicado (salvo casos sembrados del histórico); fecha límite ≥ radicación; estado abierto/cerrado coherente con el cierre; llaves foráneas a `entes` y `dependencias`; radicado único entre los creados en la app.                                      | `supabase/01_schema.sql`; `supabase/12_operativo_desde_historico.sql`                                                                             |
| 12  | Disparador `trg_audit_req` (después de insertar): `audit_trigger()` toma un candado, lee el hash anterior, guarda la fila, el usuario y la hora, y calcula el nuevo SHA-256 (celular oculto desde el 41).                                                                                                         | `supabase/01_schema.sql`; `supabase/41_auditoria_oculta_celular.sql`                                                                                      |
| 13  | Si algo falla, PostgreSQL deshace todo y la capa de datos traduce el error: radicado u ORFEO duplicado, «Tu rol no tiene permiso» (RLS) u otro.                                                                                                                                                                   | `frontend/src/datos/supabase/index.ts`                                                                                                                             |
| 14  | Si salió bien: aviso «Requerimiento … registrado» y se invalida la consulta `['requerimientos']` de TanStack Query.                                                                                                                                                                                               | `PantallaRequerimientos.tsx`                                                                                                                                      |
| 15  | La lista se vuelve a leer de la vista `v_requerimientos`, por páginas de 1000, ordenada por fecha límite.                                                                                                                                                                                                         | `frontend/src/features/requerimientos/comun.tsx`; `frontend/src/datos/supabase/index.ts`                                                                  |
| 16  | La vista se consulta con los permisos del usuario (`security_invoker`): la política `req_read` deja ver todo a admin, alcalde y control interno, y solo su dependencia a secretario y enlace.                                                                                                                     | `supabase/22_fecha_colombia.sql`; `supabase/01_schema.sql`                                                                                                     |
| 17  | Semáforo: la 3.0 lo calcula en el navegador con la fecha de Colombia y el umbral `dias_rojo` de `config` (5 si no hay): verde si está cerrado, rojo si faltan `dias_rojo` días o menos, amarillo en otro caso. La vista trae también un semáforo calculado en la base con la misma regla.                         | `comun.tsx`; `frontend/src/dominio/semaforo.ts`; `supabase/22_fecha_colombia.sql`                                                                       |

Cerrar el requerimiento (responder) sigue otro camino: se sube el PDF al depósito `soportes` y se llama a la función
`cerrar_requerimiento`, que valida rol, dependencia, ORFEO de 10-20 dígitos, fechas y soporte
(`frontend/src/datos/supabase/index.ts`; `supabase/39_alinear_permisos_planes.sql`).

## 5. Flujo cuando se conecte el backend (la ruta existe; la 3.0 todavía no la usa)

**Estado:** el módulo `requerimientos` **ya existe** en el backend
(B-35, `docs/backend/VALIDACION_B34_B35.md`): `GET` y `POST /api/v1/requerimientos`, cierre con PDF,
escalamiento y enlace del soporte (`backend/openapi.json`; `docs/backend/DISENO_BACKEND.md` §18.2). **El grupo de
requerimientos todavía no está encendido**: sus operaciones siguen directo a Supabase. Lo de abajo describe el camino de una
petición cuando se encienda; la escritura se ha probado contra una base PostgreSQL local con datos ficticios y, en una prueba
real, contra `control-entes-prueba` (B-43). Contra producción hoy pasan los grupos «lectura» y «requerimientos», con lecturas y escrituras (§1).

1. La 3.0 sigue iniciando sesión con supabase-js y envía su token al backend en `Authorization: Bearer`
   (`docs/backend/DISENO_BACKEND.md`).
2. El backend valida la firma del token con las claves públicas JWKS del proyecto (ES256) y toma del token solo el usuario, el `aal` y el vencimiento; el rol y la
   dependencia los decide la base (`docs/backend/DISENO_BACKEND.md`, §14).
3. Ruta: `POST /api/v1/requerimientos`, permitida a admin y enlace, igual que `req_ins`
   (`docs/backend/DISENO_BACKEND.md`).
4. En una transacción corta, el backend se conecta con el rol `ce_app` (sin `BYPASSRLS`), fija el usuario con alcance
   local (`request.jwt.claims` y `request.jwt.claim.sub`) y se cambia al rol `authenticated`
   (`supabase/37_rol_aplicacion.sql`; `backend/src/control_entes/core/contexto_bd.py`). Así las mismas
   políticas RLS, guardas y la auditoría de los pasos 7 a 12 siguen decidiendo.
5. La conexión a la 3.0 va por grupos, uno por día hábil (lectura, requerimientos, planes, sistema y cuentas;
   autenticación al final), con interruptor y vuelta atrás; hoy están encendidos «lectura» y «requerimientos»
   (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §3 y §9), así que una escritura de requerimientos como la del diagrama ya
   pasa por el backend; las de planes y de sistema y cuentas van directo a Supabase hasta encender su grupo.

```mermaid
sequenceDiagram
    participant P as App 3.0
    participant F as Backend FastAPI (grupo de requerimientos, por encender)
    participant A as Supabase Auth (JWKS)
    participant B as PostgreSQL

    P->>F: POST /api/v1/requerimientos + Bearer token
    F->>A: claves públicas JWKS (en caché)
    F->>F: verifica firma, vencimiento y audiencia
    F->>B: BEGIN como ce_app
    F->>B: set_config request.jwt.claims y claim.sub (local)
    F->>B: set local role authenticated
    F->>B: INSERT en requerimientos
    B->>B: RLS, guardas, restricciones y auditoría (igual que hoy)
    B-->>F: resultado
    F->>B: COMMIT
    F-->>P: 201 o error con código claro
```

## 6. Lo que esta arquitectura todavía no resuelve (resumen; detalle en LIMITACIONES_Y_PENDIENTES.md)

- **Supabase en plan gratuito**, sin garantía de servicio ni copias del proveedor; por eso existen la copia diaria
  propia, la copia externa cifrada y la consulta dos veces al día (`mantener-activo.yml`) para que el proyecto no se pause.
  La cuota de transferencia se comparte entre prueba y producción (L-64).
- **La interfaz habla directo con la base** (Data API pública). El objetivo es que el backend sea el único intermediario
  y luego desactivar la Data API pública (D-20 y D-22, `docs/migracion/README.md`); no está hecho.
- **Correo SMTP sin configurar**: el resumen semanal y los avisos de planes no envían correos hoy.
- **Código de la 2.6.2 todavía en el repositorio** (`src/`) y en el `index.html` publicado en la raíz, aunque la página
  redirige a `/v3/` y la salida `?version=2` venció el 5-dic-2026 (`src/index.html`). Sus pruebas siguen en
  `tests/`. Quitarla del todo (y de la publicación) es una tarea de limpieza pendiente.
- **Backend conectado solo en parte.** Hoy pasan por él los grupos «lectura» y «requerimientos»; planes y sistema y
  cuentas siguen directo a Supabase hasta encender su grupo. Están hechos los módulos B-24 a B-38: archivos y requerimientos, planes (lectura, escrituras,
  avances y documentos, importación, papelera, prórrogas, informes, formulación y SIA), sistema y cuentas (reenvío a las Edge
  Functions con el token del usuario, apagado por defecto) y el celular oculto según el rol en el servidor (P-09 sigue
  abierta). Endurecido tras la auditoría DATIC del bloque C (`docs/backend/AUDITORIA_DATIC_BLOQUE_C.md`): tope de tamaño de
  los cuerpos antes de leerlos (AD-27), `/salud/lista`, cabeceras de seguridad y 404/405 en español (AD-31, AD-37, AD-8 y
  AD-41), contrato de errores y `Bearer` en el OpenAPI, candado de la carga del histórico y tamaño del pool por variable
  (AD-32, AD-35 y AD-38), documentación de operación (AD-28), un solo formato de fecha (AD-33), datos de las subidas en el
  cuerpo y no en la dirección (AD-34), tope general de peticiones por persona (AD-36), nombres de rutas uniformes (AD-40) y el
  procedimiento para los PDF sueltos en Storage (AD-39; borrarlos o no, por decidir).
  Probado contra `control-entes-prueba` (B-43, corrida «Backend · prueba real»: 6 pruebas superadas). Prueba de carga B-44
  (`docs/backend/PRUEBA_CARGA_B44.md` §8, 8-dic-2026): con los datos de hoy, 80, 150 y 240 usuarios cumplen con 2 procesos y
  20 conexiones en 4 de 5 corridas; con ×10 el volumen cumple tras el script 49; con ×100, el histórico completo **no cumple** y por
  vigencia sí. Contra el servidor de Render, 240 usuarios cumplen con el volumen de hoy; con el de 5 años, solo si no se
  vuelve a bajar la lista completa cada vez (§12.1). En
  **preproducción** en Render con la base de prueba (§1). **En curso:** la conexión de la 3.0 (bloque E): grupos «lectura» y
  «requerimientos» encendidos y los demás uno por día hábil (§1). **Sin hacer:** el alojamiento definitivo, que se define con
  DATIC (D-19, `docs/migracion/README.md`). El rol `ce_app` existe en prueba y en producción; el riesgo de `pg_net` sigue
  abierto para DATIC (`SEGURIDAD.md` §9.5).

## 7. Por verificar

- Versión de Deno de las Edge Functions en Supabase. (`pgcrypto` en producción: 1.3, verificado.)
- Versión de Playwright del recorrido de pantallas: no está fijada (`tests/e2e/recorrido.py`).
- La validez de los diagramas Mermaid se revisó a mano; en el PDF se dibujan con Mermaid 11.17.2.
