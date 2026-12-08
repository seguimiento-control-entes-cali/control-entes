# Validación del PR #146 · Expediente DATIC con la meta de 240 usuarios

Validador independiente (agente de documentos), 8-dic-2026. Rama `docs/expediente-meta-240`, commit revisado `8166503`
sobre `main` `1d27017`. Worktree propio `pruebas-ramas/val-146`.

**Veredicto: APROBADO CON CORRECCIONES** (hechas en la misma rama; ver §4).

## 1. Fuente de lo decidido (leída en `main`, en esta tarea)

- `docs/HOJA_DE_RUTA_README.md:148`: hoy unos 80 usuarios simultáneos; decidido por Erika el 8-dic-2026: aguantar 240
  (3 veces) con menos de 2 s; la prueba B-44 mide 80, 150 y 240.
- `docs/backend/PREGUNTAS_ABIERTAS.md:12` (P-05): misma ampliación a 240, con cita a `HOJA_DE_RUTA_README.md:148`.
- `docs/backend/PREGUNTAS_ABIERTAS.md:22` (P-15): el backend se enciende en un alojamiento propio mientras DATIC decide
  el definitivo (D-19); primero preproducción sin datos reales.
- `docs/migracion/README.md:135` (D-19): «El definitivo lo decide DATIC; mientras tanto, alojamiento propio».

## 2. Los 10 cambios del PR

| Archivo:línea | Resultado |
|---|---|
| `docs/datic/RESUMEN_EJECUTIVO.md:19` | Fiel (240, hoy unos 80, decisión del 8-dic). La cita solo apuntaba a `PLAN_CONSTRUCCION.md:23`, que en `main` dice **80** (no 240): se agregó `HOJA_DE_RUTA_README.md:148` (§4) |
| `docs/datic/PREGUNTAS_FRECUENTES_TI.md:180-182` | Fiel; cita `PLAN_CONSTRUCCION.md:23` (80) y `HOJA_DE_RUTA_README.md:148` (240, B-44 con 80/150/240): ambas correctas para lo que respaldan |
| `docs/datic/LIMITACIONES_Y_PENDIENTES.md:65` (L-14) | Fiel |
| `docs/datic/DOCUMENTO_DATIC.md:666` (AD-4) | Fiel |
| `docs/datic/PRESENTACION_DATIC.md:24` | Fiel |
| `docs/datic/INSTALACION_Y_MIGRACION.md:55` y `:505` | Fiel |
| `docs/backend/CONVIVENCIA_SIN_RIESGO.md:38` | Fiel a P-15 y D-19 |
| `docs/backend/CONVIVENCIA_SIN_RIESGO.md:175` | Fiel (referencia del monitor: 240, P-05) |
| `docs/backend/CONVIVENCIA_SIN_RIESGO.md:219` | Fiel (carga 80, 150 y 240) |

Número de líneas: igual en `main` y en la rama para los 7 archivos (conteo con `git show origin/main:… | wc -l` y `wc -l`):
CONVIVENCIA 222/222, DOCUMENTO_DATIC 826/826, INSTALACION_Y_MIGRACION 514/514, LIMITACIONES 155/155,
PREGUNTAS_FRECUENTES 293/293, PRESENTACION 158/158, RESUMEN_EJECUTIVO 73/73. Cada parte del diff reemplaza una línea por una.

Nota sobre `PLAN_CONSTRUCCION.md:23`: en `main` dice 80. La rama `feat/backend-b44-prueba-carga` (en curso) lo cambia
para incluir 240; al unirse, la cita también respaldará 240.

## 3. Otras menciones revisadas en `docs/datic` y `docs/backend`

Búsqueda: `grep` de «80» junto a usuarios/simultáneos/carga y de «alojamiento» en ambas carpetas. Excluidas: informes de
validación y auditoría fechados (históricos) y las líneas que cambian las ramas en curso (DISENO §8 `:200`, `:219`,
`:230`, INSTALACION_SERVIDOR `:50`, `:318`, PLAN_CONSTRUCCION `:23`, `:296` en `feat/backend-b44-prueba-carga`).

Inconsistentes con lo decidido, corregidas (§4): DOCUMENTO_DATIC `:86`, `:347`, `:727`; LIMITACIONES `:64` (L-13);
CONVIVENCIA `:140`; DISENO_BACKEND `:37`, `:465`.

Coherentes, sin cambio: PREGUNTAS_ABIERTAS `:29` (P-21: «unos 80» es la carga real de hoy); DISENO `:366` (V-06, fila de
una validación anterior); LIMITACIONES `:123` y PREGUNTAS_FRECUENTES `:232` (hablan del alojamiento definitivo, que sigue
siendo de DATIC).

**No corregidas para no chocar con ramas en curso (quedan para después de unirlas):**
- `docs/backend/PREGUNTAS_ABIERTAS.md:31` (P-23): «Referencia de lentitud: menos de 2 segundos … con 80 usuarios (P-05)»;
  debería decir 240 como CONVIVENCIA `:175`. La rama `feat/frontend-b50-interruptor` cambia la línea vecina `:30`
  (riesgo de conflicto).
- `docs/backend/PLAN_CONSTRUCCION.md:294` (B-42 «Sí, con DATIC»): con P-15 la preproducción es propia. La rama
  `fix/backend-rs1-menos-viajes` inserta una línea después de `:295` y `feat/backend-b44-prueba-carga` cambia `:296`.
- El PDF del expediente (`docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf`) no se regeneró en este PR:
  sigue con la meta anterior hasta su próxima generación (por verificar al regenerarlo).

## 4. Correcciones hechas en la rama (una línea por una, sin cambiar el número de líneas)

| Archivo:línea | Antes | Después |
|---|---|---|
| `docs/datic/RESUMEN_EJECUTIVO.md:20` | cita solo `PLAN_CONSTRUCCION.md:23` | agrega `docs/HOJA_DE_RUTA_README.md:148` |
| `docs/datic/DOCUMENTO_DATIC.md:86` | «Meta de diseño: unos 80 simultáneos» | «Hoy unos 80; meta (Erika, 8-dic-2026): aguantar 240» + cita `HOJA_DE_RUTA_README.md:148` |
| `docs/datic/DOCUMENTO_DATIC.md:347` | «alojamiento y carga bloqueados por DATIC» | preproducción en alojamiento propio (P-15), por montar; B-44 pendiente; el definitivo lo decide DATIC |
| `docs/datic/DOCUMENTO_DATIC.md:727` | «(preproducción y producción) … falta dónde correrlo» | «(definitivo)»; mientras DATIC decide, alojamiento propio sin datos reales (P-15) |
| `docs/datic/LIMITACIONES_Y_PENDIENTES.md:64` | «B-42 y B-44 bloqueados hasta decidir alojamiento con DATIC» | esperan el alojamiento propio de preproducción (P-15); el definitivo lo decide DATIC |
| `docs/backend/CONVIVENCIA_SIN_RIESGO.md:140` | «en el alojamiento que defina DATIC (B-42)» | en el de preproducción (B-42): propio mientras DATIC decide el definitivo (P-15) |
| `docs/backend/DISENO_BACKEND.md:37` | «el alojamiento lo decide DATIC» | el definitivo lo decide DATIC y, mientras tanto, uno propio (P-15) |
| `docs/backend/DISENO_BACKEND.md:465` | «impacto en 80 usuarios» | «con 80, 150 y 240 usuarios (meta: 240)» |

Conteo de líneas después: LIMITACIONES 155, DOCUMENTO_DATIC 826, DISENO_BACKEND 1944, CONVIVENCIA 222, RESUMEN 73 (iguales
a `main`).

## 5. Comprobaciones

`npm run formato:revisar`: «All matched files use Prettier code style!». `npm run lint`: construcción demo y ESLint sin errores
(salida sin avisos). Ambos revisan `src/`; los `.md` no están en su alcance (`package.json:17-18`).
