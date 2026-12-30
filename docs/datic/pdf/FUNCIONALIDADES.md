# Funcionalidades · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Describe cada módulo de la aplicación 3.0: para qué sirve,
qué hace cada rol en él y su flujo de uso, más lo que hace el servidor sin intervención de nadie.

**Regla de lectura.** La pantalla **solo decide qué se muestra**; quien permite o niega de verdad es la base de datos
(políticas RLS y funciones). Cuando este capítulo dice «puede», se refiere a lo que la base permite.

## 1. Roles

| Rol en la base    | Nombre en pantalla          | Alcance                | Papel en una frase                                                                                  |
| ----------------- | --------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------- |
| `admin`           | Super administrador         | Todas las dependencias | Administra cuentas, catálogos y configuración; es respaldo de Control Interno en planes.            |
| `alcalde`         | Alcalde / Despacho          | Todas las dependencias | Supervisa el cumplimiento, escala alertas y mantiene el directorio del gabinete.                    |
| `control_interno` | Control Interno             | Todas las dependencias | Revisa y valida planes de mejoramiento, califica, registra suscripciones, prórrogas y evaluaciones. |
| `secretario`      | Secretario(a) / Director(a) | Solo su dependencia    | Responde los requerimientos de su dependencia y formula y ejecuta sus planes.                       |
| `enlace`          | Enlace operativo            | Solo su dependencia    | Igual que el secretario, y además registra requerimientos nuevos y escala los suyos.                |

- Los tres primeros son **supervisión** y ven todo; secretario y enlace forman la **dependencia** y en Planes tienen los
  mismos permisos.
- **Verificación en dos pasos:** sin el código, la base no reconoce el rol al Super administrador nunca, y al Alcalde y a
  Control Interno si ya la activaron.

## 2. Mapa de módulos de la 3.0

La 3.0 tiene **20 pantallas** en el menú, en 7 grupos. «S» = supervisión; «Todos» = los cinco roles.

| Grupo           | Pantallas                                                                                                         | Quién las tiene                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Centro de mando | Centro de mando (S) · Mi dependencia (Todos) · Notificaciones WhatsApp (S) · Informe ejecutivo (Todos)            | Según la pantalla                                                         |
| Operación       | Tablero y métricas · Requerimientos (con «Proyectar respuesta») · Cargar respuesta ORFEO · Alertas y escalamiento | Todos; Cargar ORFEO: admin y dependencia; Alertas: todos menos secretario |
| Mejoramiento    | Planes de mejoramiento / «Mis acciones de mejora»                                                                 | Todos                                                                     |
| Directorio      | Entes de control · Dependencias · Directorio del gabinete                                                         | S                                                                         |
| Analítica       | Cumplimiento por secretaría (S) · Cruces y temas · Histórico de radicados · Reportes y exportación (S)            | Según la pantalla                                                         |
| Seguridad       | Actividad y cambios (S) · Auditoría (S) · Cuentas y roles (admin)                                                 | Según la pantalla                                                         |
| Sistema         | Configuración                                                                                                     | Solo admin                                                                |

Supervisión abre el Centro de mando; secretario y enlace abren «Mi dependencia». En el celular hay una barra inferior con
hasta 4 accesos por rol.

## 3. Funciones de cada módulo

### 3.1 Requerimientos de los entes de control

**Para qué sirve:** un requerimiento es una solicitud de un ente de control a una dependencia, con fecha límite. El módulo
controla que se responda a tiempo y deja la respuesta (radicado ORFEO y PDF) guardada y auditada.

| Función                | Qué hace                                                                                                 | Quién                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Consultar              | Lista con filtros, semáforo y ficha de detalle                                                           | Todos (dependencia: lo suyo)                |
| Registrar              | Ventana «Nuevo requerimiento»; propone la fecha límite a 10 días hábiles                                 | admin y enlace (de su dependencia)          |
| Proyectar respuesta    | Descarga el borrador del oficio en la **plantilla Word de la dependencia**, con lo pendiente resaltado   | admin, secretario y enlace                  |
| Cerrar con ORFEO       | Radicado de salida (10 a 20 dígitos), fecha y **PDF obligatorio** con huella SHA-256                     | admin (cualquiera); dependencia (los suyos) |
| Corregir               | Arregla un requerimiento mal registrado en la app (radicado, ente, dependencia, asunto y fechas), con motivo obligatorio; no toca el cierre | Solo admin                                  |
| Reabrir                | Reabre un requerimiento cerrado por error, con motivo obligatorio                                        | Solo admin                                  |
| Semáforo               | Verde si está cerrado; rojo con 5 días o menos (umbral configurable) o vencido; amarillo en otro caso    | Automático                                  |
| Alertas y escalamiento | Lista de críticos y vencidos; registra el escalamiento y abre WhatsApp o el correo con el mensaje armado | Supervisión y enlace (lo suyo)              |
| Tablero y reportes     | Cumplimiento por vigencia; consolidado para imprimir o exportar                                          | Tablero: todos · Reportes: supervisión      |

Nadie borra un requerimiento: no existe esa operación. La corrección y la reapertura quedan en el propio requerimiento y en
la auditoría, con el antes y el después.

### 3.2 Centro de mando, expediente, informe y notificaciones

**Para qué sirve:** dar a la supervisión y a cada dependencia una vista de su desempeño.

- **Centro de mando** (supervisión): mosaico por dependencia, cola de casos, resumen y «Modo despacho», con una tarjeta de
  planes.
- **Mi dependencia / expediente** (todos; la dependencia ve la suya): desempeño, pendientes y tendencia.
- **Informe ejecutivo** (todos): documento con gráficos; al descargarlo se registra con la huella SHA-256 de los datos
  usados. El informe, el histórico y el cumplimiento por secretaría muestran qué sigue abierto por dependencia, insumo del
  empalme y del acta de informe de gestión.
- **Notificaciones WhatsApp** (supervisión): bitácora de avisos a secretarios y directores; el envío se hace desde el
  WhatsApp del usuario.

### 3.3 Directorio y catálogos

**Para qué sirve:** mantener los datos de entes, dependencias y responsables que usan los oficios y las notificaciones.
Entes y dependencias los edita solo el admin, que además sube la **plantilla de oficio** de cada dependencia. El directorio
del gabinete (nombre, celular y correo institucional) lo editan admin y alcalde. La auditoría guarda el celular
oculto.

### 3.4 Analítica

**Para qué sirve:** medir quién responde tarde o incumple.

- **Cumplimiento por secretaría** (supervisión): tasa de incumplimiento; rojo ≥ 40 %, verde < 20 %, «muestra insuficiente»
  con menos de 10 casos.
- **Cruces y temas** (todos ven; supervisión clasifica): alerta cuando varios entes piden sobre el mismo caso.
- **Histórico de radicados** (todos; la dependencia lo suyo): todas las vigencias que traen los Excel de control cargados, más el año en curso (sin años fijos).
- **Cargar Excel de control** (solo admin): vista previa y nada se guarda hasta confirmar.

### 3.5 Planes de mejoramiento

**Para qué sirve:** llevar el plan que la entidad suscribe con la Contraloría tras una auditoría, desde los hallazgos hasta
su evaluación. Estructura: **plan → hallazgos → acciones → avances**. Es el módulo más grande.

**Hallazgos, incidencias y lo sancionatorio.** Todo hallazgo de la Contraloría es **administrativo** y va al plan de
mejoramiento; además puede tener incidencia **fiscal, disciplinaria, penal u otra** (Res. CGSC 1000.30.00.24.043 de 2024,
art. 2, parágrafo único). La app registra esa incidencia en cada hallazgo y sus **traslados** a otras autoridades. Si el
plan obtiene **menos de 80 puntos**, la Contraloría de Cali «deberá solicitar» el proceso **sancionatorio** (art. 17); la app
calcula una **calificación estimada** (20 % cumplimiento y 80 % efectividad) para verlo a tiempo. La calificación oficial es
la de la Contraloría.

| Quién                                 | Qué hace en Planes                                                                                                                                                                                                                                                             |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Dependencia** (secretario y enlace) | Ve sus hallazgos; formula el análisis de causa y las acciones y los envía; anota la fecha de cargue en el SIA; imprime el PM_01, lo firma y **carga el PDF firmado**; reporta avances con soporte.                                                                             |
| **Control Interno**                   | Crea o importa el plan (Excel o PDF del informe final); valida o devuelve formulaciones y avances; observa y califica; verifica metas (DACI); **registra la suscripción**, las prórrogas, los informes semestrales, los traslados y la evaluación de la Contraloría; papelera. |
| **Super administrador**               | Lo mismo que Control Interno, como **respaldo**; nunca formula, nunca reporta avances y nunca valida lo que él mismo envió.                                                                                                                                                    |
| **Alcalde / Despacho**                | Solo consulta.                                                                                                                                                                                                                                                                 |

Además: exportación del plan en el formato de cada contraloría, archivo documental con huella, papelera que restaura lo
eliminado con todo lo que se eliminó junto, e indicadores de cumplimiento calculados **solo con avances validados**.

### 3.6 Seguridad y sistema

- **Actividad y cambios** (supervisión): quién modificó qué, notificaciones, actividad por usuario e informes generados.
- **Auditoría** (supervisión): bitácora inmutable encadenada con SHA-256 y botón «Verificar integridad».
- **Cuentas y roles** (solo admin con código de dos pasos): invitar, preparar, activar, cambiar titular, reenviar enlace,
  clave temporal entregada en persona y desactivar; todo pasa por la función `gestion-cuentas`.
- **Configuración** (solo admin): semáforo, correos automáticos (entre ellos el aviso de vencimiento de requerimientos: encenderlo,
  correo de copia a Control Interno, «Enviar también a las dependencias» y vista previa de lo que saldría hoy), carga del Excel, **copias de seguridad** (crear, listar,
  descargar y verificar archivos), salud del sistema y firmante por defecto de los planes.
- **Ingreso y Mi cuenta** (todos): correo institucional, contraseña (10 caracteres con letras y números) y código de la app
  autenticadora; recuperar y cambiar contraseña.

## 4. Qué ve y qué hace cada rol

| Rol                     | Ve                                                | Hace                                                                                                                                                                      | No hace                                                             |
| ----------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Super administrador** | Todo, las 20 pantallas                            | Cuentas, catálogos, plantillas, configuración, copias, carga del Excel; registra y cierra requerimientos de cualquier dependencia; en Planes, respaldo de Control Interno | Escribir causa o acciones; reportar avances; validar lo propio      |
| **Alcalde / Despacho**  | Todo, menos Cargar ORFEO, Cuentas y Configuración | Escalar alertas, registrar notificaciones, editar el directorio, clasificar cruces                                                                                        | Nada en Planes (solo lectura); no registra ni cierra requerimientos |
| **Control Interno**     | Todo, menos Cargar ORFEO, Cuentas y Configuración | Escalar y notificar; en Planes: crear, importar, validar o devolver, calificar, registrar suscripción, prórrogas y evaluación                                             | Formular; reportar avances; registrar o cerrar requerimientos       |
| **Secretario(a)**       | Solo su dependencia                               | Cerrar sus requerimientos con PDF; Proyectar respuesta; en Planes: formular, enviar, cargar el plan firmado y reportar avances                                            | Registrar requerimientos; escalar; validar o calificar              |
| **Enlace operativo**    | Lo mismo que el secretario, más Alertas           | Lo mismo que el secretario, más registrar requerimientos y escalar los de su dependencia                                                                                  | Validar, calificar o registrar la suscripción                       |

## 5. Flujos de uso paso a paso

### 5.1 Un requerimiento, de la llegada al cierre

```mermaid
flowchart TB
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

1. **Registrar:** el enlace o el Super administrador crea el requerimiento (o el admin carga el Excel de control).
2. **Seguimiento:** el semáforo se calcula con la fecha de Colombia.
3. **Escalar** si está en rojo: se registra y se abre WhatsApp o el correo con el mensaje.
4. **Proyectar respuesta:** la dependencia descarga el borrador en su plantilla y lo radica en ORFEO.
5. **Cerrar:** radicado de salida, fecha y PDF; la base comprueba rol, dependencia, formato, fechas y huella.
6. **Medición:** el cierre alimenta cumplimiento, tablero, expediente e informe.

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
    CI-->>D: Todo validado: el plan vuelve a la dependencia
    D->>D: Imprime el PM_01 y recoge las dos firmas<br/>(representante legal y ordenador del gasto)
    D->>CI: Carga el PDF firmado
    CI->>CI: Registra la suscripción → en ejecución
    D->>CI: Reporta avances con soporte (PDF u ORFEO)
    CI->>CI: Valida o devuelve el avance, califica, verifica metas (DACI)
    C->>CI: Concede o niega prórrogas, evalúa efectividad
    CI->>CI: Registra prórroga y evaluación de la Contraloría
    A-->>CI: Puede hacer lo de Control Interno como respaldo,<br/>nunca sobre lo que él mismo envió
```

1. **Crear o importar:** Control Interno crea el plan o lo importa (Excel o PDF del informe final); nace «en formulación».
2. **Formular:** la dependencia diligencia el análisis de causa y las acciones y los envía (solo en borrador o devuelto).
3. **Revisar:** Control Interno valida o devuelve con observación; la base impide validar lo que uno mismo envió.
4. **SIA:** con el hallazgo validado, la dependencia anota la fecha de cargue en el SIA Contralorías.
5. **Firmar y registrar la suscripción (dos firmas):** con todos los hallazgos validados el plan vuelve a la dependencia,
   que lo imprime en el **PM_01 oficial** de la Contraloría de Cali y recoge **dos firmas**: el **representante legal** (el
   Alcalde o su delegado) y el **ordenador del gasto**. La dependencia carga el PDF firmado y Control Interno **registra**
   la suscripción (no aprueba ni refrenda: Ley 87 de 1993, art. 12, parágrafo). Quien cargó el PDF no registra. Para la CGR
   basta la firma del representante legal (la app entrega la «Hoja de trabajo para SIRECI»).
6. **Ejecutar y reportar:** solo la dependencia reporta avances con soporte.
7. **Revisar avances y calificar:** Control Interno valida o devuelve, observa, califica y verifica metas.
8. **Prórrogas:** las concede la Contraloría; Control Interno registra la solicitud y la decisión.
9. **Evaluación y cierre:** Control Interno registra la evaluación de la Contraloría.

### 5.3 Una cuenta nueva

1. El Super administrador, con su código de dos pasos, abre Cuentas y roles → «Invitar usuario».
2. La función `gestion-cuentas` exige rol `admin` activo con código y solo acepta correos `@cali.gov.co`.
3. La persona recibe la invitación y define su contraseña. Si el filtro del correo institucional gasta el enlace, el admin
   genera una clave temporal, la entrega en persona y la app obliga a cambiarla.
4. Cada acción queda en `cuentas_eventos` y en la auditoría.

## 6. Lo que hace el servidor sin que nadie intervenga

### 6.1 Funciones del servidor (Edge Functions)

| Función           | Qué hace                                                                     | Estado en producción            |
| ----------------- | ---------------------------------------------------------------------------- | ------------------------------- |
| `respaldo`        | Copia de todas las tablas en `.json.gz`; conserva las **14** más recientes   | Activa; copia diaria verificada |
| `gestion-cuentas` | Crear, invitar, cambiar correo, clave temporal, activar y desactivar cuentas | En uso                          |
| `resumen-semanal` | Correo semanal a cada secretario con vencidos y por vencer                   | Desactivado                     |
| `avisos-requerimientos` | Aviso de vencimiento de requerimientos por correo institucional: a la dependencia (con copia a los Super administradores) y, aparte, una copia al enlace de Control Interno con lo que vence en 2 días hábiles y los vencidos sin respuesta del mes. Cada aviso sale una sola vez (`req_avisos`) | Activa solo la copia a Control Interno; dependencias apagadas |

### 6.2 Tareas programadas

| Tarea                 | Dónde corre          | Horario (Colombia)          | Qué hace                                                 |
| --------------------- | -------------------- | --------------------------- | -------------------------------------------------------- |
| Copia diaria          | `pg_cron` en la base | Todos los días, 11:00 p. m. | Llama a la función `respaldo` con la clave de la bóveda  |
| Resumen semanal       | `pg_cron`            | Lunes 7:00 a. m.            | Desactivada                                              |
| Aviso de vencimiento de requerimientos | `pg_cron` | Lunes a viernes, 8:00 a. m. (días hábiles) | Llama a `avisos-requerimientos` con la clave de la bóveda |
| Mantener activo       | GitHub Actions       | 8:00 a. m. y 8:00 p. m.     | Consulta de solo lectura que mantiene el proyecto activo |
| Copia externa cifrada | GitHub Actions       | Lunes 7:00 a. m.            | Copia de datos y archivos cifrada con AES-256, 90 días   |
