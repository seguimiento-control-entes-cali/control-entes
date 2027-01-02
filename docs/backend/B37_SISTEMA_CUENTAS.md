# B-37 · Módulos `sistema` y `cuentas` (proxy a las Edge Functions con el token del usuario)

Implementador: agente B-37, 7-dic-2026. Rama `feat/backend-b37`, desde `origin/main` a5e3ebe. **Estado: hecho y
validado por otro agente** (`docs/backend/VALIDACION_B37.md` (repositorio privado control-entes-documentos); unido en el PR #124). No toca la 2.x (`src/`), la 3.0 (`frontend/`), `supabase/` ni Supabase.

Resumen corto en `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos) §19. Aquí van las notas largas: qué hace cada función de Supabase
para una persona y qué solo para la tarea programada, la tabla de errores, las diferencias con la 3.0 y lo que queda por
verificar en `control-entes-prueba` (B-43).

## 1. Qué se construyó

| Pieza | Archivo |
|---|---|
| Configuración `CE_FUNCIONES_MODO` (`apagado` por defecto, `supabase`) | `backend/src/control_entes/core/config.py` |
| Puerto `FuncionesServidor`, usuario con el token, `FuncionesNoConectadas` (503) | `backend/src/control_entes/core/funciones.py` |
| Adaptador real (HTTP con el token del usuario) y traducción de errores | `backend/src/control_entes/core/funciones_supabase.py` |
| Listado con tamaño del depósito `respaldos` (`ListadoConTamano`) | `core/almacen.py`, `core/almacen_supabase.py` |
| Módulo `sistema` (11 rutas, `/api/v1/sistema`) | `backend/src/control_entes/modules/sistema/` |
| Módulo `cuentas` (4 rutas, `/api/v1/cuentas`) | `backend/src/control_entes/modules/cuentas/` |
| Registro de rutas | `backend/src/control_entes/main.py` (dos `include_router` después de `requerimientos`) |

Regla de la arquitectura: lo que es TABLA va por la base como el usuario (`set local role authenticated`, igual que los
demás módulos); lo que es FUNCIÓN se reenvía a la Edge Function con `Authorization: Bearer <token del usuario>` y
`apikey: <clave publicable>`. El backend NUNCA usa la clave `service_role` ni el secreto `RESUMEN_CLAVE`, y nunca
manda la cabecera `x-cron-clave`.

## 2. Cada función: parte para personas y parte solo para la tarea programada

Las cuatro funciones deciden quién llama al principio. Si llega `x-cron-clave` igual al secreto `RESUMEN_CLAVE`, es la
tarea programada (pg_cron); si no, exigen el token de un Super administrador activo con `aal2`.

| Función | Modo cron (solo pg_cron, NO lo expone el backend) | Modo persona (lo que reenvía el backend) | Fuente |
|---|---|---|---|
| `respaldo` | Copia programada (hoy diaria, script 38), `usuario = 'tarea programada'` | «Crear copia ahora»: cuerpo `{}`; admin activo con `aal2` | `supabase/functions/respaldo/index.ts:71-84` |
| `resumen-semanal` | Envía el resumen de los lunes a todos (`prueba = false`) | «Enviar prueba»: cuerpo `{prueba: true}`; solo al correo de quien pide (`prueba = true`) | `supabase/functions/resumen-semanal/index.ts:121-138` |
| `avisos-planes` | Envía los avisos de lunes a viernes | «Ver qué se enviaría hoy»: cuerpo `{vista_previa: true}`; NO envía (`vistaPrevia = true`) | `supabase/functions/avisos-planes/index.ts:55-70` y `:105` |
| `gestion-cuentas` | No tiene modo cron | Todas sus acciones; admin activo con `aal2` | `supabase/functions/gestion-cuentas/index.ts:61-69` |

Cómo se garantiza que el backend no abre el modo cron:
- `core/funciones_supabase.py` arma las cabeceras desde cero (Content-Type, apikey, Authorization): no copia ninguna
  cabecera del cliente. Prueba: `test_funciones_supabase.py` (un servidor HTTP local recibe la petición y no trae
  `x-cron-clave`) y `test_sistema_cuentas.py::test_x_cron_clave_del_cliente_no_llega_a_la_funcion`.
- Ninguna ruta declara ni acepta esa cabecera: `test_contratos_sistema_cuentas.py::test_ninguna_ruta_expone_el_modo_cron`
  revisa `openapi.json`.
- El cuerpo lo fija el backend (constantes `CUERPO_*` de `modules/sistema/dominio/modelos.py`); en `cuentas` la acción
  la pone siempre el backend y se quita de los datos (`infraestructura/gestion_cuentas.py`); `clave_temporal` no se
  acepta en `/acciones` (422), tiene su propia ruta.

## 3. Rutas y quién decide

`sistema` (contrato `frontend/src/datos/contratos/index.ts:280-303`):

| Ruta | Contrato | Filtro de la ruta | Decide además |
|---|---|---|---|
| `GET /configuracion` | `general` | cualquier rol | `config_read` (`01_schema.sql:338`); columnas de scripts sin instalar no aparecen |
| `PATCH /configuracion` → 204 | `guardar` | admin | `config_write` (`01:339`); validaciones de la pantalla repetidas (1 a 30 días, copia @cali.gov.co) |
| `POST /errores` → 204 | `registrarError` | toda sesión (también sin rol) | `registrar_error_app` (`17:50-63`): 20 por hora |
| `POST /resumen/prueba` | `probarResumen` | admin + 1 cada 30 s por usuario | la función |
| `GET /avisos/vista-previa` | `vistaPreviaAvisos` | admin | la función |
| `POST /respaldos` | `crearRespaldo` | admin + 1 cada 60 s por usuario | la función |
| `GET /respaldos` | `respaldos` | admin | `respaldos_leer` (`17:22-23`) en Storage con el token |
| `GET /respaldos/{nombre}/enlace` | `urlRespaldo` (120 s) | admin; `Cache-Control: no-store` | Storage con el token; antes deja el registro de descargas (script 53) |
| `GET /eventos`, `PATCH /eventos/{id}` | `eventos`, `marcarRevisado` | admin | `eventos_leer`, `eventos_revisar` (`17:40-46`) |
| `GET /cargas` | `ultimasCargas` | admin, alcalde, control interno | `hcargas_read` (`16:26-27`); `null` si falta el 16 |

`cuentas` (contrato `contratos/index.ts:264-277`), todas solo admin:

| Ruta | Contrato | Decide además |
|---|---|---|
| `GET` | `lista` | `profiles_read` (`01:346-348`); solo id, correo, nombre, rol, dependencia y estado |
| `POST /acciones` | `gestionar` | la función; entrada cerrada (campos de más → 422); `no-store` |
| `POST /{id}/clave-temporal` | `claveTemporal` | la función; la respuesta lleva una contraseña: `no-store`, no se registra |
| `PATCH /{id}` → 204 | `guardar` | `profiles_upd` (`01:350-351`) + dos barreras del servidor (abajo) |

Barreras de `PATCH /cuentas/{id}` (`modules/cuentas/dominio/modelos.py`, `revisar_cambio`), en la MISMA transacción
que el cambio (`select … for update`):
1. Una cuenta inactiva NO se activa con un cambio directo en `profiles`: hay que usar la acción `activar` de
   `gestion-cuentas`, que la asegura antes (hallazgo L-53, `gestion-cuentas/index.ts:96-122`). La 3.0 ya lo hace así
   (`frontend/src/dominio/cuentas.ts:100-123`); la base no lo impide. → 422.
2. El Super administrador no se quita a sí mismo el rol ni se desactiva. → 422.

Comprobado en la integración: como el repositorio bloquea la fila con `select … for update`, PostgreSQL exige
también la política de UPDATE (`profiles_upd`) para verla; quien no puede cambiar la cuenta (p. ej. Control Interno
llamando al repositorio sin la ruta) recibe «La cuenta no existe.» (404) y nada cambia.

## 4. Tabla de errores de las funciones (`core/funciones_supabase.traducir_respuesta`)

| Respuesta de la función | Respuesta del backend |
|---|---|
| 2xx con un objeto JSON | ese objeto |
| 2xx con `{error}` | 422 `datos_invalidos` con el texto |
| 2xx que no es un objeto JSON | 504 `red` (antes 503; B-55: la función pudo ejecutarse) |
| 400 | 422 `datos_invalidos` con el texto de la función |
| 401 | 401 `credenciales` (con `WWW-Authenticate`) |
| 403 | 403 `sin_permiso` con el texto de la función (o «No tiene permiso para esta operación.») |
| 404 sin `{error}` (la pasarela: función no desplegada) | 503 «La función X no está desplegada en Supabase (ver docs/DESPLIEGUE.md).» |
| 404 con `{error}` | 404 `no_encontrado` |
| 409 | 409 `conflicto` |
| 500 con `{error}` (error de la función) | 502 `otro` con el texto |
| cualquier otra (3xx, 405, 500 sin JSON, 502, 504…) | 504 `red` y una línea de registro con la función y el estado |
| sin respuesta, tiempo agotado, respuesta de más de 1 MiB | 504 `red` |

Topes: tiempo por función (`gestion-cuentas` 30 s, `avisos-planes` 30 s, `resumen-semanal` 60 s, `respaldo` 120 s),
respuesta máxima 1 MiB, textos de error cortados a 500 caracteres, sin seguir redirecciones (el token no viaja a otro
sitio). El token nunca va al registro: `UsuarioFunciones.token` no se imprime (`repr=False`) y la prueba
`test_funciones_supabase.py` revisa que el registro no contenga el token ni la clave.

## 5. Diferencias con la 3.0 (a propósito)

Comprobadas contra lo que hace la 3.0 real con supabase-js 2.118.0 (`backend/tests/unit/paridad_funciones.json`,
generado por `generar_paridad_funciones.mjs`, 14 casos):

1. **Errores de resumen, avisos y respaldo**: la 3.0 muestra «Edge Function returned a non-2xx status code» cuando la
   función responde un error (`frontend/src/datos/supabase/index.ts:136-141`: en un error no-2xx `data` llega vacío y
   se usa `error.message`). El backend devuelve el texto de la función (p. ej. «Ingrese con su código de verificación
   en dos pasos.»). Casos `resumen_faltan_secretos` y `respaldo_sin_aal2`.
2. **«No desplegada» en cuentas**: la 3.0 cambia por «no está desplegada» cualquier mensaje que contenga `not found` o
   `404` (`index.ts:975-977`), lo que puede tapar un mensaje real (p. ej. una cuenta que no existe). El backend solo
   lo dice cuando la pasarela responde 404 sin `{error}`.
3. **`PATCH` de una cuenta inactiva a activa**: la 3.0 por su cuenta guarda con `activo: false` y luego llama a
   `activar`; el backend además lo exige (barrera 1 de la sección 3).
4. **Vista previa con otra forma**: la 3.0 usa la respuesta sin revisarla; el backend responde 504 si no tiene la forma
   de `VistaPreviaAvisos` (`frontend/src/dominio/configuracion.ts:80-87`).

## 6. Pruebas (salida real en el informe del implementador y en el PR)

- Paridad y transporte: `backend/tests/unit/test_funciones_supabase.py` (petición igual a la de la 3.0, tabla de
  traducción, falla cerrada sin token ni rol, servidor HTTP local: cabeceras, sin redirecciones, tope de tamaño y de
  tiempo, registro sin token).
- Reglas y rutas sin base: `backend/tests/unit/test_sistema_cuentas.py`.
- Contrato: `backend/tests/contrato/test_contratos_sistema_cuentas.py`.
- Matriz endpoint × rol: 15 filas nuevas en `backend/tests/permisos/matriz_esperada.py` (sin base y con base).
- Integración con PostgreSQL portátil: `backend/tests/integracion/test_sistema_cuentas_api.py` (las funciones van
  simuladas: `backend/tests/ayudas_funciones.py`, inyectadas en `cliente_api`).

## 7. Por verificar en `control-entes-prueba` (B-43)

1. Qué responde la pasarela de Supabase cuando la función no está desplegada (se supuso 404 sin `{error}`) y cuándo
   manda `x-relay-error`.
2. El tiempo máximo real de cada función (la copia con todas las tablas) frente a los topes de la sección 4.
3. `registrar_error_app` con un usuario real por el backend (fila con su correo).
4. Listado real del depósito `respaldos` (que `metadata.size` llegue en `POST /object/list/respaldos`) y descarga con
   el enlace firmado más `&download=`.
5. Las cuatro funciones con un admin real con `aal2` (y su 403 sin `aal2`), con `CE_FUNCIONES_MODO=supabase`.
6. Que una cuenta auto-registrada (registro hoy cerrado) no pueda activarse por el `PATCH` (barrera 1).
