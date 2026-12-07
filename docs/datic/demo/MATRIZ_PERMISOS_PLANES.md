# Matriz de permisos · Planes de mejoramiento (rol × acción)

**Validado por otro agente el 5-dic-2026** (informes `validacion-pr88.md` y `validacion-pr88-ronda2.md`, en `pruebas-ramas/informes/`, fuera del repositorio); correcciones de ambas rondas aplicadas.

Documento de apoyo de la demostración para DATIC (cita del 11-dic-2026). Dice, acción por acción, **quién puede y
quién no** en el módulo de Planes de mejoramiento de la versión 3.0, con **doble fuente**: la regla en la base de datos
(políticas RLS, funciones y disparadores de guarda de `supabase/`) y la regla en la pantalla (`frontend/src/`).

- Leído sobre `origin/main` en el commit `084f3cd` (5-dic-2026), en la rama `docs/datic-demo`. Toda cita es
  `archivo:línea` de ese commit.
- **No corrige nada.** Lo que no coincide queda en la sección «Hallazgos» para que Erika decida; nada se cambió en el
  código, en la base ni en Supabase.
- Para la base, vale la **última** definición de cada objeto según el orden del instalador: las políticas de
  `pm_planes`, `pm_hallazgos` y `pm_acciones` del script 13 las reemplaza el 28; `pm_importar` la reemplaza el 29;
  la guarda de acciones del 28 la reemplaza el 31; `pm_reportar_avance` la reemplaza el 22; `pm_revisar_avance` la
  reemplaza el 19; `pm_enviar_formulacion` la reemplaza el 36.
- En la pantalla, el menú y los botones **solo deciden qué se muestra**; la seguridad real la da la base
  (`frontend/src/dominio/roles.ts:2-3`, `frontend/src/dominio/menu.ts:2-3`).
- La demostración (variante sin Supabase) aplica en memoria las mismas reglas que la base
  (`frontend/src/datos/demo/index.ts:212-305`, `:816-852`), por eso lo que la demo muestra es lo que hace la app real.

## Perfiles

| Sigla | Rol en la base (`profiles.rol`) | Nombre en pantalla | Fuente |
|---|---|---|---|
| A | `admin` | Super administrador | `frontend/src/dominio/roles.ts:9` |
| L | `alcalde` | Alcalde / Despacho | `roles.ts:10` |
| C | `control_interno` | Control Interno | `roles.ts:13` |
| S | `secretario` | Secretario(a) / Director(a) | `roles.ts:11` |
| E | `enlace` | Enlace operativo | `roles.ts:12` |

En Planes, **secretario y enlace tienen exactamente los mismos permisos** («la dependencia»): la pantalla los trata
igual (`frontend/src/dominio/formulacion.ts:37`, `frontend/src/dominio/planes.ts:705`) y la base también (todas las
reglas dicen `('secretario','enlace')`, por ejemplo `supabase/28_planes_quien_hace_que.sql:198`, `:227-228`). La
diferencia entre los dos está en Requerimientos (el secretario no registra requerimientos nuevos; el enlace sí:
`frontend/src/features/requerimientos/comun.tsx:81`, `supabase/01_schema.sql:358-361`).

«Su dependencia» = la dependencia asignada a la cuenta (`public.current_dep()` en la base; `perfil.dependenciaId` en la
pantalla, `frontend/src/features/planes/PantallaPlanes.tsx:1855`).

## Matriz

Convenciones: **SÍ** · **NO** · **Propia** = solo en su dependencia · **Lectura** = ve pero no cambia.

| # | Acción | A | L | C | S / E | Regla en la base | Regla en la pantalla |
|---|---|---|---|---|---|---|---|
| 1 | Ver planes, hallazgos y acciones | SÍ (todos) | SÍ (todos, lectura) | SÍ (todos) | Propia | Planes `28:196-202`; hallazgos `28:218-223`; acciones `13:208-211`; avances `13:218-221` | A, L y C ven la vista general; S/E ven «Mis acciones de mejora» (`PantallaPlanes.tsx:96`, `:1979`, `:920`). Ver además el menú, `menu.ts:52` |
| 2 | Cargar el informe de la Contraloría (importar Excel o PDF) | SÍ | NO | SÍ | Propia (con número de informe; sin duplicados) | `pm_importar`: roles `29:27-28`; dependencia sin asignar `29:31-32`; número obligatorio `29:38-39`; duplicado rechazado `29:42-49` | A y C: botón «Importar Excel» (`PantallaPlanes.tsx:534-537`). S/E: «Cargar informe de la Contraloría» (`:925-931`). Número obligatorio y aviso de duplicado (`Importar.tsx:130`, `:206`, `:242-258`) |
| 3 | Crear plan a mano, editarlo o eliminarlo | SÍ | NO | SÍ | NO en pantalla (ver H5) | Insertar `28:205-206` (A C S E); actualizar `28:208-212` (A C; S/E solo el que crearon y en formulación); borrar `28:214-215` y `pm_eliminar_plan` `19:154` (A C) | «Nuevo plan», «Editar plan», «Eliminar» solo con `edita` = A o C (`PantallaPlanes.tsx:97`, `:539-541`, `:1553-1560`, `:1853`) |
| 4 | Agregar, editar o eliminar un hallazgo | SÍ | NO | SÍ | NO en pantalla (ver H5) | Insertar `28:226-228`; actualizar `28:230-234`; borrar `28:236-238` (A C; S/E en su dependencia) | «Agregar hallazgo», lápiz y papelera del hallazgo solo con `edita` (`PantallaPlanes.tsx:1503-1508`, `:1700-1720`) |
| 5 | Escribir el análisis de causa (5 porqués, espina de pescado, árbol) | SÍ | NO | NO | Propia, en borrador o devuelto | Guarda: C no lo cambia `28:142-146`; S/E no cambian un hallazgo enviado o validado `28:134-137` | `puedeFormular` (`formulacion.ts:40-52`); botón «Análisis de causa» o «Ver análisis de causa» (`Formulacion.tsx:83`, `:131`). Demo: `datos/demo/index.ts:253-255` |
| 6 | Ver el análisis de causa y descargar el «Formato de Calidad» | SÍ | SÍ (lectura) | SÍ (lectura) | SÍ | Lectura de hallazgos (fila 1) | «Ver análisis de causa» cuando no formula (`Formulacion.tsx:131`); «Formato de Calidad» (`Formulacion.tsx:137-141`). El bloque de formulación se muestra sin condición de rol (`PantallaPlanes.tsx:1757-1758`), así que L ve «Ver análisis de causa» (`Formulacion.tsx:130-131`); falta solo comprobarlo en la app |
| 7 | Formular acciones (crear, editar, eliminar) | SÍ (corrige) | NO | NO crear ni reescribir (sí puede borrar, ver H4) | Propia, con el hallazgo en borrador o devuelto | Políticas `28:244-262`; guarda: C no inserta `31:34-35`, solo cambia observación, calificación, dependencia y verificación DACI `31:37-45`, y sí puede borrar `31:33` | Botón «Acción» (`Formulacion.tsx:143-147`), «Formular con sugerencias» (`PantallaPlanes.tsx:1778-1783`), lápiz y papelera de la acción (`:361-385`), «+ Acción» solo para A (`:1703-1706`). Demo: `index.ts:236-238`, `:245-247` |
| 8 | Enviar la formulación a Control Interno | SÍ | NO | NO | Propia | `pm_enviar_formulacion` vigente `36:113`; estado `36:116`; requisitos (método, causa raíz ≥ 10, al menos una acción) `28:281-286` | `puedeEnviar` (`formulacion.ts:59-63`), mismos requisitos en `faltaParaEnviar` (`formulacion.ts:94-103`); botón «Enviar a Control Interno» (`Formulacion.tsx:148-164`) |
| 9 | Validar o devolver la formulación (devolver exige observación) | SÍ | NO | SÍ | NO | `pm_revisar_formulacion` `28:302-304`; solo si está enviada `28:308-310`; observación ≥ 5 caracteres `28:311-313` | `puedeRevisarFormulacion` (`formulacion.ts:55-56`); «Validar» y «Devolver» (`Formulacion.tsx:170-190`), ventana de devolución (`:630-656`). Demo: `index.ts:834-835` |
| 10 | Aprobar y suscribir el plan (pasa a ejecución) | SÍ | NO | SÍ | NO | Actualizar plan A C `28:208-212`; S/E no cambian el estado `28:79-83` | «Aprobar y suscribir» con `edita` y plan en formulación (`PantallaPlanes.tsx:1548-1551`); bloqueos (`dominio/planes-oficio.ts:62-65`). Ver H1 |
| 11 | Anotar la subida al SIA Contralorías | SÍ | NO | SÍ | Propia | `pm_marcar_sia` roles `28:329-331`; fecha no futura `28:332`; S/E solo sus hallazgos validados `28:337`, `:340` | `puedeSia` (`Formulacion.tsx:103-108`), botón (`:191-194`); paso «Anotar subida al SIA» en «Lo que le toca hacer» (`PantallaPlanes.tsx:1089`). Demo: `index.ts:846-852` |
| 12 | Reportar avance con soporte (PDF o radicado ORFEO) | SÍ | NO | NO en pantalla / SÍ en la base (H2) | Propia, con plan suscrito y hallazgo validado | `pm_reportar_avance` vigente `22:182-186`: niega a L y a S/E de otra dependencia; **no** niega a C ni revisa el estado del plan o del hallazgo (H2, H3) | Botón «Reportar avance»: `PantallaPlanes.tsx:225-229` (excluye C, plan en formulación y hallazgo sin validar), `:319-323`, `:401-405`; `puedeReportar` (`planes.ts:702-705`); aviso «Podrá reportar avances cuando Control Interno valide…» (`:310-317`) |
| 13 | Validar o devolver un avance | SÍ | NO | SÍ | NO | `pm_revisar_avance` vigente `19:122-123` | «Revisar avance» y «Revisar» con `edita` (`PantallaPlanes.tsx:324-331`, `:1328-1335`) |
| 14 | Reportar y validar a la vez («Validar de inmediato») | SÍ | NO | SÍ en la base | NO | `22:200-201` | Casilla solo con `edita` (`Formularios.tsx:833-838`). Ver H3 |
| 15 | Observación de Control Interno en una acción y «Marcar atendida» | SÍ | NO | SÍ | NO (solo la ve) | S/E no cambian `obs_ci`: `31:51-55` | Ícono «Observación de Control Interno» y «Marcar atendida» con `edita` (`PantallaPlanes.tsx:350-360`, `:261-266`) |
| 16 | Calificar la acción (cumplimiento y efectividad, seguimiento CGSC) | SÍ | NO | SÍ | NO | S/E no cambian la calificación `31:52-55`; escala de la Resolución 24.043 `20:66-67` | «Calificar» con `edita`, formato PM_01 y plan suscrito (`PantallaPlanes.tsx:345-349`) |
| 17 | Verificación del DACI a las metas cumplidas | SÍ | NO | SÍ | NO | S/E no la escriben `31:47-49`, `:57-59` | `verifica` = A o C (`PantallaPlanes.tsx:1620-1626`); botón «Verificar» (`SeguimientoDaci.tsx:86-93`). Demo: `index.ts:278` |
| 18 | Registrar la evaluación de la Contraloría (puntaje del plan y efectividad por hallazgo) | SÍ | NO | SÍ | NO | Plan: S/E no cambian el puntaje `28:84-87`; hallazgo: `28:138-141` | `registra` = A o C (`PantallaPlanes.tsx:1630-1634`); «Registrar evaluación» (`Evaluacion.tsx:52-56`); puntaje 0 a 100 (`Evaluacion.tsx:174`). Demo: `index.ts:280` |
| 19 | Prórrogas | SÍ | Lectura | SÍ | NO | `pm_prorrogas` lectura A L C `20:103-104`, escritura A C `20:106-108`; resolver A C: `pm_resolver_prorroga` vigente `22:206-215` (misma regla que `20:126`) | `puedeProrrogar` exige `edita` (`dominio/planes-norma.ts:183-189`); botón (`PantallaPlanes.tsx:336-344`) |
| 20 | Traslados de hallazgos a otra dependencia | SÍ | Lectura | SÍ | NO | Lectura A L C `18:32-33`; escritura A C `18:35-37` | Botones con `edita` (`Traslados.tsx:66`, `:86`) |
| 21 | Documentos del plan (archivo documental) | SÍ | Lectura | SÍ | Pestaña oculta (ver H6) | Lectura A L C `20:193-194`; subir A C `20:196-197`; S/E suben y ven solo lo propio `29:119-134` | Pestaña «Documentos» oculta para S/E (`PantallaPlanes.tsx:1283-1289`) |
| 22 | Papelera y restaurar | SÍ | NO | SÍ | NO | `pm_restaurar` A C `20:341`; borrar definitivo de **documentos** solo A y solo lo que está en papelera `20:204-205` | «Papelera» con `edita` (`PantallaPlanes.tsx:543-547`); la purga de la papelera es de documentos y solo para admin (`PantallaPlanes.tsx:1964`, `Memoria.tsx:390-403`, `planes.purgarDocumento`) |
| 23 | Exportar el formato (Excel con la plantilla de la Contraloría) | SÍ | SÍ | SÍ | SÍ (con lo que ve) | Depende de la lectura (fila 1) | «Exportar formato» sin condición de rol (`PantallaPlanes.tsx:1545-1547`). Qué hallazgos salen en el de S/E: **por verificar** en la app |
| 24 | Bandeja «Pendientes de su revisión» | SÍ | NO | SÍ | NO | — (solo muestra) | `edita && v28` (`PantallaPlanes.tsx:550`), título (`:1107`) |
| 25 | Alerta e informe de incumplimiento por dependencia; «Notificar» | SÍ | SÍ | SÍ | NO | — (solo muestra; el aviso sale por WhatsApp o correo desde el equipo del usuario) | `SUPERVISION` = A L C (`PantallaPlanes.tsx:96`, `:551`, `:770-776`, `:788`) |
| 26 | Cambiar la «Fecha de evaluación» de los indicadores | SÍ | SÍ | SÍ | NO | — (cálculo en pantalla) | `PantallaPlanes.tsx:1605-1616` |
| 27 | «Lo que le toca hacer» (formular, corregir, anotar SIA) | — | — | — | SÍ | — | `PantallaPlanes.tsx:1036-1080`, pasos en `formulacion.ts:83-91` |

## Estado de los hallazgos tras los scripts 39 y 40 (5-dic-2026)

Los hallazgos de abajo se escribieron ANTES de corregir nada y se dejan tal cual como historia. Erika decidió el
5-dic-2026 (detalle en `docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md`, «Decisiones de Erika») y los scripts
`supabase/39_alinear_permisos_planes.sql` y `supabase/40_suscribir_y_autovalidacion.sql` (rama
`feat/permisos-planes-39-40`) lo implementan. **Los scripts están escritos y probados en PostgreSQL local (PGlite),
pero NO se han ejecutado en Supabase** (ni en prueba ni en producción): hasta entonces, la base de producción sigue
como describen la matriz y los hallazgos. La pantalla 3.0 y la demo de esa rama ya aplican las mismas reglas.

| Hallazgo | Estado | Dónde queda |
|---|---|---|
| H1 · suscribir con hallazgos sin validar | Corregido (decisión de Erika): el plan pasa a «en ejecución» solo con acciones en todos los hallazgos, sin observaciones pendientes y con todo validado por Control Interno; un plan nuevo nace en formulación; «Importar Excel» se queda como excepción | 40; `planes-oficio.ts`, `Formularios.tsx`, `Oficio.tsx` |
| H2 · Control Interno reporta avances en la base | Corregido: no reporta; el plan debe estar suscrito y el hallazgo validado. **Decisión de Erika (5-dic-2026): el Super administrador tampoco reporta**; reporta solo la dependencia (secretario o enlace); «Importar Excel» igual | 39 (Control Interno); 40 (Super administrador); `puedeReportar` |
| H3 · reportar y validar de inmediato; validar lo propio | Corregido (variante A, decisión de Erika): nadie valida lo que él mismo envió o reportó; el Super administrador conserva validar como respaldo; se quita «Validar de inmediato». **Decisión final de Erika (5-dic-2026, reemplaza «vuelve a enviado»):** el Super administrador **nunca** cambia el análisis de causa ni crea, cambia o borra acciones, en ningún estado (la formula la dependencia; Control Interno revisa, valida y devuelve); su hallazgo a mano nace en borrador y con la causa vacía | 40 (columna `formulacion_enviado_uid`); `formulacion.ts`, `PantallaPlanes.tsx` |
| H4 · Control Interno borra acciones en la base | Corregido: borra solo la dependencia (en borrador o devuelto); el Super administrador tampoco (decisión del 5-dic-2026, §2.3); siguen funcionando las cascadas al borrar un hallazgo o un plan completos | 39 y 40 |
| H15 · prórrogas (nuevo) | Corregido: las concede la Contraloría; en la app las **registra Control Interno** (el Super administrador como respaldo; la dependencia no). Antes, `pm_resolver_prorroga` hacía que la guarda de acciones rechazara a Control Interno | 39 (`pm_resolver_prorroga` activa `pm.interno` solo alrededor de su `update`) |
| H5 · la dependencia crea planes y hallazgos a mano | Corregido: solo el Super administrador y Control Interno; la dependencia usa «Importar Excel» | 39 |
| H6 · pestaña de documentos oculta a la dependencia | Corregido en la pantalla: «Mis documentos» (sube y ve lo suyo; sin papelera) | `PantallaPlanes.tsx`, `Memoria.tsx` |
| H7 · texto del error | Corregido: «Solo Control Interno o el Super administrador validan o devuelven la formulación» | 39 y demo |
| H8 · correo de otra dependencia en el aviso de informe repetido | Corregido: se muestra dependencia (o «Control Interno», «el Super administrador») y fecha, sin correo | 39 y demo |
| H9 · memoria contra código | Sin cambio (coincide) | — |
| H10 · la base no exige soporte | Corregido y ampliado: avances con PDF (`pm/<plan>/…` con huella) o radicado de 10 a 20 dígitos; `cerrar_requerimiento` con PDF de la vigencia y huella; no se crea un requerimiento ya cerrado ni se cierra con un `update` directo | 39 (disparador `trg_req_cierre_guard`) |
| H11 · texto del guion | Ya estaba corregido en el guion | — |
| H12 · correos ficticios con dominio institucional | **Sin hacer en esta entrega** (ver el estado en `PLAN_ALINEAR_PERMISOS_PLANES.md` §16) | — |
| H13 · el Super administrador escribe directo el estado de la formulación o la fecha del SIA | Corregido: esas columnas solo cambian con las funciones del módulo, para todos los roles | 39 |
| H14 · cambio de correo de una cuenta | Decisión de Erika: no se hace nada (queda como riesgo conocido) | — |

**Qué cambia en las filas de la matriz cuando se ejecuten los scripts:** fila 3 (crear plan: A y C), fila 4 (hallazgo:
A y C), fila 7 (formular acciones: ya no C para borrar; **tampoco el Super administrador**, decisión del 5-dic-2026), fila 9 (validar: nunca la propia), fila 10 (suscribir con todo validado),
fila 12 (reportar: C pasa a NO también en la base; **el Super administrador también pasa a NO**), fila 19 (prórrogas: C las registra y ahora la base se lo permite), fila 13 (revisar avance: nunca el propio), fila 14 («Validar de
inmediato»: ya no existe), fila 21 (documentos: S/E ven «Mis documentos»).

## Hallazgos (no se corrigió nada; para decisión de Erika)

Cada hallazgo dice qué se leyó y dónde. Ninguno se probó ejecutando la app o la base en esta tarea (límite del
portátil); los marcados «por verificar» necesitan esa prueba.

- **H1 · Se puede «Aprobar y suscribir» un plan con hallazgos sin validar.** Los bloqueos de la aprobación son: sin
  acciones, hallazgos sin acciones y observaciones de Control Interno pendientes (`frontend/src/dominio/planes-oficio.ts:62-65`);
  no se revisa `formulacion_estado`. En la base, la guarda del plan solo impide que la dependencia cambie el estado
  (`supabase/28_planes_quien_hace_que.sql:79-83`). Efecto: un plan puede quedar «en ejecución» con hallazgos en
  borrador o enviados. Atenuante: la pantalla no deja reportar avances de esos hallazgos (`formulacion.ts:77-78`,
  `PantallaPlanes.tsx:229`). Para la demo: aprobar el plan **después** de validar todos sus hallazgos.
- **H2 · La base deja a Control Interno reportar avances; la pantalla no.** `pm_reportar_avance` vigente
  (`supabase/22_fecha_colombia.sql:182-186`) solo niega al Alcalde y a la dependencia ajena. La pantalla oculta el
  botón a Control Interno (`PantallaPlanes.tsx:227`, `:402`). Además la base **no** revisa que el plan esté suscrito ni
  que el hallazgo esté validado; eso solo lo exige la pantalla (`PantallaPlanes.tsx:228-229`). La memoria de decisiones
  dice que la dependencia «reporta avances con soporte» y que Control Interno hace seguimiento: la regla de la base
  es más amplia que la decisión.
- **H3 · El Super administrador (y, por la base, Control Interno) puede reportar y validar en un solo paso.**
  `22:200-201` valida de inmediato si quien reporta es A o C; la pantalla ofrece la casilla «Validar de inmediato» a
  quien edita planes (`Formularios.tsx:833-838`). Igual en la formulación: el Super administrador puede formular
  (`formulacion.ts:45`), enviar (`36:113`) y validar (`28:302`) el mismo hallazgo; la base no compara quién envió con
  quién valida. El comentario del dominio dice «nadie se valida a sí mismo» (`formulacion.ts:3`): para el Super
  administrador no es así. Puede ser intencional (el Super administrador «corrige», `28:16`), pero debe decirse así
  a DATIC y no afirmar en la demo que nadie se valida a sí mismo.
- **H4 · Control Interno puede borrar acciones en la base; la pantalla no le muestra el botón.** La guarda deja pasar
  el borrado de Control Interno (`31:33`, comentario `28:167`) y la política lo permite (`28:258-262`); la papelera
  de la acción solo aparece a quien formula (`PantallaPlanes.tsx:361-385`). Diferencia de alcance, no de seguridad:
  la base es más amplia que la pantalla.
- **H5 · La base deja a la dependencia crear planes y hallazgos directamente; la pantalla solo por el importador.**
  `pm_planes_ins` admite S/E (`28:205-206`) y `pm_hall_ins` admite hallazgos de su dependencia (`28:226-228`); la
  pantalla no tiene «Nuevo plan» ni «Agregar hallazgo» para ellos (`PantallaPlanes.tsx:534`, `:1503`). Es coherente
  con «carga el informe con SUS hallazgos», pero la superficie de la base es mayor que la de la pantalla.
- **H6 · Documentos del plan: la base deja a la dependencia subir y ver sus documentos, la pantalla les oculta la
  pestaña.** `29:119-134` contra `PantallaPlanes.tsx:1283-1289`. Ampliado (ronda 2, leído en el código): la
  dependencia **sí** sube un documento por otra vía, la copia del archivo original del informe que carga al importar
  (comentario `29:116-117`; `Importar.tsx:29`, `:64`, `useCopiaDocumento`). Lo que no tiene es la pestaña para verlo:
  sube un documento que luego no ve en pantalla, aunque la base se lo deja leer (`29:124-125`).
- **H7 · Texto de error que no coincide con la regla.** `pm_revisar_formulacion` dice «Solo Control Interno valida o
  devuelve la formulación» pero también deja al Super administrador (`28:302-303`). Lo mismo en la demo
  (`datos/demo/index.ts:834-835`). Solo es el mensaje.
- **H8 · Lectura de otra dependencia al buscar un informe duplicado.** Ya registrado como **O3** en
  `docs/migracion/MATRIZ_PERMISOS.md:108`: `pm_buscar_informe` devuelve a cualquier rol activo el ejercicio y el correo
  de quien cargó el plan. La pantalla lo muestra a la dependencia (`Importar.tsx:245-246`). Para la demo: no mostrar
  ese mensaje con un correo en pantalla, o mostrarlo solo con la cuenta ficticia. Ampliado (ronda 2): la consulta
  une `profiles` y devuelve el correo de quien creó el plan (`28:345-355`), y además el **error** de `pm_importar`
  cuando la dependencia intenta cargar un informe duplicado incluye ese correo («…por <correo>», `29:48-50`). Son dos
  vías por las que una dependencia ve el correo de una persona de otra dependencia.
- **H9 · Memoria contra código (sin diferencia de fondo).** La memoria de decisiones dice «Alcalde/Despacho: NO carga;
  solo consulta» y «Super admin: carga y corrige»: el código coincide (`29:27-28`, `28:15-16`). Dice que la calificación
  oficial es de la Contraloría y Control Interno la registra: coincide (`28:138-141`, `Evaluacion.tsx:52-56`). No se
  encontró ninguna otra diferencia entre la memoria y el código en Planes.
- **H10 · La base no exige soporte; solo la pantalla.** `pm_reportar_avance` (`supabase/22_fecha_colombia.sql:170-204`)
  no exige el PDF (`p_path`) ni el radicado ORFEO (`p_orfeo`, `default ''`); la regla «al menos uno de los dos» está
  solo en la pantalla (`frontend/src/dominio/planes.ts:688`). Igual al cerrar un requerimiento: `cerrar_requerimiento`
  tiene `p_path text default null` (`supabase/36_rol_nulo_niega.sql:68-69`) y solo la pantalla exige el PDF
  (`frontend/src/features/requerimientos/PantallaCarga.tsx:69`). Misma clase que H2: la base es más permisiva que la
  pantalla. (Encontrado por el validador del PR #88, ronda 2; verificado en el código.)
- **H11 · Texto del Despacho en el guion.** El guion decía que el Alcalde/Despacho ve todo «sin modificar registros»,
  pero escala requerimientos (`frontend/src/features/requerimientos/comun.tsx:83`; `cuentas.ts:103`, «Escala: Sí») y
  notifica (`PantallaExpediente.tsx:181`). Corregido en el guion (paso 2.3): «sin registrar ni cerrar requerimientos».
  En Planes sigue siendo cierto que no cambia nada (fila 1 y fila 25 solo muestran).
- **H12 · Correos ficticios con dominio institucional visibles en la demo.** Las cuentas de la demo tienen direcciones
  `*.demo@` del dominio institucional (`frontend/src/datos/demo/index.ts:56-90`) y la semilla de planes guarda una de
  ellas como remitente de la formulación (`frontend/src/datos/demo/planes-semilla.ts:309`). El motor cambia de perfil
  escribiendo el correo en el campo de ingreso (HTML aprobado, línea 1116-1131), así que puede verse en pantalla. El
  guion prohíbe correos en subtítulos y diapositivas, no en la pantalla de la app. **Decisión de Erika antes de la
  fase 2**: ocultar el formulario de ingreso durante el cambio de perfil (cortina) o cambiar el dominio de las cuentas
  de la demo. Si esos buzones existen en la Alcaldía: **no lo sé, por verificar** con DATIC.

## Lo que la demo puede afirmar sin riesgo (resumen para el guion)

1. La dependencia (secretario o enlace) carga su informe, formula el análisis de causa y las acciones, las envía,
   anota el SIA y reporta avances con soporte, **solo de su dependencia** (filas 2, 5, 7, 8, 11, 12).
2. Control Interno **no** escribe el análisis de causa ni crea acciones (filas 5 y 7): la base lo rechaza aunque se
   intente por fuera de la pantalla (`28:142-146`, `31:34-35`).
3. Control Interno valida o devuelve con observación, revisa avances, verifica metas, califica y registra la
   evaluación de la Contraloría (filas 9, 13, 15-18).
4. El Alcalde y su Despacho consultan todo, ven el informe de incumplimiento y pueden notificar, pero no cambian nada
   (filas 1, 25; `22:183` le niega reportar avances).
5. El Super administrador **no** puede formular el análisis de causa ni las acciones (los formula la dependencia) ni reportar avances; sí crea planes y hallazgos a mano (el hallazgo nace en borrador y con la causa vacía), administra y valida como respaldo, nunca sobre lo que él mismo envió (H3-A). Control Interno revisa, valida, devuelve y registra las prórrogas que concede la Contraloría.
