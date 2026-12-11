# Arquitectura · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Describe la aplicación tal como está en la rama `main`
del repositorio. Lo que no se pudo comprobar dice «por verificar».

## 1. Vista general

Control de Entes es una aplicación web instalable (PWA), la **3.0** (React + TypeScript, carpeta `frontend/`), que funciona
en el navegador y habla directamente con **Supabase** (PostgreSQL con RLS, autenticación, archivos y funciones de servidor).
Se publica en **GitHub Pages**, ruta `/v3/` de `https://seguimiento-control-entes-cali.github.io/control-entes/`. No se usa
Vercel ni otro hosting.

El **backend propio** (Python + FastAPI, carpeta `backend/`) está **construido y no conectado**: ninguna pantalla lo llama.
La conexión se hará al final, por módulos, reversible y con aprobación de la responsable.

**Servidor propio del backend (preproducción, provisional).** Mientras DATIC decide dónde vive el backend, corre en un
servicio web de **Render** llamado `control-entes-backend-prueba`, región **Virginia (EE. UU.)** (la misma de Supabase),
plan Starter, contenedor Docker con despliegue automático desde `main`. Apunta a la base de **prueba**
(`control-entes-prueba`) con **datos ficticios**, y la 3.0 todavía no lo usa. Comprobación de solo lectura:
`GET /salud/lista` → HTTP 200 `{"estado":"lista","base":"ok"}`. DATIC decide si sigue ahí o pasa a servidores de la Alcaldía.

```mermaid
flowchart TB
    U["Usuario: funcionario de la Alcaldía<br/>roles admin, alcalde, control_interno, secretario, enlace"]

    subgraph NAV["Navegador (Chrome, Edge) · PWA instalable"]
        V3["App 3.0 · React 18 + TypeScript<br/>frontend/ · publicada en /v3/"]
        SW["Service worker (vite-plugin-pwa)<br/>guarda solo la app, nunca datos"]
    end

    subgraph GH["GitHub (organización seguimiento-control-entes-cali)"]
        PAGES["GitHub Pages<br/>sitio estático: /v3/ y /prueba/"]
        ACT["GitHub Actions<br/>pruebas · frontend · backend<br/>publicar (a mano) · mantener-activo (2 al día)<br/>copia-externa cifrada (lunes)"]
        GHCR["ghcr.io<br/>imagen del backend (solo en envíos a main)"]
    end

    subgraph SB["Supabase · plan gratuito · proyecto de producción (East US)"]
        AUTH["Supabase Auth<br/>correo + contraseña + TOTP (aal2)"]
        API["Data API (PostgREST)<br/>/rest/v1 · tablas, vistas y RPC"]
        PG[("PostgreSQL 17.11 · RLS en todas las tablas<br/>auditoría SHA-256<br/>repositorio: 27 tablas, 57 funciones, 47 disparadores<br/>(producción: 26 tablas, sin el script 24)")]
        ST["Storage<br/>4 depósitos privados:<br/>soportes, archivo, respaldos, plantillas"]
        EF["Edge Functions (Deno)<br/>gestion-cuentas · respaldo<br/>resumen-semanal<br/>(avisos-planes: sin desplegar)"]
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
    FAPI -. "archivos con el token del usuario<br/>(apagado por defecto)" .-> ST
    FAPI -. "reenvía con el token del usuario<br/>(apagado por defecto)" .-> EF
```

Lectura del diagrama: las líneas continuas son lo que funciona hoy; las punteadas, lo construido que aún no se usa. Las
Edge Functions usan la llave de servicio desde variables de entorno (nunca en el código). La copia externa cifrada corre
los lunes 7:00 a. m. y la consulta «mantener activo» a las 8:00 a. m. y 8:00 p. m. de Colombia.

## 2. Tecnologías y versiones exactas

Versiones leídas de los archivos de dependencias bloqueados (`package-lock.json`, `backend/uv.lock`, `backend/Dockerfile`).

### 2.1 Interfaz 3.0 (`frontend/`)

| Pieza                                    | Versión                           | Uso                                                       |
| ---------------------------------------- | --------------------------------- | --------------------------------------------------------- |
| TypeScript (modo estricto) · React       | 5.8.3 · 18.3.1                    | Lenguaje y biblioteca de interfaz                         |
| Vite · React Router (`HashRouter`)       | 6.4.5 · 7.18.5                    | Construcción; rutas con `#` que funcionan en sitio estático |
| TanStack Query                           | 5.80.7                            | Caché de consultas                                        |
| `@supabase/supabase-js`                  | 2.118.0                           | Único cliente de Supabase, solo en `frontend/src/datos/supabase/` |
| `vite-plugin-pwa`                        | 2.0.0                             | App instalable que abre sin conexión                      |
| SheetJS (`xlsx`) · pdf.js                | 0.20.3 · 3.11.174 (en `vendor/`)  | Excel; lectura del informe final en PDF                   |
| Vitest · PGlite                          | 4.1.12 · 0.5.15                   | Pruebas; PostgreSQL en memoria para tipos y huella        |
| ESLint + `eslint-plugin-boundaries`      | 9.29.0 · 5.0.1                    | Hace cumplir las capas                                    |
| Node.js                                  | ≥ 20 (integración continua: 22)   | —                                                         |

### 2.3 Base de datos y servicios (Supabase)

| Pieza                        | Versión                                                     |
| ---------------------------- | ----------------------------------------------------------- |
| PostgreSQL                   | 17.11 en producción y en `control-entes-prueba`             |
| `pgcrypto` (SHA-256)         | 1.3 en producción                                           |
| `pg_cron` / `pg_net`         | 1.6.4 / 0.20.4                                              |
| Edge Functions               | Deno (versión del entorno de Supabase: **por verificar**)  |
| Plan contratado              | Gratuito (sin garantía de servicio ni copias del proveedor) |

### 2.4 Backend (`backend/`)

| Pieza                                   | Versión                                                    | Uso                                                      |
| --------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------- |
| Python                                  | 3.12 (imagen `python:3.12.16-slim` fijada por huella)      | Lenguaje                                                 |
| FastAPI · Starlette · Pydantic · uvicorn | 0.165.0 · 1.10.0 · 2.14.4 · 0.55.0                         | API y servidor ASGI                                      |
| asyncpg                                 | 0.32.0                                                     | SQL explícito y parametrizado, sin ORM                   |
| PyJWT con `cryptography`                | 2.15.1 · 51.0.1                                            | Verifica la firma del token con las claves públicas JWKS |
| uv                                      | 0.13.12                                                    | Gestor de paquetes                                       |
| ruff · mypy (estricto) · import-linter · pytest | 0.17.6 · 2.4.1 · 2.17 · 9.2.0                       | Calidad y capas                                          |
| Contenedor                              | Docker multietapa, usuario sin privilegios `ce`, puerto 8000, chequeo `/salud` | —                                     |

### 2.5 Integración continua y tareas (GitHub Actions)

| Flujo                 | Cuándo corre                          | Qué hace                                                                    |
| --------------------- | ------------------------------------- | --------------------------------------------------------------------------- |
| `pruebas.yml`         | Cada envío y solicitud de cambios     | Pruebas de reglas y de la base (PostgreSQL real con PGlite)                 |
| `frontend.yml`        | Cada envío y solicitud de cambios     | Pruebas y construcción de la 3.0 en UTC y America/Bogota                    |
| `backend.yml`         | Siempre (trabajo `backend-puerta`)    | Calidad, PostgreSQL 17, contenedor y, solo en `main`, imagen en `ghcr.io`   |
| `publicar.yml`        | **Solo a mano**                       | Corre todas las pruebas y publica la 3.0 (`/v3/`) y la demo (`/prueba/`)    |
| `mantener-activo.yml` | 2 veces al día                        | Consulta `hoy_colombia()` para que el proyecto gratuito no se pause         |
| `copia-externa.yml`   | Lunes 7:00 a. m.                      | Descarga la copia y los PDF, cifra con AES-256 y guarda 90 días             |

Comprobaciones obligatorias para unir a `main`: `pruebas`, `frontend (America/Bogota)`, `frontend (UTC)` y `backend-puerta`.

## 3. Estructura de carpetas

```
control-entes/
├── frontend/            interfaz 3.0 (React + TypeScript)
├── backend/             backend FastAPI (construido, no conectado)
├── supabase/            47 scripts 01-51, instalador 00, consultas, Edge Functions, huella del esquema
├── scripts/             construcción, publicación, instalador, copias y restauración
├── tests/               pruebas de la base (PGlite) y de las reglas
├── vendor/              librerías, íconos y fuentes servidos sin internet
├── datos/demo/          datos ficticios de la demostración
├── docs/                documentación (este expediente en docs/datic/)
└── .github/workflows/   integración continua, publicación y tareas programadas
```

Los datos reales no están en el repositorio (`datos_privados/` existe solo en el equipo y está excluido de git).

### 3.1 Capas de la 3.0

```
features/ (pantallas)          ──► dominio/ y datos/contratos
datos/supabase/, datos/demo/   ──► datos/contratos (implementaciones)
dominio/                       ──► nada (TypeScript puro)
```

Las pantallas no pueden importar `supabase-js`; lo verifica ESLint en la integración continua. `dominio/` reúne las reglas
puras (semáforo, días hábiles, fechas de Colombia, planes, cumplimiento, roles, menú). `features/` tiene 17 módulos de
pantallas.

### 3.2 Capas del backend

`api → aplicacion → dominio ← infraestructura`, vigiladas con import-linter: el dominio y la aplicación no pueden importar
FastAPI, Starlette ni asyncpg. 11 módulos: identidad, auditoría, catálogos, directorio, histórico, actividad, cruces,
requerimientos, sistema, cuentas y planes.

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

En resumen: la pantalla valida en el navegador (formato del radicado, fechas, asunto, radicado no repetido); la base decide
de verdad con la política RLS (solo `admin` o `enlace` de **su** dependencia inserta), pone ella misma el autor, la fecha y
el estado, obliga a que el requerimiento nazca abierto y escribe el eslabón de auditoría. Si algo falla, PostgreSQL deshace
todo y la app muestra un mensaje claro. El semáforo usa la fecha de Colombia y el umbral `dias_rojo` (5 por defecto).

Cerrar un requerimiento sigue otro camino: se sube el PDF al depósito `soportes` y se llama a la función
`cerrar_requerimiento`, que valida rol, dependencia, ORFEO de 10-20 dígitos, fechas y el PDF.

## 5. Flujo cuando se conecte el backend (la ruta existe; la 3.0 todavía no la usa)

El módulo de requerimientos ya existe en el backend (`GET` y `POST /api/v1/requerimientos`, cierre con PDF y escalamiento).
Se probó contra una base local con datos ficticios y contra `control-entes-prueba`; no contra producción.

1. La 3.0 sigue iniciando sesión con supabase-js y envía su token al backend en `Authorization: Bearer`.
2. El backend valida la firma con las claves públicas JWKS (ES256) y toma del token solo el usuario, el `aal` y el
   vencimiento; el rol y la dependencia los decide la base.
3. En una transacción corta se conecta con el rol `ce_app` (sin `BYPASSRLS`), fija el usuario con alcance local y se cambia
   al rol `authenticated`: las mismas políticas, guardas y auditoría siguen decidiendo.
4. La conexión de la 3.0 se hará por grupos en 8 días hábiles (lectura, requerimientos, planes, sistema y cuentas;
   autenticación al final), con interruptor y vuelta atrás.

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

## 6. Lo que esta arquitectura todavía no resuelve

- **Supabase en plan gratuito**, sin garantía de servicio ni copias del proveedor; por eso existen la copia diaria propia,
  la copia externa cifrada y la consulta dos veces al día para que el proyecto no se pause.
- **La interfaz habla directo con la base** (Data API pública). El objetivo es que el backend sea el único intermediario y
  luego desactivar la Data API pública; no está hecho.
- **Correo SMTP sin configurar**: el resumen semanal y los avisos de planes no envían correos hoy.
- **Backend sin conectar.** Módulos completos (requerimientos, planes, sistema, cuentas, archivos y celular oculto según el
  rol), endurecido tras la auditoría DATIC (tope de tamaño de los cuerpos, cabeceras de seguridad, contrato de errores).
  Probado contra la base de prueba y con carga; en preproducción en Render. **Sin hacer:** la conexión de la 3.0 y el
  alojamiento definitivo, que se define con DATIC. El rol `ce_app` existe solo en `control-entes-prueba`; llevarlo a
  producción exige decidir antes el riesgo de `pg_net` (capítulo de Seguridad, §9.5).

## 7. Por verificar

- Versión de Deno de las Edge Functions en Supabase.
- Los diagramas se dibujan con Mermaid 11.17.2.
