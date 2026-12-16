# Validación del PR #161 · Formato PM_01 CGSC oficial (rama `fix/plantilla-oficial-pm01`)

Validador independiente (no es el implementador), 9-dic-2026, madrugada. Base: `origin/main` b959dc5; rama del PR en
cde09a7. Trabajo en un worktree propio (`pruebas-ramas/validar-161`); los Excel de prueba los generé yo con una prueba
temporal de vitest (datos de la demo) en la carpeta temporal `scratchpad\validar161\out\` (no se suben). Contra qué se
comparó: el dictamen validado `docs/datic/PLANTILLA_OFICIAL_PLAN_MEJORAMIENTO.md` (rama `origin/docs/plantilla-oficial-plan`,
§8 correcciones 1-10, §10 V-1 y V-2, §11.3) y la plantilla `frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx`
(SHA-256 `83102a4854c44038b6cc44dd72d5651ce3c40371570713017d9f58b30b5dc725`, igual a la del dictamen §3.5).

## Veredicto

**VALIDADO CON CORRECCIONES.** El PM_01 y el informe semestral que genera la rama son la plantilla oficial con los datos
del plan: comparados celda por celda, las filas 1-11, las hojas LISTA y PM_02, el logo, los comentarios y el libro son
idénticos a la plantilla; el bloque de firmas es el de la plantilla (filas 41-46, con estilos, alturas y uniones), bajado
justo debajo de los datos y con el nombre de cada firmante en la raya. Correcciones hechas por mí en la rama:

1. **GitHub en rojo por una causa real del PR** (no por el portátil): `backend · calidad (UTC)` y `(America/Bogota)`
   fallaban en `tests/unit/test_planes_avances_documentos.py::test_el_typescript_de_la_3_0_no_cambio_desde_que_se_genero_la_paridad[frontend/src/dominio/planes.ts]`
   («1 failed, 3850 passed», job 148072796005), porque el PR cambió `frontend/src/dominio/planes.ts` y la paridad del
   backend guarda su huella. Regeneré `backend/tests/unit/paridad_planes_avances.json` con
   `node backend/tests/unit/generar_paridad_planes_avances.mjs`: **solo cambia la huella** de planes.ts
   (2cee53fd… → 120ef368…, la misma que calculó GitHub); todos los valores calculados (txt, validarAvance,
   validarDevolucion…) son idénticos, es decir, el backend sigue calculando lo mismo (el PR no tocó esas funciones; el
   backend no implementa la regla de 40 palabras ni la calidad de datos). Prueba local: `136 passed in 1.06s`.
2. **Prueba que faltaba** (mutaciones M11-M13 sobrevivían): `frontend/src/app/PlanesEdicion.test.tsx` ahora comprueba en
   el formulario «Nuevo plan» el rótulo «Ordenador del gasto del organismo, secretaría o dependencia (firma PM_01)», que
   no aparece «punto de control», que el tipo de ejercicio ofrece la lista oficial (GAT 4.0) y no el nombre viejo, y que
   la entidad sugiere «DISTRITO DE SANTIAGO DE CALI».

## Comprobación de cada corrección del dictamen

| Corrección | Qué hace la rama (archivo:línea) | Comprobado |
|---|---|---|
| 1. Firmas del PM_01 | Conserva las filas 41-46 de la plantilla (`plantilla-cgsc.ts:38`), las baja (`:195`) y pone el nombre en B42/B45; si la plantilla no las trae, error (`:171`). Rótulos `:40-43`. `hojaPM01` ya no escribe firmas | Excel propio (demo, 4 filas de datos): firmas en filas 16-21, B17 = «Representante legal (ejemplo)», B18 = rótulo oficial del representante, B20 = «Ordenador del gasto (ejemplo)», B21 = rótulo oficial del ordenador; las 6 filas IGUALES a las 41-46 de la plantilla (atributos de fila, estilos de las 21 celdas, valores), salvo los dos nombres. Con 49 filas de datos: firmas en 61-66, igual. Sin nombres: idénticas a la plantilla. Ningún «Punto de Control» en la hoja del plan (la cadena existe solo en sharedStrings por la hoja PM_02 oculta de la Contraloría, como dice el dictamen §10) |
| 2. Rótulo del formulario | `Formularios.tsx:414` | Sí; prueba agregada (M11) |
| 3. Tipo de actuación | `planes.ts:766` (lista del formulario), `planes-exportar.ts:362` (traducción, aviso si no hay equivalente), `:162` | D7 = «Auditoría de Cumplimiento - AC» (la demo guarda «Auditoría de cumplimiento»); texto exacto de LISTA!C2:C7, con sus espacios finales («Otro », «Informe de Cierre Fiscal »). AFGRA y textos sin equivalente: se exportan tal cual con aviso (`avisosPM01`, `:395`) |
| 4. Entidad | `planes-exportar.ts:383`, `:150`; datalist `Formularios.tsx:403-404` | D5 = «DISTRITO DE SANTIAGO DE CALI». Ver observación O-1 |
| 5. Sin plantilla, sin descarga | `Exportar.tsx:27`, `:97` | Prueba de interfaz existente; M10 detectada |
| 6. Semestral sobre la plantilla, sin Control Interno (V-1) | `planes-exportar.ts:777-778` (`hojaPM01` con `semestral`) | Excel propio: mismas hojas y diseño; L (avance validado), R (30/06/2026) y S llenas; M a Q vacías; sin «Control Interno»; firmas oficiales |
| 6b. Uniones repetidas (V-2) | `plantilla-cgsc.ts:230` | 30 uniones, `count="30"`, 0 repetidas, 0 superpuestas (en PM_01, semestral, plan largo y sin nombres) |
| 7. Aviso de 40 palabras | `planes.ts:257`, `:265`, `:580` | Cuenta descripción + causa, que es lo que pide el comentario C11 («Describa brevemente el hallazgo incluyendo la causa o causas (No más de 40 palabras.»). Ver O-2 |
| 8. CGR: hoja de trabajo sin firma | `Exportar.tsx:158`, `:164`; `planes-exportar.ts:549`, `:615`, `:672` | Opción «Hoja de trabajo para SIRECI (F14/F14.1)», nota visible y nota en A1 (esa fila estaba vacía en las dos hojas); sin «FIRMA DEL REPRESENTANTE LEGAL». Paridad con la 2.x: solo cambian esas celdas |
| 9. docs/PLANES_DE_MEJORAMIENTO.md | líneas 5-11 y 85-89 | Corregido |
| 10. Origen de la plantilla | No está en el PR | Pendiente (depende de saber quién la entregó; por verificar) |
| §11.3 código de correspondencia CGR | No está en el PR | Pendiente, prioridad baja (necesita columna nueva = script) |

## Observaciones (no bloquean)

- **O-1:** el formulario sigue proponiendo «Distrito Especial de Santiago de Cali» para un plan nuevo
  (`Formularios.tsx:120`, `:170`) y el importador también (`planes-importar.ts:739`).
  El PM_01 lo exporta bien («DISTRITO DE SANTIAGO DE CALI»), así que no afecta el archivo; para los planes CGR ese nombre
  puede ser el correcto. Se deja así.
- **O-2:** la etiqueta «Causa:» que la app escribe en la misma celda cuenta como una palabra; como es el texto real de la
  celda (7), el conteo es coherente con lo que ve la Contraloría.
- **O-3:** la plantilla trae filas 47-51 con estilos (uniones B48:B49 y B50:B51) pero sin texto; la rama conserva solo
  41-46 (el bloque con contenido). No se pierde nada visible.
- **O-4:** las listas desplegables de la plantilla (D12:D40, E12:E40) siguen en esas filas: con planes cortos también
  cubren filas del bloque de firmas (columnas D-E, vacías) y con planes de más de 29 filas las filas 41+ no tienen
  lista. Igual que antes del PR.
- **O-5:** E8 (vigencia) sigue como texto; en la plantilla es número (detalle menor del dictamen §10, no pedido).

## Mutaciones (cada una en una copia de trabajo, revertida con `git checkout` después)

Pruebas usadas: `plantilla-cgsc.test.ts`, `plantilla-pm01.test.ts`, `paridad-planes-exportar.test.ts` (M1-M9);
`PlanesExportar.test.tsx` (M10); `PlanesEdicion.test.tsx` (M11-M13). Todas en UTC.

| # | Mutación | Resultado |
|---|---|---|
| M1 | Rótulo «…Ordenador del Gasto del Punto de Control» en el bloque de firmas | Detectada (4 fallan) |
| M2 | Quitar el `Set` de las uniones (vuelven las repetidas) | Detectada |
| M3 | Quitar la traducción del tipo de actuación | Detectada (2 fallan) |
| M4 | Entidad como antes (`p.entidad` en mayúsculas) | Detectada |
| M5 | Firma «Jefe de Control Interno (copia, art. 11)» en el semestral | Detectada |
| M6 | Semestral con M a Q llenas (`conAvance`) | Detectada |
| M7 | Tope de 41 palabras | Detectada |
| M8 | «FIRMA DEL REPRESENTANTE LEGAL» de nuevo en el F14 | Detectada |
| M9 | Firmas sin bajar (en las filas 41-46 fijas) | Detectada |
| M10 | Sin plantilla, descargar un libro sin diseño | Detectada |
| M11 | Rótulo del formulario con «punto de control» | **Sobrevivía** con las pruebas del PR (4 archivos, 32 pruebas en verde); detectada con la prueba agregada |
| M12 | El formulario ofrece la lista vieja para el PM_01 | Sobrevivía; detectada con la prueba agregada |
| M13 | Sin «DISTRITO DE SANTIAGO DE CALI» en las sugerencias de entidad | Sobrevivía; detectada con la prueba agregada |

## Pruebas (salida real)

- `frontend`: `npm run formato:revisar` «All matched files use Prettier code style!»; `npm run lint` sin errores;
  `npm run tipos` (tsc -b) sin errores.
- `frontend` vitest completo, UTC: **102 archivos, 464 pruebas, 0 fallas** (141 s).
- `frontend` vitest completo, America/Bogota: 101 archivos pasan y 1 falla: `src/app/Mando.test.tsx` «Unable to find
  an element with the text: Tablero de dependencias» (espera de 1 s con el portátil cargado). Repetida sola dos veces:
  `Tests 2 passed (2)` ambas.
- Los 5 archivos que el implementador reportó (`pruebas/fronteras.test.ts`, `Cruces`, `Cuentas`, `Mando`, `Planes`),
  solos: rama UTC 5/5 (17 pruebas), rama Bogotá 5/5, **main** b959dc5 UTC 5/5 y Bogotá 5/5. Ninguno toca planes ni la
  exportación; GitHub los pasa en las dos zonas. Conclusión: tiempos de espera por carga del equipo, no del PR.
- «94 archivos en Bogotá frente a 102»: en mi corrida y en GitHub Bogotá cuenta 102 archivos (GitHub: 102 y 464 en las
  dos zonas). La causa del 94 del implementador no se puede reconstruir sin su salida: **por verificar** (lo más
  probable, una corrida cortada o archivos que no llegaron a cargar por memoria).
- `PlanesEdicion.test.tsx` (con la prueba agregada): UTC 4/4 y Bogotá 4/4; prettier y eslint del archivo en verde.
- Backend, `tests/unit/test_planes_avances_documentos.py` tras regenerar la paridad: `136 passed in 1.06s`.
- Raíz, con `CE_PGLITE` apuntando a una carpeta con `@electric-sql/pglite` (como `pruebas.yml`): `npm run formato:revisar`
  «All matched files use Prettier code style!», `npm run lint` sin errores y `npm test` «Todas las pruebas pasaron en UTC y
  America/Bogota.» (salida 0; ninguna batería de PGlite omitida; p. ej. 173 verificaciones RLS, 716 del 39-40, 1476 del 49).
- GitHub antes de esta validación (cde09a7): frontend UTC y Bogotá en verde (102 archivos, 464 pruebas), `pruebas` en
  verde, `backend · calidad` UTC y Bogotá y `backend-puerta` en ROJO por la huella de planes.ts (corregido aquí). Tras el envío
  de esta validación (1e99f5a): TODO en verde: frontend UTC y Bogotá, `pruebas`, `backend · calidad` UTC y Bogotá,
  `backend-puerta` y `contenedor` (success); `publicar` omitido como siempre; GitHub marca el PR «clean».

## Lo que queda por verificar

- Abrir el PM_01 y el semestral en **Excel real** (que no pida «reparar», que las listas desplegables funcionen y que
  el logo y los comentarios aparezcan) y **imprimirlos** (que el bloque de firmas quede en la página, con los saltos de
  página; la hoja no tiene área de impresión definida, igual que la plantilla).
- Comparar con la plantilla que descargue alguien con usuario del SIA (`PM_CGSC_PLANES_MEJORAMIENTO.XLS`, dictamen §7).
- Correcciones 10 y §11.3 del dictamen (no están en este PR).
