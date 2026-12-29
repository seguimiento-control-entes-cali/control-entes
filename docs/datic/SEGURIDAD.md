# Seguridad · Control de Entes (expediente técnico para DATIC)

- **Para quién:** DATIC (TI de la Alcaldía de Santiago de Cali), que recibe la aplicación para revisarla y migrarla. **Estado al 16 de diciembre de 2026.**
- **Qué cubre:** autenticación, roles y permisos, políticas RLS de cada tabla, almacenamiento de archivos, llaves y
  variables de entorno, auditoría, validaciones y ataques comunes, dependencias vulnerables, avisos de seguridad de
  Supabase y Ley 1581 de 2012.
- **Cómo se lee:** cada afirmación lleva al lado el archivo de donde se tomó (líneas en el «Anexo: evidencias»). Lo que no
  se pudo comprobar dice **«por verificar»**; lo que no existe dice **«no implementado»**. Criterio del proyecto: se prefiere
  mostrar una debilidad honesta a una afirmación falsa.
- **Cómo se verificó la base:** se instaló `supabase/00_instalar_todo.sql` en un PostgreSQL real (PGlite 0.5.15, la misma
  versión de `frontend/package.json` y de `.github/workflows/pruebas.yml`), con la misma simulación de Supabase que
  `tests/rls.test.mjs`, y se consultaron `pg_policies`, `pg_class`, `pg_trigger`, `pg_proc` y `storage.buckets`.
  Resultado: 28 tablas en `public` con RLS activo, 75 políticas vigentes (62 de tablas y 13 de archivos), 4 depósitos y 55
  disparadores (54 en tablas de `public` y 1 sobre `auth.users`, `on_auth_user_created`), las cifras de
  `supabase/huella_esquema.json`. **Es lo que instalan los scripts del repositorio.** Contraste con **producción** (conteos de solo lectura del 7-dic-2026,
  `docs/datic/evidencias/produccion_conteos_2026-12-07.md`): 26 tablas, 59 políticas en `public` y 13 en `storage.objects`,
  53 funciones, 43 disparadores en tablas de `public` (el de `auth.users` no entró en ese conteo) y los mismos 4 depósitos.
  Desde el 16-dic-2026, con el script 53, producción tiene 27 tablas (`docs/backend/EJECUCION_SCRIPTS_52_53.md`).
  La diferencia es la tabla `pm_avisos` (script 24, no instalado a propósito): una tabla, su política, su disparador y sus 4
  índices. El rol `ce_app` (script 37) existe en producción y lo usa el servidor `control-entes-backend` (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9, pasos 4 y 5.2). El script 48 agrega el disparador
  `trg_profiles_activar_guard` en `profiles` (`docs/backend/SCRIPT_48.md`): el conteo de producción con ese disparador está
  **por verificar**. Que el **texto** de cada política y función sea idéntico al del repositorio también está **por verificar**
  (hallazgo AD-15).
- **Documentos relacionados (no se repiten aquí):** `docs/datic/MATRIZ_PERMISOS_ROLES.md` (qué hace cada rol, con la norma),
  `docs/datic/AUDITORIA_COMPLETA_7DIC.md` (auditoría del repositorio), `docs/LEY_1581_README.md` (agenda de datos
  personales), `docs/RESPALDOS.md` (copias), `SECURITY.md` (cómo reportar una vulnerabilidad). La arquitectura y el modelo
  de datos van en `ARQUITECTURA.md` y `MODELO_DE_DATOS.md` de esta misma carpeta. El antiguo `docs/SEGURIDAD.md` queda como
  resumen; este documento lo amplía y lo reemplaza para DATIC.

---

## 0. Resumen en una página

| Tema                           | Estado                                                | En una frase                                                                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inicio de sesión               | **Cubierto**                                          | Supabase Auth con correo y contraseña; código de dos pasos (TOTP) obligatorio para el Super administrador en la base (§1).                                                                                                                                                         |
| Permisos por rol y dependencia | **Cubierto (técnico)**                                | RLS en todas las tablas (29 en el repositorio, 28 en producción); las funciones del negocio revisan el rol dentro; pruebas rol por rol en PostgreSQL real en cada cambio (§2, §3).                                                                                          |
| Archivos (PDF)                 | **Cubierto**                                          | Depósitos privados con tipo y tamaño limitados y URL firmadas de 2 a 5 minutos. Cada cuenta lee solo los PDF de su dependencia (S-1, script 46); una ruta ajena pasada a `cerrar_requerimiento` o `pm_reportar_avance` se rechaza (script 47) (§4.3).                              |
| Secretos                       | **Cubierto**                                          | Solo la clave publicable en el código; la construcción y el backend se niegan a usar claves de servicio (§5).                                                                                                                                                                      |
| Auditoría                      | **Cubierto, con límites**                             | Bitácora encadenada SHA-256 que no se puede editar ni borrar. Cambios de `config` (script 52) y registro de descargas (script 53, función `registrar_descarga`) aplicados en la base de prueba y en producción. La 3.0 la llama antes de cada descarga (§6). |
| Inyección SQL, XSS, CSRF       | **Cubierto (3.0) · Parcial (2.6.2)**                  | Consultas parametrizadas; React escapa el texto; token Bearer, no cookies (§7).                                                                                                                                                                                                    |
| Cabeceras y CSP                | **No implementado**                                   | Ni CSP ni cabeceras de seguridad en las apps publicadas (§7.6).                                                                                                                                                                                                                    |
| Fuerza bruta                   | **Cubierto por Supabase Auth, sin bloqueo de cuenta** | Supabase limita por dirección IP el inicio de sesión (150 cada 5 min), la verificación del código de dos pasos (15 por minuto) y los correos; no documenta bloqueo de cuentas. El backend no recibe contraseñas (§7.7).                                                            |
| Dependencias                   | **0 vulnerabilidades en lo que llega al usuario**     | `npm audit --omit=dev`: 0 y 0 (pdf.js 3.11.174 de `vendor/`, fuera de npm, tiene la CVE-2024-4367 mitigada, §7.2). Completo (incluye herramientas de desarrollo): 0 altas y 0 críticas; solo moderadas en herramientas de desarrollo (§8).                                         |
| Avisos de Supabase             | **54 avisos, todos de nivel WARN**                    | Ninguno ERROR; el más importante: protección de contraseñas filtradas apagada (§9).                                                                                                                                                                                                |
| Ley 1581                       | **Parcial**                                           | Enmascarado en pantalla y celular oculto en la auditoría nueva; aviso de privacidad construido en la 3.0 con correo provisional; faltan política, canal de titulares, retención y cifrado del celular (§10).                                                                                                                   |

**Hallazgos de seguridad** (S-1 a S-5):

- **S-1 · Alta · corregido.** La política `soportes_read` dejaba leer **todo** el depósito `soportes` a cualquier sesión con
  rol (`supabase/01_schema.sql`): un secretario o enlace podía listar y descargar los PDF de respuesta de otras
  dependencias y los soportes de avances de planes (§4.3). Lo corrige el **script 46**
  (`supabase/46_soportes_por_dependencia.sql`, 5/5 verificaciones en prueba y producción). El riesgo residual (ruta ajena en
  `cerrar_requerimiento` y `pm_reportar_avance`) lo corrige el **script 47** (6/6 verificaciones); por verificar en la app
  con un cierre real.
- **S-2 · Alta · cerrado de raíz.** El registro público de Supabase Auth estaba **abierto** (`disable_signup: false`,
  `mailer_autoconfirm: false`) y toda cuenta nueva con correo `@cali.gov.co` nacía **activa** como `enlace`, sin invitación
  (§1.6). Ninguna cuenta activa de producción nació del registro público. Cierre en dos capas: (1) **registro público
  apagado** en prueba y producción (`disable_signup: true`; un intento responde HTTP 422 `signup_disabled`); (2) **script
  45** (`supabase/45_cuentas_nuevas_inactivas.sql`, 8/8 verificaciones): toda cuenta nueva nace **inactiva** y sin rol hasta
  que el Super administrador la active. Las cuentas se crean **solo por invitación** desde Gestión de cuentas.
- **S-3 · Media · corregido.** Los cambios de configuración (correo disciplinario, umbral del semáforo, casillas de activación)
  y las descargas no quedaban en la bitácora. El **script 52** (`supabase/52_auditoria_configuracion.sql`)
  audita cada cambio de ajuste de `config` y el **script 53** (`supabase/53_registro_descargas.sql`) crea el registro
  auditado de descargas (§6.2, §6.4). Están aplicados en `control-entes-prueba` y en producción, y la 3.0 llama a
  `registrar_descarga` antes de cada descarga (`frontend/src/datos/supabase/index.ts`).
- **S-4 · Baja.** `.gitignore` ignora `.env` (`.gitignore`) pero no `frontend/.env.local`, que es justamente el archivo
  que `frontend/.env.example` pide crear (comprobado con `git check-ignore`). Hoy solo tendría la clave publicable.
- **S-5 · Baja.** `scripts/build.mjs` (2.6.2) rechaza `service_role` pero no el prefijo `sb_secret_` de las claves
  secretas nuevas; la 3.0 y el backend sí lo rechazan (`frontend/src/config/entorno.ts`; `backend/src/control_entes/core/config.py`).

---

## 1. Autenticación

### 1.1 Método

- **Proveedor:** Supabase Auth (GoTrue), con correo y contraseña. La 3.0 llama a `sb.auth.signInWithPassword`
  (`frontend/src/datos/supabase/index.ts`); la 2.6.2 igual. No hay inicio de sesión con
  redes sociales ni con el directorio activo de la Alcaldía (búsqueda de `signInWithOAuth`/`signInWithSSO` en `frontend/src`
  y `src/js`: sin resultados). **Integración con el directorio activo: no implementada.**
- **Registro:** ninguna de las dos apps tiene pantalla de registro (búsqueda de `signUp` en `frontend/src` y `src/js`: sin
  resultados). Las cuentas se crean por invitación desde la función `gestion-cuentas` (§1.5). El registro directo por la
  API está **cerrado** (S-2, §1.6).
- **La app no guarda contraseñas:** `profiles` no tiene columna de clave (`supabase/01_schema.sql`); las maneja
  Supabase Auth, que guarda solo la huella **bcrypt** con sal en `auth.users.encrypted_password` (fuente externa:
  documentación oficial de Supabase, https://supabase.com/docs/guides/auth/password-security; no está en el repositorio).

### 1.2 Sesiones

- El cliente se crea con `persistSession: true` y `autoRefreshToken: true` (3.0: `frontend/src/datos/supabase/index.ts`;
  2.6.2: `src/js/21-arranque.js`). Sin un almacenamiento propio, la librería guarda la sesión en el `localStorage` del
  navegador (`@supabase/auth-js` 2.118.0, `dist/main/GoTrueClient.js`, clave por defecto `supabase.auth.token`,
  `dist/main/lib/constants.js`).
- Cada petición a la base y a las funciones va con el token en la cabecera `Authorization: Bearer` (lo leen las funciones
  en `supabase/functions/gestion-cuentas/index.ts` y el backend en `backend/src/control_entes/core/permisos.py`).
  **No se usan cookies** (búsqueda de `cookie` en `frontend/src` y `src/js`: sin resultados).
- **Duración del token y de la sesión:** la del token es configuración del panel de Supabase, **por verificar**. Las sesiones
  no tienen fecha de cierre en el servidor: las cierra la app. Un límite de duración en Supabase Auth depende del plan
  (**por verificar**) y se define con DATIC.
- **Cierre por inactividad (3.0):** a los 30 minutos sin actividad en ninguna pestaña, con aviso 2 minutos antes
  (`frontend/src/config/sesion.ts`, `frontend/src/app/inactividad.tsx`). También al reabrir el navegador o despertar el equipo, y
  sin conexión. Cierra solo la sesión de ese equipo. Detalle y límites: `docs/datic/CIERRE_POR_INACTIVIDAD.md`.
- **Consecuencia:** como la sesión vive en `localStorage`, un fallo de XSS permitiría leer el token. Por eso importan §7.2
  (XSS) y §7.6 (CSP, no implementada).

### 1.3 Código de verificación en dos pasos (MFA)

- **Tipo:** TOTP (aplicación de autenticación). Alta: `sb.auth.mfa.enroll({ factorType: 'totp' })`
  (`frontend/src/datos/supabase/index.ts`); verificación al entrar: `challengeAndVerify`; nivel de la sesión: `getAuthenticatorAssuranceLevel`.
- **Lo exige la base, no solo la pantalla** (script 27): `current_rol` devuelve nulo para el Super administrador si la
  sesión no es `aal2`, tenga o no el código activado; para Alcalde y Control Interno, solo si ya lo activaron
  (`supabase/27_admin_exige_codigo.sql`). Una sesión sin rol no puede nada (script 36,
  `supabase/36_rol_nulo_niega.sql`). Las funciones `gestion-cuentas` y `respaldo` repiten la regla.
- **Por rol** (`frontend/src/dominio/seguridad.ts`): obligatoria para el Super administrador; recomendada para Alcalde
  y Control Interno; opcional para secretario y enlace. Hacerla obligatoria para más roles es el punto P14, «pendiente de
  decisión».

### 1.4 Contraseñas

- **Regla de la app:** mínimo 10 caracteres, con letras y números (3.0: `frontend/src/dominio/seguridad.ts`; 2.6.2:
  `src/js/08-vistas-catalogos-y-seguridad.js`). ASVS pide 12; la responsable decidió dejarla en 10 y ajustarla si la política
  de DATIC lo exige.
- **Límite:** esa regla la aplica la **pantalla**. El mínimo configurado en Supabase Auth está **por verificar**
  (`docs/datic/DOCUMENTO_DATIC.md`): quien cambie su contraseña llamando directo a la API podría usar una más corta.
- **Contraseñas filtradas:** la protección de Supabase contra contraseñas conocidas (HaveIBeenPwned) está **apagada en
  producción** (aviso `auth_leaked_password_protection`, `docs/datic/evidencias/advisors_seguridad_produccion_2026-12-07.md`,
  punto 5). Según la documentación oficial de Supabase («Leaked password protection is available on the Pro Plan and
  above», https://supabase.com/docs/guides/auth/password-security), **en el plan gratuito actual no se puede activar**: depende de la decisión
  del plan con DATIC (hallazgo F-1). Activarla, si se cambia de plan, es configuración de autenticación y requiere la
  aprobación de la responsable.
- **Cambio de contraseña:** desde «Mi cuenta» (`sb.auth.updateUser`, `frontend/src/datos/supabase/index.ts`).

### 1.5 Recuperación de contraseña e invitaciones

- **Recuperación:** «¿Olvidaste tu contraseña?» llama a `resetPasswordForEmail` con la dirección de regreso de la app
  (`frontend/src/datos/supabase/index.ts`); el enlace del correo se canjea con `verifyOtp` y la persona define
  la nueva contraseña.
- **Invitaciones y cuentas** (función `supabase/functions/gestion-cuentas/index.ts`):
  - Solo la atiende un Super administrador activo con sesión `aal2`; si no, 401 o 403.
  - Solo correos `@cali.gov.co` y nombre completo; roles de una lista cerrada.
  - `invitar`: `inviteUserByEmail` con regreso a `SITIO_URL`; la persona define su propia contraseña.
  - `preparar`: crea la cuenta **bloqueada** (`ban_duration: '876000h'`) con una contraseña aleatoria que nadie conoce
    (`claveAleatoria`).
  - Cambio de titular de una dependencia: el correo pasa al nuevo titular y la contraseña anterior se reemplaza por una
    aleatoria.
  - Activar o desactivar: bloquea o desbloquea en Auth.
  - Cada acción queda en `cuentas_eventos`, tabla auditada (`supabase/10_cuentas.sql`).
- `SITIO_URL` de producción apunta a la dirección `/v3/`.

### 1.6 Creación automática del perfil (hallazgo S-2)

- Un disparador en `auth.users` (`on_auth_user_created`) crea el perfil de toda cuenta nueva con rol `enlace` y la deja
  **siempre inactiva** (script 45, `supabase/45_cuentas_nuevas_inactivas.sql`). Antes del 45 la dejaba activa si el correo
  terminaba en `@cali.gov.co` (`supabase/01_schema.sql`).
- **Registro público cerrado** en prueba y en producción: Authentication → Sign In / Providers → «Allow new users to sign up»
  **apagado**; lo demás igual (confirmar el correo encendido; vinculación manual e ingreso anónimo apagados).
  `/auth/v1/settings` devuelve `disable_signup: true` y un intento de registro con un correo ficticio responde **HTTP 422
  `signup_disabled`**. La invitación desde el panel de Supabase sigue funcionando (probado en prueba: la cuenta invitada
  queda con `invited_at` y el perfil **inactivo**). Volver atrás: encender la misma opción. Las cuentas se crean **solo por
  invitación** desde Gestión de cuentas. Que «invitar» y «preparar» funcionen con el registro cerrado: **por verificar** en
  prueba.
- **Una cuenta inactiva** solo ve su propio perfil (`profiles_read`, `supabase/05_actividad_informes.sql`). De los 32 perfiles
  de producción, 4 están activos y **ninguno nació del registro público** (`docs/datic/evidencias/produccion_conteos_2026-12-07.md`);
  dos de las activas se crearon sin invitación, las creó la responsable del proyecto.
- **Defensa en profundidad:** (1) el script 45; (2) la guarda de `gestion-cuentas` (L-53): antes de activar o preparar una
  cuenta que no nació por invitación ni la creó la función, le pone una contraseña aleatoria, le quita los factores de dos
  pasos y envía el enlace para que el titular defina la suya (`supabase/functions/gestion-cuentas/index.ts`; regla en
  `gestion-cuentas/reglas.js`); (3) el **script 48**: una cuenta inactiva solo pasa a activa por la acción «activar» de
  `gestion-cuentas` (que usa `service_role`) o desde el SQL Editor; un cambio directo por la API con la sesión de un usuario
  responde 42501 (`supabase/48_activar_solo_por_funcion.sql`; `docs/backend/SCRIPT_48.md`), 6/6 verificaciones. La 3.0 ya
  activa por la función (`frontend/src/dominio/cuentas.ts`). Por verificar en la app con un caso real: «Activar» en Gestión
  de cuentas y en «Otras cuentas». Procedimiento de revisión de cuentas: `GOBIERNO_Y_OPERACION.md` §6.

---

## 2. Roles y matriz de permisos

### 2.1 Roles

Cinco roles de usuario, fijados por una restricción de la columna `profiles.rol` (`supabase/01_schema.sql`):
`admin` (Super administrador), `alcalde` (Alcalde / Despacho), `control_interno`, `secretario` y `enlace`. «Su dependencia»
es la de la cuenta (`current_dep`, `supabase/01_schema.sql`). El rol `ce_app` del script 37 no es de usuario: es la
conexión técnica del backend, sin permisos propios. Existe en `control-entes-prueba` (16/16 verificaciones; ninguna
función `security definer` le queda ejecutable, `docs/backend/VALIDACION_SCRIPT_37.md` §9) y en **producción**, donde el
script 37 se ejecutó con la aprobación expresa de la responsable: sin poderes especiales y solo miembro de
`authenticated`; su contraseña vive solo en el entorno del servidor `control-entes-backend`
(`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9, pasos 4 y 5.2). El riesgo de `pg_net` (§9.5) sigue abierto para la
decisión de DATIC. La pantalla solo decide qué se
muestra; la seguridad real la da la base.

### 2.2 Qué ve y qué hace cada rol, por módulo (resumen)

Detalle acción por acción, con su fuente y el contraste con la norma: `docs/datic/MATRIZ_PERMISOS_ROLES.md` §3.

| Módulo                                  | Super administrador                                            | Alcalde         | Control Interno                                                          | Secretario                                  | Enlace                                |
| --------------------------------------- | -------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------ | ------------------------------------------- | ------------------------------------- |
| Requerimientos                          | Ve todo; registra, corrige y cierra (cualquier dependencia)    | Ve todo; escala | Ve todo; escala                                                          | Ve y cierra lo suyo                         | Ve, registra, cierra y escala lo suyo |
| Histórico, cumplimiento, tableros       | Todo                                                           | Todo            | Todo                                                                     | Su dependencia (histórico)                  | Su dependencia (histórico)            |
| Directorio y notificaciones             | Edita; notifica                                                | Edita; notifica | Ve; notifica                                                             | Ve lo suyo                                  | Ve lo suyo                            |
| Planes de mejoramiento                  | Administra; respaldo de Control Interno; no formula ni reporta | Solo ve         | Valida, califica, registra prórrogas y evaluación; no formula ni reporta | Formula, envía y reporta avances de lo suyo | Igual que secretario                  |
| Auditoría y actividad                   | Ve                                                             | Ve              | Ve                                                                       | Solo su actividad                           | Solo su actividad                     |
| Cuentas, configuración, copias, eventos | Únicamente él                                                  | No              | No                                                                       | No                                          | No                                    |

### 2.3 Cambios de los scripts 39, 40, 41, 44, 48, 43 y 51 (todos ejecutados en producción)

| Script  | Qué cambió en permisos                                                                                                                                                                                                                              | Fuente                                                                                                         | En producción                   |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| 39      | El requerimiento solo se cierra con `cerrar_requerimiento` (PDF y huella obligatorios); Control Interno ya no sube soportes de avances; corrige `pm_resolver_prorroga`                                                                              | `supabase/39_alinear_permisos_planes.sql`                                                                      | Ejecutado, 16/16                |
| 40      | Solo la dependencia formula causa y acciones y reporta avances; nadie valida lo que él mismo envió; el plan solo se suscribe con todo validado                                                                                                      | `supabase/40_suscribir_y_autovalidacion.sql`                                                                   | Ejecutado, 12/12                |
| 41      | No cambia permisos: la auditoría deja de guardar el celular en claro                                                                                                                                                                                | `supabase/41_auditoria_oculta_celular.sql`                                                                     | Ejecutado, 6/6                  |
| 44      | **B11 cerrada:** prórrogas solo por sus funciones (disparador `trg_pm_prorrogas_guard`). **B12 cerrada:** el enlace solo escala requerimientos de su dependencia                                                                                    | `supabase/44_prorrogas_y_escalar.sql`                                                                          | Ejecutado, 8/8                  |
| 48      | Una cuenta inactiva solo se activa por la acción «activar» de `gestion-cuentas` (o el SQL Editor); un cambio directo por la API con sesión de usuario, aunque sea del Super administrador, se rechaza (42501; en la app real, por verificar)        | `supabase/48_activar_solo_por_funcion.sql`; `docs/backend/SCRIPT_48.md`                                        | Ejecutado, 6/6 (`SCRIPT_48.md`) |
| 43 y 51 | Registrar la suscripción con quién firmó; en PM_01, dos firmas (representante legal y ordenador del gasto) y el PDF firmado que solo carga la dependencia (o el admin de respaldo); Control Interno registra y nadie registra lo que él mismo cargó | `supabase/43_registrar_suscripcion.sql`; `supabase/51_suscripcion_dos_firmas.sql`; `docs/backend/SCRIPT_51.md` | Ejecutado, 8/8 y 10/10          |

En la matriz (`MATRIZ_PERMISOS_ROLES.md`) las brechas B11 y B12 están corregidas por
este script. La brecha principal B1 (`MATRIZ_PERMISOS_ROLES.md`: Control Interno «aprobaba y suscribía» sin dejar
quién firmó) está **cerrada** con los scripts **43** (nombre y cargo del representante legal) y **51** (dos
firmas del PM_01 y PDF firmado que carga la dependencia; Control Interno solo **registra** y quien cargó el PDF no registra,
`supabase/51_suscripcion_dos_firmas.sql`), ejecutados en prueba y producción. Siguen abiertas las demás brechas normativas de B2 a B10.

---

## 3. Políticas RLS de cada tabla

**Regla general.** Todas las políticas son para el rol `authenticated`; **ninguna es para `anon`** (consulta de
`pg_policies`). Una sesión sin rol (`current_rol` nulo: cuenta inactiva o Super administrador sin código) no entra en
ninguna condición. Lo que no tiene política está negado. «Supervisión» = admin, alcalde y control_interno. «Su
dependencia» = `dependencia_id = current_dep()` (o el nombre, `organismo = current_dep_name()`, en tablas con texto).
Fuente de verdad: `supabase/00_instalar_todo.sql` (se cita el script de origen de cada política).

| Tabla                                 | Leer                                                               | Crear                                                                                                                            | Cambiar                                                                                                      | Borrar                                                      | Fuente                                                                             |
| ------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `requerimientos`                      | Supervisión todo; secretario y enlace su dependencia               | admin; enlace en su dependencia (nace abierto)                                                                                   | Solo admin (estado, ORFEO, fecha de cierre y soporte solo por `cerrar_requerimiento`)                        | Nadie                                                       | `01_schema.sql`; guarda `supabase/39_*.sql`                                        |
| `alertas_log`                         | Supervisión                                                        | Solo por `escalar_requerimiento`                                                                                                 | Nadie                                                                                                        | Nadie                                                       | `01_schema.sql`; `supabase/44_*.sql`                                               |
| `audit_log`                           | Supervisión                                                        | Solo los disparadores                                                                                                            | Nadie (bloqueado)                                                                                            | Nadie (bloqueado)                                           | `01_schema.sql`                                                                    |
| `profiles`                            | Su propio perfil; supervisión todos                                | Solo el disparador de alta                                                                                                       | Solo admin                                                                                                   | Nadie                                                       | `05_actividad_informes.sql`; `01_schema.sql`                                       |
| `config`                              | Toda sesión con rol                                                | — (una sola fila)                                                                                                                | Solo admin                                                                                                   | Nadie                                                       | `01_schema.sql`                                                                    |
| `entes`, `dependencias`               | Toda sesión con rol                                                | Solo admin                                                                                                                       | Solo admin                                                                                                   | Nadie                                                       | `01_schema.sql`                                                                    |
| `historico_requerimientos`            | Supervisión todo; secretario y enlace su dependencia               | Solo por `cargar_historico` (admin)                                                                                              | Nadie                                                                                                        | Nadie (la carga reemplaza)                                  | `03_historico.sql`; `16_carga_excel.sql`                                           |
| `historico_cargas`                    | Supervisión                                                        | Por la carga                                                                                                                     | Nadie                                                                                                        | Nadie                                                       | `16_carga_excel.sql`                                                               |
| `directorio`                          | Supervisión todo; secretario y enlace su dependencia               | admin y alcalde                                                                                                                  | admin y alcalde                                                                                              | Nadie                                                       | `04_directorio_notificaciones.sql`                                                 |
| `notificaciones`                      | Supervisión todo; secretario y enlace su dependencia               | Supervisión                                                                                                                      | Nadie                                                                                                        | Nadie                                                       | `supabase/04_*.sql`                                                                |
| `accesos`                             | Supervisión todo; cada uno los suyos                               | Cada uno, solo con su propio id                                                                                                  | Nadie                                                                                                        | Nadie                                                       | `05_actividad_informes.sql`                                                        |
| `informes`                            | Supervisión todo; cada uno los suyos                               | Cada uno, solo con su propio id                                                                                                  | Nadie                                                                                                        | Nadie                                                       | `supabase/05_*.sql`                                                                |
| `cuentas_eventos`                     | Supervisión                                                        | Solo la función `gestion-cuentas`                                                                                                | Nadie                                                                                                        | Nadie                                                       | `10_cuentas.sql`                                                                   |
| `cruce_revision`, `tema_manual`       | Toda sesión con rol                                                | Supervisión (la firma la pone el servidor)                                                                                       | Supervisión                                                                                                  | Supervisión                                                 | `08_cruces_temas.sql`; disparador `firmar_decision`                                |
| `eventos_sistema`                     | Solo admin                                                         | Funciones del servidor y `registrar_error_app` (20 por hora)                                                                     | admin (marcar revisado)                                                                                      | Nadie                                                       | `17_respaldos_y_monitoreo.sql`                                                     |
| `pm_planes`                           | Supervisión todo; dependencia los que creó o donde tiene hallazgos | admin y control interno                                                                                                          | admin y control interno (suscribir exige todo validado)                                                      | admin y control interno (no si hay avances de dependencias) | `28_planes_quien_hace_que.sql`; `supabase/39_*.sql`; `supabase/40_*.sql`           |
| `pm_hallazgos`                        | Supervisión todo; dependencia lo suyo                              | admin y control interno                                                                                                          | Según columnas: la dependencia formula; control interno valida (disparador)                                  | admin y control interno                                     | `supabase/28_*.sql`; `supabase/39_*.sql`; `supabase/40_*.sql`                      |
| `pm_acciones`                         | Supervisión todo; dependencia lo suyo                              | Dependencia en formulación (admin y control interno solo pasan la política; el disparador les niega las columnas de formulación) | Según columnas (disparador)                                                                                  | admin; dependencia en borrador o devuelto                   | `supabase/13_*.sql`; `supabase/28_*.sql`; `supabase/39_*.sql`; `supabase/40_*.sql` |
| `pm_avances`                          | Supervisión todo; dependencia lo suyo                              | Solo por `pm_reportar_avance` (dependencia)                                                                                      | Solo por `pm_revisar_avance`                                                                                 | Nadie directo                                               | `supabase/13_*.sql`; `supabase/40_*.sql`                                           |
| `pm_prorrogas`                        | Supervisión                                                        | admin y control interno, solo «solicitada»                                                                                       | Solo radicado, fecha y observaciones mientras está «solicitada»; la decisión solo por `pm_resolver_prorroga` | Solo «solicitada», por control interno o quien la registró  | `20_norma_cgsc_y_memoria.sql`; `supabase/44_*.sql`                                 |
| `pm_traslados`                        | Supervisión                                                        | admin y control interno                                                                                                          | admin y control interno                                                                                      | admin y control interno                                     | `18_planes_pdf_y_traslados.sql`                                                    |
| `pm_informes_avance`                  | Supervisión                                                        | admin y control interno                                                                                                          | admin y control interno                                                                                      | admin y control interno                                     | `supabase/20_*.sql`                                                                |
| `pm_restauraciones`                   | admin y control interno                                            | Solo por `pm_restaurar`                                                                                                          | Nadie                                                                                                        | Nadie                                                       | `supabase/20_*.sql`                                                                |
| `archivo_documentos`                  | Supervisión todo; dependencia solo lo que ella subió               | admin y control interno; dependencia en un plan existente                                                                        | admin y control interno (papelera)                                                                           | Solo admin, y solo lo que está en la papelera               | `supabase/20_*.sql`; `29_planes_importa_dependencia.sql`                           |
| `pm_avisos` (no existe en producción) | admin y control interno                                            | Función `avisos-planes`                                                                                                          | Nadie                                                                                                        | Nadie                                                       | `24_avisos_planes.sql`                                                             |

**Vistas.** Las tres vistas (`v_requerimientos`, `v_cumplimiento_organismo`, `v_directorio_verificacion`) se crean con
`security_invoker = true` (`22_fecha_colombia.sql`, `03_historico.sql`, `07_correo_institucional.sql`): aplican la
RLS de quien consulta. En la base instalada, `authenticated` solo tiene `SELECT` sobre ellas (consulta de
`information_schema.table_privileges`). Los permisos sobrantes de `anon` se quitaron con los scripts 26 y 54: la sesión anónima no tiene permisos sobre ninguna tabla, vista ni secuencia, y `authenticated` solo conserva SELECT, INSERT, UPDATE y DELETE donde corresponde.

**Funciones del negocio.** Las escrituras sensibles (cerrar, escalar, reportar y revisar avances, enviar y revisar
formulaciones, resolver prórrogas, importar, restaurar, cargar el histórico) son funciones `security definer` con
`search_path = public` que revisan el rol y la dependencia dentro (lista en §9.3). La protección contra rol nulo la agregó
el script 36 (`36_rol_nulo_niega.sql`).

**Pruebas.** Estas reglas se prueban rol por rol en PostgreSQL real en cada cambio: `tests/rls.test.mjs`,
`permisos-sobrantes`, `rol-nulo-niega`, `permisos-planes-39-40`, `prorrogas-escalar-44` y `auditoria-oculta-celular`
(`tests/ejecutar-pruebas.cjs`); detalle en `docs/datic/CALIDAD_Y_PRUEBAS.md`.

---

## 4. Archivos (Supabase Storage)

### 4.1 Depósitos

Los cuatro son **privados** (`public = false`) y limitan tipo y tamaño (tabla `storage.buckets` de la base instalada):

| Depósito     | Qué guarda                                                         | Tipos permitidos      | Tamaño máximo | Fuente                         |
| ------------ | ------------------------------------------------------------------ | --------------------- | ------------- | ------------------------------ |
| `soportes`   | PDF de respuesta de requerimientos y soportes de avances de planes | PDF                   | 10 MB         | `01_schema.sql`                |
| `archivo`    | Archivo documental de planes                                       | PDF, Excel, Word, CSV | 50 MB         | `20_norma_cgsc_y_memoria.sql`  |
| `respaldos`  | Copias de seguridad diarias (`.json.gz`)                           | gzip, JSON            | 50 MB         | `17_respaldos_y_monitoreo.sql` |
| `plantillas` | Hojas membretadas para «Proyectar respuesta»                       | Word (.docx)          | 5 MB          | `30_proyectar_respuesta.sql`   |

### 4.2 Políticas de los archivos

| Depósito     | Leer                                                                                        | Subir                                                                      | Reemplazar o borrar                  | Fuente                                                         |
| ------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------- |
| `soportes`   | Admin todo; los demás, el PDF de un registro que ven o que subieron (script 46; antes, S-1) | admin, secretario y enlace (cualquier ruta)                                | Nadie (no hay política)              | `01_schema.sql`; `soportes_ins_pm` cerrada `supabase/39_*.sql` |
| `archivo`    | Supervisión; la dependencia solo lo que ella subió                                          | admin y control interno; la dependencia en la carpeta de un plan existente | Borrar solo admin                    | `supabase/20_*.sql`; `supabase/29_*.sql`                       |
| `respaldos`  | Solo admin                                                                                  | Solo la función `respaldo` (clave de servicio)                             | La función borra las que pasan de 14 | `supabase/17_*.sql`; `functions/respaldo/index.ts`             |
| `plantillas` | Toda sesión con rol                                                                         | Solo admin                                                                 | Solo admin                           | `supabase/30_*.sql`                                            |

### 4.3 Hallazgo S-1: soportes visibles para cualquier dependencia (corregido)

- **Estado:** corregido con el script 46 (`supabase/46_soportes_por_dependencia.sql`, `alter policy` en),
  ejecutado en `control-entes-prueba` y en producción con 5/5 verificaciones en
  verdadero. Ahora un objeto de `soportes` lo lee: el Super administrador; quien puede
  ver el requerimiento o el avance al que pertenece (la condición hereda la RLS de esas tablas); o quien lo subió
  (`supabase/46_*.sql`). Comprobación en prueba, con 4 cuentas ficticias dentro de una transacción deshecha: el administrador vio 2
  PDF, el enlace de la dependencia 1 solo el de su requerimiento, el de la dependencia 2 solo el suyo y una cuenta inactiva
  ninguno. En producción, simulación de solo lectura con las cuentas activas: el único PDF lo ven el administrador y
  Control Interno; el enlace y el secretario de otras dependencias, no. Storage sí llena el dueño (`owner`) de los objetos
  subidos con sesión (informe en `docs/backend/VALIDACION_SCRIPT_46.md`).
- **Riesgo residual (medio; corregido con el 47):** hasta el 47, `cerrar_requerimiento` y `pm_reportar_avance` aceptaban cualquier ruta en `p_path`. Quien
  conozca la ruta exacta de un PDF ajeno (ya no la puede listar; incluye la hora en milisegundos) podría colgarlo de un
  registro suyo y leerlo. Reproducido en PGlite; arreglo: **script 47** (exigir que el objeto
  exista, sea de quien llama, no esté ya en otro registro y tenga el formato esperado)
  (`docs/backend/VALIDACION_SCRIPT_46.md` §5; `LIMITACIONES_Y_PENDIENTES.md` L-02). **Corregido:** el 47 se ejecutó en prueba y producción con 6/6 verificaciones; en prueba, un PDF ajeno, inexistente, fuera
  de formato o reutilizado se rechazó y el propio cerró (`docs/backend/VALIDACION_SCRIPT_47.md`).
- **Cómo era antes:** la política de lectura solo pedía un rol: `bucket_id = 'soportes' and public.current_rol is not null`
  (`01_schema.sql`).
- Las rutas son previsibles: `<vigencia>/<radicado>_<hora>.pdf` (`frontend/src/dominio/requerimientos.ts`) y
  `pm/<plan>/<acción>_<hora>.pdf`; además, con permiso de lectura se puede
  **listar** el depósito.
- **Prueba (PGlite, datos ficticios):** un secretario de otra dependencia vio en `storage.objects` los dos PDF de
  prueba (uno de requerimiento y uno de avance). La simulación de `storage` es la de `tests/rls.test.mjs`; el
  comportamiento exacto de la API de Storage de Supabase con esta política: **por verificar** en `control-entes-prueba`.
- La pantalla no ofrecía ver PDF ajenos (la RLS de `requerimientos` oculta el registro), pero alguien que usara la API sí
  podía. La corrección hecha (script 46) es la que se proponía aquí: la lectura exige que la ruta pertenezca a un
  requerimiento o avance que la persona puede ver, bajo su propia RLS.
- Relacionado (Baja): `soportes_ins` deja subir a cualquier ruta del depósito (`01_schema.sql`) y
  `archivo_subir_dep` a la carpeta de **cualquier** plan existente, no solo de los suyos. No se puede
  sobrescribir (no hay política de actualización y la app sube con `upsert: false`, `index.ts`).

### 4.4 URL firmadas y descargas

- PDF de soporte: URL firmada de **300 s** (3.0: `frontend/src/datos/supabase/index.ts`; 2.6.2:
  `src/js/04-capa-de-datos.js`). Copias de seguridad: **120 s** (`index.ts`). Archivo documental: descarga
  directa con la sesión.
- **Registro de descargas:** función `registrar_descarga(deposito, ruta)` del script 53 (§6.4). La 3.0 la llama
  antes de entregar cada archivo; si el registro falla, no lo entrega.

### 4.5 PDF obligatorio con huella al cerrar un requerimiento

- `cerrar_requerimiento` exige ORFEO de 10 a 20 dígitos, fecha no futura ni anterior a la radicación, y un soporte cuya
  ruta empiece por la vigencia y con huella SHA-256 de 64 caracteres hexadecimales
  (`supabase/39_alinear_permisos_planes.sql`). Solo el dueño de la dependencia (o admin) cierra.
- El disparador `trg_req_cierre_guard` impide cerrar o cambiar la respuesta por escritura directa (`supabase/39_*.sql`).
- **Límite honesto:** la huella la calcula el **navegador** (Web Crypto, `frontend/src/dominio/huella-archivo.ts`) y
  la base solo revisa su forma; el servidor no recalcula la huella del archivo guardado ni comprueba que el archivo exista
  en el depósito. La app comprueba que el archivo empiece por `%PDF-` (`frontend/src/dominio/requerimientos.ts`).

---

## 5. Llaves, secretos y variables de entorno

| Qué                                                                | Dónde vive                                                                                                 | ¿En el repositorio?                          | Fuente                                                                                   |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Dirección del proyecto y **clave publicable** (`sb_publishable_…`) | `configuracion.json` (2.6.2) y `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (3.0)                        | Sí, la publicable: es pública por diseño     | `configuracion.json`; `frontend/.env.example`                                            |
| `SUPABASE_SERVICE_ROLE_KEY` (salta la RLS)                         | Secretos de las funciones de Supabase (la pone Supabase) y secreto de GitHub Actions para la copia externa | No                                           | `functions/*/index.ts` (`Deno.env.get`); `.github/workflows/copia-externa.yml`           |
| `RESUMEN_CLAVE`                                                    | Secreto de las funciones; la tarea programada lo envía en `x-cron-clave`                                   | No                                           | `functions/respaldo/index.ts`                                                            |
| `SITIO_URL`, `SMTP_USER`, `SMTP_PASS`                              | Secretos de las funciones (SMTP pendiente de DATIC)                                                        | No                                           | `functions/resumen-semanal/index.ts`, `functions/avisos-planes/index.ts`                 |
| `ce_proyecto_url`, `ce_resumen_clave`                              | Bóveda (Vault) de Supabase, leída por las tareas `pg_cron`                                                 | No                                           | `supabase/21_programar_tareas_boveda.sql`; `docs/RESPALDOS.md` («Secretos de la bóveda») |
| `RESPALDO_CLAVE_CIFRADO`                                           | Secreto de GitHub Actions (cifra la copia externa)                                                         | No                                           | `.github/workflows/copia-externa.yml`                                                    |
| `CE_BD_URL` (backend, rol `ce_app`)                                | Entorno del servidor `control-entes-backend` (Render); en GitHub, solo la de prueba                         | No; solo el nombre en `backend/.env.example` | `backend/.env.example`                                                                   |

**Barreras automáticas contra claves secretas:**

- 2.6.2: `scripts/build.mjs` se niega a construir si la clave contiene `service_role` o es un JWT con ese rol. **No
  revisa el prefijo `sb_secret_`** (S-5).
- 3.0: `frontend/src/config/entorno.ts` rechaza `sb_secret_` y `service_role` exige la forma de la clave
  publicable y una dirección `https://<proyecto>.supabase.co`.
- Backend: rechaza al arrancar cualquier variable con una clave de servicio (`backend/src/control_entes/core/config.py`).

**`.gitignore`:** excluye `datos_privados/*` (`.gitignore`) y `.env`; el backend excluye `.env` y `.env.*`. **No excluye `frontend/.env.local`** (S-4) ni las copias `*.json.gz` o los Excel: que no se
suban depende de la disciplina del equipo. **Escáner de secretos en CI: gitleaks** en cada PR, en cada envío a `main`, cada
lunes y a mano, sobre el historial completo de todas las ramas (`.github/workflows/secretos.yml`; reglas por defecto más
las excepciones documentadas de `.gitleaks.toml` y `.gitleaksignore`; detalle en §8.3).

**Rotación de llaves:** quién rota cada secreto y cada cuánto está **por definir con DATIC**
(`docs/datic/DOCUMENTO_DATIC.md`). Los valores de secretos no se escriben en archivos, commits ni mensajes; los crea la responsable en el panel.

---

## 6. Auditoría

### 6.1 Cómo funciona

- **Tabla** `audit_log`: tabla, registro, acción, usuario, fila completa (`payload`), cambios «de → a», huella anterior y
  huella propia (`supabase/01_schema.sql`).
- **Cadena SHA-256:** cada huella incluye la huella anterior, la tabla, la acción, el registro, el usuario, la hora y los
  datos (`01_schema.sql`). Un candado (`pg_advisory_xact_lock(727001)`) serializa las escrituras para que
  la cadena no se bifurque.
- **El usuario lo pone el servidor** (`auth.uid()`, o «sistema» si no hay sesión; `01_schema.sql`), no la app.
- **Inmutable:** disparadores que impiden `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_log` (`01_schema.sql`); nadie
  tiene política de escritura.
- **Verificable:** `verificar_cadena_auditoria` recorre la cadena y devuelve si está íntegra y el primer eslabón roto
  (`01_schema.sql`); exige una sesión con rol. En producción: 513 filas y 0 eslabones rotos tras el script 44.
- **Límite conocido:** la fórmula no usa una clave secreta: alguien con acceso de administrador a la base podría
  reconstruir una cadena entera. Guardar fuera de Supabase la huella del último eslabón es el punto P9, pendiente
  (`docs/LEY_1581_README.md`).

### 6.2 Qué tablas se auditan

Con disparador `audit_trigger` (consulta de `pg_trigger` en la base instalada): `requerimientos`, `profiles` (cambios y
bajas), `alertas_log`, `entes`, `dependencias`, `directorio`, `notificaciones`, `informes`, `cruce_revision`, `tema_manual`,
`cuentas_eventos`, `historico_cargas`, `pm_planes`, `pm_hallazgos`, `pm_acciones`, `pm_avances`, `pm_traslados`,
`pm_prorrogas`, `pm_informes_avance`, `archivo_documentos` y `pm_avisos` (21).

**Con el script 52:** `config`, con dos disparadores (`supabase/52_auditoria_configuracion.sql`, paso 2):
`trg_audit_config` (alta y baja de la fila) y `trg_audit_config_upd` (cambios). El de cambios se dispara solo si cambia un
ajuste (días del semáforo, correos, casillas de activación, firmante de los planes): excluye de la comparación las marcas
que escriben las funciones en cada corrida (`respaldo_ultimo`, `resumen_ultimo`, `avisos_ultimo` y sus detalles;
`functions/respaldo/index.ts`, `functions/resumen-semanal/index.ts`, `functions/avisos-planes/index.ts`),
que ya quedan en `eventos_sistema`. Usa la misma `audit_trigger()`: la cadena sigue íntegra (prueba
`tests/auditoria-configuracion-52.test.mjs`: quién, «de → a», 0 eslabones rotos; falla sobre la base sin el 52).
**Con el script 53:** `descargas` (`trg_audit_descargas`).

**Sin auditoría:** `accesos` e `historico_requerimientos` (se registra la carga en `historico_cargas`), `eventos_sistema`
y `pm_restauraciones`.

### 6.3 El celular, oculto desde el script 41

Desde el script 41, `audit_trigger` oculta la columna `telefono` (deja los últimos 4 dígitos) en la fila y en los cambios
**antes** de calcular la huella (`supabase/41_auditoria_oculta_celular.sql`, funciones). Lo ya guardado no
se toca: en producción quedan 125 filas antiguas con un celular completo; qué hacer con ellas lo deciden Jurídica y DATIC. Otros datos personales en la auditoría (nombre, correo) siguen en claro
(`supabase/41_*.sql`).

### 6.4 Registro de descargas (script 53) y lo que no se registra

La 3.0 y la 2.6.2 descargan directo de Supabase Storage con la sesión de la persona (URL firmadas de soportes, archivo
documental y copias: `frontend/src/datos/supabase/index.ts`). Storage no escribe en `audit_log`; por eso el script 53
agrega:

- **Tabla `descargas`** (depósito, ruta, usuario, fecha) con RLS y con el disparador de auditoría: cada registro entra
  a la cadena SHA-256. Usuario y fecha los pone la base (disparador `trg_descargas_sellar`: `auth.uid()` y `now()`); no
  hay permisos de cambiar ni borrar. La leen completa Super administrador, Alcalde y Control Interno; cada cuenta activa
  ve solo sus registros.
- **Función `registrar_descarga(p_deposito, p_ruta)`**, `security invoker` con `search_path` fijo: comprueba que el
  objeto exista en `storage.objects` **leyendo con los permisos de quien llama**, así que aplica exactamente las políticas
  de lectura vigentes de cada depósito (`soportes_read` de los scripts 46 y 49, `archivo_leer`, `archivo_leer_dep`,
  `plantillas_leer`, `respaldos_leer`). No es `security definer` a propósito: PostgreSQL no permite `SET ROLE` dentro de
  una función `security definer`, de modo que tendría que copiar las condiciones de esas políticas y se desactualizaría
  con cada cambio. Si la persona no puede leer el objeto responde 42501 y no escribe nada. La política de inserción repite
  la misma comprobación: insertar directo por la API da el mismo resultado.
- **Pruebas** (`tests/registro-descargas-53.test.mjs`, PostgreSQL real): por rol y dependencia, usuario y fecha
  imposibles de falsificar, sin cambiar ni borrar, auditoría íntegra, repetición, reversa y protección; falla sobre la
  base sin el 53.
- **Cómo la usa la 3.0:** antes de pedir la URL firmada o de descargar llama a `registrar_descarga` y, si hay error, no
  descarga y muestra el mensaje (`frontend/src/datos/supabase/index.ts`; prueba
  `frontend/pruebas/datos-descargas.test.ts`). La lectura interna de la plantilla de oficio no se registra: se llena en el
  navegador y lo que sale es el oficio. Tampoco la comprobación de huellas del archivo documental («verificación»,
  `frontend/src/features/configuracion/ArchivosRespaldo.tsx`): lee los archivos en el navegador sin guardarlos en el equipo.
- **Límite:** el registro lo pide la app. Quien use la API de Storage a mano con su propia sesión puede descargar lo que
  sus políticas le permiten sin registrarlo: Storage no avisa a la base en cada lectura. Registrar en el servidor cada
  lectura exige que las descargas pasen por el backend (`backend/src/control_entes/core/almacen.py`), lo que llega con la
  conexión de la 3.0 al backend.

Siguen sin registrarse las **lecturas** de datos en general (quién vio qué registro).

Los scripts 52 y 53 están aplicados en producción (`docs/backend/EJECUCION_SCRIPTS_52_53.md`): los cambios de `config` ya
quedan en la bitácora. Las descargas hechas desde la 3.0 también.

---

## 7. Validaciones de entrada y ataques comunes

### 7.1 Inyección SQL

- **Apps (2.6.2 y 3.0): cubierto.** No arman SQL: usan la API de Supabase con parámetros (`.from()`, `.rpc()`); la capa
  de datos de la 3.0 está en `frontend/src/datos/supabase/index.ts`, con tipos generados de la base que no compilan con un
  nombre mal escrito.
- **Funciones SQL:** reciben parámetros tipados; las que arman SQL dinámico se revisaron en scripts anteriores
  (por ejemplo `respaldo_lote` tiene `search_path = ''`, consulta de `pg_proc`); revisión completa de todo SQL dinámico de
  las funciones: **por verificar**.
- **Backend:** `asyncpg` con consultas parametrizadas y candados que revisan el código
  (`backend/tests/unit/test_candados_sql.py`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md`).

### 7.2 XSS (inyección de código en la página)

- **3.0: cubierto.** React escapa el texto; 0 usos de `dangerouslySetInnerHTML` y 0 de `innerHTML` en `frontend/src`
  (búsqueda).
- **2.6.2: parcial.** 103 asignaciones de `innerHTML` en `src/js` y una función de escape `esc`
  (`src/js/02-utilidades.js`) usada 274 veces. Búsqueda de líneas con `innerHTML` e interpolación `${…}` sin `esc(` en
  la misma línea: 8; se revisaron y muestran números o textos fijos (por ejemplo
  `src/js/08-vistas-catalogos-y-seguridad.js`). No se revisaron una a una las plantillas que se arman en otras
  funciones. La 2.6.2 está retirada (redirige a `/v3/` y la salida `?version=2` venció el 5-dic-2026,
  `src/index.html`), así que esto pesa poco.
- **Lector de PDF:** `isEvalSupported: false` cierra la ejecución de código de CVE-2024-4367
  (`docs/datic/DOCUMENTO_DATIC.md`).

### 7.3 CSRF

- **No aplica a la base ni a las funciones:** la sesión viaja en la cabecera `Authorization: Bearer`, no en cookies (§1.2);
  un sitio ajeno no puede hacer que el navegador la envíe sola. Las funciones de Supabase responden CORS con `*`
  (`supabase/functions/gestion-cuentas/index.ts`), lo que no abre CSRF porque igual exigen el token.
- **Backend:** CORS con lista cerrada, sin credenciales (`allow_credentials=False`) y solo la cabecera `Authorization`
  (`backend/src/control_entes/main.py`).

### 7.4 Acceso no autorizado

- **Cubierto en la base:** RLS en todas las tablas (29 en el repositorio, 28 en producción; §3), rol nulo negado (script 36), MFA del Super administrador en la base
  (script 27), funciones del negocio que revisan rol y dependencia.
- **Huecos conocidos:** ruta ajena en `p_path` (riesgo residual de S-1): corregida con el script 47. S-1 (soportes) se cerró con el script 46; S-2 (alta automática) y las funciones que `anon` podía ejecutar (§9.3), con
  el script 45. Las brechas B1 a B10 de la matriz son de norma, no de acceso técnico.
- **La 2.6.2** mostraba botones que la base ya rechaza (`MATRIZ_PERMISOS_ROLES.md`); está retirada desde el
  20-nov-2026 y no se puede abrir desde el 5-dic-2026, así que ya nadie los ve.

### 7.5 Validación de datos

- **La base valida aunque se salte la pantalla:** formato y unicidad del radicado, fechas, cierre con ORFEO
  (`supabase/01_schema.sql`), cierre con PDF, correos `@cali.gov.co` en el directorio.
- **Validación en pantalla:** existe (por ejemplo `frontend/src/dominio/seguridad.ts`, `requerimientos.ts`); no se
  revisó formulario por formulario (**por verificar**).

### 7.6 Cabeceras de seguridad y CSP

- **No implementado.** Búsqueda de `Content-Security-Policy` en `src/`, `frontend/index.html`, `frontend/src`, `public/`,
  `scripts/` y `.github/`: sin resultados. GitHub Pages no permite cabeceras propias; la opción es una CSP con
  `<meta http-equiv>` en la 3.0 y cabeceras en el proxy de DATIC (hallazgo AD-8, `docs/datic/DOCUMENTO_DATIC.md`).
- Backend: sin cabeceras HSTS ni `X-Content-Type-Options` (búsqueda en `backend/src`: sin resultados).

### 7.7 Fuerza bruta y límites de peticiones

El inicio de sesión y el código de dos pasos van directo de la app a Supabase Auth (`signInWithPassword`,
`frontend/src/datos/supabase/index.ts`; `mfa.challengeAndVerify`). Límites que publica Supabase
(https://supabase.com/docs/guides/auth/rate-limits y https://supabase.com/docs/guides/deployment/going-into-prod, sección
«Auth rate limits»; consultadas con la búsqueda oficial de documentación de Supabase):

| Operación                                              | Ruta                                         | Se limita por             | Límite por defecto                                                                                                                                                                                                                              |
| ------------------------------------------------------ | -------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inicio de sesión con contraseña y renovación del token | `/auth/v1/token`                             | Dirección IP              | 1.800 por hora (150 cada 5 minutos), ráfagas de hasta 30; la página de límites dice que incluye el ingreso con contraseña                                                                                                                       |
| Verificar o pedir el código de dos pasos (TOTP)        | `/auth/v1/factors/:id/challenge` y `/verify` | Dirección IP              | 15 por minuto, ráfagas de hasta 30; no se puede cambiar                                                                                                                                                                                         |
| Verificación de enlaces y códigos de correo            | `/auth/v1/verify`                            | Dirección IP              | 360 por hora (30 cada 5 minutos), ráfagas de hasta 30                                                                                                                                                                                           |
| Correos (registro, recuperación, cambio de correo)     | `/auth/v1/signup`, `/recover`, `/user`       | Todo el proyecto          | Con el correo incorporado de Supabase, un número fijo por hora que solo cambia con SMTP propio (la documentación lo muestra como variable; la página de límites indicó 2 por hora: **por verificar en el panel**, Authentication → Rate Limits) |
| Pedir recuperación de contraseña                       | `/auth/v1/recover`                           | Último pedido del usuario | 60 segundos entre pedidos (configurable)                                                                                                                                                                                                        |

- Al pasar el límite, Supabase responde **429 Too Many Requests** (algoritmo de cubeta de fichas con 30 de capacidad).
- **Bloqueo de cuenta:** la documentación de Supabase no describe bloqueo de cuentas tras intentos fallidos; los límites
  son por IP. Un atacante con muchas IP no queda frenado por cuenta. Lo que reduce el riesgo: registro público cerrado,
  contraseña de 10 caracteres con letras y números, y el código de dos pasos obligatorio para el Super administrador
  (script 27). Supabase ofrece CAPTCHA en registro, ingreso y recuperación (guía de producción, «Abuse prevention»): no
  está activado; activarlo exige cambiar la configuración de Auth y la pantalla de ingreso (decisión con DATIC).
- **Valores reales del proyecto:** los configurables se leen en el panel (Authentication → Rate Limits) o con la API de
  administración (`GET /v1/projects/{ref}/config/auth`, claves `rate_limit_*`): **por verificar** en producción.
- **Errores reportados por la app:** máximo 20 por usuario por hora en la base (`17_respaldos_y_monitoreo.sql`).
- **Backend:** no tiene ruta de inicio de sesión ni recibe contraseñas (valida el token de Supabase). Tiene límite de
  frecuencia POR COPIA del proceso para operaciones caras (`backend/src/control_entes/core/limite_frecuencia.py`), usado
  en auditoría, histórico y sistema (`modules/*/api/rutas.py`). Además, un tope general de peticiones por persona (por dirección IP si no hay sesión) en todo `/api/v1/`, configurable
  con `CE_LIMITE_USUARIO_*` y `CE_LIMITE_IP_*` (`backend/src/control_entes/core/limite_peticiones.py`;
  `backend/src/control_entes/core/config.py:154-158`); con varios procesos, cada uno cuenta lo suyo.

---

## 8. Dependencias vulnerables y secretos (revisión automática en GitHub Actions)

Todo corre dentro de GitHub Actions; nada se instala en los equipos del equipo de trabajo. Los flujos corren en cada PR, en
cada envío a `main`, cada lunes a las 7:00 a. m. de Colombia y a mano. No llevan filtro de rutas, así que pueden volverse
comprobaciones obligatorias de `main` sin dejar PR «pendientes»; hoy no lo son (las obligatorias son `pruebas`,
`frontend (UTC)`, `frontend (America/Bogota)` y `backend-puerta`).

### 8.1 Dependencias de JavaScript y Python (`.github/workflows/vulnerabilidades.yml`)

| Revisión               | Qué revisa                                                                                              | Cuándo falla                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `npm audit (.)`        | `package-lock.json` de la raíz (2.6.2), **con** dependencias de desarrollo                              | Alguna vulnerabilidad **alta o crítica con arreglo disponible** |
| `npm audit (frontend)` | `frontend/package-lock.json` (3.0), **con** dependencias de desarrollo                                  | Igual                                                           |
| `pip-audit (backend)`  | Dependencias exactas de `backend/uv.lock` sin las de desarrollo (las que van en la imagen), con huellas | **Cualquier** vulnerabilidad con versión de arreglo             |

- La política la aplica `scripts/revisar-vulnerabilidades.mjs` (pruebas en `tests/revisar-vulnerabilidades.test.mjs`,
  dentro de `npm test`): lee el informe JSON de cada herramienta, falla solo con lo corregible y lista lo demás como
  aviso. Un informe ilegible (por ejemplo, sin red) también falla: nunca se da por bueno sin revisar.
- `pip-audit` no informa la gravedad; por eso en Python se bloquea toda vulnerabilidad que tenga arreglo.
- **Estado actual:** 0 altas y 0 críticas en las dos carpetas de JavaScript. `cross-spawn` está en 7.1.2 (raíz y
  `frontend/`) y `ws` en 8.23.1 (`frontend/`), las versiones con arreglo (las afectadas eran `cross-spawn` 7.0.0-7.1.0,
  crítica, inyección de órdenes en Windows, y `ws` 8.0.0-8.22.2, alta, agotamiento de memoria). Quedan avisos **moderados** solo en
  herramientas de desarrollo: en la raíz, `glob` → `rimraf` → `flat-cache` → `file-entry-cache` → `eslint` (su arreglo
  es `eslint` 10, cambio mayor); en `frontend/`, `terser`, `glob` → `workbox-build` → `vite-plugin-pwa` y `minimatch` →
  `typescript-eslint` (arreglos con cambio mayor). Lo que llega al navegador no tiene vulnerabilidades conocidas: la raíz
  no tiene dependencias de ejecución (`package.json` solo declara `eslint`, `prettier` y `xlsx` en
  `devDependencies`; la 2.6.2 publicada usa sus librerías desde `vendor/`). Backend: `pip-audit` sin vulnerabilidades
  conocidas.
- **Librerías copiadas en `vendor/`:** no las revisa `npm audit` (no tienen `package.json`). La conocida es `pdf.js` 3.x
  (CVE-2024-4367, ejecución de código con un PDF preparado): las dos apps la usan con `isEvalSupported: false`, que la
  cierra (`src/js/19-planes-de-mejoramiento.js`, `frontend/src/features/planes/leer-plan.ts`).

### 8.2 Contenedor y repositorio con Trivy (mismo flujo, trabajo `Trivy (repositorio e imagen del backend)`)

- Binario oficial de Trivy 0.77.0, descargado de su página de versiones y comprobado con su SHA-256 fijado en el flujo; no
  se usa la acción de terceros.
- **Repositorio** (`trivy fs --scanners vuln,misconfig`): dependencias de `backend/uv.lock` y `frontend/package-lock.json`
  y configuración insegura del `backend/Dockerfile`. **Imagen del backend**: se construye en el mismo trabajo (sin
  publicarla) y se revisan los paquetes de Debian y de Python que trae.
- Falla con vulnerabilidades **altas o críticas que tengan arreglo** (`--severity HIGH,CRITICAL --ignore-unfixed`). El
  escáner de secretos de Trivy va apagado: de eso se encarga gitleaks (§8.3).
- La imagen oficial de Python se reconstruye con retraso frente a los avisos de seguridad de Debian. Por eso la etapa
  final del `backend/Dockerfile` aplica `apt-get upgrade` sobre los paquetes ya instalados (sin instalar nada nuevo) y
  borra la lista de paquetes. La imagen base sigue fijada por huella SHA-256; Dependabot propone el cambio de huella
  cuando sale una nueva.

### 8.3 Secretos con gitleaks (`.github/workflows/secretos.yml`)

- Binario oficial de gitleaks 8.30.1 con SHA-256 fijado. No se usa la acción `gitleaks/gitleaks-action` porque exige una
  licencia de pago para repositorios de organizaciones.
- Revisa el **historial completo de todas las ramas** (`git log --all`), no solo los cambios del PR: en un repositorio
  público, un secreto en cualquier rama ya está expuesto. Con `--redact` el registro nunca muestra el valor, solo el
  archivo, la línea y el commit.
- Reglas: todas las de gitleaks por defecto y dos excepciones por patrón en `.gitleaks.toml`:
  1. la clave publicable de Supabase (`sb_publishable_…`), pública por diseño y limitada por RLS (§5);
  2. los JWT ficticios de las pruebas del backend cuya firma es el texto literal `firma-ficticia` o `firma-falsa`.
- Ocho hallazgos históricos más, revisados uno a uno en su commit, están en `.gitleaksignore` por su huella exacta
  (commit, archivo, regla y línea): valores ficticios de pruebas (`tokenHash` de enlaces, claves falsas que la prueba
  debe rechazar) y una constante de la librería `supabase-js` en `vendor/web/`. Cada línea omite solo ese hallazgo;
  cualquier otro, aunque sea en el mismo archivo, se sigue detectando.
- Las claves secretas de Supabase (`sb_secret_…`, `service_role`) y cualquier otro secreto siguen detectándose. Un
  hallazgo real se corrige **rotando la clave**; no se oculta agregando excepciones.

### 8.4 Dependabot (`.github/dependabot.yml`)

Cada lunes a las 7:00 a. m. de Colombia propone PR con versiones nuevas y arreglos de seguridad para npm (raíz y
`frontend/`), uv (`backend/`), las imágenes base del `backend/Dockerfile` y las acciones de GitHub. Máximo 2 PR abiertos
por carpeta. Nunca une nada solo: cada PR pasa por las mismas comprobaciones y se revisa a mano.

### 8.5 Pendiente

- Decidir con DATIC si `Secretos` y `Vulnerabilidades` pasan a ser comprobaciones obligatorias de `main`.
- Moderadas de herramientas de desarrollo con arreglo de cambio mayor (`eslint` 10, `vite-plugin-pwa`,
  `typescript-eslint`): tarea aparte, con todas las pruebas.
- `uv` en Dependabot: la documentación de GitHub lo lista como ecosistema soportado; que lea el `uv.lock` de este
  proyecto se confirma con su primer PR (por verificar).

---

## 9. Avisos de seguridad de Supabase (advisors) de producción

Fuente: `docs/datic/evidencias/advisors_seguridad_produccion_2026-12-07.md` (consulta de solo lectura del 7-dic-2026,
06:48 UTC, después del script 44). **54 avisos, todos de nivel WARN; ninguno ERROR.**

### 9.1 `function_search_path_mutable` (15 avisos en esa consulta; quedan 4 funciones)

- **Qué dice:** 15 funciones no fijaban `search_path`. Son guardas de disparador y utilidades **sin** `security definer`
  (`audit_block_changes`, `org_key`, `pm_touch`, `pm_*_guard`, `req_cierre_guard`, etc.).
- **En claro:** si alguien pudiera crear objetos en un esquema que la función busca primero, podría engañarla. Como se
  ejecutan con los permisos de quien escribe (no del dueño), el riesgo es bajo.
- **Qué se hizo:** el script 54 lo fijó en las 11 de disparador (en prueba y en producción). Quedan 4 a propósito (`org_key`,
  `pm_interno`, `pm_misma_operacion`, `pm_resolucion_de`): fijarlo impediría que PostgreSQL las expanda en línea.

### 9.2 `extension_in_public` (1 aviso)

- **Qué dice:** la extensión `pg_net` está en el esquema `public` en producción.
- **En claro:** mezcla funciones de la extensión con las de la app. Riesgo bajo (hallazgo F-8).
- **Qué se hará:** moverla exige revisar las tareas programadas que llaman `net.http_post`; tarea aparte con ensayo en
  prueba.

### 9.3 `anon_security_definer_function_executable` (11) y `authenticated_security_definer_function_executable` (26)

- **Qué dice:** funciones `security definer` (corren con los permisos de su dueño) que `anon` (sin sesión) o `authenticated`
  pueden ejecutar por la API.
- **En claro y por grupos:**
  - **De disparador** (`archivo_doc_guard`, `audit_trigger`, `directorio_validar`, `firmar_decision`, `handle_new_user`):
    PostgreSQL no deja llamarlas fuera de un disparador. No necesitan el permiso, pero no son explotables así.
  - **Auxiliares de rol** (`current_rol`, `current_dep`, `current_dep_name`): sin sesión devuelven nulo
    (`01_schema.sql`, `03_historico.sql`).
  - **`verificar_cadena_auditoria`:** rechaza una sesión sin rol (`01_schema.sql`).
  - **`escalar_requerimiento`:** revisa el rol y, desde el 44, la dependencia del enlace (`supabase/44_*.sql`).
  - **`org_oficial(text)`:** **no revisa la sesión** y lee el histórico y las dependencias con permisos del dueño
    (`06_directorio_validaciones.sql`): alguien sin cuenta podría averiguar nombres oficiales de dependencias.
    Efecto acotado (hallazgo AD-23).
  - **Las 15 del negocio** para `authenticated` (`cerrar_requerimiento`, `pm_*`, `cargar_historico`, etc.): es el diseño;
    cada una revisa el rol dentro (por ejemplo `supabase/39_*.sql`).
- **Por qué pasa:** `01_schema.sql` quita a `anon` la ejecución de las funciones que existían en ese momento; las
  creadas después reciben el permiso por defecto de Supabase.
- **Qué se hizo:** el script 45 quita `EXECUTE` a `public` y `anon` en las 11 funciones; a las 5 de disparador
  también a `authenticated`; las 6 que se usan con sesión quedan para `authenticated` y `service_role`
  (`supabase/45_cuentas_nuevas_inactivas.sql`); `hoy_colombia` sigue abierta para la consulta diaria.
  Ejecutado en prueba y producción con 8/8 verificaciones (`docs/backend/VALIDACION_SCRIPT_45.md`).
  Los 26 avisos de `authenticated` son el diseño: cada función revisa el rol dentro.

### 9.4 `auth_leaked_password_protection` (1 aviso)

- **Qué dice:** está apagada la revisión de contraseñas filtradas en Supabase Auth.
- **En claro:** una persona podría usar una contraseña que ya apareció en filtraciones públicas.
- **Qué se hará:** en el plan gratuito actual **no está disponible** (solo en el plan Pro o superior, https://supabase.com/docs/guides/auth/password-security). Se decide
  con DATIC junto con el plan de producción (F-1); si se cambia de plan, se activa con la aprobación de la responsable. Mientras tanto,
  la regla de 10 caracteres con letras y números de la pantalla y el código de dos pasos del Super administrador son las
  defensas.

### 9.5 `pg_net` y el rol `ce_app` del backend (riesgo para decidir con DATIC; `ce_app` ya está en producción)

No es un aviso del asesor de Supabase: lo encontró la validación del script 37 (hallazgo V37-5) y se amplió al ejecutarlo
en `control-entes-prueba` (`docs/backend/VALIDACION_SCRIPT_37.md` §4 y §9).

- **Qué pasa.** La extensión `pg_net` (la que usan las tareas programadas para llamar a las funciones del servidor) le da a
  PUBLIC, es decir a todo rol de la base, todos los permisos sobre su cola `net.http_request_queue` y sus respuestas
  `net._http_response`, y la ejecución de 12 funciones de `net` (entre ellas `http_get`, `http_post`, `http_delete`,
  `worker_restart` y `wake`; ninguna `security definer`). Fuentes: documentación oficial de Supabase citada en la §4 de la
  validación y lectura (8) de la §9, hecha en `control-entes-prueba`.
- **Por qué importa con `ce_app`.** `ce_app` es el primer rol pensado para entrar a la base desde fuera además de
  `postgres`. En prueba no alcanza `cron`, `extensions`, `vault`, `auth` ni `storage`, pero sí `net` (§9 de la
  validación). Quien tuviera su contraseña, o lograra una inyección SQL en el backend, podría: (1) leer la cola mientras una
  llamada espera (unos segundos, a las 04:00 UTC); por ella pasan las llamadas de las tareas programadas con la cabecera
  `x-cron-clave` (`supabase/21_programar_tareas_boveda.sql`, según la validación), y con esa clave la
  función `respaldo` crea copias y borra las que pasen de 14; (2) insertar o borrar llamadas en la cola; (3) **deducido de
  la lista de funciones, no probado**, hacer que la base envíe peticiones HTTP hacia afuera. El cambio a `authenticated`
  por transacción no lo evita: lo dado a PUBLIC vale para todos los roles.
- **Por qué no se corrige desde el proyecto.** El dueño de esos objetos es `supabase_admin`; un rol solo puede revocar lo
  que él concedió y PostgreSQL no permite excluir a un rol de lo dado a PUBLIC (documentación de Supabase citada en la §4).
- **Exposición hoy por `ce_app`.** `ce_app` existe en producción y su contraseña vive solo en el entorno del servidor
  del backend (§2.1). El alcance a `net.*` es el descrito arriba; usarlo exigiría ejecutar SQL propio a través del
  backend, que solo deja pasar las consultas de su lista blanca (`backend/src/control_entes/core/sql_permitido.py`). La
  decisión sigue abierta para DATIC (opciones de abajo).

**Opciones para que DATIC decida** (no se ha elegido ninguna; cada una dice qué falta verificar):

| Opción                                                 | Qué es                                                                                                                                                                                                                                                                                                                                                                 | Qué resuelve                                     | Qué falta verificar                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Aceptar el riesgo con controles                     | La contraseña de `ce_app` se trata como la clave `service_role` y vive solo en el servidor del backend; candado en el código del backend que prohíba nombrar `net.`, `vault.` y `cron.`; si la contraseña se expusiera, cambiar `ce_resumen_clave` / `RESUMEN_CLAVE`; que `respaldo` no acepte dos copias en pocos minutos (recomendaciones de la §4 de la validación) | Reduce la probabilidad; no quita el permiso      | Que la lista blanca de SQL del backend ya rechace `net.*` (por su diseño solo deja llamar funciones de sus listas y nombres `esquema.objeto` conocidos, `backend/src/control_entes/core/sql_permitido.py`; **sin prueba específica todavía**) |
| B. Limitar por red quién se conecta                    | Que solo la dirección del servidor del backend pueda abrir conexiones directas o por el pooler                                                                                                                                                                                                                                                                         | Sin la red correcta, la contraseña sola no basta | Si el plan de Supabase elegido lo permite y cómo se aplica al pooler (**por verificar** en la documentación y el plan; punto (c) de la §4)                                                                                                    |
| C. Otro mecanismo para las tareas programadas          | Que las llamadas con la clave no pasen por la cola de `pg_net` (p. ej. programarlas desde fuera, en GitHub Actions como ya corren `copia-externa.yml` y `mantener-activo.yml` (estas dos no usan la clave `x-cron-clave`), o desde un servidor de DATIC)                                                                                                               | Saca la clave de la cola                         | Diseño y ensayo; mientras `pg_net` siga instalada, `ce_app` conserva sus funciones (salidas HTTP); si se puede desinstalar en Supabase sin afectar otras piezas: **por verificar**                                                            |
| D. Alojar la base donde DATIC controle las extensiones | Supabase autoalojado (B1) o PostgreSQL propio (B2), donde DATIC administre las extensiones y sus permisos (en B2 `pg_net` no viene instalada salvo que se agregue; en B1, por verificar)                                                                                                                                                                               | Quita el problema de raíz                        | B1: si trae `pg_net` con los mismos permisos (L-36, no probado); B2: exige el backend completo (L-13) y reemplazar `pg_cron`/`pg_net`                                                                                                         |

Decisión: con DATIC, **antes** de ejecutar el script 37 en producción (B-53b), que además exige aprobación expresa de la responsable. Fila en `LIMITACIONES_Y_PENDIENTES.md`: L-59.

---

## 10. Ley 1581 de 2012 (datos personales)

Revisor definido por la responsable: **DATIC** (política de seguridad de la información, NTC ISO/IEC 27001). El aviso de
privacidad se apoya en el decreto con que la Alcaldía ya adopta su política de tratamiento de datos personales; DATIC
pide concepto jurídico si lo considera necesario. Agenda completa: `docs/LEY_1581_README.md`.

### 10.1 Qué datos personales se guardan (columnas de la base instalada)

| Grupo de titulares                   | Tabla y columnas                                                                                                                                                                                                        | Fuente                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Funcionarios con cuenta              | `profiles.email`, `profiles.nombre`; correos en `pm_avances.reportado_email` y `revisado_email`, `archivo_documentos.subido_email`; identificadores de usuario en `accesos`, `audit_log.usuario`, `created_by`, `*_por` | `01_schema.sql`; consulta de `information_schema.columns`         |
| Funcionarios con cuenta (Supabase Auth) | `auth.sessions.ip` y `user_agent` (dirección IP y navegador de cada sesión); `auth.users.encrypted_password` (huella) y `auth.mfa_factors.secret`; correo en `eventos_sistema.usuario` cuando hay un error | `ley1581/AVISO_DE_PRIVACIDAD.md` §5; `17_respaldos_y_monitoreo.sql` |
| Gabinete y titulares de dependencias | `directorio.nombre`, `telefono` (celular), `correo`; `dependencias.secretario_nombre`, `correo`, `telefono`; `notificaciones.destinatario`, `telefono`, `correo`, `mensaje`                                             | `04_directorio_notificaciones.sql`; `07_correo_institucional.sql` |
| Titulares de los entes de control    | `entes.titular_nombre`, `titular_cargo`                                                                                                                                                                                 | consulta de columnas                                              |
| Particulares citados (ciudadanos)    | Texto libre: `requerimientos.asunto`, `historico_requerimientos.asunto` y `observaciones`; contenido de los PDF                                                                                                         | `docs/LEY_1581_README.md` §A                                      |
| Todo lo anterior, copiado            | `audit_log.payload` y `cambios`; copias de seguridad diarias (`respaldos`) y externa                                                                                                                                    | `01_schema.sql`; `docs/RESPALDOS.md`                              |

- **Cédulas:** no hay columnas de cédula o documento de identidad (búsqueda de `cedula`/`documento` en las columnas: solo
  `pm_hallazgos.causa_documento` y `pm_informes_avance.documento_id`, que no son de personas). Pueden aparecer dentro de
  los textos libres y de los PDF.
- **Datos sensibles o de menores:** no hay columnas propias; podrían venir en textos o PDF (punto P16, «por verificar»,
  `docs/LEY_1581_README.md`).

### 10.2 Cómo se protegen hoy

- Acceso por rol y dependencia en la base (§3); auditoría inmutable (§6).
- **Enmascarado en pantalla:** `ocultarDatosPersonales` (3.0, `frontend/src/dominio/historico.ts`) y `maskPII`
  (2.6.2, `src/js/10-historico-y-directorio-datos.js`) ocultan cédulas y nombres de particulares en el asunto. Se
  aplica **en el navegador**: la base entrega el texto completo (punto P13, pendiente, `docs/LEY_1581_README.md`).
- **Celular oculto en la auditoría nueva** (script 41, §6.3).
- **Copia externa cifrada** con AES-256-GCM, autenticado (`.github/workflows/copia-externa.yml`, `scripts/cifrar-copia.mjs`;
  hallazgo F-5). Las hechas antes de ese cambio están en AES-256-CBC, sin autenticar, y vencen a los 90 días.
- **Copia dentro de Supabase cifrada** con AES-256-GCM (autenticado) cuando existe el secreto `RESPALDO_CLAVE` de la
  función `respaldo` (`supabase/functions/respaldo/cifrado.js`; `docs/RESPALDOS.md`, «Cifrado de la copia»). Sin el
  secreto guarda la copia exactamente como antes; con un secreto de menos de 20 caracteres la guarda sin cifrar y deja un
  aviso en `eventos_sistema`. Está encendida en `control-entes-prueba` y en producción desde el 11-dic-2026.
- Transporte por HTTPS (GitHub Pages y Supabase).

### 10.3 Qué falta (con su gravedad)

| Falta                                                                                             | Gravedad | Estado y fuente                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aviso de privacidad en la app (ingreso y donde se piden datos)                                    | Alta     | Construido en la 3.0 (ingreso y «Mi cuenta»), con correo provisional; falta la revisión de DATIC (`ley1581/AVISO_DE_PRIVACIDAD.md`)                                                                                                                                         |
| Política de tratamiento de datos de la Alcaldía aplicada a esta app                               | Alta     | P1 por verificar (`docs/LEY_1581_README.md`)                                                                                                                                                                                                  |
| Canal y registro de consultas y reclamos de titulares (10 y 15 días hábiles)                      | Alta     | P5 y P15 pendientes                                                                                                                                                                                                                           |
| Contratos con encargados (Supabase, GitHub, correo) y transmisión internacional (base en East US) | Alta     | P6 por verificar                                                                                                                                                                                                                              |
| Procedimiento de incidentes de seguridad                                                          | Alta     | P7 pendiente                                                                                                                                                                                                                                  |
| Inscripción en el Registro Nacional de Bases de Datos                                             | Media    | P4 por verificar                                                                                                                                                                                                                              |
| Retención y borrado según la TRD; auditoría frente a supresión                                    | Media    | P10 y P11 pendientes                                                                                                                                                                                                                          |
| **Cifrado del celular** (pgcrypto con la clave en Vault; script 42)                               | Media    | Script 42 validado y ejecutado en prueba y en producción (`supabase/42_cifrado_celular.sql`; `docs/backend/EJECUCION_SCRIPT_42.md`); la clave en Vault la creó la responsable. Mientras la columna en claro exista, el dato no queda oculto                    |
| Cifrado de las copias de Supabase                                                                 | Media    | **Hecho:** encendido en prueba y en producción desde el 11-dic-2026 (`functions/respaldo/cifrado.js`, pruebas en `tests/respaldo.test.cjs`). Las copias anteriores que sigan en el depósito están sin cifrar hasta que salgan de las 14 |
| Enmascarado en el servidor                                                                        | Media    | P13 pendiente; B-38 en el backend: celular con la regla C0 de la responsable; asunto igual que hoy hasta que la responsable decida P-09 con Jurídica; P-27 (contenido de la auditoría) también abierta (`docs/backend/PREGUNTAS_ABIERTAS.md`) |
| 125 filas antiguas de auditoría con celular completo                                              | Media    | Decisión C9-b de Jurídica y DATIC                                                                                                                                                                                                             |

---

## 11. Debilidades que deben volverse tareas

| Id    | Debilidad                                                                                                                        | Gravedad                                                                      | Propuesta                                                                                                   | Requiere                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| S-1   | Cualquier cuenta activa lee todos los PDF de `soportes`                                                                          | **Alta**                                                                      | **Hecho** con el script 46; el `p_path` ajeno (media), **hecho** con el script 47                           | 46 y 47 ejecutados en prueba y producción                              |
| S-2   | Alta automática de cuentas `@cali.gov.co` como `enlace` activo (registro público abierto)                                        | **Alta**                                                                      | **Cerrado de raíz:** registro público apagado y script 45 (perfiles inactivos): **hecho**                   | Ejecutado en prueba y producción; L-53 en la función `gestion-cuentas` |
| AD-8  | Sin CSP ni cabeceras de seguridad                                                                                                | Alta                                                                          | CSP con `<meta>` en la 3.0; cabeceras en el proxy de DATIC                                                  | DATIC                                                                  |
| §9.4  | Contraseñas filtradas sin revisar                                                                                                | Alta                                                                          | Requiere plan Pro o superior (no disponible en el gratuito); decidir con DATIC (F-1) y activar              | DATIC (plan); aprobación de la responsable                             |
| §9.5  | `pg_net` al alcance del rol `ce_app` (leer la cola con `x-cron-clave`; salidas HTTP, no probado)                                 | Alta antes de producción (fuente: media en prueba, por decidir en producción) | Elegir con DATIC entre las opciones A a D de la §9.5                                                        | DATIC; antes de B-53b y de la aprobación de la responsable             |
| §10.3 | Ley 1581: aviso, política, titulares, contratos, incidentes                                                                      | Alta                                                                          | DATIC                                                                                                       | Fuera del código                                                       |
| §9.3  | Funciones `security definer` ejecutables por `anon` (incluida `org_oficial`)                                                     | Media                                                                         | **Hecho** con el script 45 (`supabase/45_*.sql`)                                                            | Ejecutado en prueba y producción                                       |
| §8    | Moderadas en herramientas de desarrollo cuyo arreglo exige un cambio mayor (`eslint` 10, `vite-plugin-pwa`, `typescript-eslint`) | Baja                                                                          | Actualización en una tarea aparte; Dependabot, `npm audit`, `pip-audit`, Trivy y gitleaks corren en CI      | Validación independiente                                               |
| S-3   | `config` sin auditoría                                                                                                           | Media                                                                         | Script 52, aplicado en producción | Ninguno |
| §6.4  | Descargas de PDF no registradas                                                                                                  | Media                                                                         | Script 53 y función `registrar_descarga`, aplicados en producción | La descarga directa por la API de Storage no pasa por la app (§6.4) |
| §1.3  | MFA solo obligatorio para el Super administrador                                                                                 | Media                                                                         | P14: obligatorio para Control Interno y Alcalde                                                             | Decisión de la responsable                                             |
| §1.4  | Mínimo de 10 caracteres solo en pantalla                                                                                         | Media                                                                         | Fijar el mínimo en Supabase Auth                                                                            | Aprobación de la responsable                                           |
| §4.5  | La huella del PDF la calcula el navegador                                                                                        | Baja                                                                          | Recalcularla en el servidor (backend, módulo `archivo`)                                                     | Backend                                                                |
| §9.1 | 4 funciones sin `search_path` fijo, a propósito (las otras 11, hechas con el 54)                                                                                              | Baja                                                                          | Ninguna; revisar si aparece otra | Ninguno |
| §9.2  | `pg_net` en `public`                                                                                                             | Baja                                                                          | Revisar con las tareas programadas                                                                          | Ensayo en prueba                                                       |
| S-4   | `frontend/.env.local` no está en `.gitignore`                                                                                    | Baja                                                                          | Agregar `.env.*` (con excepción de `.env.example`); el escáner de secretos (gitleaks) ya corre en CI (§8.3) | Ninguno especial                                                       |
| S-5   | `build.mjs` no rechaza `sb_secret_`                                                                                              | Baja                                                                          | Una línea más en `scripts/build.mjs` con su prueba                                                          | Ninguno especial                                                       |
| §4.3  | `archivo_subir_dep` permite subir a planes de otras dependencias                                                                 | Baja                                                                          | Limitar a planes donde la dependencia tiene hallazgos                                                       | Script numerado                                                        |

---

## 12. Lo que quedó «por verificar»

1. Duración del token y de la sesión, mínimo de contraseña y límites de intentos configurados en Supabase Auth (§7.7).
2. Plan de Supabase que se elija con DATIC (contraseñas filtradas solo en el plan Pro o superior).
3. Igualdad completa entre las políticas y funciones de producción y las del repositorio (AD-15).
4. Plantillas `innerHTML` de la 2.6.2 que se arman fuera de la línea de asignación; validación formulario por formulario.
5. SQL dinámico dentro de todas las funciones del servidor.
6. Número del decreto de la política de tratamiento de datos de la Alcaldía.
7. Scripts 47 y 48 en la app real: cerrar un requerimiento con un PDF real; «Activar» en Gestión de cuentas y en «Otras
   cuentas»; que un cambio directo por la API con la sesión del administrador responda 42501 (`docs/backend/SCRIPT_48.md`).
8. `pg_net` (§9.5): que `ce_app` pueda de verdad enviar peticiones HTTP hacia afuera (deducido, no probado); que la lista
   blanca de SQL del backend rechace `net.*`; si el plan de Supabase permite limitar por red las conexiones directas y del
   pooler.
9. Conteo de disparadores de producción después del script 48 (uno más en `profiles`).

---

## 13. Cómo repetir la lectura de la base (para DATIC)

1. Instalar PGlite aparte (como hace `.github/workflows/pruebas.yml`) y crear la simulación de Supabase de
   `tests/rls.test.mjs`.
2. Ejecutar `supabase/00_instalar_todo.sql`.
3. Consultar: `select schemaname, tablename, policyname, cmd, roles, qual, with_check from pg_policies order by 1, 2, 3;`,
   `select relname, relrowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace;`,
   `select * from storage.buckets;` y los disparadores de `pg_trigger` que no son internos.
4. En un proyecto real de Supabase, las mismas consultas de solo lectura en el SQL Editor muestran el estado verdadero
   (producción incluida), que es lo que falta para cerrar el punto 3 de §12.
