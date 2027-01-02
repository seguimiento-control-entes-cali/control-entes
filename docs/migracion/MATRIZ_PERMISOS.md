# Matriz de permisos por endpoint (rol × recurso × operación)

> **Qué es:** la lista de quién puede leer, crear, modificar y borrar cada tabla, vista y función de la base, sacada de
> las **políticas RLS y los permisos (`GRANT`) que están escritos en los scripts de `supabase/`**. Es el insumo para el backend
> (decisión del 1-dic-2026: lo construimos nosotros; el alojamiento lo decide DATIC; hoja de ruta, sección 2.2, y [README de la migración](README.md) §9). **No** sale de
> `docs/MODELO_DE_DATOS.md`.
> **Fecha de revisión:** 1-dic-2026 · scripts `01` a `34` · preparada por el agente implementador (segunda tanda).
> **Estado:** validada por el agente validador (2.ª tanda, 2-dic-2026) contra los scripts: muestreo de citas sin errores de
> fondo; agregó las observaciones O6 y O7 (funciones que no rechazan una sesión con rol nulo). Ver la bitácora de
> `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos).
> **Nada de esto se ejecutó contra Supabase.** Describe lo que dicen los scripts; lo que haya hoy en producción se
> compara con la huella del esquema (F4, pendiente de Erika).

## Cómo leerla

**Roles** (los cinco de `supabase/01_schema.sql:50`): **A** = `admin` (Super administrador) · **L** = `alcalde` ·
**C** = `control_interno` · **S** = `secretario` · **E** = `enlace`. «**S/E su dep.**» = el secretario o el enlace, solo
para los registros de **su** dependencia. «—» = nadie (por la API).

**Cuenta lo que vale al final.** Cuando un script posterior reemplazó una política o una función, aquí figura **la
última** (ver la sección 9, «Qué reemplazó a qué»). Las citas son `archivo:línea` del repositorio.

**Dos fuentes que se cruzaron:** (1) la lectura directa de cada `create policy`, `grant`, `revoke` y cuerpo de función en
`supabase/01` a `34`; (2) `supabase/huella_esquema.json`, que describe las 60 políticas y los permisos que resultan de
instalar los scripts en un PostgreSQL local (PGlite). Las 60 políticas del JSON coinciden con las de esta matriz
(27 tablas, 3 vistas, 48 funciones). **Ojo:** la huella viene de PGlite, no de Supabase; en Supabase puede haber
permisos extra por defecto (ver la sección 10).

---

## 1. Las cinco reglas del backend (hoja de ruta, sección 2.2)

Texto de la regla: `docs/HOJA_DE_RUTA_README.md:117-125` (repositorio privado control-entes-documentos). Al lado, lo que ya cumple la base **hoy** y lo que el backend
tiene que poner de su parte.

1. **Negar por defecto.** Un endpoint sin regla de rol explícita responde 403.
   *En la base:* toda tabla tiene RLS activado y las políticas son `to authenticated`; una tabla sin política de
   escritura no se puede escribir (ejemplo: `audit_log`, `pm_avances`). `anon` no tiene política en ninguna tabla.
   *Falta:* las funciones. Los scripts solo revocan `EXECUTE` a `anon` en unas pocas (`01_schema.sql:375` revoca a
   `anon` lo que existía en ese momento, pero **no** el permiso de `PUBLIC`). La huella (`supabase/huella_esquema.json`,
   `permisos_funciones`) muestra que funciones como `escalar_requerimiento`, `verificar_cadena_auditoria`, `current_rol`
   y los disparadores quedan ejecutables por `anon` a través de `PUBLIC`; hoy se salvan porque su cuerpo revisa el rol.
   El backend no debe apoyarse en eso: lista de permitidos explícita por endpoint.
2. **La dependencia sale de la sesión, nunca del cuerpo de la petición.**
   *En la base:* las políticas leen `current_dep()` (`01_schema.sql:81-84`) y `current_dep_name()`
   (`03_historico.sql:35-39`), que salen de `profiles` con `auth.uid()`. *Ojo:* hay **dos mecanismos distintos**:
   por **id** (`requerimientos`, `pm_*`) y por **nombre de texto** (`historico_requerimientos`, `directorio`,
   `notificaciones`: `organismo = current_dep_name()`, `03_historico.sql:44-48`, `04_directorio_notificaciones.sql:36-38`
   y `:43-45`). Los scripts 32 a 34 ya agregaron `dependencia_id` a esas tablas, pero **las políticas no se han cambiado**
   (no hay `create policy` en 32 a 34). Hasta que se cambien, el emparejamiento por nombre sigue siendo el punto frágil.
3. **El rol se verifica en el servidor en cada llamada**, no solo se oculta el botón.
   *En la base:* se verifica con `current_rol()`, y **esa función no devuelve simplemente el rol de la cuenta**
   (`27_admin_exige_codigo.sql:28-42`): al `admin` le devuelve `null` si la sesión no trae el código de dos pasos
   (`aal2`), y a `alcalde` y `control_interno` también si tienen un factor verificado y entraron sin el código. Con `null`
   las políticas no dan acceso (`null in (...)` no es verdadero). El backend debe replicar esa regla: **sin segundo
   factor no hay rol de supervisión**. Las Edge Functions ya lo hacen (`supabase/functions/gestion-cuentas/index.ts:59-62`).
4. **Una prueba automática por cada par endpoint × rol.** La matriz de la base (rol × tabla × operación) ya se prueba en
   `tests/rls.test.mjs`; la hoja de ruta la cuenta como 89 verificaciones (`docs/HOJA_DE_RUTA_README.md:121-123` (repositorio privado control-entes-documentos)) y la bitácora
   de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (repositorio privado control-entes-documentos) registra 172 en la última corrida. El backend agrega la suya encima.
   Esta matriz es la lista de casos: cada fila × cada rol no autorizado debe dar 403.
5. **Todo intento denegado se registra** (rol, endpoint, hora), sin datos personales. *En la base:* hoy no se registran
   los rechazos de RLS; `registrar_error_app` (`17_respaldos_y_monitoreo.sql:50-60`) solo guarda errores de la app, con
   tope de 20 por usuario por hora. Es trabajo nuevo del backend.

### Advertencias que el backend debe tener presentes

- **`auth.uid() is null` salta la revisión de rol en varias funciones.** Dicen «si hay sesión y el rol no sirve,
  rechazar»; **sin sesión no rechazan** (así corren desde el SQL Editor y las tareas programadas):
  `cargar_historico` (`16_carga_excel.sql:49`), `sembrar_desde_historico` (`22_fecha_colombia.sql:130`),
  `pm_revisar_avance` (`19_planes_calificacion_cgsc.sql:122`), `pm_eliminar_plan` (`:154`), `pm_importar`
  (`29_planes_importa_dependencia.sql:27`), además de los disparadores de guarda de `pm_*`
  (`28_planes_quien_hace_que.sql:77,105,123` y `31_seguimiento_daci_metas.sql:28`, que reemplazó a `28:163`). Por eso el plan del
  backend (`README.md` §9.4, líneas 434-436) exige fijar `request.jwt.claims` con el `sub` del usuario **en cada
  transacción** y usar el rol `ce_app` sin `BYPASSRLS`: si se olvida fijar el usuario, esas funciones dejan pasar.
- **`service_role` se salta RLS.** Las Edge Functions (`gestion-cuentas`, `respaldo`, `resumen-semanal`,
  `avisos-planes`) usan la llave de servidor y por eso revisan el rol a mano (sección 8). El backend nuevo no debe usarla
  para las operaciones de los usuarios.
- **Las funciones `security definer` ignoran RLS.** Lo que protege es el `if` de su cuerpo. Cada función de la sección 5
  indica dónde está ese `if`.

---

## 2. Diferencias con la tabla «Quién escribe» de la hoja de ruta

Tabla comparada: `docs/HOJA_DE_RUTA_README.md:129-137` (repositorio privado control-entes-documentos) (que a su vez dice «verificar contra las políticas reales antes de
construir»). **No se cambió ese archivo**; las diferencias quedan anotadas aquí.

| # | Fila de la hoja de ruta | Lo que dicen las políticas reales | Tipo |
|---|---|---|---|
| D1 | «Planes de mejoramiento (`pm_*`): admin, control_interno; el avance solo por función» | **Desde el script 28 (y 29 y 31) también escriben `secretario` y `enlace`**: crean planes (`28:205`), editan el que crearon mientras esté «en formulación» (`28:208-212`), crean, editan y borran hallazgos de **su** dependencia (`28:226,230,236`) y formulan sus acciones (`28:244,250,258`), y pueden importar el informe (`29:27-28`). A su vez, `control_interno` **no** puede crear ni reescribir acciones (`31:35`) ni el análisis de causa (`28:146`): solo observación, calificación y verificación DACI. Solo `pm_traslados`, `pm_prorrogas`, `pm_informes_avance` y `pm_restauraciones` quedan solo para A y C | **Diferencia** (la más importante) |
| D2 | «Requerimientos: admin y enlace (crear); cierre por función» | Crear: A y **E solo con su dependencia** (`01:358-361`). Modificar directo: **solo A** (`01:362-364`). Cierre (`cerrar_requerimiento`): **A, S y E** (no L ni C; `22:99-100`), el S/E solo si el requerimiento es de su dependencia (pero una sesión con rol nulo no se rechaza: O6). Escalar (`escalar_requerimiento`): **A, L, C y E** (no S; `19:106`) y **sin comprobar la dependencia** (ver observación O1) | Precisión |
| D3 | Falta: **Histórico** (`historico_requerimientos`) | No tiene política de escritura: solo se escribe con la función `cargar_historico`, que exige **A** con sesión (`16:49-50`). (`MODELO_DE_DATOS.md` dice «importación (service role)»; con el código actual la carga la hace el Super administrador desde la app.) | Falta en la tabla |
| D4 | Faltan otros recursos | `config` (A modifica; `01:339`), `accesos` e `informes` (cada usuario inserta **lo suyo**; `05:28,30`), `alertas_log` (solo por función), `cuentas_eventos` (solo Edge Function), `eventos_sistema` (A lee y marca revisado; cualquier sesión escribe por `registrar_error_app`), `pm_avisos`, `archivo_documentos` (incluye **subida de S/E** de sus propios documentos, `29:119-122`), los cuatro depósitos de archivos (sección 7) y las funciones RPC (sección 5) | Falta en la tabla |
| D5 | «Cuentas (`profiles`) y catálogos (`entes`, `dependencias`): admin» | Coincide para `entes` y `dependencias` (crear y modificar, sin borrar; `01:341-345`). Para `profiles`: **nadie crea ni borra por la API**; la fila nace por el disparador `handle_new_user` (`01:58-74`) y por la Edge Function `gestion-cuentas`; A solo modifica (`01:350`). Y **leen** A, L y C todas las cuentas (`05:35`, que reemplazó a `01:348`) | Precisión |
| D6 | «Directorio: admin, alcalde» | Coincide: insertar y modificar (`04:39-40`); **nadie borra** (sin permiso `DELETE`, `04:49`) | Coincide |
| D7 | «Notificaciones (bitácora): admin, alcalde, control_interno» | Coincide: solo insertar, nunca modificar ni borrar (`04:46,50`) | Coincide |
| D8 | «Tema manual y revisión de cruces: admin, alcalde, control_interno» | Coincide, e incluye **borrar** (`08:59,61` son `for all`; `08:64` da `DELETE`) | Coincide |
| D9 | «Auditoría: nadie (solo disparadores)» | Coincide: leen A, L y C (`01:368`); modificar y borrar los bloquean los disparadores (`01:218-226`) | Coincide |
| D10 | «Rol» como dato fijo de la cuenta | El rol efectivo depende de la sesión: sin código de dos pasos, `current_rol()` da `null` (ver regla 3, `27:28-42`) | Falta en la hoja |

### Observaciones sobre el comportamiento real (no son errores confirmados; para decisión de Erika y DATIC)

- **O1.** `escalar_requerimiento` no compara la dependencia del requerimiento con la del enlace (`19:103-112`):
  un enlace podría escalar el requerimiento abierto de otra dependencia. Solo registra una alerta y marca `escalado_at`.
  *Por confirmar si es intencional.*
- **O2.** Los archivos del depósito `soportes` los puede **leer cualquier rol activo**, sin importar la dependencia
  (`01:393-394`). La protección por dependencia de los PDF no existe a nivel de archivo; el backend debe aplicarla.
- **O3.** `pm_buscar_informe` devuelve a cualquier rol activo el plan que ya cargó **otra** dependencia (ejercicio y correo
  de quien lo creó; `28:345-358`). Es intencional (evita duplicados; comentario en `29:5-14`), pero es una excepción a
  «solo su dependencia».
- **O4.** `verificar_cadena_auditoria` puede llamarla cualquier rol activo (`01:257-259`); solo devuelve `ok`, `total` y
  el primer id roto, no el contenido.
- **O5.** `registrar_error_app` no revisa el rol (solo `auth.uid()`; `17:50-60`): una cuenta sin código de dos pasos puede
  registrar errores. Impacto bajo (tope de 20 por hora).
- **O6 (agregada por el agente validador, 2.ª tanda; la más seria).** `cerrar_requerimiento` **no rechaza cuando
  `current_rol()` es nulo**: la revisión es `if v_rol not in ('admin','secretario','enlace')` (`22:99`) y la de dependencia
  `if v_rol <> 'admin' and …` (`22:105`); con `v_rol` nulo ambas condiciones dan `null` y PL/pgSQL no entra al `if`. Como la
  función es `security definer`, el `update` no pasa por RLS. Comprobado en PGlite con datos inventados y `rollback`
  (prueba fuera del repositorio): una cuenta **inactiva** y un **admin sin código de dos pasos** (`aal1`) cerraron un
  requerimiento de **otra** dependencia («estado = cerrado»). Exige conocer el id (uuid) del requerimiento, que esas
  sesiones no pueden leer por RLS. *Para decisión de Erika: corregir con un script numerado nuevo
  (`coalesce(v_rol, '')`, como en `19:106`) y su prueba en `tests/rls.test.mjs`.* No se comprobó en Supabase.
- **O7 (agregada por el agente validador; por verificar con prueba).** `pm_enviar_formulacion` tiene la misma forma
  (`if not (v_rol = 'admin' or (v_rol in (...) and ...))`, `28:275`): con `v_rol` nulo la condición da `null` y no rechaza.
  No se ejecutó una prueba de extremo a extremo.

---

## 3. Tablas

Leyenda de operaciones: **R** leer · **C** crear · **M** modificar · **B** borrar. Los `GRANT` de los scripts son todos para el rol
de base `authenticated` (más `service_role` en las funciones de copia); **ningún script da permisos a `anon`**. La mayoría de las tablas
lo revocan de forma explícita (`revoke all … from anon`); en `config`, `entes`, `dependencias`, `profiles` y `requerimientos`
(`01_schema.sql:378-379`) no hay `revoke` a `anon` y solo la falta de política RLS para `anon` lo deja sin acceso (ver sección 10, punto 1).

### 3.1 Catálogos, cuentas y configuración

| Tabla | R | C | M | B | Condición y fuente |
|---|---|---|---|---|---|
| `config` | A L C S E | — | A | — | Fila única (id = 1). R: cualquier rol activo (`01:338`). M: `01:339`. Permisos: `select, update` (`01:379`) |
| `entes` | A L C S E | A | A | — | `01:340-342`; permisos `select, insert, update` (`01:378`) |
| `dependencias` | A L C S E | A | A | — | `01:343-345`; mismos permisos (`01:378`) |
| `profiles` | A L C: todas · S E: solo la suya | — (nace por disparador y por la Edge Function) | A | — | R: `05:35` (reemplazó a `01:348`: se agregó al alcalde). M: `01:350`. Permisos `select, update` (`01:379`) |

### 3.2 Módulo operativo y trazabilidad

| Tabla | R | C | M | B | Condición y fuente |
|---|---|---|---|---|---|
| `requerimientos` | A L C: todo · S E su dep. | A · E su dep. | A | — | R: `01:354-357`. C: `01:358-361`. M: `01:362-364`. El cierre y el escalamiento van por función (sección 5). Permisos `select, insert, update` (`01:378`) |
| `alertas_log` | A L C | solo por `escalar_requerimiento` | — | — | R: `01:366-367`. Permisos solo `select` (`01:373-374`) |
| `audit_log` | A L C | solo disparadores (`audit_trigger`, `01:178`) | nadie | nadie | R: `01:368-369`. Modificar y borrar los bloquean `trg_audit_immutable` y `trg_audit_immutable_trunc` (`01:218-226`). Permisos solo `select` (`01:371-372`) |
| `eventos_sistema` | A | funciones del servidor (service_role) y `registrar_error_app` | A, **solo la columna `revisado`** | — | R: `17:40`. M: `17:43`. Permisos `select, update (revisado)` (`17:46`) |
| `cuentas_eventos` | A L C | solo la Edge Function `gestion-cuentas` | — | — | R: `10:16`. Permisos solo `select` (`10:19`) |
| `accesos` | A L C: todos · S E: solo los suyos | cualquier rol activo, con `user_id` = su id | — | — | R: `05:29`. C: `05:28`. Permisos `select, insert` (`05:39`) |
| `informes` | A L C: todos · S E: solo los suyos | cualquier rol activo, con `generado_por` = su id | — | — | R: `05:31`. C: `05:30`. Permisos `select, insert` (`05:39`) |

### 3.3 Histórico, directorio y notificaciones

| Tabla | R | C | M | B | Condición y fuente |
|---|---|---|---|---|---|
| `historico_requerimientos` | A L C: todo · S E: filas cuyo `organismo` = nombre de su dependencia | solo por `cargar_historico` (A) | solo por `cargar_historico` | solo por `cargar_historico` | R: `03:44-48` (**por nombre de texto**, ver regla 2). Sin política de escritura. Permisos solo `select` (`03:50`) |
| `historico_cargas` | A L C | solo por `cargar_historico` | — | — | R: `16:26-27`. Permisos solo `select` (`16:29`) |
| `directorio` | A L C: todo · S E: su dep. (por nombre) | A L | A L | — | R: `04:36-38`. C: `04:39`. M: `04:40`. Permisos `select, insert, update` (`04:49`). Contiene el celular (dato a cifrar, P8) |
| `notificaciones` | A L C: todo · S E: su dep. (por nombre) | A L C | — | — | R: `04:43-45`. C: `04:46`. Permisos `select, insert` (`04:50`). Contiene el celular y el texto del mensaje (P8, P12) |
| `tema_manual` | A L C S E | A L C | A L C | A L C | R: `08:58`. Escritura: `08:59` (`for all`). Permisos `select, insert, update, delete` (`08:64`) |
| `cruce_revision` | A L C S E | A L C | A L C | A L C | R: `08:60`. Escritura: `08:61`. Mismos permisos (`08:64`) |

### 3.4 Planes de mejoramiento

La escritura de `pm_planes`, `pm_hallazgos` y `pm_acciones` pasó de «solo A y C» (script 13) a «quién hace qué» (script 28):
la dependencia formula, Control Interno verifica. Además de la política hay **disparadores de guarda** que limitan *qué
columnas* puede tocar cada rol; también son parte de la regla y el backend debe reproducirlos.

| Tabla | R | C | M | B | Condición y fuente |
|---|---|---|---|---|---|
| `pm_planes` | A L C: todo · S E: planes que **crearon** o donde su dep. tiene hallazgos o acciones | A C S E | A C · S E: **solo el propio** (`created_by` = su id) y solo mientras `estado = 'formulacion'` | A C | R: `28:196-202`. C: `28:205-206`. M: `28:208-213`. B: `28:214-216`. Guarda `28:73-90`: S/E no cambian el estado del plan ni el puntaje de la Contraloría; el plan que crean nace en `formulacion`. No se borra un plan con avances reportados salvo por función (`13:167`, función en `13:148-160`) |
| `pm_hallazgos` | A L C: todo · S E: los de su dep. o con acciones suyas | A C · S E con `dependencia_id` = suya | A C · S E su dep. | A C · S E su dep. y solo en `borrador` o `devuelto` | R: `28:218-223`. C: `28:226-228`. M: `28:230-234`. B: `28:236-240`. Guarda `28:96-150`: el estado de la formulación y la fecha del SIA solo cambian por funciones; S/E no tocan la evaluación de la Contraloría y no editan un hallazgo ya enviado o validado (`28:134-141`); C no toca el análisis de causa (`28:142-148`) |
| `pm_acciones` | A L C: todo · S E: las de su dep. | A · S E su dep. con hallazgo suyo en `borrador` o `devuelto`. **C: la política lo permite pero la guarda lo rechaza** | A: todo · C: solo observación, calificación, verificación DACI y dependencia · S E: su dep., hallazgo en `borrador`/`devuelto`, sin tocar observación, calificación ni DACI | A C · S E su dep. con hallazgo en `borrador`/`devuelto` | R: `13:208-211` (no se reemplazó). C: `28:244-248`. M: `28:250-256`. B: `28:258-262`. Guarda `31:22-64` (versión final de `28:157-188`). El **avance** y la `fecha_corte` solo cambian por funciones (`13:126-146`). No se borra una acción con avances (`13:148-152`, disparador `13:163`) |
| `pm_avances` | A L C: todo · S E: su dep. | solo por `pm_reportar_avance` e `pm_importar` | solo por `pm_revisar_avance` | — | R: `13:218-221`. **Sin política de escritura.** Permisos solo `select` (`13:226`) |
| `pm_traslados` | A L C | A C | A C | A C | R: `18:32-33`. Escritura: `18:35-37`. Permisos `select, insert, update, delete` (`18:39`) |
| `pm_prorrogas` | A L C | A C | A C | A C | R: `20:103-104`. Escritura: `20:106-108`. Permisos (`20:110`). La resolución va por `pm_resolver_prorroga` |
| `pm_informes_avance` | A L C | A C | A C | A C | R: `20:240-241`. Escritura: `20:243-245`. Permisos (`20:247`) |
| `pm_restauraciones` | A C | solo por `pm_restaurar` | — | — | R: `20:264-265`. Permisos solo `select` (`20:267`) |
| `pm_avisos` | A C | solo la Edge Function `avisos-planes` (service_role) | — | — (la función borra las reservas que no pudo enviar) | R: `24:36-37`. `revoke all … from anon, authenticated` y luego `select` (`24:38-39`) |

### 3.5 Archivo documental

| Tabla | R | C | M | B | Condición y fuente |
|---|---|---|---|---|---|
| `archivo_documentos` | A L C: todo · **S E: solo lo que ellos mismos subieron** | A C · S E: con `subido_por` = su id, `plan_id` informado y un plan que puedan ver | A C (solo para enviar a la papelera o restaurar; el archivo no se reemplaza, `20:209-217`) | **solo A** y solo lo que ya esté en la papelera (`eliminado_at` no nulo) | R: `20:193-194` y `29:124-125`. C: `20:196-197` y `29:119-122`. M: `20:199-202`. B: `20:204-205`. Permisos `select, insert, update, delete` (`20:207`) |

---

## 4. Vistas

Las tres vistas usan `security_invoker = true`: **se comportan con los permisos y las políticas RLS de quien consulta**,
no con los del dueño. Por eso no se pueden leer más filas de las que la tabla de origen permite.

| Vista | R | Escritura | Condición y fuente |
|---|---|---|---|
| `v_requerimientos` | A L C: todo · S E su dep. (por la RLS de `requerimientos`) | — | Definición final `22:71-86` (reemplazó a `01:124`). Permisos: solo `select` para `authenticated` (`26:13-15`, que quitó los permisos de escritura y de `anon`) |
| `v_cumplimiento_organismo` | igual que el histórico: A L C todo · S E su organismo | — | `03:54`; `grant select` (`03:76`) |
| `v_directorio_verificacion` | **sin filtro propio**: lo que dejen ver las tablas de origen. En la práctica útil para A L C (S/E ven poco o nada de `profiles`) | — | Definición final `07:52-65` (reemplazó a `06:69`); `grant select` (`07:67`). *Por verificar el resultado exacto por rol* |

---

## 5. Funciones RPC (las que llama la app con `supabase.rpc`)

Todas con `security definer`. El permiso de ejecución es para `authenticated` (y `service_role`); lo que decide es el `if`
del cuerpo. Se muestra la **versión vigente** y dónde está su revisión de rol.

| Función | Quién puede | Condición | Revisión de rol (fuente) |
|---|---|---|---|
| `cerrar_requerimiento(id, orfeo, fecha, path, hash)` | A S E (**y, por error, cualquier sesión con rol nulo**: ver O6) | S/E solo si el requerimiento es de su dep.; ORFEO de 10 a 20 dígitos; fecha no futura (hora de Colombia) ni anterior a la radicación | `22:90-123` (rol en `:99-100`); permisos `26:17-18` |
| `escalar_requerimiento(id, canal)` | A L C E | requerimiento abierto; **no compara la dependencia** (O1) | `19:103-114` (rol en `:106`); permiso `01:382` |
| `sembrar_desde_historico()` | A | crea entes, dependencias y requerimientos desde el histórico | `22:125-168` (rol en `:130-131`); permiso `12:75-76` |
| `cargar_historico(p jsonb)` | A | borra y vuelve a insertar las vigencias que se cargan | `16:34-126` (rol en `:49-50`); permiso `16:127-128` |
| `registrar_error_app(mensaje, detalle)` | cualquier sesión | tope de 20 por usuario por hora | `17:50-61`; permiso `17:62-63` |
| `verificar_cadena_auditoria()` | A L C S E (cualquier rol activo) | devuelve solo `ok`, `total`, `primer_id_roto` | `01:248-270` (rol en `:257-259`); permiso `01:383` |
| `pm_importar(p jsonb)` | A C S E | S/E: el plan queda en `formulacion`, número de informe obligatorio y no repetido, solo se importan las acciones de **su** dependencia, sin avances | Versión vigente `29:16-111` (rol en `:27-28`; reemplazó a `13:304`, `18:44`, `19:30`, `20:377`); permiso `29:113-114` |
| `pm_reportar_avance(...)` | A C: cualquier acción · S E: solo acciones de su dep. · **L no** | fecha de corte no futura; descripción de 10 o más caracteres; una sola solicitud pendiente por acción | `22:170-204` (reglas en `:182-185`); permiso `13:384` |
| `pm_revisar_avance(id, estado, obs)` | A C | solo avances en estado `reportado`; devolver exige observación | `19:116-149` (rol en `:122`); permiso `13:385` |
| `pm_eliminar_plan(id)` | A C | no si tiene avances reportados por las dependencias | `19:151-165` (rol en `:154`); permiso `13:387` |
| `pm_resolver_prorroga(...)` | A C | reglas del art. 16 (más de la mitad de la meta, tope del 30 %) | `22:206-236` (rol en `:213`); permiso `20:151` |
| `pm_papelera()` | A C | lista lo eliminado; **devuelve vacío** a otros roles | `20:300-329` (filtro de rol en la cláusula `where`); permiso `20:331` |
| `pm_restaurar(audit_id)` | A C | restaura lo eliminado en una operación | `20:334-373` (rol en `:341`); permiso `20:375` |
| `pm_enviar_formulacion(hallazgo)` | A · S E: solo la dep. responsable del hallazgo | exige método y causa raíz y al menos una acción | `28:266-292` (rol en `:275`); permiso `28:359-360` |
| `pm_revisar_formulacion(hallazgo, estado, obs)` | A C | el hallazgo debe estar `enviado`; devolver exige observación | `28:295-320` (rol en `:302-303`); permiso `28:359-360` |
| `pm_marcar_sia(plan, fecha)` | A C S E | S/E solo marcan los hallazgos validados de su dep. | `28:323-342` (rol en `:329`); permiso `28:359-360` |
| `pm_buscar_informe(contraloria, numero)` | cualquier rol activo | devuelve el plan ya cargado por cualquier dependencia (O3) | `28:345-358`; permiso `28:359-360` |

**No llamables por el usuario:** `pm_reinsertar` (`20:284-296`, se le revocó a `authenticated`) y `respaldo_lote`
(`23:12-41`, solo `service_role`; la usa la función `respaldo`).

**Ayudas de las políticas** (las llaman las propias políticas; `authenticated` necesita poder ejecutarlas):
`current_rol()` (`27:28-42`, versión vigente), `current_dep()` (`01:81-84`), `current_dep_name()` (`03:35-40`),
`hoy_colombia()` y `fecha_colombia()` (`22:59-65`, también para `anon`).
**Ayudas de la integridad del llenado de ids** (scripts 32 a 34): `dependencia_id_de`, `ente_id_de` y los tres
disparadores; se les revocó `EXECUTE` (`32:129-130`).

---

## 6. Disparadores que cambian lo que un rol «puede» hacer

La política dice quién entra; estos disparadores dicen qué columnas pueden cambiar. El backend debe reproducirlos como
reglas (no basta con repetir la política):

| Disparador | Qué impone | Fuente |
|---|---|---|
| `trg_pm_planes_rol_guard` | S/E: el plan nace `formulacion`; no cambian estado ni puntaje | `28:73-90` |
| `trg_pm_hallazgos_rol_guard` | Estado de formulación solo por funciones; S/E no editan hallazgos enviados o validados ni la evaluación de la Contraloría; C no edita el análisis de causa | `28:96-150` |
| `trg_pm_acciones_rol_guard` | C solo observación, calificación, DACI y dependencia; S/E no tocan observación, calificación ni DACI | `31:22-64` |
| `trg_pm_acciones_guard` | El avance y la fecha de corte solo cambian por funciones (marca `pm.interno`) | `13:126-146` |
| `trg_pm_calificacion_guard` | La Res. 24.043 califica cada acción solo con 0 o 2 | `20:59-70` |
| `trg_pm_acc_del`, `trg_pm_hall_del`, `trg_pm_plan_del` | No se borra lo que ya tiene avances reportados | `13:148-167` |
| `trg_dir_validar` | Validación del directorio (celular, correo, un correo y un celular por dependencia) | `07:18` (versión vigente) y `06:31` |
| `trg_firma_tema`, `trg_firma_cruce` | Quién y cuándo lo pone el servidor, no la app | `08:30-36` |
| `trg_archivo_doc_guard` | El archivo de un documento no se reemplaza | `20:209-217` |
| `trg_audit_*` | Cada cambio en las tablas auditadas queda en la cadena | `01:218-246` (disparadores `trg_audit_*` de `01_schema.sql`), y uno por tabla en los demás scripts |

---

## 7. Depósitos de archivos (Storage)

Las políticas están sobre `storage.objects`. **Fuera de los pares de la lista no hay política** (por tanto, sin permiso).

| Depósito | R | C (subir) | M (reemplazar) | B | Fuente |
|---|---|---|---|---|---|
| `soportes` (PDF de respuestas y de avances) | A L C S E (**cualquier rol activo**, O2) | A S E; además **C solo en la carpeta `pm/`** | — | — | `01:393-397`; `13:390-392` |
| `respaldos` (copias diarias) | A | solo la función `respaldo` (service_role) | — | solo la función `respaldo` | `17:21-24` |
| `archivo` (memoria documental) | A L C · **S E: solo lo que ellos subieron** | A C · S E: en la carpeta de un plan que puedan ver | — | A | `20:162-170`; `29:126-133` |
| `plantillas` (hojas membretadas Word) | cualquier rol activo | A | A | A | `30:24-36` |

---

## 8. Funciones del servidor (Edge Functions, usan `service_role` y revisan el rol a mano)

| Función | Quién puede llamarla | Fuente |
|---|---|---|
| `gestion-cuentas` | **A activo con código de dos pasos** (invitar, preparar, cambiar correo, enlace de clave, activar, desactivar) | `supabase/functions/gestion-cuentas/index.ts:59-62` |
| `respaldo` | la tarea programada con el encabezado `x-cron-clave` igual a `RESUMEN_CLAVE`, o **A activo con código** («Crear copia ahora») | `supabase/functions/respaldo/index.ts:73-82` |
| `resumen-semanal` | la tarea programada con `x-cron-clave`, o **A activo con código** (prueba a su correo); solo envía con la casilla activa | `supabase/functions/resumen-semanal/index.ts:124-135` |
| `avisos-planes` | la tarea programada con `x-cron-clave`, o **A activo con código** (solo vista previa); solo envía con la casilla activa y en día hábil | `supabase/functions/avisos-planes/index.ts:58-67` |

---

## 9. Qué reemplazó a qué (para que «mande la última»)

Revisé todos los `drop policy` y `create policy` y los `create or replace function` de `supabase/01` a `34`. Los casos en
que un script posterior cambió un permiso o una regla:

| Elemento | Versiones | Vigente |
|---|---|---|
| `current_rol()` | `01:76` → `14:14` (exige código si ya tiene el factor) → `27:28` (el admin **siempre** lo exige) | **27** |
| `profiles_read` | `01:348` → `05:35` (agrega al alcalde) | **05** |
| `pm_planes_read` | `13:186` → `28:196` (agrega los creados por la dependencia y por hallazgos) | **28** |
| `pm_planes_write` (`for all`, A C) | `13:192` → eliminada en `28:203`; reemplazada por `pm_planes_ins` (`28:205`), `_upd` (`28:208`) y `_del` (`28:214`) | **28** |
| `pm_hall_read` | `13:197` → `28:218` | **28** |
| `pm_hall_write` | `13:203` → eliminada en `28:224`; reemplazada por `pm_hall_ins/upd/del` (`28:226,230,236`) | **28** |
| `pm_acc_read` | `13:208` (no se reemplazó) | **13** |
| `pm_acc_write` | `13:213` → eliminada en `28:242`; reemplazada por `pm_acc_ins/upd/del` (`28:244,250,258`) | **28** |
| `pm_acciones_rol_guard` | `28:157` → `31:22` (agrega los campos DACI) | **31** |
| `pm_importar` | `13:304` → `18:44` → `19:30` → `20:377` → `29:16` (la dependencia también importa) | **29** |
| `escalar_requerimiento` | `01:313` → `19:103` (rechaza a quien no tiene rol: `coalesce(...)`) | **19** |
| `pm_revisar_avance`, `pm_eliminar_plan` | `13:267`, `13:364` → `19:116`, `19:151` | **19** |
| `cerrar_requerimiento`, `sembrar_desde_historico`, `pm_reportar_avance`, `pm_resolver_prorroga` | `01:275`, `12:31`, `13:230`, `20:119` → `22:90`, `22:125`, `22:170`, `22:206` (hora de Colombia) | **22** |
| `cerrar_requerimiento` (permiso) | `01:381` (más `PUBLIC` por defecto) → `26:17-18` (quita `PUBLIC` y `anon`) | **26** |
| `v_requerimientos` | `01:124` → `22:71`; permisos en `26:13-15` | **22 y 26** |
| `v_directorio_verificacion` | `06:69` → `07:52` | **07** |
| `directorio_validar` | `06:31` → `07:18` | **07** |

Los scripts **32, 33 y 34 no cambian ninguna política ni permiso** (solo agregan columnas, llaves, índices y unas
funciones de ayuda con `EXECUTE` revocado).

---

## 10. Por verificar (no se pudo comprobar solo con el repositorio)

1. **Permisos por defecto de Supabase.** Los scripts dan a `authenticated` solo lo listado arriba, pero Supabase agrega
   permisos por defecto a las tablas nuevas (CLAUDE.md, «Pendientes de seguridad», y el comentario de `26:3-6`). El script
   26 los quitó solo de `v_requerimientos`. Falta confirmar en producción que ninguna **tabla** tiene permisos de más
   (por ejemplo `delete` o `truncate`, que RLS no cubre). Se verifica con la huella de producción (`supabase/consultas/huella_esquema.sql`
   y `npm run bd:huella -- --comparar …` en `frontend/`; F4, pendiente de Erika).
2. **Permiso de `PUBLIC` en funciones** (regla 1). La lista de `huella_esquema.json` viene de PGlite; en Supabase puede
   variar. Se verifica con la misma consulta.
3. **Políticas del esquema `storage`.** La huella solo cubre el esquema `public`
   (`docs/migracion/F4_BASE_BAJO_CONTROL.md`, «Límites conocidos»): las políticas de `storage.objects` de la sección 7
   están leídas de los scripts, no de la huella.
4. **Resultado exacto de `v_directorio_verificacion` por rol** (sección 4).
5. **Que `tests/rls.test.mjs` cubra cada fila de esta matriz.** Se contó (89 en la hoja de ruta, 172 en la bitácora del
   plan), pero no se comparó una por una con esta matriz. Lo hace el agente validador o el equipo de DATIC al escribir las
   pruebas del backend (regla 4).
6. **Las Edge Functions** se leyeron en el repositorio; lo que esté **desplegado** en producción puede diferir
   (por eso `supabase/functions/` se compara con lo desplegado al actualizar, ver `CLAUDE.md`).
