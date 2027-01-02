# Validación del PR #294 · oficios de remisión en Planes al cambiar de año

- Rama: `fix/oficios-cambio-de-anio` (commits del implementador 4d661e4 y 230af4c).
- Validador: agente aparte (Opus), 2-ene-2027. No unió el PR, no publicó y no tocó Supabase.
- Veredicto: **VÁLIDO CON CORRECCIONES** (solo pruebas: 3 casos nuevos; el código de la app no se cambió).

## 1. Qué corrige el PR

`useOficios` (frontend/src/features/planes/Oficio.tsx) pedía solo la vigencia del año en curso. El 1-ene-2027, sin
requerimientos de 2027, la lista para enlazar el oficio de remisión quedaba vacía. Ahora pide el año en curso y el
anterior (`vigenciasOficios`, frontend/src/dominio/vigencias.ts:58) con `useQueries` y une las dos listas sin repetir
(`unirOficios`, Oficio.tsx:46-56; `combine`, Oficio.tsx:70).

## 2. Revisión punto por punto

| Punto | Resultado |
|---|---|
| Causa de raíz | Corregida para el caso del 1 de enero: la lista ya no depende de que exista el año nuevo. |
| Unión sin repetir ni perder | Correcta. Se recorre primero el año en curso y se descarta un `id` ya visto (Oficio.tsx:46-56). No se pierde nada: toda fila de cualquiera de las dos listas entra salvo un `id` repetido. Puede repetirse un `id` si la caché de un año quedó vieja (por ejemplo, tras corregir un requerimiento). En ese caso queda la copia del año en curso. Prueba nueva. |
| Carga y error | `unirOficios` usa `data ?? []` de cada lista. Si una falla, se muestran los oficios de la otra. Antes, si la consulta fallaba, la lista quedaba vacía y sin aviso (`q.data ?? []`), así que esto no empeora. Mientras cargan, la lista está vacía, como antes. Prueba nueva. |
| Llaves de caché | Usa la misma llave `['requerimientos', año]` y la misma `queryFn` (`requerimientos.lista(v)`) que `useRequerimientosVivos` (features/requerimientos/comun.tsx:119), `useAbiertosTodasLasVigencias` (comun.tsx:153) y `ProveedorVigencia` (comun.tsx:49). Los datos son de la misma forma, así que no hay choque y la caché se comparte. Las invalidaciones `['requerimientos']` (Corregir, Reabrir, Carga, CerrarConOrfeo, etc.) también refrescan los oficios. Prueba nueva: si la caché ya tiene el año anterior, no se vuelve a pedir. |
| Zona horaria | `vigenciasOficios` usa `anioActual`, que toma el año de Colombia (`fechaColombia`, vigencias.ts:7). Las pruebas fijan 04:00 UTC del 1-ene (31-dic, 11 p. m. en Colombia), que da 2026/2025, y 05:30 UTC, que da 2027/2026. La mutación que usa el año en UTC se detecta. |
| Usos de `useOficios` | Formularios.tsx:148 (selector del oficio, con filtro por asunto), Importar.tsx:59 y :138 (`oficioSugerido`), Norma.tsx:67 y :72 (búsqueda por `requerimiento_id`), Oficio.tsx:94 y :171 (tarjeta y ventana de aprobar). Todos reciben un arreglo con la misma forma que antes. Ninguno depende de que todas las filas sean de un solo año. `oficioSugerido` ya prefería los abiertos y busca por número y año de la actuación (dominio/planes-oficio.ts:33-50): con dos años hay más candidatos, pero la clave incluye el año, así que no hay riesgo de confundirlos. |
| Carga al backend | Cada pantalla de Planes hace una petición más, `GET /requerimientos?vigencia=<año anterior>`. React Query comparte las peticiones en curso, así que varias tarjetas no multiplican las consultas. La caché se reutiliza si ya la pidió otra pantalla. En el registro de Render del 28-dic esa consulta tardó entre 50 y 108 ms (CLAUDE.md, grupo 2). Impacto: bajo. |

## 3. Observaciones (no bloquean; por decidir aparte)

- **O-1 (baja, venía de antes):** un plan enlazado a un oficio de hace DOS años o más sigue sin mostrar su tarjeta
  (`reqs.find`, Oficio.tsx:98 y :179; Norma.tsx:72). En el selector del formulario (Formularios.tsx:418-428), el
  oficio enlazado no aparece como opción. Los planes duran más de un año, así que puede pasar. La solución de raíz
  sería pedir por `id` el requerimiento enlazado. **Por verificar:** a qué vigencia pertenecen los oficios enlazados
  a los 3 planes de producción. No se consultó Supabase.
- **O-2 (baja):** `useMemo(() => vigenciasOficios(), [])` (Oficio.tsx:67) fija los años al montar la pantalla.
  Si una pestaña de Planes sigue abierta a medianoche del 31-dic, sigue con los años viejos hasta que se cambie de
  pantalla. Antes el año se recalculaba en cada dibujo. Es el mismo criterio de `ProveedorVigencia` y
  `useAbiertosTodasLasVigencias` (comun.tsx:41 y :152), y el efecto es menor (se ven 2026 y 2025 en vez de 2027 y 2026).
- **O-3 (baja):** si la consulta falla, no se muestra ningún aviso, igual que antes del PR.

## 4. Corrección hecha por el validador

Se agregaron 3 pruebas a frontend/src/features/planes/Oficio.test.tsx. `montar` ahora acepta otra base, una forma
de preparar la caché y una vigencia que falla:
1. Un `id` presente en las dos listas sale una sola vez, con la copia del año en curso.
2. Con la caché `['requerimientos', 2026]` ya cargada, solo se pide 2027. Esto comprueba que se comparte la llave.
3. Si falla la lista de 2027, siguen los oficios de 2026.

## 5. Mutaciones (8, propias)

Script: scratchpad/v294/mut.cjs. Cada mutación se aplica, se corre `npx vitest run src/features/planes/Oficio.test.tsx`
y se restaura el archivo. «Originales» = las 3 pruebas del implementador. «Con las nuevas» = las 6 pruebas.

| Mutación | Originales | Con las nuevas |
|---|---|---|
| M1 solo el año en curso (`[a]`) | detectada (3 fallan) | detectada (5 fallan) |
| M2 año siguiente en vez del anterior | detectada (3) | detectada (5) |
| M3 orden invertido (`[a-1, a]`) | detectada (2) | detectada (3) |
| M4 año en UTC (`getUTCFullYear`) | detectada (2) | detectada (2) |
| M5 sin quitar repetidos | **sobrevive** | detectada (1) |
| M6 solo la primera lista | detectada (2) | detectada (4) |
| M7 otra llave de caché (`['oficios', v]`) | **sobrevive** | detectada (1) |
| M8 una lista con error deja todo vacío | **sobrevive** | detectada (1) |

Con las pruebas nuevas se detectan las 8 de 8. Después de cada mutación, `git status` mostró solo la prueba
modificada: el código quedó restaurado.

## 6. Pruebas (salida real, equipo del validador, worktree propio con `npm ci`)

- `frontend/ npm run verificar`: tipos de la base, huella, formato, tipos y lint en verde. En `vitest run`:
  `Test Files 1 failed | 149 passed (150)`, `Tests 1 failed | 992 passed (993)`, 375 s. La única falla fue
  `pruebas/fronteras.test.ts > features/ no puede usar datos/supabase` por **tiempo** (`Test timed out in 30000ms`;
  tardó 35.683 ms).
  - Repetida sola: `npx vitest run pruebas/fronteras.test.ts`: `Test Files 1 passed (1)`, `Tests 6 passed (6)`, 21,46 s.
  - `npm run build` (el último paso de `verificar`, que no llegó a correr por la falla de tiempo): terminó bien
    (`precache 21 entries`, `files generated`).
  - `Oficio.test.tsx` solo: `Tests 6 passed (6)`.
- En la raíz: ver la sección 7.

## 7. Raíz

- `npm run formato:revisar`: `All matched files use Prettier code style!` (salida 0).
- `npm run lint`: salida 0.
- `npm test`: `Todas las pruebas pasaron en UTC y America/Bogota.` (salida 0). Hubo 92 líneas «OMITIDA» por falta de
  PGlite (`CE_PGLITE` no indicado en este equipo). Esas pruebas no corrieron aquí.
