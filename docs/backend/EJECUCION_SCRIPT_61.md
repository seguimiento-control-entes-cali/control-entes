# Ejecución del script 61 (los tres formatos del radicado de entrada)

Script: `supabase/61_formatos_radicado.sql` (PR #252, validado por otro agente; md5 del archivo
`ec07041a870eb8f1fd01196ac081b2fa`). Consulta de control: `supabase/consultas/lectura_previa_61.sql` (solo lectura).
Qué hace y por qué: `docs/backend/SCRIPT_61.md`.

El script lleva una orden con «drop» (`supabase/61_formatos_radicado.sql:89`, la de la restricción
`requerimientos_radicado_fmt`), que el conector de Supabase rechaza. Por eso, con el «sí» de Erika del 20-dic-2026, lo
ejecutó ella en el SQL Editor del panel (Edge), primero en prueba y luego en producción. El texto pegado es el de `main`
sin la primera línea vacía (md5 `ec07041a…`). Fuente de los resultados: capturas del panel, 26-dic-2026.

## 1. Lectura previa — 20-dic-2026 (solo lectura)

La hizo Claude con el conector el 20-dic-2026 ~7:30 p. m.; los valores quedaron anotados en el registro de decisiones del
proyecto (no hay captura en el repositorio).

| Dato                         | Prueba (control-entes-prueba) | Producción (control-entes)                                  |
| ---------------------------- | ----------------------------- | ----------------------------------------------------------- |
| estado_restriccion           | antes del 61                  | antes del 61                                                |
| validada                     | true                          | true                                                        |
| reglas_de_formato            | 1                             | 1                                                           |
| indice_sin_repetidos         | true                          | true                                                        |
| filas_app / filas_historico  | 4 / por verificar             | 0 / 204                                                     |
| fuera_de_formato / repetidos | 0 / 0                         | 0 / 0                                                       |
| huella_radicados             | `b183dfee…`                   | `d41d8cd9…` (md5 de un texto vacío: no hay filas de la app) |

Las dos bases estaban como el script espera: ninguna fila de la app fuera de formato y ningún radicado repetido.

## 2. Base de prueba (control-entes-prueba, znyodmfsuqegjhaknggt) — 26-dic-2026, 1:16 a. m.

Verificación del script, las 5 columnas en `true`: restriccion_del_61, validada, una_sola_regla_de_formato,
sigue_sin_repetidos, filas_actuales_cumplen.

## 3. Base real (producción, control-entes, xnerfqmjgunqddpwpoep) — 26-dic-2026, 1:17 a. m.

Mismo texto que en prueba. Verificación del script: las mismas 5 columnas en `true`.

Desde aquí las dos bases aceptan el radicado de entrada en las tres formas que confirmó Erika (`2026EE004812`,
`E-2026-123456` y 16 dígitos seguidos; `docs/backend/SCRIPT_61.md`). Con eso se cumplió la condición para publicar la 3.0
con el PR #250: se publicó desde main `933db68` el 26-dic-2026 ~1:40 a. m. (ejecución #74, run 52131674250,
«PUBLICADO Y VERIFICADO»).

## 4. Por verificar

- La lectura previa DESPUÉS del 61 en cada base («con el 61» y la misma `huella_radicados` que el 20-dic), que pide el
  paso 4 del orden de `docs/backend/SCRIPT_61.md`: no hay captura de ella.
- `filas_historico` de la base de prueba en la lectura del 20-dic: no quedó anotado.
- Registrar en la 3.0 un requerimiento con un radicado `E-…` y otro de 16 dígitos, con un caso ficticio en prueba.

Volver atrás: `supabase/consultas/deshacer_61.sql` (SQL Editor, con el «sí» de Erika). Se detiene si ya hay radicados en
los formatos nuevos.
