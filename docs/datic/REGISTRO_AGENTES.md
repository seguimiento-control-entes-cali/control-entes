# Registro de agentes · Control de Entes

> **Qué es:** cuántos agentes de IA (Claude) se crearon para este proyecto, con qué papel y para qué tarea.
> **Corte:** 17-dic-2026, 10:34 a. m. de Colombia (sexto corte; antes: 5-dic, 5-dic al cierre, 6-dic, 8-dic y 9-dic). **Regla de Erika (5-dic-2026):** este registro se actualiza cada vez que se crea un agente, y la
> diapositiva de agentes de `PRESENTACION_DATIC.md` cada 2 días.
> **Fuente:** los registros de agentes que Claude Code guarda en el equipo de desarrollo (una línea por agente creado, con
> fecha, modelo y descripción de la tarea), leídos el 5-dic-2026 por el coordinador y entregados a este agente; más el
> agente que el coordinador lanzó al cierre de ese día. Las descripciones de las tareas se copian **tal cual**.

## Cifra

**270 agentes del proyecto** al 17-dic-2026 (sexto corte, lectura a las 10:34 a. m. hora de Colombia = 15:34:13 UTC).

| Rol | Modelo | Cantidad |
|---|---|---|
| Implementadores | 64 Opus y 31 Sonnet | 95 |
| Validadores independientes | 103 Opus y 14 Sonnet | 117 |
| Análisis, diseño, auditoría, documentos y demo | 47 Opus, 4 Sonnet y 7 Haiku (consultas web) | 58 |
| **Total** | **214 Opus, 49 Sonnet y 7 Haiku** | **270** |

Por fecha de creación (hora de Colombia): 19-nov-2026: 5 · 1-dic: 10 · 2-dic: 9 · 4-dic: 18 · 5-dic: 37 · 6-dic: 5 · 7-dic: 52 ·
8-dic: 63 · 9-dic: 13 · 10-dic: 14 · 11-dic: 4 · 16-dic: 28 · 17-dic: 12 (hasta las 10:34 a. m.; incluye a los agentes que
hacen este corte).

**Cómo se contó (reproducible):** el programa `scripts/contar-agentes.mjs` lee todos los archivos `agent-*.meta.json` de
la carpeta del proyecto (uno por agente, en `subagents/` de cada sesión), toma la hora de creación del primer mensaje «user» (el
encargo) de su `.jsonl` (las líneas «attachment» que van antes copian horas viejas de la sesión que lo creó), agrupa el modelo (`opus` y `claude-opus-5-5` = Opus; igual con Sonnet y Haiku) y clasifica el rol por la
descripción. Orden con el que se obtuvo esta cifra, pasando la carpeta del proyecto como argumento:
`node scripts/contar-agentes.mjs <carpeta> --hasta=2026-12-17T15:34:13Z --excluir=<2 identificadores>`. Resultado: 272 registros
hallados, 2 excluidos por ser consultas web ajenas al proyecto (una del 26-nov y otra del 16-dic, ambas Haiku) y 0 posteriores al
corte = **270**. El mismo método reproduce el corte del 9-dic: con `--hasta=2026-12-09T12:22:00Z` da **204** (158 Opus, 39 Sonnet y
7 Haiku), igual que la cifra de entonces, y con `--hasta=2026-12-08T08:25:30Z` da **141** (107 Opus y 34 Sonnet), igual que el cuarto
corte. Entre el 9-dic (7:22 a. m.) y este corte se crearon 66 agentes más (204 + 66 = 270). Tipos: 263 `general-purpose` y 7 `web-fetch`.
Regla de rol (mecánica, por la descripción, no por el modelo): «Validar», «Revalidar» o «Revisar PR» = validador; investigar,
analizar, auditor, experto, revisión, expediente, guía, manuales, leer o verificar (consultas web) y similares = análisis,
diseño, auditoría, documentos y demo; el resto (implementar, corregir, terminar, poner al día, scripts, pantallas) = implementador.
Contrastada con la clasificación manual de las 207 filas de este registro que llevan rol, coincide en 202; las 5 diferencias son
casos de juicio (documentos que un agente escribió con código, por ejemplo). Con la regla mecánica, el cuarto corte da 49
implementadores, 67 validadores y 25 de análisis (la clasificación manual de entonces: 50, 67 y 24). Los desgloses por rol de los
cortes antiguos de este archivo se dejan como estaban.

---

Cortes anteriores (se conservan):

**141 agentes del proyecto** al 8-dic-2026 (cuarto corte, lectura a las 3:25 a. m. hora de Colombia = 08:25 UTC).
Tercer corte: 84 al 6-dic-2026, 11:10 p. m.
**Después del cuarto corte: 14 agentes** (8-dic-2026, de las 3:36 a las 9:19 a. m. hora de Colombia; lectura a las 9:30 a. m.):
4 implementadores, 6 validadores y 4 de análisis, documentos y auditoría; 12 con Opus y 2 con Sonnet. Con ellos, **155** al
8-dic-2026, 9:30 a. m. (sin cerrar como quinto corte: falta que otro agente lo valide). Fuente: 156 registros
`agent-*.meta.json` en el equipo = 141 + 1 excluido + 14 (detalle en «Anotados después del cuarto corte», abajo).

| Rol | Modelo | Cantidad |
|---|---|---|
| Implementadores (escriben código, scripts, pruebas y documentos; corrigen lo que señala el validador) | 28 Sonnet y 22 Opus | 50 |
| Validadores independientes (repiten las pruebas, buscan errores; nunca validan su propio trabajo) | 61 Opus y 6 Sonnet | 67 |
| Análisis, diseño, auditoría, documentos y demo | 24 Opus | 24 |
| **Total** | **107 Opus y 34 Sonnet** | **141** |

Por fecha de creación (hora de Colombia, UTC−5, tomada de la primera línea con hora del archivo `.jsonl` de cada agente):
19-nov-2026: 5 · 1-dic: 10 · 2-dic: 9 · 4-dic: 18 · 5-dic: 37 · 6-dic: 5 · 7-dic: 52 · 8-dic: 5 (hasta las 3:25 a. m.; incluye
este agente).

**Cómo se contó y límites (dicho con franqueza):**
- Los registros del equipo tenían **61 líneas**. Una consulta web (modelo Haiku, 26-nov-2026) **no es de
  este proyecto** y se excluye: quedan 60. Se suma el agente «Validar guion de la demo DATIC (PR #88)», validador, Opus, lanzado
  por el coordinador el 5-dic-2026 después de esa lectura, y el agente «Plan para alinear base y pantalla (permisos de Planes)», análisis y diseño, Opus, también del 5-dic-2026: **62**.
- Segundo corte (5-dic-2026, cierre del día, misma fuente: 68 registros menos el excluido = 67, más el implementador de los
  scripts 39 y 40 lanzado después de esa lectura): se suman 3 validadores («Validar plan permisos PR 89», «Validar PR 87 orden
  repositorio» y «Validar PR 89 ronda 2», que revisó las rondas 2 a 5 del PR #89) y 3 implementadores (AD-11, AD-6 y scripts
  39 y 40): **68**. Uno de los 62 aparece en los registros como «Validar guion demo DATIC PR 88»; aquí figura con su nombre completo.
- Tercer corte (6-dic-2026, 11:10 p. m., misma fuente): 85 registros menos el excluido = **84**; 16 nuevos desde el
  segundo corte (5 implementadores, 10 validadores y 1 experto en Control Interno). Desde el 5-dic en la tarde varios
  implementadores usan Opus y un validador (script 41) usó Sonnet: el rol se clasifica por la descripción («Validar» =
  validador), no solo por el modelo. La lista del corte se tomó a las 11:10 p. m. por fecha de modificación de cada archivo (el
  último, «Validar PR #101 guarda del 40», figuraba a las 11:04 p. m.; su archivo se volvió a modificar al terminar el agente,
  05:02 UTC del 7-dic): por verificar
  la hora exacta de creación de cada uno.
- Cuarto corte (8-dic-2026, 3:25 a. m. de Colombia = 08:25 UTC; agente de documentos «Cuarto corte de agentes»). Fuente:
  todos los archivos `subagents/agent-*.meta.json` de las **9 sesiones** guardadas bajo la carpeta del proyecto en
  `~/.claude/projects/`, contados con node: **142 registros**, en 4 sesiones con agentes (134 en la conversación principal; 6 en
  otra: los 5 del 19/20-nov y «Estrategia de presentación para premio»; el validador del script 41 en otra y el excluido en otra). Menos el excluido («Leer consolidado CNE
  declaraciones», tipo web-fetch, Haiku, 26-nov) = **141**. **Se incluye este mismo agente** (su registro ya existía al leer;
  es de documentos). No se incluye el validador que revisará este corte: aún no existía; entra en el quinto corte.
  - Herramientas internas: los 141 son del tipo `general-purpose`; no hay agentes de tipo Explore, Plan ni claude-code-guide.
    El único de otro tipo (web-fetch) es el excluido. Mismo criterio que los cortes anteriores: se cuenta todo registro del
    proyecto, sea cual sea su tipo, y se excluye solo lo que no es de Control de Entes.
  - Conciliación con el tercer corte: 84 + 57 creados después = 141. Los 57: 2 que ya figuraban con «—» (script 44 y frente 2),
    54 de la tabla «Anotados después…» (55 filas, pero la primera, B-30/B-31, es el implementador n.º 32 ya contado) y este agente
    (fila nueva). Clasificación de los 57: 18 implementadores, 28 validadores y 11 de análisis, documentos y auditoría.
  - Cotejo fila por fila (script de node que empareja la descripción de cada fila con su registro): las 140 filas del proyecto
    tienen su registro y no sobra ningún registro. Una descripción no estaba tal cual: el script 44 figuraba como «Script 44:
    prórrogas y escalar (B11, B12)» (título de su PR #107) y su registro dice «Script 44: cerrar huecos B11 y B12»; se corrigió.
    Corrección del validador del PR #135: había una segunda, la fila 26 de validadores («Validar guion de la demo DATIC (PR
    #88)»; su registro dice «Validar guion demo DATIC PR 88»); se corrigió. Tres filas llevan una aclaración después del texto
    del registro («Validar PR 89 ronda 2 (rondas 2 a 5)», «Plan para alinear base y pantalla (permisos de Planes)» y «Validar
    PR #122 (anotación 37); reutilizado…») y la fila B-30/B-31 de «Anotados después…» (duplicada, no contada) tiene texto propio.
  - Modelo: el registro dice `sonnet`, `claude-sonnet-5-5`, `opus` o `claude-opus-5-5`; se agrupan en Sonnet (34) y Opus
    (107).
  - Fechas: el desglose «Por fecha de creación» se recalculó completo en hora de Colombia. En las tablas, 28 filas de los
    primeros cortes (agentes creados entre las 7 p. m. y la medianoche de Colombia del 19-nov, 1-dic y 4-dic) llevan la fecha
    UTC (un día después); se dejan como estaban y por eso el desglose del tercer corte (20-nov: 5 · 1-dic: 2 · 2-dic: 17 ·
    4-dic: 3 · 5-dic: 52 · 6-dic: 5) no coincide con el de hoy. La hora exacta de creación de los agentes de los cortes
    anteriores ya no es «por verificar»: está en su `.jsonl`.
- Antes de las sesiones que guardan registro de agentes pudo haber otros (por ejemplo, durante la versión 2.6 y las fases F0 a F3
  de la 3.0): **por verificar**. La cifra es un mínimo.
- Un agente que se reanuda se cuenta una vez. Dos tareas aparecen repetidas («Implementar backend bloque A» y «Validar script 36
  (O6/O7)»): son dos registros distintos y se cuentan como dos.
- El **coordinador** (Claude en la conversación principal con Erika) no está en la cuenta: reparte, une y ejecuta lo autorizado.
- La clasificación por rol sigue la descripción: «Validar» o «Revalidar» = validador; tareas de implementar, corregir, preparar
  o terminar = implementador; el resto = análisis, diseño, auditoría, documentos y demo. El modelo se anota aparte (hasta el
  segundo corte coincidía: Sonnet = implementador, Opus = validador o análisis).

## Implementadores · 32 hasta el tercer corte (50 en el cuarto: los demás están en «Anotados después…»)

| # | Fecha | Modelo | Tarea |
|---|---|---|---|
| 1 | 1-dic-2026 | Sonnet | Implementar bloques A y B |
| 2 | 2-dic-2026 | Sonnet | Corregir O6 rol nulo |
| 3 | 2-dic-2026 | Sonnet | Corregir bloque B1 ronda 2 |
| 4 | 2-dic-2026 | Sonnet | Corregir bloque B1 ronda 3 |
| 5 | 2-dic-2026 | Sonnet | Implementar backend bloque A |
| 6 | 2-dic-2026 | Sonnet | Implementar backend bloque A |
| 7 | 2-dic-2026 | Sonnet | Implementar backend bloque B1 |
| 8 | 2-dic-2026 | Sonnet | Implementar pendientes documentales |
| 9 | 4-dic-2026 | Sonnet | Corregir bloque B1 ronda 4 |
| 10 | 5-dic-2026 | Sonnet | AD-11: puerta pruebas backend |
| 11 | 5-dic-2026 | Sonnet | AD-6: copia de seguridad diaria |
| 12 | 5-dic-2026 | Sonnet | AD-9: revisión automática vulnerabilidades |
| 13 | 5-dic-2026 | Sonnet | B1 ronda 6: corregir PR 78 |
| 14 | 5-dic-2026 | Sonnet | Backend B-23 token JWKS |
| 15 | 5-dic-2026 | Sonnet | Corregir PR 77 tras validación |
| 16 | 5-dic-2026 | Sonnet | Corregir PR 78: distinct on |
| 17 | 5-dic-2026 | Sonnet | Corregir informe auditor PR 83 |
| 18 | 5-dic-2026 | Sonnet | Corregir script 34 sin pm_avisos |
| 19 | 5-dic-2026 | Sonnet | Docs y respaldo tras 32-34 |
| 20 | 5-dic-2026 | Sonnet | Mantener activa prueba + sugerencias |
| 21 | 5-dic-2026 | Sonnet | Mejoras PR 77 observaciones |
| 22 | 5-dic-2026 | Sonnet | Observaciones B1 (O-1 a O-6) |
| 23 | 5-dic-2026 | Sonnet | Plan conexión en una semana |
| 24 | 5-dic-2026 | Sonnet | Registrar mediciones en docs |
| 25 | 5-dic-2026 | Sonnet | AD-11 puerta del backend |
| 26 | 5-dic-2026 | Sonnet | AD-6 copia de seguridad diaria |
| 27 | 5-dic-2026 | Sonnet | Implementar scripts 39 y 40 de planes |
| 28 | 5-dic-2026 | Sonnet | Preparar retiro de sentisalud |
| 29 | 5-dic-2026 | Opus | Terminar B-23 token JWKS backend |
| 30 | 5-dic-2026 | Opus | Textos copia diaria tras el 38 |
| 31 | 5-dic-2026 | Opus | Backend B-24 a B-27 |
| 32 | 6-dic-2026 | Opus | Implementar backend B-30 y B-31 |
| — | 7-dic-2026 | Opus | Script 44: cerrar huecos B11 y B12 · rama `fix/prorrogas-y-escalar-44`, PR #107 (después del tercer corte; contado en el cuarto corte) |
| — | 7-dic-2026 | Opus | Frente 2 backend: B-33 y B-32 · rama `feat/backend-b32-33`, PR #109 (después del tercer corte; contado en el cuarto corte) |

## Validadores independientes · 39 hasta el tercer corte (67 en el cuarto)

| # | Fecha | Modelo | Tarea |
|---|---|---|---|
| 1 | 1-dic-2026 | Opus | Validar bloques A y B |
| 2 | 2-dic-2026 | Opus | Revalidar correcciones bloque B1 |
| 3 | 2-dic-2026 | Opus | Validar backend bloque A |
| 4 | 2-dic-2026 | Opus | Validar backend bloque B1 |
| 5 | 2-dic-2026 | Opus | Validar bloque B1 ronda 2 |
| 6 | 2-dic-2026 | Opus | Validar diseño del backend |
| 7 | 2-dic-2026 | Opus | Validar documentos 2.ª tanda |
| 8 | 2-dic-2026 | Opus | Validar script 36 (O6/O7) |
| 9 | 2-dic-2026 | Opus | Validar script 36 (O6/O7) |
| 10 | 4-dic-2026 | Opus | Validar bloque B1 ronda 3 |
| 11 | 4-dic-2026 | Opus | Validar bloque B1 ronda 4 |
| 12 | 5-dic-2026 | Opus | Revalidar PR 77 (ad24f62) |
| 13 | 5-dic-2026 | Opus | Revalidar PR 82 plan conexión |
| 14 | 5-dic-2026 | Opus | Validar PR 75 de mediciones |
| 15 | 5-dic-2026 | Opus | Validar PR 76 script 34 |
| 16 | 5-dic-2026 | Opus | Validar PR 77 copia y plan |
| 17 | 5-dic-2026 | Opus | Validar PR 78 B1 ronda 5 |
| 18 | 5-dic-2026 | Opus | Validar PR 78 ronda 6 |
| 19 | 5-dic-2026 | Opus | Validar PR 78 ronda 7 |
| 20 | 5-dic-2026 | Opus | Validar PR 79 tablas vacías |
| 21 | 5-dic-2026 | Opus | Validar PR 80 y 81 |
| 22 | 5-dic-2026 | Opus | Validar PR 82 semana y media |
| 23 | 5-dic-2026 | Opus | Validar auditoría DATIC PR 83 |
| 24 | 5-dic-2026 | Opus | Validar corrección informe auditor |
| 25 | 5-dic-2026 | Opus | Validar documento DATIC PR 86 |
| 26 | 5-dic-2026 | Opus | Validar guion demo DATIC PR 88 |
| 27 | 5-dic-2026 | Opus | Validar plan permisos PR 89 |
| 28 | 5-dic-2026 | Opus | Validar PR 87 orden repositorio |
| 29 | 5-dic-2026 | Opus | Validar PR 89 ronda 2 (rondas 2 a 5) |
| 30 | 5-dic-2026 | Opus | Validar PR 92 copia diaria |
| 31 | 5-dic-2026 | Opus | Validar PR #95 retiro sentisalud |
| 32 | 5-dic-2026 | Opus | Validar PR #94 scripts 39/40 |
| 33 | 5-dic-2026 | Opus | Validar PR #96 y #97 documentos |
| 34 | 5-dic-2026 | Opus | Validar B-23 token JWKS (PR #85) |
| 35 | 5-dic-2026 | Sonnet | Validar script 41 (auditoría sin celular) |
| 36 | 6-dic-2026 | Opus | Validar PR #99 textos copia diaria |
| 37 | 6-dic-2026 | Opus | Validar PR #94 scripts 39 y 40 |
| 38 | 6-dic-2026 | Opus | Validar PR #100 backend B-24 a B-27 |
| 39 | 6-dic-2026 | Opus | Validar PR #101 guarda del 40 |

## Análisis, diseño, auditoría, documentos y demo (Opus) · 13 hasta el tercer corte (24 en el cuarto)

| # | Fecha | Modelo | Tarea |
|---|---|---|---|
| 1 | 20-nov-2026 | Opus | Analizar usabilidad módulo Planes |
| 2 | 20-nov-2026 | Opus | Asesor de guion para la demo |
| 3 | 20-nov-2026 | Opus | Auditoría técnica de la aplicación |
| 4 | 20-nov-2026 | Opus | Director creativo de la demo |
| 5 | 20-nov-2026 | Opus | Investigar fechas planes mejoramiento |
| 6 | 2-dic-2026 | Opus | Estrategia de presentación para premio |
| 7 | 2-dic-2026 | Opus | Inventario y diseño del backend |
| 8 | 5-dic-2026 | Opus | Auditor DATIC: revisión de recepción |
| 9 | 5-dic-2026 | Opus | Demo DATIC: guion y roles |
| 10 | 5-dic-2026 | Opus | Documento y presentación DATIC |
| 11 | 5-dic-2026 | Opus | Propuesta de orden del repositorio |
| 12 | 5-dic-2026 | Opus | Plan para alinear base y pantalla (permisos de Planes) |
| 13 | 5-dic-2026 | Opus | Experto en Control Interno alcaldía |

## Anotados después del tercer corte (6-dic-2026); todos contados en el cuarto corte (8-dic-2026)

> 7-dic-2026 (coordinador): se agregan 36 agentes creados el 7-dic que no estaban anotados (fuente: registros
> `agent-*.meta.json` de Claude Code modificados después del tercer corte; descripción tal cual). No se repiten los 4 que ya
> figuraban: B-30/B-31, script 44, frente 2 y «Validar PR #101 guarda del 40» (validador n.º 39, anotado en el tercer corte;
> su archivo se modificó después de las 04:10 UTC, ver arriba). Total de registros en el equipo al anotarlos: 123 (incluye el
> excluido): 84 + 2 (script 44 y frente 2) + 36 = 122 anotados + 1 excluido.
> 8-dic-2026 (coordinador): se agregan 14 agentes más, creados la tarde y la noche del 7-dic (fuente: los mismos registros;
> descripción tal cual; comprobados uno por uno contra su registro y su PR). Con ellos son 136 anotados + 1 excluido.
> 8-dic-2026, cuarto corte (agente de documentos): cotejadas las 140 filas con sus registros y agregada la fila de este
> agente: 141. La primera fila (B-30/B-31) es el implementador n.º 32 de arriba y no se cuenta dos veces.

| Fecha      | Rol                              | Modelo | Tarea                                                                          | Rama / PR                                                      |
| ---------- | -------------------------------- | ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 6-dic-2026 | Implementador                    | Opus   | Implementar B-30 (módulo `catalogos`) y B-31 (módulo `directorio`) del backend | `feat/backend-b30-31` (PR #103, borrador; depende del PR #100) |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #102 bitácora                                                       | PR #102                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #98 tras unir main                                                  | PR #98                                                         |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Experto normativa: matriz de permisos                                          | PR #104                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Verificar normas REG-ORG-0073                                                  | `docs/norma-reg-org-0073`                                      |
| 7-dic-2026 | Implementador                    | Opus   | Poner al día PR #100 backend                                                   | PR #100                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar matriz de permisos                                                     | PR #104                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #100 al día                                                         | PR #100                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Auditoría completa del repositorio                                             | `docs/auditoria-completa-7dic`                                 |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #103 B-30 y B-31                                                    | PR #103                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar script 44 (PR #107)                                                    | PR #107                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar PR 105, 106 y 108                                                      | PR #105, #106, #108                                            |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Expediente DATIC: arquitectura y datos                                         | PR #112                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Expediente DATIC: seguridad y calidad                                          | PR #112                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Expediente DATIC: funciones e instalación                                      | PR #112                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #109 B-32 y B-33                                                    | PR #109                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Expediente: resumen, límites y FAQ                                             | PR #112                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Script 45: cuentas nuevas inactivas y anon                                     | PR #110                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Guía de presentación para Erika                                                | PR #112                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar y corregir expediente DATIC                                            | PR #112                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Script 46: PDF de soportes por dependencia                                     | PR #111                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar guía de presentación                                                   | PR #112                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar script 45 (PR #110)                                                    | PR #110                                                        |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus   | Auditor DATIC del expediente                                                   | PR #112                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar script 46 (PR #111)                                                    | PR #111                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Resolver hallazgos del auditor DATIC                                           | PR #112                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar correcciones del expediente                                            | PR #112                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Corregir invitar/activar en gestion-cuentas                                    | PR #113                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Implementar script 47 p_path                                                   | PR #114                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar PR #113 gestion-cuentas                                                | PR #113                                                        |
| 7-dic-2026 | Implementador                    | Opus   | Expediente: registro cerrado y fechas                                          | PR #115                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar script 47 (PR #114)                                                    | PR #114                                                        |
| 7-dic-2026 | Validador                        | Opus   | Validar docs registro cerrado                                                  | PR #115                                                        |
| 7-dic-2026 | Validador                        | Sonnet | Validar PDF regenerado PR #116                                                 | PR #116 y #117                                                 |
| 7-dic-2026 | Implementador                    | Opus   | Backend B-34 y B-35                                                            | `feat/backend-b34-35`                                          |
| 7-dic-2026 | Implementador                    | Opus   | Ajustar script 37 y flujo B-43                                                 | `fix/script-37-listo-prueba`                                   |
| 7-dic-2026 | Validador                        | Sonnet | Validar backend B-34 y B-35                                                    | `validar/b34-35`                                               |
| 7-dic-2026 | Validador | Sonnet | Validar PR #118 documentos | PR #118 |
| 7-dic-2026 | Implementador | Opus | Script 48: activar solo por función | PR #123 |
| 7-dic-2026 | Validador | Opus | Validar script 37 y flujo B-43 | PR #121 |
| 7-dic-2026 | Implementador | Opus | Backend B-36 planes parte 1 | PR #126 |
| 7-dic-2026 | Validador | Opus | Validar script 48 y PR #120 | PR #123 y #120 |
| 7-dic-2026 | Implementador | Opus | Backend B-37 sistema y cuentas | PR #124 |
| 7-dic-2026 | Validador | Sonnet | Validar B-36 parte 1 planes | PR #126 |
| 7-dic-2026 | Validador | Opus | Validar backend B-37 | PR #124 (correcciones en #127) |
| 7-dic-2026 | Implementador | Opus | Backend B-36 parte 2 escrituras | PR #128 |
| 7-dic-2026 | Análisis, documentos y auditoría | Opus | Expediente DATIC: avance backend | PR #130 |
| 7-dic-2026 | Validador | Sonnet | Validar PR #122 (anotación 37); reutilizado para #125, #129 y #130 | PR #122, #125, #129 y #130 |
| 7-dic-2026 | Implementador | Opus | Backend B-36 parte 3 avances | PR #133 |
| 7-dic-2026 | Implementador | Opus | Backend B-38 enmascarado | PR #132 |
| 7-dic-2026 | Validador | Opus | Validar B-36 parte 2 | PR #128 |
| 8-dic-2026 | Validador | Opus | Validar backend B-38 | PR #132 |
| 8-dic-2026 | Validador | Opus | Validar B-36 parte 3 | PR #133 |
| 8-dic-2026 | Implementador | Opus | Backend B-36 parte 4 | PR #134 |
| 8-dic-2026 | Validador | Opus | Validar B-36 parte 4 | PR #134 |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | Cuarto corte de agentes | `docs/registro-agentes-8dic` |

## Anotados después del cuarto corte (8-dic-2026, 3:25 a. m.); por contar en el quinto corte

> 8-dic-2026 (agente de documentos «Expediente al día y registro»): fuente, los registros `agent-*.meta.json` de Claude Code
> modificados después de las 3:32 a. m. del 8-dic-2026 (hora de Colombia), leídos a las 9:30 a. m.; descripción tal cual. El
> modelo sale del campo `model` del registro (los tres últimos no nombran modelo y corrieron con `claude-opus-5-5`). La hora es
> la de modificación del registro, no la de creación. Total de registros en el equipo: 156 = 141 + 1 excluido + 14.

| Fecha | Rol | Modelo | Tarea | Rama / PR |
|---|---|---|---|---|
| 8-dic-2026 | Validador | Opus | Validar cuarto corte PR #135 | PR #135 |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | Auditor DATIC bloque C backend | PR #137 |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | AD-28 documentación de operación | PR #136 |
| 8-dic-2026 | Validador | Sonnet | Validar auditoría DATIC bloque C | PR #137 |
| 8-dic-2026 | Implementador | Opus | Tope de bytes de cuerpos backend | PR #138 |
| 8-dic-2026 | Validador | Sonnet | Validar PR #136 operación backend | PR #136 |
| 8-dic-2026 | Validador | Opus | Validar PR #138 tope de cuerpos | PR #138 |
| 8-dic-2026 | Implementador | Opus | Hallazgos AD-31/37/41 y menores | PR #139 |
| 8-dic-2026 | Validador | Opus | Validar PR #139 hallazgos medios | PR #139 |
| 8-dic-2026 | Implementador | Opus | Hallazgos AD-32/35/38 y salud 503 | PR #140 |
| 8-dic-2026 | Validador | Opus | Validar PR #140 contrato y candado | PR #140 |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | Expediente al día y registro | PR #141 |
| 8-dic-2026 | Implementador | Opus | B-50 interruptor 3.0 | `feat/frontend-b50-interruptor` (sin PR a las 9:30 a. m.) |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | Revisión senior del backend | `docs/revision-senior-backend-8dic` (sin PR a las 9:30 a. m.) |
| 8-dic-2026 | Validador | Opus | Validar script 49 políticas RLS rápidas | PR #149 |
| 8-dic-2026 | Validador | Opus | Validar script 42 cifrado del celular | PR #151 |
| 8-dic-2026 | Implementador | Opus | Script 50 integridad del hallazgo y de la acción (A-1, A-2, A-3, M-1, M-2, B-1, B-2) | PR #158 (`feat/script-50-integridad-planes`) |
| 8-dic-2026 | Validador | Opus | Validar script 50 integridad del hallazgo y de la acción (mutaciones propias, deshacer, convivencia con el 43) | PR #158 (`docs/backend/VALIDACION_SCRIPT_50.md`) |
| 8-dic-2026 | Validador | Sonnet | Validar PR #159 resultados B-44 (cifras contra las corridas de Actions) | PR #159 |
| 8-dic-2026 | Implementador | Opus | Script 43, registrar la suscripción (nombre y cargo de quien firmó) | `feat/script-43-registrar-suscripcion` |
| 8-dic-2026 | Validador | Opus | Validar script 43 (registrar la suscripción) y firmante por defecto: el Alcalde | PR #154 |
| 8-dic-2026 | Validador | Opus | 2.º validador del 43: revisar las correcciones del primer validador (puesta al día con el 49, firmante por defecto, backend) | PR #154 |
| 8-dic-2026 | Análisis, documentos y auditoría | Opus | Actualizar los 5 manuales (Word y PDF) al 8-dic-2026, con el flujo de firma corregido | `docs/manuales-al-dia-8dic` |
| 8-dic-2026 | Validador | Opus | Validar los 5 manuales (cifras de B-44, flujo de firma según el dictamen, estado del 43, formato) y corregir en la misma rama | PR #160 |
| 8-dic-2026 | Implementador | Opus | Plantilla oficial PM_01: firmas oficiales (representante legal y ordenador del gasto), listas oficiales, semestral sobre la plantilla, sin uniones repetidas, hoja de trabajo para SIRECI | `fix/plantilla-oficial-pm01` |
| 9-dic-2026 | Validador | Opus | Validar el PR #161 (PM_01 oficial): diff contra el dictamen, Excel propios comparados celda por celda con la plantilla, 13 mutaciones, pruebas en UTC y Bogotá; corrigió la paridad del backend (huella de planes.ts) y agregó la prueba del formulario | PR #161 |
| 8-dic-2026 | Implementador | Opus | Rediseñar el registro de la suscripción con las dos firmas del PM_01 (ordenador del gasto y Alcalde) y el plan firmado que carga la dependencia: script 51, 3.0, pruebas y documentos | `feat/suscripcion-dos-firmas` |
| 9-dic-2026 | Validador | Opus | Validar el PR #162 (script 51, dos firmas del PM_01 y plan firmado): puesta al día con main, 26 mutaciones en PGlite, regla H3 agregada al 51, 3.0 sin el 51 y formulario «Editar plan», backend; informe en VALIDACION_PR_162.md | PR #162 |
| 16-dic-2026 | Implementador | Opus | Poner al día el script 50 con main f023549 (43, 49, 51, 52 y 53): choques, 00 y huella regenerados y prueba de convivencia desde la base de producción | PR #158 |
| 16-dic-2026 | Validador | Opus | Validar la puesta al día del script 50: bases de producción (sin 24 ni 37) y de prueba, 12 mutaciones propias, prueba reforzada a 503 verificaciones | PR #158 |
| 10-dic-2026 | Implementador | Opus | Revisión editorial del expediente ejecutivo para DATIC (exactitud de Edge Functions, arquitectura más clara, pendientes en el capítulo 8, sin duplicados ni historial; PDF de 55 a 52 páginas); informe en INFORME_REVISION_EDITORIAL_10DIC.md | `docs/expediente-editorial-10dic`, PR #179 |
| 10-dic-2026 | Validador | Opus | Validar la revisión editorial del expediente ejecutivo (PR #179): diff contra 34c3c01, «por verificar» y matriz de roles sin pérdida, exactitud contra scripts y código, cifras y términos en el texto del PDF, 52 páginas revisadas como imagen; corrigió el capítulo 8 (puntos técnicos por verificar) y Respaldos (cuentas sin copia); informe en VALIDACION_REVISION_EDITORIAL_10DIC.md | `docs/expediente-editorial-10dic`, PR #179 |
| 10-dic-2026 | Validador | Opus | Validar la preparación para imprimir del expediente ejecutivo (commit 6663d0c): tamaño carta, fuentes incrustadas, márgenes con pdftotext -bbox, texto sin pérdida frente a 6e63acb, 53 hojas revisadas como imagen y versión detallada; corrigió nombres técnicos partidos en las tablas (con salvaguarda para que la versión detallada no se imprima reducida) y el índice en una hoja (PDF de 53 a 52 páginas); informe en VALIDACION_IMPRESION_10DIC.md | `docs/expediente-editorial-10dic`, PR #179 |
| 11-dic-2026 | Implementador | Opus | Resolver los choques del expediente con main f023549 (seguridad, instalación y calidad) conservando lo de ambos y llevando las citas al anexo | `docs/expediente-al-dia-9dic` |
| 11-dic-2026 | Validador | Sonnet | Validar la unión del expediente con main: 25 afirmaciones leídas en su fuente, 31 citas corridas corregidas y cifra de scripts (49); commit 4b0e915 | `docs/expediente-al-dia-9dic` |
| 16-dic-2026 | Validador | Opus | Validar 4b0e915..b868e5b del expediente (PR #180): copia diaria cifrada, scripts 52 y 53 ejecutados, texto del PDF contra `docs/datic/pdf`; corrigió documentos que aún decían «sin cifrar» o «config sin auditoría» y aclaró el alcance de los informes del PR #179 | `docs/expediente-al-dia-9dic`, PR #180 |
| 16-dic-2026 | Implementador | Opus | Ley 1581: dejar a DATIC como único revisor en los documentos vigentes (borradores de `ley1581/`, agenda, expediente y presentación), sin tocar P-09, C9-b, licencia ni delegación | `docs/ley1581-solo-datic` |
| 16-dic-2026 | Implementador | Opus | B-51: programa de paridad de los dos caminos de la 3.0 (directo a Supabase y por el backend) con PostgREST y Storage reales en contenedor; corrigió 5 defectos del backend y de su adaptador (registro de descargas, entre otros) | `feat/b51-comparador`, PR #183 |
| 16-dic-2026 | Implementador | Opus | Poner al día el script 42 con main 1986c1d (43, 49, 50, 51, 52 y 53): choques, instalador regenerado, prueba de convivencia sobre la base de producción y la de prueba, y guía sencilla del secreto de Vault | PR #151 |
| 16-dic-2026 | Validador | Opus | Validar la puesta al día del script 42 (sección 5, Vault, guía, convivencia con 43 a 54) | PR #151 |
| 16-dic-2026 | Implementador | Opus | Claude, coordinador: script 54, permisos mínimos de la sesión anónima y de las cuentas y `search_path` fijo en 11 funciones de disparador (QA-2 y QA-5), con lectura previa, reversa y prueba | `feat/script-54-endurecimiento`, PR #185 |
| 16-dic-2026 | Validador | Opus | Validar el script 54 (bases como producción y como prueba, repetición de los scripts 12 a 53, 20 mutaciones; corrigió la reversa, agregó la comprobación dentro de la transacción) y las cifras del cierre del 16-dic; informe en VALIDACION_SCRIPT_54.md | PR #185 y PR #184 |
| 16-dic-2026 | Validador | Opus | Validar el comparador B-51 (reglas una por una, 23 defectos puestos a propósito en GitHub Actions: 8 se escapaban y hoy se detectan; inventario exacto de diferencias aceptadas; entrega de archivos sin registro solo para el Super administrador; tras el PR #189, reglas D-01 a D-04 y A-01 quitadas o reducidas, y 4 correcciones del backend) | `feat/b51-comparador`, PR #183 |
| 16-dic-2026 | Implementador | Opus | Dependencia responsable en la ventana del hallazgo: campo y avisos en la 3.0, columna en el backend, pruebas por rol y propuesta para los hallazgos validados sin dependencia | PR #190 |
| 16-dic-2026 | Validador | Opus | Validar la dependencia responsable del hallazgo: reglas de la base por rol y estado, mutaciones, pruebas del backend sin el cambio, pantalla; corrigió el cambio a medias de las acciones, el aviso de «otras dependencias» y, en celular, la barra inferior que tapaba «Guardar» en todas las ventanas de la 3.0 | PR #190 |
| 16-dic-2026 | Implementador | Opus | Claude, coordinador: corregir en la 3.0 los defectos del camino directo a Supabase (D-01 a D-04 de B-51), el celular oculto, las columnas del cifrado en Actividad y el mensaje de QA-4, con sus pruebas | `fix/camino-directo-16dic` |
| 16-dic-2026 | Validador | Opus | Validar el PR #189 (D-01 a D-04, celular oculto, Actividad y QA-4) contra las políticas 28 a 54: 35 mutaciones; corrigió el borrado del PDF cuando no es seguro que la base lo rechazó, el borrado definitivo sin permiso que decía «eliminado» y el inventario de archivos sin orden; huellas del backend al día | `fix/camino-directo-16dic`, PR #189 |
| 16-dic-2026 | Auditor | Opus | Auditoría DATIC del conjunto tras los scripts 42, 50 y 52 a 54, el comparador B-51 y las correcciones de la 3.0: hallazgos AD-43 a AD-61, cifras de los documentos contra el código y la huella, guías de instalación y riesgos abiertos (`docs/backend/AUDITORIA_DATIC_2026-12-16.md`) | `docs/auditoria-datic-16dic`, PR #193 |
| 16-dic-2026 | Implementador | Opus | Script 55: completar la dependencia de un hallazgo validado y funciones nuevas sin ejecución para todos; análisis de los PDF sueltos en Storage (solo consulta, con ensayo de la carrera en PostgreSQL 17) | PR #192 |
| 16-dic-2026 | Implementador | Opus | B-53 y B-55: monitor con apagado por grupo, vuelta atrás ensayada (dos procesos, reinicio, pestaña abierta) y corrección de dos casos de doble ejecución (funciones sin respuesta y 503 de un intermediario) | `feat/b53-monitor` |
| 16-dic-2026 | Validador | Opus | Validar el PR #191 (B-53 y B-55): caminos de doble escritura, carreras, disco lleno, abuso y costo de la cadena; corrigió que cualquier cuenta pudiera apagar un grupo con un carácter nulo, el reencendido con el disco lleno y el conteo que crecía sin fin | `feat/b53-monitor`, PR #191 |
| 16-dic-2026 | Implementador | Opus | AD-43, AD-44, AD-50 y AD-55: tabla `descargas` en la copia y en la restauración (script 56), número de procesos del servidor (`CE_PROCESOS`) con su memoria medida, instalador como producción y versión de uv única | `fix/copia-descargas-y-procesos`, PR #195 |
| 16-dic-2026 | Validador | Opus | Validar el PR #195 (script 56, función respaldo, `CE_PROCESOS`, instalador como producción): corrigió que una copia de producción no se podía restaurar en una instalación completa, la pérdida silenciosa de columnas, el servidor que reponía procesos sin fin y la opción mal escrita del instalador; 20 mutaciones | `fix/copia-descargas-y-procesos`, PR #195 |
| 16-dic-2026 | Validador | Opus | Validar el script 55 (PR #192): caminos de la API, upsert y `ce_app`, lo que gana la dependencia, permisos por defecto en PostgreSQL 17.12 con extensiones; corrigió siete pruebas que el 55 dejaba ciegas y agregó casos | `feat/script-55`, PR #192 |
| 16-dic-2026 | Implementador | Opus | Monitor B-53: dos revisiones a la vez ya no apagan todos los grupos, y un apagado decidido mientras el servidor se cierra queda anotado; con pruebas que fallan sin la corrección | `fix/monitor-revisiones-simultaneas` |
| 16-dic-2026 | Implementador | Opus | AD-33, AD-34, AD-36, AD-39 y AD-40: un solo formato de fecha, datos de las subidas en el cuerpo, tope general de peticiones por persona, manual de archivos sin registro y nombres de rutas de planes | `fix/backend-ad33-40` |
| 16-dic-2026 | Validador | Opus | Validar el PR #194 (AD-33, AD-34, AD-36 y AD-40): evasión y bloqueo del tope, subidas en el cuerpo, formas anteriores de la 3.0 y mutaciones propias | `fix/backend-ad33-40` (PR #194) |
| 16-dic-2026 | Implementador | Opus | Pantalla para completar la dependencia de un hallazgo validado que no la tiene (script 55) | `feat/completar-dependencia-validado` |
| 16-dic-2026 | Validador | Opus | Validar el PR #197 (completar la dependencia de un hallazgo validado): roles, opciones frente a la regla de la base, comprobación de lo guardado, confirmación, celular y mutaciones propias; corrigió los casos sin conexión, ventana cerrada a medias y lista sin cargar | `feat/completar-dependencia-validado` (PR #197) |
| 16-dic-2026 | Validador | Opus | Validar el PR #196 (monitor B-53): carreras entre revisiones, cierre con el disco lento y mutaciones propias; corrigió que con un disco lento el apagado aún se perdía al cerrar y bajó la espera del cierre a 3 s | `fix/monitor-revisiones-simultaneas`, PR #196 |
| 17-dic-2026 | Validador | Opus | Validar los PR #193 (auditoría DATIC del 16-dic y cifras de los documentos) y #198 (ejecución de los scripts 55 y 56): puesta al día con `main` df48850, estado de cada AD, cifras recontadas (scripts, rutas, pruebas), hallazgo de Render que no se actualiza solo (AD-62/L-63) y `vite` crítico (AD-63) | PR #193 y #198 |
| 17-dic-2026 | Implementador | Opus | AD-63: subir `vite` 6.4.5 → 6.4.6 en `frontend/` (GHSA-p4f5-76q4-ffq7, crítica, solo servidor de desarrollo expuesto a la red); paquete publicado comparado por huellas antes y después | `fix/vite-ad63` |
| 17-dic-2026 | Validador | Opus | Validar el PR #199 (vite 6.4.6, AD-63): aviso leído en la API, lock e integridad, npm ci, formato, lint, Vitest, política de npm audit, huellas del paquete con 6.4.5 y 6.4.6 y 3 mutaciones; sin correcciones (docs/backend/VALIDACION_PR_199.md) | `fix/vite-ad63`, PR #199 |
| 17-dic-2026 | Implementador | Opus | Regenerar el PDF del expediente DATIC (versión ejecutiva, `docs/datic/pdf`) con `main` a4f2920 y Mermaid 11.17.2 fuera del repositorio; 49 páginas, diagramas dibujados, cifras de los documentos actuales | `docs/pdf-expediente-17dic` |
| 17-dic-2026 | Validador | Opus | Validar el PR #208 (PDF del expediente DATIC regenerado con `main` a4f2920): páginas contadas de dos formas frente a `main` y al escritorio, PDF regenerado con texto idéntico, diagramas dibujados, rutas y operaciones contadas en la app en vivo (70/88), HTML intermedio fuera del commit | `docs/pdf-expediente-17dic`, PR #208 |
| 17-dic-2026 | Implementador | Opus | Script 57: completar la dependencia de los hallazgos validados sin ella con la de sus acciones (una sola dependencia), sin usuario y auditado; lectura previa, reversa por evento `script-57`, prueba PGlite (falla sin el script), fuera del 00 | `feat/script-57-dependencia-hallazgos`, PR #210 |
| 17-dic-2026 | Validador | Sonnet | Validar el PR #209 (despliegue de la función `respaldo` en producción, v10): diff, lista de funciones de Supabase en solo lectura, 401 con curl sin y con clave falsa, md5 del código en main, copia guardada, conversión de la hora y comprobaciones de GitHub | `docs/respaldo-produccion-17dic`, PR #209 |
| 17-dic-2026 | Implementador | Opus | Terminar el PR #210 (script 57): poner la rama al día con `main` (choque solo en este registro, conservadas todas las filas), formato, lint y `npm test` completo en UTC y America/Bogota, push y comprobaciones de GitHub | `feat/script-57-dependencia-hallazgos`, PR #210 |
| 17-dic-2026 | Implementador | Sonnet | Corte de agentes del 17-dic-2026, primera parte (agente «Conteo de agentes y diapositiva»): conteo con node de los `agent-*.meta.json`, 269 registros hallados a esa hora (260 general-purpose y 9 web-fetch; 212 Opus, 48 Sonnet y 9 Haiku); lo terminó el agente de la fila siguiente | `docs/corte-agentes-17dic` |
| 17-dic-2026 | Implementador | Sonnet | Terminar el corte de agentes del 17-dic-2026 (agente «Terminar corte de agentes»): reproducir el 204 del 9-dic, contar el corte de hoy (270 al 17-dic-2026, 10:34 a. m.), regla de roles, programa `scripts/contar-agentes.mjs` con su prueba, cifra y diapositiva al día en los documentos de DATIC (sin regenerar el PDF) | `docs/corte-agentes-17dic` |
| 17-dic-2026 | Validador | Opus | Validar el corte de agentes del 17-dic-2026: conteo propio con node (270 al corte, 204 y 141 reproducidos), excluidos ajenos confirmados, roles por muestra; corrigió la hora de creación en `scripts/contar-agentes.mjs` (tomaba la de una línea «attachment», que puede ser horas anterior al encargo), con prueba que falla sin la corrección, y el reparto por fecha (16-dic: 28 · 17-dic: 12) | `docs/corte-agentes-17dic` |
| 18-dic-2026 | Validador | Opus | Validar el PR #210 (script 57, completar la dependencia de hallazgos validados): huellas de las guardas recalculadas desde 40/50/55, prueba PGlite en UTC y Bogotá, CE_PROBAR_COMO=antes falla, 12 mutaciones (10 detectadas, 1 no detectada corregida con prueba nueva, 1 equivalente), instalador y lint; rama puesta al día con main | #210 |
| 17-dic-2026 | Implementador experto | Opus | Terminar AD-62 (Render en verde): `/salud` con el commit desplegado, batería del backend, flujo diario `render-al-dia.yml` con su script y prueba sin red, guía para la responsable («After CI Checks Pass») y estado de AD-62 y L-63 | `feat/render-despliegue-en-verde`, PR #212 |
| 17-dic-2026 | Implementador | Sonnet | Corte de agentes del 17-dic-2026, primera parte (agente «Conteo de agentes y diapositiva»): conteo con node de los `agent-*.meta.json`, 269 registros hallados a esa hora (260 general-purpose y 9 web-fetch; 212 Opus, 48 Sonnet y 9 Haiku); lo terminó el agente de la fila siguiente | `docs/corte-agentes-17dic` |
| 17-dic-2026 | Implementador | Sonnet | Terminar el corte de agentes del 17-dic-2026 (agente «Terminar corte de agentes»): reproducir el 204 del 9-dic, contar el corte de hoy (270 al 17-dic-2026, 10:34 a. m.), regla de roles, programa `scripts/contar-agentes.mjs` con su prueba, cifra y diapositiva al día en los documentos de DATIC (sin regenerar el PDF) | `docs/corte-agentes-17dic` |
| 17-dic-2026 | Validador | Opus | Validar el corte de agentes del 17-dic-2026: conteo propio con node (270 al corte, 204 y 141 reproducidos), excluidos ajenos confirmados, roles por muestra; corrigió la hora de creación en `scripts/contar-agentes.mjs` (tomaba la de una línea «attachment», que puede ser horas anterior al encargo), con prueba que falla sin la corrección, y el reparto por fecha (16-dic: 28 · 17-dic: 12) | `docs/corte-agentes-17dic` |
| 17-dic-2026 | Validador | Opus | Validar el PR #212 (AD-62, Render en verde): /salud con valores raros, 14 mutaciones propias, ejecución real contra Render y GitHub, páginas oficiales de Render; corrección: falla si Render va adelante con un commit en rojo | #212 |
| 18-dic-2026 | Implementador | Opus | Pendientes de documentación: L-60 resuelto (copia del 17-dic con `descargas`), hallazgos con dependencia por el script 57, regla del HTML intermedio del PDF en .gitignore, diapositiva 11 con PR contados el 18-dic y PDF del expediente regenerado (270 agentes) | #214 |
| 18-dic-2026 | Implementador | Opus | Script 58: `cargar_historico` toma el candado (7270, 1) del backend (AD-35 para la 3.0), lectura previa, reversa, prueba PGlite y prueba de dos sesiones en PostgreSQL real | #218 |
| 18-dic-2026 | Validador | Opus | Validar el PR #214 (pendientes del 18-dic): diff, conteo de scripts y de PR a la hora de corte, lectura de producción (evento 26 de la copia y hallazgos sin dependencia), PDF (huella, páginas, texto) y .gitignore | #214 |
| 18-dic-2026 | Analista | Sonnet | Revisión de los PR abiertos de Dependabot (#169, #176, #200 a #207, agente «Analista Dependabot»): paquete, versión, alcance, notas de cambios, comprobaciones y causa de cada rojo; informe `docs/backend/DEPENDABOT_18DIC.md`; PR de reemplazo #215 (checkout 7), #216 (uv 0.13.17) y #217 (prettier 3.10.3) en ramas `fix/dependabot-NNN`; sin unir ni cerrar nada. | `docs/dependabot-18dic` · #219 |
| 18-dic-2026 | Validador | Opus | Validar la revisión de Dependabot (PR #219) y los PR #201, #203, #205, #215, #216 y #217: diffs, notas de versión, uso real en el código, comprobaciones de GitHub, mutaciones de `tests/mantener-activo.test.mjs`, CSS iguales sin espacios; corrigió #215 (render-al-dia.yml con checkout v7.0.1) y el informe | #219, #215 |
| 18-dic-2026 | Validador | Opus | Validar el PR #218 (script 58, candado de `cargar_historico`): cuerpo igual al 16 salvo el candado, lectura de solo lectura en prueba y producción (huella normalizada `dea00bd6…` en las dos = la que acepta la guarda), mensaje en la 3.0 y reentrada en el backend, 6 mutaciones (5 detectadas; quitar el grant a `authenticated` no se detectaba: prueba nueva), instalador, reversa y comprobaciones de GitHub | #218 |
| 18-dic-2026 | Validador | Opus | Validar el PR #220 (ejecución del script 58 y uv 0.13.17 en documentos): lectura previa del 58, verificación de 5 columnas, conteos y cadena de auditoría repetidos en prueba y producción (solo lectura), md5 en main, citas de uv frente al Dockerfile y a setup-uv; corrigió `.github/dependabot.yml:6` (0.13.14 → 0.13.17); `docs/backend/VALIDACION_PR_220.md` | #220 |
| 18-dic-2026 | Implementador | Opus | Rendimiento con volumen ×100 de B-44 (240 usuarios): diagnóstico con calibración en frío por ruta (el histórico completo de supervisión, 117 MB y 6,7 s en Python, bloqueaba el bucle de eventos); la lista del histórico se arma en PostgreSQL con el mismo contenido; `analyze` en la base de carga; corridas en Actions ×100 y ×1; `docs/backend/RENDIMIENTO_X100.md` | `perf/b44-volumen-x100` · #226 |
| 18-dic-2026 | Validador | Opus | Validar el PR #226 (rendimiento ×100 del histórico): bytes idénticos entre los dos caminos para 6 roles con caracteres de control y la marca U+0001 en los datos (prueba nueva), memoria medida ×10 y ×100 (nuevo ~390 MB, viejo ~940 MB), 12 mutaciones (2 solo detectadas por la prueba nueva, 1 equivalente), corridas contrastadas con sus registros y repetición ×100 en Actions (`50283925242`: 0 5xx, histórico p95 2,758 s); corrigió documentos; `docs/backend/VALIDACION_PR_226.md` | #226 |
| 18-dic-2026 | Implementador | Opus | eslint-plugin-boundaries 5.0.1 → 7.4.5 en `frontend/` (reemplaza el PR #176 de Dependabot): configuración al formato 7 con las mismas fronteras (`dependencies` + `policies`, `no-unknown-dependencies`, plantillas `{{…}}`), resolvedor para importaciones de Vite con `?url`/`?inline`/`?raw`, `mode: 'full'` conservado en los 2 archivos sueltos (con `partialMatch: false` se perdían 2 fronteras); 15 casos de mutación iguales en la 5 y la 7 | `deps/boundaries-7` |
| 18-dic-2026 | Validador | Opus | Validar el PR #227 (eslint-plugin-boundaries 5.0.1 → 7.4.5): tabla de fronteras igual par por par (11), 26 mutaciones propias contra main v5 y PR v7 (import dinámico, `export … from`, `require`, `?url`/`?raw` dentro de `src/`: la 7 los marca, la 5 no), revisión del resolvedor `?url`/`?inline`/`?raw` (falla cerrada), `verificar` del frontend (631 pruebas) y raíz en verde. VALIDADO sin correcciones; detalle en `docs/backend/VALIDACION_PR_227.md` | PR #227 |
| 18-dic-2026 | Implementador | Opus | Histórico por partes (rendimiento ×100): termina el trabajo de un implementador anterior cortado por el cierre del portátil (commits `075470f` y `8e11af6`) sobre `GET /historico/radicados` con `vigencia`, `desde` y `limite` opcionales (sin ellos, la respuesta de siempre); integración con PostgreSQL real (7 pasaron: unir partes = lista completa byte a byte por rol, mismos bytes en los dos caminos, la RLS se respeta), EXPLAIN ×100 (sin índice nuevo), corrida ×100 por vigencia en Actions `50346883174` que CUMPLE (histórico p95 0,599 s, 0 5xx); `docs/backend/RENDIMIENTO_X100.md` §5 | `perf/historico-por-vigencia` |
| 18-dic-2026 | Validador | Opus | Validar el PR #228 (histórico por partes: `vigencia`, `desde`, `limite`): sin parámetros igual que main (OpenAPI solo agrega, paridad B-51 en verde), la `i` se numera después de la RLS, 13 mutaciones propias (todas detectadas; 1 solo por la integración), integración del histórico con PostgreSQL real, bordes de 422, corrida repetida ×100 por vigencia `50354697298` (CUMPLE: 0 5xx, histórico p95 0,681 s; supervisión p95 1,49 s, máx. 2,138 s). VALIDADO; detalle en `docs/backend/VALIDACION_PR_228.md` | PR #228 |
| 18-dic-2026 | Implementador | Opus | Registro de la ejecución del script 42 (cifrado del celular) en prueba y producción con las cifras del coordinador: `docs/backend/EJECUCION_SCRIPT_42.md`; estado del 42 al día en `SCRIPT_42_CIFRADO_CELULAR.md`, `SCRIPT_55.md`, plan (C1 a C4) y documentos de `docs/datic` (sin tocar el PDF) | `docs/ejecucion-script-42` |
| 18-dic-2026 | Validador | Opus | Validación del PR #229 (registro de la ejecución del script 42): cifras comparadas con las del coordinador, citas comprobadas, sin celulares ni secretos; correcciones en `EJECUCION_SCRIPT_42.md`, plan (C1) y `SCRIPT_42_CIFRADO_CELULAR.md`. Válido con correcciones | `docs/ejecucion-script-42` |
| 18-dic-2026 | Analista | Opus | Diagnóstico de solo lectura de la conexión de la 3.0 al backend (arquitecto): estado de `frontend/src/datos/api/` y del interruptor B-50, contratos por grupo, P-21 a P-25 y B-5x abiertas, CORS y tokens frente al Render de prueba, y orden de tareas hasta encender el grupo 1 (`docs/backend/DIAGNOSTICO_CONEXION_18DIC.md`, rama `docs/diagnostico-conexion-18dic`, sin PR) |
| 18-dic-2026 | Validador | Opus | Validar diagnóstico de conexión 3.0: todas las citas archivo:línea revisadas (3 corregidas: casos de la prueba común, `config.py:69-78` y `:385-400`), orden contrastado con las decisiones de Erika (sombra, Ley 1581 solo DATIC, 2.x nunca se conecta), datos del Render del 18-dic agregados. VÁLIDO CON CORRECCIONES | `docs/diagnostico-conexion-18dic` |
| 18-dic-2026 | Implementador | Opus | Pasos a1 y a3 del diagnóstico de conexión: textos desactualizados (B-50, P-22, Ley 1581 solo DATIC), guía del ensayo local (`GUIA_ENSAYO_CONEXION_LOCAL.md`), guarda de la construcción de la 3.0 (producción nunca con el backend de prueba) y `scripts/ensayo-conexion-local.mjs` con sus pruebas | PR #231 (rama `feat/ensayo-conexion-local`) |
| 18-dic-2026 | Validador | Opus | Validar el PR #231 (guarda de la construcción de la 3.0, script y guía del ensayo local, documentos a1): construcción real de producción como `publicar.yml` (institucional, `configuracion.json`, sin `backendUrl`) y demo idénticas a main salvo `sw.js.map` (ruta temporal); guarda probada con `vite build` real (producción + backend de prueba: código 1; prueba + local/Render: construye; dirección de producción inyectada: falla); script de punta a punta con variables de producción heredadas (las quita; `configuracion.json` intacto); `vite` en desarrollo sin cambios; 31 mutaciones propias, 2 sobrevivían (falta de `^` en «local» y espacios) → 2 casos nuevos. VÁLIDO CON CORRECCIONES | PR #231 |
| 19-dic-2026 | Implementador | Opus | Paquete de entrega para DATIC: `scripts/empaquetar-entrega.mjs` (código por `git archive`, 3.0 institucional construida, 00 regenerado y comparado, funciones, backend con referencia a la imagen, manuales y expediente, `LEEME_ENTREGA.md` con variables y secretos solo por nombre, `MANIFIESTO_SHA256.txt` y .zip reproducible; se detiene ante árbol sucio, secretos, `.json.gz`, Excel con datos, 00 desactualizado o variable sin explicar), pruebas con mutaciones, flujo `paquete-entrega.yml` y `docs/datic/GUIA_PAQUETE_ENTREGA.md` con lo que falta para la opción (b). Sin validar | `feat/paquete-entrega-datic` |
| 19-dic-2026 | Validador | Opus | Validar el PR #234 (paquete de entrega para DATIC): artefacto del run 50458996458 descargado y revisado (manifiesto 1149/1149 con lector .NET; nombres con tilde correctos en el Explorador de Windows; sin secretos, copias ni Excel con datos; texto de los 12 PDF extraído y revisado; muestra de capturas del manual 5 en modo demo); citas del LEEME y 20+ de la guía §5 comprobadas; 24 mutaciones propias (16/20 detectadas al inicio); corrige 3 huecos (contraseña en dirección con `{VAR}` en el usuario o con `sb_publishable_` en la consulta; comprimidos y bases sin revisar) y agrega 6 pruebas | `feat/paquete-entrega-datic` (PR #234) |
| 19-dic-2026 | Implementador | Opus | Corregir «Otras cuentas»: desactivar escribía `activo = false` directo en `profiles` sin bloquear el ingreso en Auth (`banned_until` nulo; hallazgo del 8-dic). Ahora `guardarOtraCuenta` guarda rol y dependencia sin tocar el estado y llama a la acción `desactivar` de `gestion-cuentas`; si la función falla, error claro y sin «guardado». Pruebas que fallan sin la corrección | `fix/desactivar-otras-cuentas` |
| 19-dic-2026 | Validador | Opus | Validación del PR #232 (desactivar en «Otras cuentas» por gestion-cuentas): contrato con la función y el backend revisado, 14 mutaciones propias (12 detectadas; 2 sobrevivían y se agregaron 2 casos: fallo de la primera escritura y error de activar sin hablar de desactivar → 14/14), 27 archivos de cuentas y paridad en verde, formato, lint y tsc; además corrigió `frontend/src/app/Cuentas.test.tsx` (esperaba «Cuenta actualizada» al desactivar; GitHub en rojo en 178bfd5). VÁLIDO CON CORRECCIONES | `fix/desactivar-otras-cuentas` |
| 19-dic-2026 | Implementador | Opus | Pruebas de la app real con navegador automático (E2E): robot Playwright en GitHub Actions contra control-entes-prueba con cuentas ficticias @ficticio.test (Excel de control, Directorio con celular cifrado por rol, cierre con PDF, prórroga, dos firmas del plan, desactivar y activar cuenta, PM_01 abierto con LibreOffice), prueba de humo, SQL de las cuentas, inscripción del TOTP y `docs/backend/PRUEBAS_APP_REAL.md` | `test/e2e-app-real` |
| 19-dic-2026 | Validador | Opus | Validar el PR #235 (robot E2E de la app real): guardas contra producción, secretos, limpieza y aserciones de los 7 casos; 30 mutaciones (17 de 22 se escapaban antes; ahora 30/30 detectadas); SQL de las cuentas probado en PGlite (aborta con histórico de 3651 filas y sin las cuentas; cambia solo las 6 e2e); correcciones: cifrado del Directorio obligatorio, fila de auditoría de esta corrida, cierre de sesiones al final, `inscribir-totp` rechazaba mal «..x» dentro del repositorio; gitleaks en rojo por ed2ebfd de otra rama | `test/e2e-app-real` |
| 19-dic-2026 | Implementador | Opus | Prueba de carga contra el servidor REAL de prueba en Render (parte «render» de `backend-carga.yml`): sesiones reales de las cuentas ficticias del robot E2E (TOTP del admin), reparto de tokens, guarda de la dirección (*.onrender.com de prueba, nunca producción), comprobación previa (/salud con commit, /salud/lista, 401 = alto), solo lecturas, aviso y corrida no válida ante 429 por el tope por persona, cierre de sus sesiones; 61 casos en `test_carga_render.py` y 15/15 mutaciones detectadas; secreto opcional `CE_CARGA_RENDER_CUENTAS` explicado en el paquete de entrega; `PRUEBA_CARGA_B44.md` §12. Sin validar; no se corrió contra Render | `perf/carga-contra-render` |
| 19-dic-2026 | Validador | Opus | Validar el PR #236 (parte «render» de la prueba de carga): guardas de la dirección, solo GET, enmascarado, reparto, 401/429, condiciones del flujo y `_resumir_corrida` frente a main; 27 mutaciones propias: 26 detectadas y 1 equivalente (M4); M22 (token aal2 del admin sin ocultar) y M1-M3 (tapadas por la lista cerrada) se escapaban y ahora las detectan pruebas nuevas; correcciones: lista CERRADA de servicios de Render (un «<tercero>-prueba.onrender.com» recibía los tokens), claves de `CE_CARGA_RENDER_CUENTAS` ocultas una por una, cierre de la sesión abierta si fallan el TOTP o el emisor, secreto TOTP inválido sin traza; 6 pruebas nuevas y 4 direcciones rechazadas más; 105 casos en test_carga_render + test_carga_b44. No se corrió contra Render | `perf/carga-contra-render` |
| 19-dic-2026 | Implementador | Opus | Corregir la falla intermitente «ReferenceError: window is not defined» del trabajo «frontend» de GitHub (atribuida a `PlanesDependencia.test.tsx`): causa en el temporizador de `ProveedorAvisos` (`superpuestos.tsx:87`), que no se cancelaba al desmontar; ahora se cancela, con prueba que falla sin la corrección y reproduce el mismo error | `fix/prueba-intermitente-window` |
| 19-dic-2026 | Validador | Opus | Validar el PR #237 (falla intermitente «window is not defined»): causa confirmada en el registro del trabajo 155683755414 (`Timeout._onTimeout superpuestos.tsx:87:24`, originada en `PlanesDependencia.test.tsx`); la prueba nueva reproduce el mismo error con el código de main; 7 de 8 mutaciones detectadas (1 equivalente: no borrar del conjunto al vencer); `PantallaInforme.tsx:321` revisado y no corregido (cada archivo de prueba corre en su propio proceso y el de Informe dura ~1,2 s: el temporizador de 60 s no alcanza a vencer, y no cambia estado de React); sin cambios de código | `fix/prueba-intermitente-window` (PR #237) |
| 19-dic-2026 | Validador | Opus | Validar el PR #238 (resultados de la prueba de carga contra Render, `PRUEBA_CARGA_B44.md` §12): cifras comprobadas una por una con los registros de las ejecuciones 50489268569, 50489993705 y 50490712831; cifras correctas (peticiones, por segundo, 5xx/4xx, p95 y pantalla, máximo, p50 y p99, 429, commit del servidor); corregidas 4 afirmaciones sin sustento en el registro (nombres de las 12 cuentas extra, un solo proceso, «servidor quieto», «histórico 2 filas») y rotulada la columna de peticiones por minuto como estimación | `docs/carga-render-resultados` (PR #238) |
| 19-dic-2026 | Implementador | Opus | Volumen FICTICIO de producción en control-entes-prueba para repetir la carga contra Render (B-44 parte 3, §12.1): carga con marca y limpieza solo de lo marcado (backend/tests/carga/sql/volumen_produccion_prueba.sql y limpiar_volumen_produccion_prueba.sql), guarda por la bóveda (ce_proyecto_url) y por tamaño, crecimiento por años (1.000 filas del histórico al año; hoy y a 5 años) y prueba en PGlite con mutaciones | PR #239 (rama perf/volumen-produccion-en-prueba) |
| 19-dic-2026 | Validador | Opus | Validar el PR #239 (volumen ficticio de producción en control-entes-prueba): corrigió fechas de respuesta del histórico en el futuro (25 filas), agregó a la limpieza una guarda contra planes o documentos SIN marca ligados a filas marcadas (llaves «on delete set null») y cerró 3 huecos de la prueba (borrar todos los avances, hallazgos o alertas pasaba inadvertido); 15 mutaciones propias (14 detectadas, 1 equivalente) y las 6 del implementador detectadas; VALIDACION_PR_239.md | PR #239 (rama perf/volumen-produccion-en-prueba) |
| 19-dic-2026 | Implementador | Opus | Ensayo automático de la 3.0 con el backend propio (pasos a3 y a5 del diagnóstico): opción «con_backend» del robot E2E, backend dentro del runner con los 4 grupos, prueba de que cada módulo y cada escritura pasó por el backend y ninguna petición de datos fue directa a Supabase, y vuelta atrás con la pestaña abierta (B-55); humo con servidor y base simulados y 374 comprobaciones sin red | PR #241 (rama feat/e2e-con-backend) |
| 20-dic-2026 | Validador | Opus | Validar el PR #241 (robot E2E con el backend propio en el runner): corrigió tres puntos ciegos del caso 9 (peticiones a producción, a otro proyecto o a Render; peticiones directas en curso; 403 al escribir), la contraseña con %25 sin ocultar y cuatro huecos de la prueba del flujo; 24 mutaciones propias detectadas; humo ampliado con navegador real; sin correr contra la base; VALIDACION_PR_241.md | PR #241 (rama feat/e2e-con-backend) |
| 19-dic-2026 | Implementador | Opus | Función `gestion-cuentas`: comprobar cada lectura y escritura (activar, desactivar, activar e invitar y cambiar titular respondían «hecho» sin mirar el error de la base), estado seguro y mensaje veraz si falla a medias, y anotar en `cuentas_eventos` las acciones `preparar`, `activar_invitar` y `clave_temporal`, que el check de la tabla rechazaba en silencio; cambiar titular habilita al nuevo sin heredar el segundo factor del anterior; texto exacto de la 3.0 al desactivar a medias. 332 verificaciones; 36/36 mutaciones detectadas. Sin desplegar | PR #240 (rama `fix/gestion-cuentas-errores`) |
| 20-dic-2026 | Validador | Opus | Validar el PR #240 (`gestion-cuentas`): corrigió 6 errores (corregir el celular de una cuenta cerrada la abría y enviaba el enlace; un administrador podía dejarse a sí mismo sin ingreso; tras un cambio de titular a medias, «Activar», «Invitar» y «Clave temporal» actuaban sobre el correo equivocado o tapaban lo pendiente; el nuevo titular heredaba el aviso de clave temporal); 377 verificaciones; 28/28 mutaciones propias detectadas; VALIDACION_PR_240.md. Sin desplegar | PR #240 (rama `fix/gestion-cuentas-errores`) |
| 20-dic-2026 | Implementador | Opus | Histórico de la 3.0 por el backend (paso a4): lectura condicional con `ETag`/304 en vez de pedir por vigencia (todas las pantallas necesitan todas las vigencias); modo `condicional` en la prueba de carga; cifras idénticas por rol y vigencia (`RENDIMIENTO_X100.md` §6). Sin validar | `perf/historico-app-por-vigencia` |
| 20-dic-2026 | Validador | Opus | Validar el PR #242 (lectura condicional del histórico, `ETag`/304): el servidor, sin errores (rol, dependencia, aal1, cuenta inactiva, mismo id reescrito, VACUUM, orden de lectura); corrigió en la 3.0 dos casos en que la lista de una cuenta seguía en memoria después de salir y un error anterior al PR (si la sesión vencía o cambiaba en otra pestaña, la cuenta siguiente veía lo consultado por la anterior); 15 mutaciones propias, todas detectadas; `VALIDACION_PR_242.md` | `perf/historico-app-por-vigencia` (PR #242) |
| 20-dic-2026 | Implementador | Opus | Documentos: resultados de la carga contra Render con el volumen de hoy y el de 5 años (8 ejecuciones leídas en GitHub; alcance del modo `condicional`), L-14 y L-63 al día, registro del despliegue de `gestion-cuentas` en prueba (PR #240) y menciones contradictorias corregidas. Sin validar | rama `docs/carga-render-5-anios` |
| 20-dic-2026 | Validador | Opus | Validar el PR #243 (documentos de la carga contra Render): las 8 ejecuciones releídas en GitHub, sin diferencias de cifras; huellas y versiones de `gestion-cuentas` iguales. Corrigió: L-63 daba por probado el despliegue automático (queda por confirmar en *Events*), y textos que seguían viejos (pregunta 3 de la demo y B-44 del plan con ×100, §6 de `PRUEBAS_APP_REAL.md`, función `respaldo` en producción) | PR #243 (rama `docs/carga-render-5-anios`) |
| 20-dic-2026 | Implementador | Opus | Primera corrida del robot con backend (ejecución 50623169595, 10 de 13): recargar la página con peticiones en curso hacía que la 3.0 creyera caído el backend, volviera a Supabase y registrara un error falso; corregido en `frontend/src/datos/api/pagina.ts` sin demorar la vuelta ante una caída real (B-55). El robot acepta el 304 solo en el histórico con lista previa; el humo simulado cubre el 304 y la recarga. Sin validar | rama `fix/vuelta-falsa-al-recargar` |
| 20-dic-2026 | Validador | Opus | Validar el PR #244 (recargar no apaga el backend; 304 en el robot): confirmó y corrigió que una respuesta a medias dejaba la pantalla cargando sin límite (anterior al PR), que una espera borraba un aviso de salida más nuevo y que el robot aceptaba el 304 de otra dirección; 21 mutaciones propias, todas detectadas; humo en Edge con servidor simulado; `VALIDACION_PR_244.md` | PR #244 (rama `fix/vuelta-falsa-al-recargar`) |
| 20-dic-2026 | Implementador | Opus | Documentos al día con el 20-dic: `gestion-cuentas` en producción, limpieza de los datos de carga, paso 5 del retiro de sentisalud, limitación L-64 (cuota de transferencia de Supabase) y regla de estimarla antes de cada prueba. Sin validar | rama `docs/al-dia-20dic` |
| 20-dic-2026 | Validador | Opus | Validar el PR #245 (documentos del 20-dic): cifras contra las ejecuciones de GitHub, huellas recalculadas y política de uso de Supabase leída. Corrigió: auditoría de prueba leída después del robot (comprobación 10 completa), plantillas de correo del retiro de sentisalud, probabilidad del riesgo R-2 (decía Baja con la cuota ya superada), alcance de las pruebas detenidas en L-64 y dos textos viejos (filas de auditoría en las preguntas frecuentes y caso 6 del robot) | PR #245 (rama `docs/al-dia-20dic`) |
| 20-dic-2026 | Implementador | Opus | Robot E2E de la 3.0 contra una Supabase encendida dentro de GitHub Actions, sin y con el backend propio y sin gastar la cuota: flujo `e2e-app-real-local.yml`, destino «local» explícito en las guardas, cortafuegos que corta y cuenta todo intento hacia los proyectos reales o Render (`E2E_SUPABASE_LOCAL.md`). | rama `feat/e2e-supabase-local` |
| 20-dic-2026 | Validador | Opus | Validar el PR #246 (robot E2E sobre Supabase local): corrida propia 10/10 y 13/13, 33 direcciones en la 3.0 y 17 en el backend, 28 mutaciones, paquete comparado con `main`, cortafuegos y humo probados con fallas a propósito. Corrigió: `publicar.yml` construía con una dirección ajena, la verificación del 42 y del 57 no detenía la corrida y el puerto con cifras no ASCII en el backend; `VALIDACION_PR_246.md` | PR #246 (rama `feat/e2e-supabase-local`) |
| 20-dic-2026 | Implementador | Opus | Huecos de la conexión H-3, H-4, H-7, H-8, H-9, H-12 y H-15: el backend no arranca con base, sesiones y entorno de proyectos distintos ni sin cifrar la base; monitor que se enciende sin consola con una orden fechada; vigilancia diaria de varios servidores y de su base; y publicación que exige una dirección propia, en lista cerrada y comprobada. Sin validar | PR #249 (rama `fix/huecos-conexion`) |
| 20-dic-2026 | Validador | Opus | Validar el PR #249 (huecos de la conexión): 31 mutaciones propias en H-8, H-9 y H-15 (12 sobrevivían), 26 cadenas de base cruzadas o mal escritas, variables del servidor de ensayos. Corrigió: pooler sin proyecto u `options=reference` que pasaban, contraseña con signos sin codificar que se mostraba en el error de asyncpg, cadena sin servidor, fecha del monitor mal escrita que dejaba encendido el servidor anterior, pruebas que no detectaban una publicación con la comprobación ignorada; guía al día. `VALIDACION_PR_249.md` | PR #249 (rama `fix/huecos-conexion`) |
| 20-dic-2026 | Implementador | Opus | Aviso de privacidad en la 3.0 (L-04): texto en un solo archivo con versión, enlace en el ingreso y en «Mi cuenta», oculto si falta el correo o el enlace de la política; borrador comparado con el código (agregó firmantes y responsables de planes y descargas). Sin validar | PR #248 (rama `feat/aviso-privacidad`) |
| 20-dic-2026 | Implementador | Opus | Guía paso a paso para conectar la 3.0 al servidor propio desde el 26-dic-2026 (`GUIA_CONEXION_PASO_A_PASO.md`): hoja para Erika, 10 pasos con su lectura previa, valores exactos, vuelta atrás, vigilancia diaria, estimación de transferencia y 14 huecos del código con archivo:línea, sin corregirlos. Nada ejecutado. Sin validar | rama `docs/guia-conexion` |
| 20-dic-2026 | Validador | Opus | Validar el PR #247 (guía para conectar la 3.0 al servidor propio): camino único con el servicio nuevo; hoja de Erika para quien administra sola; contraseña creada y pegada el mismo día (antes quedaba un día sin dónde guardarla); día 1 en solo lectura; *Rollback* prohibido porque devuelve las variables; huecos nuevos H-15 (dirección ajena), H-16 (cuenta de Render) y H-17 (*Rollback*). 17 huecos revisados. Informe: `docs/backend/VALIDACION_PR_247.md` | #247 |
| 20-dic-2026 | Validador | Opus | Validar el PR #248 (aviso de privacidad): cada dato contra el código y los scripts, citas legales en la norma publicada por Función Pública, 18 mutaciones, texto sin conexión y revisión visual en Edge. Corrigió: faltaban la dirección IP y el navegador (Supabase Auth sí los guarda), la contraseña, la verificación en dos pasos y los errores; plazos explicados; prueba que compara el documento con la app; dos documentos de la presentación; `VALIDACION_PR_248.md` | PR #248 (rama `feat/aviso-privacidad`) |
| 20-dic-2026 | Implementador | Opus | Motivo obligatorio (decisión de Erika del 20-dic): cerrar un plan y eliminar un plan, hallazgo o acción piden el motivo en la pantalla y en la base (script 60: columnas del cierre, tabla `pm_motivos` en la cadena de auditoría, `pm_eliminar_con_motivo`, papelera con motivo; lectura previa y reversa), la 3.0 (ventana de motivo en lugar de `window.confirm`) y el backend (`POST …/eliminacion`, lectura de `cierre_*`). Después: descargas en Excel con formato y fallas de planes. | `feat/motivo-cierre-eliminar` |
| 20-dic-2026 | Implementador | Opus | Corregir las fallas 2, 3, 4 y 5 de la revisión por roles (ORFEO sin caso elegido, vigencias y años escritos a mano antes del 1-ene, recarga sola al cambiar de versión) y, si alcanza, 7, 9, 13 y 14; informe del revisor en `REVISION_POR_ROL_20DIC.md`. Sin validar | rama `fix/fallas-revision-20dic` |
| 20-dic-2026 | Validador | Opus | Validar el PR #250 (fallas 2, 3, 4, 5, 7, 9, 13, 14, A y B de la revisión por roles): fechas simuladas 31-dic 11:30 p. m., 1, 2 y 15-ene-2027 y 2028 en hora de Colombia, Edge sin ventana con la demo (recarga por versión nueva y «¿Salir sin guardar?»), 20 mutaciones, estimación de transferencia. Corrigió: documento con 61 líneas repetidas, recarga oculta sin prueba, 2 pruebas que fallarían el 31-dic en UTC y bordes del radicado en 3.0 y backend (`VALIDACION_PR_250.md`). PR #250 |
| 20-dic-2026 | Implementador | Opus | Script 61 (rama `feat/script-61-radicados`): la restricción `requerimientos_radicado_fmt` acepta los tres formatos del radicado de entrada que Erika confirmó (2026EE004812, E-2026-123456 y 16 dígitos), los mismos de `FORMATOS_RADICADO` del PR #250; revisión de toda la base que toca el radicado; lectura previa, reversa y prueba PGlite por rol (`tests/formatos-radicado-61.test.mjs`); sin ejecutar en Supabase (necesita el SQL Editor y el «sí» de Erika por la palabra «drop») |
| 20-dic-2026 | Validador | Opus | Validar el PR #252 (script 61, formatos del radicado): sin «drop» no hay forma en PostgreSQL 17 (documentación oficial y prueba en 17.12 real); corrigió la guarda que quitaba los espacios dentro de los patrones (aceptaba otra regla como la del 12), agregó comprobación antes del commit, lock_timeout de 10 s y una sola lista c_formatos comparada con FORMATOS_RADICADO; 13/13 mutaciones; 100 verificaciones (docs/backend/VALIDACION_SCRIPT_61.md) |
| 20-dic-2026 | Validador | Opus | Validar el PR #253 (descarga de Requerimientos e Histórico también en .xlsx con formato): comparación celda por celda con el CSV (demo, demo ×5 y casos raros) en UTC y Bogotá, apertura en Excel real del equipo sin «reparar» (con un libro dañado de control), 11 mutaciones (1 sobrevivía a las pruebas del PR). Corrigió: textos que parecen fórmula con quotePrefix (siguen siendo texto si se edita la celda) y rótulos «Exportar CSV»/«Exportar Excel» en Histórico; rama al día con main; registrar_descarga no aplica (el archivo no está en un depósito). | #253 |
| 20-dic-2026 | Validador | Opus | Validar el PR #251 (script 60, motivo para cerrar y eliminar): caminos para saltar el motivo (API, cascada, papelera, importación, restauración, backend, roles), orden de despliegue, copia de seguridad en todo orden, huellas del 13 y del 56 recalculadas en PGlite, 23 mutaciones. Corrigió: `pm_motivo_anotar` aceptaba un motivo suelto con el ajuste puesto a mano (ahora solo dentro del disparador); 6 casos nuevos en la prueba del 60 (plan cerrado restaurado, importación cerrada, motivo no reutilizable en la misma transacción, papelera por txid); pruebas nuevas de la ventana del motivo y de `columnasInstaladas`; accesibilidad de la casilla. Rama al día con main (#249, #250, #252). Informe `docs/backend/VALIDACION_SCRIPT_60.md` | PR #251 |
| 20-dic-2026 | Validador | Opus | Validar el PR #254 (fallas 1, 6, 8 y 10 de planes: «Ver PDF», números con punto de miles, doble clic y ediciones a la vez): rama al día con main; corrigió «0.250» que se guardaba como 250 (primer grupo de miles en 0) y «Ver PDF», que abría la pestaña después de esperar el enlace (se bloquea con red lenta o en iPhone): ahora la abre en el mismo clic y la cierra si falla; prueba de reintento tras error; paridad de planes regenerada; 7/7 mutaciones (docs/datic/VALIDACION_PR_254.md) |
| 20-dic-2026 | Implementador | Opus | Dos debilidades de la lista de limitaciones: L-21, copia externa de GitHub con cifrado autenticado (`scripts/cifrar-copia.mjs`, AES-256-GCM; abre también las copias anteriores de openssl; rama `fix/copia-externa-autenticada`), y L-05/L-37, ensayo de recuperación en una Supabase nueva dentro de GitHub Actions (rama `feat/ensayo-recuperacion`) |
| 20-dic-2026 | Validador | Opus | Validar los PR #256 (copia externa autenticada) y #258 (ensayo de recuperación): validación incompleta por bloqueos de permisos. #256: 6 hallazgos sin corregir. #258: corrigió que quien estaba inactivo se recreaba sin bloqueo en Auth; 13 mutaciones propias notadas; falta correr el ensayo con ese cambio (`docs/datic/VALIDACION_PR_256_258.md`) |
| 20-dic-2026 | Implementador | Opus | Cierre de sesión por inactividad en la 3.0 (L-62), sin la CSP del PR #168: 30 minutos con aviso, varias pestañas, equipo suspendido, reapertura y cargas en curso; corrige 8 fallas de la versión del #168; manual 2 y `docs/datic/CIERRE_POR_INACTIVIDAD.md` (rama feat/cierre-por-inactividad) |
| 20-dic-2026 | Validador | Opus | PR #257, cierre por inactividad: validado con correcciones (el aviso perdía el cursor con un formulario abierto, código de verificación con otra pestaña abierta, demostración, almacenamiento lleno, mensaje viejo); ensayo en Edge con servidor simulado y mutaciones; `docs/datic/VALIDACION_PR_257.md` |
| 26-dic-2026 | Implementador | Opus | Terminar los PR #256 y #258 con la autorización de Erika del 26-dic («si te autorizo»): #256 corrige H-1 a H-6 (no abre la copia dentro del repositorio salvo `datos_privados/`, no reemplaza, `.parcial`, guía con `.zip` y líneas una por una, frase en Windows-1252 del openssl de Windows reproducida y corregida, citas del flujo); #258: copias dañadas que se detienen sin dejar datos a medias (prueba PGlite), daños provocados en el ensayo real y corrida en una rama temporal; registro en `docs/datic/VALIDACION_PR_256_258.md` §3 | #256, #258 |
| 26-dic-2026 | Validador | Opus | Validar los PR #256 (copia externa autenticada) y #258 (ensayo de recuperación) tras las correcciones del 26-dic: H-1 a H-6 comprobados; corrigió en #256 la guarda que dejaba abrir la copia en nombres del repositorio que empiezan por «..» (F-1) y agregó pruebas (104 verificaciones); en #258 agregó 3 casos de copias dañadas que no tenían prueba (66); mutaciones propias 14 en #256 (13 detectadas + 1 equivalente) y 11/11 en #258; ensayo repetido 13/13 en los dos casos (corridas 52139529063 y 52141345880); `docs/datic/VALIDACION_PR_256_258.md` §4 |
| 26-dic-2026 | Implementador | Opus | «Vulnerabilidades» (npm audit del frontend) en rojo por GHSA-wp8c-jm64-5g84 (parse5 7.0.0–8.1.0, alta; llegaba por jsdom 26.1.0, herramienta de pruebas): jsdom 26.1.0 → 27.4.0 (parse5 8.1.1); solo dependencias de desarrollo, paquete construido de la 3.0 igual salvo sw.js.map (ruta temporal aleatoria). Sin validar | rama `fix/npm-audit-jsdom-26dic` |
| 26-dic-2026 | Validador | Opus | PR #261 (jsdom 26.1.0 → 27.4.0): validado con corrección. Lock: 36 entradas cambiadas, todas de desarrollo, dependencies igual; npm audit con la política del flujo: 0 bloqueos (main: 2); paquete de la 3.0 igual a main salvo sw.js.map (rutas locales); hallazgo: jsdom 27 hace getComputedStyle ~2 veces más lento y la batería del frontend +53 % en el portátil; la prueba «Super administrador» de Cruces superaba los 30 s (falló 2 de 2 en la batería completa, pasa sola): límite propio de 120 s, batería 888/888 (`docs/datic/VALIDACION_PR_261.md`) | rama `fix/npm-audit-jsdom-26dic` |
| 26-dic-2026 | Implementador | Opus | Documentos de las ejecuciones del 26-dic-2026: script 61 en prueba y producción (`docs/backend/EJECUCION_SCRIPT_61.md`, nuevo), script 60 y función `respaldo` en producción (`EJECUCION_SCRIPT_60.md` §2, §4 y §5), estados en `SCRIPT_60.md`, `SCRIPT_61.md` y L-42; límite de la recuperación en `EXPLICACION_SENCILLA.md` (ensayo 13/13 del PR #258). Sin validar | rama `docs/ejecuciones-26dic` |
| 26-dic-2026 | Validador | Opus | PR #262 (documentos de las ejecuciones del 26-dic): validado con correcciones. md5 del 60, 61 e `index.ts` y citas de línea comprobados en el repositorio; rama puesta al día con main ac49629 (#258; conflicto de `EXPLICACION_SENCILLA.md` resuelto); estados de `SCRIPT_60.md` y `SCRIPT_61.md` ajustados (faltan lecturas posteriores y la copia siguiente); copias diarias cifradas con su fuente; `INSTALACION_Y_MIGRACION.md:215` (42 ya en producción) (`docs/datic/VALIDACION_PR_262.md`) | rama `docs/ejecuciones-26dic` |
| 26-dic-2026 | Implementador | Opus | Arreglos de la 3.0 (rama `fix/arreglos-3-0-26dic`): «Ver soporte» de Requerimientos abre la pestaña en el mismo clic (como «Ver PDF» de planes, V-2 del PR #254; ayudante `shared/lib/pestana.ts`); la ventana (Modal) pone el cursor en la primera casilla solo al abrir; WhatsApp pregunta antes de borrar lo corregido a mano (falla 15); estado de las fallas 9, 11, 12 y 15 en `REVISION_POR_ROL_20DIC.md` | rama `fix/arreglos-3-0-26dic`, PR #263 |
| 27-dic-2026 | Validador | Opus | PR #263 (arreglos de la 3.0): aprobado con correcciones. 19 mutaciones propias: 16 detectadas por las pruebas del PR, 2 que sobrevivían (M13 `generado` sin actualizar, M14 destinatario sin guarda) detectadas con pruebas nuevas, 1 sin efecto real (M17); agregó `frontend/src/shared/lib/pestana.test.ts` (4 casos) y 2 casos en `Notificaciones.test.tsx`; corrigió una cita (`notificaciones.ts:75`); frontend 900/900 (`docs/datic/VALIDACION_PR_263.md`) | rama `fix/arreglos-3-0-26dic`, PR #263 |
| 27-dic-2026 | Validador | Opus | PR #264 (paso 6: `backendUrl` del servidor propio): VALIDADO sin correcciones. Diff de 2 líneas, dirección igual en ambos archivos; `/salud` 200 con commit 48669b0, base ok, interruptor vacío, 401 sin token, CORS solo para el sitio; `comprobar-backend.mjs` y construcción institucional verdes (paquete con la dirección real y sin `backend-prueba`); 4 mutaciones rechazadas (`docs/backend/VALIDACION_PR_264.md`) | rama `feat/backend-url-produccion`, PR #264 |
| 27-dic-2026 | Implementador | Opus | Decisiones de Erika del 27-dic-2026: estados de los abiertos a la fecha de hoy (falla 11) y lo registrado a mano en el histórico y los informes, unido por radicado sin doble conteo (falla 12), en la 3.0 y en el backend (paridad, ETag versión 2, B-51); «Corregir» un requerimiento con motivo obligatorio solo para el Super administrador (falla 9): script 62 con lectura previa y reversa (sin ejecutar), botón en la 3.0, contrato, adaptadores y ruta del backend; conteo rápido de días hábiles | rama `feat/estados-hoy-y-correccion`, PR #265 (sin unir, por validar) |
| 27-dic-2026 | Validador | Opus | PR #265 (estados a hoy, registrados en el histórico, «Corregir» con motivo, script 62): revisión con evidencia en `docs/backend/VALIDACION_PR_265.md`. 10 mutaciones propias sobre el código del PR: 8 detectadas, 1 equivalente y 1 que sobrevivía (M8) cubierta con prueba nueva; corrección de paridad en `radicado_comparable` del backend, con prueba; SQL del 62 sin mutaciones locales (sin PGlite en el equipo) | rama `feat/estados-hoy-y-correccion`, PR #265 |
| 27-dic-2026 | Implementador | Opus | Script 64 (hallazgo del validador del PR #265): `sembrar_desde_historico` ya no siembra un caso abierto del histórico cuyo ORFEO de entrada o radicado del ente (sin espacios de \s de JavaScript y en mayúsculas) ya está registrado a mano en la app; guarda de huella 22/64, sin «drop», lectura previa (cuenta repetidos de hoy) y reversa letra por letra; 00, huella del esquema y README; 52 verificaciones PGlite (fallan sin el 64) y prueba de integración por la ruta de carga; sin ejecutar en Supabase | rama `fix/script-64-sembrar-sin-duplicar`, PR #268
| 28-dic-2026 | Validador | Opus | PR #268 (script 64): revisión con evidencia en `docs/backend/VALIDACION_PR_268.md`. Corrigió el rendimiento: «a.k in (orfeo, radicado)» obligaba a un Nested Loop Anti Join (36.510 filas del histórico y 300 de la app: ~144 s contra ~17 s sin el 64, en PGlite); ahora dos not exists de igualdad con tabla hash (~17 s); huella nueva bbb176fa…, 00 y huella del esquema regenerados; 3 pruebas nuevas (plan sin bucle anidado, lo sembrado no bloquea, \x1c en el ORFEO). 14 mutaciones: 12 detectadas, 2 equivalentes (M3, M13) | rama `fix/script-64-sembrar-sin-duplicar`, PR #268 |
| 27-dic-2026 | Implementador | Opus | «Reabrir» un requerimiento cerrado por error (decisión de Erika del 27-dic-2026: «un cierre errado se reabre con motivo»): script 63 `reabrir_requerimiento` (solo Super administrador con código, motivo de 10 a 1000, solo si está cerrado; vacía ORFEO, fecha y PDF sin borrar el archivo; la auditoría guarda antes y después) con lectura previa y reversa (sin ejecutar), prueba PGlite de 124 verificaciones, botón y ventana en la 3.0, contrato y adaptadores (Supabase, backend con interruptor, demo), ruta `POST /requerimientos/{id}/reapertura`, paridad B-51; 10 mutaciones propias, todas detectadas (una tras agregar el caso de 9 caracteres) | rama `feat/reabrir-requerimiento`, PR #266 (sobre el PR #265; sin unir, por validar) |
| 27-dic-2026 | Validador | Opus | PR #266 («Reabrir» un requerimiento cerrado por error, script 63): revisión con evidencia en `docs/backend/VALIDACION_PR_266.md`. Repitió PGlite del 63 (y «antes» falla), vitest, tsc, eslint, Prettier, pytest con PostgreSQL 17 local, ruff, mypy, lint-imports, openapi y npm test. 15 mutaciones propias (V1-V12, F1-F2, B1): 8 sobrevivían y se cubrieron con pruebas nuevas (124 → 146 verificaciones del 63 y un caso de la 3.0), 1 equivalente (sin for update); sin cambios de código del PR | rama `feat/reabrir-requerimiento`, PR #266 |
| 27-dic-2026 | Implementador | Opus | Fallas de pantalla del 27-dic vistas por Erika en producción: ORFEO largo que tapaba «Organismo» en el Histórico (celda recortada con «…» y título), «300 cambios registrados» en Actividad (la consulta trae los 300 más recientes: indicador honesto «Últimos cambios (de los 300 registros más recientes)» y nota, sin paginar ni tocar el backend) y tarjeta del aviso diario que pedía «ejecute el 24» (ahora explica que está desactivado hasta tener cuenta de correo SMTP). Prueba nueva `FallasPantalla27dic.test.tsx` (6 casos, fallan sin la corrección) | rama `fix/fallas-pantalla-27dic`, PR #267 |
| 28-dic-2026 | Validador | Opus | PR #267 (fallas de pantalla del 27-dic: ORFEO recortado en el Histórico, indicador de los 300 más recientes en Actividad, nota del aviso diario sin «ejecute el 24»): VALIDADO CON CORRECCIONES (`docs/datic/VALIDACION_PR_267.md`). 10 mutaciones: 8 detectadas, 1 inválida repetida y detectada, 1 que sobrevivía (tope `.limit(300)` del adaptador) cubierta con prueba nueva que compara el tope con Supabase y el backend; vista en navegador por verificar | rama `fix/fallas-pantalla-27dic`, PR #267 |
| 28-dic-2026 | Implementador (documentos) | Opus | Documentos para DATIC al día: ensayo de recuperación en otro servidor (L-05 del anexo, pregunta 9, chuleta y frases), cifras del backend (75 rutas y 93 operaciones de `backend/openapi.json`) y de los scripts (61, del 01 al 64 sin 11, 35 ni 59), estado de la conexión de la 3.0 (grupo «lectura» en solo lectura, vuelta sola a Supabase comprobada en el código), `ce_app` en producción (L-13, L-34, L-59, SEGURIDAD) y registro de la ejecución de la guía de conexión (pasos 2 a 7); sin regenerar el PDF | `docs/al-dia-28dic` · PR #269 |
| 28-dic-2026 | Validador | Opus | PR #269 (documentos al día del 28-dic): cifras comprobadas contra `backend/openapi.json` de main (75 rutas, 93 operaciones), `supabase/` (61 scripts), `huella_esquema.json`, `ENSAYO_RECUPERACION.md` (13/13), `interruptor.ts`/`combinar.ts`, Render (GET públicos) y la API de GitHub (ejecuciones #75 y #76). Corrigió: tabla §9 de la guía de conexión (ejecución #75 y fila 7.1 con script 62, Manual Deploy 7cb9b6f y publicación #76), estado de `SCRIPT_62.md`, tablas 29/28 (antes 28/27), FastAPI 0.168.0 y dos citas de líneas. Informe en `docs/datic/VALIDACION_PR_269.md` | `docs/al-dia-28dic` · PR #269 |
| 28-dic-2026 | Implementador | Opus | Hallazgo H-1 del validador del PR #266 (`docs/backend/VALIDACION_PR_266.md` §8): la comparación «paridad» (B-51) falló a las 05:00:00 UTC porque cada camino pedía `public.hoy_colombia()` a su base gemela en su propio instante (artefacto de la ejecución 52227713340: `hoy` 2026-12-28 contra 2026-12-27 y `ret` con un día de diferencia). Arreglo en el arnés, no en la app: `backend/tests/paridad/bases.py` fija `hoy_colombia()` del molde en una fecha constante (la de Colombia al armar el molde o `CE_PARIDAD_HOY`) antes de los datos, y las dos gemelas la heredan. Prueba nueva `backend/tests/integracion/test_paridad_hoy_fijo.py` (falla sin el arreglo: 2 mutaciones). También quitó las marcas de conflicto que el PR #268 dejó en este registro (se conservan las 4 filas). | PR #270 |
| 28-dic-2026 | Validador | Opus | PR #270 («hoy» fijo en la paridad B-51): VALIDADO con una corrección menor (V-1: `CE_PARIDAD_HOY` aceptaba `2026-W52-1` y otros formatos ISO; ahora solo AAAA-MM-DD exacto, con prueba). Revisó que no esconde diferencias (sin tolerancias nuevas), permisos y `fecha_colombia` intactos, y que producción no tiene el error (una lectura de la fecha por transacción, ETag con `hoy`). Repitió pytest con PostgreSQL 17 local (4374 passed), ruff, mypy, lint-imports, Prettier, lint y npm test; 10 mutaciones, 1 sobrevivía (cubierta) (`docs/backend/VALIDACION_PR_270.md`) | rama `fix/paridad-medianoche`, PR #270 |
| 28-dic-2026 | Implementador | Opus | Ajustes del 28-dic: (1) `--como-produccion` ya trae el 37 (ejecutado en producción el 27-dic-2026); `SIN_INSTALAR_EN_PRODUCCION` queda solo con el 24; el robot E2E sigue instalando el 37 aparte y después (opción `tambienSin`); pruebas 62/63 «como producción» con el 37. (2) O-1 del PR #266: `deshacer_62` y `deshacer_63` ya no apagan la guarda: el 63 la deja activa; el 62 la reduce a las columnas de la corrección (los datos vuelven a ser como antes del 62); lectura previa con estado «revertido»; pruebas que fallan con la reversa vieja. Sin ejecutar nada en Supabase. | `fix/ajustes-28dic` · PR #271 |
| 28-dic-2026 | Validador | Opus | PR #271 (ajustes del 28-dic): `--como-produccion` con el 37, 00 idéntico a main, reversas del 62/63 que dejan protegidas sus columnas y lecturas previas con «revertido»; estados de lectura_previa_62/63/64 comprobados en PGlite dentro de transacciones de solo lectura (producción hoy: «con el 62», «antes del 63», «antes del 64»), 9/9 mutaciones propias detectadas; sin correcciones (`docs/backend/VALIDACION_PR_271.md`) | #271 |
| 28-dic-2026 | Implementador | Opus | Documentos al día del 28-dic (noche): guía de conexión §9 (filas 7.2 y 8), SCRIPT_63/64 ejecutados, capítulos del PDF con las cifras de la huella (29 tablas, `pm_motivos`, columnas de 60/62/63), grupos lectura y requerimientos encendidos, 37 en producción («sin el 24 ni el 37» corregido), LIMITACIONES, DOCUMENTO_DATIC y EXPLICACION_SENCILLA. PDF sin regenerar (no hay `mermaid.min.js` en el equipo) | `docs/al-dia-28dic-noche`, #273 |
| 28-dic-2026 | Validador | Opus | PR #273 (documentos al día del 28-dic, noche): cifras contra openapi.json (75/93), supabase/ (61 scripts) y huella (29 tablas, 362 columnas, 70 funciones, 41 security definer, 58 disparadores, 63 políticas, 131 restricciones); completa la §9 de la guía (7.2 y 8) con las horas de Erika y la ejecución #77; corrige ce_app «no existe en producción» en SEGURIDAD y MODELO_DE_DATOS, L-13 en el anexo y la lista de módulos; conteos tras 63/64 quedan «por verificar» (`docs/datic/VALIDACION_PR_273.md`) | `docs/al-dia-28dic-noche`, #273 |
| 28-dic-2026 | Implementador | Opus | Script 65 (observación O-2 de `docs/backend/VALIDACION_PR_266.md`): cerrar plan, eliminar con motivo, anotar el motivo del borrado, corregir y reabrir un requerimiento recortan el motivo quitando TODO espacio en blanco al principio y al final (lista explícita de trim() de JavaScript más \x1c-\x1f y \x85 de strip() de Python), mismos mensajes, permisos y seguridad; restricción nueva `pm_motivos_motivo_con_texto` (not valid si hay filas viejas sin texto); guardas por huella, instalación parcial saltada, lectura previa y reversa letra por letra; prueba PGlite `tests/motivos-sin-blancos-65.test.mjs` (142 verificaciones; falla sin el 65; 6/6 mutaciones). Rama `fix/script-65-motivos`, PR #274. Sin validar ni ejecutar en Supabase |
| 28-dic-2026 | Validador | Opus | PR #274 (script 65, motivos sin espacios en blanco): VALIDADO CON CORRECCIONES. Huellas «antes» recalculadas fuera de PGlite sobre los archivos del 60/62/63 ejecutados en producción (md5 984cd041…, 90bdd484…, cb5f4838…); cuerpos iguales salvo el recorte; reversa byte a byte; 0 «drop»/«truncate». 4 pruebas nuevas (restricción validada, protección por search_path/seguridad, restricción ajena, conteo de la lectura previa) y 8 mutaciones propias detectadas; 153 verificaciones en UTC y Bogotá; SCRIPT_65.md corregido (el 63 SÍ está en producción); rama al día con main. `docs/datic/VALIDACION_PR_274.md` | #274 |

## Excluido (no es de este proyecto)

| Fecha | Modelo | Tarea |
|---|---|---|
| 26-nov-2026 | Haiku | Consulta web ajena al proyecto |
| 16-dic-2026 | Haiku | Consulta web ajena al proyecto |
