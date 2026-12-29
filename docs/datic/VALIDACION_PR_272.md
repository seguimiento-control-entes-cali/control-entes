# Validación del PR #272 · radicado u ORFEO largo que se montaba sobre la columna vecina

- Rama: `fix/radicado-largo-28dic`. Commit revisado: `26d8ec6` (implementador). Validador: agente distinto al
  implementador, 28-dic-2026.
- Alcance: en la 3.0 (`frontend/`), la clase `celda-recortada` con `title` en Requerimientos, Cumplimiento, Expediente
  de dependencia y Memoria del plan; prueba `frontend/src/app/RadicadoLargo28dic.test.tsx`.
- No se tocó Supabase, Render, `main` ni `src/` de la 2.x.

## Veredicto

**VALIDADO CON CORRECCIONES.** El arreglo del implementador es correcto y no cambia el diseño fuera de las celdas
recortadas. El mismo problema existía en 4 celdas del número de hallazgo en planes que el implementador dejó sin tocar;
se comprobó con los estilos y el código que también se montan, y se corrigieron igual (commit `1911bf4`).

## 1. El arreglo es correcto y no cambia el diseño

- Causa, leída en los estilos de la 2.x que la 3.0 importa tal cual (`frontend/src/styles/diseno-2x.css:6-19` importa
  `src/css/01` a `14`): `src/css/03-componentes.css:231-235` pone `white-space: nowrap` a `.tbl td.mono`, y
  `src/css/14-planes-de-mejoramiento.css:670-674` le pone `max-width: 20ch` (su `overflow-wrap: anywhere` no actúa
  porque `nowrap` impide partir la línea). Resultado: la celda mide 20ch y el texto sigue de largo sobre la columna de
  al lado.
- Regla del arreglo (`frontend/src/styles/base.css:68-73`, del PR #267): `max-width: 20ch; overflow: hidden;
  text-overflow: ellipsis; white-space: nowrap`. Conserva los mismos 20ch, así que el ancho de las columnas no cambia;
  solo oculta lo que sobra y pone «…». El PR solo cambió el comentario de esa regla, no la regla.
- `git diff origin/main...26d8ec6 --stat`: 7 archivos, todos en `frontend/` o `docs/`; ninguno en `src/`.
- Las celdas cambiadas conservan su clase `mono` y su `style` (Cumplimiento, `fontSize: '.76rem'`); lo que se muestra
  sigue siendo el mismo valor (`r.rad || '—'`, `r.orfR || '—'`, `r.radicado`, `x.radicado_orfeo || '—'`).

## 2. El `title` muestra el texto completo y es accesible

- Cada `title` usa el mismo campo que la celda muestra, y no se pone cuando la celda dice «—» (`|| undefined`):
  `PantallaRequerimientos.tsx:531`, `PantallaCumplimiento.tsx:272` y `:280`, `PantallaExpediente.tsx:379`,
  `Memoria.tsx:154`.
- El recorte es solo visual (`text-overflow`): el texto del nodo sigue completo, así que un lector de pantalla lo lee
  entero. Además, en Requerimientos la fila tiene `aria-label={'Ver el requerimiento ' + r.radicado}`
  (`PantallaRequerimientos.tsx:513`) y el detalle muestra el radicado completo como título de la ventana (`:134`).
- Limitación conocida (no es de este PR): `title` no aparece en pantallas táctiles ni con teclado; en esos casos el
  número completo está en el detalle o en el lector de pantalla.

## 3. Otras tablas con el mismo problema

Búsqueda: `grep -rn 'className="mono"' --include=*.tsx frontend/src` y búsqueda de celdas de varias líneas con radicado.
Las celdas con radicado u ORFEO que quedan sin la clase no están en una celda `td.mono` (por ejemplo
`PantallaInforme.tsx:559`, `<td>` sin `mono`, que sí puede crecer) o no son celdas de tabla (`PantallaTablero.tsx:85`,
`<small>`).

**Número de hallazgo (corregido por el validador):** las celdas `Evaluacion.tsx:201`, `Importar.tsx:424` y `:508` y
`Norma.tsx:669` son `<td className="mono">` dentro de `<table className="tbl">` (`Evaluacion.tsx:190`,
`Importar.tsx:410` y `:495`, `Norma.tsx:653`), o sea, la misma regla de 20ch sin partir. El número no tiene límite de
largo: el campo del formulario no tiene `maxLength` (`Formularios.tsx:641`), la base solo exige que no esté vacío
(`supabase/13_planes_mejoramiento.sql:47`) y la importación deja el texto entero si pasa de 20 caracteres y no
encuentra un número (`frontend/src/dominio/planes-importar.ts:776-783`, p. ej. «Observación administrativa con
incidencia…»). Con más de ~20 caracteres se montaba sobre «Calificación», «Incidencia» o «Acción». Se aplicó la misma
clase con `title={h.numero || undefined}` (`title={h?.numero || undefined}` en Norma) y se agregó a la prueba la
revisión de esas 4 celdas.

Otras celdas `mono` revisadas sin cambio: filas, porcentajes, conteos e ids (cortos por construcción); la huella
SHA-256 de Memoria ya se muestra cortada a 12 caracteres con `title` (`Memoria.tsx:163-165`). Observación baja, sin
corregir: `PantallaPlanes.tsx:1411` («cantidad de cantidad · %») solo pasaría de 20ch con cantidades de millones.

## 4. Mutaciones (quitar el arreglo y ver que la prueba falla)

Cada mutación se hizo en la copia del validador, se corrió `npx vitest run` y se devolvió el archivo
(`git status` al final: solo los cambios del validador).

| # | Mutación | Prueba | Resultado |
|---|---|---|---|
| 1 | `PantallaRequerimientos.tsx` como en `origin/main` | RadicadoLargo28dic | 2 fallan (la de pantalla y la de código) |
| 2 | `PantallaCumplimiento.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 3 | `PantallaExpediente.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 4 | `Memoria.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 5 | `Evaluacion.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 6 | `Importar.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 7 | `Norma.tsx` como en `origin/main` | RadicadoLargo28dic | 1 falla |
| 8 | Expediente: quitar solo el `title` | RadicadoLargo28dic | 1 falla |
| 9 | Cumplimiento: quitar solo la clase de la celda ORFEO (línea 278) | RadicadoLargo28dic | 1 falla |
| 10 | Requerimientos: `title={r.asunto …}` en lugar del radicado | RadicadoLargo28dic | 2 fallan |
| 11 | `base.css`: quitar `overflow: hidden` de `.celda-recortada` | FallasPantalla27dic (PR #267) | 1 falla |

11 de 11 detectadas. (En la primera pasada, la 9 no imprimió la línea de resultados; repetida sola: «1 failed | 8
passed».)

## 5. Pruebas lentas del implementador

`npx vitest run pruebas/fronteras.test.ts src/app/Planes.test.tsx` en la copia del validador, solas: «Test Files 2
passed (2) · Tests 10 passed (10) · Duration 57.38s (… tests 33.02s …)». Pasan sin tocarlas; con el equipo cargado
(varias pruebas a la vez) pueden acercarse al límite de 30 s por prueba (`frontend/vite.config.ts:73`,
`testTimeout: 30000`). Son lentitud del equipo, no una falla del PR (este PR no toca esos archivos).

## 6. Pruebas repetidas (salida real)

En la copia del validador (`npm ci` en la raíz y en `frontend/`), con los cambios del validador:

- `frontend/`: `npm run formato:revisar` → «All matched files use Prettier code style!»; `npm run lint` → sin errores
  (solo el aviso de `eslint-plugin-boundaries` sobre la opción `mode`, ya conocido); `npx tsc -b` → sin salida, código 0.
- `frontend/`: `npx vitest run src/app/RadicadoLargo28dic.test.tsx` → «Tests 9 passed (9)» (5 de radicado del
  implementador + Requerimientos en pantalla + 3 nuevas de número de hallazgo).
- `frontend/`: 11 archivos de las pantallas tocadas (`RadicadoLargo28dic`, `FallasPantalla27dic`, `PlanesImportar`,
  `VerSoporte`, `Cumplimiento`, `Expediente`, `PlanesDependencia`, `PlanesMemoria`, `PlanesNorma`, `Requerimientos`,
  `pruebas/datos-planes-importar`) con `--maxWorkers=2` → «Test Files 11 passed (11) · Tests 55 passed (55)».
- Raíz: `npm run formato:revisar` → «All matched files use Prettier code style!»; `npm run lint` → código 0.
- Raíz: `npm test` → código 1 por **una** prueba: «FALLA: funciones.test.cjs con TZ=UTC», con «Fatal JavaScript out of
  memory: MemoryChunk allocation failed during deserialization» (Node se quedó sin memoria; el equipo tiene ~5,9 GB).
  Repetida sola: `TZ=UTC node tests/funciones.test.cjs` → «OK: 4 verificaciones…», código 0; con
  `TZ=America/Bogota`, igual. No tiene relación con este PR (prueba de las funciones del servidor). Las pruebas de
  PGlite se omiten por no tener `CE_PGLITE` en el equipo, como siempre.

## 7. Correcciones del validador

- `1911bf4` «Número de hallazgo largo recortado en Evaluación, Importar y Nuevo plan (validador PR #272)»:
  `frontend/src/features/planes/Evaluacion.tsx`, `Importar.tsx`, `Norma.tsx` y 3 pruebas nuevas en
  `frontend/src/app/RadicadoLargo28dic.test.tsx`.
- Este documento y la fila del validador en `docs/datic/REGISTRO_AGENTES.md`.

Pendiente para quien una: esperar las comprobaciones de GitHub en verde. Al publicar la 3.0, mirar en el navegador
una fila con radicado largo en Requerimientos (debe verse «…» dentro de la columna y el número completo al pasar el
cursor); la prueba no mide el dibujo real porque jsdom no calcula anchos.
