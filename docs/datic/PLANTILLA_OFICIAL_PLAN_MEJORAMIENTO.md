# Plantilla oficial del plan de mejoramiento: ¿la app exporta el formato vigente?

Dictamen de un agente experto en planes de mejoramiento ante la CGR y la CGSC (8-dic-2026, noche). Solo lectura del
código: **no se cambió nada de la app**. Base: `origin/main` 491149f. Regla NO ALUCINAR: cada dato lleva su fuente
(archivo:línea leído en esta tarea, o página/archivo oficial con su huella SHA-256). Lo no comprobado dice «por
verificar». El FLUJO de firma (quién firma y cuándo) lo trabaja otro experto en `docs/flujo-firma-planes`; aquí solo
el FORMATO (diseño, columnas, encabezados, campos de firma, versión).

## 1. Veredicto en una frase

- **CGSC (Formato PM_01 CGSC):** la app usa como base una plantilla que SÍ corresponde a la versión vigente del formato
  (la del 24-feb-2025, la última que registra la Contraloría de Cali), y las columnas (1) a (18) coinciden con la
  Resolución Reglamentaria 1000.30.00.24.043 del 17-jun-2024; **pero el archivo que descarga la dependencia NO es
  idéntico al oficial**: la app borra el bloque de firmas oficial y escribe el de la versión anterior («Ordenador del
  Gasto del Punto de Control», texto que la Contraloría eliminó el 24-feb-2025), cambia la disposición de las firmas,
  y llena «Tipo de actuación» y «Entidad auditada» con textos que no son los de las listas oficiales. El informe
  semestral de avance tampoco sale sobre la plantilla oficial. **Hay que corregirlo antes de que una dependencia lo
  imprima y lo firme.**
- **CGR:** la REG-ORG-0073 de 2026 **no adopta ningún formato para imprimir y firmar**: el plan se suscribe y se reporta
  electrónicamente en el SIRECI (módulo STORM, y desde el segundo semestre de 2026 el módulo SIMEJORA). El «Formulario
  No 14 / 14.1» que exporta la app es una hoja de trabajo interna con un diseño antiguo de origen no documentado; **no
  debe presentarse como «el formato oficial vigente de la CGR»**.

## 2. Fuentes oficiales leídas (8-dic-2026)

Descargas autorizadas por Erika el 8-dic-2026 («SI», solo contraloriacali.gov.co y cgr.gov.co), guardadas fuera del
repositorio, cada una en su carpeta, abiertas solo para leer.

| # | Archivo (nombre que da el servidor) | URL exacta | Bytes | SHA-256 |
|---|---|---|---|---|
| O1 | `Resol_24_043_Planes_Mejoramiento.pdf` (15 págs., escaneada) | https://www.contraloriacali.gov.co/index.php/component/phocadownload/category/33-sia?download=1089:resol-24-043-planes-de-mejoramiento-junio-17-2024 | 1.130.858 | `ae8adc34aee77411fa3c6ecc43239451e2f8831bff2ce7e40f7fd1fbded42eb4` |
| O2 | `Subida de_Planes de Mejoramiento.pdf` (3 págs.) | https://www.contraloriacali.gov.co/index.php/component/phocadownload/category/33-sia?download=720:manual-para-subir-planes-de-mejoramiento | 630.419 | `de006381b16d6051d2c63241cee26b1ab14d514305a7ad422f2d77124e76044c` |
| O3 | `CAMBIOS_SIA_CONTRALORIAS_SEP_30_2026.pdf` (14 págs.) | https://www.contraloriacali.gov.co/index.php/component/phocadownload/category/33-sia?download=532:cambios-sia-septiembre-30-2026 | 401.155 | `b5bb8a7387abe6cecb08405524aeb8705c01ac5b560cc744c7725bcbdee907b2` |
| O4 | `RESOLUCION 1000.30.00.24.003 Planes de Mejoramiento.pdf` (12 págs., escaneada; no se leyó a fondo) | https://www.contraloriacali.gov.co/index.php/component/phocadownload/category/33-sia?download=352:resolucion-planes-de-mejoramiento-enero-16-de-2024 | 697.845 | `6e72df2c53a07dccd6159f27d40e201bf7088b0ec3d33882d64f03b911b8717e` |

Páginas leídas (sin descargar archivos):

- P1. «SIA Contralorías», https://www.contraloriacali.gov.co/la-contraloria/sia-contralorias (última actualización
  que muestra la página: martes 1-dic-2026 11:18): lista «Resolución 24.043 planes de mejoramiento junio 17 2024»,
  «Resolución 24.003 planes de mejoramiento enero 16 2024», «Manual para subir Planes de Mejoramiento» y «Cambios SIA
  Contralorías septiembre 30-2026». **No publica la plantilla Excel del PM_01.**
- P2. Listado completo de resoluciones de la CGSC (31 páginas, `…/normatividad/resoluciones?start=0` a `?start=600`):
  la última resolución sobre la metodología de planes es la 24.003 de 2024; **no aparece ninguna posterior a la 24.043**
  (la 24.043 no está en ese listado, sí en P1). La más reciente del listado es la 1000.30.00.26.089 del 1-dic-2026
  («se dejan sin efectos unas delegaciones y se delega la sustanciación y decisión de asuntos fiscales en el
  Subcontralor»): no toca planes. Diferencia a notar: el listado titula la 24.003 «de febrero 16 de 2024»; P1 y la
  propia 24.043 (O1, pág. 15, nota 7) dicen «del 16 de enero de 2024». Se toma la de la 24.043.
- P3. REG-ORG-0073 de 2026 de la CGR, texto en el normograma oficial de la Alcaldía de Bogotá,
  https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=192544 (expedición 29-ene-2026; Diario Oficial
  53.383 del 30-ene-2026; art. 79: subroga la REG-ORG-0066 de 2024). El dominio `cgr.gov.co` **no existe** (no
  resuelve: `curl: (6) Could not resolve host`); el sitio oficial de la CGR es `contraloria.gov.co`, que no estaba en la
  autorización, por eso de ahí no se descargó nada.
- P4. CGR, «Documentos técnicos · SIRECI»,
  https://www.contraloria.gov.co/web/sireci/documentacion/documentos-tecnicos/-/document_library/xhuo/view/383984
  (solo la lista de documentos; ninguno define un formato imprimible del plan).

## 3. CGSC: qué formato es el vigente y de dónde sale

1. **Norma vigente:** Resolución Reglamentaria 1000.30.00.24.043 del 17-jun-2024 (O1, encabezado de cada página y
   pág. 15). Rige para planes de ejercicios que se inicien desde el 1-ene-2025; los del segundo semestre de 2024 van
   con la 24.003 (O1, art. 19, pág. 14). No se encontró una posterior (P2).
2. **El formato se llama «Formato PM_01 CGSC»** y la 24.043 lo nombra así en el art. 5 (O1, pág. 7) y en el art. 6
   («diligenciando el anexo del Formato PM_01 CGSC, que se encuentra disponible en la página web de la CGSC … en el
   Enlace "Guía para la rendición de formatos"», O1, pág. 9). **La resolución no le asigna código de calidad ni número
   de versión**: solo el nombre.
3. **Dónde está el archivo oficial:** dentro del SIA Contralorías, «Guía para la rendición de formatos» →
   «[PM_CGSC]: PLANES DE MEJORAMIENTO SUSCRITOS Y AVANCE» → enlace `PM_CGSC_PLANES_MEJORAMIENTO.XLS`; se sube con el
   nombre `FORMATO_202001_PM_CGSC_Nombre_anexo` y queda en el período 202001 (O2, págs. 1-3). En la página pública
   **no** se publica (P1). Por eso no se pudo descargar la plantilla oficial para compararla byte a byte (ver §7).
4. **Última versión del formato:** O3 registra el cambio del 24-feb-2025 al formato de suscripción PM_CGSC:
   (1) tipos de auditoría con los nombres de la GAT 4.0 (AFGR, AD, AC, AEF, Informe de Cierre Fiscal); (2) lista de
   sujetos de control con 2 nuevos; (3) firma del ordenador del gasto: se elimina «Punto de Control» y se reemplaza por
   «organismo, secretaría, unidad, departamento, entidad o Anexidad». Ningún cambio posterior al PM_CGSC aparece en O3
   (los de 2025-2026 son de períodos y plazos de todos los formatos y del F27A).
5. **La plantilla base de la app es de esa versión (2025):** `frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx`
   (SHA-256 `83102a48…dc725`) trae: la hoja LISTA con los 5 tipos de la GAT 4.0 + «Otro» (columna C) y 20 sujetos
   (columna D); y en la hoja del plan, B43 «Nombre y firma del representante legal del sujeto de la Vigilancia y
   Control Fiscal» y B46 «Nombre y firma del ordenador del gasto del organismo, secretaría, unidad, departamento,
   entidad o Anexidad» (leído con SheetJS en esta tarea). Es decir, coincide con los 3 cambios de O3.
   **Por verificar:** de dónde salió el archivo de origen (`FORMATO_202001_PM_CGSC plantilla.xlsx`, 17-nov-2026,
   `frontend/src/dominio/planes-exportar.ts:121`; el commit cbb2492 no dice quién lo entregó) y cuáles son los «2 sujetos
   nuevos» (O3 no los nombra).

## 4. Comparación campo por campo · Formato PM_01 CGSC (formulación, el que se firma)

Oficial = 24.043 arts. 5 y 11 (O1, págs. 7-11) + plantilla base de la versión 2025 (§3.5). App = archivo que descarga
«Exportar → PM_01» (`frontend/src/features/planes/Exportar.tsx:92-95`, `:106-110`; arma la hoja
`frontend/src/dominio/planes-exportar.ts:128-302` y la mete en la plantilla `frontend/src/dominio/plantilla-cgsc.ts:99-194`).
El resultado real se comprobó en esta tarea con una prueba temporal (vitest, datos de la demo, no se guardó en el
repositorio): ver la columna «Fuente».

| Campo oficial | Oficial | App | Resultado | Fuente |
|---|---|---|---|---|
| Logo, título y diseño | Logo (imagen), «CONTRALORÍA GENERAL DE SANTIAGO DE CALI», «FORMATO PM_01 CGSC - PLAN », estilos, comentarios de ayuda, protección | Se conservan: la app llena la plantilla y solo reescribe las celdas de datos | Igual | `plantilla-cgsc.ts:1-4`, `:99-119`; prueba existente `frontend/src/datos/demo/plantilla-cgsc.test.ts:27-31` |
| Código / versión del formato | La 24.043 no le da código ni versión; el nombre es «Formato PM_01 CGSC»; la versión es la del 24-feb-2025 (O3) | Usa la base de 2025 | Igual (sin código que copiar) | O1 pág. 7; O3; §3.5 |
| (1) Entidad auditada | Lista desplegable de sujetos (comentario D5 «Seleccionar de la lista desplegable»; LISTA!D2 «DISTRITO DE SANTIAGO DE CALI») | `p.entidad` en mayúsculas; por defecto el formulario propone «Distrito Especial de Santiago de Cali» → sale «DISTRITO ESPECIAL DE SANTIAGO DE CALI», que **no está en la lista** | **Distinto** | `planes-exportar.ts:155`; `Formularios.tsx:119`, `:169`; prueba temporal: D5 = «DISTRITO ESPECIAL DE SANTIAGO DE CALI» |
| (2) Ejercicio / nombre de la actuación | B6 «Nombre de la actuación de control fiscal (2): » | Mismo rótulo + el nombre | Igual | `planes-exportar.ts:163` |
| (3) Tipo de ejercicio | Lista GAT 4.0: «Auditoría Financiera de Gestión y Resultados - AFGR», «Auditoría de Desempeño - AD», «Auditoría de Cumplimiento - AC», «Actuación Especial de Fiscalización - AEF», «Informe de Cierre Fiscal », «Otro » (comentario D7 «Seleccionar de la lista desplegable») | La app ofrece «Auditoría financiera y de gestión», «Auditoría de cumplimiento», «Auditoría de desempeño», «Actuación especial de fiscalización», «Otra» y escribe ese texto tal cual | **Desactualizado** (nombres anteriores a la GAT 4.0; falta «Informe de Cierre Fiscal») | `frontend/src/dominio/planes.ts:732-738`; `planes-exportar.ts:167`; O3 (24-feb-2025); prueba temporal: D7 = «Auditoría de cumplimiento» |
| (4) Fecha de suscripción | B8 «Fecha de suscripción (4): …» (ejemplo de la plantilla: «Mayo 20 de 2024») | «Fecha de suscripción (4): 2 de noviembre de 2025» | Igual en contenido; el orden día-mes difiere del ejemplo (menor) | `planes-exportar.ts:91-95`, `:175` |
| (5) Vigencia PVCFT | D8 rótulo, E8 valor | Igual | Igual | `planes-exportar.ts:177-178` |
| (6)-(15) encabezados de columna | B11 a K11: «N° hallazgo (6)», «Descripción de la condición y causa del hallazgo (7)», «Connotación del hallazgo (8)», «Macroproceso, criterio u otro (9)», «Acción de Correctiva (10)», «Meta (11)», «Fuente de verificación (12)», «Lugar de verificación (13)», «Fecha terminación de la Actividad (14)», «Responsable (Nombre y Cargo) (15)» | Mismos textos, mismo orden (incluso «Acción de Correctiva», que así viene en la plantilla) | Igual | `planes-exportar.ts:196-205`; plantilla B11:K11 |
| (16)-(18) avance | L11 «Descripción del avance de la acción (16)», R11 «Fecha de Corte del Avance (17)», S11 «% de Avance (18)» | Iguales; por defecto vacíos (solo formulación) | Igual | `planes-exportar.ts:206-213`, `:119-126` |
| M-Q (cumplimiento, efectividad, estado, dirección técnica, observación) | Columnas de la CGSC para su evaluación (24.043 art. 12, O1 pág. 11) | Vacías por defecto | Igual | `planes-exportar.ts:250-257` (vacías sin `conAvance`) |
| (7) Descripción: tope | Comentario C11: «Describa brevemente el hallazgo incluyendo la causa o causas (No más de 40 palabras.» | La app pega descripción + «Causa: …» sin tope ni aviso | **Falta** control | `planes-exportar.ts:99-105`; comentario C11 de la plantilla |
| (8) Connotación | Lista LISTA!A (Administrativa … Sancionatorio, Otra) | Traduce las connotaciones a esos textos | Igual (sin el espacio final que trae «…Penal y Disciplinaria » en la lista) | `planes-exportar.ts:61-76` |
| (11) Meta | «cantidad y denominación de la unidad de medida (%, número, etc.)» | `metaTxt(a)` | Igual (por verificar que siempre lleve unidad) | O1 pág. 9; `planes-exportar.ts:245`; `planes.ts:257` |
| (14) Fecha terminación | Máx. 6 meses (24.043) | La base y la app ya lo vigilan (doc. del módulo) | Igual | O1 pág. 9; `docs/PLANES_DE_MEJORAMIENTO.md:120` |
| (15) Responsable | Nombre y cargo | `responsable` + dependencia | Igual en forma; el cargo depende de lo que se escriba (por verificar) | `planes-exportar.ts:53-59` |
| **Firma 1** | Plantilla: B43:C43 «Nombre y firma del representante legal del sujeto de la Vigilancia y Control Fiscal» (columna B, arriba) | B21 «Nombre y firma del Representante Legal del Sujeto de Vigilancia de Control Fiscal» (el texto de la hoja PM_02, no el de la PM_01) | **Distinto** (texto) | `planes-exportar.ts:289-292`; prueba temporal: B21 |
| **Firma 2** | Plantilla: B46:C46 «Nombre y firma del ordenador del gasto del organismo, secretaría, unidad, departamento, entidad o Anexidad» (columna B, debajo de la firma 1) | H21 «Nombre y firma del Ordenador del Gasto del Punto de Control» | **Desactualizado**: es exactamente el texto que la CGSC eliminó el 24-feb-2025 | `planes-exportar.ts:293`; O3; prueba temporal: H21 |
| Disposición de las firmas | Dos firmas una debajo de otra en B-C (filas 41-51 de la plantilla, con sus estilos y uniones B43:C43, B45:C45, B46:C46) | Dos firmas lado a lado (B y H), rayas «______» de texto, sin los estilos de la plantilla | **Distinto** | `plantilla-cgsc.ts:121-134` (borra todas las filas desde la 12, salvo T-Y de 12-14), `:136-164`; `planes-exportar.ts:284-293` |
| Rótulo del formulario de la app | — | «Ordenador del gasto del punto de control (firma PM_01)» | **Desactualizado** (mismo término eliminado) | `frontend/src/features/planes/Formularios.tsx:409` |
| Si la plantilla no carga | — | Descarga «el libro de siempre» (sin logo ni diseño oficial) sin avisar que no es el oficial | **Riesgo**: puede salir un archivo no oficial | `Exportar.tsx:25-36`, `:105-110` |
| Nombre del archivo | `FORMATO_202001_PM_CGSC_Nombre_anexo` (O2) | `FORMATO_202001_PM_CGSC_<AAAAMM>_<sigla>_<n>_<año>.xlsx` | Igual a la regla (la parte «Nombre_anexo» es libre) | O2 pág. 2; `planes-exportar.ts:829-850` |
| Hoja PM_02 (oculta) | Papel de trabajo de los auditores, oculta | Se conserva oculta y sin tocar | Igual | `Exportar.tsx:91-95`; plantilla |

Notas de la plantilla oficial que la app hereda tal cual (no son errores de la app, pero conviene saberlas): los
comentarios M11 y N11 dicen «Cumple 2 Cumple parcialmente 1 No cumple 0», aunque la 24.043 solo permite 0 o 2
(O1, art. 12, pág. 11); la hoja PM_02 trae `S6 = +#REF!`. Son columnas de la Contraloría, no de la dependencia.

## 5. Informe semestral de avance (art. 11 de la 24.043)

Oficial: «Este informe deberá presentarse en la forma establecida … en el Anexo del Formato PM_01 CGSC, diligenciando
adicionalmente a la información relacionada en el ARTÍCULO QUINTO» las columnas 16, 17 y 18 (O1, pág. 10). Es decir,
**el mismo Formato PM_01** con L, R y S llenas.

App: «PM_01 · avance» arma una hoja nueva con su propio diseño (13 columnas A-M, sin logo, sin estilos, título
«FORMATO PM_01 CGSC - PLAN DE MEJORAMIENTO · INFORME SEMESTRAL DE AVANCE») y no usa la plantilla
(`planes-exportar.ts:703-800`; `Exportar.tsx:89-90`, `:106`). Su segunda firma dice «Jefe de Control Interno (copia,
art. 11)» (`planes-exportar.ts:789-799`), pero el art. 11 solo pide comunicar la publicación «con copia al Jefe de
Control Interno» (O1, pág. 10): no pide su firma. **Distinto al oficial.** Además (hallazgo del validador): encima de
ese rótulo la app escribe el nombre del **ordenador del gasto** (`p.ordenador_gasto`, `planes-exportar.ts:790`), es
decir, el nombre de una persona sobre el cargo de otra (archivo generado con la demo: G18 «Ordenador del gasto
(ejemplo)», G19 «Jefe de Control Interno (copia, art. 11)»). La app ya sabe llenar L-S en la plantilla
(`hojaPM01` con `{ conAvance: true }`, `planes-exportar.ts:119-126`): basta usar eso.

## 6. CGR: qué hay vigente y qué exporta la app

1. **Norma:** REG-ORG-0073 del 29-ene-2026, Diario Oficial 53.383 del 30-ene-2026; subroga la REG-ORG-0066 de 2024
   (P3, art. 79).
2. **No hay formato para imprimir:** «Los formularios, contenidos y estructuras para … la suscripción y reporte de los
   avances del plan de mejoramiento … se registrará a través de los módulos STORM y SIMEJORA, los cuales son parte
   integral del SIRECI» (P3, art. 1). Contenido = «la información que se debe registrar en el módulo SIMEJORA - SIRECI»
   (art. 66). Suscriben «los jefes de entidades del orden nacional, los representantes legales …, así como los
   gobernadores, alcaldes distritales y municipales» (art. 65). SIMEJORA entra «a partir del segundo semestre de la
   vigencia 2026»; lo de 2025 y antes, y mientras SIMEJORA no opere, en STORM (art. 68, parágrafo transitorio; art. 74).
   La resolución no adopta anexo, formato Excel, código ni versión para el plan (búsqueda de «anexo», «formulario»,
   «formato» en P3: solo arts. 1, 30 y la nota final «Ver norma original en Anexos» del normograma).
3. **Lo que exporta la app** («F14 + F14.1», `planes-exportar.ts:477-700`) **reproduce con su propio código** (no copia
   el archivo: arma las hojas con `aoa_to_sheet`, `planes-exportar.ts:478-548`) el diseño de
   `tests/fixtures/plantilla_cgr_f14.xls` (SHA-256 `d4f7d7dc…f4d5`): «INFORME PRESENTADO A LA CONTRALORIA GENERAL DE LA
   REPUBLICA · SUSCRIPCIÓN PLANES DE MEJORAMIENTO · FORMULARIO No 14» y «… SEGUIMIENTO … FORMULARIO No 14.1», con una sola
   firma «FIRMA DEL REPRESENTANTE LEGAL / Nombre: / Correo electrónico:». El archivo de `tests/fixtures/` solo lo usa la
   prueba del IMPORTADOR (`tests/planes.test.cjs:140-153`), no la exportación. La línea «Elaboro: Oficina de Planeación»
   está en ese archivo (A47), no en lo que exporta la app, que escribe «Elaboró: <usuario>». (Corregido por el validador,
   8-dic-2026.) El archivo está en el repositorio desde el estado inicial (commit e5e4f0c, 28-oct-2026, único commit que
   lo toca) y **su origen y versión no están documentados (por verificar)**; la línea «Elaboro: Oficina de Planeación»
   sugiere que es la copia de alguna entidad, no un formato publicado por la CGR.
4. **Comparación:** no hay un formato oficial imprimible con el cual comparar columna por columna. En SIRECI el plan se
   diligencia en el formulario del aplicativo (otras entidades lo citan como «M-3: PLAN DE MEJORAMIENTO, Formulario
   400 F14.1», p. ej. https://inm.gov.co/wp-content/uploads/2024/07/Plan-de-Mejoramiento-SIRECI.pdf; **no es fuente
   de la CGR: por verificar** en el manual de StormUser). Las columnas que usa la app (código del hallazgo, descripción,
   causa, efecto, acción de mejora, propósito, actividades, unidad de medida, cantidad, fecha de inicio, fecha de
   terminación, plazo en semanas, avance físico, observaciones) son las clásicas del F14.1, pero su correspondencia
   exacta con el formulario actual de STORM y con SIMEJORA está **por verificar**.
5. **Veredicto CGR:** la exportación F14/F14.1 sirve como hoja de trabajo para preparar lo que se digita en SIRECI;
   **no es un formato oficial vigente y no debe llevar firmas como si lo fuera**. Si Erika quiere un documento firmado
   para la CGR, debe ser el que genere el propio SIRECI (acuse de aceptación / certificado de rendición), no el Excel de
   la app.

## 7. Archivos oficiales que hacen falta (no descargados)

| Para qué | Nombre | Dónde | Tamaño | Quién puede obtenerlo |
|---|---|---|---|---|
| Comparar byte a byte la plantilla del PM_01 (la que entrega hoy la CGSC) | `PM_CGSC_PLANES_MEJORAMIENTO.XLS` | Dentro del SIA Contralorías → «Guía para la rendición de formatos» → «[PM_CGSC]» (O2) | No lo dice la fuente | Solo con usuario del SIA Contralorías (Control Interno o la dependencia). No es pública. |
| Saber qué campos pide el formulario de planes en STORM | «Manual de Usuario - Módulo de Diligenciamiento - StormUser 445» | https://www.contraloria.gov.co/web/sireci/documentacion/documentos-tecnicos/-/document_library/xhuo/view_file/11942937 | La página lista 1,9 MB, 1,1 MB y 514 KB para sus tres primeros documentos; cuál es cuál: por verificar | Dominio `contraloria.gov.co` (no autorizado: el autorizado `cgr.gov.co` no existe) |
| Procedimiento de suscripción en SIRECI | «Guía solicitud suscripción Plan de Mejoramiento en SIRECI» (versión 1.0, 2021 según la búsqueda) | https://www.contraloria.gov.co/web/sireci/documentacion/documentos-tecnicos/-/document_library/xhuo/view_file/2042037 | Por verificar | Igual |
| Campos de SIMEJORA | Sin documento público encontrado | — | — | Por verificar con la CGR / SIRECI |

## 8. Correcciones propuestas para la app (sin implementar)

Prioridad alta (lo que la dependencia imprime y firma):

1. **Firmas del PM_01:** dejar de borrar el bloque de firmas de la plantilla. En `plantilla-cgsc.ts:121-134` conservar las
   filas de firma oficiales (hoy filas 41-51: B43:C43 y B46:C46 con sus estilos) y desplazarlas debajo de la última fila
   de datos, escribiendo el nombre de cada firmante encima de su rótulo; en `planes-exportar.ts:284-293` quitar los
   rótulos propios. Rótulos exactos (copiados de la plantilla): «Nombre y firma del representante legal del sujeto de
   la Vigilancia y Control Fiscal» y «Nombre y firma del ordenador del gasto del organismo, secretaría, unidad,
   departamento, entidad o Anexidad». Una prueba que falle si aparece «Punto de Control» o si los rótulos no son esos.
2. **Rótulo del formulario:** `Formularios.tsx:409` «Ordenador del gasto del punto de control (firma PM_01)» →
   «Ordenador del gasto del organismo, secretaría o dependencia (firma PM_01)». Quién va en cada firma lo define el
   dictamen del flujo de firma (rama `docs/flujo-firma-planes`).
3. **Tipo de actuación (3):** reemplazar `TIPOS_EJERCICIO` (`planes.ts:732-738`) por la lista oficial de la hoja LISTA
   (`LISTA_PM_CGSC`, columna C, `planes-exportar.ts:304-340`) para planes CGSC, y al exportar escribir exactamente ese
   texto. Para planes ya guardados con el nombre viejo, traducir al exportar («Auditoría financiera y de gestión» →
   «Auditoría Financiera de Gestión y Resultados - AFGR», etc.) y avisar si no hay equivalente.
4. **Entidad auditada (1):** elegir de la lista oficial de sujetos (`LISTA_PM_CGSC`, columna D) y escribir el texto tal
   cual («DISTRITO DE SANTIAGO DE CALI»); hoy sale «DISTRITO ESPECIAL DE SANTIAGO DE CALI» (`Formularios.tsx:119`,
   `:169`; `planes-exportar.ts:155`).
5. **Sin plantilla, no hay descarga «oficial»:** si la plantilla no carga (`Exportar.tsx:25-36`), no descargar el libro
   sin diseño como si fuera el formato; avisar «No se pudo cargar el formato oficial; vuelva a intentarlo con conexión».
6. **Informe semestral:** generarlo sobre la misma plantilla (`hojaPM01` con `conAvance`, llenando L, R y S; M-Q quedan
   para la CGSC) y quitar la firma «Jefe de Control Interno (copia, art. 11)» (hoy, además, con el nombre del
   ordenador del gasto encima: hallazgo V-1 de §10).
6b. **Uniones repetidas en el PM_01** (hallazgo V-2 de §10): no declarar dos veces U12:V12, U13:V13 y U14:V14; prueba
   que falle si hay uniones repetidas (por verificar si Excel pide reparar el archivo).

Prioridad media:

7. Aviso en «Calidad de datos» cuando la descripción (7) pase de 40 palabras (comentario C11 de la plantilla).
8. CGR: renombrar la opción a «Hoja de trabajo para SIRECI (F14/F14.1)» y quitar «FIRMA DEL REPRESENTANTE LEGAL», o
   añadir una nota visible: «No es el formato oficial: el plan se suscribe en SIRECI (REG-ORG-0073 de 2026, arts. 1, 66
   y 68)». Documentar el origen de `tests/fixtures/plantilla_cgr_f14.xls` (hoy solo lo usa la prueba del importador) o
   dejar claro que es de referencia.
9. Corregir `docs/PLANES_DE_MEJORAMIENTO.md:5-6` y `:80-81` («PM_01 (con firmas) o F14 + F14.1»): F14 no es formato
   vigente de la CGR.
10. Anotar en el repositorio el origen de la plantilla base (quién la entregó el 17-nov-2026 y desde dónde) y, cuando
    alguien con usuario del SIA descargue `PM_CGSC_PLANES_MEJORAMIENTO.XLS`, comparar su huella y su contenido con la base
    (§7) y repetir la comparación cada vez que O3 registre un cambio del PM_CGSC.

## 9. Qué se hizo y qué no

- Leído: código de exportación (archivos citados), plantillas del repositorio (SheetJS, solo lectura), O1-O4 (O1 y O4
  son imágenes: O1 se leyó página por página; O4 no se leyó a fondo), P1-P4.
- Ejecutado: una prueba temporal de vitest (datos de la demo) que llenó la plantilla y volcó las celdas de firma; pasó
  (1/1) y el archivo de prueba se borró (no está en el repositorio).
- No se cambió código ni se tocó Supabase.

## 10. Validación independiente (8-dic-2026, noche)

Validador distinto del autor, sobre la rama `docs/plantilla-oficial-plan` (99ffbad). Solo lectura de la app; los Excel
de prueba se generaron en la carpeta temporal con una prueba vitest temporal (borrada; no está en el repositorio).

**Veredicto: el dictamen es CORRECTO en lo esencial** (la plantilla base es la versión del 24-feb-2025; la app borra
sus firmas oficiales y escribe las de la versión anterior; tipo de actuación y entidad no son los de las listas; el
informe semestral no usa la plantilla; la CGR no tiene formato imprimible). Se corrigió un error (§6.3) y se agregan
dos hallazgos.

Comprobado:

- Huellas SHA-256 y tamaños de O1-O4: los cuatro IGUALES a la tabla de §2.
- O1 (24.043), leída página por página: art. 4 (pág. 7: ya nombra AFGR, AD, AC, AEF/TA o AEF/DF, AFGRA, Informe Macro
  de Cierre Fiscal); art. 5 (págs. 7-9: «Formato PM_01 CGSC, debidamente diligenciada por el representante legal o el
  jefe del Sujeto de Control», columnas 1-15; la fecha de terminación «no podrá superar los seis (6) meses»); art. 6
  (pág. 9: SIA Contralorías, «anexo del Formato PM_01 CGSC», enlace «Guía para la rendición de formatos»); art. 7
  (pág. 9: 15 días hábiles desde la radicación del informe final); art. 8 (pág. 9: Control Interno responde de que las
  acciones eliminen las causas); art. 11 (pág. 10: informes semestrales, «con copia al Jefe de Control Interno»,
  parágrafo primero: el Anexo del Formato PM_01 con las columnas 16, 17 y 18); art. 19 (pág. 14: transición) y art. 21
  (pág. 15: rige desde su publicación y «deroga las disposiciones que le sean contrarias»). La resolución **no fija el
  texto de los campos de firma**: esos rótulos salen de la plantilla (y de O3).
- O4 (24.003 del 16-ene-2024), leídas las págs. 1, 5, 6 y 12: es la resolución ANTERIOR sobre la misma materia
  («sujetos y/o puntos de control»; art. 4 con «Auditorías Financiera y de Gestión - AF», art. 5 «diligenciada por el
  Sujeto y/o Punto de Control»; define «Punto de control», pág. 5; su art. 9 deroga las 0100.24.03.21.018 y .21.020).
  **La 24.043 no la modifica ni la deroga expresamente**: la reemplaza para los planes de ejercicios iniciados desde
  el 1-ene-2025 (art. 19) y deroga lo contrario (art. 21), conservando la transición de la 24.003 (art. 21, parágrafo
  único). De la 24.003 vienen los textos que todavía usa la app: «Punto de Control» y «Auditoría financiera y de
  gestión» (equivalente a AF). Matiz a §4: los nombres de la app no son solo «anteriores a la GAT 4.0»; son los de la
  24.003, que la propia 24.043 ya había cambiado en jun-2024.
- O3: entrada del 24-feb-2025 para «PM_CGSC PLANES DE MEJORAMIENTO SUSCRITOS Y AVANCE», con los 3 cambios tal como
  §3.4; las demás entradas del PM_CGSC son de 2017, 2019 y 2021. O2: los pasos y el nombre `FORMATO_202001_PM_CGSC_
  Nombre_anexo`, período 202001, tal como §3.3.
- P1/P2: en las copias locales de las páginas (sia.html; 7 de las 31 páginas del listado) aparecen «Resolución 24.003
  … enero 16 2024», «Resolución 24.043 … junio 17 2024», la 24.003 «de febrero 16 de 2024» en el listado y la 26.089 del
  1-dic-2026. Que no haya otra posterior en las 31 páginas: no se pudo repetir con las copias locales (por verificar).
- P3 (REG-ORG-0073, copia local del normograma): arts. 1, 64 («registro en el módulo SIMEJORA»), 65, 66, 68 (parágrafo
  transitorio: SIMEJORA desde el 2.º semestre de 2026; 2025 y anteriores en STORM), 74 («exclusivamente a través del
  módulo SIMEJORA») y 79 (subroga la 0066 de 2024); Diario Oficial 53.383 del 30-ene-2026. Confirmado: no adopta formato
  imprimible.
- Plantilla base (XML del .xlsx y SheetJS): B43 «Nombre y firma del representante legal del sujeto de la Vigilancia y
  Control Fiscal» (con salto de línea final), B46 «Nombre y firma del ordenador del gasto del organismo, secretaría,
  unidad, departamento, entidad o Anexidad», uniones B43:C43, B45:C45, B46:C46; B11:S11 con los rótulos de §4; comentario
  C11 «Describa brevemente el hallazgo incluyendo la causa o causas (No más de 40 palabras.»; hoja LISTA (oculta) con 10
  incidencias, 4 macroprocesos, 5 tipos GAT 4.0 + «Otro » y 20 sujetos (D2:D21); listas desplegables D5:E5 → LISTA!D2:D23,
  D7:E7 → LISTA!C2:C7, D12:D40 y E12:E40; la hoja PM_02 (oculta) aún dice «Jefe del Punto de Control» en B46 (texto de la
  Contraloría, no de la app). `LISTA_PM_CGSC` (`planes-exportar.ts:304-341`) es igual a la hoja LISTA.
- Código: plantilla-cgsc.ts:121-134 (borra las filas desde la 12, salvo T-Y de 12-14), planes-exportar.ts:284-293,
  :703-800, :790, :798, planes.ts:732-738 (en esta rama: `TIPOS_EJERCICIO` en las líneas 732-738), Exportar.tsx:25-36 y
  :105-110, Formularios.tsx:119, :169, :409 y docs/PLANES_DE_MEJORAMIENTO.md:5-6 y :80-81: dicen lo que cita el dictamen.
- Excel generado con la exportación (demo, plan PM_01) comparado celda por celda con la plantilla base: solo cambian
  las celdas de datos; D5 «DISTRITO ESPECIAL DE SANTIAGO DE CALI», D7 «Auditoría de cumplimiento», B19/H19 rayas, B20/H20
  nombres, **B21** «Nombre y firma del Representante Legal del Sujeto de Vigilancia de Control Fiscal» y **H21** «Nombre
  y firma del Ordenador del Gasto del Punto de Control» (firmas lado a lado); B43 y B46 oficiales y sus uniones,
  desaparecen. Hojas LISTA y PM_02: 0 celdas distintas. Detalle menor: E8 (vigencia) sale como texto «2025» y en la
  plantilla es número.

Corregido en este documento:

1. §6.3: la app NO copia `tests/fixtures/plantilla_cgr_f14.xls`; reproduce su diseño con código y escribe «Elaboró:
   <usuario>». El archivo solo lo usa la prueba del importador (`tests/planes.test.cjs:140-153`).

Hallazgos nuevos del validador:

- **V-1 (informe semestral):** el nombre del ordenador del gasto queda encima de «Jefe de Control Interno (copia,
  art. 11)» (`planes-exportar.ts:790` y `:798`). Se agregó a §5. Se resuelve con la corrección 6.
- **V-2 (PM_01 con plantilla):** el archivo exportado repite las uniones U12:V12, U13:V13 y U14:V14 (30 uniones, 3
  duplicadas: la plantilla las conserva en `plantilla-cgsc.ts:178-180` y `hojaPM01` las vuelve a declarar en
  `planes-exportar.ts:216-223`; leído en el XML del archivo generado). Las uniones repetidas suelen hacer que Excel
  ofrezca «reparar» el libro al abrirlo: **por verificar abriendo el archivo en Excel**. Corregir quitando las de
  `propias` que ya estén en la plantilla, con una prueba que falle si hay uniones repetidas.

## 11. CGR: los dos documentos de SIRECI (descargados el 8-dic-2026, noche)

Descarga autorizada por Erika («SI AUTORIZO», 8-dic-2026) solo de estos dos archivos de `contraloria.gov.co`, para
compararlos; guardados fuera del repositorio, cada uno en su carpeta, abiertos solo para leer (texto extraído con
pdftotext).

| # | Archivo | URL de descarga | Bytes | SHA-256 |
|---|---|---|---|---|
| O5 | `Manual de Usuario - Módulo de Diligenciamiento - StormUser 445.pdf` (51 págs.; «Versión 4.4.5», elaboró Macro Proyectos S.A.S., modificó CGR, «2026-Jun») | https://www.contraloria.gov.co/documents/d/sireci/manual-de-usuario-modulo-de-diligenciamiento-stormuser-445?download=true (ficha: …/view_file/11942937) | 2.035.516 | `2a1c09769d9af1e36ecf915bd20e1fe53f02b3f3ecbbbf8000f5567a048e1604` |
| O6 | `Guía solicitud suscripción Plan de Mejoramiento en SIRECI.pdf` (9 págs.; «Versión 1.0»; elaborada 18-ago-2020, aprobada 20-ago-2020 por la OSEI) | https://www.contraloria.gov.co/documents/342935/383984/Gu%C3%ADa+solicitud+suscripci%C3%B3n+Plan+de+Mejoramiento+en+SIRECI.pdf/68900336-dd7c-c147-385a-86152b0fddb3?t=1710952900086&download=true (ficha: …/view_file/2042037) | 1.132.422 | `846f26f49c3bf74704b0df4bda50d5ea579a1ba0a9abb2368bb7d19227188a58` |

### 11.1 Qué dicen

- **Dónde va el plan (O6, pág. 3):** «La modalidad en el aplicativo SIRECI … está titulada como M-3: PLANES DE
  MEJORAMIENTO. El formulario parametrizado en esta modalidad identifican con la nomenclatura 400 F14.1, donde se
  ingresan las diferentes acciones consolidadas.» Esto confirma, con fuente de la CGR, lo que en §6.4 estaba «por
  verificar».
- **Campos para SOLICITAR la suscripción (O6, págs. 4-6):** en https://prorrogasireci.contraloria.gov.co/ con «el usuario
  y la contraseña del Storm Web», menú «Autorizaciones» → «Solicitar Suscripción»: (1) «Fecha de Recibo del Informe de
  Auditoría» (DD/MM/AAAA); (2) «Código de correspondencia de la CGR» (ejemplo 2020EE0000001); (3) «Justificación de la
  solicitud»; (4) PDF obligatorio, máximo 1 MB: el oficio de la CGR con los días dados o la carátula del informe con el
  sello de recibido. El resultado llega al correo configurado en SIRECI (pág. 7). La guía cita aún la Resolución 7350 de
  2013 (es de 2020): está desactualizada en lo normativo, no en el procedimiento.
- **Columnas del 400 F14.1: ninguno de los dos documentos las enumera.** O5 explica que StormUser descarga las
  «estructuras diseñadas y parametrizadas por la Contraloría» (modalidades, formularios, columnas, bloques, celdas) desde
  la base central (págs. 3-5) y que se pueden exportar a Excel e importar de vuelta (cap. 15). La lista exacta de
  columnas solo se ve dentro de StormUser, entrando con el código de la entidad: **por verificar** con quien tenga el
  usuario de la Alcaldía (puede exportar la estructura M-3 / 400 F14.1 a Excel desde StormUser, O5 cap. 15).
- **Quién «firma»:** ni O5 ni O6 tienen un campo de firma (búsqueda de «firm» en O5: 0 resultados). El ingreso es con
  las «credenciales asignadas por la CGR, el "CÓDIGO ENTIDAD" reportante y la contraseña» (O5, pág. 19); el envío se hace
  con StormWeb (manual aparte, no descargado). Quién responde es el representante legal (REG-ORG-0073, arts. 65 y 71,
  §6.2): el registro con el usuario de la entidad hace las veces de suscripción. Quién opera ese usuario en la Alcaldía:
  **por verificar** (pregunta 2 del dictamen de flujo).
- **SIMEJORA:** ninguno de los dos documentos lo menciona (0 resultados). Sus campos siguen **por verificar**.

### 11.2 Comparación con el F14 / F14.1 de la app

| Aspecto | CGR (O5, O6, REG-ORG-0073) | App (`planes-exportar.ts:477-700`) | Resultado |
|---|---|---|---|
| Medio | Formulario 400 F14.1 de la modalidad M-3 en StormUser/StormWeb (SIMEJORA desde el 2.º semestre de 2026) | Excel con dos hojas «FORMULARIO No 14» y «FORMULARIO No 14.1» | Distinto: la CGR no recibe un Excel firmado |
| Nombre del formulario | «400 F14.1» (un solo formulario para las acciones) | Separa F14 (suscripción) y F14.1 (seguimiento) | Distinto (por verificar si STORM aún distingue suscripción y avance en el mismo F14.1) |
| Columnas | No publicadas; parametrizadas dentro de StormUser | 14 columnas de suscripción (A-N) y 19 de seguimiento (A-S), según la plantilla `tests/fixtures/plantilla_cgr_f14.xls` (§6.3) | **Por verificar** (exportar la estructura desde StormUser) |
| Firma | No hay campo de firma; usuario y contraseña de la entidad | «FIRMA DEL REPRESENTANTE LEGAL / Nombre / Correo» | **Sobra** como formato oficial |
| Datos de la solicitud de suscripción | Fecha de recibo del informe, código de correspondencia CGR, justificación, PDF ≤ 1 MB | La app guarda la fecha de radicación del informe; no el código de correspondencia de la CGR | **Falta** (si se quiere ayudar a la dependencia a pedir la suscripción) |

### 11.3 Ajustes a las correcciones del §8

- Se confirma la corrección 8: el F14/F14.1 de la app es una hoja de trabajo para digitar en el formulario 400 F14.1 de
  SIRECI; no lleva firma.
- Nueva (prioridad baja): en planes CGR, guardar el «Código de correspondencia de la CGR» (formato tipo 2020EE0000001) y
  recordar que la solicitud de suscripción exige el PDF del oficio o de la carátula con sello de recibido, de máximo 1 MB
  (O6, págs. 5-6).
- Pendiente: que alguien con el usuario SIRECI de la Alcaldía exporte desde StormUser la estructura de la modalidad M-3
  (formulario 400 F14.1) a Excel, para comparar columna por columna con la app.
