# B-51 · Paridad de los dos caminos de la 3.0

La 3.0 puede guardar y leer por dos caminos: **directo a Supabase** (`frontend/src/datos/supabase`, el de hoy) y **por el
backend** (`frontend/src/datos/api`, apagado). Este programa hace cada operación por los dos, con cada perfil, y compara
la respuesta y lo que quedó en la base. Falla si aparece una diferencia que no esté escrita en este documento.

No enciende nada: no toca Supabase, Render ni `configuracion.json`, y no usa secretos ni datos reales.

## 1. Resultado

Corrida de referencia: [Actions 49771959685](https://github.com/seguimiento-control-entes-cali/control-entes/actions/runs/49771959685), 16-dic-2026.

**1.520 comparaciones: 0 diferencias sin explicar.** Todos los métodos de `datos/api` probados; ningún paso se quedó solo en rechazos
(salvo `probarResumen`, cuyo doble simula a propósito el fallo del correo).

| Grupo | Comparaciones | Cambiaron la base | Iguales | Aceptadas (§4) | Defecto del camino de hoy (§4) | Abiertas (§5) |
|---|---|---|---|---|---|---|
| Lectura | 549 | 42 | 300 | 249 | 0 | 0 |
| Requerimientos | 172 | 32 | 66 | 103 | 3 | 0 |
| Planes | 558 | 101 | 216 | 337 | 5 | 0 |
| Sistema y cuentas | 241 | 21 | 69 | 172 | 0 | 0 |

En lo que cada rol **sí puede hacer**, los dos caminos guardan lo mismo: mismas filas, auditoría y archivos. Las
diferencias están en los rechazos, en campos que ninguna pantalla usa y en el celular oculto (T-17).

## 2. Cómo funciona

| Pieza | Qué es |
|---|---|
| Dos bases gemelas | PostgreSQL 17.12 del propio runner de GitHub, instaladas con `supabase/00_instalar_todo.sql`, el script 37 y la misma semilla ficticia (`backend/tests/paridad/semilla.sql`) |
| Camino directo | El código de la 3.0 → PostgREST v14.18 y Storage v1.98.7, los servicios reales de Supabase en contenedor fijado por huella (`backend/tests/paridad/ejecutar.py:42-45`) |
| Camino del backend | El código de la 3.0 → el backend FastAPI, conectado como `ce_app` → otro Storage real |
| Escenario | `frontend/pruebas/paridad/escenario.ts`: todas las lecturas al empezar y al terminar, y cada escritura intentada por 11 perfiles, del que menos puede al que más |
| Perfiles | Inactiva, sin dependencia, administrador y alcalde sin segundo factor, enlace y secretario de las dependencias A y B, alcalde, Control Interno y Super administrador |
| «Hoy» fijo | Antes de los datos, el molde deja `public.hoy_colombia()` en una fecha constante (la de Colombia al armar el molde, o `CE_PARIDAD_HOY`, AAAA-MM-DD) y las dos gemelas la heredan (`fijar_hoy` en `backend/tests/paridad/bases.py`). Sin esto, una corrida que cruzaba la medianoche de Colombia (05:00 UTC) daba `hoy` y `ret` distintos en `historico.radicados`, porque cada camino pedía la fecha en su propio instante (H-1 de `docs/backend/VALIDACION_PR_266.md` (repositorio privado control-entes-documentos) §8; prueba en `backend/tests/integracion/test_paridad_hoy_fijo.py`). Solo afecta a estas bases desechables |
| Efecto | Después de cada paso se leen las filas nuevas, cambiadas y borradas de **todas** las tablas, la auditoría y las fichas del Storage en las dos bases (`backend/tests/paridad/bases.py`) |

Se usan bases gemelas y no `control-entes-prueba` porque comparar escrituras exige partir del mismo estado en los dos lados
y poder repetirlo; un proyecto compartido no lo permite sin borrar datos. La conexión real del backend con
`control-entes-prueba` la comprueba B-43.

El programa también falla si algún método de `datos/api` queda sin probar o si un paso intentado con varios perfiles no lo
logró ninguno (sería comparar solo rechazos).

### Cómo correrlo

GitHub → Actions → «Backend · paridad de los dos caminos (B-51)» → Run workflow. También corre en los PR que cambian
`backend/`, `frontend/src/datos/`, el escenario o el instalador. Dura unos 4 minutos y **no** es una comprobación obligatoria
de `main`. El resumen sale en la página de la corrida y el detalle en el artefacto `paridad-b51`.

En un equipo con Docker y PostgreSQL: `CE_PG_ADMIN_URL=… uv run python -m tests.paridad.ejecutar` desde `backend/`.

## 3. Qué se compara y cómo

La comparación es **exacta** (`frontend/pruebas/paridad/comparar.ts`): `null`, vacío y ausente son distintos, `1.5` no es
`"1.5"` y el orden cuenta. Lo único que no puede ser igual es lo que cada camino genera al escribir; no se ignora, se revisa así:

| Valor | Qué se exige |
|---|---|
| Identificadores y huellas de la cadena de auditoría | Siempre la misma pareja: si un registro apunta a otro, en el otro lado debe apuntar a su pareja |
| Huella de un archivo (SHA-256) | Idéntica: es el mismo archivo en los dos lados |
| Cadena de auditoría (`prev_hash`) | Sigue de la última huella de su propia base |
| Horas de la corrida | Mismo formato y dentro de la corrida; las demás, el mismo texto (AD-33) |
| Hora en el nombre de los archivos | Dentro de la corrida; el resto del nombre, idéntico |
| Enlaces firmados | Mismo archivo y misma duración (se admite 1 segundo: Storage lee el reloj dos veces) |
| Filas empatadas en el campo por el que ordena la consulta | El orden entre ellas no cuenta (lo da un identificador al azar) |

Las pruebas del comparador están en `frontend/pruebas/paridad-comparador.test.ts`.

## 4. Diferencias aceptadas

Están escritas como reglas estrictas en `frontend/pruebas/paridad/tolerancias.ts`: operación, tipo y texto o campo exactos.

Los casos que cubre cada regla (operación, detalle y perfil) están además en `frontend/pruebas/paridad/aceptadas.json`. **Un caso
de más o de menos hace fallar la comparación**: de más, porque un defecto nuevo puede caber en una regla vieja; de menos, porque el
backend pudo dejar de hacer algo decidido (p. ej. ocultar el celular) y quedar «igual» al directo. Si el cambio es intencional, se
copia el campo `aceptadas` del artefacto `paridad-b51` en ese archivo, y la diferencia queda a la vista en el PR.

| Regla | Qué cambia | Por qué se acepta |
|---|---|---|
| T-01 | Los dos niegan el permiso con otra frase | Mismo resultado |
| T-02 | Sin permiso, el directo muestra una lista vacía; el backend dice que no hay permiso | La pantalla no muestra datos en ninguno de los dos |
| T-03 | Archivo ajeno o inexistente: los dos lo niegan | El backend no revela si el archivo existe |
| T-04 | Funciones del servidor sin permiso: las niega la función (directo) o el backend antes de llamarla | Mismo resultado |
| T-05, T-06 | El directo muestra el error de PostgreSQL en inglés; el backend, la razón en español | Mejora el mensaje |
| T-07 | Canal o tipo de documento inventado: lo rechaza la base o el contrato (422) | Ninguna pantalla ofrece ese valor |
| T-08, T-09 | El directo entrega «lo propio» a quien no tiene la pantalla o no terminó de ingresar; el backend lo niega | Actividad, Cuentas y Configuración no están en su menú (`frontend/src/dominio/menu.ts`) |
| T-10, T-11 | Campos de más del `select *` del directo; `cerradaApp: false` que solo manda el backend | El contrato de la 3.0 no los declara o los lee como falso |
| T-12 | Leer un archivo solo para comprobar su huella (no queda como descarga): el backend lo permite solo al Super administrador | Es el único que tiene esa pantalla (Configuración, `frontend/src/dominio/menu.ts`) |

| T-13, T-14, T-18 | Registro ajeno, inexistente o de otro rol: los dos avisan que no se guardó, con otra frase o código | Mismo resultado |
| T-15 | Quien no tiene permiso lo intenta sobre algo ya cerrado o ya reportado: el directo dice el estado; el backend, el permiso | Mismo resultado |
| T-16 | Cuenta inactiva o sin segundo factor que quita un tema o una revisión: el directo no avisa; el backend sí | No cambia nada y sin ingreso completo no hay pantalla |
| T-17 | Celular completo en el directo y `********5566` en el backend, para secretario y enlace | Es la decisión de la entidad. La 3.0 muestra el número oculto y nunca lo guarda (`frontend/src/dominio/celular-oculto.test.ts`) |

### Lo que el camino de hoy todavía hace distinto

| Regla | Qué hace la 3.0 directa | Alcance |
|---|---|---|
| D-01 | Eliminar un plan que ya no existe responde «hecho»; el backend dice que no existe | `pm_eliminar_plan` no avisa. No queda nada por borrar |
| D-02 | Si el cierre o el avance se rechaza por el número ORFEO, la fecha o la descripción, o Control Interno carga el plan firmado, el PDF ya subido queda suelto | Solo si alguien se salta la pantalla, que revisa esos datos antes (`frontend/src/dominio/requerimientos.ts:193-195`, `planes.ts:721-725`) y no ofrece esa carga a Control Interno (`plan-firmado.ts`) |

Los demás defectos del camino directo (avisar lo que la base no guardó, PDF sueltos, borrado definitivo fuera de la papelera y tope de
1.000 filas) están corregidos y **no tienen regla: si vuelven, la comparación falla**.

## 5. Abiertas: antes de encender el grupo

Ninguna.

## 6. Defectos encontrados y corregidos en el backend y en su adaptador

| Defecto | Corrección |
|---|---|
| El backend entregaba soportes, copias y documentos **sin dejar el registro de descargas** del script 53; el directo sí lo deja | `backend/src/control_entes/core/descargas.py`: registra antes de entregar; si no se puede registrar, no entrega |
| Al descargar el archivo documental completo, un error cualquiera se marcaba como «FALTA» y la verificación de huellas contaba como descarga | `frontend/src/datos/api/index.ts` (`descargarArchivo`) y parámetro `uso` en la ruta del backend |
| Guardar una tarjeta de Configuración dejaba una fila de auditoría por campo; el directo deja una | `backend/src/control_entes/modules/sistema/infraestructura/repositorio_bd.py:51-64` |
| Si fallaba una función del servidor (p. ej. el correo del resumen), la app perdía el motivo y apagaba el módulo | `frontend/src/datos/api/cliente.ts:87-89` |
| El plan firmado se subía antes de revisar el plan: un rechazo (ordenador del gasto mal escrito, plan ya suscrito, hallazgos sin validar) dejaba el PDF suelto, que la dependencia no puede borrar | `backend/src/control_entes/modules/planes/aplicacion/plan_firmado.py` (`rechazo_seguro`): revisa antes de subir |
| El borrado definitivo respondía «hecho» aunque el depósito fallara, y el archivo quedaba | Responde 503 y la 3.0 termina de borrarlo por Supabase (`backend/src/control_entes/modules/planes/infraestructura/archivos_almacen.py`, `borrar_purgado`) |
| Quitar un tema o una revisión no comprobaba si se quitó | `backend/src/control_entes/modules/cruces/infraestructura/repositorio_bd.py`: 403 si sigue ahí |
| Crear una acción en un hallazgo ajeno decía que «no corresponde al plan» | La misma frase clara de la 3.0 (`backend/src/control_entes/modules/planes/infraestructura/escrituras_bd.py`) |
| Sin permiso, «últimas cargas» decía que faltaba un script | `frontend/src/datos/api/index.ts` (`ultimasCargas`) |

## 7. Qué NO cubre

- **Auth real**: los tokens son ficticios, firmados con una clave creada en la corrida. Ingreso, segundo factor, vencimiento y
  renovación no se prueban aquí.
- **Edge Functions reales** (`gestion-cuentas`, `respaldo`, `resumen-semanal`, `avisos-planes`): son dobles con respuestas
  fijas. Se compara lo que cada camino les envía y cómo traduce la respuesta, no lo que hacen.
- **Storage sobre S3**: se usa el servicio real, con disco local.
- **Red**: conexión por el pooler, latencia, CORS y proxy.
- **Los proyectos de Supabase**: no se tocó `control-entes-prueba` ni producción; que usen las mismas versiones de PostgREST y
  Storage está por verificar.
- **Datos reales y pantallas**: se compara la capa de datos, no lo que pinta cada pantalla.
- **El reloj del runner**: «hoy» de la base está fijo (§2), pero la ruta de un documento de planes lleva el AÑO del reloj de
  cada proceso (`frontend/src/datos/supabase/index.ts:1079`; `backend/src/control_entes/modules/planes/aplicacion/avances_documentos.py:150-151`).
  Una corrida que cruce justo la medianoche del 31 de diciembre al 1 de enero en Colombia podría dar un año distinto en esa
  ruta (por verificar: no ha pasado; el resto de la ruta ya se compara con tolerancia de hora).
