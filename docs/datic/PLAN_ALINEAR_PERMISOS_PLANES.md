# Plan para alinear lo que la BASE permite con lo que la PANTALLA muestra · Planes de mejoramiento

- Pedido de Erika (5-dic-2026): «arréglalos… debe concordar lo que hace con lo que muestra». Sobre H1: «revísalo, debe
  ser perfecto, funcionar perfecto y tener congruencia en los roles».
- Criterio: los permisos por rol acordados con Control Interno el 17-nov-2026 (memoria «planes-quien-hace-que»):
  si el rol DEBE poder hacerlo, la pantalla lo muestra; si NO debe, la base lo niega.
- **FASE 1: solo plan.** No se cambió código, base ni Supabase. Autor: agente arquitecto (Claude). **Sin validar**:
  lo debe revisar otro agente antes de implementar.
- **FASE 2 (implementación, 5-dic-2026): rama `feat/permisos-planes-39-40`** con los scripts
  `supabase/39_alinear_permisos_planes.sql` y `supabase/40_suscribir_y_autovalidacion.sql`, sus pruebas y los cambios de
  la 3.0. **Sin validar**: la validará otro agente (regla «ningún agente marca su propio trabajo como validado»). Nada se
  ejecutó en Supabase (ni prueba ni producción). Estado detallado en §16.
- Citas `archivo:línea` válidas en `origin/main` `d16c45b` (5-dic-2026). Se leyeron en `61ec4d9`, `420b446`, `b997309`
  y `d16c45b` según la ronda; entre `b997309` y `d16c45b` las carpetas de código (`supabase`, `frontend/src`, `src`,
  `tests`, `backend`) solo cambiaron en archivos `README.md` (`git diff --stat b997309 d16c45b`), así que las citas
  de la ronda 3 siguen iguales. Las de la matriz y del informe de validación del PR #88 se leyeron en `61ec4d9`.
- **Ronda 2 (5-dic-2026)**, tras la validación del PR #89 (`pruebas-ramas/informes/validacion-pr89.md`, «no apruebo
  todavía»): rama al día con `origin/main` `420b446`. Entre `61ec4d9` y `420b446` cambiaron, de lo citado, solo
  pruebas (correos ficticios a `@ficticio.test` y casos nuevos del backend); las citas que se movieron se corrigieron
  (`tests/rol-aplicacion.test.mjs`). Correcciones: H1 actúa en cualquier entrada a ejecución, cierra «Nuevo plan» ya en
  ejecución y el plan sin hallazgos (§1.3-§1.5); H10 dice dónde va la regla y qué pruebas se repiten (§9); H3-A cierra
  el cambio del Super administrador a un hallazgo enviado (§2.2); cascada de H4 (§4); lista de pruebas (§11); efectos
  sobre la 2.6.0 (§14); H9 y H11 (§0); el «38 reservado», por verificar (§0).
- **Ronda 5 (5-dic-2026)**, tras la cuarta validación (`pruebas-ramas/informes/validacion-pr89-ronda4.md`): con
  `pm.interno` (papelera) `formulacion_enviado_uid` conserva el valor de la fila (§2.2); hallazgo nuevo H14 sobre el
  cambio de correo de una cuenta y las comparaciones por correo (§15). Citas leídas en `d16c45b`.
- **Ronda 4 (5-dic-2026)**, tras la tercera validación (`pruebas-ramas/informes/validacion-pr89-ronda3.md`): rama al
  día con `origin/main` `d16c45b` (une el PR #87, que solo movió imágenes, `tokens.json` y documentos; ninguno de los
  archivos citados aquí cambió de lugar). Las citas nuevas de esta ronda se leyeron en `d16c45b`. Correcciones: la
  columna `formulacion_enviado_uid` de H3-A queda protegida (§2.2), el orden de la lista de hallazgos es igual en base
  y pantalla (§1.5) y la excepción de «Importar Excel» menciona los avances importados (§1.4).
- **Ronda 3 (5-dic-2026)**, tras la segunda validación (`pruebas-ramas/informes/validacion-pr89-ronda2.md`, «no
  apruebo»): rama al día con `origin/main` `b997309`; las citas de esta ronda se leyeron en ese commit. Correcciones:
  **H13 nuevo** (el Super administrador escribe directo el estado de la formulación o la fecha del SIA; §1.6);
  **H10 ampliado** (un requerimiento puede quedar cerrado sin pasar por `cerrar_requerimiento`; §9.1); textos de H1
  iguales de verdad a los de la pantalla y observaciones pendientes también en la base (§1.5); excepción consciente de
  «Importar Excel» para que Erika decida (§1.4); orden de los disparadores (§1.7); H3-A por id de usuario y hallazgos
  ya validados (§2.2-§2.3); fases de `tests/rol-nulo-niega.test.mjs` y citas corregidas (§3, §7, §8, §11).
- Trabajo ligero: solo lectura de archivos y `git`; no se corrieron pruebas, compilaciones ni PostgreSQL (hay otro
  agente con pruebas pesadas). Por eso todo lo que dependa de ejecutar algo queda «por verificar».

---

## 0. Resumen para Erika (en sencillo)

| # | Qué pasa hoy | Qué se propone | Dónde se cambia | Decisión |
|---|---|---|---|---|
| H1 | Se puede «Aprobar y suscribir» un plan aunque Control Interno no haya validado todos sus hallazgos | Que **nadie** pueda suscribirlo mientras falte validar un hallazgo; el aviso dice cuáles | Base + pantalla 3.0 | **Aprobada por Erika (5-dic): bloquear** |
| H2 | La base deja a Control Interno reportar avances (la pantalla no) y no revisa que el plan esté suscrito ni el hallazgo validado | La base lo niega a Control Interno y exige plan suscrito y hallazgo validado | Base (+ limpieza en 3.0) | Acordado |
| H3 | El Super administrador puede enviar y validar su propio trabajo | Que nadie valide lo que él mismo envió o reportó | Base + pantalla 3.0 | **Aprobada por Erika (5-dic): variante A** |
| H4 | La base deja a Control Interno borrar acciones (la pantalla no) | La base lo niega; borrar un hallazgo completo sigue funcionando | Base | Acordado |
| H5 | La base deja a la dependencia crear planes y hallazgos «a mano» (la pantalla solo por el cargue del informe) | Solo por el cargue del informe | Base | Acordado |
| H6 | La dependencia puede subir y ver sus documentos en la base, pero la pantalla le oculta la pestaña | Mostrarle la pestaña «Documentos» (solo los suyos, sin papelera) | Pantalla 3.0 | Acordado |
| H7 | El mensaje dice «Solo Control Interno…» pero también deja al Super administrador | Corregir el texto | Base + demo | Acordado |
| H8 | El aviso de informe repetido muestra el **correo** de quien lo cargó | Mostrar la dependencia (o «Control Interno») y la fecha, sin correo | Base | Acordado |
| H10 | La base no exige soporte al reportar avance ni PDF al cerrar un requerimiento (solo la pantalla); además, un requerimiento puede **crearse ya cerrado** o el Super administrador puede **cerrarlo directo**, sin PDF y sin pasar por la función de cierre | La base exige el soporte, y un requerimiento solo se cierra con la función de cierre | Base | Acordado |
| H13 (nuevo, ronda 3) | El Super administrador puede poner directo un hallazgo en «validado» o anotar la fecha del SIA, sin pasar por enviar y validar | Esas columnas solo cambian con las funciones del módulo, para **todos** los roles | Base | Acordado (es la regla que ya rige para los demás roles) |
| H14 (nuevo, ronda 5) | El Super administrador puede cambiar directo el correo de una cuenta en `profiles`; algunas comparaciones usan el correo | Que el correo solo cambie por «Cambio de titular» y que las comparaciones usen el id (§15) | Base (script aparte, después del 39 y el 40) | **Erika (5-dic): no se hace nada** |
| H12 | Las cuentas ficticias de la demo usan el dominio real `@cali.gov.co` | Dominio reservado de ejemplo `@ejemplo.test` | Demo 3.0 + pruebas | Acordado, con un ajuste (§H12) |

### Decisiones de Erika (5-dic-2026), que mandan sobre las opciones de este plan

| Tema | Decisión | Dónde queda |
|---|---|---|
| H1 | **APROBADA**: el plan se suscribe con sus hallazgos, pero **solo cuando Control Interno validó la formulación de todos** (bloqueo en base y pantalla, todos los roles) | Script 40 (§1.5) y pantalla 3.0 |
| H3 | **APROBADA, variante A** (§2.2): nadie valida su propio trabajo; el Super administrador conserva la opción de validar como respaldo, **nunca sobre lo que él mismo envió o reportó** | Script 40 (§2.2) y pantalla 3.0 |
| §2.3 | **REEMPLAZADA (Erika, 5-dic-2026, «nooo es verdad el [que] cambia la causa o las acciones es la dependencia»; «control interno revisa y valida y devuelve»; eligió «No, bloquearlo»):** el Super administrador **nunca** cambia el análisis de causa ni las acciones (crear, cambiar, borrar), en ningún estado; si hay un error, Control Interno devuelve el hallazgo y la dependencia corrige y reenvía. Ya no existe «vuelve a enviado» | Script 40 (§2.3) y pantalla 3.0 |
| H2 (ajuste) | **El Super administrador tampoco reporta avances** (Erika, 5-dic-2026, tras el informe del experto en Control Interno): reporta solo la dependencia (secretario o enlace); Control Interno revisa. «Importar Excel» igual | Script 40 (`pm_reportar_avance`) y pantalla 3.0 |
| H15 (nuevo) | **Prórrogas:** las concede la Contraloría; en la app las **registra Control Interno** (el Super administrador, como respaldo). Se corrige el error de que Control Interno no podía | Script 39 (`pm_resolver_prorroga`) |
| §1.4 «Importar Excel» | **Se queda como está** (opción 1: mantener la excepción; no se agrega ninguna regla en `pm_importar`) | Sin cambio; se escribe como excepción del proceso en el documento para DATIC |
| H14 (§15) | **NO se hace nada** («déjalo como está»): no se implementa el disparador de `profiles` | Sin cambio |
| H12 (§10) | Se usa el dominio reservado `@ficticio.test` (alternativa que el plan propone, la misma de las pruebas de la base) | Demo 3.0 y pruebas; estado en §16 |
| Resto | H2, H4, H5, H6, H7, H8, H10 ampliado, H13, `formulacion_enviado_uid` con sus tres puntos, orden de disparadores, textos iguales base/pantalla y orden de la lista de hallazgos: **tal como dice este plan** | Scripts 39 y 40 y pantalla 3.0 |

Consecuencia sobre el reparto de scripts: como H1 y H3-A ya están decididos, el **40 sí se escribe**. El **39** lleva lo
que no depende de decisiones (H2, H4, H5, H7, H8, H10, H13) y el **40** lleva H1, H3-A, §2.3 (bloqueo, ver arriba), H2 ajustado para el Super administrador y `formulacion_enviado_uid`. El 39 lleva además H15.
El 38 lo tomó la rama `feat/respaldo-diario` (`supabase/38_respaldo_diario.sql`, verificado en esa rama el 5-dic-2026),
por eso aquí van el 39 y el 40.

Lo más importante:

1. **Nada de esto daña datos.** Las reglas nuevas se aplican hacia adelante: no cambian planes, hallazgos ni avances
   que ya existen.
2. **La 2.x ya está retirada** (salida de emergencia `?version=2` vencida el 5-dic-2026, `src/index.html:6-23`). Los
   cambios de la base solo le quitarían a Control Interno, en la 2.x, cosas que ya no debe hacer. **Pero** hay una
   copia vieja de la 2.x (la 2.6.0) en `sentisalud.github.io` conectada a producción (memoria «enlaces-correo-filtro»):
   quien entre por ahí verá los efectos que se detallan en §14. Recomendación: retirar esa copia (decisión suya; no es
   nuestro repositorio) o avisar a Control Interno antes de ejecutar en producción.
3. Se escriben **dos scripts nuevos**: el **39** con lo acordado (H2, H4, H5, H7, H8, H10, H13) y el **40** con H1 y H3
   (ya decididos por Erika el 5-dic). Número provisional: el 35 es del cifrado del celular (`supabase/36_rol_nulo_niega.sql:34`)
   y el 37 es el rol del backend. Que la rama `feat/respaldo-diario` haya reservado el 38 me lo dijo el coordinador,
   pero esa rama no tiene un script 38 ni lo menciona en sus documentos (revisión del validador): **por verificar**.
   No cambia nada, porque al unir se usa el siguiente número libre.
4. H9 y H11 de la matriz no piden ningún cambio de código ni de base (H9: la memoria coincide con el código; H11: es
   un texto del guion de la demo).
5. Ninguno usa la palabra que el conector de Supabase rechaza: las políticas se cambian con `alter policy` y el
   disparador nuevo se crea solo si no existe.

---

## 1. H1 a fondo: «Aprobar y suscribir» con hallazgos sin validar

### 1.1 El ciclo real del plan, paso a paso, en el código vigente

| Paso | Quién lo hace | Qué cambia | Fuente |
|---|---|---|---|
| 1a. Cargar el informe de la Contraloría (PDF del informe final) | Dependencia (secretario o enlace), Control Interno o Super administrador | Se crea el plan **en formulación** y sus hallazgos en **borrador** | Pantalla: «Cargar informe de la Contraloría» (dependencia) `frontend/src/features/planes/PantallaPlanes.tsx:929`; «Importar Excel» (A y C) `:537`. El lector del PDF arma el plan con `estado: 'formulacion'` `frontend/src/dominio/planes-importar.ts:566`. Base: `pm_importar` deja «formulación» si es la dependencia `supabase/29_planes_importa_dependencia.sql:65`; hallazgos nuevos en borrador `28_planes_quien_hace_que.sql:111-112` |
| 1b. Importar un plan YA formulado (Excel PM_01 o F14 de un plan suscrito antes) | Control Interno o Super administrador | Plan **en ejecución** y hallazgos **validados** desde el inicio | `planes-importar.ts:752` (`estado: 'en_ejecucion'`); `29:65`; `28:104-108` (importado por función: si el plan no está en formulación, el hallazgo queda «validado») |
| 2. Asignar hallazgos ajenos a su dependencia | Control Interno (traslados) | `dependencia_id` del hallazgo | `18_planes_pdf_y_traslados.sql:35-37` (escritura A y C) |
| 3. Formular: análisis de causa (5 porqués, espina de pescado, árbol) y acciones | Solo la dependencia dueña del hallazgo, en borrador o devuelto (el Super administrador corrige) | Columnas `causa_*` y filas de `pm_acciones` | Pantalla: `frontend/src/dominio/formulacion.ts:40-52` (`puedeFormular`); botón «Acción» `features/planes/Formulacion.tsx:143-147`. Base: guarda del hallazgo `28:134-147`; Control Interno no crea ni reescribe acciones `31_seguimiento_daci_metas.sql:31-45` |
| 4. Enviar a Control Interno | La dependencia dueña (o el Super administrador) | `formulacion_estado = 'enviado'`, `formulacion_enviado_por` (correo), fecha | `36_rol_nulo_niega.sql:104-130` (vigente); requisitos: método, causa raíz ≥ 10 caracteres y al menos una acción `36:119-124` |
| 5. Validar o devolver (devolver exige observación) | Control Interno o Super administrador | `formulacion_estado = 'validado'` o `'devuelto'` | `28:295-320`; pantalla `formulacion.ts:55-56`, `Formulacion.tsx:170-190` |
| 6. Anotar el cargue en el SIA Contralorías | Dependencia (sus hallazgos validados), Control Interno o Super administrador | `sia_cargado_at` | `28:323-342` |
| 7. **Aprobar y suscribir** | **Control Interno o Super administrador** (`ctx.edita`), con el plan en formulación | `pm_planes.estado = 'en_ejecucion'`, `fecha_suscripcion`, `radicado_orfeo` | Botón `PantallaPlanes.tsx:1548-1551` (`EDITA` = A y C, `:97`); ventana `features/planes/Oficio.tsx:128-157`; base: actualizar el plan solo A y C `28:207-212` (la dependencia no cambia el estado `28:78-83`) |
| 8. Ejecutar y reportar avances | La dependencia, con plan suscrito y hallazgo validado (solo en pantalla) | `pm_avances` | Pantalla `PantallaPlanes.tsx:225-229`; base `22_fecha_colombia.sql:170-204` (no lo exige: ver H2) |
| 9. Validar avances, calificar, verificar metas, registrar la evaluación de la Contraloría | Control Interno o Super administrador | `pm_avances`, `cal_*`, `daci_*`, `eval_cgsc*` | `19_planes_calificacion_cgsc.sql:116-150`; `31:37-45`; `28:138-141` |

**Qué hace exactamente «Aprobar y suscribir» (paso 7):**

- Quién lo ve: solo Control Interno y el Super administrador, con el plan en formulación y el script 19 instalado
  (`PantallaPlanes.tsx:1548`).
- Qué revisa antes (bloqueos): que el plan tenga acciones, que ningún hallazgo esté sin acciones y que no haya
  observaciones de Control Interno pendientes (`frontend/src/dominio/planes-oficio.ts:62-65`). **No revisa
  `formulacion_estado`.** La 2.x revisa lo mismo (`src/js/19-planes-de-mejoramiento.js:1380-1381`).
- Qué cambia en la base: un `update` directo del plan con `estado = 'en_ejecucion'`, la fecha de suscripción y el
  radicado (`Oficio.tsx:136-140`); la base no tiene ninguna regla sobre los hallazgos al pasar a ejecución (la guarda
  del plan solo frena a la dependencia, `28:77-83`).
- Consecuencias: los plazos empiezan a contar (las acciones de planes en formulación no cuentan para vencimientos,
  `frontend/src/dominio/planes.ts:707-710`), se habilita «Reportar avance» (`PantallaPlanes.tsx:224-229`) y, si el
  plan tiene un oficio abierto, ofrece registrar la respuesta (`Oficio.tsx:144-151`).
- **Hay un segundo camino al mismo resultado:** «Editar plan» tiene el selector «Estado» con «En ejecución»
  (`features/planes/Formularios.tsx:271-279`) y no pasa por ningún bloqueo. Por eso la regla tiene que estar en la
  base, no solo en la ventana de aprobar.

**Qué pasa después con los hallazgos no validados de un plan ya suscrito:**

- Se pueden seguir formulando, enviando y validando: ni la guarda del hallazgo (`28:134-137`), ni
  `pm_enviar_formulacion` (`36:116-124`), ni `pm_revisar_formulacion` (`28:306-313`) miran el estado del plan.
- La pantalla no deja reportar avances de esas acciones (`reportarHabilitado`, `formulacion.ts:77-78`, usado en
  `PantallaPlanes.tsx:229`), pero la base sí lo permite hoy (H2).
- Efecto real: el plan queda «en ejecución» y sus plazos corren para acciones que Control Interno aún no aprobó.

### 1.2 Contraste con el proceso acordado

- Memoria «planes-quien-hace-que» (respuestas de Control Interno, 17-nov-2026): «(1) CI VALIDA o DEVUELVE las
  acciones propuestas para ajuste; **validado, la dependencia carga el PM en SIA Contralorías**». El orden es:
  formular → validar → SIA. Suscribir con hallazgos sin validar contradice ese orden.
- El propio código lo dice: «orden del proceso: formular → enviar → validar → ejecutar y reportar»
  (`formulacion.ts:74-75`) y la ayuda del estado validado: «Formulación validada: la dependencia puede cargarlo en el
  SIA Contralorías» (`formulacion.ts:27-31`).
- `docs/PLANES_DE_MEJORAMIENTO.md:60-82` está **desactualizado**: aún dice «Formulan y editan: `admin` y
  `control_interno`» (`:80`), anterior al script 28. Hay que actualizarlo en la misma entrega (§9).
- No hay en el repositorio un documento oficial que diga si «suscribir» va antes o después del cargue en el SIA
  (por verificar con Control Interno; ver la pregunta de §1.4).

### 1.3 Casos reales que una regla estricta podría romper (leídos en código y semillas, sin consultar producción)

| Caso | ¿Lo rompe la regla propuesta? | Cómo se maneja |
|---|---|---|
| Planes que **ya** están en ejecución con hallazgos sin validar | No | La regla mira solo la **entrada** a «en ejecución» (desde cualquier otro estado). Lo que ya está en ejecución no se toca. Antes de ejecutar en producción se cuenta, solo lectura, cuántos hay (consulta en §12) |
| Planes importados antes del script 28 | No | Sus hallazgos quedaron «validado» por el valor por defecto `28:33` y ya están en ejecución |
| Plan YA formulado que Control Interno importa desde Excel (paso 1b) | No | Entra directo en ejecución (es un `insert`, no un cambio de estado) y sus hallazgos quedan validados (`28:104-108`) |
| Restaurar desde la papelera | No | `pm_restaurar` vuelve a insertar con `pm.interno` (`20_norma_cgsc_y_memoria.sql:354-367`); la regla es sobre `update` y además se salta con `pm.interno` |
| Hallazgo que la Contraloría retira | No | No existe un estado «retirado»; hoy se elimina el hallazgo (papelera, A y C, `PantallaPlanes.tsx:1718-1722`). Eliminado, ya no cuenta |
| Hallazgo agregado a un plan que ya está en ejecución (por ejemplo, un traslado o uno nuevo de Control Interno) | No | Queda en borrador (`28:111-112`), se formula y valida después; mientras tanto no se le reportan avances (con H2, tampoco en la base) |
| Prórrogas | No | Se piden sobre acciones de planes en ejecución (`22:206-225`); no cambian el estado del plan |
| Devolver el plan a «en formulación» con «Editar plan» y volver a suscribir | No | Volver a suscribir exige lo mismo; es lo correcto |
| Pasar un plan de «en formulación» a «cerrado» (por ejemplo, la Contraloría archivó el proceso) | No | Se permite cerrarlo. Pero **no** se puede usar como atajo: el selector «Estado» de «Editar plan» ofrece los tres estados (`Formularios.tsx:271-279`, opciones de `frontend/src/dominio/planes.ts:34-38`), y «formulación → cerrado → en ejecución» saltaría una regla que solo mirara el paso directo (hallazgo del validador del PR #89). Por eso la regla actúa en **cualquier entrada** a «en ejecución»: `new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion'` |
| Reabrir un plan cerrado (cerrado → en ejecución) | Sí, si tiene hallazgos sin validar o sin acciones | Es coherente: un plan en ejecución debe tener todo validado. Los planes viejos (hallazgos «validado» por el 28) se reabren sin problema, salvo que tengan un hallazgo sin acciones |
| Crear con «Nuevo plan» un plan que ya nace «en ejecución» y después agregarle hallazgos | Hoy sí lo permite; se propone cerrarlo | Hoy «Nuevo plan» propone «en ejecución» por defecto (`Formularios.tsx:119`, `:134`). Al crearlo no tiene hallazgos, así que ninguna regla de conteo lo frena; luego los hallazgos que agrega Control Interno entran en borrador (`28:111-112`) y los plazos corren; los que agrega el Super administrador entran **validados sin formular** (`28:104-108`: si el plan no está en formulación). Propuesta (ver §1.5): un plan creado desde la app nace en formulación; para registrar un plan ya suscrito está «Importar Excel» (función del módulo, `pm.interno`) |
| Plan sin hallazgos (o con un hallazgo sin acciones) | Hoy la base lo deja pasar a ejecución | La ventana de aprobar lo frena (`planes-oficio.ts:63-64`), pero «Editar plan» no. Propuesta: la base exige que el plan tenga acciones y que cada hallazgo tenga al menos una, con **exactamente** los textos de la pantalla: «El plan no tiene acciones.» (`planes-oficio.ts:63`; un plan sin hallazgos tampoco tiene acciones, así que es el mismo aviso) y «Hallazgos sin acciones: 3, 5.» (`:64`) |
| Plan con observaciones de Control Interno pendientes en sus acciones | Hoy la base lo deja pasar | La ventana de aprobar lo frena: «N observación(es) de Control Interno pendientes.» (`planes-oficio.ts:57`, `:65`, cuenta `obs_ci_estado = 'pendiente'`), pero «Editar plan» no. **Se bloquea también en la base**, con el mismo texto: es el mismo hueco de «Editar plan» y la regla ya es del proceso (la observación es de Control Interno y la marca atendida Control Interno o el Super administrador desde la pantalla, `Formularios.tsx:1103-1110`, columna permitida a Control Interno en la guarda `31:40`). No deja a nadie sin salida. Los planes importados con observaciones (`29:88`, pendientes desde el archivo) entran por `pm_importar`, que no pasa por la regla |
| «Importar Excel» de Control Interno o el Super administrador (plan ya suscrito) | **No, a propósito: excepción consciente** | `pm_importar` deja el estado que trae el archivo, por defecto «en ejecución», salvo a la dependencia (`29:65`); sus hallazgos quedan «validado» (`28:105-108`, función del módulo) aunque alguno venga **sin acciones** (lo usa la prueba `tests/rls.test.mjs:300`, hallazgo «2» sin acciones, importado en ejecución por Control Interno en `:314`). Es la puerta para traer la historia de planes que ya se suscribieron fuera de la app. Decisión de Erika en §1.4 |
| Corrección de datos por el Super administrador | Sí, a propósito | Si de verdad hace falta, se hace con un script revisado (las funciones del módulo activan `pm.interno`) o validando los hallazgos; no desde la pantalla |

### 1.4 Recomendación para H1 (una sola)

**Bloquear en la base y en la pantalla, para todos los roles (también el Super administrador), toda entrada de un
plan a «en ejecución» (venga de «en formulación», de «cerrado» o al crearlo) mientras el plan no tenga hallazgos,
tenga un hallazgo sin acciones o tenga algún hallazgo que no esté «validado».** Un plan creado desde la app nace
siempre en formulación.

- Mensajes, **idénticos** en base y pantalla (los tres que ya existen en `planes-oficio.ts:63-65` y uno nuevo con el
  mismo estilo): «El plan no tiene acciones.», «Hallazgos sin acciones: 3, 5.», «N observación(es) de Control Interno
  pendientes.» y, nuevo, «Faltan N hallazgo(s) por validar por Control Interno: 3, 5.». La pantalla los muestra todos
  juntos; la base se detiene en el primero que encuentre, en ese mismo orden.
- **Excepción consciente que Erika debe decidir: «Importar Excel».** Control Interno y el Super administrador pueden
  traer un plan ya suscrito directo «en ejecución», con sus hallazgos validados y aunque algún hallazgo venga sin
  acciones (`29:65`, `28:105-108`; §1.3). Opciones:
  1. **Mantenerla (recomendada):** es la única forma de cargar la historia de planes suscritos antes o fuera de la app;
     solo la tienen los dos roles que validan, y queda en la bitácora. Se escribe en el documento para DATIC como
     excepción del proceso.
  2. Dejarla solo al Super administrador.
  3. Quitarla: todo plan importado entra en formulación y se valida hallazgo por hallazgo (mucho trabajo para planes
     viejos, sin ganancia de control).

  Además (ronda 4): el archivo puede traer **avances ya validados y sin soporte**. `pm_importar` los inserta
  directamente en `pm_avances` con estado «validado», quien importa como revisor y la observación «Importado del
  archivo …» (`29:99-104`); ese `insert` no lleva PDF ni radicado (columnas de `29:100-101`) y no pasa por
  `pm_reportar_avance`, así que la exigencia de soporte de H10 tampoco le aplica (solo a la dependencia no se le
  importan avances, `29:99`). Las opciones de arriba valen igual para ellos: con la 1 se mantienen como historia, con
  la 2 solo el Super administrador, con la 3 se dejarían de importar avances (cada uno se reportaría con su soporte).

  Con la opción 1 no cambia nada del importador; con la 2 o la 3 se agrega una regla en `pm_importar` en el script 40.
- El cargue en el SIA **no** bloquea; se muestra como aviso amarillo («N hallazgos validados aún sin anotar el cargue
  en el SIA»). Pregunta para Control Interno (no bloquea este plan): ¿el plan se suscribe antes o después de cargarlo
  en el SIA? Si es después, el aviso se puede volver bloqueo con un cambio pequeño.

Alternativas que se consideraron:

| Alternativa | A favor | En contra |
|---|---|---|
| **A. Bloquear en base y pantalla, todos los roles (recomendada)** | Concuerda con el proceso acordado; cubre también «Editar plan»; nadie la salta desde la pantalla | El Super administrador ya no puede suscribir «a la fuerza»; tendría que validar o pedir a Control Interno |
| B. Bloquear solo en la pantalla (ventana de aprobar) | Cambio mínimo, sin script | «Editar plan» la salta (`Formularios.tsx:271-279`); la base seguiría permitiéndolo: es justo el tipo de diferencia que se quiere eliminar |
| C. Bloquear, pero dejar pasar al Super administrador | Flexibilidad para corregir | Rompe la congruencia de roles que pidió Erika; con H3 el Super administrador tampoco debe aprobar su propio trabajo |
| D. Dejar igual y solo avisar | Ningún riesgo de bloquear un trabajo | No arregla nada: el plan corre plazos sin acciones aprobadas |

### 1.5 Cambio exacto de H1

**Base (script 40, sección H1).** Función nueva de disparador y disparador nuevo (no reemplaza ningún objeto), para
`insert` y para `update` del estado:

```sql
create or replace function public.pm_planes_suscribir_guard()
returns trigger language plpgsql as $$
declare v_n int; v_lista text;
begin
  if public.pm_interno() or auth.uid() is null then return new; end if;
  -- Un plan creado desde la app nace en formulación (para un plan ya suscrito: «Importar Excel», que usa pm.interno)
  if tg_op = 'INSERT' then
    if new.estado = 'en_ejecucion' then
      raise exception 'Un plan nuevo empieza en formulación. Para registrar un plan ya suscrito use «Importar Excel».';
    end if;
    return new;
  end if;
  -- Cualquier ENTRADA a ejecución (desde formulación, desde cerrado, en uno o en dos pasos)
  -- Mismos textos y mismo orden que la ventana de aprobar (frontend/src/dominio/planes-oficio.ts:63-65)
  if new.estado = 'en_ejecucion' and old.estado is distinct from 'en_ejecucion' then
    if not exists (select 1 from public.pm_acciones where plan_id = new.id) then
      raise exception 'El plan no tiene acciones.';
    end if;
    select count(*), string_agg(numero, ', ' order by orden, numero collate "C") into v_n, v_lista
      from public.pm_hallazgos h
     where h.plan_id = new.id and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = h.id);
    if v_n > 0 then
      raise exception 'Hallazgos sin acciones: %.', v_lista;
    end if;
    select count(*) into v_n from public.pm_acciones where plan_id = new.id and obs_ci_estado = 'pendiente';
    if v_n > 0 then
      raise exception '% observación(es) de Control Interno pendientes.', v_n;
    end if;
    select count(*), string_agg(numero, ', ' order by orden, numero collate "C") into v_n, v_lista
      from public.pm_hallazgos where plan_id = new.id and formulacion_estado <> 'validado';
    if v_n > 0 then
      raise exception 'Faltan % hallazgo(s) por validar por Control Interno: %.', v_n, v_lista;
    end if;
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_pm_planes_suscribir_guard'
                   and tgrelid = 'public.pm_planes'::regclass) then
    create trigger trg_pm_planes_suscribir_guard before insert or update of estado on public.pm_planes
      for each row execute function public.pm_planes_suscribir_guard();
  end if;
end $$;
```

- Cubre los tres caminos: «Aprobar y suscribir» (`Oficio.tsx:136-140`), «Editar plan» (`Formularios.tsx:271-279`) y
  la API directa (es la misma tabla), y también el atajo en dos pasos pasando por «cerrado».
- El importador (`pm_importar`, `29:53`) y la papelera (`pm_restaurar`, `20:354`) activan `pm.interno`: no les aplica.
  La restauración de copias usa `session_replication_role = replica` (`scripts/restaurar-respaldo.mjs:94`): los
  disparadores no corren.
- Mismo script, sección H1, en la guarda del hallazgo (`create or replace` de `pm_hallazgos_rol_guard`, copia de
  **la versión del script 39** (§1.6), que a su vez parte de `28:96-150`): hoy un hallazgo que el **Super administrador** agrega a mano a un plan que no está en formulación queda
  «validado» sin formular (`28:105-108`). Propuesta: esa validación automática solo para las funciones del módulo y
  las tareas sin usuario (`public.pm_interno() or auth.uid() is null`); el Super administrador sigue el camino de
  todos (borrador, `28:111-114`). El importador no cambia (usa `pm.interno`).
- Funciones nuevas: sin `current_date` (usar `public.hoy_colombia()` si hiciera falta una fecha); lo exige
  `tests/fecha-colombia.test.cjs:66-75` para toda definición vigente.

- `auth.uid() is null` (SQL Editor, tareas del servidor) y `pm.interno` (funciones del módulo) pasan, igual que en las
  guardas del 28 (`28:77`, `:105`, `:123`). `pm_hallazgos.numero` y `orden` existen (`13_planes_mejoramiento.sql:47`, `:55`).
- Verificación final: el disparador existe y una prueba dentro de la transacción (plan ficticio en formulación con un
  hallazgo en borrador, como en `36`) debe fallar con el mensaje; si no falla, se deshace todo.

**Pantalla 3.0:**
- `frontend/src/dominio/planes-oficio.ts:53-66` (`revisionAprobacion`): agregar, después de `:65`, el bloqueo
  `` `Faltan ${n} hallazgo(s) por validar por Control Interno: ${lista}.` `` (lista con `h.numero` unida con `', '`, como
  `:64`), contando `estadoDe(h) !== 'validado'` (`formulacion.ts:34-35`) solo si `d.v28`; y el aviso amarillo del SIA.
  Los tres textos de `:63-65` no cambian: la base usa esos mismos.
- **Mismo orden de la lista de hallazgos (ronda 4).** La base ordena por `orden` y, si empatan, por `numero` con
  `collate "C"` (orden por código de carácter, igual en cualquier servidor). La pantalla hoy usa el orden en que llegan
  los hallazgos: la capa de datos los pide ordenados solo por `orden` (`datos/supabase/index.ts:585`, `todo(…, 'orden')`)
  y `revisionAprobacion` los filtra sin reordenar (`planes-oficio.ts:54`, `:56`); con dos hallazgos del mismo `orden`
  la lista podría salir en otro orden que la de la base. Cambio: en `planes-oficio.ts:56` (y en la lista nueva de
  hallazgos sin validar) ordenar con `(a, b) => a.orden - b.orden || (a.numero < b.numero ? -1 : a.numero > b.numero ? 1 : 0)`,
  que en JavaScript también compara por código de carácter. `orden` es entero y `numero` texto
  (`13_planes_mejoramiento.sql:55`, `:47`). La prueba de vitest de los textos (abajo) incluye dos hallazgos con el
  mismo `orden` y números «10» y «9» para fijarlo (orden por carácter: «10» antes que «9», en los dos lados).
- `features/planes/Oficio.tsx:185-188`: el mensaje verde dice «Todos los hallazgos tienen acciones…»; cambiar a
  «Todos los hallazgos están validados y tienen acciones…».
- `features/planes/Formularios.tsx:271-279`: la misma regla para **cualquier** entrada a «En ejecución» (también
  desde «Cerrado»): si `revisionAprobacion` tiene bloqueos, no ofrecer «En ejecución» y mostrar la nota con los mismos
  textos. Al crear (`p` nulo), el estado por defecto pasa de `'en_ejecucion'` a `'formulacion'` (`Formularios.tsx:119`,
  `:134`) y «En ejecución» no se ofrece. La base lo niega de todos modos.
- Demo (`frontend/src/datos/demo/index.ts:229-305`): mismas reglas al guardar el plan (crear y cambiar de estado) y al
  agregar un hallazgo como Super administrador.

**2.6.2:** retirada; no se cambia. Si alguien la usa, la base rechaza con el mensaje y la 2.x lo muestra con
`pmErr` → `dbErr` (`src/js/19-planes-de-mejoramiento.js:974-980`).

**Pruebas:** `tests/rls.test.mjs` (bloque del 28, `:208-275`): suscribir con un hallazgo en borrador → error con
«Faltan 1 hallazgo(s)»; **camino en dos pasos: formulación → cerrado (bien) → en ejecución (error)**; reabrir un plan
cerrado con todo validado → bien; plan sin hallazgos → error; hallazgo sin acciones → error; crear un plan «en
ejecución» desde la app (Control Interno y Super administrador) → error; crearlo en formulación → bien; validar y
suscribir → bien; Super administrador también rechazado; plan importado por Control Interno ya en ejecución → bien;
hallazgo agregado a mano por el Super administrador a un plan en ejecución → queda en borrador; `update` de otro campo
de un plan en ejecución con hallazgos sin validar → bien (la regla no mira planes ya suscritos); acción con
observación pendiente → error «1 observación(es) de Control Interno pendientes.» y, marcada atendida, → bien. Una
prueba de vitest compara los textos: cada mensaje de la base (leído del script) es igual al que arma
`revisionAprobacion`, para que no vuelvan a separarse.
`tests/fecha-colombia.test.cjs:66-75` debe seguir pasando (funciones nuevas sin `current_date`). Vitest: `pruebas/paridad-planes-oficio.test.ts:79-94` agrega el caso nuevo y
se marca como diferencia intencional con la 2.x (como hizo el commit `a44c4ee`).

### 1.6 H13 (nuevo, bloqueante de la ronda 2) · El Super administrador escribe directo el estado de la formulación

**Verificación.** En la guarda del hallazgo, la salida temprana del Super administrador está en `28:123`, **antes** de
la revisión que dice «El estado de la formulación cambia al enviarla, validarla o devolverla» (`28:124-133`). Por eso
un `update` directo del Super administrador puede poner `formulacion_estado = 'validado'` (sin envío ni revisión),
cambiar `formulacion_obs`, `formulacion_enviado_*`, `formulacion_revisado_*` o anotar `sia_cargado_at`. Lo mismo al
**crear**: en `28:105-108` el Super administrador sale con el valor que traiga la fila (si manda «validado» o una fecha
del SIA, se guardan), mientras que a la dependencia y a Control Interno se les reinicia todo (`28:111-114`).

**Las apps no escriben esas columnas** (por eso cerrarlo no rompe nada):
- 3.0 con Supabase: enviar, validar o devolver y anotar el SIA van por las funciones `pm_enviar_formulacion`,
  `pm_revisar_formulacion` y `pm_marcar_sia` (`frontend/src/datos/supabase/index.ts:694`, `:698`, `:706`); la única
  otra mención de `formulacion_estado` en la capa Supabase es una lectura (`:613`). Los parches de
  `frontend/src/dominio/formulacion.ts:105-133` (`enviar`, `revisar`) los usa solo la demo (comentario `:105`; usos en
  `datos/demo/index.ts:824` y `:838`). El análisis de causa se guarda con `causa_*` (`Formulacion.tsx:233`).
- 2.6.2: `git grep "formulacion_estado|sia_cargado_at" -- src/js` → sin resultados (la 2.x no conoce la formulación).
- 2.6.0 (`e5e4f0c`): la misma búsqueda en `e5e4f0c -- src/js` → sin resultados.
- Pruebas: la única escritura directa es `tests/rls.test.mjs:227` (paso 10: la **dependencia** intenta «validado» y
  debe fallar); sigue igual.

**Base (script 39, sección H13).** `create or replace` de `pm_hallazgos_rol_guard` (copia de `28:96-150`) con dos
cambios, y nada más:
1. `UPDATE`: el bloque de `28:124-133` pasa a ir **antes** de la salida del Super administrador. Queda así:
   ```sql
   if not (public.pm_interno() or auth.uid() is null) then
     if new.formulacion_estado is distinct from old.formulacion_estado
        or new.formulacion_obs is distinct from old.formulacion_obs
        or new.formulacion_enviado_por is distinct from old.formulacion_enviado_por
        or new.formulacion_enviado_at is distinct from old.formulacion_enviado_at
        or new.formulacion_revisado_por is distinct from old.formulacion_revisado_por
        or new.formulacion_revisado_at is distinct from old.formulacion_revisado_at
        or new.sia_cargado_at is distinct from old.sia_cargado_at then
       raise exception 'El estado de la formulación cambia al enviarla, validarla o devolverla';
     end if;
   end if;
   if public.pm_interno() or auth.uid() is null or v_rol = 'admin' then return new; end if;
   ```
   Las funciones del módulo activan `pm.interno` antes de su `update` (por ejemplo `28:314`), así que siguen
   funcionando; el SQL Editor y las tareas del servidor (`auth.uid() is null`) también.
2. `INSERT` del Super administrador (con usuario y sin `pm.interno`): se le reinician las mismas columnas que a los
   demás (`formulacion_estado := 'borrador'`, `formulacion_obs`, `formulacion_enviado_*`, `formulacion_revisado_*`,
   `sia_cargado_at`, como `28:112-114`) y **después** se conserva, por ahora, la regla de `28:106-107` (si el plan no
   está en formulación, queda «validado»). Esa regla la quita H1 en el script 40 (§1.5); se separa para que el 39 no
   dependa de la decisión de Erika.

**Pantalla.** Ningún cambio: la 3.0 no ofrece esa escritura. **Demo:** `datos/demo/index.ts:297` ya pone «borrador» al
crear; nada más.

**Pruebas nuevas (`tests/rls.test.mjs`, bloque del 28):** Super administrador `update … set formulacion_estado =
'validado'` de un hallazgo en borrador → error «El estado de la formulación cambia…»; `update … set sia_cargado_at =
now()` → el mismo error; `insert` de un hallazgo con `formulacion_estado = 'validado'` en un plan en formulación → queda
«borrador»; las funciones (`pm_enviar_formulacion`, `pm_revisar_formulacion`, `pm_marcar_sia`) siguen dando lo mismo
que hoy (pasos 11, 15, 17, 18 y 20 de `:262-271`). Y como el 39 reemplaza la guarda, la protección del script (§11)
incluye `pm_hallazgos_rol_guard` (huella de la del 28).

### 1.7 Orden de los disparadores (PostgreSQL los ejecuta por orden alfabético del nombre)

Para un mismo momento («antes de…») y una misma tabla, PostgreSQL ejecuta los disparadores en orden alfabético de su
nombre. Lo que importa aquí:
- `pm_planes`, antes de actualizar: `trg_pm_planes_rol_guard` (`28:92`) → **`trg_pm_planes_suscribir_guard`** (nuevo,
  H1) → `trg_pm_planes_touch` (`13:121`). El nombre nuevo se eligió para quedar en ese lugar: primero se comprueba el
  rol (la dependencia no cambia el estado, `28:77-83`) y así la dependencia sigue viendo el mensaje de rol de hoy;
  después la regla de suscribir; y `touch` solo pone la fecha de actualización, sin efecto en la regla. Al crear,
  `rol_guard` (también «antes de insertar», `28:92`) corre primero y a la dependencia le pone «formulación»
  (`28:79-80`), así que la regla nueva ya ve el estado corregido. No cuentan `trg_audit_pm_planes` (después de
  escribir, `13:171`) ni `trg_pm_plan_del` (antes de **borrar**, `13:167`): son otros momentos.
- `requerimientos`: el disparador nuevo de H10 (`trg_req_cierre_guard`, §9.1) es el **único** «antes de» de la tabla;
  el otro que tiene, `trg_audit_req` (`01_schema.sql:228-229`), es «después de». No hay orden que cuidar.
- `pm_hallazgos` y `pm_acciones`: no se crea ningún disparador nuevo; se reemplaza la función de los que ya existen.
- Una prueba lo fija: consulta a `pg_trigger` que confirme que en `pm_planes` el orden por nombre es
  `rol_guard`, `suscribir_guard`, `touch`, para que un cambio de nombre futuro no lo altere sin que nadie lo note.

---

## 2. H3 a fondo: el Super administrador valida su propio trabajo

### 2.1 Verificación

- Formulación: el Super administrador puede formular (`formulacion.ts:45`), enviar (`36:113`, condición
  `v_rol = 'admin'`) y validar (`28:302`) el mismo hallazgo; `pm_revisar_formulacion` no compara
  `formulacion_enviado_por` con quien revisa (`28:295-320`).
- Avances: `pm_reportar_avance` valida de inmediato si quien reporta es A o C y pide `p_validar` (`22:200-202`), y
  `pm_revisar_avance` no compara `reportado_por` con quien revisa (`19:116-138`). La casilla «Validar de inmediato»
  aparece a quien edita planes (`features/planes/Formularios.tsx:833-838`).
- El comentario del dominio dice «nadie se valida a sí mismo» (`formulacion.ts:3`): para el Super administrador no es
  cierto.
- **Quién queda afectado en la práctica:** Control Interno nunca envía formulaciones (`36:113`) y, con H2, tampoco
  reporta avances. Por eso la regla solo cambia algo para el **Super administrador**. Cuántas cuentas de Control
  Interno hay: por verificar (no se consultó producción).

### 2.2 Las dos variantes, listas para elegir

| | **Variante A · Bloquear (recomendada)** | Variante B · Dejar igual |
|---|---|---|
| Regla | Nadie valida ni devuelve lo que él mismo envió o reportó | El Super administrador puede hacerlo todo, «para corregir» (`28:16`) |
| Base (script 40, sección H3) | `pm_revisar_formulacion`: si `lower(h.formulacion_enviado_por) = lower(v_mail)` y no está vacío → «No puede validar ni devolver una formulación que usted mismo envió: la revisa otra persona de Control Interno». `pm_revisar_avance`: si `v.reportado_por = auth.uid()` → «Un avance no lo valida quien lo reportó». `pm_reportar_avance`: si `p_validar` → «Un avance lo valida otra persona: envíelo y Control Interno lo revisa» (se deja el parámetro para no cambiar la firma) | Ningún cambio en la base |
| Pantalla 3.0 | Quitar la casilla «Validar de inmediato» (`Formularios.tsx:833-838`); en `Formulacion.tsx:170-190` no mostrar «Validar/Devolver» si `h.formulacion_enviado_uid` es el id de la sesión (o, si es nulo, si `h.formulacion_enviado_por` es su correo); en «Revisar avance» (`PantallaPlanes.tsx:324-331`) no mostrarlo si el avance lo reportó la misma cuenta (`reportado_por`, id, `13:98`; corrección de la ronda 5, antes decía `reportado_email`) | Corregir el comentario `formulacion.ts:3` («…salvo el Super administrador, que corrige») y el texto de la casilla |
| Demo | `datos/demo/index.ts:830-843` y la revisión de avances, misma regla | Sin cambio |
| DATIC / demo guiada | «Nadie se valida a sí mismo» (segregación de funciones) se puede afirmar | No afirmar «nadie se valida a sí mismo»; decir «el Super administrador puede corregir, y todo queda en la bitácora» |
| A favor | Congruencia total de roles; control clásico de separación de funciones que DATIC revisará | Cero riesgo de dejar algo sin quién lo valide |
| En contra | Si solo existe una cuenta de Control Interno y está ausente, lo que envió el Super administrador espera | Contradice el principio que se va a presentar |

**Recomendación: Variante A.** Afecta solo al Super administrador y el Super administrador no es quien formula
(formula la dependencia) ni quien valida (valida Control Interno).

**Comparar por id de usuario, no por correo (observación de la ronda 2).** Verificado:
- Formulación: **no existe** una columna con el id de quien envió. `formulacion_enviado_por` es texto con el correo
  (`28:36`), y `pm_enviar_formulacion` guarda ahí el correo (`36:127`). Búsqueda de `_uid` en `supabase/13` a `36`:
  sin resultados.
- Avances: **sí existe**: `pm_avances.reportado_por uuid default auth.uid()` (`13_planes_mejoramiento.sql:98`). La
  regla de avances compara `v.reportado_por = auth.uid()`, sin correo.

Propuesta para la formulación (script 40, variante A): columna nueva `pm_hallazgos.formulacion_enviado_uid uuid`
(`add column if not exists`, sin valor por defecto). La maneja **solo** la guarda del hallazgo
(`pm_hallazgos_rol_guard`, que el 40 vuelve a reemplazar partiendo de la del 39, §1.6), en tres puntos (corrección de
la ronda 4: sin ellos el Super administrador podía enviar, cambiar la columna con un `update` directo y luego validar):
1. **Se llena antes de la salida por `pm_interno()`.** `pm_enviar_formulacion` activa `pm.interno` antes de su
   `update` (`36:125-128`), así que la guarda saldría temprano sin llenarla. Por eso, al comienzo de la rama `UPDATE`
   y antes de cualquier salida: `if new.formulacion_estado = 'enviado' and old.formulacion_estado is distinct from
   'enviado' then new.formulacion_enviado_uid := auth.uid(); end if;` (`auth.uid()` es el usuario de la sesión también
   dentro de una función `security definer`; por verificar en PGlite con la prueba de abajo).
2. **Nadie la escribe directo.** Se agrega `or new.formulacion_enviado_uid is distinct from old.formulacion_enviado_uid`
   a la lista de columnas del bloque de H13 (§1.6), que en el 39 ya corre antes de la salida del Super
   administrador; la asignación del punto 1 ocurre solo con `pm.interno` activo, cuando ese bloque no se aplica. Con
   usuario y sin `pm.interno`, cambiarla da «El estado de la formulación cambia al enviarla, validarla o devolverla».
3. **Nula al crear.** En la rama `INSERT`, para todos los que tienen usuario y no usan `pm.interno` (dependencia,
   Control Interno y Super administrador, el reinicio de §1.6 que copia `28:112-114`): `new.formulacion_enviado_uid :=
   null`. **Con `pm.interno` se conserva el valor de la fila** (corrección de la ronda 5: ponerla nula también ahí
   dejaba un camino de autovalidación: el Super administrador envía, borra el hallazgo (`28:236-237`), lo restaura
   (`pm_restaurar`, A y C, `20:341-342`, con `pm.interno` en `20:354`), el id queda nulo, cambia su correo en
   `profiles` (`01:350-351`) y la comparación por correo ya no lo reconoce). Por qué conservarlo es seguro:
   - La papelera lo toma de `audit_log` (`20:344`), que guarda la fila borrada completa (`to_jsonb(old)`,
     `01_schema.sql:193`) y que la app no puede escribir (solo lectura: `01:371-372`). `pm_reinsertar` inserta las
     columnas que trae esa fila (`20:291-295`) y no se puede llamar desde la app (`20:297`).
   - El importador usa una lista fija de columnas que no la incluye (`29:73-74`): sus hallazgos la tienen nula, que
     es lo correcto (nadie los «envió» en la app).
   - Un hallazgo borrado **antes** del 40 no trae la columna en su fila guardada: vuelve con ella nula y se compara por
     correo, como cualquier hallazgo viejo.

   Así **no** se toca `pm_enviar_formulacion`, que
está protegida por la huella del 36. `pm_revisar_formulacion` compara: si `h.formulacion_enviado_uid` no es nulo,
`= auth.uid()`; si es nulo (hallazgos enviados antes del 40), con el correo, como hasta ahora. Límite que queda escrito:
en esos hallazgos viejos, si la cuenta cambia de correo, la comparación por correo no la reconoce. Hay que agregar la
columna a `huella_esquema.json`, a `esquema_conocido.py` y a `tipos.generados.ts` (regeneraciones de §11) y la copia
de seguridad no hay que tocarla: `respaldo_lote` copia `select *` de cada tabla (`23_respaldo_texto.sql:36`). Alternativa,
si se prefiere no agregar columnas: dejar la comparación por correo con ese límite escrito.

**Pruebas:** el Super administrador envía (queda su id), cambia su correo en `profiles` y trata de validar → error;
el Super administrador envía y después hace `update … set formulacion_enviado_uid = <otro id>` → error «El estado de la
formulación cambia…»; lo mismo con `= null` → error; `insert` de un hallazgo con `formulacion_enviado_uid` lleno (como
Super administrador y como Control Interno) → queda nulo; `pm_enviar_formulacion` de la dependencia → la columna queda
con el id de la dependencia que envió; **(ronda 5)** el Super administrador envía, borra el hallazgo y lo restaura con
`pm_restaurar` → conserva su id; cambia su correo en `profiles` e intenta validar → error.

**Hueco que la variante A debe cerrar también (validador del PR #89):** el Super administrador puede **modificar** el
análisis de causa o las acciones de un hallazgo que la dependencia ya envió (la guarda lo deja pasar: `28:123` para el
hallazgo y `31:28-30` para la acción) y después validarlo. No valida «su envío», pero sí su propio cambio. Propuesta en
el script 40 (variante A): mientras un hallazgo está «enviado», **nadie** cambia su análisis de causa
(`causa_metodo`, `causa_raiz`, `causa_documento`, `causa_detalle`) ni crea, cambia o borra sus acciones, tampoco el
Super administrador. Si hay que corregir, Control Interno lo devuelve y se corrige en «devuelto». Cambio:
`create or replace` de `pm_hallazgos_rol_guard` (copia de la del 39, §1.6; la misma de la sección H1) y de
`pm_acciones_rol_guard` (copia de `31:22-64`): antes de la salida temprana del Super administrador (`28:123`,
`31:28-30`), comprobar el estado «enviado» del hallazgo. Las funciones del módulo (`pm.interno`) y las tareas sin
usuario siguen pasando. Prueba: Super administrador cambia la causa raíz de un hallazgo enviado → error; agrega una
acción a un hallazgo enviado → error; en «devuelto» → bien.

**Nota para el documento de DATIC (no es un cambio):** los avances que trae un archivo importado por Control Interno o
el Super administrador entran ya «validados» por quien importa (`29:99-104`). Es la carga de la historia de planes que
ya estaban en ejecución (la dependencia no los trae, `29:99`), no una autovalidación de trabajo nuevo; queda en la
bitácora con la observación «Importado del archivo …» (`29:101-104`).

**2.6.2:** retirada. Si se usara, «Validar de inmediato» (`src/js/19-planes-de-mejoramiento.js:2449`) daría el error
de la base. Sin cambio.

**Pruebas (variante A):** `tests/rls.test.mjs`: admin envía y luego valida → error; admin envía y Control Interno
valida → bien; admin reporta avance y lo valida → error; `p_validar = true` → error. Vitest: la casilla ya no aparece
(`pruebas/paridad-planes-formularios.test.ts`, por verificar qué caso cubre la casilla).

### 2.3 Hallazgos ya validados: ¿el Super administrador puede cambiarlos sin que se vuelvan a validar?

**Hoy sí.** Con un hallazgo «validado», el Super administrador puede cambiar el análisis de causa (la guarda lo deja
salir en `28:123`) y crear, cambiar o borrar sus acciones (`31:28-30`); el hallazgo sigue «validado» y Control Interno
no se entera, salvo por la bitácora. La dependencia no puede (`28:135-137`) y Control Interno solo cambia lo suyo
(`28:142-147`, `31:37-45`).

| Opción | Qué pasa | A favor | En contra |
|---|---|---|---|
| **1. Vuelve a revisión (recomendada)** | Si el Super administrador (con usuario y sin `pm.interno`) cambia `causa_*` de un hallazgo validado, o crea, borra o cambia una acción suya en columnas de formulación, el hallazgo vuelve a «enviado», con su id como quien envió; Control Interno lo valida de nuevo (con H3-A, no el mismo Super administrador) | Lo validado es siempre lo que Control Interno vio; congruente con «nadie se valida a sí mismo» | Mientras se revalida, la pantalla no deja reportar avances de ese hallazgo (`formulacion.ts:77-78`) y, con H2, tampoco la base |
| 2. Dejar igual | El cambio queda en la bitácora | Cero fricción para correcciones | Lo validado puede no ser lo que Control Interno validó |
| 3. Negarlo | Nadie cambia un hallazgo validado | Lo más estricto | No hay forma de «reabrir» un validado (`pm_revisar_formulacion` solo actúa sobre «enviado», `28:308-310`); haría falta una función nueva |

Columnas de la acción que cuentan como «formulación» en la opción 1: todas **menos** las de seguimiento que la guarda
ya separa para Control Interno (`31:40-42`: `obs_ci*`, `cal_*`, `dependencia_id`, `updated_at`, `daci_*`) y las de
avance (`avance`, `fecha_corte`; por verificar la lista exacta de columnas de avance al implementar). El cambio del
estado del hallazgo desde la guarda de la acción se hace activando `pm.interno` solo para ese `update`, para que H13
no lo frene. Cambios en `pm_hallazgos_rol_guard` y `pm_acciones_rol_guard` (ambas ya se reemplazan en el 40).

**Decisión de Erika (5-dic-2026): opción 1**, dentro de la variante A de H3.

> **REEMPLAZADA el mismo 5-dic-2026 (decisión final, manda sobre la tabla de arriba).** Erika: «nooo es verdad el [que]
> cambia la causa o las acciones es la dependencia», «control interno revisa y valida y devuelve», y eligió la opción
> «No, bloquearlo». Lo que queda en el script 40:
> - El Super administrador (con usuario y sin `pm.interno`) **no cambia** `causa_metodo`, `causa_raiz`,
>   `causa_documento` ni `causa_detalle` de ningún hallazgo, en **ningún estado**: la base responde «El análisis de
>   causa lo formula la dependencia; Control Interno lo valida o lo devuelve».
> - **No crea, no cambia (columnas de formulación) ni borra acciones**, en ningún estado: «Las acciones las formula la
>   dependencia; Control Interno las valida o las devuelve». Siguen permitidas las columnas de seguimiento (`obs_ci*`,
>   `cal_*`, `dependencia_id`, `updated_at`, `daci_*`, `avance`, `fecha_corte`).
> - El hallazgo que el Super administrador crea a mano nace en «borrador» y con la causa **vacía** (la formula la
>   dependencia).
> - No se afecta: `pm_importar` y lo que lleva `pm.interno`, el SQL Editor (sin usuario), la papelera y las cascadas
>   (borrar un plan o un hallazgo completo, `pm_eliminar_plan`), las funciones del módulo (incl. `pm_resolver_prorroga`).
> - Si hay un error en lo formulado, el camino es: Control Interno **devuelve** el hallazgo, la dependencia corrige y
>   lo reenvía. Por eso ya no existe «vuelve a enviado» ni se usa `pm.interno` desde la guarda de la acción.
> - Pantalla 3.0 y demo: el Super administrador no ve «Análisis de causa», «Acción», «Editar acción» ni «Eliminar
>   acción» (`frontend/src/dominio/formulacion.ts`, `features/planes/Formulacion.tsx`, `PantallaPlanes.tsx`).
> - Sigue pudiendo **enviar** a revisión (`pm_enviar_formulacion` lo permite, `36`), aunque no formula: **por
>   confirmar con Erika** si debe poder.

---

## 3. H2 · Control Interno puede reportar avances en la base

**Verificación.** `pm_reportar_avance` vigente es la del 22 (`22_fecha_colombia.sql:170-204`; no hay versión
posterior: búsqueda de `pm_reportar_avance` en `supabase/`, solo 13, 22 y el 00 generado). Niega al Alcalde (`22:183`) y
a la dependencia ajena (`22:184-186`); **no** niega a Control Interno y **no** revisa el estado del plan ni del
hallazgo. La pantalla 3.0 oculta el botón a Control Interno con `ctx.rol !== 'control_interno'`
(`PantallaPlanes.tsx:227` y `:402`), aunque la regla del dominio `puedeReportar` sí lo incluye
(`frontend/src/dominio/planes.ts:702-705`). `pm_avances` no tiene política de escritura: solo lectura
(`13_planes_mejoramiento.sql:217-226`), así que la función es el único camino.

**Base (script 39).** `create or replace` de `pm_reportar_avance` (misma firma, copia de `22:170-204`) cambiando solo:
- rol: `if coalesce(v_rol, '') not in ('admin','secretario','enlace') then raise exception 'Los avances los reporta la
  dependencia responsable; Control Interno los valida';`
- estado: `if (select estado from pm_planes where id = v_a.plan_id) = 'formulacion' then raise exception 'El plan aún
  no está suscrito: los avances se reportan cuando esté en ejecución';`
- hallazgo: `if coalesce((select formulacion_estado from pm_hallazgos where id = v_a.hallazgo_id), 'validado') <>
  'validado' then raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este
  hallazgo';` (mismo texto de la pantalla, `PantallaPlanes.tsx:316`).
- más el soporte obligatorio de H10.
- Opcional en el mismo script (recomendado): la política `soportes_ins_pm` (`13:390-392`) solo existe para que Control
  Interno suba soportes de avances. Con H2 ya no se usa: `alter policy soportes_ins_pm on storage.objects with check
  (false)` con un comentario que explique por qué. Por verificar que el usuario del SQL Editor puede alterar políticas
  de `storage.objects` (sí pudo crearlas: scripts 13, 20 y 29 en producción).

**Pantalla 3.0.** Quitar `control_interno` de `puedeReportar` (`planes.ts:702-705`) y dejar de repetir
`ctx.rol !== 'control_interno'` en `PantallaPlanes.tsx:227` y `:402`. Ajustar `pruebas/paridad-planes-formularios.test.ts:174`
(espera `true` para Control Interno) como diferencia intencional con la 2.x. Demo: `datos/demo/index.ts:775-782` usa
`puedeReportar`, queda alineada sola; agregar plan suscrito y hallazgo validado.

**2.6.2.** `pmCanReport` incluye a quien edita, o sea a Control Interno (`src/js/19-planes-de-mejoramiento.js:84-85`):
en la 2.x Control Interno sí tiene el botón. **No es bloqueante** porque la 2.x está retirada (`src/index.html:6-23`),
**salvo** la copia de `sentisalud.github.io` (ver §0, punto 2). Desde la 2.x tampoco se revisa el estado del hallazgo:
la base daría el mensaje.

**Pruebas.** `tests/rls.test.mjs`: Control Interno reporta → error; dependencia con plan en formulación → error; con
hallazgo enviado → error; con plan suscrito y hallazgo validado → bien; Alcalde → error (ya existe la regla). Revisar
`tests/fecha-colombia.test.cjs` (usa `pm_reportar_avance`; por verificar qué comprueba).

---

## 4. H4 · Control Interno puede borrar acciones en la base

**Verificación.** La guarda vigente es la del 31 (`31_seguimiento_daci_metas.sql:22-67`) y deja pasar el borrado de
Control Interno (`31:33`); la política `pm_acc_del` lo permite (`28:257-262`). La pantalla solo muestra la papelera de
la acción a quien formula (`PantallaPlanes.tsx:361-385`, condición `puedeFormular` en `:361`). La demo sí lo deja
(`datos/demo/index.ts:735-738`: con `id` y sin cambios, `guardadoPermitido` no frena a Control Interno).

**Cuidado (por qué no basta con cambiar la guarda):** las acciones se borran en cascada al borrar su hallazgo o su
plan (`13:63-64`, `on delete cascade`), y Control Interno **sí** debe poder borrar hallazgos (`28:236-239`; botón
`PantallaPlanes.tsx:1718-1722`). En la cascada el disparador de la acción sí se ejecuta; si la guarda negara el borrado
a Control Interno, también fallaría borrar un hallazgo.

**Base (script 39).** Solo la política, sin tocar la guarda:
```sql
alter policy pm_acc_del on public.pm_acciones
  using (public.current_rol() = 'admin'
         or (public.current_rol() in ('secretario','enlace') and dependencia_id = public.current_dep()
             and exists (select 1 from public.pm_hallazgos h where h.id = hallazgo_id
                          and h.formulacion_estado in ('borrador','devuelto'))));
```
Un `delete` directo de Control Interno deja de ver la fila (0 filas borradas). La cascada del hallazgo no pasa por la
política (las acciones referenciales de llaves foráneas no aplican RLS: por verificar en PGlite con la prueba de abajo)
y la guarda la deja pasar (`31:33`). Se actualiza el comentario de la guarda en la documentación del script.

**Pantalla 3.0.** Nada que mostrar (ya no hay botón). Demo: en `datos/demo/index.ts:735-738`, negar `eliminar('acc')`
a Control Interno con el texto «Las acciones las formula la dependencia; Control Interno las valida o las devuelve».

**2.6.2.** `pmDelete` deja borrar a quien edita (`src/js/19-planes-de-mejoramiento.js:769-784`, botón en `:4720-4728`).
Con la base nueva, Control Interno vería «Acción eliminada» sin que se borre nada (0 filas, sin error). No bloqueante
(2.x retirada); mismo aviso de `sentisalud`.

**Pruebas.** `tests/rls.test.mjs`: Control Interno `delete` de una acción → 0 filas; Control Interno borra el hallazgo
→ se borran sus acciones (cascada); dependencia borra su acción en borrador → bien; en validado → 0 filas.

**Prueba de que la cascada no pasa por RLS (pedida por el validador).** La idea era probarla HOY con `pm_avances`, que
no tiene política de borrado (`13:220-222`). No se puede por la pantalla ni con una cuenta: la guarda de borrado
impide borrar una acción o un hallazgo con avances (`13:147-160`), y la única forma de borrar un plan con avances es
`pm_eliminar_plan`, que es `security definer` y borra los avances antes (`19:151-165`), así que ahí no hay RLS que
probar. Se prueba entonces con el mismo caso de H4, en dos tiempos: (1) ANTES del 39, en PGlite, una cuenta de Control
Interno borra un hallazgo con una acción sin avances y la acción desaparece (hoy `pm_acc_del` lo permite); (2)
DESPUÉS del 39, el mismo borrado sigue funcionando aunque `pm_acc_del` ya no nombre a Control Interno y el `delete`
directo de la acción da 0 filas. Si (2) falla, la cascada SÍ pasa por RLS y hay que cambiar el enfoque (guarda con
excepción para la cascada) antes de seguir.

---

## 5. H5 · La dependencia puede crear planes y hallazgos directamente en la base

**Verificación.** `pm_planes_ins` admite a secretario y enlace (`28:204-206`) y `pm_hall_ins` admite hallazgos de su
dependencia (`28:225-228`). La pantalla solo ofrece a la dependencia el cargue del informe (`PantallaPlanes.tsx:929`);
«Nuevo plan» y «Agregar hallazgo» exigen `ctx.edita` (`:533-541`, `:1503-1509`). Revisado además, con la misma lógica:
- `pm_planes_upd` deja a la dependencia actualizar el plan que creó mientras está en formulación (`28:207-212`); en la
  3.0 todas las escrituras del plan exigen `edita` (`Formularios.tsx:174`, `Oficio.tsx:56-60`, `Oficio.tsx:136-140`,
  `Evaluacion.tsx:120`).
- `pm_hall_del` deja a la dependencia borrar su hallazgo en borrador o devuelto (`28:235-239`); en la pantalla el
  borrado del hallazgo es solo con `edita` (`PantallaPlanes.tsx:1700-1722`).
- La dependencia SÍ debe seguir actualizando sus hallazgos (análisis de causa: `Formulacion.tsx:233`); eso no cambia.

**Base (script 39).**
```sql
alter policy pm_planes_ins on public.pm_planes
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_planes_upd on public.pm_planes
  using (public.current_rol() in ('admin','control_interno'))
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_ins on public.pm_hallazgos
  with check (public.current_rol() in ('admin','control_interno'));
alter policy pm_hall_del on public.pm_hallazgos
  using (public.current_rol() in ('admin','control_interno'));
```
`pm_importar` sigue funcionando para la dependencia: es `security definer` (`29:17`) y las tablas no tienen RLS
forzado (`supabase/huella_esquema.json`, `rls_forzado: false`), así que su `insert` no pasa por estas políticas (por
verificar en PGlite con la prueba de abajo). La lectura `pm_planes_read` sigue con `created_by = auth.uid()` (`28:199`)
para que la dependencia vea el plan que cargó aunque aún no tenga hallazgos suyos.

**Pantalla 3.0.** Nada. Demo: `datos/demo/index.ts:288-292` deja a la dependencia crear planes con `guardar('plan')`
sin id, y `:293-297` crear hallazgos: negar ambos (solo por `importar`, `:1015`).

**2.6.2.** `pmSave` solo deja a quien edita (`src/js/19-planes-de-mejoramiento.js:730-731`): la 2.x nunca usó este
permiso de la dependencia. Sin cambio, sin riesgo.

**Pruebas.** `tests/rls.test.mjs:215-219` hoy **usa** este permiso para preparar el flujo del 28 (la dependencia
inserta el plan y el hallazgo a mano): hay que preparar con `pm_importar` de `secA` o con el admin y convertir los
pasos 0, 2 y 3 en «error». Agregar: dependencia `update` del plan → 0 filas; dependencia `delete` de su hallazgo →
0 filas; `pm_importar` de la dependencia → bien (ya existe, `:304`). Vitest: `pruebas/datos-planes-dependencia.test.ts`
(por verificar si crea planes a mano en la demo).

---

## 6. H6 · Documentos del plan: mostrar la pestaña a la dependencia

**Verificación.** La base deja a la dependencia subir documentos a los planes que ve y ver solo los que ella subió
(`29:116-133`); no la deja enviarlos a la papelera (`20:198-201`, solo A y C). La 3.0 oculta la pestaña a secretario y
enlace (`PantallaPlanes.tsx:1283-1289`). La capa de datos ya lo soporta: Supabase lee `archivo_documentos` con RLS
(`datos/supabase/index.ts:602-607`) y la demo filtra los suyos (`datos/demo/index.ts:654-656`) y le deja subir
(`:871-884`). El informe validado por el PR #88 confirmó que la dependencia ya sube un documento por otra vía (la copia
del informe al importar).

**Base.** Ningún cambio.

**Pantalla 3.0.**
- `PantallaPlanes.tsx:1283-1289`: mostrar la pestaña también a secretario y enlace, con el título «Mis documentos» y
  una nota «Aquí ve solo los documentos que usted subió».
- `features/planes/Memoria.tsx:70-170` (`TabDocumentos`): separar dos permisos: `puedeSubir` (A, C, secretario y
  enlace) para «Subir documento» (`:115-118`) y `edita` (A y C) para «Enviar a la papelera» (`:160-168`).
- `PantallaPlanes.tsx:1441-1444`: pasar `puedeSubir`.

**2.6.2.** Oculta la pestaña igual (`src/js/19-planes-de-mejoramiento.js:1581-1586`). Retirada: sin cambio.

**Pruebas.** Vitest: la dependencia ve la pestaña, sube un documento en la demo y no ve «papelera»; Control Interno ve
todo como antes. `tests/rls.test.mjs:319-326` ya prueba la base.

---

## 7. H7 · Texto «Solo Control Interno…»

**Verificación.** `pm_revisar_formulacion` deja a A y C (`28:302`) y dice «Solo Control Interno valida o devuelve la
formulación» (`28:303`). Igual la demo (`datos/demo/index.ts:834-835`).

**Base (script 39).** `create or replace` de `pm_revisar_formulacion` (copia de `28:295-320`) con el texto «Solo Control
Interno o el Super administrador validan o devuelven la formulación». Si Erika elige H3-A, el script 40 vuelve a
reemplazar esta función con la regla de §2 (mismo texto).

**Pantalla 3.0.** `datos/demo/index.ts:835`, mismo texto. **2.6.2:** no tiene formulación (búsqueda de
`pm_revisar_formulacion` en `src/js`: sin resultados). **Pruebas:** `tests/rls.test.mjs:264` busca `/Solo Control
Interno/`: sigue coincidiendo con el texto nuevo.

---

## 8. H8 · El aviso de informe repetido muestra el correo de quien lo cargó

**Verificación.** `pm_buscar_informe` devuelve `coalesce(pr.email, '')` como `creado_por` a cualquier rol activo
(`28:345-355`); la pantalla lo muestra a la dependencia: «…, por {creado_por}» (`features/planes/Importar.tsx:244-246`).
`pm_importar` también lo pone en su error (`29:43-50`). Ya estaba registrado como O3 en
`docs/migracion/MATRIZ_PERMISOS.md:108` y `:230`.

**Base (script 39).** Sin cambiar las columnas que devuelve la función (cambiarlas exigiría borrarla y crearla de
nuevo, que el conector rechaza y que rompería el contrato de la app: `datos/contratos/index.ts:363-366`,
`datos/supabase/index.ts:710-720`):
- `pm_buscar_informe` (copia de `28:345-355`): `creado_por` pasa a ser «quién y cuándo», sin correo:
  ```sql
  coalesce(case when pr.rol in ('secretario','enlace') then d.nombre
                when pr.rol = 'control_interno' then 'Control Interno'
                when pr.rol = 'admin' then 'el Super administrador' end, 'otra cuenta')
    || ' el ' || to_char((p.created_at at time zone 'America/Bogota')::date, 'DD/MM/YYYY')
  ```
  con `left join public.dependencias d on d.id = pr.dependencia_id` (`profiles.rol` y `profiles.dependencia_id`:
  `01_schema.sql:45-54`; `pm_planes.created_at`: `13:22`). Limitación: usa el rol y la dependencia **actuales** de la
  cuenta, no los del día del cargue.
- `pm_importar` (copia de `29:16-111`): el mensaje pasa a «Este informe ya fue cargado (plan «%», por % el %). Pida a
  Control Interno que le asigne sus hallazgos.» con la misma etiqueta.

**Pantalla 3.0.** Ningún cambio obligatorio: «…, por Secretaría de Salud Pública el 12/11/2026» se lee bien
(`Importar.tsx:246`). Demo: ya devuelve `creado_por: ''` (`datos/demo/index.ts:860-870`); poner la misma etiqueta para
que la demo muestre lo mismo que la app real.

**Backend.** Las columnas de la función no cambian, así que `backend/src/control_entes/core/esquema_conocido.py`
(columnas de funciones) queda igual; la huella de la función sí cambia (ver §10).

**Pruebas.** `tests/rls.test.mjs:240` (paso 23, la búsqueda) y `:274` (su comprobación): además de encontrar el plan, comprobar que `creado_por` **no** contiene
`@` y sí contiene la fecha. Prueba del mensaje de `pm_importar` repetido, sin `@`.

---

## 9. H10 · La base no exige soporte

**Verificación.**
- Avance: `pm_reportar_avance` acepta `p_orfeo = ''` y `p_path = null` (`22:171-172`, `22:194-198`). La pantalla exige
  PDF o radicado (`frontend/src/dominio/planes.ts:688`; 2.x `src/js/19-planes-de-mejoramiento.js:2481-2482`).
- Cierre de requerimiento: `cerrar_requerimiento` vigente es la del 36 (`36_rol_nulo_niega.sql:68-101`) con
  `p_path default null` (`36:69`). La 3.0 siempre sube el PDF (`datos/supabase/index.ts:1039-1052`;
  `features/requerimientos/PantallaCarga.tsx:69`) y la 2.6.2 también lo exige (`src/js/07-vistas-operacion.js:294`).

**Base (script 39).**

**Dónde va la revisión nueva (obligatorio, para no cambiar los mensajes de error que ya esperan las pruebas):**
DESPUÉS de todas las revisiones actuales y justo antes de escribir.
- En `cerrar_requerimiento`: después de rol, existencia, dependencia, estado, radicado y fechas
  (`36_rol_nulo_niega.sql:77-89`) y antes del bloque `begin … update` (`36:91-99`; el `update` está en `36:92-96`).
- En `pm_reportar_avance`: después de las revisiones de rol, dependencia, fecha, cantidad, descripción y avance
  pendiente (`22_fecha_colombia.sql:182-192`; con H2, también después de las nuevas de plan suscrito y hallazgo
  validado) y antes del `insert` (`22:194-198`).
- Así, una llamada sin ruta de un rol sin permiso sigue recibiendo «Tu rol no puede registrar respuestas ORFEO», que es
  lo que esperan `backend/tests/integracion/test_contexto_bd.py:575-610` y `tests/rol-nulo-niega.test.mjs:163-168`
  (requerimiento inexistente, radicado mal, fecha futura).

- En `pm_reportar_avance` (la misma de H2): radicado, si viene, de 10 a 20 dígitos (como la pantalla); y «al menos uno»:
  ```sql
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO'; end if;
  ```
  La ruta `pm/<plan>/<acción>_<hora>.pdf` es la que usan la 3.0 (`datos/supabase/index.ts:662`) y la 2.x
  (`src/js/19-planes-de-mejoramiento.js:840`); la huella es hexadecimal en minúsculas de 64 caracteres
  (`frontend/src/dominio/huella-archivo.ts:10-14`, `src/js/02-utilidades.js:56-60`).
- `cerrar_requerimiento` (copia de `36:68-101`, misma firma): `if p_path is null or p_path not like v_req.vigencia ||
  '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then raise exception 'Adjunta el soporte en PDF'; end if;`
  (ruta de `frontend/src/dominio/requerimientos.ts:208-215` y `src/js/04-capa-de-datos.js:392-398`).
- Refuerzo opcional, por verificar: comprobar que el archivo existe en `storage.objects` (depósito `soportes`). Depende
  de que el dueño de la función pueda leer `storage.objects` en Supabase y de cómo lo simula PGlite
  (`tests/rls.test.mjs:9`). Se deja para una segunda pasada.

**Pantalla.** Sin cambios (ya lo exigen). **2.6.2:** ya lo exige en las dos (citas arriba): sin riesgo.

**2.6.0 de `sentisalud`:** corrección a la ronda 1 (decía que no estaba en el repositorio): sí está, en el commit
`e5e4f0c` (`package.json` 2.6.0). Exige el PDF al cerrar (`e5e4f0c:src/js/07-vistas-operacion.js:294`), lo sube a
`${vigencia}/…` (`e5e4f0c:src/js/04-capa-de-datos.js:398`) y en avances exige PDF o radicado
(`e5e4f0c:src/js/19-planes-de-mejoramiento.js:2421-2423`) con ruta `pm/<plan>/…` (`:781`). H10 no la afecta. Que lo
publicado en `sentisalud` sea idéntico a ese commit: por verificar.

**Pruebas que se repiten (y deben seguir pasando sin cambiar sus mensajes esperados):**
`backend/tests/integracion/test_contexto_bd.py:575-610` (llama `cerrar_requerimiento` sin ruta y espera el error de
rol) y `tests/rol-nulo-niega.test.mjs:163-168` (inexistente, ya cerrado, radicado mal, fecha futura). Con la revisión
en el lugar indicado arriba sus errores no cambian. `tests/rol-nulo-niega.test.mjs` cambia solo en la fase 4 (detalle
en §11): las fases 1 a 3 se instalan sin el 36, el 39 ni el 40, así que sus cierres sin ruta (`:96-99`, `:165`,
`:175-176`) siguen como están. `tests/rls.test.mjs:165-169` instala el 00 completo (`:41`): el cierre bueno de `secA`
(`:168-169`) pasa a llevar ruta y huella ficticias, y se agrega «sin PDF → error». Avance: sin soporte → error;
radicado de 5 dígitos → error; con PDF → bien; con radicado válido → bien.

### 9.1 Un requerimiento no puede quedar cerrado sin pasar por `cerrar_requerimiento` (bloqueante 2 de la ronda 2)

**Verificación.** Exigir el PDF dentro de `cerrar_requerimiento` no basta, porque hay dos caminos que no pasan por ella:
- **Crear ya cerrado:** `req_ins` deja insertar al Super administrador y al enlace de la dependencia
  (`01_schema.sql:358-361`) y no mira el estado; la única regla de la tabla es `requerimientos_cierre_ok`
  (`01:112-116`), que pide radicado y fecha si está cerrado, **no** PDF.
- **Cerrar directo:** `req_upd` deja al Super administrador actualizar cualquier columna (`01:362-363`), también
  `estado`, `orfeo_salida`, `fecha_cierre` y `soporte_*`.
- La tabla no tiene hoy ningún disparador «antes de» (el único es `trg_audit_req`, después de escribir,
  `01:228-229`).

**Base (script 39, sección H10).** Función y disparador nuevos (no reemplaza ninguno), más una marca interna en
`cerrar_requerimiento`, igual que `pm.interno` en los planes (`28:68-70`):
```sql
create or replace function public.req_cierre_guard()
returns trigger language plpgsql as $$
begin
  -- El SQL Editor, las tareas sin usuario y la función de cierre (marca req.interno) pasan
  if auth.uid() is null or coalesce(current_setting('req.interno', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    if new.estado <> 'abierto' or new.orfeo_salida is not null or new.fecha_cierre is not null
       or new.soporte_path is not null or new.soporte_hash is not null then
      raise exception 'Un requerimiento nuevo empieza abierto: la respuesta ORFEO se registra al cerrarlo, con su PDF.';
    end if;
  elsif new.estado is distinct from old.estado or new.orfeo_salida is distinct from old.orfeo_salida
        or new.fecha_cierre is distinct from old.fecha_cierre or new.soporte_path is distinct from old.soporte_path
        or new.soporte_hash is distinct from old.soporte_hash then
    raise exception 'La respuesta ORFEO se registra solo con «Cerrar con respuesta», que exige el PDF.';
  end if;
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard'
                   and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_cierre_guard before insert or update on public.requerimientos
      for each row execute function public.req_cierre_guard();
  end if;
end $$;
```
- En `cerrar_requerimiento` (la del 39, §9): `perform set_config('req.interno', '1', true);` justo antes del `update`
  (dentro del bloque `begin`, antes de `36:92`) y `perform set_config('req.interno', '', true);` después, como hace `pm_enviar_formulacion`
  (`36:125-129`). La excepción de radicado repetido (`36:97-98`) sigue igual: si falla, la transacción se deshace.
- Valor por defecto de `estado` = 'abierto' (`01:98`): PostgreSQL pone los valores por defecto antes de los
  disparadores «antes de insertar», así que una inserción que no manda `estado` llega como «abierto».
- Reabrir (cerrado → abierto) tampoco se puede desde la app: hoy ninguna app lo ofrece (ver la lista de abajo); si
  hiciera falta, se hace por el SQL Editor (`auth.uid() is null`), con registro en la bitácora (`trg_audit_req`).
- Backend: agregar `req\s*\.\s*interno` a las menciones prohibidas de
  `backend/src/control_entes/core/sql_permitido.py:388` (junto a `pm\s*\.\s*interno`) y a la documentación de `:30`.
  `set_config` ya está prohibido ahí, así que es una segunda barrera.

**Caminos que deben seguir funcionando (verificados uno por uno):**

| Camino | Qué escribe | ¿Lo frena la regla? |
|---|---|---|
| 3.0 «Nuevo requerimiento» | `insert` sin `estado` ni columnas de cierre (`frontend/src/features/requerimientos/PantallaRequerimientos.tsx:250-258` → `datos/supabase/index.ts:1035-1036`) | No (llega «abierto») |
| 3.0 «Cerrar con respuesta» | `rpc('cerrar_requerimiento', …)` con ruta y huella (`datos/supabase/index.ts:1039-1052`) | No (marca interna) |
| 3.0 escalar | `rpc('escalar_requerimiento')` (`datos/supabase/index.ts:1061`), que solo cambia `escalado_at` (`19_planes_calificacion_cgsc.sql:113`) | No (no toca columnas de cierre) |
| 2.6.2 y 2.6.0 crear | `insert(o)` (`src/js/04-capa-de-datos.js:366`, igual en `e5e4f0c`), formulario de `src/js/07-vistas-operacion.js:204-212` sin `estado` | No |
| 2.6.2 y 2.6.0 cerrar y escalar | `rpc('cerrar_requerimiento')` (`04:404`) y `rpc('escalar_requerimiento')` (`04:431`), iguales en `e5e4f0c` | No |
| Sembrar desde el histórico | `sembrar_desde_historico` (vigente en `22:125-160`), `insert` en `22:145-146` sin `estado` (columnas listadas en `:146`; el `select` siguiente no agrega columnas) | No |
| Cargue de Excel del histórico (`16_carga_excel.sql:89`) | `delete` de requerimientos sembrados; los `insert` del 16 son en `historico_requerimientos` | No (la regla es de `insert` y `update`) |
| Restaurar una copia | `session_replication_role = replica` (`scripts/restaurar-respaldo.mjs:94`): los disparadores no corren | No |
| ETL (`etl/run_etl.py`) | Solo escribe CSV | No toca la base |
| Edición de otros campos por el Super administrador (por ejemplo, `asunto`) | `update` de columnas que no son de cierre (lo usan `backend/tests/integracion/test_contexto_bd.py:93-95` y `tests/rls.test.mjs:150`) | No |
| Datos de prueba (`tests/sql/datos_ficticios_respaldo.sql:23`, `backend/tests/integracion/preparar_bd.py:111`, `tests/rls.test.mjs:62`, `tests/rol-nulo-niega.test.mjs:58`) | `insert` sin `estado`, sin usuario | No |

Ninguno escribe `estado`, `orfeo_salida`, `fecha_cierre` ni `soporte_*` fuera de `cerrar_requerimiento`. La función
vieja `12_operativo_desde_historico.sql:51` la reemplazó `22:125` (mismo nombre) y tampoco manda `estado`.

**Pruebas nuevas (`tests/rls.test.mjs`, 00 completo):** el enlace crea un requerimiento ya «cerrado» (con radicado y
fecha válidos) → error «Un requerimiento nuevo empieza abierto…»; el Super administrador `update … set estado =
'cerrado', orfeo_salida = …, fecha_cierre = …` → error «La respuesta ORFEO se registra solo…»; el Super administrador
cambia `soporte_path` de uno cerrado → el mismo error; `cerrar_requerimiento` con PDF → bien; escalar → bien;
`sembrar_desde_historico` del Super administrador → bien; `update` de `asunto` por el Super administrador → bien; y,
sin usuario (como el SQL Editor), cerrar directo → bien (la puerta de mantenimiento queda abierta a propósito).
Backend: `backend/tests/unit/test_candados_sql.py`, caso nuevo: una consulta que mencione `req.interno` se rechaza.

---

## 10. H12 · Correos ficticios con dominio institucional en la demo

**Verificación.** Cuentas demo `*.demo@cali.gov.co` (`frontend/src/datos/demo/index.ts:53-94`), lista de ingreso de la
demo (`features/sesion/PantallaIngreso.tsx:14-18`), semilla `secretario.demo@cali.gov.co` en
`formulacion_enviado_por` (`datos/demo/planes-semilla.ts:309`; además no coincide con la cuenta
`secretaria.demo@…`) y nueve titulares `responsable.ejemploN@cali.gov.co` en el directorio de la demo
(`datos/demo/directorio-semilla.ts:50-106`). En total, `demo@cali.gov.co` aparece 122 veces en 48 archivos (casi todos
pruebas). La 2.x tiene sus propias cuentas demo (`src/js/04-capa-de-datos.js`).

**Ajuste necesario a la propuesta del coordinador:** la app **exige** el dominio `@cali.gov.co` en el directorio y en
las cuentas (`frontend/src/dominio/directorio.ts:48-54` `normalizarCorreo`; `dominio/cuentas.ts:79` y `:89`;
`dominio/configuracion.ts:28-34`). Si solo se cambia el dominio de los datos ficticios, la demo mostraría «titular
incompleto» y no dejaría preparar cuentas: la demo dejaría de mostrar lo que hace la app real.

**Recomendación.**
1. Dominio reservado para ejemplos `ejemplo.test` (el nombre `.test` está reservado y nunca existe en internet):
   cuentas `admin.demo@ejemplo.test`, etc.; semilla y directorio igual (y corregir `secretario` → `secretaria`).
   Alternativa equivalente: `ficticio.test`, que el repositorio ya usa desde `420b446` en las pruebas de la base
   (`tests/rls.test.mjs:54`, `tests/rol-nulo-niega.test.mjs`, `backend/tests/integracion/preparar_bd.py:93`); usar el
   mismo dominio en todo el repositorio es más ordenado. Lo decide el implementador; ambos son seguros.
2. Aceptar ese dominio **solo en la variante demo**, sin que las funciones puras dependan del entorno (observación
   del validador): `normalizarCorreo` (`dominio/directorio.ts:49-54`) y `CORREO_CALI` (`dominio/configuracion.ts:28`)
   reciben el dominio extra como parámetro desde la capa de datos de la demo; no leen `VITE_VARIANTE`, cuyo valor por
   defecto es «demo» (`frontend/src/config/entorno.ts:29`). En la variante institucional nada cambia; una prueba lo
   comprueba. La base y la función `gestion-cuentas` siguen exigiendo `@cali.gov.co` (`supabase/07_correo_institucional.sql:39`;
   `supabase/functions/gestion-cuentas/index.ts:95`, citas del validador): aunque la pantalla aceptara otro dominio por
   error, la app real no lo guardaría.
3. Reemplazo en las 48 pruebas con un solo cambio mecánico y revisión del diff.
4. La 2.x: retirada; no se cambia.
5. Por verificar en la pasada técnica de la demo: que «Notificar» por correo en la demo no abra un correo a un buzón
   real (hoy apuntaría a `@cali.gov.co`).

Alternativa: dejar `@cali.gov.co` y confirmar con DATIC que esos buzones no existen. Más simple, pero depende de un
tercero y el guion no podría decir «datos 100 % ficticios».

---

## 11. Archivos y objetos que cambian, en resumen

**Script 39 · `supabase/39_alinear_permisos_planes.sql`** (provisional) · una sola transacción, idempotente:
1. Protección, como el 36 (`36:38-66`): cada función que se reemplaza debe tener una huella conocida (la vigente o la
   que deja este script); si no, se detiene sin cambiar nada. Funciones `security definer` (además se comprueba que lo
   sigan siendo, con `search_path=public`): `pm_reportar_avance` (22), `cerrar_requerimiento` (36),
   `pm_revisar_formulacion` (28), `pm_buscar_informe` (28), `pm_importar` (29). Función de disparador, solo huella
   (no es `security definer`): `pm_hallazgos_rol_guard` (28, por H13). Las huellas se calculan en PGlite al
   implementar y se comparan, solo lectura, con prueba y producción antes de ejecutar.
2. `alter policy` de `pm_acc_del`, `pm_planes_ins`, `pm_planes_upd`, `pm_hall_ins`, `pm_hall_del` (y opcional
   `soportes_ins_pm`).
3. `create or replace` de las seis funciones; permisos reaplicados tal cual (`22`/`13:380-387`, `26:17-18`,
   `28:357-360`, `29:113-114`), sin dar ninguno más.
4. Objetos nuevos (no reemplazan nada): función `req_cierre_guard` y disparador `trg_req_cierre_guard` (H10, §9.1),
   creado solo si no existe.
5. Verificación final, todo `true`: textos de las políticas nuevas (`pg_policies`), huellas nuevas, el disparador
   nuevo existe, y pruebas dentro de la transacción con una cuenta ficticia simulada (como `36`): Control Interno no
   reporta, sin soporte no reporta, sin PDF no cierra, crear un requerimiento ya cerrado falla, el Super administrador
   no pone «validado» directo (H13), `pm_buscar_informe` sin `@`. Si alguna falla, se deshace todo.
6. Sin la palabra que rechaza el conector, tampoco en comentarios.
7. Reversa: `supabase/consultas/deshacer_39.sql` (vuelve a las versiones de 22, 28, 29 y 36 y a los textos de las
   políticas del 28; el disparador nuevo se desactiva con `alter table … disable trigger trg_req_cierre_guard`, sin
   borrarlo), como `deshacer_28.sql`.

**Script 40 · `supabase/40_suscribir_y_autovalidacion.sql`** (solo tras la decisión de Erika): H1 (§1.5) y, si elige
A, H3 (§2.2-§2.3). Mismas protecciones; reemplaza `pm_hallazgos_rol_guard` (la del 39), `pm_revisar_formulacion` (la
del 39), `pm_revisar_avance` (19), `pm_reportar_avance` (la del 39) y, con la opción 1 de §2.3, `pm_acciones_rol_guard`
(31); crea `pm_planes_suscribir_guard` y su disparador y, con H3-A, la columna `formulacion_enviado_uid`, protegida en la
guarda del hallazgo como dice §2.2 (se llena antes de la salida por `pm_interno()`, está en la lista de columnas que
nadie escribe directo y queda nula al crear con usuario; con `pm.interno`, como la papelera, conserva el valor de la fila). La verificación final del 40 incluye: el Super administrador no la
cambia con un `update` directo.

**En qué fase entra cada script:** el 39 en la fase de implementación de este plan (paso 1 de §12), sin esperar
decisiones; el 40 solo después de la decisión de Erika sobre H1, H3, la excepción de «Importar Excel» y los hallazgos
validados (paso 3 de §12). Si el 40 no se aprueba, no se escribe y nada de lo demás cambia.

**Lo que hay que regenerar en el repositorio** (comandos ya usados en la bitácora del 1-dic, fila de A1 a B6):
`node scripts/generar-instalador.mjs` (el 00 incluye todo script numerado salvo 11, 15, 21 y 25,
`scripts/generar-instalador.mjs:23-33`); `npm run bd:huella` en `frontend/` (`supabase/huella_esquema.json` guarda las
huellas de funciones y los textos de políticas); el generador de `backend/.../core/esquema_conocido.py`
(`backend/src/control_entes/herramientas/esquema_conocido.py`); `npm run tipos:bd` (las firmas no cambian; con H3-A
aparece la columna nueva: por verificar que no cambie nada más).

**Pruebas que se rompen si no se ajustan (además de las de cada hallazgo):**
- `tests/rol-nulo-niega.test.mjs`, fases 1 a 3: la fase 1 instala `instaladorSin(['36'])` (`:112`) para reproducir
  producción antes del 36 y espera la huella del 22 en `cerrar_requerimiento` (`:110-121`). Con el 39 dentro del 00,
  la fase 1 tendría la función del 39 (y la protección del 39 ni siquiera pasaría sin el 36). Ajuste: `instaladorSin(['36',
  '39'])` (y `'40'` cuando exista: `instaladorSin` falla si se le pide quitar un script que el 00 no trae,
  `tests/ayuda-pglite.mjs:43-51`). Las fases 2 y 3 siguen sobre esa misma base, así que sus cierres sin ruta (`:96-99`,
  `:165`, `:175-176`) no cambian. **No afecta producción**, solo la prueba.
- `tests/rol-nulo-niega.test.mjs`, fase 4 (00 completo, `:291-312`), que sí trae el 39:
  - `:306`: `cerrar(d2, 'secA', 'A')` espera «cerrado» y no manda ruta: con H10 daría «Adjunta el soporte en PDF».
    Ajuste: el ayudante `cerrar` (`:96-99`) recibe ruta y huella opcionales y aquí se le pasan unas ficticias válidas
    (`<vigencia>/…pdf` y 64 caracteres hexadecimales). Los cierres de `:300-305` siguen dando «Tu rol no puede» (la
    revisión del PDF va después de la del rol, §9).
  - `:308-310`: vuelve a ejecutar el 36 sobre el 00 completo y espera todo `true`. Con el 39, la protección del 36
    (`36:40-58`) no reconoce la huella de `cerrar_requerimiento` del 39 y se detiene con «La función
    public.cerrar_requerimiento no coincide con ninguna versión esperada. No se cambió nada.» (`36:57`). Es lo
    correcto (el 36 no debe pisar al 39). Ajuste: esperar ese error y comprobar, después, que la huella de
    `cerrar_requerimiento` sigue siendo la del 39 (nada cambió). Se anota en el encabezado del 39.
- `backend/tests/integracion/test_contexto_bd.py:575-610`: debe seguir dando «Tu rol no puede registrar respuestas
  ORFEO» (H10 va después de las revisiones de rol; §9).
- `tests/rls.test.mjs:168-169`: cierre válido sin ruta (H10, §9).
- `tests/rls.test.mjs:214-219`: prepara el flujo con inserciones de la dependencia que H5 niega (§5).
- `pruebas/paridad-planes-formularios.test.ts:174` (H2) y `pruebas/paridad-planes-oficio.test.ts:79-94` (H1).
- Pruebas de «Nuevo plan» que esperen el estado por defecto «en ejecución» (H1): por verificar al implementar.
- `tests/rol-aplicacion.test.mjs:151-156` y `backend/tests/integracion/test_rol_aplicacion.py:204-208` dejan fuera los
  disparadores (revisión del validador); los `create or replace` conservan permisos: no deberían cambiar (se repiten).
  Las funciones de disparador nuevas (`req_cierre_guard`, `pm_planes_suscribir_guard`) no cuentan en esas listas: las
  dos pruebas filtran por tipo de retorno `trigger` (`tests/rol-aplicacion.test.mjs:151`, `:153`, `:156`;
  `backend/tests/integracion/test_rol_aplicacion.py:176`, `:204-205`), leído en `d16c45b`.

**Pruebas nuevas que no pueden faltar (listas del validador del PR #89, rondas 1 y 2):**
1. H1 en dos pasos: formulación → cerrado → en ejecución, con hallazgos sin validar → error (§1.5).
2. H10 en el backend: `test_contexto_bd.py:575-610` repetida tal cual, sin cambiar el mensaje esperado (§9).
3. Cascada de H4: antes y después del 39, Control Interno borra un hallazgo y sus acciones se van; por qué no se puede
   usar `pm_avances` para esto (§4).
4. Funciones nuevas sin `current_date`: `tests/fecha-colombia.test.cjs:66-75` ya lo revisa para toda definición
   vigente; se repite y debe pasar.
5. H13: el Super administrador no pone «validado» ni la fecha del SIA directo; las funciones del módulo siguen (§1.6).
6. H10 ampliado: crear ya cerrado y cerrar directo fallan; todos los caminos de la tabla de §9.1 siguen (§9.1).
7. Textos de H1 iguales en base y pantalla (vitest, §1.5) y orden de los disparadores de `pm_planes` (§1.7).
8. `backend/tests/unit/test_candados_sql.py`: `req.interno` rechazado (§9.1).
9. H3-A (script 40): `formulacion_enviado_uid` no se cambia con `update` directo, queda nula al crear con usuario y la papelera la conserva (§2.2).
10. Orden de la lista de hallazgos igual en base y pantalla, con dos hallazgos del mismo `orden` (§1.5).

---

## 12. Orden de ejecución y esfuerzo

1. **Implementación** en `fix/alinear-permisos-planes` (agente implementador): script 39 (con H13 y el disparador de
   requerimientos de §9.1), reversa, pruebas
   (`tests/rls.test.mjs`, `tests/rol-nulo-niega.test.mjs`, vitest), regeneraciones, cambios de la 3.0 (H2 limpieza,
   H4 y H5 en la demo, H6, H7 demo, H8 demo, H12) y `docs/PLANES_DE_MEJORAMIENTO.md:60-82` al día. Commit y push en
   cada paso. ≈ 1,5 días de agente.
2. **Validación** por otro agente que repite las pruebas y busca errores. ≈ 0,5 día.
3. **Decisión de Erika sobre H1, H3, la excepción de «Importar Excel» (§1.4) y los hallazgos validados (§2.3)** →
   script 40 con sus pruebas y su validación. ≈ 0,5 día + 0,5 día.
4. **`control-entes-prueba`**: lectura previa (huellas de las seis funciones, textos de las cinco políticas, que
   `requerimientos` no tenga disparadores «antes de» y que `trg_req_cierre_guard` no exista), script
   39, verificación todo `true`; luego 40. Regla de Supabase del 4-dic-2026 (autorización permanente para scripts ya
   validados).
5. **Producción**: lectura previa (huellas iguales a las de prueba; y, solo lectura, cuántos planes en formulación
   tienen hallazgos sin validar, para saber a quién le aparecerá el bloqueo de H1:
   `select p.id, count(*) filter (where h.formulacion_estado <> 'validado') from pm_planes p join pm_hallazgos h on
   h.plan_id = p.id where p.estado = 'formulacion' group by p.id`; y, para el documento de DATIC, cuántos
   requerimientos cerrados hay sin soporte: `select count(*) from requerimientos where estado = 'cerrado' and soporte_path
   is null`; la regla nueva no los cambia, solo impide que aparezcan más), script 39, verificación; después 40.
   **Antes:** avisar a Control Interno y decidir sobre la copia de `sentisalud.github.io` (§0, punto 2).
6. **Publicar la 3.0** con `node scripts/publicar-pages.mjs`. La base puede ir primero sin riesgo: todo lo que niega,
   la 3.0 ya no lo ofrece, y la 3.0 ya manda PDF y soporte; lo nuevo de pantalla (H1 bloqueo, H6) llega al publicar.

Riesgos que quedan:
- Que la copia de `sentisalud` siga en uso por Control Interno (errores nuevos para ellos).
- Lo «por verificar»: cascada sin RLS (H4), `pm_importar` sin RLS (H5), alterar políticas de `storage.objects` (H2
  opcional), que lo publicado en `sentisalud` sea el commit `e5e4f0c`. Lo técnico se comprueba en PGlite y en
  `control-entes-prueba` antes de producción.
- H1 puede dejar planes en formulación «atascados» si Control Interno no valida: es lo que el proceso pide, pero
  conviene que la bandeja «Pendientes de su revisión» (`PantallaPlanes.tsx:550`) quede a la vista.

## 13. Otros hallazgos vistos al pasar (no se corrigen aquí; se reportan)

- `soportes_read` deja a cualquier rol activo leer **todos** los soportes (`01_schema.sql:393-394`); ya estaba en los
  pendientes de la auditoría del 20-nov (memoria «pendientes-21-nov»: «soportes_read por dependencia»).
- `docs/PLANES_DE_MEJORAMIENTO.md:62-81` describe los permisos de antes del script 28.
- La semilla de la demo usa `secretario.demo@…` donde la cuenta es `secretaria.demo@…` (§10).

## 14. Efectos exactos sobre la 2.6.0 de `sentisalud.github.io`

La 2.6.0 está en el repositorio en el commit `e5e4f0c` («Estado inicial: Control de Entes 2.6.0»). Que sea idéntica a
lo publicado en `sentisalud` (construido el 25-oct-2026): **por verificar**. Con ese código:

| Acción en la 2.6.0 | Hoy | Con el 39 | Con el 40 |
|---|---|---|---|
| Control Interno «Reportar avance» | Tiene el botón (`e5e4f0c:src/js/19-planes-de-mejoramiento.js:84-85`, `pmCanReport` incluye a quien edita) y funciona | Error de la base: «Los avances los reporta la dependencia responsable…» (H2) | Igual |
| Control Interno borra una acción | `pmDelete` (`e5e4f0c:…19…:710-724`) la borra | La base borra **0 filas sin error**: la 2.6.0 no revisa filas y dirá «Acción eliminada»; al recargar la acción vuelve a aparecer (H4). Es el efecto más confuso: avisar | Igual |
| Dependencia reporta avance en un plan en formulación o de un hallazgo sin validar | Funciona (la 2.6.0 no conoce la formulación) | Error de la base (H2), que es lo correcto. Los planes anteriores al 28 tienen hallazgos «validado» (`28:33`) y siguen funcionando | Igual |
| Avance sin soporte / cierre sin PDF | La 2.6.0 ya los exige (§9) | Sin efecto (H10) | Igual |
| Crear y cerrar requerimientos | Crea sin estado y cierra por la función (`e5e4f0c:src/js/04-capa-de-datos.js:366`, `:404`) | Sin efecto (H10 ampliado, §9.1) | Igual |
| Estado de la formulación o fecha del SIA | La 2.6.0 no los escribe (búsqueda en `e5e4f0c -- src/js`: sin resultados) | Sin efecto (H13) | Igual |
| «Aprobar y suscribir» | Existe (`e5e4f0c:…19…:1333-1336`) | Sin cambio | Error de H1 si hay hallazgos sin validar. La 2.6.0 no tiene formulación: esos hallazgos solo se pueden validar en la 3.0 |
| «Validar de inmediato» al reportar | Casilla para quien edita (`e5e4f0c:…19…:2390`) | Control Interno ya no reporta (H2) | Error con H3-A |
| Crear plan con «Nuevo plan» ya en ejecución | Funciona | Sin cambio | Error de H1 («Un plan nuevo empieza en formulación…») |

Conclusión: ninguno de estos efectos daña datos, pero dos confunden (el borrado que no borra y los errores nuevos de
Control Interno). Por eso, antes del 39 en producción: retirar la copia de `sentisalud` o avisar a Control Interno
(§0, punto 2; decisión de Erika).

## 15. H14 (nuevo, ronda 5) · Cambio de correo de una cuenta y comparaciones por correo (se reporta; decide Erika)

**Quién puede cambiar el correo de una cuenta.** Precisión a lo que planteó el validador: no es «cualquier usuario».
- La política `profiles_upd` solo deja actualizar perfiles al **Super administrador** (`01_schema.sql:350-351`); el
  permiso de tabla `update` para `authenticated` (`01:379`) queda limitado por esa política. El script 05 solo cambia
  `profiles_read` (`05_actividad_informes.sql:34-35`); no hay otra política de `profiles` en los scripts 01 a 37
  (búsqueda `git grep "on public.profiles"`).
- Hay **dos** caminos: (1) el previsto, «Cambio de titular» de la función `gestion-cuentas` (`cambiar_correo`,
  `supabase/functions/gestion-cuentas/index.ts:163-179`), que cambia el correo de ingreso **y** el de `profiles` y
  deja la misma cuenta (mismo id) al titular nuevo; usa la clave de servicio (`:50-52`); (2) un `update` directo de
  `profiles.email` por el Super administrador con la API. La 3.0 no lo ofrece: «Cuentas» solo guarda `rol`,
  `dependencia_id` y `activo` (`features/cuentas/PantallaCuentas.tsx:335` → `datos/supabase/index.ts:1010-1011`).
  Con el camino (2) el correo de `profiles` deja de ser el de ingreso, sin que nada lo avise.

**Dónde el sistema usa el correo (búsqueda con `git grep` de `email|correo` en `supabase/`, sin el 00):**

| Caso | Cita | Qué pasa si el correo cambia | Riesgo |
|---|---|---|---|
| Comparación de H3-A para hallazgos sin id (los enviados antes del 40) | §2.2 de este plan; `formulacion_enviado_por` es texto (`28:36`) | Quien cambia su correo deja de ser reconocido como quien envió | Medio (es el camino que cerró la ronda 5 para los hallazgos nuevos; queda para los viejos) |
| Límite de 20 errores por hora en `registrar_error_app` | `17_respaldos_y_monitoreo.sql:56` (`usuario = v_mail`) | El contador empieza de cero | Bajo |
| Buscar una cuenta por correo y evitar duplicados en `gestion-cuentas` | `functions/gestion-cuentas/index.ts:83-84`, `:170-171` | Es la búsqueda que corresponde (el correo es el dato que escribe quien administra) | Ninguno |
| Quién hizo algo, guardado como texto (no se compara, se muestra) | `formulacion_enviado_por` y `formulacion_revisado_por` (`28:289`, `:317`; `36:127`), `revisado_email` (`13:286`, `19:135`), `usuario` de cruces (`08_cruces_temas.sql:33`), y el correo que toman las funciones en `13:238`, `16:38`, `18:48`, `19:34`, `20:381`, `22:178`, `29:20` | La bitácora conserva el correo de ese momento; después de un «Cambio de titular» el mismo id corresponde a otra persona | Bajo para la seguridad; importa para la trazabilidad |
| Pantalla 3.0: etiqueta de quién hizo un cambio | `frontend/src/dominio/actividad.ts:72` (busca por id **o** por correo) | Los registros viejos guardados con correo dejan de mostrar el perfil | Bajo |

Las demás menciones de `email|correo` en `supabase/` son validaciones de formato o del dominio `@cali.gov.co`
(`01:66`, `07_correo_institucional.sql:11`, `:26`, `24_avisos_planes.sql:17`) o lecturas de directorio, no
comparaciones de identidad.

**Recomendación (decisión de Erika):**
1. Que el correo de `profiles` solo cambie por «Cambio de titular» (`gestion-cuentas`): un disparador sobre `profiles`
   que niegue cambiar `email` cuando hay usuario en la sesión (`auth.uid()` no nulo). `gestion-cuentas` usa la clave de
   servicio (`index.ts:50-52`), con la que `auth.uid()` es nulo (por verificar en `control-entes-prueba` antes de
   ejecutar), y el SQL Editor también. Script aparte, después del 39 y el 40; no hace falta para este plan.
2. Para comparar identidades, usar siempre el id (como ya hacen los avances, `13:98`, y como propone H3-A); el correo
   solo para mostrar.
3. Anotar en el documento para DATIC que «Cambio de titular» conserva el id de la cuenta: la bitácora identifica la
   **cuenta**, y el correo guardado en cada registro dice qué titular la tenía en ese momento.

**Decisión de Erika (5-dic-2026): «déjalo como está».** No se implementa el disparador; queda este hallazgo como riesgo
conocido (la comparación por correo de los hallazgos enviados antes del 40 y el límite de §2.2 siguen escritos).

---

## 16. Estado de la implementación (5-dic-2026, rama `feat/permisos-planes-39-40`)

Hecho en el repositorio por el agente implementador, **sin validar por otro agente**. Nada se ejecutó en Supabase
(prueba ni producción); todo se probó en PGlite con datos inventados.

**Qué se entregó**
- `supabase/39_alinear_permisos_planes.sql`: H2, H4, H5, H7, H8, H10, H13 y H15 (prórrogas). Protección por huellas, `alter policy`
  (sin borrar políticas), funciones `pm_reportar_avance`, `cerrar_requerimiento`, `pm_revisar_formulacion`,
  `pm_buscar_informe`, `pm_importar`, `pm_resolver_prorroga` y `pm_hallazgos_rol_guard`; disparador nuevo `trg_req_cierre_guard` (marca
  `req.interno`); autopruebas que se deshacen solas y verificación final true/false.
- `supabase/40_suscribir_y_autovalidacion.sql`: H1, H3-A (variante A), §2.3 (bloqueo, decisión final) y el Super administrador sin reportar avances. Columna `formulacion_enviado_uid`,
  guardas de hallazgos y acciones, `pm_revisar_formulacion`, `pm_revisar_avance`, `pm_reportar_avance` y el disparador
  `trg_pm_planes_suscribir_guard`.
- Reversas `supabase/consultas/deshacer_39.sql` y `deshacer_40.sql` (primero el 40; `deshacer_39` lleva una guardia que se detiene sin cambiar nada si el 40 sigue puesto) y lectura previa de solo lectura
  `supabase/consultas/lectura_previa_39_40.sql`. Ningún archivo nuevo contiene la palabra «drop».
- `00_instalar_todo.sql` y `huella_esquema.json` regenerados; tipos de la 3.0 y lista de columnas del backend al día.
- Backend: `sql_permitido.py` rechaza `req.interno` igual que `pm.interno` (4 casos nuevos en `test_candados_sql.py`).
- 3.0: Oficio, formularios y pantallas de Planes; la demo aplica las mismas reglas. Sin cambios de diseño.

**Decisiones de Erika aplicadas:** H1 aprobada; H3 variante A (el Super administrador valida solo lo que no envió);
§2.3 REEMPLAZADA («bloquearlo»): el Super administrador nunca cambia la causa ni las acciones, en ningún estado; el
que formula es la dependencia, Control Interno revisa, valida y devuelve; el Super administrador tampoco reporta
avances (solo la dependencia); las prórrogas las registra Control Interno (H15); «Importar Excel» igual; H14 no se hace.
Queda para otro PR (no se hizo aquí): cambiar «Aprobar y suscribir» por «Registrar la suscripción»; la palabra
«Validado» se queda.

**H12 (correos `@ficticio.test`): NO se hizo.** La app exige `@cali.gov.co` en el directorio, las cuentas y la
configuración (`frontend/src/dominio/directorio.ts`, `cuentas.ts`, `configuracion.ts`), así que cambiar solo los datos
rompería esas pantallas; hay que parametrizar el dominio y cambiar unos 50 archivos (más de 160 apariciones). Es un
cambio de otro tamaño y riesgo: queda para una tarea aparte con su decisión (ver §10).

**Pruebas (salida real, 5-dic-2026, equipo con pruebas livianas; lo completo lo corre GitHub Actions)**
- `node tests/permisos-planes-39-40.test.mjs` con `CE_PGLITE`: tres bases (sin 39 ni 40, con 39, con 40) de 124
  verificaciones cada una y la sección de protección, repetición, reversa y texto de funciones: 564 verificaciones OK.
- Las pruebas FALLAN sin los scripts: con `CE_PROBAR_COMO=con40 CE_LISTAR_FALLAS=1` la base sin scripts leída como
  «con40» da 65 fallas y la base solo con 39 da 36, en total 101. Sin los scripts fallan, por ejemplo, H1 (12 casos),
  H3-A (13), H10 (11) y H13 (4), además de H2 (4), H5 (4), H8 (4), H4 (1) y H7 (1).
- Frontend: `prettier --check`, `eslint` y `tsc` sin errores; 39 pruebas de vitest en 4 archivos (`permisos-planes-39-40`,
  `PlanesPermisos`, `datos-planes-escritura`, `paridad-planes-formularios`). Con `frontend/src` de `b6407fb` fallaban 18.
- Backend: `test_candados_sql.py` 423 passed, 9 xfailed; `ruff`, `ruff format --check` y `esquema_conocido --revisar` OK.
- `generar-instalador --revisar`, `bd:huella:revisar` y `tipos:bd:revisar`: al día.

**H15 · Prórrogas (corregido en el script 39, decisión de Erika del 5-dic-2026).** Hallazgo anterior a este trabajo:
Control Interno no podía conceder una prórroga de una acción. `pm_resolver_prorroga` (`supabase/22_fecha_colombia.sql:206-232`)
actualiza `fecha_fin` y `fecha_fin_original` sin activar `pm.interno`, y la guarda `pm_acciones_rol_guard`
(`supabase/31:28-45`) le responde «Control Interno no modifica la acción (fecha_fin, fecha_fin_original)». Comprobado
en PGlite sobre la base sin 39 ni 40, con el 39 y con el 40: el mismo error en las tres. Funciona para el Super
administrador. La pantalla ofrece la acción (`frontend/src/features/planes/Norma.tsx:403`). **Corrección hecha en el
39:** `pm_resolver_prorroga` (copia de `22:206-232`, huella vigente `f913cd5e8167cf0ef77350f0ab0f4a5f`, nueva
`a425c1497b564d0b86206c41ac34320b`) activa `pm.interno` solo alrededor del `update` de `pm_acciones`, después de todas
las revisiones de rol y del artículo 16 (se desactiva al terminar). La prórroga la concede la Contraloría; en la app la
registra Control Interno (el Super administrador, como respaldo); la dependencia no puede. Una escritura directa de
`fecha_fin` por el Super administrador se rechaza (ya no hay excepción de prórroga en la guarda de acciones). Por
verificar: si en producción ocurre igual hoy (no se consultó Supabase).

**Huellas actuales** (`md5(replace(prosrc, E'',''))`): 39: `pm_reportar_avance` 0691154e…, `cerrar_requerimiento`
dfdde9a1…, `pm_revisar_formulacion` f95484fa…, `pm_buscar_informe` df489c13…, `pm_importar` 674747ef…,
`pm_hallazgos_rol_guard` 56f7c1f1…, `pm_resolver_prorroga` a425c149…. 40: `pm_reportar_avance`
78dfb855dfbcc28ed4c46d8203179c92, `pm_hallazgos_rol_guard` 680257d178e2a23968a80b6e58420c7c, `pm_acciones_rol_guard`
f82e28da6fbe0ed8ca1e31678027ef0f, `pm_revisar_formulacion` f14d1bb645a14ae577bb91df74b6bc38, `pm_revisar_avance`
f585a19ef5ecf982f62659cacb01a121.

**Pruebas de esta ronda (salida real, 5-dic-2026, equipo con pruebas livianas):** `node tests/permisos-planes-39-40.test.mjs`
con `CE_PGLITE`: 695 verificaciones OK (bloque nuevo de §2.3 en los 4 estados, causa y acciones, hallazgo a mano con causa
vacía, cascadas y `pm_eliminar_plan` intactos, `pm_importar` intacto; H2 del Super administrador; H15; guardia de
orden de `deshacer_39`). Fallan sin la corrección: con el 40 sin las correcciones de §2.3, 29 fallas; sin la guardia
de `deshacer_39`, falla «deshacer_39 antes que deshacer_40 se detiene»; con el 39 y el 40 de antes de A y B, 10 fallas
(4 de H15 en la base con 39 y 6 en la base con 40: H2 del Super administrador y H15). `tests/rls.test.mjs` 173 OK y
`tests/rol-nulo-niega.test.mjs` 130 OK.

**Para ejecutar en Supabase (cuando corresponda; no se ha hecho):** lectura previa
`supabase/consultas/lectura_previa_39_40.sql` (las 8 funciones deben salir «antes del 39»), luego el 39, luego el 40, en
`control-entes-prueba` primero; la copia vieja 2.6.0 de `sentisalud.github.io` se retira antes de producción (decisión
de Erika del 5-dic-2026).

## 17. Validación independiente (6-dic-2026, sha 6568dba, agente validador)

**Veredicto: APROBADO CON OBSERVACIONES** (ninguna bloquea; no se cambió ningún script, solo se agregó una prueba de
regresión). Nada se ejecutó en Supabase; todo en PGlite 0.5.15 con datos inventados.

**Pruebas repetidas (salida real):**
- `tests/permisos-planes-39-40.test.mjs` con `CE_PGLITE`: 695 verificaciones OK en 6568dba (164 por base); con la
  prueba de regresión nueva, 713 OK (170 por base).
- `tests/rls.test.mjs`: «OK: 173 verificaciones de permisos (RLS) rol por rol»; `tests/rol-nulo-niega.test.mjs`: 130 OK.
- `node scripts/generar-instalador.mjs --revisar`: «supabase/00_instalar_todo.sql está al día»; `npm run formato:revisar`:
  «All matched files use Prettier code style!»; `npm run lint`: salida 0.
- vitest de Planes (8 archivos: `permisos-planes-39-40`, `datos-planes-escritura`, `-memoria`, `-norma`,
  `paridad-planes-formularios`, `PlanesEdicion`, `PlanesPermisos`, `PlanesSugerencias`): 62 pruebas, 8 archivos OK.
- GitHub en 6568dba: todas las comprobaciones en `success` (publicar, `skipped`).

**Compatibilidad con el script 41** (`origin/feat/auditoria-sin-celular` 61d38c0, `41_auditoria_oculta_celular.sql`):
39 y 40 no nombran `audit_trigger`, `audit_log`, `ocultar_celular` ni `audit_ocultar_celular` (búsqueda en los 39, 40 y
las dos reversas: sin resultados). En PGlite: (A) 00 completo → 41 → 40 otra vez → 41 otra vez y (B) 00 sin 39 ni 40 →
41 → 39 → 40: todas las verificaciones en true en los dos órdenes; las 14 huellas finales son iguales en ambos
(`audit_trigger` 0c0e9f1d408a995e74c58cdc051665f8, la misma anotada para producción); 40 filas de auditoría en ambas
bases (las autopruebas no dejan filas).

**Mutaciones (una guarda quitada a la vez, 00 regenerado, prueba completa): 21 de 22 detectadas.** Detectadas por las
autopruebas del propio script (H1 sin validar, H1 plan nuevo en ejecución, columna `formulacion_enviado_uid`
escribible) o por la prueba: H3-A formulación y avance propios, el Super administrador reportando avances, «validar de
inmediato», causa y acciones del Super administrador, hallazgo a mano con causa, Control Interno borrando acciones,
dependencia creando planes o hallazgos, avance sin soporte, prórroga sin `pm.interno`, cierre sin PDF, avance con plan
en formulación o hallazgo sin validar, `soportes_ins_pm` abierta, H1 hallazgos sin acciones y observaciones pendientes.
**No detectada (mutante equivalente):** quitar `new.estado is distinct from old.estado` de `req_cierre_guard`
(`39:512`): la restricción `requerimientos_cierre_ok` (`01_schema.sql:112-116`) obliga a cambiar `orfeo_salida` y
`fecha_cierre` junto con el estado, y esas columnas siguen vigiladas; no es un hueco.

**Caminos alternos revisados:** RPC (`pm_enviar_formulacion` solo admin o la dependencia del hallazgo, `36:113`;
ninguna función del módulo cambia `pm_planes.estado` con `pm.interno`, búsqueda de `update public.pm_planes` en 01 a
40), update directo (guardas de hallazgos y acciones, H13), borrar e insertar (el hallazgo que crea el Super
administrador nace en borrador y sin causa; no crea acciones), `pm_avances` sin políticas de escritura (`13:217-226`),
«Importar Excel» (entra suscrito por decisión de Erika, con `pm.interno`), roles nulos (`rol-nulo-niega` 130 OK).
Sospecha descartada con prueba: la lista de columnas que el Super administrador sí puede cambiar en
`pm_acciones_rol_guard` incluye `avance` y `fecha_corte` (`40:195-197`), pero `pm_acciones_guard`
(`13_planes_mejoramiento.sql:126-145`) ya rechaza escribirlas sin `pm.interno` para todos y las pone en 0 al crear.
Se agregó la regresión «Avance directo» en `tests/permisos-planes-39-40.test.mjs` (pasa en las tres bases).

**`drop`:** ni el 39, ni el 40, ni `deshacer_39`, ni `deshacer_40`, ni `lectura_previa_39_40.sql` contienen la palabra
(búsqueda sin distinguir mayúsculas: 0 líneas). No hace falta guardia.

**Reversas y lectura previa:** `lectura_previa_39_40.sql` solo tiene `select`. `deshacer_40` devuelve 39/19/31,
desactiva (no borra) el disparador y deja la columna; `deshacer_39` se detiene si el 40 sigue puesto. Si se ejecutara
`deshacer_40` sin el 40 instalado, falla en `alter table … disable trigger` y no cambia nada (una transacción).

**Puntos «por decidir» del implementador:** (1) el Super administrador conserva «enviar a revisión» (`36:113`): no es
error; no puede cambiar causa ni acciones y H3-A le impide validar lo que él envió. (2) `pm_acc_del` sigue permitiendo
al Super administrador por RLS, pero la guarda del 40 lo rechaza con mensaje claro mientras el hallazgo exista y deja
pasar la cascada: coherente. (3) Demo: la aplica igual (vitest en verde). (4) Prórrogas en producción: **por
verificar** con la lectura previa (`pm_resolver_prorroga` debe salir «antes del 39», huella f913cd5e…). (5) Lo no
hecho («Registrar la suscripción», script 43; H12 por decisión de Erika): correcto dejarlo fuera.

**Observaciones (no bloquean):**
- Los comentarios `40:21-22` y `40:172-173` dicen que el Super administrador «sigue pudiendo» el avance y la fecha de
  corte; en la base no puede (guarda del 13). Solo es texto; no se cambió para no mover huellas.
- `lectura_previa_39_40.sql:7` y §16 hablan de «las 8 funciones», pero la consulta lista 9 (incluye
  `pm_acciones_rol_guard` y `pm_revisar_avance`): las 9 deben salir «antes del 39».
- La rama está detrás de `main` (base efb3374, `main` b0b2d92); GitHub la marca unible. Antes de unir, actualizar con
  `main` y repetir las pruebas.

## 18. Ejecución en Supabase (6 y 7-dic-2026, coordinador, autorización permanente de Erika)

- **Unión:** PR #94 unido (main e190599). Corrección de la guarda del 40 (PR #101, validado por otro agente, main a9731a9).
- **`control-entes-prueba`:** 39 → 16/16 en true; 40 → 12/12 en true. Después: huella de `audit_trigger` 0c0e9f1d… (script 41
  intacto), 50 filas de auditoría, 0 eslabones rotos, 0 restos de las autopruebas.
- **Hallazgo en la lectura previa de producción:** `pm_revisar_avance` tenía la huella 34f959a698bb66f957e17ae51543815b, desconocida
  para la guarda del 40. Es el texto del script 19 con saltos de línea CRLF y un espacio en las 2 líneas vacías (sin espacios,
  idéntico al 19, comentarios incluidos: f64b96da…). No se ejecutó nada hasta corregirlo desde la raíz (PR #101: variante
  aceptada de forma explícita, prueba que la reproduce con la huella exacta y que falla sin la corrección).
- **Producción (7-dic-2026, ~0:20 a. m.):**
  - Lectura previa: 9/9 funciones en estado conocido, 6 políticas, sin columna ni disparadores nuevos, 3 planes, 5 hallazgos,
    7 acciones, 204 requerimientos, auditoría 513 filas y 0 eslabones rotos.
  - 39: 16/16 en true (se envió con el encabezado de comentarios abreviado; los cuerpos de las funciones son idénticos, como lo
    confirman las huellas). 40: 12/12 en true.
  - Después: los mismos conteos, 0 restos de autopruebas, auditoría 513 filas y 0 eslabones rotos, `audit_trigger` 0c0e9f1d….
- **Por verificar:** un caso real en la app de cada regla nueva (suscribir con todo validado, nadie valida lo propio, el Super
  administrador ya no reporta avances).
