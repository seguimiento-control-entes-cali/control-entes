# Grupo «planes» listo para encender en el servidor real

Escrito el 29-dic-2026 sobre `main` `d6d7941` (rama `fix/listo-grupo-planes`). Es el paso 9 de
[GUIA_CONEXION_PASO_A_PASO.md](GUIA_CONEXION_PASO_A_PASO.md). Lo que no se pudo comprobar dice «por verificar». Encender el grupo
lo hace Erika con su «sí»: este documento no enciende nada, ni toca Supabase ni Render.

## 1. Estado

| Qué | Estado |
|---|---|
| Pendiente «versión en el PUT del backend antes del grupo de planes» (PR #254) | **Cerrado en esta rama** (sección 2.1) |
| «Ver soporte» de Requerimientos con la misma corrección de pestaña | **Ya estaba cerrado** antes de esta rama: PR #263 (`48669b0`). `PantallaRequerimientos.tsx:126` usa `abrirEnlaceEnPestana` (`frontend/src/shared/lib/pestana.ts:11`), con su prueba `features/requerimientos/VerSoporte.test.tsx` |
| Plan creado ya «Cerrado» con su motivo (script 60) por el servidor | **Corregido en esta rama** (sección 2.2) |
| Resto de operaciones de planes (sección 3) | Con ruta en el servidor y la misma carga que manda la 3.0 |
| Servidor real `control-entes-backend` | Corre `be6c519` (28-dic, CLAUDE.md). **No tiene** estas correcciones hasta un *Manual Deploy* del commit en que se una este PR |
| 3.0 publicada | **No** manda todavía la versión por el servidor hasta publicarla desde ese mismo commit |

**Por qué importa antes de encender.** Con `planes:completo` todo lo que se guarda en planes pasa por el servidor. Antes de esta rama
el servidor recibía la carga pero **no** la versión con que se abrió el formulario: si dos personas editaban el mismo plan, hallazgo o
acción, la segunda pisaba en silencio el cambio de la primera. Directo a Supabase eso ya no pasa desde el PR #254: se avisa y no se
guarda. Encender el grupo sin esto quitaba esa protección a todas las personas a la vez.

## 2. Qué se corrigió

### 2.1 La versión al guardar (ediciones a la vez)

- **La 3.0** (`frontend/src/datos/api/index.ts`, `planes.guardar`): con la versión (`updated_at`) que tenía el plan, el hallazgo o la
  acción al abrir el formulario, el `PUT` la manda en la dirección: `PUT /api/v1/planes/{id}?version=…`,
  `…/hallazgos/{id}?version=…` y `…/acciones/{id}?version=…`. Es la misma regla que el camino directo (`conVersion`, solo plan,
  hallazgo y acción, en `frontend/src/datos/supabase/index.ts`, `guardar`). Sin versión, al crear o en un traslado, no la manda.
- **El servidor** (`backend/src/control_entes/modules/planes/`):
  - `api/rutas.py`: los tres `PUT` aceptan el parámetro opcional `version` (fecha y hora ISO 8601 con zona; mal escrita → 422).
  - `dominio/escrituras.py`: `MENSAJE_CONFLICTO` (texto idéntico al de `frontend/src/datos/contratos/index.ts`; una prueba los
    compara), `TIPOS_CON_VERSION` y `version_para_bd` (sin zona o en un traslado → 422).
  - `infraestructura/escrituras_bd.py`: el `update` lleva al final `and ($n::timestamptz is null or updated_at = $n)`; si no tocó la
    fila, en la misma transacción se lee `updated_at`: distinto = **409** con `MENSAJE_CONFLICTO`; igual = 403 (la política no lo
    deja, como antes); no la ve = 404.
  - `aplicacion/escrituras.py`: «conflicto» → `Conflicto` (409).
- **Qué ve la persona:** el mismo aviso que hoy directo a Supabase («Otra persona cambió este registro después de que usted lo abrió…»).
  La 3.0 recibe el 409 como regla de negocio (`frontend/src/datos/api/cliente.ts`, `clasificar`): lo muestra y **no** lo repite en
  Supabase ni apaga el módulo.
- **Orden de despliegue:** da igual cuál va primero. Un servidor viejo ignora `?version=` (guarda como hoy) y una 3.0 vieja no la
  manda (guarda como hoy). Los dos deben estar al día **antes** de `planes:completo`.

### 2.2 Plan que se crea ya «Cerrado»

La ventana del plan ofrece «Cerrado» también al crear y entonces manda el motivo (`Formularios.tsx:183`, `cierra`, y el selector de
`:347-355`, que solo esconde «En ejecución»). La base lo admite y lo exige también al insertar (`supabase/60_motivo_cierre_y_eliminacion.sql:119`).
El servidor no aceptaba `cierre_motivo` al crear: respondía 422 de contrato, la 3.0 lo tomaba como fallo del servidor, lo hacía en
Supabase y **apagaba planes 5 minutos en esa pestaña**. Ahora `cierre_motivo` es opcional al crear (`dominio/escrituras.py`,
`CREAR_PLAN` y `OPCIONALES_AL_CREAR`; `api/esquemas_escritura.py`, `PlanNuevo`); si no llega, va nulo, que es el valor por defecto
de la columna (60:101).

### 2.3 Pruebas (salidas reales en el equipo, 29-dic-2026)

| Prueba | Resultado |
|---|---|
| `tests/unit/test_planes_escrituras.py`, `tests/contrato/test_contratos_planes_escrituras.py` y `tests/contrato/test_openapi.py` (SQL exacto, versión, conflicto, texto igual al de la 3.0, motivo al crear, `openapi.json` al día) | **119 passed** |
| `tests/integracion/test_planes_escrituras_api.py` contra PostgreSQL 17.12 local, con la lista blanca de SQL encendida | **36 passed in 179.22s** |
| Las mismas pruebas nuevas **sin** la corrección 2.1 | 3 failed: el servidor respondía **200** (pisaba) donde debe responder 409, y aceptaba una versión mal escrita |
| La prueba nueva de 2.2 **sin** la corrección | 1 failed: **422** `extra_forbidden` en `body.cierre_motivo` donde debe responder 201 |
| `tests/unit`, `tests/contrato`, `tests/permisos` (sin base) | Con 2.1: **3625 passed**, 4 skipped, 9 xfailed. Con 2.2: 3625 passed y 1 failed (`test_los_modelos_son_las_columnas_del_dominio[plan]` exigía todo obligatorio al crear; ajustada para admitir solo `cierre_motivo` opcional y repetida: arriba). La batería completa, en GitHub |
| `frontend/pruebas/planes-version-backend.test.ts` (nuevo) | 3 passed; **sin** el cambio de `datos/api/index.ts`, 1 failed |
| `datos-planes-concurrencia`, `datos-api-interruptor`, `datos-planes-escritura` y el nuevo | 47 passed (4 archivos) |
| `ruff check`, `ruff format --check`, `mypy src tests` | sin problemas |
| `tsc -b --noEmit`, `eslint` y Prettier 3.3.3 local en los archivos tocados | sin problemas (GitHub revisa con Prettier 3.10.3) |
| Paridad B-51 (`backend-paridad.yml`, en GitHub) | 3 pasos nuevos: guardar con la versión vigente, con una versión vieja y crear un plan cerrado con motivo. Resultado: en el PR |
| Robot E2E con Supabase local y el servidor con **todos** los grupos en `completo` (`e2e-app-real-local.yml`, modo «con backend») | Resultado: en el PR |

`backend/openapi.json` regenerado: solo agrega el parámetro `version` a los tres `PUT` y `cierre_motivo` al crear un plan (el 409 ya
estaba documentado en esas rutas).

## 3. Revisión de cada operación de planes (paridad con Supabase directo)

Lista de lo que la 3.0 manda por el servidor con el grupo encendido: `ESCRITURAS.planes` en `frontend/src/datos/api/index.ts` y las
lecturas del mismo módulo. Se comparó cada llamada con su ruta del servidor y con la carga que arma la pantalla.

| Operación de la 3.0 | Ruta del servidor | Revisión |
|---|---|---|
| `datos` | `GET /planes/datos` | `v43`, `v51` y `v60` fijos en `true` en el servidor (`api/rutas.py:362-364`); producción tiene los tres scripts |
| `guardar` plan | `POST /planes`, `PUT /planes/{id}` | Columnas de `VentanaPlan` (`Formularios.tsx:155-181`) dentro de `CREAR_PLAN`/`ACTUALIZAR_PLAN`; firmante (43) y motivo del cierre (60) incluidos. **Versión: corregido (2.1). Crear cerrado: corregido (2.2)** |
| `guardar` hallazgo | `POST /planes/hallazgos`, `PUT …/{id}` | `VentanaHallazgo` (`Formularios.tsx:573-582`), análisis de causa (`Formulacion.tsx:323`), evaluación (`Evaluacion.tsx:126-134`), «Asignar dependencia» (`Formularios.tsx:781`). **Versión: corregido** |
| `guardar` acción | `POST /planes/acciones`, `PUT …/{id}` | `VentanaAccion` (`Formularios.tsx:917-932`), calificación (`:1399`), observación (`:1465-1470`), DACI (`SeguimientoDaci.tsx:127`). **Versión: corregido** |
| `guardar` prórroga e informe | `POST`/`PUT /planes/prorrogas`, `/planes/informes` | Cargas de `Norma.tsx:307-318` y `:497-504` = `ProrrogaNueva`/`InformeNuevo` (`api/esquemas_parte4.py:137-193`). Sin versión, igual que Supabase |
| `guardar` traslado | `POST`/`PUT /planes/traslados` | Sin versión, igual que Supabase |
| `eliminar`, `eliminarPlan` con motivo (60) | `POST …/eliminacion` | Mismos roles que el `DELETE`; la base valida el motivo (60 y 65) |
| `reportar` avance con PDF | `POST /planes/acciones/{id}/avances` | Tope del cuerpo 10.551.296 bytes (`openapi.json`), mayor que el límite de 10 MB de la 3.0 (`dominio/planes.ts:785`) |
| `revisar` avance, `enviarFormulacion`, `revisarFormulacion`, `marcarSia`, `resolverProrroga` | `POST …/revision`, `…/envio`, `…/sia`, `…/resolucion` | Rutas presentes; las reglas las pone la base (28, 39, 40, 44) |
| `cargarPlanFirmado` (dos firmas, 51) | `POST /planes/{id}/plan-firmado` | Tope 10.551.296 bytes; ordenador del gasto en el cuerpo |
| `importar` | `POST /planes/importaciones` | Tope 24.641.536 bytes |
| `subirDocumento`, `moverDocumento`, `purgarDocumento`, `contenidoDocumento` | `/planes/documentos…` | Tope 52.494.336 bytes, mayor que los 50 MB de la 3.0 (`dominio/planes-memoria.ts:22`) |
| `inventarioArchivos`, `descargarArchivo`, `buscarInforme`, `papelera`, `restaurar` | `/planes/archivos…`, `/planes/informes/buscar`, `/planes/papelera…` | Rutas presentes |

Corregir requerimiento (62), reabrir (63) y motivos sin espacios (65, en la base) son del grupo **requerimientos**, ya encendido.

**Huecos que quedan (bajos, no corregidos aquí):**

- **H-1 (bajo):** un motivo de más de 1000 caracteres contando los espacios de los bordes. La base quita esos espacios y lo acepta si
  queda en 1000 o menos (60:120-125); el servidor mide antes de quitarlos (`api/esquemas_escritura.py:28`, `Motivo`) y responde 422 de
  contrato: la 3.0 lo hace en Supabase y apaga planes 5 minutos en esa pestaña. La 3.0 pide el motivo con su propio límite (por
  verificar si deja escribir más de 1000). No se pierde nada.
- **H-2 (conocido, `PRUEBA_CARGA_B44.md`):** subir documentos de hasta 50 MB por Render Starter (512 MB): mirar la memoria el día del
  encendido (sección 6).
- **Por verificar:** el robot E2E y la paridad B-51 de esta rama (resultado en el PR).

## 4. Cómo encender (paso 9 de la guía)

Requisitos, en este orden:

1. Este PR validado por otro agente, con GitHub en verde, y unido.
2. **Erika:** Render → `control-entes-backend` → *Manual Deploy* → *Deploy latest commit* (el commit de la unión). **Claude**
   comprueba `/salud` (debe mostrar ese commit), `/salud/lista` (`"base":"ok"`) y `/api/v1/interruptor`
   (`{"grupos":{"lectura":"completo","requerimientos":"completo"}}`).
3. **Claude** publica la 3.0 desde ese mismo commit con `node scripts/publicar-pages.mjs` («PUBLICADO Y VERIFICADO»).
4. La copia de las 11 p. m. de la noche anterior creada y cifrada; Salud del sistema sin errores pendientes.
5. El «sí» de Erika ese día.

**Valor exacto de `CE_GRUPOS_API`** (copiar completo, sin espacios):

```
lectura:completo,requerimientos:completo,planes:completo
```

Recomendación de Claude, igual que con la lectura: si se quiere más prudencia, un día intermedio con
`lectura:completo,requerimientos:completo,planes:solo_lectura` (planes solo lee por el servidor y lo que se guarda sigue directo a
Supabase; la versión que lee el servidor tiene el mismo formato que la de PostgREST, paridad B-51, así que no da avisos falsos). Con
la prueba de esta rama no es obligatorio.

Render → *Environment* → `CE_GRUPOS_API` → el valor → *Save, rebuild, and deploy* (o *Save and deploy*). **Claude** comprueba que el
interruptor muestre exactamente `{"grupos":{"lectura":"completo","requerimientos":"completo","planes":"completo"}}`.

## 5. Cómo volver atrás

- **Solo planes:** `CE_GRUPOS_API` = `lectura:completo,requerimientos:completo` → *Save and deploy*. Cada pestaña lo nota en menos de
  60 s (`frontend/src/datos/api/interruptor.ts:38`) y planes vuelve directo a Supabase.
- **Todo:** dejar `CE_GRUPOS_API` vacía, o *Suspend*.
- **No usar *Rollback*** (devuelve también las variables de ese día). Lo ya guardado no se deshace: queda en la base y en la auditoría.
- Si el servidor se cae, cada pestaña vuelve sola a Supabase y no reintenta planes en 5 minutos.

## 6. Qué mirar en el registro de Render

| Qué | Normal | Investigar | Apagar planes |
|---|---|---|---|
| `GET /api/v1/planes/datos` | 200 (o 304), menos de 1 s | Más de 2 s seguido | — |
| `PUT /api/v1/planes/…?version=…` | 200 | 409 frecuentes de una sola persona (puede ser un dato que se actualiza mientras edita) | — |
| `POST /api/v1/planes/acciones/{id}/avances` | 201 | 413 (archivo más grande que el tope) | — |
| 422 con `errores` (la carga no coincide con el contrato) | 0 | 1: la 3.0 volvió a Supabase y apagó planes en esa pestaña | 3 personas |
| 5xx | 0 | 1 o 2 en el día | 3 en 5 minutos |
| 403 a quien sí tiene permiso | 0 | 1 | 2 personas |
| Memoria (*Metrics*) | Por debajo de 350 MB | 350 MB | 450 MB o un reinicio solo |
| Vueltas a Supabase (`eventos_sistema`, `detalle->>'modulo' = 'planes'`, consulta de la guía §5) | 0 | 1 a 4 | 5 en una hora o de 3 personas |
| Auditoría (pantalla Auditoría → verificar) | Íntegra | — | Un eslabón roto: apagar todo |

## 7. Qué prueba Erika en la 3.0 (por rol)

Regla de siempre: **no crear datos falsos en la base real**. Se abre y se mira; lo que guarda, solo con el primer caso verdadero.
Después de recargar, cada pantalla debe verse igual que antes y en *Configuración → Salud del sistema* no debe salir «volvió a
Supabase».

| Rol | Pantallas y qué mirar |
|---|---|
| Super administrador (Erika) | *Planes de mejoramiento*: la lista y un plan con sus hallazgos, acciones y avances. Abrir «Editar plan» y **cerrar sin guardar**. Abrir un documento del plan (descarga). *Papelera* abre. Si hay una corrección real del plan, guardarla: debe decir «Plan actualizado» |
| Control Interno | Lo mismo que arriba en lectura. Con el primer caso real: validar o devolver una formulación, revisar un avance (ver su PDF), registrar una observación o una prórroga concedida |
| Secretario o enlace de una dependencia | «Mis acciones» y el plan de su dependencia. Con el primer avance real: reportarlo con su PDF; debe quedar **una sola vez** y el PDF abrir. Plan firmado (dos firmas): solo si hay uno real por cargar |
| Alcalde | Ver los planes y el tablero de planes (solo lectura) |

Para comprobar la protección nueva **sin datos falsos**: no hace falta; la prueban las pruebas automáticas (sección 2.3). Si alguna vez
sale el aviso «Otra persona cambió este registro…», es la protección funcionando: cerrar, revisar y volver a hacer el cambio.

## 8. Registro de la ejecución (se llena ese día)

| Fecha y hora | Quién | Qué | Resultado |
|---|---|---|---|
| | | *Manual Deploy* de `control-entes-backend` | |
| | | Publicación de la 3.0 | |
| | | `CE_GRUPOS_API` con planes | |
| | | Prueba de Erika | |
