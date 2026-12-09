# Construcción de la demostración con voz para DATIC · Control de Entes 3.0

**Estado: SIN VALIDAR.** La construyó un agente el 8-dic-2026 en la rama `feat/demo-datic-construccion` (creada desde
`docs/demo-datic-guion-final`, PR #150). Falta: la pasada técnica en el navegador (§6), la medición real de la duración y
la validación de otro agente (regla 4 de NO ALUCINAR). Nada de lo que sigue se dio por probado en el navegador.

Insumos: guion `GUION_DEMO_DATIC_FINAL.md` (PR #150, sin validar) y plan `PLAN_CONSTRUCCION_DEMO.md` (pasos 1-6).

## 1. Qué hay en `docs/datic/demo/fuente/`

| Archivo                 | Qué es                                                                                                                    | Origen                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `motor.js`              | Motor: lee `window.TG_GUION`, habla frase por frase y mueve la app                                                        | Rescatado del HTML aprobado 3.3 (`presentaciones/Demo_guiada_Control_de_Entes_3.0.html`, líneas 733-1316, commit f5d1b63 sin cambios) y ampliado (§3)                    |
| `capas.html`            | Portada, pantalla final, crédito, subtítulos y capas de la 3.3                                                            | Líneas 473-505 del mismo HTML; textos de portada y crédito ajustados para DATIC. Las 2 imágenes incrustadas son el escudo y una captura del modo demo (datos de ejemplo) |
| `extra.css`             | Estilos de la 3.3 (subtítulo, halo, cortina, rótulo, final)                                                               | Línea 8 (tras `</title>`) a 164 del mismo HTML, sin cambios                                                                                                              |
| `datic.css`             | Estilos nuevos de las láminas (`#tg-lam`) con la paleta de la 3.0 (azul noche, azul institucional, dorado; letra Archivo) | Nuevo                                                                                                                                                                    |
| `guion-3.3-aprobado.js` | Guion 3.3 aprobado, solo como referencia                                                                                  | Líneas 506-731 del mismo HTML                                                                                                                                            |
| `guion-datic.js`        | Guion de DATIC: 12 pasos, 70 frases, 1010 palabras de voz (8-dic-2026, noche)                                             | Traducción frase a frase de `GUION_DEMO_DATIC_FINAL.md` §3 (§2 de este documento)                                                                                        |
| `armar.mjs`             | Construye la 3.0 demo en un solo archivo e inyecta todo                                                                   | Nuevo                                                                                                                                                                    |

El HTML construido **no** se sube al repositorio (unos 9,4 MB, derivado).

## 2. Fidelidad al guion

Primera versión (8-dic-2026, tarde): comprobado con un script de node que lee la tabla del guion final y la compara con
`guion-datic.js`: **56 frases, 0 distintas, ninguna sin usar**. Después llegaron tres cambios del coordinador, ya
llevados también a `GUION_DEMO_DATIC_FINAL.md` en esta rama:

- **Capítulos 0 y 1 reemplazados por la versión de Erika** (apertura cinemática: 0.1-0.4 y 1.1-1.16, textos exactos del
  coordinador). Ajustes por realidad de la app: en 1.8 el botón se llama «Cargar Excel de control» y está en Configuración
  (`PantallaConfiguracion.tsx:305`), así que la demo va a `/config` para marcarlo; la lámina de 0.2 dice «Ejemplo: plazo de 15
  días hábiles»; en 1.3 no se pone cifra a «cientos de plazos» (no está en el código: es lo que dice Erika). La frase 0.3
  tiene 20 palabras (regla ≤ 18): se dejó igual por ser texto de Erika; el motor la habla entera.
- **Capítulo 0b «Por qué importa»** (después de la 0.2; **quita la 0.3**): 6 frases del agente abogado, con sus normas en
  `FUENTES_NORMATIVAS_DEMO.md`. Una lámina oscura: oficio en papel; un rótulo con la norma cambia con cada frase; en la
  0b.4 el oficio pasa a «Plazo vencido»; en la 0b.6 aparece el tablero. La 3.1 cambió a la frase con la Ley 87 de 1993.
- **Capítulo 5 en tres diagramas** (frontend, backend, estructura) que se arman pieza por pieza, con cables que se
  encienden (`A.encender`, nuevo en el motor) y **la tecnología de cada pieza con su versión** (`TEC`; tabla §8 del guion).
- **Capítulo 6 como galería** de 7 tarjetas de agentes (cada cifra con su fuente en la tarjeta). Descartada la del
  abogado: su hallazgo no está en el repositorio fuera de esta rama.
- **«Cómo se entrega»** (nuevo, antes de DATIC): lo que existe hoy y lo que es plan, marcados distinto.
- **Cierre**: «Una idea, una funcionaria y un equipo de inteligencia artificial bajo su dirección.» y el crédito EXACTO
  de Erika (con «Oficina de la Secretaría Privada», corrección del 8-dic noche) en pantalla limpia con su nombre en
  grande; nada después. El mismo texto en la portada (`capas.html:9`) y en la pantalla final (`capas.html:32`).
- **Recortes para el tope de 12:00**: 0.3, 2.7 (ahorra dos cambios de perfil), 4.6 (pasa al rótulo de la 4.5), 4.8 (a la
  lámina de la 4.7), 4.9, 5.1/5.2/5.4/5.8 viejas (dentro de los diagramas), 5.3, 5.5 y 6.3 de antes, 6.1/6.2 viejas, 6.5,
  7.2 (fundida con la 7.1) y 7.6 (dentro de la lámina de la entrega). Estimado: **~12:00, en el tope**; se fija midiendo.
- **5.7a (antes 5.6) CAMBIADA por pedido del coordinador (8-dic-2026, noche)**: dato nuevo de la prueba REAL contra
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

1. **Voz** (CAMBIO de Erika, 8-dic-2026, noche: la voz «Microsoft Raúl» de Chrome le pareció horrible; quiere la más humana, puede ser de mujer): 1) Salome natural (es-CO); 2) Gonzalo natural (es-CO); 3) cualquier otra voz «Online (Natural)» en español (Colombia, luego Dalia y México, Elvira y España); 4) cualquier es-CO; 5) cualquier es-\*. Nombres neuronales verificados en la documentación oficial de Azure Speech (`es-CO-SalomeNeural`, `es-CO-GonzaloNeural`, `es-MX-DaliaNeural`, `es-ES-ElviraNeural`); el nombre visible en Edge se empareja por subcadenas (no confirmado en documentación oficial). La portada tiene un selector «Voz» (por defecto la primera del orden), el botón «Probar voz» y, si no hay voz natural, el aviso grande «Para la voz natural, abra este archivo en Microsoft Edge con internet». Velocidad y tono 1,0 (antes 1,25), pausa de 350 ms entre frases, 6 s de espera a que arranque una voz Online (se reintenta una vez) y tiempo de seguridad (700 ms por palabra + 6 s) si no llega el evento de fin. Sincronización frase a frase como en la 3.3. **Ojo**: a velocidad 1,0 la demo dura más que lo estimado (~12:00 con la voz anterior); hay que medirla.
2. **Registro de tiempos**: cada frase registra su segundo de inicio en la consola (`[demo] m:ss · frase N · texto`) y en
   `sessionStorage.tg_tiempos`; al final, la duración total y una tabla (`console.table`). También `window.__tg.tiempos()`.
3. **Registro de faltas**: toda acción cuyo elemento no aparece queda en la consola (`[demo] NO ENCONTRADO …`) y en
   `sessionStorage.tg_faltas` (`window.__tg.faltas()`).
4. **Modo sin voz** (`window.TG_SILENCIO`, ya existía en la 3.3): ahora también por la dirección: `?silencio=auto`
   (tiempo aproximado de voz, 375 ms por palabra), `?silencio=1` (lo más rápido) o `?silencio=2500` (ms por frase).
   `?paso=N` empieza en el paso N (solo ensayo: los pasos anteriores no dejan sus datos en memoria).
5. **Confirmaciones nativas** (`window.confirm`): durante la demo se aceptan solas y quedan registradas como falta, para
   que un cuadro del navegador nunca detenga la demostración. Con el guion actual no debería salir ninguna (§5, punto 3).
6. **Funciones nuevas**: `encender(sel)` (cables de los diagramas), `lamina`, `ver`, `verTodo`, `cifra` (láminas y contadores), `soltar(sel, nombre)` (adjunta un PDF
   ficticio armado en memoria con `DataTransfer`), `fijar` (fechas), `valor`, `ingresoLento` (ingreso visible del Super
   administrador con la pantalla del código).
7. Al final no se abre la app real (el guion de DATIC no define `TG_FIN_URL`): queda la pantalla final.

## 4. Selectores verificados en el código de la 3.0 (rama al día con `origin/main` 2505b7b; el frontend no cambió)

Rutas relativas a `frontend/src/`. Las líneas se obtuvieron con `grep -n` en esta rama (8-dic-2026). «Por verificar» = el
elemento existe en el código, pero su comportamiento en la variante demo se confirma en la pasada técnica (§7).

| Frases              | Acción del motor                           | Elemento                                                                                                                                                  | Archivo:línea                                                                                                                   |
| ------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| todas               | `entrar` (cambio de perfil)                | botón `aria-label="Salir"`; correo `input[type=email]`; contraseña `input[type=password]`; código `input[autocomplete="one-time-code"]`; botón «Ingresar» | `features/navegacion/Marco.tsx:193`; `features/sesion/PantallaIngreso.tsx:136`, `:155`, `:163`; `shared/ui/componentes.tsx:88`  |
| 1.6                 | `telon` + `revelar`                        | escudo del menú `aside img`                                                                                                                               | `features/navegacion/Marco.tsx:137`                                                                                             |
| 1.6 (M1)            | `clic(/^Reproducir$/)`, `detener`          | botón «Reproducir/Pausar» `#tmPlay`; barra `#tmRange`                                                                                                     | `features/mando/PantallaMando.tsx:323-324`, `:328`                                                                              |
| 1.8                 | `navegar` + `marca`                        | menú «Configuración»; botón «Cargar Excel de control»                                                                                                     | `dominio/menu.ts:80`; `features/configuracion/PantallaConfiguracion.tsx:305`                                                    |
| 1.11                | `marca`                                    | aviso «Versión de demostración con datos de ejemplo.»                                                                                                     | `features/navegacion/Marco.tsx:229`                                                                                             |
| 1.12, 1.14          | `marca(null, aside nav)`                   | menú lateral                                                                                                                                              | `features/navegacion/Marco.tsx:153`                                                                                             |
| 1.15                | `marca` h2                                 | nombre de la dependencia                                                                                                                                  | `features/dependencia/PantallaExpediente.tsx:228`                                                                               |
| 2.1                 | `clic(/^Nuevo$/)`, `escribir`, `elegir`    | «Nuevo»; `#nrRad`, `#nrEnte` (opción «Contraloría General de Santiago de Cali», `datos/demo/catalogos-semilla.ts:7`), `#nrAsu`                            | `features/requerimientos/PantallaRequerimientos.tsx:439`, `:286`, `:299`, `:321`                                                |
| 2.2                 | `fijar`, `escribir`                        | `#nrFr` (tipo fecha, `max` = hoy), `#nrTe`                                                                                                                | `PantallaRequerimientos.tsx:331`, `:344`                                                                                        |
| 2.3 (M3)            | `marca` + `valor('#nrFl')`                 | «Fecha límite de respuesta»                                                                                                                               | `PantallaRequerimientos.tsx:358`                                                                                                |
| 2.4                 | `clic(/^Guardar$/)`, `navegar`, `marca`    | «Guardar»; menú «Tablero y métricas»; «Semáforo por ente de control», «Próximos vencimientos»                                                             | `PantallaRequerimientos.tsx:278`; `dominio/menu.ts:39`; `features/requerimientos/PantallaTablero.tsx:48`, `:75`                 |
| 2.5                 | `navegar`, `elegir`, `escribir`, `marca`   | menú «Cargar respuesta ORFEO»; `#cSel`; `#cOrfeo`; «Soporte PDF»                                                                                          | `dominio/menu.ts:41`; `features/requerimientos/PantallaCarga.tsx:119`, `:131`, `:148`                                           |
| 2.6 (M4)            | `marca`, `soltar`, `clic`, `marca(.toast)` | pista «se calcula su huella SHA-256»; `#cFile`; «Guardar y marcar en verde»; aviso «… cerrado · huella …»                                                 | `PantallaCarga.tsx:150`, `:149`, `:165`, `:73`; `shared/ui/superpuestos.tsx:98`                                                 |
| ~~2.7~~ (recortada) | `marca`                                    | «Registrar escalamiento de N»                                                                                                                             | `features/requerimientos/PantallaAlertas.tsx:104`                                                                               |
| 3.2                 | `marca`, `clic`                            | «Lo que le toca hacer»; botón con `aria-label` «Formular hallazgo 1 de …»                                                                                 | `features/planes/PantallaPlanes.tsx:1038`, `:1062`                                                                              |
| 3.3                 | `clic`, `elegir`, `escribir`, `clic`       | «Análisis de causa»; `#ac-h-pm-demo-3-1-metodo` («5 porqués», `dominio/detalle-causas.ts:14`); `#ac-h-pm-demo-3-1-raiz`; «Guardar»                        | `features/planes/Formulacion.tsx:138`, `:318`, `:382`, `:393`, `:341-342`                                                       |
| 3.4                 | `clic` ×4                                  | «Acción»; «Usar» (primera sugerencia); «Guardar»; «Enviar a Control Interno»                                                                              | `Formulacion.tsx:152`; `features/planes/Formularios.tsx:1134`, `:74`; `Formulacion.tsx:170`                                     |
| 3.5, 3.9            | `abrirPlan`                                | tarjeta `role=button` con `aria-label` «Abrir Actuación especial…»                                                                                        | `PantallaPlanes.tsx:630`                                                                                                        |
| 3.5, 3.6            | `marca(/^Validar$/)`, `marca(/^Devolver$/)` | botones de revisión del hallazgo (`Formulacion.tsx:172-196`); ya no se abre «Registrar la suscripción» (corrección de Erika, 8-dic noche) |
| 3.6 (M5)            | `rotulo`                                   | «La misma regla en la pantalla y en la base de datos» (`planes-oficio.ts:82-87`; `40_…sql:421`) |
| 3.7                 | `cerrarVentana`, `clic`                    | «Cancelar»/«Cerrar»; «Ver análisis de causa»; «Validar»                                                                                                   | `Oficio.tsx:164`; `Formulacion.tsx:338`, `:138`, `:186`                                                                         |
| 3.8                 | `marca(.pm-head)`                          | cabecera del plan; rótulo «Vuelve a la dependencia para la firma» |
| 3.9 (M6)            | `marca(.pm-top)`                           | barra del plan sin botones de cambio para el Despacho                                                                                                     | `PantallaPlanes.tsx:1554`, `:97`                                                                                                |
| 4.1, 4.3 (M7)       | `clic`, `marca`                            | «Verificar integridad»; «Cadena íntegra.»; «Integridad comprometida.»                                                                                     | `features/auditoria/PantallaAuditoria.tsx:93`, `:74`, `:80`                                                                     |
| 4.2                 | `clic`                                     | «Simular manipulación» (solo en la demo)                                                                                                                  | `PantallaAuditoria.tsx:89`; `datos/demo/index.ts:702-707`                                                                       |
| 4.5                 | `ingresoLento`                             | etiqueta «Código de 6 dígitos de la app autenticadora»                                                                                                    | `features/sesion/PantallaIngreso.tsx:152`                                                                                       |
| 4.10                | `navegar`, `marca`                         | menú «Configuración»; «Copias de seguridad»                                                                                                               | `dominio/menu.ts:80`; `features/configuracion/PantallaConfiguracion.tsx:409`                                                    |

Las demás frases (0.1, 0.2, 0b.1-0b.6, 0.4-1.5, 1.7, 1.9, 1.10, 1.13, 1.16, 3.1, 4.4, 4.7, capítulos 5 y 6, la entrega y el
capítulo 7) son láminas del motor: no dependen de la app.

## 5. Los «por verificar» del guion (§7.1) resueltos leyendo el código

| #   | Punto                                                             | Resultado                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Evidencia                                                                                                                                                                                         |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Fecha límite 23-dic-2026 y que se acepte la radicación 2026-12-01 | **Resuelto por código**: se ejecutó la función real `sumarHabiles` con node: `2026-12-01 + 15 = 2026-12-23`; el 8-dic-2026 es festivo (`festivosColombia(2026)` lo incluye). `validarNuevo` no exige nada de la fecha salvo que exista y que la límite no sea anterior; el campo tiene `max = hoy` (el 11-dic, 2026-12-01 es válido). El rótulo de la demo muestra lo que calcula la app, no una cifra escrita a mano                                              | `frontend/src/dominio/dias-habiles.ts:31-38`, `:75-83`; `dominio/requerimientos.ts:151-164`; `PantallaRequerimientos.tsx:331-335`                                                                 |
| 2   | `soltar` con PDF en `input type=file`                             | **Resuelto en el motor**: `soltar` asigna un `File` PDF ficticio con `DataTransfer` (permitido en Chrome y Edge). La app lee el archivo por `ref` al guardar y exige cabecera `%PDF-`, nombre .pdf y ≤ 10 MB; el PDF ficticio cumple. **Por verificar en el navegador**                                                                                                                                                                                            | `PantallaCarga.tsx:33`, `:59-61`; `dominio/requerimientos.ts:196-201`                                                                                                                             |
| 3   | Dejar el hallazgo 1 listo para enviar                             | **Resuelto por código**: faltan método, causa raíz ≥ 10 caracteres y una acción (`faltaParaEnviar`). El guion elige «5 porqués», escribe una causa de 77 caracteres y usa la primera sugerencia («Capacitar a los supervisores…», meta «100 % …», plazo 4 meses, con fuente de verificación; calculada con node sobre `sugerencias`), que no dispara ninguna confirmación: verbo en infinitivo, meta con cifra, fuente llena y 4 meses < 6 meses de la Res. 24.043 | `dominio/formulacion.ts:128-137`; `Formularios.tsx:522-575` (guardar y sus confirmaciones), `:588-600` (sugerencias); `dominio/planes.ts:479-500`, `:432-438`; `dominio/planes-plantillas.ts:169` |
| 4   | Nota verde tras validar los dos hallazgos                         | **Resuelto por código**: los bloqueos son «sin acciones», «observaciones pendientes» y «hallazgos sin validar»; tras 3.4 y 3.7 no queda ninguno. Los avisos amarillos (SIA, fuente de la acción del hallazgo 2) no bloquean                                                                                                                                                                                                                                        | `dominio/planes-oficio.ts:68-96`; `Oficio.tsx:177-188`                                                                                                                                            |
| 5   | Despacho sin botones de cambio                                    | **Resuelto por código**: «Aprobar y suscribir», «Editar plan» y «Eliminar» solo salen con `ctx.edita` = admin o Control Interno; el Despacho (rol `alcalde`) ve «Planes» y «Exportar formato». Además ve «Ver análisis de causa» y «Formato de Calidad» (descarga), que no cambian nada                                                                                                                                                                            | `PantallaPlanes.tsx:97`, `:1553-1575`, `:1868`; `dominio/planes.ts:712`                                                                                                                           |
| 6   | «Simular manipulación» con ≥ 2 eventos                            | **Resuelto por código**: la auditoría de la demo nace con un evento de carga inicial y suma uno por cambio; antes del cap. 4 hay además el registro (INSERT, 2.4) y el cierre (UPDATE, 2.6) del requerimiento, así que hay ≥ 3. Altera el segundo evento (`auditoria[1]`)                                                                                                                                                                                          | `datos/demo/index.ts:135`, `:490`, `:1414`, `:1440`, `:702-707`                                                                                                                                   |
| 10  | Texto «Aprobar y suscribir»                                       | Resuelto: se arma con la 3.0 de feat/script-43-registrar-suscripcion (fe1d99c) con `CE_DEMO_FRONT`                                                                                                                                                                                                                                                                                                                                                                                                                                | `PantallaPlanes.tsx:1564`; `Oficio.tsx:159`                                                                                                                                                       |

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

Último ajuste (8-dic-2026, noche): 5.7a con cifras fijas (ningún contador animado en el guion; A.cifra con tope de 0,6 s) y
la etiqueta «rol ce_app» del diagrama 2 legible. Armado: 9.845.053 bytes, SHA-256 `7168344dc7896957eb27698e8e63a1f50f22c762276652b57e2c290d75ecb724`;
pasada sin voz: 68 frases, «FIN · duración total 3:15 · elementos no encontrados: 0», 0 excepciones.

Correcciones de la pasada con voz (8-dic-2026, noche, commits 787b927 y fcad0d3): diagrama 2 compacto (a 1366x768 termina en
y=631, por encima de los subtítulos en y=659), 5.7b con la carga ×10 tras el 49 (corrida 48195219361) y la línea de ×100
(48196552958), 141 fijo con su desglose, 45 scripts (01 a 49) y causa raíz del recorte de las barras (la clase .bar de la app,
src/css/03-componentes.css:287-297). Armado: 9.844.671 bytes, SHA-256 `2342c6d3753fdf9ca55823b7c5eb536dfbe34ddafd886e2190a71a83fdd3ddf1`;
pasada sin voz: 68 frases, «FIN · duración total 3:16 · elementos no encontrados: 0», 0 excepciones, 5 cambios de perfil bien.

Pasada técnica (8-dic-2026, noche, commit 997da76): cambio de perfil robusto (`entrarYa` busca #correo, #clave y #codigo de
PantallaIngreso.tsx:133-157 con `hasta()` y registra «[demo] aviso» si falta algo), sin pies «Fuente:» en pantalla y vidrio
rgba(5,12,30,.92) con la capa oculta del todo al salir. Pasada sin voz (`?silencio=1`) en Edge sin ventana: perfiles admin →
enlace → Control Interno → Despacho → admin (con código), «FIN · duración total 3:18 · elementos no encontrados: 0»,
0 excepciones, 0 pies de fuente, capa al salir con visibility hidden y opacidad 0. El guion no usa el perfil de secretaría.
Armado de la pasada técnica: 9.840.471 bytes, SHA-256 `c91bc63d1e302bcb20146ac757935a9c308bdcc1f3f3c212fbfe18ef62ab4816`.

Armado anterior (8-dic-2026, noche, `--solo-inyectar` sobre el build de Vite de la tarde; 2 s): 9.838.384 bytes (tras el cambio de voz del 8-dic noche),
SHA-256 `c8b42b19c4666842cb0da4863c4cc33b581c566da28c70b18b023fbed0e66c86`; en el HTML: 4 veces «servicios en la Oficina de la
Secretaría Privada» y 0 del texto viejo, las frases 0b.1-0b.6, 5.6a y 7.0a, y `A.encender`. Comprobaciones estáticas del primer armado: 1 script de la app en línea,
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

## 8. Demo en celular: iPhone, Android y portátil (pedido de Erika, 8-dic-2026, noche)

**Qué se hizo** (la app no se tocó; todo es de la capa de la demo):

- `fuente/movil.css` (nuevo; `armar.mjs:136` lo inyecta después de `extra.css` y `datic.css`). Actúa solo en teléfonos
  (`movil.css:11`, hasta 760 px de ancho o 500 px de alto) y en portátiles de poco alto (`movil.css:195`, portada).
  Contenido:
  - El subtítulo va de lado a lado, con letra de 16 px y márgenes `env(safe-area-inset-*)`.
  - El rótulo va arriba, con letra mínima de 14 px.
  - Las láminas se convierten en un panel con desplazamiento propio y `100dvh`.
  - Rejillas, diagramas 1-3, barras, galería de agentes, cifras, hoja y línea de tiempo pasan a una sola columna.
  - La portada se puede desplazar y sus píldoras se reacomodan en filas.
  - Una franja opaca bajo el subtítulo impide que algo pase visible por detrás de él.
  - El subtítulo que sube usa `100dvh` en todos los tamaños.
- `motor.js`:
  - **Subtítulos de máximo 3 líneas** (`:295` `partirSub`). La frase se parte en trozos medidos con el ancho y la letra
    reales, de preferencia tras un signo de puntuación. Cada trozo es también la unidad de la voz, así texto y voz van
    juntos. Un trozo de más de 3 líneas deja el aviso «SUBTÍTULO CON MÁS DE 3 LÍNEAS» (`:279`).
  - **Panel de láminas**: `--tg-subh` (`:310`) reserva el alto del subtítulo. El observador (`:319`) desplaza el panel
    hasta lo último que aparece.
  - **Toque en el subtítulo**: muestra Pausa y los pasos (`:330`).
  - **Menú del celular** (`:69`, `:81` `alAlcance`). Si el elemento está en el menú recogido, se abre con «Abrir menú» o
    con «Menú administrativo» (`Marco.tsx:205-208`, `:312-316`), con un segundo intento. La 3.0 lo cierra al cambiar de
    ruta (`Marco.tsx:119`) o se cierra tocando el fondo. Se usa en `marca` (`:364`) y en `navegar` (`:571`). Si la opción
    no aparece, `navegar` sigue por la ruta (hash), como antes.
  - **Halo**: en el celular termina antes del subtítulo (`:247`).
  - **`despejar`** (`:269`): solo desplaza la pantalla si le queda recorrido. Si no, sube el subtítulo; esto corrige 4.10
    en 1366x768.
  - **Voz en iPhone y Android**:
    - Preferencia es-CO > es-US > es-MX > es-ES > otra es-* cuando no hay Salome ni Gonzalo (`:741-743`).
    - El primer `speak()` ocurre dentro del toque del botón, antes de cualquier espera (`:868`, `:877`).
    - Fuera de Edge se esperan las voces hasta 2 s, porque iOS las carga tarde (`:853`).
    - Si la voz falla (2 trozos que no arrancan, o un error `not-allowed`, `synthesis-failed`, etc.) o no hay voz en
      español, la demo sigue **sin voz**: subtítulos y 400 ms por palabra, sin detenerse (`:785-787`).
  - El gancho `TG_MEDIR` (solo pruebas automáticas; no hace nada si no existe) queda en `decir`.
- `guion-datic.js`: corrección de Erika en 3.5-3.9 (`:291-326`). Ver el §4 y el guion final.

**Cómo se probó.** Edge sin ventana con emulación de dispositivo por CDP:
- `Emulation.setDeviceMetricsOverride` con `mobile:true` y escala 3 / 2 / 2,625.
- `setTouchEmulationEnabled`.
- `setUserAgentOverride` con el UA de Safari de iPhone y el de Chrome de Android.
- Modo `?silencio=1`, una captura y una medición al final de cada frase.

El programa quedó en la carpeta temporal (`scratchpad/cdp/dispositivos.mjs`, no en el repositorio). Mide:
- excepciones y elementos no encontrados;
- desplazamiento horizontal (`scrollWidth > innerWidth`);
- elementos de la demo fuera de pantalla o debajo del subtítulo;
- subtítulos de más de 3 líneas;
- letra < 14 px en teléfono;
- resaltado de la app fuera de pantalla o debajo del subtítulo.

En un panel con desplazamiento, lo que queda arriba o abajo de la zona visible se cuenta aparte («en panel desplazable»).
En cambio, **lo último que apareció** debe estar a la vista; si no, cuenta como problema.

**Resultado con el HTML final** (SHA-256 abajo):

| Dispositivo | Pantalla | Frases | Fin | No encontrados | Excepciones | Subtítulos > 3 líneas | Problemas | En panel desplazable |
| ----------- | -------- | ------ | --- | -------------- | ----------- | --------------------- | --------- | -------------------- |
| iPhone (UA Safari) | 390x844 vertical, escala 3 | 68 | sí (5:24) | 0 | 0 | 0 | 0 | 104 |
| iPhone (UA Safari) | 375x667 vertical, escala 2 | 68 | sí (5:06) | 0 | 0 | 0 | 0 | 176 |
| iPhone (UA Safari) | 844x390 horizontal, escala 3 | 68 | sí (6:11) | 0 | 0 | 0 | 0 | 260 |
| Android (UA Chrome) | 412x915 vertical, escala 2,625 | 68 | sí (5:27) | 0 | 0 | 0 | 0 | 82 |
| Android (UA Chrome) | 360x800 vertical, escala 3 | 68 | sí (5:35) | 0 | 0 | 0 | 0 | 134 |
| Portátil | 1366x768 | 68 | sí (5:05) | 0 | 0 | 0 | 0 | 0 |
| Portátil | 1920x1080 | 68 | sí (5:08) | 0 | 0 | 0 | 0 | 0 |

HTML final: SHA-256 `88dbacd281ce6494c0d2136c5ddc0baeaa0c58ef2be35a14974d967190ec8426` (9.873.931 bytes), armado completo
con la 3.0 de la rama del script 43 (fe1d99c) y escrito en `presentaciones/` y en la carpeta «Control de Entes - Entrega DATIC/Demo».
La duración es la del modo `?silencio=1` con 1 s de medición por frase, no la de la voz. Antes de los cambios, el iPhone
390x844 tenía 559 problemas (subtítulo de unos 30 px de ancho, diagramas fuera de pantalla, rótulo con letra de 11 px) y el
844x390 tenía 435. En el portátil, 1366x768 tenía 2: el crédito de la portada salía 48 px por debajo del borde, y en la 4.10 el
subtítulo tapaba la tarjeta de copias. Los 2 se corrigieron.

**Voz** (`scratchpad/cdp/voz.mjs`, con un `speechSynthesis` simulado, porque Edge sin ventana no trae voces):

| Caso | Resultado |
| ---- | --------- |
| Voces de iPhone (es-ES, es-MX, es-US, en-US) | Elige «Sofía (EE. UU.)», es-US. Hay 1 `speak()` dentro del clic. Avanza 11 frases en 25 s sin excepciones. |
| La voz nunca arranca | Pasa a sin voz después de 2 trozos fallidos y sigue avanzando (4 frases en 45 s). |
| Error `not-allowed` | Pasa a sin voz de inmediato y sigue avanzando (3 frases en 20 s). |

**Límite honesto.** Es emulación de **Chromium**, no WebKit real. El comportamiento real de Safari queda **por verificar
en un iPhone físico**: voces, desbloqueo de la voz, `100dvh` y márgenes seguros. Lo mismo vale para la voz real de un
Android: las voces de la prueba fueron simuladas.

## 8b. Ritmo (Erika, 8-dic-2026, noche)

Detalle y tabla de recortes en `GUION_DEMO_DATIC_FINAL.md` §4b. En `motor.js`: `VEL` (velocidad 1,2; `?vel=` de 0,8 a 1,5),
`MS_PALABRA = round(375 / VEL)` para el modo sin voz, 200 ms entre frases, trozos encadenados sin pausa, `A.espera` que se
corta al terminar la voz, sin troceo en el escritorio si la frase cabe en 3 líneas, y `__tg.tiempos()` con lo que tardó la
acción de cada frase (`accion`, en segundos).

Pasadas `?silencio=1` (armado de prueba d2a8a26d…, 8-dic-2026, noche): iPhone 390x844 y portátil 1366x768, 68 frases,
FIN, 0 elementos no encontrados, 0 faltas, 0 excepciones, 0 subtítulos de más de 3 líneas, 0 problemas. Estimado con
voz: 5:57 (solo voz 5:01); método en §4b del guion.

Ritmo visual (8-dic-2026, noche; detalle en `GUION_DEMO_DATIC_FINAL.md` §4c). En `motor.js`: `A.pausa(ms)` (espera fija que no se corta con la voz), `A.respiro(ms)` (silencio a propósito después de la frase), `A.sinSub()` (frase sin caja de subtítulos), pausas de 180 ms entre frases y 650 ms entre capítulos, cortinas con mínimo de 900 ms, cursor de 280-500 ms y escritura de 11 ms por letra en textos largos. Armado final desde la rama del 43 (fe1d99c) en la carpeta temporal `final_ritmo/`, SHA-256 7fc721ea5bf86d6d70bbf3f49ea8fb1ae8f60608d5b25cb4b2a49767980e2148 (no copiado al escritorio ni a presentaciones hasta la pasada con voz). Pasadas `?silencio=1` sobre ese archivo: iPhone 390x844 y portátil 1366x768, 64 frases, FIN, 0 elementos no encontrados, 0 faltas, 0 excepciones, 0 subtítulos de más de 3 líneas, 0 problemas. Estimado con voz: 6:27 (método en §4c del guion).

Pasada CON voz del armado 7fc721ea (coordinador, 8-dic-2026, noche). Se cortó en la 3.7 por falta de memoria del equipo (0,34 GB libres). Llegó a la 3.7 en 5:36, contra 4:46 de la versión anterior. Hubo tramos de 11 a 30 s por frase (1.1 de 17 s, 1.2 de 22 s, 1.6 de 30 s, 1.8 de 27 s). En silencio, esas frases tardan entre 1 y 8 s de acción (tabla de `tiempo4`, en la carpeta temporal).

**Causa en el código: el vigía de la voz.** Si la voz no arrancaba en 6 s, el motor no reintentaba mientras el navegador dijera «hablando» o «en cola». Además esperaba palabras × 700 ms + 6 s, y el doble si seguía «hablando». En la 1.2, de 11 palabras, eso son 13,7 s, y hasta 27 s si la voz Online queda colgada sin eventos. Esos números coinciden con los tramos medidos.

**Corrección en `motor.js`, en `decirTrozo`:**
- Si la voz no empezó en 3 s, se cancela y se reintenta una vez.
- Si tampoco empieza, la frase sigue con su subtítulo el tiempo de su texto.
- Con la voz ya sonando, se revisa cada 300 ms si el navegador dejó de hablar, por si no llega el evento de fin.
- Tope duro de palabras × (700 / velocidad) ms + 3 s.

**Simulación en Edge sin ventana** (`voz.mjs`, en la carpeta temporal), 0 errores:
- Caso «colgada» (una de cada tres frases «hablando» sin arrancar ni terminar): cada frase colgada cuesta 3,2 s y se reintenta bien. Antes podían ser 14-27 s.
- Caso «sinfin» (sin evento de fin): avanza apenas el navegador deja de hablar.

**Diagnóstico para la próxima pasada con voz.** Cada frase anota en la consola y en el registro esta línea: `[demo] tiempos <id> · voz N s (arranque N s, fin: evento|sin-evento-fin|tope|sin-arranque, reintentos N) · acción N s · espera tras la voz N s`. Con ella se separa lo que es del código de lo que es la máquina o la red.

**Si la máquina está lenta (por verificar):** con poca memoria, la voz Online puede tardar en arrancar. El reintento la limita a unos 3 s por frase.

**Otra corrección:** la revelación de la 1.6 dura ahora 1,6 s (antes 2,75 s).

**Revisión de tres miradas (9-dic-2026).** Las 14 correcciones están en `GUION_DEMO_DATIC_FINAL.md` §4d. Cambios de construcción:
bloque CSS para pantallas de poco alto en `datic.css` (lo probó el revisor), rótulo a 13/16 px en `extra.css:132-133`, piezas
nuevas en `movil.css` para el celular, la 1.14 marca solo el primer grupo del menú y el motor retira la lámina anterior detrás
de la cortina al cambiar de perfil. Medición sin voz en 6 tamaños, de uno en uno (un solo Edge, cerrado al terminar cada uno),
con la herramienta del revisor (`medir_rev3.mjs`): resultados en §4d.

**Validación con correcciones (9-dic-2026, `VALIDACION_DEMO_FINAL.md` de la rama `docs/revision-demo-tres-miradas`, 8ea98f3).**
C-1: `motor.js:393` (`A.lamina`) cancela el desplazamiento pendiente del subtítulo y le quita `arriba`, para que no tape
«Ahora» en la 1.7 a 1280x600. C-2: la fuente de «no reporta avances» es `40_suscribir_y_autovalidacion.sql:338-341`.
C-3: el plan de ejemplo en formulación (pm-demo-3) mostraba «Fecha de suscripción» futura en la 3.9. DECISIÓN del
coordinador (9-dic-2026): no se cambian los datos (en la base `pm_planes.fecha_suscripcion` es `not null`,
`13_planes_mejoramiento.sql:36`, y el formulario la exige, `dominio/planes.ts:680`); el arreglo es de PANTALLA: la cabecera
del plan (`features/planes/PantallaPlanes.tsx`, lista `info` de `DetallePlan`) no muestra la fecha mientras
`p.estado === 'formulacion'` (el mismo criterio del botón «Registrar la suscripción»). PR #163, rama
`fix/semilla-plan-en-formulacion`, con la prueba `src/app/PlanesCabecera.test.tsx` (falla sin el cambio). **El armado de
la demo aplica ese mismo cambio de una línea en la carpeta desde la que se arma (wt43, rama del 43 fe1d99c) solo para
armar**; la semilla y `calidadPlan` quedan como en el repositorio. Cuando el PR se una, el armado puede salir sin parche.
No se tocó: exportación PM_01, formulario ni la tarjeta de la lista de planes («Suscrito el …», `PantallaPlanes.tsx:642`),
que sigue mostrando la fecha también para el plan en formulación (por decidir).

**Se arma desde main e0007f8, sin parches (9-dic-2026).** `main` ya trae el PR #161 (plantilla PM_01), el #162 (script 51,
dos firmas) y el #163 (sin fecha de suscripción en formulación, también en la tarjeta de la lista y en «Mis acciones»).
El armado sale de una carpeta limpia de `origin/main` e0007f8 (`git worktree add --detach`, `git status` sin cambios) con
`node_modules` enlazado a una copia con el mismo `package-lock.json` (huellas iguales). Ya no se usa wt43 ni su parche.
El único ajuste es el de siempre, en memoria y sin tocar archivos: `AJUSTES_DEMO` de `armar.mjs:24-30` (correo de Control
Interno de la semilla). Medición sin voz del armado 7b1015bb… (herramienta del revisor, un solo Edge, cerrado al terminar
cada tamaño): 1280x600, 1366x657 y 390x844 con 64 frases, `[demo] FIN`, 0 faltas, 0 excepciones, 0 elementos no encontrados
y 0 «lo último tapado». En el iPhone las láminas largas de los capítulos 5, 6 y 7.0 se desplazan dentro de su panel (como
antes). Con la 3.0 de main, la 3.9 muestra el aviso real de la app «Validado por Control Interno: en firmas (dependencia)»:
la dependencia imprime el PM_01, recoge la firma del ordenador del gasto (el secretario) y la del Alcalde, carga el PDF
firmado y después Control Interno registra la suscripción. Coincide con la voz de la 3.8 y la 3.6; el guion no cambió.
En la 3.7 sigue el aviso de la app «Formulación validada: la dependencia ya puede subirla al SIA Contralorías» (no estorba).

## 9. Pendientes

- **Celular real (por verificar):** abrir el HTML en un iPhone físico con Safari y en un Android con Chrome. Revisar la
  voz real, el desbloqueo con el botón, el modo sin voz si falla, los márgenes del iPhone y el giro a horizontal.
- La 3.0 que se ve detrás es la de la rama del script 43 (aún sin unir a main). La demo ya no muestra su ventana «Registrar
  la suscripción» (corrección de Erika del 8-dic, noche): el experto en Control Interno está rectificando el flujo de firma.
- En teléfono la voz parte las frases en trozos de 3 líneas. Con voz natural de Edge puede cambiar un poco la duración:
  medir de nuevo con voz.

- Pasada técnica en el navegador y duración real (§7): **no hechas** (este agente no abrió el navegador).
- Validación por otro agente: repetir el armado, la comparación del §2, revisar la tabla del §4 y las fuentes de las láminas.
- Dato de la 5.6 (prueba real en la nube): verificar los runs en GitHub y llevarlo al guion final y a su tabla de fuentes.
- Si se valida el quinto corte de agentes (155) o cambian las cifras de carga o el script 49 antes del 11-dic, actualizar
  las láminas 5.7 y 6.2 con su fuente.
- La portada de la lámina 7.6 es una representación del expediente (no la página real del PDF); lleva el nombre del archivo.

## 10. Pedidos de Erika del 9-dic-2026: estado (constructor; SIN VALIDAR)

Detalle de voces y fuentes: `GUION_DEMO_DATIC_FINAL.md` §4e y `FUENTES_NORMATIVAS_DEMO.md`. Armado de prueba en la carpeta
temporal (`scratchpad/demo9dic/`), nunca copiado al escritorio ni a presentaciones hasta validarlo.

| Pedido | Estado en `fuente/guion-datic.js` | Falta |
|---|---|---|
| A · Servidor propio (Render) | HECHO: 5.3b y 5.3c; caja «Backend propio» con control-entes-backend-prueba, Render, preproducción, Virginia, iluminada | Medir el segundo exacto con voz |
| B · IA y agentes | HECHO: 6.0a-6.0f (por qué agentes, cadena de 6 controles, desarrollada con Claude Code y funciona sin IA; búsqueda en el código: 0 usos); 6.1 fundida; 6.6 con 204 agentes (conteo del 9-dic 7:22 a. m., por validar) | Validar el conteo y llevarlo a presentación y expediente (dicen 141) |
| C · Hallazgos y sancionatorio | HECHO: 0.1b y 0.1c («debe solicitar»), lámina de tipos y umbral | — |
| Ejemplo de secretaría | HECHO: 1.14 «…tomamos como ejemplo la Secretaría de Salud Pública…», rótulo «Enlace · Ejemplo: Secretaría de Salud Pública» también en planes (3.x) | — |
| Digitalización | HECHO: 1.3d (Decreto 767 de 2022) y 0b.6 sin repetir; FUENTES:12 corregido | Medir en pantalla |
| Informes y empalme | HECHO: 3.10 con el Despacho (/informe y /cumplimiento) | Comprobar en pantalla que el informe se vea bien y no se corte a 1280x600 |
| Correcciones del revisor | HECHO: 3.6 con el PDF firmado y quien cargó no registra (51:196-203); 5.7c ×10 sí, ×100 todavía no; 26 tablas verificadas (27 en el repositorio menos pm_avisos); 47 scripts (01 a 51) en 5.6a y 7.0 | — |

Medición sin voz (antes de digitalización, informes y correcciones del revisor), armado 9ff5f808…: 1280x600 con 71 frases,
`[demo] FIN`, 0 faltas, 0 excepciones, 0 elementos no encontrados y solo los avisos de siempre (letra del rótulo a 13 px y
barra del menú de la app). Antes, con la frase del servidor en una sola frase de 3 líneas, la 5.3b tapaba la fila de los
interruptores: se partió en 5.3b y 5.3c y se acortaron los renglones de la caja.

**Falta (todo):** armar de nuevo con los últimos cambios; medir 1280x600, 1366x657 y 390x844; pasada con voz y duración
total y por bloque (antes: 6:30; capítulos 5 y 6: 92 s, `scratchpad/pasada/registro.txt`); validación por otro agente.

### 10.1 Armado y medición en pantalla (9-dic-2026, tras el regreso de Erika)

Armado con `--solo-inyectar` sobre el build de main e0007f8, guion de 4ada11d: `Demo_DATIC_Control_de_Entes_3.0.html`,
9.917.219 bytes, **SHA-256 62db3b0e6d880df7de74b5dc2eb166c0fcce98e6242fe31101ea6612cda1913a** (solo en la carpeta temporal).
Medición sin voz (`medir_rev3.mjs`, Edge sin ventana, un navegador a la vez y cerrado después):

| Pantalla | Frases | Fin | Faltas / excepciones / no encontrados | Subtítulos > 3 líneas | Avisos |
|---|---|---|---|---|---|
| 1280x600 | 73 | `[demo] FIN` | 0 / 0 / 0 | 0 | los de siempre: rótulo de 13 px, barra del menú de la app, formulario «Nuevo requerimiento» con barra |
| 1366x657 | 73 | `[demo] FIN` | 0 / 0 / 0 | 0 | los mismos |
| 390x844 (iPhone) | 73 | `[demo] FIN` | 0 / 0 / 0 | 0 | láminas altas que se desplazan (14; antes 10, mismo patrón: 5.2-5.4, 6.1, 7.0); se suman 5.3b/5.3c y 6.0a-6.0e; «lámina debajo del subtítulo» en 5.1 y 5.6a, igual que antes |

Revisión de capturas a 1280x600: 0.1b/0.1c, 1.3d, 1.14, 3.6 (la nota del script 51 queda sobre el subtítulo, sin tocarlo),
3.10 (informe y cumplimiento visibles, cifras sin cortes), 5.3b, 6.0a-6.0f y 6.6 sin solapes. Observación menor: el rótulo
largo (1.14 y 3.10) cubre el título de la página de la app, como ya pasaba con otros rótulos.

### 10.2 Pasada con voz y duración (9-dic-2026)

`pasada_edge.mjs` en Edge real (ventana 1366x768, audio silenciado, un solo navegador, cerrado al terminar). Tiempos = inicio
de cada frase según el registro `[demo] m:ss`; «total» = inicio de la última frase (7.8b), igual que la base.

- Primera pasada (armado 62db3b0e…): 73 frases, 0 errores, FIN, total 8:06; capítulos 5 y 6 = 139 s (+47 s): por encima
  del tope de +40 s. Se recortaron 6.0c, 6.0f, 6.1 y 6.6 (commit 5af8b09; sin cambiar lo que muestran las láminas).
- Segunda pasada (armado **e948ee839ec26c29923d89b58b6b3d7302b0d5a068a1798393589f89f34d99ca**, guion de 5af8b09): 73
  frases, 0 errores, `fin_detectado=true`, **total 7:53**.

| Bloque (de → hasta) | Antes (3f23a3ea) | Después (e948ee83) | Diferencia |
|---|---|---|---|
| Apertura, contexto y cap. 1 (1.4 → 2.1) | 118 s | 149 s | +31 s (0.1b, 0.1c, 1.3d, 1.14 con la secretaría; sale 0b.1) |
| Cap. 2 requerimientos (2.1 → 3.1) | 33 s | 33 s | 0 |
| Cap. 3 planes y Despacho (3.1 → 4.1) | 60 s | 80 s | +20 s (3.10 informes y empalme; 3.6 con el PDF firmado) |
| Cap. 4 seguridad (4.1 → 5.1) | 37 s | 35 s | −2 s |
| Cap. 5 por dentro (5.1 → 6.x) | 59 s | 75 s | +16 s (5.3b y 5.3c Render; 5.7c) |
| Cap. 6 cómo se construyó (6.x → 7.0) | 33 s | 53 s | +20 s (cadena de controles e IA) |
| **Caps. 5 + 6 (tope +40 s)** | **92 s** | **128 s** | **+36 s** |
| Cierre (7.0 → 7.8b) | 50 s | 48 s | −2 s |
| **Total** | **6:30** | **7:53** | **+83 s** |

Segundos clave (segunda pasada): servidor propio 5.3b a las **5:18** y 5.3c a las 5:27; ejemplo de secretaría 1.14 a las
**2:10**; tipos de hallazgo 0.1b a las 0:18; Decreto 767 1.3d a las 1:17; informes 3.10 a las 4:02; IA 6.0f a las 6:43.
Las medidas de pantalla de §10.1 son del armado 62db3b0e; el recorte solo acortó voces (subtítulos más cortos) y un
tiempo de espera de 6.1, sin cambiar láminas. **Falta:** validación por otro agente (que vuelva a armar y obtenga la misma
huella), prueba en un celular real y copiar al escritorio solo después de validar.
