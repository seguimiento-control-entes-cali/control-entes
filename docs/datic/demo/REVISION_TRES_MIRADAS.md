# Revisión de la demo DATIC con tres miradas (9-dic-2026)

Revisor y validador independiente. **No construí la demo y no edité sus archivos.** Rama revisada: `feat/demo-datic-construccion`,
commit 45904ab. Armado probado: `Demo_DATIC_Control_de_Entes_3.0.html`, SHA-256 2b09f57309ecc96a… (igual al indicado en el encargo,
comprobado con `sha256sum`).

Pedido de Erika (9-dic, madrugada): que no se vea cortada en la pantalla del portátil, y que quede muy claro qué hace cada rol
(dependencia, Control Interno, Despacho), mirado por un ingeniero de DATIC, por un espectador de otra secretaría y por un experto en
Control Interno y planes de mejoramiento.

## Cómo se midió

- Herramienta: copia de `scratchpad\cdp\dispositivos.mjs` del constructor, **sin modificar el original**, con tres agregados:
  los 5 tamaños de ventana pedidos, la página servida por HTTP en un puerto propio (5291-5293, no el 5190) y tres comprobaciones
  nuevas: «lámina más alta que la pantalla», «lámina debajo del subtítulo» y «barra de desplazamiento visible». Letra pequeña
  marcada en escritorio bajo 15 px. Edge sin ventana (emulación de Chromium por CDP), modo `?silencio=1`.
- Un solo Edge a la vez, cerrado con todo su árbol al terminar cada tamaño. Comprobado al final: 0 procesos `msedge` con los puertos
  9371-9374 y 0 procesos `node` de la medición.
- Cada frase se mide al terminar (gancho `window.TG_MEDIR` del motor) y se toma una captura. Las 64 frases corrieron en los 5 tamaños,
  con `[demo] FIN`, 0 elementos no encontrados y 0 excepciones (registros en `revision3\todo.log`, `todo2.log`, `todo3.log`).
  La corrida de 1536x730 falló una vez porque Edge no arrancó a tiempo (poca memoria libre, 0,25 GB); se repitió y pasó.
- Las capturas por frase y tamaño están en `revision3\med\<tamaño>\` y las de los problemas, con nombre explicativo, en
  `revision3\capturas\`.
- La propuesta de CSS se probó inyectándola en una copia (`herr\demo_prop.html`; el CSS en `herr\propuesta.css`) y repitiendo la
  medición completa en 1280x600, 1280x720 y 1366x657 (`revision3\med_prop\`).

## 1. Pantalla cortada

### 1.1 Resumen por tamaño (64 frases cada uno)

| Tamaño (ventana visible) | Lámina más alta o debajo del subtítulo | Elementos fuera de pantalla | Lo último que apareció queda tapado | Con la propuesta CSS |
|---|---|---|---|---|
| 1280x600 (portátil de Erika, navegador abierto) | 5.2, 5.3, 5.4, 7.0 (+5.7a roza) | 18 (5.3 y 5.4: los 4 interruptores) | 5.3, 5.4, 5.7a, 7.0 | **0 / 0 / 0** |
| 1280x720 (F11) | 5.3, 5.4 | 0 | 5.3, 5.4 | **0 / 0 / 0** |
| 1366x657 | 5.2, 5.3, 5.4, 5.7a, 7.0 | 0 | 5.3, 5.4, 5.7a, 7.0 | **0 / 0 / 0** |
| 1536x730 | 5.3, 5.4 | 0 | 5.3, 5.4 | no medido (mismo caso que 1280x720) |
| 1920x960 | ninguno | 0 | ninguno | no hace falta |

En los cinco tamaños: 0 subtítulos de más de 3 líneas. El constructor solo había probado 1366x768 y 390x844; con el navegador abierto
la pantalla real es más baja y ahí aparece el corte.

### 1.2 Problemas, frase por frase

| Tamaño | Frase | Qué se corta | Corrección propuesta | Captura |
|---|---|---|---|---|
| 1280x600, 1366x657 | **5.4** «Cuatro candados…» (`guion-datic.js:436`) | **Los cuatro candados quedan detrás del subtítulo justo cuando la voz los nombra.** A 1280x600 la lámina mide 593 px y va de 24 a 617 en una ventana de 600. | `datic.css`, después de la línea 260 (bloque «Diagrama 2 compacto», `:244-260`): en pantallas de poco alto, ocultar las versiones `.arq2 .tec` (siguen en el diagrama 1, en el 3 y en el expediente) y compactar los interruptores. Ver §1.3. | `1280x600_5.4_candados_tapados.jpg`, `1366x657_5.4_candados_tapados.jpg` |
| 1280x600 a 1536x730 | **5.3** «…se conecta por grupos, con un interruptor» (`:433`) | Los 4 interruptores (Lectura, Requerimientos, Planes, Sistema y cuentas) quedan debajo del subtítulo o fuera de la pantalla (a 1280x600, de y=550 a y=617). Son justo lo que la voz nombra. | La misma de la 5.4. | `1280x600_5.3_interruptores_cortados.jpg`, `1280x720_5.4.jpg`, `1536x730_5.4.jpg` |
| 1280x600 | 5.2 (`:420`) | La lámina es más alta que la pantalla (de 24 a 617). | La misma. | — |
| 1280x600, 1366x657 | **7.0** «Cómo se entrega» (`:521`) | La fila de abajo («Aplicación construida», «Manuales y expediente», «Transferencia de conocimiento», con sus marcas EXISTE HOY / PLAN) queda detrás del subtítulo. | `datic.css`, junto a `:235-237` (`.entrega`): en poco alto, menos relleno e ícono más pequeño en `.entrega .tj`, y menos margen en `h3` y `.lead`. | `1280x600_7.0_entrega_tapada.jpg`, `1366x657_7.0_entrega_tapada.jpg` |
| 1280x600, 1366x657 | 5.7a (`:460`) | La nota «4 de 5 corridas cumplieron; una atípica…» roza el borde del subtítulo (476-493 frente a 491). | Se arregla con el menor margen de `h3` y `.lead`. | `1280x600_5.7a_nota_roza_subtitulo.jpg` |
| Todos | Rótulo de arriba (1.6, 1.8, 2.x, 3.x, 4.x) | La palabra pequeña del rótulo mide **11 px** (`extra.css:132`) y el texto 15 px (`:133`): proyectado, la palabra pequeña no se lee. | `extra.css:132` → 13 px; `:133` → 16 px. **Ojo:** con letra más grande, los rótulos largos tapan más (en 1280 el de la 3.9 llega hasta el logo). Por eso, a la vez, acortar los rótulos largos a ≤ 45 caracteres: 3.9 (`guion:339`) y 4.5 (`guion:372`). | `PROPUESTA` no incluida; ver `1280x600_3.9_…` |
| 1280x600, 1366x657 | Rótulo en pantallas de la app (2.1, 3.5, 3.8, 3.9) | El rótulo (`extra.css:126`, `top:14px; right:380px`) tapa el título de la página de la app («Planes de mejoramiento», «Requerimientos») y en 2.1 se monta sobre la cabecera de la ventana «Nuevo requerimiento». | Aceptable porque el rótulo nombra la pantalla; se reduce con rótulos más cortos. | `1280x600_3.8_rotulo_tapa_titulo.jpg`, `1280x600_2.1_ventana_y_rotulo.jpg` |
| 1280x600, 1366x657 | 2.1-2.3 (ventana «Nuevo requerimiento») | La ventana de la app mide 652 px y tiene barra de desplazamiento; el botón «Guardar» queda detrás del subtítulo. El motor igual lo pulsa (2.4 sube el subtítulo, `guion:245-246`). | Sin cambio obligatorio; el espectador no ve el «Guardar» que se pulsa. | `1280x600_2.1_ventana_y_rotulo.jpg` |
| 1280x600 | 1.14 «Así lo ve el enlace…» | El halo marca el menú entero (`aside nav`, `guion:210`) y su parte de abajo queda detrás del subtítulo. El menú de la app tiene su propia barra de desplazamiento en todas las frases a 1280x600 (es de la app, no de la demo). | Bajo. Se puede marcar solo la parte de arriba del menú. | `1280x600_1.14_menu_bajo_subtitulo.jpg` |
| Todos | 0b.2-0b.6 (papel «OFICIO») y 5.6b | «OFICIO» y el título de la base («PostgreSQL · 26 tablas…», `.base-t`) en 14 px. | Bajo: subir a 16 px como el resto (regla de 16 px del constructor, `datic.css:242`). | — |

### 1.3 CSS propuesto (probado)

Para `datic.css`, al final del bloque «Diagrama 2 compacto» (después de `:260`), y para `extra.css:132-133`:

```css
/* Portátil con poco alto (1280x600 con el navegador abierto, 1280x720 en F11, 1366x657) */
@media (min-width:761px) and (max-height:760px){
  #tg-lam .arq2 .tec{display:none}
  #tg-lam .arq2 .grupos .tj{padding:4px 12px}
  #tg-lam .entrega .tj{padding:12px 18px}
  #tg-lam .entrega .tj i.fa-solid{font-size:20px;margin-bottom:4px}
  #tg-lam h3{margin:6px 0 12px}
  #tg-lam .lead{margin:-4px 0 12px}
}
#tg-rotulo small{font-size:13px}
#tg-rotulo b{font-size:16px}
```

Resultado medido con este CSS (las 64 frases, otra vez): **0 láminas debajo del subtítulo, 0 elementos fuera de pantalla y 0
«lo último que apareció queda tapado»** en 1280x600, 1280x720 y 1366x657 (antes: 39, 8 y 28 elementos debajo del subtítulo).
Capturas: `PROPUESTA_1366x657_5.4.jpg` y `PROPUESTA_1366x657_7.0.jpg`; también `med_prop\d1280x600\045_5.4.jpg`. En 1920x960 la
regla no se activa (alto > 760). El constructor decide si prefiere otra forma (por ejemplo, conservar las versiones y bajar el
subtítulo solo en ese capítulo); lo que importa es que en 1280x600 los candados y los interruptores se vean mientras la voz los nombra.

Límite: es emulación de Chromium en Edge sin ventana; la escala real del 150 % de Windows y la barra del navegador de Erika
**por verificar** en su portátil, con F11 y sin F11.

## 2. Claridad de los roles: tres miradas

Las citas de la demo son de `docs/datic/demo/fuente/guion-datic.js` en la rama `feat/demo-datic-construccion`, commit 45904ab
(en adelante `guion:línea`). Las palabras se contaron con un script (Node). A ~312 ms por palabra (el valor que usa
`tiempo.mjs` del constructor), cada palabra suma unos 0,3 s.

### 2.3 Mirada del experto (va primero por ser la más importante) en Control Interno y planes de mejoramiento (la más importante)

Lo que la demo dice **bien**:
- 3.1 (`guion:274`): «La dependencia formula y cumple su plan; Control Interno hace el seguimiento, sin aprobar ni refrendar.» y la lámina
  tacha «Aprueba» y «Refrenda» (`guion:277`). Coincide con la Ley 87 de 1993, art. 12, parágrafo (según la cita del guion; el texto
  de la ley no se leyó en esta tarea).
- 3.4-3.5 (`guion:292`, `:306`): la dependencia envía; Control Interno «lo valida o lo devuelve para corregirlo». Correcto.
- 3.7 (`guion:321`): «Lee el análisis, sin cambiarlo». Correcto, y la base lo impone: `supabase/40_suscribir_y_autovalidacion.sql:152-153`
  («El análisis de causa lo formula la dependencia; Control Interno lo valida o lo devuelve»).
- 3.8 (`guion:328`): el plan **vuelve a la dependencia** y lo firman el secretario y el alcalde. Ya no dice «suscrito» directo ni pone
  al Despacho a firmar. Bien.
- 1.16 y su lámina (`guion:217-219`): Control Interno «no registra ni cierra: vigila y escala». Coincide con
  `frontend/src/features/requerimientos/comun.tsx:81-83` (registran admin y enlace; cierran admin, secretario y enlace; escala también
  control_interno).
- 2.1 y 2.5 (`guion:227`, `:251`): el enlace registra y para cerrar se exige el radicado de salida de ORFEO y el PDF. Bien.
- 1.12 (`guion:198`): Despacho y Control Interno ven toda la Administración; una secretaría, solo lo suyo. Bien.

Lo que **falta o confunde** (en orden de gravedad):

| # | Frase / lugar | Qué pasa | Por qué confunde | Propuesta |
|---|---|---|---|---|
| E1 | 3.8 (`guion:328`) | No dice en qué formato ni que las firmas se consiguen en papel, ni qué pasa después. | El público oye «lo imprime para la firma» y no sabe qué imprime, ni quién cierra el ciclo. Además, en pantalla aparece el aviso real de la app «Formulación validada: la dependencia ya puede subirla al SIA Contralorías» (captura 3.8), que habla de SIA y no de firmas. | Voz (28 palabras, +6): «Todo validado: el plan vuelve a la dependencia, que lo imprime en el formato de la Contraloría y consigue dos firmas: la del secretario y la del alcalde.» Se conserva el rótulo «Vuelve a la dependencia para la firma». (No se dice «PM_01» en voz: ya está en la lámina 1.9.) |
| E2 | 3.6 (`guion:314`) | Está ANTES de la validación (3.7) y de la vuelta a la dependencia (3.8). Dice «el plan no puede darse por suscrito» sin decir quién registra la suscripción. | El orden lógico es: Control Interno valida → la dependencia imprime y consigue firmas → se registra la suscripción. Con la 3.6 antes, el espectador oye «suscrito» antes de saber que hay firmas, y puede creer que la app «suscribe» sola. | Mover la 3.6 para DESPUÉS de la 3.8 (es solo una lámina, `guion:315-319`; no depende de la pantalla) y decir (21 palabras, +2): «Con las dos firmas, Control Interno registra la suscripción; sin todo validado, la pantalla y la base de datos lo impiden.» El título de la lámina pasa de «Sin todo validado, <em>no se suscribe</em>» a «Sin todo validado, <em>no se registra la suscripción</em>». |
| E3 | Comentario `guion:300-302` | Dice «Control Interno no registra la firma». | Contradice lo decidido por Erika (pedido de esta revisión: Control Interno «registra la suscripción y las prórrogas que concede la Contraloría») y el dictamen citado en CLAUDE.md («la dependencia carga el PDF firmado y Control Interno registra»). Es solo un comentario, pero el próximo agente lo puede tomar como regla. | Cambiar a: «Control Interno registra la suscripción (nombre y cargo de quienes firmaron); la demo no abre esa ventana porque el diseño del 43 va a cambiar (un solo firmante).» |
| E4 | 3.1, lámina (`guion:276-277`) | La tarjeta de la dependencia dice «Formula y cumple su plan.» y la de Control Interno «Hace el seguimiento: revisa y valida.» | En ninguna parte de la demo se dice que la dependencia **reporta los avances** ni que Control Interno **los revisa**, ni que registra suscripción y prórrogas. Un jefe de otra secretaría sale sin saber quién reporta el avance. | Sin cambiar la voz (no suma tiempo): dependencia «Formula el plan, lo cumple, reporta los avances, lo imprime y consigue las firmas.»; Control Interno «Valida o devuelve la formulación, revisa los avances y registra la suscripción y las prórrogas que concede la Contraloría.» |
| E5 | 3.1, lámina | El Super administrador no aparece en planes. | Ver un «Super administrador» en la 1.12 que «ve toda la Administración» hace pensar que puede hacer todo. Erika decidió que NO reporta avances ni cambia causa o acciones y que nadie valida lo que él mismo envió (CLAUDE.md, decisiones del 5-dic; la base lo impone en el 40, `40_…sql:152-153` para causa). | Agregar una tercera tarjeta pequeña en la lámina 3.1 (pasa de `g2` a `g3`): «Super administrador · Respaldo técnico: no formula, no reporta avances y nunca valida lo que él mismo envió.» Solo visual. |
| E6 | 1.9, lámina (`guion:187`) | «Contraloría General de la República · Planes · Formularios 14 y 14.1.» | Para la CGR el plan se registra en SIRECI y **no hay formato en papel** (pedido de Erika; CLAUDE.md: «CGR: no hay formato oficial imprimible (se suscribe en SIRECI/SIMEJORA)»). «Formularios 14 y 14.1» suena a papel y choca con la 3.8 («lo imprime»). | «Planes · se registran en SIRECI (sin formato en papel).» |
| E7 | 3.9 (`guion:336`, rótulo `:339`) | «El Despacho del Alcalde consulta el plan: lo ve todo, sin cambiar nada.» | Un segundo antes (3.8) se dijo que el **alcalde firma**. El espectador se pregunta: ¿entonces el Despacho no hace nada con la firma? Falta decir que el Despacho no imprime ni tramita la firma: la trae la dependencia. | Sin tocar la voz, cambiar el rótulo a «Solo consulta: no imprime ni tramita la firma» (más corto que el actual, que además tapa el título de la pantalla, ver §1). |
| E8 | Pantalla de la 3.9 (app real, captura `033_3.9.jpg`) | El plan está «En formulación» y a la vez muestra «FECHA DE SUSCRIPCIÓN 14/12/2026». | Para el experto es una contradicción visible: un plan en formulación no tiene aún fecha de suscripción. Viene de la semilla de datos: `frontend/src/datos/demo/planes-semilla.ts:260-261` (`fecha_suscripcion: dia(5)` con `estado: 'formulacion'`, plan pm-demo-3). | Corregir la semilla de la demo (sin fecha de suscripción mientras esté en formulación) o, si no da el tiempo, que la marca de la 3.9 no se quede en ese bloque. Es un cambio en la app de demostración, no en la voz. |
| E9 | 3.8, pantalla | La acción del hallazgo sigue con la etiqueta «Plan en formulación» y el botón visible es «Anotar que ya se subió al SIA». | No es un error (el plan sigue en formulación hasta registrar la suscripción), pero sin la frase E2 el espectador ve «validado» y «en formulación» a la vez. | Se resuelve con E1 y E2; no hace falta tocar la app. |

Nota sobre la palabra «ordenador del gasto»: la voz actual dice «la firma del secretario, ordenador del gasto» (`guion:328`).
CLAUDE.md advierte no afirmar que «todos los secretarios son ordenadores del gasto» porque el decreto de delegación de Cali está
por verificar. La propuesta E1 dice «la del secretario y la del alcalde» y evita el riesgo. Si Erika prefiere conservar «ordenador del
gasto», que quede como en el pedido: «el secretario (ordenador del gasto)», sin generalizar.

### 2.1 Mirada del ingeniero de DATIC

Se entiende bien: la arquitectura en tres diagramas (5.1-5.6b), la regla en dos capas (3.6), la cadena de auditoría que se rompe en
vivo (4.1-4.3), el registro cerrado con su prueba (4.7) y los cuatro pedidos (7.1-7.5). Lo que pide a DATIC está claro.

Afirmaciones técnicas que un ingeniero puede objetar:

| # | Frase | Problema | Fuente | Propuesta |
|---|---|---|---|---|
| D1 | 1.11 (`guion:191`) «en la app real, la base aplica cada regla.» | Exagera: hay reglas que solo aplica la pantalla (p. ej. la fecha límite se calcula en el navegador, `guion:237`, `dias-habiles.ts:75-83` según el comentario; y el control de 40 palabras del PM_01 no existe, CLAUDE.md). Hallazgos abiertos H-3/H-4 (CLAUDE.md, B-36 p2) muestran reglas que la base aún no cierra. | `guion:191`; CLAUDE.md | «Son datos de ejemplo; en la app real, la base de datos aplica los permisos.» (15 palabras, +2) |
| D2 | 5.6b (`guion:453`) «Veintiséis tablas…, todas con permisos por fila, auditoría y copia diaria.» | «todas con … auditoría» no es cierto: en el repositorio hay 21 disparadores `trg_audit_*` de tablas (más 2 de inmutabilidad) para 27 tablas; algunas tablas no se auditan, y SEGURIDAD.md:46 dice que la auditoría «no registra descargas ni cambios de `config`». | `grep "create trigger trg_audit_" supabase/[0-9]*.sql` (23 nombres, 2 son `trg_audit_immutable*`); `docs/datic/SEGURIDAD.md:46` | «Veintiséis tablas en producción, todas con permisos por fila, y una copia completa diaria.» (14 palabras, +1) |
| D3 | 5.7a voz (`guion:460`) «y respuesta en menos de un segundo» + título `:466` «en menos de un segundo» + tarjeta `:469` «segundos (p95, como máximo)» | La misma lámina muestra 80 usuarios con p95 ≤ 1,07 s (`:470`): más de un segundo. Y «p95, como máximo» mezcla dos ideas: el p95 no es el máximo. Un ingeniero lo nota en segundos. | `guion:466-471` | Voz: «Base de prueba en la nube: doscientos cuarenta usuarios simulados a la vez, muy por debajo de la meta de dos segundos.» (22 palabras, +2). Título: «240 usuarios a la vez, <em>muy por debajo de la meta de 2 s</em>». Tarjeta: «segundos: 95 de cada 100 respuestas, en la pantalla más lenta». Cifras sin cambio. |
| D4 | 4.1 (`guion:345`) «Cada cambio queda en una auditoría encadenada» | Igual que D2: no registra cambios de `config` ni descargas. | `SEGURIDAD.md:46` | Prioridad baja. Si se toca: «Cada cambio de datos queda…» (+2 palabras). |
| D5 | 5.4 (`guion:436`) «identidad verificada» | Está construida (`backend/src/control_entes/core/auth_config.py:22`, modos `jwks`) pero en la preproducción de Render el modo es `apagado` (rechaza todo token, `auth_config.py:6`; CLAUDE.md, «CE_AUTH_MODO apagado»). La lámina lo pone en «Mañana», así que no es falso; solo conviene tener la respuesta lista si DATIC pregunta. | `auth_config.py:6, :22` | Sin cambio de voz. Agregar la respuesta a PREGUNTAS_PREVISTAS_DATIC.md. |
| D6 | 5.7a, lámina | La prueba de 240 usuarios corrió con el backend en el equipo de GitHub Actions contra la base de prueba en la nube, no en Render (CLAUDE.md, B-44 parte 1: «backend en el runner de GitHub»). La lámina dice «Prueba en la nube · base de prueba», que es exacto. | CLAUDE.md | Sin cambio; tener la respuesta lista. |

### 2.2 Mirada del espectador de otra secretaría

Lo que entiende bien: la pregunta del lunes (1.4), quién vigila (0.1), cómo era antes (1.1-1.2), que ORFEO tramita y la app vigila
(1.9), que su secretaría solo ve lo suyo (1.12, 1.15), el ejemplo del requerimiento de punta a punta (2.1-2.6) y la cadena que se rompe.

Lo que lo confunde:

| # | Dónde | Qué confunde | Propuesta (sin sumar voz) |
|---|---|---|---|
| S1 | «enlace» (1.12 `guion:202`, 1.14 `:209`) | No se explica qué es un enlace. Un jefe de otra secretaría puede no saber que es la persona que su secretaría designa para este trabajo. | En la lámina 1.12, bajo «Enlace», una línea pequeña: «persona designada por la secretaría». Igual bajo «Secretario(a)»: «jefe de la dependencia». |
| S2 | «suscrito», «suscripción» (3.6) | Palabra técnica sin explicar. | Con E2 queda «Con las dos firmas, Control Interno registra la suscripción»: la palabra llega pegada a «firmas» y se entiende. |
| S3 | «p95» (5.7a, 5.7b) | Sigla de estadística. | Ver D3: «95 de cada 100 respuestas». En 5.7b se puede dejar «p95» porque el título ya explica «antes y después». |
| S4 | 1.16 dentro del capítulo «Con los ojos del enlace» | Se habla de Control Interno mientras el rótulo de capítulo dice «enlace». | Aceptable; la lámina tiene el título «Control Interno». Sin cambio. |
| S5 | 3.8-3.9 | Ver E7: «el alcalde firma» y «el Despacho solo consulta» parecen contradecirse. | Rótulo de la 3.9 (E7). |
| S6 | Código en la 3.6 (`raise exception …`, `${n}`) | Para el espectador es ilegible. | Aceptable: el título dice «Regla en dos capas» y está pensado para DATIC. Sin cambio. |

### 2.4 Balance de duración de las propuestas de voz

| Frase | Antes (palabras) | Después | Diferencia |
|---|---|---|---|
| 3.8 (E1) | 22 | 28 | +6 |
| 3.6 (E2, movida) | 19 | 21 | +2 |
| 1.11 (D1) | 13 | 15 | +2 |
| 5.6b (D2) | 13 | 14 | +1 |
| 5.7a (D3) | 20 | 22 | +2 |
| 0b.6 (compensación) | 22 | 17 | −5 |
| **Total** | | | **+8 palabras ≈ +2,5 s** |

Compensación propuesta para que la duración no crezca: 0b.6 (`guion:65`) «Por eso, en la transformación digital de la Alcaldía, este
proceso debía pasar del papel a una pantalla que responde en segundos.» → «Por eso, en la transformación digital de la Alcaldía, este
proceso pasó del papel a una pantalla.» (la lámina ya dice «En segundos», `guion:76`). Si hace falta más, D1 y D2 son opcionales (su
riesgo es bajo). Con E1+E2+0b.6 solamente: +3 palabras ≈ +1 s. La duración total con voz no se pudo medir en esta revisión (Edge sin
ventana no tiene la voz Salome): **por verificar** con una pasada con voz, meta de 6:00 a 6:45.
No se cambió ninguna cifra, ni el crédito a Erika (7.7-7.8b), ni se usa «tiempo real».

## 3. Veredicto

**La demo NO está lista todavía, pero le falta poco y nada es de fondo.** Corre completa en los 5 tamaños sin errores. Lo que falta:

1. En el portátil de Erika con el navegador abierto (1280x600) y en uno común (1366x657), el diagrama 2 esconde los **cuatro
   candados y los interruptores justo cuando la voz los nombra**, y la lámina de entrega tapa su fila de abajo. Es lo que Erika vio
   «cortado». Tiene arreglo probado (§1.3).
2. En planes de mejoramiento la demo dice lo esencial bien (la dependencia formula, Control Interno valida o devuelve sin aprobar ni
   refrendar, vuelve a la dependencia para dos firmas), pero **no cierra el ciclo**: no dice quién registra la suscripción, no dice que
   la dependencia reporta los avances, cuenta la regla de la suscripción antes de la validación y llama «Formularios 14 y 14.1» a lo de
   la Contraloría General de la República, que se registra en SIRECI.

### Correcciones en orden de prioridad

| # | Corrección | Dónde | Cambia la voz | Tiempo |
|---|---|---|---|---|
| 1 | CSS de poco alto: diagrama 2 (5.2-5.4), entrega (7.0) y 5.7a | `datic.css` después de `:260` (§1.3) | No | 0 |
| 2 | Mover la 3.6 después de la 3.8 y decir quién registra la suscripción (E2) | `guion-datic.js:314-320` | Sí | +2 palabras |
| 3 | 3.8 con formato de la Contraloría y «dos firmas» (E1) | `guion-datic.js:328` | Sí | +6 palabras |
| 4 | Compensar en 0b.6 | `guion-datic.js:65` | Sí | −5 palabras |
| 5 | Lámina 3.1: avances, suscripción, prórrogas y tarjeta del Super administrador (E4, E5) | `guion-datic.js:275-278` | No | 0 |
| 6 | Lámina 1.9: CGR «se registran en SIRECI (sin formato en papel)» (E6) | `guion-datic.js:187` | No | 0 |
| 7 | Rótulo 3.9: «Solo consulta: no imprime ni tramita la firma» (E7) | `guion-datic.js:339` | No | 0 |
| 8 | 5.7a: «muy por debajo de la meta de dos segundos» y quitar «p95, como máximo» (D3) | `guion-datic.js:460`, `:466`, `:469` | Sí | +2 palabras |
| 9 | Semilla: plan en formulación sin fecha de suscripción (E8) | `frontend/src/datos/demo/planes-semilla.ts:260` | No | 0 |
| 10 | Letra del rótulo 11→13 px y 15→16 px, y rótulos largos acortados (3.9, 4.5) | `extra.css:132-133`; `guion-datic.js:339`, `:372` | No | 0 |
| 11 | 1.11 «la base de datos aplica los permisos» (D1) y 5.6b sin «auditoría» (D2) | `guion-datic.js:191`, `:453` | Sí | +3 palabras |
| 12 | Lámina 1.12: una línea bajo «Enlace» y «Secretario(a)» (S1) | `guion-datic.js:202` | No | 0 |
| 13 | Comentario «Control Interno no registra la firma» (E3) | `guion-datic.js:300-302` | No (comentario) | 0 |
| 14 | «OFICIO» y `.base-t` a 16 px | `datic.css` | No | 0 |

Con 1-7 la demo queda lista en pantalla y en roles. Con todo (1-14): +8 palabras ≈ +2,5 s, dentro de la meta de 6:00 a 6:45 si la
duración actual está en ese rango (la duración con voz **no se midió** aquí: Edge sin ventana no tiene la voz Salome; **por verificar**
con una pasada con voz después de las correcciones).

Después de que el constructor aplique las correcciones, otro agente debe repetir esta medición (las herramientas están en
`revision3\herr\`: `todo.sh`, `todo3.sh`, `medir_rev3.mjs`, `servir.mjs`, `resumir.cjs`) y una pasada con voz en el portátil de Erika.

### Lo que no se verificó
- El texto de la Ley 87 de 1993 y de las resoluciones de las contralorías: no se leyó en esta tarea; se usan las citas del guion y de
  CLAUDE.md.
- La pantalla real del portátil de Erika (escala de Windows, barra del navegador): por verificar en su equipo.
- La duración con voz.
