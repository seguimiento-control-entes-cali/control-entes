# Validación del PR #211 · Corte de agentes del 17-dic-2026

Validador: agente aparte (Opus), 17-dic-2026. Rama `docs/corte-agentes-17dic`, commit revisado 3e234e8.

**Veredicto: CON CORRECCIONES.** La cifra 270 (214 Opus, 49 Sonnet, 7 Haiku; 95, 117 y 58) es correcta al corte
2026-12-17T15:34:13Z, y se reproducen 204 (9-dic) y 141 (8-dic). Pero el programa `scripts/contar-agentes.mjs` tomaba
mal la hora de creación, el reparto por fecha tenía 2 agentes en el día equivocado y quedaba una cita vieja (141). Las
tres cosas se corrigen en esta rama.

## 1. Conteo propio (programa escrito sin mirar el del PR)

Lee los 273 `agent-*.meta.json` de las 5 sesiones (los que había a las 15:55 UTC) y toma como hora de creación la del
primer mensaje `"type":"user"` del `.jsonl` (el encargo).

| Corte (UTC) | Registros hasta el corte | Menos ajenos | Opus | Sonnet | Haiku |
|---|---|---|---|---|---|
| 2026-12-08T08:25:30Z | 142 | 141 (CNE) | 107 | 34 | 0 |
| 2026-12-09T12:22:00Z | 205 | 204 (CNE) | 158 | 39 | 7 |
| 2026-12-17T15:34:13Z | 272 | 270 (CNE y carreras de IA) | 214 | 49 | 7 |

El registro 273 es el de este validador (encargo a las 15:53:20 UTC, posterior al corte). Las tres cifras coinciden
con el PR.

## 2. Error encontrado en `scripts/contar-agentes.mjs` (corregido)

`horaDeCreacion` tomaba el primer `"timestamp"` del archivo. En 12 de los 273 registros, las primeras líneas son de tipo
`attachment`: copian horas de la sesión madre y pueden ser de horas antes del encargo. Ejemplo real: este validador,
creado a las 15:53:20 UTC, aparecía con la hora 13:17:46 UTC. Por eso, al repetir el conteo del PR ahora
(`--hasta=2026-12-17T15:34:13Z`), salía **271** (215 Opus; 118 validadores) en vez de 270. El 270 del PR salió bien
solo porque se contó antes de que existiera este agente. El resultado dependía de la hora en que se corriera.

Corrección: se toma la hora del primer mensaje `user` y, si no hay, la primera hora que aparezca. En los 273 registros,
el primer `user` está a 20,7 KB como máximo, dentro de los 64 KB que lee el programa. Se agregó a
`tests/contar-agentes.test.mjs` el caso «líneas attachment con horas viejas antes del encargo». Con el programa original
la prueba falla (AssertionError en la línea 62); con la corrección pasa: 33 verificaciones.
Después de corregir: 141, 204 y 270 (posteriores al corte: 1, este validador).

Consecuencia en `REGISTRO_AGENTES.md`: el reparto por fecha decía 16-dic: 30 y 17-dic: 10. Lo correcto es **28 y 12**.
Dos agentes con encargo del 17-dic a las 0:15 y 0:44 a. m. de Colombia aparecían el 16-dic por sus líneas `attachment`.
Se corrigió el reparto y la descripción del método.

## 3. Excluidos

- `agent-ade909871f080a503` (26-nov, Haiku, web-fetch): su encargo pide abrir cne.gov.co y buscar el consolidado de
  declaraciones políticas de la Ley 1909 de 2018. Es ajeno.
- `agent-a0fa3c5113a30dfef` (16-dic, Haiku, web-fetch): «Verificar tres carreras de IA», con páginas de universidades.
  Es ajeno.
- Se revisaron las descripciones de los 273 registros y el encargo de los 9 web-fetch. Los otros 7 son normas,
  Render y SIMEJORA, todos del proyecto. «Estrategia de presentación para premio» presenta esta misma aplicación al Plan
  Anual de Incentivos: es del proyecto. No queda ningún otro ajeno sin excluir.
- Los documentos para DATIC no nombran los proyectos ajenos: el registro dice «Consulta web ajena al proyecto».

## 4. Roles (muestra al azar de 10, semilla fija)

Validar PR #142 → validador; Validar PR 191 → validador; Revalidar correcciones B1 → validador; Backend B-36 parte 1 →
implementador; Implementar script 50 → implementador; Asignar dependencia al hallazgo → implementador; Pantalla para
completar la dependencia → implementador; Implementar backend B-30 y B-31 → implementador; Validar backend B-34 y B-35 →
validador; Investigar fechas planes mejoramiento → análisis. Los 10 cuadran.

También se revisaron las listas completas de implementadores y de análisis. Los casos dudosos son de juicio: «Plan conexión
en una semana» quedó como implementador y «Experto: Render despliega en verde» como análisis. No cambian la cifra total.
Desglose por rol y modelo recalculado: implementadores 64 Opus + 31 Sonnet; validadores 103 + 14; análisis 47 Opus,
4 Sonnet y 7 Haiku. Es igual al del PR.

Por verificar: la frase «coincide en 202 de 207 filas con la clasificación manual». Las filas del registro no tienen el
identificador del agente, así que no se pudo cruzar una por una.

## 5. Coherencia de documentos

- Búsqueda de «NNN agentes» en `docs/`: todos los documentos vigentes dicen **270 al 17-dic-2026**
  (DOCUMENTO_DATIC.md:571, PRESENTACION_DATIC.md:130 y :180, pdf/RESUMEN_EJECUTIVO.md:31, pdf/GOBIERNO_Y_OPERACION.md:52,
  RESUMEN_EJECUTIVO.md:28, PREGUNTAS_FRECUENTES_TI.md:277, CHULETA.md:48, EXPLICACION_SENCILLA.md:504 y :521).
- Corregido: `docs/presentacion/GUION_PRESENTACION.md:316` todavía citaba «141 agentes del proyecto» al 8-dic.
- Se conservan, porque son registros históricos: VALIDACION_PR_135.md, INFORME_REVISION_EDITORIAL_10DIC.md,
  VALIDACION_REVISION_EDITORIAL_10DIC.md y PLAN_EJECUCION_HOJA_DE_RUTA.md:345 (fila fechada del 8-dic).
- Las líneas que agrega el PR no traen «PR #» ni «CLAUDE.md». Fuera del alcance del PR y anteriores a él:
  `CHULETA.md:65` menciona `CLAUDE.md` (es una guía para Erika, no un entregable). En la diapositiva 11
  (PRESENTACION_DATIC.md:132) siguen «140 PR, 138 unidos… 8-dic-2026; actualizar antes de la cita»: es una cifra vieja,
  ajena al conteo de agentes.
- El PDF no se regeneró (el PR lo declara). El PDF impreso sigue con la cifra anterior hasta que se regenere.

## 6. Comprobaciones

Ver la sección «Ejecuciones» del comentario del PR: formato, lint, prueba de `contar-agentes` y estado de GitHub del
último commit.
