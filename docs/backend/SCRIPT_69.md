# Script 69 · Copia al enlace de Control Interno con los requerimientos vencidos

Decisión de Erika (29-dic-2026): la copia diaria que recibe el enlace de Control Interno (función
`avisos-requerimientos`, scripts 66 y 68) trae también los requerimientos **vencidos sin respuesta**, con su dependencia
y cuántos días lleva vencido cada uno. Las dependencias siguen **apagadas** (`config.avisos_req_a_dependencias = false`,
script 68): este cambio no las enciende. Hora nueva de la tarea: **8:00 a. m. de Colombia** (`0 13 * * 1-5`, antes 7:05).

## Qué trae la copia desde el 69

- **Vencen en 2 días hábiles**: como antes (los que vencen dentro de exactamente 2 días hábiles).
- **Vencidos sin respuesta**: requerimientos abiertos con fecha límite anterior a hoy, desde el **menor** entre el primer
  día del mes de hoy y hoy menos 7 días (`desdeVencidosCi` en `supabase/functions/avisos-requerimientos/reglas.js`).
  Así, el 30-dic-2026 trae todo diciembre (desde el 1-dic) y **no** los de meses anteriores; el 4-ene-2027 trae los
  vencidos desde el 28-dic, para no perder los de fin de año. Cada fila dice «vencido hace N días hábiles (M días
  calendario)»: hábiles = días hábiles después de la fecha límite y hasta hoy, incluido hoy, con el mismo calendario de
  festivos (`diasVencido`); calendario = hoy menos la fecha límite. Ordenados del más antiguo al más reciente.
- Por dependencia, las dos partes por separado; los que no tienen dependencia van en «Sin dependencia asignada».
- **Una sola vez**: cada vencido se reserva en `public.req_avisos` con el tipo `copia_ci_vencido` (único por
  requerimiento, tipo y fecha límite, regla `req_avisos_unico` del 66). Si la fecha límite se corrige (script 62), se
  informa de nuevo con la fecha nueva. Si el correo falla, se liberan las reservas y se intenta el siguiente día hábil.
- Asunto sin tildes (denomailer parte mal las tildes largas): «Copia: requerimientos por vencer y vencidos», «Copia:
  requerimientos vencidos sin respuesta» (solo vencidos) o, sin vencidos, el de antes: «Copia: requerimientos que vencen
  en 2 dias habiles».

## Qué hace el script

Solo reemplaza la restricción `req_avisos_tipo_check` del 66 (`tipo in ('previo', 'vencido', 'copia_ci')`) por una que
acepta los 4 tipos, con `copia_ci_vencido`, y le pone un comentario con «script 69». Una sola transacción; se puede
repetir (si ya es la del 69, no la toca). Requiere el 66 y el 68. Si la restricción no es ni la del 66 ni la del 69, o
hay más de una regla check en `req_avisos`, se detiene sin cambiar nada. No cambia datos, permisos, la auditoría, la
copia de seguridad ni la tarea del 67. Va en el `00_instalar_todo.sql`.

**Sin el 69**, la función no puede reservar los vencidos (error 23514 de la restricción): entonces **no los envía**
(se repetirían cada día), envía lo demás y responde `restriccion_69: false` con el error «falta ejecutar
supabase/69_copia_ci_vencidos.sql» (queda un evento de nivel error en Salud del sistema).

Lleva `drop constraint` (no hay otra forma de cambiar una restricción check): el conector de Supabase lo rechaza, así que
**lo pega Erika en el SQL Editor** del panel.

## Cómo ejecutarlo (primero `control-entes-prueba`, después `control-entes`)

1. Lectura previa: `supabase/consultas/lectura_previa_69.sql`. Debe salir `estado = «antes del 69»`, `tipos` con 3
   tipos, `a_dependencias = false`, y anotar `requerimientos`, `reservas`, `auditoria` y `eslabones_rotos` (0).
   Si sale «FALTA EL 66», «FALTA EL 68» o «A MEDIAS»: no seguir.
2. Ejecutar `supabase/69_copia_ci_vencidos.sql`: las 6 columnas de la verificación final en true (`restriccion_ok`,
   `comentario_ok`, `una_sola_regla_de_tipo`, `unico_sigue`, `solo_lectura_app`, `auditoria_sigue`).
3. Lectura posterior (la misma consulta): `estado = «con el 69»`, `tipos` con 4 tipos y los demás valores iguales a los
   de antes (el 69 no cambia datos).
4. Desplegar la función `avisos-requerimientos` de main (index.ts y reglas.js; `verify_jwt` false, como hoy) y comprobar
   401 sin sesión.
5. Cambiar la hora de la tarea donde ya existe (producción, jobid 3, hoy `5 12 * * 1-5`), sin tocar si está activa:
   `select cron.alter_job(jobid, schedule := '0 13 * * 1-5') from cron.job where jobname = 'avisos-requerimientos';`
   y comprobar `schedule = '0 13 * * 1-5'` y `active` como estaba. Repetir el 67 también la deja a las 8:00, pero
   **apagada**.

Orden recomendado: 69 antes de desplegar la función (si se despliega antes, los vencidos simplemente no salen hasta el 69).

Decisión de Erika (29-dic-2026 noche, «la oficina privada no la envíes»): la copia a Control Interno (por vencer y vencidos) nunca trae los requerimientos de la Oficina de la Secretaría Privada y Despacho del Alcalde (por nombre normalizado, `excluidaDeCopiaCi` en reglas.js; no se reservan en req_avisos); cada fila lleva además el número de ORFEO (`orfeoDe`). Sin script SQL nuevo: solo la función.

Pedido de Erika (29-dic-2026 noche, «informa que estos ya tienen respuesta con su respectivo radicado de respuesta»): la copia a Control Interno trae también, por dependencia, «Ya respondidos»: requerimientos con fecha límite en la ventana de los vencidos que recibieron respuesta desde el último envío (`config.avisos_req_ultimo`), con su radicado de respuesta (`orfeo_salida` si se cerró en la app; `orfeo_respuesta` del histórico si la carga del Excel lo retiró). El momento se lee de `audit_log` (timestamptz), no de `fecha_cierre` (un `date` que escribe la persona). Sin script SQL ni reservas; si el correo falla, el último envío no avanza. Sin respondidos, el correo no cambia.

## Pruebas

- `tests/avisos-requerimientos.test.cjs` §10: ventana del mes, días hábiles y calendario contados a mano (8 y 25-dic
  festivos, fines de semana), el 30-dic entran los del 1, 4, 7, 21, 22, 23, 25 y 28-dic y no el de noviembre, sin
  repetir, el 4-ene entra uno del 29-dic, dependencias apagadas sin grupos, asunto sin tildes, la tarea a `0 13 * * 1-5`.
- `tests/avisos-requerimientos-funcion.test.mjs` casos 16 a 20: la función ejecutada con Supabase y correo simulados el
  30-dic, 31-dic, 4-ene y sin el 69.
- `tests/copia-ci-vencidos-69.test.mjs` (PGlite): base «como producción», lectura previa, 6/6 true, el tipo nuevo se
  acepta sin repetir, un tipo inventado se rechaza, repetición sin cambios, sin el 66 / sin el 68 / restricción a mano se
  detiene, el 00 completo «con el 69».

Estado: sin ejecutar en Supabase.
