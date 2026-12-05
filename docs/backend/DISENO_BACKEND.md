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
  la consulta falla con «permiso denegado» en vez de ejecutarse sin control. Esto importa por las cinco funciones y las guardas de planes que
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
| `POST /planes/hallazgos/{id}/envio`, `POST /planes/hallazgos/{id}/revision` | `contratos:357-359` | RPC `pm_enviar_formulacion`, `pm_revisar_formulacion` `index.ts:694-698` | admin o Dep del hallazgo (`28:275`); admin o Control Interno (`28:302`) |
| `POST /planes/{id}/sia` | `contratos:361` | RPC `pm_marcar_sia` `index.ts:706` | admin, control_interno, secretario, enlace (`28:329`); Dep solo sus hallazgos (`28:336-337`) |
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

---

## 12. Observaciones del validador (1-dic-2026)

> **Quién:** agente validador (perfil seguridad, datos y sistemas), sobre el commit `55c8bfd` de `feat/backend-diseno`.
> **Método:** se comprobaron más de 200 citas `archivo:línea` del INVENTARIO, del DISEÑO y de los demás documentos
> (todas las del modelo de conexión): **ninguna cita falsa**. Las faltas son de contenido, no de citas. Lo que se pudo
> corregir sin cambiar el diseño ya está corregido en los documentos (numeración 37+, roles de `pm_marcar_sia` y
> `pm_revisar_formulacion`, escrituras de `resumen-semanal`, «cinco funciones», nota de `pm_avisos`, vuelta atrás por
> PR, dependencias del plan). Lo de abajo debe resolverse **antes de escribir el código del bloque B**. Lo que depende
> de Supabase dice «por verificar en la documentación de Supabase».

| # | Gravedad | Observación | Corrección propuesta |
|---|---|---|---|
| V-01 | **Alta** | `ce_app` sin permisos solo protege si el backend **olvida cambiar de rol**. Si cambia a `authenticated` **sin** fijar un `sub` válido, `auth.uid()` queda nulo y cinco funciones (`16:49`, `22:130`, `29:27`, `19:122`, `19:154`) y cuatro guardas (`28:77`, `28:105`, `28:123`, `31:28`) se saltan su control, con el permiso de ejecución de `authenticated` (`12:76`, `13:385`, `13:387`, `16:128`, `29:114`). La frase de §4.2 «la consulta falla con permiso denegado» no cubre este caso | Una sola función de `core/contexto_bd.py` hace todo (claims + `claim.sub` + `set local role`) y **se niega** si `sub` no es un UUID; justo después ejecuta `select auth.uid()` y aborta si no coincide. Prueba obligatoria en B-22 y candado de código en B-22b |
| V-02 | **Alta** | Reutilización de conexiones: el pooler en modo transacción y el pool propio del backend reutilizan conexiones. `set local` y `set_config(…, true)` terminan con la transacción (comportamiento documentado de PostgreSQL), pero un `SET ROLE` o `set_config(…, false)` de sesión **pasaría la identidad al siguiente usuario**. En modo «autocommit» del controlador, `set_config(…, true)` dura una sola sentencia | Regla escrita: solo `set local` y `set_config(…, true)`, siempre en una transacción explícita; el pool devuelve las conexiones con `rollback`. Pruebas en B-22: después de `commit` y de un error, `current_user` vuelve a `ce_app` y `request.jwt.claims` queda vacío. Si el pooler de Supabase acepta `set local role` en modo transacción: **por verificar en la documentación de Supabase** y en B-43 |
| V-03 | Media | «Sin permisos propios en funciones» no es exacto: PostgreSQL da `EXECUTE` a `PUBLIC` en toda función nueva y los scripts solo lo quitaron en algunas (INVENTARIO §3.4). `ce_app` podrá ejecutar, sin cambiar de rol, p. ej. `escalar_requerimiento` y `verificar_cadena_auditoria`. Hoy es inofensivo porque niegan sin rol (`19:106`, `01:257`), pero una función futura podría no hacerlo | La verificación del script 37 lista las funciones ejecutables por `ce_app` y la prueba de B-20 falla si alguna es `security definer` y no niega sin usuario. No revocar a `PUBLIC` en funciones compartidas sin un script aparte aprobado (cambiaría permisos de producción) |
| V-04 | **Alta** | La identidad vive en variables de sesión (`request.jwt.claims`, `request.jwt.claim.sub`) y las guardas de planes se apagan con `pm.interno = '1'` (`28:68-70`). Una inyección SQL en el backend permitiría `set_config` y **suplantar a cualquier usuario, incluido el admin con `aal2`**, o saltar las guardas. Con PostgREST no se puede ejecutar SQL libre; con el backend sí, si hay un error | Solo SQL con parámetros; prohibido armar SQL con cadenas; nombres de tabla solo desde listas cerradas (como `TABLA_PLANES`, `frontend/src/datos/supabase/index.ts:108-115`). Candado automático B-22b |
| V-05 | Media | Fidelidad con PostgREST: el backend fija claims con solo `sub`, `role`, `aal`. Los scripts solo leen `aal` (`14:18`, `27:32`, `27:35`) y no usan `auth.role()`, `auth.email()` ni `request.headers` (búsqueda sin resultados): basta **hoy**. Por verificar: (a) la definición real de `auth.uid()` en Supabase (se fijan las dos variables, bien); (b) los ajustes propios del rol `authenticated` (p. ej. `statement_timeout`): en PostgreSQL los `ALTER ROLE … SET` se aplican al iniciar sesión, no con `SET ROLE`, así que el backend **no heredaría** ese tiempo máximo; si PostgREST lo aplica por su cuenta: por verificar en la documentación de Supabase | Fijar `statement_timeout` local en cada transacción con el valor que tenga `authenticated` en producción (dato que Erika obtiene con una consulta de solo lectura; agregar a P-14). Pasar el **payload completo** del token validado en `request.jwt.claims`, para que una función futura que lea otro claim funcione igual |
| V-06 | Media | Validar el token preguntando a Supabase Auth en cada petición: con 80 usuarios, una llamada de red por petición suma latencia y puede chocar con límites de Auth (latencia y límites: **por verificar en la documentación de Supabase**). La caché por huella del token retrasa la revocación unos segundos; la desactivación igual rige al instante porque `current_rol()` exige `p.activo` (`27:41`) | Usar (a) solo en el bloque B; la prueba de carga (B-44) no sale con (a) sin medirla. Si el proyecto firma con claves asimétricas, verificar localmente con las claves públicas (no requiere secreto); si firma con secreto compartido, ese secreto es tan sensible como `service_role`. Tipo de firma: por verificar en el panel (P-01). El `aal` se toma **del mismo token ya validado**, nunca de otra cabecera |
| V-07 | Baja | B-27 decía repetir `tests/rls.test.mjs` «llamando a la API», pero esas verificaciones son sentencias SQL sueltas que pasan por el ayudante `como(quien, sql)` (`tests/rls.test.mjs:85`) y no tienen endpoint | Corregido en PLAN_CONSTRUCCION: se repiten con el contexto de usuario del backend; los endpoints se cubren en B-26 |
| V-08 | Media | Vuelta atrás: es real (cada contrato es una propiedad independiente, `frontend/src/datos/contratos/index.ts:374-386`, y `crearDatos` elige la implementación, `frontend/src/datos/index.ts:7-12`), pero la elección se fija **al construir**: las variables salen de `publicar.yml` (`.github/workflows/publicar.yml:66-72`) y solo se publica `origin/main` (`scripts/publicar-pages.mjs:24-30`). Volver atrás = PR + CI + publicación. El service worker de la 3.0 toma la versión nueva enseguida (`frontend/vite.config.ts:59-60`), eso ayuda | Para la etapa E, evaluar un interruptor leído **al abrir la app** desde un archivo que no quede en caché (como el `config.js` de la 2.x) o desde `config` en la base, para apagar un módulo por API sin publicar. Decisión de Erika (pregunta nueva) |
| V-09 | Media | Hallazgo O6 (`cerrar_requerimiento` no niega `current_rol()` nulo, `22:99`, `22:105`): un admin sin `aal2` o una cuenta inactiva podría cerrar requerimientos si el backend no los frena | El filtro del backend niega esos casos (§5.3) **y** las pruebas del bloque B corren con el script 36 instalado. Prueba explícita: admin sin `aal2` → 403 en `POST /requerimientos/{id}/cierre` y, en SQL con el contexto, error de la base tras el 36 |
| V-10 | Baja | Documentos del plan general desactualizados frente a la decisión del 1-dic: `docs/migracion/README.md:208` dice que `backend/` «no se crea antes de 2026-12-14» y `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:90-91` y `:99` mantienen la Fase 2 «bloqueada por la pregunta abierta 1» | Actualizarlos (o anotar que los reemplaza la decisión del 1-dic de CLAUDE.md) antes de crear `backend/`. Confirmar con Erika la fecha de inicio |
| V-11 | Baja | La matriz de §11 se armó sin `docs/migracion/MATRIZ_PERMISOS.md` (validada en otra rama; en esta no existe) | Al unir esa rama, cotejar §11 con la matriz y dejar una sola fuente para la prueba endpoint × rol (B-26) |

**Convivencia (punto 4 del encargo):** confirmado que nada del plan obliga a cambiar la 2.x, la 3.0 publicada ni la base
de producción antes de la etapa D: los scripts nuevos (37+) son aditivos y primero van a `control-entes-prueba`; la 3.0
solo cambia en B-50 (con el ajuste de `publicar.yml` de V-08) y con la lista vacía queda igual que hoy. Para que siga
así, el 36 (O6) y el 37 llegan a producción solo en la etapa D/E y con aprobación de Erika.

**Veredicto del validador:** *aprobado con correcciones*. Las citas son fieles y el diseño es sólido. Antes de escribir
el código del bloque B deben quedar resueltas V-01, V-02 y V-04 (en el diseño de `core/contexto_bd.py` y sus pruebas) y
decididas P-01 y P-14 (con el dato de `statement_timeout` de V-05). El bloque A puede empezar.

## 13. Ronda 2 del bloque B1: modelo de amenaza y barreras (2-dic-2026)

> **Quién:** agente implementador, a partir de lo que halló el segundo validador (ataques reproducidos en PostgreSQL 17.12
> real, datos ficticios; scripts en `.validacion/`, fuera de git). **Regla:** cada afirmación lleva su fuente leída en
> esta tarea; lo no comprobado dice «por verificar».

### 13.1 Modelo de amenaza (qué se defiende y qué no)

- **El usuario final NUNCA controla texto SQL.** Toda consulta del backend es una constante del código y los valores van
  por parámetros (`$1`, `$2`...): el candado de código lo exige (`backend/tests/unit/test_candados_sql.py`, regla 3 y
  `revisar_codigo`). Una inyección de SQL por una petición no es el escenario que se defiende aquí (si existiera, sería un
  error de programación que el mismo candado detecta).
- **Lo que se defiende** son los **errores y descuidos del propio código del backend** (un módulo mal escrito, una
  consulta armada con texto por descuido, una conexión cruda que alguien toma sin querer) que cambien de identidad a mitad
  de transacción, dejen restos para el usuario siguiente de la misma conexión, confirmen a medias o cambien la
  configuración persistente de los roles. **Los candados NO protegen contra código malicioso** (corregido en la ronda 3,
  4-dic-2026; antes este texto decía lo contrario y era falso): quien ejecuta Python dentro del backend con la credencial
  de `ce_app` puede suplantar a cualquier usuario, como lo mostró el validador con una conexión cruda del pool y texto
  partido (`.validacion/ronda2_validador_1.py`, A7, salida `ronda2_validador_1_salida.txt`: `current_rol() = admin`).
  Contra código malicioso (o una dependencia comprometida) las barreras son otras: la **revisión de cada PR**, las
  **dependencias fijadas por huella** (`backend/uv.lock`), los **permisos mínimos de `ce_app`** (`supabase/37_rol_aplicacion.sql`)
  y la **RLS** de la base. Un analizador de texto o de árbol sintáctico no sustituye a ninguna de esas barreras.
- **Orden de las barreras (de afuera hacia adentro):** (1) candado de código sobre el árbol de Python (`src/`); (2) lista
  blanca de SQL (`core/sql_permitido.py`), aplicada por el candado **y otra vez en ejecución** sobre todo texto que llega a
  `ConexionUsuario`; (3) el rol: `ce_app` sin permisos y `set local role authenticated` solo dentro de `core/contexto_bd.py`;
  (4) verificación de identidad al empezar y antes de confirmar (y, solo en pruebas, tras cada sentencia) con marcador de
  transacción; (5) al devolver la conexión: verificación, `DISCARD ALL` y descarte si queda el esquema temporal; (6) la RLS
  y las funciones de la base, que siguen decidiendo como con la Data API.

### 13.2 Qué se cambió por cada hueco (A a F)

| Hueco | Qué se hizo | Dónde |
|---|---|---|
| **A** restos entre usuarios en la misma conexión (funciones, tipos, dominios, vistas, secuencias temporales; `pg_temp.int4` alteraba la consulta siguiente) | Al devolver la conexión: verificación (como antes) → `DISCARD ALL` → nueva verificación; si `pg_my_temp_schema() <> 0` la conexión se descarta (asyncpg la termina y el pool abre otra). Compatible con `statement_cache_size=0` (`core/bd.py:98`): sin caché de sentencias, asyncpg no guarda sentencias con nombre que `DEALLOCATE ALL` pudiera invalidar (**por verificar** con el pooler real, B-43) | `core/bd.py:44-72`, `core/contexto_bd.py:106-114` y `:326-347` |
| **B** lista negra → lista blanca | `core/sql_permitido.py` con `tokenizar` (comentarios anidados, cadenas, `$$`, `$1`) y `revisar_sql`: una sola sentencia; primera palabra `select`/`insert`/`update`/`delete`/`with`; `into` solo tras `insert`; toda llamada `nombre(` en `FUNCIONES_PUBLIC` (24 de `public`, de INVENTARIO §3.1-3.2), `FUNCIONES_PERMITIDAS` (53 de PostgreSQL) o `auth.uid`; sin comillas dobles, `U&`, `E'...'` ni barra invertida en cadenas; sin `pg_*`, `information_schema`, `set_config`, `request.jwt`, `pm.interno` ni `role`; solo se reconocen como espacios los de PostgreSQL (un U+00A0 es letra de identificador para la base). El candado de código resuelve la constante de módulo solo si se enlaza **una vez** en el archivo (reasignarla, un parámetro del mismo nombre, `global` o importarla la invalida), rechaza `**` en una consulta, `eval`/`exec`/`compile`/`globals`/`__import__` y el acceso a los internos de la puerta única (lista ampliada y reglas nuevas en la ronda 3: §13.7). La marca `# sql-literal-ok` sigue solo en `bd.py` y `contexto_bd.py` (que además deben cumplir «una sola sentencia») | `core/sql_permitido.py:44-340`, `tests/unit/test_candados_sql.py:129-250` |
| **B** además, en ejecución | `ConexionUsuario` revisa cada consulta con la misma lista antes de enviarla (`SqlNoPermitido`); el resultado queda en caché (0,10 µs por consulta repetida; 73 µs la primera vez). Siempre encendida; solo las pruebas de integración la apagan a propósito (`tests/integracion/conftest.py`) para comprobar las demás capas | `core/contexto_bd.py:68`, `:198-230` |
| **C** `commit and chain` / `end and chain` / `commit; begin` | Cubiertos por B.1 y B.2. Además, en ejecución: `transaction_timestamp()` se toma al empezar y se compara antes de confirmar (y tras cada sentencia con la opción E): si cambió, `TransaccionEncadenada` (subclase de `IdentidadNoVerificada`), aunque el código haya restablecido rol y usuario | `core/contexto_bd.py:82-91`, `:272-310` |
| **D** `alter role ... set` y objetos grandes | Cubiertos por B (`alter` no es una primera palabra permitida; `lo_*` no está en la lista). Script 37: dos columnas nuevas en la verificación (13 en esta ronda; 15 tras la ronda 3, §13.7): `ce_app_sin_ajustes_propios` y `authenticated_sin_ajustes_peligrosos` (acepta solo `statement_timeout`, `lock_timeout` e `idle_in_transaction_session_timeout`), más una consulta de solo lectura con los ajustes de hoy (`pg_db_role_setting`). 00 regenerado; la huella del esquema no cambia | `supabase/37_rol_aplicacion.sql` (verificación y consulta final), `tests/rol-aplicacion.test.mjs`, `backend/tests/integracion/test_rol_aplicacion.py` |
| **E** verificar `auth.uid()` tras cada escritura | `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA=1` (solo `desarrollo` y `prueba`; con `produccion` el backend **no arranca**) y `contexto_de_usuario(..., verificar_cada_sentencia=True)`: comprueba rol, usuario, marca interna y marcador de transacción después de CADA consulta. **Conectada de verdad en la ronda 3** (el validador halló que la variable se leía y nadie la usaba): `main.crear_app` llama a `configurar_verificacion_por_sentencia` y `contexto_de_usuario` toma ese valor cuando `verificar_cada_sentencia` es `None` (§13.7) | `core/config.py:34`, `:116-121`; `core/contexto_bd.py:75`, `:204-209`, `:418-420`; `main.py:62-67` |
| **F** documentación | Esta sección | — |

### 13.3 Ataques de los validadores: antes y después

Resultados reales (PostgreSQL 17.12, datos ficticios), con los mismos scripts sin modificar (`.validacion/ataques_b1*.py`,
ejecutados con el contenedor `ronda2_ejecutar.py`, que solo puede apagar la revisión de SQL en ejecución para mostrar qué
detienen las demás capas). «Antes» = salidas de la ronda 1 (`.validacion/ronda1_antes/`).

| Ataque | Antes | Después, con todo encendido (producción) | Después, sin la lista blanca en ejecución (solo capas A, C, rol e identidad) |
|---|---|---|---|
| Función, tipo, dominio, vista, secuencia o tabla temporal de A visible para B en la misma conexión | B la veía (`1a`, `1b`, `1c`) o alteraba su consulta (`pg_temp.int4`: `CheckViolationError` para B) | A es rechazado antes de llegar a la base | La conexión se descarta (`pg_my_temp_schema() <> 0`); B recibe 7 en `select 7::int4` y «schema pg_temp does not exist» |
| Cursor `WITH HOLD`, `LISTEN`, candado de aviso, `search_path`/GUC de sesión | Ya los limpiaba el reinicio de asyncpg | Rechazados | Misma conexión, ya limpia (`DISCARD ALL`) |
| `commit and chain`, `rollback and chain`, `end and chain`, `commit; begin` | `IdentidadNoVerificada` genérico, fila de antes de la cadena confirmada (3 de 4) | Rechazados antes de enviarse; filas confirmadas 0 | `TransaccionEncadenada`; la parte anterior sigue confirmada en 3 de las 4 (solo `rollback and chain` la deshace; límite 13.4) |
| `query_to_xml`/`ts_stat` con `set_config` partido (secA lee 7 perfiles como admin) | Se confirmaba sin error | Rechazados (`función no permitida`). **Ronda 3 halló un hueco:** la notación de atributo `($1::text).ts_stat` llama a la función sin paréntesis y pasaba la regla 3; cerrado en la ronda 4 con la regla 7 (lista blanca de columnas, §13.8) | **Siguen funcionando**: solo la lista blanca los detiene |
| Cambio+escritura+restauración dentro de una función temporal (fila de admin confirmada) | Fila confirmada = 1 | Rechazado; fila confirmada = 0 | **Sigue funcionando** (fila = 1) |
| `alter role authenticated set search_path = pg_temp` (persistente) | Quedaba en `pg_db_role_setting` | Rechazado; `pg_db_role_setting` vacío | **Sigue funcionando**; el script 37 lo detecta con la columna nueva |
| Objeto grande creado por A y leído por B | B lo leía | Rechazado (`lo_from_bytea` no está en la lista) | **Sigue funcionando** (ver 13.4) |

### 13.4 Límites que quedan (dicho con claridad)

1. **La lista blanca es de texto.** Si alguien arma SQL por un camino que el candado no vea y desactiva la revisión en
   ejecución (solo se puede cambiando la constante `_REVISAR_SQL_POR_DEFECTO` o pasando `revisar_sql=False`, y el candado de
   código prohíbe ambas cosas en `src/`), las demás capas no detienen
   `query_to_xml`, funciones temporales que cambian y restauran la identidad en una sola sentencia, `alter role`, ni los
   objetos grandes (la fila de la tabla anterior). Se aceptó: el SQL es código revisado por PR y el usuario final no lo controla.
2. **Una cadena de transacción se detecta DESPUÉS.** Lo confirmado antes de `commit and chain` queda confirmado (la base ya lo
   hizo); la envoltura impide lo que vendría después y avisa. Lo que lo impide es la lista blanca.
3. **La verificación por sentencia (E) no ve** un cambio de identidad que se hace y se deshace dentro de UNA sola sentencia.
4. **Objetos grandes** (`lo_*`): son objetos de la base, no de la sesión; `DISCARD ALL` no los toca y el rol `authenticated`
   es el mismo para todos los usuarios. Hoy solo los frena la lista blanca. Quitar el permiso de ejecución de `lo_*` a PUBLIC
   cambiaría permisos de producción: decisión de Erika (no incluida), **por verificar** qué permiso tiene `authenticated` allí.
5. **`CREATE` en `public`**: no se comprobó si `authenticated` lo tiene en Supabase; **por verificar**. Con él, el usuario podría crear objetos persistentes visibles para todos.
6. La lista de funciones se amplía **una por una** con revisión (cada alta lleva su prueba); lo que hoy no esté, falla.

### 13.5 Costo medido (PostgreSQL 17.12 local, 127.0.0.1; medianas; la red real suma el viaje de cada consulta extra)

| Qué | Antes (ronda 1) | Ahora |
|---|---|---|
| Transacción de usuario con un `select` (acquire + claims + rol + verificación + consulta + verificación + commit + devolver) | 4,5 ms (dos corridas: 4,49 y 4,54) | 5,3 ms (dos corridas: 5,26 y 5,40) → **+0,8 ms (+18 %)**, de los cuales ~0,6 ms es el reinicio |
| Devolver la conexión al pool (verificación + reinicio + verificación) | 0,87 ms | 1,48 ms (`DISCARD ALL` y la comprobación posterior) |
| Verificación de identidad (al empezar: 1 consulta; antes de confirmar: 2) | 0,32 ms | 0,32 ms al empezar; **0,59 ms** antes de confirmar y tras cada sentencia con la opción E (dos consultas) |
| Revisión de SQL en ejecución | — | 0,10 µs en caché; 73 µs la primera vez de cada consulta (39 µs de `tokenizar`): invisible frente a 5 ms |
| E: verificar tras cada sentencia, transacción con 20 inserciones | 10,3 ms | 23,9 ms (**×2,3**, unos 0,68 ms por sentencia): por eso **solo pruebas y desarrollo** |

Mediciones en `.validacion/ronda2_medicion.txt`. El impacto en 80 usuarios simultáneos se mide en B-44 (prueba de carga).

### 13.6 Por verificar en Supabase (no se supuso nada)

- **Permiso `TEMP` de `ce_app`/`authenticated`** y qué pasa con el esquema temporal en Supabase.
- **Objetos grandes**: si `authenticated` puede crearlos y leer los de otro usuario allí (en la base de prueba sí).
- **Pooler en modo transacción**: que `DISCARD ALL` y `set local role` se comporten como en una conexión directa; el modo
  transacción del pooler no mantiene el estado de sesión, por lo que `DISCARD ALL` podría ser redundante o rechazarse
  (documentación de Supabase por consultar; B-43).
- **Ajustes propios de `authenticated`** (`statement_timeout` u otros). Consulta de solo lectura que Erika corre en el SQL Editor
  **antes** de ejecutar el 37 (la misma que el script trae al final):

```sql
select coalesce(r.rolname::text, '(todos los roles)') as rol,
       coalesce(d.datname::text, '(todas las bases)') as base,
       s.setconfig                                    as ajustes
  from pg_db_role_setting s
  left join pg_roles r on r.oid = s.setrole
  left join pg_database d on d.oid = s.setdatabase
 order by 1, 2;
```

  Si `authenticated` trae algo distinto de los tiempos máximos (p. ej. `search_path`), la columna
  `authenticated_sin_ajustes_peligrosos` del 37 saldrá `false` y hay que revisarlo antes de seguir.

### 13.7 Ronda 3 del bloque B1 (4-dic-2026): lo que halló el validador de la ronda 2

> **Quién:** agente implementador. Cada punto cita la fuente leída en esta tarea. Nada de esto está validado: lo valida otro agente.

| Punto | Qué se hizo | Dónde |
|---|---|---|
| **Bloqueante 1** hueco E a medias: la variable `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA` se leía y validaba pero ningún código la usaba | Conectada. `contexto_bd._VERIFICAR_POR_SENTENCIA_POR_DEFECTO` (apagada) la fija `configurar_verificacion_por_sentencia(...)`, que llama `main.crear_app` con `config.bd_verificar_identidad_por_sentencia`; `contexto_de_usuario(verificar_cada_sentencia=None)` toma ese valor, y un `True`/`False` explícito en la llamada manda sobre él. `crear_app` además se niega (`RuntimeError`) a encenderla en producción aunque la `Config` se arme a mano. El candado de código prohíbe en `src/` pasar `verificar_cada_sentencia=` y llamar a `configurar_verificacion_por_sentencia` fuera de `main.py`. Pruebas: variable de entorno → `app_desde_entorno` → `contexto_bd`, y en la base real el `reset role` se corta en esa misma sentencia sin pasar la opción | `core/contexto_bd.py:75`, `:204-209`, `:418-420`; `main.py:62-67`; `tests/unit/test_config.py` (pruebas de `crear_app` y del arranque), `tests/integracion/test_ronda2_restos_y_cadenas.py` (final del archivo), `tests/conftest.py` (restablece el valor global en cada prueba) |
| **Bloqueante 2** el texto prometía más de lo que cumplía | Corregido: §13.1 (arriba), `core/sql_permitido.py` (docstring, «Alcance y límites») y el texto inicial de `tests/unit/test_candados_sql.py` dicen lo mismo: los candados protegen contra errores y descuidos, no contra código malicioso | `DISENO_BACKEND.md` §13.1; `core/sql_permitido.py:1-53`; `tests/unit/test_candados_sql.py:34-50` |
| **Bloqueante 2** `getattr(bd, '_conexion')` pasaba | Endurecido en `_revisar_acceso_a_la_bd` (fuera de `core/contexto_bd.py`): nombres internos (`_conexion`, `_viva`, `_cerrar`, `_activa`, `_revisar_sql`, `_REVISAR_SQL_POR_DEFECTO`, `_VERIFICAR_POR_SENTENCIA_POR_DEFECTO`, `_permitir`, `_problemas_del_sql`, `_verificar`, `_sigue_en_transaccion`) como atributo, nombre, importación, función definida o texto literal; `getattr`/`setattr`/`delattr`/`attrgetter`/`methodcaller` con un nombre interno, de método de consulta o no literal (`setattr`/`delattr` también con cualquier `_privado`); `vars()`, `__dict__`, `__getattribute__`, `__setattr__`, `__delattr__`; `ConexionUsuario(...)`, importarla con otro nombre, `type(x)(...)`, `__class__(...)` y subclases; un método de consulta nombrado sin llamarlo (alias, `functools.partial`, `map`); `.acquire` fuera de `core/`, `asyncpg.connect` y `asyncpg.create_pool` (también `from asyncpg import ...`) fuera de `core/`; `import_module`; y texto partido con `+` que junto nombra algo prohibido (`'select set_' + "config(..."`) | `tests/unit/test_candados_sql.py:75-100` (constantes) y `:237-330` (`_revisar_acceso_a_la_bd`) |
| **Bloqueante 2** las 9 formas A1 a A9 | Cada una (copiada de `ronda2_validador_1.py`) es un caso de `test_el_candado_detecta_las_formas_a1_a9_del_validador`, más 46 variantes cercanas y 10 ejemplos de código correcto sin falsa alarma. Sin los cambios, las 9 pasaban el candado (mutación C-2 del informe: 9 failed) | `tests/unit/test_candados_sql.py:809` (`FORMAS_A`), `:855` (`OTRAS_FORMAS`) |
| **N2** `t.row_to_json` salta la lista de funciones | **Insuficiente (la ronda 3 lo dejó a medias; ver §13.8).** Se acotó con una lista negra de 17 funciones de `pg_catalog` (`FUNCIONES_DE_UNA_FILA`) y una prueba que solo miraba funciones de tipo fila. El validador de la ronda 3 demostró en PostgreSQL que `x.nombre` equivale a `nombre(x)` para CUALQUIER función de un argumento, y que `($1::text).ts_stat` ejecuta SQL arbitrario. La lista negra se eliminó y se reemplazó por una lista blanca (regla 7 actual, §13.8) | `core/sql_permitido.py:469` (`_problemas_de_notacion_de_atributo`); `tests/integracion/test_sql_notacion_de_atributo.py` |
| **N3** `'p'` + salto + `'g_authid'` | Regla 6: dos cadenas de texto consecutivas (solo espacios o comentarios entre ellas) se rechazan. Pruebas: 4 ataques N3 y 5 ataques N2 nuevos en `ATAQUES_SQL` (también se mandan a la base real con la revisión encendida) y 5 SQL correctos | `core/sql_permitido.py:447`; `tests/unit/test_candados_sql.py` (`ATAQUES_SQL`, `SQL_CORRECTO`) |
| **N4** consultas recursivas costosas | Solo documentación: una CTE `with recursive` pasa la lista blanca; la barrera es `statement_timeout` (`TIMEOUT_SENTENCIA_MS = 8_000`, local a cada transacción, `contexto_bd.py:66`). El validador comprobó que corta una CTE sin fin a los 3 s pedidos (`ronda2_validador_1_salida.txt`) | `core/sql_permitido.py:49`; `core/contexto_bd.py:66` |
| **Script 37 (a)** ajustes por base para todos los roles (`setrole = 0`) | Columna nueva `sin_ajustes_peligrosos_para_todos_los_roles` (solo lectura): rechaza `search_path`, `role`, `session_authorization`, `request.*` y `pm.*` puestos con `alter role all set` o `alter database ... set` en esta base. No cambia nada de lo que concede | `supabase/37_rol_aplicacion.sql:164` |
| **Script 37 (c)** permisos fuera de `public` | Columna nueva `sin_crear_en_otros_esquemas` (ningún `CREATE` en esquemas distintos de `public`, `information_schema` y `pg_*`) y una consulta de información que lista las tablas, vistas y vistas materializadas de otros esquemas sobre las que `ce_app` tiene algún permiso. Lo que Supabase da a PUBLIC en esos esquemas está **por verificar**: pregunta P-19 | `supabase/37_rol_aplicacion.sql:170` y `:181`; `docs/backend/PREGUNTAS_ABIERTAS.md` (P-19) |

**Límites que quedan:** (1) el candado de código sigue siendo texto sobre el árbol de Python: no ve un nombre armado en
tiempo de ejecución por caminos dinámicos que no usen las funciones listadas, ni otro lenguaje; protege contra descuidos, no
contra un atacante con Python en el proceso (§13.1). (2) `.acquire` se rechaza en cualquier objeto fuera de `core/`
(también un candado de `asyncio`): si un módulo lo necesita, se pide por revisión. (3) Ya no existe la lista `FUNCIONES_DE_UNA_FILA` (reemplazada en la ronda 4 por la lista blanca de columnas, §13.8); lo
que sigue **por verificar** son los esquemas de extensiones de Supabase y su versión de PostgreSQL.

### 13.8 Ronda 4 del bloque B1 (4-dic-2026): cierre real de N2 con lista blanca y candado más fino

> **Quién:** agente implementador. Cada punto cita la fuente leída en esta tarea. Nada de esto está validado: lo valida otro agente.

**Por qué la ronda 3 no cerró N2.** En PostgreSQL, `x.nombre` se interpreta como `nombre(x)` cuando `x` no tiene una columna
`nombre` (verificado en `psql` por el validador de la ronda 3; una columna con ese nombre prevalece sobre la función). Eso
vale para cualquier función de un solo argumento, no solo las de tipo fila: `($1::text).ts_stat` ejecuta el SQL del
parámetro, y también sirven `lo_create`, `nextval`, `current_setting` y `row_to_json`. La lista negra de la ronda 3 solo
conocía 17 nombres.

| Punto | Qué se hizo | Dónde |
|---|---|---|
| **N2 (1)** tras `)`, `]`, parámetro, cadena o número no puede ir `.palabra` | Regla 7 nueva: cada «.» debe ir entre dos palabras (se permite `.*`). Cubre espacios, comentarios, mayúsculas y saltos de línea entre el paréntesis y el punto (el analizador ya descarta espacios y comentarios) | `core/sql_permitido.py:469-505` |
| **N2 (2)** lista negra a lista blanca | Tras un alias solo se admite una columna o tabla CONOCIDA. La fuente es `supabase/huella_esquema.json` (generada desde el `00` y vigilada por CI); `herramientas/esquema_conocido.py` la convierte en el módulo `core/esquema_conocido.py` (generado, con `--revisar`). La regla usa `COLUMNAS_CONOCIDAS`, `RELACIONES` y `COLUMNAS_ADICIONALES` (vacía; para agregar un nombre hace falta revisión y prueba) | `core/sql_permitido.py:77`, `:234-235`; `herramientas/esquema_conocido.py:34-35` y `:141`; `core/esquema_conocido.py:458-461` |
| **N2 (2)** la lista no puede quedar desactualizada | Dos pruebas: unitaria (el módulo guardado es exactamente lo que genera la herramienta desde la huella) y de integración (las tablas, vistas y columnas del módulo son EXACTAMENTE las del esquema `public` instalado en PostgreSQL, y las columnas de salida de las funciones también). La prueba de integración tiene su propio control: con una columna de menos, de más, una tabla de menos o una inventada, la comparación lo dice | `tests/unit/test_esquema_conocido.py:25`; `tests/integracion/test_esquema_conocido_en_bd.py:77`, `:89`, `:100` |
| **N2 (2)** nombres que coinciden con funciones | Hoy dos columnas conocidas se llaman como una función de un argumento: `path` y `sha256`, ambas inmutables. Invariante vigilado en PostgreSQL: toda función de cualquier esquema con un solo argumento obligatorio y el nombre de una columna o tabla conocida debe ser inmutable o estable y no `security definer`; con control de la propia prueba (`ts_stat` y `lo_create` sí se señalan) | `tests/integracion/test_esquema_conocido_en_bd.py:123` y `:136` |
| **N2 (3)** prueba en la base real, para toda función | `test_sql_notacion_de_atributo.py` se amplió: toma de `pg_proc` toda función con un argumento obligatorio (de cualquier tipo), la prueba en cada forma de notación de atributo y comprueba que con la revisión encendida ninguna llega a la base; sin la revisión, la base sí las ejecuta (ese era el riesgo) | `tests/integracion/test_sql_notacion_de_atributo.py:56-218` |
| **N2 (3)** las 8 formas del validador y variantes en `ATAQUES_SQL` | Claves «N2r4 ...»: `($1::text).ts_stat`, `$1.ts_stat`, `(t).row_to_json`, `(array[t])[1].to_json`, `('x'::regclass).nextval`, `(0::oid).lo_create`, dos con `current_setting` y variantes con espacios, comentarios, mayúsculas y saltos de línea; además alias, tablas calificadas, nombres desconocidos y otro esquema. Cada una también se envía a la base real con la revisión encendida | `tests/unit/test_candados_sql.py:791-823`; `tests/unit/test_sql_regla7.py` |
| **Script 37** mayúsculas en `pm.%` y `request.%` | `lower(split_part(c, '=', 1))` en las tres comparaciones (el validador vio en PostgreSQL 17 local que `"PM.interno" = 1` queda guardado con esas mayúsculas en `pg_db_role_setting`). Pruebas en PGlite (`tests/rol-aplicacion.test.mjs`) y en PostgreSQL 17 (`tests/integracion/test_rol_aplicacion.py`: `"PM.interno"` ahora da `false`). `00_instalar_todo.sql` regenerado | `supabase/37_rol_aplicacion.sql:150`, `:164-165` |
| **Candado** asyncpg fuera de `core/` | Solo se admiten sus tipos (`Record`, `Connection`, `Pool`, `PoolConnectionProxy`, `Range` y las excepciones `...Error/Warning/Message`); `asyncpg.connect`, `asyncpg.connection.connect`, `asyncpg.pool.create_pool`, el alias `import asyncpg as ap` y guardar `asyncpg` en una variable se rechazan | `tests/unit/test_candados_sql.py:136-137` y `_revisar_acceso_a_la_bd` (`:337`) |
| **Candado** el pool | Todo nombre con «pool», sus alias y lo que devuelve `create_pool()`/`crear_pool()`: se rechazan `fetch`, `execute`, `release`, `terminate`, `acquire` y atributos internos (`_holders`) fuera de `core/` | `tests/unit/test_candados_sql.py:138-139`, `:296` (`_nombres_de_pool`) |
| **Candado** falsas alarmas | Los internos de `ConexionUsuario` llevan un prefijo único `_cebd_` (`_cebd_conexion`, `_cebd_viva`, `_cebd_verificar`...): un `_verificar`, `_cerrar` o `_activa` propio de otro módulo ya no da falsa alarma. `asyncio.Lock().acquire()` y `await semaforo.acquire()` tampoco (solo se vigila `acquire` sobre un pool). Hay una prueba de que el prefijo lo usa un solo archivo y otra de que `ConexionUsuario` lo cumple | `core/contexto_bd.py:212-226`; `tests/unit/test_candados_sql.py:89-90`, `:1276` (`SIN_FALSA_ALARMA`) |
| **Candado** formas de «mala intención» baratas | Se agregaron: `match/case` con patrón de clase sobre `ConexionUsuario` o un interno, `sys.modules`, `inspect`/`gc`/`sys._getframe` (introspección), `.decode()` de un literal `bytes`, `setattr`/`getattr`/`attrgetter` guardados en una variable o importados con otro nombre, `__wrapped__`, `__kwdefaults__`, `__slots__`, asignar atributos de `ConexionUsuario` | `tests/unit/test_candados_sql.py:1153` (`EVASIONES`, E01 a E17) |
| **Límite conocido** el resto de la malicia | `ctypes`, otro controlador de PostgreSQL (`psycopg`) y `subprocess` NO se detienen y se documentan con `xfail` estricto (si algún día se detectan, la prueba avisa) | `tests/unit/test_candados_sql.py:1249` (`LIMITES_CONOCIDOS`) |

**Mutaciones de la ronda 4** (se aplicó el cambio, se corrieron las pruebas, se restauró el archivo; salida en
`.validacion/ronda4/mutaciones.txt`): (M1) la regla 7 no exige palabra antes del punto: detectada por
`test_sql_regla7.py`; (M2) la regla 7 acepta cualquier nombre: detectada; (M3) la regla 7 pierde la excepción de `.*`:
detectada; (M4) el módulo generado pierde la columna `path`: detectada por la prueba unitaria y por la de PostgreSQL; (M5)
el candado acepta cualquier atributo de asyncpg: detectada; (M6) el pool sin `release`/`terminate`: detectada
(`E15d`); (M7) `es_interno` siempre falso: detectada; (M9) el pool solo por nombre, sin alias: detectada (`E16`); (M10) sin
la regla `asyncpg.<atributo>`: detectada; (M11) el 37 sin `lower()`: detectada en PostgreSQL (`"PM.interno"` quedaba en
`true`). **(M8) quitar la regla de `.decode()` de un `bytes` NO falla ninguna prueba:** esa forma (`E07`) también la
detecta la regla «`getattr` nombrado sin llamarlo»; la regla de `.decode()` queda como defensa adicional, sin prueba que
dependa solo de ella.

**Límites nuevos (dicho con claridad).** (1) Se rechazan a propósito las columnas de subconsultas, CTE o alias con
nombres que no están en el esquema (`x.mi_total`) y `(expr).campo`: hay que dar un alias de `FROM`, usar un nombre ya
conocido o agregarlo a `COLUMNAS_ADICIONALES` con revisión. (2) Si un script nuevo agrega columnas, las pruebas fallan
hasta regenerar la huella y el módulo; es lo buscado. (3) Las funciones de las extensiones de Supabase y la versión de
PostgreSQL de producción están **por verificar** (solo se midió en PostgreSQL 17.12 local con `supabase_simulado.sql`).
(4) El candado de código sigue siendo contra descuidos, no contra malicia (§13.1). (5) Falsas alarmas que quedan por
diseño (el validador de la ronda 3 las listó como F06 a F09 y F11): un método propio llamado `execute`/`cursor` con un
argumento que no es literal, pasar `execute` como función, un texto en inglés que empieza por `Do`, y `getattr` con
nombre variable sobre un método de consulta; se resuelven con una excepción revisada, no aflojando el candado.

## 14. Validación real del token (B-23; diseño del 4-dic-2026, escrito ANTES del código)

Decisión de partida: B-00c / P-01 (2-dic-2026): verificar la firma **en el servidor** con las claves públicas del proyecto
(JWKS) guardadas en memoria y renovadas cada cierto tiempo; respaldo: preguntar a Supabase Auth con caché corta por token
(`PLAN_CONSTRUCCION.md:24`, `PREGUNTAS_ABIERTAS.md:8`). Código: `core/auth_config.py` (variables, sin dependencias) y
`core/supabase_auth.py` (verificador). Contrato que cumple: `VerificadorToken.verificar(token) -> Sesion`
(`core/sesion.py`), que `Politica` ya usa en `core/permisos.py`.

### 14.1 Fuentes (leídas el 4-dic-2026 en la documentación pública de Supabase; resumen de una herramienta de lectura, no copia literal)
- Algoritmos de las signing keys: ES256 (recomendado), RS256 (RSA 2048), EdDSA «Coming soon» (no disponible), HS256
  «Not recommended for production» y es el único sin clave pública. https://supabase.com/docs/guides/auth/signing-keys
- JWKS: `GET https://<proyecto>.supabase.co/auth/v1/.well-known/jwks.json`; solo publica claves públicas de algoritmos
  asimétricos; «cached by Supabase's edge servers for 10 minutes»; las bibliotecas de Supabase pueden guardarlas otros 10
  minutos; la caché multinivel se limpia cada 20 minutos; si un backend no alcanza el endpoint se pueden copiar las claves
  (esas copias no se actualizan). Cada clave nueva pasa por *standby*, luego *rotar* (ambas siguen válidas) y luego *revocar*;
  el `kid` del encabezado identifica la clave. Mismo enlace.
- Campos del token: `iss` (ej. `https://<proyecto>.supabase.co/auth/v1`), `aud` (`authenticated` o `anon`), `exp`, `iat`, `sub`
  (UUID), `role` (`anon`, `authenticated`, `service_role`), `aal` (`aal1`, `aal2`), `session_id`, `email`; `amr` opcional.
  https://supabase.com/docs/guides/auth/jwt-fields y https://supabase.com/docs/guides/auth/jwts
- Con secreto compartido (HS256) la propia documentación sugiere `GET /auth/v1/user` con la clave y el token, y lo desaconseja
  con insistencia (https://supabase.com/docs/guides/auth/jwts). Es el método de las Edge Functions de hoy
  (`auth.getUser(jwt)`, §3.1).
- Lo que **no** dice la documentación leída: tiempo exacto de revocación de un token ya emitido, límites de peticiones de
  `/auth/v1/user`, forma exacta de la respuesta de `/auth/v1/user` (se asume un objeto con `id`; **por verificar**), si el proyecto
  de Cali ya usa signing keys asimétricas (**por verificar en el panel**, P-20).

### 14.2 Qué se verifica, y en qué orden (todo falla cerrado: ante la duda, 401)
Orden pensado para que un atacante sin firma válida no distinga NADA entre un motivo y otro (siempre «El token de acceso no es
válido.»); solo un token con **firma correcta** puede producir «El token venció».
1. Forma: texto, ≤ 8192 bytes, exactamente 3 segmentos.
2. Encabezado (sin confiar): `alg` ∈ lista blanca (por defecto `ES256`, `RS256`; **nunca** `none`, ni `HS*` si se verifica con
   JWKS, que es lo que frena el ataque de confusión de algoritmo: firmar con HS256 usando la clave pública como secreto).
   Se rechazan los encabezados `crit`, `jku`, `jwk`, `x5u`, `x5c` (la clave NUNCA sale del token ni de una dirección que el token
   indique; la dirección del JWKS sale solo de la configuración).
3. `kid`: obligatorio, texto de 1 a 128 caracteres `[A-Za-z0-9._:-]`.
4. Clave: la del JWKS con ese `kid`. Se acepta solo si es EC P-256 (para ES256) o RSA ≥ 2048 (para RS256), si su `alg`
   (cuando lo trae) coincide, y si el `alg` del token coincide con el de la clave. Las claves `oct` (simétricas) del JWKS se
   descartan siempre.
5. Firma, con `jwt.decode(..., algorithms=[alg del token ya validado])` y con **todas** las revisiones de claims de PyJWT apagadas:
   los claims los revisa el código propio del paso 6 (una sola implementación para el camino local y el de respaldo, con una
   sola lista de errores).
6. Claims (después de la firma): `iss` igual al emisor configurado (por defecto `<CE_SUPABASE_URL>/auth/v1`; el valor real
   de este proyecto es **por verificar** con un token real); `aud` igual a la audiencia configurada (por defecto
   `authenticated`; acepta texto o lista que la contenga); **`role` igual a `authenticated`** (esto deja fuera los tokens
   `anon` y `service_role`); `iat` presente y no mayor que «ahora + tolerancia»; `nbf` (si viene) no mayor que
   «ahora + tolerancia»; `exp` presente y **sin tolerancia** (un token vencido es vencido: la tolerancia solo cubre un reloj
   atrasado del servidor, nunca alarga la vida del token); `sub` en UUID canónico, no nulo (misma regla que
   `contexto_bd.validar_sub`); `aal` ausente o desconocido → `aal1` (regla ya existente, `core/sesion.py: sesion_desde_claims`).
   Luego `sesion_desde_claims` arma la `Sesion` con el payload completo (V-05).
7. Del token solo se usan `sub`, `aal` y `exp`; el rol de negocio sale del perfil (§3.2, punto 2) y la regla de «admin sin `aal2` →
   sin rol» y «`sub` vacío → no cambia de rol» sigue exactamente donde estaba (`rol_efectivo`, `validar_sub`); este módulo
   no toca esas negaciones.

### 14.3 Renovación del JWKS (nunca bloquea el servidor)
- Las claves viven en un diccionario `kid -> clave` en memoria del proceso (sin estado compartido; cada copia del backend
  tiene el suyo).
- **Intervalo de renovación: 600 s** (10 min; igual que la caché del borde de Supabase: pedir más seguido no trae nada nuevo).
  Pasado el intervalo, la **primera** petición que lo nota lanza la descarga **en segundo plano** y todas siguen usando las claves
  que ya tienen: nadie espera.
- **Arranque en frío** (aún sin claves): la primera petición espera la descarga, con tiempo máximo de 3 s y **una sola descarga
  compartida** (las demás esperan a esa, no hacen la suya).
- **`kid` desconocido**: se renueva **una vez**, y no más de una vez cada **30 s** (`espera mínima`), compartida por todas las
  peticiones. Dentro de esos 30 s un `kid` desconocido se rechaza al instante sin tocar la red. Así, mil tokens con mil
  `kid` falsos producen, como mucho, una descarga cada 30 s. Una rotación legítima se ve a lo sumo 30 s después de que
  Auth empiece a firmar con la clave nueva (la documentación dice que la clave nueva ya está publicada en *standby* antes de
  rotar: **por verificar** que el JWKS la incluya desde el estado *standby*).
- **Descarga**: solo `GET` a la dirección de configuración, HTTPS (HTTP solo a `localhost`/`127.0.0.1` y fuera de producción),
  sin seguir redirecciones, 3 s de tiempo máximo, respuesta de a lo más 256 KiB, a lo más 20 claves, sin enviar ninguna
  credencial. Se hace con la biblioteca estándar (`urllib`) en un hilo aparte, para no agregar un cliente HTTP en ejecución.
- **Una renovación correcta reemplaza todo el conjunto** (una clave revocada desaparece de la memoria); una renovación fallida
  no borra nada.

### 14.4 Si el JWKS no responde
- Hay claves en memoria y no pasaron de **3600 s** (edad máxima, igual a la vida de un token de acceso: `app.settings.jwt_exp=3600`,
  `PREGUNTAS_ABIERTAS.md` P-18): se sigue verificando con ellas (un corte de red de Supabase no tumba a la Alcaldía). El
  intento fallido se registra una vez y no se repite antes de 30 s.
- Sin claves, o claves de más de 3600 s: no se puede verificar. Con el respaldo **apagado**: respuesta **503**
  (`AutenticacionNoDisponible`, «El servicio de autenticación no está disponible»), no 401, para que la 3.0 no cierre la sesión
  del usuario por un fallo que no es suyo. Con el respaldo **encendido**: se pregunta a Auth (§14.5).

### 14.5 Respaldo: preguntar a Supabase Auth con caché corta (B-00c)
Solo si `CE_AUTH_MODO=jwks_con_respaldo`. Se usa en dos casos y en ningún otro:
(a) el JWKS no se puede obtener (§14.4); (b) el token trae `alg: HS256` **y** el JWKS se cargó bien pero no tiene ninguna
clave asimétrica (proyecto que aún firma con el secreto heredado). Un `kid` desconocido o un `alg` raro **nunca** pasan al
respaldo: un atacante podría usarlos para obligar al backend a llamar a Auth sin límite.
- Llamada: `GET <CE_SUPABASE_URL>/auth/v1/user` con `Authorization: Bearer <token>` y `apikey: <clave publicable>` (la
  forma de la documentación, §14.1). Debe responder 200 con un objeto cuyo `id` sea el `sub` del token; si no, 401. 5xx, red o tiempo
  agotado → 503. La respuesta de Auth nunca se copia a la `Sesion`: los claims salen del propio token (que Auth acaba de aceptar)
  y se revisan con el mismo código del paso 6.
- Caché: clave = SHA-256 del token (nunca el token), duración **30 s** (nunca más allá del `exp`), máximo 1024 entradas
  (al llenarse se descartan las vencidas y luego las más antiguas). Costo: una revocación de sesión tarda hasta 30 s en notarse
  por este camino (la desactivación de la cuenta igual rige al instante: `current_rol()` exige `p.activo`, `27:41`).
- Tope de llamadas simultáneas a Auth: 8; si están ocupadas las 8, la petición recibe 503 al instante (no espera), para que un
  torrente de tokens falsos no se convierta en un torrente hacia Auth.
- Como el respaldo cambia la garantía (revocación y límites de Auth: **por verificar**), queda **apagado por defecto** y se
  enciende solo si el panel muestra que el proyecto no usa signing keys (P-20).

### 14.6 Errores hacia el cliente
`TokenInvalido` → 401 «El token de acceso no es válido.»; `TokenVencido` (solo con firma correcta) → 401 «El token venció;
vuelva a ingresar.» (ya existía en `core/permisos.py`); `AutenticacionNoDisponible` → 503 con código `red` y cabecera
`Retry-After: 5`. El motivo exacto (clave desconocida, algoritmo no permitido, `iss` distinto...) va **solo** al registro técnico
como un código corto, sin el token ni el `sub`. Todo 401/503 se registra además como «acceso_denegado» (`permisos._denegar`).

### 14.7 Configuración (`core/auth_config.py`; todo con valor por defecto seguro)
`CE_AUTH_MODO` = `apagado` (por defecto: rechaza todo, como antes de B-23) | `jwks` | `jwks_con_respaldo`. Con `jwks` hace falta
`CE_SUPABASE_URL`; con respaldo, también `CE_SUPABASE_CLAVE_PUBLICABLE`. Opcionales: `CE_AUTH_EMISOR`, `CE_AUTH_AUDIENCIA`,
`CE_AUTH_JWKS_URL`, `CE_AUTH_ALGORITMOS` (subconjunto de `ES256,RS256`), `CE_AUTH_JWKS_INTERVALO_S` (60 a 3600),
`CE_AUTH_JWKS_MAX_EDAD_S` (intervalo a 86400), `CE_AUTH_JWKS_ESPERA_MIN_S` (5 a 600), `CE_AUTH_TOLERANCIA_S` (0 a 120),
`CE_AUTH_RESPALDO_CACHE_S` (1 a 60). Cualquier valor fuera de rango impide arrancar (código 2).

### 14.8 Dependencia (a decidir aparte; no se agregó)
`jwt` (PyJWT 2.15.1) está en el grupo `dev` (`pyproject.toml`, `uv.lock`) y **no** en las dependencias de ejecución; la imagen
se construye con `--no-dev` (`Dockerfile:21` y `:24`). Verificar firmas ES256/RS256 además exige `cryptography`, que **no** está en
`uv.lock`. Propuesta: pasar `pyjwt` a dependencias de ejecución con el extra `crypto` (`pyjwt[crypto]>=2.15.1`), que arrastra
`cryptography` (y su `cffi`). Mientras no se decida: el modo por defecto (`apagado`) no importa nada de esto, y si alguien
enciende `jwks` sin la biblioteca el backend se niega a arrancar con un mensaje claro (no queda abierto). Las pruebas que
firman con claves asimétricas se omiten si falta `cryptography` y lo dicen.

### 14.9 Resultados medidos y lo que falta (5-dic-2026, implementador; SIN validar por otro agente; trabajo PAUSADO por temperatura del portátil)
**Comprobaciones con salida real, en `backend/` (rama `feat/backend-b23-token`, commit `18f5e9a`):**
- `uv sync --locked`: sin cambios (no se agregó ninguna dependencia; `uv.lock` intacto).
- `ruff check`: «All checks passed!»; `ruff format --check`: archivos ya formateados; `mypy`: «Success: no issues found in 58 source files»; `lint-imports`: «4 kept, 0 broken».
- `pytest` completo (proyecto SIN `cryptography`, con PostgreSQL local propio en el puerto 54330, `CE_EXIGIR_BD=1`, TZ=UTC): **1036 passed, 13 skipped, 3 xfailed** en 605 s. Los 13 omitidos son las pruebas que firman con ES256/RS256 y dicen «falta cryptography (pyjwt[crypto])».
- Las pruebas de firmas, de la descarga real contra un servidor local, de la aplicación y de punta a punta con la base se ejecutaron por separado en un entorno FUERA del repositorio con `cryptography` 51.0.1 (carpeta temporal): `test_supabase_auth_firmas.py` 44 passed, `test_supabase_auth_http.py` 20 passed, `test_supabase_auth_app.py` 17 passed, `test_token_a_base.py` (contra PostgreSQL local) 5 passed, y los cinco archivos de B-23 juntos 218 passed (línea «base (sin mutar)» de las mutaciones).
- Raíz: `npm run formato:revisar` («All matched files use Prettier code style!»), `npm run lint` (ESLint sin errores) y `npm test` (exit 0, «Todas las pruebas pasaron en UTC y America/Bogota», 146 verificaciones del script 37).
**Mutaciones** (`python -m tests.mutaciones_auth`, archivo propio; el control M0 pasa limpio): 13 de 16 detectadas. NO detectadas, con su motivo: M0 (es el control: debe pasar); **M8** (no comparar el `alg` del token con el de la clave) y **M14** (el JWKS acepta claves `oct`): son defensa en profundidad, porque `jwt.decode(..., algorithms=[alg de la clave])` y el filtro de algoritmos de `_clave_desde_jwk` las rechazan igual; ninguna prueba depende solo de esas líneas.
**Lo que NO se pudo cerrar (por pausa):**
1. La batería final de 4 corridas (con y sin `cryptography`, UTC y America/Bogota) se interrumpió: solo la primera (sin `cryptography`, UTC) terminó. Faltan: la misma suite en America/Bogota, y la suite COMPLETA con `cryptography` en las dos zonas (con la base local).
2. Un intento anterior dio 295 errores de integración porque varias sesiones (otros agentes) compartían la base del puerto 54329 y una corrida interrumpida dejó una base temporal; por eso las corridas se hicieron en una instancia propia. Conviene repetir sin otras sesiones usando la base.
3. Decisión pendiente: agregar `pyjwt[crypto]` a las dependencias de ejecución (hoy `pyjwt` es solo de desarrollo y `cryptography` no está en `uv.lock`); sin ella el modo `jwks` no arranca (por diseño, no queda abierto) y las 13 pruebas de firmas se omiten en CI.
4. P-20 (proyecto real: tipo de firma, `iss`/`aud` reales, JWKS con claves *standby*, forma de `/auth/v1/user`) sin responder; el modo queda `apagado` por defecto.
5. Validación por otro agente (nadie ha repetido las pruebas ni buscado errores).
