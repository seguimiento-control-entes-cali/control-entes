# Validación del PR #250 · fallas de la revisión por roles del 20-dic-2026

Rama `fix/fallas-revision-20dic`, validada sobre el commit 70f2f0b del implementador. El validador trabajó en una carpeta
aparte (`pruebas-ramas/validar-250`), sin Supabase ni Render reales: pruebas con Vitest y la demo construida, servida en
`http://127.0.0.1:5199/` y abierta en Edge sin ventana (protocolo de depuración de Chrome).

## Veredicto

**Aprobado con correcciones.** Las fallas 2, 3, 4, 5, 7, 9 (parcial), 13, 14, A y B quedan corregidas en la 3.0 como
dice `REVISION_POR_ROL_20DIC.md`. Se encontró y corrigió un error en ese documento, una prueba que no cubría la recarga
con la pestaña oculta y dos pruebas que fallarían el 31 de diciembre por la noche en la zona UTC. **El formato nuevo del
radicado (A) no se puede publicar antes del script 61** (ver la sección A).

## Errores encontrados y corregidos (commits del validador)

| # | Error | Corrección |
|---|---|---|
| V-1 | `REVISION_POR_ROL_20DIC.md` traía el documento entero pegado dentro de la fila A (el texto `` $` `` de la expresión regular se interpretó como «todo lo anterior» al reemplazar): 61 líneas repetidas | Fila A restaurada; el documento queda con 63 líneas |
| V-2 | La regla «recargar sola con la pestaña oculta» (`version-nueva.tsx`) no tenía prueba: la mutación que quita la comprobación de lo escrito sobrevivía (M7) | La recarga se puede inyectar en `useVersionNueva` / `AvisoVersionNueva` (solo para pruebas; por defecto `location.reload`, función fija) y 3 pruebas nuevas: oculta y limpia recarga una vez; oculta con borrador NO; oculta con ventana abierta NO |
| V-3 | `Requerimientos.test.tsx` y `Reportes.test.tsx` usaban `new Date().getFullYear()` mientras la app ahora usa el año de Colombia: en la zona UTC fallarían el 31-dic entre las 7 p. m. y la medianoche | Usan `anioActual()` |
| V-4 | Los formatos del radicado no se probaban con 7 dígitos, sufijos ni espacios internos: aceptar `E-AAAA-` con 6 **o más** dígitos (M11b) pasaba las pruebas en la 3.0 y en el backend | 8 casos más en `radicado-formatos.test.ts` y 9 en la paridad del backend (`generar_paridad_requerimientos.mjs`, JSON regenerado) |

Pruebas nuevas del validador: `frontend/src/app/Validacion250.test.tsx` (6) y las de V-2 a V-4.

## Respuesta a los puntos clave

### Fallas 3 y 4: 1, 2 y 15 de enero de 2027 y 2028, también a medianoche de Colombia

Probado con la fecha simulada (Vitest, zonas UTC y America/Bogota):

- **31-dic-2026, 11:30 p. m. en Colombia** (ya 1-ene en UTC): la vigencia sigue siendo 2026, sin aviso de otros años.
- **1-ene-2027, 12:30 a. m. en Colombia**: vigencia 2027; Alertas y Cargar respuesta ORFEO muestran los abiertos de 2026;
  Requerimientos ofrece «Ver vigencia 2026».
- **2 y 15 de enero de 2027**: un abierto de 2026 aparece en Alertas, en Carga y en la tabla tras «Ver vigencia 2026».
- **15-mar-2028**: un abierto de 2023 aparece y su vigencia entra al selector.
- El implementador ya probaba 4-ene-2027 y 15-mar-2028 (`RevisionRoles20dic.test.tsx`, `vigencias.test.ts`).

**¿Basta con «5 años anteriores»?** Casi siempre, pero **sí se pierde algo**: un requerimiento abierto de hace más de
5 vigencias (en 2028, uno de 2022) no aparece en ninguna pantalla (ni Alertas, ni Carga, ni el aviso, ni el selector).
La prueba `Validacion250.test.tsx` lo deja escrito como límite conocido. Antes del PR el límite era peor (solo el año
elegido entre 3). Arreglo de raíz, para otro PR: pedir a la base los abiertos de cualquier vigencia con una sola consulta
(`estado = 'abierto'` sin filtro de año), lo que cambia la capa de datos, el backend (`GET /requerimientos`) y la paridad
B-51.

Otro detalle menor: la lista de años se calcula al abrir la app; si alguien la deja abierta del 31-dic al 1-ene, el año
nuevo no se consulta hasta recargar (el selector sí lo muestra).

### Transferencia (cuota de Supabase)

Antes, Tablero, Requerimientos, Reportes, Alertas y Carga pedían **una** vigencia. Ahora el selector de la barra (en
Tablero, Requerimientos y Reportes), el aviso, Alertas y Carga piden **6** (año en curso y 5 anteriores; la prueba de 2028
lo confirma: 2028 a 2023). Las vigencias vacías cuestan solo la petición (≈ 1 KB). Con el volumen de hoy (204
requerimientos en total; fila de `v_requerimientos` ≈ 0,8 KB en JSON, medida con una fila de ejemplo de 22 columnas), la
carga completa de todas las vigencias es ≈ 160 KB sin comprimir por pantalla abierta (o cuando la ventana vuelve a tener
el foco, porque las consultas se renuevan al volver). Antes era la parte de esos 204 que caía en el año elegido. El peor
caso es, por eso, ≈ 160 KB por visita en lugar de una fracción; con 4 usuarios activos y un ciclo de producción de
0,07 GB (CLAUDE.md, 20-dic), el aumento es pequeño frente a los 5 GB del plan. **Por verificar**: cómo se reparten los
204 por vigencia (consulta de solo lectura que el validador no hizo por regla) y si Supabase cuenta la transferencia
comprimida. El histórico (3.651 filas) no cambia: este PR no toca su consulta. Sugerencia para otro PR: `staleTime` de
unos minutos en esas 6 consultas.

### Falla 5: nunca perder lo escrito (Edge sin ventana, demo)

Versión nueva simulada cambiando `dist/sw.js` y pidiendo `update()` (el service worker nuevo toma el control):

| Caso | Resultado |
|---|---|
| A. Recién abierta, nada escrito, sin ventana | Recarga (así se resuelve la doble recarga) |
| B. Borrador en «Nuevo requerimiento», pestaña a la vista | No recarga; el texto sigue; aparece «Actualizar ahora» |
| C. La misma pestaña pasa a oculta con el borrador | No recarga; el texto sigue |
| D. Sin ventana, búsqueda escrita en Carga, pestaña oculta | No recarga |

La regla «oculta» **no puede borrar nada escrito**: exige `recargaSegura()` (nada escrito desde que se abrió la página y
ninguna ventana abierta). Ahora también lo prueba Vitest (V-2). Efecto secundario, sin riesgo: escribir cualquier cosa
(también el correo al ingresar) apaga la recarga automática hasta la próxima recarga; queda el aviso.

### Falla 7: «¿Salir sin guardar?» (Edge sin ventana)

12 comprobaciones en el navegador: con la ventana vacía, Escape, la × y tocar afuera cierran **sin** preguntar; con algo
escrito, las tres preguntan; Escape sobre la pregunta = «Seguir editando» (texto intacto); «Salir sin guardar» cierra; al
reabrir no queda la pregunta pendiente; la ventana de solo lectura (detalle de un requerimiento, sin campos) cierra con
Escape sin preguntar. Observación baja, sin corregir: las ventanas de opciones con un selector (p. ej. Exportar plan:
formato y corte) también preguntan si se cambió una opción; los botones propios (Cancelar) cierran sin preguntar, como
dice el informe.

### Falla 2: nunca cerrar un caso distinto del que se ve

`casoACerrar` solo devuelve uno de los casos visibles; sin resultados, ninguno y el botón queda apagado. Probado además:
llegar con «Cerrar» desde Requerimientos (el último de la lista, no el primero) elige ESE caso; buscar algo inexistente
lo quita; enviar el formulario a la fuerza responde «Elija el requerimiento que va a cerrar»; al borrar la búsqueda
vuelve el mismo. El caso que se cierra es el que se tomó al pulsar Guardar (no cambia aunque la lista se renueve
mientras se lee el PDF). Si el caso elegido deja de verse por la búsqueda, se pasa al primero visible, que se muestra en
la lista y en «Se cerrará el requerimiento …».

### A: formatos del radicado

Aceptados: `2026EE004812`, `E-2026-123456` y 16 dígitos seguidos, en la 3.0 y en el backend (`FORMATOS_RADICADO` en
cada capa). Se limpian los espacios de los extremos y se pasa a mayúsculas antes de validar y de guardar (3.0:
`PantallaRequerimientos.tsx:254`; backend: `casos.py:58`), así que «e-2026-123456 » y «E-2026-123456» son el mismo y el
índice único de la base los detecta como repetidos. Se rechazan: 5 o 7 dígitos, sufijos, letras de más, espacios
internos, guion largo, dígitos de ancho completo. Nota: el índice único es de toda la base (no por vigencia), así que el
mismo número de 16 dígitos en otra vigencia lo rechaza la base con «Ese radicado ya existe en el sistema» (comportamiento
previo, igual para los tres formatos).

**Si este PR se publica antes de ejecutar el script 61**: la pantalla acepta `E-2026-123456` o los 16 dígitos, y la base
lo rechaza con la restricción `requerimientos_radicado_fmt` (`supabase/12_operativo_desde_historico.sql:24-25`). La
persona vería:

- con la 3.0 directa a Supabase (hoy): el texto crudo de PostgreSQL en inglés, `new row for relation "requerimientos"
  violates check constraint "requerimientos_radicado_fmt"` (`errorRequerimiento` en `datos/supabase/index.ts` no lo
  traduce);
- con el backend: «Los datos no cumplen las reglas de la base de datos.» (`core/errores_bd.py:32`).

No se pierde ni se guarda nada, pero el mensaje confunde. Orden obligatorio: **script 61 en Supabase antes de publicar**.

### B: «% cerrados»

Tablero («% cerrados») y Reportes («Consolidado de requerimientos», «% cerrados» en el resumen y la columna) cambiados;
«Cumplimiento por secretaría» igual; valor idéntico al de la 2.x (paridad). Pendiente del implementador: el Manual de
módulos.

### Paridad aceptada (B-51, tolerancias, huellas)

Revisadas las 6 diferencias nuevas, todas explicadas y acotadas: subtítulo del Histórico (`paridad-2x`, comprueba además
el texto viejo de la 2.x), narrativa del informe con las vigencias de los datos (iguales a 2024-2026 con los datos de
prueba, por eso la paridad sigue exacta), «% cerrados» (comprueba que la 2.x decía «Cumplimiento»), mensaje del radicado
(texto exacto, no una expresión amplia) y regla T-05 de B-51 (texto exacto en la lista `solo(...)`). Huella de
`historico.ts` en `paridad_historico.json`: solo cambió el comentario de cabecera (comprobado en el diff). Ninguna tapa
otra diferencia.

### Fallas 9, 13 y 14

9: ente y dependencia empiezan en «Seleccione…» y sin elegir no se guarda; el robot E2E elige el ente (el enlace trae su
dependencia). 13: CSS solo para pantallas de 560 px o menos; nota: la regla de filtros (`.toolbar select`) aplica a
todas las barras de filtros de la app en el celular, no solo Requerimientos. 14: Enter abre la fila (probado también en
Edge).

## Mutaciones (20, del validador)

| Id | Cambio | Resultado |
|---|---|---|
| M1 | `casoACerrar` devuelve un caso aunque no haya visibles | Detectada |
| M2 | Carga busca en todos los abiertos si la búsqueda no deja ninguno | Detectada |
| M3 | Botón Guardar activo sin caso | Detectada |
| M4 | 0 años atrás en `vigenciasAbiertos` | Detectada |
| M5 | Año en UTC en lugar de Colombia | Detectada |
| M6 | `recargaSegura` ignora lo escrito | Detectada |
| M7 | Recarga oculta sin mirar lo escrito | **Sobrevivía** → detectada tras V-2 |
| M19 | Recarga oculta sin ninguna condición | Detectada (tras V-2) |
| M8 | Modal cierra sin preguntar | Detectada |
| M9 | Tocar afuera cierra sin preguntar | Detectada |
| M10 | Escape sobre la pregunta cierra la ventana | Detectada |
| M11 | `E-AAAA-` con 5 o 6 dígitos | Detectada |
| M11b | `E-AAAA-` con 6 o más dígitos | **Sobrevivía** → detectada tras V-4 (3.0 y backend) |
| M12 | 15 a 17 dígitos | Detectada |
| M13 | Sin pasar a mayúsculas | Detectada |
| M14 | Vigencia por defecto = año en curso (no la de los datos) | Detectada |
| M15 | Columnas por año de Cumplimiento fijas en 2026 | Detectada |
| M16 | Aviso de otras vigencias muestra la elegida | Detectada |
| M17 | Selector sin las vigencias con abiertos | Detectada (prueba nueva de 2028) |
| M18 | Enter no abre la fila | Detectada |

## Comprobaciones locales (salida real resumida)

- `npx vitest run` de los 10 archivos tocados: 10 archivos, 54 pruebas, 0 fallas; `Validacion250` y los de Requerimientos
  y Reportes también con `TZ=America/Bogota` y `TZ=UTC`.
- `npm run formato:revisar`, `npm run tipos` y `npm run lint` (frontend): sin errores.
- Paridad del backend con el JSON regenerado (Python 3.12 del equipo, sin pytest): 30 casos, 0 diferentes; con M11b,
  1 diferente.
- La batería completa corre en GitHub sobre el último commit del validador.

## Por verificar

- Reparto por vigencia de los 204 requerimientos de producción y si la cuota de Supabase cuenta bytes comprimidos.
- Script 61 ejecutado antes de publicar la 3.0 con A.
- Abiertos de más de 5 vigencias (arreglo de raíz en otro PR).
- En un celular real: filtros, botón Cerrar e ícono, fecha límite (falla 13).
