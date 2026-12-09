# Ritmo de la demo DATIC: revisión de dirección audiovisual

Revisor: agente director de presentaciones (solo lectura). Fecha: 8-dic-2026, noche.
Pendiente de que otra persona lo valide: este informe no se aprueba a sí mismo.

**Versión revisada:** rama `feat/demo-datic-construccion`, commit **65359ff** («demo DATIC más ágil: voz 1,2, pausas 200 ms,
esperas que siguen a la voz, 44 frases recortadas»), con `guion-datic.js` y `motor.js` leídos completos en esa versión.
Comprobé que la carpeta local y `origin` están en el mismo commit, así que no hizo falta `git pull`.
Las capturas de `pasada_final\` (versión anterior, voz a 1,0) solo sirven para ver el estilo visual.
**No vi la demo andando** en http://127.0.0.1:5190: el servidor responde 200, pero no la reproduje con voz. Todo lo
que dependa de verla con Salome queda **«por verificar»**.

---

## 1. Veredicto en 5 líneas

1. El contenido es bueno y ya no sobra texto. Lo que aburre es la **forma**: todas las frases duran casi lo mismo (3-5 s), con la misma pausa de 200 ms y la misma caja de subtítulos. Suena como un metrónomo.
2. En los últimos ~2:20 (capítulos 5, 6, entrega y 7) solo hay láminas, sin la app. Una de cada dos repite el mismo molde: rótulo pequeño, título y tarjetas que aparecen. El ingeniero de DATIC deja de ver el producto justo al final.
3. El recorte de voz creó **silencios nuevos** donde la app trabaja: 3.3, 4.5, 2.1, 3.4, 3.7 y 2.4. La voz termina y la pantalla sigue escribiendo o haciendo clic entre 2 y 6 s. Además, en la 1.6 el «Reproducir» del tablero casi no se alcanza a ver.
4. Lo que engancha: la app que se «abre» en la 1.6, la fecha que se calcula sola (2.3), la cadena que se rompe (4.1-4.3), los diagramas que se arman (5.2-5.4) y las cifras de carga (5.7). Esos momentos necesitan más contraste y una pausa a propósito. Hoy pasan con el mismo ritmo que todo lo demás.
5. La apertura arranca con contexto general («transformación digital», normas) antes de plantear el problema. El cierre termina en una lista de pedidos («Cuarta: …») y no vuelve a la pregunta del lunes. Recomiendo empezar con la pregunta y cerrar volviendo a ella.

---

## 2. Duración

### Medida (pasada anterior, voz a 1,0)
- Fuente: `pasada_final\frases_con_tiempos.txt`. La última frase (7.8b) empieza a las **9:06** y dura unos 12 s. Total: **≈ 9:18**, con 68 frases y 1015 palabras.
- Esperas escritas en el guion (`a.espera`): suman **≈ 23,9 s** nominales. Son 0b.6 500, 0.4 500, 1.2 2600, 1.6 150 + 5000 + 1200, 2.3 300, 2.4 1800, 2.6 900, 3.2 1400, 3.4 600 + 500, 3.5 900, 3.7 1800 + 900 + 600, 5.1 500, 5.1b 900, 5.3 600, 5.6b 400 y 7.1 1800 (ms).
- Hay también esperas fijas dentro del motor: cada `clic` ≈ 1,4-1,8 s (movimiento del cursor 450-900 ms + 250 + 400, `motor.js:471, :582-587`); `escribir` a 32 ms por letra (`motor.js:162`); `cortina` con un mínimo de 1300 ms + 500 ms al salir (`motor.js:562-563`).

### Estimada (versión actual 65359ff, voz a 1,2: por verificar con Salome)
- Voz: 898 palabras × 0,312 s ≈ **4:40**.
- Pausas entre frases: 68 × 200 ms ≈ 0:14.
- Silencios porque la acción dura más que la voz (mi cálculo con los tiempos del motor): unos **0:30-0:35**. Los peores: 3.3 ≈ 6 s, 4.5 ≈ 5 s, 2.1 ≈ 4 s, 3.4 ≈ 3,5 s, 3.7 ≈ 3 s, 2.4 ≈ 2,5 s, 1.6 ≈ 2 s.
- Cuatro cortinas de cambio de perfil (antes de 1.14, 3.5, 3.9 y 4.1), cada una de ≈ 4-5 s sin voz: ≈ 0:18.
- **Total estimado: ≈ 6:00-6:15.** El constructor estimó 5:57 (mensaje del commit 65359ff). Las dos cifras están **por verificar** con una pasada real.

### Duración objetivo
- **Entre 6:00 y 6:45.** Con el texto actual la demo ya cae en ese rango, así que **no hay que alargarla para llegar a 6:30-7:30**.
- Sí conviene gastar 10-15 s en tres «respiros» a propósito (ver §4) y recuperar los 25-30 s de silencios involuntarios acelerando las acciones.
- El problema ya no es cuánto dura, sino que **todo suena y se ve igual**.

---

## 3. Tabla frase por frase (solo las que cambian)

«Sin cambio» = el texto se queda; cambia solo la pantalla o la posición. Las cifras son las del guion, sin tocarlas.

| id | Texto actual (guion-datic.js 65359ff) | Texto propuesto | Qué debe pasar en pantalla |
|---|---|---|---|
| **1.4 → abre la demo** | «Y la pregunta de cada lunes: ¿qué vence esta semana, y quién responde?» (:146) | «¿Qué vence esta semana, y quién debe responder? Esa es la pregunta de cada lunes en la Alcaldía.» | **Primera imagen de la demo.** Fondo negro y la pregunta enorme (la misma lámina `.pregunta`, :147). Debajo, tres fechas de la hoja ilustrativa (`HOJA`, :30-36) que se ponen rojas una tras otra. Sin caja de subtítulos: el texto ya está en pantalla. |
| 0.1 + 0.2 (se funden) | «Cada semana, la Alcaldía de Cali recibe preguntas de quienes la vigilan.» (:115) / «La Contraloría, la Procuraduría, la Personería. Cada pregunta trae un plazo.» (:118) | «Llegan de quienes la vigilan: la Contraloría, la Procuraduría, la Personería. Y cada pregunta trae un plazo.» | Los tres organismos entran **uno por uno, al mismo tiempo que se nombran** (hoy salen cada 700 ms con `verTodo`, :124). Con «plazo», el reloj de «15 días hábiles» crece y late una vez. |
| 0b.1 → se funde en 0b.6 | «La Alcaldía avanza en su transformación digital, y este proceso es clave.» (:48) | (se dice dentro de la 0b.6) | El rótulo «Transformación digital · Decreto 767 de 2022…» (:50) pasa a la 0b.6. |
| 0b.2 | «El alcalde dirige el gasto y la contratación con sus secretarios; responder bien a los controles protege esa gestión.» (:52) | «El alcalde dirige el gasto y la contratación con sus secretarios: responder bien protege esa gestión.» | **Algo nuevo en cada frase del bloque 0b.** Hoy el mismo oficio queda quieto ≈ 25 s y la mitad derecha está vacía (captura 005). Aquí: un sello de «Ordenación del gasto» cae sobre el oficio. |
| 0b.3 | Sin cambio (:55) | Sin cambio | Una flecha sale de «Hallazgo escrito» hacia una etiqueta «Dependencia responsable» que aparece a la derecha. |
| 0b.4 | Sin cambio (:58) | Sin cambio | Se queda lo que ya existe («Plazo vencido» en rojo, :59). Se agrega una sacudida corta del papel: es el único golpe rojo del bloque. |
| 0b.5 | Sin cambio (:62) | Sin cambio | Junto al oficio aparece un medidor de «efectividad» que se llena (ilustrativo, sin cifra). |
| 0b.6 | «Por eso este proceso debía pasar del papel a una pantalla que responde en segundos.» (:65) | «Por eso, en la transformación digital de la Alcaldía, este proceso debía pasar del papel a una pantalla que responde en segundos.» | Papel → flecha → pantalla con semáforo (ya existe, :66). Que la transformación sea **rápida** (≤ 400 ms) y caiga con la palabra «pantalla». |
| 0.4 → **pasa al cierre** | «Así dejamos de perseguir los plazos y empezamos a verlos venir.» (:126) | Sin cambio de texto; **se mueve después de la 7.5** | Hoy está antes de «Antes, cada solicitud…» (1.1): dice «así» antes de mostrar cómo. En el cierre, la frase devuelve a la pregunta del inicio. Pantalla: el Centro de mando real con las cifras de la 1.6 y la marca «Control de Entes». |
| 1.2 | Sin cambio (:141) | Sin cambio | Las fechas de la hoja se ponen rojas **con la palabra «muestreo»** (≈ 1,5 s), no a los 2,6 s (:144). La lupa recorre filas salteadas para que se vea el muestreo. |
| 1.6 | Sin cambio (:150) | Sin cambio | **Momento de revelación: merece 1-1,5 s más.** Hoy la acción de antes de `a.espera(5000)` (telón ≈ 2,8 s + clic ≈ 1,6 s) ya dura más que la voz (≈ 4,4 s). Como `A.espera` se corta al terminar la voz (`motor.js:116`), el «Reproducir» del tablero dura ≈ 0,1 s y no se ve (por verificar en pantalla). Dejar **2-2,5 s fijos** de Reproducir (una espera que no se corte), con las cifras moviéndose, y después las marcas de :155-156. |
| 1.7 | Sin cambio (:158) | Sin cambio | Cada etiqueta aparece **al decir su palabra** (≈ 700 ms entre etiquetas y no 450, :162). Fondo sin desenfoque: el Centro de mando real detrás. |
| 1.9 + 1.10 (se funden) | «No reemplaza a ORFEO: ORFEO tramita; aquí se vigilan los plazos.» (:171) / «También lleva los planes de mejoramiento con las contralorías de Cali y de la República.» (:177) | «No reemplaza a ORFEO: ORFEO tramita, aquí se vigilan los plazos. Y también los planes de mejoramiento, con las contralorías de Cali y de la República.» | **Una sola lámina en tres tiempos**, en vez de dos láminas iguales seguidas (capturas 016-017, molde `g2`): (1) ORFEO a la izquierda; (2) Control de Entes a la derecha, con una flecha que va de ORFEO a Control de Entes; (3) debajo, las dos contralorías con «PM_01» y «F14 / 14.1». |
| 1.12 + 1.13 (se funden) | «Hay cinco perfiles; cada uno ve solo lo suyo.» (:188) / «El Despacho y Control Interno ven toda la Administración; una secretaría, solo lo suyo.» (:193) | «Hay cinco perfiles: el Despacho y Control Interno ven toda la Administración; una secretaría, solo lo suyo.» | Cinco íconos de perfil en fila que **se separan en dos grupos** mientras suena la frase («toda la Administración» / «su dependencia»). Así se cambia la lámina de dos tarjetas por movimiento. |
| 1.14 | Sin cambio (:203) | Sin cambio | La cortina previa (≈ 4-5 s mudos) se acorta a ≈ 2,5 s: mínimo 900 ms en vez de 1300 (`motor.js:562`) y salida de 300 ms. Apenas se ve el menú, el menú corto se resalta junto a un contorno fantasma del menú completo del administrador: contraste antes/después. |
| 1.16 | Sin cambio (:211) | Sin cambio | La lámina deja **solo la tarjeta de requerimientos**. La de planes (:214) repite lo que dice la 3.1 un minuto después. |
| 2.1 | Sin cambio (:222) | Sin cambio | La acción dura ≈ 7,7 s y la voz ≈ 3,7 s: quedan **≈ 4 s mudos**. Escribir el asunto (78 letras, :226) a 10-12 ms por letra, o pegarlo de una vez (el radicado sí se teclea). Acortar el recorrido del cursor. |
| 2.3 | Sin cambio (:234) | Sin cambio | **Escena destacada.** Una tira de calendario del 1 al 23 de diciembre en la que sábados, domingos y el 8 se apagan mientras un contador sube de 1 a 15 hábiles, y termina en la fecha que calcula la app (`a.valor('#nrFl')`, :237; la captura 026 muestra 23/12/2026). Que la tira coincida con lo que calcula la app: **por verificar**. |
| 2.4 | «Entra al semáforo con sus próximos vencimientos.» (:239) | «Entra al semáforo, por ente de control, con sus próximos vencimientos.» | La voz corta (≈ 2,2 s) no alcanza a cubrir la acción (Guardar + navegar + 2 marcas ≈ 4,5 s, :241-244). Al devolver «por ente de control», la voz coincide con el título que se marca («Semáforo por ente de control», :243). |
| 2.6 | Sin cambio (:254) | Sin cambio | Con «no cambió», la huella SHA-256 aparece **grande** y letra por letra (los primeros 16 caracteres del aviso de la app, :259) y después se reduce al rótulo. Es la cifra técnica que un ingeniero mira. |
| 3.1 | Sin cambio (:268) | Sin cambio | Dos columnas: «Dependencia: formula y cumple» y «Control Interno: revisa y valida». Las palabras «aprueba» y «refrenda» aparecen **tachadas** al decir «sin aprobar ni refrendar». |
| 3.3 | «Analiza la causa con los cinco porqués.» (:277) | «Analiza la causa con los cinco porqués y escribe la causa raíz.» | Hay **≈ 6 s mudos** (2 clics + elegir + 83 letras a 32 ms ≈ 8 s contra 2,2 s de voz, :278-281). Se devuelve «y escribe la causa raíz», que se ve escribir, y se escribe a 12 ms por letra. |
| 3.4 | Sin cambio (:283) | Sin cambio | Cuatro clics ≈ 6,5 s contra ≈ 3,4 s de voz. Quitar `espera(600)` y `espera(500)` (:285-286) y acortar el cursor. |
| 3.6 | Sin cambio (:303) | Sin cambio | **Pantalla partida, que es lo que dice la voz.** Hoy solo se marca el botón Validar (:305). A la izquierda, «En la pantalla», con el aviso que genera la app (`planes-oficio.ts:85-86`): «Faltan N hallazgo(s) por validar por Control Interno: …». A la derecha, «En la base de datos», en tipo consola: `raise exception 'Faltan % hallazgo(s) por validar por Control Interno: %.'` (`supabase/40_suscribir_y_autovalidacion.sql:421`). Que coincida en ambos lados se ve de un vistazo. El texto exacto con N lo lee el motor de la app, sin escribirlo a mano. |
| 3.7 | Sin cambio (:307) | Sin cambio | ≈ 3 s mudos: quitar o acortar a 600 ms la espera de 1800 ms con la ventana de análisis abierta (:309). Cada «Validar» enciende su etiqueta verde. |
| 3.8 | «Todo validado: el plan vuelve a la dependencia, que lo imprime para la firma del secretario, ordenador del gasto, y del alcalde.» (:314) | «Todo validado. El plan vuelve a la dependencia, que lo imprime para dos firmas: el secretario, ordenador del gasto, y el alcalde.» | Hoy la frase es larga (≈ 7 s) y la pantalla solo marca una etiqueta (:317). Propuesta: una flecha de Control Interno a la dependencia, el ícono de impresora y **dos líneas de firma** que se encienden con «secretario» y con «alcalde». El flujo es el de la corrección de Erika (:291-296). |
| 4.2 → 4.3 | Sin cambio (:335, :340) | Sin cambio | **Única pausa dramática de la demo:** después de «justo ahí», 800 ms de silencio con el «Integridad comprometida» en rojo, que late una vez. Hoy el paso a la siguiente frase es de 200 ms. |
| 4.5 | «El Super administrador entra con contraseña y un código de seis dígitos.» (:353) | «El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora.» | El ingreso lento dura ≈ 9 s (`motor.js:422-438`) y la voz ≈ 3,7 s: **≈ 5 s mudos**. Se devuelven cuatro palabras y se acortan las esperas del motor de 700/1200 a 300/500 ms. El código «123456» entra dígito por dígito, en grande. |
| 4.7 | Sin cambio (:360) | Sin cambio | La consola se **teclea línea por línea**, como una terminal, y el «HTTP 422 · signup_disabled» queda en rojo (:363). A un ingeniero esto le llega más que una tarjeta. |
| 5.4 | Sin cambio (:419) | Sin cambio | Cada escudo aparece **con su palabra** (≈ 900 ms entre escudos, no 520, :420). Al final, los cuatro brillan juntos un instante. |
| 5.7a | «En la base de prueba en la nube aguantó doscientas cuarenta personas a la vez, en menos de un segundo.» (:443) | «Base de prueba en la nube: doscientas cuarenta personas a la vez, y respuesta en menos de un segundo.» | **El «240» solo, a pantalla completa**, entra con un golpe de escala (sin contador; el contador se quitó con razón, :453). Después se reduce a su tarjeta y aparecen «0 errores» y «0,26 s» y las tres barras. |
| 5.7b (se parte en dos) | «Con diez veces más datos al principio no cumplía. Corregimos las dos causas, una regla de permisos fila por fila y un solo proceso del servidor, y hoy cumple.» (:456, 29 palabras, ≈ 9 s) | **5.7b-1:** «Con diez veces más datos, al principio no cumplía.» **5.7b-2:** «Dos causas: una regla de permisos fila por fila y un solo proceso del servidor. Corregidas, hoy cumple.» | 5.7b-1: solo la barra roja, que crece hasta «p95 15,8 s» (:97). 5.7b-2: **la misma barra se encoge y pasa a verde** hasta «p95 0,55 s», y después aparecen las dos tarjetas (:100-101). Es el mejor contraste antes/después de la demo. Pausa de 600 ms después de «hoy cumple». |
| 6.1 | «Los agentes que más pesaron: el auditor de DATIC, con cuarenta y dos hallazgos convertidos en tareas.» (:464) | «Los agentes que más pesaron. El auditor de DATIC: cuarenta y dos hallazgos, convertidos en tareas.» | Se ven **las 7 tarjetas desde el principio, atenuadas**, y cada frase agranda e ilumina la suya. Hoy se ve una tarjeta sola en una lámina vacía (captura 055). |
| 6.2 | «El de seguridad halló el registro abierto y soportes visibles entre dependencias: corregido el mismo día.» (:477) | «Seguridad: halló el registro abierto y soportes visibles entre dependencias. Corregido el mismo día.» | Tarjeta 2 ampliada; «1 día» en grande. |
| 6.3 | «El de rendimiento bajó de treinta y seis a doce los viajes a la base por petición.» (:478) | «Rendimiento: de treinta y seis a doce viajes a la base por petición.» | «36 → 12» en grande, con el 36 tachado. |
| 6.4 | Sin cambio (:479) | Sin cambio | Las tarjetas que quedan se iluminan juntas, sin los 900 ms entre una y otra. |
| 6.6 | Sin cambio (:481) | Sin cambio | Que el «141» quede fijo y entre **antes** de que la voz lo diga, con un golpe de escala. El desglose 67 / 50 / 24 entra con «ninguno se aprueba a sí mismo». |
| 7.0a + 7.0b (se funden) | «Al terminar las pruebas de aceptación, entregamos una versión liberada.» (:497) / «Contenedor, base versionada, aplicación y manuales, lista para la infraestructura de DATIC.» (:510) | «Al terminar las pruebas de aceptación, entregamos una versión liberada: contenedor, base versionada, aplicación y manuales, lista para la infraestructura de DATIC.» | Las seis tarjetas visibles y atenuadas desde el principio; se iluminan al nombrarlas. «Existe hoy» en verde y «Plan» en dorado, como ya distingue la lámina (:498). Hoy una tarjeta queda sola toda una frase (captura 060). |
| 7.1 | «De DATIC necesitamos once decisiones; cuatro urgentes. Primera: dónde vive la producción.» (:517) | «De DATIC necesitamos once decisiones. Cuatro son urgentes. Primera: dónde vive la producción.» | Hoy la lámina queda vacía ≈ 1,8 s (:525; captura 062). Propuesta: **11 puntos en fila, de los que 4 se vuelven dorados** con «cuatro son urgentes», y la decisión 1 se amplía. |
| 7.3-7.5 | Sin cambio (:527-529) | Sin cambio | Cada decisión se amplía y la anterior se atenúa (hoy solo aparecen, :527-529). |
| **0.4 (nuevo lugar)** | — | «Así dejamos de perseguir los plazos y empezamos a verlos venir.» | Va entre la 7.5 y la 7.7: el Centro de mando real, y luego la marca «Control de Entes». Esta frase reemplaza a «Cuarta: …» como remate. |
| 7.8a / 7.8b | Sin cambio (:537, :544; texto exacto de Erika) | Sin cambio | **Ocultar la caja de subtítulos**: el texto ya está en pantalla y hoy se lee dos veces. El nombre aparece con la 7.8a; en la 7.8b, la cláusula entra **línea por línea** al ritmo de la voz y no de golpe. Al terminar, 1,5 s de silencio con el escudo antes del fundido. |

**Neto:** salen 5 transiciones (0.1+0.2, 0b.1 en 0b.6, 1.9+1.10, 1.12+1.13, 7.0a+7.0b), 5.7b se parte en dos y 0.4 cambia de lugar. Se pasa de 68 a **64 frases**, sin perder ningún dato.

---

## 4. Cambios de ritmo globales

**Velocidad de la voz (rate).** Dejar 1,2 como base (`motor.js:17`). Si el motor lo permite, conviene un campo opcional por frase o por capítulo (lo implementa el constructor):
- 1,15 para el bloque 0b (normas y faltas: peso) y para el crédito 7.7-7.8b;
- 1,25 para las listas técnicas del capítulo 5 (5.1, 5.1b, 5.6a).

Cómo suena Salome a 1,25: **por verificar** (las voces naturales a veces se atropellan con las cifras).

**Pausas: no una sola para todo.**
- 150-200 ms entre frases del mismo capítulo (hoy 200, `motor.js:727`).
- 600-800 ms al cambiar de capítulo.
- Tres «respiros» a propósito: después de la revelación de la 1.6 (1 s), de «la cadena se rompe justo ahí» (4.3, 800 ms) y de «hoy cumple» (5.7b-2, 600 ms).
- **Ninguna pantalla quieta de más de 1,5 s sin voz**, salvo esos tres respiros y el final.

**Acciones más rápidas (se recuperan ≈ 25-30 s de silencio involuntario).**
- `escribir`: 32 ms por letra (`motor.js:162`) solo para textos cortos (radicado, código); los textos de más de 30 letras a 10-12 ms o pegados.
- Recorrido del cursor de 450-900 ms a 300-500 ms (`motor.js:471`).
- Las esperas fijas del ingreso lento (700/1200/500, `motor.js:426-432`) a 300/500/200.
- Cortinas: mínimo de 900 ms y salida de 300 ms.

**Frases que se funden:** 0.1+0.2, 0b.1→0b.6, 1.9+1.10, 1.12+1.13 y 7.0a+7.0b (ver tabla).

**Movimiento visual en cada frase de más de 8 s** (o de más de 8 s contando la acción):
- 5.7b: se parte en dos, con la barra que se encoge y pasa de rojo a verde.
- 7.8b: la cláusula entra línea por línea.
- 3.3, 4.5 y 2.1: la acción se acelera para que quepa en la voz.
- 3.8: flecha, impresora y dos firmas.
- 1.6: Reproducir visible 2-2,5 s.

**Romper el molde de las láminas.** El molde «rótulo pequeño + título + 2 o 3 tarjetas» se repite ≈ 14 veces. De cada tres láminas, una debería ser de otro tipo:
- una cifra sola a pantalla completa (5.7a, 6.6);
- una consola que se teclea (4.7, 3.6);
- un antes/después con transformación (0b.6, 5.7b);
- puntos o íconos que se agrupan (1.12-1.13, 7.1).

**Subtítulos.** Ocultar la caja cuando la lámina ya muestra la misma frase: 0.1 (captura 001, el texto se lee dos veces), 1.4 y 7.8a/b.

**Volver a la app en el último tercio.** Hoy, de la 4.10 al final (≈ 2:20), no se ve la app. Opciones sin agregar contenido:
- en la 0.4 movida al cierre, mostrar el Centro de mando real;
- en la 6.2, un destello de 1 s de la consola 422 de la 4.7.

**Música de fondo muy baja (opcional).** Rompería el silencio de las cortinas. Requiere decisión de Erika y probar el volumen frente a la voz en la sala: **por verificar**.

---

## 5. Las 10 mejoras de mayor impacto (en orden)

1. **Quitar los silencios involuntarios de las acciones** (3.3, 4.5, 2.1, 3.4, 3.7 y 2.4): escribir más rápido, cursor más corto y menos esperas fijas. En 3.3, 4.5 y 2.4, además, devolver las pocas palabras que describen lo que se ve. Es lo que hoy más se siente como «súper pausado».
2. **Abrir con la pregunta del lunes** (1.4 al principio, enorme, con fechas que se ponen rojas) y mover 0.4 al cierre. El gancho llega en los primeros 5 s y el final vuelve al principio.
3. **5.7a/5.7b como clímax técnico:** el «240» solo a pantalla completa y la barra roja de 15,8 s que se encoge a verde 0,55 s, partida en dos frases.
4. **Galerías siempre llenas** (6.1-6.4, 7.0, 7.1): todas las tarjetas visibles y atenuadas desde el principio, que se encienden y amplían al nombrarlas. Se acaban las pantallas con una sola tarjeta y el resto vacío.
5. **3.6 en pantalla partida, pantalla | base, con el mismo mensaje** (`planes-oficio.ts:86` y `40_…sql:421`). Es la prueba visual de «la regla en dos capas» que hoy solo se dice.
6. **Revelación de la 1.6 completa:** Reproducir visible 2-2,5 s y 1 s de respiro. Hoy `A.espera` lo corta a ≈ 0,1 s (por verificar al verla).
7. **Un cambio visual por frase en el bloque 0b** (sello, flecha, sacudida, medidor) y 0b.1 fundida en 0b.6. Son ≈ 25 s del mismo papel quieto.
8. **Pausas que no son todas iguales:** 150-200 ms dentro del capítulo, 600-800 ms entre capítulos y tres respiros dramáticos (1.6, 4.3, 5.7b). Las cortinas bajan de ≈ 4-5 s a ≈ 2,5 s.
9. **Cinco fusiones de frases** (0.1+0.2, 1.9+1.10, 1.12+1.13, 7.0a+7.0b, 0b.1→0b.6) y el molde de lámina variado (consola, cifra sola, antes/después, íconos que se agrupan).
10. **Cierre digno:** sin caja de subtítulos en el crédito, cláusula de la 7.8b línea por línea y 1,5 s finales con el escudo. Escenas destacadas en 2.3 (calendario que salta fines de semana y el 8-dic) y 2.6 (huella SHA-256 grande).

---

## Lo que queda por verificar
- La duración real de la versión 65359ff con Salome a 1,2 (estimada en ≈ 6:00-6:15).
- Si en la 1.6 el «Reproducir» de verdad dura ≈ 0,1 s (lo deduzco de `motor.js:116` y de `guion-datic.js:152-153`; no lo vi).
- Los silencios por acción: son cálculos con los tiempos del motor, no mediciones.
- Cómo suena Salome a 1,15 y 1,25.
- Que la tira de calendario de la 2.3 coincida con lo que calcula la app (23-dic según la captura 026).
- El número y la lista exactos del mensaje de la 3.6 en la demo (debe leerlos el motor desde la app, no escribirse a mano).
