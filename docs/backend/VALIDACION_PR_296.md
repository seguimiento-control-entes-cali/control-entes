# Validación del PR #296 · grupo 4 «sistema y cuentas» listo para el servidor real

Validador distinto del implementador, 2-ene-2027, sobre `fix/listo-grupo-sistema-cuentas` `9db648b` (worktree
`pruebas-ramas/validar-296`, dependencias con `uv sync --frozen` y `npm ci`). No se tocó Render ni Supabase, no se unió ni se
publicó.

**Veredicto: VÁLIDO CON CORRECCIONES MENORES** (una prueba de arranque real agregada y un paso de «volver atrás» que faltaba en
la guía de Render). La corrección de `config.py` no puede impedir el arranque del servidor real de hoy.

## 1. La corrección de `config.py`

Lectura: `_problemas_del_grupo_sistema_cuentas` (`backend/src/control_entes/core/config.py:442-459`) devuelve `[]` si
`entorno != "produccion"` **o** si ningún grupo se llama `sistema_cuentas` (`:452`). Se llama una sola vez, después de validar los
grupos (`:314-316`). Con el servidor real de hoy (`CE_GRUPOS_API=lectura:completo,requerimientos:completo,planes:completo`,
CLAUDE.md 30-dic-2026) la condición de `:452` corta en el segundo término y no agrega ningún problema, tenga o no
`CE_FUNCIONES_MODO` y `CE_ALMACEN_MODO`.

Prueba (agregada por el validador en `backend/tests/contrato/test_interruptor.py`, bloque «Validador del PR #296»): se arma el
entorno **completo** del servidor real con las 14 variables de `GUIA_CONEXION_PASO_A_PASO.md:206-220` y un `CE_BD_URL` con la forma
del paso 5.2 (usuario `ce_app.xnerfqmjgunqddpwpoep`, pooler, `sslmode=require`, clave ficticia), y se pasa por
`servidor.validar` (`backend/src/control_entes/servidor.py`, función `validar`), la misma revisión que hace el arranque
(`main.app_desde_entorno`, `main.py:366-373`):

| Caso | Resultado |
|---|---|
| Grupos de hoy, vacío y `lectura:solo_lectura`, con funciones y almacén, sin uno, sin el otro y sin ninguno | **arranca** en los 12 casos |
| Valor exacto del paso 3 de la guía (cuatro grupos) con todas las variables | arranca |
| `sistema_cuentas:completo` y `:solo_lectura`, `" sistema_cuentas : completo "` con espacios y `sistema_cuentas` primero en la lista, cada uno sin funciones o sin almacén | **no arranca** (8 casos) y con todo sí arranca |
| `CE_ENTORNO=" produccion "`, `CE_FUNCIONES_MODO=" supabase "`, `CE_ALMACEN_MODO="supabase "` | arranca (se recortan, `config.py:230`, `:280`, `:288`); sin funciones, no arranca |
| Mayúsculas (`Supabase`, `Sistema_Cuentas`) | no arranca, pero por la validación de siempre (valor desconocido, `:281-283`, `:471-477`), no por esta corrección; igual que antes del PR |
| `CE_ENTORNO=prueba` con el proyecto de prueba, cuatro grupos sin funciones ni almacén | arranca |

Salida: `37 passed in 1.13s` (22 del implementador + 15 del validador).

### Mutaciones propias (8, todas detectadas)

Script en la carpeta temporal, que reemplaza un texto de `config.py`, corre `tests/contrato/test_interruptor.py` y restaura:

| Mutación | Resultado |
|---|---|
| M1 quitar la llamada de `:316` | detectada (17 failed) |
| M2 aplicar también en prueba (`entorno == "desarrollo"`) | detectada (2 failed) |
| M3 no revisar funciones | detectada (11 failed) |
| M4 no revisar almacén | detectada (8 failed) |
| M5 revisar el grupo `planes` en vez de `sistema_cuentas` (bloquearía el servidor real de hoy) | detectada (16 failed) |
| M6 condición invertida | detectada (21 failed) |
| M7 solo con modo `completo` (dejaría pasar `solo_lectura`) | detectada (6 failed) |
| M8 revisar solo el almacén | detectada (11 failed) |

`git checkout` de `config.py` al terminar (el script había cambiado solo los saltos de línea); `git status` muestra solo los
archivos de esta validación.

## 2. Afirmaciones del documento, comprobadas en el código

- **Sin llave de servicio:** la configuración rechaza `sb_secret_…`, el texto `service_role` y un JWT con ese rol
  (`config.py:503-516`). Las funciones se llaman con `apikey` = clave publicable y `Authorization: Bearer <token de la persona>`
  (`core/funciones_supabase.py:168-177`); sin token o sin rol no se llama a nadie (`:165-167`); solo las 5 funciones de
  `FUNCIONES_PERMITIDAS` (`core/funciones.py:37-39`); `x-cron-clave` no se envía (`funciones.py:19-21`). Correcto.
- **La 3.0 no repite una escritura sin respuesta:** `cliente.ts` marca `lectura = GET || lectura || repetible`; sin respuesta o
  tiempo agotado lanza `FalloBackend(..., lectura)` (`frontend/src/datos/api/cliente.ts` bloque `catch` de `pedir`), y
  `combinar.ts:65-66` solo repite si `seguroReintentar`; si no, lanza `MENSAJE_SIN_CONFIRMAR` (`combinar.ts:25-27`).
  `gestionar`, `claveTemporal`, `crearRespaldo`, `probarResumen`, `guardar` y `marcarRevisado` no llevan `repetible`
  (`api/index.ts:310-365`); solo `registrarError` lo lleva (`:340`), y repetirlo no hace daño. Correcto.
- **Vuelta sola a Supabase:** 401, 404/405 de ruta inexistente, 413, 422 con `errores` y 503 con `codigo: "red"` se repiten
  (`cliente.ts`, `clasificar`); `FuncionesNoConectadas` y el almacén apagado responden 503 `red` (`funciones.py:69-73`,
  `almacen.py:371-382`); toda falla apaga el módulo 5 min en la pestaña (`interruptor.ts:40`, `combinar.ts:55-64`) y el
  interruptor se relee cada 60 s (`interruptor.ts:38`). La tabla §3.4 coincide con `traducir_respuesta`
  (`funciones_supabase.py:95-141`). Correcto.
- **Permisos por rol:** sistema: `general` cualquier rol (`sistema/api/rutas.py:274`), `registrarError` toda sesión (`:314`),
  `ultimasCargas` admin, alcalde y control interno (`:506`), el resto admin (`:288`, `:329`, `:347`, `:370`, `:416`, `:435`,
  `:451`, `:467`, `:493`); cuentas: las 4 admin (`cuentas/api/rutas.py:97`, `:116`, `:133`, `:150`). Coinciden con
  `config_read`/`config_write` (`supabase/01_schema.sql:338-339`), `respaldos_leer` (`17_respaldos_y_monitoreo.sql:22-23`),
  `eventos_leer`/`eventos_revisar` (`:38-43`) y la guarda de `gestion-cuentas/index.ts:76-82`. Correcto.
- **Sin cambios de backend entre `2188e82` y `5e5faef`:** `git diff --stat 2188e82..5e5faef -- backend/` vacío. Correcto.
- **Orden del interruptor del paso 4:** sigue el orden de `CE_GRUPOS_API` (`main.py:170`), así que el JSON esperado coincide
  con el valor pegado.

### Observaciones (bajas, no bloquean)

- **O-1:** `urlRespaldo` es `GET` (lectura): si el servidor anota la descarga (`registrar_descarga`) y la respuesta se pierde,
  la 3.0 la repite en Supabase y puede quedar **dos veces** en `descargas`. Solo es un registro de más, no una acción doble.
- **O-2:** el tope del servidor para `respaldo` (120 s, `funciones_supabase.py:61`) es igual al de la 3.0 al guardar
  (`TIEMPO_ESCRITURA_MS`, `cliente.ts`). Si una copia tardara casi 120 s, la 3.0 diría «no se pudo confirmar» aunque la copia
  quede hecha: es el comportamiento seguro (no se repite), pero conviene saberlo al leer Salud del sistema.
- **O-3:** el robot E2E (run 53271083992, success) corre con `CE_ENTORNO=prueba` (`tests/e2e/app-real/backend-local.mjs:73`):
  no ejerce la regla nueva; la cubren las pruebas de contrato. Anotado en §7 del documento.

## 3. Pasos para Erika en Render

Exactos y seguros: los valores de §4 paso 1 coinciden con la guía (`GUIA_CONEXION_PASO_A_PASO.md:210-214`), el valor del paso 3
arranca con esas variables (prueba de §1) y no pide secretos. **Corrección aplicada:** si el despliegue falla por la regla nueva,
el valor con `sistema_cuentas` queda guardado en *Environment* y todo despliegue posterior volvería a fallar; se agregó al paso 4
volver enseguida al valor de tres grupos. El «volver atrás» de §6 (tres grupos o vacía, sin *Rollback*) es coherente con
CLAUDE.md (vuelta atrás de los grupos 1 a 3). Si un reinicio de la instancia en marcha toma el valor guardado: por verificar.

## 4. Pruebas (salidas reales, 2-ene-2027)

| Comando | Resultado |
|---|---|
| `uv run pytest tests/contrato tests/unit/test_config.py tests/unit/test_auth_config.py tests/unit/test_funciones_supabase.py tests/unit/test_almacen_supabase.py tests/unit/test_empaquetado.py` (antes de las pruebas nuevas) | `597 passed in 257.84s` |
| `uv run pytest tests/contrato` (con las pruebas nuevas) | `325 passed in 308.36s` |
| `uv run pytest tests/contrato/test_interruptor.py` | `37 passed in 1.13s` |
| `ruff check .` / `ruff format --check .` / `mypy` / `lint-imports` | «All checks passed!» / «300 files already formatted» / «Success: no issues found in 299 source files» / «Contracts: 4 kept, 0 broken» |
| Raíz: `npm run formato:revisar`, `npm run lint`, `npm test` | ver §4.1 |

No se corrió vitest completo (lo corre GitHub: `frontend (UTC)` y `frontend (America/Bogota)` en verde).

### 4.1 Raíz

`npm ci` (101 paquetes); `npm run formato:revisar`: «All matched files use Prettier code style!» (repetido después de los cambios de esta validación); `npm run lint`: sin errores (la cadena siguió a `npm test`); `npm test`: «Todas las pruebas pasaron en UTC y America/Bogota.» (salida 0; las de PGlite se omiten sin `CE_PGLITE`).

## 5. GitHub (API, commit `9db648b`)

19 comprobaciones: 18 `success` y 1 `skipped` (`publicar`). Entre ellas `backend-puerta`, `pruebas`, `frontend (UTC)`,
`frontend (America/Bogota)`, `calidad` (dos zonas), `contenedor`, `paridad`, `pip-audit`, `Trivy`, `gitleaks`, `npm audit` (raíz y
frontend) y `app-real-local (con backend)`. PR #296 `open`, `mergeable_state: clean`. Run 53271083992: «Pruebas de la app real en
Supabase local (E2E)», rama `fix/listo-grupo-sistema-cuentas`, `9db648b`, `workflow_dispatch`, `success`.
