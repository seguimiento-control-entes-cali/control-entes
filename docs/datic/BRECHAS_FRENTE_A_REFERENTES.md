# Brechas de Control de Entes frente a las soluciones de referencia y al marco colombiano

Análisis del 8-dic-2026 · base leída: `origin/main` **9a55415** · solo lectura: no se cambió código, no se tocó
Supabase y no se corrieron pruebas. **Validado con correcciones el 16-dic-2026** por otro agente: la columna «Estado» del §4 y
el resumen quedaron al día con `main` 45db595. Los números de línea son los de 9a55415, salvo donde se indique otra cosa.

Pregunta de Erika (8-dic-2026): «por dentro qué más le hace falta a la app para que la estructura sea perfecta y no falte
nada, revisando las apps más completas que haya de este tipo».

Reglas que sigue el documento:

- Cada afirmación sobre la app lleva `archivo:línea` de `origin/main` 9a55415.
- Cada afirmación sobre un producto o una norma lleva su dirección web, leída el 8-dic-2026. Lo que no se pudo leer
  dice **«por verificar»**.
- Los esfuerzos son **estimaciones del redactor**, no compromisos.
- Solo se habla de Control de Entes; no se compara con otras aplicaciones de la Alcaldía.

---

## 0. Resumen en una página (para Erika)

**En pocas palabras:** la estructura **ya es comparable a la de los productos comerciales** en lo que más importa para
este caso. La app sigue el ciclo completo de un plan de mejoramiento (hallazgo → causa → acciones → avances → revisión de
Control Interno → calificación → evaluación de la Contraloría). Tiene bitácora inalterable con huella digital, permisos
que decide la base de datos y no la pantalla, copias diarias, exportación a los formatos de las contralorías, y un
backend construido y probado.

Además hace dos cosas que **ningún producto de los revisados documenta**:

- el seguimiento de los **requerimientos** de los entes de control con semáforo y días hábiles colombianos;
- el manejo del formato **PM_01** de la Contraloría de Cali y de los formularios 14 y 14.1 de la Contraloría General
  de la República (CGR).

**Lo que le falta, en tres grupos:**

1. **Imprescindible** (antes de llamarla «lista para producción institucional»):
   - dónde vive la producción y con qué garantías (plan gratuito, F-1);
   - un ensayo de recuperación completo en otro servidor;
   - los avisos automáticos por correo (falta la cuenta SMTP);
   - los requisitos de la Ley 1581 que faltan, además del aviso de privacidad ya construido (los borradores ya están en `docs/datic/ley1581/`);
   - el registro de la base en el RNBD (Registro Nacional de Bases de Datos), por revisar con DATIC;
   - que el backend aguante un volumen muy grande: con 10 veces los datos de hoy cumple; con 100 veces, el histórico completo todavía no;
   - actualizar las reglas de la CGR a la Resolución REG-ORG-0073 de 2026 y su módulo **SIMEJORA**, que funciona
     desde el segundo semestre de 2026 y tiene plazos y prórroga automática propios.

   Casi todo esto **ya está identificado en el repositorio**; lo nuevo de este análisis es el régimen SIMEJORA de la CGR
   y el RNBD.
2. **Importante** (le daría el nivel de los mejores productos):
   - correos automáticos y una bandeja de avisos única dentro de la app;
   - métricas y alertas a una persona;
   - prórrogas y respuestas parciales de los **requerimientos**, que hoy no existen;
   - que un requerimiento pueda tener varias dependencias responsables;
   - detectar hallazgos repetidos o reincidentes;
   - controlar que las acciones no pasen de 6 meses (hoy la app solo avisa);
   - datos de la TRD (Tabla de Retención Documental) en el archivo de documentos;
   - la prueba de accesibilidad.
3. **Deseable** (lo que ofrecen los productos grandes, sin que la norma lo exija):
   - inteligencia artificial que sugiera acciones o detecte duplicados;
   - conexión directa con ORFEO;
   - ingreso con la cuenta institucional (SSO);
   - aplicación móvil para trabajar sin conexión;
   - vínculo con el mapa de riesgos;
   - publicación automática para la sección de Transparencia.

**Qué requiere decisión de alguien:**

- **DATIC:** alojamiento, plan, SMTP, monitoreo, SSO e integración con ORFEO.
- **DATIC**, también, la Ley 1581 y el RNBD (pide concepto jurídico si lo considera necesario). **Gestión Documental:** la TRD.
- **Control Interno:** reglas de la CGR, reincidencia, varias dependencias y riesgos.
- **Erika:** prioridades y todo «sí» de Supabase.

**Lo que no se pudo verificar** está en el §6. En particular, las páginas de Daruma y de TeamMate+ no se dejaron leer
(error 403). Por eso **no** se afirma nada de esos productos más allá de lo citado.

---

## 1. Qué ofrecen las soluciones de referencia (solo lo documentado)

| Producto | Lo que su fabricante (o una ficha) documenta y sirve para comparar | Fuente |
| --- | --- | --- |
| **Daruma** (Colombia; la Alcaldía lo usa en su sistema de calidad: `supabase/28_planes_quien_hace_que.sql:9`) | Auditorías, no conformidades, planes de acción, riesgos, indicadores, gestión documental, notificaciones y alertas, acceso móvil, nube o instalación local, integraciones. **Ficha de un tercero**, no del fabricante; el sitio del fabricante respondió 403. | https://www.softwaredoit.es/daruma/daruma.html |
| **ISOTools** | Auditorías internas y externas, no conformidades, acciones correctivas y preventivas, planes de acción, indicadores, riesgos (ISO 31000), gestión documental, app móvil «GAP», IA; certificaciones ISO 27001, 27017, 27018, 27701 y otras. | https://www.isotools.org/ ; https://isotools.org/app-isotools-gap/ ; https://isotools.org/about-us/#certificaciones |
| **Pensemos · Suite Visión Empresarial** | Módulos de planes de acción y mejora continua, auditorías, riesgos, indicadores, gestión documental, MECI y MIPG, tableros y alertas; más de 50 entidades públicas. | https://pensemos.com/suite-vision-empresarial/ ; https://pensemos.com/software-mipg/ ; https://www.pensemos.com/ |
| **AuditBoard (hoy Optro)** | Hallazgos hasta el cierre, IA que redacta planes de acción y marca hallazgos duplicados, tareas y notificaciones automáticas, tableros por rol, flujos de aprobación con persona, más de 150 integraciones, API REST y SCIM; ISO 27001. | https://optro.ai/product/operational-audit ; https://www.optro.ai/blog/auditboard-announces-iso-27001-certification |
| **MetricStream** | Registro único de hallazgos, IA que clasifica y detecta duplicados, flujo de aprobación preconfigurado, tableros ejecutivos, evidencias adjuntas; app móvil sin conexión; universo auditable ligado a riesgos y controles. | https://metricstream.com/products/issue-and-remediation-management.html ; https://www.metricstream.com/products/internal-audit-management.htm |
| **ServiceNow Audit Management** | Encargos por estados con aprobación; hallazgos creados a mano o automáticamente desde indicadores; dos salidas: remediar o aceptar el riesgo; app móvil para aprobar. | https://www.servicenow.com/docs/r/governance-risk-compliance/audit-management/c_Engagements.html ; https://www.servicenow.com/docs/r/governance-risk-compliance/audit-management/issues-audit.html |
| **TeamMate+** | Las páginas del fabricante respondieron 403: **por verificar**. Solo se vio en resultados de búsqueda: seguimiento de hallazgos, API de intercambio y trabajo sin conexión. | (no leído) |

**Lo común en todos:** hallazgos con plan de acción, responsables, plazos, tableros, flujos de aprobación y evidencias.

**Lo avanzado** (documentado por los fabricantes):

- IA para sugerir acciones o detectar duplicados (Optro, MetricStream);
- trabajo sin conexión (MetricStream);
- API y aprovisionamiento automático de usuarios (SCIM, Optro);
- vínculo con riesgos y controles (MetricStream, ServiceNow, ISOTools, Pensemos);
- certificación ISO 27001 del proveedor (Optro, ISOTools).

**Ninguno documenta** el formato PM_01 de la Contraloría de Cali, el SIA Contralorías, SIMEJORA ni el seguimiento de
**requerimientos** de los entes de control con días hábiles colombianos.

## 2. Qué exige el marco colombiano (lo pertinente a la app)

| Norma | Qué pide, en lo que toca a la app | Fuente |
| --- | --- | --- |
| Ley 87 de 1993, art. 12 | Control Interno verifica que se implanten las medidas recomendadas (lit. k) y **no** participa mediante «autorizaciones y refrendaciones» (parágrafo). | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=300 |
| CGR, REG-ORG-0073 de 2026 (subroga la 0066 de 2024, art. 79) | El plan se registra en **SIMEJORA-SIRECI** (arts. 64 y 66). Suscriben el representante legal y los alcaldes distritales (art. 65). Control Interno hace el seguimiento de los planes, los avances y los soportes (art. 71, parágrafo). El avance es **semestral**, con corte al 30-jun y al 31-dic, y se reporta entre el día hábil 15 y el 20 de julio y de enero (arts. 72-73), solo por SIMEJORA (art. 74). La prórroga solo procede por fuerza mayor y se pide 5 días hábiles antes; se resuelve en 3 días hábiles, puede ser de hasta 10 días hábiles y **si no hay respuesta, el SIRECI la otorga automáticamente** (art. 76). SIMEJORA opera desde el 2.º semestre de 2026 (art. 68, parágrafo transitorio). | https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_contraloria_reg0073_2026.htm |
| Contraloría General de Santiago de Cali (CGSC), Res. 1000.30.00.24.043 de 2024 | Formato PM_01 CGSC; 15 días hábiles para presentar el plan; acciones de 6 meses como máximo, salvo excepción; avance semestral en el SIA Contralorías. Se leyó en una **publicación de la Alcaldía**; el texto de la resolución está **por verificar**. | https://www.cali.gov.co/publicaciones/191352/distrito-fortalece-la-rendicion-de-cuentas-y-el-seguimiento-a-planes-de-mejoramiento-ante-los-entes-de-control/ |
| Ley 1712 de 2014, arts. 9 y 11 | Publicar los informes de gestión, evaluación y auditoría. | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=56882 |
| Res. MinTIC 1519 de 2020, art. 3 | Accesibilidad web en nivel AA (WCAG 2.1). | https://normativa.colpensiones.gov.co/colpensiones/docs/resolucion_mintic_1519_2020.htm (copia en el normograma de Colpensiones) |
| Ley 1581 de 2012 y Decreto 1377 de 2013 | Autorización (no se exige para datos que una entidad pública trata en ejercicio de sus funciones, art. 10), política de tratamiento (art. 13 del decreto) y aviso de privacidad (arts. 14-15 del decreto). | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=49981 ; https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=53646 |
| Decreto 090 de 2018 | Las **personas jurídicas de naturaleza pública** deben inscribir sus bases en el RNBD. | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=85039 |
| Ley 594 de 2000 y Acuerdo AGN 001 de 2024 | TRD obligatorias (Ley 594, art. 24; Acuerdo, art. 5.2). El expediente electrónico lleva índice electrónico firmado y metadatos (Acuerdo, art. 4.3.2.2). El Acuerdo 003 de 2015 está **derogado** por el Acuerdo 001 de 2024. | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4275 ; https://cancilleria.gov.co/normograma/compilacion/docs/acuerdo_archivo_0001_2024.htm ; https://cancilleria.gov.co/normograma/compilacion/docs/acuerdo_archivo_0003_2015.htm |
| Res. MinTIC 500 de 2021 y Res. 2277 de 2025 | Modelo de Seguridad y Privacidad de la Información (MSPI): gestión de incidentes y auditoría de seguridad anual. La Res. 2277 de 2025 actualiza el MSPI a ISO/IEC 27001:2022. | https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_mintic_0500_2021.htm ; https://mintic.gov.co/portal/inicio/Sala-de-prensa/Noticias/403045:A-traves-de-la-Resolucion-02277-de-2025-el-Ministerio-TIC-actualiza-el-Modelo-de-Seguridad-y-Privacidad-de-la-Informacion |
| Ley 527 de 1999 y Decreto 2364 de 2012 | La firma electrónica (incluidos códigos y contraseñas) es válida si es confiable y apropiada. | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=4276 ; https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=50583 |
| MIPG / FURAG | El FURAG es el reporte anual de desempeño institucional. Las preguntas sobre planes de mejoramiento están **por verificar**. La guía de Función Pública «Gestión integral de planes de mejoramiento en el marco del MECI» (nov-2025) no se pudo leer: **por verificar**. | https://www1.funcionpublica.gov.co/web/mipg/medicion_desempeno ; https://www.funcionpublica.gov.co/documents/d/guest/2025-10-20_anexo_plan_mejoramiento_revisado_final |

---

## 3. Lo que la app YA tiene y es comparable a los mejores

| Capacidad | Evidencia en la app | Comparable con |
| --- | --- | --- |
| Ciclo completo del plan: hallazgo → causa → acciones (meta, unidad, cantidad, fuente de verificación) → avances → revisión | `supabase/13_planes_mejoramiento.sql:61-100`; `docs/datic/FUNCIONALIDADES.md:133-160` | Optro, MetricStream, Pensemos |
| Flujo de revisión con persona y sin autovalidación (Control Interno valida o devuelve; nadie valida lo que él mismo envió) | `docs/datic/FUNCIONALIDADES.md:144`, `:148` (cita `supabase/40_suscribir_y_autovalidacion.sql:259-272`) | Optro («nada se aprueba sin una persona»), ServiceNow |
| Formatos oficiales: PM_01 CGSC y formularios 14 y 14.1 de la CGR, con importación desde Excel y desde el PDF del informe | `frontend/src/dominio/planes-exportar.ts:477-478`, `:556`; `supabase/13_planes_mejoramiento.sql:21`; `docs/datic/FUNCIONALIDADES.md:142` | Ninguno de los revisados lo documenta |
| Plazos con días hábiles y festivos colombianos (Ley Emiliani) y reglas de la Res. CGSC (15 días, prórrogas) | `frontend/src/dominio/dias-habiles.ts:1-3`; `frontend/src/dominio/planes-norma.ts:23-26` | Ninguno de los revisados lo documenta |
| Requerimientos de los entes con semáforo, escalamiento y oficio de respuesta en la plantilla de la dependencia | `supabase/01_schema.sql:89-137`; `docs/datic/FUNCIONALIDADES.md:96-99` | Sin equivalente documentado |
| Indicadores: cumplimiento y avance (CPM y AP del 14.1), calificación CGSC, evaluación de la Contraloría, cumplimiento por secretaría | `frontend/src/dominio/planes.ts:372-373`; `docs/datic/FUNCIONALIDADES.md:128`, `:150-152`, `:162-163` | Tableros de Pensemos y MetricStream |
| Evidencias con huella SHA-256 y archivo documental por plan | `supabase/20_norma_cgsc_y_memoria.sql:172-189` | Evidencias adjuntas de MetricStream |
| Bitácora inalterable encadenada con SHA-256 y verificación de la cadena | `supabase/01_schema.sql:153`; `docs/datic/FUNCIONALIDADES.md:170` | Trazabilidad de todos (la cadena verificable va más allá de lo que documentan) |
| Permisos en la base (RLS), no en la pantalla; verificación en dos pasos (MFA) obligatoria para el administrador | `docs/datic/FUNCIONALIDADES.md:17-20`, `:39-41` | Controles de confidencialidad de MetricStream |
| Papelera con restauración de lo borrado junto | `supabase/20_norma_cgsc_y_memoria.sql:257`; `docs/datic/FUNCIONALIDADES.md:159` | No documentado en los revisados |
| Copias diarias (14 conservadas) más copia externa cifrada semanal | `docs/datic/FUNCIONALIDADES.md:292`, `:305` | Respaldo del proveedor en productos SaaS |
| PWA instalable con trabajo parcial sin conexión (service worker) | `frontend/src/app/arranque.ts:16-28` | App sin conexión de MetricStream (la de ellos sincroniza escrituras; la nuestra no) |
| Backend con capas, contrato OpenAPI, rol sin privilegios, registros JSON, `/salud` y `/salud/lista`, contenedor | `backend/openapi.json` (ruta `/salud`, línea 10657); `backend/Dockerfile`; `docs/backend/REVISION_SENIOR_8DIC.md:30-38` | Arquitectura profesional |
| Integración continua con comprobaciones obligatorias, pruebas en dos zonas horarias, prueba de carga en Actions | `.github/workflows/` (10 flujos: `backend.yml`, `backend-carga.yml`, `backend-prueba-real.yml`, `frontend.yml`, `pruebas.yml`, `publicar.yml`, `copia-externa.yml`, `mantener-activo.yml`, `secretos.yml`, `vulnerabilidades.yml`) | Práctica de ingeniería de un producto comercial |
| Documentos de gobierno: activos, matriz de riesgos, continuidad, incidentes, cambios, cuentas, registros, terceros, uso de IA (como **propuestas** para DATIC) | `docs/datic/GOBIERNO_Y_OPERACION.md:18`, `:41`, `:65`, `:114`, `:133`, `:160`, `:235`, `:271`, `:289` | Lo que pide el MSPI (Res. 500 de 2021) |

---

## 4. Brechas priorizadas

Cómo leer la tabla:

- **Estado**: **Existe parcial**, **Planeado** (con la fuente que lo planea) o **NUEVO** (nadie lo había planeado en el
  repositorio).
- **Esfuerzo** (estimado): bajo ≤ 2 días, medio 3-10 días, alto > 10 días.
- **Decide**: quién debe decidir antes de construir.

### 4.1 Imprescindibles

| # | Brecha | Por qué | Estado | Esfuerzo | Decide | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| I-1 | Producción en el plan gratuito de Supabase: sin acuerdo de servicio ni copias del proveedor | Continuidad (MSPI); de esto dependen el monitoreo y las contraseñas filtradas | Planeado (F-1, L-03), para la cita del 11-dic | Medio-alto según la opción | DATIC | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:49` |
| I-2 | Recuperación completa en otro servidor nunca ensayada; tiempo máximo de recuperación (RTO) sin acordar; las cuentas (`auth.users`) no van en la copia | Pérdida de datos y de las identidades de los autores | Planeado (L-05, L-06 plantillas sin respaldo) | Medio | DATIC | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:51-52` |
| I-3 | Ley 1581: aviso de privacidad construido en la 3.0, con correo provisional; sin política aplicada ni canal para los titulares | Obligación legal (Decreto 1377, arts. 13-15) | **En revisión:** los siete borradores están en `docs/datic/ley1581/`; el aviso ya está construido en la 3.0 (L-04) | Bajo para el aviso; el resto fuera del código | DATIC | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:50` |
| I-4 | **Inscribir la base en el RNBD**. El repositorio lo tiene como «P4 por verificar» y como «Media»; el Decreto 090 de 2018 lo extiende a las entidades públicas | Obligación legal | **Ficha en borrador** (`docs/datic/ley1581/FICHA_RNBD.md`); falta la inscripción | Bajo (trámite) | DATIC | `docs/datic/SEGURIDAD.md:689`; https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=85039 |
| I-5 | **Régimen SIMEJORA de la CGR**. Las reglas de plazos de la app son las de la Contraloría de Cali (art. 15 y Res. 24.043: `frontend/src/dominio/planes-norma.ts:23-26`, `:235`). Para planes CGR no hay: ventana de reporte entre los días hábiles 15 y 20 de julio y de enero; prórroga de hasta 10 días hábiles por fuerza mayor; prórroga **automática** si la CGR no responde en 3 días. La app ya nombra SIRECI, SIMEJORA y la REG-ORG-0073 en la exportación F14 («Hoja de trabajo para SIRECI», `planes-exportar.ts:547-553` de 45db595), pero no calcula esos plazos | Rendir mal ante la CGR; el alcalde distrital suscribe (art. 65) | Parcial: textos y exportación hechos; **las reglas de plazos CGR son NUEVAS** | Medio | Control Interno | https://cancilleria.gov.co/normograma/compilacion/docs/resolucion_contraloria_reg0073_2026.htm |
| I-6 | La 3.0 pide el histórico completo, aunque el backend ya permite pedirlo por partes; el directorio no se pagina. Con 10 veces el volumen de hoy y 240 usuarios cumple (p95 de 0,546 s); con 100 veces, el histórico completo no | Rendimiento y crecimiento (meta: 240 usuarios en menos de 2 s) | Parcial: script 49 en producción (`docs/backend/SCRIPT_49.md`); histórico por partes y lectura condicional, hechos en el backend (`docs/backend/RENDIMIENTO_X100.md` §5 y §6) (L-14) | Medio | Equipo | `docs/backend/PRUEBA_CARGA_B44.md` §8.2b |
| I-7 | Registrar quién suscribió el plan | Ley 87, art. 12, parágrafo; REG-ORG-0073, art. 65 | **Hecho:** scripts 43 y 51 en producción (dos firmas del PM_01 y PDF firmado; `docs/backend/SCRIPT_51.md`); falta un caso real | Bajo | Decidido (D1) | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:66` |
| I-8 | Correo automático apagado: el resumen semanal y el aviso diario no envían; los escalamientos se mandan a mano | Sin aviso no hay seguimiento oportuno; todos los productos tienen alertas automáticas | Planeado (L-11; falta la cuenta SMTP) | Bajo, tras recibir la cuenta | DATIC | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:62` |

### 4.2 Importantes

| # | Brecha | Por qué | Estado | Esfuerzo | Decide | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| M-1 | Métricas y alertas a una persona: falla de la copia, errores repetidos, cadena rota, saturación de conexiones | MSPI; operación profesional | Planeado (RS-5, AD-10, L-17, B-53) | Medio | DATIC (canal) | `docs/backend/REVISION_SENIOR_8DIC.md:161-170`; `docs/backend/PLAN_CONSTRUCCION.md:313` |
| M-2 | **Prórroga o ampliación del plazo de un requerimiento** concedida por el ente: `requerimientos` no tiene columna para eso; solo hay prórrogas en planes | Pasa en la práctica; sin ella el semáforo marca «vencido» algo que tiene plazo nuevo | **NUEVO** (por confirmar con los enlaces que ocurre) | Bajo-medio (script nuevo y pantalla) | Control Interno, Erika | `supabase/01_schema.sql:89-116`; búsqueda de «prorroga» en `supabase/01-12`: 0 resultados |
| M-3 | **Un requerimiento solo tiene una dependencia** (`dependencia_id` único) y una sola respuesta: no hay co-responsables, traslado entre dependencias ni respuestas parciales | En los productos, un hallazgo o tarea se asigna a varios responsables; los entes piden a veces a varias dependencias | **NUEVO** | Medio-alto (toca RLS y semáforo) | Control Interno, Erika | `supabase/01_schema.sql:94`, `:99-101` |
| M-4 | **Tipo de actuación del requerimiento** (solicitud de información, auditoría, indagación, etc.): la tabla no lo tiene. Solo el tema se deduce por palabras | Mejores filtros e indicadores por tipo de ente y de actuación | **NUEVO** | Bajo | Control Interno | `supabase/01_schema.sql:89-105`; `docs/datic/FUNCIONALIDADES.md:129` |
| M-5 | **Plazo máximo de 6 meses por acción** (CGSC): la app avisa cuando la fecha de terminación supera el plazo, pero no pide ni guarda la justificación | Norma de la Contraloría de Cali; evita devoluciones | **NUEVO** como registro de la justificación (la norma admite excepciones) | Bajo | Control Interno (excepciones) | `frontend/src/dominio/planes.ts:522` de 45db595; publicación de la Alcaldía (§2) |
| M-6 | **Reincidencia**: no hay forma de ver si un hallazgo se repite entre auditorías o si su causa ya tuvo una acción calificada «no efectiva» | La CGR califica la efectividad (REG-ORG-0073, art. 75); MetricStream y Optro detectan duplicados | **NUEVO** (búsqueda de «reincid» sin resultados) | Medio | Control Interno | `frontend/src/dominio/planes.ts:125` (efectividad ya guardada, materia prima) |
| M-7 | Gestión documental según la TRD: `archivo_documentos` no lleva serie ni subserie, tiempo de retención ni índice electrónico; tampoco hay retención por antigüedad | Ley 594, art. 24; Acuerdo AGN 001 de 2024, arts. 4.3.2.2 y 5.2 | Parcial: propuesta de retención en borrador (`docs/datic/ley1581/RETENCION_TRD.md`, L-47); **metadatos de TRD e índice: NUEVO** | Medio | Gestión Documental, DATIC | `supabase/20_norma_cgsc_y_memoria.sql:172-189`; `docs/datic/LIMITACIONES_Y_PENDIENTES.md:106` |
| M-8 | Accesibilidad WCAG 2.1 AA sin medir (hay `aria-` en 32 archivos de `frontend/src`, pero no hay herramienta ni informe) | Res. MinTIC 1519 de 2020, art. 3 | Planeado (L-49, D-10) | Medio | Equipo | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:108` |
| M-9 | Cabeceras de seguridad (CSP) en la 3.0, cobertura de pruebas y recorrido E2E de la 3.0 | ISO 27001 y MSPI; calidad | Parcial: **hecha** la revisión de dependencias y secretos en CI (`.github/dependabot.yml`, `vulnerabilidades.yml`, `secretos.yml`); pendientes CSP (PR #168), L-22 y L-23 | Medio | Equipo | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:59`, `:61`, `:81-82` |
| M-10 | Cifrado del celular; autenticación del cifrado de la copia externa | Ley 1581, seguridad | Parcial: **copias de Supabase cifradas** desde el 11-dic-2026; la externa pasa a cifrado autenticado (L-21); el celular: script 42 ejecutado en modo compatible; falta retirar la columna en claro (C6, L-09) | Medio | Erika (decisión de C5 y C6) | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:60`, `:72` |
| M-11 | Auditoría de `config` y de las descargas de archivos | Trazabilidad completa | **Hecho:** scripts 52 y 53 en producción y la 3.0 registra cada descarga (L-25, L-26); falta comprobarlo con una descarga real | Bajo-medio | — | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:84-85` |
| M-12 | **Bandeja única de avisos por usuario** (lo que me toca hoy, lo que vence, lo que me devolvieron, de todos los módulos). Hoy hay piezas separadas: alertas de requerimientos, «Mis acciones de mejora» para la dependencia y la bandeja de Control Interno en Planes (`frontend/src/features/planes/PantallaPlanes.tsx:1158` de 45db595) | Los productos tienen tareas y notificaciones por rol (Optro, Daruma según la ficha) | **NUEVO** (complementa I-8) | Medio | Erika | `frontend/src/dominio/menu.ts:108` |
| M-13 | Brechas de norma pendientes en Planes: cerrar el plan sin requisito (B7), la dependencia no puede proponer prórroga (B9), nota «no aprueba ni refrenda» (D2) | Ley 87, art. 12 | Planeado (L-42) | Bajo-medio | Erika, Control Interno | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:101` |
| M-14 | Exportar requerimientos e histórico a `.xlsx` (hoy CSV) | Uso diario; los entes y Control Interno trabajan en Excel | Planeado (L-50) | Bajo | Usuarios | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:109` |
| M-15 | Cuentas de GitHub y Supabase a nombre de una persona | Continuidad | Planeado (L-58) | Bajo | DATIC | `docs/datic/LIMITACIONES_Y_PENDIENTES.md:74` |

### 4.3 Deseables

| # | Brecha | Por qué | Estado | Esfuerzo | Decide | Fuente |
| --- | --- | --- | --- | --- | --- | --- |
| D-1 | **Ingreso con la cuenta institucional (SSO)** y alta y baja automática de usuarios desde el directorio de la Alcaldía | Optro ofrece SCIM; menos contraseñas que administrar; bajas a tiempo | **NUEVO** (búsqueda de «azure|saml|ldap|oidc|sso» en `frontend/src` y `backend/src`: 0 resultados); la sesión propia está planeada (B-59b) | Medio-alto | DATIC (qué directorio usa la Alcaldía: por verificar) | `docs/backend/PLAN_CONSTRUCCION.md:322` |
| D-2 | **Conexión con ORFEO**: hoy el radicado se escribe a mano y solo se valida su forma | Evita errores de digitación; trazabilidad entre sistemas | **NUEVO** (búsqueda de «orfeo.*api» sin resultados); depende de que ORFEO tenga una API (**por verificar**) | Alto | DATIC | `supabase/01_schema.sql:110-116` |
| D-3 | **Carga a SIMEJORA y al SIA Contralorías**: hoy solo se exporta el formato y se anota la fecha de cargue en el SIA | Menos digitación doble | **NUEVO**; no se encontró una API pública de esos sistemas (**por verificar**) | Por verificar | Control Interno, DATIC | `docs/datic/FUNCIONALIDADES.md:145`, `:157` |
| D-4 | **IA** que sugiera acciones a partir de la causa, detecte hallazgos parecidos o resuma el informe (siempre revisada por una persona) | Optro y MetricStream lo ofrecen | **NUEVO** en la app; hay plantillas de acciones (`frontend/src/dominio/planes-plantillas.ts:37-38`); el uso de IA tiene su sección de gobierno | Medio | Erika, DATIC | `docs/datic/GOBIERNO_Y_OPERACION.md:289` |
| D-5 | **Vínculo con el mapa de riesgos** (MIPG): ligar el hallazgo o la causa al riesgo institucional | ISOTools, Pensemos, MetricStream y ServiceNow lo hacen | **NUEVO**. Si los riesgos viven en Daruma, conviene **integrar, no duplicar** | Medio | Control Interno, Planeación | Ficha de Daruma (§1) |
| D-6 | **Publicación para Transparencia**: generar el paquete de planes e informes para la sección de la página web | Ley 1712, art. 11, lit. e | **NUEVO** | Bajo-medio | Comunicaciones, DATIC | §2 |
| D-7 | **Trabajo sin conexión con sincronización** de avances (hoy el service worker sirve la app, pero no guarda escrituras pendientes) | MetricStream lo ofrece | **NUEVO** | Alto | Erika | `frontend/src/app/arranque.ts:16-28` |
| D-8 | **Calendario** (.ics o integración) con los vencimientos de requerimientos y acciones | Recordatorio en la agenda de cada responsable | **NUEVO** (búsqueda de «.ics» sin resultados) | Bajo | Erika | — |
| D-9 | Tablero ejecutivo de tendencias entre vigencias (hallazgos por ente, por causa, efectividad histórica) | Tableros ejecutivos de MetricStream y Pensemos | Parcial: ya hay informe, cumplimiento y cruces (`docs/datic/FUNCIONALIDADES.md:108-130`) | Medio | Erika | — |
| D-10 | Firma electrónica dentro de la app (del oficio o del acta de suscripción) | Ley 527 y Decreto 2364 la permiten; hoy el oficio se firma y radica en ORFEO | **NUEVO**. Probablemente **no hace falta** si ORFEO ya firma (**por verificar**) | Alto | DATIC | `frontend/src/dominio/oficio-respuesta.ts:159-160` |

### 4.4 Lo que NO conviene copiar de los productos grandes

- **Auditoría interna completa** (programa anual de auditoría, papeles de trabajo, universo auditable), como TeamMate+,
  MetricStream o ServiceNow. Es otro proceso de Control Interno, y la Alcaldía ya tiene Daruma con módulo de auditorías
  según la ficha citada. Duplicarlo crearía dos fuentes de verdad.
- **Gestión documental institucional completa** (SGDEA). Le corresponde a ORFEO y a Archivo. La app debe entregar
  metadatos e índice (M-7), no reemplazarlos.
- Recomendación: presentar Control de Entes como **especializado en contralorías y requerimientos, complementario a
  Daruma**.

---

## 5. Resumen de lo NUEVO (no estaba planeado en el repositorio)

| # | Brecha nueva | Prioridad propuesta |
| --- | --- | --- |
| I-4 | RNBD (hoy con ficha en borrador) | Imprescindible |
| I-5 | Reglas de plazos y prórroga automática de SIMEJORA (CGR) | Imprescindible |
| M-2 | Prórroga del plazo de un requerimiento | Importante |
| M-3 | Varias dependencias o respuestas parciales en un requerimiento | Importante |
| M-4 | Tipo de actuación del requerimiento | Importante |
| M-5 | Pedir la justificación cuando una acción pasa de 6 meses | Importante |
| M-6 | Reincidencia de hallazgos | Importante |
| M-7 | Metadatos de TRD e índice electrónico | Importante |
| M-12 | Bandeja única de avisos por usuario | Importante |
| D-1 a D-10 | Las 10 deseables (salvo B-59b, que ya existe) | Deseable |

Antes de construir cualquiera de estas: confirmar con Control Interno y con los enlaces que la necesidad es real (M-2,
M-3 y M-4 salen de la comparación, no de una queja de los usuarios).

---

## 6. Por verificar

1. Texto completo de la Res. CGSC 1000.30.00.24.043 de 2024: el plazo de 6 meses y los 15 días se tomaron de una
   publicación de la Alcaldía, no de la resolución.
2. Si la CGR ya audita a la Alcaldía con planes en SIMEJORA y qué columnas exige su formato. La REG-ORG-0073 no lista
   los campos.
3. Guía de Función Pública de nov-2025 sobre planes de mejoramiento (MECI): el PDF no se pudo leer.
4. Preguntas del FURAG sobre planes de mejoramiento.
5. Funciones de Daruma y de TeamMate+ en fuente del fabricante: sus sitios respondieron 403.
6. Si ORFEO, el SIA Contralorías y SIMEJORA tienen una API o un mecanismo de carga masiva (D-2, D-3).
7. Qué directorio de usuarios usa la Alcaldía (para D-1).
8. Si ORFEO ya firma electrónicamente los oficios (D-10).
9. Si es frecuente que un ente amplíe el plazo de un requerimiento o lo dirija a varias dependencias (M-2, M-3).
10. Que el Decreto 1377 de 2013 esté compilado en el Decreto 1074 de 2015 (la página leída solo menciona el 1081 de 2015).
11. Fechas de cumplimiento de accesibilidad de la Res. 1519 de 2020: el texto se contradice (arts. 3 y 8).
12. Si el Decreto 767 de 2022 incluye expresamente a los distritos.

## 7. Fuentes que fallaron

- **Error 403:** `darumasoftware.com`, `intranet.cali.gov.co` (presentación de Daruma), `wolterskluwer.com`
  (TeamMate+) y `servicenow.com/products/audit-management.html`.
- **Sin conexión:** `daruma.co`.
- **PDF sin texto legible:** folletos de Daruma y anexo de planes de Función Pública.
- **No se puede afirmar nada** de lo que solo se vio en resultados de búsqueda (SOC 2 y FedRAMP de Optro, TeamMate+,
  Kawak, AudiSoft).
