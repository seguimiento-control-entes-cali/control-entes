# Validación del PR #144 · Decisiones de Erika del 8-dic-2026 (alojamiento propio y meta de 240)

Validador independiente (agente distinto del que escribió el PR), 8-dic-2026. Rama `docs/decisiones-erika-8dic`,
commit revisado `028c897` sobre `main` 156b004. Solo documentos.

## Veredicto

**APROBADO CON CORRECCIONES.** El texto del PR es fiel a las dos decisiones (citas dadas por el coordinador como
ciertas: «dijimos que los instalábamos nosotros mientras ellos decidían dónde» → P-15; meta de 240 simultáneos con
< 2 s y prueba con 80, 150 y 240), pero dejaba **contradicciones** en otras líneas de los mismos documentos. El
validador las corrigió en esta rama (mismo número de líneas en cada archivo, para no mover citas `archivo:línea`).

## Qué se comprobó

1. Diff completo `origin/main...028c897`: 4 archivos, 7 líneas (salida de `git diff --stat`).
2. Búsqueda de todas las menciones de `P-15`, `D-19` y de la meta de carga (`grep -rn` sobre `*.md`).
3. Que `docs/migracion/README.md:135` sea D-19 (sí, en 156b004 y en la rama).

## Contradicciones halladas y corregidas (en la rama)

| # | Archivo:línea | Problema | Corrección |
|---|---|---|---|
| 1 | `docs/backend/PREGUNTAS_ABIERTAS.md:12` (P-05) | Seguía diciendo «Falta confirmar … el margen de prueba (propuesta: 3 veces, unos 240)»: contradice la decisión del 8-dic | Anotada la ampliación a 240 con < 2 s y la prueba con 80, 150 y 240 |
| 2 | `docs/backend/PREGUNTAS_ABIERTAS.md:12` (P-05) | Citaba `docs/HOJA_DE_RUTA_README.md:136` (tabla de permisos); la meta está en `:148` (verificado en 156b004) | Cita cambiada a `:148` |
| 3 | `docs/backend/PREGUNTAS_ABIERTAS.md:22` (P-15) | La columna «opción recomendada» seguía con las opciones viejas y «D-19 sigue abierta» | Alineada con la decisión: alojamiento propio; D-19 (definitivo) sigue con DATIC |
| 4 | `docs/backend/PREGUNTAS_ABIERTAS.md:22` (P-15) | El texto mezclaba la frase de Erika con detalles (preproducción con `control-entes-prueba`, tamaño según B-44, cuenta creada por Erika, Ley 1581 y aviso a DATIC) que **no** están en la cita | Se marcó que esos detalles son el plan de Claude con su autonomía, no palabras de Erika |
| 5 | `docs/HOJA_DE_RUTA_README.md:16-17, :100, :157, :178` | Decían que el alojamiento lo decide DATIC y que «hay que preguntarles antes de construir» (pregunta 5) | «El definitivo lo decide DATIC; mientras tanto, alojamiento propio (Erika, 8-dic-2026, P-15)» |
| 6 | `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:265` (E4) | «Bloqueado … y confirmar E3», con E3 ya marcada `[x]` en el mismo PR | «(E3 ya confirmada el 8-dic-2026)» |
| 7 | `docs/migracion/README.md:599` | «Decidir D-19 (alojamiento) y desplegar en preproducción» | Aclarado: D-19 es el definitivo; mientras tanto, alojamiento propio |
| 8 | `docs/backend/DISENO_BACKEND.md:22` | «Meta: unos 80 usuarios … (no está escrita aún en `docs/`)» | Meta de hoy y meta de 240 con su fecha |

## Lo que NO se tocó a propósito (pendiente, para no chocar con otros PR)

- `docs/backend/PLAN_CONSTRUCCION.md:23` (B-00b) y `:296` (B-44): ya los cambia el PR #142 (rama
  `feat/backend-b44-prueba-carga`, diff revisado) con la meta de 240. `:294` (B-42 «Sí, con DATIC»): queda en el
  mismo bloque de cambio del #142; ajustarlo después de unir el #142 para no crear un conflicto.
- Documentos del expediente para DATIC que siguen diciendo **80 usuarios** como meta (los pone al día el PR #141 con
  el PDF; la decisión es posterior a su corte): `docs/datic/DOCUMENTO_DATIC.md:664`, `docs/datic/RESUMEN_EJECUTIVO.md:19`,
  `docs/datic/PREGUNTAS_FRECUENTES_TI.md:180-182`, `docs/datic/PRESENTACION_DATIC.md:24`,
  `docs/datic/LIMITACIONES_Y_PENDIENTES.md:65`, `docs/datic/INSTALACION_Y_MIGRACION.md:55, :505`,
  `docs/datic/ARQUITECTURA.md:388`, y `docs/backend/CONVIVENCIA_SIN_RIESGO.md:38, :175, :219`, `DISENO_BACKEND.md:37, :219, :230`
  (líneas de `main` 156b004). Hay que actualizarlos (y regenerar el PDF) tras unir #141 y #144.
- Citas previas desfasadas (no son de este PR): `DISENO_BACKEND.md:59` y `PLAN_CONSTRUCCION.md:272` citan
  `HOJA_DE_RUTA_README.md:148-150` como «orden de la hoja de ruta», pero esas líneas son la tabla de capacidad.
- `CLAUDE.md` (fuera del repositorio) y la memoria: anotar ahí las dos decisiones es tarea del coordinador.

## Pruebas

Solo documentos Markdown; `formato:revisar` (Prettier sobre `src/**`) y `lint` (ESLint de la app) se corrieron
igualmente antes del push (salida en el informe de entrega del validador).
