# Arquitectura · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Describe la aplicación tal como está en la rama `main`
del repositorio. Lo que no se pudo comprobar dice «por verificar». La versión detallada (versiones exactas, diagramas paso a
paso y fuentes) está en `docs/datic/ARQUITECTURA.md` del repositorio.

## 1. Vista general

Control de Entes 3.0 es una aplicación web instalable (PWA), hecha en React y TypeScript y publicada en GitHub Pages
(`/v3/`). Desde el navegador se conecta a Supabase, que provee la base de datos PostgreSQL, el inicio de sesión, los
archivos y las funciones de servidor. Los permisos se aplican en la base de datos, no en la pantalla. El backend propio
(Python y FastAPI) está construido y funciona en preproducción en Render, conectado a la base de prueba; la 3.0 todavía no
lo usa. En la misma dirección, `/prueba/` publica una demostración de la 3.0 con datos ficticios, que no se conecta a
Supabase.

**Backend propio.** Tiene los módulos completos (requerimientos, planes, sistema, cuentas, archivos y celular oculto según
el rol), está endurecido tras la auditoría DATIC (tope de tamaño de los cuerpos, cabeceras de seguridad y contrato de
errores) y probado contra la base de prueba y con carga. Mientras DATIC decide dónde vive, corre en un servicio de
**Render** (`control-entes-backend-prueba`, región Virginia, EE. UU., la misma de Supabase), en contenedor, con despliegue
automático desde `main` y datos ficticios; responde a su comprobación de salud. La conexión de la 3.0 se hará al final, por
módulos, reversible y con aprobación de la responsable.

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

    subgraph RD["Render · preproducción"]
        BK["Backend propio<br/>Python y FastAPI"]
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
    APP -. "conexión futura" .-> BK
```

Lectura del diagrama: las líneas continuas son lo que funciona hoy; la punteada, lo construido que aún no se usa. El
diagrama detallado, con cada servicio y conexión, está en la versión detallada.

## 2. Tecnologías principales

| Capa                      | Tecnología                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Interfaz 3.0              | TypeScript (modo estricto) y React 18; construcción con Vite; PWA que abre sin red   |
| Base de datos y servicios | Supabase, plan gratuito: PostgreSQL 17.11, Auth, Storage y Edge Functions (Deno)     |
| Tareas en la base         | `pg_cron` y `pg_net` (copia diaria)                                                  |
| Backend                   | Python 3.12 y FastAPI; `asyncpg` con SQL parametrizado, sin ORM                      |
| Contenedor                | Docker multietapa, usuario sin privilegios, puerto 8000                              |
| Construcción              | Node.js (22 en la integración continua; mínimo 20)                                   |
| Integración continua      | GitHub Actions                                                                       |

Las versiones exactas están fijadas en `package-lock.json`, `backend/uv.lock` y `backend/Dockerfile`, y se listan en la
versión detallada.

### 2.1 Integración continua

Flujos, comprobaciones obligatorias y tareas programadas: ver el capítulo 7 (Calidad y pruebas).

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

La pantalla revisa el formulario para avisar de inmediato los errores, pero la decisión final la toma la base de datos:
comprueba que el rol puede registrar en esa dependencia, completa ella misma el autor, la fecha y el estado, y deja el
cambio en la auditoría. Si algo falla, no se guarda nada y el usuario ve un mensaje claro. El cierre de un requerimiento
(radicado ORFEO y PDF) se describe en el capítulo 5 (Funcionalidades, §5.1).

## 5. Flujo cuando se conecte el backend (la ruta existe; la 3.0 todavía no la usa)

Cuando la 3.0 se conecte, el backend será el intermediario: recibe cada petición con la sesión del usuario, comprueba que es
auténtica (verifica su firma con las claves públicas del proyecto, publicadas como JWKS) y la ejecuta en la base con la
identidad de ese usuario. Así, los permisos, las reglas y la auditoría siguen siendo exactamente los mismos que hoy. Está
probado contra la base de prueba. La conexión se hará por grupos en 8 días hábiles (lectura, requerimientos, planes,
sistema y cuentas; autenticación al final), con interruptor y vuelta atrás.

## 6. Lo que esta arquitectura todavía no resuelve

- Producción en el plan gratuito de Supabase, sin acuerdo de servicio.
- La interfaz habla directo con la base; el objetivo es que el backend sea el único intermediario.
- Backend sin conectar a la 3.0 y sin alojamiento definitivo.
- Correo SMTP sin configurar.

El detalle y el responsable de cada punto están en el capítulo 8 (Siguientes pasos y decisiones de DATIC).

## 7. Por verificar

- Versión de Deno de las Edge Functions en Supabase.
