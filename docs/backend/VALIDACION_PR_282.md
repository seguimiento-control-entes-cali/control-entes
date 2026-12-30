# Validación del PR #282 · Copia a Control Interno con los vencidos del mes (script 69)

Validador distinto del implementador, 29-dic-2026. Rama `feat/copia-ci-vencidos`, commit validado 10693c2. Sin tocar
Supabase. Veredicto: **VALIDADO CON UNA CORRECCIÓN** (texto del correo).

## 1. Script 69 y su lectura previa

- `supabase/69_copia_ci_vencidos.sql`: una sola transacción (`begin` 22, `commit` 83). Guardas antes de cambiar nada
  (25-49): sin `req_avisos` o sin `req_avisos_unico` → «Falta el 66»; sin `config.avisos_req_a_dependencias` → «Falta el
  68»; más de una regla check o una restricción que no es ni la del 66 ni la del 69 → se detiene. El `drop` y el `add`
  van en el mismo bloque (52-61) dentro de la transacción: si el `add` falla se deshace todo, la tabla no puede quedar
  sin restricción. La comprobación final (65-81) vuelve a exigir la definición exacta, validada, `req_avisos_unico` y
  que la app no escriba. Repetirlo: no entra al bloque 2 (ya trae `copia_ci_vencido`) y solo reescribe el mismo
  comentario. La restricción del 66 se crea en línea (`66:82`), por eso su nombre es `req_avisos_tipo_check`.
- `tests/copia-ci-vencidos-69.test.mjs` (PGlite 0.5.15, con `CE_PGLITE` = `control-entes/frontend`), corrido por mí:
  `OK: 32 verificaciones`. Cubre: base «como producción» con 66 + 68 y una fila `copia_ci` existente; lectura previa
  «antes del 69»; el tipo nuevo se rechaza antes; 6/6 true; después «con el 69» y mismos requerimientos, reservas,
  auditoría y eslabones; el tipo nuevo se acepta sin repetir; un tipo inventado sigue rechazado; repetición con huella
  igual y sin filas nuevas de auditoría; sin el 68, sin el 66 y con una restricción cambiada a mano se detiene y la
  lectura previa dice «FALTA EL 68», «FALTA EL 66» y «A MEDIAS». Con `CE_PROBAR_COMO=antes` la prueba FALLA (correcto).
- `lectura_previa_69.sql`: solo lectura (sin `drop` ni `truncate`, lo comprueba la prueba); los estados son coherentes
  antes y después. Si en Supabase el texto de `pg_get_constraintdef` fuese distinto al de PGlite, saldría «A MEDIAS» y el
  69 se detendría sin cambiar nada (es la red de seguridad: no ejecutar si no dice «antes del 69»).
- `node tests/instalador.test.cjs`: `OK: 78 verificaciones`; `node scripts/generar-instalador.mjs` no deja cambios (00 al día).

## 2. Reglas (`supabase/functions/avisos-requerimientos/reglas.js`)

Ventana (`desdeVencidosCi`, 102-105) comprobada con la función real:

| Hoy | ¿Corre? | Vencidos desde |
|---|---|---|
| 30-dic-2026 | sí | 1-dic-2026 |
| 31-dic-2026 | sí | 1-dic-2026 |
| 1-ene-2027 (festivo) | no | — |
| 2-ene-2027 (sábado) | no | — |
| 4-ene-2027 | sí | 28-dic-2026 |
| 11-ene-2027 (Reyes trasladado) | no | — |
| 12-ene-2027 | sí | 1-ene-2027 |
| 1-feb-2027 | sí | 25-ene-2027 |

Festivos de enero 2027 que da el calendario: 1-ene y 11-ene. El que vence HOY no entra (`fin < hoy`, 149); cerrados no
entran (139); sin dependencia va en «Sin dependencia asignada»; una vez por fecha límite (`enviados`, 149). Asunto sin
tildes y corto; el HTML escapa `< > & " '` (comprobado con un asunto `<b>&"x'`: sale `&lt;b&gt;&amp;&quot;x&#39;`).
Huecos de diseño, no errores: un vencido que entra a la base (por un Excel tardío) con fecha límite anterior a la
ventana no se informa nunca (es lo pedido: «no los de meses anteriores»).

## 3. Función (`index.ts`)

- Con dependencias apagadas `planEnvio` deja `grupos` vacío (`reglas.js:190`): no hay correo, reserva ni copia a
  dependencias ni a administradores; la copia va solo a `avisos_req_copia_ci` (`index.ts:237`, sin `cc`).
- Reservas: `copia_ci` y `copia_ci_vencido` aparte (211-233); si el correo falla se liberan las dos (`ids`, 247). Sin el
  69 (error 23514) los vencidos no se envían y la respuesta dice `restriccion_69: false` con evento de error.
- Lectura: `requerimientos` y `req_avisos` desde `desdeLectura(hoy)` (115, 118). No hay `.limit` ni `.range`: rige el
  tope de filas de PostgREST (en Supabase, 1000 por defecto; por verificar el valor del proyecto). Con la ventana de
  ~45 días y ~170 abiertos en producción no corta nada hoy; queda como riesgo bajo si algún mes superara 1000 abiertos.
- Vista previa: agrega solo `copia_ci_vencidos` en la respuesta de la función; el backend filtra los campos (commit
  10693c2), así que el contrato de la 3.0 no cambia.
- `node tests/avisos-requerimientos-funcion.test.mjs`: `OK: 70`; `node tests/avisos-requerimientos.test.cjs`: `OK: 196`
  (194 + 2 míos).

## 4. Tarea 67 y textos

`67:47` y `67:50` con `'0 13 * * 1-5'` (8:00 a. m. de Colombia). Pantalla de Configuración, `configuracion.ts` y su prueba
dicen 8:00. En producción la tarea ya existe (jobid 3, `5 12 * * 1-5`): hay que cambiarla con `cron.alter_job` como dice
`SCRIPT_69.md` paso 5 (repetir el 67 la APAGARÍA). Quedan con 7:05 solo registros históricos (SCRIPT_66.md:32,
SCRIPT_68.md:89 y :94, VALIDACION_PR_275.md:70), que describen lo que había entonces.

## 5. Corrección hecha

Con solo vencidos (el caso real del 30-dic: en producción no hay ninguno a exactamente 2 días hábiles ese día; el del
7-ene está a 5 hábiles), la introducción decía «…que vencen dentro de 2 días hábiles (0) y los que ya se vencieron…».
Ahora nombra solo los vencidos (`reglas.js`, `armarCopiaCi`). Pruebas nuevas en `tests/avisos-requerimientos.test.cjs`
(solo vencidos sin «(0)» y con las dos partes): fallan con el `reglas.js` de 10693c2 (AssertionError) y pasan con el nuevo.

## 6. Mutaciones (19 propias, 19 detectadas)

M1 ventana siempre desde el día 1 · M2 entra el que vence hoy · M3 sin control de duplicado · M4 cuenta el día de la
fecha límite · M5 hábiles sin festivos · M6 la función lee solo 7 días · M7 reserva vencidos como `copia_ci` · M8 al
fallar el correo no libera los vencidos · M9 sin el 69 igual envía vencidos · M10 vencidos sin correo del enlace · M11
grupos con dependencias apagadas · M12 asunto con tildes · M13 sin escapar HTML · M14 sin orden de vencidos · M15
ventana de 2 días a inicios de mes · M16 69 sin guarda del 68 · M17 69 acepta cualquier restricción · M18 69 sin
`copia_ci` · M19 69 con `drop` sin `add`. Todas detectadas por `avisos-requerimientos.test.cjs`,
`avisos-requerimientos-funcion.test.mjs` o `copia-ci-vencidos-69.test.mjs`; archivos restaurados (git status limpio).

## 7. Correo simulado del 30-dic-2026, 8:00 a. m. (datos ficticios equivalentes a los 12 abiertos de producción)

Fechas límite: 1, 4, 7, 7, 7, 21, 22, 22, 23, 23, 25 y 28-dic; tres dependencias ficticias y uno sin dependencia; además
uno que vence hoy, uno de noviembre y uno cerrado, que NO salen. Días contados a mano (hábiles = después de la fecha
límite hasta hoy incluido, sin sábados, domingos, 8-dic ni 25-dic):

| Fecha límite | Hábiles | Calendario |
|---|---|---|
| 1-dic | 19 | 29 |
| 4-dic | 16 | 26 |
| 7-dic | 15 | 23 |
| 21-dic | 6 | 9 |
| 22-dic | 5 | 8 |
| 23-dic | 4 | 7 |
| 25-dic | 3 | 5 |
| 28-dic | 2 | 2 |

Resultado de `armarCopiaCi` (texto plano; los grupos a dependencias: 0):

```
ASUNTO: Copia: requerimientos vencidos sin respuesta | n 12
Respetado(a) enlace de Control Interno:

Para su seguimiento, con corte al 30 dic 2026, le enviamos por dependencia los requerimientos de entes de control que ya se vencieron sin respuesta registrada (12), con los días que lleva vencido cada uno. Cada vencido se le informa una sola vez. Por ahora este aviso se envía solo a usted: las dependencias no lo reciben.

Departamento Administrativo de Hacienda · Vencidos sin respuesta (4):
- Contraloría General de Santiago de Cali, radicado 2026EE900001: Asunto ficticio 1 (fecha límite 4 dic 2026; vencido hace 16 días hábiles (26 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900005: Asunto ficticio 5 (fecha límite 21 dic 2026; vencido hace 6 días hábiles (9 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900008: Asunto ficticio 8 (fecha límite 23 dic 2026; vencido hace 4 días hábiles (7 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900011: Asunto ficticio 11 (fecha límite 28 dic 2026; vencido hace 2 días hábiles (2 días calendario))

Secretaría de Gobierno · Vencidos sin respuesta (4):
- Contraloría General de Santiago de Cali, radicado 2026EE900000: Asunto ficticio 0 <b>&"x' (prueba de escapado) (fecha límite 1 dic 2026; vencido hace 19 días hábiles (29 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900003: Asunto ficticio 3 (fecha límite 7 dic 2026; vencido hace 15 días hábiles (23 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900007: Asunto ficticio 7 (fecha límite 22 dic 2026; vencido hace 5 días hábiles (8 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900010: Asunto ficticio 10 (fecha límite 25 dic 2026; vencido hace 3 días hábiles (5 días calendario))

Secretaría de Salud · Vencidos sin respuesta (3):
- Contraloría General de Santiago de Cali, radicado 2026EE900002: Asunto ficticio 2 (fecha límite 7 dic 2026; vencido hace 15 días hábiles (23 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900006: Asunto ficticio 6 (fecha límite 22 dic 2026; vencido hace 5 días hábiles (8 días calendario))
- Contraloría General de Santiago de Cali, radicado 2026EE900009: Asunto ficticio 9 (fecha límite 23 dic 2026; vencido hace 4 días hábiles (7 días calendario))

Sin dependencia asignada · Vencidos sin respuesta (1):
- Contraloría General de Santiago de Cali, radicado 2026EE900004: Asunto ficticio 4 (fecha límite 7 dic 2026; vencido hace 15 días hábiles (23 días calendario))

El estado de cada caso se puede consultar en la aplicación Control de Entes (https://seguimiento-control-entes-cali.github.io/control-entes/v3/).

Cordialmente,
Despacho del Alcalde
Alcaldía Distrital de Santiago de Cali
```

## 8. Pendientes (fuera de este PR)

1. En Supabase (lo pega Erika, lleva `drop constraint`): lectura previa → 69 → lectura posterior, primero prueba y luego
   producción; desplegar la función de main; `cron.alter_job` de la tarea 3 a `0 13 * * 1-5` sin cambiar si está activa.
2. Por verificar el 30-dic: `net._http_response` 200 con `copiaCiVencidos` 12 y `a_dependencias` false.
3. Riesgo bajo: tope de filas de PostgREST sin paginar (§3).
