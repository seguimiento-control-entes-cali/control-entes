# Script 68 · Aviso de vencimiento de requerimientos: por ahora solo al enlace de Control Interno

Archivos: `supabase/68_avisos_solo_control_interno.sql`. Lectura previa: `supabase/consultas/lectura_previa_68.sql`.
Función: `supabase/functions/avisos-requerimientos/` (`index.ts` y `reglas.js`). Pruebas: `tests/avisos-solo-ci-68.test.mjs`
(PGlite), `tests/avisos-requerimientos.test.cjs` (sección 9) y `tests/avisos-requerimientos-funcion.test.mjs` (casos 10 a 15).

Estado: validado por otro agente (`VALIDACION_PR_280.md`) y unido (PR #280, main 32916d5). **Ejecutado** en `control-entes-prueba`
y en producción el 29-dic-2026, con la función desplegada en las dos y el aviso **encendido solo para el enlace de Control**
**Interno** en producción (ver «Ejecución»).

## Qué hace (decisión de Erika del 29-dic-2026)

Por ahora el aviso de vencimiento de requerimientos va ÚNICAMENTE al enlace de Control Interno (`config.avisos_req_copia_ci`),
con los requerimientos que vencen en exactamente 2 días hábiles. Los correos a las dependencias (titular del directorio con
copia a los Super administradores) quedan apagados hasta que el Super administrador marque en Configuración «Enviar también a
las dependencias».

- **Columna** `public.config.avisos_req_a_dependencias boolean not null default false`, con su comentario. `false` = solo
  Control Interno; `true` = lo del 66 (dependencias con copia al Super administrador, más la copia a Control Interno).
- Solo el Super administrador la cambia (política `config_write` del 01) y el cambio queda en la auditoría (disparador
  `AFTER UPDATE` del 52). Agregar la columna no escribe en la auditoría ni cambia datos.
- Guardas: se detiene sin el 66 (`config.avisos_req_activo` y `req_avisos`) y si la columna ya existe con otro tipo, nula o
  con otro valor por defecto. Una transacción, se puede repetir, sin «drop» ni «truncate». Verificación final: 4 columnas
  en `true` (`columna_ok`, `comentario_ok`, `config_auditada`, `solo_admin_escribe`).

## La función `avisos-requerimientos`

- Lee `avisos_req_a_dependencias`. Solo `true` exacto envía a las dependencias (`enviarADependencias` en `reglas.js`).
- Con `false`: no envía ni reserva en `req_avisos` los avisos `previo` ni `vencido`; solo sale (y se reserva) la copia
  `copia_ci`. El correo a Control Interno dice que por ahora solo le llega a él (no «a cada dependencia se le envió»).
  Si después se enciende, los avisos de dependencia salen (no quedaron reservados) y la copia no se repite.
- Sin correo del enlace o sin nada que venza en exactamente 2 días hábiles: no envía nada, no exige los secretos SMTP y
  responde `ok` con una `nota` que lo explica.
- **Si el 68 no se ha ejecutado** (la columna no existe): la función lo detecta por el error de PostgREST, vuelve a leer sin
  esa columna y trata el valor como `false`. Decisión: lo seguro es NO escribir a las dependencias, que además es lo que Erika
  decidió. La respuesta lo dice con `columna_68: false`.
- La respuesta, el evento de monitoreo y `avisos_req_ultimo_detalle` dicen `a_dependencias` («Solo al enlace de Control
  Interno: …» cuando es `false`). La vista previa trae `a_dependencias` y `columna_68` y sigue mostrando la lista de
  dependencias (lo que recibirían si se encendiera).

## La 3.0 y el backend

- Configuración: casilla «Enviar también a las dependencias» (apagada por defecto) en la tarjeta del aviso, solo si la columna
  existe; sin el 68 la tarjeta no envía el campo. La vista previa avisa cuando va solo a Control Interno o falta el 68.
- Backend: `avisos_req_a_dependencias` en la configuración (lectura y `PATCH`, misma sentencia de la tarjeta para una sola
  fila de auditoría) y `a_dependencias`/`columna_68` en la vista previa solo si la función los da.

## Reversa

No hay `deshacer_68.sql`: quitar la columna exige una orden de borrado que el conector de Supabase rechaza, y no hace falta.
Para volver al comportamiento del 66 basta poner la columna en `true` (casilla «Enviar también a las dependencias» en
Configuración); para dejarlo solo en Control Interno, en `false`. Con la columna presente, una función anterior al 68 la
ignora y se comporta como el 66.

## Orden para ejecutarlo

1. Validación por otro agente y unión del PR.
2. `control-entes-prueba`: `lectura_previa_68.sql` («antes del 68») → 68 (4/4 true) → lectura («con el 68», `a_dependencias`
   false, mismos requerimientos, auditoría y 0 eslabones rotos).
3. Producción: lo mismo, con su lectura previa.
4. Desplegar la función `avisos-requerimientos` de main (primero prueba, luego producción). Desplegarla antes del 68 también es
   seguro: va solo a Control Interno.

## Ejecución (29-dic-2026, Claude, autorización permanente; conector comprobado: solo los dos proyectos de Entes)

Archivos de main 32916d5 (md5): 68 `bc6c5b4c…`, `lectura_previa_68` `e4d4d37d…`, `index.ts` `a4e96c7d…`, `reglas.js`
`a73df795…`, 67 `043ff421…`. Ninguno contiene «drop» ni «truncate». El 68 se ejecutó sin el encabezado de comentarios
(órdenes idénticas a las del archivo).

**Prueba (`control-entes-prueba`).**
- Lectura previa: «antes del 68», `a_dependencias` nulo, aviso apagado, copia vacía, 6 requerimientos, 0 reservas, auditoría
  1789, 0 eslabones rotos.
- 68 → 4/4 true. Después: `a_dependencias` false, mismos conteos.
- Función `avisos-requerimientos` versión 3 (`ezbr_sha256` `4f8424d6…`, `verify_jwt` false). Sin sesión, con token
  basura y con clave falsa: 401.
- Envío de prueba con el interruptor APAGADO: dos requerimientos ficticios de la dependencia 1 (uno vence el 31-dic, a 2 días
  hábiles; otro vencido el 28-dic) y un titular ficticio de esa dependencia con el correo de Erika; copia a Control Interno =
  el correo de Erika. Llamada como la tarea: 200, `enviados` 1, `avisos` 0, `copiaCi` 1, `a_dependencias` false;
  `req_avisos` solo con la fila `copia_ci`. Erika confirmó que le llegó **un solo correo** (la copia): el aviso a la
  dependencia no salió. Datos ficticios borrados (6 requerimientos, 0 reservas) y aviso apagado otra vez.
- 67: tarea `avisos-requerimientos` jobid 3, `5 12 * * 1-5`, creada inactiva, lee la bóveda y sin dirección escrita.

**Producción (`control-entes`).**
- Lectura previa: «antes del 68», aviso apagado, copia vacía, 170 requerimientos, 0 reservas, auditoría 614, 0 eslabones rotos.
- 68 → 4/4 true. Después: `a_dependencias` false, mismos conteos.
- Función versión 5 (`ezbr_sha256` `4f8424d6…`, igual a la de prueba). Por verificar: el panel la numera 5 aunque la
  anterior anotada era la 1. Para volver atrás: la de a53a067 (`ezbr` `9ffb090d…`). 401 en los tres casos; `/v3/` 200.
  Con el aviso apagado, la llamada como la tarea respondió «desactivado en Configuración».
- 67: jobid 3, `5 12 * * 1-5` (7:05 a. m. de Colombia, de lunes a viernes), creada inactiva. Tareas previas sin cambio
  (resumen-semanal inactiva, respaldo diario activa).
- **Encendido** (decisión de Erika, 29-dic-2026: «solo quiero enviar a Hervin»): `avisos_req_copia_ci` = correo del enlace
  de Control Interno, `avisos_req_a_dependencias` = false, `avisos_req_activo` = true y tarea 3 activa. Auditoría 615 (+1
  por el cambio de configuración), 0 eslabones rotos.
- Abiertos en la ventana: uno solo (vence el 7-ene-2027), así que la primera copia sale el **martes 5-ene-2027 a las 7:05 a. m.**
  Por verificar ese día: respuesta 200 con `copiaCi` 1, la notificación «Control Interno» y que no salió nada a las
  dependencias.
- Para apagar: quitar la casilla del aviso en Configuración (o `avisos_req_activo` = false).