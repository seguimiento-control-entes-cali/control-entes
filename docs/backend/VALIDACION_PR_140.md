# Validación del PR #140 · contrato de errores y Bearer (AD-32), candado de la carga (AD-35), pool por variable (AD-38) y `/salud/lista` 503 en producción sin base

Validador independiente (no lo construyó), 8-dic-2026. Rama validada `fix/backend-auditoria-c-contrato` (cabeza
`86fc97e`, sale de main `a4fbc4b`); rama del validador `validar/pr-140` (worktree `pruebas-ramas/validar-140`); main
de comparación en el worktree `pruebas-ramas/main-a4fbc4b-v140` (separado, `a4fbc4b`). Windows, uv, PostgreSQL
portátil 54329 con `CE_EXIGIR_BD=1`, pruebas pesadas con el candado. Sin tocar `frontend/`, `src/`, `supabase/` ni
Supabase. **No se cambió ningún archivo de `backend/src/`**: solo pruebas y documentos.

## Veredicto: **APROBADO CON CORRECCIONES**

El código hace lo que dice §24 y, sobre 6192 respuestas reales comparadas con main, **solo cambia `/salud/lista` en
producción sin base** (lo decidido). De 7 mutaciones propias, 3 detectadas, 2 sobrevivían por falta de prueba (P2 y
P4: se agregaron las pruebas, ahora las detectan) y 2 son equivalentes (P1 y P3, explicadas). Se agregaron además 3
pruebas de integración del candado que faltaban (carga que falla a la mitad, llaves de uno y dos enteros, dos cargas
reales por la API). Hallazgos: solo bajos/documentales (§6). Las correcciones son SOLO pruebas: no cambian el
comportamiento del PR.

## 1. Salidas reales (código del implementador, `86fc97e`, sin cambios del validador)

| Comprobación | Salida |
| --- | --- |
| `openapi --revisar` | `openapi.json está al día.` rc=0 |
| `ruff check` | `All checks passed!` rc=0 |
| `ruff format --check` | `254 files already formatted` rc=0 |
| `mypy` | `Success: no issues found in 253 source files` rc=0 |
| `lint-imports` | `Contracts: 4 kept, 0 broken.` rc=0 |
| `esquema_conocido --revisar` | `core/esquema_conocido.py está al día con supabase/huella_esquema.json.` rc=0 |
| `pytest tests/unit tests/contrato tests/permisos` | `2940 passed, 4 skipped, 9 xfailed in 281.93s` (igual a §24.5) |
| Integración `test_matriz_endpoint_rol_bd.py`, `test_historico_api.py`, `test_salud_lista_bd.py` | `108 passed in 539.76s` (igual a §24.5) |

Con las pruebas del validador (commit `ee9b46d` y siguientes): ver §7.

## 2. AD-32 · el contrato cambia, las respuestas no

### 2.1 Comparación de respuestas reales antes/después (main `a4fbc4b` frente a la rama)

Guion del validador (carpeta temporal, `v140/barrido.py`): crea la aplicación de CADA versión (`PYTHONPATH` al `src/`
de cada worktree; se comprobó con `control_entes.__file__` que cada corrida cargaba su propio código) con sesión
simulada y perfiles fijos, y llama a las **86 operaciones** (tomadas de `paths` del contrato, con `{param}` = `7`) en
4 configuraciones (`desarrollo`/`produccion` × almacén apagado/en memoria), 9 casos (sin token, token mal formado,
`aal1`, admin, enlace, control interno, cuenta inactiva, admin con JSON objeto y con JSON lista) y 2 direcciones (sin
consulta y con `?vigencia=abc&nombre=../x&limite=-1`). Compara estado, cabeceras (sin `x-request-id` ni `date`) y
cuerpo (sin `id_peticion`). Se excluyen `/openapi.json` y `/docs` (cambian a propósito).

Salida real:

```
casos: 6192   (en cada versión)
claves iguales: True 6192
diferentes: 36
  todas: produccion|alm=…|GET /salud/lista…|<9 casos>  200 -> 503  {'estado':'lista','base':'no_configurada'} -> {'estado':'no_lista','base':'no_configurada'}
estados observados (rama): [(200,140),(204,20),(401,1344),(403,1896),(404,24),(422,1592),(429,68),(503,1108)]
```

Las 36 diferencias son 2 almacenes × 2 direcciones × 9 casos de `/salud/lista` en producción: el cambio decidido (§4).
Ninguna otra respuesta cambió. Sin base el barrido no llega a 409/502 de la base o las funciones; esos caminos los
cubre la matriz con base real (`test_matriz_endpoint_rol_bd.py`, sin cambios en esta rama y en verde) y §2.3.

### 2.2 Las respuestas observadas cumplen lo declarado

Sobre las mismas 6192 respuestas de la rama, contra `backend/openapi.json` de la rama: **0** estados de error
observados sin declarar en su operación; **0** cuerpos de error que no cumplan `Problema` (campos requeridos, ningún
campo extra, tipos y `codigo` dentro del `enum`); 5996 errores, todos `application/problem+json`; todo 401 con
`WWW-Authenticate: Bearer`.

`Problema` es fiel a `core/errores.cuerpo_problema` (`core/errores.py:115-137`): `type`, `title`, `status`, `detail`,
`instance`, `codigo`, `id_peticion` siempre, y `errores` solo si hay campos (`:135-136`); `esquema_problema`
(`core/contrato_openapi.py:194-219`) los declara igual, con `codigo` = valores de `Codigo`.

### 2.3 Tabla `ERRORES_DE_LA_RUTA` (`core/contrato_openapi.py:61-159`): muestra de 22 rutas revisadas en el código

Traducción a estados: `NoEncontrado`→404, `Conflicto`→409, `DatosRechazados`→422, `SinPermiso`→403
(`core/errores.py:189-200`); almacén: no disponible 503, sin permiso 403, no encontrado 404, grande 413, tipo 422, ya
existe 409 (`core/almacen.py:370-377`); `errores_de_escritura`: única→409, `raise`/`check`/`not null`→422
(`core/errores_bd.py:36-50`); `errores_de_planes` agrega RLS→403, llave foránea y número→422
(`planes/infraestructura/escrituras_bd.py:189-202`).

| Ruta | Tabla | Lo que el código puede producir (fuente) | ¿Coincide? |
| --- | --- | --- | --- |
| POST /auditoria/verificar | 429 | `ErrorApi(429)` `auditoria/api/rutas.py:115`; el 500 de `:117` va como «no se declara» | sí |
| PUT /catalogos/entes/{id} | 404,409,422 | `NoEncontrado` `catalogos/aplicacion/casos.py:53`; escritura con `errores_de_escritura` | sí |
| GET /catalogos/dependencias/{id}/plantilla | — | `descargar` devuelve `None` → 204 (`casos.py:67-69`) | sí |
| PUT …/plantilla | 413,422 | `ErrorApi(413)` `catalogos/api/rutas.py:274,279`; `ErrorApi(422)` `:298`; sube CON reemplazo (sin 409) | sí |
| POST /historico/cargas | 409,422,429 | `Conflicto` `historico/…/repositorio_bd.py:125`; `DatosRechazados`; `ErrorApi(429)` `historico/api/rutas.py:238` | sí |
| POST /requerimientos | 409,422 | `ErrorApi(422)` `requerimientos/api/rutas.py:133`; `DatosRechazados`; escritura | sí |
| POST /requerimientos/{id}/cierre | 404,409,413,422 | `NoEncontrado` `requerimientos/aplicacion/casos.py:81`; 413 `rutas.py:192,197`; `almacen.subir` sin reemplazo | sí |
| POST /requerimientos/{id}/escalamientos | 409,422 | RPC `escalar` (`casos.py:103-105`) con `errores_de_escritura` | sí |
| GET /requerimientos/soportes/enlace | 404,422 | `ErrorApi(422)` `rutas.py:258`; enlace del almacén → 404 | sí |
| POST /sistema/errores | — | `registrar_error` sin traducción (`sistema/infraestructura/repositorio_bd.py:121-123`): solo 500 implícito | sí |
| POST /sistema/resumen/prueba | 404,409,422,502,429 | funciones (`core/funciones_supabase.py:120-138`); `ErrorApi(502)` `sistema/api/rutas.py:278`; 429 `:207` | sí |
| GET /sistema/respaldos/{nombre}/enlace | 404 | `NoEncontrado` `sistema/aplicacion/casos.py:77`; `ArchivoNoEncontrado` `servidor.py:89-90` | sí |
| PATCH /sistema/eventos/{id} | 404 | `NoEncontrado` `sistema/infraestructura/repositorio_bd.py:146` | sí |
| POST /cuentas/acciones | 404,409,422,502 | funciones; `ErrorApi(502)` `cuentas/infraestructura/gestion_cuentas.py:53`; `:49` reenvía el estado de la función | sí |
| PATCH /cuentas/{id} | 404,409,422 | `NoEncontrado` `cuentas/infraestructura/repositorio_bd.py:82` | sí |
| GET /planes/{plan_id} | 404 | `NoEncontrado` `planes/aplicacion/casos.py:32` | sí |
| DELETE /planes/{plan_id} | 404,409,422 | `_segun` → `NoEncontrado` `planes/aplicacion/escrituras.py:25-29,52-54`; cota superior 409 | sí |
| PUT /planes/hall/{id} | 404,409,422 | `escrituras.py:37-44` | sí |
| POST /planes/avances/{id}/revision | 404,409,422 | `NoEncontrado` `planes/aplicacion/avances_documentos.py:122` | sí |
| PATCH /planes/documentos/{id} | 404,409,422 | `avances_documentos.py:178,187` | sí |
| GET /planes/archivos/contenido | 404,422 | `ErrorApi(422)` `planes/api/rutas_avances_documentos.py:313`; `NoEncontrado` `avances_documentos.py:218` | sí |
| PUT /planes/prorrogas/{id} | 404,409,422 | `NoEncontrado` `planes/aplicacion/parte4.py:39`; `errores_de_planes_p4` | sí |

Las 4 rutas con límite de frecuencia del código (`grep Limitado`: auditoría, histórico y 2 de sistema) son
exactamente las 4 con 429 (conteo del contrato: 429 en 4). Los 502 (5 operaciones) son las 5 que usan Edge Functions
(`_FUNCIONES`). No se halló un estado producible que falte. 403 y 503 son generales en toda ruta con sesión (también
cubren `SinPermiso`, el almacén y las funciones).

### 2.4 Bearer, validez del contrato y `HTTPValidationError`

- Recuento propio sobre `backend/openapi.json` de la rama (guion `v140/revisar_contrato.py`): `openapi 3.1.0`, 86
  operaciones, **84 con `security: bearerAuth`**, sin seguridad solo `GET /salud` y `GET /salud/lista`; por código:
  401 en 84, 403 en 84, 404 en 30, 409 en 47, 413 en 39, 422 en 58, 429 en 4, 502 en 5, 503 en 85 (84 + el propio
  de `/salud/lista`): igual a §24.1.
- Validez: **no hay en el entorno un validador oficial de OpenAPI 3.1** (`uv pip list` sin `openapi-spec-validator`
  ni `jsonschema`; en `node_modules` solo `ajv` 6.15.0, que no soporta JSON Schema 2020-12). No se instaló nada. Se
  hizo una revisión estructural propia: **560 `$ref`, 0 rotos**; toda respuesta con `description`; códigos de 3
  cifras; `security` solo con esquemas existentes; parámetros de ruta `required`; `operationId` sin repetir;
  «problemas: ninguno». Validación con una herramienta oficial: **por verificar** (B-43 o en GitHub Actions).
- `HTTPValidationError`: 0 menciones en el contrato; fuera de él solo aparece en `core/contrato_openapi.py`, su prueba
  y documentos (`grep -rl` en el repositorio, sin `node_modules`/`.venv`). `frontend/` no lo usa y no genera tipos
  desde `backend/openapi.json`. En main, la única respuesta de error propia de una ruta era el 503 de `/salud/lista`
  (se conserva): la rama no pisa ninguna respuesta personalizada.

## 3. AD-38 · tamaño del pool

- `core/config.py:58-67` (constantes), `:195-199` (validación) y `:219-229` (`_entero_en_rango`): entero ASCII, rango
  inclusivo 0..50 y 1..100, mínimo ≤ máximo; el mensaje nombra la variable y el rango, nunca el valor (prueba nueva
  del validador con el valor `777`). Valores por defecto 1 y 10 = los de main (`git show a4fbc4b:…/core/bd.py`:
  `min_size: int = 1`, `max_size: int = 10`, líneas 85-86). `main.py:140` los pasa a `crear_pool`.
- 22 variables: `grep -rhoE '"CE_[A-Z_]+"' backend/src | sort -u` → **22** (12 en `config.py`, 10 en
  `auth_config.py`). `comm` contra `.env.example`: sin diferencias. `INSTALACION_SERVIDOR.md` tiene las 22 más
  `CE_PRUEBA_BD_URL` (secreto de las pruebas B-41, no del backend: correcto que esté aparte).

## 4. `/salud/lista`

- `main.py:122-125`: sin pool y sin `CE_BD_URL`, en `produccion` → 503 `{"estado":"no_lista","base":"no_configurada"}`
  sin `Retry-After`; en otro entorno → 200. El barrido (§2.1) lo confirma en producción; en desarrollo 0 diferencias.
  La mutación P7 (503 también en `prueba`) la detecta `test_sin_base_fuera_de_produccion_sigue_200[prueba]`.
- La prueba compartida del PR #139 queda intacta: `core/bd.PruebaDeLaBaseCompartida` no cambia (el diff de `bd.py`
  solo agrega el manejador del candado) y `tests/integracion/test_salud_lista_bd.py` no se modificó y pasa.

## 5. AD-35 · candado de la carga

- Llave: `pg_catalog.pg_try_advisory_xact_lock($1::int4, $2::int4)` con `(7270, 1)` (`core/contexto_bd.py:96,104`),
  dentro de la transacción, después de `set local role authenticated` y de la verificación inicial (`:457-461`).
  `grep -rn advisory supabase/ backend/src`: solo `pg_advisory_xact_lock(727001)` en `01_schema.sql:188` y
  `41_auditoria_oculta_celular.sql:119` (forma de UN entero) y la nueva. No choca: probado (prueba nueva) que otra
  sesión con el candado de UN entero `7270<<32|1` (mismas mitades) NO bloquea la carga (200), y con `(7270, 1)` sí (409).
- 409 inmediato y siempre suelto: la carga traduce `CandadoOcupado` a `Conflicto` (`repositorio_bd.py:122-125`);
  candado de TRANSACCIÓN, se suelta al confirmar o deshacer (`contexto_bd.py:451-477`). Prueba nueva: tres cargas que
  BORRAN y fallan en la última fila (422) con un pool de 2 → 0 candados en `pg_locks` cada vez, y la siguiente carga
  entra (200) en la misma copia y en otra.
- Dos cargas simultáneas REALES por la API (prueba nueva): copia A lanza 4000 filas; al ver su candado en `pg_locks`,
  la copia B carga → **409 en menos de 2 s** con el mensaje de la carga; A termina 200; quedan 4000 filas, 0 candados.
  Las 3 pruebas `ad35` del implementador también pasan (salida en §7).
- La red de `core/bd.py:132-144` está registrada SOLO para `CandadoOcupado`. Mutación P4 (registrarla para toda
  `ErrorContextoBd`) sobrevivía a las 2830 pruebas de unidad y contrato: se agregó la prueba que exige 500 (no 409) para
  `IdentidadNoVerificada`, `SqlNoPermitido`, `TransaccionAbortada` y `UsuarioInvalido`.
- Límite confirmado: la 3.0 llama a la función desde el navegador (`frontend/src/datos/supabase/index.ts:519`,
  `sb.rpc('cargar_historico', …)`; `16_carga_excel.sql:128` da EXECUTE a `authenticated`). Una carga de la 3.0 y otra
  del backend a la vez todavía pueden dejar dos tandas. Recomendación: el script futuro que ponga el candado dentro de
  `cargar_historico` debe usar la MISMA llave de dos enteros `(7270, 1)` con `pg_advisory_xact_lock`; en la misma
  transacción del backend es reentrante (misma sesión) y así ambos caminos quedan cubiertos. Mientras tanto, cargar el
  Excel por un solo camino.
- En Supabase con su rol `authenticated`: **por verificar** (B-43), como dice §24.2.

## 6. Hallazgos (todos bajos o documentales; ninguno bloquea)

- **V-1 (baja, contrato).** `components.responses.NoAutenticado` dice que `WWW-Authenticate` es «Siempre «Bearer»»
  (`core/contrato_openapi.py:188`), pero `sesion_de` responde 401 sin esa cabecera (`core/permisos.py:169`). Solo se
  llega ahí si una ruta pública llama a `sesion_de` por error (camino defensivo; el barrido no lo observó en ninguna
  de las 1344 respuestas 401). Propuesta: agregar la cabecera en `permisos.py:169` o decir «normalmente».
- **V-2 (cosmético).** `__all__` quedó entre dos bloques de `import` (`core/transacciones.py:25`, antes de
  `from control_entes.core.sesion import Sesion`). `ruff` lo acepta; moverlo debajo de los imports.
- **V-3 (documental).** La fila AD-32 de la auditoría habla de «85 operaciones»; main `a4fbc4b` ya tenía 86 (recuento
  del validador sobre su `openapi.json`). No afecta al PR.
- **V-4 (límite conocido).** §5: la 3.0 no pasa por el candado.

## 7. Mutaciones propias del validador (distintas de M1-M11)

Guion `v140/mutar.py` + `v140/mutaciones.sh` (carpeta temporal); cada una se restauró con `git checkout -- src`
(salida «0 archivos de src cambiados» tras cada una).

| Id | Mutación | Pruebas corridas | Resultado |
| --- | --- | --- | --- |
| P1 | el candado se pide ANTES de `set local role` (como `ce_app`) | candado unidad + integración `ad35 or candado` | `11 passed`: **sobrevive, equivalente**: el espacio de llaves es de la base, no del rol, y ambos roles ejecutan la función por PUBLIC; el orden que describe §24.2 no tiene efecto observable |
| P2 | rango exclusivo (`<` en lugar de `<=`) en `_entero_en_rango` | `test_config.py` | `47 passed`: **sobrevivía** → prueba nueva `test_tamano_del_pool_acepta_los_extremos_del_rango`: ahora `5 failed` |
| P3 | el 413 solo por `requestBody` (sin `x-tope-cuerpo-bytes`) | contrato | `22 passed`: **equivalente hoy**: las 6 operaciones con tope propio tienen `requestBody` (recuento del validador); si una futura no lo tuviera, `test_toda_operacion_con_cuerpo_declara_413` la exige |
| P4 | la red 409 registrada para toda `ErrorContextoBd` | `tests/unit tests/contrato` | `2830 passed`: **sobrevivía** → prueba nueva `test_la_red_409_no_esconde_los_demas_errores_de_la_puerta`: ahora `4 failed` |
| P5 | `TransaccionesDeUsuario.abrir` no pasa el candado | candado unidad + integración | `5 failed, 6 passed`: detectada |
| P6 | `ValidationError` se revisa antes que `HTTPValidationError` (queda huérfano) | contrato | `3 failed`: detectada |
| P7 | `/salud/lista` 503 sin base también en `prueba` | `test_salud_lista.py` | `1 failed`: detectada |

Con las pruebas nuevas, sin mutar: `63 passed` (`test_config.py` + `test_candado_de_aviso.py`); integración
`-k ad35`: `6 passed in 168.52s` (3 del implementador + 3 del validador). `ruff check`, `ruff format --check`
(`254 files already formatted`) y `mypy` (`253 source files`) en verde con ellas.

Pasada final con todo (rama del validador): ver §7.1.

### 7.1 Pasada final

Rama `validar/pr-140` (commit `ee9b46d`: código del PR + 4 pruebas nuevas): `openapi --revisar` «al día»; `lint-imports` «4 kept, 0 broken»; `pytest tests/unit tests/contrato tests/permisos`: **`2951 passed, 4 skipped, 9 xfailed in 238.67s`** (2940 + 11 casos nuevos: 6 de extremos, 1 del mensaje y 4 de la red 409); integración (`test_matriz_endpoint_rol_bd`, `test_historico_api`, `test_salud_lista_bd`): **`111 passed in 590.29s`** (108 + 3 nuevas). 0 fallas.

## 8. Por verificar

- Validación del contrato con una herramienta oficial de OpenAPI 3.1 (no instalada aquí).
- El candado con el rol `authenticated` real de Supabase (B-43).
- El límite del pooler para fijar `CE_BD_POOL_MAX` (P-06, B-44).
- Que el proxy de DATIC use `/salud/lista` (503 en producción sin base) y no `/salud`.
