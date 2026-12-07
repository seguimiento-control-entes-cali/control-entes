# Qué hace y qué no hace Control Interno · y cómo lo refleja la aplicación

- Pedido: entender con precisión el papel legal de la Oficina de Control Interno (en la Alcaldía, el Departamento
  Administrativo de Control Interno, DACI) frente a los requerimientos de los entes de control y a los planes de
  mejoramiento, y comprobar si «Control de Entes» le asigna a cada rol lo que le corresponde.
- Autor: agente de análisis (Claude), 5-dic-2026. Validado por otro agente el mismo día (APROBADO CON OBSERVACIONES):
  ver la sección 5, que además recoge las decisiones de Erika del 5-dic-2026 y lo que cambia en los hallazgos.
- Código leído en `origin/main` `efb3374` y, para lo que está en ajuste, en la rama `feat/permisos-planes-39-40`
  `9a25655` (scripts 39 y 40, sin ejecutar en Supabase). Cada cita es `archivo:línea` de esos commits.
- Solo lectura: no se cambió código, base de datos ni Supabase; no se ejecutó la aplicación. Lo que se dedujo leyendo
  el código y no se comprobó ejecutándolo dice «por verificar».
- Las normas se leyeron en las páginas citadas en la sección 4 (consultadas el 5-dic-2026). Lo que no se pudo leer en
  una fuente oficial dice «por verificar». **Este documento no es un concepto jurídico**: ordena lo que dicen las
  normas para que la responsable decida, y lo que tenga efecto legal se confirma con la Oficina Jurídica y con el DACI.

---

> **Actualización normativa (7-dic-2026, validada por otro agente en la fuente oficial):** la Resolución Reglamentaria
> Orgánica **REG-ORG-0066 de 2024** de la CGR fue **subrogada** por la **REG-ORG-0073 del 29 de enero de 2026** (art. 79;
> Diario Oficial 53.383 del 30-ene-2026;
> https://www.cancilleria.gov.co/sites/default/files/Normograma/docs/resolucion_contraloria_reg0073_2026.htm). Los
> artículos cambiaron de número: suscripción y responsables, art. 39 → **art. 65** (incluye a los alcaldes distritales);
> revisión del plan y del avance / concepto de efectividad, art. 43 → **art. 75**; reporte del avance, **art. 71**;
> prórrogas por fuerza mayor o caso fortuito ante el contralor delegado, **art. 76**. El texto completo de esos artículos
> sigue **por verificar** (la herramienta de lectura solo entregó fragmentos). Las citas de abajo se actualizaron y
> conservan entre paréntesis la anterior. Detalle: `docs/datic/MATRIZ_PERMISOS_ROLES.md`.

## 1. Resumen en una página

**La idea central.** Control Interno es la «tercera línea»: **evalúa** de forma independiente lo que hacen los demás.
Por eso no puede hacer lo que después tiene que evaluar. La ley lo dice así: el jefe de control interno «en ningún caso»
puede «participar en los procedimientos administrativos de la entidad a través de autorizaciones o refrendaciones»
(Ley 87 de 1993, art. 12, parágrafo). Y la Función Pública aclara que su asesoría en planes de mejoramiento no puede
que las acciones de asesoría y acompañamiento «adquieran equivalencia con una refrendación o aprobación» de las
actividades propuestas en un plan de mejoramiento (Concepto 391261 de 2025, numeral 2 de la respuesta).

**Qué SÍ hace Control Interno**

1. Evalúa y verifica el sistema de control interno y que se cumplan las medidas recomendadas (Ley 87, art. 9 y art. 12,
   literales a, c, j y k).
2. Trabaja con cinco roles: liderazgo estratégico, enfoque hacia la prevención, evaluación de la gestión del riesgo,
   evaluación y seguimiento, y **relación con entes externos de control** (Decreto 1083 de 2015, art. 2.2.21.5.3,
   modificado por el Decreto 648 de 2017, art. 17).
3. Con los entes de control es **puente**: facilita el flujo de información, asesora y acompaña a las dependencias,
   **hace seguimiento** a que respondan a tiempo y bien (oportunidad, integridad, pertinencia) y **alerta** (Concepto
   391261 de 2025 de la Función Pública).
4. En planes de mejoramiento: **asesora y acompaña** el análisis de causa, **revisa** que las acciones ataquen las
   causas, **hace seguimiento**, emite alertas e informes, **verifica las acciones cumplidas** con evidencia e informa su
   cumplimiento a la Contraloría (Decreto 1083, art. 2.2.21.4.9, literal i; Circular 15 de 2020 de la CGR; Concepto
   391261 de 2025). Para la Contraloría de Cali, el DACI explicó en 2026 que a las oficinas de control interno les toca
   «verificar que las acciones propuestas eliminen las causas que originaron los hallazgos» (fuente: publicación de la
   Alcaldía; texto oficial de la Resolución 1000.30.00.24.043 de 2024: **por verificar**).
5. Presenta el informe de seguimiento al plan de mejoramiento de las contralorías (Decreto 1083, art. 2.2.21.4.9,
   literal i).

**Qué NO hace Control Interno**

1. **No formula** el análisis de causa ni las acciones: eso es de la dependencia (primera línea). El Manual Operativo
   de MIPG pone en la primera línea «la formulación de planes de mejoramiento, su aplicación y seguimiento»; la CGR dice
   que definir cómo subsanar los hallazgos «es del resorte del sujeto de control» (Circular 15 de 2020, numeral 1).
2. **No responde de fondo** los requerimientos de los entes de control: responden las dependencias, que son las
   dueñas de la información (Conceptos 391261 de 2025 y 394071 de 2024).
3. **No ejecuta** las acciones ni **reporta** los avances como si fuera la dependencia.
4. **No suscribe** el plan: lo suscribe el **representante legal** (CGR, Resolución REG-ORG-0073 de 2026, art. 65; antes REG-ORG-0066 de 2024, art. 39).
5. **No aprueba ni refrenda**: revisa, observa, devuelve, verifica y alerta, pero su revisión no reemplaza la
   responsabilidad de la dependencia ni del representante legal (Ley 87, art. 12, parágrafo; Concepto 391261 de 2025).
6. **No concede prórrogas**: las concede la Contraloría; la entidad las solicita (en la app la prórroga se registra con
   la decisión de la Contraloría, `frontend/src/datos/contratos/index.ts:344`).
7. **No «cierra» hallazgos por su cuenta**: verifica e informa que una acción se cumplió; la Contraloría evalúa y
   califica (Res. REG-ORG-0073 de 2026, art. 75; antes REG-ORG-0066 de 2024, art. 43; Circular 15 de 2020).

**Cómo está la app (resumen; detalle en las secciones 2 y 3)**

- **Bien:** Control Interno no escribe el análisis de causa ni crea o reescribe acciones (la base lo rechaza:
  `supabase/28_planes_quien_hace_que.sql:142-146`, `supabase/31_seguimiento_daci_metas.sql:34-45`); no registra ni
  cierra requerimientos (`frontend/src/features/requerimientos/comun.tsx:81-82`, `supabase/36_rol_nulo_niega.sql:77-79`);
  revisa, devuelve con observación, valida avances, verifica metas y registra la evaluación de la Contraloría.
- **A corregir o decidir:**
  1. El botón «**Aprobar y suscribir**» lo tienen Control Interno y el Super administrador
     (`frontend/src/features/planes/PantallaPlanes.tsx:97`, `:1548-1551`) y no guarda **quién firmó** el plan
     (`frontend/src/features/planes/Oficio.tsx:136-140`). Por norma suscribe el representante legal.
  2. El Super administrador **puede escribir el análisis de causa y las acciones** (`frontend/src/dominio/formulacion.ts:45`;
     base `28:123` y `31:28-30`), también en la rama de los scripts 39 y 40 (salvo con el hallazgo «enviado»). Eso
     contradice la decisión del 5-dic-2026 de que el Super administrador nunca cambia causa ni acciones.
  3. **Prórrogas**: Control Interno tiene el botón, pero al registrar una prórroga **concedida** de una acción la base lo
     rechazaría (deducido del código, por verificar con una prueba: sección 3, hallazgo 5). Sigue igual en la rama 40.
  4. La base hoy deja a Control Interno reportar avances; el script 39 lo corrige (en ajuste, sin ejecutar).

---

## 2. Tabla por actividad: quién la hace según la norma y quién en la app

Siglas de la app: **A** = Super administrador (`admin`, Secretaría Privada), **C** = Control Interno
(`control_interno`), **D** = dependencia (`secretario` y `enlace`; en Planes tienen los mismos permisos,
`docs/datic/demo/MATRIZ_PERMISOS_PLANES.md:32-36`), **L** = Alcalde / Despacho (`alcalde`, solo consulta).
«Coincide» se refiere a la norma o, si la norma no dice nada, a la buena práctica.

### 2.1 Requerimientos de los entes de control

| # | Actividad | Según la norma (fuente) | En la app (origen: `origin/main`) | ¿Coincide? |
|---|---|---|---|---|
| R1 | Recibir el requerimiento y repartirlo a la dependencia | La entidad; puede designar un responsable **distinto** a Control Interno para recibir y distribuir, y Control Interno acompaña (Concepto 394071 de 2024). En la Alcaldía, la Secretaría Privada lo recibe en ORFEO (proceso descrito por la responsable) | Registran A y el enlace de su dependencia (`supabase/01_schema.sql:358-361`; `frontend/src/features/requerimientos/comun.tsx:81`). C no registra | Sí |
| R2 | Responder de fondo y cerrar con el radicado ORFEO de salida | La dependencia dueña de la información; Control Interno **no** responde de fondo (Concepto 391261 de 2025) | Cierran A, secretario y enlace por `cerrar_requerimiento` (`supabase/36_rol_nulo_niega.sql:77-85`; `comun.tsx:82`). C no puede (`36:77-79`). A puede cerrar el de **cualquier** dependencia (`36:83`) | Sí para C. Para A ver hallazgo 7 |
| R3 | Seguimiento a que se responda a tiempo; alertas | Control Interno, en los roles de relación con entes externos y de enfoque hacia la prevención (Concepto 391261 de 2025) | C ve todos los requerimientos (`01_schema.sql:354-357`) y puede escalar (`comun.tsx:83`) | Sí |
| R4 | Verificar la calidad de las respuestas (oportunidad, integridad, pertinencia) | Control Interno (Concepto 391261 de 2025; el DACI hace una verificación mensual por muestreo, según publicación de la Alcaldía de 18-feb-2026) | No encontré una función específica para registrar ese muestreo (búsqueda no exhaustiva: **por verificar**) | Falta (opcional) |

### 2.2 Planes de mejoramiento

| # | Actividad | Según la norma (fuente) | En la app hoy (`origin/main`) | Rama 39-40 (en ajuste) | ¿Coincide? |
|---|---|---|---|---|---|
| P1 | Cargar el informe de la Contraloría (hallazgos) | Tarea de registro; ninguna norma la asigna a un rol interno | A, C y D (D con número de informe) (`supabase/29_planes_importa_dependencia.sql:27-28`) | Sin cambio de fondo | Sí |
| P2 | Asignar o trasladar un hallazgo a la dependencia responsable | La entidad; Control Interno puede servir de enlace (Concepto 394071 de 2024) | A y C (`supabase/18_planes_pdf_y_traslados.sql:35-37`) | Sin cambio | Sí |
| P3 | **Análisis de causa** (5 porqués, espina de pescado, árbol) | **Dependencia** (primera línea: Manual Operativo MIPG v4, p. 115; «del resorte del sujeto de control», Circular CGR 15 de 2020, num. 1). Control Interno **no** elabora (Concepto 391261 de 2025) | D (borrador o devuelto) y **A** (`formulacion.ts:45`; base `28:123`). C **no** (`28:142-146`) | A sigue pudiendo, salvo con el hallazgo «enviado»; si lo cambia ya validado, vuelve a revisión (rama: `frontend/src/dominio/formulacion.ts:49`; `supabase/40_suscribir_y_autovalidacion.sql:14-17`) | C: sí. A: **no** coincide con la decisión del 5-dic (hallazgo 3) |
| P4 | **Formular las acciones** | Igual que P3 | D y **A** (`31:28-30`; botón «+ Acción» solo para A, matriz fila 7). C **no** crea ni reescribe (`31:34-45`) | Igual que P3 (`40:191-221`) | Igual que P3 |
| P5 | Asesorar y acompañar la formulación | Control Interno (rol de enfoque hacia la prevención; Concepto 391261 de 2025; jornadas del DACI en la Alcaldía) | C deja observaciones en la acción (`31:40-42`) y devuelve con observación (`28:311-313`) | Sin cambio | Sí |
| P6 | **Revisar** la formulación: validar o devolver | Control Interno revisa que las acciones ataquen las causas (publicación de la Alcaldía sobre la Res. CGSC 24.043; texto oficial por verificar), **sin** que eso sea aprobación o refrendación (Ley 87, art. 12, par.; Concepto 391261 de 2025) | C y A (`28:302-304`) | Nadie valida lo que él mismo envió (`40:10-13`) | Sí en quién; ver hallazgo 2 sobre la palabra «validar» |
| P7 | **Suscribir** el plan | **Representante legal** (Res. CGR REG-ORG-0073 de 2026, art. 65; antes REG-ORG-0066 de 2024, art. 39; para la CGSC: por verificar en su resolución). Quién firma en la Alcaldía (Alcalde o un delegado): **por verificar** | «Aprobar y suscribir»: **C y A** (`PantallaPlanes.tsx:97`, `:1548-1551`; base `28:208-212`). Guarda fecha y radicado, **no** quién firmó (`Oficio.tsx:136-140`) | Solo se puede con todos los hallazgos validados (`40:5-9`); quién lo hace no cambia | **No** (hallazgo 1) |
| P8 | Presentar el plan y los avances en SIRECI (CGR) o SIA Contralorías (CGSC) | Responden por el contenido el representante legal y los líderes; Control Interno acompaña (Concepto 394071 de 2024) | La fecha del cargue en el SIA la anotan D (sus hallazgos validados), C y A (`28:329-337`) | Sin cambio | Sí (es un registro) |
| P9 | Ejecutar las acciones y **reportar avances** con soporte | Dependencia (primera línea, MIPG p. 115) | Pantalla: D y A (C no tiene el botón, `PantallaPlanes.tsx:225-229`). Base: también C (`supabase/22_fecha_colombia.sql:182-186`) | La base niega a C y exige plan suscrito, hallazgo validado y soporte (`supabase/39_alinear_permisos_planes.sql:114`, `:132`). A sigue pudiendo | C: corregido en 39. A: ver hallazgo 6 |
| P10 | **Validar o devolver un avance** | Control Interno (rol de evaluación y seguimiento, Decreto 1083, art. 2.2.21.5.3; el art. 2.2.21.4.9, lit. i, solo pide el informe de seguimiento) | C y A (`supabase/19_planes_calificacion_cgsc.sql:122-123`) | Nadie valida lo que él mismo reportó (`40:10-13`) | Sí |
| P11 | **Verificar las acciones cumplidas** (verificación del DACI) e informar a la Contraloría | Control Interno verifica con evidencia y señala el cumplimiento a la Contraloría (Circular CGR 15 de 2020, num. 2) | C y A registran «Verificada / No verificada» (`31:2-9`, `:40-42`; D no puede, `31:46-60`) | Sin cambio | Sí. La comunicación a la Contraloría no está en la app (por verificar si hace falta) |
| P12 | Calificación de seguimiento (cumplimiento y efectividad) | Control Interno, como seguimiento interno; la calificación oficial es de la Contraloría (`28:5-6`) | C y A (`31:40`; D no, `31:52-55`) | Sin cambio | Sí |
| P13 | Informe de seguimiento al plan | Control Interno (Decreto 1083, art. 2.2.21.4.9, lit. i) | Exportar el formato de la Contraloría a una fecha de corte (`docs/PLANES_DE_MEJORAMIENTO.md:71-72`) e informe de incumplimiento para A, L y C (`PantallaPlanes.tsx:96`) | Sin cambio | Sí (apoyo; el informe lo firma Control Interno fuera de la app) |
| P14 | **Solicitar** una prórroga | La entidad, ante la Contraloría (CGSC, art. 15 y 16 según `docs/PLANES_DE_MEJORAMIENTO.md:108-109`; quién firma la solicitud: por verificar) | La registran solo A y C (`supabase/20_norma_cgsc_y_memoria.sql:106-108`); D no puede | Sin cambio | Aceptable (registro); ver hallazgo 5 |
| P15 | **Conceder** la prórroga | **La Contraloría** | «Resolver» = registrar la decisión de la Contraloría (`contratos/index.ts:344`), A y C (`22:213-215`). Para una prórroga de **acción concedida**, la base rechazaría a C (`22:230-231` contra `31:37-45`) | Igual: la excepción nueva es solo para A (`40:191-205`); la parte de C no cambia (`40:225-239`) | **Error** (hallazgo 5) |
| P16 | Registrar la evaluación de la Contraloría (puntaje y efectividad) | Es la calificación de la Contraloría (Res. REG-ORG-0073 de 2026, art. 75; antes REG-ORG-0066, art. 43); registrarla es tarea de enlace | C y A (`28:138-141` impide a D) | Sin cambio | Sí |
| P17 | Cerrar el plan o dar por cerrado un hallazgo | La Contraloría evalúa si las acciones subsanaron las causas (Res. REG-ORG-0073 de 2026, art. 75; antes REG-ORG-0066, art. 43; Circular 15 de 2020, num. 3) | El plan pasa a «cerrado» con «Editar plan» (A y C); la base no exige nada para cerrarlo (estados en `supabase/13_planes_mejoramiento.sql:37`; búsqueda de reglas sobre `'cerrado'` en 13, 19, 20, 28 y 31 sin resultados). Los hallazgos no tienen estado «cerrado» | Sin cambio | Hallazgo 9 |
| P18 | Borrar un hallazgo | Un hallazgo de la Contraloría no lo retira la entidad (buena práctica; no encontré norma expresa) | A y C (`28:236-238`; D solo en borrador o devuelto) | D ya no (H5 del plan) | Hallazgo 8 |
| P19 | Administrar cuentas y configuración | Decisión interna (Secretaría Privada) | Solo A cambia perfiles (`01_schema.sql:350-351`) | Sin cambio | Sí |
| P20 | Consultar todo (Despacho del Alcalde) | Línea estratégica (Manual Operativo MIPG v4, p. 114-115) | L lee todo y no cambia nada en Planes (matriz, filas 1 y 25) | Sin cambio | Sí |

---

## 3. Hallazgos y recomendaciones (ordenados por importancia)

Clasificación: **De norma** = lo pide una norma leída en esta tarea (obligatorio). **Buena práctica** = mejora
recomendable que ninguna norma leída exige (opcional). La decisión es de la responsable; nada se cambió.

### Hallazgo 1 · «Aprobar y suscribir» lo hace Control Interno (De norma)

- **Qué pasa:** el botón «Aprobar y suscribir» aparece a quien «edita» planes, es decir A y C
  (`frontend/src/features/planes/PantallaPlanes.tsx:97`, `:1548-1551`); la ventana se llama «Aprobar y suscribir el
  plan», dice «Plan aprobado y suscrito» y guarda solo el estado, la fecha y el radicado (`Oficio.tsx:136-141`,
  `:159`). No queda **quién** suscribió.
- **Norma:** «Son responsables de suscribir el plan de mejoramiento el representante legal de la entidad» (CGR,
  Res. REG-ORG-0073 de 2026, art. 65; antes REG-ORG-0066 de 2024, art. 39). Control Interno no puede intervenir con «autorizaciones o refrendaciones» (Ley 87,
  art. 12, par.), y su acompañamiento no puede equivaler a «refrendación o aprobación» de las actividades del plan
  (Concepto 391261 de 2025).
- **Riesgo:** que la app (y la demostración para DATIC) muestre a Control Interno **aprobando y suscribiendo** un plan
  que después debe evaluar.
- **Recomendación:** que la acción se llame «**Registrar la suscripción**» (no «Aprobar»), que pida **nombre y cargo de
  quien firmó** (representante legal o su delegado) y que la puedan registrar Control Interno (como enlace con la
  Contraloría), el Super administrador o la dependencia, según decida la responsable. La regla H1 aprobada (no
  suscribir sin todos los hallazgos validados) **no cambia**. Por verificar: si la Contraloría de Cali tiene la misma
  regla que el art. 65 de la REG-ORG-0073 de 2026 de la CGR (antes art. 39 de la REG-ORG-0066) y si en la Alcaldía hay un decreto que delegue la firma en los secretarios.

### Hallazgo 2 · «Validar» la formulación no debe leerse como «aprobar» (De norma en el fondo; el texto es buena práctica)

- **Qué pasa:** el estado se llama «Validado por Control Interno» (`frontend/src/dominio/formulacion.ts:27-31`) y la
  función `pm_revisar_formulacion` lo pone en «validado» (`28:302-318`).
- **Norma:** Control Interno sí revisa que las acciones ataquen las causas (según la publicación de la Alcaldía sobre la
  Res. CGSC 24.043; texto oficial por verificar) y puede devolver; pero su revisión no es una aprobación (Ley 87,
  art. 12, par.; Concepto 391261 de 2025). La responsabilidad del contenido sigue siendo de la dependencia y del
  representante legal (Concepto 394071 de 2024).
- **Recomendación:** mantener el flujo (lo pidió Control Interno el 17-nov-2026, `28:2-14`), pero que el texto diga, por
  ejemplo, «Revisado por Control Interno · sin observaciones» y una nota fija: «La revisión de Control Interno no
  aprueba ni refrenda; la responsabilidad del análisis y las acciones es de la dependencia». Explicarlo así a DATIC.

### Hallazgo 3 · El Super administrador puede escribir causa y acciones (contradice la decisión del 5-dic-2026)

- **Qué pasa (main):** `puedeFormular` devuelve verdadero para `admin` siempre (`formulacion.ts:45`); la guarda del
  hallazgo deja pasar al admin (`28:123`) y la de la acción también (`31:28-30`). El encabezado del 28 dice
  «Super administrador: todo, para corregir» (`28:16`).
- **Qué pasa (rama 39-40):** sigue pudiendo, salvo con el hallazgo «enviado» (`formulacion.ts:49` de la rama); si lo
  cambia ya «validado», el hallazgo vuelve a revisión (`40:14-17`, `:191-221`). Es lo que se decidió en §2.3 del plan
  (`docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md:481-500`), pero **no** es «nunca cambia causa ni acciones».
- **Norma:** la formulación es de la primera línea (Manual Operativo MIPG v4, p. 115; Circular CGR 15 de 2020,
  num. 1). La Secretaría Privada no es la dependencia responsable del hallazgo.
- **Recomendación:** que la responsable confirme cuál de las dos reglas quiere: (a) «nunca», y entonces la base y la
  pantalla le niegan al Super administrador escribir `causa_*` y crear, cambiar o borrar acciones (las correcciones se
  hacen devolviendo a la dependencia); o (b) «solo para corregir, con revalidación», como está en la rama. Es de
  coherencia con su decisión; la norma apunta a (a).

### Hallazgo 4 · El Super administrador hace tareas de evaluación que son de Control Interno (De norma en el fondo; cómo se documenta es buena práctica)

- **Qué pasa:** A tiene las mismas acciones de evaluación que C: validar o devolver la formulación (`28:302`), validar
  avances (`19:122-123`), verificación del DACI y calificación (`31:28-30`: el admin pasa sin control), registrar la
  evaluación de la Contraloría y suscribir (`PantallaPlanes.tsx:97`).
- **Norma:** la evaluación independiente es de la Oficina de Control Interno (Ley 87, art. 9 y 12; tercera línea en el
  Manual Operativo MIPG v4, p. 116). Lo que haga la Secretaría Privada no es una evaluación de Control Interno.
- **Decisión vigente:** la responsable aprobó que el Super administrador conserve validar «como respaldo», sin validar
  lo que él mismo envió (H3-A, `CLAUDE.md`, «Decisiones de Erika sobre el plan de permisos de planes»).
- **Recomendación (buena práctica):** que cada validación o verificación hecha por el Super administrador quede marcada
  como «por el Super administrador (respaldo)» en pantalla y en informes, y que se use solo con instrucción escrita de
  Control Interno. Por verificar: si la bitácora ya permite distinguirlo (guarda el correo de quien revisa, `28:317`).

### Hallazgo 5 · Prórrogas: Control Interno no puede registrar una prórroga de acción concedida (error de funcionamiento)

- **Qué pasa (leído, no ejecutado):** `pm_resolver_prorroga` deja entrar a A y C (`supabase/22_fecha_colombia.sql:213-215`)
  y, si la prórroga de una acción se concede, cambia `fecha_fin` y `fecha_fin_original` de la acción
  (`22:230-231`) **sin** activar `pm.interno`. La guarda de la acción, con un usuario de Control Interno, solo deja
  cambiar observación, calificación, dependencia y verificación del DACI y lanza «Control Interno no modifica la
  acción…» para cualquier otra columna (`31:37-45`). El error deshace todo. El Super administrador sí puede (sale antes,
  `31:28-30`). La pantalla le muestra el botón a C (`frontend/src/dominio/planes-norma.ts:183-192`, exige `edita`).
  Ninguna prueba del repositorio lo ejerce (búsqueda de `pm_resolver_prorroga` en `tests/`: solo listas de huellas,
  `tests/fecha-colombia.test.cjs:34`, `:55`, y `tests/rol-nulo-niega.test.mjs:384`). **Por verificar con una prueba
  en PGlite** que de verdad falla.
- **En la rama 39-40:** el script 40 agregó la excepción de la prórroga solo para el Super administrador
  (`40:191-205`); la parte de Control Interno es la misma (`40:225-239`), así que el problema seguiría.
- **Norma y práctica:** la prórroga la **concede la Contraloría** (art. 16 de la Res. CGSC 24.043 según
  `docs/PLANES_DE_MEJORAMIENTO.md:109`; texto oficial por verificar). La entidad la solicita. Registrar en la app la
  decisión de la Contraloría es una tarea de enlace que encaja con Control Interno; no es «conceder».
- **Recomendación (corrección):** que `pm_resolver_prorroga` active `pm.interno` solo alrededor de su `update` de la
  acción (como hacen `pm_revisar_formulacion`, `28:314-319`, y `pm_marcar_sia`, `28:333-339`), con una prueba que falle
  sin la corrección. Como `pm_resolver_prorroga` está protegida por huellas (`tests/fecha-colombia.test.cjs:55`), va
  en un script nuevo numerado. **Opcional:** que la dependencia pueda **proponer** la prórroga en la app (hoy solo A y C
  escriben en `pm_prorrogas`, `20:106-108`).

### Hallazgo 6 · Reportar avances: Control Interno hoy puede en la base; el Super administrador también (De norma para C; buena práctica para A)

- Control Interno: la base hoy no se lo niega (`22:182-186`); la pantalla sí (`PantallaPlanes.tsx:225-229`). El
  script 39 lo corrige (`39:114`, `:132`) y además exige plan suscrito, hallazgo validado y soporte. Falta ejecutarlo
  (primero en `control-entes-prueba`).
- Super administrador: sigue pudiendo en la rama (`39:132`). Reportar avances es de la primera línea (MIPG v4, p. 115).
  Con la decisión de que el Super administrador no hace el trabajo de la dependencia, lo coherente sería quitárselo o
  dejarlo solo como corrección registrada (decisión de la responsable).

### Hallazgo 7 · El Super administrador cierra requerimientos de cualquier dependencia (Buena práctica)

- `cerrar_requerimiento` deja a A cerrar el requerimiento de cualquier dependencia (`36:77`, `:83`). La respuesta de
  fondo es de la dependencia (Concepto 391261 de 2025). Si la Secretaría Privada lo usa para registrar el radicado de
  salida en nombre de la dependencia, está bien como registro; conviene que quede en la bitácora «registrado por la
  Secretaría Privada» (por verificar qué guarda hoy). Control Interno no puede cerrar, como corresponde (`36:77-79`).

### Hallazgo 8 · Borrar hallazgos de la Contraloría (Buena práctica)

- A y C pueden borrar cualquier hallazgo (`28:236-238`; quedan en la papelera y se pueden restaurar). Un hallazgo del
  informe de la Contraloría no lo retira la entidad. Recomendación: pedir un motivo al borrar («error de carga» o
  «retirado por la Contraloría, oficio N.º…») y dejarlo en la bitácora.

### Hallazgo 9 · Cierre del plan sin regla (Buena práctica)

- El plan se puede pasar a «cerrado» con «Editar plan» (A y C) sin que la base exija nada (`13:37`; no hay reglas sobre
  `'cerrado'` en los scripts de planes 13, 19, 20, 28 y 31). Quien evalúa si las acciones subsanaron las causas es la
  Contraloría (Res. REG-ORG-0073 de 2026, art. 75; antes REG-ORG-0066, art. 43). Recomendación: cerrar solo con la evaluación de la Contraloría registrada
  (o con la verificación del DACI de todas las metas y la comunicación a la Contraloría), y pedir el soporte.

### Hallazgo 10 · Verificación de la calidad de las respuestas a requerimientos (Buena práctica, función nueva)

- El DACI verifica cada mes, por muestreo, la oportunidad, integridad y pertinencia de las respuestas (publicación de la
  Alcaldía de 18-feb-2026; criterios del Concepto 391261 de 2025). No encontré en la app un lugar para registrarlo (por
  verificar). Podría ser una pestaña de Control Interno en Requerimientos.

### Hallazgo 11 · Textos y documentos que dicen otra cosa (Buena práctica, sin riesgo)

- `docs/PLANES_DE_MEJORAMIENTO.md:63` («Formular o importar (Super administrador o Control Interno)») y `:80`
  («Formulan y editan: `admin` y `control_interno`») describen las reglas de antes del script 28; ya estaba reportado
  (`docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md:128-129`, `:1005`).
- `supabase/28_planes_quien_hace_que.sql:16` («Super administrador: todo, para corregir») y el comentario
  `frontend/src/dominio/formulacion.ts:3` («nadie se valida a sí mismo») no coinciden con la regla vigente ni con la
  decisión del 5-dic.
- El mensaje «Solo Control Interno valida o devuelve la formulación» (`28:303`) también deja al Super administrador
  (H7 del plan, en ajuste en el 39).

### Lo que está bien y conviene decir a DATIC

- La base de datos, no solo la pantalla, impide a Control Interno escribir el análisis de causa (`28:142-146`) y crear
  o reescribir acciones (`31:34-45`): la independencia está garantizada en la base.
- Control Interno no registra ni cierra requerimientos y sí hace seguimiento, escala y ve todo (`comun.tsx:81-83`,
  `01_schema.sql:354-357`, `36:77-79`).
- La dependencia no puede escribir la observación, la calificación ni la verificación del DACI (`31:46-60`) ni la
  evaluación de la Contraloría (`28:138-141`): lo que evalúa Control Interno no lo puede alterar el evaluado.

### Preguntas abiertas para la responsable y para el DACI

1. ¿Quién suscribe los planes de la Alcaldía ante la CGR y la Contraloría de Cali: el Alcalde o un secretario por
   delegación? (Decreto de delegación: por verificar.)
2. ¿Quién firma la solicitud de prórroga ante la Contraloría: la dependencia, el representante legal o el DACI?
3. ¿El DACI está de acuerdo con el nombre «Validado por Control Interno», o prefiere «Revisado sin observaciones»?
4. Texto oficial de la Resolución 1000.30.00.24.043 de 2024 de la Contraloría de Cali (artículos sobre suscripción,
   control interno y prórrogas): pedirlo al DACI o a la Contraloría; en esta tarea solo se leyó lo que publicó la
   Alcaldía.
5. ¿Sigue vigente la Res. REG-ORG-0066 de 2024 de la CGR? Una búsqueda mostró un proyecto de resolución de 2025 que la
   reemplazaría; si se adoptó: por verificar. **RESPONDIDA (7-dic-2026):** no; fue subrogada por la REG-ORG-0073 del
   29-ene-2026 (art. 79). Ver la nota de actualización al inicio y la fuente 9b.

---

## 4. Fuentes (consultadas el 5-dic-2026)

Normas y documentos oficiales:

1. Ley 87 de 1993, art. 1, 6, 9 y 12 (con su parágrafo). Normograma de la Cancillería:
   https://cancilleria.gov.co/sites/default/files/Normograma/docs/ley_0087_1993.htm
2. Decreto 648 de 2017 (modifica el Decreto 1083 de 2015): art. 2.2.21.1.5 y 2.2.21.1.6 (Comité Institucional de
   Coordinación de Control Interno), art. 2.2.21.4.8 (instrumentos: código de ética del auditor interno, carta de
   representación, estatuto de auditoría, plan anual; introducido por el art. 16), art. 2.2.21.4.9 (informes; literal i:
   seguimiento al plan de mejoramiento de las contralorías) y art. 2.2.21.5.3 (los cinco roles; modificado por el
   art. 17): https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_0648_2017.htm
3. Decreto 1499 de 2017 (MIPG): art. 2.2.22.3.2 (definición), 2.2.22.3.5 (Manual Operativo), 2.2.23.1 a 2.2.23.3
   (articulación con el control interno y MECI; medición):
   https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_1499_2017.htm
4. Manual Operativo del Modelo Integrado de Planeación y Gestión, versión 4, marzo de 2021, dimensión 7 (Control
   Interno), líneas de defensa, p. 114-116:
   https://www.funcionpublica.gov.co/documents/28587410/34112007/Manual+Operativo+MIPG.pdf/ce5461b4-97b7-be3b-b243-781bbd1575f3
5. Ley 1474 de 2011, art. 8 (designación del jefe de control interno en el orden territorial, período fijo de cuatro
   años) y art. 9 (reportes del responsable de control interno; el texto indica «ver modificaciones»: la periodicidad
   vigente del informe pormenorizado es **por verificar**):
   https://cancilleria.gov.co/sites/default/files/Normograma/docs/ley_1474_2011.htm
6. Función Pública, Concepto 391261 de 2025 (participación del jefe de control interno en respuestas a entes de control
   y en la identificación de causas de hallazgos): https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=265096
7. Función Pública, Concepto 394071 de 2024 (responsabilidad en la atención de requerimientos de la CGR; responsable
   distinto a Control Interno para recibir y distribuir): https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=242597
8. Contraloría General de la República, Circular 15 de 2020 (lineamientos sobre planes de mejoramiento y acciones
   cumplidas): https://cancilleria.gov.co/sites/default/files/Normograma/docs/circular_contraloria_0015_2020.htm
9. Contraloría General de la República, Resolución Reglamentaria Orgánica REG-ORG-0066 de 2024 (SIRECI; capítulo de
   planes de mejoramiento, art. 38 a 43; subroga la REG-ORG-0064 de 2023):
   https://cancilleria.gov.co/sites/default/files/Normograma/docs/resolucion_contraloria_reg0066_2024.htm
   (SUBROGADA por la 9b.)
9b. Contraloría General de la República, Resolución Reglamentaria Orgánica REG-ORG-0073 del 29 de enero de 2026 (Diario
   Oficial 53.383 del 30-ene-2026; art. 79 subroga la REG-ORG-0066 de 2024; planes de mejoramiento: art. 65 responsables,
   art. 71 reporte del avance, art. 75 concepto de efectividad, art. 76 prórrogas; texto completo por verificar):
   https://www.cancilleria.gov.co/sites/default/files/Normograma/docs/resolucion_contraloria_reg0073_2026.htm

Publicaciones de la Alcaldía de Santiago de Cali (no son la norma; sirven para saber cómo se aplica aquí):

10. «Distrito fortalece la rendición de cuentas y el seguimiento a planes de mejoramiento ante los entes de control»
    (18-feb-2026; Res. CGSC 1000.30.00.24.043 de 2024, verificación mensual por muestreo):
    https://www.cali.gov.co/boletines/publicaciones/191352/distrito-fortalece-la-rendicion-de-cuentas-y-el-seguimiento-a-planes-de-mejoramiento-ante-los-entes-de-control/
11. «Control Interno fortalece la formulación de planes de mejoramiento en la Alcaldía de Santiago de Cali» (rol de
    enfoque hacia la prevención; asesoría y acompañamiento en análisis de causa):
    https://www.cali.gov.co/cinterno/publicaciones/181202/control-interno-fortalece-la-formulacion-de-planes-de-mejoramiento-en-la-alcaldia-de-santiago-de-cali/
12. «Alcaldía de Cali articula acciones para fortalecer el control interno y la calidad de la gestión pública»
    (13-mar-2026; Control Interno como tercera línea, evaluación independiente):
    https://www.cali.gov.co/boletines/publicaciones/191729/alcaldia-de-cali-articula-acciones-para-fortalecer-el-control-interno-y-la-calidad-de-la-gestion-publica/

No se pudo leer en una fuente oficial (todo «por verificar»): el texto de la Resolución 1000.30.00.24.043 de 2024 de la
Contraloría General de Santiago de Cali (solo el resumen del repositorio, `docs/PLANES_DE_MEJORAMIENTO.md:95-119`, y
las publicaciones 10 y 12); el texto de la Guía rol de las unidades u oficinas de control interno, versión 3 de
septiembre de 2023 (se citó a través del Concepto 391261 de 2025); el decreto de delegación de firma en la Alcaldía; si
la Res. REG-ORG-0066 de 2024 fue reemplazada después (respondido el 7-dic-2026: sí, por la REG-ORG-0073; ver la nota inicial). Las páginas del Gestor Normativo de la Función Pública no
abrieron con la herramienta de lectura web (certificado), y se descargaron con `curl` para leerlas.

---

## 5. Decisiones de Erika (5-dic-2026) y validación

### 5.1 Decisiones de Erika del 5-dic-2026 sobre este análisis

| # | Decisión | Hallazgo | Qué queda por hacer en la app (estado leído en `origin/feat/permisos-planes-39-40` `985a7eb`) |
|---|---|---|---|
| D1 | «Aprobar y suscribir» pasa a «**Registrar la suscripción**», con **nombre y cargo de quien firmó** | 1 | Sin hacer: el botón y la ventana siguen diciendo «Aprobar y suscribir» (`frontend/src/features/planes/PantallaPlanes.tsx:1564` y `Oficio.tsx:159` de la rama) y no hay campos de nombre ni cargo. |
| D2 | Se **deja** la palabra «Validado», con una nota de que la revisión de Control Interno **no** es aprobación ni refrendación | 2 | Agregar la nota fija en la pantalla (por ejemplo en la ayuda de `formulacion.ts:27-31`) y en el documento para DATIC. Se descarta el cambio de nombre a «Revisado sin observaciones» (pregunta abierta 3 resuelta). |
| D3 | Las prórrogas las **concede la Contraloría**; en la app las **registra Control Interno** (el Super administrador como respaldo) | 5 | El error del hallazgo 5 sigue en la rama: la excepción de prórroga de la guarda de la acción es solo para el Super administrador (`40:185-208` en `985a7eb`); el bloque de Control Interno no la tiene (`40:212-227`). Con D3, Control Interno es quien debe poder registrar la prórroga concedida: corregir y probar (PGlite) antes de ejecutar el 40. |
| D4 | El Super administrador **ya no reporta avances** | 6 | Sin hacer: `pm_reportar_avance` del script 39 sigue aceptando `admin` (`39:132` en `985a7eb`). |
| D5 | El Super administrador **nunca** cambia causa ni acciones: las formula la dependencia; Control Interno revisa, valida o devuelve | 3 | En la base, hecho en la rama («en curso», `985a7eb`): el 40 reemplaza §2.3 y la guarda de la acción rechaza al Super administrador (`40:14-24`, `:185-208`). En la pantalla, **no**: `puedeFormular` de la rama aún devuelve verdadero para `admin` salvo con el hallazgo «enviado» (`frontend/src/dominio/formulacion.ts:49`), así que mostraría botones que la base rechaza. La pregunta del hallazgo 3 queda resuelta: opción (a). |

Las secciones 1 a 3 describen el estado de `efb3374` y `9a25655` (antes de estas decisiones); donde digan otra cosa,
manda esta sección.

### 5.2 Validación (otro agente, 5-dic-2026)

- **Citas de código:** se revisaron contra `origin/main` `efb3374` y la rama `9a25655` todas las de las secciones 1 a 3
  (contratos `index.ts:344`; scripts 01, 13, 18, 19, 20, 22, 28, 29, 31, 36, 39 y 40; `comun.tsx:81-83`;
  `PantallaPlanes.tsx:96-97`, `:225-229`, `:1548-1551`; `Oficio.tsx:136-140`, `:159`; `formulacion.ts:3`, `:27-31`,
  `:45`, `:49`; `planes-norma.ts:183-192`; las 3 líneas de `tests/`; `docs/PLANES_DE_MEJORAMIENTO.md:63`, `:71-72`,
  `:80`, `:108-109`; `PLAN_ALINEAR_PERMISOS_PLANES.md:128-129`, `:481-500`, `:1005`; `MATRIZ_PERMISOS_PLANES.md:32-36`).
  Coinciden. Las versiones vigentes de las funciones citadas son las del script citado (búsqueda de
  `function public.<nombre>` en `supabase/`). El hallazgo 5 sigue sin prueba ejecutada: la lectura lo confirma
  (`22:230-231` actualiza la acción sin `pm.interno`; `31:37-45` rechaza a Control Interno), la ejecución: por verificar.
- **Normas** (descargadas con `curl` el 5-dic-2026 y leídas): Ley 87 de 1993, art. 9 y art. 12 con su parágrafo (cita
  textual exacta); Decreto 648 de 2017, art. 16 (2.2.21.4.8 y 2.2.21.4.9, literal i «De seguimiento al plan de
  mejoramiento, de las contralorías») y art. 17 (2.2.21.5.3, los cinco roles); Circular 15 de 2020 de la CGR, numeral 1
  («Es del resorte del sujeto de control…»), numeral 2 (Control Interno verifica las acciones con evidencia e informa a la
  CGR) y numeral 3 (la CGR evalúa); Res. REG-ORG-0066 de 2024, art. 39 (cita exacta), art. 43 y art. 72 (subroga la 0064
  de 2023); Conceptos 391261 de 2025 y 394071 de 2024 (todas las afirmaciones del documento aparecen en el texto); Manual
  Operativo MIPG v4 (marzo de 2021), p. 114-116 del PDF: la frase de la primera línea está en la p. 115 y la tercera
  línea en la p. 116; Ley 1474 de 2011, art. 8 y 9; publicaciones de la Alcaldía 10, 11 y 12 (fechas y frases citadas
  confirmadas). Corregido: la cita del Concepto 391261 decía «adquirir» y el texto dice «adquieran»; en P10 el
  literal i del 2.2.21.4.9 solo pide el informe, el seguimiento viene del rol del 2.2.21.5.3. No leídos (siguen «por
  verificar»): Decreto 1499 de 2017 y la Resolución CGSC 1000.30.00.24.043 de 2024.
- **Datos personales:** ninguno (sin nombres de personas, correos ni cédulas; las URL son públicas).
- `npm run formato:revisar` y `npm run lint` en verde en la rama.

---

## Validación independiente (7-dic-2026)

Agente validador distinto del autor; solo lectura del documento y de la norma (sin Supabase).

- **Subrogación confirmada en la web.** Compilación de Colpensiones de la REG-ORG-0073
  (https://normativa.colpensiones.gov.co/colpensiones/compilacion/docs/resolucion_contraloria_reg0073_2026.htm): «(enero
  29)», «Diario Oficial No. 53.383 de 30 de enero de 2026»; art. 79: «subroga la Resolución Reglamentaria Orgánica número
  0066 de 2024». La página de la Cancillería enlazada arriba respondió **403** a la herramienta de lectura (por verificar
  en un navegador); el buscador la lista como «subrogada por la Resolución 73 de 2026».
- **Artículos leídos (misma compilación):** art. 65 «RESPONSABLES»: «Son responsables de suscribir el plan de
  mejoramiento los jefes de entidades del orden nacional, … así como los gobernadores, alcaldes distritales y
  municipales…»; art. 71 «RESPONSABLES» del reporte del avance (el representante legal que suscribió); art. 75 «REVISIÓN
  DEL REPORTE DE AVANCE DE PLAN DE MEJORAMIENTO»: la CGR «emitirá un concepto o calificación sobre la efectividad». Las
  equivalencias 39→65 y 43→75 son coherentes con lo que el documento les atribuye.
- **Matiz del art. 76 (Título V, «Prórrogas y sanciones»):** regula prórrogas, por fuerza mayor o caso fortuito y
  pedidas por SIRECI/SIMEJORA, de los **plazos para rendir** (incluidos la suscripción y el reporte de avance del plan);
  las resuelve el «contralor delegado respectivo» u otro funcionario competente en 3 días hábiles. **No** regula la
  prórroga del plazo de ejecución de una acción del plan, que es lo que registra la app (P14 y P15, Res. CGSC 24.043).
  No citar el art. 76 como fundamento de esas prórrogas.
- **Citas corregidas por el validador:** hallazgo 1 («la misma regla que el art. 39 de la CGR» → art. 65 de la
  REG-ORG-0073, antes 39) y la lista de «no leídos» (la pregunta sobre la vigencia de la 0066 ya está respondida). Las
  menciones de la 0066 en «Cómo se verificó» se dejan: describen lo que se leyó el 5-dic-2026.
- **Fuentes:** la 9 y la 9b existen en la lista y la nota inicial remite a la 9b. `MATRIZ_PERMISOS_ROLES.md` ya advierte la
  subrogación (`:51`) pero conserva 5 menciones de la 0066 (fuera de este PR; por actualizar).
- **Formato:** `prettier --check` sobre este archivo ya fallaba antes de este PR (el `formato:revisar` del proyecto solo
  revisa `src/`); no se reformateó para no mezclar cambios.
- **Veredicto:** APROBADO CON OBSERVACIONES (el matiz del art. 76).
