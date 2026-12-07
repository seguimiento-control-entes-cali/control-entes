# Matriz de permisos por rol y módulo · qué permite HOY la aplicación y qué dice la norma

- Pedido de Erika (7-dic-2026): «¿qué puede hacer cada rol en cada módulo (por ejemplo una dependencia y Control
  Interno)? ¿Está validado con expertos, sin alucinar, con toda la normatividad y funciones reales?».
- Autor: agente de análisis (Claude, rol de experto en control interno y analista funcional), 7-dic-2026. **Pendiente
  de validación por otro agente** (regla NO ALUCINAR, punto 4): hasta entonces, este documento no está «validado».
- Código leído en `origin/main` **fe3219a** (7-dic-2026). Cada cita es `archivo:línea` de ese commit, salvo el script 41,
  que **no está en `main`**: se leyó en la rama `origin/feat/auditoria-sin-celular` (61d38c0).
- Para la base vale la **última** definición de cada objeto (orden de los scripts 01 → 40). Los scripts 39 y 40 están
  ejecutados en producción desde el 7-dic-2026 (`docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md:1263-1268`), igual que el 41
  (CLAUDE.md del proyecto, «EJECUTADO el 41»). No se consultó Supabase: lo que dice este documento sobre la base es lo que
  dicen los scripts del repositorio, no una lectura de producción.
- Solo lectura: no se cambió código, scripts ni Supabase. No se ejecutó la aplicación ni pruebas (`npm test` no se corrió,
  por indicación del encargo). Lo que se dedujo leyendo y no se comprobó ejecutando dice «por verificar».
- **Este documento no es un concepto jurídico.** Ordena lo que dicen las normas consultadas para que Erika decida; lo que
  tenga efecto legal se confirma con la Oficina Jurídica y con el Departamento Administrativo de Control Interno (DACI).

---

## 1. Resumen de una página (para Erika)

**¿Está validado?** Parcialmente, y conviene decirlo así, sin adornos:

- **Lo técnico** (qué permite cada rol) está leído línea por línea en los scripts de la base y en la pantalla, y la
  mayoría de las reglas de Planes ya tienen pruebas automáticas y autopruebas que corrieron en producción (39: 16/16 y
  40: 12/12 en verdadero, `PLAN_ALINEAR_PERMISOS_PLANES.md:1266-1267`).
- **Lo normativo** se contrastó con las normas nacionales leídas en fuentes oficiales (Ley 87 de 1993, Decreto 648 de
  2017, Decreto 1499 de 2017, Circular 15 de 2020 de la CGR y la nueva Resolución REG-ORG-0073 de 2026 de la CGR). **No
  se pudo leer el texto oficial de la Resolución 1000.30.00.24.043 de 2024 de la Contraloría de Cali**, que es la que más
  pesa para los planes con la Contraloría de Cali: todo lo que dependa de ella queda «por verificar».
- **No hubo un experto humano.** El papel de Control Interno lo revisó antes otro agente (`docs/datic/CONTROL_INTERNO_QUE_HACE.md`)
  y Erika tomó decisiones sobre él (5-dic-2026). La validación real con expertos debe hacerla **el DACI** (y Jurídica en
  lo legal) antes de la cita con DATIC del 11-dic-2026.

**Quién hace qué, en una frase por rol (lo que la base permite hoy):**

| Rol | En una frase |
|---|---|
| **Dependencia** (`secretario` y `enlace`) | Ve solo lo suyo. Responde y cierra sus requerimientos con el PDF (el enlace además los registra). En Planes: carga el informe, **formula** el análisis de causa y las acciones, las envía a Control Interno, reporta avances con soporte y anota la fecha del SIA. No valida, no califica, no suscribe. |
| **Control Interno** (`control_interno`) | Ve todo. **No** formula causa ni acciones, **no** reporta avances, **no** registra ni cierra requerimientos. Revisa: valida o devuelve formulaciones y avances, observa, califica, verifica metas (DACI), registra la evaluación de la Contraloría y las prórrogas que concede la Contraloría. **También puede pasar el plan a «en ejecución» (el botón dice «Aprobar y suscribir»)**: eso choca con la norma (ver §4, B1). |
| **Super administrador** (`admin`) | Administra cuentas, catálogos, configuración y copias. En Planes ya **no** formula ni reporta avances (decisiones de Erika del 5-dic). Conserva como **respaldo** casi todo lo de Control Interno (validar, calificar, verificar, suscribir) pero nunca valida lo que él mismo envió. En Requerimientos puede registrar, corregir y cerrar los de **cualquier** dependencia. |
| **Alcalde / Despacho** (`alcalde`) | Ve todo, no cambia nada en Planes. Puede escalar alertas, enviar notificaciones, editar el directorio del gabinete y clasificar cruces y temas. |

**Las 5 brechas más importantes** (detalle en §4 y recomendaciones en §5):

1. **«Aprobar y suscribir» lo hace Control Interno** (y el Super administrador) y no queda quién firmó. Por norma de la
   CGR suscribe el representante legal (para el Distrito, el **Alcalde**: art. 65 de la REG-ORG-0073 de 2026), y Control
   Interno no puede «autorizar o refrendar» (Ley 87, art. 12, par.). Erika ya decidió el cambio (D1: «Registrar la
   suscripción» con nombre y cargo); **falta hacerlo** (script 43 reservado).
2. **La norma de la CGR cambió**: la REG-ORG-0066 de 2024, citada en todos los documentos del proyecto, fue **subrogada**
   por la REG-ORG-0073 del 29-ene-2026. Hay que actualizar las citas (no cambia el fondo de lo que hace la app).
3. **El Super administrador «envía» la formulación** en nombre de la dependencia (`36:113`, pantalla
   `formulacion.ts:97`), aunque ya no puede escribirla. Es coherente técnicamente, pero enviar es un acto de la
   dependencia (primera línea). Decisión de Erika.
4. **La versión 2.6.2** (todavía publicada) muestra botones que la base ya rechaza (reportar avance y editar acciones a
   Control Interno y al Super administrador, suscribir sin revisión): el usuario verá errores. No hay riesgo de datos,
   sí de confusión.
5. **Cierre del plan y borrado de hallazgos sin regla**: Control Interno y el Super administrador pueden pasar un plan a
   «cerrado» o borrar hallazgos de la Contraloría sin soporte ni motivo; la efectividad la califica la Contraloría
   (art. 75 de la REG-ORG-0073).

**Lo que está bien y se puede mostrar a DATIC con tranquilidad:** la base de datos (no solo la pantalla) impide que
Control Interno escriba el análisis de causa o las acciones, que la dependencia toque la calificación o la verificación
de Control Interno, que alguien valide lo que él mismo envió o reportó, que se suscriba un plan con hallazgos sin
revisar, que se reporte un avance sin soporte y que se cierre un requerimiento sin el PDF.

---

## 2. Roles que existen y cómo se reconocen

| Sigla | Rol en la base | Nombre en pantalla | Fuente |
|---|---|---|---|
| A | `admin` | Super administrador | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:9` |
| L | `alcalde` | Alcalde / Despacho | `01_schema.sql:50`; `roles.ts:10` |
| C | `control_interno` | Control Interno | `01_schema.sql:50`; `roles.ts:13` |
| S | `secretario` | Secretario(a) / Director(a) | `01_schema.sql:50`; `roles.ts:11` |
| E | `enlace` | Enlace operativo | `01_schema.sql:50`; `roles.ts:12` |

- **No hay más roles de usuario**: la columna `profiles.rol` solo admite esos cinco (`01_schema.sql:50`) y la función de
  cuentas usa la misma lista (`supabase/functions/gestion-cuentas/index.ts:22`). El rol `ce_app` del script 37 **no es
  un rol de usuario**: es la conexión técnica del futuro backend, que no puede nada por sí misma y actúa siempre como el
  usuario de la petición (`supabase/37_rol_aplicacion.sql:4-8`).
- **Código de verificación (dos pasos):** sin el código en la sesión, la base no le reconoce el rol al Super
  administrador nunca, y al Alcalde y a Control Interno si ya lo activaron (`supabase/27_admin_exige_codigo.sql:28-42`).
  Una sesión sin rol no puede nada (`36:4-25`).
- «Su dependencia» = la dependencia asignada a la cuenta (`public.current_dep()`, `01_schema.sql:81`).
- La pantalla **solo decide qué se muestra**; la seguridad real la da la base (`roles.ts:2-3`, `menu.ts:2-3`).

---

## 3. Matriz rol × módulo × acción (lo que la BASE permite hoy)

Convenciones: **Sí** = puede. **No** = la base lo niega. **Propia** = solo en su dependencia. **Resp.** = el Super
administrador lo puede como respaldo (decisión H3-A de Erika). Entre corchetes, la fuente de la base; si la pantalla
difiere, se marca con **⚠** y se explica en §4.3.

### 3.1 Requerimientos de los entes de control

| Acción | A | L | C | S | E | Fuente (base) |
|---|---|---|---|---|---|---|
| Ver requerimientos | Sí (todos) | Sí (todos) | Sí (todos) | Propia | Propia | `01_schema.sql:354-357` |
| Registrar un requerimiento nuevo | Sí | No | No | **No** | Propia | `01_schema.sql:358-361`; pantalla igual `frontend/src/features/requerimientos/comun.tsx:81` |
| Corregir datos de un requerimiento | Sí | No | No | No | No | `01_schema.sql:362-363` |
| Cerrar con la respuesta ORFEO y el PDF | Sí (cualquier dependencia) | No | No | Propia | Propia | `supabase/39_alinear_permisos_planes.sql:190-205`; pantalla `comun.tsx:82` |
| Cerrar o crear «ya cerrado» por escritura directa | No (nadie) | No | No | No | No | `39:503-527` |
| Escalar una alerta | Sí | Sí | Sí | **No** | Sí ⚠ | `supabase/19_planes_calificacion_cgsc.sql:106-113`; pantalla `comun.tsx:83` |
| Borrar un requerimiento | No (nadie) | No | No | No | No | no hay política de borrado (`01_schema.sql:353`) |
| Subir soportes (PDF) | Sí | No | No | Sí | Sí | `01_schema.sql:395-396` |
| Ver alertas registradas | Sí | Sí | Sí | No | No | `01_schema.sql:366-367` |
| Cargar el Excel de control (histórico) | Sí | No | No | No | No | `supabase/16_carga_excel.sql:49-51` |

### 3.2 Histórico, cumplimiento, cruces y tableros

| Acción | A | L | C | S | E | Fuente |
|---|---|---|---|---|---|---|
| Ver el histórico de radicados | Sí | Sí | Sí | Propia | Propia | `supabase/03_historico.sql:44-48` |
| Sembrar requerimientos desde el histórico | Sí | No | No | No | No | `supabase/12_operativo_desde_historico.sql:36`; versión vigente `supabase/22_fecha_colombia.sql:130` |
| Cumplimiento por secretaría, Centro de mando, Reportes | Sí | Sí | Sí | No (no está en su menú) | No | `frontend/src/dominio/menu.ts:24`, `:30`, `:66`, `:69` (la base deja leer a cada uno lo suyo) |
| Clasificar cruces y temas | Sí | Sí | Sí | No (solo ver) | No (solo ver) | `supabase/08_cruces_temas.sql:58-61`; pantalla `frontend/src/dominio/cruces.ts:319` |

### 3.3 Directorio, entes, dependencias y notificaciones

| Acción | A | L | C | S | E | Fuente |
|---|---|---|---|---|---|---|
| Ver entes de control y dependencias | Sí | Sí | Sí | Sí | Sí | `01_schema.sql:340`, `:343` |
| Crear o editar entes y dependencias | Sí | No | No | No | No | `01_schema.sql:341-345`; pantalla `frontend/src/dominio/catalogos.ts:49` |
| Ver el directorio del gabinete | Sí | Sí | Sí | Propia | Propia | `supabase/04_directorio_notificaciones.sql:36-38` |
| Crear o editar el directorio | Sí | Sí | **No** | No | No | `04:39-40`; pantalla `frontend/src/dominio/directorio.ts:239-241` |
| Registrar una notificación (WhatsApp) | Sí | Sí | Sí | No | No | `04:46`; la bitácora no se edita ni se borra (`04:42`) |

### 3.4 Planes de mejoramiento

Secretario y enlace tienen en Planes exactamente los mismos permisos (todas las reglas dicen `('secretario','enlace')`,
por ejemplo `40:123`, `40:157`, `40:339`); por eso van juntos como **D** (dependencia).

| # | Acción | A | L | C | D | Fuente (base) |
|---|---|---|---|---|---|---|
| P1 | Ver planes, hallazgos, acciones y avances | Sí | Sí | Sí | Lo de su dependencia | `supabase/28_planes_quien_hace_que.sql:196-200`, `:218-222`; `supabase/13_planes_mejoramiento.sql:208-211`, `:218-221` |
| P2 | Cargar el informe de la Contraloría (importar) | Sí | No | Sí | Sí (entra «en formulación», solo sus acciones, número de informe obligatorio) | `39:281-312`, `:325`, `:342-344` |
| P3 | Importar un plan **ya suscrito** con avances validados («Importar Excel») | Sí | No | Sí | No | `39:325`, `:359-365` (excepción aprobada por Erika) |
| P4 | Crear un plan o un hallazgo a mano | Sí | No | Sí | No | `39:105-111`; el plan nace en formulación (`40:397-400`); el hallazgo nace en borrador y con la causa vacía (`40:119-127`) |
| P5 | Asignar o trasladar el hallazgo a otra dependencia | Sí | No | Sí | No | `pm_hall_upd` `28:230-234` con la guarda `40:149-171` (A y C pueden cambiar `dependencia_id`); traslados `supabase/18_planes_pdf_y_traslados.sql:35-37` |
| P6 | Escribir el **análisis de causa** | **No** | No | **No** | Propia, en borrador o devuelto | `40:149-156` (A), `40:165-170` (C), `40:157-160` (D) |
| P7 | Crear, cambiar o borrar **acciones** (columnas de formulación) | **No** | No | **No** | Propia, en borrador o devuelto | `40:192-210` (A), `40:215-229` (C), `28:244-262` y `39:96-100` (D) |
| P8 | Enviar la formulación a Control Interno | Sí ⚠ | No | No | Propia | `supabase/36_rol_nulo_niega.sql:113-118`; pantalla `frontend/src/dominio/formulacion.ts:93-97` |
| P9 | **Validar o devolver** la formulación | Resp. (no lo que él envió) | No | Sí (no lo que él envió) | No | `40:259-272` |
| P10 | Observación de Control Interno en una acción / marcarla atendida | Sí | No | Sí | No | `40:201-203` (A), `40:221-229` (C), `40:236-240` (D no) |
| P11 | **Suscribir** el plan (pasarlo a «en ejecución») | Sí | No | **Sí** ⚠ | No | `39:107-109`; guarda `28:81-82` (D no cambia el estado); requisito de todo validado `40:404-422` |
| P12 | Anotar la fecha de cargue en el SIA Contralorías | Sí | No | Sí | Propia (hallazgos validados) | `28:329-337` |
| P13 | **Reportar un avance** (con PDF o radicado ORFEO) | **No** | No | **No** | Propia; plan suscrito y hallazgo validado | `40:339-367` |
| P14 | **Validar o devolver un avance** | Resp. (no lo que él reportó) | No | Sí (no lo que él reportó) | No | `40:291-300` |
| P15 | Calificación de seguimiento (cumplimiento / efectividad) | Sí | No | Sí | No | `40:201-203`, `40:221-229`, `40:236-240`; Res. 24.043 solo 0 o 2 (`supabase/20_norma_cgsc_y_memoria.sql:58-73`) |
| P16 | Verificación del DACI de metas cumplidas | Sí | No | Sí | No | `supabase/31_seguimiento_daci_metas.sql:8-9`; `40:224-226`, `40:241-244` |
| P17 | Registrar la evaluación de la Contraloría (hallazgo y puntaje del plan) | Sí | No | Sí | No | `40:161-164`; `28:84-87` |
| P18 | Registrar la solicitud de una prórroga | Sí | No | Sí | No | `20:106-108` |
| P19 | Registrar la decisión de la Contraloría sobre la prórroga | Sí | No | Sí | No | `39:457-481` (corrige el error que le impedía a C registrar una prórroga concedida) |
| P20 | Informes semestrales de avance (registro) | Sí | No | Sí | No | `20:243-245` |
| P21 | Documentos del plan (subir) | Sí | No | Sí | Sí (solo los suyos) | `20:196-197`; `supabase/29_planes_importa_dependencia.sql:119-133` |
| P22 | Borrar documentos definitivamente (desde la papelera) | Sí | No | No | No | `20:204-205` |
| P23 | Borrar un hallazgo completo | Sí | No | Sí | No | `39:112-113` (no si tiene avances: `13:153-155`) |
| P24 | Eliminar un plan | Sí | No | Sí | No | `19:154-164`; `28:214-215` (no si tiene avances reportados por dependencias) |
| P25 | Papelera: ver y restaurar | Sí | No | Sí | No | `20:317`, `20:341-343` |
| P26 | **Cerrar el plan** (estado «cerrado») | Sí | No | Sí | No | `39:107-109`; **sin requisito** (la guarda de `40:404` solo mira la entrada a «en ejecución») |
| P27 | Ver avisos diarios enviados | Sí | No | Sí | No | `supabase/24_avisos_planes.sql:36-37` (producción no tiene esta tabla, CLAUDE.md) |

### 3.5 Seguridad, cuentas y sistema

| Acción | A | L | C | S | E | Fuente |
|---|---|---|---|---|---|---|
| Ver la auditoría (bitácora encadenada) | Sí | Sí | Sí | No | No | `01_schema.sql:368-372` (nadie la edita ni borra) |
| Ver actividad (ingresos e informes de todos) | Sí | Sí | Sí | Solo los suyos | Solo los suyos | `supabase/05_actividad_informes.sql:28-31` |
| Ver todas las cuentas | Sí | Sí | Sí | Solo la suya | Solo la suya | `05:35-36` |
| Crear, invitar, cambiar rol o desactivar cuentas | Sí | No | No | No | No | `01_schema.sql:350-351`; `supabase/functions/gestion-cuentas/index.ts:58-59` |
| Ver el historial de cuentas | Sí | Sí | Sí | No | No | `supabase/10_cuentas.sql:16-17` |
| Configuración | Sí | No | No | No | No | `01_schema.sql:339`; menú `menu.ts:80` |
| Copias de seguridad (ver y lanzar a mano) | Sí | No | No | No | No | `supabase/17_respaldos_y_monitoreo.sql:22-23`; `supabase/functions/respaldo/index.ts:73-79` |
| Eventos del sistema (monitoreo) | Sí | No | No | No | No | `17:40-44` |
| Plantillas de respuesta (subir / usar) | Subir y usar | Usar | Usar | Usar | Usar | `supabase/30_proyectar_respuesta.sql:25-36` |

---

## 4. Contraste con la norma, acción por acción

Clasificación: **Coincide** · **No coincide** (la norma dice otra cosa) · **Decisión interna** (la norma no lo regula;
lo decide la Alcaldía) · **Por verificar** (falta leer la norma oficial). Las fuentes están numeradas en §8.

### 4.1 Lo que dicen las normas consultadas (citas cortas y textuales)

| Norma | Qué dice (cita textual) | Fuente |
|---|---|---|
| Ley 87 de 1993, art. 9 | La oficina de control interno está «encargado de medir y evaluar la eficiencia, eficacia y economía de los demás controles» | [F1] |
| Ley 87 de 1993, art. 12, lit. k | «Verificar que se implanten las medidas respectivas recomendadas» | [F1] |
| Ley 87 de 1993, art. 12, parágrafo | «En ningún caso, podrá el asesor, coordinador, auditor interno o quien haga sus veces, participar en los procedimientos administrativos de la entidad a través de autorizaciones o refrendaciones.» | [F1] |
| Decreto 1083 de 2015, art. 2.2.21.5.3 (modificado por el art. 17 del Decreto 648 de 2017) | Cinco roles de la oficina de control interno: «liderazgo estratégico», «enfoque hacia la prevención», «evaluación de la gestión del riesgo», «evaluación y seguimiento» y «relación con entes externos de control» | [F2] |
| Decreto 1083 de 2015, art. 2.2.21.4.9, lit. i (adicionado por el art. 16 del Decreto 648 de 2017) | Informe «De seguimiento al plan de mejoramiento, de las contralorías» | [F2] |
| Decreto 1499 de 2017, art. 2.2.22.3.2 y 2.2.23.1 | MIPG es «un marco de referencia para dirigir, planear, ejecutar, hacer seguimiento, evaluar y controlar la gestión»; el control interno «se implementa a través del Modelo Estándar de Control Interno (MECI)» | [F3] |
| CGR, Circular 15 de 2020, num. 1 a 3 | «Es del resorte del sujeto de control definir los mecanismos y estrategias tendientes a subsanar las observaciones»; Control Interno verifica las acciones cumplidas («Estas acciones deben estar evidenciadas») e informa a la CGR; «corresponde a la CGR evaluar en cualquier tiempo» | [F4] |
| CGR, Res. REG-ORG-0073 del 29-ene-2026, art. 65 | «Son responsables de suscribir el plan de mejoramiento los jefes de entidades del orden nacional», los representantes legales de los sujetos vigilados y los gobernadores y **alcaldes distritales** y municipales cuya entidad fue objeto de vigilancia fiscal (el resto, resumen de la herramienta de lectura) | [F5] |
| REG-ORG-0073, art. 71 y su parágrafo | Reporta los avances «el representante legal de la entidad que ha suscrito el Plan de Mejoramiento»; «Las Oficinas de Control Interno o quienes hagan sus veces…» deben hacer seguimiento a los planes suscritos, a sus avances y a los registros soporte | [F5] |
| REG-ORG-0073, art. 75 | La CGR «emitirá un concepto o calificación sobre la efectividad del Plan de Mejoramiento» | [F5] |
| REG-ORG-0073, art. 76 | Prórrogas (para el plan ante la CGR) por fuerza mayor o caso fortuito, las resuelve el contralor delegado (resumen de la herramienta de lectura; texto exacto por verificar) | [F5] |
| REG-ORG-0073, art. 79 | «subroga la Resolución Reglamentaria Orgánica número 0066 de 2024» (resumen de la herramienta; vigente desde su publicación en el Diario Oficial 53.383 del 30-ene-2026) | [F5] |
| Función Pública, Concepto 391261 de 2025 | La asesoría de Control Interno en planes de mejoramiento no puede «adquieran equivalencia con una refrendación o aprobación»; Control Interno no responde de fondo los requerimientos ni elabora el análisis de causa | [F6] (leído el 5-dic-2026 por el informe previo `CONTROL_INTERNO_QUE_HACE.md:28-31`, `:361-366`; **no se volvió a abrir hoy**) |
| Función Pública, Concepto 394071 de 2024 | La entidad puede designar un responsable distinto a Control Interno para recibir y distribuir los requerimientos; Control Interno acompaña | [F7] (mismo caso que F6) |
| Ley 1581 de 2012, art. 4 lit. g y art. 17 lit. d | Principio de seguridad: «se deberá manejar con las medidas técnicas, humanas y administrativas que sean necesarias para otorgar seguridad a los registros»; el responsable debe «Conservar la información bajo las condiciones de seguridad necesarias para impedir su adulteración, pérdida…» | [F8] |
| Contraloría General de Santiago de Cali, Res. 1000.30.00.24.043 del 17-jun-2024 | Existe y rige para 2026 (publicación de la Alcaldía [F9]). **Su texto oficial no se pudo leer**: lo que el repositorio resume de ella (`docs/PLANES_DE_MEJORAMIENTO.md:110-126`: calificación 0 o 2, prórrogas art. 15 y 16, informes semestrales art. 11) queda **por verificar** | [F9]; resumen interno, no fuente oficial |

### 4.2 Acción por acción

| Acción (§3) | Quién la hace en la app | Qué dice la norma | Resultado |
|---|---|---|---|
| Recibir, registrar y repartir requerimientos (3.1) | A y enlace; C no | La entidad puede designar un responsable distinto a C; C acompaña [F7] | **Coincide** |
| Responder de fondo y cerrar con ORFEO (3.1) | D (propia) y A (cualquiera) | La respuesta de fondo es de la dependencia dueña de la información; C no responde [F6] | **Coincide** para C y D. Para A: **decisión interna** (es un registro; ver B6) |
| Seguimiento y alertas (escalar) (3.1) | A, L, C y enlace | Rol «relación con entes externos de control» y «enfoque hacia la prevención» [F2] | **Coincide** para C. Que el secretario no pueda escalar y el enlace sí: **decisión interna** (paridad con la 2.x, `src/js/03-estado-y-permisos.js:147`) |
| Verificar la calidad de las respuestas por muestreo | No existe en la app | Lo hace el DACI cada mes (publicación de la Alcaldía [F9]); criterios de oportunidad, integridad y pertinencia [F6] | **Falta** (opcional, B8) |
| Cargar el informe (P2, P3) | A, C y D | Tarea de registro; ninguna norma consultada la asigna | **Decisión interna** |
| Formular causa y acciones (P6, P7) | Solo D | «Es del resorte del sujeto de control» [F4]; primera línea (Manual Operativo MIPG, según [F6]) | **Coincide** (desde el script 40) |
| Enviar la formulación (P8) | D y **A** | Es parte de formular (primera línea) [F4] | **No coincide del todo** para A (B3) |
| Validar o devolver la formulación (P9) | C; A como respaldo | C revisa y asesora sin que eso sea aprobación ni refrendación [F1, F6]. Que C «verifique que las acciones eliminen las causas» lo dice la Alcaldía sobre la Res. 24.043 [F9]: texto oficial **por verificar** | **Coincide** en quién, con la nota D2 pendiente (B2). A como respaldo: **decisión interna** (H3-A) con riesgo normativo (B5) |
| **Suscribir el plan (P11)** | **C y A** | Suscribe el **alcalde** (art. 65 [F5]) o su delegado (decreto de delegación: **por verificar**). C no autoriza ni refrenda [F1] | **No coincide** (B1) |
| Anotar la fecha del SIA (P12) | A, C y D | Registro; ninguna norma consultada lo asigna | **Decisión interna** |
| Reportar avances (P13) | Solo D | Ante la CGR reporta «el representante legal» (art. 71 [F5]); internamente lo produce la dependencia responsable (primera línea) | **Coincide** (ver B4 sobre quién firma el reporte externo) |
| Validar avances, observar, calificar, verificar metas (P10, P14 a P16) | C; A como respaldo | C hace seguimiento a avances y soportes (art. 71 par. [F5]); verifica acciones con evidencia [F4]; «verificar que se implanten las medidas» [F1] | **Coincide** para C. A: **decisión interna** (B5) |
| Registrar la evaluación de la Contraloría (P17) | C y A | La califica la Contraloría (art. 75 [F5]); registrarla es un acto de enlace | **Coincide** |
| Prórrogas (P18, P19) | C y A registran | Las concede la Contraloría; la entidad las solicita (art. 76 [F5] para la CGR; art. 15 y 16 de la 24.043 según el repositorio: **por verificar**). Quién firma la solicitud: **por verificar** | **Coincide** como registro (decisión D3 de Erika). La dependencia no puede proponerla en la app (B9) |
| Informe semestral / informe de seguimiento (P20) | C y A registran | Informe de seguimiento al plan de mejoramiento de las contralorías: Control Interno (2.2.21.4.9 lit. i [F2]) | **Coincide** |
| Borrar hallazgos (P23) | C y A | Ninguna norma consultada lo regula; el hallazgo es de la Contraloría | **Decisión interna** con riesgo (B7) |
| Cerrar el plan (P26) | C y A, sin requisito | La efectividad la califica la Contraloría (art. 75 [F5]; num. 3 [F4]) | **No coincide del todo** (B7) |
| Cuentas, configuración, copias (3.5) | Solo A | Decisión interna; seguridad de los datos personales (Ley 1581 [F8]) | **Coincide** |
| Ver la auditoría y la actividad (3.5) | A, L y C | C evalúa la gestión del riesgo y hace seguimiento [F2]; la auditoría no se edita (`01_schema.sql:371-372`) | **Coincide** |
| Ver todas las cuentas (3.5) | A, L y C | Principio de seguridad y acceso restringido de datos personales [F8] | **Por revisar** con DATIC si L y C necesitan ver todas las cuentas (B10) |
