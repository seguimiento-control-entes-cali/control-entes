# Fuentes normativas de la demo para DATIC

Encargo del coordinador (8-dic-2026, noche). Las frases y sus fuentes las verificó un **agente abogado** leyendo las
páginas oficiales el 8-dic-2026. Este archivo **copia** su tabla: el constructor de la demo no volvió a abrir esas
páginas. Si una cita cambia, se cambia aquí y en `GUION_DEMO_DATIC_FINAL.md` §6. La voz y la lámina de cada frase están en
`fuente/guion-datic.js` (lista `TRANSFORMACION` y frase 3.1).

## Frases y fuentes

| #    | Voz                                                                                                       | Fuente (texto oficial)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0b.1 | «La Alcaldía avanza en llevar sus procesos al mundo digital; este es uno de los que más pesan.»           | Decreto 1078 de 2015, sustituido por el Decreto 767 de 2022: art. 2.2.9.1.2.1 num. 5.1 (proyectos de transformación digital) y art. 2.2.9.1.1.2 (sujetos obligados: el art. 39 de la Ley 489 de 1998 incluye alcaldías y secretarías). https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=186766 · Noticia oficial de DATIC sobre el Plan de Desarrollo 2024-2027 (transformación digital): https://www.cali.gov.co/publicaciones/181504/adecuacion-tecnologica-y-mas-zonas-wifi-para-cali-las-principales-apuestas-de-datic-en-el-plan-de-desarrollo/ |
| 0b.2 | «El alcalde dirige el gasto y la contratación; sus secretarios lo ejercen por delegación.»                | Ley 80 de 1993, arts. 11 num. 3 lit. b y 12: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=304 · Decreto 111 de 1996, art. 110 (la ordenación del gasto está en el jefe del órgano y se puede delegar en el nivel directivo): https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=5306 · Ley 489 de 1998, arts. 9 y 12: https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=186 · Decreto de delegación de Cali: **por verificar** (por eso no se dice «todos los secretarios»).                                       |
| 0b.3 | «Quien ejecuta los recursos públicos es quien responde ante los organismos de control por cada hallazgo.» | Ley 610 de 2000, arts. 1 y 3: https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=5725 (se quitó la cita al Decreto Ley 403 de 2020, 8-dic noche).                                                                                                                                                                                                                                                                                                                                                                                                      |
| 0b.4 | «No responder a tiempo a un organismo de control no es un descuido: puede ser una falta disciplinaria.»   | Ley 1952 de 2019, art. 38 num. 8 (deber de atender los requerimientos de las autoridades) y art. 39 num. 8 (prohibición de no dar debida y oportuna respuesta): https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=90324                                                                                                                                                                                                                                                                                                                                |
| 0b.5 | «Y la Contraloría califica si el plan de mejoramiento corrigió de verdad la causa del hallazgo.»          | Resolución REG-ORG-0073 de 2026 de la CGR, art. 75 (calificación de efectividad): https://normograma.mintic.gov.co/mintic/compilacion/docs/resolucion_contraloria_reg0073_2026.htm                                                                                                                                                                                                                                                                                                                                                                                     |
| 0b.6 | «Por eso este proceso debía pasar del oficio en papel a una realidad que se ve en segundos.»              | Conclusión de las frases anteriores (no es una afirmación legal nueva). «En segundos» es lo que se ve en la demo; **no** se dice «tiempo real» (decisión de Erika).                                                                                                                                                                                                                                                                                                                                                                                                    |
| 3.1  | «La dependencia formula y cumple su plan; Control Interno hace el seguimiento, sin aprobar ni refrendar.» | Ley 87 de 1993, art. 12 parágrafo: https://www1.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=300 · Resolución REG-ORG-0073 de 2026 de la CGR, arts. 65, 70-73, 71 parágrafo, 75, 76 y 79: https://normograma.mintic.gov.co/mintic/compilacion/docs/resolucion_contraloria_reg0073_2026.htm · Contraloría de Cali, Resolución 1000.30.00.24.043 de 2024: texto **por verificar** (solo hay reseña oficial: https://www.cali.gov.co/salud/publicaciones/191352/).                                                                                               |

## Qué NO se dice (lista del agente abogado)

- Ley 42 de 1993, art. 101: está derogado por el art. 166 del Decreto Ley 403 de 2020.
- La REG-ORG-0066 de la CGR como vigente: la subrogó la REG-ORG-0073 de 2026.
- «Control Interno aprueba».
- «Incumplir el plan genera responsabilidad fiscal»: la responsabilidad fiscal exige daño patrimonial.
- «La ley obliga a usar esta app».
- «150 salarios mínimos»: son días de salario del sancionado.
- «Todos los secretarios son ordenadores del gasto».
- Decreto Ley 403 de 2020 art. 81 (sanciones): vigencia en duda —una compilación oficial lo marca inexequible—; no citar
  hasta verificarlo en la relatoría de la Corte Constitucional. (Corrección del coordinador, 8-dic-2026, noche: por eso
  cambiaron 0b.4 y 0b.5 y la 0b.3 quedó solo con la Ley 610 de 2000.)

Comprobación hecha por el constructor (8-dic-2026): ninguna voz de `fuente/guion-datic.js` contiene «aprueba» referido a
Control Interno, «tiempo real», «150 salarios», «0066», «42 de 1993» ni «obliga» (búsqueda con grep; la única «aprueba» de
la voz es la 6.2, «nadie aprueba su propio trabajo», sobre los agentes).

## Riesgo visible en la demo

En la 3.5 Control Interno pulsa el botón que hoy se llama **«Aprobar y suscribir»** (`frontend/src/features/planes/PantallaPlanes.tsx:1564`),
mientras la 3.1 dice que Control Interno no aprueba. Erika ya decidió cambiarlo a «Registrar la suscripción» (script 43,
CLAUDE.md, decisiones del 5-dic-2026), pero esta rama no cambia la app. La voz de la 3.5 dice «suscribir»; quien presenta
puede aclararlo si DATIC pregunta.
