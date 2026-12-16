# Validación de B-51 (paridad de los dos caminos)

16-dic-2026. Agente distinto del que lo hizo. PR #183, rama `feat/b51-comparador`, al día con `main` (8f05b91: scripts 54 y 42, camino directo corregido del PR #189 y dependencia del hallazgo del PR #190).

**Veredicto: APROBADO CON CORRECCIONES** (aplicadas en la misma rama).

## 1. Estado

| Qué | Resultado |
|---|---|
| Comparación con la rama como venía, más el script 54 | [49748398585](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49748398585): 1.496 comparaciones, 636 iguales, 0 sin explicar |
| Comparación corregida, commit b2dc535 | [49755171389](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49755171389): 1.507 comparaciones, 644 iguales, 863 aceptadas, 0 sin explicar, 0 casos fuera del inventario |
| Comparación con el #189 y el #190, commit 274be3f | [49771959685](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49771959685): 1.520 comparaciones, 651 iguales, 869 aceptadas, 0 sin explicar, 0 fuera del inventario |
| Backend, Frontend 3.0, Secretos y Vulnerabilidades en 274be3f | En verde |

El script 42 está en el repositorio pero no en `supabase/00_instalar_todo.sql`: la comparación **no** lo cubre. Se repite cuando entre.

## 2. Errores hallados y corregidos

| # | Error | Corrección |
|---|---|---|
| 1 | Las reglas decían qué se acepta, pero no **cuántos casos**: un defecto nuevo cabía en una regla vieja (D-01 y T-01 valían para toda operación y perfil; T-08 incluía a alcalde y Control Interno) | `frontend/pruebas/paridad/aceptadas.json`: los casos exactos de cada regla; uno de más o de menos falla |
| 2 | Si el backend dejaba de ocultar el celular, quedaba «igual» al directo y pasaba en verde | Lo detecta el mismo inventario (A-01 «ya no se da») |
| 3 | A-01 aceptaba cualquier texto en lugar del celular | Exige asteriscos y los 4 últimos dígitos del mismo número |
| 4 | La huella SHA-256 de un archivo se trataba como un valor al azar: una huella mala pasaba | Solo varían las huellas de la cadena de auditoría; la de un archivo debe ser idéntica |
| 5 | T-10 aceptaba la falta de `id`, `created_at` o `ok` en cuatro operaciones, también donde la pantalla los usa | Una lista de campos por operación, contrastada con el contrato de la 3.0 |
| 6 | T-05 aceptaba cualquier mensaje en español del backend | Lista de los 13 mensajes |
| 7 | Un archivo descargado se tomaba por «respuesta vacía» | `estaVacio` mira el tamaño |
| 8 | Comprobar la huella (`uso=verificacion`) no se comparaba. En el backend, **cualquier rol** podía recibir así un archivo sin dejar el registro de descargas | Se compara con los 11 perfiles; el backend lo permite solo al Super administrador (403 a los demás), con prueba en `backend/tests/integracion/test_planes_avances_api.py` |
| 9 | El paso «celular que la base no acepta» chocaba antes por el correo repetido y no probaba el celular; al corregirlo se vio que la base sí acepta el número sin 57, igual en los dos caminos | Correo propio y nombre correcto del paso |
| 10 | **Backend:** el plan firmado se subía antes de revisar el plan. Con el nombre del ordenador mal escrito, la base rechazaba y el PDF quedaba suelto: la dependencia no puede borrar en «archivo». Salió al comparar con el directo ya corregido | Revisa estado, ordenador y hallazgos antes de subir (`aplicacion/plan_firmado.py`, `rechazo_seguro`), con pruebas de unidad y contra la base |
| 11 | **Backend:** el borrado definitivo respondía 204 aunque el depósito fallara | Responde 503; la 3.0 repite por Supabase y termina de borrar el archivo. Con prueba |
| 12 | **Backend:** quitar un tema o una revisión no miraba si se quitó | Si sigue ahí, 403. Con prueba. Por la API no se alcanzaba: la ruta ya niega esos roles |
| 13 | **Backend:** crear una acción en un hallazgo ajeno daba un texto engañoso | La misma frase de la 3.0 |
| 14 | La comparación fallaba a veces sin defecto: Storage lee el reloj dos veces y un enlace de 300 s podía salir de 301 | Se admite 1 segundo exacto; 2 ya fallan, con prueba |

Sobre el cierre: el backend **sí** revisa el estado antes de subir el PDF (`modules/requerimientos/aplicacion/casos.py:84-97`: existe, no está
cerrado, ORFEO, fechas y PDF). Solo queda la carrera entre dos personas a la vez, igual que en el directo.

El PR #190 hizo obligatoria la dependencia al crear un hallazgo por el backend. El escenario la envía como la pantalla y compara además cambiarla
(11 perfiles), una que no existe y dejarla vacía: igual en los dos caminos para quien puede hacerlo.

## 3. Defectos puestos a propósito

Rama temporal propia, ya borrada. «Antes» es el comparador como venía ([49749925328](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49749925328));
«después», el corregido ([49752879450](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49752879450), que también trae tres casos de «antes»).

| Defecto | Antes | Después |
|---|---|---|
| Una fila de más en la lista de requerimientos | Detectado | Detectado |
| Omitir `created_at` en la salud del sistema | **Se escapaba** | Detectado |
| No escribir la auditoría de requerimientos (disparador apagado en la base del backend) | Detectado | Detectado |
| Guardar otro asunto (sin las comillas) | Detectado | Detectado |
| Abrir el cierre a todos los roles en la ruta | Detectado | Detectado |
| No registrar la descarga del soporte | Detectado | Detectado |
| Registrar la descarga dos veces | Detectado | Detectado |
| Guardar mal la huella de un documento | **Se escapaba** | Detectado |
| Entregar un documento con un byte menos | Detectado | Detectado |
| Negar el documento a alcalde y Control Interno | Detectado | Detectado |
| Celular completo para secretario y enlace | **Se escapaba** | Detectado |
| Celular oculto con los dígitos equivocados | **Se escapaba** | Detectado |
| Negar la configuración a todos menos al administrador | **Se escapaba** | Detectado |
| Informes vacíos para secretario y enlace | **Se escapaba** | Detectado |
| Rechazar al administrador un guardado sin cambios | **Se escapaba** | Detectado |
| Mensaje con nombres de la base | **Se escapaba** | Detectado |
| Enlace de una hora en lugar de 5 minutos | Detectado | Detectado |
| Purgar un documento sin borrar el archivo | Detectado | Detectado |
| Recortar la observación de una devolución | Detectado | Detectado |
| Responder «hecho» sin marcar el evento | Detectado | Detectado |
| El adaptador envía siempre el mismo canal | Detectado | Detectado |
| Entregar sin registro a cualquier rol | No se comparaba | Detectado |
| No borrar el PDF cuando la base rechaza el cierre | No lo alcanza | No lo alcanza |

22 de 22 detectados en «después». El último no se repitió: el backend valida antes de subir el PDF, así que la base solo rechaza por
una carrera entre dos personas. Lo cubre `backend/tests/unit/test_requerimientos.py:291`. Además se descartó quitar el correo del token: no cambió
nada en la auditoría, así que no servía como defecto.

### Si vuelve un defecto ya corregido

Las reglas D-03, D-04 y A-01 se quitaron, y D-01 y D-02 quedaron en ocho casos exactos. Segunda rama temporal, ya borrada
([49765013774](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49765013774)), con el comparador final:

| Defecto puesto de nuevo | Resultado |
|---|---|
| Ninguno (control) | En verde |
| D-01: no mirar si la base guardó algo | Detectado: 182 casos sin explicar |
| D-01: no mirar si el tema se quitó | Detectado: 5 |
| D-02: no revisar el cierre antes de subir | Detectado: 7 |
| D-02: no revisar el avance antes de subir | Detectado: 5 |
| D-02: no revisar el documento antes de subir | Detectado por el inventario: 2 casos cambian de regla |
| D-03: borrar el archivo aunque la ficha siga | Detectado: 1 |
| D-04: leer solo la primera página de 1.000 | Detectado: 2 |
| Backend: subir el plan firmado sin revisar antes | Detectado: 1 |
| Backend: purgar sin borrar el archivo | Detectado: 1 |

La comparación no simula una caída del depósito: el 503 del borrado definitivo lo cubre `backend/tests/integracion/test_planes_avances_api.py`.

## 4. Revisión de los cambios del backend

| Punto | Conclusión |
|---|---|
| Accesos | No se amplía ninguno. `registrar_descarga` corre con los permisos de quien llama (53, `security invoker`) y entra en la lista de SQL permitido; ninguna ruta abre más roles |
| Registro antes de entregar | Soportes, copias, documentos y archivos del inventario registran primero; si el registro falla, no se entrega (`backend/src/control_entes/core/descargas.py`) |
| Transacciones | El registro va en su propia transacción corta, sin llamadas de red dentro. La configuración se guarda completa o no se guarda |
| Duplicados | Uno por entrega. Si Storage falla después del registro, la app repite la lectura por Supabase y quedan dos filas de una sola entrega: registra de más, nunca de menos |
| Datos en errores | La base solo aporta textos fijos del script 53; los demás errores salen con mensaje propio. El registro técnico de la descarga no lleva la ruta del archivo |
| Error de una función del servidor (502) | Solo los genera el código que llama a esas funciones; una caída de Storage o de un proxy sigue apagando el módulo como antes |

**Límite que sigue:** quien use la API de Storage a mano con su sesión puede descargar sin registro (`supabase/53_registro_descargas.sql`,
«Límite conocido»). El backend no lo empeora.

## 5. Lo que no se tocó

Esta rama no trae cambios en `configuracion.json`, `supabase/` ni `frontend/src/datos/supabase/`. De la 3.0 solo cambian `datos/api/cliente.ts`
y `datos/api/index.ts`, el camino apagado. El flujo `backend-paridad.yml` usa `pull_request`, permiso `contents: read`, no nombra
ningún secreto y no guarda la credencial de la copia.

## 6. Pendiente

- Repetir la comparación cuando el script 42 entre al instalador.
- Lo que B-51 no cubre (`B51_PARIDAD.md` §7): Auth real, Edge Functions reales, red y pantallas.
