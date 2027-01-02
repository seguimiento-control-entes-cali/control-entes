# Inventario · Lo que hoy hace «de backend» Supabase

> **Qué es:** la lista de todo lo que hoy resuelve Supabase (base, reglas, permisos, funciones, tareas y archivos) y que
> el backend FastAPI deberá **cubrir o respetar**. Es la base de `docs/backend/DISENO_BACKEND.md` (repositorio privado control-entes-documentos).
> **Fecha:** 1-dic-2026 · **Rama:** `feat/backend-diseno` · **Autor:** agente arquitecto (Claude), a pedido de Erika.
> **Regla:** cada dato lleva su fuente `archivo:línea`, leída en esta tarea. Lo que no se pudo comprobar dice
> **«por verificar»**. Las líneas de las políticas son la línea del `create policy`; las de las funciones, la del
> `create or replace function` vigente (la última que la redefine).
> **Fuente:** los scripts `supabase/01` a `34` del repositorio. Lo que hay en producción puede diferir (ver la comparación
> de huellas del 17-nov en `docs/migracion/README.md:728`: 5 funciones difieren de verdad).

---

## 1. Tablas (27) y sus políticas RLS

Todas tienen RLS activo (`enable row level security` en la línea indicada). Roles de la app:
`admin`, `alcalde`, `secretario`, `enlace`, `control_interno` (`supabase/01_schema.sql:50`).
«Supervisión» = `admin`, `alcalde`, `control_interno`. «Dependencia» = `secretario`, `enlace` acotados a
`current_dep()` (id) o `current_dep_name()` (nombre).

| # | Tabla | Creada | RLS | Lectura (quién) | Escritura (quién) | Auditoría (disparador) |
|---|---|---|---|---|---|---|
| 1 | `config` (fila única) | `01_schema.sql:16` | `01:329` | toda cuenta activa (`config_read`, `01:338`) | update: admin (`config_write`, `01:339`) | — |
| 2 | `entes` | `01:23` | `01:330` | toda cuenta activa (`01:340`) | insert/update: admin (`01:341`, `01:342`) | `trg_audit_entes` `01:241` |
| 3 | `dependencias` | `01:32` | `01:331` | toda cuenta activa (`01:343`) | insert/update: admin (`01:344`, `01:345`) | `trg_audit_deps` `01:245` |
| 4 | `profiles` | `01:45` | `01:332` | la propia, o admin, alcalde, control_interno (`profiles_read`, redefinida en `05_actividad_informes.sql:35`) | update: admin (`01:350`) | `trg_audit_profiles` `01:233` |
| 5 | `requerimientos` | `01:89` | `01:333` | supervisión; dependencia solo la suya (`req_read`, `01:354`) | insert: admin o enlace en su dependencia (`01:358`); update: admin (`01:362`); cierre solo por RPC | `trg_audit_req` `01:229` |
| 6 | `alertas_log` | `01:140` | `01:334` | supervisión (`01:366`) | solo por RPC `escalar_requerimiento` | `trg_audit_alertas` `01:237` |
| 7 | `audit_log` | `01:153` | `01:335` | supervisión (`01:368`) | nadie: solo `audit_trigger`; inmutable (`trg_audit_immutable` `01:219`, `..._trunc` `01:224`) | (es la cadena) |
| 8 | `historico_requerimientos` | `03_historico.sql:7` | `03:42` | supervisión; dependencia por nombre `organismo = current_dep_name()` (`hist_read`, `03:44`) | solo por RPC `cargar_historico` (`03:50` solo da select) | no tiene `audit_trigger` (la carga se audita en `historico_cargas`) |
| 9 | `directorio` | `04_directorio_notificaciones.sql:7` | `04:32` | supervisión; dependencia por nombre (`dir_read`, `04:36`) | insert/update: admin, alcalde (`04:39`, `04:40`) | `trg_audit_dir` `04:54` |
| 10 | `notificaciones` | `04:18` | `04:33` | supervisión; dependencia por nombre (`notif_read`, `04:43`) | insert: admin, alcalde, control_interno (`04:46`); no se edita ni borra | `trg_audit_notif` `04:56` |
| 11 | `accesos` | `05_actividad_informes.sql:6` | `05:25` | supervisión o el propio (`05:29`) | insert: el propio (`user_id = auth.uid()`, `05:28`) | — |
| 12 | `informes` | `05:14` | `05:26` | supervisión o el propio (`05:31`) | insert: el propio (`generado_por = auth.uid()`, `05:30`) | `trg_audit_informes` `05:42` |
| 13 | `tema_manual` | `08_cruces_temas.sql:14` | `08:51` | toda cuenta activa (`08:58`) | todo: admin, alcalde, control_interno (`08:59`) | `trg_audit_tema` `08:47`; firma `trg_firma_tema` `08:43` |
| 14 | `cruce_revision` | `08:21` | `08:52` | toda cuenta activa (`08:60`) | todo: admin, alcalde, control_interno (`08:61`) | `trg_audit_cruce` `08:49`; firma `08:45` |
| 15 | `cuentas_eventos` | `10_cuentas.sql:7` | `10:14` | supervisión (`10:16`) | solo la Edge Function `gestion-cuentas` con service_role (`10:3-5`) | `trg_audit_cuentas` `10:21` |
| 16 | `pm_planes` | `13_planes_mejoramiento.sql:19` | `13:180` | supervisión; dependencia si lo creó o tiene hallazgos/acciones suyas (`28_planes_quien_hace_que.sql:196`) | insert: supervisión menos alcalde y dependencia (`28:205`); update: admin, control_interno o el creador en formulación (`28:208`); delete: admin, control_interno (`28:214`) | `trg_audit_pm_planes` `13:171` |
| 17 | `pm_hallazgos` | `13:44` | `13:181` | supervisión; dependencia la suya (`28:218`) | insert/update: admin, control_interno o dependencia la suya (`28:226`, `28:230`); delete: idem en borrador/devuelto (`28:236`) | `trg_audit_pm_hall` `13:173` |
| 18 | `pm_acciones` | `13:61` | `13:182` | supervisión; dependencia la suya (`13:208`) | insert/update/delete: admin, control_interno o dependencia con el hallazgo en borrador/devuelto (`28:244`, `28:250`, `28:258`) | `trg_audit_pm_acc` `13:175` |
| 19 | `pm_avances` | `13:85` | `13:183` | supervisión; dependencia la suya (`13:218`) | sin políticas de escritura: solo por RPC (`13:222`) | `trg_audit_pm_av` `13:177` |
| 20 | `historico_cargas` | `16_carga_excel.sql:14` | `16:24` | supervisión (`16:26`) | solo por RPC `cargar_historico` | `trg_audit_hcargas` `16:31` |
| 21 | `eventos_sistema` | `17_respaldos_y_monitoreo.sql:27` | `17:38` | admin (`17:40`) | update de `revisado`: admin (`17:43`, `17:46`); insert por RPC `registrar_error_app` o service_role | — |
| 22 | `pm_traslados` | `18_planes_pdf_y_traslados.sql:14` | `18:30` | supervisión (`18:32`) | admin, control_interno (`18:35`) | `trg_audit_pm_tras` `18:41` |
| 23 | `pm_prorrogas` | `20_norma_cgsc_y_memoria.sql:76` | `20:101` | supervisión (`20:103`) | admin, control_interno (`20:106`) | `trg_audit_pm_pror` `20:112` |
| 24 | `archivo_documentos` | `20:172` | `20:191` | supervisión (`20:193`); dependencia solo lo que subió (`29_planes_importa_dependencia.sql:124`) | insert: admin, control_interno (`20:196`) o dependencia con plan existente (`29:119`); update (papelera): admin, control_interno (`20:199`); delete: admin y solo si está en la papelera (`20:204`) | `trg_audit_archivo_doc` `20:222`; guarda `trg_archivo_doc_guard` `20:219` |
| 25 | `pm_informes_avance` | `20:226` | `20:238` | supervisión (`20:240`) | admin, control_interno (`20:243`) | `trg_audit_pm_inf` `20:249` |
| 26 | `pm_restauraciones` | `20:257` | `20:262` | admin, control_interno (`20:264`) | solo por RPC `pm_restaurar` | — |
| 27 | `pm_avisos` | `24_avisos_planes.sql:22` | `24:34` | admin, control_interno (`24:36`) | solo la Edge Function `avisos-planes` con service_role (`24:7`) | `trg_audit_pm_avisos` `24:43` |

**Nota del validador:** según la comparación de huellas del 17-nov, `pm_avisos` y las columnas `config.avisos_*` **no
están en producción** porque el script 24 no se ha ejecutado (`docs/migracion/README.md:728`): en producción son 26
tablas. La 3.0 también detecta qué scripts están instalados y oculta funciones si faltan (19, 20, 28, 31:
`frontend/src/datos/supabase/index.ts:597-615`); el backend debe devolver las mismas banderas en `GET /planes/datos`.

**Columnas que se llenan solas con `auth.uid()`** (el backend debe fijar el usuario o quedarán vacías o fallarán):
`requerimientos.created_by` (`01:104`), `alertas_log.enviado_por` (`01:144`), `accesos.user_id` (`05:8`, `not null`),
`informes.generado_por` (`05:16`, `not null`), `archivo_documentos.subido_por` (`20:184`),
`pm_restauraciones.restaurado_por` (`20:259`).

**Llaves compatibles agregadas por la Fase 1** (scripts 32 a 34, en el repositorio; en producción **por verificar**,
paso B9 de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:62` (repositorio privado control-entes-documentos)): columnas `dependencia_id`/`ente_id` y los disparadores
`trg_hist_ids` (`32_ids_dependencia_ente.sql:133`), `trg_dir_ids` (`32:136`), `trg_notif_ids` (`32:139`),
`trg_informes_ids` (`32:142`).

## 2. Vistas (3)

| Vista | Definición vigente | Seguridad | ¿La usa la 3.0? |
|---|---|---|---|
| `v_requerimientos` (semáforo y días restantes) | `22_fecha_colombia.sql:71` (antes `01:124`) | `security_invoker = true` (respeta RLS de quien consulta) | Sí, `frontend/src/datos/supabase/index.ts:1022` |
| `v_cumplimiento_organismo` | `03_historico.sql:54` | `security_invoker = true` | No encontrada en `frontend/src/datos/supabase/index.ts` (solo en los tipos generados, `tipos.generados.ts:1231`) |
| `v_directorio_verificacion` | `07_correo_institucional.sql:52` (antes `06:69`) | `security_invoker = true` | No encontrada (solo tipos, `tipos.generados.ts:1245`) |

Permisos de `v_requerimientos`: solo `select` para `authenticated` (`26_permisos_sobrantes.sql:13-15`).

## 3. Funciones (48 nombres distintos)

### 3.1 Funciones de identidad y apoyo (las usa RLS)

| Función | Definición vigente | Definer | Qué hace |
|---|---|---|---|
| `current_rol()` | `27_admin_exige_codigo.sql:28` | sí | Rol de `profiles` para `auth.uid()` activo; **devuelve null** al admin sin `aal2` en el JWT, y a alcalde/control_interno sin `aal2` si ya tienen factor verificado (`27:30-39`). Lee `auth.jwt() ->> 'aal'` y `auth.mfa_factors`. |
| `current_dep()` | `01:81` | sí | `dependencia_id` del perfil activo. |
| `current_dep_name()` | `03_historico.sql:35` | sí | Nombre de la dependencia (para las políticas por `organismo`). |
| `handle_new_user()` | `01:58` | sí | Disparador `on_auth_user_created` en `auth.users` (`01:72`): crea el perfil como `enlace`, activo solo con `@cali.gov.co` (`01:61-67`). |
| `org_key(t)`, `org_oficial(t)` | `06_directorio_validaciones.sql:16`, `06:24` | no / sí | Normalizan nombres de organismo. |
| `hoy_colombia()`, `fecha_colombia(ts)` | `22:61`, `22:59` | no | Fecha de Colombia; ejecutables por `anon` (`22:65`). La usa la tarea externa `mantener-activo` (`scripts/mantener-activo.mjs:19`). |
| `dependencia_id_de`, `ente_id_de`, `hist_ids_desde_texto`, `dependencia_desde_organismo`, `informe_dependencia_desde_alcance` | `32:44`, `32:60`, `32:78`, `32:100`, `32:114` | sí | Solo disparadores; sin ejecución para `anon`/`authenticated` (`32:129-130`). |

### 3.2 Funciones RPC que llama la app (ejecución para `authenticated` salvo lo indicado)

| RPC (firma) | Vigente | Definer | Quién puede (control dentro de la función) | Grant |
|---|---|---|---|---|
| `cerrar_requerimiento(p_id uuid, p_orfeo text, p_fecha date, p_path text, p_hash text)` | `22:90` | sí | admin, secretario, enlace; no admin solo su dependencia (`22:99`, `22:105`). **Hallazgo O6** (validador): con `current_rol()` nulo, `v_rol not in (...)` y `v_rol <> 'admin'` dan nulo y **no** niegan; lo corrige el script 36 (otra rama, por verificar al unirla) | `26:17-18` (sin public/anon) |
| `escalar_requerimiento(p_id uuid, p_canal text)` | `19_planes_calificacion_cgsc.sql:103` | sí | admin, alcalde, control_interno, enlace (`19:106`) | `01:382` |
| `verificar_cadena_auditoria()` → `(ok, total, primer_id_roto)` | `01:248` | sí | toda cuenta activa (`01:257`); recorre todo `audit_log` (`01:260`) | `01:383` |
| `cargar_historico(p jsonb)` → jsonb | `16_carga_excel.sql:34` | sí | admin **si hay usuario** (`16:49`: `auth.uid() is not null and current_rol() is distinct from 'admin'`); borra y reinserta por vigencia (`16:63`); llama `sembrar_desde_historico()` (`16:106`) | `16:128` |
| `sembrar_desde_historico()` | `22:125` | sí | admin si hay usuario (`22:130`; antes `12:36`) | `12:76` |
| `registrar_error_app(p_mensaje text, p_detalle jsonb)` | `17:50` | sí | cualquier usuario; máx. 20 por hora (`17:55-57`) | `17:62-63` |
| `pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)` | `22:170` | sí | cuenta activa no alcalde; dependencia solo sus acciones (`22:182-185`) | `13:384` |
| `pm_revisar_avance(p_id uuid, p_estado text, p_observacion text)` | `19:116` | sí | admin, control_interno (`19:123`) | `13:385` |
| `pm_importar(p jsonb)` | `29_planes_importa_dependencia.sql:16` | sí | admin, control_interno, secretario, enlace **si hay usuario** (`29:27`) | `29:113-114` |
| `pm_eliminar_plan(p_id uuid)` | `19:151` | sí | admin, control_interno (`19:155`) | `13:387` |
| `pm_resolver_prorroga(p_id uuid, p_estado text, p_radicado text, p_fecha date)` | `22:206` | sí | admin, control_interno (`22:214`) | `20:151` |
| `pm_papelera()` → tabla | `20:300` | sí | admin, control_interno (`20:317`) | `20:331` |
| `pm_restaurar(p_audit_id bigint)` → text | `20:334` | sí | admin, control_interno (`20:342`) | `20:375` |
| `pm_enviar_formulacion(p_hallazgo uuid)` | `28:266` | sí | admin o la dependencia del hallazgo (`28:275`) | `28:357-359` |
| `pm_revisar_formulacion(p_hallazgo uuid, p_estado text, p_observacion text)` | `28:295` | sí | admin, control_interno (`28:302`: `coalesce(v_rol,'') not in ('admin','control_interno')`) | `28:357-359` |
| `pm_marcar_sia(p_plan uuid, p_fecha date)` → int | `28:323` | sí | admin, control_interno, secretario, enlace (`28:329`); dependencia solo sus hallazgos (`28:336-337`) | `28:357-359` |
| `pm_buscar_informe(p_contraloria text, p_numero text)` | `28:345` | sí | toda cuenta activa (`28:351`) | `28:357-359` |
| `respaldo_lote(p_tabla text, p_orden text, p_desde int, p_cantidad int)` → text | `23_respaldo_texto.sql:12` | sí | **solo `service_role`** (`23:40-41`) | `23:41` |

### 3.3 Funciones de disparador y guardas (no se llaman desde la app)

`audit_hash` (`01:166`, inmutable, SHA-256), `audit_trigger` (`01:178`, definer; **candado global**
`pg_advisory_xact_lock(727001)` en `01:188`; usuario = `coalesce(auth.uid()::text, 'sistema')` en `01:185`),
`audit_block_changes` (`01:212`), `directorio_validar` (`07:18`), `firmar_decision` (`08:30`), `pm_touch` (`13:114`),
`pm_acciones_guard` (`13:126`), `pm_borrado_guard` (`13:148`), `pm_resolucion_de` (`20:46`),
`pm_calificacion_guard` (`20:59`), `archivo_doc_guard` (`20:209`), `pm_misma_operacion` (`20:271`),
`pm_reinsertar` (`20:284`), `pm_interno` (`28:68`), `pm_planes_rol_guard` (`28:73`), `pm_hallazgos_rol_guard`
(`28:96`), `pm_acciones_rol_guard` (`31_seguimiento_daci_metas.sql:22`).

### 3.4 Permisos generales

- `revoke execute on all functions in schema public from anon` (`01:375`). **Ojo (validador):** eso no quita el
  permiso de ejecución que PostgreSQL da por defecto a `PUBLIC` en cada función nueva. Solo se le quitó a `PUBLIC` en
  las funciones de `12:75`, `13:380-383`, `16:127`, `17:62`, `20:150`, `20:297`, `20:330`, `20:374`, `22:64`, `23:40`,
  `26:17`, `28:357-358`, `29:113` y `32:129-130`. Las demás (p. ej. `escalar_requerimiento`, `verificar_cadena_auditoria`,
  `current_rol`, `current_dep`) siguen ejecutables por cualquier rol, **incluido un rol nuevo como `ce_app`**; hoy niegan
  solas sin usuario (`19:106`, `01:257`). Si Supabase cambia ese permiso por defecto: por verificar en la documentación
  de Supabase.
- Supabase da por defecto permisos a `anon` en tablas y funciones nuevas; por eso los scripts los quitan uno a uno
  (`32:129-130`, `26_permisos_sobrantes.sql:13-18`). Hallazgo de producción: `docs/migracion/README.md:728`.
- **No existe ningún rol propio de aplicación** (`ce_app` u otro) en `supabase/*.sql`: búsqueda de `ce_app`,
  `create role` y `BYPASSRLS` sin resultados en los scripts (solo los roles simulados de las pruebas,
  `tests/ayuda-pglite.mjs:23`).

## 4. Disparadores (resumen)

43 `create trigger` en los scripts 01 a 34, contando las redefiniciones (lista completa: `grep -n "create trigger" supabase/[0-3]*.sql`). Grupos:

- **Auditoría** (`audit_trigger`): 21 tablas (columna «Auditoría» de la sección 1).
- **Inmutabilidad de `audit_log`**: `01:219`, `01:224`.
- **Alta de cuenta**: `on_auth_user_created` en `auth.users` (`01:72`).
- **Validación y firma**: `trg_dir_validar` (`06:58`), `trg_firma_tema` (`08:43`), `trg_firma_cruce` (`08:45`).
- **Planes**: `trg_pm_*_touch` (`13:121`, `13:123`), `trg_pm_acciones_guard` (`13:144`), borrado (`13:163-167`),
  calificación (`20:72`), papelera de documentos (`20:219`), quién hace qué (`28:92`, `28:152`, `31:66`).
- **Ids compatibles (Fase 1)**: `32:133-142`.

## 5. Tareas programadas (pg_cron → pg_net → Edge Function)

| Tarea | Horario (UTC) | Hora Colombia | Estado según los scripts | Programada en |
|---|---|---|---|---|
| `respaldo-semanal` (nombre histórico) | `0 4 * * *` (en producción desde el script 38, ejecutado el 5-dic-2026; antes `0 4 * * 1`) y en el 21 actual | todos los días 11:00 p. m. (antes, domingo 11:00 p. m.) | activa | `21_programar_tareas_boveda.sql:57-59` (diario) y `38_respaldo_diario.sql` (pasa la existente a diaria) |
| `resumen-semanal` | `0 12 * * 1` | lunes 7:00 a. m. | **siempre desactivada** | `21:66-68` |
| `avisos-planes` | `0 12 * * 1-5` | lunes a viernes 7:00 a. m. | **siempre desactivada**; fuera del instalador | `25_programar_avisos.sql:41-44` |

Cada tarea hace `net.http_post` a `<ce_proyecto_url>/functions/v1/<función>` con la cabecera `x-cron-clave`, leyendo de la
bóveda los secretos **`ce_proyecto_url`** y **`ce_resumen_clave`** (`21:24-36`, `25:19-24`). Estado real en producción:
**por verificar** (CLAUDE.md anota que en oct-2026 había dos tareas y que `resumen-semanal` se desactivó).

Tareas **fuera de Supabase** (GitHub Actions), que el backend no debe romper:
- `mantener-activo.yml`: `0 13 * * *` y `0 1 * * *` (`.github/workflows/mantener-activo.yml:20-21`); llama
  `/rest/v1/rpc/hoy_colombia` con la clave publicable (`scripts/mantener-activo.mjs:19`). **Depende de la Data API**:
  si en la F7 se desactiva, esta tarea fallaría (ver PREGUNTAS_ABIERTAS).
- `copia-externa.yml`: `0 12 * * 1` (`.github/workflows/copia-externa.yml:17`); secretos de GitHub
  `SUPABASE_SERVICE_ROLE_KEY` y `RESPALDO_CLAVE_CIFRADO` (`copia-externa.yml:32-33`).

## 6. Edge Functions (4)

Todas usan `jsr:@supabase/supabase-js@2.45.4` y validan la sesión con `auth.getUser(jwt)` contra Supabase Auth; luego
leen `profiles` y exigen `aal2` decodificando el JWT (`nivelSesion`/`exigeCodigo`).

| Función | Qué hace | Quién la llama | Secretos (solo nombres) | Escribe |
|---|---|---|---|---|
| `gestion-cuentas` | Acciones `invitar`, `preparar`, `activar_invitar`, `cambiar_correo`, `enlace_clave`, `clave_temporal`, `activar`, `desactivar` (`gestion-cuentas/index.ts:91-243`) con la API de administración de Auth (`inviteUserByEmail` `:102`, `createUser` `:129`, `updateUserById` `:150`, `getUserById` `:217`); crea dependencias si no existen (`:74-81`) | admin activo con `aal2` (`:56-62`) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SITIO_URL` (`:49-51`) | `profiles`, `dependencias`, `cuentas_eventos`, `auth.users` |
| `respaldo` | Lee las 27 tablas por lotes con `respaldo_lote` (formato 3, `respaldo/index.ts:88-101`) o con select (formato 2, `:109`), comprime, sube a `respaldos` (`:143`), conserva las 14 más recientes (`CONSERVAR = 14`, `:40`; borrado en `:146-149`), anota en `config` (`:153`) | tarea con `x-cron-clave` o admin con `aal2` (`:73-82`) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESUMEN_CLAVE` (`:64-66`) | depósito `respaldos`, `config`, `eventos_sistema` |
| `resumen-semanal` | Correo semanal por dependencia con requerimientos por vencer y acciones de planes (`resumen-semanal/index.ts:150-161`); SMTP `smtp.gmail.com:465` con denomailer 1.6.0 (`:21`, `:176`) | tarea con `x-cron-clave` (solo si `config.resumen_activo`, `:140-141`) o admin `aal2` en modo prueba (`:124-136`) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESUMEN_CLAVE`, `SMTP_USER`, `SMTP_PASS`, `SITIO_URL` (`:113-118`) | `notificaciones` (`resumen-semanal/index.ts:239`), `config` (`:269`), `eventos_sistema` (`:260`) |
| `avisos-planes` | Aviso diario por dependencia (vence el próximo día hábil y atrasadas); reglas en `reglas.js`; reserva en `pm_avisos` con `upsert ... ignoreDuplicates` antes de enviar y la libera si el correo falla (`avisos-planes/index.ts:131-152`) | tarea con `x-cron-clave` o admin `aal2` en vista previa (`:58-69`) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESUMEN_CLAVE`, `SITIO_URL`, `SMTP_USER`, `SMTP_PASS` (`:47-50`, `:109-110`) | `pm_avisos`, `notificaciones`, `config`, `eventos_sistema` |

## 7. Depósitos de Storage (4, todos privados)

| Depósito | Creado | Límite / tipos | Leer | Subir / cambiar / borrar |
|---|---|---|---|---|
| `soportes` | `01:389` | 10 MB, PDF (`01:390`) | toda cuenta activa (`01:393`) | subir: admin, secretario, enlace (`01:395`); control_interno solo en `pm/` (`13:391`); borrar: sin política (la app lo intenta al fallar un cierre, `index.ts:1055`; resultado real por verificar) |
| `respaldos` | `17:18` | 50 MB, gzip/json (`17:19`) | admin (`17:22`) | solo la función `respaldo` con service_role (`17:24`) |
| `archivo` | `20:154` | 50 MB, PDF, Excel, Word, CSV (`20:154-159`) | supervisión (`20:163`); dependencia lo que subió (`29:131`) | subir: admin, control_interno (`20:166`) o dependencia con plan existente (`29:127`); borrar: admin (`20:169`) |
| `plantillas` | `30:19` | 5 MB, .docx (`30:20-21`) | toda cuenta activa (`30:25`) | admin (`30:28`, `30:31`, `30:35`) |

## 8. Lo que hace la 3.0 contra Supabase (`frontend/src/datos/supabase/index.ts`)

Único archivo que importa `supabase-js` (ADR 0003, `docs/migracion/adr/0003-capa-de-datos-delgada.md:12`). El cliente se
crea con sesión persistente en el navegador (`index.ts:52`). `crearDatos` arma todo el objeto con `datosSupabase`
(`frontend/src/datos/index.ts:11`). Contratos en `frontend/src/datos/contratos/index.ts`.

| Módulo (contrato) | Método (`index.ts:línea`) | Operación en Supabase |
|---|---|---|
| auth (`contratos:51`) | `ingresar` `:166` | `auth.signInWithPassword` `:167`; `signOut` si cuenta inactiva `:171`, `:175` |
| | `verificarCodigo` `:185` | `auth.mfa.listFactors` `:188`, `mfa.challengeAndVerify` `:192` |
| | `sesionActual` (función `sesion` `:154`) | `auth.getSession` `:155`, `mfa.getAuthenticatorAssuranceLevel` `:150` |
| | `salir` `:200`, `recuperarClave` `:203`, `confirmarEnlace` `:207` | `signOut` `:201`, `resetPasswordForEmail` `:204`, `verifyOtp` `:208` |
| | `debeCambiarClave` `:217`, `cambiarClave` `:221` | `auth.getUser` `:218`, `auth.updateUser` (`debe_cambiar_clave`) `:223` |
| | `tieneVerificacion` `:226`, `iniciarVerificacion` `:231`, `confirmarVerificacion` `:247`, `celularesVerificados` `:257`, `quitarCelular` `:268`, `cancelarVerificacion` `:272` | `mfa.listFactors` `:227`, `:232`, `:258`; `mfa.enroll` (totp) `:239`; `mfa.challengeAndVerify` `:250`; `mfa.unenroll` `:236`, `:269`, `:273` |
| identidad (`contratos:97`) | `miPerfil` `:280` | `profiles` select `:144` |
| | `registrarAcceso` `:286` | `accesos` insert `{}` `:289` (usa el default `auth.uid()`) |
| catalogos (`contratos:129`) | `entes` `:299`, `dependencias` `:318`, `configuracion` `:377` | `entes` `:301`/`:312`, `dependencias` `:320`/`:336`, `config` `:379` |
| | `guardarEnte` `:388`, `guardarDependencia` `:400` | insert/update `entes` `:391`, `dependencias` `:410-411` |
| | `plantillaOficio` `:352`, `subirPlantillaOficio` `:357`, `dependenciasConPlantilla` `:369` | Storage `plantillas` download `:353`, upload `:358-360`, list `:370` |
| actividad (`contratos:201`) | `perfiles` `:418`, `ultimosAccesos` `:426`, `notificaciones` `:437`, `informes` `:459` | `profiles` `:420`, `accesos` `:429`, `notificaciones` `:439`, `informes` `:461` |
| | `registrarNotificacion` `:475`, `registrarInforme` `:488` | insert `notificaciones` `:476`, `informes` `:489` |
| auditoria (`contratos:183`) | `eventos` `:500`, `verificar` `:509` | `audit_log` `:502`; RPC `verificar_cadena_auditoria` `:510` |
| historico (`contratos:158`) | `cargarVigencias` `:518` | RPC `cargar_historico` `:519` |
| | `radicados` `:530` | `historico_requerimientos` por páginas de 1000 `:535-539`; `requerimientos` cerrados con `hist_key` `:547` |
| planes (`contratos:307`) | `datos` `:564` | `pm_planes`, `pm_hallazgos`, `pm_acciones`, `pm_avances` por páginas `:571-588`; `pm_traslados` `:592`; detección de scripts 19, 28, 31 `:597`, `:613`, `:615`; `pm_prorrogas`, `pm_informes_avance`, `archivo_documentos` `:604-606` |
| | `guardar` `:631`, `eliminar` `:649` | insert/update/delete en la tabla de `TABLA_PLANES` (`:108-115`) `:635`, `:642`, `:650` |
| | `eliminarPlan` `:653` | RPC `pm_eliminar_plan` `:654` |
| | `reportar` `:658` | Storage `soportes` upload `:663`; RPC `pm_reportar_avance` `:669`; si falla, remove `:680` |
| | `revisar` `:685`, `enviarFormulacion` `:693`, `revisarFormulacion` `:697`, `marcarSia` `:705`, `buscarInforme` `:710` | RPC `pm_revisar_avance` `:686`, `pm_enviar_formulacion` `:694`, `pm_revisar_formulacion` `:698`, `pm_marcar_sia` `:706`, `pm_buscar_informe` `:711` |
| | `subirDocumento` `:723` | Storage `archivo` upload `:732`; `auth.getUser` `:734`; insert `archivo_documentos` `:736`; remove si falla `:753` |
| | `contenidoDocumento` `:758`, `moverDocumento` `:763`, `purgarDocumento` `:770` | download `:759`; update `archivo_documentos` `:765`; delete `:771` + remove `:773` |
| | `resolverProrroga` `:775` | RPC `pm_resolver_prorroga` `:776` |
| | `inventarioArchivos` `:788`, `descargarArchivo` `:850` | lecturas por páginas `:794`; Storage download del depósito indicado `:851` |
| | `papelera` `:854`, `restaurar` `:862`, `importar` `:871` | RPC `pm_papelera` `:855`, `pm_restaurar` `:863`, `pm_importar` `:872` |
| sistema (`contratos:281`) | `registrarError` `:878` | RPC `registrar_error_app` `:879` |
| | `general` `:881`, `guardar` `:892` | `config` select `:883`, update `:893` |
| | `probarResumen` `:896`, `vistaPreviaAvisos` `:903`, `crearRespaldo` `:918` | `functions.invoke` (función `funcion` `:137`) `resumen-semanal`, `avisos-planes`, `respaldo` |
| | `respaldos` `:906`, `urlRespaldo` `:922` | Storage `respaldos` list `:907-909`, `createSignedUrl` 120 s `:923-925` |
| | `eventos` `:929`, `marcarRevisado` `:940`, `ultimasCargas` `:944` | `eventos_sistema` `:931`, `:941`; `historico_cargas` `:946` |
| cuentas (`contratos:265`) | `lista` `:954`, `gestionar` `:967`, `claveTemporal` `:987`, `guardar` `:1010` | `profiles` `:955`; `functions.invoke('gestion-cuentas')` `:968`, `:988`; update `profiles` `:1011` |
| requerimientos (`contratos:235`) | `lista` `:1016`, `crear` `:1035` | `v_requerimientos` `:1022`; insert `requerimientos` `:1036` |
| | `cerrar` `:1039` | Storage `soportes` upload `:1042-1044`; RPC `cerrar_requerimiento` `:1046`; remove si falla `:1055` |
| | `escalar` `:1060`, `urlSoporte` `:1064` | RPC `escalar_requerimiento` `:1061`; `createSignedUrl` 300 s `:1065` |
| cruces (`contratos:223`) | `temasManuales` `:1072`, `revisiones` `:1079`, `guardarTema` `:1095`, `guardarRevision` `:1101` | `tema_manual` `:1073`, `:1097-1098`; `cruce_revision` `:1081`, `:1103-1104` |
| directorio (`contratos:149`) | `organismos` `:1109`, `responsables` `:1125`, `guardar` `:1133` | `historico_requerimientos` `:1114`; `directorio` `:1127`, upsert `:1134` |

## 9. Lo que hace la 2.x contra Supabase (`src/js/`)

Encontrado con `grep` de `.from(`, `.rpc(`, `storage.from(`, `functions.invoke(` y `.auth.` (línea donde aparece):

| Archivo | Operaciones |
|---|---|
| `04-capa-de-datos.js` | `entes` `:314`, `dependencias` `:315`, `config` `:316`, `:620`; `v_requerimientos` `:335`; `requerimientos` `:366`; Storage `soportes` `:400`, `:412`, `:624`; RPC `cerrar_requerimiento` `:404`, `escalar_requerimiento` `:431`, `verificar_cadena_auditoria` `:466`; `audit_log` `:437`; `gestion-cuentas` `:550`; `profiles` `:567`, `:580`; tabla variable (insert/update de catálogos) `:611` |
| `08-vistas-catalogos-y-seguridad.js` | `auth.updateUser` `:418`; `mfa.listFactors` `:445`, `mfa.enroll` `:502`, `mfa.challengeAndVerify` `:532`, `:591`, `mfa.unenroll` `:499`, `:540`, `:549`; `signOut` `:610`; `resumen-semanal` `:654`; `avisos-planes` `:705`; Storage `respaldos` `:814`, `:851`; `respaldo` `:838`; `eventos_sistema` `:874`, `:894`; RPC `registrar_error_app` `:904` |
| `10-historico-y-directorio-datos.js` | `historico_requerimientos` `:121`; `requerimientos` `:167`; `directorio` `:208`, `:223`; `notificaciones` `:245`, `:277` |
| `11-cruces-y-temas.js` | `tema_manual` `:356`, `:386`, `:387`; `cruce_revision` `:361`, `:407`, `:409` |
| `16-informe-ejecutivo.js` | `informes` `:388` |
| `17-actividad.js` | `accesos` `:105`; `informes` `:113` |
| `18-acciones.js` | `resetPasswordForEmail` `:336`; `signOut` `:766` |
| `19-planes-de-mejoramiento.js` | tabla variable `:359`, `:761`, `:765`, `:782`; `pm_planes` `:642`; `pm_prorrogas` `:659`; RPC `pm_eliminar_plan` `:801`, `pm_reportar_avance` `:846`, `pm_revisar_avance` `:896`, `pm_importar` `:970`; Storage `soportes` `:842`, `:857` |
| `19-planes-norma-y-memoria.js` | RPC `pm_resolver_prorroga` `:433`, `pm_papelera` `:978`, `pm_restaurar` `:1042`; Storage `archivo` `:816`, `:822`, `:843`, `:954`; `archivo_documentos` `:952`; tabla variable `:1138`; depósito variable `:1180` |
| `20-carga-excel.js` | RPC `cargar_historico` `:1076`; `historico_cargas` `:1139` |
| `21-arranque.js` | `accesos` `:34`; `profiles` `:73`; `signOut` `:75`, `:79`, `:88`; `mfa.getAuthenticatorAssuranceLevel` `:84`; `signInWithPassword` `:118`; `getSession` `:154` |

**Diferencia entre las dos apps:** la búsqueda no encontró en `src/js/` las RPC del script 28 (`pm_enviar_formulacion`,
`pm_revisar_formulacion`, `pm_marcar_sia`, `pm_buscar_informe`) ni el depósito `plantillas` (script 30): según el
código, solo los usa la 3.0. Por verificar si la 2.x tiene esas funciones por otro camino.

## 10. Lo que el backend debe respetar sí o sí (resumen)

1. **El usuario de cada operación** debe llegar a la base: `current_rol()`, `current_dep()`, los `default auth.uid()`,
   la firma de decisiones y la auditoría dependen de `auth.uid()` y de `auth.jwt() ->> 'aal'` (sección 3.1).
2. **Cinco funciones se saltan su control de rol cuando no hay usuario** (`auth.uid() is null`) *(corregido por el
   validador: antes decía «tres»)*: `cargar_historico` (`16:49`), `sembrar_desde_historico` (`22:130`), `pm_importar`
   (`29:27`), `pm_revisar_avance` (`19:122`) y `pm_eliminar_plan` (`19:154`). **Además, cuatro guardas de planes no se
   aplican sin usuario o con `pm.interno = '1'`**: `pm_planes_rol_guard` (`28:77`), `pm_hallazgos_rol_guard` (`28:105`,
   `28:123`) y `pm_acciones_rol_guard` vigente (`31:28`); `pm_interno()` solo lee la variable de sesión `pm.interno`
   (`28:68-70`), que cualquier sesión puede fijar con `set_config`. Una conexión del backend sin usuario fijado (pero
   con el rol `authenticated`) ejecutaría esas funciones sin restricción. Sin usuario la auditoría firma «sistema»
   (`01:185`). Las cinco tienen quitada la ejecución a `public` y `anon` (`12:75`, `13:381`, `13:383`, `16:127`,
   `29:113`) y solo la tiene `authenticated`: por eso el rol del backend **no debe heredar** los permisos de
   `authenticated` y **nunca debe cambiarse a `authenticated` sin fijar antes un `sub` válido** (DISENO §4 y
   Observaciones del validador V-01).
2b. **Funciones que no niegan un `current_rol()` nulo** (cuenta inactiva, admin sin `aal2`): `cerrar_requerimiento`
   (`22:99`, `22:105`, hallazgo O6, se corrige con el script 36). La primera capa del backend debe negar esos casos
   aunque la base no lo haga.
3. **La cadena SHA-256** no se toca: el backend nunca escribe en `audit_log` (`docs/ARQUITECTURA.md:95`).
4. **El nivel `aal2`** es parte del permiso (script 27). El backend debe pasar el `aal` real de la sesión.
5. **Las reglas de negocio de las RPC** (cierre, avances, importación, papelera, prórrogas) viven hoy en la base; el
   plan las deja ahí y orquesta desde Python (D-08, `docs/migracion/README.md:124`).
