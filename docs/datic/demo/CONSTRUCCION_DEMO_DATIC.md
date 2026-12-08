# Construcción de la demostración con voz para DATIC · Control de Entes 3.0

**Estado: SIN VALIDAR.** La construyó un agente el 8-dic-2026 en la rama `feat/demo-datic-construccion` (creada desde
`docs/demo-datic-guion-final`, PR #150). Falta: la pasada técnica en el navegador (§6), la medición real de la duración y
la validación de otro agente (regla 4 de NO ALUCINAR). Nada de lo que sigue se dio por probado en el navegador.

Insumos: guion `GUION_DEMO_DATIC_FINAL.md` (PR #150, sin validar) y plan `PLAN_CONSTRUCCION_DEMO.md` (pasos 1-6).

## 1. Qué hay en `docs/datic/demo/fuente/`

| Archivo | Qué es | Origen |
| --- | --- | --- |
| `motor.js` | Motor: lee `window.TG_GUION`, habla frase por frase y mueve la app | Rescatado del HTML aprobado 3.3 (`presentaciones/Demo_guiada_Control_de_Entes_3.0.html`, líneas 733-1316, commit f5d1b63 sin cambios) y ampliado (§3) |
| `capas.html` | Portada, pantalla final, crédito, subtítulos y capas de la 3.3 | Líneas 473-505 del mismo HTML; textos de portada y crédito ajustados para DATIC. Las 2 imágenes incrustadas son el escudo y una captura del modo demo (datos de ejemplo) |
| `extra.css` | Estilos de la 3.3 (subtítulo, halo, cortina, rótulo, final) | Línea 8 (tras `</title>`) a 164 del mismo HTML, sin cambios |
| `datic.css` | Estilos nuevos de las láminas (`#tg-lam`) con la paleta de la 3.0 (azul noche, azul institucional, dorado; letra Archivo) | Nuevo |
| `guion-3.3-aprobado.js` | Guion 3.3 aprobado, solo como referencia | Líneas 506-731 del mismo HTML |
| `guion-datic.js` | Guion de DATIC: 13 pasos, 56 frases | Traducción frase a frase de `GUION_DEMO_DATIC_FINAL.md` §3 (§2 de este documento) |
| `armar.mjs` | Construye la 3.0 demo en un solo archivo e inyecta todo | Nuevo |

El HTML construido **no** se sube al repositorio (unos 9,4 MB, derivado).

## 2. Fidelidad al guion

Comprobado con un script de node que lee la tabla del guion final y la compara con `guion-datic.js` (8-dic-2026):
**56 frases, 0 distintas, ninguna frase del guion sin usar**. Excepciones deliberadas:

- **7.8** (crédito) se dividió en dos frases (7.8a de 12 palabras y 7.8b de 18), como pide el guion, con el texto completo
  de `GUION_DEMO_DATIC.md:265`.
- **5.6 CAMBIADA por pedido del coordinador (8-dic-2026, noche)**: dato nuevo de la prueba REAL contra
  `control-entes-prueba` (Supabase, nube; backend con 2 procesos y hasta 20 conexiones; GitHub Actions):
  80 usuarios p95 ≤ 1,07 s, 0 errores en 6.581 peticiones (run 48163855876); 150 usuarios p95 ≤ 1,0 s, 0 errores en
  12.345 y 13.370 (runs 48169931808 y 48168539343); 240 usuarios p95 ≤ 0,26 s, 0 errores en 21.286 (run 48166960293); una
  corrida de 150 (run 48165457173) **no cumplió** (p50 ~10 s, 99 errores; causa por verificar).
  Voz nueva: «Contra la base real: doscientas cuarenta personas a la vez, cero errores, menos de un segundo.» (16 palabras;
  solo habla de la corrida de 240, porque la de 80 tuvo p95 de 1,07 s y no se puede decir «menos de un segundo» en general).
  La lámina muestra las 5 corridas y dice «4 de 5 corridas cumplen» y que la atípica está en estudio. **Por verificar**
  (validador): las cifras y los números de corrida; este agente no los leyó en GitHub. Hay que actualizar también la fila
  5.6 y la tabla §6 de `GUION_DEMO_DATIC_FINAL.md` (no se tocó aquí para no chocar con el PR #150).
- **5.7**: la voz es la del guion; las barras se rotularon «prueba de volumen en una base desechable» para no mezclarlas
  con la prueba en la nube (×10: p95 15,8 s con 240 usuarios, `docs/backend/PRUEBA_CARGA_B44.md:232`).
- Observación: la frase **0.1** del guion tiene 19 palabras (su regla es ≤ 18). Se dejó igual; el motor la habla entera
  (solo parte frases de más de 26 palabras, `motor.js`, función `trozos`).

Las cifras de las láminas son solo las del guion, con su fuente en el pie de cada lámina, salvo la 5.6 (dato del
coordinador, §2) y dos detalles visibles tomados de las mismas fuentes del guion: «87 operaciones» (guion §6) y «p95 15,8 s»
(`PRUEBA_CARGA_B44.md:232`).

## 3. Cambios al motor (todos en `motor.js`; la app no se tocó)

1. **Voz**: 1) «Microsoft Gonzalo Online (Natural)» (Edge con internet); 2) otra voz natural es-CO; 3) voces naturales
   masculinas de México y España; 4) cualquier es-CO; 5) cualquier es-*. La portada muestra la voz elegida y avisa si no es
   Gonzalo (`#tg-vozinfo`). Sincronización frase a frase como en la 3.3 (la siguiente frase espera a la voz y a la acción).
2. **Registro de tiempos**: cada frase registra su segundo de inicio en la consola (`[demo] m:ss · frase N · texto`) y en
   `sessionStorage.tg_tiempos`; al final, la duración total y una tabla (`console.table`). También `window.__tg.tiempos()`.
3. **Registro de faltas**: toda acción cuyo elemento no aparece queda en la consola (`[demo] NO ENCONTRADO …`) y en
   `sessionStorage.tg_faltas` (`window.__tg.faltas()`).
4. **Modo sin voz** (`window.TG_SILENCIO`, ya existía en la 3.3): ahora también por la dirección: `?silencio=auto`
   (tiempo aproximado de voz, 375 ms por palabra), `?silencio=1` (lo más rápido) o `?silencio=2500` (ms por frase).
   `?paso=N` empieza en el paso N (solo ensayo: los pasos anteriores no dejan sus datos en memoria).
5. **Confirmaciones nativas** (`window.confirm`): durante la demo se aceptan solas y quedan registradas como falta, para
   que un cuadro del navegador nunca detenga la demostración. Con el guion actual no debería salir ninguna (§5, punto 3).
6. **Funciones nuevas**: `lamina`, `ver`, `verTodo`, `cifra` (láminas y contadores), `soltar(sel, nombre)` (adjunta un PDF
   ficticio armado en memoria con `DataTransfer`), `fijar` (fechas), `valor`, `ingresoLento` (ingreso visible del Super
   administrador con la pantalla del código).
7. Al final no se abre la app real (el guion de DATIC no define `TG_FIN_URL`): queda la pantalla final.

## 4. Selectores verificados en el código de la 3.0 (rama al día con `origin/main` 2505b7b; el frontend no cambió)

SELECTORES_AQUI

## 5. Los «por verificar» del guion (§7.1) resueltos leyendo el código

| # | Punto | Resultado | Evidencia |
| --- | --- | --- | --- |
| 1 | Fecha límite 23-dic-2026 y que se acepte la radicación 2026-12-01 | **Resuelto por código**: se ejecutó la función real `sumarHabiles` con node: `2026-12-01 + 15 = 2026-12-23`; el 8-dic-2026 es festivo (`festivosColombia(2026)` lo incluye). `validarNuevo` no exige nada de la fecha salvo que exista y que la límite no sea anterior; el campo tiene `max = hoy` (el 11-dic, 2026-12-01 es válido). El rótulo de la demo muestra lo que calcula la app, no una cifra escrita a mano | `frontend/src/dominio/dias-habiles.ts:31-38`, `:75-83`; `dominio/requerimientos.ts:151-164`; `PantallaRequerimientos.tsx:331-335` |
| 2 | `soltar` con PDF en `input type=file` | **Resuelto en el motor**: `soltar` asigna un `File` PDF ficticio con `DataTransfer` (permitido en Chrome y Edge). La app lee el archivo por `ref` al guardar y exige cabecera `%PDF-`, nombre .pdf y ≤ 10 MB; el PDF ficticio cumple. **Por verificar en el navegador** | `PantallaCarga.tsx:33`, `:59-61`; `dominio/requerimientos.ts:196-201` |
| 3 | Dejar el hallazgo 1 listo para enviar | **Resuelto por código**: faltan método, causa raíz ≥ 10 caracteres y una acción (`faltaParaEnviar`). El guion elige «5 porqués», escribe una causa de 77 caracteres y usa la primera sugerencia («Capacitar a los supervisores…», meta «100 % …», plazo 4 meses, con fuente de verificación; calculada con node sobre `sugerencias`), que no dispara ninguna confirmación: verbo en infinitivo, meta con cifra, fuente llena y 4 meses < 6 meses de la Res. 24.043 | `dominio/formulacion.ts:128-137`; `Formularios.tsx:522-575` (guardar y sus confirmaciones), `:588-600` (sugerencias); `dominio/planes.ts:479-500`, `:432-438`; `dominio/planes-plantillas.ts:169` |
| 4 | Nota verde tras validar los dos hallazgos | **Resuelto por código**: los bloqueos son «sin acciones», «observaciones pendientes» y «hallazgos sin validar»; tras 3.4 y 3.7 no queda ninguno. Los avisos amarillos (SIA, fuente de la acción del hallazgo 2) no bloquean | `dominio/planes-oficio.ts:68-96`; `Oficio.tsx:177-188` |
| 5 | Despacho sin botones de cambio | **Resuelto por código**: «Aprobar y suscribir», «Editar plan» y «Eliminar» solo salen con `ctx.edita` = admin o Control Interno; el Despacho (rol `alcalde`) ve «Planes» y «Exportar formato». Además ve «Ver análisis de causa» y «Formato de Calidad» (descarga), que no cambian nada | `PantallaPlanes.tsx:97`, `:1553-1575`, `:1868`; `dominio/planes.ts:712` |
| 6 | «Simular manipulación» con ≥ 2 eventos | **Resuelto por código**: la auditoría de la demo nace con un evento de carga inicial y suma uno por cambio; antes del cap. 4 hay además el registro (INSERT, 2.4) y el cierre (UPDATE, 2.6) del requerimiento, así que hay ≥ 3. Altera el segundo evento (`auditoria[1]`) | `datos/demo/index.ts:135`, `:490`, `:1414`, `:1440`, `:702-707` |
| 10 | Texto «Aprobar y suscribir» | Sigue así en el código de esta rama | `PantallaPlanes.tsx:1564`; `Oficio.tsx:159` |

Quedan **por verificar**: 2 y todos los demás en el navegador (pasada técnica, §6); 8, 9 y 12 (cifras de agentes,
repetición de la carga y comprobaciones obligatorias) dependen de datos fuera del código; 11 (duración real) se mide con el
registro de tiempos.

## 6. Cómo se arma y cómo se reproduce

**Armar** (una sola construcción de Vite, unos 40 s):

```
node docs/datic/demo/fuente/armar.mjs                 # construye y escribe las dos salidas
node docs/datic/demo/fuente/armar.mjs --solo-inyectar # solo vuelve a inyectar guion, motor, capas y estilos
```

Necesita `frontend/node_modules`. En el worktree de este agente es un enlace (junction) a
`control-entes/frontend/node_modules`, con el mismo `package-lock.json` (comprobado con `diff`): no se instaló nada.
`armar.mjs` usa su propia configuración de Vite (variante demo, `inlineDynamicImports`, todo incrustado, sin PWA ni
service worker); no modifica `frontend/vite.config.ts`. Inserta los estilos después de `</title>` (el JS de SheetJS trae
el texto `</head>`), escapa `</script` dentro del código y falla si queda algún archivo sin incrustar.

Salidas (fuera del repositorio): `Proyecto-codigo-actual/presentaciones/Demo_DATIC_Control_de_Entes_3.0.html` y
`Escritorio/Control de Entes - Entrega DATIC/Demo/Demo_DATIC_Control_de_Entes_3.0.html`.

Resultado real del 8-dic-2026 (después del cambio de la 5.6): 9.807.324 bytes (9,35 MB), SHA-256
`7ee49f50c98cef4a10dd7601d7963f851f6c3a2c6fc499534996879e3a7aef9e`. Comprobaciones estáticas: 1 script de la app en línea,
0 referencias a `assets/`, sin service worker ni manifiesto, sin direcciones de los proyectos de Supabase, título
«Control de Entes 3.0 · Demostración para DATIC», orden título → estilos → app → capas → guion → motor; sintaxis de app,
guion y motor revisada con `node --check`; y una simulación del analizador HTML (estados de script del estándar) confirmó
que cada `<script>` termina donde debe pese a los 5 `<!--` que trae el código.

**Reproducir el día de la cita**:

1. Abrir el HTML con **Microsoft Edge**, con **internet** (la voz Gonzalo llega por la red).
2. Mirar en la portada la línea de la voz: debe decir «Voz: Microsoft Gonzalo Online (Natural) … ✓».
3. Pantalla completa (F11) y luego «▶ Ver la demostración». **No recargar** la página: los datos que deja cada perfil viven
   en memoria. Atajos: Espacio pausa; flechas, paso anterior o siguiente.
4. Ensayar una vez en 1366×768 y en 1920×1080 (`PLAN_CONSTRUCCION_DEMO.md`, R12).

## 7. Pasada técnica en el navegador (la hace el coordinador con Chrome o Edge)

1. Abrir el HTML con `?silencio=auto` al final de la dirección (por ejemplo
   `file:///C:/…/Demo_DATIC_Control_de_Entes_3.0.html?silencio=auto`) y pulsar «Ver la demostración». No recargar.
2. Mirar cada paso: que el halo caiga en el elemento correcto y que cada clic haga lo esperado (sobre todo 2.3 fecha
   23-dic-2026, 2.6 aviso «… cerrado · huella …», 3.4 hallazgo enviado, 3.6 nota roja, 3.8 nota verde, 3.9 sin botones,
   4.3 «Integridad comprometida», 4.5 pantalla del código).
3. Al final, en la consola: `JSON.parse(sessionStorage.tg_faltas)` debe ser `[]`. Cada falta dice la frase y el elemento.
   También `JSON.parse(sessionStorage.tg_tiempos)`.
4. Repetir **con voz** en Edge (sin `?silencio`) dos veces y anotar la duración total que imprime la consola
   («[demo] FIN · duración total m:ss») y los tiempos por capítulo contra la tabla §2 del guion. Meta 10:30, tope 12:00;
   si pasa, recortar en el orden del guion (2.6, 1.2, 5.3, 6.3).
5. Revisar que nunca se haga clic en WhatsApp ni «Probar chat» (el guion no pasa por Directorio ni Expediente).

## 8. Pendientes

- Pasada técnica en el navegador y duración real (§7): **no hechas** (este agente no abrió el navegador).
- Validación por otro agente: repetir el armado, la comparación del §2, revisar la tabla del §4 y las fuentes de las láminas.
- Dato de la 5.6 (prueba real en la nube): verificar los runs en GitHub y llevarlo al guion final y a su tabla de fuentes.
- Si se valida el quinto corte de agentes (155) o cambian las cifras de carga o el script 49 antes del 11-dic, actualizar
  las láminas 5.7 y 6.2 con su fuente.
- La portada de la lámina 7.6 es una representación del expediente (no la página real del PDF); lleva el nombre del archivo.
