# Arquitectura · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Describe la aplicación tal como está en el repositorio.

## 1. Vista general

Control de Entes es una aplicación web instalable (PWA), la **3.0** (React + TypeScript, carpeta `frontend/`), que funciona
en el navegador y habla directamente con **Supabase** (PostgreSQL con RLS, autenticación, archivos y funciones de servidor).
Se publica en **GitHub Pages**, ruta `/v3/` de `https://seguimiento-control-entes-cali.github.io/control-entes/`. No se usa
Vercel ni otro hosting.

El **backend propio** (Python + FastAPI, carpeta `backend/`) está **construido y conectado a la 3.0 por grupos**. La 3.0
pregunta al servidor qué grupos están encendidos (`GET /api/v1/interruptor`). Hoy están encendidos, completos (lectura y
escritura), los grupos **«lectura»** (catálogos, auditoría, directorio, histórico, actividad y cruces) y
**«requerimientos»**: sus consultas y lo que en ellos se guarda pasan por el servidor. Los grupos **planes** y **sistema y
cuentas** siguen apagados y van directo a Supabase; se encienden uno por día hábil, cada uno tras revisar el anterior. **Si el servidor falla, la 3.0 vuelve sola a
Supabase:** sin respuesta del interruptor todo queda apagado; una lectura fallida se repite directo en Supabase; una
escritura sin respuesta no se repite sola y se avisa al usuario.

**Servidores propios del backend.** Dos servicios web en **Render**, región **Virginia (EE. UU.)** (la misma de
Supabase), plan Starter, contenedor Docker: **`control-entes-backend`**, el que usa la 3.0, con la base de producción por
medio del rol `ce_app` y despliegue manual; y **`control-entes-backend-prueba`**, de ensayos, con despliegue automático
desde `main` y la base de **prueba** (`control-entes-prueba`) con **datos ficticios**. Comprobación de solo lectura:
`GET /salud/lista` → HTTP 200 `{"estado":"lista","base":"ok"}`. El servidor está
configurado para actualizarse solo cuando las pruebas de GitHub terminan en verde, y `/salud` muestra la versión que corre.

```mermaid
flowchart TB
    U["Usuarios de la Alcaldía<br/>(cinco roles)"]
    APP["App 3.0 en el navegador<br/>(PWA instalable)"]

    subgraph GH["GitHub"]
        REPO["Repositorio<br/>código, pruebas y documentación"]
        ACT["GitHub Actions<br/>prueba cada cambio, publica<br/>y guarda la copia externa cifrada"]
        PAGES["GitHub Pages<br/>App 3.0 (/v3/) y demostración (/prueba/)"]
    end

    subgraph SB["Supabase · producción"]
        AUTH["Inicio de sesión<br/>contraseña y código de dos pasos"]
        PG[("Base de datos PostgreSQL<br/>permisos por rol y auditoría")]
        ST["Archivos<br/>PDF y documentos"]
        EF["Funciones de servidor<br/>cuentas, copias y correo"]
    end

    subgraph RR["Render · servidor real"]
        BKR["Backend propio<br/>control-entes-backend"]
    end

    subgraph RD["Render · ensayos"]
        BK["Backend propio<br/>control-entes-backend-prueba"]
    end

    PRB[("Supabase · base de prueba<br/>datos ficticios")]

    U -- "usa" --> APP
    PAGES -- "entrega la app" --> APP
    APP -- "inicia sesión" --> AUTH
    APP -- "lee y guarda datos" --> PG
    APP -- "sube y descarga PDF" --> ST
    APP -- "pide operaciones de cuentas" --> EF
    EF -- "copia diaria de la base" --> ST
    REPO -- "cada cambio" --> ACT
    ACT -- "publica" --> PAGES
    ACT -- "descarga y cifra la copia" --> ST
    REPO -- "despliega" --> BK
    BK -- "lee y escribe" --> PRB
    APP -- "lectura y requerimientos (grupos encendidos)" --> BKR
    BKR -- "lee y escribe como ce_app" --> PG
    APP -. "planes, sistema y cuentas, uno por día hábil" .-> BKR
```

Lectura del diagrama: las líneas continuas son lo que funciona hoy; la punteada, los grupos del backend que faltan por
encender. Mientras un grupo está apagado, o si el servidor falla, la 3.0 va directo a Supabase. Las
Edge Functions usan la llave de servicio desde variables de entorno (nunca en el código). La copia externa cifrada corre
los lunes 7:00 a. m. y la consulta «mantener activo» a las 8:00 a. m. y 8:00 p. m. de Colombia. El aviso de vencimiento
de requerimientos (función `avisos-requerimientos`, llamada por `pg_cron` de lunes a viernes a las 8:00 a. m.) sale por
correo desde la cuenta institucional; hoy solo al enlace de Control Interno, con las dependencias apagadas.

## 2. Tecnologías y versiones exactas

Versiones leídas de los archivos de dependencias bloqueados (`package-lock.json`, `backend/uv.lock`, `backend/Dockerfile`).

### 2.1 Interfaz 3.0 (`frontend/`)

| Pieza                               | Versión                          | Uso                                                               |
| ----------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| TypeScript (modo estricto) · React  | 5.8.3 · 18.3.1                   | Lenguaje y biblioteca de interfaz                                 |
| Vite · React Router (`HashRouter`)  | 6.4.6 · 7.18.5                   | Construcción; rutas con `#` que funcionan en sitio estático       |
| TanStack Query                      | 5.80.7                           | Caché de consultas                                                |
| `@supabase/supabase-js`             | 2.118.0                          | Único cliente de Supabase, solo en `frontend/src/datos/supabase/` |
| `vite-plugin-pwa`                   | 2.0.0                            | App instalable que abre sin conexión                              |
| SheetJS (`xlsx`) · pdf.js           | 0.20.3 · 3.11.174 (en `vendor/`) | Excel; lectura del informe final en PDF                           |
| Vitest · PGlite                     | 4.1.12 · 0.5.15                  | Pruebas; PostgreSQL en memoria para tipos y huella                |
| ESLint + `eslint-plugin-boundaries` | 9.29.0 · 7.4.5                   | Hace cumplir las capas                                            |
| Node.js                             | ≥ 20 (integración continua: 22)  | —                                                                 |

### 2.2 Base de datos y servicios (Supabase)

| Pieza                | Versión                                         |
| -------------------- | ----------------------------------------------- |
| PostgreSQL           | 17.11 en producción y en `control-entes-prueba` |
| `pgcrypto` (SHA-256) | 1.3 en producción                               |
| `pg_cron` / `pg_net` | 1.6.4 / 0.20.4                                  |
| Edge Functions       | Deno (entorno de Supabase)                      |
| Plan contratado      | Gratuito                                        |

### 2.3 Backend (`backend/`)

| Pieza                                           | Versión                                                                        | Uso                                                      |
| ----------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Python                                          | 3.12 (imagen `python:3.12.16-slim` fijada por huella)                          | Lenguaje                                                 |
| FastAPI · Starlette · Pydantic · uvicorn        | 0.168.0 · 1.10.0 · 2.14.4 · 0.55.0                                             | API y servidor ASGI                                      |
| asyncpg                                         | 0.32.0                                                                         | SQL explícito y parametrizado, sin ORM                   |
| PyJWT con `cryptography`                        | 2.15.1 · 51.0.1                                                                | Verifica la firma del token con las claves públicas JWKS |
| uv | 0.13.17 | Gestor de paquetes                                       |
| ruff · mypy (estricto) · import-linter · pytest | 0.17.7 · 2.4.1 · 2.17 · 9.2.0                                                  | Calidad y capas                                          |
| Contenedor                                      | Docker multietapa, usuario sin privilegios `ce`, puerto 8000, chequeo `/salud` | —                                                        |

### 2.4 Integración continua y tareas (GitHub Actions)

| Flujo                 | Cuándo corre                         | Qué hace                                                                  |
| --------------------- | ------------------------------------ | ------------------------------------------------------------------------- |
| `pruebas.yml`         | Cada envío y solicitud de cambios    | Pruebas de reglas y de la base (PostgreSQL real con PGlite)               |
| `frontend.yml`        | Cada envío y solicitud de cambios    | Pruebas y construcción de la 3.0 en UTC y America/Bogota                  |
| `backend.yml`         | Siempre (trabajo `backend-puerta`)   | Calidad, PostgreSQL 17, contenedor y, solo en `main`, imagen en `ghcr.io` |
| `publicar.yml`        | A pedido, con verificación del sitio | Corre todas las pruebas y publica la 3.0 (`/v3/`) y la demo (`/prueba/`)  |
| `mantener-activo.yml` | 2 veces al día                       | Consulta `hoy_colombia()` para que el proyecto gratuito no se pause       |
| `copia-externa.yml` | Lunes 7:00 a. m. | Descarga la copia y los PDF, cifra con AES-256 y guarda 90 días |
| `secretos.yml` · `vulnerabilidades.yml` | Cada solicitud de cambios, cada envío a `main` y cada lunes | gitleaks; `npm audit`, `pip-audit` y Trivy |
| `backend-paridad.yml` | Cuando cambia el backend, la base o la capa de datos | Compara los dos caminos de la 3.0 (directo y por el backend) |
| `backend-prueba-real.yml` · `backend-carga.yml` | A pedido | Prueba contra la base de prueba; prueba de carga |
| `e2e-app-real.yml` · `e2e-app-real-local.yml` | A pedido | Robot que recorre la 3.0 real con cuentas ficticias, contra la base de prueba o contra una Supabase encendida dentro de GitHub Actions |
| `ensayo-recuperacion.yml` · `paquete-entrega.yml` | A pedido | Ensayo de recuperación en otro servidor con datos ficticios; paquete de entrega para DATIC |
| `render-al-dia.yml` | Todos los días, 7:00 a. m. | Avisa si el servidor de Render quedó atrás del último `main` en verde |

Comprobaciones obligatorias para unir a `main`: `pruebas`, `frontend (America/Bogota)`, `frontend (UTC)` y `backend-puerta`.

## 3. Estructura de carpetas

```
control-entes/
├── frontend/            interfaz 3.0 (React + TypeScript)
├── backend/             backend FastAPI (conectado a la 3.0 por grupos)
├── supabase/            66 scripts 01-69, instalador 00, consultas, Edge Functions, huella del esquema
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

## 4. Flujo de una petición: registrar un requerimiento en la 3.0

Caso: un usuario con rol `enlace` (o `admin`) registra un requerimiento nuevo de un ente de control.

```mermaid
sequenceDiagram
    actor U as Usuario (enlace o admin)
    participant P as App 3.0
    participant B as Base de datos

    U->>P: Llena «Nuevo requerimiento» y guarda
    P->>P: Revisa el formulario y avisa los errores al instante
    P->>B: Envía el registro con la sesión del usuario
    B->>B: Comprueba que el rol puede registrar en esa dependencia
    B->>B: Completa autor, fecha y estado «abierto»
    B->>B: Deja el cambio en la auditoría
    B-->>P: Guardado, o rechazado sin guardar nada
    P-->>U: Lista actualizada con su semáforo, o un mensaje claro
```

En resumen: la pantalla valida en el navegador (formato del radicado, fechas, asunto, radicado no repetido); la base decide
de verdad con la política RLS (solo `admin` o `enlace` de **su** dependencia inserta), pone ella misma el autor, la fecha y
el estado, obliga a que el requerimiento nazca abierto y escribe el eslabón de auditoría. Si algo falla, PostgreSQL deshace
todo y la app muestra un mensaje claro. El semáforo usa la fecha de Colombia y el umbral `dias_rojo` (5 por defecto).

Cerrar un requerimiento sigue otro camino: se sube el PDF al depósito `soportes` y se llama a la función
`cerrar_requerimiento`, que valida rol, dependencia, ORFEO de 10-20 dígitos, fechas y el PDF.

## 5. Flujo con el backend

El módulo de requerimientos ya existe en el backend (`GET` y `POST /api/v1/requerimientos`, cierre con PDF y escalamiento).
Se probó contra una base local con datos ficticios y contra `control-entes-prueba`; no contra producción.

1. La 3.0 sigue iniciando sesión con supabase-js y envía su token al backend en `Authorization: Bearer`.
2. El backend valida la firma con las claves públicas JWKS (ES256) y toma del token solo el usuario, el `aal` y el
   vencimiento; el rol y la dependencia los decide la base.
3. En una transacción corta se conecta con el rol `ce_app` (sin `BYPASSRLS`), fija el usuario con alcance local y se cambia
   al rol `authenticated`: las mismas políticas, guardas y auditoría siguen decidiendo.
4. La conexión de la 3.0 va por grupos, uno por día hábil (lectura, requerimientos, planes, sistema y cuentas;
   autenticación al final), con interruptor y vuelta atrás; hoy están encendidos «lectura» y «requerimientos», así que
   una escritura de requerimientos como la del diagrama ya pasa por el backend; las de planes y de sistema y cuentas
   siguen directo a Supabase hasta que se encienda su grupo.

```mermaid
sequenceDiagram
    participant P as App 3.0
    participant F as Backend FastAPI (grupo de requerimientos, encendido)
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
