# Funcionalidades · Control de Entes (versión 3.0, con notas de la 2.6.2)

Documento del expediente técnico para DATIC (cita del 11-dic-2026). Describe **cada módulo** de la aplicación, **qué ve
y qué hace cada rol** y el **flujo de uso** paso a paso, más lo que hace el servidor sin intervención de nadie.

- Autor: agente redactor (Claude), 7-dic-2026, a pedido de la responsable del proyecto.
- Código leído en `origin/main` **a772665** (7-dic-2026). Cada afirmación lleva `archivo:línea` de ese commit. Las rutas
  son relativas a la raíz del repositorio `seguimiento-control-entes-cali/control-entes`.
- Solo lectura: no se ejecutó la aplicación, no se tocó Supabase y no se corrieron pruebas en esta tarea. Lo que se
  dedujo leyendo y no se comprobó ejecutando dice **«por verificar»**.
- Documentos hermanos del expediente (no se repiten aquí): `ARQUITECTURA.md` (piezas y flujo técnico de una petición),
  `MODELO_DE_DATOS.md` (tablas y funciones), `SEGURIDAD.md` (autenticación, RLS, Ley 1581), `CALIDAD_Y_PRUEBAS.md` e
  `INSTALACION_Y_MIGRACION.md`. La matriz detallada de permisos, con su contraste normativo, está en
  `docs/datic/MATRIZ_PERMISOS_ROLES.md` (validada por otro agente el 7-dic-2026; la validación humana del DACI sigue
  pendiente).

**Regla de lectura.** La pantalla **solo decide qué se muestra**; quien permite o niega de verdad es la base de datos
(políticas RLS y funciones). Así lo dicen el propio código del menú (`frontend/src/dominio/menu.ts:1-3`) y el de roles
(`frontend/src/dominio/roles.ts:1-3`). Cuando este documento dice «puede», se refiere a lo que la base permite; si la
pantalla difiere, se marca.

---

## 1. Roles

| Rol en la base    | Nombre en pantalla          | Alcance de lectura     | Fuente                                                          |
| ----------------- | --------------------------- | ---------------------- | --------------------------------------------------------------- |
| `admin`           | Super administrador         | Todas las dependencias | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:9`  |
| `alcalde`         | Alcalde / Despacho          | Todas las dependencias | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:10` |
| `control_interno` | Control Interno             | Todas las dependencias | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:13` |
| `secretario`      | Secretario(a) / Director(a) | Solo su dependencia    | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:11` |
| `enlace`          | Enlace operativo            | Solo su dependencia    | `supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:12` |

- La columna `profiles.rol` solo admite esos cinco valores (`supabase/01_schema.sql:49-50`). Los tres primeros son
  «supervisión» y ven todo (`frontend/src/dominio/roles.ts:16-17`); secretario y enlace solo ven su dependencia
  (`frontend/src/dominio/roles.ts:23-26`).
- En este documento **«dependencia»** agrupa a `secretario` y `enlace` cuando tienen los mismos permisos (en Planes son
  idénticos: `docs/datic/MATRIZ_PERMISOS_ROLES.md:133-134`).
- **Verificación en dos pasos (MFA):** sin el código en la sesión, la base no le reconoce el rol al Super
  administrador nunca, y al Alcalde y a Control Interno si ya la activaron (`supabase/27_admin_exige_codigo.sql:28-42`).
  Una sesión sin rol no puede nada (`supabase/36_rol_nulo_niega.sql`, resumen en `MATRIZ_PERMISOS_ROLES.md:85`).
- El rol `ce_app` del script 37 **no es un rol de usuario**: es la conexión técnica del futuro backend
  (`supabase/37_rol_aplicacion.sql:4-8`). En producción **no existe** (evidencia del 7-dic-2026,
  `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, rama `docs/expediente-datic`).

---

## 2. Mapa de módulos de la 3.0

La 3.0 tiene **20 pantallas** en el menú, organizadas en 7 grupos (`frontend/src/dominio/menu.ts:26-81`), cada una con
su ruta (`frontend/src/features/navegacion/Marco.tsx:236-298`). Además hay pantallas de sesión (ingreso, mi cuenta) que
no están en el menú. «S» = supervisión (admin, alcalde, control_interno); «Todos» = los cinco roles.

| Grupo           | Pantalla (id)                                                | Quién la tiene en el menú               | Carpeta / archivo                                    | Menú            |
| --------------- | ------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------- | --------------- |
| Centro de mando | Centro de mando (`mando`)                                    | S                                       | `frontend/src/features/mando/PantallaMando.tsx`      | `menu.ts:30`    |
| Centro de mando | Expediente de dependencia / «Mi dependencia» (`dependencia`) | Todos                                   | `features/dependencia/PantallaExpediente.tsx`        | `menu.ts:31`    |
| Centro de mando | Notificaciones WhatsApp (`notificaciones`)                   | S                                       | `features/notificaciones/PantallaNotificaciones.tsx` | `menu.ts:32`    |
| Centro de mando | Informe ejecutivo / «Informe de mi dependencia» (`informe`)  | Todos                                   | `features/informe/PantallaInforme.tsx`               | `menu.ts:33`    |
| Operación       | Tablero y métricas (`tablero`)                               | Todos                                   | `features/requerimientos/PantallaTablero.tsx`        | `menu.ts:39`    |
| Operación       | Requerimientos (`requerimientos`), con «Proyectar respuesta» | Todos                                   | `features/requerimientos/PantallaRequerimientos.tsx` | `menu.ts:40`    |
| Operación       | Cargar respuesta ORFEO (`carga`)                             | admin, secretario, enlace               | `features/requerimientos/PantallaCarga.tsx`          | `menu.ts:41`    |
| Operación       | Alertas y escalamiento (`alertas`)                           | admin, alcalde, control_interno, enlace | `features/requerimientos/PantallaAlertas.tsx`        | `menu.ts:42-46` |
| Mejoramiento    | Planes de mejoramiento / «Mis acciones de mejora» (`planes`) | Todos                                   | `features/planes/` (13 archivos)                     | `menu.ts:52`    |
| Directorio      | Entes de control (`entes`) y Dependencias (`dependencias`)   | S                                       | `features/catalogos/PantallaCatalogo.tsx`            | `menu.ts:58-59` |
| Directorio      | Directorio del gabinete (`directorio`)                       | S                                       | `features/directorio/PantallaDirectorio.tsx`         | `menu.ts:60`    |
| Analítica       | Cumplimiento por secretaría (`cumplimiento`)                 | S                                       | `features/cumplimiento/PantallaCumplimiento.tsx`     | `menu.ts:66`    |
| Analítica       | Cruces y temas (`cruces`)                                    | Todos                                   | `features/cruces/PantallaCruces.tsx`                 | `menu.ts:67`    |
| Analítica       | Histórico de radicados (`historico`)                         | Todos                                   | `features/historico/PantallaHistorico.tsx`           | `menu.ts:68`    |
| Analítica       | Reportes y exportación (`reportes`)                          | S                                       | `features/requerimientos/PantallaReportes.tsx`       | `menu.ts:69`    |
| Seguridad       | Actividad y cambios (`actividad`)                            | S                                       | `features/actividad/PantallaActividad.tsx`           | `menu.ts:75`    |
| Seguridad       | Auditoría (`auditoria`)                                      | S                                       | `features/auditoria/PantallaAuditoria.tsx`           | `menu.ts:76`    |
| Seguridad       | Cuentas y roles (`cuentas`)                                  | admin                                   | `features/cuentas/PantallaCuentas.tsx`               | `menu.ts:77`    |
| Sistema         | Configuración (`config`)                                     | admin                                   | `features/configuracion/` (4 archivos)               | `menu.ts:80`    |

Pantalla inicial: supervisión abre el Centro de mando; secretario y enlace abren «Mi dependencia»
(`frontend/src/dominio/menu.ts:94-97`). En el celular hay una barra inferior con hasta 4 accesos por rol
(`frontend/src/dominio/menu.ts:166-179`).

Carpetas de `frontend/src/features/` que **no** son módulos de negocio: `navegacion/` (marco, menú, aviso de versión
nueva y reporte de errores) y `sesion/` (ingreso, definir contraseña, MFA y «Mi cuenta»).

---

## 3. Funciones de cada módulo

### 3.1 Requerimientos de los entes de control (grupo Operación)

Un **requerimiento** es una solicitud de un ente de control (Contraloría, Procuraduría, Personería…) a una dependencia,
con fecha límite de respuesta.

| Función                       | Qué hace                                                                                                                                                                                                                                                                    | Quién (base)                                                                         | Fuente                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consultar                     | Lista con filtros, semáforo y ficha de detalle.                                                                                                                                                                                                                             | Todos (secretario y enlace, solo lo suyo)                                            | `supabase/01_schema.sql:354-357`; `features/requerimientos/PantallaRequerimientos.tsx`                                                                      |
| Registrar uno nuevo           | Ventana «Nuevo requerimiento».                                                                                                                                                                                                                                              | admin y enlace (el enlace, solo de su dependencia)                                   | `PantallaRequerimientos.tsx:270`, `:437`; `features/requerimientos/comun.tsx:81`; `supabase/01_schema.sql:358-361`                                          |
| Proyectar respuesta           | Descarga un borrador del oficio de respuesta en la **plantilla Word (.docx) de la dependencia**, con lo pendiente resaltado en amarillo; el recuadro de radicado lo llena ORFEO al radicar. Si la dependencia no tiene plantilla, avisa que la pida al Super administrador. | Quien puede cerrar (admin, secretario, enlace), con el requerimiento abierto         | `PantallaRequerimientos.tsx:27-71`, `:124-134`; `frontend/src/dominio/oficio-respuesta.ts:1-8`; `supabase/30_proyectar_respuesta.sql`                       |
| Cerrar con la respuesta ORFEO | Radicado ORFEO de salida (10 a 20 dígitos), fecha de envío (no futura ni anterior a la radicación) y **PDF obligatorio** (máx. 10 MB, con huella SHA-256).                                                                                                                  | admin (cualquiera), secretario y enlace (los suyos)                                  | `features/requerimientos/PantallaCarga.tsx:72-73`, `:149-150`; `supabase/39_alinear_permisos_planes.sql:190-205`                                            |
| Semáforo                      | Cerrado → verde; abierto con `dias_rojo` días o menos para la fecha límite (o vencido) → rojo («Crítico»); si no, amarillo («En término»). Umbral por defecto 5, configurable.                                                                                              | Automático                                                                           | `frontend/src/dominio/semaforo.ts:1-37`; vista `v_requerimientos` en `supabase/22_fecha_colombia.sql:80-83`                                                 |
| Alertas y escalamiento        | Lista de críticos y vencidos; registra el escalamiento y abre WhatsApp (`wa.me`) o el correo (`mailto:`) con el mensaje armado. **No envía por API**: el usuario envía desde su WhatsApp o su correo.                                                                       | admin, alcalde, control_interno, enlace (el enlace, solo lo suyo desde el script 44) | `features/requerimientos/PantallaAlertas.tsx:22`, `:42-48`; `frontend/src/dominio/requerimientos.ts:238-250`; `supabase/44_prorrogas_y_escalar.sql:134-145` |
| Tablero y métricas            | Semáforo de cumplimiento por vigencia.                                                                                                                                                                                                                                      | Todos                                                                                | `features/requerimientos/PantallaTablero.tsx:1-2`; `menu.ts:139`                                                                                            |
| Reportes y exportación        | Consolidado por vigencia; imprimir y exportar CSV.                                                                                                                                                                                                                          | Supervisión                                                                          | `features/requerimientos/PantallaReportes.tsx:21`, `:28`                                                                                                    |
| Borrar un requerimiento       | **No existe**: no hay política de borrado.                                                                                                                                                                                                                                  | Nadie                                                                                | `MATRIZ_PERMISOS_ROLES.md:107` (`01_schema.sql:353`)                                                                                                        |

### 3.2 Centro de mando, expediente, informe y notificaciones

| Función                   | Qué hace                                                                                                                                         | Quién                                                    | Fuente                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Centro de mando           | Mosaico por dependencia (ventana móvil de 90 días), cola de casos, resumen y «Modo despacho»; incluye una tarjeta resumen de Planes.             | Supervisión                                              | `features/mando/PantallaMando.tsx:1-4`, `:485`; `features/planes/ResumenPlanes.tsx:1-2`; `docs/REGLAS_DE_NEGOCIO.md:26`                                    |
| Expediente de dependencia | Desempeño, pendientes y tendencia de una dependencia; descarga del reporte.                                                                      | Todos (secretario y enlace: la suya)                     | `features/dependencia/PantallaExpediente.tsx:1-3`, `:261`                                                                                                  |
| Informe ejecutivo         | Documento con gráficos; «Descargar PDF» registra el informe con una **huella SHA-256** de los registros usados y abre la impresión; también CSV. | Todos (secretario y enlace: el de su dependencia)        | `features/informe/PantallaInforme.tsx:1-4`, `:274`, `:302-307`, `:366-369`                                                                                 |
| Notificaciones WhatsApp   | Bitácora de avisos enviados a secretarios y directores, exportación y «Modo despacho». El envío abre `wa.me` con el mensaje (manual).            | Supervisión (registrar: admin, alcalde, control_interno) | `features/notificaciones/PantallaNotificaciones.tsx:1-3`; `frontend/src/dominio/notificaciones.ts:131-133`; `supabase/04_directorio_notificaciones.sql:46` |

### 3.3 Directorio y catálogos

| Función                         | Qué hace                                                                                                          | Quién                      | Fuente                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Entes de control y Dependencias | Ver y (solo admin) crear o editar. En Dependencias, el admin sube la **plantilla de oficio** (.docx) de cada una. | Ver: todos · editar: admin | `features/catalogos/PantallaCatalogo.tsx:1-2`, `:35-66`; `supabase/01_schema.sql:340-345`           |
| Directorio del gabinete         | Un responsable por dependencia: nombre, celular de WhatsApp y correo institucional.                               | Editar: admin y alcalde    | `features/directorio/PantallaDirectorio.tsx:1-4`; `supabase/04_directorio_notificaciones.sql:39-40` |

Sobre el celular: hoy se guarda en claro; el cifrado (script 42, decisión del 5-dic-2026) **no está implementado**
(no existe `supabase/42_*.sql`). Desde el script 41 la auditoría deja de guardar el celular completo
(`supabase/41_auditoria_oculta_celular.sql`). Detalle en `SEGURIDAD.md`.

### 3.4 Analítica

| Función                     | Qué hace                                                                                                                                            | Quién                                            | Fuente                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Cumplimiento por secretaría | Quién responde tarde o incumple: tasa = incumplimientos / evaluables; rojo ≥ 40 %, verde < 20 %, «muestra insuficiente» con menos de 10 evaluables. | Supervisión                                      | `features/cumplimiento/PantallaCumplimiento.tsx:1-3`; `docs/REGLAS_DE_NEGOCIO.md:20-25`                                   |
| Cruces y temas              | Clasifica por tema y alerta cuando varios entes piden sobre el mismo caso (cruce exacto por identificador o mismo tema en 90 días).                 | Ver: todos · clasificar y confirmar: supervisión | `features/cruces/PantallaCruces.tsx:1-3`, `:192`; `docs/REGLAS_DE_NEGOCIO.md:52-55`; `supabase/08_cruces_temas.sql:58-61` |
| Histórico de radicados      | Consulta de las vigencias 2024 a 2026 consolidadas desde los Excel de control.                                                                      | Todos (secretario y enlace: lo suyo)             | `features/historico/PantallaHistorico.tsx:1-3`; `menu.ts:146`; `supabase/03_historico.sql:44-48`                          |
| Cargar Excel de control     | Lee el Excel de la vigencia, muestra vista previa y no guarda nada hasta confirmar.                                                                 | Solo admin                                       | `features/configuracion/VentanaExcel.tsx:1-3`; `PantallaConfiguracion.tsx:299-307`; `supabase/16_carga_excel.sql:49-51`   |

### 3.5 Planes de mejoramiento (grupo Mejoramiento)

Es el módulo más grande (13 archivos en `frontend/src/features/planes/`, unas 7.000 líneas). Estructura: **plan →
hallazgos → acciones → avances** (`CHANGELOG.md:147`).

| Función                                | Qué hace                                                                                                                                                                                  | Quién (base)                                                        | Fuente                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Consultar                              | Resumen general, ficha de cada plan con medidor de cumplimiento, acciones, historial de avances; para la dependencia, «Mis acciones de mejora» y «Hallazgos por formular».                | Todos (dependencia: lo suyo)                                        | `PantallaPlanes.tsx:473`, `:892-934`, `:1018`; `MATRIZ_PERMISOS_ROLES.md:138`                                                     |
| Crear plan o hallazgo a mano           | Ventana «Nuevo plan» con la norma CGSC; el plan nace «en formulación» y el hallazgo «en borrador».                                                                                        | admin y control_interno                                             | `features/planes/Norma.tsx:592`; `Formularios.tsx:101`, `:378`; `MATRIZ_PERMISOS_ROLES.md:141`                                    |
| Importar                               | Desde Excel (formatos PM_01 CGSC y CGR) o desde el **informe final en PDF** (pdf.js); el archivo original queda en el archivo documental. La dependencia también puede cargar su informe. | admin, control_interno y dependencia (ver §5.2)                     | `features/planes/Importar.tsx:1-4`; `CHANGELOG.md:100`, `:106`; `MATRIZ_PERMISOS_ROLES.md:139-140`                                |
| Formular causa y acciones              | Análisis de causa en el formato de Calidad MEDE01.05.02.P019.F002 (4 pestañas) y acciones; «Enviar a Control Interno».                                                                    | Solo la dependencia dueña, en borrador o devuelto                   | `features/planes/Formulacion.tsx:1-7`, `:286`; `frontend/src/dominio/formulacion.ts:40-57`; `MATRIZ_PERMISOS_ROLES.md:143-144`    |
| Validar o devolver la formulación      | Control Interno valida o devuelve con observación; nadie valida lo que él mismo envió.                                                                                                    | control_interno; admin como respaldo                                | `Formulacion.tsx:638`; `frontend/src/dominio/formulacion.ts:79-87`; `supabase/40_suscribir_y_autovalidacion.sql:259-272`          |
| Fecha de cargue en el SIA Contralorías | Anota cuándo se cargó el hallazgo validado en el SIA.                                                                                                                                     | admin, control_interno y dependencia (validados)                    | `Formulacion.tsx:680`; `MATRIZ_PERMISOS_ROLES.md:149`                                                                             |
| Cargar el plan firmado (PM_01)         | Con todos los hallazgos validados, el plan vuelve a la dependencia: lo imprime en el PM_01 oficial (firmas una bajo otra), lo firman el representante legal y el ordenador del gasto, y la dependencia carga el PDF firmado con el nombre del ordenador del gasto. | La dependencia del plan; admin como respaldo (Control Interno no)  | `Oficio.tsx:406`, `:448-456`; `frontend/src/dominio/plan-firmado.ts:75`; `supabase/51_suscripcion_dos_firmas.sql:233`; `frontend/src/dominio/plantilla-cgsc.ts:120` |
| Registrar la suscripción               | Pasa el plan a «en ejecución» con fecha, radicado y nombre y cargo del representante legal (script 43); en PM_01 exige además el ordenador del gasto y el PDF firmado (script 51) y que **todos** los hallazgos estén validados (regla H1). Quien cargó el PDF no registra. | control_interno; admin como respaldo                               | `Oficio.tsx:206`, `:219`; `PantallaPlanes.tsx:1630`; `supabase/40_suscribir_y_autovalidacion.sql:404-422`; `supabase/51_suscripcion_dos_firmas.sql:152`, `:198-202` |
| Reportar avance                        | Avance con soporte (PDF o radicado ORFEO); solo con el plan suscrito y el hallazgo validado.                                                                                              | Solo la dependencia                                                 | `Formularios.tsx:682`; `frontend/src/datos/supabase/index.ts:663-679`; `supabase/40_suscribir_y_autovalidacion.sql:339-345`       |
| Validar o devolver un avance           | Revisión de Control Interno; nadie valida lo que él mismo reportó.                                                                                                                        | control_interno; admin como respaldo                                | `Formularios.tsx:838`; `frontend/src/datos/supabase/index.ts:685`; `MATRIZ_PERMISOS_ROLES.md:151`                                 |
| Observación de Control Interno         | Observación en una acción; la dependencia la marca atendida.                                                                                                                              | admin y control_interno                                             | `Formularios.tsx:1037`, `:1098`; `MATRIZ_PERMISOS_ROLES.md:147`                                                                   |
| Calificación CGSC                      | Cumplimiento y efectividad por acción (Res. 24.043: 0 o 2, texto oficial por verificar).                                                                                                  | admin y control_interno                                             | `Formularios.tsx:955`; `PantallaPlanes.tsx:1146`; `MATRIZ_PERMISOS_ROLES.md:152`                                                  |
| Seguimiento del DACI a metas           | Verificación de las metas cumplidas.                                                                                                                                                      | admin y control_interno                                             | `features/planes/SeguimientoDaci.tsx:1-3`; `supabase/31_seguimiento_daci_metas.sql:8-9`                                           |
| Evaluación de la Contraloría           | Registra el puntaje del plan y, por hallazgo, si la acción fue efectiva, parcial o no efectiva.                                                                                           | admin y control_interno                                             | `features/planes/Evaluacion.tsx:1-4`; `supabase/28_planes_quien_hace_que.sql:42-46`                                               |
| Prórrogas                              | Registrar la solicitud y luego la decisión de la Contraloría (concedida o negada) con `pm_resolver_prorroga`; desde el script 44, solo por esa función.                                   | admin y control_interno (la dependencia no puede proponerla)        | `features/planes/Norma.tsx:278`, `:386`; `PantallaPlanes.tsx:337`; `supabase/44_prorrogas_y_escalar.sql:5-25`, `:93`, `:153`      |
| Informes semestrales de avance         | Registro de los informes semestrales.                                                                                                                                                     | admin y control_interno                                             | `features/planes/Norma.tsx:212`, `:459`; `MATRIZ_PERMISOS_ROLES.md:157`                                                           |
| Traslados de hallazgos                 | Trasladar un hallazgo a otro organismo o dependencia.                                                                                                                                     | admin y control_interno                                             | `features/planes/Traslados.tsx:1-2`, `:103`; `MATRIZ_PERMISOS_ROLES.md:142`                                                       |
| Oficio de remisión y notificar         | Oficio de remisión del informe y aviso a la dependencia.                                                                                                                                  | admin y control_interno                                             | `features/planes/Oficio.tsx:1-2`, `:35`, `:219`                                                                                   |
| Exportar                               | El plan en el formato de cada contraloría; copia en el archivo documental.                                                                                                                | Todos los que ven el plan (copia: quien edita)                      | `features/planes/Exportar.tsx:1-3`, `:51`                                                                                         |
| Archivo documental                     | Documentos del plan; la dependencia sube los suyos.                                                                                                                                       | Subir: admin, control_interno y dependencia                         | `features/planes/Memoria.tsx:1-2`, `:70`, `:199`; `MATRIZ_PERMISOS_ROLES.md:158`                                                  |
| Papelera                               | Lo que se elimina (planes, hallazgos, acciones, traslados) se restaura con todo lo que se eliminó junto; los documentos solo los borra definitivamente el admin.                          | Ver y restaurar: admin y control_interno · borrar definitivo: admin | `PantallaPlanes.tsx:543-544`; `Memoria.tsx:277`; `docs/RESPALDOS.md:254-260`; `MATRIZ_PERMISOS_ROLES.md:159`, `:162`              |
| Alerta e informe de incumplimiento     | Porcentaje de incumplimiento por dependencia.                                                                                                                                             | Según lo que ve cada rol                                            | `PantallaPlanes.tsx:794`, `:830`                                                                                                  |

Indicadores (Formulario 14.1 de la CGR): CPM = Σ PLAVI / Σ PAAVI y AP = Σ PLAI / Σ plazo, **solo con avances validados**;
una acción vence cuando pasa su fecha sin 100 %; se alerta 30 días antes (`docs/REGLAS_DE_NEGOCIO.md:57-61`).

### 3.6 Seguridad y sistema

| Función             | Qué hace                                                                                                                                                                                                                                                               | Quién                                              | Fuente                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Actividad y cambios | Cuatro pestañas: quién modificó qué, seguimiento de notificaciones, actividad por usuario e informes generados.                                                                                                                                                        | Supervisión (cada usuario ve sus propios ingresos) | `features/actividad/PantallaActividad.tsx:1-2`; `supabase/05_actividad_informes.sql:28-31`                                                |
| Auditoría           | Bitácora inmutable encadenada con SHA-256; botón «verificar» la cadena completa. Nadie la edita ni la borra.                                                                                                                                                           | Supervisión                                        | `features/auditoria/PantallaAuditoria.tsx:1-3`, `:26-34`; `frontend/src/datos/supabase/index.ts:510`; `MATRIZ_PERMISOS_ROLES.md:170`      |
| Cuentas y roles     | Cuentas por dependencia y otras cuentas; invitar, preparar sin correo, activar, cambiar titular (correo), reenviar enlace, **clave temporal** entregada en persona (obliga a cambiarla), activar y desactivar. Todo pasa por la función `gestion-cuentas`.             | Solo admin con MFA                                 | `features/cuentas/PantallaCuentas.tsx:1-3`, `:194`, `:294`, `:491`, `:647`; `supabase/functions/gestion-cuentas/index.ts:93-239`          |
| Configuración       | Parámetros del semáforo, resumen semanal por correo, aviso diario de planes, carga del Excel de control, **copias de seguridad** (crear ahora, listar, descargar; verificar archivos y ZIP con manifiesto), salud del sistema y conexión (solo informativa en la 3.0). | Solo admin                                         | `features/configuracion/PantallaConfiguracion.tsx:1-7`, `:59`, `:125`, `:195`, `:299`, `:409`, `:490`, `:521`; `ArchivosRespaldo.tsx:1-2` |
| Ingreso y mi cuenta | Correo institucional, contraseña (mínimo 10 caracteres con letras y números) y código de la app autenticadora; recuperar contraseña; cambiar la propia y administrar el MFA.                                                                                           | Todos                                              | `features/sesion/PantallaIngreso.tsx:1-2`; `features/sesion/MiCuenta.tsx:1-3`; `frontend/src/dominio/seguridad.ts:8`                      |

---

## 4. Qué ve y qué hace cada rol (resumen)

Fuente: `docs/datic/MATRIZ_PERMISOS_ROLES.md` §3 (líneas 91-180), con el menú de `frontend/src/dominio/menu.ts:26-81`.

| Rol                     | Ve                                                                                                                                     | Hace                                                                                                                                                                                                                                                                                                                     | No hace                                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Super administrador** | Todo, las 20 pantallas                                                                                                                 | Cuentas, catálogos, plantillas de oficio, configuración, copias, carga del Excel. Registra, corrige y cierra requerimientos de cualquier dependencia. En Planes: crea planes y hallazgos, importa, envía la formulación (⚠ B3), y como **respaldo** de Control Interno valida, califica, suscribe y registra prórrogas. | Escribir la causa o las acciones; reportar avances; validar lo que él mismo envió o reportó (`40:149-156`, `40:192-210`, `40:268-272`). |
| **Alcalde / Despacho**  | Todo, menos Cargar ORFEO, Cuentas y Configuración                                                                                      | Escalar alertas, registrar notificaciones, editar el directorio del gabinete, clasificar cruces y temas.                                                                                                                                                                                                                 | Nada en Planes (solo lectura); no registra ni cierra requerimientos.                                                                    |
| **Control Interno**     | Todo, menos Cargar ORFEO, Cuentas y Configuración                                                                                      | Escalar y notificar; clasificar cruces. En Planes: crear planes y hallazgos, importar, **validar o devolver** formulaciones y avances, observar, calificar, verificar metas (DACI), registrar la evaluación de la Contraloría, prórrogas e informes semestrales, suscribir (⚠ B1), papelera.                            | Formular causa o acciones; reportar avances; registrar o cerrar requerimientos; editar el directorio.                                   |
| **Secretario(a)**       | Solo su dependencia: Mi dependencia, Informe, Tablero, Requerimientos, Cargar ORFEO, Mis acciones de mejora, Temas y cruces, Histórico | Cerrar sus requerimientos con PDF; Proyectar respuesta. En Planes: cargar el informe, **formular** causa y acciones, enviarlas, **reportar avances** con soporte, anotar la fecha del SIA.                                                                                                                               | Registrar requerimientos nuevos; escalar; validar, calificar o suscribir.                                                               |
| **Enlace operativo**    | Lo mismo que el secretario, más Alertas                                                                                                | Lo mismo que el secretario, más **registrar** requerimientos nuevos y **escalar** los de su dependencia.                                                                                                                                                                                                                 | Validar, calificar o suscribir.                                                                                                         |

---

## 5. Flujos de uso paso a paso

### 5.1 Un requerimiento, de la llegada al cierre

```mermaid
flowchart LR
    A[Llega el oficio del ente<br/>radicado en ORFEO] --> B[Enlace o admin<br/>registra el requerimiento]
    B --> C{Semáforo diario}
    C -->|faltan más de dias_rojo| D[Amarillo · En término]
    C -->|faltan dias_rojo o menos / vencido| E[Rojo · Crítico]
    E --> F[Alertas: escalar<br/>WhatsApp o correo manual]
    D --> G[Dependencia: Proyectar respuesta<br/>oficio en su plantilla Word]
    E --> G
    G --> H[Radica la respuesta en ORFEO]
    H --> I[Cargar respuesta ORFEO:<br/>radicado + fecha + PDF]
    I --> J[Verde · Cerrado<br/>queda en auditoría]
```

1. **Registrar.** El enlace (de su dependencia) o el Super administrador abre Requerimientos → «Nuevo requerimiento»
   (`PantallaRequerimientos.tsx:270`, `:437`). Alternativa masiva: el admin carga el Excel de control y los casos abiertos
   del histórico pasan a Requerimientos (`docs/DESPLIEGUE.md:84-89`, `:98-103`).
2. **Seguimiento.** El semáforo se calcula con la fecha de Colombia (`supabase/22_fecha_colombia.sql:80-83`;
   `frontend/src/dominio/semaforo.ts:27-37`).
3. **Escalar (si está en rojo).** Supervisión o el enlace registran el escalamiento y abren WhatsApp o el correo con el
   mensaje (`PantallaAlertas.tsx:42-48`; `frontend/src/dominio/requerimientos.ts:238-250`).
4. **Proyectar respuesta.** La dependencia descarga el borrador en su plantilla, completa lo resaltado y lo radica en
   ORFEO (`PantallaRequerimientos.tsx:95-104`).
5. **Cerrar.** En «Cargar respuesta ORFEO» escribe el radicado de salida, la fecha y adjunta el PDF; la base comprueba
   rol, dependencia, formato del radicado, fechas y la huella del PDF antes de cerrar
   (`supabase/39_alinear_permisos_planes.sql:190-205`). La app muestra la huella (`PantallaCarga.tsx:72-73`).
6. **Medición.** El cierre alimenta Cumplimiento, Tablero, Expediente e Informe (reglas en `docs/REGLAS_DE_NEGOCIO.md:3-25`).

### 5.2 Un plan de mejoramiento

```mermaid
sequenceDiagram
    participant CI as Control Interno
    participant D as Dependencia (secretario / enlace)
    participant A as Super administrador (respaldo)
    participant C as Contraloría (fuera de la app)
    C->>CI: Informe final con hallazgos
    CI->>CI: Crea el plan y los hallazgos, o importa Excel / PDF
    CI->>D: Asigna cada hallazgo (y puede notificar)
    D->>D: Formula análisis de causa y acciones
    D->>CI: Enviar a Control Interno
    CI-->>D: Devuelve con observación (la dependencia corrige y reenvía)
    CI->>CI: Valida la formulación
    D->>D: Anota la fecha de cargue en el SIA
    CI->>CI: Suscribe (todos los hallazgos validados) → en ejecución
    D->>CI: Reporta avances con soporte (PDF u ORFEO)
    CI->>CI: Valida o devuelve el avance, califica, verifica metas (DACI)
    C->>CI: Concede o niega prórrogas, evalúa efectividad
    CI->>CI: Registra prórroga y evaluación de la Contraloría
    A-->>CI: Puede hacer lo de Control Interno como respaldo,<br/>nunca sobre lo que él mismo envió
```

1. **Crear o importar.** Control Interno (o el admin) crea el plan con «Nuevo plan» (`Norma.tsx:592`) o lo importa desde
   Excel o desde el PDF del informe final; el plan nace «en formulación» (`Importar.tsx:1-4`; `CHANGELOG.md:100`). La
   dependencia también puede cargar el informe: entra en formulación y solo con sus acciones
   (`MATRIZ_PERMISOS_ROLES.md:139`). Excepción aprobada: «Importar Excel» de un plan **ya suscrito** con avances
   validados, solo admin y Control Interno (`MATRIZ_PERMISOS_ROLES.md:140`).
2. **Formular.** La dependencia ve el hallazgo en «Hallazgos por formular» (`PantallaPlanes.tsx:934`, `:1018`),
   diligencia el análisis de causa (`Formulacion.tsx:286`) y las acciones, y lo envía. Solo puede hacerlo en borrador o
   devuelto (`frontend/src/dominio/formulacion.ts:46-57`).
3. **Revisar.** Control Interno ve «Pendientes de revisión» (`PantallaPlanes.tsx:550`, `:1094`) y valida o devuelve con
   observación (`Formulacion.tsx:638`). La base impide validar lo que uno mismo envió
   (`supabase/40_suscribir_y_autovalidacion.sql:259-272`).
4. **SIA.** Con el hallazgo validado, la dependencia anota la fecha de cargue en el SIA Contralorías
   (`Formulacion.tsx:680`).
5. **Firmar y registrar la suscripción** (scripts 43 y 51, en producción desde el 9-dic-2026; CLAUDE.md del proyecto,
   «DOS FIRMAS = SCRIPT 51»; `docs/backend/SCRIPT_51.md` §1):
   - Control Interno valida la formulación de **todos** los hallazgos y el plan **vuelve a la dependencia**.
   - La dependencia lo imprime en el **PM_01 oficial** de la Contraloría de Cali (bloque de firmas una bajo otra,
     `frontend/src/dominio/plantilla-cgsc.ts:120`) con **dos firmas**: el **representante legal** (el Alcalde o su
     delegado) y el **ordenador del gasto** (el secretario de la dependencia).
   - La dependencia **carga el PDF firmado** (`Oficio.tsx:448-456`; `supabase/51_suscripcion_dos_firmas.sql:233`).
   - Control Interno **registra** la suscripción (`Oficio.tsx:206`, `:219`): no aprueba ni refrenda (Ley 87 de 1993,
     art. 12, parágrafo). **Quien cargó el PDF no registra** (`51:198-202`); el admin queda como respaldo.
   - La base exige acciones en todos los hallazgos y la formulación validada (`supabase/40_suscribir_y_autovalidacion.sql:404-422`);
     en PM_01, además, el ordenador del gasto y el PDF firmado (`51:152`, `:186`).
   - Para la **CGR** basta una firma, la del representante legal: la app entrega la «Hoja de trabajo para SIRECI»
     (`frontend/src/dominio/plan-firmado.ts:6`; `frontend/src/app/PlanesExportar.test.tsx:124`).
   Los plazos empiezan a contar desde la suscripción (`PantallaPlanes.tsx:288`). Por verificar en la app con un caso
   real: la dependencia carga el PDF y Control Interno registra (`docs/backend/SCRIPT_51.md:110`).
6. **Ejecutar y reportar.** La dependencia reporta avances con soporte (`Formularios.tsx:682`); la base solo lo permite a
   la dependencia (`supabase/40_suscribir_y_autovalidacion.sql:339-345`).
7. **Revisar avances y calificar.** Control Interno valida o devuelve (`Formularios.tsx:838`), observa
   (`Formularios.tsx:1037`), califica (`Formularios.tsx:955`) y verifica metas cumplidas (`SeguimientoDaci.tsx:1-3`).
8. **Prórrogas.** Las concede la Contraloría; Control Interno registra la solicitud y la decisión
   (`Norma.tsx:278`, `:386`; `supabase/44_prorrogas_y_escalar.sql:93`).
9. **Evaluación y cierre.** Control Interno registra la evaluación de la Contraloría (`Evaluacion.tsx:1-4`). Pasar el
   plan a «cerrado» **no tiene requisito** en la base hoy (brecha B7, `MATRIZ_PERMISOS_ROLES.md:276-279`).

**Hallazgos, incidencias y lo sancionatorio** (norma verificada por un agente con las fuentes oficiales el 9-dic-2026;
CLAUDE.md del proyecto, «PEDIDOS DE ERIKA (9-dic-2026)», frases 1 y 2):

- **Todo hallazgo es administrativo** y va al plan de mejoramiento; además puede tener incidencia
  **fiscal, disciplinaria, penal u otra** (Res. CGSC 1000.30.00.24.043 de 2024, art. 2, parágrafo único).
- La app guarda esas **connotaciones** en cada hallazgo (`supabase/13_planes_mejoramiento.sql:51-52`; la opción «otra»
  la agregó `supabase/20_norma_cgsc_y_memoria.sql:33-37`) y los **traslados** a otras autoridades (tabla `pm_traslados`,
  `supabase/18_planes_pdf_y_traslados.sql:14`). La lista técnica de la base incluye también «sancionatoria», aunque
  lo sancionatorio no es un tipo de hallazgo sino un proceso aparte (ver el punto siguiente).
- Si el plan obtiene **menos de 80 puntos**, la Dirección Técnica de la Contraloría de Cali «deberá solicitar» la
  actuación administrativa **sancionatoria fiscal** (art. 17 de la misma resolución; Ley 42 de 1993, arts. 99-104,
  que revivieron con la Sentencia C-209 de 2023 de la Corte Constitucional).
- La app calcula una **calificación estimada** con la fórmula del PM_01 (umbral `UMBRAL_CGSC = 80`,
  `frontend/src/dominio/planes.ts:399`; cálculo 20 % cumplimiento y 80 % efectividad, `:431-434`) para verlo a tiempo.
  **La calificación oficial es la de la Contraloría**; la app no la reemplaza.

### 5.3 Una cuenta nueva

1. El Super administrador (con su código MFA) abre Cuentas y roles → «Invitar usuario» o «Crear cuentas pendientes»
   (`PantallaCuentas.tsx:194`, `:491`).
2. La app llama a la función `gestion-cuentas`, que exige rol `admin` activo y sesión con código
   (`supabase/functions/gestion-cuentas/index.ts:54-62`) y solo acepta correos `@cali.gov.co`
   (`gestion-cuentas/index.ts:21`, `:95`).
3. Supabase envía la invitación; el usuario define su contraseña. Si el filtro del correo institucional gasta el enlace,
   el admin genera una **clave temporal** y la entrega en persona; la app obliga a cambiarla
   (`supabase/functions/gestion-cuentas/index.ts:200-203`).
4. Cada acción queda en `cuentas_eventos` y en la auditoría (`gestion-cuentas/index.ts:9-10`, `:70-71`).

---

## 6. Lo que hace el servidor sin que nadie intervenga

### 6.1 Funciones del servidor (Edge Functions de Supabase, Deno)

| Función           | Qué hace                                                                                                                                                               | Quién la llama                                                                                        | Estado en producción                                                                                                                    | Fuente                                                                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `respaldo`        | Copia de todas las tablas en `.json.gz` (formato 3) en el depósito privado `respaldos`; conserva las **14** más recientes; registra el resultado en `eventos_sistema`. | pg_cron todos los días 11:00 p. m. de Colombia (con `x-cron-clave`); el admin con «Crear copia ahora» | Activa, versión con `CONSERVAR = 14`; primera copia diaria verificada el 6-dic-2026                                                     | `supabase/functions/respaldo/index.ts:1-16`, `:40`; `docs/RESPALDOS.md:23-27`, `:38-44`                                                                               |
| `gestion-cuentas` | Crear, invitar, cambiar correo, enlace de contraseña, clave temporal, activar y desactivar cuentas (usa la llave de servicio, que nunca va en la app).                 | La app, solo el admin con MFA                                                                         | En uso (por verificar la versión desplegada)                                                                                            | `supabase/functions/gestion-cuentas/index.ts:1-13`, `:93-239`                                                                                                         |
| `resumen-semanal` | Correo semanal a cada secretario con requerimientos vencidos y por vencer y acciones de planes.                                                                        | pg_cron los lunes (tarea **desactivada**); el admin («Enviar prueba a mi correo»)                     | **Apagado**: tarea inactiva y casilla `resumen_activo` en falso por defecto; faltan los secretos SMTP (pendiente de DATIC)              | `supabase/functions/resumen-semanal/index.ts:1-17`; `supabase/14_seguridad_y_resumen.sql:28`; `supabase/21_programar_tareas_boveda.sql:66-68`; `docs/RESPALDOS.md:55` |
| `avisos-planes`   | Aviso diario por dependencia con acciones que vencen el siguiente día hábil y las vencidas en los últimos 7 días; nunca avisa dos veces lo mismo.                      | pg_cron de lunes a viernes (script 25, **siempre desactivado**); el admin en vista previa             | **No instalado**: el script 24 no se ejecutó en producción a propósito (no existe `pm_avisos`); despliegue de la función: por verificar | `supabase/functions/avisos-planes/index.ts:1-17`; `supabase/25_programar_avisos.sql:41-44`; evidencia `produccion_conteos_2026-12-07.md`                              |

### 6.2 Tareas programadas

| Tarea                                                 | Dónde corre                 | Horario                                                   | Qué hace                                                                                                                                                                | Fuente                                                                                                                       |
| ----------------------------------------------------- | --------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `respaldo-semanal` (nombre histórico; hoy **diaria**) | pg_cron + pg_net en la base | `0 4 * * *` UTC = 11:00 p. m. de Colombia, todos los días | Llama a la función `respaldo` leyendo la dirección y la clave de la bóveda (`ce_proyecto_url`, `ce_resumen_clave`).                                                     | `supabase/38_respaldo_diario.sql:107-108`; `supabase/21_programar_tareas_boveda.sql:30-33`, `:57`; `docs/RESPALDOS.md:52-58` |
| `resumen-semanal`                                     | pg_cron                     | `0 12 * * 1` UTC (lunes 7:00 a. m.)                       | Llamaría a `resumen-semanal`. **Desactivada**.                                                                                                                          | `supabase/21_programar_tareas_boveda.sql:66-68`                                                                              |
| `avisos-planes`                                       | pg_cron                     | `0 12 * * 1-5` UTC                                        | Solo si se ejecuta el script 25 (fuera del instalador); queda desactivada. **No instalada en producción** (por verificar en `cron.job`).                                | `supabase/25_programar_avisos.sql:41-44`                                                                                     |
| Mantener activo Supabase                              | GitHub Actions              | `0 13 * * *` y `0 1 * * *` UTC (8:00 a. m. y 8:00 p. m.)  | Consulta de solo lectura a `hoy_colombia()` con la clave publicable, para que el plan gratuito no pause el proyecto; también el proyecto de prueba.                     | `.github/workflows/mantener-activo.yml:1-21`, `:34-58`                                                                       |
| Copia externa cifrada                                 | GitHub Actions              | `0 12 * * 1` UTC (lunes 7:00 a. m.)                       | Descarga la copia de datos más reciente y todos los archivos, los cifra con AES-256 y los guarda como artefacto por **90 días**; falla si la copia tiene más de 3 días. | `.github/workflows/copia-externa.yml:1-17`, `:44-60`; `scripts/copia-externa.mjs:33`                                         |

Las demás tareas de GitHub (`pruebas.yml`, `frontend.yml`, `backend.yml`) corren en cada envío o PR y `publicar.yml` solo
a mano (`docs/DESPLIEGUE.md:169-172`); se describen en `CALIDAD_Y_PRUEBAS.md`.

---

## 7. Diferencias entre la 2.6.2 y la 3.0

Las dos están publicadas en el mismo sitio de GitHub Pages y usan **la misma base** (`.github/workflows/publicar.yml:48-80`).
La 3.0 es un porte pantalla por pantalla de la 2.x («mismo HTML y clases»: comentario de encabezado de cada pantalla,
por ejemplo `features/cuentas/PantallaCuentas.tsx:1-4`); la paridad del menú se comprueba con una prueba
(`frontend/src/dominio/menu.ts:1-2`).

| Tema                               | 2.6.2 (`src/`)                                                                                                    | 3.0 (`frontend/`)                                                            | Fuente                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Conexión a la base                 | Se cambia editando `config.js`, sin reconstruir                                                                   | Se fija **al construir** (variables `VITE_*`); Configuración solo la informa | `scripts/build.mjs:82-104`; `.github/workflows/publicar.yml:66-77`; `PantallaConfiguracion.tsx:4-6`         |
| Flujo de formulación (Planes)      | **No existe** (sin `formulacion_estado` ni análisis de causa)                                                     | Completo (§5.2)                                                              | `MATRIZ_PERMISOS_ROLES.md:306` (PB6)                                                                        |
| Botones que la base ya rechaza     | Reportar avance y editar acciones para admin y Control Interno; «Validar de inmediato»; suscribir sin la regla H1 | Alineados con la base                                                        | `MATRIZ_PERMISOS_ROLES.md:304-307` (PB4, PB5, PB7)                                                          |
| Proyectar respuesta                | No existe (no aparece en `src/js/`)                                                                               | Sí                                                                           | búsqueda «Proyectar respuesta» en `src/js/` sin resultados (7-dic-2026); `PantallaRequerimientos.tsx:27-71` |
| Seguimiento DACI y evaluación CGSC | No aparecen (`eval_cgsc` no está en `src/js/19-planes-*.js`)                                                      | Sí                                                                           | búsqueda del 7-dic-2026; `SeguimientoDaci.tsx`, `Evaluacion.tsx`                                            |
| Versión                            | `2.6.2`                                                                                                           | `3.0.0-f0` en `frontend/package.json`                                        | `package.json:3`; `frontend/package.json:3`                                                                 |

**Estado (corregido en la validación del 7-dic-2026):** la 2.6.2 está **retirada desde el 20-nov-2026**. La dirección
principal redirige a `/v3/` con `location.replace` (conserva los enlaces `#access_token=…` de invitación y recuperación) y
la salida de emergencia `?version=2` venció el 5-dic-2026 (`src/index.html:5-23`). Por eso los «botones que la base ya
rechaza» de la tabla anterior ya no los ve nadie; la recomendación de `MATRIZ_PERMISOS_ROLES.md:337` (retirarla o poner
aviso) ya estaba cumplida.

---

## 8. Debilidades conocidas de las funciones (honestas)

| #   | Debilidad                                                                                                                                                                                                                                                                               | Fuente                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | **Resuelto (9-dic-2026):** el botón se llama «Registrar la suscripción» y guarda quién firmó (script 43) y las dos firmas del PM_01 con el PDF firmado (script 51), ambos en producción. Queda por verificar con un caso real en la app.                                                 | `Oficio.tsx:206`, `:219`; `PantallaPlanes.tsx:1630`; `supabase/43_registrar_suscripcion.sql`; `supabase/51_suscripcion_dos_firmas.sql` |
| 2   | La nota «la revisión de Control Interno no aprueba ni refrenda» (D2) **no está** en la ayuda del estado «Validado».                                                                                                                                                                     | `frontend/src/dominio/formulacion.ts:28-31`                                                             |
| 3   | El Super administrador puede **enviar** la formulación en nombre de la dependencia (B3, decisión pendiente).                                                                                                                                                                            | `frontend/src/dominio/formulacion.ts:89-97`                                                             |
| 4   | Cerrar un plan y borrar hallazgos no piden requisito ni motivo (B7).                                                                                                                                                                                                                    | `MATRIZ_PERMISOS_ROLES.md:276-279`                                                                      |
| 5   | La dependencia no puede **proponer** una prórroga en la app (B9).                                                                                                                                                                                                                       | `MATRIZ_PERMISOS_ROLES.md:254-255`                                                                      |
| 6   | WhatsApp y correo de escalamiento se envían **a mano** (enlaces `wa.me` y `mailto:`); los correos automáticos (resumen y aviso diario) están apagados.                                                                                                                                  | `frontend/src/dominio/requerimientos.ts:238-250`; §6.1                                                  |
| 7   | El comentario de encabezado de `PantallaPlanes.tsx:6-7` dice que traslados, aprobación, prórrogas, informes y archivo «llegan en la entrega 4 (mientras tanto se hacen en la 2.x)», pero esos componentes ya existen y se usan (`PantallaPlanes.tsx:79-93`). Comentario desactualizado. | `frontend/src/features/planes/PantallaPlanes.tsx:1-7`, `:79-93`                                         |
| 8   | B11 (prórrogas editables por la API) y B12 (el enlace escalaba requerimientos ajenos) se corrigieron con el script 44, ejecutado en producción el 7-dic-2026 (8/8).                                                                                                                     | `supabase/44_prorrogas_y_escalar.sql:1-35`; evidencia `produccion_conteos_2026-12-07.md`                |

## 9. Por verificar

1. Qué versión de `gestion-cuentas` y `resumen-semanal` está desplegada hoy en producción y si `avisos-planes` está
   desplegada (sin la tabla `pm_avisos` no funcionaría).
2. Que cada regla de los scripts 39, 40 y 44 se comporte igual con un caso real en la app (las pruebas automáticas y las
   autoverificaciones sí pasaron; ver `CALIDAD_Y_PRUEBAS.md`).
3. (Resuelto: la 2.6.2 no se puede abrir desde el 5-dic-2026; `src/index.html:5-23`.)
4. Contenido actualizado de los manuales de `docs/manuales/` (Word y PDF): no se revisaron en esta tarea; por verificar
   si describen la 3.0.
5. Texto oficial de la Res. 1000.30.00.24.043 de 2024 de la Contraloría de Cali (calificación 0 o 2, prórrogas) y quién
   suscribe por delegación (`MATRIZ_PERMISOS_ROLES.md:350-355`).
