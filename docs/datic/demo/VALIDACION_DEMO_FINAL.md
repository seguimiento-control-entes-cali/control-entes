# Validación de la demo DATIC final (9-dic-2026)

Validador independiente: el mismo agente que escribió `REVISION_TRES_MIRADAS.md`. No construí la demo ni edité sus archivos.

- Rama revisada: `feat/demo-datic-construccion`, commits 1dcca19 y a332a31 (comparados con 45904ab usando `git diff`).
- Armado validado: `scratchpad\final_ritmo\Demo_DATIC_Control_de_Entes_3.0.html`. Comprobé su SHA-256 con `sha256sum`: 3f23a3ea3808ac4f…, el indicado por el coordinador.
- Cada medición se hizo sobre una copia de ese mismo archivo.

## Veredicto: VALIDADO CON CORRECCIONES

Las 14 correcciones quedaron bien aplicadas. Los roles están claros y son correctos. No cambió ninguna cifra, el crédito sigue intacto y no aparece «tiempo real». En los seis tamaños no queda nada cortado, salvo un caso.

Encontré **un error nuevo de pantalla, intermitente, en 1280x600**, que es justo el portátil de Erika. Se corrige con una línea en `motor.js` (C-1). Las demás correcciones son de documentación o ya estaban anunciadas.

## 1. Las 14 correcciones, una por una

Las líneas citadas son de `docs/datic/demo/fuente/guion-datic.js` en a332a31, salvo que se diga otro archivo.

| # | Corrección pedida | Estado | Evidencia |
|---|---|---|---|
| 1 | CSS para pantallas de poco alto | Aplicada | `datic.css`, bloque «Revisión de tres miradas» con `@media (min-width:761px) and (max-height:760px)`; agrega `.pm01`, `.cifras` y `.nota` a lo que yo había probado. Medición en §2. |
| 2 | La 3.6 va después de la 3.8 y dice quién registra | Aplicada | `:338`: «Con las dos firmas, Control Interno registra la suscripción; sin todo validado, la pantalla y la base de datos lo impiden.» El título dice «Sin todo validado, no se registra la suscripción». En el armado el orden es 3.7 → 3.8 → 3.6 (capturas `030_3.7`, `031_3.8`, `032_3.6`). |
| 3 | 3.8 con el formato de la Contraloría y dos firmas | Aplicada | `:322`. Correcta según lo decidido (ver §3). |
| 4 | Recortar la 0b.6 | Aplicada | `:65`: «…este proceso pasó del papel a una pantalla.» |
| 5 | Lámina 3.1 con tres tarjetas | Aplicada | `:276-281`; captura `025_3.1`. La fuente de una de las tarjetas está mal citada (C-2). |
| 6 | Lámina 1.9: SIRECI | Aplicada | `:187`. |
| 7 | Rótulo de la 3.9 | Aplicado | «Solo consulta: la firma la trae la dependencia». Cumple mi propuesta y es más corto. |
| 8 | 5.7a | Aplicada | Voz, título y tarjeta «segundos en 95 de cada 100 respuestas (p95), pantalla más lenta». |
| 9 | Semilla: plan en formulación sin fecha de suscripción | **No está en este armado** | El constructor lo dejó al coordinador para otro PR (GUION_DEMO_DATIC_FINAL.md §4d, fila 7). La 3.9 sigue mostrando «En formulación» junto a «FECHA DE SUSCRIPCIÓN 14/12/2026» (captura `1280x600_3.9_fecha_suscripcion.jpg`). Ver C-3. |
| 10 | Letra del rótulo y rótulos largos | Aplicada | `extra.css:132-133` (13 y 16 px). Rótulo de la 4.5: «Sin el código, la base no le da el rol». |
| 11 | 1.11 y 5.6b (y la 4.1) | Aplicada | 1.11: «…la base de datos aplica los permisos.» 4.1: «Cada cambio de datos…». 5.6b: «…todas con permisos por fila, y una copia completa diaria.» |
| 12 | Explicar los perfiles en la lámina 1.12 | Aplicada | «jefe de la dependencia» y «persona designada por la secretaría» (captura `015_1.12`). |
| 13 | Comentario de Control Interno | Aplicado | `:302-307`: ya dice que Control Interno registra la suscripción. |
| 14 | «OFICIO» y `.base-t` a 16 px | Aplicada | `datic.css`. La herramienta ya no los marca. |

Cambios extra del constructor que también revisé:
- `motor.js`, en el cambio de perfil: retira la lámina anterior detrás de la cortina. Es correcto.
- La 1.14 marca solo el primer grupo del menú. Es correcto: la herramienta ya no lo marca bajo el subtítulo.

## 2. Medición del armado 3f23a3ea… en seis tamaños

Condiciones: herramienta `medir_rev3.mjs` (copia adaptada de `dispositivos.mjs`), modo `?silencio=1`, servidor propio en el puerto 5294 y un solo Edge a la vez, con un puerto distinto para cada tamaño (9381 a 9386). Después de cada tamaño quedaron 0 procesos `msedge` con ese puerto. Registro en `scratchpad\revision3\todo4.log`.

| Tamaño | Frases | Fin de la demo | Faltas | Excepciones | Lámina o elemento bajo el subtítulo | Lo último que apareció, tapado | Fuera de pantalla |
|---|---|---|---|---|---|---|---|
| 1280x600 | 64 | sí | 0 | 0 | **1 (1.7, ver C-1)** | **1 (1.7)** | 0 |
| 1280x720 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1366x657 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1536x730 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1920x960 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 390x844 (iPhone) | 64 | sí | 0 | 0 | 0 de lo último que aparece | 0 | 0 |

En el iPhone, las láminas largas del capítulo 5, de la 6 y de la 7.0 son más altas que la pantalla y se desplazan dentro de su panel, como está diseñado. Lo último que aparece siempre queda a la vista.

Avisos que quedan y no tapan nada:
- La palabra pequeña del rótulo en 13 px (la herramienta marca lo que baja de 14 px).
- Los textos de la portada en 14 px.
- Las barras de desplazamiento propias de la app (menú y ventana «Nuevo requerimiento»).

Capturas de la validación en `scratchpad\revision3\capturas_val\`. En 1280x600, los diagramas y la entrega se ven completos (`1280x600_045_5.4.jpg` y `1280x600_056_7.0.jpg`).

### El aviso intermitente del iPhone en la 1.6

- **No lo reproduje.** Lo probé cuatro veces en 390x844: la pasada completa y tres corridas cortadas en la 1.7 (`todo5.log`). En las cuatro, el subtítulo terminó la 1.6 abajo (top 767), sin la clase `arriba`, y la herramienta no marcó el resaltado bajo el subtítulo. En la captura de la 1.6, el «8 por vencer» resaltado está a la vista (`val\iphone-390x844\010_1.6.jpg`).
- **Causa probable (por verificar):** el halo sigue al elemento con una animación suave (`motor.js:258-266`, interpolación de 0,12 por cuadro) y la página se desplaza con `scrollIntoView({behavior:'smooth'})` (`motor.js:105`). Si la herramienta mide en la mitad de ese movimiento, ve el halo bajo el subtítulo aunque segundos después quede bien. No es un error visible para el público.
- El aviso «resaltado fuera de pantalla» que salió en dos de las corridas cortas es de mi corte: la demo ya había seguido a la 1.8. No es de la demo.

## 3. Contenido y roles, con las tres miradas

**3.8**: «Todo validado: el plan vuelve a la dependencia, que lo imprime en el formato de la Contraloría y consigue dos firmas: la del secretario y la del alcalde.» Es **correcta** según lo decidido por Erika:
- El plan vuelve a la dependencia.
- La dependencia imprime y consigue las firmas.
- Firman dos: el secretario y el alcalde.
- El Despacho no aparece imprimiendo ni gestionando.

Ya no generaliza «ordenador del gasto» (el decreto de delegación sigue por verificar).

La lámina nueva (`:328-333`) muestra:
- el PM_01 de la Contraloría General de Santiago de Cali;
- dos firmas, una bajo otra: «Firma del secretario(a) de la dependencia» y «Firma del alcalde»;
- la nota «Contraloría General de la República: se registra en SIRECI, sin formato en papel».

El plan de la demo es de la Contraloría de Cali (`:13`, plan pm-demo-3), así que el formato que se muestra es el que corresponde.

**Orden del ciclo**: 3.5 (Control Interno valida o devuelve) → 3.7 (valida sin cambiar el análisis) → 3.8 (vuelve a la dependencia, imprime y consigue dos firmas) → 3.6 (con las dos firmas, Control Interno registra la suscripción; sin todo validado, la pantalla y la base de datos lo impiden) → 3.9 (el Despacho solo consulta y la firma la trae la dependencia). Es el orden decidido.

- La regla de la base que se cita existe: `supabase/40_suscribir_y_autovalidacion.sql:419-421`.
- La de la pantalla también: `frontend/src/dominio/planes-oficio.ts:82-87`.

**Lámina 3.1**:
- La dependencia formula, cumple, reporta los avances, imprime y consigue las firmas.
- Control Interno valida o devuelve, revisa los avances y registra la suscripción y las prórrogas que concede la Contraloría; además aparecen tachados «Aprueba» y «Refrenda».
- El Super administrador es respaldo técnico: no formula, no reporta avances y nunca valida lo que él mismo envió.

Todo coincide con lo decidido. La base lo respalda así:
- La dependencia reporta los avances y el Super administrador no: `40_…sql:338-341` (`pm_reportar_avance` solo admite secretario y enlace).
- Las prórrogas las registran Control Interno o el Super administrador: `39_…sql:457-458`.

**Lo que no cambió y debía seguir igual**:
- El crédito, tal cual (7.8a y 7.8b, una vez cada uno en el armado, comprobado con `grep -F`).
- «tiempo real»: 0 veces en el armado. Solo aparece en `guion-3.3-aprobado.js:14`, que no entra en el armado.
- Ninguna cifra cambió: el `git diff` del guion solo agrega números de línea, de normas y de tamaños.
- Las frases viejas «aplica cada regla» y «ordenador del gasto, y del alcalde» ya no están.

«Formularios 14 y 14.1» aparece 3 veces en el armado, pero dentro del código de la propia app 3.0 (catálogo de formatos y textos de Configuración). Ninguna de las pantallas de la demo lo muestra. No es de la demo.

**Duración con voz**: según el registro del coordinador, la última frase empieza en 6:30 (`scratchpad\pasada\registro.txt`: «duracion_hasta_ultima_frase=6:30»). La 7.8b dura unos 8-10 s, así que el total queda en torno a 6:40, dentro de la meta de 6:00 a 6:45 pero con poco margen. Cálculo mío a partir del registro; no lo medí.

## 4. Correcciones

| # | Gravedad | Qué | Dónde | Corrección propuesta |
|---|---|---|---|---|
| C-1 | **Media** (pantalla de Erika) | En 1280x600, en 1 de 4 corridas, el subtítulo se queda arriba al pasar de la 1.6 a la 1.7 y tapa el título «Ahora» de la lámina «Cada caso, completo y en un solo lugar». Captura `1280x600_1.7_subtitulo_tapa_lamina.jpg`; en la 1.6 se ve subiendo, `1280x600_1.6_subtitulo_subiendo.jpg`. En las otras 3 corridas, cortadas en la 1.7, no pasó (`todo5.log`). Con voz, la 1.6 dura más y el temporizador de 650 ms tiene más tiempo para dispararse. | `motor.js:393`: `A.lamina` hace `foco(null)` y agrega `abajo`, pero no quita `arriba`. A su vez, `despejar(null)` (`motor.js:270-273`) sale sin bajar el subtítulo. | En `motor.js:393`, después de `foco(null);`, agregar `clearTimeout(despT); caja.classList.remove('arriba');` (es lo mismo que hace `A.abajo`, `motor.js:493`). Así toda lámina nueva empieza con el subtítulo abajo. Repetir la medición en 1280x600. |
| C-2 | Baja (documentación) | La fuente de «no reporta avances» cita `39_alinear_permisos_planes.sql:140`, pero el 39 todavía permite que el Super administrador reporte (`39:139`: `not in ('admin','secretario','enlace')`). Quien lo quita es el 40. | `guion-datic.js:280` (pie, no se ve en pantalla) y `GUION_DEMO_DATIC_FINAL.md:413` | Citar `40_suscribir_y_autovalidacion.sql:338-341`. Además, la fila 5 de la tabla de §4d (`GUION_DEMO_DATIC_FINAL.md:413`) no tiene sus dos últimas columnas («Dónde» y «Voz»). |
| C-3 | Baja (anunciada) | La 3.9 muestra «En formulación» junto a «FECHA DE SUSCRIPCIÓN 14/12/2026». | `frontend/src/datos/demo/planes-semilla.ts:260-261` | El PR del coordinador que ya está anunciado. Si no llega antes del viernes, la marca de la 3.9 está en la barra de botones y no en la fecha, así que el público mira otra parte; un experto en Control Interno sí lo puede notar. |

Con C-1 aplicada y la medición de 1280x600 repetida sin hallazgos, la demo queda **VALIDADA** en pantalla y en contenido. C-2 y C-3 no bloquean la presentación.

## Lo que no se verificó

- La pantalla real del portátil de Erika (escala del 150 % y barra del navegador). Esto es emulación de Chromium en Edge sin ventana.
- La duración exacta con voz: no hice una pasada propia con voz.
- La causa exacta del aviso intermitente del iPhone: no lo pude reproducir.

## 5. Segunda validación (9-dic-2026): C-1, C-2 y C-3 en el armado 6b26b7d9…

**Veredicto de la demo: VALIDADO.**

Qué se revisó:
- Rama de la demo en el commit 9cf1761. Diff leído contra a332a31.
- Armado `final_ritmo\Demo_DATIC_Control_de_Entes_3.0.html`, copiado y comprobado: su SHA-256 empieza por 6b26b7d9.

Cómo se midió:
- Un tamaño a la vez, con un solo Edge sin ventana, cerrado con todo su árbol de procesos al terminar cada tamaño.
- Al final no quedó ningún msedge en los puertos 9401 a 9403 (comprobado con Win32_Process).

**C-1, el subtítulo se quedaba arriba en la 1.7.** Corregida en `docs/datic/demo/fuente/motor.js:393`: `A.lamina` ahora hace `clearTimeout(despT); caja.classList.remove('arriba')`.

| Tamaño | Antes (3f23a3ea) | Ahora (6b26b7d9) |
|---|---|---|
| 1280x600 | Avisos de C-1: «debajo del subtítulo», «lo último que apareció no está a la vista» y «lámina debajo del subtítulo» | Desaparecen los tres |
| 1366x657 | Igual que ahora | Sin cambios |
| 390x844 | Igual que ahora | Sin cambios: barra 68, «lámina debajo del subtítulo» 2 (5.1 y 5.6a), «lámina más alta que la pantalla» 10. Son los mismos de la §2, conocidos |

Lo que no cambia en ningún tamaño:
- 64 frases medidas, 0 elementos no encontrados, 0 faltas y 0 excepciones.
- Se mantienen las categorías informativas «letra < 14 px» y «barra de desplazamiento», con los mismos conteos de antes.
- En la captura de la 1.7, la lámina «Cada caso, completo y en un solo lugar» se ve entera, con el subtítulo abajo.

**C-2, la fuente de la lámina de planes.** Corregida en `docs/datic/demo/fuente/guion-datic.js:280`: ahora cita `40_suscribir_y_autovalidacion.sql:153, :208, :338-341` y ya no cita la línea 39:140.

**C-3, la fecha de suscripción en un plan en formulación.**
- Se resolvió en la pantalla, no en los datos (PR #163).
- En la 3.9, a 1280x600, 1366x657 y 390x844, la cabecera del plan «En formulación» ya no muestra «Fecha de suscripción».
- Capturas en `scratchpad\revision3\capturas_val2\`.

**Aviso para el armado.** La validación del PR #163 extendió el mismo criterio a dos lugares más: la tarjeta de la lista de planes y «Mis acciones de mejora» (commit 1966431, `docs/datic/VALIDACION_PR_163.md`). El armado 6b26b7d9 solo lleva la línea de la cabecera. Si la demo enseña la lista de planes con el plan en formulación, conviene rearmarla con 1966431 para que tampoco muestre ahí «Suscrito el …». Visto en las capturas: en la 3.1, «Mis acciones de mejora» del enlace queda detrás de la lámina, oscurecida y casi ilegible. Desde la 3.2 la demo va directo al detalle del plan, donde la cabecera ya está corregida. Riesgo bajo; rearmar con 1966431 lo elimina.

**Observación baja.** El recuadro de la norma dice «aplicada según la fecha de suscripción» (`frontend/src/features/planes/Norma.tsx:176`). No muestra ninguna fecha, así que se deja igual.

## 6. Tercera validación (9-dic-2026): armado 7b1015bb… desde main e0007f8, sin parches

**Veredicto: VALIDADO.**

### 1. El armado corresponde a main e0007f8 sin parches

- `scratchpad\wtmain` está en e0007f8, igual que `origin/main`, y `git status` sale sin cambios.
- Hice mi propio armado en una carpeta aparte:
  - un `git worktree add --detach` de e0007f8;
  - la fuente de la demo sacada de b6a24ea con `git archive`;
  - el mismo `package-lock.json` (huella 8035ae16…);
  - `CE_DEMO_FRONT` y `CE_DEMO_SALIDAS` apuntando a ese worktree y a mi propia salida.
- `armar.mjs` solo aplica los ajustes en memoria de siempre: directorio 30, Configuración 1+1 y semilla de planes 1.
- Resultado: SHA-256 `7b1015bb1d160a5c265cb5ba5846bb76176e6bfc6f91e49a26187fc354f0d72f`, **idéntico** al armado entregado.
- e0007f8 trae mi corrección del PR #163, unida aplastada (squash):
  - en el código: `PantallaPlanes.tsx:654-655` (tarjeta de la lista) y `:1008` («Mis acciones»);
  - en el armado: el código compilado lleva las dos condiciones `estado==="formulacion"`.

### 2. Medición

Un tamaño a la vez, con un solo Edge, cerrado al terminar. Al final quedan 0 msedge en los puertos 9411 y 9412.

| Tamaño | Frases | Problemas | Comparación |
|---|---|---|---|
| 1280x600 | 64 | 95 (letra < 14 px 25, barra 70) | Iguales a la §5. 0 «tapado», 0 «lámina debajo del subtítulo» |
| 390x844 | 64 | 80 (barra 68, «lámina debajo del subtítulo» 2 en 5.1 y 5.6a, lámina alta 10) | Iguales a la §5, ya conocidos |

En los dos tamaños: `[demo] FIN`, 0 faltas, 0 excepciones y 0 elementos no encontrados.

### 3. Capturas

Guardadas en `scratchpad\revision3\capturas_val3\`.

- **3.1:** la lámina «El plan es de la dependencia» tapa el fondo. «Suscrito el 14/12/2026» no puede salir, porque el código del armado ya no lo escribe en formulación (punto 1).
- **3.8:** la lámina del PM_01 con dos firmas («Firma del secretario(a) de la dependencia», «Firma del alcalde») coincide con la voz.
- **3.9:** coincide con la voz («consulta el plan: lo ve todo, sin cambiar nada»), con la 3.8 (dos firmas) y con la 3.6 («Con las dos firmas, Control Interno registra la suscripción»). Contenido:
  - la píldora «En firmas (dependencia)»;
  - el aviso de la app (`frontend/src/features/planes/Oficio.tsx:372-378`): «Validado por Control Interno: en firmas (dependencia). La dependencia imprime el PM_01 (Exportar formato) y recoge la firma del ordenador del gasto (el secretario de la dependencia) y la del Alcalde (representante legal) y carga aquí el PDF firmado. Después Control Interno registra la suscripción.»;
  - el rótulo «Solo consulta: la firma la trae la dependencia».
- **Tapado en la 3.9:**
  - A 1280x600 no hay nada tapado: el aviso termina en y≈748 y el subtítulo empieza en y≈778.
  - En el iPhone el subtítulo tapa las últimas líneas del aviso. Lo resaltado (la barra con «Exportar formato») se ve completo.
- **3.7:** dos avisos emergentes de la app, «Formulación validada: la dependencia ya puede subirla al SIA Contralorías», arriba a la derecha. No tapan lo que se pulsa.
- **1.7:** la lámina se ve entera y el subtítulo está abajo.
- **5.3 y 5.4** (1280x600): el diagrama, los cuatro interruptores y los cuatro candados se ven completos, sin choque con el subtítulo.

### Observaciones bajas (no bloquean)

- **O-1, el aviso de la 3.9 dice «Ordenador del gasto: sin indicar».** La semilla trae `ordenador_gasto: ''` (`frontend/src/datos/demo/planes-semilla.ts:251`). Es fiel a la app, pero ante DATIC se lee como un dato pendiente. Si se quiere, se corrige en la semilla o en `AJUSTES_DEMO`, con un nombre genérico de ejemplo.
- **O-2, en la 3.7 la app dice «ya puede subirla al SIA Contralorías»** mientras la voz de la 3.8 habla de imprimir y firmar. No se contradicen (son pasos distintos del mismo flujo), pero el orden puede hacer dudar al público. Ya lo anotó el constructor.
- **O-3, en el iPhone el subtítulo tapa el final del aviso de la 3.9** (ver «Tapado en la 3.9»). La demo se presenta en portátil.
