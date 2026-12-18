# Dependencia responsable del hallazgo

`pm_hallazgos.dependencia_id` (`supabase/18_planes_pdf_y_traslados.sql:11`) dice qué dependencia formula el hallazgo. La ventana
del hallazgo no tenía ese campo y el backend no lo aceptaba: un hallazgo creado a mano quedaba sin dependencia y nadie
podía escribir su causa ni sus acciones.

## 1. Lo que permite la base

| Pregunta | Respuesta | Fuente |
| --- | --- | --- |
| ¿Puede quedar vacía? | Sí: la columna admite nulo. | `18:11` |
| ¿Quién la asigna al crear? | Control Interno o el Super administrador, los únicos que crean hallazgos a mano. El hallazgo nace en borrador. | `39:110-111`, `49:243-246`, `40:117-119` |
| ¿Quién la cambia después? | Los mismos dos roles y solo con el hallazgo en **borrador** o **devuelto**. | `50:148-152` |
| ¿Importa el estado del plan? | La regla no lo mira. Pero lo que se importa en un plan ya suscrito entra **validado**, y ahí ya no se puede cambiar. | `40:111-114`, `50:150` |
| ¿Y los hallazgos anteriores al script 28? | Quedaron validados. | `28:33` |
| ¿Puede Control Interno devolver un hallazgo validado para corregirla? | No: solo se devuelve lo que está «enviado». | `40:265` |
| ¿Cambia el estado de la formulación al asignarla? | No. | `40:139-148` |
| ¿Cambian las acciones que ya tenía? | No: cada acción conserva su dependencia. La nueva dependencia no puede cambiar ni borrar las de la anterior. | `49:213-230` |
| ¿Se puede pasar una acción a otra dependencia? | Sí, Control Interno y el Super administrador, en cualquier estado del hallazgo. | `40:200-204`, `40:222-226` |
| ¿Qué es `dependencia_texto`? | El nombre tal como venía en el informe. No da permisos y no cambia al asignar la dependencia. | `18:12`, `50:351` |
| ¿Qué necesita la dependencia para formular? | Que el hallazgo sea suyo y esté en borrador o devuelto; y que la acción sea suya. | `49:219-224`, `49:253-256`, `40:157-160` |
| ¿Ve un hallazgo que no está a su nombre? | Sí, si tiene una acción en él. Y reporta avances según la dependencia de la **acción**, no la del hallazgo. | `49:247-252`, `40:342` |

## 2. Lo que hace la aplicación

- **Agregar hallazgo:** la dependencia es obligatoria. La base admite vacío, pero solo la dependencia dueña puede formular, así
  que un hallazgo a mano sin ella queda detenido. Si lo trabajan varias, se elige la que responde por él.
- **Editar hallazgo:** se asigna o cambia en borrador o devuelto. Enviado o validado, el campo se ve bloqueado y explica por qué.
- **Cambio con trabajo hecho:** antes de guardar se muestra qué pasa con el análisis y las acciones, y se pide confirmación.
  Control Interno decide con una casilla (marcada) si las acciones de la dependencia anterior pasan a la nueva. Las de otras
  dependencias no se tocan. Son varias escrituras seguidas, no una sola transacción: van primero las acciones y al final el
  hallazgo. Si algo falla, el hallazgo no cambió y la aplicación devuelve las acciones a su dependencia; si tampoco puede
  (sin conexión), avisa que quedó a medias y que al guardar otra vez termina el cambio. Los avances ya reportados no se
  tocan: conservan la dependencia que los reportó (`13:218`), y solo hay avances en hallazgos validados, donde la
  dependencia ya no cambia.
- **Encontrar los pendientes:** cada hallazgo sin dependencia muestra «Sin dependencia asignada», la cabecera del plan dice
  cuántos hay y el filtro «Sin dependencia asignada» los encuentra aunque no tengan acciones.
- **Importar Excel:** el formato trae la dependencia en cada acción. Si todas las de un hallazgo son de la misma, el hallazgo
  queda a su nombre. Si son de varias, o alguna no tiene, queda vacío. La ventana lo avisa, porque en un
  plan ya suscrito no se puede corregir después. En el PDF se elige por hallazgo, como siempre.
- **Dependencia y alcalde:** ven el nombre de la dependencia; no tienen la ventana para cambiarlo.

El backend acepta `dependencia_id` en `POST /planes/hallazgos` (obligatorio en el cuerpo; admite nulo, como la base) y en
`PUT /planes/hallazgos/{id}`. Quién puede y cuándo lo decide la base; el backend devuelve su mensaje.

## 3. Hallazgos validados sin dependencia

Sin el script 55, un hallazgo **validado** y sin dependencia no se puede asignar desde la aplicación: la base responde «La dependencia del
hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto». Es el caso de lo
importado en un plan ya suscrito. Además, en ese estado la dependencia tampoco puede formular causa ni acciones.

En un plan en ejecución lo que cuenta para trabajar es la dependencia de cada **acción**: con ella la dependencia ve el
hallazgo y reporta avances.

En producción había 5 hallazgos validados sin dependencia, con 7 acciones que sí la tenían, una sola por hallazgo (lectura del
coordinador, 16-dic-2026). **Ya están completos:** el script 57 les puso la dependencia de sus acciones el 18-dic-2026
(`EJECUCION_SCRIPT_57.md`); producción ya no tiene hallazgos sin dependencia. Para un caso nuevo sirven el script 55 y el
botón de abajo. Consulta de solo lectura para repetir la comprobación:

```sql
select p.ejercicio, p.estado as plan, h.numero, h.formulacion_estado, h.dependencia_id, h.dependencia_texto,
       count(a.id) as acciones, count(a.dependencia_id) as acciones_con_dependencia,
       string_agg(distinct d.nombre, ' | ') as dependencias_de_sus_acciones
  from public.pm_hallazgos h
  join public.pm_planes p on p.id = h.plan_id
  left join public.pm_acciones a on a.hallazgo_id = h.id
  left join public.dependencias d on d.id = a.dependencia_id
 group by p.ejercicio, p.estado, h.id
 order by 1, 3;
```

### El script 55

`supabase/55_dependencia_validado_y_funciones.sql` (`docs/backend/SCRIPT_55.md`) permite que Control Interno o el
Super administrador **completen** la dependencia de un hallazgo validado que no la tiene. Cambiar una ya asignada sigue
prohibido. La dependencia debe ser una de las que tienen acciones en el hallazgo (o cualquiera, si no tiene acciones) y en ese
guardado no puede cambiar otro dato.

### En la pantalla

Solo en un hallazgo validado sin dependencia, y solo para Control Interno y el Super administrador, junto a «Sin dependencia
asignada» está el botón **Asignar dependencia**. La ventana:

- ofrece solo las dependencias que tienen acciones en el hallazgo (si hay una, la propone); si no tiene acciones, todas las
  activas. Si las acciones existen pero ninguna tiene dependencia, lo explica y no deja asignar;
- avisa que es definitivo y pide una confirmación que nombra el número y el texto del hallazgo y la dependencia;
- envía solo la dependencia, igual por Supabase directo que por el backend;
- vuelve a leer los planes y solo dice «asignado» si el dato quedó en la base. Si la base lo rechaza, muestra su mensaje; si no
  se pudo leer (sin conexión, o si ya se pasó a otra pantalla), dice que no se pudo comprobar; si otra persona la puso mientras tanto, lo muestra y quita el botón;
- si la lista de dependencias no cargó, lo dice y no deja asignar: no se confirma una dependencia sin ver su nombre.

La lectura posterior repite todos los planes, como después de cualquier guardado.

Los 5 hallazgos de producción se completaron aparte, con el script 57 (`SCRIPT_57.md`, `EJECUCION_SCRIPT_57.md`).

También falta en la aplicación cómo asignar la dependencia de una **acción** suelta de un hallazgo validado (la base sí lo
permite, `40:222-226`): el botón de editar la acción solo lo tiene la dependencia, en borrador o devuelto.

## 4. Pruebas

- `frontend/pruebas/dependencia-hallazgo.test.ts`: reglas por rol y estado, las que se ofrecen al completar, texto igual al de la
  base, importación y demostración.
- `frontend/src/app/PlanesDependencia.test.tsx`: la pantalla por rol, los avisos, la confirmación y el paso de las acciones.
- `backend/tests/integracion/test_planes_escrituras_api.py`: contra PostgreSQL con los scripts instalados: crear, asignar,
  cambiar con acciones, rechazos por rol y estado, y que la dependencia formule y envíe después de asignada.
