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
| Meta: unos 80 usuarios simultáneos hoy; aguantar 240 (Erika, 8-dic-2026) | encargo de Erika del 1-dic-2026 y decisión del 8-dic-2026 (PREGUNTAS_ABIERTAS P-05) |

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
5. **Portátil:** un contenedor; el alojamiento definitivo lo decide DATIC y, mientras tanto, uno propio (Erika, 8-dic-2026, P-15) (D-19, `README.md:135`).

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
  (`01:188`), y `verificar_cadena_auditoria()` recorre toda la tabla (`01:260`). Con 80 usuarios (meta: 240, Erika, 8-dic-2026), las escrituras se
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

## 8. Concurrencia para unos 80 usuarios (meta: 240)

| Tema | Diseño | Por verificar |
|---|---|---|
| Sin estado | Sesión en el token (convivencia) o en la cookie cifrada (final); nada en memoria del proceso | — |
| Pool de conexiones | Pool pequeño por copia (orientativo: 2 copias × 5–10 conexiones) contra el pooler en modo transacción; cola de espera con tiempo máximo | Límite de conexiones del plan de Supabase (`docs/HOJA_DE_RUTA_README.md:145`, `docs/LEY_1581_README.md` parte C punto 4) |
| Tiempos máximos | Por petición, por consulta (`statement_timeout` local) y por llamada a Auth/Storage | Tiempo máximo que ya tenga el rol `authenticated` en Supabase (lo menciona `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:54`) |
| Límite de peticiones | Por usuario y ruta (más estricto en ingreso, carga de Excel, importación, verificación de cadena); como no hay estado compartido, primero por copia; uno global solo si se agrega un almacén compartido (decisión) | — |
| Idempotencia | Las escrituras críticas ya son idempotentes por la base: radicado único (`01:108`), ORFEO único (`01:109`), cierre solo si está abierto (`22:90` y siguientes), aviso único (`24:31`), informe repetido (`pm_buscar_informe`, `28:345`). El backend traduce esas violaciones a 409 con mensaje claro; no se crea tabla nueva al principio | — |
| Paginación | Obligatoria `{ items, total }` (`README.md:428-429`); hoy la 3.0 baja todo por páginas de 1000 (`frontend/src/datos/supabase/index.ts:533-543`, `:571-580`). En convivencia se respeta el contrato actual (lista completa) y se pagina por dentro | — |
| Tareas programadas | Mientras vivan las Edge Functions, siguen con pg_cron. Cuando pasen al worker: una sola ejecución a la vez con candado de la base (`pg_try_advisory_lock`, `README.md:449`) y la reserva previa que ya usa el aviso diario (`avisos-planes/index.ts:131-152`) | — |
| Prueba de carga | 80, 150 y 240 usuarios simultáneos (meta de Erika del 8-dic-2026: 240 con < 2 s) con mezcla realista sobre datos ficticios ×1, ×10 y ×100 (P28, `docs/LEY_1581_README.md:215`) en `control-entes-prueba` (solo lectura) y en un PostgreSQL desechable del runner | Herramienta: B-44, [PRUEBA_CARGA_B44.md](PRUEBA_CARGA_B44.md) (sin validar) |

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
| `POST /requerimientos/soportes/enlace` `{path}` (solo lee) | `contratos:261` | `createSignedUrl` 300 s `index.ts:1065` | Act (`01:393`) |

### planes
| Método y ruta | Contrato | Hoy | Roles |
|---|---|---|---|
| `GET /planes/datos` | `contratos:309` | `index.ts:564-628` | Act; filas por las políticas `pm_*` |
| `POST` y `PUT /planes[/{id}]`, `/planes/hallazgos[/{id}]`, `/acciones`, `/prorrogas`, `/informes`, `/traslados` (AD-40) | `contratos:311` | `index.ts:631-647` | según tipo: plan `28:205-208`; hall `28:226-230`; acc `28:244-250`; pror/inf/tras admin, control_interno (`20:106`, `20:243`, `18:35`) |
| `DELETE /planes/hallazgos/{id}`, `/acciones/{id}`, `/traslados/{id}` | `contratos:317` | `index.ts:650` | hall `28:236`; acc `28:258`; tras `18:35` |
| `DELETE /planes/{id}` | `contratos:319` | RPC `pm_eliminar_plan` `index.ts:654` | admin, control_interno (`19:155`) |
| `POST /planes/acciones/{id}/avances` | `contratos:321` | Storage + RPC `pm_reportar_avance` `index.ts:663-680` | Act menos alcalde (`22:182-185`) |
| `POST /planes/avances/{id}/revision` | `contratos:333` | RPC `pm_revisar_avance` `index.ts:686` | admin, control_interno (`19:123`) |
| `POST /planes/importaciones` | `contratos:335` | RPC `pm_importar` `index.ts:872` | admin, control_interno, secretario, enlace (`29:27`) |
| `POST /planes/documentos`, `GET /planes/documentos/{id}/contenido`, `PATCH /planes/documentos/{id}` (papelera), `DELETE /planes/documentos/{id}` | `contratos:337-343` | `index.ts:723-773` | subir: admin, control_interno, Dep con plan (`20:196`, `29:119`); papelera: admin, control_interno (`20:199`); borrar: admin (`20:204`) |
| `POST /planes/prorrogas/{id}/resolucion` | `contratos:345` | RPC `pm_resolver_prorroga` `index.ts:776` | admin, control_interno (`22:214`) |
| `GET /planes/archivos/inventario`, `POST /planes/archivos/contenido` (solo lee) | `contratos:352-354` | `index.ts:788-852` | Sup (Configuración); filas por políticas |
| `POST /planes/hallazgos/{id}/envio`, `POST /planes/hallazgos/{id}/revision` | `contratos:357-359` | RPC `pm_enviar_formulacion`, `pm_revisar_formulacion` `index.ts:694-698` | admin o Dep del hallazgo (`28:275`); admin o Control Interno (`28:302`) |
| `POST /planes/{id}/sia` | `contratos:361` | RPC `pm_marcar_sia` `index.ts:706` | admin, control_interno, secretario, enlace (`28:329`); Dep solo sus hallazgos (`28:336-337`) |
| `POST /planes/informes/buscar` (solo lee) | `contratos:363` | RPC `pm_buscar_informe` `index.ts:711` | Act (`28:351`) |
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
| V-06 | Media | Validar el token preguntando a Supabase Auth en cada petición: con 80 usuarios, una llamada de red por petición suma latencia y puede chocar con límites de Auth (latencia y límites: **por verificar en la documentación de Supabase**). La caché por huella del token retrasa la revocación unos segundos; la desactivación igual rige al instante porque `current_rol()` exige `p.activo` (`27:41`) | Usar (a) solo en el bloque B; la prueba de carga (B-44) no sale con (a) sin medirla. Si el proyecto firma con claves asimétricas, verificar localmente con las claves públicas (no requiere secreto); si firma con secreto compartido, ese secreto es tan sensible como `service_role`. Tipo de firma: **asimétrica ES256 en los dos proyectos** (JWKS público leído el 5-dic-2026; ver §14.1 y P-26). El `aal` se toma **del mismo token ya validado**, nunca de otra cabecera |
| V-07 | Baja | B-27 decía repetir `tests/rls.test.mjs` «llamando a la API», pero esas verificaciones son sentencias SQL sueltas que pasan por el ayudante `como(quien, sql)` (`tests/rls.test.mjs:85`) y no tienen endpoint | Corregido en PLAN_CONSTRUCCION: se repiten con el contexto de usuario del backend; los endpoints se cubren en B-26 |
| V-08 | Media | Vuelta atrás: es real (cada contrato es una propiedad independiente, `frontend/src/datos/contratos/index.ts:374-386`, y `crearDatos` elige la implementación, `frontend/src/datos/index.ts:7-12`), pero la elección se fija **al construir**: las variables salen de `publicar.yml` (`.github/workflows/publicar.yml:66-72`) y solo se publica `origin/main` (`scripts/publicar-pages.mjs:24-30`). Volver atrás = PR + CI + publicación. El service worker de la 3.0 toma la versión nueva enseguida (`frontend/vite.config.ts:59-60`), eso ayuda | Para la etapa E, evaluar un interruptor leído **al abrir la app** desde un archivo que no quede en caché (como el `config.js` de la 2.x) o desde `config` en la base, para apagar un módulo por API sin publicar. Decisión de Erika (pregunta nueva). **Resuelto en principio el 5-dic-2026:** Erika decidió un interruptor por módulo leído en tiempo de ejecución, sin publicar (CONVIVENCIA §4.7, paso B-50); dónde vive queda en P-22 |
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

Mediciones en `.validacion/ronda2_medicion.txt`. El impacto con 80, 150 y 240 usuarios simultáneos (meta de Erika del 8-dic-2026: 240) se mide en B-44 (prueba de carga).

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
| **Límite conocido** el resto de la malicia | `ctypes`, otro controlador de PostgreSQL (`psycopg`) y `subprocess` NO se detienen y se documentan con `xfail` estricto (si algún día se detectan, la prueba avisa) | `tests/unit/test_candados_sql.py:1437` (`LIMITES_CONOCIDOS`) |

**Mutaciones de la ronda 4** (se aplicó el cambio, se corrieron las pruebas, se restauró el archivo; salida en
`.validacion/ronda4/mutaciones.txt`; **CORRECCIÓN de la ronda 5: esa salida decía «no tests ran» para M1 a M3, así que no prueba nada; las mutaciones se rehicieron con `tests/mutaciones.py` y la salida correcta está en §13.9**): (M1) la regla 7 no exige palabra antes del punto: detectada por
`test_sql_regla7.py`; (M2) la regla 7 acepta cualquier nombre: detectada; (M3) la regla 7 pierde la excepción de `.*`:
detectada; (M4) el módulo generado pierde la columna `path`: detectada por la prueba unitaria y por la de PostgreSQL; (M5)
el candado acepta cualquier atributo de asyncpg: detectada; (M6) el pool sin `release`/`terminate`: detectada
(`E15d`); (M7) `es_interno` siempre falso: detectada; (M9) el pool solo por nombre, sin alias: detectada (`E16`); (M10) sin
la regla `asyncpg.<atributo>`: detectada; (M11) el 37 sin `lower()`: detectada en PostgreSQL (`"PM.interno"` quedaba en
`true`). **(M8) quitar la regla de `.decode()` de un `bytes` NO falla ninguna prueba:** esa forma (`E07`) también la
detecta la regla «`getattr` nombrado sin llamarlo»; la regla de `.decode()` queda como defensa adicional, sin prueba que
dependa solo de ella. **Ronda 5:** se agregó a `OTRAS_FORMAS` el caso `nombre = b'_conexion'.decode()` y M8 ahora SÍ se detecta (§13.9).

**Límites nuevos (dicho con claridad).** (1) Se rechazan a propósito las columnas de subconsultas, CTE o alias con
nombres que no están en el esquema (`x.mi_total`) y `(expr).campo`: hay que dar un alias de `FROM`, usar un nombre ya
conocido o agregarlo a `COLUMNAS_ADICIONALES` con revisión. (2) Si un script nuevo agrega columnas, las pruebas fallan
hasta regenerar la huella y el módulo; es lo buscado. (3) Las funciones de las extensiones de Supabase y la versión de
PostgreSQL de producción están **por verificar** (solo se midió en PostgreSQL 17.12 local con `supabase_simulado.sql`).
(4) El candado de código sigue siendo contra descuidos, no contra malicia (§13.1). (5) Falsas alarmas que quedan por
diseño (el validador de la ronda 3 las listó como F06 a F09 y F11): un método propio llamado `execute`/`cursor` con un
argumento que no es literal, pasar `execute` como función, un texto en inglés que empieza por `Do`, y `getattr` con
nombre variable sobre un método de consulta; se resuelven con una excepción revisada, no aflojando el candado.

### 13.9 Ronda 5 del bloque B1 (4-dic-2026): las seis observaciones del validador de la ronda 4

> **Quién:** agente implementador (rama `feat/backend-b1-observaciones`, sobre `main` 44baa8d). Cada punto cita la fuente leída en esta tarea. **Nada de esto está validado:** lo valida otro agente. PostgreSQL 17.12 local con datos ficticios; nada contra Supabase.

**Corrección a la evidencia de la ronda 4 (O-2).** En §13.8, el párrafo «Mutaciones de la ronda 4» apoyaba M1 a M3 en `.validacion/ronda4/mutaciones.txt`, y esa salida decía «DETECTADA | no tests ran» para M1, M2 y M3: pytest no había ejecutado ninguna prueba (código de salida 5) y el programa viejo contaba como «detectada» cualquier código distinto de cero. Esa evidencia NO sirve para M1 a M3 (el validador dejó su propio script de mutaciones en `.validacion/ronda4_validador_5_mutaciones.py`). Desde esta ronda las mutaciones las corre `backend/tests/mutaciones.py`, que exige pruebas ejecutadas (`DETECTADA` = pytest sale con 1 y hubo al menos una prueba fallida y una ejecutada; `NO DETECTADA` = sale con 0 y pasó al menos una; `SIN PRUEBAS`, `ERROR DE EJECUCIÓN` e `INESPERADA` no cuentan; el texto a cambiar debe aparecer exactamente una vez y el archivo se restaura siempre y se comprueba). Su clasificador tiene pruebas propias, entre ellas el caso «no tests ran» (`backend/tests/unit/test_mutaciones.py`). Además, durante esta ronda el propio script destapó dos huecos reales de las pruebas nuevas (M23 y M26 salieron «NO DETECTADA» en la primera pasada) y se corrigieron (ver O-5 y O-3). Una corrida intermedia con la base apagada dio «INESPERADA» (no «detectada») en las cuatro mutaciones que necesitan PostgreSQL, y se repitió con la base encendida: es la razón de ser de la clasificación.

| Punto | Qué se hizo | Dónde |
|---|---|---|
| **O-1** las 11 palabras eximidas en cualquier lugar | Regla 3 de `core/sql_permitido.py`. Se separaron en dos grupos. (a) `PALABRAS_CON_PARENTESIS` (35 palabras reservadas o de nombre de columna: `select`, `from`, `where`, `and`, `or`, `not`, `in`, `exists`, `any`...; PostgreSQL no las admite como nombre de función) valen en cualquier lugar. (b) `CONTEXTOS_DE_SINTAXIS` (10 palabras que PostgreSQL SÍ admite como función: `over`, `filter`, `overlaps`, `by`, `conflict`, `materialized`, `join`, `like`, `ilike`, `set`) solo valen en su lugar de la sintaxis, cada una con su función de contexto. `is` y `partition` salieron de toda lista: no hay forma de sintaxis permitida que las lleve con «(» | `core/sql_permitido.py:205` (`PALABRAS_CON_PARENTESIS`), `:260` (`PALABRAS_DE_CLAUSULA_NO_RESERVADAS`), `:282` (`PALABRAS_QUE_NO_TERMINAN_UNA_EXPRESION`, 145 palabras), `:660-:757` (funciones de contexto), `:759` (`CONTEXTOS_DE_SINTAXIS`), `:848` (`_problema_de_llamada`) |
| **O-1** prueba que congela la lista | Prueba unitaria con las tres listas escritas a mano (35 / 10 / 145 palabras, con huella sha256 de la de 145) y matriz de ataques de 12 palabras en 15 formas (`select like(1)`, `select is(1)`, `select set(1)`, `where join(1)`, `select not materialized(1)`...), todas deben rechazarse; y las formas legítimas (`count(*) filter (...)`, `over (...)`, `a not like ('x')`, `group by (a)`, `on conflict (id)`, `as materialized (...)`, `join (select ...)`, `update ... set (a, b) = (1, 2)`) deben aceptarse | `tests/unit/test_sql_palabras_con_parentesis.py` (270 pruebas) |
| **O-1** prueba contra PostgreSQL | 7 pruebas: cada palabra de la lista de 35 es de tipo R o C en `pg_get_keywords()`; la lista de 145 es la del catálogo; de las 12 palabras en contexto, la única función que existe con esos nombres es `like` (3, inmutables) y `overlaps` (13, inmutables o estables), ambas de `pg_catalog` y sin `security definer`; una función propia creada con el nombre de la palabra SÍ se llama (`select like(...)`) y la lista blanca la rechaza; las formas legítimas son SQL válido (se preparan con `prepare()`, sin ejecutar) | `tests/integracion/test_sql_palabras_en_bd.py:64-200` |
| **O-1** mutación M12 del validador | Agregar `ts_stat` a `PALABRAS_CON_PARENTESIS` ya falla en dos pruebas distintas: la unitaria que congela la lista (M12) y la de PostgreSQL (M12b: «ts_stat: None, PostgreSQL la admitiría como función») | ver tabla de mutaciones |
| **O-2** mutaciones rehechas | Script `tests/mutaciones.py` (35 corridas: M0 de control + 34 mutaciones, M1 a M33 y M12b) con la clasificación de arriba. La salida real está en la tabla de abajo | `backend/tests/mutaciones.py`; `backend/tests/unit/test_mutaciones.py` (9 pruebas); `backend/pyproject.toml:55` (excepción de ruff para ese archivo) |
| **O-3** colisión columna = función | La prueba de PostgreSQL exige que toda función de un solo argumento obligatorio con el nombre de una columna o tabla conocida sea inmutable, no `security definer` y esté en la lista explícita `COINCIDENCIAS_REVISADAS` (hoy `path` y `sha256`); y que toda entrada de esa lista siga siendo una coincidencia real. Controles propios: `ts_stat`, `lo_create` y `to_regclass` (estable) SÍ se señalan. La regla de «solo inmutables» vive en una función (`funciones_no_admitidas`) para poder mutarla (M26) | `tests/integracion/test_esquema_conocido_en_bd.py:36` (lista), `:67` (función), `:139`, `:156`, `:172` (pruebas) |
| **O-3** frase inexacta sobre extensiones | El texto de la prueba de notación de atributo decía algo inexacto sobre las extensiones; se corrigió: solo se midieron las funciones de `pg_catalog` y `public` de la base local, las de las extensiones de Supabase están **por verificar** | `tests/integracion/test_sql_notacion_de_atributo.py` (docstring inicial) |
| **O-3** pgTAP y `search_path` | Nueva pregunta abierta P-20 (consulta de solo lectura que debe correr Erika en `control-entes-prueba`): funciones de las extensiones (pgTAP trae `ok()` e `is()`), su esquema y el `search_path` de `authenticated` y `ce_app`; todo **por verificar** | `docs/backend/PREGUNTAS_ABIERTAS.md` (P-20) |
| **O-4** candado de código | (a) `core.bd` y `crear_pool` solo se importan desde `core/` y `main.py`, también con alias, relativas y `import control_entes.core.bd`; (b) todo nombre anotado con `asyncpg.Pool` es un pool, sin importar cómo se llame; (c) sin las tres falsas alarmas: `multiprocessing.Pool(...).terminate()`, `isinstance(v, asyncpg.pgproto.pgproto.UUID)` y una variable `spool` (el nombre se parte en palabras en lugar de buscar «pool» como subcadena); (d) los pools sin anotar y con otro nombre son un límite conocido, con `xfail` estricto (`LIMITES_DEL_POOL_SIN_ANOTAR`, 6 casos) | `tests/unit/test_candados_sql.py:61-67` (docstring), `:160` (dónde se puede importar), `:397` (`_nombres_de_pool`), `:467` y `:512-:539` (importaciones), `:1556` (sección de la ronda 5) |
| **O-5** columnas calculadas | Documentado en el texto de la regla 7 con ejemplos de cómo escribirlas (no se califican: `select cuantos from (select count(*) as cuantos ...) x`, no `x.cuantos`) y en la prueba de la regla 7 | `core/sql_permitido.py:62-73`; `tests/unit/test_sql_regla7.py` |
| **O-5** CTE con lista de columnas | `with c(a, b) as (...)` deja de contarse como llamada a una función. Se exige: la sentencia empieza por `with`; lo anterior es solo palabras, comas y grupos entre paréntesis sin `select`/`insert`/`update`/`delete`/`values`/`table`/`from` a profundidad 0; la palabra anterior es `with`, `recursive` o una coma; dentro del paréntesis solo nombres separados por comas; y tras el «)» viene `as`. Una llamada con ese aspecto en otro lugar sigue rechazándose (`select x, f(y) as z`, `from f(x) as (a int)`) | `core/sql_permitido.py:773-813`; `tests/unit/test_sql_palabras_con_parentesis.py:290-340` |
| **O-5** `overlaps` y `collation for` | `(a, b) overlaps (c, d)` se admite solo como operador de filas (contexto: tras «)»); `overlaps(a, b, c, d)` como función se rechaza. `collation for (x)` se admite porque `for` ya está en la lista de palabras reservadas; en PostgreSQL ambas formas se ejecutan y no llaman nada peligroso | `core/sql_permitido.py:759-770`; `tests/integracion/test_sql_palabras_en_bd.py:200` |
| **O-6** script 37 | La columna `sin_ajustes_peligrosos_para_todos_los_roles` ahora también da `false` si algún ajuste de la base o de todos los roles (`alter role all set`, `alter database set`) es `timezone` o `datestyle` (comparados en minúsculas con `lower()`). Se eligió lista negra y no lista blanca porque la columna ya era una lista de nombres peligrosos y no se conoce qué ajustes pone Supabase (P-20, por verificar) | `supabase/37_rol_aplicacion.sql:168-170`; `tests/rol-aplicacion.test.mjs` (PGlite) y `tests/integracion/test_rol_aplicacion.py` (PostgreSQL 17.12); `supabase/00_instalar_todo.sql` regenerado |
| **Correos de prueba** | `...ficticio@cali.gov.co` pasó a `...ficticio@ficticio.test` (dominio `.test` reservado, RFC 2606) en las bases de pruebas del backend y en tres pruebas de la raíz. No se tocaron los datos de demostración de la app (`datos/demo/`) | `backend/tests/integracion/preparar_bd.py`, `tests/llaves-foraneas.test.mjs`, `tests/rls.test.mjs`, `tests/rol-nulo-niega.test.mjs` |

**Mutaciones de la ronda 5.** Salida real de `uv run python -m tests.mutaciones` (con `CE_PG_ADMIN_URL`, `CE_EXIGIR_BD=1` y `CE_PGLITE`; código de salida 0; en cada línea, el resumen de pytest es el real). Después de cada una el archivo quedó restaurado (el script lo comprueba) y `git status` solo muestra los cambios de esta rama.

| # | Qué se estropea | Resultado | Salida de pytest |
|---|---|---|---|
| M0 | nada (control) | NO DETECTADA (lo esperado) | 473 passed, 9 xfailed |
| M1 | regla 7: no exigir palabra antes del punto | DETECTADA | 1 failed |
| M2 | regla 7: aceptar cualquier nombre tras el punto | DETECTADA | 1 failed, 15 passed |
| M3 | regla 7: sin la excepción de `.*` | DETECTADA | 1 failed, 11 passed |
| M4 | módulo generado sin la columna `path` | DETECTADA | 1 failed |
| M5 | candado: `es_tipo_de_asyncpg` siempre verdadero | DETECTADA | 1 failed, 293 passed |
| M6 | candado: sin `METODOS_DEL_POOL` | DETECTADA | 1 failed, 340 passed |
| M7 | candado: `es_interno` siempre falso | DETECTADA | 1 failed, 39 passed |
| M8 | candado: sin la detección de `bytes.decode()` | DETECTADA (en la ronda 4 no) | 1 failed, 278 passed |
| M9 | candado: pool solo por nombre, sin alias | DETECTADA | 1 failed, 387 passed, 3 xfailed |
| M10 | candado: sin la regla `asyncpg.<atributo>` | DETECTADA | 1 failed, 293 passed |
| M11 | script 37: sin `lower()` en `pm.%` (PostgreSQL) | DETECTADA | 1 failed, 41 passed |
| M12 | `ts_stat` agregada a `PALABRAS_CON_PARENTESIS` (mutación del validador) | DETECTADA | 1 failed |
| M12b | lo mismo, solo la prueba contra PostgreSQL | DETECTADA | 1 failed |
| M13 a M16 | `like`, `set`, `join` y `over` aceptadas en cualquier lugar | DETECTADA (4 de 4) | 1 failed cada una (`PASA la lista blanca: 'select like(1)'`...) |
| M17 | `is` vuelve a aceptarse | DETECTADA | 1 failed |
| M18 | `not like` sin mirar lo que hay antes del `not` | DETECTADA | 1 failed, 217 passed |
| M19 | `select` deja de ser palabra que no termina una expresión | DETECTADA | 1 failed, 2 passed |
| M20 | `zone` fuera de las palabras de cláusula | DETECTADA | 1 failed |
| M21 | `not` tras `as` no se exige para `materialized` | DETECTADA | 1 failed, 119 passed |
| M22 | la lista de columnas de una CTE ya no se reconoce | DETECTADA | 1 failed, 241 passed |
| M23 | una llamada con aspecto de CTE se acepta | DETECTADA (en la primera pasada NO; se agregaron 4 ataques) | 1 failed, 251 passed |
| M24 | una columna conocida nueva se llama como una función estable (`to_regclass`) | DETECTADA | 1 failed |
| M25 | `sha256` sale de `COINCIDENCIAS_REVISADAS` | DETECTADA | 1 failed |
| M26 | se aceptan también funciones estables | DETECTADA (en la primera pasada NO; se separó `funciones_no_admitidas`) | 1 failed |
| M27 a M31 | candado del pool: subcadena, sin anotaciones, importar `core.bd`, `multiprocessing.Pool`, `UUID` de `pgproto` | DETECTADA (5 de 5) | 1 failed cada una |
| M32 | el 37 deja de rechazar `timezone` y `datestyle` (PostgreSQL) | DETECTADA | 1 failed, 35 passed |
| M33 | lo mismo (PGlite) | DETECTADA | `AssertionError [ERR_ASSERTION]: alter role all set timezone = 'America/Bogota'` |

**Límites que quedan (dicho con claridad).** (1) Un contexto sintáctico es una aproximación: cuando hay duda se RECHAZA (una falsa alarma no abre nada); las formas que no se reconocen hay que escribirlas de otro modo. (2) Si un PostgreSQL futuro agrega una palabra reservada nueva o cambia una de tipo, las pruebas contra `pg_get_keywords()` avisan (están hechas con 17.12; la versión de producción está **por verificar**, P-14). (3) Las funciones de las extensiones de Supabase (pgTAP: `ok`, `is`...) y el `search_path` real de los roles están **por verificar** (P-20); el diseño no depende de ellas porque `is` ya no se acepta en ningún lugar y `ok` solo vale como columna conocida cuando va tras un alias. (4) El candado de código sigue siendo contra descuidos, no contra malicia (§13.1); los pools sin anotar y con otro nombre quedan como límite conocido con `xfail` estricto. (5) Si Supabase fija `timezone` o `datestyle` en la base, la columna del 37 saldrá `false` y habrá que decidir con Erika si se acepta (P-20).


### 13.10 Ronda 6 del bloque B1 (4-dic-2026): los bloqueantes del validador de la ronda 5

> **Quién:** agente implementador (rama `feat/backend-b1-observaciones`, rebasada sobre `main` 2433b58, que ya trae los PR #75, #76 y #77). **Nada de esto está validado:** lo valida otro agente. PostgreSQL 17.12 local con datos ficticios; nada contra Supabase. Cada cifra sale de una ejecución real de esta tarea.

El validador de la ronda 5 demostró que el comprobador decía «pasa» y PostgreSQL ejecutaba una función propia con nombre de palabra de sintaxis, contra lo que prometían `core/sql_permitido.py` (texto inicial) y §13.9 («estas palabras solo se aceptan en su lugar de la sintaxis»). La causa de fondo era la misma: el comprobador decidía por listas escritas a mano (qué palabras «no terminan una expresión», qué `on` es el de `conflict`) y se le escapaba lo que nadie había listado. Esta ronda cambia el método y agrega una prueba que no depende de lo que el implementador pensó.

| Punto | Qué se hizo | Dónde |
|---|---|---|
| **Bloqueante 1** `fetch first like($1, $2) rows only`, `fetch next join(1) rows only`, `fetch first ilike(1) rows only` | `like (` y `join (` solo valen tras algo que TERMINA una expresión. Antes, solo las R, T y C (más 18 U elegidas a mano) contaban como «no termina», y `first` y `next` (U) parecían un nombre. Ahora NINGUNA palabra de `pg_get_keywords()` (las 491, de las cuatro categorías: `PALABRAS_DE_POSTGRESQL`) termina una expresión, salvo los valores y los tipos (`PALABRAS_DE_VALOR`, `PALABRAS_DE_TIPO`: `null`, `current_user`, `varchar`...), una palabra tras un punto (`e.path`) o un tipo tras `::` (`x::text`). `PALABRAS_DE_CLAUSULA_NO_RESERVADAS` desaparece (era un subconjunto). Costo: una columna llamada como una palabra de PostgreSQL (`path`, `name`) delante de `like (` debe calificarse (`t.path like ($1)`); es una falsa alarma aceptada (ante la duda se rechaza) | `core/sql_permitido.py`: `PALABRAS_DE_POSTGRESQL`, `_termina_una_expresion`, `_contexto_like`, `_contexto_join`, `_contexto_set` |
| **Bloqueante 2** `join ... on conflict(e.id)` | `conflict (` solo vale en `insert into ... on conflict (...)`: el `on` debe ser el de un `insert into` (la sentencia o una CTE anidada) del MISMO nivel de paréntesis, sin `join` ni `using` entre el `insert` y el `on` (en `join ... on conflict(x)` el `on` es la condición de la unión y `conflict(x)` es una llamada). Un `insert ... select ... join ... on ... on conflict` también se rechaza por prudencia: se escribe con la unión dentro de una subconsulta | `core/sql_permitido.py`: `_contexto_conflict`, `_insert_es_sentencia` |
| **Hallazgo propio 1** `select e.nombre insert into zzz from public.entes e` | `insert` es una palabra no reservada y sirve de alias: eso es `select ... into`, que CREA la tabla `zzz` (comprobado en PostgreSQL 17.12 local: la tabla existe). La regla 2 («into solo tras insert») lo dejaba pasar. Ahora `into` solo vale en un `insert into` que empieza la sentencia (o una CTE): hacia atrás, en el mismo nivel de paréntesis, solo puede haber el principio, `with`, `recursive`, `as`, `materialized`, `not`, nombres, comas y grupos entre paréntesis | `core/sql_permitido.py`: regla 2 en `revisar_sql`, `_insert_es_sentencia` |
| **Punto C** signo Kelvin (U+212A) | `select t.oK from public.entes t` (con el signo Kelvin): Python `.lower()` lo vuelve `k` y la regla 7 lo tomaba por la columna conocida `ok`; PostgreSQL lo deja como otra letra y llama a la función `"oK"(entes)`. Todo identificador sin comillas con caracteres que no son ASCII se rechaza (`str.isascii()`). Se recorrió todo Unicode: el único carácter no ASCII cuyo `lower()` es ASCII es el signo Kelvin; con el rechazo general no importa cuántos haya | `core/sql_permitido.py` (`revisar_sql`, justo tras leer los componentes) |
| **B** prueba DIFERENCIAL contra PostgreSQL | Archivo nuevo. En una transacción que se deshace se crea una función trampa por cada palabra de `PALABRAS_CON_PARENTESIS`, `CONTEXTOS_DE_SINTAXIS` y las dos que se quitaron (`is`, `partition`: 47 nombres, con 0 a 3 argumentos polimórficos), que al ejecutarse lanza el error `CE999`. Se arman consultas combinando CADA palabra de `pg_get_keywords()` (491) más 10 nombres que no son palabras (`)`, `]`, `1`, `'a'`, `zz`, `e.id`...) como palabra anterior con cada trampa seguida de «(», en 26 plantillas (tras `from`, `select`, `where`, `group by`, `order by`, `join`, `on`, `limit`, `offset`, `fetch`, `insert`, `update`, `delete`, CTE...). Invariante: si la lista blanca dice «pasa», PostgreSQL no puede haber ejecutado ninguna trampa. La trampa lanza un error y no anota en una tabla porque una anotación se desharía junto con la sentencia si esta falla después; el error no se pierde. Dos recorridos: (A) las 12 palabras que PostgreSQL admite como función (U o T), todas las plantillas y 4 tipos de argumento; (B) las 35 R o C, en 4 plantillas. Controles positivos: cada palabra U o T SÍ ejecuta la trampa en `select palabra(1)`; cada plantilla está «viva» (con alguna palabra anterior, PostgreSQL ejecuta la trampa); los 4 ataques del validador y 4 más (con `insert ... join ... on conflict`, `fetch first join`, etc.) se ejecutan en crudo y SÍ llaman a la trampa, y la lista blanca los rechaza; el signo Kelvin y `select ... into` se ejecutan en crudo y se comprueba el efecto (la función se llama; la tabla se crea) | `backend/tests/integracion/test_sql_diferencial_en_bd.py`; unitarias nuevas en `backend/tests/unit/test_sql_palabras_con_parentesis.py` (sección 5) |

**Cifras de la prueba diferencial** (salida real, `pytest -s`, PostgreSQL 17.12): recorrido A: 156 312 combinaciones (501 palabras anteriores × 12 trampas × 26 plantillas), 4 266 pasan la lista blanca, 12 798 ejecuciones en PostgreSQL (con variantes de argumento), **0 trampas ejecutadas**. Recorrido B: 70 140 combinaciones (501 × 35 × 4), 69 545 pasan, 69 545 ejecuciones, **0 trampas ejecutadas**. Total 226 452 combinaciones, 82 343 ejecuciones en PostgreSQL. Duración del archivo: 172 s. Las mismas pruebas contra el código de la ronda 5 (mutaciones M34b y M36b de abajo) fallan.

**Qué NO prueba la diferencial.** Solo las palabras trampa de la lista y las plantillas escritas: una forma de sintaxis que ninguna plantilla ejerza no se ve. Por eso se rechaza ante la duda y por eso las listas de palabras se comparan con el catálogo del servidor. No cubre la versión de producción (PostgreSQL 17.11 medido en P-14; la lista de 491 palabras es la de 17.12 local: si difiere, la prueba de catálogo lo dirá al correrla allí, **por verificar**) ni las funciones de las extensiones de Supabase: pgTAP NO está instalado en producción (P-19), `pg_net` 0.20.4 está en `public` y **por verificar** si trae funciones de un argumento con nombre de columna conocida (consulta nueva en P-20; en local no está instalado y no se instaló).

**Otros cambios.** `PALABRAS_DE_VALOR` y `PALABRAS_DE_TIPO` pasaron de la prueba al módulo. El texto de la regla 7 y de P-20 se actualizó con lo medido en P-18 y P-19 (pgTAP no instalado, `pg_net` en `public`, único ajuste para todos los roles `app.settings.jwt_exp=3600`). La cita de §13.8 a `LIMITES_CONOCIDOS` apuntaba a la línea 1249 de `tests/unit/test_candados_sql.py`; la línea real es 1437. El control M0 de `tests/mutaciones.py` corría solo 3 archivos mientras las mutaciones usaban 8 y una prueba de Node: ahora M0 corre la unión de todo lo que usa alguna mutación de pytest y M0b la de Node/PGlite (prueba: `test_el_control_corre_la_union_de_las_pruebas_de_todas_las_mutaciones`).

**Mutaciones de la ronda 6.** Salida real de `uv run python -m tests.mutaciones` (con `CE_PG_ADMIN_URL`, `CE_EXIGIR_BD=1` y `CE_PGLITE`; 46 corridas, código de salida 0): los dos controles dan NO DETECTADA (lo esperado) y las 44 mutaciones (M1 a M33, M12b y las 10 nuevas) dan DETECTADA; el archivo quedó restaurado tras cada una. El control M0 ya no corre 3 archivos sino la unión de todo lo que usan las mutaciones: `865 passed, 9 xfailed in 234.76s`; M0b (Node): `OK: 158 verificaciones del script 37`. Las M18, M19 y M20 se reescribieron porque el código que mutaban cambió. Las nuevas:

| # | Qué se estropea | Resultado | Salida de pytest (resumen real) |
|---|---|---|---|
| M34 | `first` sale de la lista de palabras de PostgreSQL | DETECTADA | 1 failed, 2 passed (`assert 490 == 491`) |
| M34b | lo mismo, solo la prueba diferencial | DETECTADA | 1 failed, 1 passed in 39.65s (`PASA la lista blanca: 'select e.nombre from public.entes e fetch first lik...'`) |
| M35 | `next` sale de la lista | DETECTADA | 1 failed, 2 passed (`assert 490 == 491`) |
| M36 | `conflict` vuelve a aceptarse tras cualquier `on` | DETECTADA | 1 failed, 273 passed (`PASA la lista blanca: 'select e.nombre from public.entes e join public.dependencias...'`) |
| M36b | lo mismo, solo la prueba diferencial | DETECTADA | 1 failed, 4 passed in 59.06s |
| M37 | `conflict` sin mirar los `join` entre el `insert` y el `on` | DETECTADA | 1 failed, 280 passed |
| M38 | `insert into` se acepta aunque `insert` sea un alias | DETECTADA | 1 failed, 300 passed (`('select (1) insert into zzz', [])`) |
| M39 | se aceptan identificadores que no son ASCII | DETECTADA | 1 failed, 313 passed |
| M39b | lo mismo, solo la prueba diferencial | DETECTADA | 1 failed, 9 passed in 64.22s |
| M40 | una palabra de PostgreSQL termina una expresión siempre | DETECTADA | 1 failed, 50 passed (`PASA la lista blanca: 'select ilike(1)'`) |

Lo importante: M34b y M36b son las dos que habrían atrapado los bloqueantes del validador de la ronda 5 usando SOLO la prueba diferencial, sin las pruebas escritas a mano.

**Límites que quedan (dicho con claridad).** (1) Falsas alarmas aceptadas: columnas llamadas como una palabra de PostgreSQL sin calificar delante de `like (`; `x::double precision like (...)`; `insert ... select ... join ... on ... on conflict`; cualquier forma de sintaxis que el contexto no reconozca. (2) Un analizador de texto sigue sin sustituir a PostgreSQL: la barrera real son el rol sin permisos, la RLS y la verificación de identidad (§13.1). (3) Por verificar: versión y lista de palabras de PostgreSQL de producción frente a la de 17.12 local; funciones de `pg_net` y de las demás extensiones; `search_path` efectivo de `authenticated` y de `ce_app` (P-20).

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
  de Cali ya usa signing keys asimétricas: **respondido** abajo.
- **Tipo de claves del proyecto real (dato del coordinador, 5-dic-2026: consulta pública de solo lectura con `curl` a `https://<proyecto>.supabase.co/auth/v1/.well-known/jwks.json`; `control-entes-prueba` (znyodmfsuqegjhaknggt) y producción (xnerfqmjgunqddpwpoep) publican cada uno **una** clave `kty` EC, `alg` ES256, `use` sig).** O sea, los dos proyectos ya firman con *JWT signing keys* asimétricas: la verificación local con JWKS (B-00c) aplica sin cambiar
  nada en el panel, y el respaldo de §14.5 no hace falta. El implementador de B-23 **no** repitió esa consulta (su encargo le
  prohíbe tocar Supabase): queda como dato del coordinador, con su comando y fecha. Siguen **por verificar**: los valores reales
  de `iss`/`aud` en un token, si el JWKS publica la clave *standby* y si el proyecto todavía acepta tokens HS256 del secreto heredado
  (con la lista blanca `ES256,RS256` el backend los rechaza igual).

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
  enciende solo si el proyecto no usa signing keys (P-26). Con el dato del 5-dic-2026 (los dos proyectos publican una clave ES256)
  **no hace falta**: el modo recomendado es `jwks`.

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

### 14.8 Dependencia (AGREGADA el 5-dic-2026 con la aprobación de Erika: «si hazlo sigue no pares»)
**Estado actual:** `pyjwt[crypto]>=2.15.1` está en `dependencies` de `backend/pyproject.toml` (y salió del grupo `dev`); `uv.lock`
fija PyJWT 2.15.1, `cryptography` 51.0.1, `cffi` 2.1.1 y `pycparser` 3.12 (salida de `uv add "pyjwt[crypto]>=2.15.1"`). La imagen
(`--no-dev`) ya las incluye. Las pruebas de firmas dejaron de omitirse: si faltara `cryptography`, fallan al importar. El texto
de abajo es el de antes de la decisión:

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
3. ~~Decisión pendiente~~ **Resuelta el 5-dic-2026 (§14.8, §14.10)**: agregar `pyjwt[crypto]` a las dependencias de ejecución (hoy `pyjwt` es solo de desarrollo y `cryptography` no está en `uv.lock`); sin ella el modo `jwks` no arranca (por diseño, no queda abierto) y las 13 pruebas de firmas se omiten en CI.
4. P-26 (proyecto real: tipo de firma **[respondido: ES256 en los dos, §14.1]**, `iss`/`aud` reales, JWKS con claves *standby*, forma de `/auth/v1/user`) sin responder; el modo queda `apagado` por defecto.
5. Validación por otro agente (nadie ha repetido las pruebas ni buscado errores).

### 14.10 Segunda sesión (5-dic-2026, implementador; SIN validar por otro agente)
**Qué cambió (rama `feat/backend-b23-token`):** se unió `origin/main` (`efb3374`; la pregunta de B-23 pasó de P-20, que main ya
usaba, a **P-26**); `pyjwt[crypto]>=2.15.1` pasó a `dependencies` (aprobada por Erika; §14.8); las pruebas de firmas, de la
descarga real, de la aplicación y de punta a punta ya no se omiten si falta `cryptography`; la prueba
`test_algoritmo_del_token_distinto_al_de_la_clave_se_rechaza` fija el motivo `algoritmo_distinto_al_de_la_clave` (ahora detecta
M8); `tests/ayudas.py` usa `""` como clave de `alg: none` (con `cryptography` instalada, mypy exige el tipo); mutaciones nuevas
M16 a M22 en `tests/mutaciones_auth.py`.
**Salidas reales, en `backend/` (sin PostgreSQL local: no estaba levantado en 54329 ni en 54330, `pg_isready` «sin respuesta»):**
- `uv run ruff check`: «All checks passed!»; `uv run ruff format --check`: «64 files already formatted»; `uv run mypy`:
  «Success: no issues found in 63 source files»; `uv run lint-imports`: «Contracts: 4 kept, 0 broken.»
- Los cinco archivos unitarios de B-23 juntos: «218 passed in 19.19s» (ninguno omitido).
- `uv run pytest` completo: «1254 passed, 383 skipped, 9 xfailed in 71.86s». Los 383 omitidos son TODAS las pruebas de
  integración (`tests/integracion`: «35 passed, 383 skipped»; motivo único «Falta CE_PG_ADMIN_URL»), incluida
  `test_token_a_base.py`. Las cubre GitHub Actions (`CE_EXIGIR_BD=1`, que las vuelve obligatorias).
- `uv run python -m tests.mutaciones_auth`: base «218 passed»; **21 de 22 mutaciones detectadas** (M1 a M13 y M15 a M22); M0 es
  el control (pasa limpio, como debe).
**M14 sigue sin detectarse, y por qué (mutante equivalente):** quitar el filtro `kty in (EC, RSA)` de `_clave_desde_jwk` no
cambia nada observable, porque una clave `oct` cae igual en las otras dos barreras independientes: su algoritmo (HS256) no está en
la lista blanca (`ES256,RS256`, que `auth_config` no deja ampliar: M15) y `_ALGORITMO_POR_TIPO` exige EC para ES256 y RSA para
RS256. Ninguna prueba puede distinguirlo sin quitar también esas barreras. Se deja como defensa en profundidad y se declara aquí.
**Sigue por verificar:** P-26 (2) `iss`/`aud` de un token real, (3) clave *standby* en el JWKS, (4) `/auth/v1/user` (solo para
el respaldo, que con ES256 no hace falta); la batería en America/Bogota y la de integración las corre Actions; validación por
otro agente.

## 15. Módulos `identidad` y `auditoria`, matriz endpoint × rol y RLS por el backend (B-24 a B-27; 5-dic-2026, implementador; validado por otro agente y unido en el PR #100, según PLAN_CONSTRUCCION B-24 a B-27)

### 15.1 B-24 · `identidad` y piezas comunes para los módulos
**Rutas** (`backend/src/control_entes/modules/identidad/api/rutas.py`):
| Ruta | Contrato 3.0 | Acceso en el backend | Qué hace en la base |
|---|---|---|---|
| `GET /api/v1/identidad/yo` | `miPerfil()` (`frontend/src/datos/contratos/index.ts:99`) | `acceso_sesion()`: token válido, con cualquier `aal` | `select … from public.profiles p where p.id = auth.uid()` como el usuario; `null` si no hay perfil o está inactivo |
| `POST /api/v1/identidad/acceso` | `registrarAcceso()` (`contratos:100`) | `acceso_cualquier_rol()` (política `acc_ins`, `supabase/05_actividad_informes.sql:28`) | `insert into public.accesos (user_id) values (auth.uid())`; responde 204 sin cuerpo |

**Paridad con la 3.0** (`frontend/src/datos/supabase/index.ts:143-147`, `:64-75`, `:280-296`): el perfil usa los nombres
del contrato (`id, correo, nombre, rol, dependenciaId, activo`; `correo` y `nombre` vacíos si la base trae `null`); un rol
desconocido es «sin_permiso» con el mismo texto de `aPerfil` y se revisa ANTES de mirar si está activo; una cuenta
inactiva da `null`. Diferencia a propósito: la 3.0 ignora el error de `registrarAcceso`; el backend sí lo responde (la
adaptación de la 3.0 decidirá si lo ignora). El paso «falta el código de dos pasos» (`index.ts:156-164`) sigue en
`RepositorioAuth` durante la convivencia: el backend devuelve el perfil propio con cualquier `aal`, porque un administrador
sin código necesita verlo para que la app le pida activarlo (script 27) y la RLS ya le deja ver solo el suyo.

**Piezas comunes nuevas en `core/`:**
- `core/perfiles_bd.py` (`PerfilesBd`): el proveedor REAL de perfiles para la matriz de permisos. Lee `rol`, `activo` y
  `public.current_rol()` en una transacción de solo lectura como el propio usuario. No lee `auth.mfa_factors` (no se
  supone que `authenticated` pueda leerla en Supabase; por verificar): deduce el «factor verificado» del resultado de
  `current_rol()` y compara la regla de Python (`sesion.rol_efectivo`) con la de la base; si difieren, registra
  `rol_efectivo_discrepante` y NIEGA (prueba `test_si_python_y_la_base_discrepan_en_el_rol_se_niega`).
- `core/transacciones.py` (`TransaccionesDeUsuario`, `transacciones_de`): los módulos nunca reciben el pool; reciben un
  objeto que solo abre `contexto_de_usuario` con el pool de la aplicación y la sesión validada de la petición. Así se
  respeta el candado que prohíbe importar `core/bd.py` fuera de `core/` y `main.py` (`tests/unit/test_candados_sql.py:512-539`).
- `core/bd.py`: `registrar_manejadores_bd` traduce `BdNoDisponible` a 503 (`codigo` `red`, `Retry-After: 5`) y
  `asyncpg.InsufficientPrivilegeError` (la base negó aunque el backend dejó pasar) a 403 sin el texto de PostgreSQL.
- `core/config.py`: `CE_BD_URL` (opcional; `repr` oculto porque lleva la contraseña de `ce_app`). `main._ciclo_de_vida`
  abre el pool al arrancar si está y no se inyectó otro; si la base rechaza la conexión o el rol no es `ce_app`, el backend
  no arranca (`core/bd.py`, `_inicializar`). Sin `CE_BD_URL`: perfiles vacíos (403) y rutas con base en 503.
- `core/sesion.py`: `ProveedorPerfiles.obtener` recibe la `Sesion` (antes el `sub`): el perfil se lee con la identidad del
  usuario, que necesita el `aal` y los claims. **Observación O1 del validador de B-23:** `sesion_desde_claims` rechaza todo
  token con `is_anonymous` distinto de `false` (Supabase da `authenticated` a los anónimos y los distingue con ese claim:
  https://supabase.com/docs/guides/auth/auth-anonymous, leída el 5-dic-2026). Un token sin el claim se acepta como antes.
- `core/errores.py`: títulos en español de 429 y 503 y código propio `demasiadas_solicitudes` (la 3.0 lo trata como `otro`).
- `core/permisos.py`: `sesion_de(contexto)` (401 si una ruta pública la pidiera por error).

**Pruebas** (salidas reales del 5-dic-2026, PostgreSQL 17.12 local en 54329, `CE_EXIGIR_BD=1`):
`tests/unit/test_identidad.py` y `tests/unit/test_sesion_anonimos.py`: «20 passed»; `tests/integracion/test_identidad_api.py`
(lista blanca de SQL ENCENDIDA, como en producción) más `test_token_a_base.py`: «27 passed». `tests/unit`, `tests/permisos` y
`tests/contrato` juntos: «1240 passed, 9 xfailed». `ruff check` «All checks passed!», `ruff format --check` «83 files already
formatted», `mypy` «Success: no issues found in 82 source files», `lint-imports` «4 kept, 0 broken», `openapi --revisar` al día.
**Sensibilidad (revertida):** sin la regla de anónimos fallan 9 pruebas de `test_sesion_anonimos.py`; sin la comparación de
Python con `current_rol()` falla `test_si_python_y_la_base_discrepan_en_el_rol_se_niega`.
**Por verificar:** formato exacto de las respuestas de la Data API frente al JSON del backend (se compara al conectar la
3.0, bloque E); si `authenticated` puede leer `auth.mfa_factors` en Supabase (no se usa); conexión por el pooler (B-43).

### 15.2 B-25 · `auditoria`
**Rutas** (`backend/src/control_entes/modules/auditoria/api/rutas.py`):
| Ruta | Contrato 3.0 | Acceso en el backend | Qué hace en la base |
|---|---|---|---|
| `GET /api/v1/auditoria/eventos` | `eventos()` (`contratos/index.ts:185`) | `acceso_roles(admin, alcalde, control_interno)` = política `audit_read` (`01_schema.sql:368-369`) | las 10 columnas que pide la 3.0 (`supabase/index.ts:503`), `order by a.id desc limit $1` con 300, solo lectura |
| `POST /api/v1/auditoria/verificar` | `verificar()` (`contratos:187`) | `acceso_cualquier_rol()` (la función exige rol, `01:257-259`) + límite de frecuencia | `select v.ok, v.total, v.primer_id_roto from public.verificar_cadena_auditoria() v`, solo lectura |

**Paridad:** respuestas con los nombres de `EventoAuditoria` y `ResultadoVerificacion` (`frontend/src/dominio/auditoria.ts:6-22`);
`payload` y `cambios` son JSON (no texto); si la función no devuelve fila, el mismo texto de la 3.0 («La verificación no
devolvió resultado.», `supabase/index.ts:513`). Diferencias a propósito: una dependencia recibe hoy 0 filas de la base y
en el backend recibe 403 antes de tocarla; `created_at` sale con el mismo texto que entrega la Data API (AD-33, §26.1). El backend
nunca escribe en `audit_log` (§6).

**Límite de frecuencia** (`core/limite_frecuencia.py`, `LimitadorFrecuencia` y `RegistroDeLimitadores` en
`app.state.limitadores`, uno por aplicación): una verificación por usuario cada 30 s y una a la vez por copia; si no,
429 `demasiadas_solicitudes` con `Retry-After` («espere N segundos» u «otra verificación en curso»). Un rechazo por
simultaneidad no gasta el intervalo del usuario; la tabla de usuarios tiene tope (10 000). Valores PROVISIONALES (P-28),
por copia (P-10). El candado de código prohíbe `getattr`/`setattr` con nombres no literales: por eso el registro vive en
un atributo fijo de `app.state` creado por `crear_app`.

**Preguntas nuevas:** P-27 (quién ve el contenido de los eventos; hoy, por paridad, supervisión completo) y P-28 (valores
del límite). No se decidió nada en nombre de Erika.

**Pruebas** (salidas reales del 5-dic-2026, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`, lista blanca de SQL encendida):
`tests/unit/test_limite_frecuencia.py` «10 passed»; `tests/integracion/test_auditoria_api.py` «21 passed» (300 eventos
del más nuevo al más antiguo con más de 300 en la base, campos y JSON iguales a la fila; dependencias, inactivo y
sesiones sin `aal2` → 403; los 6 roles activos verifican con `total` = filas de la tabla; segundo pedido del mismo
usuario → 429; una huella alterada en la base de prueba se detecta por la API con `primer_id_roto` exacto).
**Sensibilidad (revertida):** con `acceso_cualquier_rol()` en `/eventos` fallan las 3 pruebas de dependencias; sin el
limitador falla `test_la_verificacion_tiene_limite_de_frecuencia_por_usuario`.

### 15.3 B-26 · matriz endpoint × rol automatizada
**Tabla esperada, escrita a mano:** `backend/tests/permisos/matriz_esperada.py` (una fila por ruta: método, ruta,
política declarada y código final para cada uno de 10 perfiles: sin sesión, token inválido, los 5 roles con `aal2`,
admin sin `aal2`, alcalde sin `aal2` con factor verificado y una cuenta inactiva). Fuente de cada fila: `audit_read`
(`01_schema.sql:368-369`), `acc_ins` (`05_actividad_informes.sql:28`), `verificar_cadena_auditoria` (`01:257-259`) y
`profiles_read` (`05:35-36`).

| Ruta | Política | Sin sesión / token inválido | Sin rol (admin o alcalde sin `aal2`, inactivo) | Roles que obtienen el código de éxito |
|---|---|---|---|---|
| `GET /salud` | pública | 200 | 200 | todos |
| `GET /api/v1/identidad/yo` | sesión | 401 | 200 (el perfil o `null`) | los 5 |
| `POST /api/v1/identidad/acceso` | cualquier rol | 401 | 403 (`cuenta_inactiva` para la inactiva) | los 5 → 204 |
| `GET /api/v1/auditoria/eventos` | admin, alcalde, control interno | 401 | 403 | admin, alcalde, control interno; secretario y enlace 403 |
| `POST /api/v1/auditoria/verificar` | cualquier rol | 401 | 403 | los 5 |

**Dos pruebas:**
1. `backend/tests/permisos/test_matriz_endpoint_rol.py` (SIN base, corre en Actions): la tabla cubre EXACTAMENTE las
   rutas registradas con su política (`describir_permisos`, en desarrollo, prueba y producción): una ruta nueva o un
   cambio de política la hace fallar hasta revisar la tabla a propósito. Después, cada ruta × perfil contra el filtro
   del backend con perfiles en memoria: donde el filtro deja pasar y la ruta usa la base, sin base se espera 503 `red`
   (prueba de que pasó el filtro y de que no se inventa respuesta). También compara el `codigo` del error
   (`credenciales`, `sin_permiso`, `cuenta_inactiva`, `red`).
2. `backend/tests/integracion/test_matriz_endpoint_rol_bd.py` (con PostgreSQL de prueba): los mismos perfiles con las
   cuentas ficticias de la base (perfil leído por `core/perfiles_bd.py` y `current_rol()`), lista blanca de SQL
   encendida y códigos FINALES. Una prueba por ruta que junta todas las diferencias.

**Pruebas** (salidas reales del 5-dic-2026, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`): las dos juntas «14 passed»
(9 sin base y 5 con base). **Sensibilidad (revertida):** con `POST /acceso` cambiado a `acceso_sesion()` fallan 4
pruebas sin base y 1 con base (entre sus diferencias: «inactivo: esperaba 403/cuenta_inactiva, obtuvo 403/sin_permiso»).

### 15.4 B-27 · RLS a través del backend
**Qué se prueba:** las 172 verificaciones de `tests/rls.test.mjs` (la cifra que imprime el JS,
`docs/backend/AUDITORIA_DATIC.md:172`), una por una y en las mismas 7 secciones, pero actuando como el backend:
conexión como `ce_app` y cada operación dentro de `core/contexto_bd.contexto_de_usuario` (claims y `auth.uid()` locales,
`set local role authenticated`, identidad comprobada después de cada sentencia). Archivo:
`backend/tests/integracion/test_rls_por_el_backend.py`; cada sección cuenta sus verificaciones y falla si no son las del
JS (72, 12, 10, 32, 18, 21 y 7).

**Base:** `preparar_bd.crear_plantilla_rls` prepara UNA vez una base igual a la del JS (`rls.test.mjs:43-81` y la
preparación de la sección 6, `:353-354`): mismas cuentas, SIN factores de dos pasos (la verificación de `:180` lo exige),
más `directorio`, `pm_avances` y `pm_avisos`. Se usa solo como molde (`create database ... template`): las secciones 1,
2, 3, 6 y 7 comparten una copia (todo se deshace) y los flujos 4 y 5 reciben cada uno su copia. `ce_app` es un rol del
clúster: las bases de B-27 reutilizan la contraseña aleatoria de la base de sesión y al borrarse no tocan el rol.

**Diferencias con el JS, a propósito:** (1) PostgreSQL 17 real en lugar de PGlite. (2) «anon»: el backend nunca usa
ese rol (sin sesión responde 401, B-26); aquí se prueba `ce_app` SIN contexto de usuario, que debe recibir permiso
denegado o cero filas; el rol `anon` sigue cubierto por el JS. (3) Flujos 4 y 5: cada paso es su propia transacción
confirmada (como cada petición), en vez de un punto de guardado dentro de una transacción; un paso con error se
deshace solo. La comprobación «los hallazgos existentes quedan validados» se hace antes del flujo (el JS la hace tras
deshacerlo: el mismo estado). (4) Lista blanca de SQL apagada: estas sentencias son de la prueba, no de los módulos; la
barrera probada es la de la base.

**Pruebas** (salidas reales del 5-dic-2026, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`): «7 passed in 150.12s» (una
prueba por sección). **Sensibilidad (revertida con `git checkout`):** con `req_read` y `req_ins` aflojadas en una copia
local de `00_instalar_todo.sql` (secretario y enlace sin filtro de dependencia) fallan las secciones 1 («requerimientos:
secA: esperaba 1, obtuvo 2», y lo mismo en `v_requerimientos`) y 2 («el enlace no crea en otra dependencia»).
Primera corrida: la sección 5 falló porque el conteo escrito a mano decía 19 y el JS tiene 18 (una aserción ocupa dos
líneas, `rls.test.mjs:340-341`); corregido a 18, la suma coincide con los 172 del JS.


### 15.5 Validación independiente del PR #100 (6-dic-2026, agente validador; no es el implementador)

Base revisada: rama `feat/backend-b24-27` en 66853c8, que ya contiene `origin/main` b0b2d92 (sin conflictos).
Veredicto: **APROBADO CON OBSERVACIONES** (las dos correcciones de abajo ya están en la rama, commit 56f7f81).

**Seguridad (leído en esta tarea).**
- `GET /identidad/yo` (`modules/identidad/api/rutas.py:48`) usa la política `sesion` y lee `profiles` con
  `where p.id = auth.uid()` (`infraestructura/repositorio_bd.py:166-169`) dentro de la transacción del usuario: aunque
  `profiles_read` deja a la supervisión ver todos (`supabase/05_actividad_informes.sql:35-36`), solo vuelve el propio.
- `POST /identidad/acceso` (`rutas.py:71`) exige rol efectivo e inserta `user_id = auth.uid()` (`repositorio_bd.py:170`);
  no recibe cuerpo: no hay forma de enviar otro usuario. La política `acc_ins` (`05:28`) lo exige además en la base.
- `GET /auditoria/eventos` (`modules/auditoria/api/rutas.py:77`) solo admin, alcalde y control interno = `audit_read`
  (`supabase/01_schema.sql:368-369`); límite fijo de 300 por parámetro (`repositorio_bd.py:215-218`), sin paginación,
  igual que la 3.0. `POST /auditoria/verificar` exige rol efectivo (`01:257-259`) y tiene límite por usuario y por copia.
- Todas las rutas nuevas pasan por `Politica.__call__` (`core/permisos.py:115-150`), que usa el verificador de B-23;
  `sesion_de` (`permisos.py:156-164`) impide usar la base sin sesión. Errores de la base: 403/503 genéricos sin el texto
  de PostgreSQL (`core/bd.py`, `_manejar_permiso_de_la_base` y `_manejar_bd_no_disponible`).

**Pruebas repetidas (salidas reales, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`).** Los 8 archivos de B-24 a B-27:
«94 passed in 361.61s». GitHub Actions en 66853c8: calidad UTC y Bogotá, contenedor, backend-puerta, pruebas y frontend
en `success`; el registro de «calidad (UTC)» dice «1733 passed, 9 xfailed» y el de «pruebas» dice «OK: 172
verificaciones de permisos (RLS) rol por rol en PostgreSQL»: la cifra 172 coincide con `TOTAL_JS`
(`test_rls_por_el_backend.py:52-60`; 72+12+10+32+18+21+7) y cada sección compara su cuenta con la del JS (`:183-189`).

**Mutaciones (cada una se deshizo después; `git status` limpio).**
| Mutación | Resultado |
|---|---|
| `/auditoria/eventos` con `acceso_cualquier_rol()` | `test_matriz_endpoint_rol.py`: 4 failed |
| `/identidad/yo` con `acceso_publico()` | 4 failed |
| `/identidad/acceso` con `acceso_sesion()` | 4 failed |
| Quitar el rechazo de `is_anonymous` (`core/sesion.py`) | `test_sesion_anonimos.py`: 9 failed |
| Quitar `where p.id = auth.uid()` de `/yo` | `test_identidad_api.py`: 2 failed (incluida «supervisor nunca trae otro perfil») |
| `audit_read` con `using (true)` en el 00 | B-27 sección 1: failed («audit_log: admin 59, secretario 59, inactivo 59») |

**Hallazgos y correcciones.**
1. (Corregido) El detector `scripts/detectar-cambios-backend.mjs` solo miraba `backend/**`; las pruebas del backend
   leen `supabase/00_instalar_todo.sql`, el 01, el 37, `huella_esquema.json`, el contrato de la 3.0 y (B-27)
   `tests/rls.test.mjs`. El PR #94 (39/40) cambia el 00 y `rls.test.mjs` (sección 3 pasa a 11 verificaciones y la 4
   cambia de pasos) sin tocar `backend/`: se habría unido sin correr B-27 y `main` quedaría en rojo en el PR siguiente.
   Ahora cuenta también `supabase/`, `frontend/src/datos/contratos/` y `tests/rls.test.mjs` (46 verificaciones; las 7
   nuevas fallaban antes de la corrección).
2. (Corregido) `TOTAL_JS` estaba escrito a mano sin atarse al JS. `backend/tests/unit/test_b27_sigue_al_js.py` fija
   la huella SHA-256 del `rls.test.mjs` que B-27 repite; con el JS del PR #94 falla (comprobado).
3. (Observación, para el PR #94) Al unir #100 y después #94, este último deberá actualizar
   `test_rls_por_el_backend.py` (sección 3: cierre con PDF; sección 4: el plan lo crea Control Interno) y la huella.
4. (Observación) Una dependencia recibe 403 en `/auditoria/eventos`, mientras hoy la 3.0 recibe 0 filas: la adaptación
   de la 3.0 (conexión por grupos) debe tratar ese 403 como lista vacía o no mostrar la pantalla. Por verificar en ese
   momento.
5. (Observación) El turno del límite de `verificar` se gasta aunque la base falle (503): el usuario espera 30 s para
   reintentar. Aceptable con valores provisionales (P-28); revisar en B-44.

### 15.6 Puesta al día con main a9731a9: scripts 39 y 40 (7-dic-2026, implementador; validado y unido con B-24 a B-27, PR #100)

`git merge origin/main` (a9731a9: PR #94 con los scripts 39 y 40 y PR #101 con la guarda del 40) en
`feat/backend-b24-27`, sin conflictos. La base de las pruebas del backend es `supabase/00_instalar_todo.sql`
(`tests/integracion/preparar_bd.py:28`), que ya trae el 39 y el 40; las pruebas siguen a la base («la base manda»).

**Pruebas que repiten `tests/rls.test.mjs` (diff de 2a4d7a6 leído caso por caso).**
- Sección 3: el cierre exige el PDF (`39:203-205`: `p_path` empieza por la vigencia y `p_hash` de 64 hex). El cierre
  válido lleva ruta y huella (la huella va como parámetro `$2`) y se agrega «sin el PDF no se cierra» → 11
  verificaciones.
- Sección 4: plan y hallazgo los crea Control Interno (políticas del 39, H5); el paso 3 (la dependencia agrega un
  hallazgo) ahora falla por RLS, como en el JS. Mismo número de verificaciones (32).
- Sección 5: el aviso «ya fue cargado» trae el nombre de la dependencia y la fecha, sin correo (39, H8).
- `TOTAL_JS` suma 173; `test_b27_sigue_al_js.py` fija la huella nueva (ab365371…) y anota la vieja (8390815…).
- Las reglas del 40 (el Super administrador no reporta avances, un plan solo entra a ejecución con todo validado,
  nadie valida lo propio) NO están en `rls.test.mjs` sino en `tests/permisos-planes-39-40.test.mjs`, que B-27 no repite.

**Código del backend.** `src/` no reporta avances, no crea planes ni cierra requerimientos (los módulos son
`identidad` y `auditoria`). Lo único que la base nueva exigía: el 39 agrega la marca `req.interno`
(`39:208` y `:214`), con la que `req_cierre_guard` deja pasar el cierre (`39:506`); es el mismo tipo de marca que
`pm.interno`. `core/contexto_bd.py` ahora la lee en las 4 consultas de estado y se niega a confirmar (o descarta la
conexión) si queda encendida, igual que `pm.interno`; el candado de código prohíbe `req.interno` fuera de esa puerta
(main ya lo prohibía en el SQL que llega, `core/sql_permitido.py`). Pruebas nuevas: `test_contexto_bd.py` (conexión
contaminada con `req.interno` y «si el código enciende la marca de requerimientos no se confirma nada»),
`test_ronda2_restos_y_cadenas.py` (verificación por sentencia) y `test_candados_sql.py`.

**Pendiente (fuera de este PR: toca el 37, que pide «sí» expreso).** La verificación del script 37 rechaza ajustes
persistentes `pm.%` y `request.%` para todos los roles (`37:166-167`), pero no `req.%`: un `alter role all set
req.interno = '1'` no saldría en esa columna (el backend sí lo notaría: con la marca encendida desde el inicio,
`contexto_bd` rechaza toda transacción; falla cerrado). Proponer el ajuste junto con B-40.

**Hecho (7-dic-2026, rama `fix/script-37-listo-prueba`):** la columna `sin_ajustes_peligrosos_para_todos_los_roles` del 37 también
rechaza `req.%` (`supabase/37_rol_aplicacion.sql:197`); pruebas que fallan sin el ajuste en `tests/rol-aplicacion.test.mjs` y
`backend/tests/integracion/test_rol_aplicacion.py` (mutación: 3 failed). Falta la validación de otro agente.

**Salidas reales (7-dic-2026, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`, rama en fac139a).** ruff check «All checks
passed!»; ruff format «95 files already formatted»; mypy «Success: no issues found in 94 source files»; lint-imports
«Contracts: 4 kept, 0 broken.»; openapi «al día»; pytest «1748 passed, 9 xfailed in 667.35s». Mutación (quitar la
revisión de `req.interno` en `contexto_bd.py`): «3 failed» (las 3 pruebas de la marca); archivo restaurado. En la raíz:
`npm run formato:revisar` «All matched files use Prettier code style!» y `npm run lint` con eslint en salida 0.
## 16. Módulos `catalogos` y `directorio` (B-30 y B-31; 6-dic-2026, implementador; validado por otro agente y unido en el PR #103)

Rama `feat/backend-b30-31`, creada desde `feat/backend-b24-27` (PR #100, todavía en validación): depende de él.

### 16.1 B-30 · `catalogos`
**Rutas** (`backend/src/control_entes/modules/catalogos/api/rutas.py`), todas con prefijo `/api/v1/catalogos`:

| Ruta | Contrato 3.0 (`frontend/src/datos/contratos/index.ts`) | Acceso en el backend (fuente) | Qué hace |
|---|---|---|---|
| `GET /entes` | `entes()` (:130) | cualquier rol (`entes_read`, `supabase/01_schema.sql:340`) | mismas 7 columnas y orden que `supabase/index.ts:300-303` |
| `GET /dependencias` | `dependencias()` (:131) | cualquier rol (`deps_read`, `01:343`) | mismas 7 columnas y orden que `index.ts:317-321` |
| `GET /configuracion` | `configuracion()` (:132) | cualquier rol (`config_read`, `01:338`) | solo `diasRojo` y `correoDisciplinario`, con `dias_rojo \|\| 5` (`index.ts:378-386`) |
| `POST /entes` → 201 `{id}`; `PUT /entes/{ente_id}` → 204 | `guardarEnte` (:134) | admin (`entes_ins`, `entes_upd`, `01:341-342`) | `insert ... returning id` / `update ... where id = $1 returning id` |
| `POST /dependencias` → 201 `{id}`; `PUT /dependencias/{dependencia_id}` → 204 | `guardarDependencia` (:136) | admin (`deps_ins`, `deps_upd`, `01:344-345`) | ídem |
| `GET /dependencias/{dependencia_id}/plantilla` → 200 (`.docx`) o 204 | `plantillaOficio` (:138) | cualquier rol (`plantillas_leer`, `30_proyectar_respuesta.sql:25-26`) | lee `oficio/dep-<id>.docx` del depósito «plantillas» |
| `PUT /dependencias/{dependencia_id}/plantilla` (cuerpo: el `.docx`) → 204 | `subirPlantillaOficio` (:140-143) | admin (`plantillas_subir`/`_reemplazar`, `30:28-33`) | tipo `.docx`, hasta 5 MB y `pareceDocx` (las revisiones de `PantallaCatalogo.tsx:44-46`); reemplaza (`upsert: true`) |
| `GET /plantillas` | `dependenciasConPlantilla` (:145) | cualquier rol (`30:25-26`) | ids de `dep-<n>.docx` en la carpeta `oficio` (`index.ts:369-377`) |

**Diferencias a propósito con la 3.0 y con §11:** crear es `POST` (201 con el id) y actualizar es `PUT` con el id en la
ruta (§11 decía `PUT /entes[/{id}]`); actualizar un id inexistente responde 404 (la 3.0 no se entera); sin plantilla
responde 204 (el contrato la trata como `null`; no es un error); un error del almacén se responde (403/503) en lugar de
convertirse en `null` como hace `index.ts:353-355`; el cuerpo rechaza campos que no son del contrato (`id`,
`dependencia_id`...: 422) y limita cada texto a 500 caracteres. El backend da por instalado el script 30 (lo trae el
`00_instalar_todo.sql`) y no repite el plan B de la 3.0 sin esas columnas (`index.ts:309-315`).

**Piezas comunes nuevas:**
- `shared/errores.py` (`NoEncontrado`, `Conflicto`, `DatosRechazados`) y su manejador en `core/errores.py` (404, 409 y
  422; el mensaje es para el usuario y no se registra). `core/errores.py` agrega el título del 413.
- `core/errores_bd.py` (`errores_de_escritura`): en una escritura, restricción única → 409 con el mensaje propio de la
  restricción (o «Ya existe un registro con esos datos.», `index.ts:104`); `raise exception` de PL/pgSQL → 422 con el
  texto de la base tal cual (§9); `check`/`not null` → 422 con texto propio. Se usa POR FUERA de la transacción.
- `core/almacen.py`: puerto `AlmacenArchivos` (descargar, subir, listar; siempre en nombre de `UsuarioAlmacen`, sesión
  + rol efectivo), `AlmacenNoConectado` (lo que instala `main.crear_app`: **503 a todo** hasta B-34) y
  `AlmacenEnMemoria` (SIMULACIÓN para pruebas: copia las reglas del depósito «plantillas» del script 30: 5242880 bytes,
  solo `.docx`, leen todos los roles, escribe admin; un depósito desconocido se niega). No hay variable de entorno que
  encienda la memoria: nunca llega a producción por error.

**Límite que queda (dicho con claridad):** la simulación NO es Storage. El adaptador real (subir y bajar con el token del
usuario, §4.4) es **B-34**; hasta entonces las tres rutas de plantillas responden 503 fuera de las pruebas. Como el grupo 1
de la conexión (B-56) incluye `catalogos`, **las plantillas necesitan B-34 antes de ese grupo** (o que esas tres
operaciones sigan yendo a Supabase directo durante el grupo 1: por decidir, P-24). Para B-34 también falta: cómo llega el
token crudo del usuario al adaptador (hoy `Sesion` no lo guarda), las rutas exactas de la API de Storage y el texto de sus
errores: **por verificar**.

### 16.2 B-31 · `directorio`
**Rutas** (`backend/src/control_entes/modules/directorio/api/rutas.py`), prefijo `/api/v1/directorio`:

| Ruta | Contrato 3.0 | Acceso (fuente) | Qué hace |
|---|---|---|---|
| `GET /organismos` | `organismos()` (:151) | cualquier rol; filas por `hist_read` (`03_historico.sql:44-48`) | la primera fila (menor id) de cada `organismo` del histórico visible, en orden de id, con `tipo_organismo` o `''`: lo mismo que `index.ts:1109-1123` sin bajar todo el histórico |
| `GET /responsables` | `responsables()` (:152) | cualquier rol; filas por `dir_read` (`04_directorio_notificaciones.sql:36-38`) | columnas de `index.ts:1125-1131`; orden por `organismo` y, para que sea estable, `cargo` |
| `PUT /responsables` → 204 | `guardar(r)` (:154) | admin y alcalde (`dir_ins`, `dir_upd`, `04:39-40`) | `insert ... on conflict (organismo, cargo) do update`, el mismo upsert de `index.ts:1134-1144` |

La base valida y normaliza (`directorio_validar`, `07_correo_institucional.sql:18-46`: nombre oficial de la dependencia,
celular `57` + 10 dígitos, correo `@cali.gov.co`, nombre completo) ANTES de buscar el conflicto; su mensaje llega tal
cual (422). Celular o correo repetidos (`ux_directorio_telefono`, `06:62`; `ux_directorio_correo`, `07:49`) → 409 con
mensaje propio. `trg_dir_ids` (`32:135-137`) rellena `dependencia_id`; `trg_audit_dir` (`04:53-54`) deja la auditoría.
`updated_by` no cambia al actualizar (la 3.0 tampoco lo envía).

**Riesgo de la dependencia por nombre (`04:36`), sin cambios y probado:** `dir_read` compara el TEXTO `organismo` con
`current_dep_name()` (`03:35-39`) y `org_oficial()` (`06:24-29`) prefiere el nombre del histórico. Si el histórico escribe
la dependencia distinto (p. ej. sin tilde), el responsable se guarda con ese texto, su `dependencia_id` es correcto, pero
el secretario de esa dependencia NO lo ve. Así funciona hoy; cambiarlo es un script nuevo (política por
`dependencia_id`), decisión aparte. Prueba: `test_riesgo_conocido_la_dependencia_no_ve_su_fila_si_el_historico_la_escribe_distinto`.

**Por verificar / pendiente:** el celular sale completo a todo rol que ve la fila (igual que hoy). La decisión C0 de Erika
(secretario y enlace ven los últimos 4 dígitos, script 42) y el enmascarado B-38 deben aplicarse aquí cuando existan.

### 16.3 Pruebas (salidas reales del 6-dic-2026; PostgreSQL 17.12 local en 54329, `CE_EXIGIR_BD=1`, lista blanca de SQL encendida)
- Contrato: `tests/contrato/test_contratos_catalogos_directorio.py` lee las interfaces `Ente`, `Dependencia`,
  `Configuracion` (`contratos/index.ts`), `Organismo` y `Responsable` (`dominio/directorio.ts`) y las compara con los
  esquemas de `openapi.json` (mismos campos; obligatorios; entrada sin `id` y cerrada). `tests/contrato`: «21 passed».
- Unidad: `tests/unit/test_catalogos.py` (dominio, casos con repositorios en memoria, almacén simulado, `AlmacenNoConectado`
  → 503 y traducción de errores): «26 passed». Candados de código y errores (`test_candados_sql.py`,
  `test_candados_codigo.py`, `test_errores.py`): «430 passed, 9 xfailed».
- Matriz endpoint × rol (B-26) con las 13 rutas nuevas (18 en total × 10 perfiles; cuerpos válidos; los `PUT` de entes y
  dependencias usan un id inexistente: el admin pasa el filtro y la base responde 404, sin tocar datos compartidos):
  sin base `tests/permisos` «49 passed»; con base `test_matriz_endpoint_rol_bd.py` «18 passed in 45.49s».
- Integración y auditoría: `tests/integracion/test_catalogos_api.py` y `test_directorio_api.py` (lecturas iguales a la
  base para los 6 perfiles con rol; recorte por dependencia; escrituras con su fila de auditoría firmada con el usuario
  real y `verificar_cadena_auditoria()` en `ok`; 409 y 422 sin fila de auditoría; repositorio llamado sin pasar por la
  ruta como alcalde → la base niega): junto con la matriz con base, «73 passed in 114.92s».
- `ruff check` «All checks passed!», `ruff format --check` «121 files already formatted», `mypy` «Success: no issues found
  in 120 source files», `lint-imports` «Contracts: 4 kept, 0 broken», `openapi --revisar` «openapi.json está al día».

**Mutaciones (cada una se deshizo con `git checkout`; `git status` limpio después):**

| # | Mutación | Resultado |
|---|---|---|
| M1 | `POST /catalogos/entes` con `acceso_cualquier_rol()` | `tests/permisos`: 4 failed |
| M2 | `PUT /directorio/responsables` también para control interno | 4 failed |
| M3 | `PUT .../plantilla` con `acceso_cualquier_rol()` | 4 failed |
| M4 | Almacén simulado: escriben todos los roles | `test_catalogos.py`: 5 failed |
| M5 | Sin la revisión `parece_docx` | 1 failed |
| M6 | Organismos sin quitar repetidos | `test_directorio_api.py`: 1 failed |
| M7 | Guardar responsable sin `errores_de_escritura` | 5 failed |
| M8 | `dir_read` con `true` en una copia local del `00` | 2 failed |
| M9 | `entes_ins` con `with check (true)` en el `00` | `test_la_base_niega_aunque_el_filtro_del_backend_fallara`: failed |

**Falta:** la validación por otro agente y GitHub Actions de la rama (ver la bitácora).

**Tras unir `origin/main` a9731a9 (scripts 39 y 40, PR #94) en la rama (7-dic-2026), salidas reales:** las pruebas de
B-30/B-31 y la matriz con base siguen en verde, pero B-27 (heredado del PR #100) falla, tal como anticipó su validador
(§15.5, observación 3): `test_b27_sigue_al_js.py` (la huella de `tests/rls.test.mjs` cambió) y las secciones 3, 4 y 5 de
`test_rls_por_el_backend.py` («3 failed, 77 passed in 306.52s»: sección 3, el cierre ahora exige el PDF; sección 4, la
dependencia ya no crea el plan; sección 5, el informe importado). Se corrige en el PR #100 (adaptar B-27 a los scripts
39 y 40), no aquí, para no repetir trabajo; esta rama lo recibirá al unir #100.

**Tras unir `origin/main` 0eca619 (PR #100 ya unido, con §15.6) en la rama (7-dic-2026):** B-27 llega adaptado a los
scripts 39 y 40 desde main; esta rama no cambia esas pruebas. Resultado: GitHub Actions del PR #103.

### 16.4 Validación independiente del PR #103 (7-dic-2026, agente validador)

Validador que NO implementó B-30/B-31. Rama `feat/backend-b30-31`, commit validado e680b3f (unida con origin/main
0eca619). PostgreSQL 17.12 local en 127.0.0.1:54329, `CE_EXIGIR_BD=1`. No se tocó Supabase (ni prueba ni producción).
Por la temperatura del portátil no se repitió toda la batería (GitHub Actions ya la pasó en verde para e680b3f).

**Veredicto: APROBADO CON OBSERVACIONES.** No hay defectos de permisos ni de seguridad; se encontraron dos huecos de
cobertura de pruebas (D1 y D2), corregidos en esta rama solo con pruebas (sin cambiar código de `src/`).

**Comandos y salidas reales (en `backend/`):**
- `uv run ruff check .` «All checks passed!»; `uv run ruff format --check .` «121 files already formatted»;
  `uv run mypy` «Success: no issues found in 120 source files»; `uv run lint-imports` «Contracts: 4 kept, 0 broken»;
  `uv run python -m control_entes.herramientas.openapi --revisar` «openapi.json está al día».
- `pytest tests/unit/test_catalogos.py tests/contrato tests/permisos` «96 passed in 12.18s».
- `pytest tests/integracion/test_catalogos_api.py test_directorio_api.py test_matriz_endpoint_rol_bd.py` (antes de
  las pruebas nuevas) «73 passed in 86.98s».
- Tras las pruebas nuevas: `pytest tests/integracion/test_catalogos_api.py test_directorio_api.py` «63 passed in
  83.99s» (55 de antes + 8 nuevas); `ruff check tests` «All checks passed!»; `mypy` «Success».

**1. Permisos (rutas frente a RLS).** Leídos `catalogos/api/rutas.py:148-298` y `directorio/api/rutas.py:58-109`:
lecturas con `acceso_cualquier_rol()`; escrituras de entes, dependencias y plantilla con `acceso_roles(Rol.ADMIN)`
(:199, :211, :219, :234, :284); `PUT /directorio/responsables` con `acceso_roles(Rol.ADMIN, Rol.ALCALDE)` (:97).
Coincide con `01_schema.sql:338-345` (`*_read` con `current_rol() is not null`; `entes_ins/upd` y `deps_ins/upd` solo
`admin`), `04_directorio_notificaciones.sql:36-40` (`dir_ins`/`dir_upd` admin y alcalde), `03_historico.sql:44` y
`30_proyectar_respuesta.sql:25-36`. `grep` en `supabase/*.sql` (sin el 00): ningún script posterior redefine esas
políticas (solo aparecen en 01, 03, 04 y 30). El `upsert` del alcalde necesita además ver la fila existente
(`dir_read` lo incluye, `04:36-38`). La simulación del depósito copia el 30 (`core/almacen.py:228-235`).
**2. Paridad con la 3.0.** Columnas y orden iguales a `frontend/src/datos/supabase/index.ts:300-303` (entes),
`:319-321` (dependencias), `:380-385` (configuración, `|| 5`), `:1109-1123` (organismos: primera aparición por id;
el backend lo hace con `min(id)` por organismo sobre las filas visibles, `directorio/infraestructura/repositorio_bd.py:134-138`)
y `:1125-1131` (responsables; el backend agrega `cargo` como 2.º criterio de orden, diferencia declarada en §16.2).
Las respuestas traen `titularNombre`/`titularCargo`/`cargoRemitente` siempre (en `contratos/index.ts:110-111` y :122
son opcionales): es un superconjunto compatible.
**3. Seguridad.** Todo el SQL es constante con parámetros `$n` (`catalogos/.../repositorio_bd.py:29-53`,
`directorio/.../repositorio_bd.py:134-146`); sin SQL dinámico. Cuerpos con `extra="forbid"` y `max_length=500`
(`catalogos/api/rutas.py:49-51, 69, 104`; `directorio/api/rutas.py:31-32, 45`). Plantilla: el rol se resuelve como
dependencia antes del cuerpo; luego tipo (:286-288), tope por `content-length` y por lectura en trozos (:263-273) y
`parece_docx` + tamaño en el caso de uso (`aplicacion/casos.py:72-79`). `errores_de_escritura` envuelve POR FUERA de
`abrir()` en las 5 escrituras (`catalogos/.../repositorio_bd.py:109-110, 123-124, 138-139, 152-153`;
`directorio/.../repositorio_bd.py:179-180`): la transacción se deshace antes de traducir. Los textos de error son
propios o los `raise exception` de los scripts (`core/errores_bd.py:39-50`); el de «dependencia no existe» repite lo
que escribió el usuario (`07:30`), no datos de otros.
**4. Auditoría.** `test_catalogos_api.py:143-148` y `:169-171` comprueban que el evento lleva `usuario` = admin real y
`verificar_cadena_auditoria()` `ok`; el directorio igual (`test_directorio_api.py`, prueba de :92). En verde arriba.
**6. Contexto de BD.** `git diff --stat origin/main HEAD -- core/contexto_bd.py core/sql_permitido.py
core/transacciones.py core/bd.py`: vacío. Las marcas `pm.interno` y `req.interno` siguen vigiladas
(`core/contexto_bd.py:91-121, 315-317, 342-344, 366`).

**5. Mutaciones propias (cada una deshecha con `git checkout -- src`; `git status` sin cambios en `src/` después):**

| # | Mutación | Resultado |
|---|---|---|
| V1 | `LARGO_MAXIMO = 10**9` en catalogos y directorio | ANTES: solo `test_openapi.py` (1 failed; ninguna prueba de comportamiento). Tras D1: «6 failed, 2 passed» (las 2 que pasan las rechaza igual la base) |
| V2 | Responsables con `order by d.organismo desc` | ANTES: `test_directorio_api.py` «16 passed» (SOBREVIVÍA). Tras D2: «1 failed» |
| V3 | `raise exception` → `Conflicto` (409) en `errores_bd.py` | `test_directorio_api.py`: «5 failed, 37 passed» |
| V4 | Sin `_cuerpo_con_limite` (lee el cuerpo entero) | `test_la_plantilla_se_revisa_antes_de_guardarla[...413...]`: «1 failed» |

**Defectos y observaciones:**
- D1 (baja, CORREGIDO con pruebas): el tope de 500 caracteres solo lo vigilaba `openapi.json`; si se regenera, nada lo
  detecta. Nuevas: `test_catalogos_api.py:303` y `test_directorio_api.py:184` (422 y sin fila de auditoría).
- D2 (media para la calidad de las pruebas, CORREGIDO): `test_la_lista_sale_en_el_orden_de_la_base`
  (`test_directorio_api.py:166`) comparaba con la base cuando todas las filas eran de UNA dependencia: un orden
  invertido pasaba (V2). Ahora crea un responsable en A y otro en B y exige al menos 2 dependencias.
- O1 (baja, sin cambio): `GET/PUT /dependencias/{id}/plantilla` no comprueba que la dependencia exista (igual que la
  3.0, `index.ts:352-364`); el admin puede subir `dep-999999.docx`. Decidir en B-34.
- O2 (baja, sin cambio): `nombre` de ente o dependencia admite texto vacío (`Texto` sin `min_length`); la base tampoco lo
  impide (`01:25, :34`). Paridad con la 3.0; por verificar si la pantalla lo impide.
- O3 (informativa): el celular sale completo a todo rol que ve la fila (ya anotado en §16.2; C0/script 42 y B-38).
- O4 (informativa): plantillas responden 503 fuera de pruebas hasta B-34 (ya anotado en §16.1, P-24).

**7. Cruce con el frente 2.** `origin/feat/backend-b32-33` (113ee01) NACIÓ de esta rama (base común 8795ce5): contiene
B-30/B-31 salvo la unión e680b3f, así que el PR #103 debe unirse ANTES. Archivos que tocan ambas ramas (su trabajo
propio `git diff --name-only 8795ce5 origin/feat/backend-b32-33` ∩ `git diff --name-only origin/main...HEAD`):
`backend/openapi.json` (generado: regenerar tras unir), `backend/src/control_entes/main.py` (routers),
`backend/tests/contrato/test_openapi.py` y `backend/tests/permisos/matriz_esperada.py`. Además `docs/backend/DISENO_BACKEND.md`
(esta §16.4) y la bitácora/plan si el frente 2 los edita. Las pruebas que agrega esta validación no tocan esos archivos.

## 17. Módulos `actividad`, `cruces` e `historico` (B-33 y B-32; 7-dic-2026, implementador del frente 2; validado por otro agente y unido en el PR #109)

Rama `feat/backend-b32-33`, creada desde `feat/backend-b30-31` (PR #103, que depende del PR #100). Hereda las pruebas
de B-27 que fallan por los scripts 39 y 40 (ver el final de §16); no se tocan aquí: llegan corregidas con el PR #100. Unida después con `origin/main` (PR #100 y #103 ya unidos); las salidas tras la unión están al final de §17.4.

### 17.1 B-33 · `actividad`
Rutas en `backend/src/control_entes/modules/actividad/api/rutas.py`, prefijo `/api/v1/actividad`.
`SUPERVISION` = admin, alcalde y control interno (`rutas.py:47`):

| Ruta | Contrato 3.0 (`frontend/src/datos/contratos/index.ts`) | Acceso (fuente) | Qué hace |
|---|---|---|---|
| `GET /perfiles` | `perfiles()` | SUPERVISION (`rutas.py:118-124`; la base deja además ver la fila propia, `05_actividad_informes.sql:35-36`) | perfiles ordenados por correo |
| `GET /accesos` | `ultimosAccesos()` | SUPERVISION (`rutas.py:132-137`; `acc_read`, `05:29`) | último ingreso de cada usuario (`max(created_at)` por `user_id`) |
| `GET /notificaciones` | `notificaciones()` | cualquier rol; la base recorta (`notif_read`, `04_directorio_notificaciones.sql:43-45`) | últimas 300, `created_at desc, id desc` |
| `GET /informes` | `informes()` | cualquier rol; la base recorta (`inf_read`, `05:31`) | últimos 100 |
| `POST /notificaciones` → 204 | `registrarNotificacion` | SUPERVISION (`rutas.py:180-187`; `notif_ins`, `04:46`) | valores por defecto de `supabase/index.ts:475-487` (`canal \|\| 'whatsapp'`, `tpl ?? ''`) |
| `POST /informes` → 204 | `registrarInforme` | cualquier rol (`rutas.py:205-212`; `inf_ins`, `05:30`: `generado_por = auth.uid()`) | `corte` vacío → `null`; mal escrito → 422 |

### 17.2 B-33 · `cruces`
Rutas en `backend/src/control_entes/modules/cruces/api/rutas.py`, prefijo `/api/v1/cruces`:

| Ruta | Contrato 3.0 | Acceso (fuente) | Qué hace |
|---|---|---|---|
| `GET /temas` | `temasManuales()` | cualquier rol (`tema_read`, `08_cruces_temas.sql:58`) | objeto por llave |
| `GET /revisiones` | `revisiones()` | cualquier rol (`cruce_read`, `08:60`) | objeto por clave |
| `PUT /temas` (`{llave, tema}`) → 204 | `guardarTema` | SUPERVISION (`rutas.py:108-115`; `tema_write`, `08:59`) | tema vacío = borrar la decisión (`supabase/index.ts:1094-1105`); si no, `insert ... on conflict do update` |
| `PUT /revisiones` (`{clave, estado, nota}`) → 204 | `guardarRevision` | SUPERVISION (`rutas.py:121-128`; `cruce_write`, `08:61`) | estado vacío = borrar; quién y cuándo los firma la base (`firmar_decision`, `08:30-36`) |

### 17.3 B-32 · `historico` (riesgo ALTO)
Rutas en `backend/src/control_entes/modules/historico/api/rutas.py`, prefijo `/api/v1/historico`:

| Ruta | Contrato 3.0 | Acceso (fuente) | Qué hace |
|---|---|---|---|
| `GET /radicados` | `radicados()` | cualquier rol (`rutas.py:165-171`); la base recorta por dependencia (`hist_read`, `03_historico.sql:44-48`; `req_read`, `01_schema.sql:354-357`) | histórico más los cierres hechos en la app, con el mismo cálculo de la 3.0 (`frontend/src/dominio/historico.ts`, días hábiles y festivos portados a Python) |
| `POST /cargas` → 200 con el resultado | `cargarVigencias` | SOLO admin (`rutas.py:202-208`; la función, `16_carga_excel.sql:49-50`) | llama a `cargar_historico` en UNA transacción, con el usuario fijado |

**Por qué la carga es segura por el backend.** `cargar_historico` borra y reinserta las vigencias (`16:63`) y solo revisa
el rol si hay usuario (`16:49`). Por el backend siempre hay usuario: `TransaccionesDeUsuario` fija los datos del token y
el rol `authenticated` antes de llamar (`core/contexto_bd.py`). Así el control de `16:49` siempre se aplica.
Las barreras son tres:

1. La ruta solo admite admin (403 para los demás, sin tocar la base).
2. Si la ruta se saltara, la función rechaza a quien no es admin con su propio mensaje (`16:50`).
3. Todo va en una sola transacción: si una fila falla, el borrado de `16:63` también se deshace.

Además: un límite de frecuencia de una carga a la vez y una cada `INTERVALO_CARGA_S` = 30 s por copia del backend (valores
provisionales); topes de 50 000 filas y 20 vigencias; y un cuerpo cerrado (`extra=forbid`), con enteros de 32 bits y fechas
`AAAA-MM-DD` reales.

**Diferencias a propósito con la 3.0 y con §11:**

- `GET /accesos` mira todas las filas; la 3.0 solo mira las últimas 1000.
- Un error de lectura se responde como error, en lugar de devolver una lista vacía.
- La llave o clave de cruces va en el cuerpo, no en la ruta, porque los radicados pueden traer `/`, `?` o `#`.
- Los registros responden 204.
- `cerradaApp` va siempre (false si no aplica).
- El resultado de la carga trae `antes` y `despues` (los devuelve `16:117-120`) y no trae `demo`.
- Perfiles y accesos son solo para SUPERVISION, aunque la base deja ver la fila propia: la 3.0 solo los pide en el panel
  de actividad.

**Pruebas:**

- Paridad con la 3.0: `backend/tests/unit/paridad_historico.json` lo genera `tests/unit/generar_paridad_historico.mjs` con
  el TypeScript de la 3.0. Trae festivos 2020-2035, días hábiles y 11 radicados con 7 cierres, y las huellas de los 4
  archivos fuente (si cambian, la prueba lo exige regenerar).
- Contrato: `tests/contrato/test_contratos_actividad_cruces_historico.py`.
- Unidad: `tests/unit/test_historico.py` y `tests/unit/test_actividad_cruces.py`.
- Matriz endpoint × rol: 12 filas nuevas en `tests/permisos/matriz_esperada.py`.
- Integración con la base local (copia propia por prueba): `tests/integracion/test_actividad_cruces_api.py` y
  `tests/integracion/test_historico_api.py`. Esta última demuestra: carga buena con siembra y retiro de casos abiertos,
  `historico_cargas` y la cadena de auditoría firmadas por el admin; cuatro formas de carga fallida que dejan TODO igual
  (histórico, cargas, requerimientos, entes y auditoría); 403 por la API y rechazo de la base sin la ruta para alcalde,
  control interno, secretario y enlace; radicados con cierres de la app recortados por dependencia; y una carga de 4000
  registros dentro de 8 s.

**Por verificar:**

- El enmascarado del asunto y del celular en las respuestas (B-38 y C0).
- El `statement_timeout` real del rol `authenticated` en Supabase (la carga grande se midió solo en local).
- Los valores definitivos del límite de cargas.
- Hallazgo fuera de este alcance: `scripts/detectar-cambios-backend.mjs` no incluye `frontend/src/dominio/` en las rutas
  que disparan las pruebas del backend. Un cambio en `historico.ts` no correría la prueba de paridad en GitHub. Se
  reporta y no se cambia aquí.

### 17.4 Salidas reales y mutaciones (7-dic-2026, PostgreSQL 17.12 local, `CE_EXIGIR_BD=1`)

Salidas antes de unir `origin/main`:

| Batería | Salida |
|---|---|
| `tests/integracion/test_historico_api.py` | «16 passed in 397.68s» |
| `tests/integracion/test_actividad_cruces_api.py` | «16 passed in 73.41s» |
| `tests/integracion/test_matriz_endpoint_rol_bd.py` | «30 passed in 38.78s» |
| `tests/unit tests/permisos tests/contrato` | «1 failed, 1416 passed, 9 xfailed» |
| ruff | «All checks passed!» |
| mypy | «no issues found in 153 source files» |
| lint-imports | «4 kept, 0 broken» |
| openapi | «openapi.json está al día» |

La única falla es `test_b27_sigue_al_js`, que viene heredada: la huella de `tests/rls.test.mjs` cambió con los scripts 39
y 40, y la corrige el PR #100.

Mutaciones: cada una se aplicó sola, se corrió la prueba indicada y se deshizo con `git checkout`. Las 13 fueron
detectadas:

| Mutación | Prueba | Resultado |
|---|---|---|
| M1 perfiles, M2 accesos, M3 registrar notificación, M5 guardar tema y M6 guardar revisión abiertos a cualquier rol | matriz y unidad | 4 fallas cada una |
| M4 informes solo para supervisión | matriz y unidad | 4 fallas |
| M7 cargas para admin, alcalde y control interno | matriz y unidad | 6 fallas |
| M8 radicados solo para admin | matriz y unidad | 4 fallas |
| M9 y M10 «vacío = borrar» quitado | unidad | 1 falla cada una |
| M11 cierre aplicado a cualquier oportunidad | unidad | 1 falla |
| M12 sin límite de cargas | unidad | 1 falla |
| M13 sin `errores_de_escritura` en la carga | integración | 2 fallas |

**Tras unir `origin/main` a772665 (PR #100 y #103 ya unidos; commit de unión fa08805, 7-dic-2026):**

| Revisión | Resultado |
|---|---|
| `tests/unit tests/permisos tests/contrato` | «1418 passed, 9 xfailed» (la falla heredada de B-27 desapareció) |
| `tests/integracion` completo, con base | «600 passed in 868.85s» |
| ruff y ruff format | sin errores |
| mypy | sin errores, 153 archivos |
| lint-imports | 4 contratos cumplidos |
| openapi | al día |
| GitHub Actions de fa08805 | backend-puerta, calidad (UTC y America/Bogota), contenedor, pruebas y frontend (UTC y America/Bogota) en verde |

Borrador: PR #109.

### 17.5 Validación independiente del PR #109 (7-dic-2026, agente validador)

Validador que NO implementó B-32/B-33. Rama `feat/backend-b32-33`, commit validado f8067a9 (unida con origin/main
a772665). PostgreSQL 17.12 local en 127.0.0.1:54329, `CE_EXIGIR_BD=1`. No se tocó Supabase. Por la temperatura del
portátil no se repitió la batería completa (GitHub Actions ya la pasó en verde para fa08805).

**Veredicto: APROBADO CON OBSERVACIONES.** Permisos, atomicidad, paridad, SQL y auditoría correctos. Dos defectos pequeños
(D1, D2) y dos huecos de pruebas (D3, D4), corregidos en esta rama; tres observaciones para decidir aparte (O1 a O3).

**Comandos y salidas reales (en `backend/`, sobre f8067a9):**
- `pytest tests/unit/test_historico.py tests/unit/test_actividad_cruces.py tests/contrato tests/permisos` «171 passed in 26.05s».
- `pytest tests/integracion/test_historico_api.py` «16 passed in 462.44s (0:07:42)».
- `pytest tests/integracion/test_actividad_cruces_api.py tests/integracion/test_matriz_endpoint_rol_bd.py` «46 passed in 64.96s».
- `ruff check .` «All checks passed!»; `ruff format --check .` «154 files already formatted»; `mypy` «Success: no issues
  found in 153 source files»; `lint-imports` «Contracts: 4 kept, 0 broken.»; `openapi --revisar` «openapi.json está al día».
- `node backend/tests/unit/generar_paridad_historico.mjs` (con `CE_ESBUILD` del esbuild de `frontend/node_modules` de la
  copia principal): «Escrito backend\tests\unit\paridad_historico.json» y `git status` limpio: el JSON sale IGUAL del
  TypeScript actual. La prueba `test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad` compara la huella
  SHA-256 (LF) de `historico.ts`, `dias-habiles.ts`, `fechas.ts` y `directorio.ts` (`tests/unit/test_historico.py:44-55`):
  cualquier cambio en esos archivos la hace fallar.

**1. Permisos (rutas frente a la base).** `historico/api/rutas.py:165-171` (`GET /radicados`, cualquier rol) y `:202-208`
(`POST /cargas`, `acceso_roles(Rol.ADMIN)`); la función rechaza al que no es admin cuando hay usuario
(`supabase/16_carga_excel.sql:49-50`) y por el backend siempre lo hay (pruebas `test_sin_el_filtro_del_backend_la_base_niega...`
en verde, 4 roles). `hist_read` (`03_historico.sql:44-48`), `notif_read`/`notif_ins` (`04_directorio_notificaciones.sql:43-46`),
`acc_read`, `inf_ins`, `inf_read` y `profiles_read` (`05_actividad_informes.sql:28-36`), `tema_*` y `cruce_*`
(`08_cruces_temas.sql:58-61`) coinciden con las rutas (`actividad/api/rutas.py:118-212`, `cruces/api/rutas.py`).
`grep` en `supabase/*.sql` sin el 00: `cargar_historico` solo en el 16; esas políticas solo en 03, 04, 05, 08 y 16 (el 05
reemplaza `profiles_read` del 01, `05:34-36`); ningún `alter policy` posterior las toca. En el 00 están iguales
(`00_instalar_todo.sql:504, 581-584, 624-631, 855-858, 1460, 1553-1554`). `notif_ins` no obliga `enviado_por = auth.uid()`
(`04:46`), pero el backend no deja escribir esa columna (`actividad/infraestructura/repositorio_bd.py:51-54`; toma el
`default auth.uid()`, `04:27`).

**2. Atomicidad y límite.** La carga es UNA llamada dentro de `abrir()` (`historico/infraestructura/repositorio_bd.py:114-116`)
y `errores_de_escritura` y el `except asyncpg.DataError` quedan POR FUERA (`:113-118`): la transacción se deshace antes de
traducir. Las pruebas de falla (check de `respondio` y `oportunidad`, vigencia ajena, número fuera de rango y los 4 roles
sin permiso) comparan la foto de histórico, cargas, requerimientos, entes y auditoría antes y después: en verde. El límite
(`rutas.py:43-44, 217-227`) usa `core/limite_frecuencia.py`, que guarda el estado en la memoria del proceso
(`limite_frecuencia.py:10-12`): ver O1. El turno se toma DESPUÉS de leer y validar el cuerpo (ver O2).

**3. Paridad con la 3.0.** Columnas y orden de lectura iguales a `frontend/src/datos/supabase/index.ts:536-540` y
`:546-550`; `desde_base_de_datos`, `fecha_de_corte`, `aplicar_cierre` y `aplicar_cierres`
(`historico/dominio/modelos.py:116-190`) siguen línea a línea `frontend/src/dominio/historico.ts:78-150`; los festivos
(`historico/dominio/dias_habiles.py:17-79`) siguen `dias-habiles.ts:7-72` (incluida la Ley 2578 desde 2026). Actividad:
valores por defecto iguales a `index.ts:475-497`; lectura de notificaciones e informes igual a `:437-474`.
Diferencias declaradas en §17.3 (accesos sin el tope de 1000, errores de lectura como error, 204, `cerradaApp` siempre).

**4. Seguridad.** Todo el SQL es constante con `$n` (`actividad/.../repositorio_bd.py:37-57`, `cruces/.../repositorio_bd.py:22-35`,
`historico/.../repositorio_bd.py:42-52`); la carga viaja como un solo parámetro `jsonb`. Cuerpos con `extra="forbid"`,
topes de largo, enteros de 32 bits y fechas reales. Los mensajes de error son propios o los `raise exception` de la base;
`DataError` → mensaje genérico. `git diff --stat origin/main HEAD -- core/contexto_bd.py core/sql_permitido.py
core/transacciones.py core/bd.py core/limite_frecuencia.py core/errores_bd.py core/permisos.py`: vacío.

**5. Auditoría.** `test_el_admin_carga_una_vigencia...` comprueba `historico_cargas.usuario` y los eventos de
`historico_cargas` y `requerimientos` firmados por el admin real, y `verificar_cadena_auditoria()` `ok`; actividad y cruces
igual (`test_actividad_cruces_api.py:140, 152, 168, 267, 306, 318`). En verde arriba.

**6. Mutaciones propias (cada una sola, deshecha con `git checkout -- src`; `git status` sin cambios en `src/` después):**

| # | Mutación | Prueba | Resultado |
|---|---|---|---|
| V1 | `SIMULTANEAS_CARGA = 1000` | `tests/unit/test_historico.py` | «53 passed» (SOBREVIVÍA). Tras D3: «1 failed, 53 passed» |
| V2 | cierres solo a «sin respuesta» (sin «pendiente») | `tests/unit/test_historico.py` | «1 failed, 52 passed» |
| V3 | Ley 2578 desde 2027 (`anio > 2026`) | `tests/unit/test_historico.py` | «3 failed, 50 passed» |
| V4 | revisión de cruce sin `nota = excluded.nota` | `test_actividad_cruces_api.py -k revision` | «1 failed, 1 passed» |
| V5 | notificaciones en orden ascendente | `test_actividad_cruces_api.py -k notificaciones` | «1 failed» |
| V6 | cierres sin `r.estado = 'cerrado'` (los abiertos sembrados contarían como cierre) | `test_historico_api.py -k radicados` | «1 passed» (SOBREVIVÍA). Tras D4: «1 failed» (`opo` 0 y `cerradaApp` True en vez de 2 y False) |

**Defectos (corregidos en esta rama):**
- D1 (baja): `fila_de_informe` aceptaba `corte = "2026-W49-1"` (semana ISO, 10 caracteres; Python 3.12 lo convierte en
  2026-11-30) y lo guardaba; PostgreSQL lo rechaza («invalid input syntax for type date», comprobado en la base local).
  Ahora se exige `[0-9]{4}-[0-9]{2}-[0-9]{2}` antes de convertir (`actividad/dominio/modelos.py`, `fila_de_informe`); casos
  nuevos en `tests/unit/test_actividad_cruces.py:74` («1 failed» sin el cambio; «25 passed» con él).
- D2 (media para CI): `scripts/detectar-cambios-backend.mjs` no incluía `frontend/src/dominio/`, que leen la paridad del
  histórico y las pruebas de contrato (también `directorio.ts`, desde B-30/31): un PR que solo cambiara `historico.ts`
  no correría las pruebas del backend y `main` quedaría en rojo para el siguiente. Agregado a `RE_RUTAS_BACKEND`, con 3
  verificaciones nuevas en `tests/detectar-cambios-backend.test.mjs` (fallan con el detector anterior; con el nuevo «49
  verificaciones correctas»).
- D3 (baja, pruebas): la barrera «una carga a la vez» no tenía prueba (V1). Nueva
  `test_con_una_carga_en_curso_otra_cuenta_admin_recibe_429` (`tests/unit/test_historico.py`, al final): «54 passed».
- D4 (media, pruebas): ninguna prueba distinguía un caso ABIERTO sembrado de un cierre (V6). La prueba de radicados agrega
  C-4, abierto y sin cerrar, y exige `opo` 2, `resp` 0, `fresp` null y `cerradaApp` false: «1 passed» con el código actual.

**Observaciones (sin cambio aquí):**
- O1 (media, despliegue; **corregido en §24**, sin validar: candado de aviso de la transacción de la carga, 409 en otra copia): el límite es por proceso. Con dos réplicas (o `--workers` > 1) dos cargas de la MISMA vigencia
  pueden correr a la vez, y `historico_requerimientos` no tiene candado (no tiene disparador de auditoría; solo
  `trg_hist_ids`, `32:132-133`). Comprobado en la base local con dos sesiones: borrar+insertar en paralelo deja las DOS
  tandas (4 filas en vez de 2). Hoy el contenedor arranca un solo proceso (`backend/Dockerfile:41`) y la 3.0 tiene el
  mismo riesgo (llama la función desde cada navegador). Arreglo de raíz sugerido: `pg_advisory_xact_lock` dentro de
  `cargar_historico` (script nuevo) o en el backend (exige agregarlo a `core/sql_permitido.py`). Decidir antes de B-44.
- O2 (media, transversal; **corregido en §22, sin validar**): FastAPI 0.165.0 lee y convierte TODO el cuerpo JSON antes de resolver la autenticación
  (`fastapi/routing.py:471-484` antes de `solve_dependencies`, `:528`), y el backend no tiene tope global de cuerpo
  (`grep` sin resultados en `core/` y `main.py`). En esta ruta caben hasta 50 000 filas con textos de 20 000 caracteres:
  un cliente SIN sesión puede hacer que una copia lea cuerpos muy grandes. Por verificar: tope en el proxy de DATIC o un
  intermedio con `content-length` máximo para todas las rutas (como `_cuerpo_con_limite` de las plantillas).
- O3 (baja): `corte` de la carga solo tiene tope de 10 caracteres (`rutas.py:138`); uno mal escrito se rechaza en la base
  al final (`16:124`, `DataError` → 422 genérico, todo deshecho). Podría validarse antes con el mismo `_fecha_iso`.
- El registro de este agente en `docs/datic/REGISTRO_AGENTES.md` queda para el coordinador.

## 18. Adaptador de Storage y módulo `requerimientos` (B-34 y B-35; 7-dic-2026; validado por otro agente: `docs/backend/VALIDACION_B34_B35.md`, PR #119)

Rama `feat/backend-b34-35`, creada desde `origin/main` b86071c. No toca la 2.x, la 3.0 ni Supabase.

### 18.1 B-34 · Storage con el token del usuario
- `core/permisos.py`: `ContextoAcceso` lleva ahora el token YA verificado (`token`, sin `repr` ni comparación);
  `core/almacen.usuario_almacen(contexto)` arma el `UsuarioAlmacen` con él. Las plantillas (B-30) lo usan.
- `core/almacen_supabase.py` (nuevo): `AlmacenSupabase`, peticiones a `<CE_SUPABASE_URL>/storage/v1` con `apikey` =
  clave publicable y `Authorization: Bearer <token del usuario>`, como supabase-js. Rutas copiadas de
  `@supabase/storage-js` 2.118.0 (tabla con líneas en el docstring del módulo). Sin redirecciones, con topes de
  tiempo (10 s; 60 s para archivos) y de tamaño (límite del depósito + 1 MiB en descargas, 1 MiB en JSON). Errores:
  401/403 o RLS → 403; 404 → 404 (en descarga, `None`); 409 → 409; 413 → 413; 415/mime → 422; lo demás → 503 y una
  línea en el registro técnico SIN token ni ruta. Ruta y depósito se validan antes de armar la dirección.
- `core/config.py`: `CE_ALMACEN_MODO` = `apagado` (por defecto, 503) o `supabase` (exige URL y clave publicable; si
  faltan, el backend no arranca). Nunca hay clave de servicio: el backend no tiene más permisos que la persona.
- Cómo se prueba sin Storage local: (1) transporte falso que compara cada petición con storage-js; (2) un servidor HTTP
  local (subida, sin redirecciones, tope de tamaño, tiempo agotado, puerto cerrado); (3) un DOBLE para la integración,
  `tests/integracion/storage_en_base_local.py`, que aplica las políticas RLS REALES de `storage.objects` en la base de
  prueba como `authenticated` con los datos del token (bytes en memoria). Concede los permisos que Supabase da a
  `authenticated` dentro de cada transacción y los retira antes de confirmar, para no cambiar la base de las demás pruebas.
- **Por verificar en `control-entes-prueba` (B-43)**: estados y `statusCode` reales de Storage en cada error; que
  Storage guarde como `owner` el `sub` del token (CLAUDE.md, script 46, V-1, dice que en producción sí lo llena con
  sesión); qué devuelve `remove` sin política de borrado; tiempos con un PDF de 10 MB.

### 18.2 B-35 · `requerimientos`
Rutas en `modules/requerimientos/api/rutas.py`, prefijo `/api/v1/requerimientos`:

| Ruta | Contrato 3.0 (`contratos/index.ts:236-262`) | Acceso de la ruta | La base decide |
|---|---|---|---|
| `GET ?vigencia=` | `lista` | cualquier rol activo | `req_read` (01:354-357); orden `fecha_limite, id` como `supabase/index.ts:1015-1031` |
| `POST` → 201 `{id}` | `crear` | admin, enlace | `req_ins` (01:358-361): enlace solo en su dependencia (si no, 403 «Tu rol no tiene permiso para esta operación») |
| `POST /{id}/cierre` (datos y PDF en el cuerpo, §26.2) → `{hash}` | `cerrar` | admin, secretario, enlace | `cerrar_requerimiento` (39:181-219; con el 47, además el PDF) |
| `POST /{id}/escalamientos` `{canal}` → 204 | `escalar` | admin, alcalde, control interno, enlace | `escalar_requerimiento` (44:134-150) |
| `POST /soportes/enlace` `{path}` → `{url}` | `urlSoporte` (300 s) | cualquier rol activo | lectura de «soportes» del 46 (46:81-91); antes deja el registro de descargas (script 53) |

**Cierre en dos pasos** (como `supabase/index.ts:1038-1057`), sin red dentro de una transacción: (1) lectura corta como
el usuario (si no lo ve, 404; si está cerrado, 422; ORFEO repetido entre los que ve; `hoy_colombia()`), y se repiten
las revisiones de `validarCarga` ANTES de subir nada; (2) se sube el PDF sin reemplazar, con el token del usuario, en
la ruta de `rutaSoporte`; (3) `cerrar_requerimiento` con la ruta y la huella SHA-256 calculada en el backend; (4) si la
BASE rechaza el cierre (error de negocio) se intenta borrar el PDF, como la 3.0. Si el error es otro (la conexión se
cortó al confirmar) NO se borra: no se sabe si el cierre quedó.

**Paridad con la 3.0**: `tests/unit/generar_paridad_requerimientos.mjs` ejecuta el TypeScript (`rutaSoporte`,
`validarNuevo`, `validarCarga`, `formatoCorto`) y guarda los casos y las huellas de `requerimientos.ts` y `fechas.ts`
en `paridad_requerimientos.json`; `tests/unit/test_requerimientos.py` exige los mismos resultados. Contrato:
`tests/contrato/test_contratos_requerimientos.py` compara los esquemas con el TypeScript (campos, `estado`
'abierto' | 'cerrado' de 01:98, canales del check de 01:143).

**Diferencias con la 3.0 (a propósito)**:
- El PDF llega como cuerpo `application/pdf` (no `multipart`): no hay nombre de archivo, así que se exige el tipo
  (la 3.0 acepta también un nombre `.pdf`). Un cuerpo vacío es «Adjunta el soporte en PDF». Uno de más de 10 MB se corta
  al leerlo y responde 413 «El PDF supera los 10 MB», antes de las demás revisiones. Para B-44: decidir con la 3.0 si
  se manda así o como `multipart`.
- «Ese radicado ya existe»: la 3.0 lo revisa con la lista en pantalla; aquí lo dice la base (índice
  `requerimientos_radicado_app_unq`, 12:27-28 → 409 «Ese radicado ya existe en el sistema», el texto de
  `errorRequerimiento`, `supabase/index.ts:96-106`).
- Fecha de envío mal escrita (p. ej. 2026-02-30): 422 con texto propio (la 3.0 mostraría el de PostgreSQL en inglés).

**Con y sin el script 47** (PR #114, sin unir): la ruta de `rutaSoporte` cumple el formato del 47
(`^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$`, comprobado con todos los casos de paridad) y el PDF lo sube la cuenta que
cierra (dueño = su `sub`; en Storage real, por verificar en B-43). La integración corre el cierre por la API en una
base aparte con el 47 instalado (archivo del repositorio cuando se una, o `CE_SCRIPT_47`).

**HALLAZGO (para el coordinador; no se corrige aquí)**: ningún script crea una política de BORRADO para el depósito
«soportes» (las únicas de borrado en `storage.objects` son `archivo_borrar`, 20:169, y `plantillas_borrar`, 30:35).
Por eso el borrado compensatorio de la 3.0 (`supabase/index.ts:1052-1054`) hoy no borra nada: el PDF de un cierre
rechazado queda suelto en el depósito. El backend hace lo mismo que la 3.0 pero lo anota en el registro técnico
(`soporte_sin_borrar`, con depósito y ruta). Con el 46, ese PDF solo lo ven el admin y quien lo subió. Cómo hallarlos y qué
hacer: `INSTALACION_SERVIDOR.md` §8.1 (AD-39). Arreglo de raíz
sugerido (script nuevo, decisión aparte): política de borrado para el dueño de un PDF que ningún registro usa.

## 19. Módulo `planes`, parte 1 de 4: lectura (B-36; 7-dic-2026; validado por otro agente: `docs/backend/VALIDACION_B36_PARTE1.md`, PR #126)

Rama `feat/backend-b36-planes` (desde `feat/backend-b34-35` a04df80 y luego unida con `origin/main` a5e3ebe). Detalle,
decisiones y el plan exacto de las partes 2 a 4 en `docs/backend/B36_PLANES.md`.

- Rutas (`modules/planes/api/rutas.py`, prefijo `/api/v1/planes`, todas `cualquier_rol`): `GET /datos` (= `datos()`
  de la 3.0, `contratos/index.ts:308-309`), `GET ""` (planes visibles) y `GET /{plan_id}` (el plan con sus hallazgos,
  acciones, avances, traslados, prórrogas, informes y documentos; 404 «El plan no existe» si no existe o la RLS no lo
  deja ver).
- Siempre como el usuario (`TransaccionesDeUsuario.abrir(solo_lectura=True)`), una transacción por respuesta; las
  políticas `pm_*_read` (13, 18, 20, 28) y `archivo_doc_leer*` (20, 29) recortan las filas. Ninguna lectura privilegiada.
- Todas las columnas de cada tabla, como `select('*')` de la 3.0 (`supabase/index.ts:566-581`), porque las pantallas
  usan columnas fuera de sus interfaces (`planes-norma.ts:206`, `:247`, `:263`). Columnas, tipos y nulos = huella;
  modelos de respuesta `extra="forbid"` y `strict=True`.
- Valores como PostgREST: cada fila es igual a `to_jsonb(fila)` de PostgreSQL con zona UTC (prueba de integración).
  HALLAZGO de esa prueba: `datetime.isoformat()` escribe siempre 6 cifras de microsegundos y PostgreSQL quita los
  ceros de la derecha (`.16004`, no `.160040`); `marca_como_postgresql`
  escribe igual que PostgreSQL, y la usan todos los módulos (AD-33, §26.1).
- `v19`, `v20`, `v28`, `v31` siempre `true` (el esquema conocido ya tiene 19, 20, 28 y 31); `traslados` nunca `null`.
- Salidas reales (7-dic-2026, PostgreSQL 17.12 local en 54329, `CE_EXIGIR_BD=1`, lista blanca de SQL encendida en las
  pruebas de la API): sin base `1652 passed, 9 xfailed` (tras agregar las 3 rutas a `tests/contrato/test_openapi.py`;
  antes 1 fallo por eso); integración completa `670 passed in 1080.78s`; `ruff check`, `ruff format --check`, `mypy`
  (181 archivos), `lint-imports` (4 contratos) y `openapi --revisar` en verde. Mutaciones que hicieron fallar las
  pruebas: `numeric` como texto (paridad con `to_jsonb`), horas con `isoformat()` (2 unitarias), orden de acciones
  solo por `id` y una columna menos en el SQL de avances (unitarias).

### 19.1 Parte 2: escrituras (B-36; 7-dic-2026; validado por otro agente con una corrección: `docs/backend/VALIDACION_B36_PARTE2.md`)

Rama `feat/backend-b36-p2`; detalle en `docs/backend/B36_PLANES.md` §3. 12 rutas (`POST`/`PUT` de `plan`, `hall`,
`acc`, `tras`; `DELETE` de `hall`, `acc`, `tras`; `DELETE /{plan_id}` con `pm_eliminar_plan`), siempre como el usuario
en una transacción de escritura; deciden las políticas y disparadores de la base (28, 39, 40, 20); el rol de la ruta es
una barrera adicional. Cuerpos cerrados por tipo con las columnas que escribe la 3.0; actualización parcial con SQL
literal (`case when 'col' = any($1)`); 0 filas → 403 si la fila se ve, 404 si no. Salidas: sin base `1769 passed,
4 skipped, 9 xfailed`; integración (escrituras, matriz y lectura de planes) `113 passed`; ruff, formato, mypy,
lint-imports, `openapi --revisar` y `esquema_conocido --revisar` en verde; 8 mutaciones detectadas.

### 19.2 Parte 3: avances y documentos (B-36; 8-dic-2026; validada por otro agente: `docs/backend/VALIDACION_B36_PARTE3.md`)

Rama `feat/backend-b36-p3`; detalle en `docs/backend/B36_PLANES.md` §4. 8 rutas bajo `/api/v1/planes`: reportar
avance (secretario y enlace; Storage «soportes» + `pm_reportar_avance`, 47:161-221), revisar avance (admin y control
interno; `pm_revisar_avance`, 40:285-321), subir documento (Storage «archivo» + `archivo_documentos`), contenido,
papelera/restaurar, purgar (solo admin y solo en papelera), inventario (`/archivos/inventario`) y descarga. Siempre
como el usuario (base y Storage con su token, adaptador de B-34); archivo como cuerpo crudo y datos en la dirección
(como B-35); borrado compensatorio que en la práctica no puede borrar en «soportes» (sin política) ni en «archivo»
salvo el admin: se anota en el registro técnico. Paridad con la 3.0 por generador `.mjs`; 7 mutaciones detectadas.

### 19.3 Parte 4: importación, papelera, prórrogas, informes, formulación y SIA (B-36; 8-dic-2026; validada por otro agente: `docs/backend/VALIDACION_B36_PARTE4.md`)

Rama `feat/backend-b36-p4`; detalle en `docs/backend/B36_PLANES.md` §5. 12 rutas en `api/rutas_parte4.py`, incluidas
antes de `GET /{plan_id}`: `pm_importar` (39) con un cuerpo cerrado armado de `CargaPlan`/`PlanImp` de la 3.0 y topes
de tamaño; `pm_papelera`/`pm_restaurar` (20); prórrogas e informes por insert/update como el usuario (20 + guarda del 44);
`pm_resolver_prorroga` (44), `pm_enviar_formulacion` (36), `pm_revisar_formulacion` (40), `pm_marcar_sia` (28) y
`pm_buscar_informe` (39). Paridad de la importación con un generador `.mjs` que usa el lector de Excel REAL de la 3.0.
Salidas: integración de la parte 4 `12 passed`, matriz con base `77 passed`; ruff, formato, mypy, lint-imports,
`openapi --revisar` y `esquema_conocido --revisar` en verde; 4 mutaciones detectadas. El script 43 no existe aún.

## 20. Módulos `sistema` y `cuentas`: proxy a las Edge Functions con el token del usuario (B-37; 7-dic-2026; validado por otro agente: `docs/backend/VALIDACION_B37.md`)

Rama `feat/backend-b37`, desde `origin/main` a5e3ebe. No toca la 2.x, la 3.0, `supabase/` ni Supabase. Notas largas
(modo persona y modo cron de cada función, tabla de errores, diferencias con la 3.0 y pendientes de B-43):
`docs/backend/B37_SISTEMA_CUENTAS.md`.

- **Dos caminos.** Tablas (`config`, `eventos_sistema`, `historico_cargas`, `profiles`) por la base como el usuario,
  igual que los demás módulos. Funciones (`resumen-semanal`, `avisos-planes`, `respaldo`, `gestion-cuentas`) por
  `core/funciones_supabase.py`: `POST <CE_SUPABASE_URL>/functions/v1/<nombre>` con `apikey` = clave publicable y
  `Authorization: Bearer <token del usuario>`, el mismo cuerpo que la 3.0 (comprobado contra supabase-js 2.118.0).
  Nunca `service_role`, nunca `RESUMEN_CLAVE`, nunca `x-cron-clave`: el modo de pg_cron no se expone.
- **Encendido.** `CE_FUNCIONES_MODO` = `apagado` (por defecto: 503 con `Retry-After: 5`) o `supabase` (exige URL y
  clave publicable; si faltan, el backend no arranca). Igual que `CE_ALMACEN_MODO`.
- **Topes.** Tiempo por función (30/30/60/120 s), respuesta de 1 MiB, sin redirecciones; errores traducidos como en
  B-34 (tabla en las notas); el token no va al registro.
- **Copias guardadas.** `GET /sistema/respaldos` lista el depósito con el token del usuario y el tamaño
  (`core/almacen.ListadoConTamano`, `POST /object/list/respaldos`); el enlace es el firmado de 120 s más
  `&download=<nombre>`, con `Cache-Control: no-store`.
- **Barreras nuevas en `PATCH /cuentas/{id}`.** Una cuenta inactiva solo se activa con la acción `activar` de
  `gestion-cuentas` (L-53); el Super administrador no se quita el rol ni se desactiva.
- **Límites de frecuencia.** «Crear copia ahora» 1 cada 60 s y «Enviar prueba» 1 cada 30 s por usuario
  (`core/limite_frecuencia.py`).
- **Pruebas.** Paridad con la 3.0 y transporte (`tests/unit/test_funciones_supabase.py`), reglas y rutas sin base
  (`tests/unit/test_sistema_cuentas.py`), contrato (`tests/contrato/test_contratos_sistema_cuentas.py`), 15 filas en la
  matriz endpoint × rol e integración con PostgreSQL de prueba (`tests/integracion/test_sistema_cuentas_api.py`).

## 21. Enmascarado en el servidor: celular (C0) y política del asunto (B-38; 7-dic-2026; validado por otro agente: `docs/backend/VALIDACION_B38.md`)

Rama `feat/backend-b38`, desde `origin/main` f0c4519. Notas completas: `docs/backend/B38_ENMASCARADO.md`. Completa el
§7 sin cambiar la base.

- **Función pura** `shared/enmascarado.py` (sin web ni base; `shared` no importa `core`).
- **Celular (decidido por Erika, C0):** admin, alcalde y control interno reciben el número completo; secretario, enlace
  y cualquier rol desconocido, `********2233` (mismo formato que `public.ocultar_celular`,
  `supabase/41_auditoria_oculta_celular.sql:78-83`). Se aplica en `GET /directorio/responsables`,
  `GET /catalogos/dependencias` y `GET /actividad/notificaciones`. Con el script 42 cambiará la fuente del número, no la
  regla.
- **Asunto:** `ocultar_datos_personales` es copia fiel de `ocultarDatosPersonales` (3.0) y `maskPII` (2.x), con
  paridad generada desde las dos funciones reales (477 casos). Política por ruta y rol (`PoliticaAsunto`): la vigente
  es `POLITICA_PARIDAD_HOY` (nadie cambia lo que ve); `POLITICA_P09_RECOMENDADA` queda escrita, probada y APAGADA hasta
  que Erika decida P-09. Una ruta no declarada oculta el asunto (negar por defecto). P-27 (contenido de la auditoría)
  sigue pendiente; B-38 no lo toca.
- **Efecto en la 3.0 al conectarla (bloque E):** con el número oculto, `normalizarCelular` devuelve vacío y la 3.0 no
  muestra el número ni el botón de WhatsApp a secretario y enlace: hay que ajustar la 3.0 para mostrar el texto oculto.

## 22. Tope de tamaño de los cuerpos (O2; 8-dic-2026; implementador; **VALIDADO con correcciones** por otro agente, `docs/backend/VALIDACION_PR_138.md`)

Rama `fix/backend-tope-cuerpo`, desde `origin/main` c261bed. Cierra el hallazgo O2 de §17 (que el validador de B-36
parte 4 volvió a encontrar). No toca la 2.x, la 3.0, `supabase/` ni Supabase.

### 22.1 Problema

FastAPI 0.165.0 lee y convierte TODO el cuerpo JSON antes de resolver la sesión (`fastapi/routing.py`: la lectura con
`await request.body()` va antes de `solve_dependencies`, :528). Los topes de los esquemas (cantidad de filas, largo de
cada texto) se revisan después de tener todo el cuerpo en memoria. Sin tope de bytes, un cliente SIN sesión podía hacer
que una copia del backend leyera cuerpos enormes (p. ej. en `POST /api/v1/planes/importaciones` los esquemas admiten
más de 2 GB: 9 textos de 50 000 caracteres por acción × 5000 acciones).

Inventario (8-dic-2026, script sobre `backend/openapi.json`): **39 rutas reciben cuerpo**. 35 son JSON con modelo
Pydantic (FastAPI lee el cuerpo entero, sin tope de bytes); 4 son binarias y ya leían por partes con su propio tope
(`_cuerpo_con_limite` en `catalogos/api/rutas.py`, `planes/api/rutas_avances_documentos.py` y `_pdf_con_limite` en
`requerimientos/api/rutas.py`), pero DESPUÉS de comprobar la sesión. Dos esquemas tienen campos sin ningún tope:
`causa_detalle` de `HallazgoCambios` (objeto libre) y `detalle` de `ErrorAppEntrada` (este se revisa después: 8 KB).

### 22.2 Diseño

- **Middleware ASGI propio** `core/tope_cuerpo.py` (`MiddlewareTopeCuerpo`), sin dependencias nuevas, el más INTERNO
  de los del backend (dentro del CORS y del registro, `main.py`): el 413 lleva `X-Request-ID` y las cabeceras CORS.
  - `Content-Length` mayor que el tope → 413 inmediato, sin llamar a la ruta ni leer un byte del cuerpo.
  - Sin `Content-Length` (por partes) o con uno falso → cuenta los bytes que llegan y, en cuanto pasan del tope, corta
    con `CuerpoDemasiadoGrande` (un `HTTPException` 413: FastAPI lo deja pasar tal cual, `routing.py` «If a middleware
    raises an HTTPException, it should be raised again», y `core/errores.py` lo responde). Si se escapara del
    manejador, el middleware mismo responde el 413.
  - Formato: el de siempre (RFC 9457, `application/problem+json`, `codigo` `datos_invalidos`, `id_peticion`).
  - Como el cuerpo JSON se lee antes de la sesión, el 413 llega ANTES del 401: un cliente sin sesión ya no hace leer
    un cuerpo mayor que el tope.
- **Tope de cada ruta:** se declara en la ruta con `openapi_extra=tope_de_cuerpo(bytes, mensaje)` y queda publicado en
  `openapi.json` como `x-tope-cuerpo-bytes` (y `x-tope-cuerpo-mensaje`). Las demás usan el **tope por defecto**
  `CE_TOPE_CUERPO_BYTES` (`core/config.py`, 2 MiB = 2 097 152 bytes; admite de 65 536 a 67 108 864; en
  `.env.example`). La tabla (`TablaDeTopes`) se arma al final de `crear_app` con las mismas plantillas y el mismo orden
  del enrutador; una dirección que no coincide con ninguna ruta usa el de defecto. Sin tabla cargada, el middleware no
  atiende (negar por defecto).
- **Por qué 2 MiB por defecto:** el mayor cuerpo JSON «normal» que admiten los esquemas (texto solo ASCII) es el de
  `PUT /api/v1/planes/{plan_id}`: 603 308 bytes (cálculo de `tests/contrato/test_topes_cuerpo.py`). 2 MiB lo
  cubre aun si todo el texto lleva tildes (2 bytes por carácter en UTF-8).
- Se descartó el `max_body_size` que trae FastAPI 0.165.0 (`fastapi/_body_limit.py`): su respuesta cuando la ruta no
  lee el cuerpo es texto plano «Content Too Large» desde fuera del registro y del CORS (sin `X-Request-ID` ni formato
  RFC 9457), y el registro anotaría un `error_no_controlado`.

### 22.3 Tope de cada ruta

| Ruta | Tope | Por qué |
|---|---|---|
| Las demás rutas JSON | 2 MiB (defecto, `CE_TOPE_CUERPO_BYTES`) | §22.2 |
| `POST /api/v1/planes/importaciones` | 24 641 536 bytes (23,5 MB) = 5000 × 4 KiB + 500 × 8 KiB + 64 KiB | `TOPE_BYTES_IMPORTACION` (`planes/dominio/parte4.py`). El máximo de los esquemas (más de 2 GB) no sirve de tope. Medido en la carga de paridad de la 3.0 (`tests/unit/paridad_importar.json`, ficticia): acción de 336-473 bytes, hallazgo sin acciones 193-308, plan 542-923 (medición del validador del PR #138, JSON compacto y con espacios; el implementador había anotado 420-472, 226 y 537: la conclusión no cambia). Con 4 KiB por acción (unas 9 veces la medida), 8 KiB por hallazgo y 64 KiB del plan cabe un plan con los topes máximos (500 hallazgos, 5000 acciones). Mensaje: «El archivo es demasiado grande para importarlo de una vez: divídalo». Por verificar: el tamaño de un plan F14 real |
| `POST /api/v1/historico/cargas` | 51 200 000 bytes (48,8 MB) = 50 000 filas × 1 KiB | `TOPE_BYTES_CARGA` (`historico/api/rutas.py`). Medido: las 2568 filas ficticias de `datos/demo/historico.json`, con la forma de `FilaHistoricoEntrada`, miden 658 bytes por fila; los 3 Excel reales suman 3568 registros (unos 2,3 MB, más que el tope por defecto). Mensaje: «La carga es demasiado grande para enviarla de una vez: cárguela por vigencias» |
| `PUT /api/v1/catalogos/dependencias/{dependencia_id}/plantilla` | 5 MiB | el tope que ya tenía (`TAMANO_MAXIMO_PLANTILLA`), con su mismo mensaje de la 3.0 |
| `POST /api/v1/planes/acciones/{accion_id}/avances` | 10 MiB + 64 KiB de datos (§26.2) | ídem (`TAMANO_MAXIMO_SOPORTE`, «El PDF supera 10 MB») |
| `POST /api/v1/planes/documentos` | 50 MiB + 64 KiB de datos | ídem (`TAMANO_MAXIMO_DOCUMENTO`, «El archivo supera 50 MB») |
| `POST /api/v1/requerimientos/{requerimiento_id}/cierre` | 10 MiB + 64 KiB de datos | ídem (`TAMANO_MAXIMO_SOPORTE` de requerimientos, «El PDF supera los 10 MB») |

Las 4 rutas binarias conservan además su lectura por partes con tope (defensa en profundidad); ahora el 413 llega
también antes de la sesión. Cambio visible: un cuerpo mayor que el tope en una de esas rutas, enviado sin sesión o sin
permiso, recibe 413 en vez de 401/403.

### 22.4 Pruebas (salidas reales en el informe del implementador; por repetir por el validador)

- `tests/unit/test_tope_cuerpo.py` (15): `Content-Length` grande → 413 sin pedir un solo trozo del cuerpo y antes de
  la sesión; importación y plantilla con su tope y su mensaje; un cuerpo entre 2 MiB y el tope de la importación no se
  corta; cabeceras CORS en el 413; con sesión válida también; por partes sin `Content-Length` (40 trozos de 256 KiB:
  se piden 9 y se corta); `Content-Length` falso; justo en el tope pasa y un byte más no; vacío y GET intactos; el tope
  por defecto sale de la configuración y no cambia los propios; middleware aislado; `CE_TOPE_CUERPO_BYTES`.
- `tests/contrato/test_topes_cuerpo.py` (43): cada ruta con cuerpo del contrato está en la lista de topes revisados
  (una ruta nueva con cuerpo sin anotar hace FALLAR la prueba); el contrato publica el tope propio; el middleware aplica
  el tope esperado a cada una de las 39 rutas; los cuerpos JSON con el tope por defecto caben en él; el mayor es el de
  §22.2.
- `tests/integracion/test_planes_parte4_api.py::test_tope_de_bytes_de_la_importacion_o2`: una importación de más de
  2 MiB (320 acciones) entra entera a la base; una mayor que su tope → 413 con sesión y sin sesión, sin crear planes.

Salidas reales del implementador (8-dic-2026, con el candado; PostgreSQL portátil 54329, `CE_EXIGIR_BD=1`):
`tests/unit tests/contrato tests/permisos` → `2854 passed, 4 skipped, 9 xfailed in 436.60s`;
`test_planes_parte4_api.py` → `13 passed in 116.63s`; `ruff check` «All checks passed!»; `ruff format --check` «245
files already formatted»; `mypy` «Success: no issues found in 244 source files»; `lint-imports` «4 kept, 0 broken»;
`openapi --revisar` «openapi.json está al día»; `esquema_conocido --revisar` «está al día».

Mutaciones (cada una restaurada con `git checkout`; `git status` limpio al final), sobre `test_tope_cuerpo.py` +
`test_topes_cuerpo.py` (58 pruebas): M1 sin revisar `Content-Length` → `4 failed`; M2 sin cortar al contar el trozo
que pasa del tope → `1 failed` (débil: la revisión al pedir el trozo SIGUIENTE corta igual, un trozo después; el
efecto es casi el mismo); M3 importación sin tope propio → `5 failed`; M4 middleware sin registrar → `9 failed`; M5 la
tabla ignora los topes propios → `10 failed`.

Validación independiente (8-dic-2026, `docs/backend/VALIDACION_PR_138.md`, rama `validar/pr-138`): repitió todo con
las mismas salidas; uvicorn real en producción: 50 MB sin sesión → 413 en ~0,01 s (antes 0,21-0,44 s leyendo los
50 MB). Corrigió H-1: un `Content-Length` con dígitos no ASCII («²») daba 500 y `CE_TOPE_CUERPO_BYTES` con esos dígitos
salía con `ValueError` (se exige `isascii()`); agregó 7 pruebas (`tests/unit/test_tope_cuerpo_validacion.py`) que matan
sus mutaciones V2 y V3 (antes vivas) y refuerzan M2; corrigió las medidas de la paridad de §22.3.

### 22.5 Pendiente

- `causa_detalle` (objeto libre en `HallazgoCambios`) solo queda limitado por el tope de 2 MiB: por verificar qué
  forma le da la 3.0 y si conviene cerrarlo con un modelo.
- Un proxy delante (DATIC) puede tener su propio tope (p. ej. `client_max_body_size` de nginx, 1 MB por defecto en
  nginx): debe permitir al menos los topes de esta tabla en las rutas que los necesitan. Por verificar con DATIC.

## 23. Hallazgos medios de la auditoría del bloque C (8-dic-2026; implementador; **VALIDADO con correcciones**, `VALIDACION_PR_139.md`)

Rama `fix/backend-auditoria-c-medios` (desde main `63063e3`). Cierra AD-31, AD-37 y AD-41 de
`docs/backend/AUDITORIA_DATIC_BLOQUE_C.md` y H-2, H-3 y H-4 de `docs/backend/VALIDACION_PR_138.md`. No toca AD-32, AD-33,
AD-34, AD-35, AD-36, AD-38 ni AD-40 (quedan para después). Ningún cambio en `frontend/`, `src/`, `supabase/` ni Supabase.

### 23.1 AD-31 · `GET /salud/lista` («listo»)

- Ruta pública (`main.py:93-119`), sin sesión, en la matriz endpoint × rol (`tests/permisos/matriz_esperada.py`, 200
  para los 10 perfiles) y en `openapi.json` (esquema `SaludLista`, respuestas 200 y 503).
- Prueba de la base: `core/bd.py:137-156` (`la_base_responde`): toma una conexión del pool de `ce_app` y ejecuta
  `select 1` con un tiempo máximo TOTAL de 2 s (`asyncio.timeout`, incluye esperar conexión). Sin claims ni `set role`:
  no lee tablas ni datos. Al devolver la conexión corre el `reset` de siempre (verificación y `DISCARD ALL`).
- Corrección del validador (H-V1, `VALIDACION_PR_139.md`): las peticiones simultáneas comparten UNA prueba y su
  resultado vale 1 s (`core/bd.py:159-190`, `PruebaDeLaBaseCompartida`; `main.py:115-116`, `:205-206`). Sin esto, 1000
  peticiones sin sesión ocupaban las 10 conexiones del pool y daban 261 falsos 503 con la base sana.
- Respuestas (solo estados, sin versión ni mensajes de error, que podrían traer la dirección de la base):
  `200 {"estado":"lista","base":"ok"}`; `503 {"estado":"no_lista","base":"falla"}` con `Retry-After: 5` (base
  configurada que no responde o pool aún sin abrir); `200 {"estado":"lista","base":"no_configurada"}` sin `CE_BD_URL`
  (forma de arranque admitida, `main.py:11-13`; se dice explícito y el monitor de producción debe tratarlo como falla).
- La falla se registra con el evento `salud_lista_base_no_responde` y solo el TIPO de la excepción.
- El `HEALTHCHECK` del contenedor sigue en `/salud` (vivo) a propósito: ver `INSTALACION_SERVIDOR.md` §7.
- Pendiente de AD-31 (no hecho aquí): revisar también claves JWKS cargadas, almacén y funciones. Por decidir.

### 23.2 AD-37 · cabeceras de seguridad

- `core/cabeceras_seguridad.py`: intermedio ASGI puro, el MÁS externo (`main.py:228-229`), así cubre también el 500 que
  arma `core/registro.py`, el 413 de `core/tope_cuerpo.py` (antes del enrutador), los 404/405, los 503 y la respuesta
  previa de CORS. Agrega `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y `Cache-Control: no-store`
  si la respuesta no las trae; si la ruta fija la suya (la descarga de documentos fija `nosniff`,
  `planes/api/rutas_avances_documentos.py:144`; cuentas y sistema fijan `no-store`), se conserva y no se duplica.
- `server: uvicorn`: la pone uvicorn, no la aplicación; se apaga con `--no-server-header` en el `CMD`
  (`backend/Dockerfile:41`; opción comprobada en `uvicorn --help` de uvicorn 0.55.0: «--server-header /
  --no-server-header  Enable/Disable default Server header»).
- Sin HSTS (solo sirve sobre HTTPS y el HTTPS lo termina el proxy de DATIC: va en el proxy) ni CSP (el backend no sirve
  páginas; `/docs`, apagada en producción, carga Swagger de un CDN, `fastapi/openapi/docs.py:79`).

### 23.3 AD-41 · 404 y 405 en español

`core/errores.py`: `detalle_en_espanol` cambia el texto por defecto en inglés de `HTTPStatus` («Not Found», «Method Not
Allowed») por «La dirección solicitada no existe.» y «Esta dirección no admite el método usado.»; un detalle propio de
la ruta (p. ej. «El plan no existe.») no se toca. Mismo formato RFC 9457 que los demás errores (`codigo`
`no_encontrado` y `otro`, `id_peticion`); el 405 conserva `Allow`. Además, un estado sin título propio ya no cae en la
frase inglesa (título «Error en la petición» o «Error del servidor»; se agregó 400 «Petición no válida»).

### 23.4 H-2, H-3 y H-4 del PR #138

- H-2: `core/tope_cuerpo.py` `entero_de_content_length` (`isascii()` + `isdigit()`) la usan el intermedio y las tres
  lecturas binarias (`catalogos/api/rutas.py:272`, `planes/api/rutas_avances_documentos.py:123`,
  `requerimientos/api/rutas.py:190`). Antes, un `Content-Length: ²` llevaba a `int("²")` → `ValueError` (con h11 no
  se alcanza, VALIDACION_PR_138 H-2; sí con un servidor que no lo filtre).
- H-3: cuando el 413 sale por `Content-Length` antes del enrutador, el intermedio deja la PLANTILLA registrada de la
  ruta en `scope["state"]` y `core/registro.py` la anota (nunca la dirección escrita; si no coincide con ninguna ruta,
  sigue «(sin_ruta)»).
- H-4: el título del 413 pasa a «Contenido demasiado grande» (sirve para archivos y JSON). Los `detail` no cambian; la
  3.0 no lee el título (búsqueda de «demasiado grande» en `frontend/src`: 0 resultados, 8-dic-2026).

### 23.5 Cambios visibles para la 3.0

Ninguno en lo que la 3.0 lee hoy (todavía no llama al backend, bloque E): los `detail` de negocio, los `codigo` y los
cuerpos de éxito no cambian. Cambian: el texto del 404/405 del enrutador, el título del 413 y las cabeceras nuevas
(`Cache-Control: no-store` evita que el navegador guarde respuestas de la API).

### 23.6 Pruebas (salidas reales en el informe del implementador; por repetir por el validador)

Nuevas: `tests/contrato/test_salud_lista.py`, `tests/contrato/test_cabeceras_y_errores.py` (recorre TODAS las rutas
de `openapi.json`, sin sesión y como admin, más 404, 405, 413 leyendo y por `Content-Length`, 500, CORS y `/docs`),
`tests/unit/test_pr138_hallazgos_bajos.py`, `tests/integracion/test_salud_lista_bd.py` y una prueba del `CMD` en
`tests/unit/test_empaquetado.py`; ajustadas: `tests/contrato/test_openapi.py`, `tests/permisos/matriz_esperada.py` y
`tests/integracion/test_planes_avances_api.py:633` (el 404 del enrutador ahora en español).

Salidas del implementador (8-dic-2026, Windows, uv; por repetir por el validador):

- `pytest tests/unit tests/contrato tests/permisos`: `2900 passed, 4 skipped, 9 xfailed` (los 4 omitidos:
  `test_flujo_prueba_real.py:86`, «se ejecuta con bash (GitHub Actions, Linux)»).
- Integración con PostgreSQL portátil 54329 y `CE_EXIGIR_BD=1` (`test_salud_lista_bd`, `test_matriz_endpoint_rol_bd`,
  `test_planes_avances_api`, `test_catalogos_api`, `test_requerimientos_api`): `180 passed`.
- `ruff check` «All checks passed!»; `ruff format --check` «250 files already formatted»; `mypy` «no issues found in 250
  source files»; `lint-imports` «4 kept, 0 broken»; `openapi --revisar` «al día»; `esquema_conocido --revisar` «al día».
- 10 mutaciones, todas detectadas por las pruebas nuevas (restauradas con `git checkout`): M1 sin el intermedio (4
  fallas); M2 404/405 sin traducir (4); M3 `/salud/lista` sin consultar la base (1); M4 sin `isascii` (3); M5 413 sin
  anotar la plantilla (1); M6 título «Archivo» (1); M7 cabeceras por dentro del registro (1, el 500); M8 sin tiempo
  máximo (1); M9 `CMD` sin `--no-server-header` (1); M10 la ruta pierde su `Cache-Control` (1).
- uvicorn real (`CE_ENTORNO=produccion`, sin base, `--no-server-header`): `/salud` 200, `/salud/lista` 200
  `{"estado":"lista","base":"no_configurada"}`, `/no/existe` 404 «La dirección solicitada no existe.», `DELETE /salud`
  405 con `allow: GET`, `POST /api/v1/catalogos/entes` con 3 000 000 bytes 413 «Contenido demasiado grande»,
  `/api/v1/identidad/yo` sin sesión 401: TODAS con `x-content-type-options: nosniff`, `referrer-policy: no-referrer`,
  `cache-control: no-store` y SIN `server`. El registro del 413 anotó `"ruta": "/api/v1/catalogos/entes"` (antes
  «(sin_ruta)»). Sin la opción, el mismo arranque responde `server: uvicorn`. `/salud/lista` con base real en uvicorn:
  por verificar (cubierto solo por la prueba de integración con el pool de `ce_app`).

### 23.7 Validación (8-dic-2026, validador independiente; detalle en `VALIDACION_PR_139.md`)

APROBADO CON CORRECCIONES. Repetidas todas las comprobaciones (mismas cifras que el implementador: 2900 passed, 180
passed, 70 rutas y 86 operaciones) y medido con uvicorn real y PostgreSQL 54329. Correcciones: H-V1 (`/salud/lista`
ocupaba las 10 conexiones del pool con 50 peticiones sin sesión y daba 261 falsos 503 con 1000; ahora una sola prueba
compartida, máximo 1 conexión, 0 falsos 503), H-V2 (prueba para la mutación V10, que sobrevivía) y H-V3 (citas de línea
desfasadas). 11 mutaciones propias, todas detectadas al final. Opinión sin cambio: `no_configurada` debería ser 503 en
`produccion` (decisión del coordinador).

## 24. Contrato de errores, candado de la carga, tamaño del pool y «listo» en producción (8-dic-2026; implementador; **validado con correcciones de pruebas**, `VALIDACION_PR_140.md`)

Rama `fix/backend-auditoria-c-contrato` (desde main `a4fbc4b`). Cierra AD-32, AD-35 y AD-38 de
`docs/backend/AUDITORIA_DATIC_BLOQUE_C.md` y aplica la decisión del coordinador sobre `/salud/lista` (opinión del
validador en §23.7). No toca AD-33, AD-34, AD-36, AD-39 ni AD-40. Ningún cambio en `frontend/`, `src/`, `supabase/` ni
Supabase; ningún objeto nuevo en la base.

### 24.1 AD-32 · errores y autenticación en el contrato publicado

- `backend/src/control_entes/core/contrato_openapi.py` (nuevo) reemplaza `app.openapi` (`instalar_contrato`, llamado
  en `main.py:258`, después de incluir las rutas) y completa el contrato que genera FastAPI. **No cambia ninguna
  respuesta**: solo lo publicado.
- Esquemas `Problema` (los campos de `core/errores.cuerpo_problema`: `type`, `title`, `status`, `detail`, `instance`,
  `codigo` con los valores de `Codigo`, `id_peticion` y `errores` opcional) y `ErrorDeCampo` (`campo`, `tipo`).
- `components.responses`: `NoAutenticado` (401, cabecera `WWW-Authenticate`), `SinPermiso` (403), `NoEncontrado`
  (404), `Conflicto` (409), `DemasiadoGrande` (413), `DatosInvalidos` (422), `DemasiadasSolicitudes` (429,
  `Retry-After`), `FuncionFallo` (502) y `NoDisponible` (503, `Retry-After`), todas en `application/problem+json`.
- `securitySchemes.bearerAuth` (HTTP Bearer, JWT) en las 84 operaciones con sesión; no en `/salud` ni `/salud/lista`.
- Reglas: con sesión → 401, 403 y 503 (`core/permisos.py`, `Politica.__call__`; `core/bd.py`); con cuerpo o tope
  propio → 413 (`core/tope_cuerpo.py` vale para todas las rutas; un `GET` con cuerpo enorme también recibe 413 pero no
  se declara); el 422 de validación de FastAPI pasa de `HTTPValidationError` a `DatosInvalidos` (y los esquemas
  `HTTPValidationError` y `ValidationError` salen del contrato); 404/409/422/429/502 propios de cada ruta según la
  tabla `ERRORES_DE_LA_RUTA`.
- Cómo se dedujo la tabla: recorriendo, desde cada función de ruta, las funciones de su módulo que llama y buscando
  lo que se traduce a cada estado (`NoEncontrado`, `Conflicto`, `DatosRechazados`, `errores_de_escritura`, el límite
  de frecuencia, `ErrorApi(n, …)`, el almacén con o sin reemplazo y las Edge Functions según
  `core/funciones_supabase.traducir_respuesta`). Es una COTA SUPERIOR (p. ej. 409 en los `DELETE` de planes porque van
  dentro de `errores_de_planes`). La herramienta de recorrido fue un guion de apoyo fuera del repositorio; la tabla
  queda escrita y revisable en el módulo.
- Contrato resultante (`backend/openapi.json`, 86 operaciones): 401 en 84, 403 en 84, 503 en 85, 404 en 30, 409 en 47,
  413 en 39, 422 en 58, 429 en 4, 502 en 5; 0 menciones de `HTTPValidationError`.
- Prueba nueva `tests/contrato/test_contrato_errores.py`: bearer + 401/403/503 en toda ruta con sesión (falla si
  falta uno), públicas sin token, todo error en `problem+json` con `Problema`, 413 en toda operación con cuerpo, la
  tabla cubre EXACTAMENTE las rutas con sesión, el 422 y el 401 reales cumplen el esquema declarado, y TODO estado de
  error observado al recorrer las 86 operaciones (sin sesión y como admin, sin base) está declarado en su operación.
  Si falta una ruta en la tabla, la generación no se rompe (recibe los errores generales) y la prueba es la que falla.

### 24.2 AD-35 · candado de la carga del histórico entre copias (O1 de §17)

- Elección: **409 inmediato, sin esperar**. `core/contexto_bd.py` acepta `candado=CandadoDeAviso.X`; dentro de la
  MISMA transacción, ya como el usuario (después de `set local role authenticated` y de la verificación inicial), pide
  `pg_catalog.pg_try_advisory_xact_lock($1::int4, $2::int4)` con la llave fija `(7270, 1)` (`CARGA_HISTORICO`). Si
  devuelve false: `CandadoOcupado` y la transacción se deshace sin haber ejecutado nada del llamador. PostgreSQL lo
  suelta solo al confirmar o deshacer. Por qué no esperar: una espera ocuparía una conexión del pool (10 por defecto)
  mientras dura la otra carga (hasta el `statement_timeout`), y el resultado sería reemplazar otra vez lo mismo; el
  409 dice claro qué pasa y es coherente con el 429 «Hay otra carga en curso» dentro de la misma copia.
- La llave usa la forma de DOS enteros: no choca con el candado de la auditoría `pg_advisory_xact_lock(727001)`
  (`supabase/01_schema.sql:188`), que usa la de UN entero (en `pg_locks`, `objsubid` 1 frente a 2).
- `authenticated` puede ejecutarlo: comprobado en PostgreSQL 17.12 local (54329) con un rol sin privilegios tras
  `set local role`: `proacl` vacío en las 4 variantes de la función (= EXECUTE para PUBLIC por defecto), `tomado = t`,
  `pg_locks` con `classid 7270, objid 1, objsubid 2, ExclusiveLock`, y 0 candados tras el `rollback`. En Supabase:
  **por verificar** en B-43 (se espera igual: es una función de sistema; no hay evidencia de que la revoquen).
- `modules/historico/infraestructura/repositorio_bd.py`: la carga abre la transacción con el candado y traduce
  `CandadoOcupado` a `Conflicto` → 409 «Hay otra carga del Excel de control en curso; intente de nuevo en unos
  segundos.». Red de seguridad en `core/bd.py`: un `CandadoOcupado` sin traducir es 409 genérico, nunca 500.
- `core/transacciones.TransaccionesDeUsuario.abrir(candado=...)` lo pasa a la puerta única; la lista blanca de SQL no
  cambia (el texto del candado lo manda `contexto_bd.py`, como sus demás sentencias).
- La 3.0 llama a `cargar_historico` desde el navegador y no pasa por el backend. Lo cubre el script 58
  (`supabase/58_candado_cargar_historico.sql`, `docs/backend/SCRIPT_58.md`): la función toma el MISMO candado (7270, 1)
  con `pg_try_advisory_xact_lock` al empezar y, si otra sesión lo tiene, se detiene al instante con el mismo mensaje del
  409. Si la sesión ya lo tiene (el backend lo toma antes), PostgreSQL lo concede otra vez. Pendiente: ejecutarlo en
  `control-entes-prueba` y luego en producción.

### 24.3 AD-38 · tamaño del pool por variable

`CE_BD_POOL_MIN` (0 a 50, por defecto 1) y `CE_BD_POOL_MAX` (1 a 100, por defecto 10), los mismos valores que
estaban fijos (`core/bd.py:85-86`). `core/config.py:58-67`, `:195-199` y `:219-230`: entero ASCII en rango, mínimo no
mayor que el máximo; si no, no arranca y el mensaje nombra la variable (nunca su valor). `main.py:140` los pasa a
`crear_pool`. Documentadas en `backend/.env.example` e `INSTALACION_SERVIDOR.md` §3.1 (donde además faltaba
`CE_TOPE_CUERPO_BYTES`). El límite real del pooler de Supabase sigue por verificar (P-06).

### 24.4 `/salud/lista` en producción sin base (decisión del coordinador)

En `CE_ENTORNO=produccion` sin `CE_BD_URL` (y sin pool): `503 {"estado":"no_lista","base":"no_configurada"}`, sin
`Retry-After` (es configuración, no se arregla esperando) (`main.py:120-125`). En desarrollo y prueba sigue
`200 {"estado":"lista","base":"no_configurada"}`. Los balanceadores miran el código, no el cuerpo.

### 24.5 Pruebas (salidas reales del implementador, 8-dic-2026, Windows, uv; por repetir por el validador)

- `pytest tests/unit tests/contrato tests/permisos`: `2940 passed, 4 skipped, 9 xfailed` (antes de esta rama, §23.6:
  2900 passed).
- Integración con PostgreSQL portátil 54329 y `CE_EXIGIR_BD=1` (`test_matriz_endpoint_rol_bd.py`,
  `test_historico_api.py` y `test_salud_lista_bd.py`): `108 passed`. Las 3 pruebas nuevas `ad35` de
  `test_historico_api.py`: `authenticated` toma el candado (7270, 1, objsubid 2) y se suelta al confirmar; con la carga
  ABIERTA en la copia A, la copia B recibe 409 en menos de 5 s sin cambiar nada y al final hay una sola tanda; dos
  cargas de 1500 filas lanzadas a la vez desde dos copias dejan 1500 filas.
- `ruff check` «All checks passed!»; `ruff format --check` «254 files already formatted»; `mypy` «no issues found in
  253 source files»; `lint-imports` «4 kept, 0 broken»; `openapi --revisar` «al día»; `esquema_conocido --revisar`
  «al día».
- Mutaciones (todas restauradas con `git checkout`), todas detectadas: M1 sin `instalar_contrato` (2 fallas); M2 sin
  `security` (2); M3 el 422 queda el de FastAPI (3); M4 sin 413 (2); M5 sin 404 en `GET /planes/{plan_id}` (1); M6 la
  carga sin candado (1, unidad); M7 `/salud/lista` 200 en producción (1); M8 pool fijo 1/10 (1); M9 sin la regla
  mínimo ≤ máximo (2); M10 sin la red 409 de `core/bd.py` (1); M11 `contexto_bd` ignora el candado ocupado (2 fallas
  de integración; la de dos cargas a la vez: `assert 3000 == 1500`, las DOS tandas del O1 original). M2 a M5 sobrevivían
  en la primera versión de la prueba, que leía el archivo versionado; ahora la prueba lee el contrato que genera la
  aplicación y otra exige que el archivo sea idéntico.

### 24.6 Pendiente y cambios visibles

- Para la 3.0: ninguno en lo que lee hoy (no llama al backend). Nuevo: 409 «Hay otra carga del Excel de control en
  curso…» si dos copias cargan a la vez.
- Para DATIC/operación: con `CE_ENTORNO=produccion` y sin `CE_BD_URL`, el proxy verá 503 en `/salud/lista`.
- Por verificar: el candado con el rol `authenticated` de Supabase (B-43); el límite del pooler para fijar
  `CE_BD_POOL_MAX` (P-06, B-44). Validación independiente: hecha (`VALIDACION_PR_140.md`, APROBADO CON CORRECCIONES: 4 pruebas nuevas del validador, sin cambios en `src/`; hallazgos bajos V-1 a V-4).

## 25. Interruptor por módulo de la 3.0 y adaptador `datos/api/` (B-50; P-22; 8-dic-2026; implementador; **sin validar, sin unir ni publicar: requiere aprobación de Erika**)

Resuelve la observación V-08 (§«Observaciones del validador», `DISENO_BACKEND.md:368`) y la pregunta P-22
(`PREGUNTAS_ABIERTAS.md:30`): la 3.0 decide **en tiempo de ejecución**, sin publicar, qué grupos del bloque E van por el
backend. Con todo apagado (hoy) se comporta **exactamente igual** que antes.

### 25.1 Decisión sobre P-22 (dónde vive el interruptor y quién lo enciende)

Opciones revisadas en el repositorio:

| Opción | Cómo se cambia | Quién puede encender | Script de base | Veredicto |
|---|---|---|---|---|
| (a) archivo publicado junto a la 3.0 (como el `config.js` de la 2.x) | Hay que publicar en GitHub Pages (`scripts/publicar-pages.mjs` solo publica `origin/main`, `:24-30`) | Quien une un PR | No | **No sirve:** cambiarlo es publicar, justo lo que V-08 quiere evitar |
| (b) columna nueva en la tabla `config` | Desde la app | **Cualquier administrador** (hoy solo el administrador actualiza `config`, `INVENTARIO.md:23`; no hay rol «Super administrador» aparte del `admin` en la base) | **Sí** (columna + regla para reservar el encendido) | Descartada: necesita script, es un cambio que solo el backend entiende (CONVIVENCIA §5) y no separa a Erika de otro administrador |
| (c) **la configuración del servidor del backend** (`CE_GRUPOS_API`), leída por la 3.0 con `GET /api/v1/interruptor` | En el servidor del backend (variable + reinicio) | Solo quien administra el servidor (DATIC / Erika), **nunca un usuario de la app** | **No** | **Elegida** |

Razones de (c): (1) no requiere script de base ni toca producción; (2) encender queda fuera del alcance de cualquier
cuenta de la app; (3) **falla hacia lo seguro**: si el backend no responde, la ruta del interruptor tampoco, y la 3.0
deja todo apagado y sigue directo a Supabase; (4) apagar es rápido y siempre posible: quitar el grupo y reiniciar, o
detener el backend (cada pestaña lo nota en ≤ 1 minuto, `VIGENCIA_MS`); (5) el encendido queda registrado en el registro
técnico del backend al arrancar (`backend/src/control_entes/main.py:287-291`) y en el despliegue (quién y cuándo).
Límite honesto: no queda en `audit_log` (eso exigiría escribir en la base); la regla de proceso sigue siendo que ningún
grupo se enciende sin el informe diario (§4.9 de CONVIVENCIA) y el «sí» de Erika.

**Dos llaves:** (1) la **dirección** del backend se fija al construir (`VITE_BACKEND_URL`, desde `configuracion.json`
→ `backendUrl`; hoy **no existe** esa clave, así que queda vacía y la 3.0 ni siquiera pregunta al backend); (2) los
**grupos** se encienden en tiempo de ejecución desde el servidor. Consecuencia: el día que DATIC defina el alojamiento
(B-42) hace falta **una publicación más** para poner la dirección (con todo apagado, igual que hoy). No se agregó la
clave a `configuracion.json` porque `scripts/build.mjs:40` lee ese archivo para la 2.x y el encargo era no cambiar lo
que se publica hoy (por verificar si la 2.x incrusta claves desconocidas antes de agregarla).

### 25.2 Backend

- `CE_GRUPOS_API` (`backend/src/control_entes/core/config.py:68-77`, `:212-213`, `:247-268`): `grupo:modo` separados por
  comas. Grupos: `lectura`, `requerimientos`, `planes`, `sistema_cuentas` (los cuatro de CONVIVENCIA §4.3). Modos:
  `completo` (opción A de P-24: lecturas y escrituras) o `solo_lectura` (opción B: las escrituras siguen directo a
  Supabase). El modo es **obligatorio**; grupo o modo desconocido, `identidad`, `auth` o grupo repetido → **no arranca**,
  con un mensaje que nombra la variable y nunca el valor. Vacía = todo apagado.
- `GET /api/v1/interruptor` (`backend/src/control_entes/main.py:133-156`): pública (`acceso_publico()`), sin base, sin
  datos personales; responde `{"grupos": {...}}` con `Cache-Control: no-store` (intermedio de cabeceras, AD-37). Rutas:
  71 rutas y 87 operaciones (antes 70/86); las operaciones con sesión siguen siendo 84
  (`tests/contrato/test_contrato_errores.py`).
- Pruebas: `backend/tests/contrato/test_interruptor.py` (por defecto apagado, sin sesión y sin caché; CORS; valores
  inválidos no arrancan y no repiten el valor; solo GET), matriz endpoint × rol (`tests/permisos/matriz_esperada.py`),
  rutas esperadas (`tests/contrato/test_openapi.py`), `openapi.json` regenerado y `.env.example` / `INSTALACION_SERVIDOR.md`.

### 25.3 Frontend (`frontend/src/datos/api/`)

- `http.ts`: lo mínimo del navegador (fetch, temporizador, consola) declarado a mano, porque `pruebas/` compila sin los
  tipos DOM (`frontend/tsconfig.node.json`), como ya hacen `src/dominio/huella-archivo.ts` y `src/datos/demo/index.ts`.
- `cliente.ts`: cliente HTTP con el **token de la sesión de supabase-js** (`tokenDeAcceso`,
  `frontend/src/datos/supabase/index.ts:59-62`; CONVIVENCIA §4.2.3), `cache: 'no-store'`, `credentials: 'omit'`, tiempo
  máximo 15 s (lecturas) y 120 s (escrituras) hasta las cabeceras; el cuerpo, 15 s sin recibir nada. `clasificar` (`cliente.ts:77`) separa:
  - **error de negocio** (403, 404 de un registro, 409, 422 sin lista `errores`, 429) → `ErrorDatos` con el texto del
    backend: se muestra igual que hoy, **sin** volver a Supabase ni apagar el módulo;
  - **fallo del backend** (`FalloBackend`): sin respuesta, tiempo agotado, 5xx, 401, ruta inexistente (404 con el texto
    de AD-41 o 405), 413, 422 de validación del contrato. Es **seguro repetir** en Supabase si es lectura o si el
    backend contestó ANTES de ejecutar nada (401, ruta inexistente, 413, 422 de validación, 503).
- `index.ts`: `datosApi`, una ruta de `backend/openapi.json` por método de los 10 contratos conectables; donde la
  implementación de Supabase devuelve vacío ante un error (notificaciones, temas, cargas…) se hace lo mismo con los
  errores de negocio. `subirDocumento` conserva las revisiones del navegador (`revisarDocumento`, `contenidoNoCoincide`).
  `ESCRITURAS` (`index.ts:34`) lista los métodos que escriben (para el modo `solo_lectura`).
- `interruptor.ts`: `GRUPOS` (`:28`), lectura de `GET /api/v1/interruptor` sin sesión ni caché, vigente 60 s, espera 3 s;
  cualquier respuesta rara, grupo o modo desconocido → apagado. `apagarPorFallo` deja el módulo directo a Supabase en
  esa pestaña durante 5 minutos (`ENFRIAMIENTO_MS`). `auth` (al final, P-02) e `identidad` (sin grupo, P-24) **nunca**
  se conectan en B-50.
- `combinar.ts`: `conInterruptor` envuelve cada método de los 10 módulos: apagado → **la misma función de Supabase de
  hoy**; encendido → backend; si falla → apaga el módulo, registra el hecho y (a) repite en Supabase si es seguro, o
  (b) en una escritura sin respuesta **no la repite sola** (podría quedar doble: un cierre, un registro) y muestra
  «No se pudo confirmar…» (`MENSAJE_SIN_CONFIRMAR`); el siguiente intento ya va a Supabase. El registro va a la consola y
  a «Salud del sistema» (`registrar_error_app` del script 17, por Supabase directo), una vez por módulo cada 5 minutos,
  sin datos personales (módulo, operación, motivo, estado).
- `frontend/src/datos/index.ts`: sin `backendUrl` devuelve el mismo objeto de antes (`{...datosSupabase(sb), remitente}`)
  y **no hace ninguna llamada nueva**; `armarDatos` existe para probarlo con un cliente simulado.
- `frontend/src/config/entorno.ts:32-37`: `VITE_BACKEND_URL` solo `https://` (o `http://localhost`/`127.0.0.1`), sin
  usuario, parámetros ni fragmento; un valor mal escrito deja el backend desactivado (no detiene la app). La demo nunca
  usa el backend. `main.tsx` pasa la variable; ESLint tiene la capa nueva `datos-api` (solo contratos y dominio).
- `.github/workflows/publicar.yml:77-84`: arma `VITE_BACKEND_URL` desde `configuracion.json` (`backendUrl || ''`, hoy
  vacía); si no empieza por `https://` no publica; la app de prueba (`/prueba/`) la quita (`unset`, `:97`).
- Pruebas: `frontend/pruebas/datos-api-interruptor.test.ts` (18): (a) sin dirección, o con todo apagado, o con el
  interruptor caído o con respuestas raras → el registro de llamadas a Supabase es **idéntico** al de `datosSupabase`
  solo, y sin dirección no hay ninguna petición de red; (b) encendido → backend con `Bearer` y `no-store`, otro grupo sigue
  en Supabase, `solo_lectura` manda las escrituras a Supabase, un 403 se muestra sin volver a Supabase; cada método de los
  10 módulos tiene implementación y su ruta existe en `backend/openapi.json`; (c) lectura sin respuesta → Supabase, aviso
  único y módulo apagado; 500 en lectura y 503 en escritura → Supabase; escritura sin respuesta → no se repite; 422 de
  validación → Supabase; sin sesión no se pregunta al backend; vigencia y enfriamiento del interruptor.

### 25.4 Riesgos y «por verificar»

- **Paridad de respuestas** backend ↔ Supabase (forma exacta de cada respuesta, p. ej. `planes.datos().traslados` es
  `null` en Supabase cuando la tabla no se ve y el esquema del backend lo declara lista): **por verificar en B-51**; el
  adaptador no transforma, confía en la paridad del backend.
- **CORS y tiempos reales** con el alojamiento de DATIC: por verificar (B-42); el origen de la 3.0 debe estar en
  `CE_ORIGENES_PERMITIDOS`.
- **Apagado por el monitor sin reiniciar** (B-53): hoy apagar = cambiar `CE_GRUPOS_API` y reiniciar, o detener el
  backend. Que el monitor apague solo un grupo sin reiniciar: por diseñar en B-53.
- **Escritura con resultado incierto:** si el backend hizo la escritura pero la respuesta se perdió, el usuario ve «no se
  pudo confirmar» y debe revisar antes de repetir; las restricciones únicas de la base (radicado, ORFEO) evitan la mayoría
  de los duplicados, no todos (p. ej. registrar una notificación).
- Tiempo real en que una pestaña abierta nota el apagado: ≤ 60 s por diseño; **medir en B-55**.

## 25. Menos idas y vueltas a la base por petición (RS-1, RS-2 en parte y RS-12; 8-dic-2026; implementador; **hecho, sin validar**)

Rama `fix/backend-rs1-menos-viajes` (desde main `156b004`). Responde a RS-1, RS-2 y RS-12 de la revisión senior
(`docs/backend/REVISION_SENIOR_8DIC.md`, PR #145). Meta de Erika (8-dic-2026): 240 usuarios simultáneos con respuesta
menor de 2 s. Solo cambian `core/contexto_bd.py`, `core/bd.py` y `core/perfiles_bd.py`; ninguna ruta, ningún módulo,
nada en `supabase/`, `frontend/` ni `src/`, ningún objeto nuevo en la base, ninguna dependencia nueva. No se tocaron
`core/config.py`, `core/sesion.py` ni `core/supabase_auth.py` (los usa en paralelo la rama de B-44).

### 25.1 Cómo se cuenta un viaje (medido, no supuesto)

`backend/tests/integracion/proxy_viajes.py` es un proxy TCP de prueba entre el pool y el PostgreSQL local: cuenta un
viaje cada vez que el backend vuelve a enviar algo después de recibir una respuesta (cada espera de red). Se mide así
porque asyncpg con `statement_cache_size=0` (requisito del pooler en modo transacción, `core/bd.py`) hace **dos** viajes
por cada consulta con resultados o con parámetros: preparar y luego ejecutar (asyncpg 0.32.0: `connection.py`
`_get_statement` → `protocol.prepare`, que envía Parse+Describe+Flush y espera; luego `bind_execute`, que envía
Bind+Execute+Sync y espera: `protocol/coreproto.pyx` `_prepare_and_describe` y `_send_bind_message`). Un `execute` sin
parámetros va por el protocolo simple: **un** viaje (`connection.py` `execute` → `protocol.query`). Por eso la cuenta
de la revisión (22 «viajes», contando sentencias) se quedaba corta: medidos, eran 36.

### 25.2 Antes y después (salida real; `pytest -s tests/integracion/test_viajes_por_peticion.py`)

| Petición | Antes (main 156b004) | Después: en el camino (lo que espera el usuario) | Después: en total (con lo de segundo plano) |
|---|---|---|---|
| `GET /api/v1/identidad/yo` (solo sesión, 1 lectura) | 18 | **8** | 12 |
| `POST /api/v1/identidad/acceso` (perfil + 1 escritura) | 35 | **12** | 19 |
| `GET /api/v1/catalogos/entes` (perfil + 1 lectura) | 36 | **12** | 20 |

Corrida final (8-dic-2026, rama con main 1d27017 unida): `yo: 8 / 12`, `acceso: 12 / 19`, `entes: 12 / 20`; `4 passed in 19.27s`.

Efecto lateral visto en la batería: al ser más rápida cada carga (~10 ms), `test_ad35_validador_una_carga_que_falla_a_la_mitad_suelta_el_candado` dio un 429 del límite de frecuencia: en Windows `time.monotonic` avanza de 15,6 en 15,6 ms (`GetTickCount64`, `resolution=0.015625`) y dos cargas en el mismo «tic» miden 0 s < 0,001 s (intervalo de la prueba). Se corrigió SOLO en la prueba (`tests/integracion/test_historico_api.py`, fixture `entorno`: el limitador usa `time.perf_counter`); en producción el intervalo es 30 s (`modules/historico/api/rutas.py:46`) y el reloj no cambia. Tras el ajuste: 3 corridas del archivo, `22 passed` cada una.

«Antes» se midió con el mismo proxy sobre una copia de main (`pruebas-ramas/rs1-antes`, sin cambios en `src/`); allí
todo iba en el camino porque la petición esperaba también la limpieza de la conexión. La prueba falla si una petición
pasa del tope (`MAX_EN_EL_CAMINO` y `MAX_EN_TOTAL`), y `test_el_proxy_cuenta_de_verdad` comprueba que el contador no está
pegado (dos peticiones cuentan el doble). Para medir «en el camino» sin que se cuele lo que corre a la vez, la prueba retiene las devoluciones en segundo plano
hasta que llega la respuesta; con el mecanismo real y un pool de UNA conexión, la lectura con perfil midió 16 (la
transacción de datos espera a que se limpie la conexión del perfil): con el pool lleno, lo que cuenta es el tiempo que
cada conexión queda ocupada (en total: 20), no solo lo que espera el usuario.

**Tiempo con latencia simulada** (el mismo proxy con 10 ms en cada sentido, es decir 20 ms por viaje; pool de 2
conexiones; 10 peticiones tras 2 de calentamiento; medición de una sola vez, no se sube al repositorio):
`GET /identidad/yo` **607 ms → 270 ms** (mediana; antes mín. 572 / máx. 634; después 241 / 293);
`GET /catalogos/entes` **1200 ms → 288 ms** (antes 1168 / 1231; después 264 / 303). Con la latencia real entre el
servidor del backend y Supabase (por verificar, B-43/B-44) el tiempo escala con el número de viajes.

### 25.3 Qué cambió, viaje por viaje

Una transacción de usuario (`contexto_de_usuario`):

| Paso | Antes | Ahora |
|---|---|---|
| `BEGIN` | 1 | 1 (`begin` / `begin read only`, protocolo simple) |
| Fijar claims, `claim.sub` y `statement_timeout` | 2 | — (va en la consulta de abajo) |
| `set local role authenticated` | 1 | 1 (protocolo simple; tiene que ir antes porque `auth.uid()` necesita el permiso de `authenticated` desde que se analiza la consulta) |
| Comprobar identidad al empezar | 2 | 2: **una sola** consulta fija y comprueba (`_SQL_FIJAR_Y_VERIFICAR`, CTE `materialized`) |
| Cada consulta del llamador | 2 | 2 (sin cambio) |
| Verificación antes de confirmar | 4 (dos consultas) | 2 (**una** consulta, `_SQL_ESTADO_FINAL`) |
| `COMMIT` | 1 | 1 solo si es de escritura; la de solo lectura se termina en segundo plano |
| Devolver: comprobación + `DISCARD ALL` + comprobación | 5, **esperados por la petición** | 3 (comprobación + `DISCARD ALL`), **en segundo plano** |

El perfil de la matriz de permisos (`core/perfiles_bd.py`) era una transacción completa (18 viajes). Ahora
`leer_perfil_propio` lo lee **en la misma consulta** que fija y comprueba al usuario
(`_SQL_FIJAR_VERIFICAR_Y_LEER_PERFIL`): 4 viajes en el camino. No hace falta otra verificación al final porque entre la
verificación y la lectura no corre ningún código del llamador (es la misma sentencia).

### 25.4 Garantías que se conservan y cómo se prueban

- **Rol `ce_app` sin privilegios** (`core/bd.py` `_inicializar`): sin cambio.
- **Usuario fijado por transacción, nunca de sesión**: siguen `set_config(..., true)` y `set local role`, dentro de un
  `BEGIN` explícito; el candado de código (`tests/unit/test_candados_sql.py`, 433 pruebas) pasa sin cambios: `set role`,
  `set_config(`, `request.jwt` y `pm.interno` solo en `core/contexto_bd.py`, una sola sentencia por texto (no se usó
  `begin; set local role ...` en un solo envío precisamente para no tocar esa regla).
- **La identidad se comprueba antes de que corra código del llamador**: la misma consulta que la fija devuelve
  `auth.uid()`, `current_user`, las marcas, el marcador de la transacción y lo que devolvió `set_config` (`sub_fijado`);
  Python compara todo (`_comprobar_estado`). El orden lo obliga el CTE `materialized` (la fila del CTE, que llama a
  `set_config`, se produce antes de la fila de afuera); si alguna vez no fuera así, `auth.uid()` no daría el usuario
  pedido y se **niega** (falla cerrado). Lo prueban todas las pruebas de integración que entran como un usuario.
- **Verificación antes de confirmar**: ahora una consulta. Si el llamador dejó un rol sin permiso sobre el esquema auth
  (`reset role`, o una cadena que devuelve el rol a `ce_app`), PostgreSQL rechaza la consulta (InsufficientPrivilege) y
  se niega igual; para decir el motivo exacto se mira si el llamador envió una sentencia de control de transacción
  (`commit`, `end`, `rollback`, `abort`, `begin`, `start`): entonces `TransaccionEncadenada`, si no
  `IdentidadNoVerificada`. Esa mirada solo elige el mensaje; la decisión de no confirmar no depende de ella. Pruebas sin
  cambios: cadenas (`test_ronda2_restos_y_cadenas.py`, secciones C y E), cambio de rol y de usuario, marcas internas.
- **Ninguna fuga entre usuarios**: asyncpg pone la conexión otra vez en la cola del pool solo DESPUÉS de terminar el
  `reset` (`pool.py` `PoolConnectionHolder.release` → `_release()` → `_queue.put_nowait`); por eso devolverla en una
  tarea aparte no deja que otra petición la tome a medias. Si la limpieza falla, asyncpg termina la conexión
  (`release`, rama `except`). `Pool.close` espera a que vuelvan todas (`wait_until_released`). Pruebas sin cambios:
  restos de sesión (16 casos de `test_ronda2_restos_y_cadenas.py`, sección A) y conexiones contaminadas
  (`test_contexto_bd.py`); una sola prueba espera ahora la devolución (`esperar_devoluciones`) antes de mirar el
  registro, porque el aviso `conexion_descartada` llega después de salir del contexto.
- **Comprobación de la conexión al volver**: ahora UNA consulta antes de `DISCARD ALL` que mira también el esquema
  temporal (`pg_my_temp_schema() <> 0`). La segunda comprobación, después de `DISCARD ALL`, se quitó: lo único que veía
  que `DISCARD ALL` no limpia es justamente el esquema temporal, que `DISCARD ALL` no cambia y ahora se mira antes; el
  resto (rol, variables, preparadas, cursores) es lo que `DISCARD ALL` deja en cero (documentación de PostgreSQL 17,
  DISCARD). Las pruebas que exigen descartar la conexión con «esquema temporal» siguen pasando sin cambios.
- **Transacción de solo lectura terminada después de responder**: lo leído ya se verificó antes de salir del contexto;
  terminarla con `ROLLBACK` o con `COMMIT` da lo mismo. Una escritura sigue esperando su `COMMIT` antes de responder.
  **Corrección del validador (H-1, `VALIDACION_RS1.md`):** una escritura que FALLA (o cualquier transacción con
  candado de aviso) se deshace antes de responder, no en segundo plano: si no, el usuario recibía el error mientras la
  transacción seguía abierta con sus candados (filas y AD-35) y un reintento inmediato podía recibir un 409 falso.
  Solo cuesta un viaje en el camino del error; la limpieza de la conexión sigue en segundo plano.
- **Mejora lateral**: antes, un error al devolver la conexión (red caída en la limpieza) llegaba a la petición como
  500 aunque los datos ya estuvieran confirmados; ahora se registra (`conexion_descartada`, motivo
  `error_al_devolver`) y la respuesta es la correcta.

### 25.5 RS-12 (prueba intermitente)

Causa (por lectura del código instalado; la medición del tiempo en el equipo cargado: por verificar): cuando una
conexión se descarta, el pool de UNA conexión tiene que abrir otra y asyncpg cuenta ese tiempo dentro de la espera de
`acquire` (asyncpg 0.32.0 `pool.py` `Pool._acquire` → `PoolConnectionHolder.acquire` → `connect`, todo dentro de
`wait_for(timeout)`). Con la batería de 50 minutos el equipo va lento y abrir un proceso de PostgreSQL en Windows pudo
pasar de los 5 s. La prueba mide que el usuario B no ve los restos de A, no el tiempo de reconexión: ahora B espera hasta
60 s (`ESPERA_RECONEXION_S`). En producción la misma causa existe (la petición que sigue a un descarte paga la conexión
nueva): asyncpg 0.32.0 ya repone en segundo plano las conexiones por debajo del mínimo (`_maintain_min_size`), así que
la recomendación de la revisión sigue en pie: `CE_BD_POOL_MIN` mayor que 1 (se decide con B-44; no se tocó
`core/config.py`).

### 25.6 Lo que NO se hizo, y por qué

- **Perfil y datos en una sola transacción** (lo que bajaría una lectura con perfil a unos 8 viajes en el camino): exige
  abrir la transacción en la dependencia de permisos y mantenerla hasta la ruta (y elegir antes si será de solo lectura,
  su tiempo máximo y su candado), y dejaría la conexión ocupada mientras la ruta llama a Storage o a una Edge Function.
  Es un cambio de arquitectura de las 68 aperturas de transacción de los módulos: se deja como siguiente paso, con
  medición de B-44 que diga si hace falta.
- **`begin; set local role authenticated` en un solo envío** (1 viaje menos por transacción): exige aflojar la regla
  «una sola sentencia» del candado de código para `core/contexto_bd.py`. No se hizo.
- **Comparar al final dentro de la base y confirmar en el mismo envío**: obligaría a comparar contra valores guardados
  en la propia transacción en vez de contra lo que Python sabe del token. Sería más débil. No se hizo.
- **RS-2 (pooler en modo transacción)**: el `reset` sigue haciendo una comprobación y `DISCARD ALL` FUERA de una
  transacción; con el pooler de Supabase en modo transacción cada una puede ir a otra conexión real del servidor (por
  verificar en B-43, igual que si el pooler acepta `DISCARD ALL` y `application_name`). Lo que protege de verdad sigue
  siendo que todo lo del usuario es local a la transacción. Ahora esa limpieza ya no hace esperar al usuario; quitarla o
  cambiarla según el modo del pooler se decide con la prueba real (B-43), con una prueba en `backend/tests/prueba_real/`.

## 26. Fechas, datos en la dirección, tope general de peticiones y nombres de rutas (AD-33, AD-34, AD-36, AD-39 y AD-40; 16-dic-2026; validado por otro agente en el PR #194)

### 26.1 AD-33 · una sola forma de escribir fecha y hora

Toda marca de tiempo sale con el texto que entrega PostgREST (`2026-07-01T15:00:00.16004+00:00`, sin ceros a la derecha):
`shared/fechas.py`, usada por `actividad`, `auditoria`, `cruces`, `planes`, `requerimientos` y `sistema`. El comparador de
paridad ya no perdona los ceros de más: una diferencia de forma lo hace fallar.

### 26.2 AD-34 · nada de texto en la dirección

La dirección completa suele quedar escrita en los registros de los servidores intermedios. En ella solo van
identificadores, números y el nombre de una copia de seguridad, que es una fecha; una prueba recorre el contrato y falla
si aparece otro texto (`tests/unit/test_datos_y_archivo.py`).

* **Subidas** (cierre, avance, plan firmado, documento): los datos y el archivo van juntos en el cuerpo.
  `Content-Type: application/vnd.control-entes.datos-y-archivo`; la primera línea es el JSON con los datos (hasta 64 KiB) y,
  tras el salto de línea, los bytes del archivo (nada = sin archivo). `core/datos_y_archivo.py` y, en la 3.0,
  `datosYArchivo` (`frontend/src/datos/api/http.ts`). Se descartaron `multipart` (otra biblioteca), base64 (un tercio más de
  tamaño) y subir en dos pasos (deja archivos sueltos si falla el segundo).
* **Lecturas que llevan un texto** (`planes/informes/buscar`, `planes/archivos/contenido`, `requerimientos/soportes/enlace`):
  `POST` con JSON. Solo leen: la 3.0 las repite en Supabase si el backend falla y el monitor no las cuenta como escritura.
* **Compatibilidad:** una 3.0 anterior que use la forma vieja recibe 422 con `errores`, 404 o 405. Las tres le dicen que
  nada se guardó, así que lo hace por Supabase: ni error para el usuario ni doble registro (probado con las 19 formas
  anteriores en `test_datos_y_archivo.py`). Hoy ningún grupo está encendido.
* **Al revés no:** una 3.0 nueva contra un backend anterior a este cambio recibe un rechazo de datos al subir un archivo (nada se
  guarda, pero se ve un error). Por eso se instala primero el backend, y para devolverlo a una versión anterior a esta se
  apagan antes los grupos.
* **Límite:** los enlaces temporales de Storage llevan la ruta del archivo en la dirección porque así los firma Supabase. También la llevan las llamadas
  del backend a Storage: si DATIC pone un proxy de salida que registre direcciones, ahí quedarán.

### 26.3 AD-36 · tope general de peticiones (`core/limite_peticiones.py`)

Cada persona tiene una reserva que se gasta con cada petición y se recarga sola. Se reconoce por el usuario del token **ya
verificado**; sin sesión válida cuenta la dirección IP. Pasado el tope: 429 `demasiadas_solicitudes`, `Retry-After` y
«Se hicieron demasiadas solicitudes en muy poco tiempo. Esta no se realizó: espere N segundos y vuelva a intentarlo.», sin
leer el cuerpo ni ejecutar nada.

| Quién | Por minuto | Seguidas | Variable |
|---|---|---|---|
| Persona con sesión | 600 | 300 | `CE_LIMITE_USUARIO_MINUTO`, `CE_LIMITE_USUARIO_RAFAGA` |
| Dirección IP sin sesión válida | 600 | 1500 | `CE_LIMITE_IP_MINUTO`, `CE_LIMITE_IP_RAFAGA` |

Importar un plan y cargar el histórico gastan 20; subir un archivo, 5; lo demás, 1.

**Cálculo** (peticiones contadas leyendo las pantallas de `frontend/src/features`; lo repite
`tests/unit/test_limite_peticiones.py`):

| Uso | Peticiones | Frente al tope |
|---|---|---|
| Abrir el Centro de mando | 7 u 8 | la reserva alcanza para abrirlo unas 37 veces seguidas |
| Importar un plan con su copia | unas 6, que gastan 30 | 10 % de la reserva |
| Cargar el histórico y volver a verlo | unas 5, que gastan 25 | 8 % |
| Recorrer las 15 pantallas sin nada en memoria | unas 100 | 33 % |
| Escalar los 204 requerimientos de hoy, uno tras otro | 204 | caben en la reserva aunque fueran instantáneas |
| Evaluar un plan de 500 hallazgos o verificar cientos de archivos, uno tras otro | 1 por registro | a más de 0,1 s cada una, la recarga las cubre; si fueran más rápidas, caben las primeras 300 y luego 10 por segundo |
| 240 personas a las que se les vence la sesión a la vez, desde una sola IP | 240 × 6 = 1440 | caben en las 1500 |

La prueba de carga con 240 usuarios hizo 69,4 peticiones por segundo entre todos: 0,3 por persona, frente a 10 permitidas. Esa
prueba sube estas variables al máximo porque sus usuarios virtuales comparten siete cuentas.

* **Orden:** dentro del CORS (la 3.0 puede leer el 429) y del monitor (un grupo apagado responde su 503 y todos vuelven a
  Supabase), y fuera del tope de tamaño. El token se verifica una sola vez por petición.
* **No cuentan** `/salud`, `/salud/lista`, el permiso previo del navegador (CORS) ni el interruptor, que responde de memoria.
* **Si la autenticación se cae** (no se pueden leer las claves de firma) nadie se puede reconocer y toda la oficina cuenta como una
  sola dirección: pasado el tope se responde el mismo 503 `red` de siempre, sin leer el cuerpo, y la 3.0 vuelve a Supabase.
* **Memoria:** un número por persona, como máximo 10 000 personas y 10 000 direcciones; al llenarse sale quien lleva más tiempo
  sin pedir. Menos de 5 MB por tabla, medido en la prueba.
* **Dos procesos:** cada uno cuenta lo suyo, sin base ni archivos compartidos. El tope real queda entre una y dos veces el
  configurado: nunca es más estricto. Sirve para frenar abusos, no para contar con exactitud.
* **Detrás de un proxy:** `X-Forwarded-For` la escribe cualquiera, así que por defecto se ignora. `CE_PROXIES_CONFIABLES=N` dice
  cuántos intermediarios propios hay y toma la dirección N-ésima desde el final, que es la que escribió el primero de ellos; lo
  que invente el cliente queda antes y no cuenta. Sin configurarla, quienes no tienen sesión comparten la dirección del proxy;
  a quien tiene sesión no le afecta. IPv6 se agrupa por red /64.
* **En la 3.0:** el 429 es un error que se muestra (`ErrorDemasiadas`, `datos/api/cliente.ts`). No se repite en Supabase, no
  apaga el módulo y la capa de datos no lo convierte en una lista vacía ni en un archivo que «falta». Cuatro pantallas (Centro de mando,
  Informe, Notificaciones y Actividad) sí muestran vacías algunas listas secundarias ante cualquier error, también este: ya era
  así con Supabase.
* **Los cuatro límites por operación** (verificar la cadena, cargar el histórico, resumen y respaldos) siguen igual y son más
  estrictos.
* **Lo que no resuelve:** una avalancha desde muchas direcciones la frena el servidor de entrada de DATIC, no la aplicación.
  Por debajo del tope, FastAPI lee el cuerpo antes de revisar la sesión (§22).

### 26.4 AD-39 · archivos sin registro

Procedimiento en `INSTALACION_SERVIDOR.md` §8.1, con una consulta de solo lectura que prueba la integración. **Pendiente de
decisión (Erika y DATIC):** si se borran. Recomendación: no borrar por ahora y revisar cada mes.

### 26.5 AD-40 · nombres de las rutas de planes

`/planes/plan`, `/hall`, `/acc` y `/tras` pasan a `/planes`, `/planes/hallazgos`, `/planes/acciones` y `/planes/traslados`, como
las demás. Se cambia ahora porque ningún grupo está encendido; después costaría mantener dos nombres.

### 26.6 Validación independiente (PR #194)

* **Corregido:** con la autenticación caída y la reserva de la dirección agotada se respondía 429, que la 3.0 muestra como error;
  ahora es el 503 `red` y la 3.0 vuelve a Supabase.
* **43 mutaciones** del validador (31 del backend y 12 de la 3.0): 15 no las detectaba ninguna prueba de las corridas en el
  equipo; con las pruebas agregadas se detectan todas.
* **Comparación de los dos caminos:** exige el mismo texto en las fechas y su lista de diferencias aceptadas no cambió.
* **Por verificar con un servidor real:** cuántos intermediarios agregan `X-Forwarded-For` en Render y en la Alcaldía
  (`CE_PROXIES_CONFIABLES`).
