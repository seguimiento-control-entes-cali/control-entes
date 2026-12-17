# Funcionalidades · Control de Entes (versión 3.0, con notas de la 2.6.2)

Documento del expediente técnico para DATIC (**estado al 16 de diciembre de 2026**). Describe **cada módulo** de la aplicación, **qué ve
y qué hace cada rol** y el **flujo de uso** paso a paso, más lo que hace el servidor sin intervención de nadie.

- Cada afirmación lleva el archivo de donde se tomó (líneas en el «Anexo: evidencias»). Las rutas son relativas a la raíz
  del repositorio `seguimiento-control-entes-cali/control-entes`.
- Lo que se dedujo leyendo el código y no se comprobó ejecutando dice **«por verificar»**.
- Documentos hermanos del expediente (no se repiten aquí): `ARQUITECTURA.md` (piezas y flujo técnico de una petición),
  `MODELO_DE_DATOS.md` (tablas y funciones), `SEGURIDAD.md` (autenticación, RLS, Ley 1581), `CALIDAD_Y_PRUEBAS.md` e
  `INSTALACION_Y_MIGRACION.md`. La matriz detallada de permisos, con su contraste normativo, está en
  `docs/datic/MATRIZ_PERMISOS_ROLES.md` (la validación humana del DACI sigue pendiente).

**Regla de lectura.** La pantalla **solo decide qué se muestra**; quien permite o niega de verdad es la base de datos
(políticas RLS y funciones). Así lo dicen el propio código del menú (`frontend/src/dominio/menu.ts`) y el de roles. Cuando este documento dice «puede», se refiere a lo que la base permite; si la
pantalla difiere, se marca.

---

## 1. Roles

| Rol en la base    | Nombre en pantalla          | Alcance de lectura     | Fuente                                                          |
| ----------------- | --------------------------- | ---------------------- | --------------------------------------------------------------- |
| `admin`           | Super administrador         | Todas las dependencias | `supabase/01_schema.sql`; `frontend/src/dominio/roles.ts`  |
| `alcalde`         | Alcalde / Despacho          | Todas las dependencias | `supabase/01_schema.sql`; `frontend/src/dominio/roles.ts` |
| `control_interno` | Control Interno             | Todas las dependencias | `supabase/01_schema.sql`; `frontend/src/dominio/roles.ts` |
| `secretario`      | Secretario(a) / Director(a) | Solo su dependencia    | `supabase/01_schema.sql`; `frontend/src/dominio/roles.ts` |
| `enlace`          | Enlace operativo            | Solo su dependencia    | `supabase/01_schema.sql`; `frontend/src/dominio/roles.ts` |

- La columna `profiles.rol` solo admite esos cinco valores (`supabase/01_schema.sql`). Los tres primeros son
  «supervisión» y ven todo; secretario y enlace solo ven su dependencia.
- En este documento **«dependencia»** agrupa a `secretario` y `enlace` cuando tienen los mismos permisos (en Planes son
  idénticos: `docs/datic/MATRIZ_PERMISOS_ROLES.md`).
- **Verificación en dos pasos (MFA):** sin el código en la sesión, la base no le reconoce el rol al Super
  administrador nunca, y al Alcalde y a Control Interno si ya la activaron (`supabase/27_admin_exige_codigo.sql`).
  Una sesión sin rol no puede nada (`supabase/36_rol_nulo_niega.sql`, resumen en `MATRIZ_PERMISOS_ROLES.md`).
- El rol `ce_app` del script 37 **no es un rol de usuario**: es la conexión técnica del futuro backend
  (`supabase/37_rol_aplicacion.sql`). En producción **no existe** (evidencia del 7-dic-2026,
  `docs/datic/evidencias/produccion_conteos_2026-12-07.md`).

---

## 2. Mapa de módulos de la 3.0

La 3.0 tiene **20 pantallas** en el menú, organizadas en 7 grupos (`frontend/src/dominio/menu.ts`), cada una con
su ruta. Además hay pantallas de sesión (ingreso, mi cuenta) que
no están en el menú. «S» = supervisión (admin, alcalde, control_interno); «Todos» = los cinco roles.

| Grupo           | Pantalla (id)                                                | Quién la tiene en el menú               | Carpeta / archivo                                    | Menú            |
| --------------- | ------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------- | --------------- |
| Centro de mando | Centro de mando (`mando`)                                    | S                                       | `frontend/src/features/mando/PantallaMando.tsx`      | `menu.ts`    |
| Centro de mando | Expediente de dependencia / «Mi dependencia» (`dependencia`) | Todos                                   | `features/dependencia/PantallaExpediente.tsx`        | `menu.ts`    |
| Centro de mando | Notificaciones WhatsApp (`notificaciones`)                   | S                                       | `features/notificaciones/PantallaNotificaciones.tsx` | `menu.ts`    |
| Centro de mando | Informe ejecutivo / «Informe de mi dependencia» (`informe`)  | Todos                                   | `features/informe/PantallaInforme.tsx`               | `menu.ts`    |
| Operación       | Tablero y métricas (`tablero`)                               | Todos                                   | `features/requerimientos/PantallaTablero.tsx`        | `menu.ts`    |
| Operación       | Requerimientos (`requerimientos`), con «Proyectar respuesta» | Todos                                   | `features/requerimientos/PantallaRequerimientos.tsx` | `menu.ts`    |
| Operación       | Cargar respuesta ORFEO (`carga`)                             | admin, secretario, enlace               | `features/requerimientos/PantallaCarga.tsx`          | `menu.ts`    |
| Operación       | Alertas y escalamiento (`alertas`)                           | admin, alcalde, control_interno, enlace | `features/requerimientos/PantallaAlertas.tsx`        | `menu.ts` |
| Mejoramiento    | Planes de mejoramiento / «Mis acciones de mejora» (`planes`) | Todos                                   | `features/planes/` (13 archivos)                     | `menu.ts`    |
| Directorio      | Entes de control (`entes`) y Dependencias (`dependencias`)   | S                                       | `features/catalogos/PantallaCatalogo.tsx`            | `menu.ts` |
| Directorio      | Directorio del gabinete (`directorio`)                       | S                                       | `features/directorio/PantallaDirectorio.tsx`         | `menu.ts`    |
| Analítica       | Cumplimiento por secretaría (`cumplimiento`)                 | S                                       | `features/cumplimiento/PantallaCumplimiento.tsx`     | `menu.ts`    |
| Analítica       | Cruces y temas (`cruces`)                                    | Todos                                   | `features/cruces/PantallaCruces.tsx`                 | `menu.ts`    |
| Analítica       | Histórico de radicados (`historico`)                         | Todos                                   | `features/historico/PantallaHistorico.tsx`           | `menu.ts`    |
| Analítica       | Reportes y exportación (`reportes`)                          | S                                       | `features/requerimientos/PantallaReportes.tsx`       | `menu.ts`    |
| Seguridad       | Actividad y cambios (`actividad`)                            | S                                       | `features/actividad/PantallaActividad.tsx`           | `menu.ts`    |
| Seguridad       | Auditoría (`auditoria`)                                      | S                                       | `features/auditoria/PantallaAuditoria.tsx`           | `menu.ts`    |
| Seguridad       | Cuentas y roles (`cuentas`)                                  | admin                                   | `features/cuentas/PantallaCuentas.tsx`               | `menu.ts`    |
| Sistema         | Configuración (`config`)                                     | admin                                   | `features/configuracion/` (4 archivos)               | `menu.ts`    |

Pantalla inicial: supervisión abre el Centro de mando; secretario y enlace abren «Mi dependencia»
(`frontend/src/dominio/menu.ts`). En el celular hay una barra inferior con hasta 4 accesos por rol.

Carpetas de `frontend/src/features/` que **no** son módulos de negocio: `navegacion/` (marco, menú, aviso de versión
nueva y reporte de errores) y `sesion/` (ingreso, definir contraseña, MFA y «Mi cuenta»).

---

## 3. Funciones de cada módulo

### 3.1 Requerimientos de los entes de control (grupo Operación)

Un **requerimiento** es una solicitud de un ente de control (Contraloría, Procuraduría, Personería…) a una dependencia,
con fecha límite de respuesta.

| Función                       | Qué hace                                                                                                                                                                                                                                                                    | Quién (base)                                                                         | Fuente                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consultar                     | Lista con filtros, semáforo y ficha de detalle.                                                                                                                                                                                                                             | Todos (secretario y enlace, solo lo suyo)                                            | `supabase/01_schema.sql`; `features/requerimientos/PantallaRequerimientos.tsx`                                                                      |
| Registrar uno nuevo           | Ventana «Nuevo requerimiento».                                                                                                                                                                                                                                              | admin y enlace (el enlace, solo de su dependencia)                                   | `PantallaRequerimientos.tsx`; `features/requerimientos/comun.tsx`; `supabase/01_schema.sql`                                          |
| Proyectar respuesta           | Descarga un borrador del oficio de respuesta en la **plantilla Word (.docx) de la dependencia**, con lo pendiente resaltado en amarillo; el recuadro de radicado lo llena ORFEO al radicar. Si la dependencia no tiene plantilla, avisa que la pida al Super administrador. | Quien puede cerrar (admin, secretario, enlace), con el requerimiento abierto         | `PantallaRequerimientos.tsx`; `frontend/src/dominio/oficio-respuesta.ts`; `supabase/30_proyectar_respuesta.sql`                       |
| Cerrar con la respuesta ORFEO | Radicado ORFEO de salida (10 a 20 dígitos), fecha de envío (no futura ni anterior a la radicación) y **PDF obligatorio** (máx. 10 MB, con huella SHA-256).                                                                                                                  | admin (cualquiera), secretario y enlace (los suyos)                                  | `features/requerimientos/PantallaCarga.tsx`; `supabase/39_alinear_permisos_planes.sql`                                            |
| Semáforo                      | Cerrado → verde; abierto con `dias_rojo` días o menos para la fecha límite (o vencido) → rojo («Crítico»); si no, amarillo («En término»). Umbral por defecto 5, configurable.                                                                                              | Automático                                                                           | `frontend/src/dominio/semaforo.ts`; vista `v_requerimientos` en `supabase/22_fecha_colombia.sql`                                                 |
| Alertas y escalamiento        | Lista de críticos y vencidos; registra el escalamiento y abre WhatsApp (`wa.me`) o el correo (`mailto:`) con el mensaje armado. **No envía por API**: el usuario envía desde su WhatsApp o su correo.                                                                       | admin, alcalde, control_interno, enlace (el enlace, solo lo suyo desde el script 44) | `features/requerimientos/PantallaAlertas.tsx`; `frontend/src/dominio/requerimientos.ts`; `supabase/44_prorrogas_y_escalar.sql` |
| Tablero y métricas            | Semáforo de cumplimiento por vigencia.                                                                                                                                                                                                                                      | Todos                                                                                | `features/requerimientos/PantallaTablero.tsx`; `menu.ts`                                                                                            |
| Reportes y exportación        | Consolidado por vigencia; imprimir y exportar CSV.                                                                                                                                                                                                                          | Supervisión                                                                          | `features/requerimientos/PantallaReportes.tsx`                                                                                                    |
| Borrar un requerimiento       | **No existe**: no hay política de borrado.                                                                                                                                                                                                                                  | Nadie                                                                                | `MATRIZ_PERMISOS_ROLES.md` (`01_schema.sql`)                                                                                                        |

### 3.2 Centro de mando, expediente, informe y notificaciones

| Función                   | Qué hace                                                                                                                                         | Quién                                                    | Fuente                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Centro de mando           | Mosaico por dependencia (ventana móvil de 90 días), cola de casos, resumen y «Modo despacho»; incluye una tarjeta resumen de Planes.             | Supervisión                                              | `features/mando/PantallaMando.tsx`; `features/planes/ResumenPlanes.tsx`; `docs/REGLAS_DE_NEGOCIO.md`                                    |
| Expediente de dependencia | Desempeño, pendientes y tendencia de una dependencia; descarga del reporte.                                                                      | Todos (secretario y enlace: la suya)                     | `features/dependencia/PantallaExpediente.tsx`                                                                                                  |
| Informe ejecutivo         | Documento con gráficos; «Descargar PDF» registra el informe con una **huella SHA-256** de los registros usados y abre la impresión; también CSV. | Todos (secretario y enlace: el de su dependencia)        | `features/informe/PantallaInforme.tsx`                                                                                 |
| Notificaciones WhatsApp   | Bitácora de avisos enviados a secretarios y directores, exportación y «Modo despacho». El envío abre `wa.me` con el mensaje (manual).            | Supervisión (registrar: admin, alcalde, control_interno) | `features/notificaciones/PantallaNotificaciones.tsx`; `frontend/src/dominio/notificaciones.ts`; `supabase/04_directorio_notificaciones.sql` |

### 3.3 Directorio y catálogos

| Función                         | Qué hace                                                                                                          | Quién                      | Fuente                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Entes de control y Dependencias | Ver y (solo admin) crear o editar. En Dependencias, el admin sube la **plantilla de oficio** (.docx) de cada una. | Ver: todos · editar: admin | `features/catalogos/PantallaCatalogo.tsx`; `supabase/01_schema.sql`           |
| Directorio del gabinete         | Un responsable por dependencia: nombre, celular de WhatsApp y correo institucional.                               | Editar: admin y alcalde    | `features/directorio/PantallaDirectorio.tsx`; `supabase/04_directorio_notificaciones.sql` |

Sobre el celular: hoy se guarda en claro; el cifrado (`supabase/42_cifrado_celular.sql`) está construido y validado, y **no
se ha ejecutado** en ninguna base. Desde el script 41 la auditoría deja de guardar el celular completo
(`supabase/41_auditoria_oculta_celular.sql`). Detalle en `SEGURIDAD.md`.

### 3.4 Analítica

| Función                     | Qué hace                                                                                                                                            | Quién                                            | Fuente                                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Cumplimiento por secretaría | Quién responde tarde o incumple: tasa = incumplimientos / evaluables; rojo ≥ 40 %, verde < 20 %, «muestra insuficiente» con menos de 10 evaluables. | Supervisión                                      | `features/cumplimiento/PantallaCumplimiento.tsx`; `docs/REGLAS_DE_NEGOCIO.md`                                   |
| Cruces y temas              | Clasifica por tema y alerta cuando varios entes piden sobre el mismo caso (cruce exacto por identificador o mismo tema en 90 días).                 | Ver: todos · clasificar y confirmar: supervisión | `features/cruces/PantallaCruces.tsx`; `docs/REGLAS_DE_NEGOCIO.md`; `supabase/08_cruces_temas.sql` |
| Histórico de radicados      | Consulta de las vigencias 2024 a 2026 consolidadas desde los Excel de control.                                                                      | Todos (secretario y enlace: lo suyo)             | `features/historico/PantallaHistorico.tsx`; `menu.ts`; `supabase/03_historico.sql`                          |
| Cargar Excel de control     | Lee el Excel de la vigencia, muestra vista previa y no guarda nada hasta confirmar.                                                                 | Solo admin                                       | `features/configuracion/VentanaExcel.tsx`; `PantallaConfiguracion.tsx`; `supabase/16_carga_excel.sql`   |

### 3.5 Planes de mejoramiento (grupo Mejoramiento)

Es el módulo más grande (13 archivos en `frontend/src/features/planes/`, unas 7.000 líneas). Estructura: **plan →
hallazgos → acciones → avances** (`CHANGELOG.md`).

| Función                                | Qué hace                                                                                                                                                                                  | Quién (base)                                                        | Fuente                                                                                                                            |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Consultar                              | Resumen general, ficha de cada plan con medidor de cumplimiento, acciones, historial de avances; para la dependencia, «Mis acciones de mejora» y «Hallazgos por formular».                | Todos (dependencia: lo suyo)                                        | `PantallaPlanes.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                     |
| Crear plan o hallazgo a mano           | Ventana «Nuevo plan» con la norma CGSC; el plan nace «en formulación» y el hallazgo «en borrador».                                                                                        | admin y control_interno                                             | `features/planes/Norma.tsx`; `Formularios.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                    |
| Importar                               | Desde Excel (formatos PM_01 CGSC y CGR) o desde el **informe final en PDF** (pdf.js); el archivo original queda en el archivo documental. La dependencia también puede cargar su informe. | admin, control_interno y dependencia (ver §5.2)                     | `features/planes/Importar.tsx`; `CHANGELOG.md`; `MATRIZ_PERMISOS_ROLES.md`                                |
| Formular causa y acciones              | Análisis de causa en el formato de Calidad MEDE01.05.02.P019.F002 (4 pestañas) y acciones; «Enviar a Control Interno».                                                                    | Solo la dependencia dueña, en borrador o devuelto                   | `features/planes/Formulacion.tsx`; `frontend/src/dominio/formulacion.ts`; `MATRIZ_PERMISOS_ROLES.md`    |
| Validar o devolver la formulación      | Control Interno valida o devuelve con observación; nadie valida lo que él mismo envió.                                                                                                    | control_interno; admin como respaldo                                | `Formulacion.tsx`; `frontend/src/dominio/formulacion.ts`; `supabase/40_suscribir_y_autovalidacion.sql`          |
| Fecha de cargue en el SIA Contralorías | Anota cuándo se cargó el hallazgo validado en el SIA.                                                                                                                                     | admin, control_interno y dependencia (validados)                    | `Formulacion.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                                             |
| Cargar el plan firmado (PM_01)         | Con todos los hallazgos validados, el plan vuelve a la dependencia: lo imprime en el PM_01 oficial (firmas una bajo otra), lo firman el representante legal y el ordenador del gasto, y la dependencia carga el PDF firmado con el nombre del ordenador del gasto. | La dependencia del plan; admin como respaldo (Control Interno no)  | `Oficio.tsx`; `frontend/src/dominio/plan-firmado.ts`; `supabase/51_suscripcion_dos_firmas.sql`; `frontend/src/dominio/plantilla-cgsc.ts` |
| Registrar la suscripción               | Pasa el plan a «en ejecución» con fecha, radicado y nombre y cargo del representante legal (script 43); en PM_01 exige además el ordenador del gasto y el PDF firmado (script 51) y que **todos** los hallazgos estén validados (regla H1). Quien cargó el PDF no registra. | control_interno; admin como respaldo                               | `Oficio.tsx`; `PantallaPlanes.tsx`; `supabase/40_suscribir_y_autovalidacion.sql`; `supabase/51_suscripcion_dos_firmas.sql` |
| Reportar avance                        | Avance con soporte (PDF o radicado ORFEO); solo con el plan suscrito y el hallazgo validado.                                                                                              | Solo la dependencia                                                 | `Formularios.tsx`; `frontend/src/datos/supabase/index.ts`; `supabase/40_suscribir_y_autovalidacion.sql`       |
| Validar o devolver un avance           | Revisión de Control Interno; nadie valida lo que él mismo reportó.                                                                                                                        | control_interno; admin como respaldo                                | `Formularios.tsx`; `frontend/src/datos/supabase/index.ts`; `MATRIZ_PERMISOS_ROLES.md`                                 |
| Observación de Control Interno         | Observación en una acción; la dependencia la marca atendida.                                                                                                                              | admin y control_interno                                             | `Formularios.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                                   |
| Calificación CGSC                      | Cumplimiento y efectividad por acción (Res. 24.043: 0 o 2, texto oficial por verificar).                                                                                                  | admin y control_interno                                             | `Formularios.tsx`; `PantallaPlanes.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                  |
| Seguimiento del DACI a metas           | Verificación de las metas cumplidas.                                                                                                                                                      | admin y control_interno                                             | `features/planes/SeguimientoDaci.tsx`; `supabase/31_seguimiento_daci_metas.sql`                                           |
| Evaluación de la Contraloría           | Registra el puntaje del plan y, por hallazgo, si la acción fue efectiva, parcial o no efectiva.                                                                                           | admin y control_interno                                             | `features/planes/Evaluacion.tsx`; `supabase/28_planes_quien_hace_que.sql`                                               |
| Prórrogas                              | Registrar la solicitud y luego la decisión de la Contraloría (concedida o negada) con `pm_resolver_prorroga`; desde el script 44, solo por esa función.                                   | admin y control_interno (la dependencia no puede proponerla)        | `features/planes/Norma.tsx`; `PantallaPlanes.tsx`; `supabase/44_prorrogas_y_escalar.sql`      |
| Informes semestrales de avance         | Registro de los informes semestrales.                                                                                                                                                     | admin y control_interno                                             | `features/planes/Norma.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                           |
| Traslados de hallazgos                 | Trasladar un hallazgo a otro organismo o dependencia.                                                                                                                                     | admin y control_interno                                             | `features/planes/Traslados.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                       |
| Oficio de remisión y notificar         | Oficio de remisión del informe y aviso a la dependencia.                                                                                                                                  | admin y control_interno                                             | `features/planes/Oficio.tsx`                                                                                   |
| Exportar                               | El plan en el formato de cada contraloría; copia en el archivo documental.                                                                                                                | Todos los que ven el plan (copia: quien edita)                      | `features/planes/Exportar.tsx`                                                                                         |
| Archivo documental                     | Documentos del plan; la dependencia sube los suyos.                                                                                                                                       | Subir: admin, control_interno y dependencia                         | `features/planes/Memoria.tsx`; `MATRIZ_PERMISOS_ROLES.md`                                                  |
| Papelera                               | Lo que se elimina (planes, hallazgos, acciones, traslados) se restaura con todo lo que se eliminó junto; los documentos solo los borra definitivamente el admin.                          | Ver y restaurar: admin y control_interno · borrar definitivo: admin | `PantallaPlanes.tsx`; `Memoria.tsx`; `docs/RESPALDOS.md`; `MATRIZ_PERMISOS_ROLES.md`              |
| Alerta e informe de incumplimiento     | Porcentaje de incumplimiento por dependencia.                                                                                                                                             | Según lo que ve cada rol                                            | `PantallaPlanes.tsx`                                                                                                  |

Indicadores (Formulario 14.1 de la CGR): CPM = Σ PLAVI / Σ PAAVI y AP = Σ PLAI / Σ plazo, **solo con avances validados**;
una acción vence cuando pasa su fecha sin 100 %; se alerta 30 días antes (`docs/REGLAS_DE_NEGOCIO.md`).

### 3.6 Seguridad y sistema

| Función             | Qué hace                                                                                                                                                                                                                                                               | Quién                                              | Fuente                                                                                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Actividad y cambios | Cuatro pestañas: quién modificó qué, seguimiento de notificaciones, actividad por usuario e informes generados.                                                                                                                                                        | Supervisión (cada usuario ve sus propios ingresos) | `features/actividad/PantallaActividad.tsx`; `supabase/05_actividad_informes.sql`                                                |
| Auditoría           | Bitácora inmutable encadenada con SHA-256; botón «verificar» la cadena completa. Nadie la edita ni la borra.                                                                                                                                                           | Supervisión                                        | `features/auditoria/PantallaAuditoria.tsx`; `frontend/src/datos/supabase/index.ts`; `MATRIZ_PERMISOS_ROLES.md`      |
| Cuentas y roles     | Cuentas por dependencia y otras cuentas; invitar, preparar sin correo, activar, cambiar titular (correo), reenviar enlace, **clave temporal** entregada en persona (obliga a cambiarla), activar y desactivar. Todo pasa por la función `gestion-cuentas`.             | Solo admin con MFA                                 | `features/cuentas/PantallaCuentas.tsx`; `supabase/functions/gestion-cuentas/index.ts`          |
| Configuración       | Parámetros del semáforo, resumen semanal por correo, aviso diario de planes, carga del Excel de control, **copias de seguridad** (crear ahora, listar, descargar; verificar archivos y ZIP con manifiesto), salud del sistema y conexión (solo informativa en la 3.0). | Solo admin                                         | `features/configuracion/PantallaConfiguracion.tsx`; `ArchivosRespaldo.tsx` |
| Ingreso y mi cuenta | Correo institucional, contraseña (mínimo 10 caracteres con letras y números) y código de la app autenticadora; recuperar contraseña; cambiar la propia y administrar el MFA.                                                                                           | Todos                                              | `features/sesion/PantallaIngreso.tsx`; `features/sesion/MiCuenta.tsx`; `frontend/src/dominio/seguridad.ts`                      |

---

## 4. Qué ve y qué hace cada rol (resumen)

Fuente: `docs/datic/MATRIZ_PERMISOS_ROLES.md` §3 (líneas 91-180), con el menú de `frontend/src/dominio/menu.ts`.

| Rol                     | Ve                                                                                                                                     | Hace                                                                                                                                                                                                                                                                                                                     | No hace                                                                                                                                 |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Super administrador** | Todo, las 20 pantallas                                                                                                                 | Cuentas, catálogos, plantillas de oficio, configuración, copias, carga del Excel. Registra, corrige y cierra requerimientos de cualquier dependencia. En Planes: crea planes y hallazgos, importa, envía la formulación (⚠ B3), y como **respaldo** de Control Interno valida, califica, suscribe y registra prórrogas. | Escribir la causa o las acciones; reportar avances; validar lo que él mismo envió o reportó (`supabase/40_*.sql`). |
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
   (`PantallaRequerimientos.tsx`). Alternativa masiva: el admin carga el Excel de control y los casos abiertos
   del histórico pasan a Requerimientos.
2. **Seguimiento.** El semáforo se calcula con la fecha de Colombia (`supabase/22_fecha_colombia.sql`;
   `frontend/src/dominio/semaforo.ts`).
3. **Escalar (si está en rojo).** Supervisión o el enlace registran el escalamiento y abren WhatsApp o el correo con el
   mensaje (`PantallaAlertas.tsx`; `frontend/src/dominio/requerimientos.ts`).
4. **Proyectar respuesta.** La dependencia descarga el borrador en su plantilla, completa lo resaltado y lo radica en
   ORFEO (`PantallaRequerimientos.tsx`).
5. **Cerrar.** En «Cargar respuesta ORFEO» escribe el radicado de salida, la fecha y adjunta el PDF; la base comprueba
   rol, dependencia, formato del radicado, fechas y la huella del PDF antes de cerrar
   (`supabase/39_alinear_permisos_planes.sql`). La app muestra la huella.
6. **Medición.** El cierre alimenta Cumplimiento, Tablero, Expediente e Informe (reglas en `docs/REGLAS_DE_NEGOCIO.md`).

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

1. **Crear o importar.** Control Interno (o el admin) crea el plan con «Nuevo plan» (`Norma.tsx`) o lo importa desde
   Excel o desde el PDF del informe final; el plan nace «en formulación». La
   dependencia también puede cargar el informe: entra en formulación y solo con sus acciones. Excepción aprobada: «Importar Excel» de un plan **ya suscrito** con avances
   validados, solo admin y Control Interno.
2. **Formular.** La dependencia ve el hallazgo en «Hallazgos por formular» (`PantallaPlanes.tsx`),
   diligencia el análisis de causa y las acciones, y lo envía. Solo puede hacerlo en borrador o
   devuelto.
3. **Revisar.** Control Interno ve «Pendientes de revisión» (`PantallaPlanes.tsx`) y valida o devuelve con
   observación. La base impide validar lo que uno mismo envió.
4. **SIA.** Con el hallazgo validado, la dependencia anota la fecha de cargue en el SIA Contralorías
   (`Formulacion.tsx`).
5. **Firmar y registrar la suscripción** (scripts 43 y 51, en producción; `docs/backend/SCRIPT_51.md` §1):
   - Control Interno valida la formulación de **todos** los hallazgos y el plan **vuelve a la dependencia**.
   - La dependencia lo imprime en el **PM_01 oficial** de la Contraloría de Cali (bloque de firmas una bajo otra,
     `frontend/src/dominio/plantilla-cgsc.ts`) con **dos firmas**: el **representante legal** (el Alcalde o su
     delegado) y el **ordenador del gasto** (el secretario de la dependencia).
   - La dependencia **carga el PDF firmado** (`Oficio.tsx`; `supabase/51_suscripcion_dos_firmas.sql`).
   - Control Interno **registra** la suscripción (`Oficio.tsx`): no aprueba ni refrenda (Ley 87 de 1993,
     art. 12, parágrafo). **Quien cargó el PDF no registra**; el admin queda como respaldo.
   - La base exige acciones en todos los hallazgos y la formulación validada (`supabase/40_suscribir_y_autovalidacion.sql`);
     en PM_01, además, el ordenador del gasto y el PDF firmado.
   - Para la **CGR** basta una firma, la del representante legal: la app entrega la «Hoja de trabajo para SIRECI»
     (`frontend/src/dominio/plan-firmado.ts`; `frontend/src/app/PlanesExportar.test.tsx`).
   Los plazos empiezan a contar desde la suscripción. Por verificar en la app con un caso
   real: la dependencia carga el PDF y Control Interno registra.
6. **Ejecutar y reportar.** La dependencia reporta avances con soporte (`Formularios.tsx`); la base solo lo permite a
   la dependencia.
7. **Revisar avances y calificar.** Control Interno valida o devuelve (`Formularios.tsx`), observa, califica y verifica metas cumplidas.
8. **Prórrogas.** Las concede la Contraloría; Control Interno registra la solicitud y la decisión
   (`Norma.tsx`; `supabase/44_prorrogas_y_escalar.sql`).
9. **Evaluación y cierre.** Control Interno registra la evaluación de la Contraloría (`Evaluacion.tsx`). Pasar el
   plan a «cerrado» **no tiene requisito** en la base hoy (brecha B7, `MATRIZ_PERMISOS_ROLES.md`).

**Hallazgos, incidencias y lo sancionatorio** (norma verificada con las fuentes oficiales):

- **Todo hallazgo es administrativo** y va al plan de mejoramiento; además puede tener incidencia
  **fiscal, disciplinaria, penal u otra** (Res. CGSC 1000.30.00.24.043 de 2024, art. 2, parágrafo único).
- La app guarda esas **connotaciones** en cada hallazgo (`supabase/13_planes_mejoramiento.sql`; la opción «otra»
  la agregó `supabase/20_norma_cgsc_y_memoria.sql`) y los **traslados** a otras autoridades (tabla `pm_traslados`,
  `supabase/18_planes_pdf_y_traslados.sql`). La lista técnica de la base incluye también «sancionatoria», aunque
  lo sancionatorio no es un tipo de hallazgo sino un proceso aparte (ver el punto siguiente).
- Si el plan obtiene **menos de 80 puntos**, la Dirección Técnica de la Contraloría de Cali «deberá solicitar» la
  actuación administrativa **sancionatoria fiscal** (art. 17 de la misma resolución; Ley 42 de 1993, arts. 99-104,
  que revivieron con la Sentencia C-209 de 2023 de la Corte Constitucional).
- La app calcula una **calificación estimada** con la fórmula del PM_01 (umbral `UMBRAL_CGSC = 80`,
  `frontend/src/dominio/planes.ts`; cálculo 20 % cumplimiento y 80 % efectividad) para verlo a tiempo.
  **La calificación oficial es la de la Contraloría**; la app no la reemplaza.

### 5.3 Una cuenta nueva

1. El Super administrador (con su código MFA) abre Cuentas y roles → «Invitar usuario» o «Crear cuentas pendientes»
   (`PantallaCuentas.tsx`).
2. La app llama a la función `gestion-cuentas`, que exige rol `admin` activo y sesión con código
   (`supabase/functions/gestion-cuentas/index.ts`) y solo acepta correos `@cali.gov.co`.
3. Supabase envía la invitación; el usuario define su contraseña. Si el filtro del correo institucional gasta el enlace,
   el admin genera una **clave temporal** y la entrega en persona; la app obliga a cambiarla
   (`supabase/functions/gestion-cuentas/index.ts`).
4. Cada acción queda en `cuentas_eventos` y en la auditoría (`gestion-cuentas/index.ts`).

---

## 6. Lo que hace el servidor sin que nadie intervenga

### 6.1 Funciones del servidor (Edge Functions de Supabase, Deno)

| Función           | Qué hace                                                                                                                                                               | Quién la llama                                                                                        | Estado en producción                                                                                                                    | Fuente                                                                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `respaldo`        | Copia de todas las tablas en `.json.gz` (formato 3) en el depósito privado `respaldos`; conserva las **14** más recientes; registra el resultado en `eventos_sistema`. | pg_cron todos los días 11:00 p. m. de Colombia (con `x-cron-clave`); el admin con «Crear copia ahora» | Activa, versión con `CONSERVAR = 14`; copia diaria verificada                                                     | `supabase/functions/respaldo/index.ts`; `docs/RESPALDOS.md`                                                                               |
| `gestion-cuentas` | Crear, invitar, cambiar correo, enlace de contraseña, clave temporal, activar y desactivar cuentas (usa la llave de servicio, que nunca va en la app).                 | La app, solo el admin con MFA                                                                         | En uso (por verificar la versión desplegada)                                                                                            | `supabase/functions/gestion-cuentas/index.ts`                                                                                                         |
| `resumen-semanal` | Correo semanal a cada secretario con requerimientos vencidos y por vencer y acciones de planes.                                                                        | pg_cron los lunes (tarea **desactivada**); el admin («Enviar prueba a mi correo»)                     | **Apagado**: tarea inactiva y casilla `resumen_activo` en falso por defecto; faltan los secretos SMTP (pendiente de DATIC)              | `supabase/functions/resumen-semanal/index.ts`; `supabase/14_seguridad_y_resumen.sql`; `supabase/21_programar_tareas_boveda.sql`; `docs/RESPALDOS.md` |
| `avisos-planes`   | Aviso diario por dependencia con acciones que vencen el siguiente día hábil y las vencidas en los últimos 7 días; nunca avisa dos veces lo mismo.                      | pg_cron de lunes a viernes (script 25, **siempre desactivado**); el admin en vista previa             | **No instalado**: el script 24 no se ejecutó en producción a propósito (no existe `pm_avisos`); despliegue de la función: por verificar | `supabase/functions/avisos-planes/index.ts`; `supabase/25_programar_avisos.sql`; evidencia `produccion_conteos_2026-12-07.md`                              |

### 6.2 Tareas programadas

| Tarea                                                 | Dónde corre                 | Horario                                                   | Qué hace                                                                                                                                                                | Fuente                                                                                                                       |
| ----------------------------------------------------- | --------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `respaldo-semanal` (nombre histórico; hoy **diaria**) | pg_cron + pg_net en la base | `0 4 * * *` UTC = 11:00 p. m. de Colombia, todos los días | Llama a la función `respaldo` leyendo la dirección y la clave de la bóveda (`ce_proyecto_url`, `ce_resumen_clave`).                                                     | `supabase/38_respaldo_diario.sql`; `supabase/21_programar_tareas_boveda.sql`; `docs/RESPALDOS.md` |
| `resumen-semanal`                                     | pg_cron                     | `0 12 * * 1` UTC (lunes 7:00 a. m.)                       | Llamaría a `resumen-semanal`. **Desactivada**.                                                                                                                          | `supabase/21_programar_tareas_boveda.sql`                                                                              |
| `avisos-planes`                                       | pg_cron                     | `0 12 * * 1-5` UTC                                        | Solo si se ejecuta el script 25 (fuera del instalador); queda desactivada. **No instalada en producción** (por verificar en `cron.job`).                                | `supabase/25_programar_avisos.sql`                                                                                     |
| Mantener activo Supabase                              | GitHub Actions              | `0 13 * * *` y `0 1 * * *` UTC (8:00 a. m. y 8:00 p. m.)  | Consulta de solo lectura a `hoy_colombia()` con la clave publicable, para que el plan gratuito no pause el proyecto; también el proyecto de prueba.                     | `.github/workflows/mantener-activo.yml`                                                                       |
| Copia externa cifrada                                 | GitHub Actions              | `0 12 * * 1` UTC (lunes 7:00 a. m.)                       | Descarga la copia de datos más reciente y todos los archivos, los cifra con AES-256 y los guarda como artefacto por **90 días**; falla si la copia tiene más de 3 días. | `.github/workflows/copia-externa.yml`; `scripts/copia-externa.mjs`                                         |

Las demás tareas de GitHub (`pruebas.yml`, `frontend.yml`, `backend.yml`) corren en cada envío o PR y `publicar.yml` solo
a mano; se describen en `CALIDAD_Y_PRUEBAS.md`.

---

## 7. Diferencias entre la 2.6.2 y la 3.0

Las dos están publicadas en el mismo sitio de GitHub Pages y usan **la misma base** (`.github/workflows/publicar.yml`).
La 3.0 es un porte pantalla por pantalla de la 2.x («mismo HTML y clases»: comentario de encabezado de cada pantalla,
por ejemplo `features/cuentas/PantallaCuentas.tsx`); la paridad del menú se comprueba con una prueba.

| Tema                               | 2.6.2 (`src/`)                                                                                                    | 3.0 (`frontend/`)                                                            | Fuente                                                                                                      |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Conexión a la base                 | Se cambia editando `config.js`, sin reconstruir                                                                   | Se fija **al construir** (variables `VITE_*`); Configuración solo la informa | `scripts/build.mjs`; `.github/workflows/publicar.yml`; `PantallaConfiguracion.tsx`         |
| Flujo de formulación (Planes)      | **No existe** (sin `formulacion_estado` ni análisis de causa)                                                     | Completo (§5.2)                                                              | `MATRIZ_PERMISOS_ROLES.md` (PB6)                                                                        |
| Botones que la base ya rechaza     | Reportar avance y editar acciones para admin y Control Interno; «Validar de inmediato»; suscribir sin la regla H1 | Alineados con la base                                                        | `MATRIZ_PERMISOS_ROLES.md` (PB4, PB5, PB7)                                                          |
| Proyectar respuesta                | No existe (no aparece en `src/js/`)                                                                               | Sí                                                                           | búsqueda «Proyectar respuesta» en `src/js/` sin resultados; `PantallaRequerimientos.tsx` |
| Seguimiento DACI y evaluación CGSC | No aparecen (`eval_cgsc` no está en `src/js/19-planes-*.js`)                                                      | Sí                                                                           | búsqueda en el código; `SeguimientoDaci.tsx`, `Evaluacion.tsx`                                            |
| Versión                            | `2.6.2`                                                                                                           | `3.0.0-f0` en `frontend/package.json`                                        | `package.json`; `frontend/package.json`                                                                 |

**Estado:** la 2.6.2 está **retirada desde el 20-nov-2026**. La dirección
principal redirige a `/v3/` con `location.replace` (conserva los enlaces `#access_token=…` de invitación y recuperación) y
la salida de emergencia `?version=2` venció el 5-dic-2026 (`src/index.html`). Por eso los «botones que la base ya
rechaza» de la tabla anterior ya no los ve nadie; la recomendación de `MATRIZ_PERMISOS_ROLES.md` (retirarla o poner
aviso) ya estaba cumplida.

---

## 8. Debilidades conocidas de las funciones (honestas)

| #   | Debilidad                                                                                                                                                                                                                                                                               | Fuente                                                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| 1   | **Resuelto:** el botón se llama «Registrar la suscripción» y guarda quién firmó (script 43) y las dos firmas del PM_01 con el PDF firmado (script 51), ambos en producción. Queda por verificar con un caso real en la app.                                                 | `Oficio.tsx`; `PantallaPlanes.tsx`; `supabase/43_registrar_suscripcion.sql`; `supabase/51_suscripcion_dos_firmas.sql` |
| 2   | La nota «la revisión de Control Interno no aprueba ni refrenda» (D2) **no está** en la ayuda del estado «Validado».                                                                                                                                                                     | `frontend/src/dominio/formulacion.ts`                                                             |
| 3   | El Super administrador puede **enviar** la formulación en nombre de la dependencia (B3, decisión pendiente).                                                                                                                                                                            | `frontend/src/dominio/formulacion.ts`                                                             |
| 4   | Cerrar un plan y borrar hallazgos no piden requisito ni motivo (B7).                                                                                                                                                                                                                    | `MATRIZ_PERMISOS_ROLES.md`                                                                      |
| 5   | La dependencia no puede **proponer** una prórroga en la app (B9).                                                                                                                                                                                                                       | `MATRIZ_PERMISOS_ROLES.md`                                                                      |
| 6   | WhatsApp y correo de escalamiento se envían **a mano** (enlaces `wa.me` y `mailto:`); los correos automáticos (resumen y aviso diario) están apagados.                                                                                                                                  | `frontend/src/dominio/requerimientos.ts`; §6.1                                                  |
| 7   | El comentario de encabezado de `PantallaPlanes.tsx` dice que traslados, aprobación, prórrogas, informes y archivo «llegan en la entrega 4 (mientras tanto se hacen en la 2.x)», pero esos componentes ya existen y se usan (`PantallaPlanes.tsx`). Comentario desactualizado. | `frontend/src/features/planes/PantallaPlanes.tsx`                                         |
| 8   | B11 (prórrogas editables por la API) y B12 (el enlace escalaba requerimientos ajenos) se corrigieron con el script 44, ejecutado en producción (8/8).                                                                                                                     | `supabase/44_prorrogas_y_escalar.sql`; evidencia `produccion_conteos_2026-12-07.md`                |

## 9. Por verificar

1. Qué versión de `gestion-cuentas` y `resumen-semanal` está desplegada hoy en producción y si `avisos-planes` está
   desplegada (sin la tabla `pm_avisos` no funcionaría).
2. Que cada regla de los scripts 39, 40 y 44 se comporte igual con un caso real en la app (las pruebas automáticas y las
   autoverificaciones sí pasaron; ver `CALIDAD_Y_PRUEBAS.md`).
3. Contenido actualizado de los manuales de `docs/manuales/` (Word y PDF): por verificar si describen la 3.0.
4. Texto oficial de la Res. 1000.30.00.24.043 de 2024 de la Contraloría de Cali (calificación 0 o 2, prórrogas) y quién
   suscribe por delegación (`MATRIZ_PERMISOS_ROLES.md`).
