# Flujo de firma del plan de mejoramiento: rectificación experta

Fecha: 8-dic-2026. Rama `docs/flujo-firma-planes`, desde `origin/main` 491149f. Autor: agente experto en Control Interno
y planes de mejoramiento (encargo de la conversación principal). Alcance: SOLO lectura y dictamen; no se tocó código,
Supabase ni datos. **Sin validar**: por la regla NO ALUCINAR (CLAUDE.md, regla 4) debe revisarlo otro agente.

Convenciones: `NN:a-b` = `supabase/NN_*.sql`, líneas a-b, leídas en esta tarea sobre 491149f. «Por verificar» = no
pude comprobarlo en la fuente. Lo que tenga efecto legal se confirma con la Oficina Jurídica y con el Departamento
Administrativo de Control Interno (DACI).

## 1. Lo que dijo Erika (8-dic-2026)

> «Control Interno los valida […] y vuelve a la dependencia. […] la dependencia es la que debe imprimir como tal el plan
> de mejoramiento; el ordenador del gasto, que en ese caso es el secretario, firma, y también firma el señor alcalde […]
> eso tiene que venir desde la dependencia en físico, ya con la firma del alcalde. O sea que vuelve a la dependencia, no
> al Despacho del Alcalde.»

**Veredicto corto:** en lo esencial **tiene razón** para los planes de la **Contraloría General de Santiago de Cali
(CGSC)**: el formato PM_01 lleva dos firmas (representante legal = Alcalde, y ordenador del gasto del punto de control =
secretario), Control Interno revisa pero no firma ni aprueba, y el plan vuelve a la dependencia. Lo que hay que precisar:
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
  Gasto del Punto de Control» (`planes-exportar.ts:284-293`). Lo mismo el informe semestral de avance
  (`planes-exportar.ts:789-792`). La base ya tiene las dos casillas en el plan: `representante_legal` y `ordenador_gasto`
  (`13:26-27`). **Esto respalda a Erika**: firman el Alcalde y el secretario. Por verificar: abrir la plantilla oficial
  (no está en el repositorio; solo su reproducción) y el artículo de la 24.043 que lo exija.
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
  municipales y de los distritos…» (N4). La página del normograma marca el texto original del art. 12 (delegación) como
  derogado por el art. 32 de la Ley 1150 de 2007 y conserva el inciso que agregó su art. 21: quien delega no queda
  exonerado de sus deberes de control y vigilancia (N4). El alcance exacto de la delegación hoy: **por verificar con
  Jurídica**.
- Decreto 111 de 1996, art. 110 (modificado por la Ley 2294 de 2023): el jefe de cada órgano ordena el gasto y puede
  delegar «en funcionarios del nivel directivo o quien haga sus veces»; el mismo artículo lo extiende a las entidades
  territoriales (N5).
- **¿Los secretarios de Cali son ordenadores del gasto?** Es lo usual por delegación, pero el **decreto de Cali que lo
  delega no lo encontré: por verificar** (número y fecha). No afirmar «todos los secretarios son ordenadores del gasto».
- **Por qué firmaría:** porque el PM_01 de la CGSC trae la firma del «Ordenador del Gasto del Punto de Control»
  (`planes-exportar.ts:293`): quien maneja los recursos de la dependencia auditada se compromete con las acciones. El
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
