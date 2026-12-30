# Script 72 · Copia a Control Interno: un resumen cada 5 días (vencidos sin respuesta y ya respondidos)

Archivos: `supabase/72_avisos_resumen_cada_5_dias.sql`. Lectura previa: `supabase/consultas/lectura_previa_72.sql`. Reversa:
`supabase/consultas/deshacer_72.sql`. Función: `supabase/functions/avisos-requerimientos/` (`index.ts` y `reglas.js`).
Pruebas: `tests/avisos-resumen-72.test.mjs` (PGlite), `tests/avisos-requerimientos.test.cjs` (sección 13) y
`tests/avisos-requerimientos-funcion.test.mjs` (casos 17, 18, 20b y 30 a 35).

Estado: rama `feat/avisos-cada-5-dias`, **sin validar** y **sin ejecutar** en Supabase. La función nueva **no** está desplegada.

## Qué cambia (decisión de Erika del 30-dic-2026)

Hasta el 69/#285 la copia al enlace de Control Interno salía todos los días hábiles con los vencidos sin respuesta del mes
(una sola vez cada uno) y los «Ya respondidos». Desde el 72:

1. **Un resumen cada 5 días calendario**, contados desde la fecha del último resumen que salió de verdad
   (`config.avisos_req_ultimo_resumen`). Si ese día no es hábil (fin de semana o festivo de Colombia), sale el siguiente
   día hábil. Si la columna está vacía (nunca hubo resumen), sale el primer día hábil en que corra la tarea.
2. El resumen lleva **todos** los vencidos sin respuesta de la ventana del mes (los mismos de `desdeVencidosCi`, también los
   que ya salieron en un resumen anterior, mientras sigan abiertos), y los **ya respondidos desde el resumen anterior**, con su
   radicado de respuesta. Cada fila trae dependencia, ente, radicado, ORFEO y días de vencido.
3. Lo que vence en **exactamente 2 días hábiles** (copia `copia_ci`) sigue saliendo el día que toca, una sola vez (reserva en
   `req_avisos`). Si ese día también toca el resumen, va **en el mismo correo**.
4. Se conserva: solo a Control Interno (`avisos_req_a_dependencias` en `false`), sin la Oficina de la Secretaría Privada,
   ORFEO en cada fila, días hábiles y festivos.
5. Asuntos solo con caracteres ASCII (sin tildes), con prueba que falla si alguno los trae (`asuntoAscii` en `reglas.js`).
6. La tarea del 67 no cambia (`0 13 * * 1-5`, 8:00 a. m. de Colombia, lunes a viernes): corre a diario y la función decide.

## El script

- Agrega `public.config.avisos_req_ultimo_resumen date` (nula, sin valor por defecto) con su comentario. No cambia datos: la
  columna nace vacía. Solo la escribe la función (service_role) cuando el resumen sale con vencidos o respondidos.
- Guardas: se detiene sin el 66 (`config.avisos_req_activo`, `req_avisos`) o sin el 68 (`config.avisos_req_a_dependencias`),
  y si la columna ya existe con otro tipo, no nula o con valor por defecto. Una transacción, se puede repetir, sin «drop» ni
  «truncate».
- Verificación final: `columna_ok`, `comentario_ok`, `sigue_el_68`, `config_auditada`, `solo_admin_escribe`, todas en `true`.
- No toca `req_avisos`: las reservas viejas `copia_ci_vencido` del 69 quedan; la función nueva ya no las crea ni las lee.

## La función `avisos-requerimientos`

- `reglas.js`: `DIAS_RESUMEN = 5`, `esDiaResumen(hoy, ultimo)` (vacío o hoy ≥ último + 5), `proximoResumen(hoy, ultimo)` (corre
  al siguiente día hábil), `inicioRespondidos` (desde la ventana del resumen anterior), `armarResumenCi` y `asuntoAscii`.
  `elegirAvisos` ya no mira la reserva `copia_ci_vencido`; `planEnvio` solo incluye vencidos y respondidos cuando es día de
  resumen.
- `index.ts`: lee la columna del 72 (si falta, solo sale lo de 2 días hábiles y se anota un error que nombra el script); la
  auditoría de respondidos solo se lee en día de resumen o en la vista previa; la marca `avisos_req_ultimo` avanza solo en día
  de resumen; `avisos_req_ultimo_resumen` se pone en la fecha de hoy solo si el correo salió con vencidos o respondidos (si
  falla el envío o el resumen viene vacío, se intenta el siguiente día hábil).
- Respuesta, evento y vista previa: `columna_72`, `dia_resumen`, `resumen_enviado`, `proximo_resumen` (y en la vista previa
  `ultimo_resumen`). Se quitó `restriccion_69` (ya no se reserva `copia_ci_vencido`).

## La 3.0 y el backend

- Configuración: el texto de la tarjeta dice que la copia de 2 días hábiles sale el día que toca y el resumen cada 5 días, en un
  solo correo si coinciden. La vista previa dice si hoy sale el resumen y cuándo sale el próximo (`textoResumenCincoDias` en
  `frontend/src/dominio/configuracion.ts`).
- Backend: la vista previa pasa `copia_ci_vencidos`, `copia_ci_respondidos`, `dia_resumen`, `proximo_resumen`, `ultimo_resumen`
  y `columna_72` solo si la función los da (antes se perdían los dos primeros).

## Reversa

`deshacer_72.sql` (pide el «sí» de Erika) solo vacía `avisos_req_ultimo_resumen`: con eso el siguiente día hábil vuelve a salir
el resumen. Volver al envío diario de antes = desplegar otra vez la función de main 727771d (ezbr 43873171…). Quitar la columna
exige una orden de borrado que el conector rechaza, y no hace falta: la función anterior la ignora.

## Orden para ejecutarlo

1. Validación por otro agente y unión del PR.
2. `control-entes-prueba`: `lectura_previa_72.sql` («antes del 72») → 72 (5/5 true) → lectura («con el 72», `ultimo_resumen`
   vacío, mismos requerimientos, auditoría y 0 eslabones rotos).
3. Función en prueba; correo de ensayo **solo a erika.torres@cali.gov.co** (regla del 30-dic-2026) con datos ficticios; visto
   bueno de Erika.
4. Producción: lo mismo, con su lectura previa; después la función.
5. Ojo: en producción la columna nace vacía, así que el primer resumen sale el primer día hábil en que corra la función nueva
   (con la tarea a las 8:00 a. m.). Si se quiere que el primero salga 5 días después del envío diario del 30-dic, hay que
   poner la fecha a mano en `avisos_req_ultimo_resumen` (cambio de dato: decisión de Erika).
