# Validación del PR #253 · Descarga de Requerimientos e Histórico también en Excel (.xlsx con formato)

Validador independiente (Opus), 20-dic-2026. Rama `feat/descarga-excel` (implementador: eba99ad y 2a28d4b). Sin
Supabase, sin Render y sin datos reales: solo la demo y datos ficticios.

## Veredicto

**Aprobado con correcciones.** El libro sale con las mismas filas, columnas y valores que el CSV, abre en **Excel
real (Microsoft Office 16 del equipo) sin «reparar»**, las fechas quedan como fecha de verdad y no se corren un día en
UTC ni en America/Bogota, y ningún texto se convierte en fórmula. Se corrigieron dos puntos (endurecimiento y rótulos)
y se agregaron pruebas.

## Correcciones del validador (commits propios en la rama)

1. **Texto que parece fórmula, protegido también al editar la celda.** El PR ya guardaba `=…`, `+…`, `-…`, `@…`, tab
   y retorno como texto (nunca fórmula): al abrir no se ejecuta nada. Pero si alguien en Excel entra a esa celda y
   pulsa Enter, Excel la vuelve a leer y la convierte en fórmula. Ahora esas celdas llevan el estilo `quotePrefix`
   (lo mismo que hace Excel cuando uno escribe un apóstrofo delante): el valor es idéntico y Excel muestra `'` como
   prefijo (`PrefixCharacter = "'"` comprobado en Excel real). Mismos caracteres que neutraliza el CSV
   (`frontend/src/shared/lib/csv.ts`). Archivo: `frontend/src/dominio/excel-descarga.ts` (estilo 4, `ESTILO.textoProtegido`).
2. **Botones claros en Histórico.** Quedaban «Exportar» (CSV) y «Excel», que en el celular no dicen qué hace cada uno.
   Ahora dicen «Exportar CSV» y «Exportar Excel», igual que en Reportes. Ninguna prueba ni robot dependía del rótulo
   anterior (búsqueda en `frontend/src`, `frontend/pruebas`, `tests/`). En el celular la barra ya se reparte
   (`src/css/10-celular.css`: `.toolbar .btn { flex: 1 }` con `flex-wrap`).
3. **Rama al día con `origin/main`** (351e708: #250 y #252). Choques en `Reportes.test.tsx` y
   `PantallaHistorico.tsx` (solo importaciones): se conservaron las de ambos lados.
4. **Prueba nueva** `frontend/src/datos/demo/excel-descarga-validacion.test.ts`: compara celda por celda el .xlsx con
   las filas del CSV usando el histórico completo de la demo (2.568 radicados), la demo ×5 (12.840) y los
   requerimientos de la semilla; fechas (`dd/mm/yyyy` y `yyyy-mm-dd` iguales al CSV), XML de cada parte bien formado
   (lo que hace que Excel pida «reparar»), textos peligrosos con `quotePrefix`, ceros a la izquierda, 16 y 19 dígitos,
   tildes, ñ, `< > & "` y vacíos sin celda.

## Respuesta a cada punto

| Punto | Resultado | Evidencia |
|---|---|---|
| Mismos datos, filas y columnas | Sí | Prueba nueva (UTC y Bogotá, 11/11 junto con las del PR). En **Excel real**: histórico demo 2.569 filas × 15 columnas y requerimientos (semilla + 12 casos raros) 28 × 12, **0 diferencias** frente al CSV leído del archivo (se quitó solo el apóstrofo que el CSV antepone). |
| Fechas correctas en UTC y Bogotá | Sí | `serieExcel` usa `Date.UTC`, sin zona. Prueba nueva en las dos zonas; Excel muestra `09/01/2024` para `2024-01-09` con formato `dd/mm/yyyy`. |
| Números, ceros a la izquierda, radicados largos | Sí | Solo los valores `number` del CSV (vigencia, término, retraso) van como número; todo lo demás es texto: `0012345`, `2026123456789012`, `2024417301036455681` (19 dígitos) salen como texto en Excel, sin notación científica. |
| Tildes y ñ | Sí | «Señora Núñez «ü»» igual en Excel. |
| Sin fórmulas inyectables | Sí (y endurecido) | 0 celdas con fórmula en Excel (`SpecialCells(xlCellTypeFormulas)` vacío); sin `<f>` en el XML. CSV: sin cambio, sigue anteponiendo `'`. |
| Abre sin «reparar» | Sí, en Excel real | Con Excel 16 por COM, sin ventana y con alertas apagadas: los 3 libros (histórico, requerimientos, vacío) abren; **control**: un libro dañado a propósito (fila sin cerrar) **falla** al abrir, así que el método sí detecta un archivo dañado. LibreOffice no está instalado en el equipo (no se instaló nada). Fila fija (`FreezePanes`, `SplitRow = 1`), filtro y encabezado en negrita comprobados en Excel. |
| CSV igual byte a byte | Sí | El PR no toca `csv.ts`, `filasCsvRequerimientos`, `filasCsvHistorico` ni los botones CSV (`git diff origin/main...` vacío en esos archivos); mismo nombre de archivo. |
| `registrar_descarga` | **Correcto no registrarlo** | El script 53 registra descargas de **archivos guardados en un depósito** (`p_deposito`, `p_ruta`; responde 42501 si el objeto no existe: `frontend/src/datos/supabase/index.ts:164-173`). El Excel, como el CSV, se arma en el navegador con datos que la persona ya puede leer: no hay archivo en el depósito que registrar. L-26 ya dice que «las consultas de datos … no se registran» (`docs/datic/LIMITACIONES_Y_PENDIENTES.md:80`); el CSV nunca se registró. Registrarlo exigiría otra función en la base (script nuevo), no está pedido y no cambia lo que la persona puede ver. |
| Botones claros | Sí, tras la corrección 2 | Reportes: «Exportar CSV» y «Exportar Excel»; Histórico: igual. Mientras arma el libro el botón dice «Preparando…» y queda desactivado; si falla, aviso en pantalla. |

## Mutaciones (en `excel-descarga.ts`, contra las pruebas del PR + las nuevas, UTC)

| # | Cambio | Resultado |
|---|---|---|
| M0 | Fechas como texto | Detectada (6 fallan) |
| M1 | Números como texto | Detectada (6) |
| M2 | Serie de fecha con un día de diferencia | Detectada (5) |
| M3 | Sin `quotePrefix` en textos peligrosos | Detectada (1, prueba nueva) |
| M4 | Sin primera fila fija | Detectada (1) |
| M5 | Fechas sin estilo de fecha | Detectada (1) |
| M6 | Sin filtro | Detectada (1) |
| M7 | Se pierde la última fila | Detectada (8) |
| M8 | No se escriben los estilos propios | Detectada (2) |
| M9 | Estilo 4 sin `quotePrefix` | Detectada (1, prueba nueva) |
| M10 | Valor vacío crea celda | **Sobrevivía** a las pruebas del PR; detectada con la prueba nueva (1) |

Resultado: 11/11 detectadas (M10 solo tras la prueba nueva). Sin mutaciones: 11/11 pruebas en verde.

## Observaciones (sin bloquear)

- SheetJS 0.20.3 **al leer** un texto con `&amp;` literal lo devuelve como `&` (decodifica dos veces). El archivo está
  bien escrito (XML `&amp;amp;`) y Excel real muestra `<b>&amp;</b> R&D` exacto; solo afecta a quien lea el .xlsx con
  SheetJS, no a los usuarios.
- Un retorno (`\r`) al inicio de un texto o un carácter de control invisible no se ven igual en Excel que en el CSV
  (el XML no los conserva tal cual); siguen siendo texto. Caso raro en estos datos.
- El libro comprime poco (SheetJS): el histórico de la demo pesa ~640 KB (el CSV ~650 KB).
- El implementador no dejó su fila en `REGISTRO_AGENTES.md`.

## Por verificar

- Abrirlo en el Excel de un usuario desde la app publicada (aquí se probó el libro generado por el mismo código, en
  Excel 16 del equipo) y en un celular real.
