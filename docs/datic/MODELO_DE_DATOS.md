# Modelo de datos · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
diciembre de 2026.

Este documento describe la base de datos tal como la dejan los scripts del repositorio. Reemplaza, para DATIC, a
`docs/MODELO_DE_DATOS.md` (más antiguo y sin diagrama). **Estado al 16 de diciembre de 2026.**

**Alcance.** La huella vigente del esquema (los scripts del instalador `00`: 01 a 64 sin 11, 15, 21, 25, 35, 38, 42, 57 ni 59)
cuenta 29 tablas, 3 vistas, 84 índices, 362 columnas, 70 funciones, 58 disparadores, 63 políticas, 131 restricciones,
72 permisos sobre tablas y 87 de ejecución de funciones (`supabase/huella_esquema.json`). Las cifras de la sección 2 son las de esa huella. Los diagramas y el detalle
tabla por tabla de las secciones 4 a 9 parten del estado del script 44; lo que agregan los scripts 43 y 45 a 56 está
resumido en la sección 2.1.

## 1. De dónde sale cada dato de este documento

- **Fuente de verdad: los scripts numerados de `supabase/`.** Cada cambio de la base es un script nuevo, numerado,
  idempotente y con verificación al final. Existen 61 scripts, del `01` al `64`, sin el
  `11` (datos reales), el `35` (reservado) ni el `59` (se cerró sin unir, `supabase/README.md:5`). El `42` (cifrado del celular) agrega a `dependencias`, `directorio` y
  `notificaciones` las columnas `telefono_cifrado` y `telefono_huella`, pero no va en el instalador ni en la huella del
  esquema, porque necesita el secreto de Vault: ver `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md`. Listado: `ls supabase/`.
- **`supabase/00_instalar_todo.sql` es la unión generada** de esos scripts (`scripts/generar-instalador.mjs`; no se edita
  a mano). Contiene 01-10, 12-14, 16-20, 22-24, 26-34, 36, 37, 39-41, 43-56, 58 y 60-64; no contiene el 11 (datos reales), el 15
  (ya no hace nada), el 21, 25 y 38 (programan tareas con `pg_cron`), el 42 (necesita el secreto de Vault) ni el 57
  (completa datos de una base en uso) (`supabase/00_instalar_todo.sql`).
- **Los nombres, tipos, llaves, índices, disparadores, funciones y políticas de las tablas de abajo se tomaron de
  `supabase/huella_esquema.json`**, la «huella» del esquema `public`: `npm run bd:huella` instala el `00` en un
  PostgreSQL local en memoria (PGlite) y corre la consulta de solo lectura `supabase/consultas/huella_esquema.sql`
  (`frontend/scripts/huella-bd.mjs`). La integración continua falla si la huella no coincide con los
  scripts (`bd:huella:revisar`, `frontend/package.json`, script `verificar`). La misma consulta se puede correr en
  producción para comparar.
- **El origen `archivo:línea`** de cada tabla, columna agregada, índice, disparador, política y función se buscó en los
  scripts numerados (sin el `00`) con un programa de apoyo que toma la **última** línea `create …` de
  cada objeto (la definición vigente). Las descripciones se leyeron en los comentarios de cada script.
- **Este documento no consulta Supabase.** Lo que se dice de producción viene del registro de decisiones del proyecto y de
  las evidencias de solo lectura del 7-dic-2026 (`docs/datic/evidencias/`) (§10).

## 2. Resumen en cifras (esquema `public`, scripts del repositorio)

| Objeto                                                          | Cantidad | Nota                                                                                               |
| --------------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| Tablas                                                          | **28**   | Todas con RLS activo (`rls: true` en las 28 entradas de `tablas` de la huella).                    |
| Columnas                                                        | 339      |                                                                                                    |
| Restricciones (PK, FK, únicas, `check`)                         | 127      | 28 llaves primarias y 33 llaves foráneas.                                                          |
| Índices                                                         | 83       | Incluye los que crean las llaves primarias y las restricciones únicas.                             |
| Vistas                                                          | 3        | Las 3 con `security_invoker = true` (respetan el RLS de quien consulta).                           |
| Funciones                                                       | 62       | 36 con `security definer` (todas con `search_path` fijo).                                          |
| Disparadores (`triggers`)                                       | 54       | Más 1 sobre `auth.users` (`on_auth_user_created`, `supabase/01_schema.sql`), fuera de `public`. |
| Políticas RLS                                                   | 62       | Más 13 políticas sobre `storage.objects` (archivos), ver §7.                                       |
| Permisos sobre tablas (`anon`, `authenticated`, `service_role`) | 71       | Detalle en la huella (`permisos_tablas`).                                                          |
| Permisos de ejecución de funciones                              | 74       | Detalle en la huella (`permisos_funciones`).                                                       |

Comando con el que se contaron (desde la raíz del repositorio):

```bash
node -e "const h=require('./supabase/huella_esquema.json');for(const k of Object.keys(h))console.log(k,h[k].length)"
# tablas 28 · vistas 3 · indices 83 · columnas 339 · funciones 62 · politicas 62 · disparadores 54
# restricciones 127 · permisos_tablas 71 · permisos_funciones 74
node -e "const h=require('./supabase/huella_esquema.json');console.log(h.funciones.filter(f=>f.seguridad_definidor).length, h.restricciones.filter(r=>r.definicion.startsWith('FOREIGN KEY')).length)"
# 36 33
grep -c "policy [a-z_]* on storage.objects" supabase/00_instalar_todo.sql   # 15 líneas: 13 create + 2 alter
```

Cifra de `tipos.generados.ts`: el archivo de tipos de la 3.0 (`frontend/src/datos/supabase/tipos.generados.ts`) se
genera de los mismos scripts con PGlite y la integración continua revisa que esté
al día (`tipos:bd:revisar`); por eso coincide con la huella. No se contó por separado.

### 2.1 Qué agregan los scripts 43 y 45 a 56

Cambios respecto del estado del script 44, tomados de la comparación de `supabase/huella_esquema.json` con la huella de ese
estado (tablas 27→28, indices 77→83, columnas 327→339, funciones 53→62, disparadores 44→54, restricciones 122→127, políticas 60→62) y de la
lectura de cada script. El script 42 (cifrado del celular) no entra en esa huella (queda fuera del instalador); está ejecutado en las dos bases (`docs/backend/EJECUCION_SCRIPT_42.md`).

| Script | Qué agrega | Columnas | Funciones | Disparadores | Políticas e índices |
| ------ | ---------- | -------- | --------- | ------------ | ------------------- |
| 43 · registrar la suscripción (`43_registrar_suscripcion.sql`) | Quién firmó el plan y quién lo registró; firmante por defecto en Configuración. | `pm_planes`: `suscrito_nombre`, `suscrito_cargo`, `suscripcion_registrada_uid`, `suscripcion_registrada_at`; `config`: `firmante_planes_nombre`, `firmante_planes_cargo` (restricción `config_firmante_planes_largo`). | `pm_planes_suscripcion_guard()` (sin EXECUTE para PUBLIC, anon ni authenticated). | `trg_pm_suscripcion_registro` en `pm_planes` (antes de insertar o cambiar estado, fecha, firmante o registro; corre después de la regla H1). | Ninguno. |
| 45 · cuentas nuevas inactivas (`45_cuentas_nuevas_inactivas.sql`) | Toda cuenta nueva nace con `activo = false`; se quita EXECUTE a `anon` de 11 funciones `security definer`. | Ninguna. | Reemplaza `handle_new_user()`; cambian solo los permisos de ejecución de 11 funciones. | Ninguno. | Ninguno. |
| 46 · soportes por dependencia (`46_soportes_por_dependencia.sql`) | El PDF de «soportes» solo lo lee quien ve el registro al que pertenece, el Super administrador o quien lo subió. | Ninguna. | Ninguna. | Ninguno. | Reescribe `soportes_read` (en `storage.objects`, fuera de la huella); índices parciales `idx_req_soporte_path` e `idx_pm_av_soporte_path`. |
| 47 · soporte propio (`47_soporte_path_propio.sql`) | La ruta del PDF al cerrar un requerimiento o reportar un avance debe existir en `soportes`, ser de quien registra, no estar usada y tener el formato esperado. | Ninguna. | Reemplaza `cerrar_requerimiento` y `pm_reportar_avance`. | Ninguno. | Ninguno. |
| 48 · activar solo por función (`48_activar_solo_por_funcion.sql`) | Una cuenta solo pasa a activa por `gestion-cuentas` (`service_role`) o por el dueño de la base. | Ninguna. | `profiles_activar_guard()` (sin EXECUTE para PUBLIC, anon ni authenticated). | `trg_profiles_activar_guard` en `profiles` (antes de insertar o actualizar). | Ninguno. |
| 49 · políticas RLS rápidas (`49_politicas_rls_rapidas.sql`) | Cada política evalúa `current_rol()`, `current_dep()`, `current_dep_name()` y `auth.uid()` una vez por consulta (`(select …)`), no por fila; quién ve qué no cambia. | Ninguna. | Ninguna. | Ninguno. | Cambia la expresión de 59 de las 60 políticas de `public` (según la comparación de huellas) y de las de `storage.objects` que llaman esas funciones; mismos nombres, órdenes y roles. Sin índices. |
| 51 · suscripción con dos firmas (`51_suscripcion_dos_firmas.sql`) | El PM_01 de la CGSC exige el ordenador del gasto y el PDF del plan firmado antes de pasar a «en ejecución»; quien cargó el PDF no registra la suscripción. | `pm_planes.plan_firmado_doc_id` (llave foránea `pm_planes_plan_firmado_doc_id_fkey` a `archivo_documentos`, `on delete set null`). | `pm_planes_firmas_guard()` y `pm_cargar_plan_firmado(p_plan, p_path, p_sha256, p_tamano, p_ordenador_gasto)` (EXECUTE solo para `authenticated`). | `trg_pm_suscripcion_registro_firmas` en `pm_planes` (corre después de H1 y del 43). | Índice `idx_pm_planes_plan_firmado_doc_id`. |
| 50 · integridad de los planes (`50_integridad_planes.sql`) | La dependencia solo cambia su análisis de causa y sus acciones; ningún hallazgo ni acción pasa a otro plan; la base pone la firma y la fecha de Control Interno; el documento que registra la dependencia debe ser un archivo suyo. | Ninguna. | `pm_hallazgos_integridad_guard()`, `pm_acciones_integridad_guard()` y `archivo_doc_integridad_guard()` (sin EXECUTE para PUBLIC, anon ni authenticated); reemplaza `pm_importar`. | `trg_pm_hallazgos_z50_integridad`, `trg_pm_acciones_z50_integridad` y `trg_archivo_doc_z50_integridad`. | Ninguno. |
| 52 · auditoría de la configuración (`52_auditoria_configuracion.sql`) | Cada cambio de un ajuste de `config` queda en la auditoría; las marcas de las tareas automáticas no. | Ninguna. | Ninguna. | `trg_audit_config` y `trg_audit_config_upd` en `config`. | Ninguno. |
| 53 · registro de descargas (`53_registro_descargas.sql`) | Quién descargó qué archivo y cuándo, solo si tiene permiso de leerlo. | Tabla `descargas`: `id`, `deposito`, `ruta`, `usuario`, `creado`. | `registrar_descarga(p_deposito, p_ruta)` y `descargas_sellar()`. | `trg_descargas_sellar` y `trg_audit_descargas` en `descargas`. | Políticas `descargas_leer` y `descargas_registrar`; índices `descargas_pkey`, `idx_descargas_objeto` e `idx_descargas_usuario_creado`. |
| 54 · permisos mínimos (`54_permisos_minimos.sql`) | La sesión anónima no tiene permisos sobre tablas, vistas ni secuencias; las cuentas solo conservan los de datos, gobernados por la RLS. | Ninguna. | Ninguna nueva; 11 funciones de disparador quedan con `search_path` fijo y sin EXECUTE para PUBLIC, anon ni authenticated. | Ninguno. | Permisos por defecto de lo que cree `postgres`. |
| 55 · dependencia del hallazgo validado y funciones nuevas (`55_dependencia_validado_y_funciones.sql`) | Control Interno o el Super administrador completan la dependencia que le falta a un hallazgo validado; una función nueva no queda ejecutable por todos. | Ninguna. | Reemplaza `pm_hallazgos_integridad_guard()`. | Ninguno. | Permisos por defecto de las funciones que cree `postgres`: solo el dueño y `service_role`. |
| 56 · registro de descargas en la copia (`56_copia_incluye_descargas.sql`) | La tabla `descargas` entra en la copia de seguridad. | Ninguna. | Reemplaza `respaldo_lote()`. | Ninguno. | Igual que antes: solo `service_role` |

Las tablas, columnas, funciones y disparadores nuevos están en `supabase/huella_esquema.json`; los textos completos, en el
script indicado de cada fila.

## 3. Convenciones del modelo (decisiones de diseño visibles en los scripts)

- **Identificadores.** Las tablas de catálogos y bitácoras usan `bigint generated always as identity` (15 tablas; conteo
  de `generated always as identity` en los scripts). Las del módulo de planes, `requerimientos` y `archivo_documentos`
  usan `uuid` con `gen_random_uuid()`. `config` usa `int` fijo en 1 (una sola fila). `cruce_revision` y `tema_manual`
  usan como llave primaria un texto (`clave`, `row_key`).
- **Quién y cuándo.** Las columnas de autor (`created_by`, `enviado_por`, `reportado_por`, `subido_por`, …) toman
  `auth.uid()` por defecto: el servidor pone el usuario, no la app. **Ninguna tiene llave foránea** hacia `profiles` ni
  `auth.users`; está pendiente de decisión (P23, `docs/LEY_1581_README.md`). Las de `tema_manual` y
  `cruce_revision` las firma un disparador (`firmar_decision`).
- **Fechas de Colombia.** `hoy_colombia()` y `fecha_colombia()` reemplazan `current_date` (que usaba la zona UTC del
  servidor) en la vista de requerimientos y en las validaciones (`supabase/22_fecha_colombia.sql`).
- **Auditoría.** 24 de los 54 disparadores escriben en `audit_log` con `audit_trigger` (cadena SHA-256). Tablas **sin**
  disparador de auditoría: `accesos`, `eventos_sistema`, `historico_requerimientos`, `pm_restauraciones` (y
  `audit_log` misma, que es la bitácora). La de `config` la agrega el script 52 y la de `descargas`, el 53. Ver §6.
- **Reglas del negocio dentro de la base.** Además de `check` y llaves, hay «guardas» (disparadores `*_guard`) que
  deciden qué puede cambiar cada rol, y funciones RPC (`security definer`) para las operaciones con varias reglas
  (cerrar un requerimiento, reportar y revisar avances, resolver prórrogas). Varias guardas dejan pasar las sesiones
  **sin usuario** (SQL Editor y tareas del servidor) y las funciones del módulo (marca `pm.interno` o `req.interno`)
  (p. ej. `supabase/39_alinear_permisos_planes.sql`).
- **Borrado.** No hay política de borrado en `requerimientos` (solo `req_read`, `req_ins`, `req_upd`): nadie borra un
  requerimiento por la API. Planes, hallazgos y acciones sí se borran, pero quedan en la auditoría y se pueden
  restaurar (`pm_papelera`, `pm_restaurar`). Los documentos van a una papelera (`archivo_documentos.eliminado_at`).

## 4. Diagrama entidad-relación

### 4.1 Resumido (solo relaciones)

Cada línea es una llave foránea; la etiqueta es la columna. `||` = obligatorio, `|o` = admite nulo; `o{` = cero o
muchos, `o|` = cero o uno. `auth_users` es la tabla `auth.users` de Supabase Auth (fuera del esquema `public`).

```mermaid
erDiagram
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

Tipos abreviados para que el diagrama sea válido: `timestamptz` = `timestamp with time zone`; `numeric` sin precisión
(la precisión real está en las tablas de §5: `numeric(14,2)`, `numeric(18,2)` o `numeric(6,2)`); `text_array` = `text[]`;
`integer_array` = `integer[]`. `PK` llave primaria, `FK` llave foránea, `UK` parte de una restricción única.

```mermaid
erDiagram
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

## 5. Tablas, una por una

Columnas en orden alfabético (así las entrega la huella). «Obligatorio = sí» significa `not null`. Los índices
`*_pkey` y `*_key` los crea PostgreSQL al declarar la llave primaria o la restricción única (por eso no tienen línea
`create index`). Las expresiones completas de cada política RLS (`using` y `with check`) están en
`supabase/huella_esquema.json` (sección `politicas`) y se explican por rol en `docs/datic/MATRIZ_PERMISOS_ROLES.md`.

### accesos

**Para qué sirve.** Registro de ingresos: quién entró y cuándo. Solo se inserta, no se edita (comentario en `supabase/05_actividad_informes.sql`). La 3.0 inserta una fila en cada ingreso (`frontend/src/datos/supabase/index.ts`).

**Creada en** `supabase/05_actividad_informes.sql`. RLS activo: sí. `user_id` no tiene llave foránea a `profiles` ni a `auth.users` (decisión pendiente P23, `docs/LEY_1581_README.md`). Sin disparador de auditoría.

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------- |
| `created_at` | timestamp with time zone | sí          | `now()`                        |       |                             |
| `id`         | bigint                   | sí          | `generated always as identity` | PK    |                             |
| `user_id`    | uuid                     | sí          | `auth.uid()`                   |       |                             |

Índices: `accesos_pkey`, `idx_accesos_user` (`05_actividad_informes.sql`).

Disparadores: ninguno.

Políticas RLS: `acc_ins` (INSERT; `05_actividad_informes.sql`), `acc_read` (SELECT; `05_actividad_informes.sql`).

### alertas_log

**Para qué sirve.** Escalamientos de requerimientos (canal WhatsApp, correo, registro o disciplinario). La escribe la función `escalar_requerimiento` (`supabase/44_prorrogas_y_escalar.sql`).

**Creada en** `supabase/01_schema.sql`. RLS activo: sí. `enviado_por` sin llave foránea (P23).

| Campo              | Tipo                     | Obligatorio | Valor por defecto              | Llave                   | Origen si se agregó después |
| ------------------ | ------------------------ | ----------- | ------------------------------ | ----------------------- | --------------------------- |
| `canal`            | text                     | sí          |                                |                         |                             |
| `created_at`       | timestamp with time zone | sí          | `now()`                        |                         |                             |
| `enviado_por`      | uuid                     | no          | `auth.uid()`                   |                         |                             |
| `id`               | bigint                   | sí          | `generated always as identity` | PK                      |                             |
| `requerimiento_id` | uuid                     | sí          |                                | FK → requerimientos(id) |                             |

Restricciones (únicas y `check`):

- `alertas_log_canal_check`: `CHECK ((canal = ANY (ARRAY['whatsapp'::text, 'correo'::text, 'registro'::text, 'disciplinario'::text])))`

Índices: `alertas_log_pkey`, `idx_alertas_log_requerimiento_id`.

Disparadores: `trg_audit_alertas` (after insert → `audit_trigger`; `01_schema.sql`).

Políticas RLS: `alertas_read` (SELECT; `01_schema.sql`).

### archivo_documentos

**Para qué sirve.** Memoria documental: informe final, plan en Excel, formatos exportados, informes de avance, oficios y soportes guardados en el depósito privado «archivo», con huella SHA-256 y radicado ORFEO. Los documentos van a una papelera (`eliminado_at`), su contenido no cambia (`supabase/20_norma_cgsc_y_memoria.sql`).

**Creada en** `supabase/20_norma_cgsc_y_memoria.sql`. RLS activo: sí. `subido_por` y `eliminado_por` sin llave foránea (P23).

| Campo              | Tipo                     | Obligatorio | Valor por defecto   | Llave                                      | Origen si se agregó después |
| ------------------ | ------------------------ | ----------- | ------------------- | ------------------------------------------ | --------------------------- |
| `created_at`       | timestamp with time zone | sí          | `now()`             |                                            |                             |
| `eliminado_at`     | timestamp with time zone | no          |                     |                                            |                             |
| `eliminado_por`    | uuid                     | no          |                     |                                            |                             |
| `id`               | uuid                     | sí          | `gen_random_uuid()` | PK                                         |                             |
| `mime`             | text                     | sí          | `''::text`          |                                            |                             |
| `nombre`           | text                     | sí          |                     |                                            |                             |
| `observaciones`    | text                     | sí          | `''::text`          |                                            |                             |
| `path`             | text                     | sí          |                     | única (ver restricciones)                  |                             |
| `plan_id`          | uuid                     | no          |                     | FK → pm_planes(id) on delete set null      |                             |
| `radicado_orfeo`   | text                     | sí          | `''::text`          |                                            |                             |
| `requerimiento_id` | uuid                     | no          |                     | FK → requerimientos(id) on delete set null |                             |
| `sha256`           | text                     | sí          |                     |                                            |                             |
| `subido_email`     | text                     | sí          | `''::text`          |                                            |                             |
| `subido_por`       | uuid                     | no          | `auth.uid()`        |                                            |                             |
| `tamano`           | bigint                   | sí          | `0`                 |                                            |                             |
| `tipo`             | text                     | sí          |                     |                                            |                             |

Restricciones (únicas y `check`):

- `archivo_documentos_path_key`: `UNIQUE (path)`
- `archivo_documentos_sha256_check`: `CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))`
- `archivo_documentos_tipo_check`: `CHECK ((tipo = ANY (ARRAY['informe_final'::text, 'plan_excel'::text, 'formato_exportado'::text, 'informe_avance'::text, 'oficio'::text, 'soporte'::text, 'otro'::text])))`

Índices: `archivo_doc_plan` (`20_norma_cgsc_y_memoria.sql`), `archivo_documentos_path_key`, `archivo_documentos_pkey`, `idx_archivo_documentos_requerimiento_id`.

Disparadores: `trg_archivo_doc_guard` (before update → `archivo_doc_guard()`; `20_norma_cgsc_y_memoria.sql`); `trg_audit_archivo_doc` (after insert or delete or update → `audit_trigger`; `20_norma_cgsc_y_memoria.sql`).

Políticas RLS: `archivo_doc_leer` (SELECT; `20_norma_cgsc_y_memoria.sql`), `archivo_doc_leer_dep` (SELECT; `29_planes_importa_dependencia.sql`), `archivo_doc_papelera` (UPDATE; `20_norma_cgsc_y_memoria.sql`), `archivo_doc_purgar` (DELETE; `20_norma_cgsc_y_memoria.sql`), `archivo_doc_subir` (INSERT; `20_norma_cgsc_y_memoria.sql`), `archivo_doc_subir_dep` (INSERT; `29_planes_importa_dependencia.sql`).

### audit_log

**Para qué sirve.** Bitácora de auditoría inmutable en cadena SHA-256: cada fila guarda el hash de la anterior; alterar o borrar una fila rompe la cadena y `verificar_cadena_auditoria()` lo detecta (`supabase/01_schema.sql`). La llenan solo los disparadores `audit_trigger`. Desde el script 41 el celular se guarda oculto (solo los 4 últimos dígitos).

**Creada en** `supabase/01_schema.sql`. RLS activo: sí. No tiene políticas de escritura; los disparadores `trg_audit_immutable*` impiden UPDATE, DELETE y TRUNCATE. `usuario` es texto (el uid o «sistema»), sin llave foránea, a propósito: la bitácora conserva el dato aunque la cuenta desaparezca (valoración; motivo no escrito en el script).

| Campo         | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después                |
| ------------- | ------------------------ | ----------- | ------------------------------ | ----- | ------------------------------------------ |
| `accion`      | text                     | sí          |                                |       |                                            |
| `cambios`     | jsonb                    | sí          | `'{}'::jsonb`                  |       |                                            |
| `created_at`  | timestamp with time zone | sí          | `now()`                        |       |                                            |
| `hash`        | text                     | sí          |                                |       |                                            |
| `id`          | bigint                   | sí          | `generated always as identity` | PK    |                                            |
| `payload`     | jsonb                    | sí          |                                |       |                                            |
| `prev_hash`   | text                     | sí          |                                |       |                                            |
| `registro_id` | text                     | sí          |                                |       |                                            |
| `tabla`       | text                     | sí          |                                |       |                                            |
| `txid`        | bigint                   | no          | `txid_current()`               |       | `supabase/20_norma_cgsc_y_memoria.sql` |
| `usuario`     | text                     | sí          |                                |       |                                            |

Índices: `audit_log_pkey`.

Disparadores: `trg_audit_immutable` (before delete or update → `audit_block_changes()`; `01_schema.sql`); `trg_audit_immutable_trunc` (before truncate → `audit_block_changes()`; `01_schema.sql`).

Políticas RLS: `audit_read` (SELECT; `01_schema.sql`).

### config

**Para qué sirve.** Configuración general de una sola fila (`id = 1`): umbral de días para el semáforo rojo, correo de disciplinario y el estado de las tareas programadas (resumen semanal, copia de seguridad, avisos de planes).

**Creada en** `supabase/01_schema.sql`. RLS activo: sí. Auditoría: la agrega el script 52 (`supabase/52_auditoria_configuracion.sql`, disparadores `trg_audit_config` y `trg_audit_config_upd`); las marcas de cada corrida (`*_ultimo` y sus detalles) no se auditan.

| Campo                     | Tipo                     | Obligatorio | Valor por defecto | Llave | Origen si se agregó después                |
| ------------------------- | ------------------------ | ----------- | ----------------- | ----- | ------------------------------------------ |
| `avisos_activo`           | boolean                  | sí          | `false`           |       | `supabase/24_avisos_planes.sql`         |
| `avisos_copia_correo`     | text                     | sí          | `''::text`        |       | `supabase/24_avisos_planes.sql`         |
| `avisos_ultimo`           | timestamp with time zone | no          |                   |       | `supabase/24_avisos_planes.sql`         |
| `avisos_ultimo_detalle`   | text                     | sí          | `''::text`        |       | `supabase/24_avisos_planes.sql`         |
| `correo_disciplinario`    | text                     | sí          | `''::text`        |       |                                            |
| `dias_rojo`               | integer                  | sí          | `5`               |       |                                            |
| `id`                      | integer                  | sí          | `1`               | PK    |                                            |
| `respaldo_ultimo`         | timestamp with time zone | no          |                   |       | `supabase/17_respaldos_y_monitoreo.sql` |
| `respaldo_ultimo_detalle` | text                     | sí          | `''::text`        |       | `supabase/17_respaldos_y_monitoreo.sql` |
| `resumen_activo`          | boolean                  | sí          | `false`           |       | `supabase/14_seguridad_y_resumen.sql`   |
| `resumen_ultimo`          | timestamp with time zone | no          |                   |       | `supabase/14_seguridad_y_resumen.sql`   |
| `resumen_ultimo_detalle`  | text                     | sí          | `''::text`        |       | `supabase/14_seguridad_y_resumen.sql`   |

Restricciones (únicas y `check`):

- `config_avisos_copia_ok`: `CHECK (((avisos_copia_correo = ''::text) OR (lower(avisos_copia_correo) ~ '^[a-z0-9._%+-]+@cali\.gov\.co$'::text)))`
- `config_dias_rojo_check`: `CHECK (((dias_rojo >= 1) AND (dias_rojo <= 30)))`
- `config_id_check`: `CHECK ((id = 1))`

Índices: `config_pkey`.

Disparadores: ninguno.

Políticas RLS: `config_read` (SELECT; `01_schema.sql`), `config_write` (UPDATE; `01_schema.sql`).

### cruce_revision

**Para qué sirve.** Confirmación o descarte de un «cruce» (mismo tema pedido por varios entes). Escriben Super administrador, Alcalde y Control Interno; leen los usuarios activos (`supabase/08_cruces_temas.sql`). `usuario` y `updated_at` los pone el servidor (`firmar_decision`).

**Creada en** `supabase/08_cruces_temas.sql`. RLS activo: sí. La llave primaria es `clave` (texto); `id` es un consecutivo agregado después (`supabase/08_cruces_temas.sql`).

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después       |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------------- |
| `clave`      | text                     | sí          |                                | PK    |                                   |
| `estado`     | text                     | sí          |                                |       |                                   |
| `id`         | bigint                   | sí          | `generated always as identity` |       | `supabase/08_cruces_temas.sql` |
| `nota`       | text                     | sí          | `''::text`                     |       |                                   |
| `updated_at` | timestamp with time zone | sí          | `now()`                        |       |                                   |
| `usuario`    | text                     | no          |                                |       |                                   |

Restricciones (únicas y `check`):

- `cruce_revision_estado_check`: `CHECK ((estado = ANY (ARRAY['confirmado'::text, 'descartado'::text])))`

Índices: `cruce_revision_pkey`.

Disparadores: `trg_audit_cruce` (after insert or delete or update → `audit_trigger`; `08_cruces_temas.sql`); `trg_firma_cruce` (before insert or update → `firmar_decision`; `08_cruces_temas.sql`).

Políticas RLS: `cruce_read` (SELECT; `08_cruces_temas.sql`), `cruce_write` (ALL; `08_cruces_temas.sql`).

### cuentas_eventos

**Para qué sirve.** Bitácora de acciones sobre cuentas: invitar, cambiar correo por cambio de titular, reenviar enlace, activar y desactivar. La escribe solo la Edge Function `gestion-cuentas` con la llave de servicio (`supabase/10_cuentas.sql`).

**Creada en** `supabase/10_cuentas.sql`. RLS activo: sí. `actor` es texto, sin llave foránea.

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------- |
| `accion`     | text                     | sí          |                                |       |                             |
| `actor`      | text                     | sí          |                                |       |                             |
| `created_at` | timestamp with time zone | sí          | `now()`                        |       |                             |
| `detalle`    | jsonb                    | sí          | `'{}'::jsonb`                  |       |                             |
| `id`         | bigint                   | sí          | `generated always as identity` | PK    |                             |

Restricciones (únicas y `check`):

- `cuentas_eventos_accion_check`: `CHECK ((accion = ANY (ARRAY['invitar'::text, 'cambiar_correo'::text, 'enlace_clave'::text, 'activar'::text, 'desactivar'::text])))`

Índices: `cuentas_eventos_pkey`.

Disparadores: `trg_audit_cuentas` (after insert → `audit_trigger`; `10_cuentas.sql`).

Políticas RLS: `cuentas_eventos_read` (SELECT; `10_cuentas.sql`).

### dependencias

**Para qué sirve.** Catálogo de dependencias (secretarías y departamentos de la Alcaldía), con datos del titular para los oficios. Sembrado por `supabase/02_seed.sql`.

**Creada en** `supabase/01_schema.sql`. RLS activo: sí.

| Campo               | Tipo                     | Obligatorio | Valor por defecto              | Llave                     | Origen si se agregó después              |
| ------------------- | ------------------------ | ----------- | ------------------------------ | ------------------------- | ---------------------------------------- |
| `activo`            | boolean                  | sí          | `true`                         |                           |                                          |
| `cargo_remitente`   | text                     | sí          | `''::text`                     |                           | `supabase/30_proyectar_respuesta.sql` |
| `correo`            | text                     | sí          | `''::text`                     |                           |                                          |
| `created_at`        | timestamp with time zone | sí          | `now()`                        |                           |                                          |
| `id`                | bigint                   | sí          | `generated always as identity` | PK                        |                                          |
| `nombre`            | text                     | sí          |                                | única (ver restricciones) |                                          |
| `secretario_nombre` | text                     | sí          | `''::text`                     |                           |                                          |
| `telefono`          | text                     | sí          | `''::text`                     |                           |                                          |

Restricciones (únicas y `check`):

- `dependencias_nombre_key`: `UNIQUE (nombre)`

Índices: `dependencias_nombre_key`, `dependencias_pkey`.

Disparadores: `trg_audit_deps` (after insert or update → `audit_trigger`; `01_schema.sql`).

Políticas RLS: `deps_ins` (INSERT; `01_schema.sql`), `deps_read` (SELECT; `01_schema.sql`), `deps_upd` (UPDATE; `01_schema.sql`).

### directorio

**Para qué sirve.** Directorio de secretarios y directores (cargo, nombre, celular y correo) usado para notificar. Guarda **datos personales** (celular y correo): el celular debe tener formato `57` + 10 dígitos y el correo ser `@cali.gov.co`.

**Creada en** `supabase/04_directorio_notificaciones.sql`. RLS activo: sí. `updated_by` sin llave foránea (P23). `dependencia_id` lo llena el disparador `trg_dir_ids` desde el texto `organismo` (script 32).

| Campo            | Tipo                     | Obligatorio | Valor por defecto              | Llave                     | Origen si se agregó después               |
| ---------------- | ------------------------ | ----------- | ------------------------------ | ------------------------- | ----------------------------------------- |
| `cargo`          | text                     | sí          |                                | única (ver restricciones) |                                           |
| `correo`         | text                     | sí          | `''::text`                     |                           | `supabase/07_correo_institucional.sql`  |
| `dependencia_id` | bigint                   | no          |                                | FK → dependencias(id)     | `supabase/32_ids_dependencia_ente.sql` |
| `id`             | bigint                   | sí          | `generated always as identity` | PK                        |                                           |
| `nombre`         | text                     | sí          | `''::text`                     |                           |                                           |
| `organismo`      | text                     | sí          |                                | única (ver restricciones) |                                           |
| `telefono`       | text                     | sí          | `''::text`                     |                           |                                           |
| `updated_at`     | timestamp with time zone | sí          | `now()`                        |                           |                                           |
| `updated_by`     | uuid                     | no          | `auth.uid()`                   |                           |                                           |

Restricciones (únicas y `check`):

- `directorio_correo_check`: `CHECK (((correo = ''::text) OR (correo ~ '^[a-z0-9._%+-]+@cali\.gov\.co$'::text)))`
- `directorio_organismo_cargo_key`: `UNIQUE (organismo, cargo)`
- `directorio_telefono_check`: `CHECK (((telefono = ''::text) OR (telefono ~ '^57[0-9]{10}$'::text)))`

Índices: `directorio_organismo_cargo_key`, `directorio_pkey`, `idx_directorio_dependencia_id`, `ux_directorio_correo` (`07_correo_institucional.sql`), `ux_directorio_telefono`.

Disparadores: `trg_audit_dir` (after insert or update → `audit_trigger`; `04_directorio_notificaciones.sql`); `trg_dir_ids` (before insert or update → `dependencia_desde_organismo()`; `32_ids_dependencia_ente.sql`); `trg_dir_validar` (before insert or update → `directorio_validar`; `06_directorio_validaciones.sql`).

Políticas RLS: `dir_ins` (INSERT; `04_directorio_notificaciones.sql`), `dir_read` (SELECT; `04_directorio_notificaciones.sql`), `dir_upd` (UPDATE; `04_directorio_notificaciones.sql`).

### entes

**Para qué sirve.** Catálogo de entes de control (Contralorías, Procuraduría, Personería, etc.), con el titular para los oficios de respuesta (columnas del script 30). Sembrado por `supabase/02_seed.sql`.

**Creada en** `supabase/01_schema.sql`. RLS activo: sí.

| Campo            | Tipo                     | Obligatorio | Valor por defecto              | Llave                     | Origen si se agregó después              |
| ---------------- | ------------------------ | ----------- | ------------------------------ | ------------------------- | ---------------------------------------- |
| `activo`         | boolean                  | sí          | `true`                         |                           |                                          |
| `created_at`     | timestamp with time zone | sí          | `now()`                        |                           |                                          |
| `id`             | bigint                   | sí          | `generated always as identity` | PK                        |                                          |
| `nombre`         | text                     | sí          |                                | única (ver restricciones) |                                          |
| `sigla`          | text                     | sí          | `''::text`                     |                           |                                          |
| `tipo`           | text                     | sí          | `'Otro'::text`                 |                           |                                          |
| `titular_cargo`  | text                     | sí          | `''::text`                     |                           | `supabase/30_proyectar_respuesta.sql` |
| `titular_nombre` | text                     | sí          | `''::text`                     |                           | `supabase/30_proyectar_respuesta.sql` |

Restricciones (únicas y `check`):

- `entes_nombre_key`: `UNIQUE (nombre)`

Índices: `entes_nombre_key`, `entes_pkey`.

Disparadores: `trg_audit_entes` (after insert or update → `audit_trigger`; `01_schema.sql`).

Políticas RLS: `entes_ins` (INSERT; `01_schema.sql`), `entes_read` (SELECT; `01_schema.sql`), `entes_upd` (UPDATE; `01_schema.sql`).

### eventos_sistema

**Para qué sirve.** Monitoreo: eventos del sistema (copias de seguridad, errores del navegador registrados con `registrar_error_app`, avisos), con nivel info/aviso/error y marca de revisado (`supabase/17_respaldos_y_monitoreo.sql`).

**Creada en** `supabase/17_respaldos_y_monitoreo.sql`. RLS activo: sí. Sin disparador de auditoría.

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------- |
| `created_at` | timestamp with time zone | sí          | `now()`                        |       |                             |
| `detalle`    | jsonb                    | sí          | `'{}'::jsonb`                  |       |                             |
| `id`         | bigint                   | sí          | `generated always as identity` | PK    |                             |
| `mensaje`    | text                     | sí          |                                |       |                             |
| `nivel`      | text                     | sí          |                                |       |                             |
| `origen`     | text                     | sí          |                                |       |                             |
| `revisado`   | boolean                  | sí          | `false`                        |       |                             |
| `usuario`    | text                     | no          |                                |       |                             |

Restricciones (únicas y `check`):

- `eventos_sistema_nivel_check`: `CHECK ((nivel = ANY (ARRAY['info'::text, 'aviso'::text, 'error'::text])))`

Índices: `eventos_sistema_fecha` (`17_respaldos_y_monitoreo.sql`), `eventos_sistema_pkey`.

Disparadores: ninguno.

Políticas RLS: `eventos_leer` (SELECT; `17_respaldos_y_monitoreo.sql`), `eventos_revisar` (UPDATE; `17_respaldos_y_monitoreo.sql`).

### historico_cargas

**Para qué sirve.** Registro de cada carga del Excel de control al histórico (archivos, vigencias, registros y resultado). Cada carga queda aquí y en la auditoría (`supabase/16_carga_excel.sql`).

**Creada en** `supabase/16_carga_excel.sql`. RLS activo: sí. `usuario` es texto, sin llave foránea.

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------- |
| `archivos`   | text[]                   | sí          | `'{}'::text[]`                 |       |                             |
| `corte`      | date                     | no          |                                |       |                             |
| `created_at` | timestamp with time zone | sí          | `now()`                        |       |                             |
| `id`         | bigint                   | sí          | `generated always as identity` | PK    |                             |
| `registros`  | integer                  | sí          |                                |       |                             |
| `resultado`  | jsonb                    | sí          | `'{}'::jsonb`                  |       |                             |
| `usuario`    | text                     | sí          | `''::text`                     |       |                             |
| `vigencias`  | integer[]                | sí          |                                |       |                             |

Índices: `historico_cargas_pkey`.

Disparadores: `trg_audit_hcargas` (after insert → `audit_trigger`; `16_carga_excel.sql`).

Políticas RLS: `hcargas_read` (SELECT; `16_carga_excel.sql`).

### historico_requerimientos

**Para qué sirve.** Histórico de requerimientos 2024-2026 tomado de los Excel de control (hoja CONTROL y hoja NO RESPUESTA), con su oportunidad calculada. Se carga con `cargar_historico` desde la app (script 16) o por CSV (`supabase/03_historico.sql`). La carga borra y reinserta (`supabase/16_carga_excel.sql`; decisión pendiente P24).

**Creada en** `supabase/03_historico.sql`. RLS activo: sí. Columnas de texto tal como vienen del Excel; `dependencia_id` y `ente_id` se agregaron en el script 32 y las llena el disparador `trg_hist_ids`. **Sin disparador de auditoría por fila** (la carga se audita en `historico_cargas`).

| Campo                    | Tipo    | Obligatorio | Valor por defecto              | Llave                 | Origen si se agregó después               |
| ------------------------ | ------- | ----------- | ------------------------------ | --------------------- | ----------------------------------------- |
| `asunto`                 | text    | no          |                                |                       |                                           |
| `dependencia_id`         | bigint  | no          |                                | FK → dependencias(id) | `supabase/32_ids_dependencia_ente.sql` |
| `dias_habiles_responder` | integer | no          |                                |                       |                                           |
| `ente`                   | text    | no          |                                |                       |                                           |
| `ente_id`                | bigint  | no          |                                | FK → entes(id)        | `supabase/32_ids_dependencia_ente.sql` |
| `estado_excel`           | text    | no          |                                |                       |                                           |
| `fecha_maxima`           | date    | no          |                                |                       |                                           |
| `fecha_recibo`           | date    | no          |                                |                       |                                           |
| `fecha_respuesta`        | date    | no          |                                |                       |                                           |
| `fila_excel`             | integer | no          |                                |                       |                                           |
| `hoja_excel`             | text    | sí          | `'CONTROL'::text`              |                       | `supabase/09_hoja_excel.sql`            |
| `id`                     | bigint  | sí          | `generated always as identity` | PK                    |                                           |
| `observaciones`          | text    | no          |                                |                       |                                           |
| `oportunidad`            | text    | sí          |                                |                       |                                           |
| `orfeo_entrada`          | text    | no          |                                |                       |                                           |
| `orfeo_respuesta`        | text    | no          |                                |                       |                                           |
| `organismo`              | text    | sí          |                                |                       |                                           |
| `radicacion_ente`        | text    | no          |                                |                       |                                           |
| `respondio`              | text    | no          |                                |                       |                                           |
| `retraso_dias_habiles`   | integer | no          |                                |                       |                                           |
| `tardia`                 | text    | no          |                                |                       |                                           |
| `termino_dias_habiles`   | integer | no          |                                |                       |                                           |
| `tipo_organismo`         | text    | no          |                                |                       |                                           |
| `vigencia`               | integer | sí          |                                |                       |                                           |

Restricciones (únicas y `check`):

- `historico_requerimientos_hoja_excel_check`: `CHECK ((hoja_excel = ANY (ARRAY['CONTROL'::text, 'NO RESPUESTA'::text])))`
- `historico_requerimientos_oportunidad_check`: `CHECK ((oportunidad = ANY (ARRAY['A tiempo'::text, 'Tardía'::text, 'Sin respuesta (vencida)'::text, 'Pendiente en término'::text, 'Respondida (sin fecha para medir)'::text, 'No requiere respuesta'::text])))`
- `historico_requerimientos_respondio_check`: `CHECK ((respondio = ANY (ARRAY['Sí'::text, 'No'::text, 'No aplica'::text])))`
- `historico_requerimientos_tardia_check`: `CHECK ((tardia = ANY (ARRAY['Sí'::text, 'No'::text, 'No aplica'::text])))`

Índices: `historico_requerimientos_pkey`, `idx_hist_org` (`03_historico.sql`), `idx_historico_requerimientos_dependencia_id`, `idx_historico_requerimientos_ente_id`.

Disparadores: `trg_hist_ids` (before insert or update → `hist_ids_desde_texto()`; `32_ids_dependencia_ente.sql`).

Políticas RLS: `hist_read` (SELECT; `03_historico.sql`).

### informes

**Para qué sirve.** Informes ejecutivos generados desde la app, con la huella SHA-256 de los datos usados (`supabase/05_actividad_informes.sql`).

**Creada en** `supabase/05_actividad_informes.sql`. RLS activo: sí. `generado_por` sin llave foránea (P23).

| Campo            | Tipo                     | Obligatorio | Valor por defecto              | Llave                 | Origen si se agregó después               |
| ---------------- | ------------------------ | ----------- | ------------------------------ | --------------------- | ----------------------------------------- |
| `alcance`        | text                     | sí          |                                |                       |                                           |
| `corte`          | date                     | no          |                                |                       |                                           |
| `created_at`     | timestamp with time zone | sí          | `now()`                        |                       |                                           |
| `dependencia_id` | bigint                   | no          |                                | FK → dependencias(id) | `supabase/32_ids_dependencia_ente.sql` |
| `generado_por`   | uuid                     | sí          | `auth.uid()`                   |                       |                                           |
| `huella`         | text                     | sí          |                                |                       |                                           |
| `id`             | bigint                   | sí          | `generated always as identity` | PK                    |                                           |
| `n_registros`    | integer                  | sí          | `0`                            |                       |                                           |
| `vigencias`      | text                     | sí          |                                |                       |                                           |

Índices: `idx_informes_dependencia_id`, `informes_pkey`.

Disparadores: `trg_audit_informes` (after insert → `audit_trigger`; `05_actividad_informes.sql`); `trg_informes_ids` (before insert or update → `informe_dependencia_desde_alcance()`; `32_ids_dependencia_ente.sql`).

Políticas RLS: `inf_ins` (INSERT; `05_actividad_informes.sql`), `inf_read` (SELECT; `05_actividad_informes.sql`).

### notificaciones

**Para qué sirve.** Bitácora de mensajes enviados a los responsables (WhatsApp o correo), con plantilla, destinatario y número de elementos. También la escribe la función `resumen-semanal` (`supabase/functions/resumen-semanal/index.ts`). Guarda **datos personales** (teléfono y correo del destinatario).

**Creada en** `supabase/04_directorio_notificaciones.sql`. RLS activo: sí. `enviado_por` sin llave foránea (P23).

| Campo            | Tipo                     | Obligatorio | Valor por defecto              | Llave                 | Origen si se agregó después               |
| ---------------- | ------------------------ | ----------- | ------------------------------ | --------------------- | ----------------------------------------- |
| `canal`          | text                     | sí          | `'whatsapp'::text`             |                       |                                           |
| `correo`         | text                     | sí          | `''::text`                     |                       | `supabase/07_correo_institucional.sql` |
| `created_at`     | timestamp with time zone | sí          | `now()`                        |                       |                                           |
| `dependencia_id` | bigint                   | no          |                                | FK → dependencias(id) | `supabase/32_ids_dependencia_ente.sql` |
| `destinatario`   | text                     | sí          | `''::text`                     |                       |                                           |
| `enviado_por`    | uuid                     | no          | `auth.uid()`                   |                       |                                           |
| `id`             | bigint                   | sí          | `generated always as identity` | PK                    |                                           |
| `mensaje`        | text                     | sí          |                                |                       |                                           |
| `n_items`        | integer                  | sí          | `0`                            |                       |                                           |
| `organismo`      | text                     | sí          |                                |                       |                                           |
| `plantilla`      | text                     | sí          |                                |                       |                                           |
| `telefono`       | text                     | sí          | `''::text`                     |                       |                                           |

Restricciones (únicas y `check`):

- `notificaciones_canal_check`: `CHECK ((canal = ANY (ARRAY['whatsapp'::text, 'correo'::text])))`

Índices: `idx_notif_org` (`04_directorio_notificaciones.sql`), `idx_notificaciones_dependencia_id`, `notificaciones_pkey`.

Disparadores: `trg_audit_notif` (after insert → `audit_trigger`; `04_directorio_notificaciones.sql`); `trg_notif_ids` (before insert or update → `dependencia_desde_organismo()`; `32_ids_dependencia_ente.sql`).

Políticas RLS: `notif_ins` (INSERT; `04_directorio_notificaciones.sql`), `notif_read` (SELECT; `04_directorio_notificaciones.sql`).

### pm_acciones

**Para qué sirve.** Acciones de mejora de cada hallazgo: meta, unidad, plazo, dependencia responsable, avance validado, calificación de la Contraloría (0-2), observación de Control Interno y seguimiento DACI.

**Creada en** `supabase/13_planes_mejoramiento.sql`. RLS activo: sí. El avance solo lo cambian las funciones del módulo (`supabase/13_planes_mejoramiento.sql`).

| Campo                 | Tipo                     | Obligatorio | Valor por defecto    | Llave                                   | Origen si se agregó después                   |
| --------------------- | ------------------------ | ----------- | -------------------- | --------------------------------------- | --------------------------------------------- |
| `accion`              | text                     | sí          |                      |                                         |                                               |
| `actividad`           | text                     | sí          | `''::text`           |                                         |                                               |
| `avance`              | numeric(14,2)            | sí          | `0`                  |                                         |                                               |
| `cal_cumplimiento`    | smallint                 | no          |                      |                                         | `supabase/19_planes_calificacion_cgsc.sql` |
| `cal_efectividad`     | smallint                 | no          |                      |                                         | `supabase/19_planes_calificacion_cgsc.sql` |
| `cantidad`            | numeric(14,2)            | sí          | `100`                |                                         |                                               |
| `created_at`          | timestamp with time zone | sí          | `now()`              |                                         |                                               |
| `daci_fecha`          | date                     | no          |                      |                                         | `supabase/31_seguimiento_daci_metas.sql`   |
| `daci_observacion`    | text                     | sí          | `''::text`           |                                         | `supabase/31_seguimiento_daci_metas.sql`   |
| `daci_por`            | text                     | sí          | `''::text`           |                                         | `supabase/31_seguimiento_daci_metas.sql`   |
| `daci_verificacion`   | text                     | no          |                      |                                         | `supabase/31_seguimiento_daci_metas.sql`   |
| `dependencia_id`      | bigint                   | no          |                      | FK → dependencias(id)                   |                                               |
| `fecha_corte`         | date                     | no          |                      |                                         |                                               |
| `fecha_fin`           | date                     | sí          |                      |                                         |                                               |
| `fecha_fin_original`  | date                     | no          |                      |                                         | `supabase/20_norma_cgsc_y_memoria.sql`     |
| `fecha_inicio`        | date                     | sí          |                      |                                         |                                               |
| `fuente_verificacion` | text                     | sí          | `''::text`           |                                         |                                               |
| `hallazgo_id`         | uuid                     | sí          |                      | FK → pm_hallazgos(id) on delete cascade |                                               |
| `id`                  | uuid                     | sí          | `gen_random_uuid()`  | PK                                      |                                               |
| `lugar_verificacion`  | text                     | sí          | `''::text`           |                                         |                                               |
| `meta`                | text                     | sí          | `''::text`           |                                         |                                               |
| `obs_ci`              | text                     | sí          | `''::text`           |                                         | `supabase/19_planes_calificacion_cgsc.sql` |
| `obs_ci_at`           | timestamp with time zone | no          |                      |                                         | `supabase/19_planes_calificacion_cgsc.sql` |
| `obs_ci_estado`       | text                     | sí          | `''::text`           |                                         | `supabase/19_planes_calificacion_cgsc.sql` |
| `orden`               | integer                  | sí          | `0`                  |                                         |                                               |
| `plan_id`             | uuid                     | sí          |                      | FK → pm_planes(id) on delete cascade    |                                               |
| `proposito`           | text                     | sí          | `''::text`           |                                         |                                               |
| `responsable`         | text                     | sí          | `''::text`           |                                         |                                               |
| `unidad_medida`       | text                     | sí          | `'Porcentaje'::text` |                                         |                                               |
| `updated_at`          | timestamp with time zone | sí          | `now()`              |                                         |                                               |

Restricciones (únicas y `check`):

- `pm_acc_cal_ok`: `CHECK ((((cal_cumplimiento IS NULL) OR ((cal_cumplimiento >= 0) AND (cal_cumplimiento <= 2))) AND ((cal_efectividad IS NULL) OR ((cal_efectividad >= 0) AND (cal_efectividad <= 2))) AND (obs_ci_estado = ANY (ARRAY[''::text, 'pendiente'::text, 'atendida'::text]))))`
- `pm_acciones_accion_check`: `CHECK ((length(TRIM(BOTH FROM accion)) > 3))`
- `pm_acciones_avance_check`: `CHECK ((avance >= (0)::numeric))`
- `pm_acciones_cantidad_check`: `CHECK ((cantidad > (0)::numeric))`
- `pm_acciones_daci_verificacion_check`: `CHECK (((daci_verificacion IS NULL) OR (daci_verificacion = ANY (ARRAY['verificada'::text, 'no_verificada'::text]))))`
- `pm_acciones_fechas_ok`: `CHECK ((fecha_fin >= fecha_inicio))`

Índices: `idx_pm_acc_dep` (`13_planes_mejoramiento.sql`), `idx_pm_acc_plan`, `idx_pm_acciones_hallazgo_id`, `pm_acciones_pkey`.

Disparadores: `trg_audit_pm_acc` (after insert or delete or update → `audit_trigger`; `13_planes_mejoramiento.sql`); `trg_pm_acc_del` (before delete → `pm_borrado_guard()`; `13_planes_mejoramiento.sql`); `trg_pm_acciones_guard` (before insert or update → `pm_acciones_guard()`; `13_planes_mejoramiento.sql`); `trg_pm_acciones_rol_guard` (before insert or delete or update → `pm_acciones_rol_guard()`; `31_seguimiento_daci_metas.sql`); `trg_pm_calificacion_guard` (before insert or update of cal_cumplimiento, cal_efectividad → `pm_calificacion_guard()`; `20_norma_cgsc_y_memoria.sql`).

Políticas RLS: `pm_acc_del` (DELETE; `28_planes_quien_hace_que.sql`), `pm_acc_ins` (INSERT; `28_planes_quien_hace_que.sql`), `pm_acc_read` (SELECT; `13_planes_mejoramiento.sql`), `pm_acc_upd` (UPDATE; `28_planes_quien_hace_que.sql`).

### pm_avances

**Para qué sirve.** Reportes de avance de una acción, con soporte (ruta y huella) y su revisión (reportado, validado o devuelto). Se escriben solo por funciones (`pm_reportar_avance`, `pm_revisar_avance`, `pm_importar`): la tabla solo tiene política de lectura.

**Creada en** `supabase/13_planes_mejoramiento.sql`. RLS activo: sí. `reportado_por` y `revisado_por` sin llave foránea (P23).

| Campo             | Tipo                     | Obligatorio | Valor por defecto   | Llave                                  | Origen si se agregó después |
| ----------------- | ------------------------ | ----------- | ------------------- | -------------------------------------- | --------------------------- |
| `accion_id`       | uuid                     | sí          |                     | FK → pm_acciones(id) on delete cascade |                             |
| `cantidad`        | numeric(14,2)            | sí          |                     |                                        |                             |
| `created_at`      | timestamp with time zone | sí          | `now()`             |                                        |                             |
| `dependencia_id`  | bigint                   | no          |                     | FK → dependencias(id)                  |                             |
| `descripcion`     | text                     | sí          |                     |                                        |                             |
| `estado`          | text                     | sí          | `'reportado'::text` |                                        |                             |
| `fecha_corte`     | date                     | sí          |                     |                                        |                             |
| `id`              | uuid                     | sí          | `gen_random_uuid()` | PK                                     |                             |
| `observacion`     | text                     | sí          | `''::text`          |                                        |                             |
| `plan_id`         | uuid                     | sí          |                     | FK → pm_planes(id) on delete cascade   |                             |
| `radicado_orfeo`  | text                     | sí          | `''::text`          |                                        |                             |
| `reportado_email` | text                     | sí          | `''::text`          |                                        |                             |
| `reportado_por`   | uuid                     | no          | `auth.uid()`        |                                        |                             |
| `revisado_at`     | timestamp with time zone | no          |                     |                                        |                             |
| `revisado_email`  | text                     | sí          | `''::text`          |                                        |                             |
| `revisado_por`    | uuid                     | no          |                     |                                        |                             |
| `soporte_hash`    | text                     | no          |                     |                                        |                             |
| `soporte_path`    | text                     | no          |                     |                                        |                             |

Restricciones (únicas y `check`):

- `pm_avances_cantidad_check`: `CHECK ((cantidad >= (0)::numeric))`
- `pm_avances_descripcion_check`: `CHECK ((length(TRIM(BOTH FROM descripcion)) > 9))`
- `pm_avances_estado_check`: `CHECK ((estado = ANY (ARRAY['reportado'::text, 'validado'::text, 'devuelto'::text])))`

Índices: `idx_pm_av_accion` (`13_planes_mejoramiento.sql`), `idx_pm_av_estado`, `idx_pm_avances_dependencia_id`, `idx_pm_avances_plan_id`, `pm_avances_pkey`.

Disparadores: `trg_audit_pm_av` (after insert or delete or update → `audit_trigger`; `13_planes_mejoramiento.sql`).

Políticas RLS: `pm_av_read` (SELECT; `13_planes_mejoramiento.sql`).

### pm_avisos

**Para qué sirve.** Avisos diarios de planes ya enviados (previo o atraso) para no repetir un aviso con la misma fecha (`supabase/24_avisos_planes.sql`).

**Creada en** `supabase/24_avisos_planes.sql`. RLS activo: sí. **No existe en producción**: el script 24 no se instaló allí a propósito. Sí está en el instalador `00` y en `control-entes-prueba`.

| Campo            | Tipo                     | Obligatorio | Valor por defecto              | Llave                                                             | Origen si se agregó después |
| ---------------- | ------------------------ | ----------- | ------------------------------ | ----------------------------------------------------------------- | --------------------------- |
| `accion_id`      | uuid                     | sí          |                                | FK → pm_acciones(id) on delete cascade; única (ver restricciones) |                             |
| `copia`          | text                     | sí          | `''::text`                     |                                                                   |                             |
| `correo`         | text                     | sí          | `''::text`                     |                                                                   |                             |
| `created_at`     | timestamp with time zone | sí          | `now()`                        |                                                                   |                             |
| `dependencia_id` | bigint                   | no          |                                | FK → dependencias(id)                                             |                             |
| `fecha_fin`      | date                     | sí          |                                | única (ver restricciones)                                         |                             |
| `id`             | bigint                   | sí          | `generated always as identity` | PK                                                                |                             |
| `tipo`           | text                     | sí          |                                | única (ver restricciones)                                         |                             |

Restricciones (únicas y `check`):

- `pm_avisos_tipo_check`: `CHECK ((tipo = ANY (ARRAY['previo'::text, 'atraso'::text])))`
- `pm_avisos_unico`: `UNIQUE (accion_id, tipo, fecha_fin)`

Índices: `idx_pm_avisos_dependencia_id`, `idx_pm_avisos_fecha` (`24_avisos_planes.sql`), `pm_avisos_pkey`, `pm_avisos_unico`.

Disparadores: `trg_audit_pm_avisos` (after insert or delete → `audit_trigger`; `24_avisos_planes.sql`).

Políticas RLS: `pm_avisos_leer` (SELECT; `24_avisos_planes.sql`).

### pm_hallazgos

**Para qué sirve.** Hallazgos de cada plan: descripción, connotaciones, cuantía, análisis de causa (método, causa raíz, detalle), estado de la formulación (borrador, enviado, validado, devuelto), carga en el SIA y evaluación de la Contraloría.

**Creada en** `supabase/13_planes_mejoramiento.sql`. RLS activo: sí. `formulacion_enviado_uid` (script 40) sin llave foránea; sirve para que nadie valide lo que él mismo envió.

| Campo                      | Tipo                     | Obligatorio | Valor por defecto   | Llave                                                           | Origen si se agregó después                     |
| -------------------------- | ------------------------ | ----------- | ------------------- | --------------------------------------------------------------- | ----------------------------------------------- |
| `causa`                    | text                     | sí          | `''::text`          |                                                                 |                                                 |
| `causa_detalle`            | jsonb                    | sí          | `'{}'::jsonb`       |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `causa_documento`          | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `causa_metodo`             | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `causa_raiz`               | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `connotaciones`            | text[]                   | sí          | `'{}'::text[]`      |                                                                 |                                                 |
| `created_at`               | timestamp with time zone | sí          | `now()`             |                                                                 |                                                 |
| `cuantia`                  | numeric(18,2)            | no          |                     |                                                                 |                                                 |
| `dependencia_id`           | bigint                   | no          |                     | FK → dependencias(id)                                           | `supabase/18_planes_pdf_y_traslados.sql`     |
| `dependencia_texto`        | text                     | sí          | `''::text`          |                                                                 | `supabase/18_planes_pdf_y_traslados.sql`     |
| `descripcion`              | text                     | sí          |                     |                                                                 |                                                 |
| `efecto`                   | text                     | sí          | `''::text`          |                                                                 |                                                 |
| `eval_cgsc`                | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `eval_cgsc_fecha`          | date                     | no          |                     |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `eval_cgsc_obs`            | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_enviado_at`   | timestamp with time zone | no          |                     |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_enviado_por`  | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_enviado_uid`  | uuid                     | no          |                     |                                                                 | `supabase/40_suscribir_y_autovalidacion.sql` |
| `formulacion_estado`       | text                     | sí          | `'borrador'::text`  |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_obs`          | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_revisado_at`  | timestamp with time zone | no          |                     |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `formulacion_revisado_por` | text                     | sí          | `''::text`          |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `id`                       | uuid                     | sí          | `gen_random_uuid()` | PK                                                              |                                                 |
| `macroproceso`             | text                     | sí          | `''::text`          |                                                                 |                                                 |
| `numero`                   | text                     | sí          |                     | única (ver restricciones)                                       |                                                 |
| `orden`                    | integer                  | sí          | `0`                 |                                                                 |                                                 |
| `plan_id`                  | uuid                     | sí          |                     | FK → pm_planes(id) on delete cascade; única (ver restricciones) |                                                 |
| `sia_cargado_at`           | date                     | no          |                     |                                                                 | `supabase/28_planes_quien_hace_que.sql`      |
| `updated_at`               | timestamp with time zone | sí          | `now()`             |                                                                 |                                                 |

Restricciones (únicas y `check`):

- `pm_hall_causa_detalle_ok`: `CHECK (((jsonb_typeof(causa_detalle) = 'object'::text) AND (pg_column_size(causa_detalle) < 200000)))`
- `pm_hall_causa_metodo_ok`: `CHECK ((causa_metodo = ANY (ARRAY[''::text, 'cinco_porques'::text, 'espina_pescado'::text, 'arbol_problema'::text, 'otro'::text])))`
- `pm_hall_conn_ok`: `CHECK ((connotaciones <@ ARRAY['administrativa'::text, 'disciplinaria'::text, 'fiscal'::text, 'penal'::text, 'sancionatoria'::text, 'otra'::text]))`
- `pm_hall_eval_cgsc_ok`: `CHECK ((eval_cgsc = ANY (ARRAY[''::text, 'efectiva'::text, 'parcialmente_efectiva'::text, 'no_efectiva'::text])))`
- `pm_hall_formulacion_ok`: `CHECK ((formulacion_estado = ANY (ARRAY['borrador'::text, 'enviado'::text, 'validado'::text, 'devuelto'::text])))`
- `pm_hallazgos_cuantia_check`: `CHECK (((cuantia IS NULL) OR (cuantia >= (0)::numeric)))`
- `pm_hallazgos_descripcion_check`: `CHECK ((length(TRIM(BOTH FROM descripcion)) > 3))`
- `pm_hallazgos_numero_check`: `CHECK ((length(TRIM(BOTH FROM numero)) > 0))`
- `pm_hallazgos_numero_unq`: `UNIQUE (plan_id, numero)`

Índices: `idx_pm_hall_plan` (`13_planes_mejoramiento.sql`), `pm_hall_dep_idx`, `pm_hallazgos_numero_unq`, `pm_hallazgos_pkey`.

Disparadores: `trg_audit_pm_hall` (after insert or delete or update → `audit_trigger`; `13_planes_mejoramiento.sql`); `trg_pm_hall_del` (before delete → `pm_borrado_guard()`; `13_planes_mejoramiento.sql`); `trg_pm_hall_touch` (before update → `pm_touch()`; `13_planes_mejoramiento.sql`); `trg_pm_hallazgos_rol_guard` (before insert or update → `pm_hallazgos_rol_guard()`; `28_planes_quien_hace_que.sql`).

Políticas RLS: `pm_hall_del` (DELETE; `28_planes_quien_hace_que.sql`), `pm_hall_ins` (INSERT; `28_planes_quien_hace_que.sql`), `pm_hall_read` (SELECT; `28_planes_quien_hace_que.sql`), `pm_hall_upd` (UPDATE; `28_planes_quien_hace_que.sql`).

### pm_informes_avance

**Para qué sirve.** Informes semestrales de avance de un plan, con corte 30 de junio o 31 de diciembre (`supabase/20_norma_cgsc_y_memoria.sql`).

**Creada en** `supabase/20_norma_cgsc_y_memoria.sql`. RLS activo: sí. `created_by` sin llave foránea (P23).

| Campo            | Tipo                     | Obligatorio | Valor por defecto   | Llave                                                           | Origen si se agregó después |
| ---------------- | ------------------------ | ----------- | ------------------- | --------------------------------------------------------------- | --------------------------- |
| `corte`          | date                     | sí          |                     | única (ver restricciones)                                       |                             |
| `created_at`     | timestamp with time zone | sí          | `now()`             |                                                                 |                             |
| `created_by`     | uuid                     | no          | `auth.uid()`        |                                                                 |                             |
| `documento_id`   | uuid                     | no          |                     | FK → archivo_documentos(id) on delete set null                  |                             |
| `fecha_envio`    | date                     | sí          |                     |                                                                 |                             |
| `id`             | uuid                     | sí          | `gen_random_uuid()` | PK                                                              |                             |
| `observaciones`  | text                     | sí          | `''::text`          |                                                                 |                             |
| `plan_id`        | uuid                     | sí          |                     | FK → pm_planes(id) on delete cascade; única (ver restricciones) |                             |
| `radicado_orfeo` | text                     | sí          | `''::text`          |                                                                 |                             |

Restricciones (únicas y `check`):

- `pm_informes_avance_corte_check`: `CHECK ((to_char((corte)::timestamp with time zone, 'MM-DD'::text) = ANY (ARRAY['06-30'::text, '12-31'::text])))`
- `pm_informes_avance_plan_id_corte_key`: `UNIQUE (plan_id, corte)`

Índices: `idx_pm_informes_avance_documento_id`, `pm_informes_avance_pkey`, `pm_informes_avance_plan_id_corte_key`.

Disparadores: `trg_audit_pm_inf` (after insert or delete or update → `audit_trigger`; `20_norma_cgsc_y_memoria.sql`).

Políticas RLS: `pm_inf_read` (SELECT; `20_norma_cgsc_y_memoria.sql`), `pm_inf_write` (ALL; `20_norma_cgsc_y_memoria.sql`).

### pm_planes

**Para qué sirve.** Planes de mejoramiento (formatos PM_01 de la Contraloría de Cali, F14 de la CGR u otro): datos del informe, fechas, estado (formulación, en ejecución, cerrado), resolución aplicable y puntaje.

**Creada en** `supabase/13_planes_mejoramiento.sql`. RLS activo: sí. `created_by` sin llave foránea (P23). `ente_id` admite nulo (P21, `docs/LEY_1581_README.md`).

| Campo                      | Tipo                     | Obligatorio | Valor por defecto                               | Llave                                      | Origen si se agregó después                   |
| -------------------------- | ------------------------ | ----------- | ----------------------------------------------- | ------------------------------------------ | --------------------------------------------- |
| `contraloria`              | text                     | sí          |                                                 |                                            |                                               |
| `created_at`               | timestamp with time zone | sí          | `now()`                                         |                                            |                                               |
| `created_by`               | uuid                     | no          | `auth.uid()`                                    |                                            |                                               |
| `direccion_tecnica`        | text                     | sí          | `''::text`                                      |                                            | `supabase/19_planes_calificacion_cgsc.sql` |
| `ejercicio`                | text                     | sí          |                                                 |                                            |                                               |
| `ente_id`                  | bigint                   | no          |                                                 | FK → entes(id)                             |                                               |
| `entidad`                  | text                     | sí          | `'Distrito Especial de Santiago de Cali'::text` |                                            |                                               |
| `estado`                   | text                     | sí          | `'en_ejecucion'::text`                          |                                            |                                               |
| `eval_cgsc_fecha`          | date                     | no          |                                                 |                                            | `supabase/28_planes_quien_hace_que.sql`    |
| `fecha_informe`            | date                     | no          |                                                 |                                            |                                               |
| `fecha_radicacion_informe` | date                     | no          |                                                 |                                            | `supabase/20_norma_cgsc_y_memoria.sql`     |
| `fecha_suscripcion`        | date                     | sí          |                                                 |                                            |                                               |
| `formato`                  | text                     | sí          |                                                 |                                            |                                               |
| `id`                       | uuid                     | sí          | `gen_random_uuid()`                             | PK                                         |                                               |
| `modalidad`                | text                     | sí          | `''::text`                                      |                                            |                                               |
| `nit`                      | text                     | sí          | `''::text`                                      |                                            |                                               |
| `numero_informe`           | text                     | sí          | `''::text`                                      |                                            |                                               |
| `observaciones`            | text                     | sí          | `''::text`                                      |                                            |                                               |
| `ordenador_gasto`          | text                     | sí          | `''::text`                                      |                                            |                                               |
| `periodo_auditado`         | text                     | sí          | `''::text`                                      |                                            |                                               |
| `plan_origen_id`           | uuid                     | no          |                                                 | FK → pm_planes(id) on delete set null      | `supabase/20_norma_cgsc_y_memoria.sql`     |
| `puntaje_cgsc`             | numeric(6,2)             | no          |                                                 |                                            | `supabase/28_planes_quien_hace_que.sql`    |
| `radicado_orfeo`           | text                     | sí          | `''::text`                                      |                                            |                                               |
| `representante_legal`      | text                     | sí          | `''::text`                                      |                                            |                                               |
| `requerimiento_id`         | uuid                     | no          |                                                 | FK → requerimientos(id) on delete set null | `supabase/19_planes_calificacion_cgsc.sql` |
| `resolucion`               | text                     | sí          | `''::text`                                      |                                            | `supabase/20_norma_cgsc_y_memoria.sql`     |
| `tipo_ejercicio`           | text                     | sí          | `''::text`                                      |                                            |                                               |
| `updated_at`               | timestamp with time zone | sí          | `now()`                                         |                                            |                                               |
| `vigencia_pvcft`           | text                     | sí          | `''::text`                                      |                                            |                                               |

Restricciones (únicas y `check`):

- `pm_planes_ejercicio_check`: `CHECK ((length(TRIM(BOTH FROM ejercicio)) > 3))`
- `pm_planes_estado_check`: `CHECK ((estado = ANY (ARRAY['formulacion'::text, 'en_ejecucion'::text, 'cerrado'::text])))`
- `pm_planes_formato_check`: `CHECK ((formato = ANY (ARRAY['PM_01_CGSC'::text, 'F14_CGR'::text, 'OTRO'::text])))`
- `pm_planes_puntaje_ok`: `CHECK (((puntaje_cgsc IS NULL) OR ((puntaje_cgsc >= (0)::numeric) AND (puntaje_cgsc <= (100)::numeric))))`
- `pm_planes_resolucion_ok`: `CHECK ((resolucion = ANY (ARRAY[''::text, '24.043'::text, '24.003'::text, 'anterior'::text])))`

Índices: `idx_pm_planes_ente_id`, `idx_pm_planes_plan_origen_id`, `pm_planes_pkey`, `pm_planes_req` (`19_planes_calificacion_cgsc.sql`).

Disparadores: `trg_audit_pm_planes` (after insert or delete or update → `audit_trigger`; `13_planes_mejoramiento.sql`); `trg_pm_plan_del` (before delete → `pm_borrado_guard()`; `13_planes_mejoramiento.sql`); `trg_pm_planes_rol_guard` (before insert or update → `pm_planes_rol_guard()`; `28_planes_quien_hace_que.sql`); `trg_pm_planes_suscribir_guard` (before insert or update of estado → `pm_planes_suscribir_guard()`; `40_suscribir_y_autovalidacion.sql`); `trg_pm_planes_touch` (before update → `pm_touch()`; `13_planes_mejoramiento.sql`).

Políticas RLS: `pm_planes_del` (DELETE; `28_planes_quien_hace_que.sql`), `pm_planes_ins` (INSERT; `28_planes_quien_hace_que.sql`), `pm_planes_read` (SELECT; `28_planes_quien_hace_que.sql`), `pm_planes_upd` (UPDATE; `28_planes_quien_hace_que.sql`).

### pm_prorrogas

**Para qué sirve.** Prórrogas de presentación del plan, de un informe semestral o del plazo de una acción, una sola vez cada una (`supabase/20_norma_cgsc_y_memoria.sql`). Desde el script 44 el estado y la respuesta solo los registra `pm_resolver_prorroga`.

**Creada en** `supabase/20_norma_cgsc_y_memoria.sql`. RLS activo: sí. `created_by` sin llave foránea (P23).

| Campo                        | Tipo                     | Obligatorio | Valor por defecto    | Llave                                  | Origen si se agregó después |
| ---------------------------- | ------------------------ | ----------- | -------------------- | -------------------------------------- | --------------------------- |
| `accion_id`                  | uuid                     | no          |                      | FK → pm_acciones(id) on delete cascade |                             |
| `corte`                      | date                     | no          |                      |                                        |                             |
| `created_at`                 | timestamp with time zone | sí          | `now()`              |                                        |                             |
| `created_by`                 | uuid                     | no          | `auth.uid()`         |                                        |                             |
| `estado`                     | text                     | sí          | `'solicitada'::text` |                                        |                             |
| `fecha_nueva`                | date                     | sí          |                      |                                        |                             |
| `fecha_respuesta`            | date                     | no          |                      |                                        |                             |
| `fecha_solicitud`            | date                     | sí          |                      |                                        |                             |
| `fecha_vencimiento_anterior` | date                     | sí          |                      |                                        |                             |
| `id`                         | uuid                     | sí          | `gen_random_uuid()`  | PK                                     |                             |
| `observaciones`              | text                     | sí          | `''::text`           |                                        |                             |
| `plan_id`                    | uuid                     | sí          |                      | FK → pm_planes(id) on delete cascade   |                             |
| `radicado_respuesta`         | text                     | sí          | `''::text`           |                                        |                             |
| `radicado_solicitud`         | text                     | sí          | `''::text`           |                                        |                             |
| `tipo`                       | text                     | sí          |                      |                                        |                             |
| `updated_at`                 | timestamp with time zone | sí          | `now()`              |                                        |                             |

Restricciones (únicas y `check`):

- `pm_prorrogas_check`: `CHECK (((tipo = 'accion'::text) = (accion_id IS NOT NULL)))`
- `pm_prorrogas_check1`: `CHECK (((tipo = 'informe'::text) = (corte IS NOT NULL)))`
- `pm_prorrogas_check2`: `CHECK ((fecha_nueva > fecha_vencimiento_anterior))`
- `pm_prorrogas_estado_check`: `CHECK ((estado = ANY (ARRAY['solicitada'::text, 'concedida'::text, 'negada'::text])))`
- `pm_prorrogas_tipo_check`: `CHECK ((tipo = ANY (ARRAY['presentacion'::text, 'informe'::text, 'accion'::text])))`

Índices: `idx_pm_prorrogas_accion_id`, `idx_pm_prorrogas_plan_id`, `pm_prorrogas_pkey`, `pm_prorrogas_una_accion` (`20_norma_cgsc_y_memoria.sql`), `pm_prorrogas_una_informe`, `pm_prorrogas_una_present`.

Disparadores: `trg_audit_pm_pror` (after insert or delete or update → `audit_trigger`; `20_norma_cgsc_y_memoria.sql`); `trg_pm_prorrogas_guard` (before insert or delete or update → `pm_prorrogas_guard()`; `44_prorrogas_y_escalar.sql`).

Políticas RLS: `pm_pror_read` (SELECT; `20_norma_cgsc_y_memoria.sql`), `pm_pror_write` (ALL; `20_norma_cgsc_y_memoria.sql`).

### pm_restauraciones

**Para qué sirve.** Marca qué registro de la auditoría ya se restauró desde la papelera de planes, para no restaurarlo dos veces (`supabase/20_norma_cgsc_y_memoria.sql`).

**Creada en** `supabase/20_norma_cgsc_y_memoria.sql`. RLS activo: sí. Llave primaria = llave foránea a `audit_log(id)` (relación uno a uno).

| Campo            | Tipo                     | Obligatorio | Valor por defecto | Llave                  | Origen si se agregó después |
| ---------------- | ------------------------ | ----------- | ----------------- | ---------------------- | --------------------------- |
| `audit_id`       | bigint                   | sí          |                   | PK; FK → audit_log(id) |                             |
| `restaurado_at`  | timestamp with time zone | sí          | `now()`           |                        |                             |
| `restaurado_por` | uuid                     | no          | `auth.uid()`      |                        |                             |

Índices: `pm_restauraciones_pkey`.

Disparadores: ninguno.

Políticas RLS: `pm_rest_read` (SELECT; `20_norma_cgsc_y_memoria.sql`).

### pm_traslados

**Para qué sirve.** Traslados de hallazgos con incidencia disciplinaria, fiscal, penal, sancionatoria u otra: a quién, radicado, fecha y estado (`supabase/18_planes_pdf_y_traslados.sql`).

**Creada en** `supabase/18_planes_pdf_y_traslados.sql`. RLS activo: sí. `created_by` sin llave foránea (P23).

| Campo           | Tipo                     | Obligatorio | Valor por defecto    | Llave                                   | Origen si se agregó después |
| --------------- | ------------------------ | ----------- | -------------------- | --------------------------------------- | --------------------------- |
| `created_at`    | timestamp with time zone | sí          | `now()`              |                                         |                             |
| `created_by`    | uuid                     | no          | `auth.uid()`         |                                         |                             |
| `destino`       | text                     | sí          |                      |                                         |                             |
| `estado`        | text                     | sí          | `'trasladado'::text` |                                         |                             |
| `fecha`         | date                     | no          |                      |                                         |                             |
| `hallazgo_id`   | uuid                     | sí          |                      | FK → pm_hallazgos(id) on delete cascade |                             |
| `id`            | uuid                     | sí          | `gen_random_uuid()`  | PK                                      |                             |
| `observaciones` | text                     | sí          | `''::text`           |                                         |                             |
| `plan_id`       | uuid                     | sí          |                      | FK → pm_planes(id) on delete cascade    |                             |
| `radicado`      | text                     | sí          | `''::text`           |                                         |                             |
| `tipo`          | text                     | sí          |                      |                                         |                             |
| `updated_at`    | timestamp with time zone | sí          | `now()`              |                                         |                             |

Restricciones (únicas y `check`):

- `pm_tras_tipo_ok`: `CHECK ((tipo = ANY (ARRAY['disciplinaria'::text, 'fiscal'::text, 'penal'::text, 'sancionatoria'::text, 'otra'::text])))`
- `pm_traslados_destino_check`: `CHECK ((length(TRIM(BOTH FROM destino)) > 2))`
- `pm_traslados_estado_check`: `CHECK ((estado = ANY (ARRAY['trasladado'::text, 'en_indagacion'::text, 'en_investigacion'::text, 'archivado'::text, 'con_decision'::text])))`

Índices: `idx_pm_traslados_plan_id`, `pm_traslados_hallazgo` (`18_planes_pdf_y_traslados.sql`), `pm_traslados_pkey`.

Disparadores: `trg_audit_pm_tras` (after insert or delete or update → `audit_trigger`; `18_planes_pdf_y_traslados.sql`).

Políticas RLS: `pm_tras_read` (SELECT; `18_planes_pdf_y_traslados.sql`), `pm_tras_write` (ALL; `18_planes_pdf_y_traslados.sql`).

### profiles

**Para qué sirve.** Cuenta de cada usuario: rol (admin, alcalde, secretario, enlace, control_interno), dependencia y si está activa. La crea el disparador `on_auth_user_created` sobre `auth.users`: toda cuenta nueva nace como «enlace» y solo queda activa si el correo es `@cali.gov.co` (`supabase/01_schema.sql`).

**Creada en** `supabase/01_schema.sql`. RLS activo: sí. Guarda **datos personales** (nombre y correo). `id` es a la vez llave primaria y llave foránea a `auth.users(id)` con borrado en cascada.

| Campo            | Tipo                     | Obligatorio | Valor por defecto | Llave                                     | Origen si se agregó después |
| ---------------- | ------------------------ | ----------- | ----------------- | ----------------------------------------- | --------------------------- |
| `activo`         | boolean                  | sí          | `false`           |                                           |                             |
| `created_at`     | timestamp with time zone | sí          | `now()`           |                                           |                             |
| `dependencia_id` | bigint                   | no          |                   | FK → dependencias(id)                     |                             |
| `email`          | text                     | no          |                   |                                           |                             |
| `id`             | uuid                     | sí          |                   | PK; FK → auth.users(id) on delete cascade |                             |
| `nombre`         | text                     | no          |                   |                                           |                             |
| `rol`            | text                     | sí          | `'enlace'::text`  |                                           |                             |

Restricciones (únicas y `check`):

- `profiles_rol_check`: `CHECK ((rol = ANY (ARRAY['admin'::text, 'alcalde'::text, 'secretario'::text, 'enlace'::text, 'control_interno'::text])))`

Índices: `idx_profiles_dependencia_id`, `profiles_pkey`.

Disparadores: `trg_audit_profiles` (after delete or update → `audit_trigger`; `01_schema.sql`).

Políticas RLS: `profiles_read` (SELECT; `05_actividad_informes.sql`), `profiles_upd` (UPDATE; `01_schema.sql`).

### requerimientos

**Para qué sirve.** Módulo operativo: requerimientos vivos de los entes de control (radicado de entrada, ente, dependencia, asunto, fecha límite) y su cierre con radicado ORFEO de salida y soporte PDF. El cierre solo se hace con `cerrar_requerimiento` (guarda `req_cierre_guard`, `supabase/39_alinear_permisos_planes.sql`). No hay política de borrado: nadie borra un requerimiento por la API.

**Creada en** `supabase/01_schema.sql`. RLS activo: sí. `created_by` sin llave foránea (P23). `hist_key` (script 12) enlaza los casos sembrados desde el histórico.

| Campo              | Tipo                     | Obligatorio | Valor por defecto   | Llave                     | Origen si se agregó después                    |
| ------------------ | ------------------------ | ----------- | ------------------- | ------------------------- | ---------------------------------------------- |
| `asunto`           | text                     | sí          |                     |                           |                                                |
| `created_at`       | timestamp with time zone | sí          | `now()`             |                           |                                                |
| `created_by`       | uuid                     | no          | `auth.uid()`        |                           |                                                |
| `dependencia_id`   | bigint                   | sí          |                     | FK → dependencias(id)     |                                                |
| `ente_id`          | bigint                   | sí          |                     | FK → entes(id)            |                                                |
| `escalado_at`      | timestamp with time zone | no          |                     |                           |                                                |
| `estado`           | text                     | sí          | `'abierto'::text`   |                           |                                                |
| `fecha_cierre`     | date                     | no          |                     |                           |                                                |
| `fecha_limite`     | date                     | sí          |                     |                           |                                                |
| `fecha_radicacion` | date                     | sí          | `hoy_colombia()`    |                           |                                                |
| `hist_key`         | text                     | no          |                     |                           | `supabase/12_operativo_desde_historico.sql` |
| `id`               | uuid                     | sí          | `gen_random_uuid()` | PK                        |                                                |
| `orfeo_salida`     | text                     | no          |                     | única (ver restricciones) |                                                |
| `radicado`         | text                     | sí          |                     |                           |                                                |
| `soporte_hash`     | text                     | no          |                     |                           |                                                |
| `soporte_path`     | text                     | no          |                     |                           |                                                |
| `vigencia`         | integer                  | sí          |                     |                           |                                                |

Restricciones (únicas y `check`):

- `requerimientos_asunto_check`: `CHECK ((length(TRIM(BOTH FROM asunto)) > 3))`
- `requerimientos_cierre_ok`: `CHECK ((((estado = 'abierto'::text) AND (orfeo_salida IS NULL) AND (fecha_cierre IS NULL)) OR ((estado = 'cerrado'::text) AND (orfeo_salida ~ '^[0-9]{10,20}$'::text) AND (fecha_cierre IS NOT NULL))))`
- `requerimientos_estado_check`: `CHECK ((estado = ANY (ARRAY['abierto'::text, 'cerrado'::text])))`
- `requerimientos_limite_ok`: `CHECK ((fecha_limite >= fecha_radicacion))`
- `requerimientos_orfeo_unq`: `UNIQUE (orfeo_salida)`
- `requerimientos_radicado_fmt`: `CHECK (((hist_key IS NOT NULL) OR (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$'::text)))`

Índices: `idx_req_dep` (`01_schema.sql`), `idx_req_vigencia`, `idx_requerimientos_ente_id`, `requerimientos_hist_key_unq`, `requerimientos_orfeo_unq`, `requerimientos_pkey`, `requerimientos_radicado_app_unq`.

Disparadores: `trg_audit_req` (after insert or delete or update → `audit_trigger`; `01_schema.sql`); `trg_req_cierre_guard` (before insert or update → `req_cierre_guard`; `39_alinear_permisos_planes.sql`).

Políticas RLS: `req_ins` (INSERT; `01_schema.sql`), `req_read` (SELECT; `01_schema.sql`), `req_upd` (UPDATE; `01_schema.sql`).

### tema_manual

**Para qué sirve.** Corrección manual del tema de un requerimiento del histórico (contractual, fiscal, disciplinario, etc.). Escriben Super administrador, Alcalde y Control Interno (`supabase/08_cruces_temas.sql`). `usuario` y `updated_at` los pone el servidor.

**Creada en** `supabase/08_cruces_temas.sql`. RLS activo: sí. La llave primaria es `row_key` (texto que identifica la fila del histórico); no hay llave foránea porque el histórico cambia de `id` en cada carga (P24).

| Campo        | Tipo                     | Obligatorio | Valor por defecto              | Llave | Origen si se agregó después       |
| ------------ | ------------------------ | ----------- | ------------------------------ | ----- | --------------------------------- |
| `id`         | bigint                   | sí          | `generated always as identity` |       | `supabase/08_cruces_temas.sql` |
| `row_key`    | text                     | sí          |                                | PK    |                                   |
| `tema`       | text                     | sí          |                                |       |                                   |
| `updated_at` | timestamp with time zone | sí          | `now()`                        |       |                                   |
| `usuario`    | text                     | no          |                                |       |                                   |

Restricciones (únicas y `check`):

- `tema_manual_tema_check`: `CHECK ((tema = ANY (ARRAY['contractual'::text, 'fiscal'::text, 'disciplinario'::text, 'peticion'::text, 'ddhh'::text, 'obras'::text, 'administrativo'::text, 'servicios'::text, 'sin'::text])))`

Índices: `tema_manual_pkey`.

Disparadores: `trg_audit_tema` (after insert or delete or update → `audit_trigger`; `08_cruces_temas.sql`); `trg_firma_tema` (before insert or update → `firmar_decision`; `08_cruces_temas.sql`).

Políticas RLS: `tema_read` (SELECT; `08_cruces_temas.sql`), `tema_write` (ALL; `08_cruces_temas.sql`).

## 6. Disparadores (triggers), por tipo

Los 54 disparadores del esquema `public` (los 44 anteriores al script 43 con su script en cada tabla de §5; los 10 nuevos, en §2.1):

| Tipo                          | Cantidad | Qué hacen                                                                                                                                | Funciones                                                                                                                                                   |
| ----------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auditoría                     | 24       | Después de insertar, cambiar o borrar, agregan un eslabón a `audit_log`.                                                                 | `audit_trigger`                                                                                                                                           |
| Inmutabilidad de la auditoría | 2        | Antes de UPDATE, DELETE (por fila) y TRUNCATE (por sentencia) sobre `audit_log`, lanzan error.                                           | `audit_block_changes()`                                                                                                                                     |
| Guardas de reglas por rol     | 15       | Antes de escribir, rechazan lo que el rol no puede hacer (planes, hallazgos, acciones, prórrogas, cierre de requerimientos, documentos). | `pm_*_guard()`, `req_cierre_guard`, `archivo_doc_guard()`, `archivo_doc_integridad_guard()`, `profiles_activar_guard()`                                                                                                 |
| Borrado protegido             | 3        | No se borra un plan, hallazgo o acción con avances reportados.                                                                           | `pm_borrado_guard()`                                                                                                                                        |
| Llenado automático            | 10       | Ponen ids desde textos (`dependencia_id`, `ente_id`), firman decisiones o actualizan `updated_at`; validan el directorio.                | `hist_ids_desde_texto()`, `dependencia_desde_organismo()`, `informe_dependencia_desde_alcance()`, `firmar_decision`, `pm_touch()`, `directorio_validar`, `descargas_sellar()` |

Comando del conteo por función:
`node -e "const h=require('./supabase/huella_esquema.json');const c={};for(const d of h.disparadores){const f=d.definicion.match(/FUNCTION ([a-z_]+)/)[1];c[f]=(c[f]||0)+1}console.log(c)"`.

Fuera de `public`: `on_auth_user_created` sobre `auth.users` llama a `handle_new_user()` y crea el perfil
(`supabase/01_schema.sql`).

## 7. Vistas

| Vista                       | Definición vigente                        | Seguridad                 | Qué entrega                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | ----------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `v_requerimientos`          | `supabase/22_fecha_colombia.sql`    | `security_invoker = true` | Requerimientos con nombre y sigla del ente, nombre de la dependencia, `dias_restantes` (fecha límite menos `hoy_colombia()`) y `semaforo`: verde si está cerrado, rojo si faltan `config.dias_rojo` días o menos, amarillo en otro caso. La 3.0 la lee por páginas de 1000 (`frontend/src/datos/supabase/index.ts`). |
| `v_cumplimiento_organismo`  | `supabase/03_historico.sql`         | `security_invoker = true` | Por organismo y vigencia del histórico: a tiempo, tardías, sin respuesta, porcentaje de incumplimiento y semáforo (menos de 10 evaluables = «MUESTRA INSUFICIENTE»; ≥ 40 % ROJO; < 20 % VERDE; si no, AMARILLO). Excluye `tipo_organismo = 'Otro'`.                                                                            |
| `v_directorio_verificacion` | `supabase/07_correo_institucional.sql` | `security_invoker = true` | Lista de inconsistencias (`problema`, `dependencia`, `detalle`) entre dependencias, histórico, directorio y cuentas.                                                                                                                                                                                                           |

`security_invoker = true` significa que la vista se consulta con los permisos y el RLS de quien la llama, no del dueño.
Permisos de la vista de requerimientos: solo `SELECT` para `authenticated` en el repositorio (`supabase/01_schema.sql`);
en producción se retiraron los permisos sobrantes con el script 26.

## 8. Funciones

La tabla detalla las 53 funciones del estado del script 44; las 9 que agregan los scripts 43, 48, 50, 51 y 53 están en §2.1
(62 en total, 36 con `security definer`). «Definición vigente» es la última línea `create or replace function` en los scripts
(las anteriores quedaron reemplazadas). Una función `security definer` se ejecuta con los permisos de su dueño; por eso
las 33 fijan `search_path` (columna 4; verificado: 0 sin él) y las RPC revisadas (`cerrar_requerimiento`, `escalar_requerimiento`) revisan el rol con `current_rol()` antes de actuar (qué rol puede ejecutar cada una: `docs/datic/MATRIZ_PERMISOS_ROLES.md`). Las marcadas «RPC» son
las que la app llama directamente (`sb.rpc(...)`); los permisos de ejecución por rol están en la huella
(`permisos_funciones`, 74 filas).

| Función                                                                                                                                                  | Devuelve                                                                                                                                                              | `security definer` | `search_path` fijo             | Definición vigente (último script)               | Qué hace                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `archivo_doc_guard()`                                                                                                                                    | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/20_norma_cgsc_y_memoria.sql`       | Disparador: el contenido de un documento no cambia; solo se envía a la papelera o se restaura (`supabase/20_*.sql`).                                                                                       |
| `audit_block_changes()`                                                                                                                                  | trigger                                                                                                                                                               | no                 | no                             | `supabase/01_schema.sql`                     | Disparador: impide UPDATE, DELETE y TRUNCATE sobre `audit_log`.                                                                                                                                 |
| `audit_hash(p_prev text, p_tabla text, p_accion text, p_registro text, p_usuario text, p_ts timestamp with time zone, p_payload jsonb, p_cambios jsonb)` | text                                                                                                                                                                  | no                 | search_path=public, extensions | `supabase/01_schema.sql`                     | Calcula el SHA-256 de un eslabón de la cadena de auditoría.                                                                                                                                     |
| `audit_ocultar_celular(p jsonb)`                                                                                                                         | jsonb                                                                                                                                                                 | no                 | search_path=public             | `supabase/41_auditoria_oculta_celular.sql`    | Oculta la clave «telefono» de un payload o de un cambio antes de guardarlo en la auditoría (script 41).                                                                                         |
| `audit_trigger`                                                                                                                                        | trigger                                                                                                                                                               | sí                 | search_path=public, extensions | `supabase/41_auditoria_oculta_celular.sql`   | Disparador de auditoría: agrega a `audit_log` la fila, el usuario, la hora y los cambios «de → a», encadenados con SHA-256 y serializados con un candado (`supabase/41_*.sql`).                            |
| `cargar_historico(p jsonb)`                                                                                                                              | jsonb                                                                                                                                                                 | sí                 | search_path=public             | `supabase/16_carga_excel.sql`                 | RPC: carga el Excel de control al histórico (desde Configuración) y deja registro en `historico_cargas`.                                                                                        |
| `cerrar_requerimiento(p_id uuid, p_orfeo text, p_fecha date, p_path text, p_hash text)`                                                                  | requerimientos                                                                                                                                                        | sí                 | search_path=public             | `supabase/39_alinear_permisos_planes.sql`    | RPC: cierra un requerimiento: valida rol, dependencia, formato ORFEO (10-20 dígitos), fechas y soporte PDF (ruta y huella) (`supabase/39_*.sql`).                                                      |
| `current_dep()`                                                                                                                                          | bigint                                                                                                                                                                | sí                 | search_path=public             | `supabase/01_schema.sql`                      | Dependencia de la cuenta actual (usada por las políticas RLS).                                                                                                                                  |
| `current_dep_name()`                                                                                                                                     | text                                                                                                                                                                  | sí                 | search_path=public             | `supabase/03_historico.sql`                   | Nombre de la dependencia de la cuenta actual (usada por las políticas del histórico).                                                                                                           |
| `current_rol()`                                                                                                                                          | text                                                                                                                                                                  | sí                 | search_path=public             | `supabase/27_admin_exige_codigo.sql`          | Rol de la cuenta actual; devuelve nulo si la cuenta está inactiva o si un admin (o alcalde/control interno con 2FA) no trae el segundo factor `aal2` (`supabase/27_*.sql`). Base de todas las políticas. |
| `dependencia_desde_organismo()`                                                                                                                          | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/32_ids_dependencia_ente.sql`       | Disparador: llena `dependencia_id` desde el texto `organismo` (directorio y notificaciones).                                                                                                    |
| `dependencia_id_de(t text)`                                                                                                                              | bigint                                                                                                                                                                | sí                 | search_path=public             | `supabase/32_ids_dependencia_ente.sql`        | Empareja un texto con el id del catálogo de dependencias (nulo si no hay pareja única).                                                                                                         |
| `directorio_validar`                                                                                                                                   | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/07_correo_institucional.sql`        | Disparador: valida y normaliza el directorio (dependencia oficial, celular, correo institucional).                                                                                              |
| `ente_id_de(t text)`                                                                                                                                     | bigint                                                                                                                                                                | sí                 | search_path=public             | `supabase/32_ids_dependencia_ente.sql`        | Empareja un texto con el id del catálogo de entes.                                                                                                                                              |
| `escalar_requerimiento(p_id uuid, p_canal text)`                                                                                                         | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/44_prorrogas_y_escalar.sql`        | RPC: registra un escalamiento en `alertas_log` y marca `escalado_at`; desde el 44 el enlace solo escala los de su dependencia (`supabase/44_*.sql`).                                                   |
| `fecha_colombia(p_ts timestamp with time zone)`                                                                                                          | date                                                                                                                                                                  | no                 | search_path=""                 | `supabase/22_fecha_colombia.sql`              | Convierte una fecha y hora a la fecha de Colombia (script 22).                                                                                                                                  |
| `firmar_decision`                                                                                                                                      | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/08_cruces_temas.sql`                | Disparador: pone usuario y hora del servidor en `tema_manual` y `cruce_revision`.                                                                                                               |
| `handle_new_user()`                                                                                                                                      | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/01_schema.sql`                      | Disparador sobre `auth.users`: crea el perfil de cada cuenta nueva (rol enlace; activa solo con correo @cali.gov.co).                                                                           |
| `hist_ids_desde_texto()`                                                                                                                                 | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/32_ids_dependencia_ente.sql`        | Disparador: llena `dependencia_id` y `ente_id` del histórico desde sus textos.                                                                                                                  |
| `hoy_colombia()`                                                                                                                                         | date                                                                                                                                                                  | no                 | search_path=""                 | `supabase/22_fecha_colombia.sql`              | Fecha de hoy en Colombia (reemplaza `current_date`, que usaba la zona del servidor) (`supabase/22_*.sql`).                                                                                                  |
| `informe_dependencia_desde_alcance()`                                                                                                                    | trigger                                                                                                                                                               | sí                 | search_path=public             | `supabase/32_ids_dependencia_ente.sql`       | Disparador: llena `dependencia_id` del informe desde su alcance.                                                                                                                                |
| `ocultar_celular(p text)`                                                                                                                                | text                                                                                                                                                                  | no                 | search_path=public             | `supabase/41_auditoria_oculta_celular.sql`    | Deja visibles solo los últimos 4 caracteres de un celular (script 41).                                                                                                                          |
| `org_key(t text)`                                                                                                                                        | text                                                                                                                                                                  | no                 | no                             | `supabase/06_directorio_validaciones.sql`     | Llave normalizada de un nombre (sin tildes ni signos, minúsculas).                                                                                                                              |
| `org_oficial(t text)`                                                                                                                                    | text                                                                                                                                                                  | sí                 | search_path=public             | `supabase/06_directorio_validaciones.sql`     | Nombre oficial de una dependencia a partir de cualquier variante escrita.                                                                                                                       |
| `pm_acciones_guard()`                                                                                                                                    | trigger                                                                                                                                                               | no                 | no                             | `supabase/13_planes_mejoramiento.sql`        | Disparador: la acción pertenece al plan de su hallazgo; el avance solo lo cambian las funciones del módulo.                                                                                     |
| `pm_acciones_rol_guard()`                                                                                                                                | trigger                                                                                                                                                               | no                 | no                             | `supabase/40_suscribir_y_autovalidacion.sql` | Disparador: qué columnas de una acción puede cambiar cada rol (scripts 28, 31 y 40).                                                                                                            |
| `pm_borrado_guard()`                                                                                                                                     | trigger                                                                                                                                                               | no                 | no                             | `supabase/13_planes_mejoramiento.sql`        | Disparador: no se borra un plan, hallazgo o acción que ya tiene avances reportados.                                                                                                             |
| `pm_buscar_informe(p_contraloria text, p_numero text)`                                                                                                   | TABLE(plan_id uuid, ejercicio text, creado_por text, fecha_suscripcion date)                                                                                          | sí                 | search_path=public             | `supabase/39_alinear_permisos_planes.sql`    | RPC: busca si ya existe un plan para el mismo informe y Contraloría (evita duplicados).                                                                                                         |
| `pm_calificacion_guard()`                                                                                                                                | trigger                                                                                                                                                               | no                 | no                             | `supabase/20_norma_cgsc_y_memoria.sql`        | Disparador: valida la calificación por acción según la resolución aplicable (0 o 2 en la Res. 24.043).                                                                                          |
| `pm_eliminar_plan(p_id uuid)`                                                                                                                            | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/19_planes_calificacion_cgsc.sql`   | RPC: elimina un plan con sus hallazgos y acciones (queda en la papelera de la auditoría).                                                                                                       |
| `pm_enviar_formulacion(p_hallazgo uuid)`                                                                                                                 | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/36_rol_nulo_niega.sql`             | RPC: la dependencia envía la formulación (causa y acciones) de un hallazgo a Control Interno.                                                                                                   |
| `pm_hallazgos_rol_guard()`                                                                                                                               | trigger                                                                                                                                                               | no                 | no                             | `supabase/40_suscribir_y_autovalidacion.sql` | Disparador: qué puede cambiar cada rol en un hallazgo; el Super administrador no cambia causa ni acciones (scripts 28, 39 y 40).                                                                |
| `pm_importar(p jsonb)`                                                                                                                                   | uuid                                                                                                                                                                  | sí                 | search_path=public             | `supabase/39_alinear_permisos_planes.sql`    | RPC: importa un plan completo desde Excel o PDF (plan, hallazgos y acciones) (`supabase/39_*.sql`).                                                                                                        |
| `pm_interno()`                                                                                                                                           | boolean                                                                                                                                                               | no                 | no                             | `supabase/28_planes_quien_hace_que.sql`       | Indica si la operación viene de una función del módulo (marca `pm.interno`), para que las guardas la dejen pasar.                                                                               |
| `pm_marcar_sia(p_plan uuid, p_fecha date)`                                                                                                               | integer                                                                                                                                                               | sí                 | search_path=public             | `supabase/28_planes_quien_hace_que.sql`      | RPC: registra la fecha en que se cargaron en el SIA los hallazgos validados.                                                                                                                    |
| `pm_misma_operacion(a audit_log, b audit_log)`                                                                                                           | boolean                                                                                                                                                               | no                 | no                             | `supabase/20_norma_cgsc_y_memoria.sql`       | Decide si dos eliminaciones de la auditoría son de la misma operación (mismo `txid`).                                                                                                           |
| `pm_papelera`                                                                                                                                          | TABLE(audit_id bigint, tabla text, registro_id text, plan_id text, descripcion text, eliminado_por text, eliminado_at timestamp with time zone, dependientes integer) | sí                 | search_path=public             | `supabase/20_norma_cgsc_y_memoria.sql`       | RPC: lista lo eliminado del módulo de planes que se puede restaurar.                                                                                                                            |
| `pm_planes_rol_guard()`                                                                                                                                  | trigger                                                                                                                                                               | no                 | no                             | `supabase/28_planes_quien_hace_que.sql`       | Disparador: la dependencia que crea un plan lo deja en formulación y no cambia su estado.                                                                                                       |
| `pm_planes_suscribir_guard()`                                                                                                                            | trigger                                                                                                                                                               | no                 | no                             | `supabase/40_suscribir_y_autovalidacion.sql` | Disparador: un plan solo se suscribe cuando Control Interno validó la formulación de todos sus hallazgos (script 40).                                                                           |
| `pm_prorrogas_guard()`                                                                                                                                   | trigger                                                                                                                                                               | no                 | no                             | `supabase/44_prorrogas_y_escalar.sql`        | Disparador: las prórrogas nacen «solicitadas»; estado y respuesta solo por `pm_resolver_prorroga`; una resuelta no se modifica ni se borra (script 44).                                         |
| `pm_reinsertar(p_tabla text, p_payload jsonb)`                                                                                                           | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/20_norma_cgsc_y_memoria.sql`       | Vuelve a insertar una fila eliminada tal como estaba (para restaurar).                                                                                                                          |
| `pm_reportar_avance(p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text, p_orfeo text, p_path text, p_hash text, p_validar boolean)`     | uuid                                                                                                                                                                  | sí                 | search_path=public             | `supabase/40_suscribir_y_autovalidacion.sql` | RPC: la dependencia reporta el avance de una acción con su soporte (`supabase/40_*.sql`).                                                                                                                  |
| `pm_resolucion_de(p_formato text, p_resolucion text, p_fecha date)`                                                                                      | text                                                                                                                                                                  | no                 | no                             | `supabase/20_norma_cgsc_y_memoria.sql`        | Deduce la resolución aplicable (24.043, 24.003 o anterior) según formato y fecha.                                                                                                               |
| `pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text, p_fecha date)`                                                                          | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/44_prorrogas_y_escalar.sql`         | RPC: registra la respuesta de la Contraloría a una prórroga (concedida o negada) y, si se concede, el nuevo plazo (`supabase/44_*.sql`).                                                                    |
| `pm_restaurar(p_audit_id bigint)`                                                                                                                        | text                                                                                                                                                                  | sí                 | search_path=public             | `supabase/20_norma_cgsc_y_memoria.sql`       | RPC: restaura desde la papelera un registro eliminado del módulo de planes.                                                                                                                     |
| `pm_revisar_avance(p_id uuid, p_estado text, p_observacion text)`                                                                                        | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/40_suscribir_y_autovalidacion.sql` | RPC: Control Interno valida o devuelve un avance; nadie valida lo que él mismo reportó (`supabase/40_*.sql`).                                                                                              |
| `pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text)`                                                                             | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/40_suscribir_y_autovalidacion.sql` | RPC: Control Interno valida o devuelve la formulación de un hallazgo; nadie valida lo que él mismo envió (`supabase/40_*.sql`).                                                                            |
| `pm_touch()`                                                                                                                                             | trigger                                                                                                                                                               | no                 | no                             | `supabase/13_planes_mejoramiento.sql`        | Disparador: actualiza `updated_at`.                                                                                                                                                             |
| `registrar_error_app(p_mensaje text, p_detalle jsonb)`                                                                                                   | void                                                                                                                                                                  | sí                 | search_path=public             | `supabase/17_respaldos_y_monitoreo.sql`       | RPC: registra en `eventos_sistema` un error del navegador (límite de 20 por usuario por hora) (`supabase/17_*.sql`).                                                                                     |
| `req_cierre_guard`                                                                                                                                     | trigger                                                                                                                                                               | no                 | no                             | `supabase/39_alinear_permisos_planes.sql`    | Disparador: un requerimiento nace abierto y solo se cierra con `cerrar_requerimiento` (`supabase/39_*.sql`).                                                                                           |
| `respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)`                                                                         | text                                                                                                                                                                  | sí                 | search_path=""                 | `supabase/23_respaldo_texto.sql`              | Lee un lote de una tabla como texto para la copia de seguridad (formato 3); solo la ejecuta `service_role` (`supabase/23_*.sql`).                                                                        |
| `sembrar_desde_historico()`                                                                                                                              | integer                                                                                                                                                               | sí                 | search_path=public             | `supabase/22_fecha_colombia.sql`             | Crea en el módulo operativo los casos abiertos tomados del histórico (solo Super administrador o SQL Editor).                                                                                   |
| `verificar_cadena_auditoria()`                                                                                                                           | TABLE(ok boolean, total bigint, primer_id_roto bigint)                                                                                                                | sí                 | search_path=public, extensions | `supabase/01_schema.sql`                     | RPC: recalcula la cadena SHA-256 de la auditoría y devuelve si está íntegra, el total y el primer eslabón roto.                                                                                 |

Las 16 marcadas «RPC» son las que llaman las apps: `grep -oh "rpc('[a-z_]*'" frontend/src/datos/supabase/index.ts src/js/*.js | sort -u`
devuelve exactamente esas 16.

## 9. Archivos (Supabase Storage)

Los archivos no están en tablas: están en depósitos privados de Supabase Storage y la base guarda su ruta y su huella
SHA-256 (`requerimientos.soporte_path`/`soporte_hash`, `pm_avances.soporte_*`, `archivo_documentos.path`/`sha256`).

| Depósito     | Creado en                                      | Público | Tamaño máximo    | Tipos permitidos   |
| ------------ | ---------------------------------------------- | ------- | ---------------- | ------------------ |
| `soportes`   | `supabase/01_schema.sql`               | no      | 10 MB (10485760) | PDF                |
| `respaldos`  | `supabase/17_respaldos_y_monitoreo.sql`  | no      | 50 MB (52428800) | gzip y JSON        |
| `archivo`    | `supabase/20_norma_cgsc_y_memoria.sql` | no      | 50 MB (52428800) | lista en el script |
| `plantillas` | `supabase/30_proyectar_respuesta.sql`    | no      | 5 MB (5242880)   | lista en el script |

Políticas sobre `storage.objects` (13, en el `00`): `soportes_read`, `soportes_ins` (`supabase/01_*.sql`),
`soportes_ins_pm` (`supabase/13_*.sql`, ajustada después con `alter policy`, `00_instalar_todo.sql`), `respaldos_leer`, `archivo_leer`, `archivo_subir`, `archivo_borrar`, `archivo_subir_dep`,
`archivo_leer_dep`, `plantillas_leer`, `plantillas_subir`, `plantillas_reemplazar`,
`plantillas_borrar`. Las copias de seguridad en `respaldos` solo las escribe y borra la
función `respaldo` con la llave de servicio. La huella del esquema **no**
cubre `storage` (solo `public`): estas políticas no se vigilan con `bd:huella:revisar`.

## 10. Diferencias conocidas entre el repositorio y producción

Lo anotado en el registro de decisiones del proyecto y los conteos de solo lectura del 7-dic-2026 (`docs/datic/evidencias/produccion_conteos_2026-12-07.md`:
26 tablas, 59 políticas en `public` y 13 en `storage.objects`, 53 funciones, 73 índices, 43 disparadores en tablas de
`public`, `pgcrypto` 1.3); este documento no consulta Supabase. Proyecto de producción
`xnerfqmjgunqddpwpoep`, PostgreSQL 17.11; proyecto de prueba `control-entes-prueba`, 17.11.

| Tema                                 | Repositorio (`00`)                                                                                                                                                                                         | Producción                                                                                                                                                                                                                                                                                                                                                                  | Fuente                                                                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Script 24 (avisos de planes)         | Incluido: tabla `pm_avisos` con 4 índices, 1 política y 1 disparador; 4 columnas `avisos_*` en `config`.                                                                                                   | **No instalado, a propósito**: no existe `pm_avisos`. Por eso, en ese conteo, producción tenía 26 tablas (27 desde el script 53, con `descargas`) y 73 índices (55→73 tras el 34), y el repositorio 77 (73 + los 4 de `pm_avisos`). `config` NO tiene las columnas `avisos_*` (verificado el 7-dic-2026, `docs/datic/evidencias/produccion_conteos_2026-12-07.md`).                                                                  | el registro de decisiones del proyecto (24 no instalado) y bloqueo 5 (34: «índices 55→73», «pm_avisos sigue sin existir») |
| Script 44 (prórrogas y escalar)      | Incluido: disparador `trg_pm_prorrogas_guard` y nuevas `pm_resolver_prorroga` y `escalar_requerimiento`.                                                            | **Ejecutado** (primero en prueba, luego en producción; verificación 8/8 true; `trg_pm_prorrogas_guard` activo): B11 y B12 cerrados.                                                                                                                                                                                                                           | el registro de decisiones del proyecto; `docs/datic/evidencias/produccion_conteos_2026-12-07.md`                     |
| Script 37 (rol `ce_app` del backend) | Incluido.                                                                                                                                                                                                  | **No ejecutado**: el rol `ce_app` no existe en producción (verificado el 7-dic-2026, `docs/datic/evidencias/produccion_conteos_2026-12-07.md`); requiere autorización expresa de la responsable.                                                                                                                                                                                          | el registro de decisiones del proyecto, punto 3                                                                                      |
| Scripts 39, 40 y 41                  | Incluidos.                                                                                                                                                                                                 | Ejecutados (verificaciones 16/16, 12/12 y 6/6).                                                                                                                                                                                                                                                                                         | el registro de decisiones del proyecto y «… permisos de planes»                                                   |
| Scripts 32, 33, 34 y 36              | Incluidos.                                                                                                                                                                                                 | Ejecutados (32 en versión ajustada sin `drop`, con guardia).                                                                                                                                                                                                                                                                                                  | el registro de decisiones del proyecto, bloqueo 5                                                                                                 |
| Script 26 (permisos sobrantes)       | Incluido.                                                                                                                                                                                                  | Ejecutado (5/5).                                                                                                                                                                                                                                                                                                                                             | el registro de decisiones del proyecto                                                                                 |
| Tareas programadas (21 y 38)         | Fuera del `00`.                                                                                                                                                                                            | `respaldo-semanal` (jobid 2) diaria `0 4 * * *`; `resumen-semanal` (jobid 1) desactivada; `pg_cron` 1.6.4.                                                                                                                                                                                                                                              | el registro de decisiones del proyecto                                                                            |
| Extensión `pg_net`                   | `create extension if not exists pg_net` sin esquema, solo en los scripts de tareas 21 y 25 (`supabase/21_programar_tareas_boveda.sql`); `pgcrypto` va en `extensions` (`supabase/01_schema.sql`). | En producción figura en `public`; en prueba, en `extensions`.                                                                                                                                                                                                                                                                                                               | el registro de decisiones del proyecto                                                                       |
| Texto de funciones                   | —                                                                                                                                                                                                          | En la última comparación documentada (P-16) 5 funciones diferían: `audit_trigger`, `directorio_validar`, `cargar_historico`, `pm_revisar_avance`, `pm_importar`. `audit_trigger` fue reemplazada por el 41 (huella `0c0e9f1d…` igual a la prueba) y `pm_revisar_avance` solo difería en espacios. Las otras 3: **por verificar** (comparación de huellas pendiente, AD-15). | `docs/backend/PREGUNTAS_ABIERTAS.md`; el registro de decisiones del proyecto                                                                   |
| Auditoría con celular en claro       | Desde el 41, el celular se guarda oculto.                                                                                                                                                                  | 125 filas antiguas de `audit_log` conservan un celular completo (no se pueden borrar sin romper la cadena; decisión C9-b de Jurídica y DATIC).                                                                                                                                                                                                                              | el registro de decisiones del proyecto                                                                                     |
| Scripts 27 a 31                      | Incluidos.                                                                                                                                                                                                 | No hay anotación individual de su ejecución en producción en el registro de decisiones del proyecto: **por verificar** con `npm run bd:huella -- --comparar <huella de producción>` (`frontend/scripts/huella-bd.mjs`).                                                                                                                                                                                | —                                                                                                                    |

Cómo comparar con producción sin cambiar nada: correr `supabase/consultas/huella_esquema.sql` (solo lectura) en el
editor SQL del proyecto, guardar el resultado y ejecutar `npm run bd:huella -- --comparar <archivo.json>` en
`frontend/`; lista cada diferencia (`frontend/scripts/huella-bd.mjs`).

## 11. Debilidades del modelo (dichas con claridad)

1. **Columnas de autor sin llave foránea** (P23): `created_by`, `user_id`, `reportado_por`, etc. no apuntan a
   `profiles`; un uuid inválido no se rechaza. Pendiente de decisión (`docs/LEY_1581_README.md`).
2. **`historico_requerimientos` no se audita por fila:** solo deja el registro de cada carga (`historico_cargas`).
   `config` sí se audita desde el script 52.
3. **La carga del histórico borra y reinserta** por vigencia (`supabase/16_carga_excel.sql`): los `id` cambian en
   cada carga; por eso `tema_manual` y `cruce_revision` se enlazan por texto y no por llave (P24,
   `docs/LEY_1581_README.md`).
4. **Textos que duplican catálogos.** `historico_requerimientos.organismo`/`ente`, `directorio.organismo` y
   `notificaciones.organismo` siguen como texto; el id se llena por disparador y queda nulo si no hay pareja única
   (`dependencia_id_de`, `supabase/32_ids_dependencia_ente.sql`).
5. **Sin columnas `updated_at`/`updated_by` en `requerimientos` ni en `profiles`**: quién cambió qué se consulta en
   `audit_log` (auditoría del 7-dic-2026, §2).
6. **Candado global de la auditoría**: cada escritura auditada espera su turno (`pg_advisory_xact_lock(727001)`,
   `supabase/41_auditoria_oculta_celular.sql`). Su efecto con muchos usuarios a la vez está por medir (P25,
   `docs/LEY_1581_README.md`).
7. **`storage` fuera de la huella**: los cambios en depósitos y sus políticas no los detecta la integración continua.

## 12. Por verificar

- En producción (columnas `avisos_*` y rol `ce_app` ya verificados: ver evidencias): ejecución de los scripts 27 a 31;
  las 3 funciones de P-16 sin resolver; que el **texto** de las 13 políticas de `storage.objects` sea igual al del
  repositorio (el número, 13, ya está verificado: `docs/datic/evidencias/produccion_conteos_2026-12-07.md`).
- La validez del Mermaid de §4 se revisó a mano (tipos sin paréntesis ni comas, nombres con guion bajo); en este PDF se dibuja
  con Mermaid 11.17.2.
