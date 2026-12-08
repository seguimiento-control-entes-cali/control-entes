# Revisión de la demo con los ojos del público · Control de Entes 3.0 (DATIC, 11-dic-2026)

**Estado: SIN VALIDAR.** Revisión de un agente (8-dic-2026) sobre la rama `feat/demo-datic-construccion` (PR #152, commit
1de5dff), leyendo solo archivos de texto: sin navegador, sin construir y sin Supabase. Se revisa con dos sombreros a la vez:

- **D = Director de DATIC**: ingeniero senior, escéptico; decide si la app entra a su infraestructura.
- **J = Jefe de Erika** (Oficina de la Secretaría Privada y Despacho del Alcalde): no técnico; le importa el riesgo para el
  alcalde, la claridad y la imagen.

Citas: `guion-datic.js:N` = `docs/datic/demo/fuente/guion-datic.js` (lo que dice la voz y hace la pantalla); «frase X.Y» =
número del guion (`GUION_DEMO_DATIC_FINAL.md` §3). Los tiempos son los **estimados** del guion (§2); la duración real no
se ha medido (`CONSTRUCCION_DEMO_DATIC.md:190`). Lo que no pude comprobar dice «por verificar».

---

## 1. Minuto a minuto: atención (1 = se desconecta, 5 = no le quita los ojos)

| Tramo (estimado)                         | D   | J   | Dónde se aburre, se pierde o desconfía (frase exacta)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------- | --- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1-0.2 apertura (0:00-0:15)             | 3   | 4   | Buen arranque, corto y visual (`guion-datic.js:96-106`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 0b.1-0b.6 «por qué importa» (~0:15-1:05) | 2   | 3   | **D se aburre**: seis frases de normas antes de ver la app; los rótulos de normas van en letra de 14 px (`datic.css:176`) que nadie lee. 0b.1 «este es uno de los que más pesan» es vaga (`:46`). **J desconfía**: 0b.2 «El alcalde dirige el gasto y la contratación…» (`:50`) y 0b.3 «Quien ejecuta los recursos públicos es quien responde… por cada hallazgo» (`:53`) ponen al alcalde y a la responsabilidad jurídica en primer plano ante un tercero; 0b.3 además roza lo que el abogado prohibió decir (ver §3). |
| 0.4-1.5 «Antes» (1:05-1:40)              | 2   | 4   | D ya conoce el problema del Excel; aguanta porque es rápido. J se reconoce en la historia.                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 1.6 la app se abre (≈1:45)               | 4   | 4   | Primer contacto con la app real: llega tarde (casi 2 min de láminas). «Reproducir» anima, pero **no responde la pregunta de la 1.4** («¿qué vence esta semana?»): se pierde el remate (ver §4).                                                                                                                                                                                                                                                                                                                         |
| 1.7-1.13 (1:50-2:40)                     | 3   | 3   | Cuatro láminas de vidrio seguidas sobre la app (1.7, 1.9, 1.10, 1.13). 1.8 «Los datos llegan del Excel que se alimenta desde ORFEO» y luego la 2.1 «El enlace lo registra»: **J se pierde** (¿quién mete los datos?). Nadie dice que la **Secretaría Privada es el Super administrador** (rótulo de la 1.12, `:176`).                                                                                                                                                                                                   |
| 1.14-1.16 perfil enlace (2:40-3:00)      | 4   | 4   | **D desconfía** en 1.15 «eso no lo decide la pantalla: lo decide la base de datos» (`:193`): la demo corre **sin base** (`frontend/src/datos/demo/index.ts:1`) y la voz nunca lo dice; la 1.11 solo dice «datos y cuentas de ejemplo».                                                                                                                                                                                                                                                                                  |
| Cap. 2 requerimiento (3:00-4:30)         | 4   | 4   | 2.3 (festivo del 8-dic) funciona para los dos. **D desconfía** en 2.6 «si alguien lo cambia después, se nota» (`:240`): la app **guarda** la huella (`supabase/01_schema.sql:102`; `PantallaCarga.tsx:73`), pero no encontré una comparación automática posterior (por verificar); «se nota» promete más.                                                                                                                                                                                                               |
| Cap. 3 planes (4:30-6:30)                | 4   | 4→2 | M5 (3.6) es de lo mejor para D: texto idéntico en pantalla y base (verificado: `planes-oficio.ts:84-86` y `supabase/40_suscribir_y_autovalidacion.sql:421`). **J desconfía**: la 3.1 dice «sin aprobar ni refrendar» y en la 3.5-3.8 Control Interno pulsa **«Aprobar y suscribir»** y la ventana dice **«Aprobar y suscribir el plan»** y **«Antes de aprobar:»** (`Oficio.tsx:159`, `:170`, `:179`). La 3.7 son 5 clics seguidos con poca voz. Nadie dice que **el plan lo firma el alcalde** (3.8, `:294`).          |
| 3.9 Despacho (≈6:30)                     | 3   | 5   | A J le encanta («lo ve todo, pero no cambia nada»). Para D es débil: **la ausencia de botones no se ve** si no se compara con lo que veía Control Interno un momento antes.                                                                                                                                                                                                                                                                                                                                             |
| Cap. 4 seguridad (6:40-8:20)             | 5   | 4   | M7 (4.1-4.3) es el mejor momento de la demo para los dos. **D desconfía** en la lámina 4.4 «Cualquier alteración rompe la cadena y se detecta» (`:328`): la huella es SHA-256 sin clave (`01_schema.sql:166-174`); quien tenga acceso de dueño a la base podría recalcular la cadena (el propio `RESUMEN_EJECUTIVO.md:38-39` lo admite: «el dueño de la base sí podría alterarla»). 4.7 (consola HTTP 422): D 5, **J 2** (no entiende la consola).                                                                      |
| Cap. 5 arquitectura y carga (8:20-9:55)  | 5→3 | 1   | **J se pierde por completo**: «FastAPI», «JWKS», «rol ce_app», «tope de tamaño (413)», «dos zonas horarias» (`:362-416`). D se interesa, pero las etiquetas de versión van en **10,5 px** (`datic.css:226`) y los pies en **12 px** (`datic.css:19`): ilegibles en un proyector. **D desconfía** en 5.7a: la voz dice «cero errores» y la lámina muestra **«99 errores · en estudio»** (`:429`); el pie dice en pantalla **«dato del coordinador, por verificar»** (`:430`).                                            |
| Cap. 6 agentes (9:55-10:40)              | 3   | 4   | J siente orgullo. D desconfía de «IA que se revisa a sí misma» (los validadores también son agentes). 6.4 muestra 4 tarjetas en una sola frase (`:462`, 900 ms cada una): nadie las lee. 6.2 «PDF visibles» (`:460`) asusta a J si no se aclara que era **entre cuentas internas**.                                                                                                                                                                                                                                     |
| Entrega y cap. 7 (10:40-11:40)           | 5   | 4   | Lo que D vino a oír. **Choque**: la voz dice «cuatro decisiones» (`:497`) y la presentación dice «once decisiones» (`docs/datic/PRESENTACION_DATIC.md:134`). La lámina dice «Opciones A, B1 y B2» sin explicarlas (`:500`).                                                                                                                                                                                                                                                                                             |
| Cierre 7.7-7.8 (11:40-12:00)             | 3   | 5   | Crédito exacto en la voz (7.8a-7.8b, `:517-526`): correcto. Detalle: en la pantalla final falta la coma después del nombre y el punto final (`capas.html:32`).                                                                                                                                                                                                                                                                                                                                                          |

**Lectura global**: la parte en vivo (cap. 2 a 4) sostiene la atención; los dos baches son el **arranque jurídico** (casi 2
min sin app) y el **capítulo 5** para J. La desconfianza de D viene casi siempre de **una palabra de más** («se nota»,
«cualquier alteración», «cero errores», «base real») o de **textos de trabajo en pantalla** («CLAUDE.md», «por verificar»).

---

## 2. Preguntas que haría el Director de DATIC al terminar

| #   | Pregunta                                                                      | ¿La demo la responde?                               | Propuesta (≤ 18 palabras, real, con fuente)                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | «Lo que vimos, ¿estaba conectado a la base real?»                             | No (y la 1.15 y la 3.6 hablan de «la base»)         | Voz 1.11: «Todo lo que verán usa datos de ejemplo, sin conexión a la base real; ningún nombre es real.» (`datos/demo/index.ts:1`)                                                                                        |
| 2   | «¿Dónde están físicamente los datos? ¿Salen del país?»                        | No                                                  | Para la sesión de preguntas (no en la voz): Supabase en Estados Unidos (East US); análisis en `GOBIERNO_Y_OPERACION.md` §10 (`:271-275`).                                                                                |
| 3   | «La prueba de 240 usuarios, ¿contra producción?»                              | Ambiguo: la voz dice «contra la base real» (`:421`) | Voz 5.7a: «En la base de prueba: doscientas cuarenta personas a la vez, sin errores, en menos de un segundo.» (solo si los runs se verifican antes; ver §5)                                                              |
| 4   | «¿Por qué 240 usuarios responden más rápido (0,26 s) que 80 (1,07 s)?»        | No; salta a la vista en la lámina (`:425-429`)      | No lo sé; **por verificar** con los runs antes del viernes. Erika debe tener la respuesta o la lámina no debe invitar la pregunta.                                                                                       |
| 5   | «¿Quién mantiene esto si Erika no está? ¿Quién lo revisó, aparte de agentes?» | No                                                  | Para la sesión de preguntas: «Los validadores también son agentes; por eso pedimos un responsable técnico de DATIC.» (enlaza con la 7.5, `PRESENTACION_DATIC.md:144`). Riesgo de persona clave: documento por verificar. |
| 6   | «¿La IA tuvo acceso a datos reales?»                                          | No                                                  | Para la sesión de preguntas, solo con lo registrado: en producción los agentes ejecutaron scripts ya validados y lecturas de verificación, con autorización de Erika (CLAUDE.md, regla de Supabase del 4-dic-2026).      |
| 7   | «¿Quién paga hoy el servidor de preproducción (Render)?»                      | No; el diagrama lo nombra (`:386`)                  | Para la sesión de preguntas. Erika debe tener la respuesta lista (CLAUDE.md, «RENDER», 8-dic-2026). Tiene datos ficticios y apunta a la base de prueba.                                                                  |
| 8   | «¿Qué impide que alguien salte las reglas de `main`?»                         | En parte (5.6a dice que se prueba cada cambio)      | Para la sesión de preguntas: hoy un administrador puede saltarlas y no se exige revisión; se corrige al final (hallazgo F-2, CLAUDE.md).                                                                                 |
| 9   | «De los 42 hallazgos del auditor, ¿cuántos siguen abiertos?»                  | No (6.1 dice «convertidos en tareas»)               | No lo sé: **por verificar** el conteo en `AUDITORIA_DATIC.md` y `AUDITORIA_DATIC_BLOQUE_C.md` antes de la cita.                                                                                                          |
| 10  | «¿Hay integración con ORFEO o es carga manual?»                               | En parte (1.8 y 1.9)                                | Voz 2.1: «Llega un oficio de un organismo de control; el enlace también puede registrarlo a mano.» (`comun.tsx:81`)                                                                                                      |
| 11  | «¿Qué decisiones nos tocan: cuatro u once?»                                   | Contradicción con la presentación                   | Voz 7.1: «De DATIC necesitamos once decisiones; hoy, las cuatro urgentes. Primera: dónde vive la producción.» (`PRESENTACION_DATIC.md:134`)                                                                              |
| 12  | «¿Y si Supabase se cae? ¿Probaron restaurar?»                                 | En parte (4.10 copia diaria)                        | Para la sesión de preguntas: restauración probada en el proyecto de prueba (CLAUDE.md, bloqueo 4); restauración en otro servidor **nunca probada** (`RESUMEN_EJECUTIVO.md`, «Siguen abiertas»).                          |

Lo que la demo ya responde bien: permisos en la base (3.6), roles (1.13-1.16, 3.9), integridad (4.1-4.3), registro cerrado
(4.7), copias (4.10), arquitectura (5.1-5.6b), límites de carga dichos con honestidad (5.7b) y qué se le pide (7.1-7.5).

---

## 3. Frases exageradas, vagas, demasiado técnicas o posiblemente falsas

| Frase / capa                                                                                                                                 | Problema                                                                                                                                                                                                                                           | Reescritura propuesta (≤ 18 palabras)                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.7a voz «Contra la base real: doscientas cuarenta personas a la vez, cero errores, menos de un segundo.» (`:421`)                           | **Posiblemente falsa o engañosa**: (a) era `control-entes-prueba`, no producción; (b) el dato está marcado «por verificar» y el guion prohíbe que la voz afirme algo así (`GUION_DEMO_DATIC_FINAL.md:28`); (c) la misma lámina muestra 99 errores. | «En la base de prueba: doscientas cuarenta personas a la vez, sin errores, en menos de un segundo.» Solo si el validador confirma el run.             |
| Pie de 5.7a «dato del coordinador, por verificar» (`:430`); pies con «CLAUDE.md del proyecto» (`:344`, `:390-391`); «(según Erika)» (`:119`) | Textos de trabajo en pantalla: ante D parecen borrador; «por verificar» proyectado destruye la cifra.                                                                                                                                              | Pies públicos: «GitHub Actions, 8-dic-2026, corrida N»; «Prueba en producción, 7-dic-2026»; «Relato de la Oficina». La traza fina, al PDF.            |
| Lámina 5.7a: las cuatro barras miden 100 % (`(ok ? 100 : 100)`, `:422`)                                                                      | La barra no dice nada; parece error.                                                                                                                                                                                                               | Ancho proporcional al p95 (como en 5.7b) o quitar la pista.                                                                                           |
| 2.6 «Del PDF se calcula su huella digital: si alguien lo cambia después, se nota.» (`:240`)                                                  | Exagerada: se guarda la huella; no hallé comparación automática (por verificar).                                                                                                                                                                   | «Del PDF se guarda su huella digital: con ella se prueba después que el soporte no cambió.»                                                           |
| Lámina 4.4 «Verificable · Cualquier alteración rompe la cadena y se detecta.» (`:328`)                                                       | Exagerada ante un ingeniero: SHA-256 sin clave (`01_schema.sql:166-174`); el dueño de la base podría recalcularla.                                                                                                                                 | «Verificable · Alterar un registro sin rehacer toda la cadena la rompe, y se detecta.»                                                                |
| 0b.3 «Quien ejecuta los recursos públicos es quien responde ante los organismos de control por cada hallazgo.» (`:53`, Ley 610 arts. 1 y 3)  | Ley 610 trata la responsabilidad **fiscal**, que exige daño patrimonial; «responde… por cada hallazgo» se acerca a lo que el abogado prohibió (`FUENTES_NORMATIVAS_DEMO.md:27`). Riesgo para J.                                                    | «Cada hallazgo tiene un responsable: la dependencia que gestiona esos recursos debe corregirlo.» Rótulo sin Ley 610; norma: confirmar con el abogado. |
| 0b.1 «…este es uno de los que más pesan.» (`:46`)                                                                                            | Vaga; no aporta y retrasa la app.                                                                                                                                                                                                                  | Quitarla (ver §5).                                                                                                                                    |
| 0b.2 «El alcalde dirige el gasto y la contratación; sus secretarios lo ejercen por delegación.» (`:50`)                                      | Correcta según la tabla del abogado, pero pone al alcalde como figura de riesgo ante un tercero; no la necesita D.                                                                                                                                 | Quitarla (ver §5).                                                                                                                                    |
| 3.5-3.8: botón y ventana «Aprobar y suscribir» / «Antes de aprobar:» (`Oficio.tsx:159`, `:170`, `:179`)                                      | Contradice la 3.1 («sin aprobar ni refrendar») en la misma escena.                                                                                                                                                                                 | Rótulo en la 3.5: «Este botón pasará a llamarse “Registrar la suscripción” (decisión de Erika)». O renombrarlo en la app antes del viernes.           |
| 3.8 «Ahora sí: todo validado, el plan queda listo para suscribirse.» (`:294`)                                                                | No dice quién firma (regla de Erika: lo firma el alcalde).                                                                                                                                                                                         | «Ahora sí: todo validado; el plan queda listo para que el alcalde lo firme.»                                                                          |
| 5.4 «Cuatro capas lo protegen: token verificado, rol limitado, tope de tamaño y auditoría encadenada.» (`:397`)                              | Demasiado técnica para J.                                                                                                                                                                                                                          | «Cuatro candados: identidad verificada, permisos mínimos, límite de tamaño y auditoría encadenada.»                                                   |
| 5.6a «…GitHub Actions lo prueba en cada cambio, en dos zonas horarias.» (`:401`)                                                             | «Dos zonas horarias» desconcierta a J.                                                                                                                                                                                                             | «Todo vive en un solo repositorio, y cada cambio se prueba automáticamente antes de aceptarse.»                                                       |
| 6.2 «…halló el registro abierto y PDF visibles; se corrigieron el mismo día.» (`:460`)                                                       | «PDF visibles» suena a filtración pública; eran visibles para cuentas internas activas (S-1, CLAUDE.md).                                                                                                                                           | «La de seguridad halló el registro abierto y soportes visibles entre dependencias; se corrigieron el mismo día.»                                      |
| 7.1 «De DATIC necesitamos cuatro decisiones…» (`:497`) + «Opciones A, B1 y B2» (`:500`)                                                      | Choca con «once decisiones» (`PRESENTACION_DATIC.md:134`); A/B1/B2 sin explicar.                                                                                                                                                                   | Voz: ver pregunta 11 del §2. Lámina: «Supabase de pago · Supabase en servidor de la Alcaldía · base y backend propios».                               |
| Portada «unos 10 minutos» (`capas.html:8`)                                                                                                   | El guion estima ~12:00 (`GUION_DEMO_DATIC_FINAL.md:72`).                                                                                                                                                                                           | «unos 12 minutos» (o la duración medida).                                                                                                             |
| 1.12 rótulo «Super administrador · menú completo» (`:176`)                                                                                   | Falta la regla de Erika: la Privada es el Super administrador.                                                                                                                                                                                     | Rótulo: «Super administrador: Secretaría Privada · menú completo».                                                                                    |

Comprobado: ninguna voz ni capa dice «tiempo real» (grep en `guion-datic.js` y `capas.html`, 0 resultados); el crédito
de la voz (7.8a-7.8b) es el texto exacto pedido; no se citan los arts. 78-82 del Decreto Ley 403 de 2020.

---

## 4. Momentos «wow»

| Momento                            | ¿Funciona?                      | Por qué                                                                          |
| ---------------------------------- | ------------------------------- | -------------------------------------------------------------------------------- |
| M7 · alterar y detectar (4.1-4.3)  | **Sí, el mejor**                | Acción en vivo, causa y efecto visibles en 10 s; D y J lo entienden.             |
| M5 · suscribir bloqueado (3.5-3.6) | **Sí para D**; J duda           | Texto idéntico pantalla/base (verificado). Lo ensucia la palabra «Aprobar» (§3). |
| M3 · festivo del 8-dic (2.3)       | **Sí**                          | Concreto y cercano (la demo es esa semana).                                      |
| M12 · 240 usuarios (5.7a)          | Puede ser enorme, hoy es frágil | Contradicción voz/lámina y «por verificar» en pantalla.                          |
| M1 · «Reproducir» (1.6)            | A medias                        | Anima, pero no responde la pregunta que la demo acaba de plantear (1.4).         |
| M8 · HTTP 422 (4.7)                | Sí para D, no para J            | Consola: técnica.                                                                |
| M6 · Despacho sin botones (3.9)    | **No impresiona**               | Una ausencia no se ve sin comparar.                                              |
| M4 · huella del PDF (2.6)          | Poco                            | Abstracto; un aviso corto con números.                                           |
| Diagramas M9-M11                   | Sí para D, no para J            | Bien armados; letra pequeña.                                                     |
| Galería de agentes (6.1-6.4)       | A medias                        | 6.4 muestra cuatro tarjetas en una frase.                                        |

**Tres ideas concretas y reales para subir el impacto sin pasar de 12 min** (ninguna inventa datos; todas usan lo que ya
hace la app o una cifra con fuente):

1. **Remate de la pregunta del lunes (1.6, +0 s).** Tras los 5 s de «Reproducir», halo sobre las cifras del Centro de mando
   «sin respuesta registrada» y «por vencer en término» (`frontend/src/features/mando/PantallaMando.tsx:404-411`) con el
   rótulo «La pregunta del lunes, respondida». Cierra el arco que abren la 1.4 y la 0.4.
2. **El Despacho, comparado (3.9, +0 s).** Rótulo en la 3.9: «Control Interno veía: Aprobar y suscribir · Editar plan ·
   Eliminar. El Despacho: ninguno.» Botones reales según `PantallaPlanes.tsx:1553-1575` y `dominio/planes.ts:712`
   (`CONSTRUCCION_DEMO_DATIC.md:132`). Convierte una ausencia en algo visible.
3. **Una cifra que se ve caer (6.4, +0 s).** Cambiar la voz de la 6.4 por «La prueba de carga halló una consulta de dos
   segundos que baja a dieciocho milésimas.» y animar el contador 2169 → 18 ms en su tarjeta (`VALIDACION_B44.md:102`;
   decir que la corrección, el script 49, está en revisión, como ya dice la tarjeta).

Además (ahorra tiempo para las tres): abrir con la pregunta. Mover la lámina de la 1.4 («¿Qué vence esta semana, y quién
debe responder?») al segundo 0 como gancho, y acortar el capítulo 0b (ver §5).

---

## 5. Lista de cambios priorizada (para el constructor)

### Imprescindibles (antes del viernes)

1. **5.7a**: no decir la cifra hasta que otro agente verifique los runs (regla del guion, `GUION_DEMO_DATIC_FINAL.md:28`).
   Verificada: voz «En la base de prueba: doscientas cuarenta personas a la vez, sin errores, en menos de un segundo.»;
   quitar «por verificar» y «dato del coordinador» del pie (`guion-datic.js:430`); barras con ancho real (`:422`). Tener
   lista la respuesta a «¿por qué 240 es más rápido que 80?» o no se muestra la de 80 con su p95.
2. **Pies de lámina públicos**: quitar «CLAUDE.md», «según Erika», «por verificar», «dato del coordinador» de la pantalla
   (`guion-datic.js:119`, `:344`, `:390-391`, `:430`); subir los pies de 12 px y las etiquetas de 10,5 px a 16 px o más
   (`datic.css:19`, `:223`, `:226`), o dejar en pantalla solo lo legible y llevar la traza al PDF.
3. **«Aprobar» en planes** (3.5-3.8): rótulo en la 3.5 que diga que el botón pasará a «Registrar la suscripción» (o
   renombrarlo en la app con su PR, pruebas y validación antes de construir). 3.8: «…listo para que el alcalde lo firme.»
4. **0b.3** reescrita sin Ley 610 («Cada hallazgo tiene un responsable: la dependencia que gestiona esos recursos debe
   corregirlo.»), confirmada por el agente abogado; **quitar 0b.1 y 0b.2** (vaga una, riesgosa para el alcalde la otra).
5. **1.11**: decir que la demo no está conectada a la base («…datos de ejemplo, sin conexión a la base real; ningún nombre
   es real.»), para que la 1.15 y la 3.6 no parezcan truco.
6. **Lámina 4.4**: «Alterar un registro sin rehacer toda la cadena la rompe, y se detecta.» (`guion-datic.js:328`).
7. **2.6**: «Del PDF se guarda su huella digital: con ella se prueba después que el soporte no cambió.»
8. **7.1**: alinear con la presentación (once decisiones, cuatro urgentes) y explicar A/B1/B2 en palabras (`:497`, `:500`).

### Recomendables

9. Remate de la 1.6 sobre las cifras del Centro de mando (§4, idea 1).
10. Rótulo comparativo en la 3.9 (§4, idea 2).
11. 6.4 con la cifra 2169 → 18 ms (§4, idea 3).
12. 5.4 y 5.6a en lenguaje llano (§3).
13. 6.2: «soportes visibles entre dependencias».
14. 1.12: rótulo «Super administrador: Secretaría Privada».
15. 2.1: «…el enlace también puede registrarlo a mano.» (aclara 1.8 frente a 2.1).
16. Portada: «unos 12 minutos» (`capas.html:8`); pantalla final con coma tras el nombre y punto final (`capas.html:32`).
17. Hoja de respuestas para Erika (no en la voz): preguntas 2, 5, 6, 7, 8, 9 y 12 del §2.
18. Fuera de la demo: `RESUMEN_EJECUTIVO.md:20` dice «sin prueba de carga todavía»; si la 5.7a se presenta, el
    expediente que D leerá después debe decir lo mismo.

---

## Veredicto

**Necesita cambios.** La parte en vivo (capítulos 2 a 4) ya está para presentarse a DATIC. Antes de que la vea Erika hay
que corregir: la cifra de carga con «por verificar» proyectado y la contradicción «cero errores» frente a «99 errores»;
el botón «Aprobar» que choca con la regla de Control Interno; la 0b.3 por riesgo jurídico; y las frases que prometen de
más («se nota», «cualquier alteración», «contra la base real»). Son cambios de texto y de lámina; ninguno toca la app,
salvo que se decida renombrar el botón.
