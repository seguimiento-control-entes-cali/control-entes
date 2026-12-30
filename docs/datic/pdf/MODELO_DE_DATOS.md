# Modelo de datos · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Describe la base de datos tal como la dejan los scripts
del repositorio (`supabase/`). La versión detallada (tabla por tabla, columna por columna, con el script de origen de cada
objeto) está en `docs/datic/MODELO_DE_DATOS.md` del repositorio.

## 1. De dónde sale cada dato de este documento

- **Fuente de verdad: los scripts numerados de `supabase/`.** Cada cambio de la base es un script nuevo, numerado,
  idempotente y con verificación al final. Existen **66 scripts**, del `01` al `69`, sin el `11` (datos reales), el `35`
  (reservado) ni el `59` (se cerró sin unir, `supabase/README.md:5`). El `42` (cifrado del celular) necesita su clave en Vault; está instalado en prueba y en producción.
- **`supabase/00_instalar_todo.sql` es la unión generada** de esos scripts en una sola transacción (no se edita a mano). No
  contiene el 11, el 15 (ya no hace nada) ni el 21, 25, 38 y 67 (programan tareas con `pg_cron`), ni el 42 (necesita su clave), ni el 57 (completa datos de una base en uso).
- **Huella del esquema** (`supabase/huella_esquema.json`): `npm run bd:huella` instala el `00` en un PostgreSQL en memoria
  (PGlite) y lista cada tabla, columna, índice, función, disparador y política del esquema `public`. La integración continua
  falla si la huella no coincide con los scripts. La misma consulta, de solo lectura, se puede correr en producción para
  comparar.

## 2. Resumen en cifras (esquema `public`, scripts del repositorio)

| Objeto                                  | Cantidad | Nota                                                                    |
| --------------------------------------- | -------- | ----------------------------------------------------------------------- |
| Tablas                                  | **30**   | Todas con RLS activo (producción: 29, sin `pm_avisos`, a propósito)     |
| Columnas                                | 375      |                                                                         |
| Restricciones (PK, FK, únicas, `check`) | 138      | 30 llaves primarias y 35 llaves foráneas                                |
| Índices                                 | 89       | Incluye los de llaves primarias y restricciones únicas                  |
| Vistas                                  | 3        | Las 3 con `security_invoker = true` (respetan el RLS de quien consulta) |
| Funciones                               | 70       | 41 con `security definer`, todas ellas con `search_path` fijo           |
| Disparadores (`triggers`)               | 59       | Más 1 sobre `auth.users` (`on_auth_user_created`), fuera de `public`    |
| Políticas RLS                           | 64       | Más 13 políticas sobre `storage.objects` (archivos)                     |
| Permisos sobre tablas / sobre funciones | 73 / 87  | Detalle en la huella                                                    |

### 2.1 Qué agregan los scripts 43 y 45 a 69

| Script                              | Qué agrega                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| 43 · registrar la suscripción       | Nombre y cargo de quien firmó el plan y quién registró la suscripción; firmante por defecto en Configuración.                                    |
| 45 · cuentas nuevas inactivas       | Toda cuenta nueva nace con `activo = false`; se quita a `anon` la ejecución de 11 funciones `security definer`.                                  |
| 46 · soportes por dependencia       | El PDF de «soportes» solo lo lee quien ve el registro al que pertenece, el Super administrador o quien lo subió.                                 |
| 47 · soporte propio                 | La ruta del PDF al cerrar un requerimiento o reportar un avance debe existir, ser de quien registra, no estar usada y tener el formato esperado. |
| 48 · activar solo por función       | Una cuenta solo pasa a activa por la función `gestion-cuentas` o por el dueño de la base.                                                        |
| 49 · políticas RLS rápidas          | Cada política evalúa el rol y la dependencia una vez por consulta, no por fila; quién ve qué no cambia.                                          |
| 50 · integridad de los planes       | La dependencia solo cambia su análisis de causa y sus acciones; ningún hallazgo ni acción pasa a otro plan; la base pone la firma y la fecha de Control Interno. |
| 51 · suscripción con **dos firmas** | El PM_01 exige el ordenador del gasto y el PDF del plan firmado antes de pasar a «en ejecución»; quien cargó el PDF no registra la suscripción.  |
| 52 · auditoría de la configuración  | Cada cambio de un ajuste de Configuración queda en la auditoría; las marcas de las tareas automáticas no.                                        |
| 53 · registro de descargas          | Tabla `descargas` y función `registrar_descarga`: quién descargó qué archivo y cuándo, solo si tiene permiso de verlo. La app la llama antes de entregar cada archivo.                           |
| 54 · permisos mínimos               | La sesión anónima no tiene permisos sobre tablas, vistas ni secuencias; las cuentas solo conservan los de datos, gobernados por las políticas.    |
| 55 · dependencia y funciones nuevas | Control Interno o el Super administrador completan la dependencia que le falta a un hallazgo validado; una función nueva no queda ejecutable por todos. |
| 56 · registro de descargas en la copia | La tabla `descargas` entra en la copia de seguridad. |
| 57 · dependencia de hallazgos validados | Completa la dependencia de los hallazgos validados que no la tienen con la única dependencia de sus acciones; corrige datos de una base en uso y va fuera del instalador. |
| 58 · candado de la carga del Excel  | `cargar_historico` toma el mismo candado que el backend: dos cargas del Excel de control no se cruzan. |
| 60 · motivo al cerrar y eliminar    | Cerrar un plan exige motivo (columnas `cierre_motivo`, `cierre_por`, `cierre_por_email`, `cierre_at` en `pm_planes`). Eliminar un plan, hallazgo o acción exige motivo, que queda en la tabla nueva **`pm_motivos`** (solo la escribe la base; la leen el Super administrador, el Alcalde y Control Interno) y en la auditoría. |
| 61 · formatos del radicado          | La base acepta los tres formatos del radicado de entrada: `2026EE004812`, `E-2026-123456` y 16 dígitos seguidos. |
| 62 · corregir un requerimiento      | Solo el Super administrador corrige un requerimiento registrado en la app (radicado, ente, dependencia, asunto y fechas de recibo y vencimiento), con motivo obligatorio; columnas `correccion_motivo`, `corregido_por`, `corregido_por_email`, `corregido_at` en `requerimientos`. No toca el cierre. |
| 63 · reabrir un requerimiento       | Solo el Super administrador reabre un requerimiento cerrado por error, con motivo obligatorio; columnas `reapertura_motivo`, `reabierto_por`, `reabierto_por_email`, `reabierto_at` en `requerimientos`. |
| 64 · siembra sin repetir            | La siembra desde el histórico no crea otra vez un radicado que ya se registró a mano en la app. |
| 65 · motivos con texto real         | Un motivo de cierre, eliminación, corrección o reapertura hecho solo de espacios, tabuladores o saltos de línea se rechaza. |
| 66 · avisos de requerimientos       | Tabla nueva **`req_avisos`** (cada aviso de vencimiento enviado, único por requerimiento, tipo y fecha límite, para no repetirlo) y columnas de Configuración para encender el aviso y fijar el correo de copia a Control Interno; todo apagado por defecto. La copia de seguridad incluye `req_avisos`. |
| 67 · programar los avisos           | Tarea de `pg_cron` de lunes a viernes a las 8:00 a. m. de Colombia que llama a la función `avisos-requerimientos`; se crea apagada y va fuera del instalador. |
| 68 · avisos solo a Control Interno  | Interruptor `avisos_req_a_dependencias`, apagado por defecto: mientras esté apagado, solo sale la copia al enlace de Control Interno. |
| 69 · vencidos en la copia           | La copia a Control Interno trae también los requerimientos vencidos sin respuesta, cada uno una sola vez por fecha límite (tipo `copia_ci_vencido`). |

## 3. Convenciones del modelo

- **Identificadores:** catálogos y bitácoras con `bigint generated always as identity`; planes, requerimientos y documentos
  con `uuid` (`gen_random_uuid()`); `config` es una sola fila.
- **Quién y cuándo:** las columnas de autor toman `auth.uid()` por defecto: el servidor pone el usuario, no la app.
- **Fechas de Colombia:** `hoy_colombia()` y `fecha_colombia()` reemplazan `current_date` (que usa la zona UTC del servidor).
- **Auditoría:** 26 de los 59 disparadores escriben en `audit_log` con una cadena SHA-256.
- **Reglas del negocio dentro de la base:** además de `check` y llaves, «guardas» (disparadores `*_guard`) deciden qué puede
  cambiar cada rol, y funciones RPC `security definer` hacen las operaciones con varias reglas (cerrar, corregir y reabrir
  un requerimiento, reportar y revisar avances, resolver prórrogas, cargar el plan firmado).
- **Borrado y corrección:** nadie borra un requerimiento por la API. Uno mal registrado lo corrige el Super administrador
  (script 62) y uno cerrado por error lo reabre él mismo (script 63), siempre con motivo escrito, que queda en el propio
  requerimiento y en la auditoría con el antes y el después. Planes, hallazgos y acciones sí se borran, con motivo
  obligatorio (`pm_motivos`, script 60); quedan en la auditoría y se restauran desde la papelera. Los documentos van a una
  papelera.

## 4. Modelo relacional (diagrama de clases UML)

Diagrama de clases UML 2.5 generado desde la huella del esquema (`supabase/huella_esquema.json`): 28 tablas y
las **35 llaves foráneas**, en una sola página. Las tablas `descargas` y `pm_motivos` no tienen llaves foráneas y
no se dibujan. Cada clase muestra su llave primaria (PK), sus llaves foráneas (FK) y
cuántas columnas más tiene; la etiqueta de cada asociación es la columna FK.

- **Composición** (rombo lleno): borrado en cascada; si se borra el padre, se borran sus hijos (por ejemplo, plan → hallazgos).
- **Asociación con flecha**: referencia sin cascada; la multiplicidad «1» y «*» indica uno a muchos.
- `auth_users` es la tabla `auth.users` de Supabase Auth. Las tablas sin líneas no tienen llaves foráneas.

```mermaid
classDiagram
  direction LR
  class entes {
    +bigint id PK
    ...7 columnas más
  }
  class dependencias {
    +bigint id PK
    ...7 columnas más
  }
  class requerimientos {
    +uuid id PK
    +bigint dependencia_id FK
    +bigint ente_id FK
    ...22 columnas más
  }
  class alertas_log {
    +bigint id PK
    +uuid requerimiento_id FK
    ...3 columnas más
  }
  class historico_requerimientos {
    +bigint id PK
    +bigint dependencia_id FK
    +bigint ente_id FK
    ...21 columnas más
  }
  class historico_cargas {
    +bigint id PK
    ...7 columnas más
  }
  class cruce_revision {
    +text clave PK
    ...5 columnas más
  }
  class directorio {
    +bigint id PK
    +bigint dependencia_id FK
    ...7 columnas más
  }
  class notificaciones {
    +bigint id PK
    +bigint dependencia_id FK
    ...10 columnas más
  }
  class informes {
    +bigint id PK
    +bigint dependencia_id FK
    ...7 columnas más
  }
  class pm_planes {
    +uuid id PK
    +bigint ente_id FK
    +uuid plan_firmado_doc_id FK
    +uuid plan_origen_id FK
    +uuid requerimiento_id FK
    ...33 columnas más
  }
  class pm_hallazgos {
    +uuid id PK
    +bigint dependencia_id FK
    +uuid plan_id FK
    ...26 columnas más
  }
  class pm_acciones {
    +uuid id PK
    +bigint dependencia_id FK
    +uuid hallazgo_id FK
    +uuid plan_id FK
    ...26 columnas más
  }
  class pm_avances {
    +uuid id PK
    +uuid accion_id FK
    +bigint dependencia_id FK
    +uuid plan_id FK
    ...14 columnas más
  }
  class pm_prorrogas {
    +uuid id PK
    +uuid accion_id FK
    +uuid plan_id FK
    ...13 columnas más
  }
  class pm_traslados {
    +uuid id PK
    +uuid hallazgo_id FK
    +uuid plan_id FK
    ...9 columnas más
  }
  class pm_informes_avance {
    +uuid id PK
    +uuid documento_id FK
    +uuid plan_id FK
    ...6 columnas más
  }
  class pm_avisos {
    +bigint id PK
    +uuid accion_id FK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class pm_restauraciones {
    +bigint audit_id PK
    ...2 columnas más
  }
  class archivo_documentos {
    +uuid id PK
    +uuid plan_id FK
    +uuid requerimiento_id FK
    ...13 columnas más
  }
  class auth_users {
    <<Supabase Auth>>
    +uuid id PK
  }
  class profiles {
    +uuid id PK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class accesos {
    +bigint id PK
    ...2 columnas más
  }
  class cuentas_eventos {
    +bigint id PK
    ...4 columnas más
  }
  class audit_log {
    +bigint id PK
    ...10 columnas más
  }
  class eventos_sistema {
    +bigint id PK
    ...7 columnas más
  }
  class config {
    +integer id PK
    ...18 columnas más
  }
  class req_avisos {
    +bigint id PK
    +uuid requerimiento_id FK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class tema_manual {
    +text row_key PK
    ...4 columnas más
  }
  requerimientos "1" <-- "*" alertas_log : requerimiento_id
  pm_planes "1" <-- "*" archivo_documentos : plan_id
  requerimientos "1" <-- "*" archivo_documentos : requerimiento_id
  dependencias "1" <-- "*" directorio : dependencia_id
  dependencias "1" <-- "*" historico_requerimientos : dependencia_id
  entes "1" <-- "*" historico_requerimientos : ente_id
  dependencias "1" <-- "*" informes : dependencia_id
  dependencias "1" <-- "*" notificaciones : dependencia_id
  dependencias "1" <-- "*" pm_acciones : dependencia_id
  pm_hallazgos "1" *-- "*" pm_acciones : hallazgo_id
  pm_planes "1" *-- "*" pm_acciones : plan_id
  pm_acciones "1" *-- "*" pm_avances : accion_id
  dependencias "1" <-- "*" pm_avances : dependencia_id
  pm_planes "1" *-- "*" pm_avances : plan_id
  pm_acciones "1" *-- "*" pm_avisos : accion_id
  dependencias "1" <-- "*" pm_avisos : dependencia_id
  dependencias "1" <-- "*" pm_hallazgos : dependencia_id
  pm_planes "1" *-- "*" pm_hallazgos : plan_id
  archivo_documentos "1" <-- "*" pm_informes_avance : documento_id
  pm_planes "1" *-- "*" pm_informes_avance : plan_id
  entes "1" <-- "*" pm_planes : ente_id
  archivo_documentos "1" <-- "*" pm_planes : plan_firmado_doc_id
  pm_planes "0..1" --> "*" pm_planes : plan_origen_id
  requerimientos "1" <-- "*" pm_planes : requerimiento_id
  pm_acciones "1" *-- "*" pm_prorrogas : accion_id
  pm_planes "1" *-- "*" pm_prorrogas : plan_id
  audit_log "1" <-- "*" pm_restauraciones : audit_id
  pm_hallazgos "1" *-- "*" pm_traslados : hallazgo_id
  pm_planes "1" *-- "*" pm_traslados : plan_id
  dependencias "1" <-- "*" profiles : dependencia_id
  auth_users "1" *-- "*" profiles : id
  dependencias "1" <-- "*" requerimientos : dependencia_id
  entes "1" <-- "*" requerimientos : ente_id
  requerimientos "1" *-- "*" req_avisos : requerimiento_id
  dependencias "1" <-- "*" req_avisos : dependencia_id
```

#### El mismo diagrama, ampliado en cuatro hojas

<!-- pdf-mosaico: 2x2 -->

```mermaid
classDiagram
  direction LR
  class entes {
    +bigint id PK
    ...7 columnas más
  }
  class dependencias {
    +bigint id PK
    ...7 columnas más
  }
  class requerimientos {
    +uuid id PK
    +bigint dependencia_id FK
    +bigint ente_id FK
    ...22 columnas más
  }
  class alertas_log {
    +bigint id PK
    +uuid requerimiento_id FK
    ...3 columnas más
  }
  class historico_requerimientos {
    +bigint id PK
    +bigint dependencia_id FK
    +bigint ente_id FK
    ...21 columnas más
  }
  class historico_cargas {
    +bigint id PK
    ...7 columnas más
  }
  class cruce_revision {
    +text clave PK
    ...5 columnas más
  }
  class directorio {
    +bigint id PK
    +bigint dependencia_id FK
    ...7 columnas más
  }
  class notificaciones {
    +bigint id PK
    +bigint dependencia_id FK
    ...10 columnas más
  }
  class informes {
    +bigint id PK
    +bigint dependencia_id FK
    ...7 columnas más
  }
  class pm_planes {
    +uuid id PK
    +bigint ente_id FK
    +uuid plan_firmado_doc_id FK
    +uuid plan_origen_id FK
    +uuid requerimiento_id FK
    ...33 columnas más
  }
  class pm_hallazgos {
    +uuid id PK
    +bigint dependencia_id FK
    +uuid plan_id FK
    ...26 columnas más
  }
  class pm_acciones {
    +uuid id PK
    +bigint dependencia_id FK
    +uuid hallazgo_id FK
    +uuid plan_id FK
    ...26 columnas más
  }
  class pm_avances {
    +uuid id PK
    +uuid accion_id FK
    +bigint dependencia_id FK
    +uuid plan_id FK
    ...14 columnas más
  }
  class pm_prorrogas {
    +uuid id PK
    +uuid accion_id FK
    +uuid plan_id FK
    ...13 columnas más
  }
  class pm_traslados {
    +uuid id PK
    +uuid hallazgo_id FK
    +uuid plan_id FK
    ...9 columnas más
  }
  class pm_informes_avance {
    +uuid id PK
    +uuid documento_id FK
    +uuid plan_id FK
    ...6 columnas más
  }
  class pm_avisos {
    +bigint id PK
    +uuid accion_id FK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class pm_restauraciones {
    +bigint audit_id PK
    ...2 columnas más
  }
  class archivo_documentos {
    +uuid id PK
    +uuid plan_id FK
    +uuid requerimiento_id FK
    ...13 columnas más
  }
  class auth_users {
    <<Supabase Auth>>
    +uuid id PK
  }
  class profiles {
    +uuid id PK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class accesos {
    +bigint id PK
    ...2 columnas más
  }
  class cuentas_eventos {
    +bigint id PK
    ...4 columnas más
  }
  class audit_log {
    +bigint id PK
    ...10 columnas más
  }
  class eventos_sistema {
    +bigint id PK
    ...7 columnas más
  }
  class config {
    +integer id PK
    ...18 columnas más
  }
  class req_avisos {
    +bigint id PK
    +uuid requerimiento_id FK
    +bigint dependencia_id FK
    ...5 columnas más
  }
  class tema_manual {
    +text row_key PK
    ...4 columnas más
  }
  requerimientos "1" <-- "*" alertas_log : requerimiento_id
  pm_planes "1" <-- "*" archivo_documentos : plan_id
  requerimientos "1" <-- "*" archivo_documentos : requerimiento_id
  dependencias "1" <-- "*" directorio : dependencia_id
  dependencias "1" <-- "*" historico_requerimientos : dependencia_id
  entes "1" <-- "*" historico_requerimientos : ente_id
  dependencias "1" <-- "*" informes : dependencia_id
  dependencias "1" <-- "*" notificaciones : dependencia_id
  dependencias "1" <-- "*" pm_acciones : dependencia_id
  pm_hallazgos "1" *-- "*" pm_acciones : hallazgo_id
  pm_planes "1" *-- "*" pm_acciones : plan_id
  pm_acciones "1" *-- "*" pm_avances : accion_id
  dependencias "1" <-- "*" pm_avances : dependencia_id
  pm_planes "1" *-- "*" pm_avances : plan_id
  pm_acciones "1" *-- "*" pm_avisos : accion_id
  dependencias "1" <-- "*" pm_avisos : dependencia_id
  dependencias "1" <-- "*" pm_hallazgos : dependencia_id
  pm_planes "1" *-- "*" pm_hallazgos : plan_id
  archivo_documentos "1" <-- "*" pm_informes_avance : documento_id
  pm_planes "1" *-- "*" pm_informes_avance : plan_id
  entes "1" <-- "*" pm_planes : ente_id
  archivo_documentos "1" <-- "*" pm_planes : plan_firmado_doc_id
  pm_planes "0..1" --> "*" pm_planes : plan_origen_id
  requerimientos "1" <-- "*" pm_planes : requerimiento_id
  pm_acciones "1" *-- "*" pm_prorrogas : accion_id
  pm_planes "1" *-- "*" pm_prorrogas : plan_id
  audit_log "1" <-- "*" pm_restauraciones : audit_id
  pm_hallazgos "1" *-- "*" pm_traslados : hallazgo_id
  pm_planes "1" *-- "*" pm_traslados : plan_id
  dependencias "1" <-- "*" profiles : dependencia_id
  auth_users "1" *-- "*" profiles : id
  dependencias "1" <-- "*" requerimientos : dependencia_id
  entes "1" <-- "*" requerimientos : ente_id
  requerimientos "1" *-- "*" req_avisos : requerimiento_id
  dependencias "1" <-- "*" req_avisos : dependencia_id
```

## 5. Las 30 tablas

| Tabla                      | Para qué sirve                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `requerimientos`           | Requerimientos vivos de los entes de control y su cierre con radicado ORFEO de salida y PDF. Nadie los borra.              |
| `historico_requerimientos` | Histórico 2024-2026 tomado de los Excel de control, con su oportunidad calculada.                                          |
| `historico_cargas`         | Registro de cada carga del Excel de control.                                                                               |
| `alertas_log`              | Escalamientos de requerimientos (WhatsApp, correo, registro o disciplinario).                                              |
| `entes`                    | Catálogo de entes de control, con el titular para los oficios de respuesta.                                                |
| `dependencias`             | Catálogo de secretarías y departamentos, con datos del titular.                                                            |
| `directorio`               | Responsables por dependencia (cargo, nombre, celular y correo) para notificar. **Datos personales.**                       |
| `notificaciones`           | Bitácora de mensajes enviados a los responsables (WhatsApp o correo). **Datos personales.**                                |
| `profiles`                 | Cuenta de cada usuario: rol, dependencia y si está activa. Toda cuenta nueva nace inactiva.                                |
| `cuentas_eventos`          | Acciones sobre cuentas (invitar, activar, desactivar, cambiar titular); la escribe solo `gestion-cuentas`.                 |
| `accesos`                  | Registro de ingresos (quién entró y cuándo).                                                                               |
| `informes`                 | Informes ejecutivos generados, con la huella SHA-256 de los datos usados.                                                  |
| `audit_log`                | Bitácora inmutable encadenada con SHA-256; la llenan solo los disparadores.                                                |
| `eventos_sistema`          | Monitoreo: copias de seguridad, errores del navegador y avisos.                                                            |
| `config`                   | Configuración general (una fila): umbral del semáforo, correos, tareas, firmante por defecto de los planes.                |
| `cruce_revision`           | Confirmación o descarte de un «cruce» (mismo tema pedido por varios entes).                                                |
| `tema_manual`              | Corrección manual del tema de un requerimiento del histórico.                                                              |
| `pm_planes`                | Planes de mejoramiento (PM_01 de la Contraloría de Cali, F14 de la CGR u otro): informe, fechas, estado, firmas y puntaje. |
| `pm_hallazgos`             | Hallazgos de cada plan: descripción, incidencias, análisis de causa, estado de la formulación, SIA y evaluación.           |
| `pm_acciones`              | Acciones de mejora: meta, plazo, responsable, avance validado, calificación, observación de Control Interno y DACI.        |
| `pm_avances`               | Reportes de avance con soporte y su revisión; solo se escriben por funciones.                                              |
| `pm_prorrogas`             | Prórrogas del plan, de un informe semestral o de una acción; la decisión solo por `pm_resolver_prorroga`.                  |
| `pm_informes_avance`       | Informes semestrales de avance (corte 30 de junio o 31 de diciembre).                                                      |
| `pm_traslados`             | Traslados de hallazgos con incidencia disciplinaria, fiscal, penal u otra.                                                 |
| `pm_restauraciones`        | Marca qué registro de la papelera ya se restauró.                                                                          |
| `pm_avisos`                | Avisos diarios de planes ya enviados (script 24).                                                                          |
| `archivo_documentos`       | Memoria documental de los planes (informe final, plan firmado, formatos, oficios) con huella SHA-256 y papelera.           |
| `descargas`                | Registro de descargas de archivos: depósito, ruta, usuario y fecha, que pone la base.                                      |
| `pm_motivos`               | Motivo de cada eliminación de un plan, hallazgo o acción, con quién y cuándo; solo la escribe la base (script 60).        |
| `req_avisos`               | Avisos de vencimiento de requerimientos ya enviados (a la dependencia o en copia a Control Interno), para no repetirlos; la escribe la función `avisos-requerimientos` y la leen el Super administrador y Control Interno (scripts 66 y 69). |

## 6. Disparadores (triggers), por tipo

| Tipo                          | Cantidad | Qué hacen                                                                                       |
| ----------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| Auditoría                     | 26       | Después de insertar, cambiar o borrar, agregan un eslabón a `audit_log`.                        |
| Inmutabilidad de la auditoría | 2        | Impiden `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_log`.                                      |
| Guardas de reglas por rol     | 10       | Antes de escribir, rechazan lo que el rol no puede hacer (planes, hallazgos, acciones, cierre, prórrogas, activación de cuentas). |
| Borrado protegido             | 3        | No se borra un plan, hallazgo o acción con avances reportados.                                  |
| Llenado automático            | 10       | Ponen ids desde textos, usuario y fecha, o actualizan `updated_at`; validan el directorio.      |
| Integridad de los planes (50) | 3        | Ningún hallazgo ni acción pasa a otro plan; la firma de Control Interno la pone la base.        |
| Suscripción (43 y 51)         | 2        | Registro de la suscripción y de las dos firmas.                                                 |
| Motivos y correcciones (60, 62 y 63) | 3 | Cierre de un plan con motivo; corrección y reapertura de un requerimiento solo por sus funciones. |

## 7. Vistas

| Vista                       | Qué entrega                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `v_requerimientos`          | Requerimientos con ente, dependencia, días restantes y semáforo (verde cerrado; rojo con `dias_rojo` días o menos). |
| `v_cumplimiento_organismo`  | Por organismo y vigencia: a tiempo, tardías, sin respuesta y semáforo de incumplimiento.                            |
| `v_directorio_verificacion` | Inconsistencias entre dependencias, histórico, directorio y cuentas.                                                |

## 8. Funciones

70 funciones en `public`. Las que llama la app directamente (RPC) son las operaciones con reglas: `cerrar_requerimiento`,
`corregir_requerimiento`, `reabrir_requerimiento`,
`escalar_requerimiento`, `pm_enviar_formulacion`, `pm_revisar_formulacion`, `pm_reportar_avance`, `pm_revisar_avance`,
`pm_resolver_prorroga`, `pm_cargar_plan_firmado`, `pm_importar`, `pm_papelera`, `pm_restaurar`, `cargar_historico`,
`verificar_cadena_auditoria` y otras. Base de todas las políticas: `current_rol()` (devuelve nulo si la cuenta está inactiva
o si un administrador no trae el segundo factor) y `current_dep()`.

## 9. Archivos (Supabase Storage)

| Depósito     | Tamaño máximo | Tipos                 | Contenido                                          |
| ------------ | ------------- | --------------------- | -------------------------------------------------- |
| `soportes`   | 10 MB         | PDF                   | Respuestas de requerimientos y soportes de avances |
| `archivo`    | 50 MB         | PDF, Excel, Word, CSV | Archivo documental de los planes                   |
| `respaldos`  | 50 MB         | gzip y JSON           | Copias de seguridad diarias                        |
| `plantillas` | 5 MB          | Word (.docx)          | Hojas membretadas para «Proyectar respuesta»       |

Los cuatro son privados; la base guarda la ruta y la huella SHA-256 de cada archivo. 13 políticas sobre `storage.objects`.
