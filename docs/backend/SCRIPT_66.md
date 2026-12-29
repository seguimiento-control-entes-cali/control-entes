# Script 66 · Aviso diario de vencimiento de requerimientos (y tarea del 67)

Archivos: `supabase/66_avisos_requerimientos.sql` y `supabase/67_programar_avisos_requerimientos.sql`. Lectura previa:
`supabase/consultas/lectura_previa_66.sql`. Reversa (apagado): `supabase/consultas/deshacer_66.sql`. Función:
`supabase/functions/avisos-requerimientos/` (`index.ts` y `reglas.js`). Pruebas: `tests/avisos-requerimientos-66.test.mjs`
(PGlite), `tests/avisos-requerimientos.test.cjs` y `tests/avisos-requerimientos-funcion.test.mjs`.

Estado: implementado y validado con correcciones (PR #275, `docs/datic/VALIDACION_PR_275.md`); **ejecutado en
`control-entes-prueba` el 29-dic-2026** y **APAGADO** (casilla en false, sin correo de Control Interno, 67 sin ejecutar).
Producción (`control-entes`): **ejecutado el 29-dic-2026** con el «sí» de Erika, funciones `respaldo` y
`avisos-requerimientos` desplegadas y aviso **APAGADO** (67 sin ejecutar). Detalle en «Ejecución en producción».

## Qué hace (decisión de Erika del 20 y 28-dic-2026)

Los correos automáticos de vencimiento de requerimientos van a la dependencia responsable y al Super administrador, con
copia aparte al enlace de Control Interno SOLO de los requerimientos que vencen dentro de exactamente 2 días hábiles
(`66:3-6`). Las acciones de planes siguen en `avisos-planes` (24 y 25) sin cambios. No depende del 24 (`66:6`).

- **A · Configuración** (`66:65-77`): en `public.config`, `avisos_req_activo` (apagada por defecto), `avisos_req_copia_ci`
  (vacío por defecto; solo vacío o `@cali.gov.co`, regla `config_avisos_req_copia_ok`), `avisos_req_ultimo` y
  `avisos_req_ultimo_detalle`. Solo el Super administrador los cambia (política `config_write` del 01; `66:14-15`).
- **B · Tabla `public.req_avisos`** (`66:79-104`): un registro por aviso (requerimiento, tipo `previo`, `vencido` o
  `copia_ci`, fecha límite), con regla única `req_avisos_unico` para no avisar dos veces lo mismo; se va en cascada con su
  requerimiento; RLS activa; la leen el Super administrador y Control Interno; ninguna cuenta de la app escribe (solo la
  función con la llave de servicio).
- **Auditoría** (`66:106-112`): disparador `trg_audit_req_avisos` de alta y baja (la reserva liberada también queda).
- **C · Copia de seguridad** (`66:114-164`): `respaldo_lote` del 60 (huella `e6cc851d…`) pasa a la del 66 (`d9db29a9…`)
  con `req_avisos` en la lista. Si no es la del 60 ni la del 66, no se toca y la verificación marca `copia_con_avisos` en
  false. Después del 66 se despliega otra vez la función `respaldo` (`66:22-25`).
- Una sola transacción, se puede repetir, guardas antes de cambiar nada (`66:36-63`), comprobación de permisos antes de
  confirmar (`66:166-183`), sin «drop» ni «truncate». Verificación final: 7 columnas en `true` (`66:190-210`).
- **67** (`67:1-54`): tarea `avisos-requerimientos` de lunes a viernes `5 12 * * 1-5` (7:05 a. m. de Colombia), creada y
  desactivada en el mismo bloque (`67:46`); lee la dirección y la clave de la bóveda (`ce_proyecto_url`,
  `ce_resumen_clave`); no va en el 00. Repetir el 67 la vuelve a apagar (`67:4`).

## Orden de ejecución

1. `lectura_previa_66.sql`: «antes del 66», `respaldo_lote` «del 60», `columnas_config` 0; anotar `requerimientos`,
   `auditoria` y `eslabones_rotos`.
2. El 66: 7/7 `true`.
3. `lectura_previa_66.sql` otra vez: «con el 66», «del 66», 4 columnas, `avisos_activo` false, `copia_ci` vacío,
   `req_avisos_filas` 0 y los mismos conteos.
4. Desplegar la función `respaldo` desde main (guardar antes la versión actual).
5. Desplegar `avisos-requerimientos` con `verify_jwt` false.
6. El 67 (tarea apagada).
Primero en `control-entes-prueba`; producción después, con su lectura previa.

## Reversa

`deshacer_66.sql` (ejecutarla requiere el «sí» expreso de Erika): APAGA el aviso (`avisos_req_activo` = false) y, si
existe, desactiva la tarea `avisos-requerimientos` del 67. No borra nada: conserva las columnas (también el correo de
Control Interno), la tabla `req_avisos` con sus filas, su auditoría y `respaldo_lote` del 66. Quitar la tabla o las
columnas exigiría órdenes de borrado que el conector rechaza y perder los avisos anotados: eso no lo hace esta reversa y
se decide aparte con Erika. Probada en PGlite (sin pg_cron y con una tarea simulada: apaga solo la suya; se puede repetir).

## Corrección de la lectura previa (29-dic-2026)

`req_avisos_filas` usaba `xpath('/row/c/text()', query_to_xml(…, false, false, ''))`. Con `tableforest = false`,
`query_to_xml` devuelve `<table><row><c>0</c></row></table>`, así que la ruta no encontraba nada y la columna salía
**null** (visto en `control-entes-prueba`: el XML crudo fue `<table xmlns:xsi=…><row><c>0</c></row></table>`). Ahora la ruta
es `/table/row/c/text()`. La prueba pasaba porque comparaba `Number(req_avisos_filas)` y `Number(null)` es 0; ahora exige
el número 0 y que cuente 1 con un aviso ficticio. Con la ruta vieja la prueba falla
(«como producción: req_avisos_filas da 0 (número, no null) — null !== 0»).

## Ejecución

`control-entes-prueba` (znyodmfsuqegjhaknggt), 29-dic-2026 de madrugada, ejecutado por Claude con el conector de Supabase.

| Paso | Resultado |
|---|---|
| Lectura previa | «antes del 66», `respaldo_lote` «del 60», `columnas_config` 0, `tabla_req_avisos` false, `tiene_el_24` 1, `requerimientos` 6, `auditoria` 1776, `eslabones_rotos` 0 |
| 66 | 7/7 `true` (`configuracion_ok`, `copia_solo_cali`, `tabla_sin_duplicados`, `rls_activo`, `solo_lectura_app`, `en_auditoria`, `copia_con_avisos`) |
| Lectura posterior | «con el 66», «del 66», `columnas_config` 4, `avisos_activo` false, `copia_ci` vacío, `tabla_req_avisos` true, `req_avisos_filas` **null** por el error de la ruta (conteo directo: 0), `requerimientos` 6, `auditoria` 1776, `eslabones_rotos` 0 |
| Función `respaldo` | desplegada desde main (`index.ts` md5 2377c5a1…, `cifrado.js` fd7765fb…): versión 11 → 12, `verify_jwt` false, ezbr `353597b3661a3f3a5da3a66690414214abbfbc8aaa2c7df350c3527de2cae78c`; antes v11 ezbr `7efb2fcf…` (la de 1e9ad1d). Sin sesión, con `x-cron-clave` falsa y con token basura: 401 |
| Función `avisos-requerimientos` | primer despliegue, v1, `verify_jwt` false, ezbr `9ffb090df0796f9892055e71f7cbdce85e78f50aaf6d056fe9fcb1a1def6dedc` (`index.ts` md5 b7313184…, `reglas.js` d5849fa4…). Sin sesión, clave falsa y token basura: 401 «Sesión no válida». Queda APAGADA |
| 67 | NO ejecutado (la tarea no existe en prueba) |

md5 del 66 informado por quien lo ejecutó: `73b80e0620501327beb65eb78f756ea8`. El archivo de main (a53a067) da
`aef5a6dfa88b956ef0142fefef204e53` (igual al de `VALIDACION_PR_275.md`). La diferencia es solo de codificación: la copia
local de Claude se guardó con PowerShell, que le agregó la marca BOM UTF-8 al inicio y cambió los saltos de línea a CRLF;
el archivo de main con BOM y CRLF da exactamente `73b80e06…`, y la copia sin BOM y con LF da `aef5a6df…` (comprobado por el
validador del PR #278 sobre los bytes de `git show origin/main:supabase/66_avisos_requerimientos.sql`: 16.043 bytes, sin
BOM ni CR). Lo que se ejecutó en Supabase fue el texto del archivo leído (desde `begin;` hasta la verificación final), no
los bytes del BOM; la verificación 7/7 y la lectura «con el 66» (huella de `respaldo_lote` = la del 66) lo confirman.
md5 de main de los demás archivos (calculados en esta tarea): 67 `043ff4211f91e2b6290e85ccbf3cfa3c`, `respaldo/index.ts`
`2377c5a120e529f70506ed97eaddd32b`, `respaldo/cifrado.js` `fd7765fb75d868f1ea0c2d385ecd92a7`, `avisos-requerimientos/index.ts`
`b73131841e6297274ce06fbf21f6ebad`, `reglas.js` `d5849fa430b5379e76c5991dea6ec579`: iguales a los desplegados.

### Hallazgo: las copias programadas de prueba responden 401

En `control-entes-prueba` la tarea programada de copias corre todas las noches, pero la función responde 401
(`net._http_response` id 28, 29-dic-2026 04:00 UTC: 401 «Sesión no válida»). La última copia buena de prueba es la manual
del 11-dic. Causa conocida desde el 5-dic: el secreto de la bóveda `ce_resumen_clave` no coincide con `RESUMEN_CLAVE` de
las funciones de prueba. Por eso la tarea del 67, cuando se encienda en prueba, también daría 401. Lo arregla Erika
poniendo un mismo valor nuevo en los dos lugares (Claude no escribe secretos). En producción no pasa: la copia del 28-dic
23:00 (`respaldo_2026-12-28_2300.json.gz`) se creó con HTTP 200, y 0 avisos en 3 días.

**Resuelto en prueba (29-dic-2026)**: la bóveda tenía en `ce_resumen_clave` el texto literal «RESUMEN_CLAVE». Erika la
reemplazó por una clave al azar igual a `RESUMEN_CLAVE` de las funciones (Claude no vio el valor) y la copia de prueba
volvió a responder 200.

### Envío de prueba de avisos (control-entes-prueba, 29-dic-2026)

Con datos ficticios y solo al correo de la administradora: se enviaron 2 correos (el aviso a la dependencia y la copia a
Control Interno), 0 errores. Una segunda llamada envió 0 (no repite el mismo aviso). Erika confirmó que llegaron. Los datos
ficticios se borraron después.

### Pendiente

- Hecho (29-dic-2026, Claude, lectura en prueba): con la consulta corregida, `req_avisos_filas` da 0.
- Hecho (29-dic-2026, Claude, lectura en prueba justo después de la segunda llamada): `avisos_req_activo` false y
  `avisos_req_copia_ci` vacío; tras borrar los datos ficticios, `req_avisos` 0 filas y 6 requerimientos (como antes).
- Encender los avisos (decisión aparte de Erika): ver el final de «Ejecución en producción».

## Ejecución en producción (29-dic-2026)

`control-entes` (xnerfqmjgunqddpwpoep), 29-dic-2026 entre las 12:05 y las 12:15 p. m. (hora de Colombia), ejecutado por
Claude con el «sí» de Erika. Archivos de main `e82db00`: 66 md5 `aef5a6df…`, `lectura_previa_66.sql` md5 `e181a47f…`.

| Paso | Resultado |
|---|---|
| Lectura previa | «antes del 66», `respaldo_lote` «del 60», `columnas_config` 0, sin tabla `req_avisos`, `requerimientos` 204, `auditoria` 551, `eslabones_rotos` 0 |
| 66 | Ejecutado sin el encabezado de comentarios (el resto igual): 7/7 `true`; la huella de `respaldo_lote` es la del 66 (`d9db29a9…`) |
| Lectura posterior | «con el 66», «del 66», `columnas_config` 4, `avisos_activo` false, `copia_ci` vacío, `req_avisos_filas` 0, `requerimientos` 204, `auditoria` 551, `eslabones_rotos` 0: no cambió datos |
| Función `respaldo` | v11 → v12, ezbr `353597b3…` (igual a prueba), `verify_jwt` false. Volver atrás: la versión de main `1e9ad1d` (ezbr `7efb2fcf…`) |
| Función `avisos-requerimientos` | v1 nueva, ezbr `9ffb090d…` (igual a prueba), `verify_jwt` false |
| Comprobación de las dos funciones | sin sesión, con token basura y con clave falsa: 401; `/v3/` responde 200 |
| Llamada con la clave de la tarea programada | avisos → 200 «desactivado en Configuración», 0 enviados; copia → 200, `respaldo_2026-12-29_1213.json.gz`, cifrada, 4852 registros, `req_avisos` en el conteo, 433 KB |
| 67 | NO instalado |

Los avisos siguen **apagados**. Para encenderlos (decisión aparte de Erika): secretos `SMTP_USER` y `SMTP_PASS` en
producción, correo del enlace de Control Interno en Configuración (`avisos_req_copia_ci`), script 67, activar la tarea
`avisos-requerimientos` (el 67 la deja desactivada, `67:4-5` y `67:46`) y casilla `avisos_req_activo` activa.

## Pruebas

`CE_PGLITE=<carpeta con node_modules/@electric-sql/pglite> node tests/avisos-requerimientos-66.test.mjs`: 83 verificaciones
(base como producción sin el 24 y con el 00 completo; lectura previa antes y después, `req_avisos_filas` numérico y que
cuenta filas reales; reversa con y sin pg_cron). `CE_PROBAR_COMO=antes` (sin el 66) falla. Mutaciones de esta tarea: la ruta
vieja del xpath y una reversa que no desactiva la tarea, ambas detectadas. Validador del PR #278: repitió la del xpath y 5 mutaciones más de `deshacer_66.sql` (no
apaga la casilla, apaga otra tarea, no llama a `alter_job`, borra el correo de Control Interno, toma cualquier tarea sin
filtrar por nombre); la última no se detectaba porque la tarea simulada del 66 era la primera fila, y la prueba ahora pone
la tarea ajena primero: todas detectadas.
