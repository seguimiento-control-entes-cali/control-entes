# Flujo de firma del plan de mejoramiento: rectificación experta

Fecha: 8-dic-2026. Rama `docs/flujo-firma-planes`, desde `origin/main` 491149f. Autor: agente experto en Control Interno
y planes de mejoramiento (encargo de la conversación principal). Alcance: SOLO lectura y dictamen; no se tocó código,
Supabase ni datos. **Validado** por otro agente el 8-dic-2026 con correcciones (ver §7, «corregido por el validador»).

Convenciones: `NN:a-b` = `supabase/NN_*.sql`, líneas a-b, leídas en esta tarea sobre 491149f. «Por verificar» = no
pude comprobarlo en la fuente. Lo que tenga efecto legal se confirma con la Oficina Jurídica y con el Departamento
Administrativo de Control Interno (DACI).

## 1. Lo que dijo Erika (8-dic-2026)

> «Control Interno los valida […] y vuelve a la dependencia. […] la dependencia es la que debe imprimir como tal el plan
> de mejoramiento; el ordenador del gasto, que en ese caso es el secretario, firma, y también firma el señor alcalde […]
> eso tiene que venir desde la dependencia en físico, ya con la firma del alcalde. O sea que vuelve a la dependencia, no
> al Despacho del Alcalde.»

**Veredicto corto:** en lo esencial **tiene razón** para los planes de la **Contraloría General de Santiago de Cali
(CGSC)**: el formato PM_01 lleva dos firmas (representante legal = Alcalde, y ordenador del gasto del organismo, secretaría o
dependencia = secretario; el rótulo «del punto de control» lo eliminó la CGSC el 24-feb-2025, corregido por el validador), Control Interno revisa pero no firma ni aprueba, y el plan vuelve a la dependencia. Lo que hay que precisar:
(a) para la **CGR** la norma solo nombra al representante legal (Alcalde); la segunda firma del secretario no aparece en la
resolución ni en el formato F14 que reproduce la app; (b) que sea **en físico** y que la dependencia recoja la firma del
Alcalde es **práctica interna** (no lo encontré en norma): por confirmar con el DACI; (c) la presentación ante la
Contraloría es **electrónica** (SIA Contralorías para la CGSC; SIMEJORA-SIRECI para la CGR).

## 2. Fuentes leídas en esta tarea

| Id | Fuente | Qué se leyó |
|---|---|---|
| N1 | CGR, Resolución Reglamentaria Orgánica REG-ORG-0073 del 29-ene-2026 (Diario Oficial 53.383), compilación de la Cancillería: https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_contraloria_reg0073_2026.htm | Arts. 7, 64 a 79 |
| N2 | Ley 87 de 1993, art. 12 y parágrafo: https://cancilleria.gov.co/sites/default/files/Normograma/docs/ley_0087_1993.htm | Art. 12 |
| N3 | Decreto 648 de 2017 (modifica el Decreto 1083 de 2015): https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_0648_2017.htm | Art. 2.2.21.5.3 (cinco roles) y 2.2.21.4.9 lit. i |
| N4 | Ley 80 de 1993: https://cancilleria.gov.co/sites/default/files/Normograma/docs/ley_0080_1993.htm | Art. 11 num. 3 lit. b; art. 12 |
| N5 | Decreto 111 de 1996: https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_0111_1996.htm | Art. 109 y 110 |
| N6 | Alcaldía de Cali, intranet, «Distrito fortalece la rendición de cuentas y el seguimiento a planes de mejoramiento ante entes de control», 18-feb-2026 (DACI): https://intranet.cali.gov.co/2026/02/18/distrito-fortalece-la-rendicion-de-cuentas-y-el-seguimiento-a-planes-de-mejoramiento-ante-entes-de-control/ | Texto completo |
| N7 | Alcaldía de Cali, «Acompañamiento a los organismos de la Alcaldía en la atención de los entes externos de control», 17-nov-2026: https://www.cali.gov.co/publicaciones/195509/acompanamiento-a-los-organismos-de-la-alcaldia-en-la-atencion-de-los-entes-externos-de-control/ | Texto completo |
| N8 | Personería Distrital de Cali, «Informe de Seguimiento Plan de Mejoramiento Vigencia 2024 Contraloría de Cali» (corte 30-abr-2026): https://personeriacali.gov.co/Resources/PDF/CONTROL/2025/INFORME%20DE%20SEGUIMIENTO%20PLAN%20DE%20MEJORAMIENTO%20VIGENCIA%202024.pdf | Portada (texto extraído con pdftotext) |

**No pude leer** (queda «por verificar»): el texto de la Resolución Reglamentaria **1000.30.00.24.043 del 17-jun-2024**
de la CGSC (contraloriacali.gov.co respondió con un certificado que no se pudo verificar y no se forzó la descarga); los
PDF de planes de la Alcaldía publicados en cali.gov.co (respondieron 403); el decreto de delegación de la ordenación del
gasto en los secretarios de Cali (la búsqueda no lo encontró); la Ley 489 de 1998 (delegación) no se leyó.

Lo que sí confirma la **existencia, número y fecha** de la 24.043 y que rige en 2026: N6 («Resolución Reglamentaria No.
1000.30.00.24.043 del 17 de junio de 2024 de la Contraloría General de Santiago de Cali, aplicable para la vigencia
2026») y N8 (portada: «Artículo 10 y 11 de la Resolución No. 1000.30.00.24.043 del 17 de junio de 2024»).

## 3. Respuestas a las preguntas del encargo

### 3.1 ¿Quién suscribe y firma el plan?

**Ante la CGR (N1):**
- Art. 65: «Son responsables de suscribir el plan de mejoramiento los jefes de entidades del orden nacional, los
  representantes legales de los sujetos de vigilancia y control fiscal…, así como los gobernadores, alcaldes distritales y
  municipales a cuya entidad se le ha realizado una actuación…». Para el Distrito: **el Alcalde**.
- Art. 64: la suscripción «es el registro en el módulo SIMEJORA» de las acciones. Art. 74: suscripción y avances
  «exclusivamente a través del módulo SIMEJORA del SIRECI»; los planes suscritos antes siguen en STORM. Art. 68, parágrafo
  transitorio: SIMEJORA opera «a partir del segundo semestre de la vigencia 2026». Art. 68: el plazo lo fija el informe,
  en días.
- Art. 71: reporta el avance «el representante legal de la entidad» que suscribió; parágrafo: «Las Oficinas de Control
  Interno o quienes hagan sus veces» hacen seguimiento a los planes y a sus avances.
- **Delegación:** la REG-ORG-0073 **no habla** de delegación, firma digital ni de quién opera el usuario de SIRECI
  (leído en arts. 65-71). Si el Alcalde puede delegar la suscripción depende de las reglas generales de delegación y de
  un acto del Distrito: **por verificar** (Jurídica).
- **Segunda firma (ordenador del gasto) ante la CGR:** no está en la resolución. El formato F14 que reproduce la app trae
  una sola firma, «FIRMA DEL REPRESENTANTE LEGAL» (`frontend/src/dominio/planes-exportar.ts:541-542`). Si la Alcaldía
  añade internamente la del secretario: práctica por confirmar.

**Ante la CGSC:**
- La 24.043 no la pude leer (ver §2). Lo comprobado: el plan se presenta en el **SIA Contralorías** con el **formato
  PM_01 CGSC**, en **15 días hábiles** desde la radicación del informe final (N6; en el repositorio, art. 7 según
  `docs/PLANES_DE_MEJORAMIENTO.md:121`). N8 muestra en su portada «Fecha de suscripción Plan de Mejoramiento — Agosto 19 de
  2025 — SIA Contraloría».
- **Dos firmas en el formato:** la app reproduce el PM_01 «igual a la plantilla oficial de la Contraloría
  (FORMATO_202001_PM_CGSC plantilla.xlsx, 17-nov-2026)» (`planes-exportar.ts:119-121`) y al pie pone dos firmas:
  «Nombre y firma del Representante Legal del Sujeto de Vigilancia de Control Fiscal» y «Nombre y firma del Ordenador del
  Gasto del Punto de Control» (`planes-exportar.ts:284-293`). (Corregido por el validador: ese segundo rótulo es el
  ANTERIOR; la plantilla vigente del 24-feb-2025, que sí está en el repositorio, dice «Nombre y firma del ordenador del
  gasto del organismo, secretaría, unidad, departamento, entidad o Anexidad», B46 de
  `frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx`. El informe semestral NO es igual: pone el nombre del
  ordenador del gasto bajo el rótulo «Jefe de Control Interno (copia, art. 11)», `planes-exportar.ts:790`, `:798`.) La base ya tiene las dos casillas en el plan: `representante_legal` y `ordenador_gasto`
  (`13:26-27`). **Esto respalda a Erika**: firman el Alcalde y el secretario. (Corregido por el validador: la plantilla
  base sí está en el repositorio y trae las dos firmas, B43 y B46; la 24.043 no lo dice como regla en los arts. leídos,
  pero su art. 4 hace responsables de suscribir al representante legal y a las secretarías o dependencias; ver §7.3.)
- Un resultado de búsqueda (no lo pude abrir) de un informe de la CGSC sobre planes de EMCALI dice que el plan lo
  presenta «el representante legal del Sujeto de Control Fiscal y/o el jefe del Punto de Control»: **indicio, por
  verificar** en el texto.

### 3.2 Papel de Control Interno: ¿valida antes de la firma? ¿qué palabra usar?

- **No firma, no aprueba, no refrenda:** Ley 87, art. 12, parágrafo: el auditor interno «en ningún caso» puede participar
  en los procedimientos administrativos de la entidad mediante autorizaciones ni refrendaciones (N2).
- **Sí revisa la formulación antes:** roles del art. 2.2.21.5.3 (N3): «enfoque hacia la prevención», «evaluación y
  seguimiento» y «relación con entes externos de control». En Cali el DACI lo describe así: «brindamos orientación técnica
  para la formulación de los planes de mejoramiento» (N7) y debe «verificar que las acciones propuestas eliminen las causas
  que originaron los hallazgos, con análisis técnico documentado» (N6). Después de suscrito: seguimiento (N1 art. 71
  parágrafo; N3 art. 2.2.21.4.9 lit. i, informe de seguimiento al plan de las contralorías).
- **Palabra:** se mantiene «**Validado**» (decisión de Erika del 5-dic-2026, CLAUDE.md) con la nota de que es una
  **revisión técnica** previa y no una aprobación ni refrendación. Alternativa equivalente: «Revisado por Control Interno».
  Evitar «aprobado», «avalado» y «refrendado».

### 3.3 Ordenador del gasto

- Ley 80, art. 11 num. 3 lit. b: tienen competencia para celebrar contratos a nombre de la entidad «los alcaldes
  municipales y de los distritos…» (N4). El art. 12 (delegación para contratar) sigue vigente: el art. 32 de la Ley 1150 de 2007 solo derogó la
  expresión «concurso» (corregido por el validador), y el art. 21 de esa ley agregó el inciso: quien delega no queda
  exonerado de sus deberes de control y vigilancia (N4). El alcance exacto de la delegación hoy: **por verificar con
  Jurídica**.
- Decreto 111 de 1996, art. 110 (modificado por la Ley 2294 de 2023): el jefe de cada órgano ordena el gasto y puede
  delegar «en funcionarios del nivel directivo o quien haga sus veces»; el mismo artículo lo extiende a las entidades
  territoriales (N5).
- **¿Los secretarios de Cali son ordenadores del gasto?** Es lo usual por delegación, pero el **decreto de Cali que lo
  delega no lo encontré: por verificar** (número y fecha). No afirmar «todos los secretarios son ordenadores del gasto».
- **Por qué firmaría:** porque el PM_01 vigente de la CGSC trae la firma del «ordenador del gasto del organismo,
  secretaría, unidad, departamento, entidad o Anexidad» (plantilla base, B46; la app aún escribe el rótulo anterior,
  `planes-exportar.ts:293`; corregido por el validador) y la 24.043, art. 4, hace responsables a las secretarías: quien maneja los recursos de la dependencia auditada se compromete con las acciones. El
  fundamento normativo exacto de esa firma está en la 24.043 o en la plantilla: por verificar.

## 4. Flujo rectificado (paso a paso)

Marcas: **[N]** respaldado por norma leída; **[A]** respaldado por la app o el repositorio; **[P]** práctica interna de la
Alcaldía, por confirmar con el DACI; **[?]** no está claro.

| # | Paso | Quién | Medio | Marca |
|---|---|---|---|---|
| 1 | La Contraloría radica el informe final con los hallazgos | CGSC o CGR | Oficio (ORFEO en la Alcaldía) | [N] plazo desde ahí: 15 días hábiles CGSC (N6), los días que fije el informe CGR (N1 art. 68) |
| 2 | Se crea el plan con sus hallazgos (cargar el informe) | Dependencia o Control Interno | App | [A] (`29:118-121`; plan nace en formulación `28:78-82`) |
| 3 | La dependencia formula causa y acciones, con orientación técnica del DACI | Dependencia (secretario / enlace) | App | [N] el sujeto adopta el plan (N1 art. 66-67); orientación (N7) |
| 4 | Envía a Control Interno, que **revisa (valida) o devuelve** cada hallazgo | Control Interno | App | [N] rol de prevención y evaluación (N3), sin refrendar (N2); regla H1 [A] (`40:391-425`) |
| 5 | Con todo validado, el plan **vuelve a la dependencia** para firmas | Dependencia | App (aviso) | **Igual que Erika.** [A] la app ya dice que el PM_01 lo sube la dependencia «después de que Control Interno lo valida» (`planes-exportar.ts:122-123`) |
| 6 | La dependencia imprime el PM_01 (formulación) | Dependencia | Papel | [P] |
| 7 | Firma el **secretario** como ordenador del gasto del punto de control | Secretario | Firma física (o digital) | CGSC: [A] formato con esa firma (`planes-exportar.ts:293`), norma por verificar. CGR: [?] no aparece en norma ni en el F14 |
| 8 | Firma el **Alcalde** como representante legal; la dependencia lleva el documento y lo recoge | Alcalde (la dependencia tramita) | Firma física | Firma del Alcalde: [N] (N1 art. 65). Que lo tramite la dependencia y no el Despacho: [P] (**igual que Erika**, por confirmar) |
| 9 | Presentación ante la Contraloría dentro del plazo | CGSC: dependencia (por confirmar). CGR: el representante legal es el responsable; quién opera el usuario de SIRECI: [?] | CGSC: SIA Contralorías, Excel PM_01 (`docs/PLANES_DE_MEJORAMIENTO.md:133-134`); si además va el PDF firmado: [?]. CGR: SIMEJORA-SIRECI (desde el 2.º semestre de 2026; antes STORM) | [N] medio; [P]/[?] quién |
| 10 | Se registra la suscripción en la app (firmantes, fecha, constancia) | Hoy: Control Interno o Super administrador (`43:30-31`) | App | [A]; ver §5 |
| 11 | Seguimiento: la dependencia reporta avances, Control Interno los revisa; avances semestrales a la Contraloría | Dependencia / Control Interno | App + SIA / SIRECI | [N] (N1 arts. 71-73; N6) |

**Lo que cambia frente a lo dicho por Erika:** (1) para la CGR, por norma, firma solo el Alcalde (la firma del secretario
sería práctica interna, por confirmar); (2) «en físico» no lo exige ninguna norma leída: la presentación es electrónica
(SIA / SIRECI); el papel firmado es soporte interno o anexo, por confirmar; (3) si el Alcalde delega la suscripción en un
acto formal, firmaría el delegado (por verificar que exista). **Lo que queda igual:** Control Interno revisa y no firma;
vuelve a la dependencia; firman secretario y Alcalde (CGSC); el Despacho del Alcalde no imprime ni tramita.

## 5. Comparación con la app (origin/main 491149f) y cambios propuestos

| Tema | Hoy en la app | Cambio propuesto |
|---|---|---|
| Firmantes | El 43 registra **un** firmante (`suscrito_nombre`, `suscrito_cargo`, `43:121-124`), con el Alcalde por defecto (`config.firmante_planes_cargo` = «Alcalde Distrital de Santiago de Cali», `43:134-136`; pantalla `Oficio.tsx:134-141`) | **Dos firmantes en planes CGSC**: (1) representante legal (el Alcalde, el de hoy) y (2) **ordenador del gasto del punto de control** (el secretario de la dependencia). No hace falta inventar columnas: el plan ya tiene `representante_legal` y `ordenador_gasto` (`13:26-27`), que el PM_01 imprime (`planes-exportar.ts:287-288`). Propuesta: al registrar la suscripción de un plan PM_01, exigir también `ordenador_gasto` (nombre del secretario) y llenar `representante_legal` con el firmante 1. Para F14 (CGR) basta el representante legal. Script nuevo (número por asignar) |
| Estado intermedio | Estados del plan: `formulacion`, `en_ejecucion`, `cerrado` (`13:37`); nada distingue «todo validado, esperando firmas» | Estado **derivado** (sin columna nueva): plan en formulación con todos los hallazgos validados = «**Validado por Control Interno: en firmas (dependencia)**». Mostrarlo en la lista y avisar a la dependencia: «Imprima el PM_01, recoja la firma del secretario y del Alcalde y súbalo al SIA dentro del plazo». Contar el plazo de 15 días hábiles ya existente (`frontend/src/dominio/planes-norma.ts:34-41`) |
| Soporte del plan firmado | `archivo_documentos.tipo` no tiene «plan firmado» (`20:176`); la dependencia ya puede subir documentos de su plan (`29:118-121`) | Agregar el tipo `plan_firmado` (y opcional `constancia_sia`). Requisito para registrar la suscripción: el PDF firmado cargado |
| Quién registra la suscripción | Control Interno y el Super administrador como respaldo (`43:30-31`; `39:107-109`); la dependencia no cambia el estado (`28:81-82`) | Recomendado: **la dependencia carga** el PDF firmado, la fecha de suscripción y el radicado/constancia del SIA; **Control Interno verifica** que esté completo y **registra** la suscripción (el plan pasa a «en ejecución»). Así se conserva la regla de hoy (el estado lo cambia C) y la evidencia la pone quien tiene el papel. Alternativa (por decidir con el DACI): que la dependencia registre y C solo revise |
| Texto de la ventana | «El plan lo firma el representante legal o su delegado» (`Oficio.tsx:224-225`) | Para PM_01: «Lo firman el Alcalde (representante legal) y el ordenador del gasto de la dependencia». Para F14: «Lo suscribe el Alcalde (representante legal) en SIRECI» |
| Anotar el SIA | Se puede anotar antes de suscribir (hallazgo M-5 de `AUDITORIA_EXPERTA_PLANES.md`, rama `origin/docs/auditoria-experta-planes`) | Orden: firmas → SIA → registrar la suscripción. Exigir el SIA (CGSC) antes de «en ejecución» o en el mismo paso |
| Despacho del Alcalde | Rol `alcalde`: ve todo, no cambia nada en Planes (`docs/datic/MATRIZ_PERMISOS_ROLES.md:42`) | **Sin cambio**: solo consulta (el Alcalde firma en papel, el Despacho no tramita en la app) |

Todo cambio de base va como script nuevo numerado, probado y validado por otro agente, primero en
`control-entes-prueba` (regla de Supabase de CLAUDE.md). Nada de esto se implementó en esta tarea.

## 6. Preguntas para la Oficina de Control Interno (DACI) de Cali

1. Para la **CGSC**: ¿el PM_01 que se sube al SIA Contralorías va firmado por el Alcalde **y** por el secretario
   (ordenador del gasto del punto de control)? ¿Se sube solo el Excel o también el PDF firmado? ¿Firma física o digital?
   ¿Qué artículo de la Res. 1000.30.00.24.043 lo exige?
2. Para la **CGR**: ¿quién opera el usuario de SIMEJORA/SIRECI de la Alcaldía y quién firma el plan (solo el Alcalde, o
   también el secretario por práctica interna)?
3. ¿Existe acto de **delegación** del Alcalde para suscribir planes de mejoramiento, y cuál es el decreto que delega la
   **ordenación del gasto** en los secretarios (número y fecha)?
4. ¿Quién recoge la firma del Alcalde: la dependencia (como dice Erika) o el DACI? ¿Control Interno recibe copia del plan
   firmado y de la constancia del SIA antes de darlo por suscrito? ¿Quién debe registrarlo en la app?
5. Si la firma del Alcalde no llega dentro de los 15 días hábiles, ¿se pide la prórroga de presentación (una vez, máximo 5
   días hábiles, art. 15 según `docs/PLANES_DE_MEJORAMIENTO.md:123`)? ¿Quién la firma?

## 7. Validación independiente (8-dic-2026, noche)

Validador: agente experto en formatos de planes ante la CGR y la CGSC (autor de
`docs/datic/PLANTILLA_OFICIAL_PLAN_MEJORAMIENTO.md`, rama `docs/plantilla-oficial-plan` 99ffbad). Revisó el commit
cee25c6 cita por cita, leyendo de nuevo cada fuente en esta tarea. Las correcciones de este apartado ya se aplicaron
arriba, marcadas «(corregido por el validador)».

### 7.1 Fuentes leídas por el validador

- **Res. CGSC 1000.30.00.24.043 del 17-jun-2024** (que el autor no pudo leer): descargada con autorización de Erika
  (8-dic) desde https://www.contraloriacali.gov.co/index.php/component/phocadownload/category/33-sia?download=1089:resol-24-043-planes-de-mejoramiento-junio-17-2024
  (`Resol_24_043_Planes_Mejoramiento.pdf`, 1.130.858 bytes, SHA-256 `ae8adc34aee77411fa3c6ecc43239451e2f8831bff2ce7e40f7fd1fbded42eb4`,
  15 págs. escaneadas; leídas las págs. 3, 5-11, 14 y 15).
- «Cambios SIA Contralorías septiembre 30-2026» (CGSC, 401.155 bytes, SHA-256 `b5bb8a73…07b2`): cambio del 24-feb-2025
  al formato PM_CGSC.
- Plantilla base del repositorio `frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx` (leída con SheetJS).
- REG-ORG-0073: normograma de la Alcaldía de Bogotá, https://www.alcaldiabogota.gov.co/sisjur/normas/Norma1.jsp?i=192544
  (la página de la Cancillería que cita el autor respondió 403 al validador).
- Ley 87 de 1993 (https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=300), Ley 80 de 1993 (`?i=304`),
  Decreto 111 de 1996 (`?i=5306`), Decreto 648 de 2017 (`?i=80915`), N6 y N7 (páginas de la Alcaldía).

### 7.2 Citas comprobadas

| Cita | Resultado |
|---|---|
| REG-ORG-0073 art. 64 (suscripción = registro en SIMEJORA), 65 (suscriben… «gobernadores, alcaldes distritales y municipales»), 68 y parágrafo transitorio (SIMEJORA desde el 2.º semestre de 2026; lo de 2025 y antes en STORM), 71 (reporta el representante legal; parágrafo: seguimiento de Control Interno), 74 («exclusivamente a través del módulo SIMEJORA del SIRECI») | **Correctas** |
| Ley 87 de 1993, art. 12, parágrafo (no participa mediante autorizaciones ni refrendaciones) | **Correcta** |
| Decreto 648 de 2017: roles del art. 2.2.21.5.3 (liderazgo estratégico, enfoque hacia la prevención, evaluación de la gestión del riesgo, evaluación y seguimiento, relación con entes externos de control) y art. 2.2.21.4.9 lit. i («De seguimiento al plan de mejoramiento, de las contralorías») | **Correctas** |
| Ley 80, art. 11 num. 3 lit. b | **Correcta con matiz**: el texto dice «los alcaldes municipales y de los distritos capitales»; el «…» del dictamen no cambia el sentido, pero no es cita literal |
| Ley 80, art. 12 | **Corregida**: el dictamen decía que el normograma marca «el texto original del art. 12 como derogado por el art. 32 de la Ley 1150». Lo derogado es solo la expresión «concurso»; la delegación sigue vigente, con el inciso del art. 21 de la Ley 1150 (el delegante no queda exonerado de control y vigilancia; C-693 de 2008: responde si hay dolo o culpa grave) |
| Decreto 111 de 1996, art. 110 (modificado por el art. 337 de la Ley 2294 de 2023; delegación en el nivel directivo; se extiende a las entidades territoriales) | **Correcta** |
| Res. 24.043 (número y fecha) | **Correcta**; ahora además leída (ver 7.3) |
| `planes-exportar.ts:119-121` (comentario «igual a la plantilla oficial…, 17-nov-2026») | **Correcta** |
| `planes-exportar.ts:284-293` (dos firmas al pie del PM_01) | **Correcta como descripción de la app**, pero el rótulo «Ordenador del Gasto del Punto de Control» **no es el oficial vigente**: la CGSC lo reemplazó el 24-feb-2025 por «organismo, secretaría, unidad, departamento, entidad o Anexidad», y así está en la plantilla base del repositorio (B46). Ver 7.3 |
| `planes-exportar.ts:541-542` (F14 con una firma) | **Correcta** |
| `planes-exportar.ts:789-792` («lo mismo el informe semestral») | **Corregida**: el semestral pone el nombre del ordenador del gasto (`:790`) encima del rótulo «Jefe de Control Interno (copia, art. 11)» (`:798`); no tiene rótulo de ordenador del gasto. Es además un error de la app (nombre bajo un rótulo que no le corresponde) |
| `planes-exportar.ts:122-123` | Correcta (el texto está en `:123-124`) |
| `13:26-27`, `13:37`, `20:176`, `39:107-109`, `43:121-124`, `43:134-136`, `43:30-31`, `Oficio.tsx:134-141`, `Oficio.tsx:224-225`, `planes-norma.ts:34-41`, `40:391-425` | **Correctas** |
| `28:78-82` («plan nace en formulación») | **Correcta con matiz**: `28:80` lo fuerza solo cuando lo crea la dependencia; para Control Interno y admin lo impone la guarda del 40 (rechaza crear en «en_ejecucion», `40:397-400`) |
| `29:118-121` (citado para «se crea el plan… cargar el informe») | **Débil**: esas líneas son la política para que la dependencia suba documentos al archivo del plan, no la creación del plan |

### 7.3 Lo que la Res. 24.043 sí dice (cierra varios «por verificar»)

- **Art. 4 (responsabilidad, pág. 7):** «El Representante Legal o Jefe de la Entidad, bien sea descentralizada, asimiladas o
  especiales, las secretarías, departamentos, unidades o dependencias, … conjuntamente con el Jefe del Área adjunta u
  organismo adscrito, si lo hubiere, … será(n) responsable(s) de suscribir, presentar y verificar el correspondiente Plan
  de Mejoramiento». Respalda que la dependencia (secretaría) responde junto con el representante legal.
- **Art. 5 (contenido, pág. 7):** el plan «debe contener la siguiente información, indicada en el Formato PM_01 CGSC,
  debidamente diligenciada por el representante legal o el jefe del Sujeto de Control»; columnas 1 a 15.
- **Art. 6 (forma, pág. 9):** por el «SIA Contralorías», «diligenciando el anexo del Formato PM_01 CGSC». **Art. 7:**
  15 días hábiles desde la radicación del informe final. **Art. 8:** la Oficina de Control Interno es responsable de
  «que las acciones de mejoramiento propuestas estén encaminadas a eliminar las causas que originaron los hallazgos y debe
  contar con el registro de esta verificación con el análisis de causas». **Art. 11:** informes semestrales del
  «Representante Legal del Sujeto de Control Fiscal y/o el Jefe del organismo, dependencia o área correspondiente», con
  copia al Jefe de Control Interno; columnas 16-18.
- **Las dos firmas** no están escritas como regla en los artículos leídos (1-11, 19-21); están en el **formato**: la
  plantilla base (versión del 24-feb-2025) trae «Nombre y firma del representante legal del sujeto de la Vigilancia y
  Control Fiscal» (B43) y «Nombre y firma del ordenador del gasto del organismo, secretaría, unidad, departamento, entidad
  o Anexidad» (B46). Así que **la conclusión del dictamen se mantiene** (CGSC: firman el Alcalde y el ordenador del gasto
  de la dependencia), pero la fuente correcta es la plantilla vigente y el art. 4, no el rótulo de la app.
- La resolución no dice que la firma sea física ni quién recoge la del Alcalde: sigue como **[P]** (práctica interna).
- La plantilla base **sí está en el repositorio** (`frontend/plantillas/FORMATO_202001_PM_CGSC_base.xlsx`); el dictamen
  decía que no. La plantilla que entrega hoy el SIA (`PM_CGSC_PLANES_MEJORAMIENTO.XLS`, solo con usuario del SIA) no se ha
  comparado: por verificar.

### 7.4 Afirmaciones que iban más allá de la fuente

1. «El formato PM_01 lleva dos firmas (… ordenador del gasto del **punto de control** = secretario)» apoyado en
   `planes-exportar.ts:293`: el respaldo era el rótulo desactualizado de la app. Corregido: rótulo oficial vigente y art. 4.
2. «Lo mismo el informe semestral»: falso (7.2).
3. Texto propuesto para la ventana y el formulario («ordenador del gasto del punto de control»): debe usar el término
   vigente «ordenador del gasto del organismo, secretaría o dependencia».
4. Ley 80 art. 12 «derogado»: corregido (7.2).

Veredicto del validador: el flujo propuesto (revisión de Control Interno sin firmar, vuelve a la dependencia, firman el
ordenador del gasto y el Alcalde para la CGSC; para la CGR suscribe el Alcalde en SIRECI) **queda respaldado**; las
correcciones son de fuentes y de términos, no cambian el flujo. Siguen abiertas las preguntas del §6 al DACI (la 1 ya
puede citar los arts. 4, 5 y 6 de la 24.043 y la plantilla).
