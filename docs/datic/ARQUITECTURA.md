# Arquitectura · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
diciembre de 2026.

Describe la aplicación tal como está en el repositorio (`main`, commit `a772665`, 7-dic-2026; **la parte del backend se
actualizó el 7-dic-2026 en la noche con `main` f0c4519**: módulos de B-34 a B-37, §1, §3, §5 y §6; **y el 8-dic-2026 con `main` 156b004**: cifra de rutas (§1) y estado del backend (§6), con los hallazgos de la auditoría del bloque C cerrados; las demás citas de línea del backend siguen siendo de f0c4519; **y el 9-dic-2026 con `main` e0007f8**: servidor de preproducción en Render, 72 rutas y 88 operaciones, 47 scripts, B-43 y B-44). Cada afirmación lleva al
lado el archivo y la línea de donde se tomó. Lo que no se pudo comprobar dice «por verificar». Reemplaza, para DATIC, a
`docs/ARQUITECTURA.md`, que describe solo la 2.x (28-oct-2026) y no menciona la 3.0 ni el backend (auditoría del
7-dic-2026, `docs/datic/AUDITORIA_COMPLETA_7DIC.md` §12). El detalle de tablas está en `docs/datic/MODELO_DE_DATOS.md`.

## 1. Vista general

Control de Entes es una aplicación web instalable (PWA) que funciona en el navegador y habla directamente con
**Supabase** (PostgreSQL con RLS, autenticación, archivos y funciones de servidor). La **3.0 es la única interfaz en uso**;
la 2.6.2 está retirada y su dirección solo redirige a la 3.0:

- **3.0** (React + TypeScript, carpeta `frontend/`), publicada en `/v3/` de GitHub Pages (`.github/workflows/publicar.yml:80`,
  `cp -r dist ../dist/institucional/v3`). Es la versión que se entrega.
- **2.6.2** (JavaScript sin módulos, carpeta `src/`): **retirada desde el 20-nov-2026** (aprobado por Erika). Se sigue
  construyendo en la raíz del sitio (`.github/workflows/publicar.yml:49` construye `dist/institucional`; `:99` publica esa
  carpeta), pero su `index.html` empieza con un script que redirige a `/v3/` con `location.replace` y conserva los
  enlaces de invitación y recuperación (`#access_token=…`); la salida de emergencia `?version=2` venció el 5-dic-2026
  (límite `2026-12-05T05:00:00Z`, `src/index.html:5-23`). El código queda en `src/` como referencia.

El **backend propio** (Python + FastAPI, carpeta `backend/`) está **en construcción y NO conectado**: ninguna pantalla lo
llama (búsqueda de `api/v1` y `VITE_API` en `frontend/src`: 0 resultados en esta tarea). La conexión se hará al final,
por módulos, reversible y con aprobación de Erika (CLAUDE.md, «Backend (decisión de Erika, 1-dic-2026)»).

**Servidor propio del backend (preproducción, provisional).** Por decisión de Erika del 8-dic-2026 («lo instalamos
nosotros mientras ellos deciden dónde»; P-15, `docs/backend/PREGUNTAS_ABIERTAS.md:22`), el backend ya corre en un
servicio web de **Render** llamado `control-entes-backend-prueba` (`https://control-entes-backend-prueba.onrender.com`),
región **Virginia (EE. UU.)**, la misma región de Supabase (us-east-1), plan **Starter**, contenedor Docker con
**despliegue automático desde `main`** (CLAUDE.md del proyecto, sección «Backend», «RENDER (Erika, 8-dic…)»;
`docs/backend/SCRIPT_51.md:90-93`, `docs/backend/VALIDACION_SCRIPT_43.md:42`). Está en **preproducción**: apunta a la base
de **prueba** (`control-entes-prueba`) con **datos ficticios**, y **la 3.0 todavía no lo usa** (`configuracion.json` sin
dirección del backend; CLAUDE.md, misma sección). Comprobado en esta tarea (9-dic-2026, 14:27 UTC, solo lectura):
`GET /salud/lista` → HTTP 200 `{"estado":"lista","base":"ok"}`. Es **provisional**: DATIC decide si sigue ahí o pasa a
servidores de la Alcaldía.

**Hosting:** la aplicación se publica en **GitHub Pages** (`.github/workflows/publicar.yml:5`, «Publicar en GitHub Pages»;
`scripts/publicar-pages.mjs:1-9`). **No se usa Vercel** ni otro hosting: no hay configuración de Vercel en el repositorio.
Dirección: `https://seguimiento-control-entes-cali.github.io/control-entes/` (CLAUDE.md, «Plan de traslado de GitHub»).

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
        PG[("PostgreSQL 17.11<br/>26 tablas con RLS · 53 funciones<br/>43 disparadores en public · auditoría SHA-256<br/>(repositorio: 27 y 44; falta el script 24)")]
        ST["Storage<br/>4 depósitos privados:<br/>soportes, archivo, respaldos, plantillas"]
        EF["Edge Functions (Deno)<br/>gestion-cuentas · respaldo<br/>resumen-semanal · avisos-planes"]
        CRON["pg_cron + pg_net<br/>respaldo diario 11:00 p. m.<br/>resumen-semanal desactivado"]
    end

    SMTP["Correo SMTP<br/>NO configurado<br/>(secretos SMTP_USER y SMTP_PASS pendientes)"]

    subgraph BK["Backend propio · PREPRODUCCIÓN en Render (Virginia) · la 3.0 NO lo usa aún"]
        FAPI["FastAPI 0.165 + uvicorn<br/>backend/ · Python 3.12 · asyncpg<br/>/api/v1: identidad, auditoría, catálogos, directorio,<br/>histórico, actividad, cruces, requerimientos,<br/>sistema, cuentas, planes"]
    end

    PRB[("Supabase · proyecto de PRUEBA<br/>control-entes-prueba · datos ficticios")]
    FAPI -- "hoy: rol ce_app (preproducción)" --> PRB
    RENDER["Render · construye el contenedor<br/>desde backend/ en cada envío a main"]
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
| 3.0 publicada en `/v3/`, app de prueba en `/prueba/`                                 | `.github/workflows/publicar.yml:80`, `:95`                                                                                                                                                                                                                                                                                                                                                                      |
| Service worker 3.0: solo guarda la app; respuestas de Supabase nunca                 | `frontend/vite.config.ts:30-32`, `:51-55`                                                                                                                                                                                                                                                                                                                                                                       |
| Service worker 2.6.2 (caché `control-entes-v21-datic`)                               | `public/sw.js:9`                                                                                                                                                                                                                                                                                                                                                                                                |
| supabase-js 2.118.0 (3.0) y 2.45.4 (2.6.2, servido desde `vendor/`)                  | `frontend/package-lock.json` (`node_modules/@supabase/supabase-js`), `vendor/web/LEEME.md:7`, `scripts/build.mjs:83`                                                                                                                                                                                                                                                                                            |
| Cliente único de Supabase en la 3.0 (con sesión persistente y renovación automática) | `frontend/src/datos/supabase/index.ts:1`, `:51-53`                                                                                                                                                                                                                                                                                                                                                              |
| Ingreso con contraseña y segundo factor TOTP                                         | `frontend/src/datos/supabase/index.ts:167`, `:192`; `current_rol()` exige `aal2` al admin (`supabase/27_admin_exige_codigo.sql:28-42`)                                                                                                                                                                                                                                                                          |
| 4 depósitos privados                                                                 | `supabase/01_schema.sql:389-390`, `17_respaldos_y_monitoreo.sql:18-19`, `20_norma_cgsc_y_memoria.sql:154-155`, `30_proyectar_respuesta.sql:19-20`                                                                                                                                                                                                                                                               |
| 4 Edge Functions                                                                     | `supabase/functions/*/index.ts:1-6` (encabezados)                                                                                                                                                                                                                                                                                                                                                               |
| Edge Functions usan la llave de servicio (variable de entorno, no en el código)      | `supabase/functions/respaldo/index.ts:64-66`, `gestion-cuentas/index.ts:49-51`                                                                                                                                                                                                                                                                                                                                  |
| Tareas `pg_cron` y su estado en producción                                           | `supabase/21_programar_tareas_boveda.sql:17-18`, `:57`; `supabase/38_respaldo_diario.sql:107-108`; estado en CLAUDE.md («respaldo-semanal jobid 2 `0 4 * * *`», resumen-semanal desactivada)                                                                                                                                                                                                                    |
| Correo SMTP no configurado                                                           | Secretos que exige el código: `supabase/functions/avisos-planes/index.ts:109-112`, `resumen-semanal/index.ts:15-16`; estado «no configurados, pendiente de DATIC»: CLAUDE.md, «Estado verificado»                                                                                                                                                                                                               |
| Mantener activo (8:00 a. m. y 8:00 p. m. de Colombia)                                | `.github/workflows/mantener-activo.yml:20-21`; llama a `/rest/v1/rpc/hoy_colombia` (`scripts/mantener-activo.mjs:2`, `:19`)                                                                                                                                                                                                                                                                                     |
| Copia externa cifrada, lunes 7:00 a. m.                                              | `.github/workflows/copia-externa.yml:1-4`, `:17`                                                                                                                                                                                                                                                                                                                                                                |
| Imagen del backend en ghcr.io solo en envíos a `main`                                | `.github/workflows/backend.yml:2`, `:149`, `:157`                                                                                                                                                                                                                                                                                                                                                               |
| Backend: rutas existentes                                                            | `backend/openapi.json` en e0007f8 (9-dic-2026, contadas con node en esta tarea): 72 rutas con 88 operaciones (`/salud` y `/salud/lista`, `/api/v1/identidad/*`, `/api/v1/auditoria/*`, `/api/v1/catalogos/*`, `/api/v1/directorio/*`, `/api/v1/historico/*`, `/api/v1/actividad/*`, `/api/v1/cruces/*`, `/api/v1/requerimientos/*` (5), `/api/v1/sistema/*` (11), `/api/v1/cuentas/*` (4) y `/api/v1/planes/*` (35 operaciones: lectura, escrituras, avances y documentos, importación, papelera, prórrogas, informes, formulación y SIA)); `backend/src/control_entes/main.py:243-255` |
| Backend: archivos y funciones del servidor con el token del usuario                  | B-34: `backend/src/control_entes/core/almacen_supabase.py`, `CE_ALMACEN_MODO`; B-37: `core/funciones_supabase.py`, `CE_FUNCIONES_MODO`; ambos apagados por defecto (`backend/.env.example:28`, `:35`; `docs/backend/DISENO_BACKEND.md` §18 y §20). Nunca `service_role` ni `x-cron-clave` (`docs/backend/VALIDACION_B37.md` §2)                                                                                 |
| Backend: rol `ce_app` y cambio a `authenticated` por transacción                     | `supabase/37_rol_aplicacion.sql:2-7`; `backend/src/control_entes/core/contexto_bd.py:80-84`                                                                                                                                                                                                                                                                                                                     |
| Backend: validación del token con JWKS                                               | `docs/backend/DISENO_BACKEND.md` §14; variables `CE_AUTH_JWKS_URL`, `CE_AUTH_ALGORITMOS` en `backend/.env.example`                                                                                                                                                                                                                                                                                              |
| Plan gratuito de Supabase, sin garantía de servicio                                  | CLAUDE.md, «Cita con DATIC el 11-dic-2026» (hallazgo F-1)                                                                                                                                                                                                                                                                                                                                                       |

## 2. Tecnologías y versiones exactas

Versiones leídas en esta tarea de `package.json`, `package-lock.json`, `frontend/package.json`,
`frontend/package-lock.json` (campo `version` de cada paquete instalado), `backend/pyproject.toml`, `backend/uv.lock`,
`backend/Dockerfile`, `.github/workflows/*.yml` y `vendor/web/LEEME.md`. «Por qué» cita la decisión escrita cuando
existe (decisiones D-xx de `docs/migracion/README.md:117-142`); si no está escrita, se dice «motivo no documentado» o se
marca como **valoración** (opinión técnica de quien redacta).

### 2.1 Interfaz 3.0 (`frontend/`)

| Pieza                                                       | Versión exacta                                                                                                         | Por qué                                                                                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lenguaje: TypeScript (modo estricto)                        | 5.8.3                                                                                                                  | D-03 React + TypeScript + Vite (`docs/migracion/README.md:119`).                                                                                              |
| React y React DOM                                           | 18.3.1                                                                                                                 | D-03.                                                                                                                                                         |
| Vite (construcción y servidor de desarrollo)                | 6.4.5                                                                                                                  | D-03. `base: './'` para publicar en una subcarpeta (`frontend/vite.config.ts:3`, `:17`; D-26).                                                                |
| React Router (`HashRouter`)                                 | 7.18.5                                                                                                                 | Rutas con `#`, que funcionan en un sitio estático (`frontend/src/app/App.tsx:6`, `:144`); **valoración**: evita configurar el servidor para rutas.            |
| TanStack Query (caché de consultas)                         | 5.80.7                                                                                                                 | Plan §5 «Datos del servidor» (`docs/migracion/README.md:155`).                                                                                                |
| `@supabase/supabase-js`                                     | 2.118.0                                                                                                                | D-10 y D-12: se mantienen Supabase Auth y Storage (`docs/migracion/README.md:126`, `:128`); solo se importa en `frontend/src/datos/supabase/` (D-24, `:140`). |
| `vite-plugin-pwa` (con `workbox-build` 7.4.1)               | 2.0.0                                                                                                                  | App instalable y sin conexión, como la 2.x (`docs/migracion/README.md:162`).                                                                                  |
| SheetJS (`xlsx`)                                            | 0.20.3 (desde `vendor/npm/xlsx-0.20.3.tgz`)                                                                            | Lectura y exportación de Excel; la 0.20.3 corrige CVE-2023-30533 y CVE-2024-22363 (`vendor/web/LEEME.md:13`).                                                 |
| pdf.js                                                      | 3.11.174 (archivo de `vendor/web/`, no de npm)                                                                         | Leer el PDF del informe final para crear el plan (`frontend/src/features/planes/leer-plan.ts:3-6`).                                                           |
| Pruebas: Vitest + Testing Library + jsdom                   | 4.1.12 · react 16.3.0 · dom 10.4.0 · jsdom 26.1.0                                                                      | Plan §5 «Pruebas» (`docs/migracion/README.md:165`).                                                                                                           |
| PGlite (PostgreSQL en memoria para tipos, huella y pruebas) | 0.5.15                                                                                                                 | Genera los tipos y la huella de la base sin conectarse a Supabase (`frontend/scripts/tipos-bd.mjs:1-3`, `frontend/scripts/huella-bd.mjs:1-3`).                |
| ESLint + `eslint-plugin-boundaries` + `typescript-eslint`   | 9.29.0 · 5.0.1 · 8.34.1                                                                                                | Hacer cumplir las capas (`docs/migracion/README.md:236-237`).                                                                                                 |
| Prettier                                                    | 3.3.3                                                                                                                  | Formato uniforme (motivo no documentado aparte de la configuración del repositorio, `.prettierrc.json`).                                                      |
| Node.js requerido                                           | `>=20` (`frontend/package.json`, `engines`); la integración continua usa Node 22 (`.github/workflows/frontend.yml:21`) | —                                                                                                                                                             |

Previsto en el plan pero **no usado** hoy: React Hook Form y Zod (`docs/migracion/README.md:156`; no figuran en
`frontend/package.json`). La validación de entorno se hace con código propio (`frontend/src/config/entorno.ts:1`, `:29-50`).

### 2.2 Interfaz 2.6.2 (`src/`)

| Pieza                                                                                               | Versión exacta                                                                          | Por qué                                                                                        |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| JavaScript del navegador, sin módulos: 22 archivos `src/js/NN-*.js` unidos en un único `index.html` | 2.6.2 (`package.json`, `version`)                                                       | Funciona sin servidor propio y sin conexión con un solo archivo (`docs/ARQUITECTURA.md:7-12`). |
| supabase-js (servido desde `vendor/web/supabase.min.js`)                                            | 2.45.4                                                                                  | `vendor/web/LEEME.md:7`; cargado por `scripts/build.mjs:83`.                                   |
| SheetJS                                                                                             | 0.20.3                                                                                  | `vendor/web/LEEME.md:8`, `:13`.                                                                |
| pdf.js                                                                                              | 3.11.174                                                                                | `vendor/web/LEEME.md:10`; `src/js/19-planes-de-mejoramiento.js:2673`.                          |
| Font Awesome (íconos)                                                                               | 6.4.0                                                                                   | `vendor/web/LEEME.md:9`.                                                                       |
| Herramientas: ESLint · Prettier                                                                     | 8.57.0 · 3.3.3                                                                          | `package.json`, `devDependencies`.                                                             |
| Node.js requerido                                                                                   | `>=18` (`package.json`, `engines`); CI con Node 22 (`.github/workflows/pruebas.yml:13`) | —                                                                                              |

### 2.3 Base de datos y servicios (Supabase)

| Pieza                                | Versión                                                              | Fuente                                                                     |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| PostgreSQL                           | 17.11 en producción y en `control-entes-prueba`                      | CLAUDE.md, bloqueo 5 («PostgreSQL 17.11»)                                  |
| `pgcrypto` (SHA-256 de la auditoría) | 1.3 en producción                                                    | `supabase/01_schema.sql:11`; `evidencias/produccion_conteos_2026-12-07.md` |
| `pg_cron` / `pg_net`                 | 1.6.4 / 0.20.4 (instaladas en prueba; en producción `pg_cron` 1.6.4) | CLAUDE.md, «LECTURA PREVIA del 38» y «EJECUTADO en control-entes-prueba»   |
| Edge Functions                       | Deno (versión del entorno de Supabase: **por verificar**)            | `supabase/functions/`                                                      |
| Por qué Supabase                     | D-05: «Funciona bien; sin riesgo de traslado»                        | `docs/migracion/README.md:121`                                             |
| Plan contratado                      | Gratuito (sin garantía de servicio ni copias del proveedor)          | CLAUDE.md, hallazgo F-1                                                    |

### 2.4 Backend (`backend/`, en construcción)

| Pieza                                                    | Versión exacta (bloqueada en `backend/uv.lock`)                                                                                                        | Por qué                                                                                                                                                                            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Python                                                   | 3.12 (`requires-python = ">=3.12,<3.13"`, `backend/pyproject.toml:5`); imagen `python:3.12.16-slim` fijada por huella (`backend/Dockerfile:12`, `:26`) | D-01 Python + FastAPI (`docs/migracion/README.md:117`).                                                                                                                            |
| FastAPI · Starlette · Pydantic                           | 0.165.0 · 1.10.0 · 2.14.4                                                                                                                              | D-01.                                                                                                                                                                              |
| uvicorn (servidor ASGI)                                  | 0.55.0                                                                                                                                                 | Arranque del contenedor (`backend/Dockerfile:40`).                                                                                                                                 |
| asyncpg (conexión a PostgreSQL)                          | 0.32.0                                                                                                                                                 | SQL explícito, sin ORM, porque las reglas ya están en la base (`docs/backend/DISENO_BACKEND.md:159-160`). El plan nombraba SQLAlchemy (`docs/migracion/README.md:169`); no se usa. |
| PyJWT con `cryptography`                                 | 2.15.1 · 51.0.1                                                                                                                                        | Verificar la firma del token con las claves públicas JWKS; librería aprobada por Erika el 5-dic-2026 (CLAUDE.md, «Backend»).                                                       |
| uv (gestor de paquetes)                                  | 0.13.12 (imagen fijada por huella, `backend/Dockerfile:10`)                                                                                            | Plan §5 Etapa 2 (`docs/migracion/README.md:169`).                                                                                                                                  |
| Calidad: ruff · mypy (estricto) · import-linter · pytest | 0.17.6 · 2.4.1 · 2.17 · 9.2.0                                                                                                                          | `backend/pyproject.toml` (`[dependency-groups] dev`); capas vigiladas con import-linter (`backend/pyproject.toml`, `[tool.importlinter]`).                                         |
| Contenedor                                               | Docker multi-etapa, usuario sin privilegios `ce`, puerto 8000, chequeo `/salud`                                                                        | `backend/Dockerfile:12-40`                                                                                                                                                         |

### 2.5 Integración continua y tareas (GitHub Actions)

| Flujo                 | Cuándo corre                                  | Qué hace                                                                           | Fuente                                                                                                  |
| --------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `pruebas.yml`         | cada envío y PR                               | Pruebas de la 2.6.2 y de la base (PGlite), Node 22                                 | `.github/workflows/pruebas.yml:4-13`                                                                    |
| `frontend.yml`        | cada envío y PR                               | Pruebas y construcción de la 3.0 en dos zonas horarias                             | `.github/workflows/frontend.yml:6-21`; zonas en CLAUDE.md («frontend (America/Bogota), frontend (UTC)») |
| `backend.yml`         | envíos y PR; trabajo `backend-puerta` siempre | Calidad (Python 3.12), contenedor y, solo en `main`, imagen en ghcr.io             | `.github/workflows/backend.yml:23`, `:41`, `:79`, `:95`, `:137`, `:177`                                 |
| `publicar.yml`        | **solo a mano**                               | Corre todas las pruebas y publica 2.6.2 (raíz), 3.0 (`/v3/`) y prueba (`/prueba/`) | `.github/workflows/publicar.yml:1-7`, `:47-99`                                                          |
| `mantener-activo.yml` | 13:00 y 01:00 UTC                             | Consulta `hoy_colombia()` para que el proyecto gratuito no se pause                | `.github/workflows/mantener-activo.yml:20-21`                                                           |
| `copia-externa.yml`   | lunes 12:00 UTC                               | Descarga la copia y los PDF, cifra con AES-256 y guarda 90 días como artefacto     | `.github/workflows/copia-externa.yml:1-17`                                                              |

Comprobaciones obligatorias de `main`: `pruebas`, `frontend (America/Bogota)`, `frontend (UTC)` y `backend-puerta`
(CLAUDE.md, «HECHO (5-dic-2026…)»).

### 2.6 Otras piezas

| Pieza                        | Versión                                                    | Nota                                                                                                                                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ETL en Python (`etl/`)       | `openpyxl>=3.1`, `pandas>=2.0`, `numpy`, `holidays>=0.106` | Versiones **sin fijar** (`etl/requirements.txt:1-4`); es herramienta de la 2.x (hallazgo AD-26, abierto según la auditoría del 7-dic).                                                                                                   |
| Pruebas de extremo a extremo | `tests/e2e/recorrido.py` con Playwright para Python        | Recorre las pantallas de la **2.6.2** por rol; Playwright se instala aparte y su versión no está fijada en el repositorio (`tests/e2e/recorrido.py:5`); se corre a mano, no en CI. Para la 3.0 no hay E2E (`CALIDAD_Y_PRUEBAS.md` §3.4). |

## 3. Estructura de carpetas

```
control-entes/
├── configuracion.json   URL y clave PUBLICABLE de Supabase y remitente (lo único que configura la 2.6.2)
├── package.json         herramientas de la 2.6.2 (versión 2.6.2)
├── src/                 interfaz 2.6.2
├── public/              service worker, manifiesto e íconos de la 2.6.2
├── frontend/            interfaz 3.0 (React + TypeScript)
├── backend/             backend FastAPI (en construcción, no conectado)
├── supabase/            base de datos: 47 scripts 01-51, instalador 00, consultas, Edge Functions, huella
├── scripts/             construcción, servidor local, publicación, instalador, copias y restauración
├── tests/               pruebas de la 2.6.2 y de la base (PGlite); e2e
├── vendor/              librerías, íconos y fuentes servidos sin internet
├── datos/demo/          datos ficticios de la demostración
├── etl/                 conversión de los Excel de control a CSV (Python, 2.x)
├── docs/                documentación (índice en docs/README.md)
└── .github/workflows/   integración continua, publicación y tareas programadas
```

`datos_privados/` (datos reales) existe solo en el equipo y está excluido de git (`README.md:54`; CLAUDE.md,
«Seguridad»).

| Carpeta                                      | Contenido                                                                                                                                                                                                                                                                                                                                                                        | Fuente                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| raíz                                         | `README.md`, `CHANGELOG.md`, `LICENCIAS-TERCEROS.md`, `configuracion.json`, `package.json`, configuración de ESLint y Prettier                                                                                                                                                                                                                                                   | listado de la raíz en esta tarea                          |
| `src/`                                       | `index.html` (plantilla con marcadores), `css/` (14 hojas `01`-`14`), `js/` (22 archivos `NN-*.js`, dos con el número 19, que comparten un único ámbito), `assets/`                                                                                                                                                                                                              | `ls src/js` = 22; `docs/ARQUITECTURA.md:14-17`            |
| `public/`                                    | `sw.js`, `manifest.webmanifest`, `icons/`                                                                                                                                                                                                                                                                                                                                        | `ls public`                                               |
| `frontend/src/app/`                          | `App.tsx` (proveedores, `HashRouter`), `arranque.ts` (lee el entorno y crea la capa de datos) y las pruebas de cada pantalla (`*.test.tsx`)                                                                                                                                                                                                                                      | `frontend/src/app/arranque.ts:3-8`                        |
| `frontend/src/features/`                     | 17 módulos de pantallas: `actividad`, `auditoria`, `catalogos`, `configuracion`, `cruces`, `cuentas`, `cumplimiento`, `dependencia`, `directorio`, `historico`, `informe`, `mando`, `navegacion`, `notificaciones`, `planes`, `requerimientos`, `sesion`                                                                                                                         | `ls frontend/src/features`                                |
| `frontend/src/dominio/`                      | Reglas puras en TypeScript: semáforo, días hábiles, fechas de Colombia, requerimientos, planes, cumplimiento, roles, menú, lector del Excel de control                                                                                                                                                                                                                           | `docs/migracion/README.md:230`; `ls frontend/src/dominio` |
| `frontend/src/datos/`                        | `contratos/` (interfaces), `supabase/` (única implementación real; `tipos.generados.ts`), `demo/` (implementación en memoria con datos ficticios), `index.ts` (elige según la variante)                                                                                                                                                                                          | `frontend/src/datos/index.ts:1-11`                        |
| `frontend/src/shared/`, `config/`, `styles/` | UI genérica y utilidades; lectura y validación de las variables `VITE_*`; estilos iguales a la 2.x                                                                                                                                                                                                                                                                               | `frontend/src/config/entorno.ts:1`                        |
| `frontend/scripts/`                          | `tipos-bd.mjs` (tipos de la base) y `huella-bd.mjs` (huella del esquema)                                                                                                                                                                                                                                                                                                         | encabezados de ambos archivos                             |
| `backend/src/control_entes/`                 | `main.py` (aplicación FastAPI), `core/` (configuración, conexión a la base, contexto del usuario por transacción, validación del token, permisos, errores, registro), `shared/`, `herramientas/`, `modules/`                                                                                                                                                                     | `ls backend/src/control_entes/core`                       |
| `backend/src/control_entes/modules/`         | 11 módulos en `main` (dc792c6, 8-dic-2026): `identidad`, `auditoria`, `catalogos`, `directorio`, `historico`, `actividad`, `cruces`, `requerimientos`, `sistema`, `cuentas` y `planes` (completo: lectura, escrituras, avances y documentos, importación, papelera, prórrogas, informes, formulación y SIA; PR #126, #128, #133 y #134); cada uno con `api/`, `aplicacion/`, `dominio/`, `infraestructura/`. Los archivos (B-34) van en `core/almacen_supabase.py`, no como módulo | `ls`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md` §1          |
| `backend/tests/`                             | `unit/`, `integracion/`, `contrato/`, `permisos/`, pruebas de mutación                                                                                                                                                                                                                                                                                                           | `ls backend/tests`                                        |
| `supabase/`                                  | **47 scripts** numerados del `01` al `51`, sin 11, 35, 42 ni 50 (contados con `git ls-tree` en e0007f8, 9-dic-2026; el instalador tampoco trae 15, 21, 25 ni 38, `supabase/00_instalar_todo.sql:4-5`), `00_instalar_todo.sql` generado, `consultas/` (lecturas previas, huella, guiones de vuelta atrás), `functions/` (4 Edge Functions), `huella_esquema.json`                                                                                                                                                         | `ls supabase`; `supabase/00_instalar_todo.sql:4-5`        |
| `scripts/`                                   | `build.mjs` (une la 2.6.2), `servidor.mjs`, `publicar-pages.mjs`, `generar-instalador.mjs`, `copia-externa.mjs`, `restaurar-respaldo.mjs`, `restaurar-archivos.mjs`, `mantener-activo.mjs`, otros                                                                                                                                                                                | `ls scripts`                                              |
| `tests/`                                     | Pruebas de reglas, planes, Excel, RLS rol por rol en PGlite, instalador, respaldos y cada script reciente; `e2e/`; `fixtures/` (plantilla vacía)                                                                                                                                                                                                                                 | `ls tests`                                                |
| `vendor/`                                    | `web/` (supabase-js, SheetJS, pdf.js, Font Awesome, fuentes) y `npm/` (SheetJS para las pruebas)                                                                                                                                                                                                                                                                                 | `vendor/web/LEEME.md:5-10`                                |
| `datos/demo/`                                | Datos ficticios de la demostración (revisados: 0 de 5.135 radicados coinciden con los Excel reales)                                                                                                                                                                                                                                                                              | CLAUDE.md, «Plan de traslado» (revisión del 5-nov)        |
| `etl/`                                       | `run_etl.py`, `clean.py`, `extract_directorio.py`, `load.py`                                                                                                                                                                                                                                                                                                                     | `ls etl`                                                  |
| `docs/`                                      | `datic/` (este expediente), `backend/`, `migracion/` (plan y ADR), `manuales/` (5 manuales en Word y PDF), `traslado/`, `diseno/`, `imagenes/`, y guías sueltas (`DESPLIEGUE.md`, `RESPALDOS.md`, `SEGURIDAD.md`, `LEY_1581_README.md`, …)                                                                                                                                       | `ls docs`                                                 |
| `.github/workflows/`                         | 6 flujos (ver §2.5)                                                                                                                                                                                                                                                                                                                                                              | `ls .github/workflows`                                    |

### 3.1 Capas de la 3.0

```
features/  ──►  dominio/  y  datos/contratos        (pantallas)
datos/supabase/, datos/demo/  ──►  datos/contratos  (implementaciones)
dominio/  ──►  nada (TypeScript puro)
```

Fuente: `docs/migracion/README.md:221-234`. Las pantallas no pueden importar `supabase-js`; lo verifican
`eslint-plugin-boundaries` y `no-restricted-imports` en la integración continua (`docs/migracion/README.md:236-237`).
`crearDatos` entrega la implementación demo o la real según `VITE_VARIANTE` (`frontend/src/datos/index.ts:7-11`).

### 3.2 Capas del backend

`api → aplicacion → dominio ← infraestructura` (`docs/backend/DISENO_BACKEND.md:41-55`), vigiladas con contratos de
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
| 1   | El botón «Nuevo» solo aparece para `admin` y `enlace`.                                                                                                                                                                                                                                                            | `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:437-440`; `PUEDE_REGISTRAR = ['admin', 'enlace']` en `frontend/src/features/requerimientos/comun.tsx:81` |
| 2   | La ventana propone la fecha de hoy en Colombia y la fecha límite sumando 10 días hábiles.                                                                                                                                                                                                                         | `PantallaRequerimientos.tsx:227`, `:235-236`                                                                                                                              |
| 3   | Al guardar, el radicado se pasa a mayúsculas y se valida en el navegador: formato `AAAA` + 2 letras + 4-10 dígitos, asunto de 4 o más letras, fechas completas, fecha límite no anterior a la radicación, radicado no repetido en la vigencia.                                                                    | `PantallaRequerimientos.tsx:244-247`; `frontend/src/dominio/requerimientos.ts:143`, `:151-164`                                                                            |
| 4   | La pantalla llama al contrato `requerimientos.crear` con radicado, vigencia, ente, dependencia, asunto y fechas.                                                                                                                                                                                                  | `PantallaRequerimientos.tsx:250-258`                                                                                                                                      |
| 5   | La capa de datos (único lugar con supabase-js) hace `sb.from('requerimientos').insert(o)`.                                                                                                                                                                                                                        | `frontend/src/datos/supabase/index.ts:1034-1037`                                                                                                                          |
| 6   | supabase-js envía la petición a la Data API de Supabase (PostgREST) con la clave publicable y el token de acceso del usuario. **Comportamiento estándar de supabase-js**: la ruta exacta no está escrita en el repositorio; la misma API se ve en `scripts/mantener-activo.mjs:19` (`/rest/v1/rpc/hoy_colombia`). | `frontend/src/datos/supabase/index.ts:51-53`                                                                                                                              |
| 7   | La base ejecuta el INSERT con el rol `authenticated`. La política `req_ins` solo deja insertar a `admin` o a `enlace` en **su** dependencia.                                                                                                                                                                      | `supabase/01_schema.sql:358-361`                                                                                                                                          |
| 8   | `current_rol()` devuelve el rol solo si el perfil está activo, y lo anula si el admin no trae el segundo factor (`aal2`).                                                                                                                                                                                         | `supabase/27_admin_exige_codigo.sql:28-42`                                                                                                                                |
| 9   | Valores que pone el servidor: `id` (`gen_random_uuid()`), `created_by` (`auth.uid()`), `estado` = `abierto`, `created_at`; `fecha_radicacion` por defecto es `hoy_colombia()`.                                                                                                                                    | `supabase/01_schema.sql:89-104`; `supabase/22_fecha_colombia.sql:68`                                                                                                      |
| 10  | Disparador `trg_req_cierre_guard` (antes de insertar): un requerimiento nuevo debe nacer abierto, sin ORFEO de salida, fecha de cierre ni soporte.                                                                                                                                                                | `supabase/39_alinear_permisos_planes.sql:503-525`                                                                                                                         |
| 11  | Restricciones: asunto de más de 3 caracteres; formato del radicado (salvo casos sembrados del histórico); fecha límite ≥ radicación; estado abierto/cerrado coherente con el cierre; llaves foráneas a `entes` y `dependencias`; radicado único entre los creados en la app.                                      | `supabase/01_schema.sql:93-95`, `:111-116`; `supabase/12_operativo_desde_historico.sql:24-28`                                                                             |
| 12  | Disparador `trg_audit_req` (después de insertar): `audit_trigger()` toma un candado, lee el hash anterior, guarda la fila, el usuario y la hora, y calcula el nuevo SHA-256 (celular oculto desde el 41).                                                                                                         | `supabase/01_schema.sql:229-230`; `supabase/41_auditoria_oculta_celular.sql:109-145`                                                                                      |
| 13  | Si algo falla, PostgreSQL deshace todo y la capa de datos traduce el error: radicado u ORFEO duplicado, «Tu rol no tiene permiso» (RLS) u otro.                                                                                                                                                                   | `frontend/src/datos/supabase/index.ts:96-106`                                                                                                                             |
| 14  | Si salió bien: aviso «Requerimiento … registrado» y se invalida la consulta `['requerimientos']` de TanStack Query.                                                                                                                                                                                               | `PantallaRequerimientos.tsx:259-261`                                                                                                                                      |
| 15  | La lista se vuelve a leer de la vista `v_requerimientos`, por páginas de 1000, ordenada por fecha límite.                                                                                                                                                                                                         | `frontend/src/features/requerimientos/comun.tsx:44-50`; `frontend/src/datos/supabase/index.ts:1015-1033`                                                                  |
| 16  | La vista se consulta con los permisos del usuario (`security_invoker`): la política `req_read` deja ver todo a admin, alcalde y control interno, y solo su dependencia a secretario y enlace.                                                                                                                     | `supabase/22_fecha_colombia.sql:71`; `supabase/01_schema.sql:354-357`                                                                                                     |
| 17  | Semáforo: la 3.0 lo calcula en el navegador con la fecha de Colombia y el umbral `dias_rojo` de `config` (5 si no hay): verde si está cerrado, rojo si faltan `dias_rojo` días o menos, amarillo en otro caso. La vista trae también un semáforo calculado en la base con la misma regla.                         | `comun.tsx:53-58`; `frontend/src/dominio/semaforo.ts:27-37`; `supabase/22_fecha_colombia.sql:79-83`                                                                       |

Cerrar el requerimiento (responder) sigue otro camino: se sube el PDF al depósito `soportes` y se llama a la función
`cerrar_requerimiento`, que valida rol, dependencia, ORFEO de 10-20 dígitos, fechas y soporte
(`frontend/src/datos/supabase/index.ts:1038-1055`; `supabase/39_alinear_permisos_planes.sql:181-215`).

## 5. Flujo cuando se conecte el backend (la ruta existe; la 3.0 todavía no la usa)

**Estado real hoy (actualizado el 7-dic-2026 en la noche):** el módulo `requerimientos` **ya existe** en el backend
(B-35, PR #119, validado en `docs/backend/VALIDACION_B34_B35.md`): `GET` y `POST /api/v1/requerimientos`, cierre con PDF,
escalamiento y enlace del soporte (`backend/openapi.json`; `docs/backend/DISENO_BACKEND.md` §18.2). **La 3.0 no está
conectada**: sigue hablando directo con Supabase. Lo de abajo describe el camino de una petición cuando se conecte; solo se
ha probado contra una base PostgreSQL local con datos ficticios, no contra Supabase (B-43, por verificar).

1. La 3.0 sigue iniciando sesión con supabase-js y envía su token al backend en `Authorization: Bearer`
   (`docs/backend/DISENO_BACKEND.md:109-125`).
2. El backend valida la firma del token con las claves públicas JWKS del proyecto (ES256; verificado por curl el
   5-dic-2026 según CLAUDE.md, «Backend») y toma del token solo el usuario, el `aal` y el vencimiento; el rol y la
   dependencia los decide la base (`docs/backend/DISENO_BACKEND.md:117-118`, §14).
3. Ruta: `POST /api/v1/requerimientos`, permitida a admin y enlace, igual que `req_ins`
   (`docs/backend/DISENO_BACKEND.md:308-314`, `:1502`).
4. En una transacción corta, el backend se conecta con el rol `ce_app` (sin `BYPASSRLS`), fija el usuario con alcance
   local (`request.jwt.claims` y `request.jwt.claim.sub`) y se cambia al rol `authenticated`
   (`supabase/37_rol_aplicacion.sql:2-7`; `backend/src/control_entes/core/contexto_bd.py:80-84`). Así las mismas
   políticas RLS, guardas y la auditoría de los pasos 7 a 12 siguen decidiendo (`docs/backend/DISENO_BACKEND.md:144-156`).
5. La conexión a la 3.0 se hará por grupos en 8 días hábiles (lectura, requerimientos, planes, sistema y cuentas;
   autenticación al final), con interruptor y vuelta atrás (CLAUDE.md, «DECISIÓN DE ERIKA (5-dic-2026)»;
   `docs/backend/CONVIVENCIA_SIN_RIESGO.md` §4).

```mermaid
sequenceDiagram
    participant P as App 3.0
    participant F as Backend FastAPI (sin conectar)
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
  propia, la copia externa cifrada y la consulta dos veces al día (`mantener-activo.yml:20-21`) para que el proyecto no se pause (CLAUDE.md, hallazgo F-1).
- **La interfaz habla directo con la base** (Data API pública). El objetivo es que el backend sea el único intermediario
  y luego desactivar la Data API pública (D-20 y D-22, `docs/migracion/README.md:136`, `:138`); no está hecho.
- **Correo SMTP sin configurar**: el resumen semanal y los avisos de planes no envían correos hoy.
- **Código de la 2.6.2 todavía en el repositorio** (`src/`) y en el `index.html` publicado en la raíz, aunque la página
  redirige a `/v3/` y la salida `?version=2` venció el 5-dic-2026 (`src/index.html:5-23`). Sus pruebas siguen en
  `tests/`. Quitarla del todo (y de la publicación) es una tarea de limpieza pendiente.
- **Backend incompleto** (al 8-dic-2026, `main` 156b004): hechos B-24 a B-33 (PR #100, #103 y #109) y,
  validados por otro agente y unidos, B-34 y B-35 (archivos y requerimientos, PR #119), B-36 en sus 4 partes (planes, PR #126, #128, #133 y #134), B-37 (sistema y
  cuentas como reenvío a las Edge Functions con el token del usuario, apagado por defecto, PR #124) y B-38 (celular oculto según el rol en el servidor, PR #132; P-09 sigue abierta). Después de la auditoría DATIC del bloque C (`docs/backend/AUDITORIA_DATIC_BLOQUE_C.md`), validados por otro agente y unidos el 8-dic-2026: tope de tamaño de los cuerpos antes de leerlos (AD-27, PR #138), `/salud/lista`, cabeceras de seguridad y 404/405 en español (AD-31, AD-37 con AD-8 y AD-41, PR #139), contrato de errores y `Bearer` en el OpenAPI, candado de la carga del histórico y tamaño del pool por variable (AD-32, AD-35 y AD-38, PR #140), y la documentación de operación al día (AD-28, PR #136). Quedan para el bloque E AD-33, AD-34, AD-36, AD-39 y AD-40 (`docs/backend/DISENO_BACKEND.md:1848`).
  **Hecho después (8-dic-2026):** pruebas reales contra `control-entes-prueba` (B-43: corrida «Backend · prueba real»
  48131672278, 6 pruebas superadas; CLAUDE.md del proyecto, «B-40/B-41/B-43 HECHO»); prueba de carga B-44
  (`docs/backend/PRUEBA_CARGA_B44.md` §8: con los datos de hoy, 80, 150 y 240 usuarios cumplen con 2 procesos y 20
  conexiones en 4 de 5 corridas; con ×10 el volumen cumple tras el script 49; con ×100 **todavía no cumple**, trabajo en
  curso); y servidor de **preproducción** en Render con la base de prueba (§1). **Sin hacer:** la conexión de la 3.0
  (bloque E) y el alojamiento definitivo, que se define con DATIC (D-19, `docs/migracion/README.md:135`). El rol `ce_app`
  existe solo en `control-entes-prueba` (con contraseña fijada por la responsable el 8-dic-2026); llevarlo a producción
  exige decidir antes el riesgo de `pg_net` (`SEGURIDAD.md` §9.5).

## 7. Por verificar

- Versión de Deno de las Edge Functions en Supabase. (`pgcrypto` en producción: 1.3, verificado el 7-dic-2026.)
- (Resuelto: `tests/e2e/recorrido.py` usa Playwright para Python, sin versión fijada, `tests/e2e/recorrido.py:5`, `:13`.)
- La validez de los diagramas Mermaid se revisó a mano; en este PDF se dibujan con Mermaid 11.17.2, instalado solo para armarlo (no queda en el repositorio).
- (Resuelto: la 2.6.2 se retiró el 20-nov-2026, `src/index.html:5-23`.)
