# Grupo «sistema y cuentas» listo para encender en el servidor real

Escrito el 2-ene-2027 sobre `main` `5e5faef` (rama `fix/listo-grupo-sistema-cuentas`). Es el paso 10 de
[GUIA_CONEXION_PASO_A_PASO.md](GUIA_CONEXION_PASO_A_PASO.md) (tabla de la línea 350). Lo que no se pudo comprobar dice «por
verificar». Este documento no enciende nada, ni toca Supabase ni Render: encender lo hace Erika con su «sí».

## 1. Estado

| Qué | Estado |
|---|---|
| Rutas del servidor para todo lo que la 3.0 manda en `sistema` y `cuentas` | Presentes, con la misma carga (sección 3) |
| Con qué credencial llama el servidor a las funciones de Supabase | Con el **token de la persona**, nunca con un secreto (sección 3.3). **No hace falta ningún secreto nuevo en Render** |
| Grupo encendido sin las funciones o el almacén conectados | **Corregido en esta rama** (sección 2.1): en producción el servidor ya no arranca así |
| Cambios del servidor entre lo que corre hoy (`2188e82`) y `main` `5e5faef` | **Ninguno** en `backend/`: `git diff --stat 2188e82..origin/main -- backend/` no muestra archivos. Los 29 archivos que cambiaron son del frontend, documentos y paquetes |
| Servidor real `control-entes-backend` | Corre `2188e82` (CLAUDE.md, 1-ene-2027). Necesita un *Manual Deploy* del commit en que se una este PR (por la corrección 2.1) |
| 3.0 publicada | No necesita publicarse de nuevo por este grupo: esta rama no cambia el frontend |

## 2. Qué se corrigió

### 2.1 El grupo no puede quedar «encendido a medias»

El grupo 4 usa dos conexiones del servidor que vienen **apagadas por defecto**:

- `CE_FUNCIONES_MODO`: sin `supabase`, toda llamada a una función de Supabase responde 503 «red»
  (`backend/src/control_entes/core/funciones.py`, `FuncionesNoConectadas`). La usan «Crear copia ahora», «Enviar prueba» del
  resumen, las dos vistas previas de avisos, invitar/activar/desactivar/reenviar enlace y la clave temporal.
- `CE_ALMACEN_MODO`: sin `supabase`, la lista de copias guardadas y su descarga responden 503 (`core/almacen.py`).

Antes de esta rama, encender `sistema_cuentas` con alguna de las dos apagada **arrancaba sin aviso**. La 3.0 recibía el 503
«red», lo tomaba como «el servidor no la atendió» (`frontend/src/datos/api/cliente.ts:124-127`), la repetía en Supabase y
**apagaba sistema y cuentas 5 minutos en esa pestaña** (`frontend/src/datos/api/combinar.ts:55-65`, `interruptor.ts:40`). Nada se
dañaba, pero el grupo parecía encendido sin estarlo y Salud del sistema se llenaba de «volvió a Supabase».

Ahora, en **producción**, `CE_GRUPOS_API` con `sistema_cuentas` (en `completo` o `solo_lectura`) exige `CE_FUNCIONES_MODO=supabase`
y `CE_ALMACEN_MODO=supabase`; si falta una, el servidor nuevo no arranca y Render mantiene el anterior
(`backend/src/control_entes/core/config.py`, `_problemas_del_grupo_sistema_cuentas`). No cambia nada para los grupos 1 a 3 ni
para los entornos de prueba y ensayo (ahí se encienden los cuatro grupos sin funciones reales, p. ej.
`backend/tests/contrato/test_monitor_procesos.py:56`).

Pruebas nuevas en `backend/tests/contrato/test_interruptor.py` (sección 7).

## 3. Revisión de cada operación (paridad con Supabase directo)

Operaciones que la 3.0 manda por el servidor con el grupo encendido: `datosApi().sistema` y `datosApi().cuentas`
(`frontend/src/datos/api/index.ts:309-371`). Las que escriben están en `ESCRITURAS` (`index.ts:70-71`); con `solo_lectura` esas
siguen directo a Supabase (`combinar.ts:49-50`).

### 3.1 Sistema (`backend/src/control_entes/modules/sistema/api/rutas.py`)

| Operación de la 3.0 | Ruta | Quién | Cómo lo hace el servidor | Hoy directo a Supabase (`frontend/src/datos/supabase/index.ts`) |
|---|---|---|---|---|
| `general` | `GET /sistema/configuracion` (`rutas.py:267`) | cualquier rol | `select c.*` de `config` con la identidad de la persona; solo las columnas que la 3.0 conoce, incluidas las de los scripts 43, 66, 68 y 72 (`sistema/dominio/modelos.py:24-48`) | `select('*')` de `config` (`:1279-1288`) |
| `guardar` | `PATCH /sistema/configuracion` (`:279`) | admin | Una sentencia fija por tarjeta (`repositorio_bd.py`), una fila de auditoría por tarjeta | `update` de `config` (`:1290-1292`) |
| `registrarError` | `POST /sistema/errores` (`:307`) | toda sesión | `registrar_error_app` (20 por hora en la base); si el servidor falla se repite en Supabase sin daño (`index.ts` de la api, `repetible`) | `rpc('registrar_error_app')` (`:1276-1278`) |
| `probarResumen` | `POST /sistema/resumen/prueba` (`:323`) | admin | Función `resumen-semanal` con `{prueba:true}`; una por persona cada 30 s; error del correo → 502 con su texto, que la 3.0 muestra sin repetir (`cliente.ts:128-130`) | `functions.invoke('resumen-semanal')` (`:1293-1299`) |
| `vistaPreviaAvisos` | `GET /sistema/avisos/vista-previa` (`:341`) | admin | Función `avisos-planes` con `{vista_previa:true}`; no envía nada | igual (`:1300-1302`) |
| `vistaPreviaAvisosRequerimientos` | `GET /sistema/avisos-requerimientos/vista-previa` (`:363`) | admin | Función `avisos-requerimientos` con `{vista_previa:true}`; pasa también los campos de los scripts 68, 69 y 72 solo si la función los da (`:381-407`). No pasa `error_respondidos`, que la 3.0 no usa (búsqueda sin resultados en `frontend/src`) | igual (`:1303-1307`) |
| `crearRespaldo` | `POST /sistema/respaldos` (`:410`) | admin | Función `respaldo` (copia manual); una por persona cada 60 s; hasta 120 s (`core/funciones_supabase.py:56-62`) | `functions.invoke('respaldo')` (`:1320-1323`) |
| `respaldos` | `GET /sistema/respaldos` (`:429`) | admin | Lista del depósito `respaldos` con el token de la persona (necesita `CE_ALMACEN_MODO`) | `storage.list` (`:1308-1319`) |
| `urlRespaldo` | `GET /sistema/respaldos/{nombre}/enlace` (`:442`) | admin | Primero `registrar_descarga` (script 53); enlace de 2 minutos, `Cache-Control: no-store` | igual (`:1324-1332`) |
| `eventos`, `marcarRevisado` | `GET /sistema/eventos`, `PATCH /sistema/eventos/{id}` (`:461`, `:483`) | admin | Los 20 errores y avisos sin revisar; solo marcar como revisado | igual (`:1333-1347`); políticas `eventos_leer` y `eventos_revisar` (`supabase/17_respaldos_y_monitoreo.sql:38-43`) |
| `ultimasCargas` | `GET /sistema/cargas` (`:499`) | admin, alcalde, control interno | Las 5 últimas; sin permiso, lista vacía como Supabase (`api/index.ts`, `sinPermiso`) | igual (`:1348-1355`) |

Los roles de cada ruta son los mismos que deciden las políticas de la base: `config_read` pide cualquier rol y `config_write`
admin (`supabase/00_instalar_todo.sql:350-351`); `respaldos_leer` y `eventos_*` admin (17:22-23, :38-43). El servidor filtra antes
y la base vuelve a decidir con la identidad de la persona.

### 3.2 Cuentas (`backend/src/control_entes/modules/cuentas/api/rutas.py`)

Las cuatro rutas son solo del Super administrador (`rutas.py:95`, `:107`, `:124`, `:140`, `acceso_roles(Rol.ADMIN)`); además la
función `gestion-cuentas` exige admin activo con el código de dos pasos (`supabase/functions/gestion-cuentas/index.ts:76-82`).

| Operación de la 3.0 | Ruta | Cómo lo hace el servidor | Hoy directo a Supabase |
|---|---|---|---|
| `lista` | `GET /cuentas` | Las 6 columnas del contrato de `profiles` por correo (nunca el celular) | `select('*')` de `profiles` (`:1358-1369`) |
| `gestionar(accion, datos)` | `POST /cuentas/acciones` | Reenvía `{accion, ...datos}` a `gestion-cuentas`; solo admite `id`, `correo`, `nombre`, `rol`, `dependencia` y las 7 acciones (`cuentas/dominio/modelos.py:23-25`), que son las que manda la pantalla (`PantallaCuentas.tsx:81-87`, `:179-184`, `:455-460`, `:570-640`; `dominio/cuentas.ts:139-142`) | `functions.invoke('gestion-cuentas')` (`:1370-1390`) |
| `claveTemporal(id)` | `POST /cuentas/{id}/clave-temporal` | Reenvía `{accion:'clave_temporal', id}`; la clave va en la respuesta con `Cache-Control: no-store` y no se guarda ni se registra (`gestion_cuentas.py`) | igual (`:1391-1413`) |
| `guardar` (Otras cuentas) | `PATCH /cuentas/{id}` | En una transacción: lee el estado, aplica dos barreras y guarda rol, dependencia y estado (`repositorio_bd.py`). Barreras: una cuenta inactiva no se activa por aquí (pasa por «activar»), y el Super administrador no se quita a sí mismo el rol ni se desactiva (`modelos.py:77-83`) | `update` de `profiles` (`:1414-1416`) |

La 3.0 ya cumple esas barreras por su cuenta: `guardarOtraCuenta` guarda sin cambiar el estado y luego llama a `activar` o
`desactivar` (`frontend/src/dominio/cuentas.ts:122-155`).

### 3.3 Credencial: el token de la persona, sin secretos nuevos

El servidor **no recibe** la llave de servicio (la configuración la rechaza, `core/config.py`, `_problemas_de_claves_secretas`).
Llama a `POST <CE_SUPABASE_URL>/functions/v1/<función>` con `apikey` = la clave **publicable** y `Authorization: Bearer <token de la
persona>`, los mismos bytes que manda hoy la 3.0 (`core/funciones_supabase.py:168-177`; prueba de paridad
`backend/tests/unit/test_funciones_supabase.py`). Nunca manda `x-cron-clave` (`core/funciones.py`, docstring). Solo admite las cinco
funciones del repositorio (`funciones.py`, `FUNCIONES_PERMITIDAS`). Las funciones no dependen del origen de la petición
(`Access-Control-Allow-Origin: *`, `gestion-cuentas/index.ts:28`; la dirección de los enlaces del correo sale de su secreto
`SITIO_URL`, `:70`, que no cambia).

**Variables en Render:** solo `CE_GRUPOS_API` cambia. `CE_FUNCIONES_MODO=supabase`, `CE_ALMACEN_MODO=supabase`, `CE_SUPABASE_URL`
y `CE_SUPABASE_CLAVE_PUBLICABLE` ya están en la tabla del paso 5 de la guía (`GUIA_CONEXION_PASO_A_PASO.md:204-214`). Que estén
puestas en el servidor real: **por verificar** (Erika las mira en *Environment*; con la corrección 2.1, si falta alguna el
despliegue falla a la vista y no se enciende nada).

### 3.4 Errores y vuelta sola a Supabase

Cómo traduce el servidor la respuesta de una función (`core/funciones_supabase.py:95-145`) y qué hace la 3.0
(`cliente.ts:117-135`, `combinar.ts:51-66`):

| La función responde | El servidor responde | La 3.0 |
|---|---|---|
| 200 con el resultado | 200 | Igual que hoy |
| 400 o 200 con `{error}` (p. ej. «correo no es @cali.gov.co») | 422 sin lista de campos | Muestra el texto. No repite |
| 401 (sesión no válida; las cinco lo dicen antes de hacer nada: `gestion-cuentas/index.ts:76`, `respaldo/index.ts:99`…) | 401 | Lo repite en Supabase: seguro, la función no hizo nada |
| 403 (no es admin o falta el código de dos pasos) | 403 con el texto | Muestra el texto |
| 404 con texto / 409 | 404 / 409 con el texto | Muestra el texto |
| 404 sin texto (función no desplegada) | 503 «red» | Lo repite en Supabase y apaga el módulo 5 min en la pestaña |
| 500 con texto (p. ej. faltan los secretos SMTP) | 502 «otro» | Muestra el texto. No repite |
| Sin respuesta, tiempo agotado, otra forma | 504 «red» | Lectura (vistas previas): la repite en Supabase. Escritura (invitar, copia, clave): **no** la repite y dice «No se pudo confirmar… revise si el cambio aparece antes de repetirlo» (`combinar.ts:25-27`). Así no salen dos invitaciones, dos copias ni dos correos |
| El servidor de Render no responde | — | Igual que la fila anterior; el módulo vuelve a Supabase en esa pestaña |

Topes de tiempo del servidor por función: `gestion-cuentas` 30 s, `resumen-semanal` 60 s, avisos 30 s, `respaldo` 120 s
(`funciones_supabase.py:56-62`). La 3.0 espera hasta 120 s al guardar (`cliente.ts:90`). **Por verificar:** el tiempo real de la
copia en el servidor (la copia del 1-ene-2027 tenía 475 KB; lo normal es que tarde segundos) y el límite de tiempo de las Edge
Functions del plan gratuito.

### 3.5 Qué pasa con las acciones reales

Pasar por el servidor **no cambia lo que hace cada acción**: la hace la misma función de Supabase, con la misma persona. Invitar y
«Activar e invitar» envían el correo de invitación de Supabase; «Reenviar enlace» envía el de contraseña; activar una cuenta que no
nació por invitación le reinicia la contraseña y le envía el enlace; desactivar bloquea el ingreso en Auth; la clave temporal se
entrega en persona; «Enviar prueba» manda el resumen a quien lo pide; «Crear copia ahora» crea una copia cifrada real. Todo queda en
la auditoría y en `cuentas_eventos` igual que hoy. **Por eso no se prueban el día del encendido** (guía, línea 363).

### 3.6 Huecos que quedan (bajos, no corregidos aquí)

- **H-1 (bajo):** una cuenta sin perfil activo que abra una pantalla que lea `general` (p. ej. la carta de planes,
  `features/planes/Oficio.tsx:184`). Por Supabase recibe la configuración por defecto (0 filas, `supabase/index.ts:1281-1285`); por el
  servidor, el rechazo del acceso (`acceso_cualquier_rol`). Una cuenta inactiva no llega a esas pantallas; por verificar si hay algún
  caso real.
- **H-2 (conocido, B-37 §5):** los textos de error de resumen, avisos y copia son **mejores** por el servidor (el texto de la función) que
  directo («Edge Function returned a non-2xx status code»). Es una diferencia a propósito.
- **Por verificar en el servidor real:** la primera invitación o activación real después del encendido (debe quedar una sola vez) y la
  lista de copias en Configuración.

## 4. Pasos para Erika en Render

Requisitos, en este orden:

1. Este PR validado por otro agente, con GitHub en verde, y unido.
2. La copia de las 11 p. m. de la noche anterior creada y cifrada (Configuración → Copias de seguridad) y Salud del sistema sin errores pendientes.
3. El «sí» de Erika ese día. Fuera de las horas de más uso.

Pasos:

1. Render → `control-entes-backend` → *Environment*. Mirar que existan, con estos valores exactos (no se cambian, solo se miran):
   - `CE_FUNCIONES_MODO` = `supabase`
   - `CE_ALMACEN_MODO` = `supabase`
   - `CE_SUPABASE_URL` = `https://xnerfqmjgunqddpwpoep.supabase.co`
   - `CE_SUPABASE_CLAVE_PUBLICABLE` = la que empieza por `sb_publishable_`

   Si falta alguna, **no seguir**: avisar a Claude.
2. *Manual Deploy* → *Deploy latest commit*. **Claude** comprueba `/salud` (debe mostrar el commit de la unión), `/salud/lista`
   (`"base":"ok"`) y `/api/v1/interruptor` (debe seguir en
   `{"grupos":{"lectura":"completo","requerimientos":"completo","planes":"completo"}}`).
3. *Environment* → `CE_GRUPOS_API` → pegar este valor completo, sin espacios:

   ```
   lectura:completo,requerimientos:completo,planes:completo,sistema_cuentas:completo
   ```

   → *Save, rebuild, and deploy*.
4. **Claude** comprueba que el interruptor muestre exactamente
   `{"grupos":{"lectura":"completo","requerimientos":"completo","planes":"completo","sistema_cuentas":"completo"}}` y que
   `/api/v1/cuentas` y `/api/v1/sistema/configuracion` sin sesión respondan 401. Si el despliegue falla con «Con sistema_cuentas en
   CE_GRUPOS_API hace falta…», Render sigue con el anterior (grupos 1 a 3): falta la variable que dice el mensaje.
   En ese caso, **volver a poner enseguida** `CE_GRUPOS_API` = `lectura:completo,requerimientos:completo,planes:completo`
   (*Save, rebuild, and deploy*): el valor con `sistema_cuentas` queda guardado en *Environment* aunque el despliegue falle, y
   cualquier despliegue posterior volvería a fallar hasta quitarlo (validador del PR #296; si un reinicio de la instancia en
   marcha toma ese valor: por verificar).

No hace falta ningún secreto nuevo (sección 3.3).

## 5. Qué probar después (solo abrir, sin acciones reales)

Después de recargar la aplicación (cada pestaña lee el interruptor cada 60 s, `interruptor.ts:38`):

| Pantalla | Qué mirar |
|---|---|
| *Configuración* | Carga igual que antes: días del semáforo, correo disciplinario, firmante de planes, resumen, avisos de planes, avisos de requerimientos con Hervin en la copia y «Enviar también a las dependencias» apagada. **No tocar «Guardar».** |
| *Configuración → Copias de seguridad* | Sale la lista de copias con la de anoche. Descargar una copia es opcional (queda anotado en `descargas`, es una descarga real) |
| *Configuración → Salud del sistema* | Carga; no sale «volvió a Supabase». **No** marcar nada como revisado |
| *Configuración → «Ver qué se enviaría hoy»* (avisos de requerimientos y de planes) | Se puede: es una vista previa y no envía nada (`{vista_previa:true}`, `supabase/functions/avisos-requerimientos/index.ts:220`) |
| *Gestión de cuentas* | Carga la lista de dependencias y cuentas y «Otras cuentas», igual que antes. **No** invitar, activar, desactivar, reenviar enlace, pedir clave temporal, cambiar titular ni guardar |
| *Alcalde o Control Interno* (si alguien entra) | En Configuración ve las últimas cargas del Excel como antes |

No probar «Enviar prueba», «Crear copia ahora» ni nada de cuentas: son acciones reales (un correo enviado no se recoge). Se comprueban
con el primer caso verdadero: debe quedar **una sola vez**.

En el registro de Render, tras abrir: `GET /api/v1/sistema/configuracion`, `/sistema/respaldos`, `/sistema/eventos` y
`GET /api/v1/cuentas` con 200.

## 6. Cómo volver atrás

- **Solo este grupo:** `CE_GRUPOS_API` = `lectura:completo,requerimientos:completo,planes:completo` → *Save and deploy*. En menos de 60 s
  cada pestaña vuelve a Supabase directo para Configuración y cuentas.
- **Todo:** dejar `CE_GRUPOS_API` vacía, o *Suspend*.
- **No usar *Rollback*** (devuelve también las variables de ese día). Lo ya hecho no se deshace: una invitación enviada queda enviada.
- Si el servidor se cae, cada pestaña vuelve sola a Supabase y no reintenta ese módulo en 5 minutos.

## 7. Pruebas (salidas reales en el equipo, 2-ene-2027)

| Prueba | Resultado |
|---|---|
| `backend/tests/contrato/test_interruptor.py` (10 casos nuevos del grupo 4 + los de antes) | **22 passed in 2.11s** |
| Las mismas **sin** la corrección 2.1 (la línea que agrega los problemas, desactivada a mano y restaurada) | **8 failed, 14 passed**: los 8 casos de producción sin funciones o sin almacén arrancaban |
| `uv run pytest` completo (sin base: las de integración se omiten sin `CE_PG_ADMIN_URL`) | **3697 passed, 887 skipped, 9 xfailed in 843.42s** |
| `ruff check`, `ruff format --check`, `mypy`, `lint-imports` (4 kept, 0 broken), `openapi --revisar` | sin problemas; «openapi.json está al día» (la corrección no cambia rutas) |
| `frontend/`: `npm run verificar` | Primera pasada: tipos de la base, huella, formato, tipos y lint bien; **4 pruebas fallaron en 3 archivos** (una de ellas `src/app/Mando.test.tsx:57`, espera de `findByText` con el portátil cargado: los demás nombres se cortaron en la salida). Esta rama no cambia el frontend. Repetida la batería de pruebas sola (`npx vitest run`): **150 archivos, 993 passed**. `npm run build`: termina (genera `dist/sw.js`) |
| Raíz: `npm run formato:revisar` | «All matched files use Prettier code style!» |
| Raíz: `npm run lint` | sin errores |
| Raíz: `npm test` | «Todas las pruebas pasaron en UTC y America/Bogota.» (salida 0; las de PGlite se omiten sin `CE_PGLITE`) |
| Robot E2E con Supabase local y **los cuatro grupos en completo** (`tests/e2e/app-real/backend-local.mjs:77-80`; cuentas: desactivar y activar por `/cuentas/acciones`, `trafico.mjs:46-47`) | Última corrida en GitHub: 52664327677 (30-dic, rama del grupo 3, success). Con esta rama: run 53271083992 sobre 9db648b, success (comprobado por el validador con la API de GitHub). Corre con `CE_ENTORNO=prueba` (`backend-local.mjs:73`), así que no ejerce la regla de producción de la sección 2.1; esa la cubren las pruebas de contrato |

## 8. Registro de la ejecución (se llena ese día)

| Fecha y hora | Quién | Qué | Resultado |
|---|---|---|---|
| | | Variables revisadas en *Environment* | |
| | | *Manual Deploy* de `control-entes-backend` | |
| | | `CE_GRUPOS_API` con `sistema_cuentas:completo` | |
| | | Prueba de Erika (solo abrir) | |
