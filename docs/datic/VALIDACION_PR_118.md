# Validación del PR #118 · registro de agentes y documentos sin ventana de fin de año

Validador independiente (Sonnet), 7-dic-2026. Rama validada: `docs/registro-agentes-7dic` (cbcf3f7 y 6da849f). Correcciones en la rama
`validar/pr-118`, encima de 6da849f.

**Veredicto: APROBADO CON CORRECCIONES.** El PR tenía 2 errores reales (una fila repetida en el registro y 2 líneas de
desfase en `docs/migracion/README.md` que rompían referencias archivo:línea de otros documentos) y 3 menciones vigentes de la
ventana o la pausa. Los corregí en esta rama; sin ellas, no se debe unir.

## 1. Archivos cambiados

`git diff --stat origin/main...HEAD` (6da849f): solo `docs/backend/CONVIVENCIA_SIN_RIESGO.md`, `docs/datic/REGISTRO_AGENTES.md`,
`docs/migracion/README.md` y `docs/traslado/RETIRO_SENTISALUD.md` (4 archivos, 53 inserciones, 13 borrados). **Correcto.**

## 2. REGISTRO_AGENTES.md

- Registros de Claude Code (`agent-*.meta.json`, carpeta `.claude/projects/c--Users-erika-torres-…/`): 124 en total; **41**
  modificados después del 2026-12-07 04:10 UTC (`find -newermt`).
- De esos 41 se descuentan: B-30/B-31, script 44 y frente 2 (ya figuraban), este validador («Validar PR #118 documentos») y
  **«Validar PR #101 guarda del 40»**, que ya estaba anotado como validador n.º 39 (`REGISTRO_AGENTES.md:128`) y en la nota del tercer corte
  (`:35`: su archivo se volvió a modificar a las 05:02 UTC, por eso salió en la búsqueda). Quedan **36** nuevos, no 37.
- **Error 1 (corregido):** el PR repetía «Validar PR #101 guarda del 40» (fila de `:158`). Contado: 84 + 2 (script 44 y frente 2)
  + 36 = 122 = 123 registros (sin este validador) menos el excluido (Haiku); con la fila repetida salían 123. Quité la fila y
  ajusté la nota («36 agentes… no se repiten los 4 que ya figuraban»).
- Comparación de descripciones (script sobre los `.meta.json` contra la columna Tarea): **las 36 restantes coinciden tal cual**, sin
  faltantes ni repetidas (`comm`: solo quedan fuera los 3 ya anotados y este validador).
- Modelo: coincide con el `.meta.json` (3 validadores Sonnet: PDF regenerado PR #116, B-34/B-35 y el de este PR; no está en la
  tabla porque soy yo; el resto Opus).
- Rol según la regla del documento («Validar» = validador; implementar, corregir, preparar, terminar, resolver o ajustar =
  implementador; el resto = análisis): correcto en todas las filas con verbo de esa lista. **Observación (no corregida):** 5
  filas no traen verbo de la lista y se clasificaron como Implementador por su contenido: «Poner al día PR #100 backend»,
  «Script 45: cuentas nuevas inactivas y anon», «Script 46: PDF de soportes por dependencia», «Expediente: registro cerrado y
  fechas» y «Backend B-34 y B-35». Aplicada la regla al pie de la letra serían «análisis»; por contenido (scripts y código
  entregados en PR) son implementadores. El propio documento deja la clasificación definitiva para el cuarto corte (8-dic).
- Columna Rama/PR, comprobada con la API pública de GitHub (`/pulls/N`): #98 (feat/auditoria-sin-celular), #100 (feat/backend-b24-27),
  #102, #103, #104, #105 (`docs/norma-reg-org-0073`), #106 (`docs/auditoria-completa-7dic`), #107, #108, #109, #110, #111, #112, #113,
  #114, #115, #116 y #117 existen y están unidos; los temas coinciden con la tarea. Ramas `feat/backend-b34-35` y
  `fix/script-37-listo-prueba` existen en `origin`. **Por verificar:** `validar/b34-35` existe solo en el equipo (worktree
  `pruebas-ramas/validar-b34-35`), todavía no en `origin`; que el validador del PDF revisó también el #117 (el CLAUDE.md dice que
  #115, #116 y #117 se validaron, pero no leí su informe); que las tareas de PR #112 (auditor, hallazgos, guía) tocaron ese PR:
  el PR #112 sí contiene `AUDITORIA_EXPEDIENTE_DATIC.md`, `VALIDACION_EXPEDIENTE.md`, `VALIDACION_CORRECCIONES_AUDITORIA.md`,
  `docs/presentacion/*` (lista de `/pulls/112/files`).
- Formato de la tabla: Prettier realinea las tablas; la tabla nueva quedaba sin alinear (ver §4). Alineada.

## 3. Ventana de fin de año y pausa

Texto de referencia: CLAUDE.md, «RESPUESTAS de Erika (7-dic-2026, mañana)», punto (b): «voy a trabajar todo el tiempo» → ya no hay
ventana cerrada del 18-dic al 7-ene; tampoco aplica la «pausa por vacaciones del 23-dic al 7-ene».

- Los textos nuevos de `CONVIVENCIA_SIN_RIESGO.md:17` y `:119-120`, `migracion/README.md:469-473` y `RETIRO_SENTISALUD.md:22-23`,
  `:116`, `:125`, `:216` **coinciden** con el punto (b), citan la fecha (7-dic-2026) y la frase de Erika.
- El paso 5 de `RETIRO_SENTISALUD.md:22-23` y la fila 5 de la tabla (`:125`) **siguen pidiendo el «sí» expreso de Erika**
  («configuración de autenticación»). «Desde el 20-dic» = dos semanas después del aviso del 6-dic (CLAUDE.md, paso 2 hecho el
  6-dic): coherente.
- **Error 2 (corregido): menciones vigentes que el PR dejó** (búsqueda `ventana|pausa|18-dic|19-dic|23-dic|7-ene|6-ene|2027-01` en los 3 archivos):
  - `docs/migracion/README.md:577`: encabezado «Etapa 2 … pausa del 2026-12-23 al 2027-01-07» → ahora «la pausa por vacaciones ya no rige».
  - `docs/migracion/README.md:718`: «Pausa: 2026-12-23 → 2027-01-07. Sin cambios en producción del 2026-12-19 al 2027-01-06.» → tachado y «Ya no rigen».
  - `docs/traslado/RETIRO_SENTISALUD.md:121`: paso 1 «Antes del 18-dic-2026» → «Hecho el 6-dic-2026 (~11:08 p. m., después del paso 2)…».
    Ojo: en el primer intento de mi corrección escribí «justo antes del paso 2»; el CLAUDE.md («Autonomía») dice que el paso 2 fue ~10:40 p. m. y el paso 1 ~11:08 p. m.; lo dejé como «después del paso 2».
  - Se dejan a propósito: `README.md:727` (bitácora histórica de la revisión 4, describe lo que se decidió el 30-oct) y
    `RETIRO_SENTISALUD.md:115` (texto original, seguido de «Ya no rige»).
  - `CONVIVENCIA_SIN_RIESGO.md:124` («dentro de la ventana») se refiere a los 8 días de conexión, no a la ventana de fin de año: correcto.
- **Referencias archivo:línea rotas por el PR (Error 3, corregido):** el PR dejaba `docs/migracion/README.md` en 753 líneas
  (main: 755), porque reemplazó 5 líneas por 3. Todas las referencias a líneas posteriores a 473 quedaban 2 líneas corridas:
  comprobado, con 6da849f la línea 752 es «Contenido a lo ancho de la pa…» (la cita decía «17-nov-2026: recorrido de 71
  pantallas», usada en `datic/RESUMEN_EJECUTIVO.md:18`, `PREGUNTAS_FRECUENTES_TI.md:39`, `presentacion/CHULETA.md:69`,
  `GUION_PRESENTACION.md:285`, `VALIDACION_GUIA.md:101`) y la 728 es otra fila (la que cita `backend/INVENTARIO.md:10,:52,:133` y
  `PLAN_CONSTRUCCION.md:329`); `git grep` encontró ~20 referencias a líneas ≥ 469 en 11 archivos. Corrección: el bloque se reescribe
  en 5 líneas (dos viñetas) para que el archivo vuelva a tener **755 líneas** y todas esas citas siguen valiendo
  (comprobado: línea 728 = «Revisión 3», línea 752 = «Preparación del piloto con Control Int…», igual que en main).
  `README.md:469-473` (citado en `PLAN_CONSTRUCCION.md:332` y `VALIDACION_REGISTRO_CERRADO.md:49`) sigue siendo el bloque de las condiciones.
  `CONVIVENCIA_SIN_RIESGO.md` pierde 1 línea (222 vs 223) a partir de la 119: las referencias a ese archivo en `docs/` son
  `:14, :15, :17, :20-38, :37-38, :51, :63-69, :42-47, :69, :98` (todas ≤ 105: no se mueven). `RETIRO_SENTISALUD.md` gana 1 línea desde la 23: ninguna otra referencia `RETIRO_SENTISALUD.md:N` en `docs/`.

**Pendiente fuera de estos 3 archivos (no corregido, lo reporto):**
- `docs/backend/PLAN_CONSTRUCCION.md:331-332`: «Calendario: sin cambios en producción del 19-dic al 6-ene y pausa del 23-dic al 7-ene…: los bloques A a C se pueden avanzar; D y E esperan». Sigue como condición vigente. El CLAUDE.md dice actualizarlo cuando los frentes no lo estén editando.
- `docs/datic/DOCUMENTO_DATIC.md:745`: «Sin cambios en producción del 19-dic-2026 al 6-ene-2027 (`CONVIVENCIA_SIN_RIESGO.md:17`)»: la cita ahora lleva a una línea que dice que ya no rige. Es del expediente (hay PDF generado a partir de él; regenerarlo si se cambia).

## 4. Prettier

Comando: `node node_modules/prettier/bin/prettier.cjs --stdin-filepath <archivo>`, contando líneas que Prettier cambiaría (`diff`). El
script del proyecto (`npm run formato:revisar`, `package.json:17`) solo revisa `src/**/*.{js,css}`: los `.md` de `docs/` no entran en esa
revisión y ya en main fallan (`--check` marca los 4 archivos también en main).

| Archivo | main | PR (6da849f) | esta rama |
|---|---|---|---|
| `REGISTRO_AGENTES.md` | 209 | **283** (empeoraba: tabla nueva sin alinear) | **203** (mejor que main) |
| `migracion/README.md` | 466 | 466 | 466 |
| `CONVIVENCIA_SIN_RIESGO.md` | 94 | 94 | 94 |
| `RETIRO_SENTISALUD.md` | 75 | 75 | 75 |

Corrección: la tabla «Anotados después del corte» se pasó por Prettier (solo ese bloque, para no reformatear el resto del archivo).

## 5. Qué NO verifiqué

- El contenido de los PR #98–#117 más allá de que existen, están unidos y su título coincide con la tarea.
- Que cada agente haya hecho exactamente lo que dice su descripción (solo se copia tal cual del registro).
- Pruebas automáticas (`npm test`, lint): el PR solo cambia documentos Markdown; no las ejecuté.
- `validar/b34-35`: aún no está en `origin`.
