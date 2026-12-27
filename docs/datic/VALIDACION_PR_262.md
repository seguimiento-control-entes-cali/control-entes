# Validación del PR #262 (documentos de las ejecuciones del 26-dic-2026)

Validador distinto del implementador, 26-dic-2026. Rama `docs/ejecuciones-26dic` (commit del implementador `965713d`).
No se consultó Supabase: los valores de las ejecuciones se compararon con los datos de referencia que pasó el coordinador
(capturas del panel que envió Erika y comprobaciones con `curl` del coordinador).

**Veredicto: VALIDADO CON CORRECCIONES.**

## 1. Cifras, huellas, horas y citas

| Dato del PR                                                                                        | Comprobación                                                                                                                             | Resultado                                 |
| -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| md5 del 60 `984cd041…`                                                                             | `md5sum supabase/60_motivo_cierre_y_eliminacion.sql` → `984cd041334b2130fff6f687f9dd0935`                                                | Igual                                     |
| md5 del 61 `ec07041a870eb8f1fd01196ac081b2fa`                                                      | `md5sum supabase/61_formatos_radicado.sql` → igual (el archivo de main empieza por `--`; la línea vacía la agregó el archivo para pegar) | Igual                                     |
| `index.ts` de 1e9ad1d, md5 `dfe732cb…`, 191 líneas                                                 | `git show 1e9ad1d:…/index.ts \| md5sum` y `842d722` → `dfe732cb733443e09c88c00f36ed5004`; `wc -l` 191                                    | Igual; mismo archivo en 1e9ad1d y 842d722 |
| `cifrado.js` sin cambios (`fd7765fb…`)                                                             | md5 igual en 998d938, 1e9ad1d y 842d722                                                                                                  | Igual                                     |
| Volver atrás: `index.ts` de 998d938, md5 `4422c38bab29735a6bd00aa6d08af629`                        | `git show 998d938:…/index.ts \| md5sum`                                                                                                  | Igual                                     |
| `index.ts:47` trae `pm_motivos`                                                                    | línea 47: `['pm_motivos', 'id'],`                                                                                                        | Correcto                                  |
| `60:41` (publicar antes la 3.0) y `60:21-23` (función después del script)                          | líneas leídas                                                                                                                            | Correcto                                  |
| `61:89` (orden con «drop»)                                                                         | línea 89: `alter table … drop constraint requerimientos_radicado_fmt;`                                                                   | Correcto                                  |
| `lectura_previa_61.sql`, `deshacer_61.sql`                                                         | existen en `supabase/consultas/`                                                                                                         | Correcto                                  |
| 61: prueba 1:16 a. m., producción 1:17 a. m., 5/5 `true`                                           | datos de referencia                                                                                                                      | Igual                                     |
| 3.0: main 933db68, ejecución #74, run 52131674250, ~1:40 a. m.                                     | datos de referencia; `933db68` existe en main                                                                                            | Igual                                     |
| 60 en producción 4:46-4:59 a. m.: lectura previa, 10/10 y lectura posterior                        | las 14 cifras de cada tabla contra los datos de referencia                                                                               | Iguales, en el mismo orden                |
| Función `respaldo` 5:03 a. m., «Successfully updated edge function», 3 × 401, `/v3/` 200           | datos de referencia                                                                                                                      | Igual                                     |
| Lectura previa del 61 del 20-dic (huellas `b183dfee…` y `d41d8cd9…`, 4/0 filas, 204 del histórico) | anotada en el registro de decisiones del proyecto                                                                                        | Igual                                     |

## 2. «Las copias diarias no van cifradas»

La frase que quitó el implementador era falsa. Fuentes:

- `supabase/functions/respaldo/index.ts:18-21`: si existe el secreto `RESPALDO_CLAVE`, el archivo se guarda cifrado con
  AES-256-GCM; `:168`: si no, se guarda sin cifrar y deja el aviso «Copia guardada SIN cifrar».
- `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-60 y `docs/RESPALDOS.md:34`: la copia diaria de producción del 17-dic-2026
  (`respaldo_2026-12-17_2300.json.gz`, 416 KB) salió cifrada.

Texto que queda (respaldado por esas fuentes): «Salen cifradas con AES-256-GCM mientras exista el secreto `RESPALDO_CLAVE`
(la de producción del 17-dic-2026 salió cifrada); si faltara, se guardan sin cifrar y queda un aviso.» Se agregaron esas
fuentes a la nota de la sección.

## 3. Ensayo de recuperación

`docs/backend/ENSAYO_RECUPERACION.md` §3 (en main desde ac49629): ejecución 52132888313 del 26-dic-2026, **13 de 13** en
los dos casos, 0 intentos de hablar con los proyectos reales; §5: no es el RTO, no se hizo en un proyecto en la nube ni en
un servidor de la Alcaldía. El texto del PR dice lo mismo (solo datos ficticios, dentro de GitHub Actions, 13/13, sin nube
ni Alcaldía, sin tiempo con personas): no exagera.

## 4. Correcciones aplicadas (commit de este validador)

1. **Rama al día con main** (`ac49629`, PR #258 unido). Conflicto en `docs/presentacion/EXPLICACION_SENCILLA.md`: main traía
   otra vez «no van cifradas»; se conservó el texto del PR más la frase del punto 2. La cita «rama `feat/ensayo-recuperacion`,
   PR #258» pasa a «PR #258» (el documento ya está en main). `REGISTRO_AGENTES.md`: todas las filas conservadas.
2. **`docs/backend/SCRIPT_61.md`**: decía «pasos 1 a 6 hechos», pero los pasos 4 y 5 piden la lectura previa DESPUÉS del 61
   y `EJECUCION_SCRIPT_61.md` §4 dice que no hay captura de ella. Ahora: «1, 2, 3 y 6 hechos; 4 y 5 salvo la lectura
   posterior (por verificar)».
3. **`docs/backend/SCRIPT_60.md`**: decía «1 a 4b hechos»; el 4b pide comprobar la copia siguiente con `pm_motivos`, que
   sigue por verificar (`EJECUCION_SCRIPT_60.md` §5). Ajustado.
4. **`docs/datic/INSTALACION_Y_MIGRACION.md:215`**: decía «producción aún no lo tiene» (cifrado del celular). Falso:
   `docs/backend/EJECUCION_SCRIPT_42.md` (encabezado y tabla «Resultados») registra el 42 en producción el 18-dic-2026,
   10/10 `true`. Corregido con esa cita.
5. **L-05 y L-37** de `LIMITACIONES_Y_PENDIENTES.md`: ya los actualizó el PR #258 en main («ensayada solo dentro de GitHub
   Actions, con datos ficticios»; L-37 «Parcial: ensayada con archivos ficticios»). Con la unión quedan así; no hizo falta
   cambiarlos.

## 5. Formato y comprobaciones de GitHub

Ver la sección 6 (se completa tras correr Prettier 3.10.3 y leer las comprobaciones del último commit).

## 6. Resultado de Prettier 3.10.3

`npx prettier@3.10.3 --check` sobre los 9 archivos tocados: 6 marcan formato (`EJECUCION_SCRIPT_60.md`, `SCRIPT_60.md`,
`SCRIPT_61.md`, `LIMITACIONES_Y_PENDIENTES.md`, `REGISTRO_AGENTES.md`, `INSTALACION_Y_MIGRACION.md`), y **los mismos 6 ya
fallaban en main** (`git show origin/main:<archivo>` revisado con la misma versión y `.prettierrc.json`); no se reformatearon
para no mezclar cambios. Este informe se formateó con Prettier 3.10.3. GitHub no revisa `docs/`: `formato:revisar` solo mira
`src/**/*.{js,css}` (`package.json:17`).

## 7. Comprobaciones de GitHub

Commit `6f100ae` (unión con main `ac49629` y correcciones de este validador): 16 comprobaciones, todas `success` o
`skipped` (leídas con la API de GitHub el 26-dic-2026; entre ellas `pruebas`, `frontend (UTC)`, `frontend (America/Bogota)`
y `backend-puerta`). Este apartado va en un commit posterior que solo toca este informe.

## 8. Fuera de este PR (ya estaban así en main; no se cambiaron)

Frases viejas sobre la recuperación en otro servidor, que contradicen L-05 tras el PR #258:
`docs/datic/ANEXO_EVIDENCIAS.md:1244`, `docs/datic/demo/PREGUNTAS_PREVISTAS_DATIC.md:99`, `docs/presentacion/CHULETA.md:43`
(además dice «Sin CSP» y «sin prueba de carga») y `docs/presentacion/FRASES_DE_APOYO.md:87`. Conviene ponerlos al día en un
PR aparte de documentos.

## 9. Listo para unir

Sí, cuando el último commit de la rama termine en verde en GitHub. Siguen por verificar (anotado en los documentos, no
bloquea la unión): la lectura posterior del 61 en las dos bases, la copia de las 11 p. m. con `pm_motivos` en prueba y en
producción, la versión y la huella de la función `respaldo` en producción, y el paso 5 del 60 en la 3.0.
