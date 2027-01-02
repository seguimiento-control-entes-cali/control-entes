# Monitor con apagado automático y vuelta atrás (B-53 y B-55)

> **Estado:** construido, validado por otro agente con correcciones (§10) y **apagado por defecto**. No se ha encendido en
> ningún servidor ni probado contra Supabase. Los límites son **propuestos**: los decide Erika (P-23).

## 1. Qué es, en pocas palabras

Cuando la 3.0 empiece a usar el backend, lo hará por **grupos**: lectura, requerimientos, planes, y sistema y cuentas. El
monitor vigila cada grupo. Si uno empieza a fallar o a ponerse lento, **apaga solo ese grupo** y la 3.0 vuelve sola a
trabajar directo con Supabase, como hoy. Los demás grupos siguen igual y no hay que publicar nada.

Tres reglas que no cambian:

1. **El monitor solo apaga. Nunca enciende por su cuenta.** Si volviera a encender solo, el grupo se prendería y apagaría una y otra vez
   con la causa sin corregir. Encender es siempre una orden de una persona.
2. **Ante la duda, apagado.** Sin archivo de estado, con el archivo dañado o con el disco sin responder, el grupo queda
   apagado y los usuarios siguen con Supabase.
3. **Una falla del monitor no tumba el backend.** Se anota en el registro y la petición sigue su camino.

## 2. Cómo funciona

**Qué cuenta como falla**

| Señal | Cuenta | No cuenta |
|---|---|---|
| Errores | Respuestas 500 o más, menos la 502; una lectura que pasa de 15 s o una escritura que pasa de 120 s (lo que espera la 3.0 antes de rendirse), aunque nunca termine | Los 4xx esperados: sin sesión, sin permiso, dato inválido, repetido (409), muy grande (413), demasiadas solicitudes (429). Tampoco una pestaña que se cierra, ni el 502: la función de Supabase contestó que falló, y directo a Supabase fallaría igual |
| Lentitud | Lecturas y escrituras que pasan de su límite de tiempo | El tiempo que tarda el usuario en subir su archivo |
| Auditoría | `verificar_cadena_auditoria()` responde que la cadena está rota después de una escritura | No haber podido verificar: se avisa y se reintenta |

Los 4xx no entran ni en el total: si entraran, muchas respuestas rápidas de «sin sesión» esconderían la lentitud.

**Dónde vive cada cosa**

- **El conteo** vive en la memoria de cada proceso del servidor, en una ventana de tiempo que se va corriendo. Ninguna
  petición espera al disco.
- **El apagado** vive en un archivo por grupo, en la carpeta `CE_MONITOR_DIRECTORIO`. Todos los procesos leen esa carpeta
  cada segundo, en un hilo aparte.

**Dos o más procesos en el mismo servidor.** Cada uno cuenta lo suyo y el primero que llega al límite apaga el grupo para
todos. Con 2 procesos y límite de 5 errores, en el peor caso se necesitan 9 errores repartidos.

**Varias copias del servidor (varias máquinas).** Solo funciona si todas comparten la misma carpeta. Si no la comparten,
cada copia apaga lo suyo y las otras siguen anunciando el grupo. Mientras no se decida otra cosa, **usar una sola copia con
2 procesos** (`CE_PROCESOS=2`). La otra opción es guardar el estado en una tabla de la base, pero eso exige un script nuevo y la decisión de
Erika; no se hizo.

**Si el servidor se reinicia.** Lee la carpeta antes de atender a nadie: lo que estaba apagado sigue apagado. Si el disco
se borra en cada reinicio (por ejemplo, un contenedor sin volumen), la carpeta queda vacía y **todo** amanece apagado hasta
que una persona encienda. Así, sin base compartida, se garantiza que nunca reenciende solo; el precio es tener que encender
después de cada reinicio. Con un disco que se conserva, eso no pasa. Render borra los archivos en cada despliegue o reinicio, salvo los de
un disco de pago (<https://render.com/docs/disks>). Allí se enciende desde el panel, sin consola: sección 6.1.

**La auditoría.** La base solo deja verificar la cadena a un usuario con rol, y el backend no inventa usuarios. Por eso se
verifica en segundo plano, justo después de responder, con la sesión de la persona que hizo esa petición y en solo lectura.
Es una verificación a la vez por proceso, como mucho una por minuto, y nunca ocupa más de la veinteava parte del tiempo de
una conexión. Verificar no toma el candado de la auditoría, así que no frena a quien escribe
(`supabase/01_schema.sql:248-268`; el candado lo toma la escritura, `:188`). Con 32.767 registros tardó 0,3 s como máximo
(`docs/backend/PRUEBA_CARGA_B44.md` (repositorio privado control-entes-documentos) §8.3). Si la cadena está rota, se apagan los grupos que escribieron desde la última verificación de ese proceso.

## 3. Cuánto tarda en notarse

| Momento | Tiempo | De dónde sale |
|---|---|---|
| El proceso que detectó la falla deja de atender ese grupo | Inmediato, en el error número 5 | `tests/contrato/test_monitor_apagado.py` |
| El otro proceso del servidor se entera | Entre 0,2 y 0,5 s en las medidas de la validación; cerca de 1 s por diseño | `tests/contrato/test_monitor_procesos.py`, dos procesos reales |
| Orden de una persona, para apagar o encender | 1,00 s y 0,99 s medidos | `tests/contrato/test_monitor_apagado.py` |
| Una pestaña abierta que está trabajando | En su siguiente operación: el backend responde «no la hice» y la 3.0 la hace en Supabase, sin error para el usuario | `frontend/pruebas/monitor-apagado.test.ts` |
| Una pestaña abierta y quieta | Como mucho 60 s, o en su siguiente operación | igual |

Las mediciones son del equipo de desarrollo, sin red de por medio. Con el servidor real: **por verificar** en el ensayo.

## 4. Una escritura a medias no se guarda dos veces

- **Grupo ya apagado:** el backend responde 503 **antes de ejecutar nada**. La 3.0 la hace una sola vez, en Supabase.
- **Se apaga mientras una escritura está en curso:** esa escritura termina en el backend y responde normal. No se repite.
- **La respuesta se perdió** (se cayó la red o se agotó el tiempo): no se sabe si quedó guardada, así que la 3.0 **no la
  repite**. Muestra «No se pudo confirmar… revise si el cambio aparece antes de repetirlo».

Cada operación del backend guarda en la base **una sola vez por petición**; por eso un 503 de «no hay conexión a la base» no
llega después de haber guardado. Lo único que puede quedar de más es un **PDF suelto**: si el archivo alcanzó a subir y luego
faltó la base, la 3.0 repite todo en Supabase con otro nombre de archivo. El registro queda una vez; el PDF, dos.

Hay dos excepciones, y en las dos repetir no daña nada:

- **Borrar un documento definitivamente:** si la ficha se borró pero falló el depósito, el backend responde 503 a propósito. La
  3.0 repite en Supabase, no encuentra la ficha y termina de borrar el archivo. Si el archivo sí se había borrado y solo se
  perdió la respuesta, el usuario ve un error aunque todo quedó hecho. Este 503 cuenta como falla: el depósito no respondió.
- **Descargar un archivo:** la descarga se anota antes de pedir el archivo. Si el depósito falla, la 3.0 la pide por Supabase y
  la misma descarga puede quedar anotada dos veces.

Al ensayar esto aparecieron **dos casos en los que sí se podía hacer doble**, y se corrigieron con prueba:

1. **Funciones de Supabase** (invitar o activar una cuenta, clave temporal, copia de seguridad, resumen de prueba). Si la
   función no contestaba a tiempo, el backend respondía 503, la 3.0 entendía «no se hizo» y la repetía: dos correos o dos
   copias. Ahora responde **504**, «no se sabe», y no se repite.
2. **Un 503 que no es del backend.** Un intermediario de red puede responder 503 cuando la petición ya había llegado. Ahora
   la 3.0 solo confía en el 503 que trae el código del propio backend.

Además, cuando un módulo tropieza, la 3.0 vuelve a leer enseguida qué grupos están encendidos. Así los otros módulos del
mismo grupo no tienen que fallar uno por uno.

## 5. Variables

Todas son opcionales. Sin `CE_MONITOR_MODO=encendido` no se instala nada y el backend se comporta como antes.

| Variable | Propuesto | Por qué ese valor |
|---|---|---|
| `CE_MONITOR_MODO` | `apagado` | `encendido` lo activa |
| `CE_MONITOR_DIRECTORIO` | (vacía; la imagen ya trae `/var/lib/control-entes-monitor`) | Carpeta que ya existe, ruta completa, con permiso de escritura para el usuario del backend. Obligatoria al encender |
| `CE_MONITOR_ENCENDIDO_EL` | (vacía) | Orden de encender sin consola: fecha y hora de Colombia, `2026-12-28 07:30` (sección 6.1) |
| `CE_MONITOR_VENTANA_S` | 300 | Cinco minutos: con pocos usuarios, en un minuto casi no hay peticiones para decidir |
| `CE_MONITOR_ERRORES` | 5 | En la prueba de carga que cumplió, con 240 usuarios, hubo 0 errores en 21.286 peticiones: cinco en cinco minutos no es normal. Uno solo puede ser un tropiezo de red |
| `CE_MONITOR_LENTA_LECTURA_MS` | 2000 | La meta es responder en menos de 2 segundos (P-05) |
| `CE_MONITOR_LENTA_ESCRITURA_MS` | 10000 | Hay escrituras pesadas por naturaleza: importar un plan, cargar el histórico, subir un PDF |
| `CE_MONITOR_LENTAS_PORCENTAJE` | 20 | En esa misma prueba el 95 % respondió en 0,26 s o menos. Una de cada cinco lenta es un problema general, no una consulta suelta |
| `CE_MONITOR_MUESTRA_MINIMA` | 20 | Con menos peticiones, una o dos lentas ya serían el 20 % |
| `CE_MONITOR_CADENA_S` | 60 | Descanso mínimo entre dos verificaciones de la auditoría |

De las cinco corridas de esa prueba con dos procesos, una no cumplió (150 usuarios, la mitad de las respuestas cerca de
10 segundos y 99 errores 503): con estos límites, el monitor habría apagado el grupo.

**Con pocos usuarios casi nunca se llegará a 5 errores.** Cuando una operación falla, esa pestaña deja de usar el módulo por
5 minutos; en un grupo de un solo módulo (planes, requerimientos) los 5 errores tienen que venir de varias pestañas. Para un
piloto de pocas personas conviene pensar en 3. La lentitud sí se acumula, porque una respuesta lenta no saca a la pestaña.

Son límites estrictos a propósito: apagar de más cuesta poco, porque el usuario sigue trabajando con Supabase.

## 6. Paso a paso

Los comandos se ejecutan **en el servidor del backend**, con la misma variable `CE_MONITOR_DIRECTORIO`. En un contenedor se
antepone `docker exec <contenedor>`. El motivo queda guardado: no escribir datos personales ni claves.

**Preparar (una sola vez)**

1. Crear la carpeta en un disco que se conserve y dar permiso de escritura al usuario del backend (en la imagen es el
   usuario 10001).
2. Poner `CE_MONITOR_MODO=encendido` y `CE_MONITOR_DIRECTORIO`, y reiniciar. Todo queda apagado: es lo esperado.

**Encender un grupo** (con el informe diario y el «sí» de Erika). Hacen falta las dos llaves:

1. El grupo está en `CE_GRUPOS_API`, por ejemplo `lectura:solo_lectura`. Cambiar esta variable pide reiniciar.
2. `python -m control_entes.herramientas.monitor encender lectura --motivo "informe del día 1 aprobado"`
3. Abrir `<dirección del backend>/api/v1/interruptor`: el grupo debe aparecer.

**Apagar a mano:** `python -m control_entes.herramientas.monitor apagar lectura --motivo "pausa"`. Si no se puede entrar al
servidor, sirve quitar el grupo de `CE_GRUPOS_API` y reiniciar, o detener el backend.

**Ver cómo está todo:** `python -m control_entes.herramientas.monitor estado`

**Si el monitor apagó un grupo**

1. Nadie tiene que correr: los usuarios ya están trabajando con Supabase.
2. Buscar en el registro del servidor `monitor_grupo_apagado`: dice el grupo, el motivo (`errores`, `lentitud` o
   `cadena_auditoria`) y los conteos.
3. Si el motivo es `cadena_auditoria`, **no encender**: revisar primero la auditoría. Es de todo el sistema, así que la
   causa puede ser el backend o no.
4. Corregir la causa, probarla, y volver a encender como arriba. Los conteos empiezan de cero.

**Quitar el monitor por completo:** borrar `CE_MONITOR_MODO` y reiniciar. Atención: desde ese momento manda solo
`CE_GRUPOS_API`, así que un grupo que el monitor había apagado **volvería a quedar encendido**. Quitarlo antes de ahí.

### 6.1 En Render, sin consola (H-4)

**Por qué no se usa la consola.** Render la da solo en servicios de pago y pide que el usuario de la imagen tenga consola y una carpeta
`~/.ssh` (<https://render.com/docs/ssh>). El de esta imagen no tiene ninguna de las dos, a propósito. Además las consolas «efímeras»
abren **otra** copia del servidor. Por eso se enciende con una variable del panel.

**Cómo funciona.** `CE_MONITOR_ENCENDIDO_EL` es la fecha y hora de Colombia en que una persona decidió encender **todos** los grupos que están en
`CE_GRUPOS_API`. Se aplica una sola vez, al arrancar, y solo si el servidor arranca entre 5 minutos antes y 20 después de esa hora. Más tarde no
enciende nada. Así, un reinicio del día siguiente deja todo apagado y la gente sigue con Supabase.

**Preparar (una sola vez):** `CE_MONITOR_MODO` = `encendido`. La carpeta ya viene en la imagen.

**Encender, o volver a encender**

1. Antes: abrir `<dirección>/api/v1/interruptor`. Si falta un grupo que estaba encendido, lo apagó el monitor (o hubo un reinicio). Buscar
   `monitor_grupo_apagado` en *Logs*; si aparece, ese grupo no se enciende hasta corregir la causa: quitarlo de `CE_GRUPOS_API`.
2. En *Environment*: dejar en `CE_GRUPOS_API` **solo** los grupos que deben quedar encendidos y escribir en `CE_MONITOR_ENCENDIDO_EL` la hora
   de ahora, por ejemplo `2026-12-28 07:30` (de 00 a 23 horas).
3. *Save and deploy*. No usar *Save only*: si el despliegue llega después de los 20 minutos, la orden ya no vale.
4. Cuando termine, abrir otra vez `/api/v1/interruptor`: deben aparecer esos grupos.

**Apagar a mano:** quitar el grupo de `CE_GRUPOS_API`, escribir la hora de ahora para que los demás sigan encendidos, y *Save and deploy*. Para
apagar todo, dejar `CE_GRUPOS_API` vacía.

**Si se escribe mal la fecha** (también vale `7:30` sin el cero), o si la hora es vieja o futura, el servidor arranca con **todo apagado** y anota
`monitor_orden_no_vigente` en *Logs*. A propósito no se niega a arrancar: Render dejaría el servidor anterior, con los grupos de antes, y quien
estaba apagando uno creería haberlo hecho (validación del PR #249).

**Lo que hay que saber**

- **Cualquier despliegue o reinicio apaga todo** hasta una orden nueva: por eso conviene *Auto-Deploy: Off* y desplegar fuera de horas de uso.
  También un reinicio que haga Render por su cuenta. No se pierde trabajo.
- **Un *Rollback* devuelve las variables viejas** (<https://render.com/docs/rollbacks>), con su fecha vieja: con el monitor encendido, no enciende
  nada. Si ese despliegue viejo tenía el monitor apagado, sí manda su `CE_GRUPOS_API`.
- **Por qué no se reenciende solo tras un reinicio** (revisado en la validación del PR #249). Sería más cómodo, pero en Render un reinicio
  inesperado suele ser síntoma: por ejemplo, un proceso que se queda sin memoria con 512 MB. Si el grupo que lo causa se encendiera solo al
  volver, el servidor caería una y otra vez todo el día. Apagado, la gente sigue con Supabase como hoy y no pierde nada; el costo es que una
  persona escriba la hora de nuevo. Es la opción más sencilla que conserva la regla 1.
- **Opción para más adelante: un disco** de pago montado en `/var/lib/control-entes-monitor`. Con él un reinicio conserva lo encendido y lo
  apagado, y desaparece el hueco de abajo. Costos: Render deja de hacer despliegues sin corte (detiene el servidor viejo antes de arrancar el
  nuevo; unos segundos en que la 3.0 vuelve a Supabase) y no deja tener más de una copia (<https://render.com/docs/disks>). Precio y permisos
  de escritura para el usuario de la imagen: **por verificar**. Conviene si los reinicios resultan frecuentes.
- **El único hueco:** si el monitor apaga un grupo y el servidor se reinicia dentro de los mismos 20 minutos de la orden, con el disco borrado,
  el grupo vuelve a encenderse una vez. Si sigue fallando, el monitor lo apaga de nuevo. Con un disco de pago no pasa, porque la orden ya
  usada queda anotada. No hay arreglo sencillo sin un disco: el servidor no tiene dónde recordar que ya usó la orden. Mientras tanto: si el
  monitor apaga un grupo, **antes de cualquier *Save and deploy*** quitar ese grupo de `CE_GRUPOS_API`.
- **Con un disco de pago** montado en esa carpeta, un reinicio conserva lo encendido y lo apagado. Que la imagen, que no corre como
  administrador, pueda escribir en ese disco: **por verificar**. Si no puede, todo queda apagado. No hace falta para empezar.
- **Servicio gratuito:** se duerme a los 15 minutos sin uso y pierde sus archivos (<https://render.com/docs/free>); al despertar, todo apagado.

## 7. Qué queda en el registro

`monitor_grupo_apagado`, `monitor_grupo_fuera` (otro proceso se enteró), `monitor_grupo_encendido`,
`monitor_grupo_sin_encender`, `monitor_orden_cumplida`, `monitor_orden_no_vigente`, `monitor_orden_sin_cumplir`,
`monitor_estado_ilegible`, `monitor_no_pudo_anotar_el_apagado`,
`monitor_cadena_sin_verificar` y `monitor_error`. Ninguno lleva nombres, correos, direcciones completas ni sesiones. La única
excepción posible es el **motivo** que escribe la persona al encender o apagar: se copia tal cual. En la
3.0, «Salud del sistema» recibe además el aviso de que un módulo volvió a Supabase, como desde B-50.

## 8. Límites conocidos

- **Pocos usuarios:** si hay menos de 5 errores en 5 minutos, el grupo no se apaga. No pierden trabajo, porque cada pestaña
  vuelve sola a Supabase cuando algo le falla.
- **Si el servidor se cae entero y vuelve,** los grupos encendidos siguen encendidos: no los apagó el monitor. Mientras
  estuvo caído, la 3.0 usó Supabase.
- **La última escritura del día** se verifica cuando llega otra petición a ese proceso, no antes.
- **Disco lleno en el momento de apagar:** se borra el archivo de estado, que no pide espacio. Sin archivo el grupo queda
  apagado para todos, también después de un reinicio; solo se pierde el motivo, que sigue en el registro.
- **Si tampoco se puede borrar** (la carpeta se desconectó justo entonces): ese proceso apaga y reintenta cada segundo, pero
  si el servidor se reinicia antes de lograrlo, o se corta la energía, manda lo último que quedó escrito: es el único caso
  conocido en que un grupo apagado por falla podría volver encendido. Si la carpeta no tiene permiso de escritura, todo queda
  apagado.
- **Un archivo ilegible por un instante** apaga el grupo por ese instante. Vuelve al leerse bien, porque nadie lo apagó.
- **Las funciones de Supabase que no contestan (504) cuentan** en el grupo de sistema y cuentas, porque puede ser la red del
  servidor.
- **Lo que falte configurar también cuenta.** Con `CE_ALMACEN_MODO=apagado`, cinco intentos de usar un archivo dan 503 y
  apagan el grupo. Antes de encender uno, dejar configurados el almacén y las funciones que usa.
- **Alguien con cuenta activa podría apagar un grupo a propósito** si logra volver lento el servidor con cientos de peticiones
  pesadas. El tope general por persona (AD-36, `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos) §26.3) lo reduce: pasado el tope, la petición recibe 429 sin
  ejecutarse, y un 429 no cuenta como falla. No hay pérdida de datos: todos vuelven a Supabase hasta que una persona encienda.
  Una avalancha desde muchas direcciones le toca frenarla al intermediario de red.
- **Reintentos por debajo de la aplicación:** el backend no reintenta nada. Si el navegador o el intermediario del servidor
  (Render o el de DATIC) reenvían por su cuenta una petición cortada: **por verificar** en el ensayo.
- **Al subir un archivo grande con el grupo recién apagado,** el navegador podría ver la conexión cortada en vez del 503, y
  mostrar «No se pudo confirmar». No hay doble guardado, pero el usuario tendría que repetir. **Por verificar** con un
  navegador y el servidor real.
- **La 3.0 publicada aún no tiene las correcciones de la sección 4.** Deben publicarse antes de encender el primer grupo.

## 9. Falta decidir

1. **Los límites de la sección 5** (P-23, Erika). Conviene confirmarlos con los tiempos reales del modo sombra (B-54).
2. **Quién recibe el aviso y por qué medio** (P-23). Hoy queda en el registro del servidor, que alguien tiene que mirar.
3. **Dónde vivirá la carpeta** en el servidor definitivo de la Alcaldía (en Render ya no hace falta: sección 6.1), y si habrá más de una copia (DATIC).
4. **El ensayo con el servidor real** contra `control-entes-prueba`. Encenderlo requiere el «sí» de Erika.

## 10. Validación independiente (16-dic-2026)

Otro agente buscó errores en lo construido. Esto encontró y corrigió, cada cosa con su prueba:

| Hallazgo | Corrección |
|---|---|
| **Cualquier cuenta podía apagar los cuatro grupos:** un texto con el carácter nulo hacía responder 500, y con 5 bastaba. Comprobado con la cuenta de enlace contra PostgreSQL | Responde 422 «un dato tiene caracteres… que no se pueden guardar» (`core/bd.py`). Vale también sin el monitor |
| Con el disco lleno y un reinicio, el grupo apagado por falla **volvía a encenderse** | Se borra el archivo de estado |
| Una falla imprevista al leer la carpeta dejaba el último estado conocido, y al arrancar impedía iniciar | Todo apagado y el servidor arranca |
| El conteo no soltaba memoria mientras nada fallara | Se limpia en cada casilla nueva |
| Un disco lleno escribía una línea de error por segundo | Una sola línea por falla |
| El 502 de una función (p. ej. resumen sin correo configurado) contaba como falla del backend | No cuenta |
| La herramienta aceptaba un motivo vacío, lo cortaba sin avisar y admitía una ruta relativa | Lo rechaza con un mensaje |

Se alteró el código a propósito para ver si las pruebas lo notaban: 25 cambios (23 en el
servidor y 2 en la 3.0). Las pruebas dejaban pasar 7 (entre ellos, reencender solo un grupo apagado mientras la carpeta no
respondía); se agregaron los casos y ahora los notan todos. Además, la prueba de los dos procesos fallaba a veces sin razón y
en Windows dejaba procesos abiertos.

## 11. Corrección posterior: dos revisiones a la vez (16-dic-2026, validada por otro agente)

Una corrida de GitHub falló porque la prueba pidió una revisión de la carpeta mientras el ciclo de cada segundo tenía otra en
curso. Se corrigieron tres cosas, cada una con su prueba en `tests/unit/test_monitor.py`:

| Hallazgo | Corrección |
|---|---|
| Dos revisiones esperaban la misma lectura; la primera la soltaba, la segunda fallaba por dentro y **apagaba todos los grupos** hasta la revisión siguiente. En el servidor el ciclo hace una revisión a la vez, así que solo se ha visto en las pruebas | Cada revisión guarda su propia referencia a la lectura |
| La segunda revisión podía olvidar una lectura más nueva que ya estaba en curso | Solo se suelta la lectura propia |
| **Este sí podía pasar en el servidor:** si se decidía apagar un grupo mientras había una lectura en curso y el servidor se cerraba en ese momento, el apagado no quedaba en el archivo y el grupo volvía encendido al reiniciar | Al cerrar, el apagado se anota siempre en una escritura nueva, sin confiar en la lectura que ya estaba en curso |

Una falla real de la lectura sigue apagando todos los grupos.

La validación encontró que la primera versión del tercer arreglo aún perdía el apagado si la carpeta tardaba más de 3 segundos,
y que alargaba el cierre a 6. Quedó así:

- El cierre del monitor espera como mucho 3 segundos a la carpeta. Si tarda más, la escritura queda en fila y se hace cuando
  la carpeta conteste, siempre que el servidor no mate antes el proceso.
- Plazos para cerrar: Render da 30 segundos (valor por defecto de su documentación; el configurado en el servicio está **por
  verificar**) y `docker stop`, 10. El repositorio no fija ninguno. El servidor primero termina las peticiones en curso, sin
  tope de tiempo propio; mientras tanto el monitor sigue anotando los apagados cada segundo. Si el plazo se agota en esa
  espera, no se pierde un apagado que la carpeta ya haya aceptado.
- Si la carpeta no contesta nunca, el proceso no termina solo: lo termina el plazo anterior, y ese apagado se pierde (límite
  ya descrito en la sección 8).
