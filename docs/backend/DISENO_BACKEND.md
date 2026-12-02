# Diseño del backend · Control de Entes

> **Qué es:** cómo debe quedar el backend FastAPI (capas, módulos, seguridad, conexión a la base, concurrencia, pruebas y
> lista de endpoints). Se apoya en [INVENTARIO.md](INVENTARIO.md). No contiene código.
> **Fecha:** 1-dic-2026 · **Rama:** `feat/backend-diseno` · **Autor:** agente arquitecto (Claude), a pedido de Erika.
> **Regla:** cada afirmación sobre el repositorio lleva `archivo:línea`; lo no comprobado dice **«por verificar»**. Las
> versiones de librerías de Python que no se confirmaron en esta tarea quedan «por verificar».

## 0. Decisiones de partida (ya tomadas)

| Decisión | Fuente |
|---|---|
| D-01 Python + FastAPI | `docs/migracion/README.md:117` |
| D-02 monolito modular por capas | `README.md:118` |
| D-05 la base sigue en Supabase (PostgreSQL) | `README.md:121` |
| D-10 Supabase Auth se mantiene | `README.md:126` |
| D-12 archivos en Supabase Storage | `README.md:128` |
| D-20 a futuro el backend es el único intermediario | `README.md:136` |
| El backend lo construimos nosotros, en `backend/`, sin tocar lo que corre | CLAUDE.md, sección «Backend (decisión de Erika, 1-dic-2026)» |
| Base = almacenamiento y **última defensa** (llaves, `check`, RLS, auditoría se quedan) | `docs/HOJA_DE_RUTA_README.md:96-103` |
| Permisos por rol en cada endpoint, negar por defecto | `docs/HOJA_DE_RUTA_README.md:109-116` |
| Meta: unos 80 usuarios simultáneos | encargo de Erika del 1-dic-2026 (no está escrita aún en `docs/`; ver PREGUNTAS_ABIERTAS P-05) |

**Entorno del equipo (dato del coordinador, 1-dic-2026, no comprobado por este agente):** Python 3.12.16 y uv 0.13.12
instalados por usuario; FastAPI 0.165.0, uvicorn 0.55.0 y pytest 9.2.0 instalaron y corrieron una prueba; PostgreSQL 17.12
portátil en instalación (localhost, puerto 54329); **Docker no es posible sin administrador**: el contenedor se construye y
prueba en GitHub Actions. Versión de PostgreSQL de producción: **por verificar**.

## 1. Principios

1. **No romper lo publicado.** La 2.6.2 y la 3.0 siguen hablando directo con Supabase hasta que cada módulo se cambie,
   con aprobación (`docs/HOJA_DE_RUTA_README.md:18`).
2. **Las protecciones de la base no se quitan.** RLS, `current_rol()`, guardas, RPC y auditoría siguen siendo la última
   defensa (D-08 `README.md:124`, D-09 `README.md:125`). El backend agrega una primera capa de permisos, no la reemplaza.
3. **Funcionalmente equivalente.** Mismas reglas y mismos mensajes que hoy (`README.md:47`).
4. **Sin estado en memoria**, para correr varias copias (`docs/HOJA_DE_RUTA_README.md:137`).
5. **Portátil:** un contenedor; el alojamiento lo decide DATIC (D-19, `README.md:135`).

## 2. Capas y módulos

### 2.1 Capas (de `docs/migracion/README.md:399-407`)

```
api  ──►  aplicacion  ──►  dominio  ◄──  infraestructura
```

| Capa | Contiene | No puede |
|---|---|---|
| `api/` | Rutas FastAPI, esquemas Pydantic, dependencias de sesión y permiso | reglas de negocio ni SQL |
| `aplicacion/` | Casos de uso, verificación de permisos, unidad de trabajo (una transacción por petición) | importar FastAPI ni el controlador de la base |
| `dominio/` | Reglas puras (p. ej. días hábiles, aviso diario), interfaces | importar infraestructura |
| `infraestructura/` | Repositorios SQL, adaptadores de Auth, Storage, SMTP | ser importada por `dominio/` |

Las fronteras se revisan con una herramienta de reglas de importación (el plan nombra `import-linter`,
`README.md:171`; versión por verificar).

### 2.2 Módulos y orden

Orden de la hoja de ruta (`docs/HOJA_DE_RUTA_README.md:148-150`): `identidad`, `auditoria`, `catalogos`, `directorio`,
`historico`, `analitica`, `archivo`, `requerimientos`, `notificaciones`, `planes`, `respaldos`.

**Hallazgo:** los contratos reales de la 3.0 no son esos 11 módulos sino 12 repositorios: `auth`, `identidad`,
`catalogos`, `directorio`, `historico`, `auditoria`, `actividad`, `cruces`, `requerimientos`, `cuentas`, `sistema`,
`planes` (`frontend/src/datos/contratos/index.ts:374-386`). Como el cambio de Supabase a API se hace **por contrato**
(`frontend/src/datos/index.ts:11`), propongo que la API exponga un grupo de rutas **por contrato** y que el código interno
use los módulos del plan. Correspondencia:

| Contrato 3.0 | Módulo backend | Prefijo de rutas |
|---|---|---|
| `auth`, `identidad`, `cuentas` | `identidad` | `/api/v1/auth`, `/api/v1/identidad`, `/api/v1/cuentas` |
| `auditoria` | `auditoria` | `/api/v1/auditoria` |
| `catalogos` | `catalogos` (+ `archivo` para plantillas) | `/api/v1/catalogos` |
| `directorio` | `directorio` | `/api/v1/directorio` |
| `historico` | `historico` | `/api/v1/historico` |
| `actividad`, `cruces` | `analitica` y `notificaciones` | `/api/v1/actividad`, `/api/v1/cruces` |
| `requerimientos` | `requerimientos` (+ `archivo`) | `/api/v1/requerimientos` |
| `planes` | `planes` (+ `archivo`) | `/api/v1/planes` |
| `sistema` | `respaldos` y configuración | `/api/v1/sistema` |

`archivo` es un módulo transversal (adaptador de Storage) que usan requerimientos, planes y catálogos. Decisión en
PREGUNTAS_ABIERTAS P-03.

### 2.3 Carpetas (basado en `docs/migracion/README.md:414-424`)

```
backend/
├── pyproject.toml · uv.lock · Dockerfile · .env.example (sin valores secretos)
├── src/control_entes/
│   ├── main.py
│   ├── core/        configuración, base de datos y contexto de usuario, sesión, permisos, errores, registro
│   ├── shared/      días hábiles, paginación, tipos
│   ├── modules/<modulo>/{api,aplicacion,dominio,infraestructura}/
│   └── worker/      tareas programadas (solo cuando se retiren las Edge Functions)
└── tests/{unit,contrato,permisos,integracion,carga}/
```

Alembic: el plan lo prevé (D-06 `README.md:122`) con línea base desde el instalador y `alembic stamp`
(`docs/migracion/F4_BASE_BAJO_CONTROL.md:43-45`). Recomiendo **no** usarlo mientras las apps publicadas sigan dependiendo
de los scripts numerados: duplicaría la fuente de verdad (PREGUNTAS_ABIERTAS P-08).

## 3. Autenticación

### 3.1 Cómo se valida hoy en el servidor (lo que ya existe)
Las cuatro Edge Functions reciben el token de acceso en `Authorization: Bearer`, lo validan **llamando a Supabase Auth**
(`auth.getUser(jwt)`: `gestion-cuentas/index.ts:56`, `respaldo/index.ts:76`, `resumen-semanal/index.ts:129`,
`avisos-planes/index.ts:61`), leen `profiles` (`gestion-cuentas/index.ts:58`) y exigen `aal2` leyendo el campo `aal` del
token (`gestion-cuentas/index.ts:37-43`).

### 3.2 Propuesta por etapas

**Etapa de convivencia (B y C del plan):** la 3.0 sigue iniciando sesión con `supabase-js` como hoy
(`frontend/src/datos/supabase/index.ts:167`) y manda su token de acceso al backend en `Authorization: Bearer`. El backend:
1. Valida el token. Dos métodos posibles, **método exacto por verificar** (no está en el repositorio cómo firma el proyecto
   sus tokens):
   - (a) igual que las Edge Functions: preguntar a Supabase Auth por el usuario del token (probado en este proyecto, cuesta
     una llamada de red por petición; se puede guardar en caché unos segundos por huella del token);
   - (b) verificar la firma localmente (claves públicas del proyecto o secreto compartido), revisando vencimiento y
     audiencia. Más rápido; requiere confirmar el tipo de firma del proyecto.
   Recomendación: empezar con (a) y pasar a (b) cuando se confirme el método (PREGUNTAS_ABIERTAS P-01).
2. Toma del token **solo** `sub` (usuario), `aal` y vencimiento. El rol y la dependencia **no** se aceptan del cliente:
   se leen de `profiles` (o se dejan a `current_rol()`/`current_dep()` dentro de la transacción).
3. Rechaza con 401 un token vencido o inválido y con 403 lo que no permita la matriz (§5).

**Etapa final (D-21, `README.md:137`):** ingreso, código de dos pasos, renovación y salida **a través del backend**, con
cookie httpOnly + Secure + SameSite=Strict y cabecera anti-CSRF (`README.md:432-433`). Las rutas exactas de la API de
Supabase Auth que habría que llamar: **por verificar** (el repositorio solo usa `supabase-js`). Las funciones de dos pasos
que hoy usa la 3.0 están en `frontend/src/datos/supabase/index.ts:188-273` (inventario §8) y deberán tener su endpoint.

### 3.3 CORS
Solo los orígenes publicados (hoy `https://seguimiento-control-entes-cali.github.io`, según CLAUDE.md) y `localhost` en
desarrollo. Sin comodines.

## 4. Conexión a la base

### 4.1 Lo que hay y lo que falta (verificado en `supabase/*.sql`)

| Pieza | ¿Existe? | Fuente |
|---|---|---|
| Rol propio `ce_app` sin `BYPASSRLS` | **No** | sin resultados de `ce_app` / `create role` en `supabase/[0-3]*.sql`; el plan lo pide en `README.md:434` |
| Roles `anon`, `authenticated`, `service_role` | Los crea Supabase (en pruebas se simulan) | `tests/ayuda-pglite.mjs:23` |
| `auth.uid()` y `auth.jwt()` | Los da Supabase; su definición real **por verificar**. En las pruebas: `auth.uid()` lee `request.jwt.claim.sub` y `auth.jwt()` lee `request.jwt.claims` | `tests/rls.test.mjs:33-34` |
| Forma de "actuar como un usuario" en una transacción | Probada en PGlite: fijar `request.jwt.claim.sub`, fijar `request.jwt.claims` con `aal`, `set local role authenticated` | `tests/rls.test.mjs:88-92`, `tests/llaves-foraneas.test.mjs:43-45` |

### 4.2 Diseño
- El backend se conecta con un rol **`ce_app`** (nombre del plan, `README.md:434`): con inicio de sesión, **sin**
  `BYPASSRLS`, sin ser dueño de tablas, **sin permisos propios sobre tablas ni funciones** y con permiso solo para
  **cambiarse** al rol `authenticated` (sin heredar sus permisos). Así, si un error del backend olvidara fijar el usuario,
  la consulta falla con «permiso denegado» en vez de ejecutarse sin control. Esto importa por las tres funciones que
  saltan su control cuando no hay usuario (INVENTARIO §10.2). La forma de declarar «puede cambiarse pero no hereda»
  depende de la versión de PostgreSQL de producción (**por verificar**).
- **En cada transacción**, antes de cualquier consulta: fijar (con alcance local a la transacción) `request.jwt.claims`
  con `sub`, `role = authenticated` y el `aal` del token validado, fijar también `request.jwt.claim.sub` (lo usa la
  simulación de las pruebas; cuál lee el `auth.uid()` real es por verificar, por eso se fijan los dos) y cambiar al rol
  `authenticated`. Con eso funcionan sin cambios `current_rol()` (`27:28`), `current_dep()` (`01:81`), las políticas, los
  `default auth.uid()` (INVENTARIO §1) y la firma de la auditoría (`01:185`).
- **Transacción por petición**, corta. Nada de transacciones abiertas entre peticiones.
- **Pooler de Supabase en modo transacción** (`README.md:437`), que exige desactivar la caché de sentencias preparadas
  del controlador. El nombre de usuario y el puerto del pooler para un rol propio: **por verificar** en el panel.
- Controlador: el plan nombra SQLAlchemy 2.0 asíncrono + asyncpg (`README.md:169`); versiones por verificar. Recomiendo
  SQL explícito (las tablas ya tienen sus reglas en la base) en vez de modelos ORM completos.

### 4.3 Tareas con privilegio (copias, avisos, cuentas)
Hoy usan la llave `service_role` dentro de las Edge Functions (INVENTARIO §6) y `respaldo_lote` solo la ejecuta
`service_role` (`23:40-41`). Propuesta: **el backend no recibe la llave `service_role` al principio**. Para crear copias,
gestionar cuentas, probar el resumen o ver la vista previa de avisos, el backend **reenvía la petición a la Edge Function
existente con el token del propio usuario**, que ya verifica admin + `aal2` (`gestion-cuentas/index.ts:56-62`). Las
funciones se trasladan a Python después, una a una, con prueba de paridad (`tests/avisos-planes.test.cjs` y
`supabase/functions/avisos-planes/reglas.js` ya separan las reglas para ese traslado, según CLAUDE.md).

### 4.4 Storage
El backend sube y baja archivos de Storage **con el token del usuario** (`README.md:438`), de modo que las políticas de
`storage.objects` (INVENTARIO §7) sigan decidiendo. Enlaces temporales: mismos tiempos que hoy (300 s para soportes,
`frontend/src/datos/supabase/index.ts:1065`; 120 s para copias, `:925`). Las rutas exactas de la API de Storage: por
verificar.

## 5. Permisos por endpoint

Reglas (de `docs/HOJA_DE_RUTA_README.md:109-116`):
1. **Negar por defecto:** una ruta sin regla declarada responde 403; una prueba recorre todas las rutas registradas y
   falla si alguna no declara sus roles.
2. **La dependencia sale de la sesión**, nunca del cuerpo ni de la dirección.
3. **El rol se verifica en el servidor en cada llamada**, leyendo `profiles` (rol, activo, dependencia) y el `aal` del
   token con la misma regla de `current_rol()` (`27:30-39`): admin sin `aal2` = sin rol; alcalde y control interno sin
   `aal2` y con factor verificado = sin rol. Para saber si tiene factor verificado el backend puede llamar a la misma
   función `current_rol()` dentro de la transacción en vez de reimplementarla (recomendado: una sola fuente).
4. **Una prueba por cada par endpoint × rol**.
5. **Todo intento denegado se registra** en el registro técnico (rol, ruta, hora, id de petición), sin datos personales.

La columna «Roles» de la §10 sale de las políticas y funciones reales (INVENTARIO §1 y §3), no de `MODELO_DE_DATOS.md`,
como pide `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:93-94`. Donde la política filtra filas (dependencia), el backend deja
pasar el rol y **la base** recorta las filas.

## 6. Auditoría
- La cadena `audit_log` la siguen escribiendo los disparadores (`01:178-210`); el backend nunca escribe en ella
  (`docs/ARQUITECTURA.md:95`).
- Como el backend fija el usuario por transacción, la auditoría seguirá firmando con el id real (`01:185`), no «sistema».
- Prueba obligatoria tras cada bloque: `verificar_cadena_auditoria()` con `ok = true`
  (`docs/HOJA_DE_RUTA_README.md:26`).
- **Cuello de botella conocido:** cada escritura auditada toma el candado global `pg_advisory_xact_lock(727001)`
  (`01:188`), y `verificar_cadena_auditoria()` recorre toda la tabla (`01:260`). Con 80 usuarios, las escrituras se
  ponen en fila en la base aunque el backend tenga muchas conexiones. Medir antes de cambiar (P25 y P28,
  `docs/LEY_1581_README.md:212`, `:215`). Consecuencia de diseño: transacciones de escritura cortas (sin llamadas de red
  dentro), y la verificación completa de la cadena solo a pedido y con límite de frecuencia.
- Registro técnico del backend (aparte de la cadena): una línea por petición con id, ruta, rol, código y duración.

## 7. Cifrado y enmascarado (Ley 1581)
- **Celular cifrado:** lo diseña la Fase 1, bloque C (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:66-78`; decisión C0 pendiente).
  El backend solo **consume** la función que entregue el número a los roles autorizados (C3, `:72`); la clave queda en la
  bóveda de Supabase, nunca en el backend ni en el repositorio (`docs/HOJA_DE_RUTA_README.md:63`).
- **Enmascarado en el servidor (P13, `docs/LEY_1581_README.md:188`):** hoy `maskPII` corre en el navegador
  (`docs/LEY_1581_README.md:154`). El backend aplicará la misma regla antes de responder en las rutas que devuelven
  `asunto` (histórico, requerimientos, informe) a los roles que no necesitan el dato completo. Regla de paridad: la misma
  función de la 2.x (`src/js/10-historico-y-directorio-datos.js:395`, citada en `docs/LEY_1581_README.md:154`) con sus
  pruebas. **Quién ve el dato completo:** decisión de Erika (PREGUNTAS_ABIERTAS P-09).
- **Copias cifradas (P27):** decisión pendiente (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:76`).
- Secretos del backend (conexión de `ce_app`, y más adelante SMTP): variables de entorno del alojamiento, nunca en el
  repositorio (CLAUDE.md, «Seguridad»).

## 8. Concurrencia para unos 80 usuarios

| Tema | Diseño | Por verificar |
|---|---|---|
| Sin estado | Sesión en el token (convivencia) o en la cookie cifrada (final); nada en memoria del proceso | — |
| Pool de conexiones | Pool pequeño por copia (orientativo: 2 copias × 5–10 conexiones) contra el pooler en modo transacción; cola de espera con tiempo máximo | Límite de conexiones del plan de Supabase (`docs/HOJA_DE_RUTA_README.md:145`, `docs/LEY_1581_README.md` parte C punto 4) |
| Tiempos máximos | Por petición, por consulta (`statement_timeout` local) y por llamada a Auth/Storage | Tiempo máximo que ya tenga el rol `authenticated` en Supabase (lo menciona `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:54`) |
| Límite de peticiones | Por usuario y ruta (más estricto en ingreso, carga de Excel, importación, verificación de cadena); como no hay estado compartido, primero por copia; uno global solo si se agrega un almacén compartido (decisión) | — |
| Idempotencia | Las escrituras críticas ya son idempotentes por la base: radicado único (`01:108`), ORFEO único (`01:109`), cierre solo si está abierto (`22:90` y siguientes), aviso único (`24:31`), informe repetido (`pm_buscar_informe`, `28:345`). El backend traduce esas violaciones a 409 con mensaje claro; no se crea tabla nueva al principio | — |
| Paginación | Obligatoria `{ items, total }` (`README.md:428-429`); hoy la 3.0 baja todo por páginas de 1000 (`frontend/src/datos/supabase/index.ts:533-543`, `:571-580`). En convivencia se respeta el contrato actual (lista completa) y se pagina por dentro | — |
| Tareas programadas | Mientras vivan las Edge Functions, siguen con pg_cron. Cuando pasen al worker: una sola ejecución a la vez con candado de la base (`pg_try_advisory_lock`, `README.md:449`) y la reserva previa que ya usa el aviso diario (`avisos-planes/index.ts:131-152`) | — |
| Prueba de carga | 80 usuarios simultáneos con mezcla realista sobre datos ficticios ×10 y ×100 (P28, `docs/LEY_1581_README.md:215`) en `control-entes-prueba` o en el PostgreSQL local | Herramienta (por decidir) |

## 9. Observabilidad
- Registro estructurado (JSON) con id de petición, que también se devuelve en la respuesta de error.
- `GET /salud` (vive el proceso) y `GET /salud/lista` (llega a la base con una consulta de solo lectura). La segunda **no**
  debe ejecutarse contra producción mientras el backend no esté aprobado para producción.
- Métricas: peticiones, errores y latencia por ruta; espera del pool; tiempo en el candado de auditoría (P25).
- Errores en formato RFC 9457 con `codigo` estable (`README.md:428`), alineado con los códigos de la 3.0
  (`frontend/src/datos/contratos/index.ts:32`: `credenciales`, `codigo`, `sin_permiso`, `cuenta_inactiva`, `red`, `otro`).
  Los mensajes de la base (en español) se pasan tal cual, como hoy hace la 3.0 (`errorRequerimiento`, `index.ts:96`).

## 10. Pruebas

| Tipo | Qué prueba | Dónde corre |
|---|---|---|
| Unitarias | Dominio puro (días hábiles, enmascarado, reglas del aviso) con paridad contra la 2.x o `reglas.js` | equipo y CI |
| Contrato | Que cada respuesta tenga la forma que espera el contrato TypeScript (`frontend/src/datos/contratos/index.ts`). Método: exportar OpenAPI y generar tipos para la 3.0 (`README.md:429`), y una prueba que ejecute la batería de pruebas de los contratos de la 3.0 contra una implementación `datos/api/` apuntando al backend con datos ficticios (la demo `datosDemo`, `frontend/src/datos/demo/index.ts:117`, sirve de referencia de comportamiento) | CI |
| Permisos endpoint × rol | Para cada ruta y cada uno de los 5 roles (+ sin sesión, + admin sin `aal2`): código esperado (200/403/401) | PostgreSQL local con los scripts (`00_instalar_todo.sql`) |
| Integración RLS | Las mismas 172 verificaciones de `tests/rls.test.mjs` (cifra de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:109`) repetidas **a través del backend** | PostgreSQL local (puerto 54329, dato del coordinador) |
| Auditoría | Tras cada escritura por el backend: la fila de auditoría lleva el usuario real y `verificar_cadena_auditoria()` da `ok = true` | PostgreSQL local |
| Carga | §8 | `control-entes-prueba` (con aprobación) |

Nota: el PostgreSQL local no trae `auth`, `storage` ni `vault` de Supabase; se simulan como en `tests/ayuda-pglite.mjs:23-28`.
Lo propio de Supabase (pooler, Auth real, Storage real) solo se prueba en `control-entes-prueba`.

## 11. Endpoints por módulo (derivados del inventario)

Convención: `/api/v1/<grupo>/…`. «Roles» = quién pasa el filtro del backend; la base sigue recortando filas.
«Act» = cualquier cuenta activa con rol efectivo. «Sup» = admin, alcalde, control_interno. «Dep» = secretario, enlace.

### identidad / auth / cuentas
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `POST /auth/ingreso`, `POST /auth/codigo`, `GET /auth/sesion`, `POST /auth/salida` | `contratos:52-55` | Auth (`index.ts:166-201`) | público / sesión (solo en la etapa final, §3.2) |
| `POST /auth/recuperar`, `POST /auth/confirmar-enlace`, `POST /auth/clave`, `GET /auth/debe-cambiar` | `contratos:57-66` | `index.ts:203-223` | público / sesión |
| `GET/POST/DELETE /auth/verificacion…` (estado, inscribir, confirmar, cancelar, celulares, quitar) | `contratos:68-78` | `index.ts:226-273` | sesión (también sin `aal2`, para poder activarla) |
| `GET /identidad/yo` | `contratos:99` | `profiles` `index.ts:144` | sesión |
| `POST /identidad/acceso` | `contratos:100` | `accesos` `index.ts:289` | Act (política `05:28`) |
| `GET /cuentas` | `contratos:267` | `profiles` `index.ts:955` | admin (contrato `:266`); la política deja ver a Sup (`05:35`) |
| `POST /cuentas/acciones` (invitar, preparar, activar_invitar, cambiar_correo, enlace_clave, activar, desactivar) | `contratos:269` | Edge `gestion-cuentas` (`index.ts:968`) | admin con `aal2` (`gestion-cuentas/index.ts:59-62`) |
| `POST /cuentas/{id}/clave-temporal` | `contratos:274` | Edge `gestion-cuentas` (`index.ts:988`) | admin con `aal2` |
| `PATCH /cuentas/{id}` | `contratos:276` | update `profiles` `index.ts:1011` | admin (`01:350`) |

### auditoria
| `GET /auditoria/eventos` (300) | `contratos:185` | `audit_log` `index.ts:502` | Sup (`01:368`) |
|---|---|---|---|
| `POST /auditoria/verificar` | `contratos:187` | RPC `verificar_cadena_auditoria` `index.ts:510` | Act (`01:257`), con límite de frecuencia |

### catalogos
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `GET /catalogos/entes`, `GET /catalogos/dependencias`, `GET /catalogos/configuracion` | `contratos:130-132` | `index.ts:301`, `:320`, `:379` | Act (`01:338-343`) |
| `PUT /catalogos/entes[/{id}]`, `PUT /catalogos/dependencias[/{id}]` | `contratos:134-136` | `index.ts:391`, `:410` | admin (`01:341-345`) |
| `GET /catalogos/dependencias/{id}/plantilla`, `GET /catalogos/plantillas` | `contratos:138`, `:145` | Storage `plantillas` `index.ts:353`, `:370` | Act (`30:25`) |
| `PUT /catalogos/dependencias/{id}/plantilla` | `contratos:140` | `index.ts:358` | admin (`30:28-36`) |

### directorio
| `GET /directorio/organismos` | `contratos:151` | `historico_requerimientos` `index.ts:1114` | Act; filas por `hist_read` (`03:44`) |
|---|---|---|---|
| `GET /directorio/responsables` | `contratos:152` | `directorio` `index.ts:1127` | Act; filas por `dir_read` (`04:36`) |
| `PUT /directorio/responsables` | `contratos:154` | upsert `index.ts:1134` | admin, alcalde (`04:39-40`) |

### historico
| `GET /historico/radicados` | `contratos:160` | `index.ts:530-560` | Act; filas por `hist_read` (`03:44`); con enmascarado (§7) |
|---|---|---|---|
| `POST /historico/cargas` | `contratos:165` | RPC `cargar_historico` `index.ts:519` | admin (`16:49`); límite estricto |

### actividad y cruces (analitica, notificaciones)
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `GET /actividad/perfiles`, `GET /actividad/accesos` | `contratos:203-205` | `index.ts:420`, `:429` | Sup (`05:35`, `05:29`) |
| `GET /actividad/notificaciones` | `contratos:207` | `index.ts:439` | Act; filas por `notif_read` (`04:43`) |
| `GET /actividad/informes` | `contratos:209` | `index.ts:461` | Act; filas por `inf_read` (`05:31`) |
| `POST /actividad/notificaciones` | `contratos:211` | `index.ts:476` | Sup (`04:46`) |
| `POST /actividad/informes` | `contratos:213` | `index.ts:489` | Act (`05:30`) |
| `GET /cruces/temas`, `GET /cruces/revisiones` | `contratos:225-227` | `index.ts:1073`, `:1081` | Act (`08:58`, `08:60`) |
| `PUT /cruces/temas/{llave}`, `PUT /cruces/revisiones/{clave}` (vacío = borrar) | `contratos:229-231` | `index.ts:1097-1104` | Sup (`08:59`, `08:61`) |

### requerimientos
| `GET /requerimientos?vigencia=` | `contratos:237` | `v_requerimientos` `index.ts:1022` | Act; filas por `req_read` (`01:354`) |
|---|---|---|---|
| `POST /requerimientos` | `contratos:239` | insert `index.ts:1036` | admin, enlace (`01:358`) |
| `POST /requerimientos/{id}/cierre` (PDF + ORFEO + fecha) | `contratos:252` | Storage + RPC `cerrar_requerimiento` `index.ts:1042-1055` | admin, secretario, enlace (`22:99`, `01:395`) |
| `POST /requerimientos/{id}/escalamientos` | `contratos:259` | RPC `escalar_requerimiento` `index.ts:1061` | admin, alcalde, control_interno, enlace (`19:106`) |
| `GET /requerimientos/soportes/enlace?path=` | `contratos:261` | `createSignedUrl` 300 s `index.ts:1065` | Act (`01:393`) |

### planes
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `GET /planes/datos` | `contratos:309` | `index.ts:564-628` | Act; filas por las políticas `pm_*` |
| `PUT /planes/{tipo}[/{id}]` (plan, hall, acc, pror, inf, tras) | `contratos:311` | `index.ts:631-647` | según tipo: plan `28:205-208`; hall `28:226-230`; acc `28:244-250`; pror/inf/tras admin, control_interno (`20:106`, `20:243`, `18:35`) |
| `DELETE /planes/{tipo}/{id}` | `contratos:317` | `index.ts:650` | hall `28:236`; acc `28:258`; tras `18:35` |
| `DELETE /planes/{id}` | `contratos:319` | RPC `pm_eliminar_plan` `index.ts:654` | admin, control_interno (`19:155`) |
| `POST /planes/acciones/{id}/avances` | `contratos:321` | Storage + RPC `pm_reportar_avance` `index.ts:663-680` | Act menos alcalde (`22:182-185`) |
| `POST /planes/avances/{id}/revision` | `contratos:333` | RPC `pm_revisar_avance` `index.ts:686` | admin, control_interno (`19:123`) |
| `POST /planes/importaciones` | `contratos:335` | RPC `pm_importar` `index.ts:872` | admin, control_interno, secretario, enlace (`29:27`) |
| `POST /planes/documentos`, `GET /planes/documentos/{id}/contenido`, `PATCH /planes/documentos/{id}` (papelera), `DELETE /planes/documentos/{id}` | `contratos:337-343` | `index.ts:723-773` | subir: admin, control_interno, Dep con plan (`20:196`, `29:119`); papelera: admin, control_interno (`20:199`); borrar: admin (`20:204`) |
| `POST /planes/prorrogas/{id}/resolucion` | `contratos:345` | RPC `pm_resolver_prorroga` `index.ts:776` | admin, control_interno (`22:214`) |
| `GET /planes/archivos`, `GET /planes/archivos/contenido` | `contratos:352-354` | `index.ts:788-852` | Sup (Configuración); filas por políticas |
| `POST /planes/hallazgos/{id}/envio`, `POST /planes/hallazgos/{id}/revision` | `contratos:357-359` | RPC `pm_enviar_formulacion`, `pm_revisar_formulacion` `index.ts:694-698` | admin o Dep del hallazgo (`28:275`); Control Interno (`28:303`) |
| `POST /planes/{id}/sia` | `contratos:361` | RPC `pm_marcar_sia` `index.ts:706` | por verificar el detalle (`28:326-337`) |
| `GET /planes/informes/buscar` | `contratos:363` | RPC `pm_buscar_informe` `index.ts:711` | Act (`28:351`) |
| `GET /planes/papelera`, `POST /planes/papelera/{auditId}/restauracion` | `contratos:368-370` | RPC `pm_papelera`, `pm_restaurar` `index.ts:855`, `:863` | admin, control_interno (`20:317`, `20:342`) |

### sistema (respaldos y configuración)
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `GET /sistema/configuracion` | `contratos:283` | `config` `index.ts:883` | Act (`01:338`) |
| `PATCH /sistema/configuracion` | `contratos:287` | `index.ts:893` | admin (`01:339`) |
| `POST /sistema/errores` | `contratos:285` | RPC `registrar_error_app` `index.ts:879` | sesión (`17:54`); límite 20/h ya en la base (`17:55-57`) |
| `POST /sistema/resumen/prueba`, `GET /sistema/avisos/vista-previa`, `POST /sistema/respaldos` | `contratos:289-295` | Edge `resumen-semanal`, `avisos-planes`, `respaldo` | admin con `aal2` (`resumen-semanal/index.ts:131-135`, `avisos-planes/index.ts:63-67`, `respaldo/index.ts:78-82`) |
| `GET /sistema/respaldos`, `GET /sistema/respaldos/{nombre}/enlace` | `contratos:293`, `:297` | Storage `respaldos` `index.ts:907`, `:923` | admin (`17:22`) |
| `GET /sistema/eventos`, `PATCH /sistema/eventos/{id}` | `contratos:299-300` | `eventos_sistema` `index.ts:931`, `:941` | admin (`17:40`, `17:43`) |
| `GET /sistema/cargas` | `contratos:302` | `historico_cargas` `index.ts:946` | Sup (`16:26`) |

Total: unos 75 endpoints. La lista se congela al empezar cada módulo, contra el contrato vigente en ese momento.
