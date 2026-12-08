# Validación de B-36 parte 3 · avances y documentos de `planes` (8-dic-2026)

Validador: agente aparte (no escribió el código). Rama validada `feat/backend-b36-p3`, commit `7cfeea9` (PR #133, ya
unida con main `986224a`). Rama de la validación: `validar/b36-p3`. No se tocó `frontend/`, `src/`, `supabase/` ni
Supabase; no se hizo merge de main (lo hace el coordinador).

## Veredicto: APROBADO con correcciones

El código del backend cumple lo pedido: la base y las políticas de Storage deciden, el backend usa siempre el token del
usuario, el admin no reporta avances, purgar es solo del admin y solo en la papelera, y el archivo se borra solo
después de borrar la fila. Las correcciones son de pruebas y de forma (ninguna del código de producción del backend):

1. Prueba nueva de integración `test_validacion_rutas_manipuladas_no_sacan_archivos_ajenos`
   (`backend/tests/integracion/test_planes_avances_api.py`, al final): antes solo había UN caso de ruta manipulada
   (`../x.pdf`); ahora se prueban `..`, `./`, barras dobles, barra inicial y final, `\`, byte nulo, `?`, `#`, `%2E%2E`,
   ruta de más de 1024, depósitos ajenos o en mayúsculas (`respaldos`, `plantillas`, `Soportes`, `SOPORTES`,
   `soportes/..`, vacío), la ruta en mayúsculas, el soporte pedido en el otro depósito, la barra codificada `%2F`,
   el documento de A pedido por B por id y por ruta en los dos depósitos, id mal escrito, y que la dependencia no
   purga ni el admin purga fuera de la papelera (archivo y fila siguen). También comprueba la cabecera `nosniff`, que
   ninguna prueba revisaba.
2. `backend/tests/permisos/matriz_esperada.py` estaba guardado con finales de línea CRLF (`git ls-files --eol`:
   `i/crlf`; en main es LF): el diff mostraba 730 líneas cambiadas cuando el cambio real son 78 líneas nuevas y 1
   cambiada. Se pasó a LF (mismo contenido; reduce el choque al unir con main, que también toca ese archivo).

## 1. Seguridad de archivos (con fuentes)

- Token del usuario y nada más: `ArchivosDePlanes` recibe `usuario_almacen(contexto)`
  (`modules/planes/api/rutas_avances_documentos.py:111-112`); el adaptador real manda `apikey` = clave publicable y
  `Authorization: Bearer <token del usuario>` y sin token o sin rol no llama a Storage
  (`core/almacen_supabase.py:240-246`). `grep service_role` en `backend/src`: solo aparece en comentarios y en el
  rechazo de claves de `core/config.py:198-216`.
- Rutas: `ruta_valida` (`core/almacen.py:50-58`) solo acepta segmentos `[A-Za-z0-9._-]{1,200}` sin `.` ni `..` y hasta
  1024 caracteres; se aplica en la ruta de descarga (`rutas_avances_documentos.py:304-305`) y otra vez en el
  adaptador real (`core/almacen_supabase.py:248-256`, que además codifica cada segmento). `deposito` es
  `Literal["soportes","archivo"]` (`dominio/avances_documentos.py:54`): otro depósito o en mayúsculas → 422. `%2F` se
  decodifica antes y la ruta resultante pasa por la política del depósito igual que la normal (comprobado: B 404, A 200).
- Contenido por id: la ruta sale de la fila de `archivo_documentos` que la RLS deja ver
  (`aplicacion/avances_documentos.py:172-182`, `infraestructura/avances_documentos_bd.py:64`); el cliente no manda la
  ruta. La dependencia solo ve las filas que ella subió (`29:123-125`) y solo lee el archivo si hay fila suya con esa
  ruta (`29:131-133`).
- PDF: cabecera `%PDF-`, tipo y 10 MB en `validar_avance` (`dominio/avances_documentos.py:181-187`); el cuerpo se corta
  al pasar el tope sin guardarse entero (`rutas_avances_documentos.py:119-129`); documento: extensión, 50 MB y bytes
  iniciales (`dominio/avances_documentos.py:223-252`).
- Purgar: ruta solo admin (`rutas_avances_documentos.py:271-272`); la base borra solo con admin y en papelera
  (`20:203-205`); el `delete … returning d.path` va primero y el archivo se borra solo si volvió una ruta
  (`infraestructura/avances_documentos_bd.py:170-180`, `aplicacion/avances_documentos.py:199-206`). Si falla el borrado
  del archivo queda un archivo sin fila (anotado en el registro técnico), nunca una fila sin archivo.
- Descargas: `Content-Disposition: attachment` y `X-Content-Type-Options: nosniff`; tipo fuera de la lista →
  `application/octet-stream` (`rutas_avances_documentos.py:136-143`).

## 2. Reglas

- Reportar: ruta solo secretario y enlace (`rutas_avances_documentos.py:163`) y la base igual (`47:173-177`; decisión de
  Erika del 5-dic). Revisar: admin y control interno (`:194`; `40:291-293`); nadie valida lo propio (`40:298-300`,
  prueba `test_nadie_valida_lo_que_el_mismo_reporto`). Reglas del 47 (PDF propio, sin uso, formato `47:206-212`):
  prueba `test_el_47_rechaza_pdf_ajeno_reusado_o_fuera_de_formato`.

## 3. Salidas reales (8-dic-2026, portátil, con el candado; PostgreSQL portátil 127.0.0.1:54329, `CE_EXIGIR_BD=1`)

- GitHub, commit `7cfeea9` (scratchpad/checks.js): `backend-puerta`, `contenedor`, `calidad (UTC)`,
  `calidad (America/Bogota)`, `frontend (UTC)`, `frontend (America/Bogota)`, `cambios`, `pruebas`: success
  (`publicar`: skipped).
- `ruff check`: «All checks passed!»; `ruff format --check`: «230 files already formatted»; `mypy`: «Success: no
  issues found in 229 source files»; `lint-imports`: «Contracts: 4 kept, 0 broken.»; `openapi --revisar`:
  «openapi.json está al día.»; `esquema_conocido --revisar`: «core/esquema_conocido.py está al día con
  supabase/huella_esquema.json.»
- Sin base: `pytest tests/unit tests/contrato tests/permisos` → `2104 passed, 4 skipped, 9 xfailed in 174.62s`.
- Generador de paridad (`CE_ESBUILD=…/frontend/node_modules/esbuild/lib/main.js node
  backend/tests/unit/generar_paridad_planes_avances.mjs`): «Escrito backend\tests\unit\paridad_planes_avances.json» y
  `git status` sin cambios (el JSON guardado es el que produce la 3.0 hoy).
- Primera corrida de la prueba nueva: `1 failed, 176 passed`: el error era MÍO (esperaba 422 para
  `/documentos/..%2F..%2Fx/contenido`; la dirección se decodifica antes de elegir la ruta y responde el 404 «Not Found»
  del enrutador, que tampoco llega a ningún archivo). Corregida la expectativa; resultado final en §3.1.

### 3.1 Mutaciones propias (cada una restaurada con `git checkout -- backend/src`)

Pruebas: `test_planes_avances_api.py`, `test_planes_avances_documentos.py`, `test_contratos_planes_avances.py`,
`test_openapi.py` (177).

| # | Mutación | Resultado |
|---|---|---|
| V1 | purgar: `select` en vez de `delete` (la fila sigue y se borra el archivo) | `2 failed` (`test_papelera_y_purgar…` y la nueva) |
| V2 | `ruta_valida` acepta `.` y `..` | `2 failed` (`test_inventario_recortado…` y la nueva) |
| V3 | descarga sin `nosniff` | `1 failed` (solo la nueva) |
| V4 | reportar sin revisar «avance pendiente» antes de subir | `2 failed` (integración y unidad) |
| V5 | `validar_avance` acepta otro Content-Type | `7 failed` |
| V6 | contenido por id sin comprobar la fila | `1 failed` (unidad) |

6 de 6 detectadas (V3 solo la detecta la prueba nueva). V1 a V3 se corrieron cuando la prueba nueva aún tenía la expectativa equivocada; se repitieron con
la expectativa corregida (§3.2).

### 3.2 Repetición con la prueba corregida

- Archivo completo sin mutar: `tests/integracion/test_planes_avances_api.py` → `27 passed in 131.33s`.
- V2 (`ruta_valida` acepta `..`), solo la prueba nueva y la que crea el avance de AV1: `1 failed, 1 passed`; falla en
  la línea del primer bucle (`assert 404 == 422`: con la mutación la ruta con `..` llega al depósito).
- V3 (sin `nosniff`): `1 failed, 1 passed`; `KeyError: 'x-content-type-options'` en la línea que revisa la cabecera.
- Nota: la prueba nueva necesita el avance de AV1 que crea `test_la_dependencia_reporta_con_pdf_propio…` (igual que
  `test_inventario_recortado_por_la_base`, que ya dependía del orden). Corrida sola con `-k` falla en
  `(avance_a,) = await e.avances_de(AV1)`; en el archivo completo pasa. Se deja así por coherencia con la existente.

## 4. Paridad con la 3.0 (las 7 diferencias declaradas)

Aceptables; ninguna rompe la 3.0 mientras siga con Supabase (no se conecta nada). Para el bloque E, el adaptador de
la 3.0 debe:

1. `descargarArchivo`: traducir 404 (y 422 de ruta) a `null`. `ArchivosRespaldo.tsx:35` y `:89` cuentan `null` como
   «falta» y siguen; una excepción cortaría la verificación y el ZIP.
2. `contenidoDocumento(d)`: usar `d.id` (la pantalla pasa el documento entero, `Memoria.tsx:52`).
3. `subido_email` desde `profiles` y `eliminado_at` con `now()` de la base: mejores que la 3.0 (no dependen del
   navegador); diferencia solo si el correo de Auth y el de `profiles` difieren.
4. Cuerpo vacío = sin PDF: la pantalla no manda archivo vacío como soporte; aceptable.
5. Inventario ordenado e informando errores: la 3.0 los traga (`frontend/src/datos/supabase/index.ts:796`); aceptable, el adaptador
   debe mostrar el error.
6. Fechas solo ISO 1990-2100: el campo de fecha de la pantalla manda ISO; por verificar en el bloque E que ningún
   flujo de la 3.0 mande otra forma.

## 5. Hallazgos declarados por el implementador

1. CONFIRMADO: ningún script crea política de borrado en «soportes» (solo `archivo_borrar`, `20:169-170`, y
   `plantillas_borrar`, `30:35`); un PDF subido queda si la base rechaza después.
2. CONFIRMADO: en «archivo» solo borra el admin (`20:169-170`).
3. CONFIRMADO con matiz: `purgarDocumento` borra el archivo aunque el `delete` haya afectado 0 filas
   (`frontend/src/datos/supabase/index.ts:769-773`). El botón solo aparece en la papelera y solo al admin
   (`frontend/src/features/planes/Memoria.tsx:398-411`), así que el caso es una vista desactualizada (otra persona
   restauró el documento): fila viva sin archivo. El backend no lo tiene.

## 6. Hallazgos nuevos del validador (de la base; no se corrigió `supabase/`)

- H-V1 (bajo): `archivo_doc_subir_dep` (`29:119-122`) deja a la dependencia insertar una fila con CUALQUIER `path`
  (solo exige plan visible) y `archivo_leer_dep` (`29:131-133`) le deja leer el archivo de esa ruta. Por la API de
  Supabase (no por el backend, que genera la ruta) una dependencia podría «adoptar» un archivo suelto ajeno (sin fila)
  si adivina su ruta (`<plan>/<año>/<marca base 36>-<nombre>`). Los archivos sueltos existen por el hallazgo 2.
- H-V2 (bajo): `requerimiento_id` del documento no se comprueba contra lo que la dependencia ve (ni en la base,
  `29:119-122`, ni en el backend ni en la 3.0).
- H-V3 (forma): `matriz_esperada.py` con CRLF (corregido aquí).

## 7. Renombre y prueba anti-choque

`RevisionAvanceEntrada` (`rutas_avances_documentos.py:80`) y `test_ningun_esquema_choca_de_nombre_con_otro_modulo`
(`tests/contrato/test_contratos_planes_avances.py:95-99`) revisan `openapi.json` guardado; como `openapi --revisar` exige
que coincida con la app, el choque se detecta igual. No se repitió aquí la prueba «con el nombre viejo falla».

## 8. Por verificar

- Storage real (dueño, borrado sin política, códigos de error, `%2F` en el proxy) en `control-entes-prueba`: B-43.
- Largo de la dirección con uvicorn y el proxy de DATIC: B-44.
- Que en producción no haya rutas de «soportes» o «archivo» fuera de `ruta_valida` (serían 422 en vez de descarga):
  las de la 2.x y la 3.0 se arman con `[A-Za-z0-9._-]` (`src/js/04-capa-de-datos.js:392-398`,
  `frontend/src/dominio/requerimientos.ts:208-215`), pero no se leyó producción.
