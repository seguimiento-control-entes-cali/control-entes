# Validación del PR #291 · Resumen cada 5 días a Control Interno (script 72)

Validador distinto del implementador, 30-dic-2026. Rama `feat/avisos-cada-5-dias`, revisada desde `a6b076d` en un worktree
propio (`pruebas-ramas/validar-291`). No se tocó Supabase, no se envió ningún correo y no se unió el PR.

**Veredicto: APROBADO CON CORRECCIONES** (commit propio `2b7f0b2` y el de este documento).

## 1. Revisión del código

| Punto pedido | Resultado | Dónde |
|---|---|---|
| Cálculo de los 5 días | Correcto: `esDiaResumen` = sin resumen anterior, o hoy ≥ último + 5 días calendario; nunca dos el mismo día | `reglas.js` (`DIAS_RESUMEN`, `esDiaResumen`) |
| Festivos y fines de semana | Correcto: la tarea solo envía en día hábil (`debeCorrer`), y `proximoResumen` corre al siguiente hábil. Probado: 30-dic → 4-ene-2027 (1-ene festivo), 3-dic → 9-dic (8-dic festivo), 9-ene → 12-ene (11-ene Reyes) | `reglas.js` (`proximoResumen`); `tests/avisos-requerimientos.test.cjs:628-632` |
| El resumen no cuenta si va vacío o falla | Correcto: `resumenEnviado` solo se pone en true después de `smtp.send` y si llevaba vencidos o respondidos; la fecha solo se escribe con `resumenEnviado` | `index.ts` (paso 5 y paso 6) |
| Ventana de «ya respondidos» | Correcto en el caso normal: se leen desde `avisos_req_ultimo`, que solo avanza el día del resumen; si el correo con respondidos falla, no avanza. `inicioRespondidos` toma la ventana del resumen anterior para no perder lo que salió y se respondió después | `index.ts` (`avanzarUltimo`); `reglas.js` (`inicioRespondidos`) |
| Oficina Privada excluida | Sigue excluida en vencidos (`elegirAvisos`) y en respondidos (`elegirRespondidos`) | `reglas.js` (`excluidaDeCopiaCi`) |
| `a_dependencias = false` | Sin cambio: `enviarADependencias` exige `=== true`; con false no hay grupos | `reglas.js:209` |
| Asuntos ASCII | Todos: «Resumen cada 5 dias: requerimientos …», «Copia: …», «Aviso de vencimiento de requerimientos». `asuntoAscii` y la prueba recorren las combinaciones | `reglas.js:250-252`, `:505-512`, `:550-552` |
| Script 72 | Una transacción, repetible, guardas del 66, del 68 y de la forma de la columna, verificación con 5 columnas. Sin «drop» ni «truncate» (0 apariciones en el 72, su lectura previa y su reversa) | `supabase/72_avisos_resumen_cada_5_dias.sql` |
| `deshacer_72` y `lectura_previa_72` | Correctos: la reversa solo vacía la fecha (pide el «sí» de Erika); la lectura previa distingue «antes del 72», «con el 72», «FALTA EL 66/68» y «A MEDIAS» | `supabase/consultas/` |
| Paridad con el backend | **FALLABA** (ver E-1) | |

## 2. Errores hallados y corregidos (commit `2b7f0b2`)

- **E-1 (paridad B-51 en rojo en GitHub).** La comprobación `paridad` de `a6b076d` terminó en *failure*: «1629 comparaciones; 651
  iguales; **16 diferencias sin explicar**», todas «`avisos_req_ultimo_resumen` (campo que solo trae el directo)» en
  `sistema.general` para los 8 perfiles, al empezar y al terminar (registro del trabajo 163407725551). La 3.0 por Supabase hace
  `select('*')` de `config` (`frontend/src/datos/supabase/index.ts:1274`) y trae la columna nueva; el backend solo devuelve las de
  `CAMPOS_CONFIGURACION`. Corrección: la columna en `CAMPOS_CONFIGURACION` (`modelos.py`), en `ConfiguracionGeneralRespuesta`
  (`rutas.py`), en la interfaz `ConfiguracionGeneral` de la 3.0 (`configuracion.ts`, lo exige la prueba de contrato) y en
  `openapi.json` (regenerado con `python -m control_entes.herramientas.openapi`). Prueba nueva:
  `test_fecha_del_ultimo_resumen_del_72_llega_como_en_el_directo` (también comprueba que la 3.0 no la puede editar).
- **E-2 (texto falso en Configuración).** Desde el 72, `avisos_req_ultimo` solo avanza el día del resumen, pero la tarjeta seguía
  diciendo «Último envío: {avisos_req_ultimo}. {detalle}», con el detalle de la ejecución de hoy y la fecha de hace días. Ahora dice
  «Respuestas revisadas hasta: … Última ejecución: …» (`PantallaConfiguracion.tsx`).
- **E-3 (vista previa engañosa).** Un día de resumen sin vencidos ni respondidos decía «Hoy sale el resumen… (0 vencidos y 0 ya
  respondidos)», pero la función no lo envía y lo intenta el siguiente día hábil. `textoResumenCincoDias` lo dice así; prueba nueva
  en `frontend/pruebas/avisos-requerimientos.test.ts`.
- **E-4 (prueba intermitente, ajena al PR).** `src/app/Planes.test.tsx` «el Informe ejecutivo incluye la sección de planes» falló en
  la corrida local del implementador (`Unable to find role="heading" and name "7. Planes de mejoramiento"`, 1 de 967), pasó en la
  mía (968/968) y en GitHub (frontend UTC y Bogotá en verde en `a6b076d`), y sola 3 de 3. El PR no toca ese archivo ni el Informe
  (último cambio en main: `ea21ba0`). Causa: era la única búsqueda de ese archivo con el límite por defecto de 1 s; las demás usan
  8 s. Se le puso 8 s.

## 3. Pruebas repetidas (salida real, en el worktree)

- `npm run formato:revisar`: «All matched files use Prettier code style!». `npm run lint`: sin errores (construye `build/lint`).
- `npm test` con `CE_PGLITE` (PGlite 0.5.15, 0 pruebas omitidas): «Todas las pruebas pasaron en UTC y America/Bogota.», EXIT 0.
  Entre ellas, dos veces cada una: «56 verificaciones del script 72», «385 verificaciones del aviso de vencimiento de
  requerimientos», «167 verificaciones de la función avisos-requerimientos ejecutada (simulada)», «83 del script 66».
- Frontend: `tsc -b --noEmit` código 0; `vitest run` «Test Files 146 passed (146) · Tests 968 passed (968)»; después de las
  correcciones, `avisos-requerimientos` y `paridad-configuracion` 12/12 y `Planes.test.tsx` 4/4; eslint y prettier de los archivos
  tocados sin errores.
- Backend: `ruff check` «All checks passed!», `ruff format --check` «300 files already formatted»; `pytest tests/unit` «3218
  passed, 4 skipped, 9 xfailed»; después de E-1, `pytest tests/unit/test_sistema_cuentas.py tests/contrato` «378 passed» y la prueba
  nueva 1 passed.
- Paridad B-51 completa: solo en GitHub (bases gemelas). Resultado tras la corrección: ver §5.

## 4. Mutaciones propias (21 aplicadas, 21 detectadas)

Herramienta: un programa que cambia un texto exacto, corre las pruebas y restaura el archivo. Con las pruebas de reglas + función
(o la de PGlite para el SQL):

| # | Mutación | Detectada por |
|---|---|---|
| V1 | `DIAS_RESUMEN` 5 → 4 (equivale a M3 del implementador) | reglas |
| V2 | `>=` → `>` en `esDiaResumen` (equivale a M2) | reglas |
| V3 | sin resumen anterior no sale nunca | reglas |
| V4 | `proximoResumen` sin correr al día hábil (parecida a M7) | reglas |
| V5 | resumen cuenta como enviado aunque vaya vacío | reglas y función |
| V6 | `avisos_req_ultimo` avanza a diario (parecida a M10) | reglas y función |
| V7 | si falla el correo con respondidos, la marca avanza igual | reglas y función |
| V8 | vencidos también en días sin resumen (equivale a M4) | reglas y función |
| V9 | `inicioRespondidos` ignora el resumen anterior (equivale a M6) | reglas |
| V10 | asunto del resumen con tilde (equivale a M1) | reglas |
| V11 | la Oficina Privada entra en los vencidos | reglas y función |
| V12 | la fecha del resumen se escribe aunque falle el envío | reglas y función |
| V13 | formato de resumen aunque no sea día de resumen | reglas |
| V14 | los respondidos nunca se leen fuera de la vista previa | reglas y función |
| V15 | el 72 acepta la columna con valor por defecto | PGlite 72 |
| V16 | la lectura previa da «con el 72» sin exigir el comentario | PGlite 72 |
| V17 | dependencias encendidas por defecto | reglas y función |
| V18 | la Oficina Privada entra en «ya respondidos» | reglas y función |
| V19 | el correo dice que el próximo resumen es hoy | reglas y función |
| V20 | la copia de 2 días hábiles se puede repetir | reglas (la prueba de la función no: es equivalente ahí, porque la reserva con `ignoreDuplicates` la frena igual) |
| V21 | `fechaResumen` acepta cualquier texto | reglas |
| V22 | el 72 sin la guarda del 68 | PGlite 72 |

Distintas de las del implementador (M1-M14): V3, V5, V7, V11-V22 (15). La V4 de la primera pasada no encontró su texto (2
apariciones) y se repitió con un texto único: detectada. Para E-1, quitar la columna de `CAMPOS_CONFIGURACION` hace fallar la
prueba nueva.

## 5. Estado de GitHub

- `a6b076d` (antes de la validación): 17 en verde y `paridad` en rojo (16 diferencias sin explicar, E-1).
- `2b7f0b2` y `9884cc1` (con las correcciones): las 18 comprobaciones en verde. `paridad` de `9884cc1`: «1629 comparaciones; 667
  iguales (respuesta y efecto); **0 diferencias sin explicar**» (trabajo 163463686157).
- Este documento se completó en un commit posterior que solo cambia este archivo.

## 6. Observaciones (no bloquean; por decidir o por verificar)

- **O-1.** En producción la columna nace vacía: si la función nueva se despliega hoy, el primer resumen sale el siguiente día hábil
  (31-dic) con los mismos vencidos que Hervin recibió el 30-dic a las 8:00. Para que el primero salga el 4-ene hay que poner a mano
  `avisos_req_ultimo_resumen = '2026-12-30'` (cambio de dato: decisión de Erika). Ya lo advierte `SCRIPT_72.md` §«Orden», punto 5.
- **O-2.** Si un día de resumen falla la lectura de respondidos (`errorRespondidos`) pero sale el correo con vencidos, el resumen
  cuenta como enviado y la marca no avanza; en el siguiente, `inicioRespondidos` parte de la ventana del resumen nuevo, así que un
  respondido con fecha límite anterior a esa ventana no se informaría. Requiere un fallo de lectura de la base: raro.
- **O-3.** Con más de 1000 cambios de auditoría entre dos resúmenes, los restantes se informan en el resumen siguiente (5 días
  después), no al día siguiente como antes del 72.
- **O-4 (de antes del 72).** Un requerimiento respondido antes de su fecha límite, si esa fecha ya pasó el día del resumen, aparece
  en «Ya respondidos».
- **O-5.** El correo de prueba a Erika antes de producción sigue siendo obligatorio (regla del 30-dic-2026); este PR no lo hizo.

## 7. Huellas finales (md5 del contenido en Git)

| Archivo | md5 |
|---|---|
| `supabase/functions/avisos-requerimientos/index.ts` | `b4b316e5ebd4c33534e66ce828e6230d` |
| `supabase/functions/avisos-requerimientos/reglas.js` | `69b4ec93d6b43391d7e4dd0c1fff3bd7` |
| `supabase/72_avisos_resumen_cada_5_dias.sql` | `420aa68d01a1f250f9ad113ea3e78428` |
| `supabase/consultas/lectura_previa_72.sql` | `6b25fe3326eb94ca0eef13c0b66fda38` |
| `supabase/consultas/deshacer_72.sql` | `b3180688aca95924d73907992904bc6f` |

Las correcciones del validador no cambian ninguno de estos cinco archivos.
