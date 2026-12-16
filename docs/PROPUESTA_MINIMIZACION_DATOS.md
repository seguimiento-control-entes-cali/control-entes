# Propuesta de minimización de datos · P12 y P16

> **Qué es:** una propuesta, **para que Erika decida con la revisión de DATIC**. No cambia ningún dato, ningún script numerado ni la app.
> Atiende dos puntos del [documento de la Ley 1581](LEY_1581_README.md) y la tarea **C8** del
> [plan de ejecución](PLAN_EJECUCION_HOJA_DE_RUTA.md):
> **P12** (no guardar el texto completo del WhatsApp en `notificaciones.mensaje`) y
> **P16** (revisar si hay datos sensibles o de menores en los textos libres y en los PDF).
> **Fecha:** 1-dic-2026 · preparada por el agente implementador (segunda tanda) · **sin validar**.
> Todo lo que se afirma del código lleva archivo y línea; lo que no se pudo comprobar dice «por verificar».
> Principio de la norma que se atiende: finalidad y minimización (Ley 1581 de 2012, art. 4; ver `LEY_1581_README.md`, P12).

---

## Parte A · P12 · No guardar el texto completo del mensaje

### A.1 Qué pasa hoy

**La columna.** `notificaciones.mensaje` es `text not null` (`supabase/04_directorio_notificaciones.sql:26`). Guarda el texto
completo del WhatsApp o del correo que se preparó o se envió.

**Qué trae ese texto.** El mensaje lo arma `buildMsg` (`src/js/14-notificaciones.js:19` y siguientes; en la 3.0
`frontend/src/dominio/notificaciones.ts:24`): saludo con el **nombre del destinatario**, la dependencia, el nombre del ente
de control, el **número de radicado** de cada requerimiento, la fecha de vencimiento y los días de retraso. No incluye el
asunto de los requerimientos (`docs/SEGURIDAD.md:11`). **Pero el texto es editable** antes de enviar (cuadro «Vista previa
(editable)», `src/js/14-notificaciones.js:111`), así que puede traer lo que la persona escriba. Los correos automáticos traen
más: el aviso diario de planes guarda el texto completo del correo (`supabase/functions/avisos-planes/index.ts:146-148`, con
los hallazgos y planes de la dependencia) y el resumen semanal también (`supabase/functions/resumen-semanal/index.ts:239-247`).

**Dónde se escribe**

| Quién | Dónde |
|---|---|
| App 2.x, WhatsApp y correo | `src/js/14-notificaciones.js:217-226` y `:273-284`, que llaman a `logNotif` (`src/js/10-historico-y-directorio-datos.js:264-286`, el `insert` con `mensaje: e.mensaje` está en `:277-286`) |
| App 2.x, planes de mejoramiento | `src/js/19-planes-de-mejoramiento.js:2633-2640` (`mensaje: msg`) y `:2646`, `:2663` |
| App 3.0, WhatsApp y correo | `frontend/src/features/notificaciones/Ventanas.tsx:112-118` → `registrarNotificacion` en `frontend/src/datos/supabase/index.ts:475-486` (`mensaje: n.mensaje ?? ''`) |
| App 3.0, planes de mejoramiento | `frontend/src/features/planes/Oficio.tsx:248-266` (`mensaje: texto`) |
| Funciones del servidor | `supabase/functions/avisos-planes/index.ts:146-148` y `supabase/functions/resumen-semanal/index.ts:239-247` |

**Dónde se lee**

| Quién | Dónde | ¿Se muestra en pantalla? |
|---|---|---|
| App 2.x | `src/js/10-historico-y-directorio-datos.js:261` (`mensaje: x.mensaje`, carga hasta 300 filas) | **No.** La tabla de la bitácora (`src/js/14-notificaciones.js:322`) muestra fecha, dependencia, destinatario, canal y celular o correo, plantilla, casos y quién lo envió; no el texto. Solo sale en el archivo `notificaciones.csv`, columna «Texto» (`src/js/18-acciones.js:718-720`) |
| App 3.0 | `frontend/src/datos/supabase/index.ts:437-457` | **No** se muestra en la tabla; solo en el CSV (`frontend/src/dominio/notificaciones.ts:157-162`) |

**Dónde más queda copiado ese texto** (esto importa para decidir):

1. **En la cadena de auditoría.** El disparador de `notificaciones` (`supabase/04_directorio_notificaciones.sql:55-56`, después de
   cada `insert`) llama a `audit_trigger()`, que guarda la fila completa (`to_jsonb(new)`, `supabase/01_schema.sql:193-195`) en
   `audit_log.payload`. O sea, **el texto del mensaje y el celular ya están dentro de la cadena de auditoría**. Esa tabla es
   inmutable (los disparadores bloquean modificar y borrar, `supabase/01_schema.sql:218-226`) y cada huella depende del
   contenido (`audit_hash`, `01_schema.sql:166-176`): quitar o cambiar un texto viejo **rompe la cadena**.
2. **En las copias de seguridad.** La copia de Supabase (diaria desde el 5-dic-2026) incluye `notificaciones` y `audit_log`
   (`supabase/functions/respaldo/index.ts:31-38`): se conservan 14 y, además, la copia externa cifrada se guarda 90 días
   (`docs/RESPALDOS.md`, «Copia externa cifrada»).

### A.2 Qué se guardaría en su lugar

La idea es guardar **lo que sirve para demostrar que se avisó** (cuándo, a quién, con qué plantilla, cuántos casos) y **no el
contenido**. Se proponen cuatro opciones; la recomendada es la B.

| Opción | Qué se guarda en `mensaje` | Ventaja | Inconveniente |
|---|---|---|---|
| **A · Como hoy** | El texto completo | Se puede reconstruir exactamente qué se envió | Guarda nombres, radicados y lo que se haya escrito a mano; se copia a la auditoría y a las copias de seguridad |
| **B · Resumen y huella (recomendada)** | Una línea corta fija: *«Plantilla: vencidos · vigencias 2026, 2025 · 3 casos · corte 2026-11-30 · huella del texto: `3fa9…`»* (la huella es el SHA-256 del texto enviado) | No guarda nombres, radicados ni texto escrito a mano. Con la huella se puede comprobar, si alguien conserva el mensaje (el chat de WhatsApp o el correo enviado), que es el mismo, sin guardarlo. **No cambia el esquema**: sigue siendo la misma columna de texto | No se puede mostrar después exactamente qué se dijo. Lo que ya estaba (plantilla, `n_items`, `destinatario`, `organismo`) sigue en sus columnas |
| **C · Vacío** | Nada | Máxima minimización | Pierde la prueba de qué plantilla y qué vigencias se usaron |
| **D · Guardar el texto solo unos días y luego borrarlo** | El texto, que luego se reemplaza por el resumen | Permite revisar lo reciente | **No sirve por sí sola**: la fila de `audit_log` y las copias conservan el texto original (A.1); además exige una tarea programada |

Para que la huella tenga sentido se calcularía con el mismo método que ya usa la base (`extensions.digest(..., 'sha256')`,
`supabase/01_schema.sql:171`) o en el navegador, como ya se hace con los informes (`docs/LEY_1581_README.md`, «Huella SHA-256
de cada PDF y de cada informe»).

**Los datos personales que quedan igual** aunque se adopte la opción B (y que se tratan en otros puntos de la agenda):
`destinatario` (nombre del titular de la dependencia) y `telefono` / `correo`. El celular se atiende con el cifrado
(P8, bloque C del plan de ejecución), no con esta propuesta.

### A.3 Efecto en la app 2.x y 3.0

| Aspecto | 2.x (publicada) | 3.0 (publicada en `/v3/`) |
|---|---|---|
| ¿Se rompe algo si `mensaje` trae un resumen corto? | **No.** La columna sigue existiendo y es texto; ninguna pantalla muestra su contenido (A.1) | Igual |
| ¿Qué cambia para el usuario? | La columna «Texto» del CSV `notificaciones.csv` mostraría el resumen y no el mensaje completo | Igual (`filasCsvNotificaciones`) |
| ¿Qué hay que modificar si se hace desde la app? | `logNotif` / los dos sitios que llaman (`14-notificaciones.js:217`, `:273`; `19-planes-de-mejoramiento.js:2646`, `:2663`) y publicar una versión nueva | `registrarNotificacion` (`datos/supabase/index.ts:475`) y `Oficio.tsx:259-266`; publicar una versión nueva |
| Funciones del servidor | `avisos-planes` y `resumen-semanal` deben guardar el resumen y no `correo.texto` / `texto`; requieren **desplegar** la función (lo hace Erika) | — |

**Dos formas de aplicar la opción B**, que se pueden combinar:

1. **Desde las apps y las funciones** (cambia código, requiere publicar y desplegar). Lo publicado hoy sigue guardando el texto
   completo hasta que se publique la versión nueva.
2. **Desde la base, con un disparador `before insert` sobre `notificaciones`** que reemplace `mensaje` por el resumen con la
   huella. Funciona para **todas** las versiones, incluida la 2.x ya publicada, sin publicar nada. Como el disparador de
   auditoría corre **después** del `insert` (`04:56`), la auditoría ya guardaría el texto reducido. Sería un **script
   numerado nuevo** (después del 35 reservado para el cifrado del celular, ver el plan, C1), idempotente y con consulta de
   verificación; **lo ejecuta Erika**, primero en `control-entes-prueba`. No se escribe en esta tanda.

### A.4 Lo que esta propuesta no resuelve

- **Lo ya guardado.** Las filas actuales de `notificaciones` tienen el texto completo. Se podrían reducir con un `update`
  (la tabla solo se audita al insertar, `04:56`, así que no queda rastro del cambio), **pero** el texto original **seguiría**
  en `audit_log` (inmutable, A.1) y en las copias de seguridad. Para eliminarlo de la cadena habría que reconstruirla, y eso
  rompe la verificación de integridad que justifica la auditoría. **Lo define DATIC, con concepto jurídico si lo considera necesario**: aceptar que lo histórico
  queda (con acceso limitado: el `audit_log` lo leen solo A, L y C, `docs/migracion/MATRIZ_PERMISOS.md`) o definir un
  procedimiento de retención de las copias. No se propone ninguna acción sobre lo existente.
- **El mensaje que se envía por WhatsApp.** El texto viaja en el enlace `wa.me` y queda en el WhatsApp de quien lo envía y de
  quien lo recibe. Eso no se guarda en esta aplicación y está fuera de esta propuesta.

### A.5 Decisiones que se piden

1. ¿Se adopta la opción B (resumen y huella) para lo nuevo? ¿O se prefiere C (vacío)?
2. ¿Se hace desde la base (disparador, cubre también la 2.x publicada) o desde las apps (versión nueva), o ambas?
3. ¿Qué se hace con lo histórico (A.4)? Pregunta para DATIC.
4. ¿El texto del resumen es suficiente como constancia de que se avisó, o Control Interno necesita algo más?

---

## Parte B · P16 · ¿Hay datos sensibles o de menores en los textos libres y en los PDF?

**Por qué.** La Ley 1581 restringe el tratamiento de datos sensibles (art. 5) y de niños, niñas y adolescentes (art. 7)
(`docs/LEY_1581_README.md`, parte de definiciones). En las columnas propias de la aplicación no hay datos de ese tipo; **podrían
venir escritos dentro de un texto libre o de un PDF** (`LEY_1581_README.md:26-28`). Hoy no se sabe cuántos hay: **por
verificar**. Esta parte propone cómo medirlo **sin sacar datos reales del servidor**.

### B.1 Paso 1 · Medir los textos libres con una consulta de solo lectura

**Archivo:** `supabase/consultas/medir_p16_textos.sql`. Es un único `select`, no cambia nada y **devuelve solo conteos**:
cuántas filas de cada columna de texto libre contienen una señal, nunca el texto ni el nombre de un archivo.

**Qué columnas recorre** (asuntos, observaciones, descripciones, el texto de los mensajes y observaciones de planes y archivo):
`requerimientos.asunto`; `historico_requerimientos.asunto` y `observaciones`; `notificaciones.mensaje`;
`pm_planes.observaciones`; `pm_hallazgos` (`descripcion`, `causa`, `efecto`, `causa_raiz`, `causa_detalle`,
`formulacion_obs`, `eval_cgsc_obs`); `pm_acciones` (`accion`, `proposito`, `actividad`, `meta`, `fuente_verificacion`,
`obs_ci`, `daci_observacion`); `pm_avances` (`descripcion`, `observacion`); `pm_traslados`, `pm_prorrogas`,
`pm_informes_avance` y `archivo_documentos` (`observaciones`), y `archivo_documentos.nombre`.

**Qué señales busca** (ocho patrones):

| Patrón | Qué detecta |
|---|---|
| `documento_con_etiqueta` | «C.C.», «cédula», «documento (de identidad)» o «T.I.» seguido de un número |
| `numero_con_puntos` | un número con puntos de miles (también coincide con valores en pesos: sirve para saber dónde mirar) |
| `celular` | un celular colombiano |
| `correo_no_cali` | un correo que no es `@cali.gov.co` (de un ente o de un particular) |
| `menor_de_edad` | menor (de edad), niño o niña, adolescente, infante, tarjeta de identidad, ICBF, comisaría de familia |
| `salud` | diagnóstico, enfermedad, incapacidad, discapacidad, historia clínica, VIH, cáncer, salud mental, embarazo, medicamentos, cirugía, EPS |
| `otros_sensibles` | afiliación sindical, orientación sexual o política, etnia, indígena, afrodescendiente, religión, datos biométricos, víctima, violencia o abuso sexual |
| `nombre_con_tratamiento` | «señor/señora/doctor/doctora» seguido de dos palabras con mayúscula (posible nombre de persona) |

**Cómo se ejecuta (lo hace Erika; es de solo lectura):**
1. Supabase → SQL Editor del proyecto de **producción** (en inglés: la traducción del navegador rompe el panel).
2. Abrir `supabase/consultas/medir_p16_textos.sql` en VS Code, copiar todo (Ctrl+A, Ctrl+C; el archivo empieza con comentarios)
   y pegarlo. La consulta no escribe nada.
3. Copiar la tabla del resultado (partes 1 a 4) en la sección «Resultado de la medición» de este documento.

**Cómo está probada:** `tests/medir-p16.test.mjs` (19 verificaciones, en PostgreSQL real con datos **inventados**, sin Supabase)
comprueba que corre sin error, que cuenta lo esperado, que **no escribe nada** (transacción de solo lectura y fotografía de
todas las tablas antes y después) y que el resultado **no contiene ningún texto de las filas ni nombres de archivos**.

**Límites que hay que tener presentes.** Es una **señal**, no un veredicto. Habrá falsos positivos (por ejemplo «salud mental»
en el nombre de un programa) y falsos negativos (un dato escrito con otra redacción, o un nombre sin tratamiento delante, no
se detecta). Con el resultado se decide **dónde** revisar a mano, no si el dato existe.

**Cómo leer el resultado y qué se hace:**

| Si la medición muestra… | Entonces… |
|---|---|
| 0 coincidencias en `menor_de_edad`, `salud` y `otros_sensibles` | Se registra «sin señales en los textos libres» con la fecha y se repite después de cada carga grande de datos |
| Coincidencias en esos tres patrones | Se revisan **a mano en la aplicación** las filas de esas columnas (por Erika o Control Interno, sin copiar el texto fuera). Si se confirma el dato: base legal (P3) y trato restringido; se corrige en el origen y se evalúa enmascararlo en el servidor (P13) |
| Muchas coincidencias en `documento_con_etiqueta`, `celular` o `correo_no_cali` | Es lo esperado en asuntos de tutelas y derechos de petición: justifica el **enmascarado en el servidor** (P13) y recordar a quien carga el asunto que no escriba el documento |
| Coincidencias en `nombre_con_tratamiento` | Señal de nombres de particulares; mismo tratamiento que el punto anterior |

*Para ubicar las filas.* La consulta no dice cuáles son (para no mostrar texto). Si hiciera falta, se podría preparar una
**variante que devuelva solo el identificador de la fila** (no el texto) para buscarla en la aplicación. **No se crea ahora**:
se decide con el resultado.

### B.2 Paso 2 · Los PDF y otros archivos

**La base no puede leer el contenido de un PDF.** La parte 4 de la consulta solo da cantidades: documentos del archivo por
tipo, archivos por depósito de Storage y soportes de avances y de requerimientos. Para el contenido hay dos caminos; se pide
elegir uno (o ambos):

1. **Muestreo manual con lista de verificación (recomendado para empezar).** Control Interno o Erika abren una **muestra** por
   depósito (`soportes`: respuestas y soportes de avances; `archivo`: informes finales, planes, oficios) y, con una lista de
   preguntas (¿hay datos de salud?, ¿de menores?, ¿cédulas o direcciones de particulares?, ¿datos de víctimas?), anotan **solo sí
   o no por tipo de dato, sin copiar ni fotografiar el contenido**. El tamaño de la muestra se acuerda con DATIC (por
   ejemplo, un número fijo por depósito y por vigencia). Sirve también para los PDF escaneados como imagen, que ningún
   buscador de texto detecta.
2. **Revisión automática en un equipo institucional (por construir; no se crea ahora).** Descargar el ZIP de archivos
   (Configuración → Copias de seguridad → *Descargar archivos*, `docs/RESPALDOS.md`, «Archivos») y correr **en ese equipo** un
   programa que lea el texto de cada PDF (el proyecto ya trae pdf.js en `vendor/`, `docs/DESPLIEGUE.md:96`) y cuente las mismas
   señales de B.1, escribiendo **solo conteos por archivo** (identificador, no nombre ni texto). Nada sale del equipo y no se
   sube nada al repositorio.

Los Excel (`archivo_documentos.tipo = 'plan_excel'`) se revisan con el mismo muestreo del punto 1.

### B.3 Quién y cuándo

| Qué | Quién | Cuándo |
|---|---|---|
| Ejecutar la consulta y pegar el resultado | Erika | Cuando decida; es de solo lectura |
| Decidir el muestreo de los PDF y la lista de verificación | Erika con DATIC y Control Interno | Después de ver el resultado de B.1 |
| Revisar a mano las filas con señales | Erika o Control Interno | Después de B.1 |
| Definir qué hacer con lo que se encuentre (base legal, enmascarado, retención) | DATIC (P3, P13) | Con el resultado en la mano |

---

## Resultado de la medición

**Medido el 4-dic-2026 en producción (`xnerfqmjgunqddpwpoep`), con `supabase/consultas/medir_p16_textos.sql`. Lo ejecutó
Claude con el «sí» de Erika (conector de Supabase, usuario `postgres`, solo lectura), no Erika en el SQL Editor.** Fuente:
salida literal del conector; solo conteos, ningún texto ni nombre de archivo. **Sin validar por otro agente.**

**Parte 1 · filas con texto en cada columna** (solo se listan las que el resultado trajo):

| Columna | Filas con texto |
|---|---|
| `historico_requerimientos.asunto` | 3648 |
| `historico_requerimientos.observaciones` | 547 |
| `requerimientos.asunto` | 204 |
| `notificaciones.mensaje` | 34 |
| `archivo_documentos.nombre` | 7 |
| `archivo_documentos.observaciones` | 7 |
| `pm_acciones.accion`, `.fuente_verificacion`, `.meta` | 7 cada una |
| `pm_acciones.obs_ci` | 3 |
| `pm_avances.descripcion` | 4 |
| `pm_avances.observacion` | 3 |
| `pm_hallazgos.causa` | 3 |
| `pm_hallazgos.causa_detalle` | 5 |
| `pm_hallazgos.descripcion` | 5 |
| `pm_planes.observaciones` | 3 |

**Parte 2 · filas con la señal, por patrón (total):**

| Patrón | Total |
|---|---|
| `documento_con_etiqueta` | 91 |
| `otros_sensibles` | 54 |
| `numero_con_puntos` | 44 |
| `salud` | 30 |
| `menor_de_edad` | 18 |
| `correo_no_cali` | 16 |
| `nombre_con_tratamiento` | 7 |
| `celular` | 5 |

**Parte 3 · dónde está cada señal (solo las columnas con coincidencias):**

| Columna | Señales (filas) |
|---|---|
| `historico_requerimientos.asunto` | documento_con_etiqueta 82, otros_sensibles 52, numero_con_puntos 37, salud 30, menor_de_edad 18, correo_no_cali 12, nombre_con_tratamiento 7, celular 5 |
| `historico_requerimientos.observaciones` | correo_no_cali 4, otros_sensibles 1 |
| `notificaciones.mensaje` | documento_con_etiqueta 4, numero_con_puntos 1 |
| `requerimientos.asunto` | documento_con_etiqueta 5, numero_con_puntos 2, otros_sensibles 1 |
| `pm_hallazgos.descripcion` | numero_con_puntos 4 |

Comprobación de las sumas (hecha al pegar, con los números del resultado): por patrón, las columnas de la parte 3 suman el
total de la parte 2 (documento_con_etiqueta 82+4+5 = 91; otros_sensibles 52+1+1 = 54; numero_con_puntos 37+1+4+2 = 44;
correo_no_cali 12+4 = 16).

**Parte 4 · archivos:** `archivo_documentos` por tipo: formato_exportado 4, informe_final 1, plan_excel 2. `pm_avances` con
soporte: 1. `requerimientos` con soporte: 0. Archivos por depósito de Storage: archivo 7, plantillas 1, respaldos 7,
soportes 1. (La base no lee el contenido de los PDF: B.2.)

### Lectura (señales, no veredictos)

- Son **señales**, no hallazgos confirmados: el patrón puede acertar por casualidad (por ejemplo, `numero_con_puntos`
  también coincide con valores en pesos, como dice B.1) y puede no ver un dato escrito de otra forma. Nada de lo que sigue
  confirma que haya un dato sensible; indica **dónde mirar primero**.
- **Casi todo está en el histórico.** `historico_requerimientos.asunto` concentra la mayoría de cada patrón (82 de 91
  `documento_con_etiqueta`, 52 de 54 `otros_sensibles`, 37 de 44 `numero_con_puntos`) y **todas** las de `salud` (30),
  `menor_de_edad` (18), `nombre_con_tratamiento` (7) y `celular` (5). Son 3648 asuntos con texto: las señales de salud o de
  menores son pocas frente al total, pero 30 y 18 filas bastan para justificar una revisión manual de esas filas.
- `requerimientos.asunto` (la base viva, 204 filas con texto) tiene pocas señales: 5 de documento con etiqueta, 2 de
  número con puntos y 1 de otros sensibles; ninguna de salud, menores, celular ni nombre con tratamiento.
- Las observaciones del histórico traen sobre todo correos que no son de la Alcaldía (4), que pueden ser de entes o de
  particulares: sin ver las filas no se sabe cuál.
- Los textos propios de los planes de mejoramiento (`pm_*`) casi no traen señales: solo 4 `numero_con_puntos` en
  `pm_hallazgos.descripcion`, que bien podrían ser cifras de dinero (por verificar a mano).
- `notificaciones.mensaje` (el texto completo del WhatsApp, tema de la parte A) trae 4 señales de documento con etiqueta y 1
  de número con puntos entre 34 filas: apoya la parte A, pero con 34 filas la muestra es pequeña.
- **Archivos:** hay pocos (en total 4+1+2 documentos del archivo, 1 soporte de avance y 0 de requerimientos); el contenido de
  los PDF **no se midió** y sigue por verificar con el muestreo de B.2.
- **Lo que sigue (decisión de Erika con DATIC y Control Interno, B.3 y A.5):** revisar a mano, en la aplicación y sin
  copiar el texto fuera, las filas con `salud`, `menor_de_edad` y `otros_sensibles` del histórico; decidir si se pide la
  variante que devuelva solo identificadores de fila (B.1, «Para ubicar las filas»); y definir el enmascarado en el servidor
  (P13) para los asuntos con documento. Nada de esto se ha hecho.

---

## Qué NO hace esta propuesta

- No cambia datos, scripts numerados, `src/`, `frontend/` ni funciones desplegadas.
- No ejecuta nada contra Supabase. La única acción pedida a Erika es correr una consulta de solo lectura (B.1).
- No decide por DATIC lo que se hace con lo ya guardado (A.4) ni con lo que aparezca en la medición.

## Bitácora

| Fecha | Cambio |
|---|---|
| 1-dic-2026 | Creación (tarea C8). Consulta `supabase/consultas/medir_p16_textos.sql` y prueba `tests/medir-p16.test.mjs` |
| 4-dic-2026 | Se pega el resultado de la medición en producción (partes 1 a 4) y una lectura prudente. Ejecutado por Claude con el «sí» de Erika (conector de Supabase, solo lectura); sin validar por otro agente |
