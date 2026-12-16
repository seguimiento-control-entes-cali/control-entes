# Validación de la preparación para imprimir del expediente ejecutivo para DATIC

> **Alcance:** este documento describe la rama `docs/expediente-editorial-10dic` (PR #179), cuyos cambios en
> `docs/datic/pdf/` y en el PDF **no** están en el expediente vigente. Sus páginas, huellas y citas (por ejemplo,
> `pdf/LIMITACIONES_Y_PENDIENTES.md`) corresponden a esa rama; se conserva como registro del trabajo.

Documento de trabajo (no forma parte del PDF). Validador independiente del commit 6663d0c de la rama
`docs/expediente-editorial-10dic`, comparado con su padre 6e63acb (`git diff 6e63acb 6663d0c -- scripts/expediente-pdf.mjs
docs/datic/pdf/MODELO_DE_DATOS.md`). Herramientas: Poppler 26.09 (`pdfinfo`, `pdffonts`, `pdftotext -bbox`, `pdftoppm`) y
el generador `scripts/expediente-pdf.mjs` con Edge y Mermaid de la carpeta temporal. No se tocó Supabase.

**Veredicto: aprobado con correcciones.** El cambio cumple lo que dice en títulos, pies, modelo de datos y márgenes, pero
las tablas seguían partiendo nombres técnicos a mitad de palabra; se corrigió (commit fbb6f51), junto con la hoja 3 casi
vacía del índice. PDF final: **52 páginas**, 1.252.685 bytes, SHA-256
`f819c77bd6030acda1e9d1b593b69696d129dca8090a5a906b9d5ba21a1563ae` (la huella cambia en cada generación por la fecha
interna; el texto y la geometría no).

## 1. Resultado por punto

| # | Verificación | Resultado | Evidencia |
| --- | --- | --- | --- |
| 1 | Regenerar desde 6663d0c: mismo texto y páginas | Cumple | 53 páginas; `pdftotext -layout` del PDF regenerado y del comprometido: `cmp` sin diferencias. Solo cambian la fecha y 102 bytes. |
| 2a | Tamaño carta | Cumple | `pdfinfo -f 1 -l 52`: 49 hojas 612 x 792 y 3 apaisadas 792 x 612 (diagramas). |
| 2b | Fuentes incrustadas | Cumple | `pdffonts`: 6 fuentes (Arial, Arial negrita y cursiva, Consolas, Trebuchet y Trebuchet negrita), todas `emb yes`. |
| 2c | Nada fuera de márgenes | Cumple | `pdftotext -bbox`: 0 palabras con xMin < 15 pt o xMax > ancho − 20 pt en las 52 hojas (también en la versión detallada, 211 hojas). |
| 2d | Hojas vacías o títulos huérfanos | Cumple tras corrección | La hoja 3 (6663d0c) tenía solo 4 líneas del índice: **corregido** (H-2). Ningún título queda solo al pie de una hoja (revisión de las 52 imágenes). Quedan hojas con media hoja en blanco después o antes de un diagrama (6, 9, 21, 35 de 6663d0c), propias de que cada diagrama empieza hoja nueva; no son vacías. |
| 3 | Las 53 hojas como imagen | Cumple tras corrección | Revisadas a 80 ppp. Diagramas de las hojas 7, 10, 34 y 36 legibles (alto de letra en `pdftotext -bbox` 7,9 a 11,5 pt). Mosaico del modelo (hojas 15-18 de 6663d0c): nombres y columnas a 8,0 pt; solo las multiplicidades «1» y «*» a 5,5 pt. Tablas: nombres partidos a mitad de palabra (H-1), **corregido**. Índice completo y en orden. |
| 4 | Sin pérdida de texto frente a 6e63acb | Cumple | Comparación por palabras (multiconjunto, sin saltos de línea ni números de página) entre el PDF de 6e63acb y el de 6663d0c. Lo que falta: el pie viejo «Diagrama vectorial: amplíe el PDF para ver el detalle» (×5), «en una sola página.» del §4 de Modelo, encabezados de tabla que ya no se repiten porque la tabla dejó de partirse entre hojas («Opción», «Requisitos», «Estado», «Frecuencia», «Dónde», «Respaldo», «Conserva», «Cifrado») y fragmentos de palabras partidas que ahora aparecen enteras. Lo que sobra: «Fuente:», la frase nueva del §4 sobre los cuadrantes, el diagrama UML repetido en 4 hojas con sus textos «Hoja n de 4 del diagrama…» y un encabezado de hoja más. Los dos diagramas del archivo son idénticos (md5 dc461cbf… en ambos bloques). |
| 5 | Versión detallada | Cumple tras corrección | `node scripts/expediente-pdf.mjs docs/datic <temporal>.pdf <mermaid>` termina sin error. Con la primera corrección de H-1 salía de 116 hojas con TODO reducido al 67 % (texto de 11,7 a 7,8 pt): una tabla con código largo quedaba más ancha que la hoja y Edge achica el documento entero. Con la salvaguarda de fbb6f51: 211 hojas, texto a 11,7 pt como en 6663d0c, y los diagramas (hojas 7, 17, 21, 28, 30, 102 y 104) con el mismo tamaño de letra que en 6663d0c. |

## 2. Hallazgos y correcciones (commit fbb6f51)

- **H-1 (medio, corregido):** el commit decía «celdas de tablas y nombres técnicos ya no se parten a mitad de palabra»,
  pero `code { overflow-wrap: anywhere }` hace que el navegador calcule la columna como si el nombre pudiera partirse en
  cualquier letra. Hojas afectadas de 6663d0c: 19 (`historico_requerimie|ntos`), 20 (`v_cumplimiento_organi|smo`,
  `v_directorio_verifica|cion`), 25 (`historico_requer|imientos`, `pm_resolver_prorrog|a`, `archivo_document|os`,
  `respaldo|s`), 26 (`plantilla|s`) y otras con `control_int|erno`, `avisos-plane|s`, `ce_resumen_clav|e`. Corrección:
  `overflow-wrap: break-word` en el código (la columna se ensancha hasta el nombre entero) y una salvaguarda en el
  navegador: si una tabla no cabe en el ancho de la hoja, solo en esa tabla se permite partir el código (clase
  `estrecha`; en pantalla el cuerpo mide 17,99 cm, el ancho útil de la hoja). Comprobado: todas las palabras partidas
  aparecen enteras en el texto extraído y 0 palabras fuera de márgenes.
- **H-2 (bajo, corregido):** el índice se desbordaba a la hoja 3 con 4 líneas (ya pasaba en 6e63acb). Interlineado de
  los subtítulos del índice a 1,3: cabe en la hoja 2 y el PDF pasa de 53 a 52 hojas. Las hojas 4 a 53 de antes son las
  3 a 52 de ahora con la misma geometría (`pdftotext -bbox` igual hoja por hoja) y el mismo texto.
- **H-3 (bajo, sin corregir, para decidir):** en el mosaico 2x2 del modelo de datos las líneas que cruzan el borde de
  un cuadrante quedan con la etiqueta cortada (`depe|ndencia_id`, `pla|n_origen_id`, `…_firmado_doc_id`) y algunas cajas
  se parten (el borde inferior de `requerimientos` e `historico_cargas` pasa a la hoja 3). El contenido de cada clase se
  lee entero en una de las hojas y las llaves foráneas están completas en la tabla del §5 «Las 27 tablas». Mejora
  posible (cambio mayor del generador): cuadrantes con solapamiento.
- **H-4 (observación):** la hoja del diagrama UML completo (hoja 14 de 6663d0c, 13 ahora) tiene letra de 4 pt
  (multiplicidades 2,7 pt): ilegible impresa por sí sola; sirve de vista general y el texto del §4 remite a las 4 hojas
  ampliadas. El índice no lleva números de página (impreso, hay que buscar el capítulo por su título).
- **H-5 (observación):** el generador deja el HTML intermedio junto al PDF (`docs/datic/Control de Entes - Documentacion
  tecnica para DATIC.html`, sin seguir en git). No se comprometió.

## 3. Pruebas ejecutadas

- Regeneración del ejecutivo desde 6663d0c, después de cada corrección y al final; `cmp` del texto extraído.
- `pdfinfo`, `pdffonts`, `pdftotext -bbox` (márgenes y alto de letra por hoja), comparación de palabras por multiconjunto.
- `pdftoppm -r 80` de todas las hojas y revisión visual (53 de 6663d0c; las hojas con cambios de la versión final y el
  índice).
- Versión detallada generada con el generador de 6e63acb (210 hojas), de 6663d0c (207), con la primera corrección (116,
  reducida) y con la final (211, a tamaño normal).
- `prettier --check scripts/expediente-pdf.mjs`: «All matched files use Prettier code style!» (con el Prettier instalado
  en `control-entes/node_modules`; el worktree no tiene dependencias instaladas). `npm run lint` y `npm test` no aplican
  al generador (lint cubre la app unida de `src/`).
