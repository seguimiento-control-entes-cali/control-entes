# Modelo de datos · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Describe la base de datos tal como la dejan los scripts
del repositorio (`supabase/`). La versión detallada (tabla por tabla, columna por columna, con el script de origen de cada
objeto) está en `docs/datic/MODELO_DE_DATOS.md` del repositorio.

## 1. De dónde sale cada dato de este documento

- **Fuente de verdad: los scripts numerados de `supabase/`.** Cada cambio de la base es un script nuevo, numerado,
  idempotente y con verificación al final. Existen **47 scripts**, del `01` al `51`, sin el `11` (datos reales), el `35`
  (reservado), el `42` ni el `50`.
- **`supabase/00_instalar_todo.sql` es la unión generada** de esos scripts en una sola transacción (no se edita a mano). No
  contiene el 11, el 15 (ya no hace nada) ni el 21, 25 y 38 (programan tareas con `pg_cron`).
- **Huella del esquema** (`supabase/huella_esquema.json`): `npm run bd:huella` instala el `00` en un PostgreSQL en memoria
  (PGlite) y lista cada tabla, columna, índice, función, disparador y política del esquema `public`. La integración continua
  falla si la huella no coincide con los scripts. La misma consulta, de solo lectura, se puede correr en producción para
  comparar.

## 2. Resumen en cifras (esquema `public`, scripts del repositorio)

| Objeto                                   | Cantidad | Nota                                                                       |
| ---------------------------------------- | -------- | -------------------------------------------------------------------------- |
| Tablas                                   | **27**   | Todas con RLS activo (producción: 26, sin `pm_avisos`, a propósito)        |
| Columnas                                 | 334      |                                                                            |
| Restricciones (PK, FK, únicas, `check`)  | 124      | 27 llaves primarias y 33 llaves foráneas                                   |
| Índices                                  | 80       | Incluye los de llaves primarias y restricciones únicas                     |
| Vistas                                   | 3        | Las 3 con `security_invoker = true` (respetan el RLS de quien consulta)    |
| Funciones                                | 57       | 35 con `security definer`, todas con `search_path` fijo                    |
| Disparadores (`triggers`)                | 47       | Más 1 sobre `auth.users` (`on_auth_user_created`), fuera de `public`       |
| Políticas RLS                            | 60       | Más 13 políticas sobre `storage.objects` (archivos)                        |
| Permisos sobre tablas / sobre funciones  | 70 / 92  | Detalle en la huella                                                       |

### 2.1 Qué agregan los scripts 43 y 45 a 51

| Script                              | Qué agrega                                                                                                                                      |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 43 · registrar la suscripción       | Nombre y cargo de quien firmó el plan y quién registró la suscripción; firmante por defecto en Configuración.                                   |
| 45 · cuentas nuevas inactivas       | Toda cuenta nueva nace con `activo = false`; se quita a `anon` la ejecución de 11 funciones `security definer`.                                 |
| 46 · soportes por dependencia       | El PDF de «soportes» solo lo lee quien ve el registro al que pertenece, el Super administrador o quien lo subió.                                |
| 47 · soporte propio                 | La ruta del PDF al cerrar un requerimiento o reportar un avance debe existir, ser de quien registra, no estar usada y tener el formato esperado. |
| 48 · activar solo por función       | Una cuenta solo pasa a activa por la función `gestion-cuentas` o por el dueño de la base.                                                       |
| 49 · políticas RLS rápidas          | Cada política evalúa el rol y la dependencia una vez por consulta, no por fila; quién ve qué no cambia.                                         |
| 51 · suscripción con **dos firmas** | El PM_01 exige el ordenador del gasto y el PDF del plan firmado antes de pasar a «en ejecución»; quien cargó el PDF no registra la suscripción.  |

## 3. Convenciones del modelo

- **Identificadores:** catálogos y bitácoras con `bigint generated always as identity`; planes, requerimientos y documentos
  con `uuid` (`gen_random_uuid()`); `config` es una sola fila.
- **Quién y cuándo:** las columnas de autor toman `auth.uid()` por defecto: el servidor pone el usuario, no la app.
- **Fechas de Colombia:** `hoy_colombia()` y `fecha_colombia()` reemplazan `current_date` (que usa la zona UTC del servidor).
- **Auditoría:** 21 de los 47 disparadores escriben en `audit_log` con una cadena SHA-256.
- **Reglas del negocio dentro de la base:** además de `check` y llaves, «guardas» (disparadores `*_guard`) deciden qué puede
  cambiar cada rol, y funciones RPC `security definer` hacen las operaciones con varias reglas (cerrar un requerimiento,
  reportar y revisar avances, resolver prórrogas, cargar el plan firmado).
- **Borrado:** nadie borra un requerimiento por la API. Planes, hallazgos y acciones sí se borran, pero quedan en la
  auditoría y se restauran desde la papelera. Los documentos van a una papelera.

## 4. Diagrama entidad-relación

### 4.1 Resumido (solo relaciones)

Cada línea es una llave foránea; la etiqueta es la columna. `||` = obligatorio, `|o` = admite nulo; `o{` = cero o muchos,
`o|` = cero o uno. `auth_users` es la tabla `auth.users` de Supabase Auth.

```mermaid
erDiagram
    direction LR
    requerimientos ||--o{ alertas_log : "requerimiento_id"
    pm_planes |o--o{ archivo_documentos : "plan_id"
    requerimientos |o--o{ archivo_documentos : "requerimiento_id"
    dependencias |o--o{ directorio : "dependencia_id"
    dependencias |o--o{ historico_requerimientos : "dependencia_id"
    entes |o--o{ historico_requerimientos : "ente_id"
    dependencias |o--o{ informes : "dependencia_id"
    dependencias |o--o{ notificaciones : "dependencia_id"
    dependencias |o--o{ pm_acciones : "dependencia_id"
    pm_hallazgos ||--o{ pm_acciones : "hallazgo_id"
    pm_planes ||--o{ pm_acciones : "plan_id"
    pm_acciones ||--o{ pm_avances : "accion_id"
    dependencias |o--o{ pm_avances : "dependencia_id"
    pm_planes ||--o{ pm_avances : "plan_id"
    pm_acciones ||--o{ pm_avisos : "accion_id"
    dependencias |o--o{ pm_avisos : "dependencia_id"
    dependencias |o--o{ pm_hallazgos : "dependencia_id"
    pm_planes ||--o{ pm_hallazgos : "plan_id"
    archivo_documentos |o--o{ pm_informes_avance : "documento_id"
    pm_planes ||--o{ pm_informes_avance : "plan_id"
    entes |o--o{ pm_planes : "ente_id"
    pm_planes |o--o{ pm_planes : "plan_origen_id"
    requerimientos |o--o{ pm_planes : "requerimiento_id"
    pm_acciones |o--o{ pm_prorrogas : "accion_id"
    pm_planes ||--o{ pm_prorrogas : "plan_id"
    audit_log ||--o| pm_restauraciones : "audit_id"
    pm_hallazgos ||--o{ pm_traslados : "hallazgo_id"
    pm_planes ||--o{ pm_traslados : "plan_id"
    dependencias |o--o{ profiles : "dependencia_id"
    auth_users ||--o| profiles : "id"
    dependencias ||--o{ requerimientos : "dependencia_id"
    entes ||--o{ requerimientos : "ente_id"
```

### 4.2 Completo (todas las columnas)

Tipos abreviados: `timestamptz` = `timestamp with time zone`; `numeric` sin precisión; `text_array` = `text[]`. `PK` llave
primaria, `FK` llave foránea, `UK` parte de una restricción única. Por su tamaño, el diagrama ocupa varias hojas que se leen
de izquierda a derecha y de arriba abajo. Refleja el estado del script 44; las columnas de los scripts 43 y 51 están en la
tabla 2.1.

<!-- pdf-mosaico: 2x4 -->

```mermaid
erDiagram
    direction LR
    auth_users {
        uuid id PK "tabla de Supabase Auth (esquema auth), fuera de public"
    }
    accesos {
        timestamptz created_at
        bigint id PK
        uuid user_id
    }
    alertas_log {
        text canal
        timestamptz created_at
        uuid enviado_por
        bigint id PK
        uuid requerimiento_id FK
    }
    archivo_documentos {
        timestamptz created_at
        timestamptz eliminado_at
        uuid eliminado_por
        uuid id PK
        text mime
        text nombre
        text observaciones
        text path UK
        uuid plan_id FK
        text radicado_orfeo
        uuid requerimiento_id FK
        text sha256
        text subido_email
        uuid subido_por
        bigint tamano
        text tipo
    }
    audit_log {
        text accion
        jsonb cambios
        timestamptz created_at
        text hash
        bigint id PK
        jsonb payload
        text prev_hash
        text registro_id
        text tabla
        bigint txid
        text usuario
    }
    config {
        boolean avisos_activo
        text avisos_copia_correo
        timestamptz avisos_ultimo
        text avisos_ultimo_detalle
        text correo_disciplinario
        integer dias_rojo
        integer id PK
        timestamptz respaldo_ultimo
        text respaldo_ultimo_detalle
        boolean resumen_activo
        timestamptz resumen_ultimo
        text resumen_ultimo_detalle
    }
    cruce_revision {
        text clave PK
        text estado
        bigint id
        text nota
        timestamptz updated_at
        text usuario
    }
    cuentas_eventos {
        text accion
        text actor
        timestamptz created_at
        jsonb detalle
        bigint id PK
    }
    dependencias {
        boolean activo
        text cargo_remitente
        text correo
        timestamptz created_at
        bigint id PK
        text nombre UK
        text secretario_nombre
        text telefono
    }
    directorio {
        text cargo UK
        text correo
        bigint dependencia_id FK
        bigint id PK
        text nombre
        text organismo UK
        text telefono
        timestamptz updated_at
        uuid updated_by
    }
    entes {
        boolean activo
        timestamptz created_at
        bigint id PK
        text nombre UK
        text sigla
        text tipo
        text titular_cargo
        text titular_nombre
    }
    eventos_sistema {
        timestamptz created_at
        jsonb detalle
        bigint id PK
        text mensaje
        text nivel
        text origen
        boolean revisado
        text usuario
    }
    historico_cargas {
        text_array archivos
        date corte
        timestamptz created_at
        bigint id PK
        integer registros
        jsonb resultado
        text usuario
        integer_array vigencias
    }
    historico_requerimientos {
        text asunto
        bigint dependencia_id FK
        integer dias_habiles_responder
        text ente
        bigint ente_id FK
        text estado_excel
        date fecha_maxima
        date fecha_recibo
        date fecha_respuesta
        integer fila_excel
        text hoja_excel
        bigint id PK
        text observaciones
        text oportunidad
        text orfeo_entrada
        text orfeo_respuesta
        text organismo
        text radicacion_ente
        text respondio
        integer retraso_dias_habiles
        text tardia
        integer termino_dias_habiles
        text tipo_organismo
        integer vigencia
    }
    informes {
        text alcance
        date corte
        timestamptz created_at
        bigint dependencia_id FK
        uuid generado_por
        text huella
        bigint id PK
        integer n_registros
        text vigencias
    }
    notificaciones {
        text canal
        text correo
        timestamptz created_at
        bigint dependencia_id FK
        text destinatario
        uuid enviado_por
        bigint id PK
        text mensaje
        integer n_items
        text organismo
        text plantilla
        text telefono
    }
    pm_acciones {
        text accion
        text actividad
        numeric avance
        smallint cal_cumplimiento
        smallint cal_efectividad
        numeric cantidad
        timestamptz created_at
        date daci_fecha
        text daci_observacion
        text daci_por
        text daci_verificacion
        bigint dependencia_id FK
        date fecha_corte
        date fecha_fin
        date fecha_fin_original
        date fecha_inicio
        text fuente_verificacion
        uuid hallazgo_id FK
        uuid id PK
        text lugar_verificacion
        text meta
        text obs_ci
        timestamptz obs_ci_at
        text obs_ci_estado
        integer orden
        uuid plan_id FK
        text proposito
        text responsable
        text unidad_medida
        timestamptz updated_at
    }
    pm_avances {
        uuid accion_id FK
        numeric cantidad
        timestamptz created_at
        bigint dependencia_id FK
        text descripcion
        text estado
        date fecha_corte
        uuid id PK
        text observacion
        uuid plan_id FK
        text radicado_orfeo
        text reportado_email
        uuid reportado_por
        timestamptz revisado_at
        text revisado_email
        uuid revisado_por
        text soporte_hash
        text soporte_path
    }
    pm_avisos {
        uuid accion_id FK, UK
        text copia
        text correo
        timestamptz created_at
        bigint dependencia_id FK
        date fecha_fin UK
        bigint id PK
        text tipo UK
    }
    pm_hallazgos {
        text causa
        jsonb causa_detalle
        text causa_documento
        text causa_metodo
        text causa_raiz
        text_array connotaciones
        timestamptz created_at
        numeric cuantia
        bigint dependencia_id FK
        text dependencia_texto
        text descripcion
        text efecto
        text eval_cgsc
        date eval_cgsc_fecha
        text eval_cgsc_obs
        timestamptz formulacion_enviado_at
        text formulacion_enviado_por
        uuid formulacion_enviado_uid
        text formulacion_estado
        text formulacion_obs
        timestamptz formulacion_revisado_at
        text formulacion_revisado_por
        uuid id PK
        text macroproceso
        text numero UK
        integer orden
        uuid plan_id FK, UK
        date sia_cargado_at
        timestamptz updated_at
    }
    pm_informes_avance {
        date corte UK
        timestamptz created_at
        uuid created_by
        uuid documento_id FK
        date fecha_envio
        uuid id PK
        text observaciones
        uuid plan_id FK, UK
        text radicado_orfeo
    }
    pm_planes {
        text contraloria
        timestamptz created_at
        uuid created_by
        text direccion_tecnica
        text ejercicio
        bigint ente_id FK
        text entidad
        text estado
        date eval_cgsc_fecha
        date fecha_informe
        date fecha_radicacion_informe
        date fecha_suscripcion
        text formato
        uuid id PK
        text modalidad
        text nit
        text numero_informe
        text observaciones
        text ordenador_gasto
        text periodo_auditado
        uuid plan_origen_id FK
        numeric puntaje_cgsc
        text radicado_orfeo
        text representante_legal
        uuid requerimiento_id FK
        text resolucion
        text tipo_ejercicio
        timestamptz updated_at
        text vigencia_pvcft
    }
    pm_prorrogas {
        uuid accion_id FK
        date corte
        timestamptz created_at
        uuid created_by
        text estado
        date fecha_nueva
        date fecha_respuesta
        date fecha_solicitud
        date fecha_vencimiento_anterior
        uuid id PK
        text observaciones
        uuid plan_id FK
        text radicado_respuesta
        text radicado_solicitud
        text tipo
        timestamptz updated_at
    }
    pm_restauraciones {
        bigint audit_id PK, FK
        timestamptz restaurado_at
        uuid restaurado_por
    }
    pm_traslados {
        timestamptz created_at
        uuid created_by
        text destino
        text estado
        date fecha
        uuid hallazgo_id FK
        uuid id PK
        text observaciones
        uuid plan_id FK
        text radicado
        text tipo
        timestamptz updated_at
    }
    profiles {
        boolean activo
        timestamptz created_at
        bigint dependencia_id FK
        text email
        uuid id PK, FK
        text nombre
        text rol
    }
    requerimientos {
        text asunto
        timestamptz created_at
        uuid created_by
        bigint dependencia_id FK
        bigint ente_id FK
        timestamptz escalado_at
        text estado
        date fecha_cierre
        date fecha_limite
        date fecha_radicacion
        text hist_key
        uuid id PK
        text orfeo_salida UK
        text radicado
        text soporte_hash
        text soporte_path
        integer vigencia
    }
    tema_manual {
        bigint id
        text row_key PK
        text tema
        timestamptz updated_at
        text usuario
    }
    requerimientos ||--o{ alertas_log : "requerimiento_id"
    pm_planes |o--o{ archivo_documentos : "plan_id"
    requerimientos |o--o{ archivo_documentos : "requerimiento_id"
    dependencias |o--o{ directorio : "dependencia_id"
    dependencias |o--o{ historico_requerimientos : "dependencia_id"
    entes |o--o{ historico_requerimientos : "ente_id"
    dependencias |o--o{ informes : "dependencia_id"
    dependencias |o--o{ notificaciones : "dependencia_id"
    dependencias |o--o{ pm_acciones : "dependencia_id"
    pm_hallazgos ||--o{ pm_acciones : "hallazgo_id"
    pm_planes ||--o{ pm_acciones : "plan_id"
    pm_acciones ||--o{ pm_avances : "accion_id"
    dependencias |o--o{ pm_avances : "dependencia_id"
    pm_planes ||--o{ pm_avances : "plan_id"
    pm_acciones ||--o{ pm_avisos : "accion_id"
    dependencias |o--o{ pm_avisos : "dependencia_id"
    dependencias |o--o{ pm_hallazgos : "dependencia_id"
    pm_planes ||--o{ pm_hallazgos : "plan_id"
    archivo_documentos |o--o{ pm_informes_avance : "documento_id"
    pm_planes ||--o{ pm_informes_avance : "plan_id"
    entes |o--o{ pm_planes : "ente_id"
    pm_planes |o--o{ pm_planes : "plan_origen_id"
    requerimientos |o--o{ pm_planes : "requerimiento_id"
    pm_acciones |o--o{ pm_prorrogas : "accion_id"
    pm_planes ||--o{ pm_prorrogas : "plan_id"
    audit_log ||--o| pm_restauraciones : "audit_id"
    pm_hallazgos ||--o{ pm_traslados : "hallazgo_id"
    pm_planes ||--o{ pm_traslados : "plan_id"
    dependencias |o--o{ profiles : "dependencia_id"
    auth_users ||--o| profiles : "id"
    dependencias ||--o{ requerimientos : "dependencia_id"
    entes ||--o{ requerimientos : "ente_id"
```

## 5. Las 27 tablas

| Tabla                      | Para qué sirve                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `requerimientos`           | Requerimientos vivos de los entes de control y su cierre con radicado ORFEO de salida y PDF. Nadie los borra.       |
| `historico_requerimientos` | Histórico 2024-2026 tomado de los Excel de control, con su oportunidad calculada.                                    |
| `historico_cargas`         | Registro de cada carga del Excel de control.                                                                         |
| `alertas_log`              | Escalamientos de requerimientos (WhatsApp, correo, registro o disciplinario).                                       |
| `entes`                    | Catálogo de entes de control, con el titular para los oficios de respuesta.                                          |
| `dependencias`             | Catálogo de secretarías y departamentos, con datos del titular.                                                      |
| `directorio`               | Responsables por dependencia (cargo, nombre, celular y correo) para notificar. **Datos personales.**                 |
| `notificaciones`           | Bitácora de mensajes enviados a los responsables (WhatsApp o correo). **Datos personales.**                         |
| `profiles`                 | Cuenta de cada usuario: rol, dependencia y si está activa. Toda cuenta nueva nace inactiva.                          |
| `cuentas_eventos`          | Acciones sobre cuentas (invitar, activar, desactivar, cambiar titular); la escribe solo `gestion-cuentas`.           |
| `accesos`                  | Registro de ingresos (quién entró y cuándo).                                                                         |
| `informes`                 | Informes ejecutivos generados, con la huella SHA-256 de los datos usados.                                            |
| `audit_log`                | Bitácora inmutable encadenada con SHA-256; la llenan solo los disparadores.                                          |
| `eventos_sistema`          | Monitoreo: copias de seguridad, errores del navegador y avisos.                                                      |
| `config`                   | Configuración general (una fila): umbral del semáforo, correos, tareas, firmante por defecto de los planes.          |
| `cruce_revision`           | Confirmación o descarte de un «cruce» (mismo tema pedido por varios entes).                                          |
| `tema_manual`              | Corrección manual del tema de un requerimiento del histórico.                                                        |
| `pm_planes`                | Planes de mejoramiento (PM_01 de la Contraloría de Cali, F14 de la CGR u otro): informe, fechas, estado, firmas y puntaje. |
| `pm_hallazgos`             | Hallazgos de cada plan: descripción, incidencias, análisis de causa, estado de la formulación, SIA y evaluación.     |
| `pm_acciones`              | Acciones de mejora: meta, plazo, responsable, avance validado, calificación, observación de Control Interno y DACI.  |
| `pm_avances`               | Reportes de avance con soporte y su revisión; solo se escriben por funciones.                                        |
| `pm_prorrogas`             | Prórrogas del plan, de un informe semestral o de una acción; la decisión solo por `pm_resolver_prorroga`.            |
| `pm_informes_avance`       | Informes semestrales de avance (corte 30 de junio o 31 de diciembre).                                                |
| `pm_traslados`             | Traslados de hallazgos con incidencia disciplinaria, fiscal, penal u otra.                                           |
| `pm_restauraciones`        | Marca qué registro de la papelera ya se restauró.                                                                    |
| `pm_avisos`                | Avisos diarios de planes ya enviados (script 24; **no instalado en producción**, a propósito).                       |
| `archivo_documentos`       | Memoria documental de los planes (informe final, plan firmado, formatos, oficios) con huella SHA-256 y papelera.     |

## 6. Disparadores (triggers), por tipo

| Tipo                            | Cantidad | Qué hacen                                                                                       |
| ------------------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| Auditoría                       | 21       | Después de insertar, cambiar o borrar, agregan un eslabón a `audit_log`.                        |
| Inmutabilidad de la auditoría   | 2        | Impiden `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_log`.                                      |
| Guardas de reglas por rol       | 9        | Antes de escribir, rechazan lo que el rol no puede hacer (planes, hallazgos, acciones, cierre). |
| Borrado protegido               | 3        | No se borra un plan, hallazgo o acción con avances reportados.                                  |
| Llenado automático              | 9        | Ponen ids desde textos, firman decisiones o actualizan `updated_at`; validan el directorio.      |
| Scripts 43, 48 y 51             | 3        | Registro de la suscripción, activación de cuentas y dos firmas.                                 |

## 7. Vistas

| Vista                       | Qué entrega                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `v_requerimientos`          | Requerimientos con ente, dependencia, días restantes y semáforo (verde cerrado; rojo con `dias_rojo` días o menos). |
| `v_cumplimiento_organismo`  | Por organismo y vigencia: a tiempo, tardías, sin respuesta y semáforo de incumplimiento.                           |
| `v_directorio_verificacion` | Inconsistencias entre dependencias, histórico, directorio y cuentas.                                               |

## 8. Funciones

57 funciones en `public`. Las que llama la app directamente (RPC) son las operaciones con reglas: `cerrar_requerimiento`,
`escalar_requerimiento`, `pm_enviar_formulacion`, `pm_revisar_formulacion`, `pm_reportar_avance`, `pm_revisar_avance`,
`pm_resolver_prorroga`, `pm_cargar_plan_firmado`, `pm_importar`, `pm_papelera`, `pm_restaurar`, `cargar_historico`,
`verificar_cadena_auditoria` y otras. Base de todas las políticas: `current_rol()` (devuelve nulo si la cuenta está inactiva
o si un administrador no trae el segundo factor) y `current_dep()`.

## 9. Archivos (Supabase Storage)

| Depósito     | Tamaño máximo | Tipos          | Contenido                                     |
| ------------ | ------------- | -------------- | --------------------------------------------- |
| `soportes`   | 10 MB         | PDF            | Respuestas de requerimientos y soportes de avances |
| `archivo`    | 50 MB         | PDF, Excel, Word, CSV | Archivo documental de los planes      |
| `respaldos`  | 50 MB         | gzip y JSON    | Copias de seguridad diarias                   |
| `plantillas` | 5 MB          | Word (.docx)   | Hojas membretadas para «Proyectar respuesta»  |

Los cuatro son privados; la base guarda la ruta y la huella SHA-256 de cada archivo. 13 políticas sobre `storage.objects`.

## 10. Diferencias conocidas entre el repositorio y producción

| Tema                    | Repositorio                     | Producción                                                                   |
| ----------------------- | ------------------------------- | ---------------------------------------------------------------------------- |
| Script 24 (avisos)      | Incluido (`pm_avisos`)          | **No instalado, a propósito**: 26 tablas                                     |
| Script 37 (rol `ce_app`) | Incluido                       | **No ejecutado**; requiere autorización expresa de la responsable            |
| Scripts 39 a 51         | Incluidos                       | Ejecutados con todas sus verificaciones en verdadero                         |
| Tareas programadas      | Fuera del `00`                  | Copia diaria activa; resumen semanal desactivado                             |
| Auditoría antigua       | El celular se guarda oculto     | 125 filas antiguas conservan un celular completo (lo deciden Jurídica y DATIC) |

## 11. Debilidades del modelo

1. Columnas de autor sin llave foránea a `profiles`.
2. `config` y `historico_requerimientos` no se auditan por fila.
3. La carga del histórico borra y reinserta por vigencia (los `id` cambian).
4. Textos que duplican catálogos en histórico, directorio y notificaciones.
5. Candado global de la auditoría: cada escritura auditada espera su turno (efecto con carga alta: por medir).
6. Los depósitos de archivos y sus políticas no están en la huella del esquema.

## 12. Por verificar

- En producción: ejecución de los scripts 27 a 31 y 3 funciones con texto distinto en la última comparación; que el texto
  de las 13 políticas de `storage.objects` sea igual al del repositorio.
