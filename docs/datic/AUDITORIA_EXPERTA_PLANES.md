# Auditoría experta del módulo de Planes de mejoramiento

**Validada con correcciones el 16-dic-2026** por otro agente: comprobó el estado de los hallazgos en `main` 45db595 y
contrastó las normas N1 (arts. 65, 68 y 72 a 76) y N5 (parte resolutiva); N2, N3 y N4 no las volvió a leer. Las brechas de la base A-1, A-2, A-3, M-1, M-2, B-1 y B-2 las reprodujo en PGlite
el script 50 (`docs/backend/SCRIPT_50.md` §1). La auditoría describe el módulo como estaba en `main` 2505b7b; lo que sigue
abierto hoy está en esta tabla, que **manda sobre el resto del documento**.

## Estado al 16-dic-2026

| Hallazgo | Estado | Dónde se comprueba |
|---|---|---|
| A-1 dependencia del hallazgo | **Parcial.** La base solo deja cambiarla a Control Interno o al Super administrador, en borrador o devuelto. **Sigue sin haber pantalla ni campo en el backend para asignarla** | `supabase/50_integridad_planes.sql`; `VentanaHallazgo` en `frontend/src/features/planes/Formularios.tsx:460-469`; `HallazgoNuevo` y `HallazgoCambios` en `esquemas_escritura.py:104-135` |
| A-2, A-3, M-1, M-2, B-1, B-2 | **Cerrados** en la base (script 50, en producción) | `docs/backend/EJECUCION_SCRIPT_50.md` |
| M-3 la dependencia no ve prórrogas ni informes | Abierto | `20:103-104`, `20:240-241` (el 49 cambió solo la forma de la regla) |
| M-4 cerrar el plan sin requisito | Abierto | Selector «Estado» en `Formularios.tsx:308-317`; L-42 de `LIMITACIONES_Y_PENDIENTES.md` |
| M-5 anotar el SIA antes de suscribir | Abierto | `28:323-342`; `Formulacion.tsx:110-115` |
| M-6 reglas de la CGR | **Parcial.** El F14 ya se exporta como «Hoja de trabajo para SIRECI», sin firmas. Faltan los plazos de la CGR y separar las prórrogas por formato | `planes-exportar.ts:547-553`; `44:93-127` |
| M-7 calificación de Control Interno en el PM_01 | Abierto: al exportar con avance se llena con `calificacionAccion` | `planes-exportar.ts:230-233` |
| M-8 varias dependencias por hallazgo | Abierto (decisión de Control Interno) | `18:11` |
| M-9 textos | **Parcial.** El botón dice «Registrar la suscripción» y la ventana aclara que Control Interno no aprueba ni refrenda. Falta esa nota en «Validado» y corregir la fila P5 de la matriz | `Oficio.tsx:251`; `formulacion.ts:30-34`; `MATRIZ_PERMISOS_ROLES.md:142` |
| B-3 justificar más de 6 meses | Abierto | — |
| B-4 fecha de suscripción en formulación | **Parcial.** La 3.0 ya no la muestra en formulación (PR #163); la columna sigue siendo obligatoria | `13:36` |
| B-5 mostrar «texto corregido» | Abierto | — |
| P-5 quién firma | **Reemplazada.** El PM_01 lleva **dos** firmas: el Alcalde (representante legal) y el ordenador del gasto; la dependencia carga el PDF firmado y Control Interno registra. La CGR: solo el representante legal | `docs/backend/SCRIPT_51.md` |

**Numeración:** los números 51, 52 y 53 ya se usaron para otra cosa (dos firmas, auditoría de Configuración y registro de
descargas). Donde las secciones 6 y 7 dicen «script 51» (ciclo del plan) o «script 52» (hallazgos compartidos), léase «un
script nuevo con el siguiente número libre». El plan de la sección 7 es una **propuesta**: las tareas 1 y 3 están hechas (la 3,
con las dos firmas del 51).

---

Fecha: 8-dic-2026. Rama `docs/auditoria-experta-planes`, desde `origin/main` 2505b7b. Autor: agente auditor (perfil:
auditor de la CGR y de una contraloría territorial, jefe de Control Interno de una alcaldía, lector de código).
Alcance: SOLO lectura y propuestas. No se tocó Supabase, ni código, ni datos.

Convenciones: `NN:a-b` = `supabase/NN_*.sql`, líneas a-b, leídas en esta tarea sobre 2505b7b. «43» = rama abierta
`origin/feat/script-43-registrar-suscripcion` (f4ac179; ya está en `main`). Roles: **A** Super administrador,
**L** Alcalde/Despacho, **C** Control Interno, **D** dependencia (secretario y enlace: en planes tienen exactamente los
mismos permisos). «Por verificar» = no se pudo comprobar en la fuente.

---

## 0. Fuentes normativas leídas hoy (8-dic-2026)

| Ref. | Norma | Qué se leyó | Estado de la lectura |
|---|---|---|---|
| N1 | CGR, Res. Reglamentaria Orgánica **REG-ORG-0073 de 2026** (Diario Oficial 53.383 del 30-ene-2026) | Arts. 7, 64 a 79 | Texto literal. https://normograma.mintic.gov.co/mintic/compilacion/docs/resolucion_contraloria_reg0073_2026.htm (compilación del MinTIC, no el Diario Oficial) |
| N2 | Contraloría General de Santiago de Cali (CGSC), Res. Reglamentaria **1000.30.00.24.043 del 17-jun-2024** | Solo la reseña de la Alcaldía | **Texto oficial NO leído**: www.contraloriacali.gov.co rechazó la conexión (certificado TLS no verificable, 3 intentos). Reseña: https://www.cali.gov.co/salud/publicaciones/191352/ (18-feb-2026, Departamento Administrativo de Control Interno; fuente secundaria) |
| N3 | **Ley 87 de 1993**, art. 12, parágrafo | Texto literal | https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=300 |
| N4 | **Decreto Ley 403 de 2020**, art. 81, lit. c | Texto literal | https://cancilleria.gov.co/sites/default/files/Normograma/docs/decreto_0403_2020.htm (en Función Pública, i=111608, la página dice «No disponible») |
| N5 | Corte Constitucional, **Sentencia C-209 de 2023** (7-jun-2023) | Parte resolutiva | Texto literal. https://www.corteconstitucional.gov.co/relatoria/2023/C-209-23.htm |
| N6 | SIMEJORA / SIRECI (CGR) | Intento de leer la guía | **No leído**: www.contraloria.gov.co responde HTTP 403 a clientes automatizados (4 páginas, 8-dic-2026). Campos de SIMEJORA: por verificar |

Lo que dicen, en lo que importa al módulo:

- **N1, CGR (REG-ORG-0073).**
  - Art. 64: el plan son las acciones «correctivas y/o preventivas» para subsanar «las causas administrativas que dieron
    origen a los hallazgos».
  - Art. 65: «Son responsables de suscribir el plan de mejoramiento los jefes de entidades del orden nacional, los
    representantes legales de los sujetos de vigilancia y control fiscal…, así como los gobernadores, alcaldes
    distritales y municipales…».
  - Art. 66: el contenido es lo que se registra en el módulo **SIMEJORA - SIRECI**. La resolución **no enumera campos** y
    **no menciona** los Formularios 14 ni 14.1.
  - Art. 67: el periodo de ejecución es el «que adopte el sujeto» (no fija plazo máximo de las acciones).
  - Art. 68: el plazo de suscripción es el que fije el informe, en días, «a partir de la fecha efectiva del recibo del
    informe»; parágrafo transitorio: SIMEJORA opera «a partir del segundo semestre de la vigencia 2026»; los planes de
    2025 y anteriores siguen en STORM-SIRECI.
  - Art. 71: reporta el avance «el representante legal de la entidad que ha suscrito el Plan de Mejoramiento»;
    **parágrafo**: las Oficinas de Control Interno «deberán hacer seguimiento a los planes suscritos y sus respectivos
    avances en el cumplimiento de las acciones, y los registros soportes de estos».
  - Art. 72: avances semestrales «con corte al treinta (30) de junio y al treinta y uno (31) de diciembre».
  - Art. 73: fecha límite «entre el quince (15) día hábil y el veinte (20) día hábil del mes de julio y los
    correspondientes en el mes de enero».
  - Art. 74: suscripción y reporte «exclusivamente a través del módulo SIMEJORA del SIRECI» (los planes firmados antes
    siguen en STORM hasta terminar).
  - Art. 75: la CGR «emitirá un concepto o calificación sobre la efectividad del Plan de Mejoramiento» (sin escala ni
    porcentajes en la resolución).
  - Art. 76: prórrogas **por fuerza mayor o caso fortuito**, pedidas «únicamente a través del SIRECI», con no menos de
    5 días hábiles antes del vencimiento; las resuelve el contralor delegado en 3 días hábiles, por «un máximo de diez
    (10) días hábiles»; si no se pronuncia, «el SIRECI automáticamente otorgará la prórroga». Regula prórrogas de la
    **rendición** (suscripción y reportes), no modificaciones de acciones: la resolución **no regula** modificar el plan.
  - Art. 77: sanciones = remisión a la normativa vigente. Art. 79: «subroga la Resolución Reglamentaria Orgánica número
    0066 de 2024».
- **N2, CGSC (solo reseña de la Alcaldía, por verificar contra el texto oficial).** «El plazo de 15 días hábiles,
  contados desde la radicación del informe final, para presentar el respectivo plan»; «El término máximo de seis meses
  para ejecutar acciones correctivas, salvo situaciones excepcionales debidamente justificadas ante el órgano de
  control»; registrar planes y avances en el sistema de rendición «mediante el Formato PM_01 CGSC»; informes semestrales
  «(posteriores al 30 de junio y 31 de diciembre)»; Control Interno debe «verificar que las acciones propuestas eliminen
  las causas que originaron los hallazgos, con el correspondiente análisis técnico documentado»; plataformas «SIRECI y SIA
  Contralorías». La reseña **no** dice quién suscribe, los campos del PM_01, la escala de calificación ni las reglas de
  prórroga. Lo que el repositorio resume de la 24.043 (`docs/PLANES_DE_MEJORAMIENTO.md:110-126`: calificación 0 o 2,
  20 %/80 %, «Cumple» desde 80, prórrogas arts. 15 y 16, nuevo plan con el 30 % del tiempo) queda **por verificar**.
- **N3, Ley 87 de 1993, art. 12, parágrafo**: «En ningún caso, podrá el asesor, coordinador, auditor interno o quien haga
  sus veces, participar en los procedimientos administrativos de la entidad a través de autorizaciones y
  refrendaciones.» (Función Pública dice «y»; `MATRIZ_PERMISOS_ROLES.md:191` lo cita con «o» desde otra compilación:
  diferencia de una palabra, sin efecto de fondo.)
- **N4, Decreto Ley 403 de 2020, art. 81 — INEXEQUIBLE (Sentencia C-209 de 2023).** La compilación marca el art. 81
  «DE LAS CONDUCTAS SANCIONABLES. <Artículo INEXEQUIBLE>» (también los arts. 78, 79, 80 y 82; el art. 83 no lleva marca en
  el encabezado: su numeral 1 «<Numeral INEXEQUIBLE> Multa.» y su numeral 2 «<Numeral CONDICIONALMENTE EXEQUIBLE>
  Suspensión.»). La compilación no muestra el texto de la nota de vigencia (solo el enlace «Jurisprudencia Vigencia»).
  **Fuente que decide (N5):** Corte Constitucional, **Sentencia C-209 de 2023**, 7 de junio de 2023, expediente D-14857,
  M. P. Paola Andrea Meneses Mosquera, https://www.corteconstitucional.gov.co/relatoria/2023/C-209-23.htm. Resuelve:
  PRIMERO «Declarar la INEXEQUIBILIDAD de los artículos 78, 79, 80, 81, 82, 85, 86, 87 y 88 del Decreto Ley 403 de 2020.»;
  SEGUNDO exequibilidad condicionada de los arts. 83 y 84 «en el entendido de que la sanción de suspensión únicamente
  podrá aplicarse por la Contraloría General de la República» (y no por la Auditoría General), con los numerales primeros
  de ambos artículos inexequibles; TERCERO revive los arts. 99 a 104 de la Ley 42 de 1993 y el segundo parágrafo del art.
  114 de la Ley 1474 de 2011. La parte resolutiva no fija ni difiere efectos (fecha de efectos: por verificar). Por eso el
  lit. c del art. 81 («Omitir adelantar las acciones tendientes a subsanar las deficiencias asociadas a la gestión fiscal
  previamente señaladas por los órganos de control fiscal») **no rige**; el régimen sancionatorio aplicable es el de los
  arts. 99 a 104 de la Ley 42 de 1993 (revividos) y N1 art. 77 solo remite a «la normativa vigente». **Consecuencia
  práctica:** ningún documento, pantalla o presentación para DATIC debe citar el art. 81 del 403. Búsqueda en el
  repositorio (`grep "403 de 2020"` en .md, .ts, .tsx, .js y .sql): 0 menciones.

---

## 1. Ciclo de vida normativo y cómo lo implementa la app

### 1.1 CGR (Formulario 14 / 14.1; SIMEJORA desde el 2.º semestre de 2026)

| Paso | Norma (N1) | Cómo lo hace la app (estado · pantalla · regla de la base) | Observación del auditor |
|---|---|---|---|
| 1. Informe con hallazgos | Plazo de suscripción fijado en el informe, en días desde su recibo (art. 68) | «Importar Excel/PDF» crea plan + hallazgos (`pm_importar`, 39:270-371). Si importa la dependencia, el plan nace en `formulacion` (39:325) | No hay campo para el **plazo en días que fija el informe** ni alerta de ese vencimiento para CGR (la alerta de presentación de 15 días hábiles es solo CGSC: `frontend/src/dominio/planes-norma.ts:34-41`). **Brecha** (hallazgo M-6) |
| 2. Formulación | La define el sujeto (art. 64; Circular 15 de 2020, citada en `MATRIZ_PERMISOS_ROLES.md:197`) | D escribe causa y acciones (40:157-164; 28:244-262); envía (`pm_enviar_formulacion`, 28:266-292); C valida o devuelve (`pm_revisar_formulacion`, 40:252-282) | Correcto y alineado con la decisión de Erika. La validación previa de C es una práctica interna, no exigida por N1 (ver §3, M-9) |
| 3. Suscripción | Representante legal / alcalde distrital (art. 65), **exclusivamente en SIMEJORA** (art. 74) | Pasar a `en_ejecucion` con la guarda H1 (40:391-425); botón «Aprobar y suscribir» (`Oficio.tsx:131-141`, `:159`, `:172`); 43 agrega nombre y cargo del firmante (43:107-110) | El 43 cubre el «quién firmó». La app no puede suscribir en SIMEJORA: registra lo que ya se firmó. El texto debe decirlo (ya decidido) |
| 4. Ejecución y avances | Semestral, cortes 30-jun y 31-dic (art. 72); fecha límite entre el día hábil 15 y 20 de julio/enero (art. 73); reporta el representante legal (art. 71) | D reporta con soporte (`pm_reportar_avance`, 40:325-375 y 47:161-221); C valida (`pm_revisar_avance`, 40:285-321); informe semestral registrado por A o C (`pm_informes_avance`, 20:226-245, corte 06-30/12-31 en 20:229) | Bien el corte. **Falta** el cálculo de la ventana del día hábil 15-20 para CGR y el registro de quién transmitió en SIRECI (B4 ya conocido) |
| 5. Seguimiento de CI | Art. 71, parágrafo | Validación de avances, observación (`obs_ci`), calificación de seguimiento, verificación DACI (40:215-229; 31:13-19) | Bien. Ver M-2 (fechas y firmas puestas por el navegador) |
| 6. Prórroga | Solo fuerza mayor o caso fortuito, ≥ 5 días hábiles antes, máx. 10 días hábiles, silencio positivo a 3 días (art. 76) | `pm_prorrogas` (20:76-96) con reglas del **art. 16 de la CGSC** en `pm_resolver_prorroga` (44:93-127) sin distinguir el formato | **Brecha**: para un plan F14 la base aplicaría reglas de la CGSC. La pantalla no ofrece prórroga a CGR (`planes-norma.ts:183-194` exige `resolucion(p)`, vacía para no PM_01: 20:46-57). Hallazgo M-6 |
| 7. Evaluación | Concepto o calificación de efectividad de la CGR (art. 75) | C registra `eval_cgsc` por hallazgo (28:42-44, valores 28:57-59) y `puntaje_cgsc` del plan (28:45, 0-100 en 28:60-62) | Bien como registro. El nombre `eval_cgsc` se usa también para la CGR (solo semántico) |
| 8. Cierre | No regulado expresamente en N1 | `estado = 'cerrado'` por update directo de A o C (39:107-109), **sin requisito** | B7 ya conocido; hallazgo M-4 con propuesta |

### 1.2 CGSC (Formato PM_01; SIA Contralorías)

| Paso | Norma (N2, reseña; resto por verificar) | Cómo lo hace la app | Observación |
|---|---|---|---|
| 1. Informe final radicado | — | `fecha_radicacion_informe` (20:27); carga por A, C o D (39:281-312) | Bien |
| 2. Presentación del plan | 15 días hábiles desde la radicación del informe final | `presentacion()` (`planes-norma.ts:34-41`) con festivos; prórroga de presentación (tipo `presentacion`, 20:80) | Bien |
| 3. Formulación y análisis de causa | CI verifica que las acciones «eliminen las causas…, con el correspondiente análisis técnico documentado» | Método y causa raíz obligatorios para enviar (28:281-283); formato de Calidad MEDE01.05.02.P019.F002 (28:28-31); C valida | **Muy bien alineado** con la exigencia del análisis documentado |
| 4. Suscripción y cargue en SIA | Registro en SIA «mediante el Formato PM_01 CGSC» | «Aprobar y suscribir» + «Anotar SIA» (`pm_marcar_sia`, 28:323-342; `Formulacion.tsx:110-115`) | El SIA se puede anotar **antes** de suscribir (ni la base ni la pantalla miran el estado del plan). Hallazgo M-5 |
| 5. Plazo de acciones | Máx. 6 meses, salvo excepción justificada | Solo aviso (`frontend/src/dominio/planes.ts:490-495`); la base no lo exige | Correcto como aviso (la norma admite excepciones); falta registrar la **justificación** (B-3) |
| 6. Informes semestrales | Posteriores al 30-jun y 31-dic | `pm_informes_avance` (20:226-245); columnas 16-18 del PM_01 en la exportación | Bien |
| 7. Calificación | Por verificar (repositorio: art. 12, 0 o 2; 20 %/80 %) | `cal_cumplimiento` / `cal_efectividad` por acción (19:18-27), guarda 0/2 para la 24.043 (20:59-73), la registra **C** | Ver M-7: la exportación pone la calificación de C en la sección de evaluación de la Contraloría |
| 8. Prórroga de acción | Por verificar (repositorio: art. 16: una vez, > 50 % de la meta, ≤ 30 % del plazo, 15 días hábiles antes) | `pm_resolver_prorroga` (44:93-127); guarda de escritura directa (44:153-197) | Bien implementado una vez verificada la norma |
| 9. Acciones no efectivas | Por verificar (repositorio: nuevo plan con el 30 % del tiempo) | `plan_origen_id` (20:28) | Bien |

---

## 2. Matriz «quién hace qué» (norma · base hoy · 3.0 · backend)

Base = RLS y funciones vigentes en `main` 2505b7b. 3.0 = `frontend/src`. Backend = `backend/src/control_entes/modules/planes/api`
(el backend actúa como el usuario y la base decide: `docs/backend/DISENO_BACKEND.md:1570-1578`; sus roles por ruta son una
barrera adicional: `rutas.py:368-370`, `rutas_parte4.py:62-64`). Columna Δ: ✔ coherente; ⚠ diferencia.

| # | Acción | Norma | Base (A/L/C/D) | 3.0 | Backend | Δ |
|---|---|---|---|---|---|---|
| 1 | Ver el plan | — | A,L,C todo; D lo suyo (28:196-202, 28:218-223, 13:208-211) | Igual (`PantallaPlanes.tsx:96`) | `cualquier_rol` + RLS (`rutas.py:328-348`) | ✔ |
| 2 | Cargar el informe | Registro interno | A,C,D (39:281-312) | Importar | `_EDITAN` (`rutas_parte4.py:63`, `:72-80`) | ✔ |
| 3 | Crear hallazgo a mano | Hallazgo = texto de la Contraloría | A,C (39:110-111) | `VentanaHallazgo` sin campo de dependencia (`Formularios.tsx:377-430`) | `HallazgoNuevo` sin `dependencia_id` (`esquemas_escritura.py:101-114`) | ⚠ **A-1** |
| 4 | Asignar/reasignar la dependencia del hallazgo | La entidad (C puede apoyar) | A,C pueden por la base (`pm_hall_upd` 28:230-234; la guarda de C solo frena la causa, 40:165-171) | **No hay pantalla** | **No hay campo** (`HallazgoCambios`, `esquemas_escritura.py:117-135`) | ⚠ **A-1** |
| 5 | Cambiar el texto del hallazgo (número, descripción, causa, efecto, connotación, cuantía, plan) | Es del informe de la Contraloría | A,C siempre; **D en borrador/devuelto** (28:230-234 + 40:157-164 no limita columnas) | Solo A,C ven «Editar hallazgo» (`PantallaPlanes.tsx:1714-1730`) | PUT hall con `_FORMULA` incluye D (`rutas.py:425-434`) y admite `plan_id`, `descripcion`… | ⚠ **A-2** |
| 6 | Análisis de causa | Dependencia (sujeto) | Solo D (40:149-156, 40:157-171) | `puedeFormular` (`formulacion.ts:46-56`) | Vía PUT hall (D) | ✔ |
| 7 | Formular acciones | Dependencia | Solo D, en borrador/devuelto (28:244-262; 39:96-100; 40:192-229) | ✔ | `_FORMULA` (A y C los frena la base) | ✔ (ver A-3 y M-1) |
| 8 | Mover una acción a otro hallazgo/plan | — | **D puede** en borrador/devuelto (28:250-256; 13:129-131 solo exige mismo plan que el hallazgo) | No se ofrece | `AccionCambios` admite `plan_id`, `hallazgo_id` (`esquemas_escritura.py:167-168`) | ⚠ **A-3 (H-4)** |
| 9 | Enviar formulación a C | Dependencia | D propia; **A también** (28:275) | `puedeEnviar` (`formulacion.ts:93-97`) | `_ENVIAN` A,D (`rutas_parte4.py:64`) | ⚠ B3 conocido (decisión de Erika) |
| 10 | Validar/devolver formulación | CI hace seguimiento (N1 art. 71 par.); no aprueba (N3) | C; A respaldo; nunca lo propio (40:259-272) | ✔ | `_SUPERVISA` | ✔ (texto: B2) |
| 11 | Observación de C en una acción | Seguimiento | C,A (40:224-226) | ✔ | ✔ | ⚠ **M-1, M-2** |
| 12 | Marcar observación «atendida» | La revisa C | C,A; **D también puede** cambiar `obs_ci_estado` (40:236-240 no lo revisa) | Solo C,A (`Formularios.tsx:1098-1104`) | `obs_ci_estado` en `AccionCambios` (`:184`) | ⚠ **M-1** |
| 13 | Registrar la suscripción | Firma rep. legal/alcalde (N1 art. 65); CI no refrenda (N3) | A,C (39:107-109) con H1 (40:391-425); 43: firmante obligatorio | «Aprobar y suscribir» (`Oficio.tsx:159`, `:172`) | PUT plan `_SUPERVISA` | ⚠ texto (43 en curso) |
| 14 | Anotar cargue en SIA | Rendición del sujeto | A,C,D propia (28:323-342); **sin mirar si el plan está suscrito** | `puedeSia` igual (`Formulacion.tsx:110-115`) | `_EDITAN` | ⚠ **M-5** |
| 15 | Reportar avance | Rep. legal ante la Contraloría (art. 71); internamente la dependencia | Solo D, plan suscrito, hallazgo validado, soporte propio (40:339-367; 47:161-221) | `puedeReportar` (`planes.ts:710-711`) | Solo D (`rutas_avances_documentos.py:168`) | ✔ |
| 16 | Validar/devolver avance | Seguimiento CI | C; A respaldo; nunca lo propio (40:291-300) | `puedeRevisar` (`PantallaPlanes.tsx:1872`) | A,C (`:199`) | ✔ |
| 17 | Calificar acción (0/2) | Por verificar (CGSC) | A,C (40:224-226); guarda 0/2 (20:59-73) | «Calificar» (`PantallaPlanes.tsx:346-350`) | ✔ | ⚠ **M-7** (uso en la exportación) |
| 18 | Verificación DACI de metas | Seguimiento | A,C (31; 40:224-226) | ✔ | ✔ | ⚠ **M-2** (`daci_por` libre) |
| 19 | Registrar evaluación de la Contraloría | La emite la Contraloría (N1 art. 75) | A,C (28:84-87, 40:161-164) | `Evaluacion.tsx` | ✔ | ✔ |
| 20 | Registrar solicitud de prórroga | La entidad la pide (N1 art. 76) | A,C (20:106-108 + 44:153-197) | Botón con `edita` (`planes-norma.ts:183-194`) | `_SUPERVISA` | ⚠ B9 conocido; **M-3** (D no ve sus prórrogas) |
| 21 | Registrar respuesta de prórroga | La concede la Contraloría | A,C (44:93-127) | ✔ | ✔ | ⚠ **M-6** (reglas CGSC a todo formato) |
| 22 | Informe semestral (registro) | Rep. legal (art. 71) | A,C (20:243-245) | ✔ | ✔ | ⚠ **M-3** (D no lo ve: 20:240-241) |
| 23 | Subir documentos | — | A,C; D los suyos (20:196-197; 29:119-133) | ✔ | ✔ | ⚠ **B-1 (H-V1/H-V2)** |
| 24 | Cerrar el plan | Concepto de la Contraloría (art. 75) | A,C, **sin requisito** (39:107-109) | Selector «Estado» en «Editar plan» (`Formularios.tsx:277-278`) | PUT plan | ⚠ **M-4** (B7) |
| 25 | Borrar hallazgo / plan | — | A,C; no con avances (13:151-159; 39:112-113) | ✔ | ✔ | ✔ (queda papelera, 20:300-343) |
| 26 | Alcalde/Despacho | Firma el plan (N1 art. 65) | Solo lectura | Solo lectura | Solo lectura | ✔ (con 43 queda el nombre del firmante; ver P-5) |

---

## 3. Hallazgos priorizados

No encontré nada **crítico** (que permita a un rol ajeno ver o cambiar datos de otra dependencia de forma amplia o que
rompa la cadena de auditoría). Lo más grave son tres huecos de diseño que afectan la integridad del plan frente a la
Contraloría.

### ALTOS

**A-1 · Hallazgo sin dependencia: nadie puede formularle acciones y no hay dónde asignarla.** CONFIRMADO (hallazgo
conocido de B-36 p2, ampliado).
- Evidencia: `VentanaHallazgo` arma el objeto sin `dependencia_id` (`Formularios.tsx:400-409`); el backend tampoco lo
  acepta al crear ni al editar (`esquemas_escritura.py:101-135`). La dependencia solo crea acciones si
  `h.dependencia_id = current_dep()` (28:244-248) y solo envía si es la suya (28:275); A y C no crean acciones
  (40:192-211, 40:218-220). La importación también puede dejar hallazgos y acciones «sin asignar» y lo avisa: «Puedes
  importar así y asignarlas después» (`Importar.tsx:557`), pero **no existe** pantalla ni ruta para asignarlas
  después (búsqueda de «asign» en `features/planes`: solo `Importar.tsx`). La base sí lo permite a A y C
  (`pm_hall_upd`, 28:230-234; la guarda de C solo frena la causa, 40:165-171).
- Efecto: el plan queda bloqueado para siempre en formulación («Hallazgos sin acciones», 40:408-413) o hay que
  corregirlo por el SQL Editor.
- Aclaración documental: `MATRIZ_PERMISOS_ROLES.md` fila P5 cita «traslados 18:35-37» como «trasladar el hallazgo a
  otra dependencia», pero `pm_traslados` es el traslado a **autoridades** (disciplinaria, fiscal, penal, sancionatoria:
  18:18-19), no entre dependencias. Corregir esa fila.
- Propuesta: (1) 3.0: campo «Dependencia responsable» obligatorio en `VentanaHallazgo` (solo A y C) y opción
  «Reasignar dependencia» en la tarjeta del hallazgo mientras esté en borrador o devuelto; (2) backend: `dependencia_id`
  en `HallazgoNuevo` y `HallazgoCambios`; (3) script nuevo (propuesto **50**): la dependencia del hallazgo solo la
  cambian A o C, y solo en borrador o devuelto (con usuario y sin `pm.interno`); un hallazgo `enviado` o `validado` no
  cambia de dependencia sin devolverlo antes. Prueba que falle sin el cambio.

**A-2 · La dependencia puede reescribir el texto de la Contraloría y mover su hallazgo a otro plan.** CONFIRMADO
(amplía H-4).
- Evidencia: la política de la dependencia solo pide `dependencia_id = current_dep()` (28:230-234) y la guarda solo
  revisa el estado de la formulación y la evaluación (40:157-164): no limita columnas. Por la API (o por el backend,
  PUT hall con `_FORMULA`, `rutas.py:425-434`, y `HallazgoCambios` con `plan_id`, `numero`, `descripcion`, `causa`,
  `efecto`, `connotaciones`, `cuantia`, `macroproceso`: `esquemas_escritura.py:117-129`) la dependencia puede, en
  borrador o devuelto, cambiar el número, la descripción de la condición, la **causa que describió la Contraloría**, la
  connotación, la **cuantía del presunto detrimento** y el plan al que pertenece. La 3.0 no se lo ofrece (solo A y C ven
  «Editar hallazgo»: `PantallaPlanes.tsx:1714-1730`).
- Por qué importa: el hallazgo es un hecho del informe de auditoría; si la dependencia lo suaviza, el plan formulado ya
  no responde al hallazgo real y la Contraloría lo tendrá como inefectivo. Además una connotación fiscal o una cuantía
  cambiadas alteran los traslados y la exposición del Distrito.
- Propuesta: script 50 (mismo de A-1): lista blanca para D en `pm_hallazgos` = `causa_metodo`, `causa_raiz`,
  `causa_documento`, `causa_detalle` (y `updated_at`); cualquier otra columna → «El texto del hallazgo es el del informe de
  la Contraloría: lo corrige Control Interno». Backend: aceptar de D solo esas columnas en PUT hall (hoy la base es la
  única barrera). Para A y C, sin reabrir la decisión de Erika («corregir la descripción no obliga a revalidar»),
  proponer solo que el **cambio de `plan_id`** de un hallazgo con acciones se niegue (el plan suscrito no debe perder ni
  ganar hallazgos por un update).

**A-3 · H-4: la dependencia puede pasar su acción a otro hallazgo suyo (incluso validado) o a otro plan suyo.** CONFIRMADO
(la prueba del script 50 mostró que hacia el hallazgo de OTRA dependencia ya lo frenaba la guarda del 13).
- Evidencia: `pm_acc_upd` revisa el estado del hallazgo de ORIGEN en `using` (28:250-254), pero el `with check` solo pide
  `dependencia_id = current_dep()` (28:255-256); la única regla sobre el destino es «el hallazgo es del mismo plan que la
  acción» (13:129-131), y como la acción puede cambiar `plan_id` y `hallazgo_id` juntos, sirve cualquier hallazgo de
  cualquier plan. La guarda de la dependencia (40:230-245) no mira `hallazgo_id` ni `plan_id`. El backend admite ambos
  campos (`esquemas_escritura.py:167-168`).
- Efecto: se puede agregar una acción a un hallazgo ya validado por C (o de un plan suscrito) sin pasar por la revisión,
  o «vaciar» un hallazgo validado de otro plan.
- Propuesta: script 50: con usuario y sin `pm.interno`, `plan_id` y `hallazgo_id` de una acción no cambian para
  **ningún** rol (para corregir una acción mal ubicada: borrarla y formularla de nuevo, o C devuelve el hallazgo). Backend:
  rechazar en `AccionCambios` un `plan_id`/`hallazgo_id` distinto del actual (la 3.0 los manda iguales al editar, `Formularios.tsx:524-525`, así que no se pueden quitar sin cambiar la 3.0).

### MEDIOS

**M-1 · La dependencia puede marcar «atendida» (o borrar) la observación de Control Interno.** CONFIRMADO (nuevo).
- Evidencia: la guarda de D frena `obs_ci`, `obs_ci_at` y las calificaciones (40:236-240), pero **no** `obs_ci_estado`
  (valores `''`, `pendiente`, `atendida`: 19:24-27). En la 3.0 solo C y A marcan atendida (`Formularios.tsx:1098-1104`).
  La regla H1 cuenta las observaciones `pendiente` (40:414-417).
- Atenuante: D solo actualiza acciones de hallazgos en borrador o devuelto (28:250-254), y H1 exige además todo
  validado. Aun así, quita a C el control de cerrar su propia observación.
- Propuesta: script 50: agregar `obs_ci_estado` a la guarda de D (40:236-240).

**M-2 · H-3: fechas y firmas de Control Interno puestas por el navegador.** CONFIRMADO.
- Evidencia: `obs_ci_at` lo manda la 3.0 con `new Date().toISOString()` (`Formularios.tsx:1046`, `:1104`); la guarda de C
  y de A admite `obs_ci_at`, `daci_fecha`, `daci_por` como columnas libres (40:201-203, 40:224-226) y ningún disparador
  los fija (búsqueda en `supabase/*.sql`: solo aparecen en esas listas). El backend los acepta (`AccionCambios`,
  `esquemas_escritura.py:185`, `:188`). Una cuenta de C podría dejar la verificación DACI firmada con el nombre de otra
  persona o fechada en otro día.
- Propuesta: script 50: disparador que, con usuario, ponga `obs_ci_at := now()` al cambiar `obs_ci`/`obs_ci_estado`,
  `daci_por :=` correo de `auth.uid()` y exija `daci_fecha <= hoy_colombia()`; el backend deja de recibir `obs_ci_at` y
  `daci_por`.

**M-3 · La dependencia no ve sus prórrogas ni los informes semestrales.** CONFIRMADO (nuevo).
- Evidencia: `pm_pror_read` y `pm_inf_read` solo para A, L y C (20:103-104, 20:240-241). La 3.0 muestra la línea de
  prórroga en la acción (`PantallaPlanes.tsx:273`), que para D siempre sale vacía.
- Efecto: la dependencia no sabe si la Contraloría le concedió o negó la prórroga, ni el nuevo plazo (sí ve `fecha_fin`,
  pero no el porqué ni la `fecha_fin_original` explicada). Contradice el principio de que el plan es de la dependencia.
- Propuesta: script 50: lectura de `pm_prorrogas` para D cuando `accion_id` es de su dependencia o el plan tiene
  hallazgos suyos; lectura de `pm_informes_avance` para D de los planes que ya ve. Sin escritura (B9 sigue abierto como
  decisión).

**M-4 · Cerrar el plan no tiene requisito ni constancia.** CONFIRMADO (B7 ya conocido; propuesta concreta).
- Evidencia: `pm_planes_upd` A,C (39:107-109); la guarda H1 solo mira la entrada a ejecución (40:404); «Editar plan»
  ofrece el selector de estado (`Formularios.tsx:277-278`).
- Norma: la efectividad la conceptúa la Contraloría (N1 art. 75).
- Propuesta: función `pm_cerrar_plan(p_plan, p_radicado, p_fecha, p_motivo)` (script 50 o 51): exige todas las acciones
  con avance validado al 100 % **o** el concepto de la Contraloría registrado (`puntaje_cgsc`/`eval_cgsc` en todos los
  hallazgos) y deja radicado y fecha; disparador que niega el cambio directo a `cerrado` (mismo patrón que
  `req_cierre_guard`, 39:503-527). Pregunta a C: ¿cuál de las dos condiciones usa la Alcaldía? (P-3).

**M-5 · «Anotar SIA» antes de suscribir.** CONFIRMADO.
- Evidencia: `pm_marcar_sia` solo pide hallazgos validados (28:336); `puedeSia` igual (`Formulacion.tsx:110-115`). El
  Manual 5 dice el orden contrario: §9.1 «Aprobar y suscribir» y luego §10 «Subir al SIA y anotarlo» (p. 18-19).
- Propuesta: si C confirma que lo que se carga en el SIA es el PM_01 ya firmado (P-2), exigir `estado <> 'formulacion'`
  en `pm_marcar_sia` y en `puedeSia`.

**M-6 · Las reglas de la CGR (REG-ORG-0073) no están modeladas; las de la CGSC se aplican a todo.** CONFIRMADO.
- Evidencia: `pm_resolver_prorroga` aplica «Artículo 16» (más de la mitad de la meta, 30 % del plazo) sin mirar el
  formato (44:106-115). Para la CGR la prórroga es por fuerza mayor, de la rendición, máx. 10 días hábiles y con
  silencio positivo (N1 art. 76). No hay cálculo del plazo de suscripción del informe CGR (N1 art. 68) ni de la ventana
  día hábil 15-20 de julio/enero (N1 art. 73). La exportación arma el F14/F14.1 (`planes-exportar.ts:531-600`), pero N1
  ya no los menciona y desde el 2.º semestre de 2026 la rendición es en **SIMEJORA** (arts. 68 par. transitorio y 74):
  los planes CGR nuevos probablemente no usen ese formato (campos de SIMEJORA: **por verificar** con la CGR o con el
  instructivo de SIRECI).
- Propuesta: (1) `pm_resolver_prorroga`: rechazar el tipo `accion` en planes que no son PM_01 y, para CGR, validar
  máx. 10 días hábiles en `presentacion`/`informe`; (2) en `planes-norma.ts`, reglas por formato: CGR (plazo del informe
  en días, ventana 15-20 hábiles, SIMEJORA) y CGSC (24.043); (3) marcar el F14/F14.1 como «para planes rendidos en
  STORM» hasta conocer el formato de SIMEJORA.

**M-7 · La exportación PM_01 llena la evaluación de la Contraloría con la calificación de Control Interno.** CONFIRMADO
el comportamiento; el efecto normativo es **por verificar**.
- Evidencia: el PM_01 trae la sección «RESULTADO EVALUACIÓN PLAN DE MEJORAMIENTO», columnas «CUMPLIMIENTO 20%»,
  «EFECTIVIDAD 80%» y «ESTADO DE LA ACCIÓN (Cerrada-C / Abierta-A)» (`planes-exportar.ts:147-230`); se llenan con
  `calificacionAccion`, que usa `cal_cumplimiento`/`cal_efectividad` de C o un cumplimiento **sugerido** por la app, y
  marca «C» solo si ambos son 2 (`planes.ts:389-394`). En la base esas columnas son la «calificación de seguimiento» de
  C (28:155-156, 28:184).
- Riesgo: entregar a la Contraloría, firmado, un puntaje que parece suyo pero es la autoevaluación de C (y con valores
  sugeridos). Con N3 (C no refrenda), conviene que quede claro.
- Propuesta: opción al exportar «Incluir calificación de seguimiento de Control Interno (referencia interna)», apagada
  por defecto en el archivo para la Contraloría; si se incluye, rótulo visible. Depende de P-4.

**M-8 · Hallazgos compartidos por varias dependencias no se pueden formular entre todas.** CONFIRMADO (diseño).
- Evidencia: un hallazgo tiene una sola `dependencia_id` (18:11) y solo esa dependencia crea acciones (28:244-248) y
  envía (28:275). En los informes de la CGSC al Distrito es común que un hallazgo comprometa a dos o más secretarías
  (experiencia del auditor; **no** es una cita normativa).
- Hoy solo se resuelve si A o C importan el plan con acciones asignadas a varias dependencias (39:342-349 para A/C), pero
  después ninguna de las otras puede corregir ni agregar acciones.
- Propuesta (tras P-1): tabla `pm_hallazgo_dependencias` (hallazgo, dependencia, principal sí/no) y reglas: cada
  dependencia formula sus acciones; envía la principal cuando todas terminaron.

**M-9 · Textos y manual que contradicen decisiones ya tomadas.** CONFIRMADO.
- Manual 5 (`docs/manuales/5. Manual de Planes de mejoramiento.pdf`, texto extraído con `pdftotext`): §9, tabla de
  estados, «Validado por Control Interno — Aprobado» (p. 17); §9.1 «Aprobar y suscribir el plan» (p. 18); p. 22 «Reportar
  avance lo ven solo la dependencia y el Super administrador» (desde el 40 el Super administrador ya no reporta:
  40:339-341).
- 3.0: ayuda de «Validado» sin la nota de que no es aprobación (`formulacion.ts:28-31`; B2 conocido); «Plan aprobado y
  suscrito» (`Oficio.tsx:141`) y botones «Aprobar y suscribir» (`Oficio.tsx:159`, `:172`; `PantallaPlanes.tsx:1564`): los
  cambia la tarea del 43.
- Propuesta: con el 43, actualizar los textos y el Manual 5 (sección 2, 9, 9.1 y 12), y la fila P5 de
  `MATRIZ_PERMISOS_ROLES.md` (ver A-1).

### BAJOS

**B-1 · H-V1 y H-V2 en `archivo_documentos` (documentos de la dependencia).**
- H-V2 CONFIRMADO: la política de la dependencia solo pide `subido_por = auth.uid()`, `plan_id` no nulo y que el plan
  exista (29:119-122): `requerimiento_id` queda sin comprobar, y `plan_id` puede ser un plan que la dependencia **no ve**.
- H-V1 CONFIRMADO CON MATIZ: para leer un archivo ajeno basta registrar una fila con su `path` (29:131-133), pero
  `path` es único (20:178), así que solo sirve para objetos del depósito «archivo» que **no** tengan ya su fila (huérfanos).
  Riesgo bajo; no medí cuántos huérfanos hay (por verificar, sin tocar Supabase).
- Propuesta: en el script 50: `plan_id` visible para D (mismo criterio de `pm_planes_read`), `requerimiento_id` nulo o de
  su dependencia, y `path` que empiece por `<plan_id>/` y cuyo objeto tenga `owner = auth.uid()` (mismo patrón que el 47).

**B-2 · Importación por la dependencia: asigna hallazgos a cualquier dependencia y enlaza datos libres.** CONFIRMADO.
`pm_importar` toma `dependencia_id` del hallazgo del archivo sin comprobarlo (39:338), y `requerimiento_id` y
`plan_origen_id` tal como llegan (39:326-328). Las acciones sí se recortan a la suya (39:342-344). Propuesta: para D,
hallazgos sin dependencia o de la suya (los demás los asigna C, que ya se le pide en el mensaje de 39:309) y
`requerimiento_id`/`plan_origen_id` solo si los ve.

**B-3 · Plazo de 6 meses (CGSC) sin justificación registrada.** La regla es solo aviso (`planes.ts:490-495`), lo que es
correcto porque N2 admite excepciones «debidamente justificadas ante el órgano de control»; falta un campo de
justificación en la acción que supere el plazo, para mostrarlo a la Contraloría.

**B-4 · Plan en formulación con fecha de suscripción ficticia.** `fecha_suscripcion` es obligatoria (13:36) y la carga
por PDF pone la del informe o la de hoy (`planes-importar.ts:1068`). El 43 exige una fecha no futura al registrar la
suscripción, pero mientras tanto el plan muestra una fecha que no es de firma. Propuesta: permitir nulo mientras esté en
formulación (script con cuidado: varias pantallas leen la fecha) o rotularla «por suscribir».

**B-5 · C y A cambian el texto del hallazgo después de suscrito.** La guarda de C solo frena la causa (40:165-171) y la
de A también (40:149-156). Erika ya decidió que corregir la descripción no obliga a revalidar (no se reabre). Sugerencia
sin cambio de regla: mostrar en la tarjeta «texto corregido el … por …» cuando cambie después de la suscripción (la
auditoría ya lo guarda, 13:172-173).

### Estado de los hallazgos conocidos que pidió revisar el encargo

| Hallazgo | Estado | Dónde |
|---|---|---|
| Hallazgo a mano sin `dependencia_id` (nadie crea acciones) | **Confirmado**, ampliado a la importación y al backend | A-1 |
| H-3 `obs_ci_at` / `daci_por` del navegador | **Confirmado** | M-2 |
| H-4 mover hallazgo/acción entre planes en borrador | **Confirmado**, ampliado al texto del hallazgo | A-2, A-3 |
| H-V1 ruta ajena en `archivo_documentos` | **Confirmado con matiz** (solo objetos sin fila) | B-1 |
| H-V2 `requerimiento_id` sin comprobar | **Confirmado** (también `plan_id` no visible) | B-1 |

---

## 4. Estructura de datos frente al PM_01 (CGSC) y al F14/F14.1 (CGR)

Fuente de las columnas: cabeceras que escribe la exportación (`planes-exportar.ts:194-213` PM_01; `:495-600` F14/F14.1)
y el cuadro de `docs/PLANES_DE_MEJORAMIENTO.md:22-41`. No se pudo cotejar con la plantilla oficial de la CGSC ni con el
instructivo de SIRECI (por verificar).

| Exigencia | Dónde está | Cubre |
|---|---|---|
| PM_01 (1)-(5) entidad, actuación, tipo, fecha de suscripción, vigencia PVCFT | `pm_planes.entidad`, `ejercicio`, `tipo_ejercicio`, `fecha_suscripcion`, `vigencia_pvcft` (13:24-36) | Sí |
| PM_01 (6)-(9) n.º, condición y causa, connotación, macroproceso | `pm_hallazgos.numero`, `descripcion`, `causa`, `connotaciones`, `macroproceso` (13:47-54; 20:37) | Sí |
| PM_01 (10)-(15) acción, meta, fuente, lugar, fecha fin, responsable (nombre y cargo) | `pm_acciones.accion`, `meta`, `fuente_verificacion`, `lugar_verificacion`, `fecha_fin`, `responsable` + `dependencia_id` (13:65-76) | Sí; «nombre y cargo» va en un solo texto libre (`responsable`) |
| PM_01 (16)-(18) avance, fecha de corte, % | `pm_avances` validado → `pm_acciones.avance`, `fecha_corte` (13:77-78, 40:310-319) | Sí |
| PM_01 cumplimiento 20 % / efectividad 80 % / estado C-A | `cal_cumplimiento`, `cal_efectividad` (19:18-27); estado calculado (`planes.ts:393`) | Sí, pero ver M-7 |
| PM_01 dirección técnica responsable | `pm_planes.direccion_tecnica` (19:16) | Sí |
| PM_01 firmas (rep. legal, ordenador del gasto) | `representante_legal`, `ordenador_gasto` (13:26-27); 43: `suscrito_nombre`, `suscrito_cargo` | Sí con el 43 |
| F14 propósito, actividades, unidad, cantidad, fecha inicio, plazo en semanas, área | `proposito`, `actividad`, `unidad_medida`, `cantidad`, `fecha_inicio` (13:68-75); semanas calculadas | Sí |
| F14.1 avance físico, % avance, PLAI, PLAVI, PAAVI, observaciones | Calculados de `pm_avances` (`planes-exportar.ts:560-610`) | Sí |
| F14 correo del representante legal | No existe columna (la exportación deja «Correo electrónico:» vacío, `planes-exportar.ts:540-543`) | **Falta** (bajo) |
| Evaluación de la Contraloría por hallazgo y puntaje del plan | `eval_cgsc*` (28:42-46), `puntaje_cgsc` (28:45) | Sí |
| Prórrogas e informes semestrales | `pm_prorrogas` (20:76-96), `pm_informes_avance` (20:226-245) | Sí (CGSC); CGR ver M-6 |
| Plazo de suscripción fijado por el informe CGR (en días) | — | **Falta** (M-6) |
| Justificación de acción que supera el plazo máximo | — | **Falta** (B-3) |
| Quién transmitió el avance a SIRECI/SIA y cuándo | Solo `sia_cargado_at` del hallazgo (28:40) | **Falta** (B4 conocido) |
| Varias dependencias por hallazgo | Una sola `dependencia_id` (18:11) | **Falta** (M-8) |
| Campos de SIMEJORA (CGR desde 2.º semestre 2026) | — | **Por verificar** |

---

## 5. Lo que está muy bien (para presentar a DATIC)

1. **Separación de funciones en la base, no solo en la pantalla.** Nadie valida lo que él mismo envió o reportó, con
   comparación por id de la cuenta (40:268-272, 40:298-300); el Super administrador no formula ni reporta (40:149-156,
   40:192-211, 40:339-341). Esto materializa N3 (Control Interno no hace autorizaciones ni refrendaciones de lo que él
   mismo produce).
2. **No se suscribe nada sin revisión completa** (H1): sin acciones, con hallazgos sin acciones, con observaciones
   pendientes o con hallazgos sin validar, la base lo niega a todos los roles (40:391-425), con los mismos textos de la
   pantalla.
3. **El avance solo cambia validando un reporte** (13:136-138) y exige soporte propio: PDF de la misma cuenta en la
   carpeta del plan o radicado ORFEO (47:161-221). Cumple el «registros soportes» de N1 art. 71 parágrafo.
4. **Análisis de causa documentado** con el formato de Calidad del Distrito (28:25-31) y obligatorio para enviar
   (28:281-283): responde exactamente a lo que la reseña de la CGSC pide verificar a Control Interno.
5. **Prórrogas inalterables** una vez resueltas y registro solo por función (44:153-197); reglas del plazo en la base
   (44:106-115).
6. **Auditoría encadenada SHA-256** de todas las tablas del módulo (13:170-177; 20:111-112) y **papelera** con
   restauración (20:300-343): nada se pierde sin rastro.
7. **Guardas con huella y autopruebas en cada script** (39:47-90, 39:532-632; 40:46-84): un script no pisa una versión
   desconocida y se deshace solo si una regla no niega lo que debe.
8. **Calendario de días hábiles con festivos** (incluida la Ley 2578 de 2026, `PLANES_DE_MEJORAMIENTO.md:130-131`) para
   los plazos de la CGSC.

---

## 6. Las seis preguntas, respondidas por el auditor (decisiones listas para implementar)

Encargo de Erika (8-dic-2026, autonomía): el auditor responde las preguntas y deja la decisión lista. Regla de diseño:
lo que solo Control Interno de Cali puede confirmar queda marcado **«por confirmar con Control Interno»** y **no
bloquea**: la regla nace configurable o con el valor más seguro por defecto. Fuentes: N1 a N6 de la sección 0.

### P-1 · Hallazgos que comprometen a varias dependencias (decide M-8)

- **(a) Decisión.** Un hallazgo tiene **una dependencia principal** (la de hoy, `pm_hallazgos.dependencia_id`) y cero o
  más **corresponsables**. La principal escribe el análisis de causa (es uno solo por hallazgo) y envía la formulación a
  Control Interno. Cada corresponsable formula **sus propias acciones** (con su `dependencia_id`) y reporta sus avances.
  La principal no puede enviar mientras una corresponsable no tenga al menos una acción (o la principal no la retire).
- **(b) Fundamento.** N1 art. 64: el plan son acciones para subsanar «las causas administrativas que dieron origen a los
  hallazgos»; art. 65: lo suscribe el alcalde por **toda** la entidad. La norma no regula el reparto interno: es decisión
  de la entidad (Circular 15 de 2020, «Es del resorte del sujeto de control definir los mecanismos…», citada en
  `MATRIZ_PERMISOS_ROLES.md:197`, no releída hoy). Una sola causa raíz por hallazgo evita planes incoherentes.
- **(c) Regla.** Base (script 52, ver §7): tabla `pm_hallazgo_corresponsables (hallazgo_id, dependencia_id)`, la escriben
  A y C solo en borrador o devuelto; `pm_acc_ins`/guarda: la dependencia crea acciones si es la principal **o**
  corresponsable; `pm_hall_read`: la corresponsable ve el hallazgo; `pm_enviar_formulacion`: solo la principal y con
  cada corresponsable con ≥ 1 acción. 3.0: selector múltiple «Corresponsables» junto a «Dependencia responsable».
  Backend: mismos campos. Exportación: el PM_01 y el F14 ya salen por acción con su dependencia (sin cambio).
  **Seguro por defecto:** sin corresponsables, todo funciona como hoy.
- **(d) Por confirmar con Control Interno:** si hoy designan una principal o cada secretaría formula aparte (la regla
  aguanta ambas: sin corresponsables = hoy).

### P-2 · Orden entre suscripción y cargue en el SIA / SIRECI (decide M-5)

- **(a) Decisión.** El cargue en el SIA Contralorías (CGSC) o la transmisión en SIRECI-SIMEJORA (CGR) se anota **después**
  de registrar la suscripción: lo que se rinde es el plan firmado. Se anota **por plan** (fecha y radicado o constancia),
  y se conserva la marca por hallazgo solo como detalle.
- **(b) Fundamento.** N1 art. 74: la suscripción «se realizará exclusivamente a través del módulo SIMEJORA del SIRECI»
  (para la CGR suscribir y transmitir son el mismo acto); N2 (reseña): registrar «los planes y sus avances» en el
  sistema de rendición «mediante el Formato PM_01 CGSC» (el PM_01 lleva las firmas: `planes-exportar.ts:540-543` y la
  plantilla con «FIRMA DEL REPRESENTANTE LEGAL»). Manual 5 §9.1 → §10 ya describe ese orden.
- **(c) Regla.** Base (script 51): `pm_marcar_sia` rechaza si el plan está en `formulacion` («Primero registre la
  suscripción»); columnas nuevas en `pm_planes`: `rendicion_fecha date`, `rendicion_radicado text` (las llena una
  función nueva `pm_registrar_rendicion(plan, fecha, radicado)`, A, C o D con hallazgos en el plan; fecha no futura).
  Configuración: `config.pm_sia_antes_de_suscribir boolean default false` (si Control Interno confirma otra práctica, se
  enciende sin script). 3.0: `puedeSia` mira el estado del plan y la casilla. Backend: misma validación (la base decide).
- **(d) Por confirmar con Control Interno:** si el SIA de la CGSC acepta cargar el PM_01 antes de la firma (por defecto,
  no).

### P-3 · ¿Cuándo se cierra un plan? (decide M-4)

- **(a) Decisión.** Dos momentos distintos: (1) **«Ejecutado»** (indicador, no estado): todas las acciones con avance
  validado al 100 %; (2) **«Cerrado»** (estado): solo con el **pronunciamiento de la Contraloría** registrado: concepto o
  calificación de efectividad (`eval_cgsc` en todos los hallazgos o `puntaje_cgsc` del plan) **con su radicado y fecha**.
  Lo cierra Control Interno (registra; no decide) o el Super administrador como respaldo, con una función, nunca con un
  update directo. Si la Contraloría declara acciones no efectivas, el plan se cierra igual y se crea el nuevo plan con
  `plan_origen_id` (20:28).
- **(b) Fundamento.** N1 art. 75: la CGR «emitirá un concepto o calificación sobre la efectividad del Plan de
  Mejoramiento»; N3: Control Interno no refrenda, por eso el cierre no puede ser una decisión propia de C sino el
  registro de lo que dijo la Contraloría. CGSC: el nuevo plan por acciones con menos de 100 puntos
  (`PLANES_DE_MEJORAMIENTO.md:125`, por verificar en N2).
- **(c) Regla.** Base (script 51): función `pm_cerrar_plan(p_plan, p_radicado, p_fecha, p_observacion)` (A, C; ninguna
  acción con avance pendiente de validar; todos los hallazgos con `eval_cgsc` o el plan con `puntaje_cgsc`; radicado de 10
  a 20 dígitos o texto de constancia; fecha no futura); columnas `cierre_radicado`, `cierre_fecha`, `cierre_por`
  (las llena la función); disparador que niega el paso directo a `cerrado` con usuario y sin `pm.interno` (patrón de
  `req_cierre_guard`, 39:503-527). Reabrir (`cerrado` → `en_ejecucion`) solo por función con motivo. 3.0: botón «Registrar
  cierre» en lugar del selector de estado (`Formularios.tsx:277-278` deja de ofrecer «cerrado»); indicador «Ejecutado».
  **Seguro por defecto:** sin el pronunciamiento no se cierra.
- **(d) Por confirmar con Control Interno:** si la CGSC comunica formalmente el cierre o solo el puntaje en el informe
  siguiente (ambos caben como «constancia»).

### P-4 · Columnas de evaluación del PM_01 (decide M-7)

- **(a) Decisión.** En el PM_01 **que se entrega a la Contraloría**, las columnas «CUMPLIMIENTO 20%», «EFECTIVIDAD 80%»,
  «ESTADO DE LA ACCIÓN (C/A)» y el bloque «RESULTADO EVALUACIÓN PLAN DE MEJORAMIENTO» salen **vacías por defecto**. La
  calificación de seguimiento de Control Interno se exporta solo en una opción «Copia interna con autoevaluación de
  Control Interno», rotulada así en la cabecera y en el nombre del archivo. Nunca se exporta el valor «sugerido» por la app
  como si fuera una calificación.
- **(b) Fundamento.** N1 art. 75 y el resumen de la Res. 24.043 (art. 12, por verificar en N2): la calificación de
  cumplimiento y efectividad es de la Contraloría. N3: Control Interno no refrenda; un puntaje suyo en el formato firmado
  por el alcalde parecería una aprobación. Hoy `calificacionAccion` usa el sugerido si no hay calificación
  (`planes.ts:389-394`).
- **(c) Regla.** Exportación (`planes-exportar.ts` / `plantilla-cgsc.ts`): parámetro `modo: 'contraloria' | 'interna'`,
  por defecto `'contraloria'` (columnas M, N, O de la fila de datos y bloque U-Y en blanco; las fórmulas de la plantilla
  se conservan). `'interna'` solo para A y C, con rótulo. Sin cambio de base ni backend (la exportación es de la 3.0).
  Prueba: el archivo `'contraloria'` no tiene números en M/N/O.
- **(d) Por confirmar con Control Interno:** si en el informe semestral la CGSC pide a la entidad su autoevaluación en
  esas columnas (si la pide, se cambia el valor por defecto en Configuración: `config.pm01_incluir_autoevaluacion`,
  apagado).

### P-5 · ¿Quién firma el plan? — RESUELTA POR ERIKA (8-dic-2026)

- **(a) Decisión de Erika (8-dic-2026):** los planes de mejoramiento los **firma el Alcalde**. Firmante = el **Alcalde
  Distrital de Santiago de Cali**; no hay delegación que registrar como regla general.
- **(b) Fundamento.** N1 art. 65: «Son responsables de suscribir el plan de mejoramiento … los gobernadores, alcaldes
  distritales y municipales…». Para la CGSC, la reseña N2 no lo dice; la decisión de Erika lo fija igual.
- **(c) Regla.** En «Registrar la suscripción» (script 43, PR #154, sin validar): `suscrito_cargo` por defecto
  **«Alcalde Distrital de Santiago de Cali»** y `suscrito_nombre` por defecto el de Configuración
  (`config.alcalde_nombre text not null default ''`, lo edita el Super administrador), para no escribirlo cada vez. Si
  quien registra cambia el nombre o el cargo (excepción), la base exige `suscripcion_excepcion` (texto ≥ 20 caracteres:
  acto de delegación o encargo y su número) y, en la pantalla, adjuntar el soporte al archivo del plan. Recomendación de
  coordinación: incluirlo **en el 43 mientras no esté validado** (columna `config.alcalde_nombre`, columna
  `pm_planes.suscripcion_excepcion` y la regla en `pm_planes_suscripcion_guard`); si el 43 se valida antes, va en el 51.
  3.0: la ventana prellena nombre y cargo y bloquea los campos salvo «Registrar una excepción».
- **(d) Por confirmar con Control Interno:** nada para la regla general. Solo, el día que ocurra, el número del acto de
  delegación o encargo de una excepción (va en el campo de excepción).

### P-6 · Planes de la CGR en SIMEJORA (decide M-6)

- **(a) Decisión.** Cada plan lleva su **sistema de rendición**: `STORM` (CGR, planes de actuaciones de 2025 y anteriores,
  F14/F14.1), `SIMEJORA` (CGR, desde el segundo semestre de 2026) o `SIA` (CGSC, PM_01). Para SIMEJORA, la app sigue
  siendo la herramienta interna (formulación, avances, soportes, revisión de C) y exporta un **formato de trabajo** con
  los mismos campos del F14/F14.1, rotulado «para transcribir en SIMEJORA», hasta conocer los campos oficiales. Las
  reglas de plazos de la CGR se aplican por formato, no las de la CGSC.
- **(b) Fundamento.** N1 art. 68 parágrafo transitorio (SIMEJORA «a partir del segundo semestre de la vigencia 2026»;
  2025 y anteriores en STORM), art. 74 (exclusivamente SIMEJORA), art. 68 (plazo de suscripción = días fijados en el
  informe), art. 72-73 (cortes 30-jun y 31-dic; fecha límite entre el día hábil 15 y 20 de julio y enero, «una única fecha
  límite» por sujeto), art. 76 (prórroga solo de la rendición, fuerza mayor, pedida ≥ 5 días hábiles antes, máx. 10 días
  hábiles, silencio positivo a 3 días). N6: la guía de SIMEJORA no se pudo leer (HTTP 403).
- **(c) Regla.** Base (script 51): `pm_planes.sistema_rendicion text check in ('STORM','SIMEJORA','SIA','')`, por defecto
  calculado al importar (PM_01 → SIA; F14 con `fecha_informe` < 2026-07-01 → STORM; si no → SIMEJORA; editable por A/C);
  `pm_planes.plazo_suscripcion_dias int` (CGR, lo trae el informe); `pm_informes_avance.fecha_limite date` (la «única
  fecha límite» que asigna SIRECI). `pm_resolver_prorroga`: para planes no PM_01 rechaza el tipo `accion` («La CGR no
  regula prórrogas de acciones: registre la modificación aprobada como observación con su radicado») y para `presentacion`
  e `informe` los 10 días hábiles los verifica la app con su calendario de festivos (la base no tiene función de días hábiles: búsqueda en `supabase/*.sql`; igual que hoy, 20:115-118) — la regla del art. 16 de la
  CGSC solo para PM_01. 3.0 (`planes-norma.ts`): reglas por formato; alerta de suscripción CGR = recibo del informe +
  `plazo_suscripcion_dias`; alerta de reporte semestral = `fecha_limite` o, si falta, el día hábil 15 de julio/enero
  (el más temprano: seguro por defecto). Exportación: rótulo «Formato de trabajo para SIMEJORA» cuando aplique.
- **(d) Por confirmar con Control Interno:** si la Alcaldía ya tiene planes CGR en SIMEJORA y su lista de campos (con
  ella se ajusta la exportación; mientras tanto, el formato de trabajo).

---

## 7. PLAN DE CORRECCIÓN (cerrado y ordenado)

Reglas para todas las tareas (CLAUDE.md): implementador y **validador distinto**; script nuevo numerado, idempotente,
con protección por huellas, autopruebas dentro de la transacción y consulta de verificación final; sin la palabra
«drop» (el conector la rechaza); prueba en PGlite (`CE_PGLITE`) **que falle sin la corrección** (el validador lo
comprueba revirtiendo el cambio: mutación); `npm run formato:revisar`, `npm run lint`, `npm test` y, si toca `backend/`,
sus pruebas; primero `control-entes-prueba`, luego producción con lectura previa. Commit y push en cada paso.

**Numeración confirmada en `origin/main` ccf4d49 (8-dic-2026):** existen hasta el 49 (`49_politicas_rls_rapidas.sql`,
unido); 42 y 43 están reservados (ramas abiertas; el 43 es el PR #154); **50, 51 y 52 libres** (sin archivos ni ramas
con esos números: `git ls-tree origin/main supabase/` y `git branch -r`). El 52 se propone aquí para M-8.

**Coordinación con el 49:** el 49 reescribió con `(select …)` 71 políticas y guarda sus huellas (49:443-482). Para no
invalidar su protección, el 50 y el 51 cambian lo mínimo en políticas y prefieren **disparadores de guarda**; si
alteran una política, escriben el patrón `(select public.current_rol())` y documentan que el 49 ya no debe
re-ejecutarse después (igual que la nota del 39 respecto del 40, 39:37-38). **No** tocar `pm_acc_read` con `(select …)`:
provoca recursión infinita en pm_acciones (49:29-34).

**Coordinación con el 43 (PR #154, sin validar):** P-5 va dentro del 43 si aún no se valida (ver P-5 c); el 51 y el 52
exigen el 43 instalado (sus guardas corren después de `trg_pm_suscripcion_registro`).

### Tarea 1 · Script 50 «Integridad del hallazgo y de la acción» (A-1 base, A-2, A-3, M-1, M-2, B-1, B-2)
Requiere 01-49 (y el 43 si ya está). Cambios:
1. Guarda de hallazgos (copia de 40:102-173 con huella): para D, lista blanca de columnas (`causa_metodo`, `causa_raiz`,
   `causa_documento`, `causa_detalle`, `updated_at`); cualquier otra → «El texto del hallazgo es el del informe de la
   Contraloría: lo corrige Control Interno». `dependencia_id` solo la cambian A o C y solo con el hallazgo en borrador o
   devuelto. `plan_id` no cambia para nadie con usuario y sin `pm.interno`.
2. Guarda de acciones (copia de 40:184-248): `plan_id` y `hallazgo_id` no cambian para nadie con usuario y sin
   `pm.interno`; D no cambia `obs_ci_estado`.
3. Disparador nuevo en pm_acciones (BEFORE UPDATE, con usuario y sin `pm.interno`): si cambia `obs_ci` u
   `obs_ci_estado` → `obs_ci_at := now()`; si cambia algo de `daci_*` → `daci_por :=` correo de `auth.uid()` y
   `daci_fecha <= hoy_colombia()` (si es nula, hoy).
4. `archivo_doc_subir_dep` (o guarda): `plan_id` de un plan que D ve (mismo criterio de `pm_planes_read`);
   `requerimiento_id` nulo o de su dependencia; `path` que empiece por `<plan_id>/` y cuyo objeto en «archivo» tenga
   `owner = auth.uid()` (patrón del 47).
5. `pm_importar` (copia de 39:270-371): para D, `dependencia_id` del hallazgo nulo o la suya (otro valor → nulo, para que
   C asigne); `requerimiento_id` y `plan_origen_id` solo si D los ve.
**Criterios de aceptación:** D no cambia descripción, causa de la Contraloría, connotación, cuantía, número ni plan de su
hallazgo (42501 o mensaje propio); D no mueve acciones; D no toca `obs_ci_estado`; C con `obs_ci_at` o `daci_por` falsos
→ quedan los de la base; D no registra documento de un plan que no ve ni con ruta ajena; D importa un plan con un hallazgo
asignado a otra dependencia → queda sin dependencia. Todo lo de hoy sigue: D formula su causa y acciones; C valida; A/C
asignan dependencia en borrador.
**Pruebas que deben fallar sin el 50** (tests/planes-integridad-50.test.mjs, PGlite): una por cada criterio anterior, más
las de no regresión de `tests/permisos-planes-39-40.test.mjs` y `tests/rls.test.mjs` en verde.

### Tarea 2 · 3.0 y backend para A-1 (asignar la dependencia del hallazgo)
- 3.0: campo obligatorio «Dependencia responsable» en `VentanaHallazgo` al crear (A y C) y acción «Reasignar
  dependencia» en la tarjeta mientras el hallazgo esté en borrador o devuelto; pantalla de hallazgos «sin dependencia»
  en Calidad de datos con el botón de asignar.
- Backend: `dependencia_id` en `HallazgoNuevo` y `HallazgoCambios` (`esquemas_escritura.py:101-135`); en PUT hall, de D
  solo las columnas de causa (422 si manda otras); `AccionCambios`: 409/422 si `plan_id` o `hallazgo_id` difieren del
  actual (la 3.0 los manda iguales: `Formularios.tsx:524-525`); dejar de aceptar `obs_ci_at` y `daci_por`.
- **Aceptación:** un plan creado a mano llega a «en ejecución» sin SQL Editor (crear → asignar → D formula → C valida →
  registrar suscripción). **Pruebas que fallan sin el cambio:** prueba de la 3.0 (Vitest) del formulario sin dependencia
  → error; prueba de contrato del backend con `dependencia_id`; prueba de integración del flujo completo.

### Tarea 3 · P-5 en el 43 (antes de validarlo) o en el 51
`config.alcalde_nombre`; `suscrito_cargo` por defecto «Alcalde Distrital de Santiago de Cali»; `suscripcion_excepcion`
obligatoria si nombre o cargo difieren de los de Configuración. 3.0: ventana prellenada y bloqueada salvo excepción.
**Aceptación y pruebas:** registrar sin tocar nada → queda el alcalde de Configuración; cambiar el nombre sin excepción
→ rechazo (falla sin el cambio); con excepción → pasa y queda auditado.

### Tarea 4 · Script 51 «Ciclo del plan» (M-3, M-4, M-5, M-6 base, B-3, B-4)
1. **M-3:** lectura para D de `pm_prorrogas` (acción de su dependencia o plan que ve) y de `pm_informes_avance` (planes
   que ve). Sin escritura (B9 sigue como decisión).
2. **M-4 (P-3):** `pm_cerrar_plan` + columnas `cierre_*` + disparador que niega `cerrado` directo; reabrir por función con
   motivo.
3. **M-5 (P-2):** `pm_marcar_sia` niega con plan en formulación salvo `config.pm_sia_antes_de_suscribir`;
   `pm_registrar_rendicion` y columnas `rendicion_*`.
4. **M-6 (P-6):** `sistema_rendicion`, `plazo_suscripcion_dias`, `pm_informes_avance.fecha_limite`;
   `pm_resolver_prorroga` por formato (art. 16 CGSC solo PM_01; CGR: sin tipo `accion`; los 10 días hábiles, en la app).
5. **B-3:** `pm_acciones.justificacion_plazo text` obligatoria (≥ 20 caracteres) cuando `fecha_fin` supera 6 meses desde
   el inicio en planes de la 24.043 (y 12 en la 24.003), con usuario; lo importado no se toca.
6. **B-4:** `fecha_suscripcion` admite nulo mientras el plan esté en formulación (la carga por PDF deja nulo en vez de la
   fecha del informe o de hoy, `planes-importar.ts:1068`); la guarda del 43 exige la fecha al registrar la suscripción.
   Revisar antes todas las lecturas de `fecha_suscripcion` en la 3.0 y el backend (lista en el PR).
**Aceptación:** D ve su prórroga y su informe; nadie cierra sin pronunciamiento; SIA antes de suscribir rechazado (y
permitido con la casilla); prórroga de acción en un plan F14 rechazada; acción de 7 meses sin justificación rechazada en
un plan de la 24.043; plan cargado por PDF sin fecha de suscripción. **Pruebas que fallan sin el 51:** una por punto.

### Tarea 5 · 3.0 y backend del 51 (M-4, M-5, M-6)
Botón «Registrar cierre» (sin «cerrado» en el selector), indicador «Ejecutado», «Registrar rendición» por plan, `puedeSia`
con estado y casilla, reglas por formato en `planes-norma.ts` (alertas CGR), campos nuevos en el backend. **Pruebas:**
Vitest de `puedeSia`, de las alertas CGR (día hábil 15 por defecto) y de que el selector no ofrece «cerrado»; contrato del
backend.

### Tarea 6 · Exportación PM_01 (M-7, P-4)
`modo 'contraloria'` por defecto con M/N/O y U-Y en blanco; `'interna'` para A y C, rotulada; nunca el sugerido como
calificación; F14/F14.1 con rótulo «Formato de trabajo para SIMEJORA» si `sistema_rendicion = 'SIMEJORA'`. **Pruebas que
fallan sin el cambio:** `tests` de exportación (PGlite no hace falta): el archivo por defecto no tiene números en M/N/O; el
interno sí y lleva el rótulo; `plantilla-pm01.test.ts` sigue en verde.

### Tarea 7 · Script 52 «Hallazgos compartidos» (M-8, P-1)
Tabla `pm_hallazgo_corresponsables`, reglas de P-1 (c), 3.0 y backend. **Aceptación:** sin corresponsables, igual que hoy
(no regresión); con una corresponsable, ella crea y reporta sus acciones y no toca la causa; la principal no envía
mientras la corresponsable no tenga acción. **Pruebas que fallan sin el 52:** la corresponsable no puede crear acción hoy.

### Tarea 8 · Textos, Manual 5 y documentos (M-9, B-5)
Junto con la entrega del 43: «Registrar la suscripción» en `Oficio.tsx:141`, `:159`, `:172` y `PantallaPlanes.tsx:1564`;
nota fija en «Validado» (`formulacion.ts:28-31`: «La revisión de Control Interno no es aprobación ni refrendación — Ley 87
de 1993, art. 12, parágrafo»); Manual 5 §2, §9 («Validado» sin «Aprobado»), §9.1, §10 (orden SIA) y p. 22 (el Super
administrador no reporta); fila P5 de `MATRIZ_PERMISOS_ROLES.md` (los traslados no son entre dependencias); B-5: en la
tarjeta del hallazgo, «Texto corregido el … por …» si cambió después de la suscripción (lee la auditoría; sin cambio de
regla). **Pruebas:** Vitest de los textos (el botón dice «Registrar la suscripción»; la ayuda de «Validado» trae la
nota); el validador revisa el Manual contra la app.

### Tarea 9 · Validación de este documento
Otro agente repite las lecturas (normas y archivo:línea), reproduce en PGlite A-2, A-3, M-1 y M-2 **antes** de la
Tarea 1, y deja su informe en `docs/datic/`.

**Orden de ejecución:** 9 → 1 → 2 → 3 (dentro del 43 si aún no se valida) → 4 → 5 → 6 → 8 → 7. Las tareas 6 y 8 no
dependen de la base y pueden ir en paralelo con la 4 (máximo 3 agentes a la vez, CLAUDE.md).

---

## 8. Límites de esta auditoría

- No se ejecutó ninguna prueba: por la poca memoria del portátil y porque el encargo es de lectura. Todo «confirmado»
  significa **confirmado leyendo el código** (archivo:línea); para A-2, A-3, M-1 y M-2 conviene que el validador o el
  implementador los reproduzca en PGlite (`CE_PGLITE`) antes de corregir.
- No se leyó el texto oficial de la Res. CGSC 1000.30.00.24.043 (sitio de la Contraloría con certificado inválido) ni el
  instructivo de SIMEJORA (www.contraloria.gov.co respondió HTTP 403 a la lectura automática).
- No se revisó la 2.6.2 (retirada desde el 20-nov-2026 según CLAUDE.md).
