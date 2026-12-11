# Seguridad · Control de Entes (expediente técnico para DATIC)

- **Para quién:** DATIC (TI de la Alcaldía de Santiago de Cali), que recibe la aplicación para revisarla y migrarla. Cita:
  viernes 11-dic-2026.
- **Qué cubre:** autenticación, roles y permisos, políticas RLS de cada tabla, almacenamiento de archivos, llaves y
  variables de entorno, auditoría, validaciones y ataques comunes, dependencias vulnerables, avisos de seguridad de
  Supabase y Ley 1581 de 2012.
- **Base leída:** `origin/main` **a772665** (7-dic-2026). Cada afirmación lleva al lado el archivo y la línea (o la tabla y
  la política) que se leyó en esta tarea. Lo que no se pudo comprobar dice **«por verificar»**; lo que no existe dice **«no
  implementado»**. Regla de Erika: «prefiero mostrar una debilidad honesta que una afirmación falsa».
- **Cómo se leyó la base:** además de leer los scripts, se instaló `supabase/00_instalar_todo.sql` en un PostgreSQL real
  (PGlite 0.5.15, la misma versión de `frontend/package.json` y de `.github/workflows/pruebas.yml:20`), con la misma
  simulación de Supabase que `tests/rls.test.mjs:28-40`, y se consultaron `pg_policies`, `pg_class`, `pg_trigger`,
  `pg_proc` y `storage.buckets`. Resultado: 27 tablas en `public` con RLS activo, 73 políticas vigentes (60 de tablas y 13
  de archivos), 4 depósitos y 45 disparadores (44 en tablas de `public`, la cifra de `supabase/huella_esquema.json`, y 1
  sobre `auth.users`, `on_auth_user_created`; así los cuenta también `MODELO_DE_DATOS.md`: 44 + 1). **Es lo que instalan los scripts del repositorio, no una lectura de
  producción** (este agente no consultó Supabase). **Contraste con producción** (conteos de solo lectura del coordinador,
  7-dic-2026, después del script 44: `docs/datic/evidencias/produccion_conteos_2026-12-07.md`): 26 tablas, 59 políticas en
  `public` y 13 en `storage.objects`, 53 funciones, 43 disparadores en tablas de `public` (el de `auth.users` no entró en
  ese conteo) y los mismos 4 depósitos. La diferencia es justo la
  tabla `pm_avisos` (script 24 no instalado a propósito): una tabla, su política, su disparador y sus 4 índices. El rol
  `ce_app` (script 37) **no existe** en producción. Que el **texto** de cada política y función sea idéntico al del
  repositorio sigue **por verificar** (hallazgo AD-15, `docs/datic/AUDITORIA_COMPLETA_7DIC.md:51`).
- **Actualizado el 7-dic-2026 en la noche** (`origin/main` **f0c4519**): scripts 47 y 48 ejecutados en prueba y
  producción (§4.3, §1.6, §2.3); script 37 ejecutado **solo** en `control-entes-prueba`, con `ce_app` sin contraseña
  (§2.1); riesgo nuevo de `pg_net` con `ce_app`, para decidir con DATIC (§9.5); enmascarado en el servidor (B-38) en
  curso (§10.3). El script 48 agrega un disparador en `profiles` (`trg_profiles_activar_guard`,
  `docs/backend/SCRIPT_48.md`, «Diseño»): los conteos de disparadores de arriba son anteriores; el conteo nuevo de
  producción está **por verificar**.
- **Documentos relacionados (no se repiten aquí):** `docs/datic/MATRIZ_PERMISOS_ROLES.md` (qué hace cada rol, con la norma),
  `docs/datic/AUDITORIA_COMPLETA_7DIC.md` (auditoría del repositorio), `docs/LEY_1581_README.md` (agenda de datos
  personales), `docs/RESPALDOS.md` (copias), `SECURITY.md` (cómo reportar una vulnerabilidad). La arquitectura y el modelo
  de datos van en `ARQUITECTURA.md` y `MODELO_DE_DATOS.md` de esta misma carpeta (los prepara otro agente). El antiguo
  `docs/SEGURIDAD.md` (20 líneas) queda como resumen; este documento lo amplía y lo reemplaza para DATIC.

---

## 0. Resumen en una página

| Tema                           | Estado                                            | En una frase                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inicio de sesión               | **Cubierto**                                      | Supabase Auth con correo y contraseña; código de dos pasos (TOTP) obligatorio para el Super administrador en la base (§1).                                                                                                                                                                                                                        |
| Sesión en el navegador         | **Cubierto, con decisión pendiente**              | Cierre automático tras 30 minutos sin actividad, con aviso 2 minutos antes; la sesión de supabase-js sigue en `localStorage` y pasarla a `sessionStorage` es una constante que decide Erika con DATIC (§1.2). |
| Permisos por rol y dependencia | **Cubierto (técnico)**                            | RLS en las 27 tablas; las funciones del negocio revisan el rol dentro; pruebas rol por rol en PostgreSQL real en cada cambio (§2, §3).                                                                                                                                                                                                            |
| Archivos (PDF)                 | **Cubierto (desde el 7-dic-2026)**                | Depósitos privados con tipo y tamaño limitados y URL firmadas de 2 a 5 minutos. Hasta el 7-dic-2026 cualquier cuenta activa podía leer todos los PDF de soportes (S-1); el script 46 lo corrigió en prueba y producción (§4.3). El caso de una ruta ajena pasada a `cerrar_requerimiento` o `pm_reportar_avance` lo corrigió el script 47 (§4.3). |
| Secretos                       | **Cubierto**                                      | Solo la clave publicable en el código; la construcción y el backend se niegan a usar claves de servicio (§5).                                                                                                                                                                                                                                     |
| Auditoría                      | **Cubierto, con límites**                         | Bitácora encadenada SHA-256 que no se puede editar ni borrar; no registra descargas ni cambios de `config` (§6).                                                                                                                                                                                                                                  |
| Inyección SQL, XSS, CSRF       | **Cubierto (3.0) · Parcial (2.6.2)**              | Consultas parametrizadas; React escapa el texto; token Bearer, no cookies (§7).                                                                                                                                                                                                                                                                   |
| Cabeceras y CSP                | **Cubierto (3.0) · Parcial (cabeceras HTTP)**     | CSP estricta en el `index.html` de la 3.0 (sin `unsafe-inline` ni `unsafe-eval`; conexiones solo a su sitio, Supabase y el backend) y política de referencia; la construcción falla sin ellas. `frame-ancestors`, HSTS y `nosniff` del sitio van como cabeceras HTTP en el servidor de DATIC (§7.6). |
| Fuerza bruta                   | **Por verificar**                                 | Depende de los límites de Supabase Auth (panel); la app no bloquea cuentas (§7.7).                                                                                                                                                                                                                                                                |
| Dependencias                   | **0 vulnerabilidades en lo que llega al usuario** | `npm audit --omit=dev`: 0 y 0 (pdf.js 3.11.174 de `vendor/`, fuera de npm, tiene la CVE-2024-4367 mitigada, §7.2). Completo (incluye herramientas de desarrollo): 0 altas y 0 críticas; solo moderadas en herramientas de desarrollo (§8).                                                                                                          |
| Avisos de Supabase             | **54 avisos, todos de nivel WARN**                | Ninguno ERROR; el más importante: protección de contraseñas filtradas apagada (§9).                                                                                                                                                                                                                                                               |
| Ley 1581                       | **Parcial**                                       | Enmascarado en pantalla y celular oculto en la auditoría nueva; faltan aviso de privacidad, política, canal de titulares, retención y cifrado del celular (§10).                                                                                                                                                                                  |

**Hallazgos nuevos de esta tarea** (no estaban en la auditoría del 7-dic ni en la matriz):

- **S-1 · Alta (corregido el 7-dic-2026).** La política `soportes_read` dejaba leer **todo** el depósito `soportes` a
  cualquier sesión con rol (`supabase/01_schema.sql:393-394`): un secretario o enlace podía listar y descargar los PDF de
  respuesta de otras dependencias y los soportes de avances de planes. Confirmado en PGlite (§4.3). **Corregido con el
  script 46** (`supabase/46_soportes_por_dependencia.sql`; validación en `docs/backend/VALIDACION_SCRIPT_46.md`; PR #111,
  `main` aab8def), ejecutado en prueba y producción con 5/5 verificaciones (dato del coordinador). El riesgo residual
  (ruta ajena en `cerrar_requerimiento` y `pm_reportar_avance`) quedó **corregido con el script 47** (PR #114, `main`
  b5df5b0), ejecutado el 7-dic-2026 en prueba y producción con 6/6 verificaciones (CLAUDE.md, «SCRIPT 47»;
  `docs/backend/VALIDACION_SCRIPT_47.md`); por verificar en la app con un cierre real.
- **S-2 · Alta (confirmado en producción el 7-dic-2026; cerrado de raíz ese mismo día).** El registro público de Supabase
  Auth estaba **abierto** (`/auth/v1/settings` de producción, lectura de la mañana: `disable_signup: false`,
  `mailer_autoconfirm: false`; `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Registro público de Supabase
  Auth»). Toda cuenta nueva con correo `@cali.gov.co` nacía **activa** como `enlace` (`supabase/01_schema.sql:56-69`), sin pasar por la función de
  invitación. Quien tenga un buzón institucional y confirme el correo obtiene un rol (sin dependencia) y, por S-1, podría
  leer todos los soportes. Confirmado en PGlite simulando el registro (§1.6). **Ninguna cuenta activa de producción nació
  del registro público** (misma evidencia, «Cuentas»). **Corregido el 7-dic-2026 con el script 45**
  (`supabase/45_cuentas_nuevas_inactivas.sql`; validación independiente en `docs/backend/VALIDACION_SCRIPT_45.md`; PR #110,
  `main` e16397e), ejecutado en `control-entes-prueba` y en producción con 8/8 verificaciones en verdadero (dato del
  coordinador, 7-dic-2026; producción antes y después: 32 perfiles, 4 activos, 513 filas de auditoría, 0 eslabones rotos).
  Desde entonces toda cuenta nueva nace **inactiva** (`45:113-126`) y sin rol hasta que el Super administrador la active.
  **Registro público cerrado el 7-dic-2026** por decisión de Erika, en prueba y en producción: `disable_signup: true` y un
  intento de registro responde HTTP 422 `signup_disabled` (§1.6; evidencia, «Notas posteriores»). Las cuentas se crean
  **solo por invitación** desde Gestión de cuentas; el script 45 queda como segunda barrera.
- **S-3 · Media.** `config` no tiene disparador de auditoría (lista de disparadores, §6.2): cambios del correo
  disciplinario, del umbral del semáforo o de las casillas de activación no quedan en la bitácora.
- **S-4 · Baja · corregido.** `.gitignore` excluye `.env` y todas sus variantes (`.env.*`, entre ellas
  `frontend/.env.local`, el archivo que pide crear `frontend/.env.example:1`), salvo los ejemplos `.env.example`
  (`.gitignore:17-19`). Lo comprueba `tests/build-claves.test.mjs` con `git check-ignore`. Escáner de secretos en CI:
  no implementado (§5).
- **S-5 · Baja · corregido.** `scripts/build.mjs:57-58` (2.6.2) se niega a construir con una clave `sb_secret_…`, además de
  la `service_role` (`:59-60`); la 3.0 y el backend también la rechazan (`frontend/src/config/entorno.ts:37`;
  `backend/src/control_entes/core/config.py:167`). `tests/build-claves.test.mjs` construye con claves inventadas y falla si
  se quita la barrera.

---

## 1. Autenticación

### 1.1 Método

- **Proveedor:** Supabase Auth (GoTrue), con correo y contraseña. La 3.0 llama a `sb.auth.signInWithPassword`
  (`frontend/src/datos/supabase/index.ts:167`); la 2.6.2 igual (`src/js/21-arranque.js:118`). No hay inicio de sesión con
  redes sociales ni con el directorio activo de la Alcaldía (búsqueda de `signInWithOAuth`/`signInWithSSO` en `frontend/src`
  y `src/js`: sin resultados). **Integración con el directorio activo: no implementada.**
- **Registro:** ninguna de las dos apps tiene pantalla de registro (búsqueda de `signUp` en `frontend/src` y `src/js`: sin
  resultados). Las cuentas se crean por invitación desde la función `gestion-cuentas` (§1.5). El registro directo por la
  API quedó **cerrado** el 7-dic-2026 (S-2, §1.6).
- **La app no guarda contraseñas:** `profiles` no tiene columna de clave (`supabase/01_schema.sql:45-53`); las maneja
  Supabase Auth, que guarda solo la huella **bcrypt** con sal en `auth.users.encrypted_password` (fuente externa:
  documentación oficial de Supabase, https://supabase.com/docs/guides/auth/password-security, consultada por el coordinador el 7-dic-2026; no está en el repositorio).

### 1.2 Sesiones

- **Dónde vive la sesión.** El cliente se crea con `persistSession: true` y `autoRefreshToken: true`
  (`frontend/src/datos/supabase/index.ts:65`). Sin un almacén propio, supabase-js 2.118.0 la guarda en el `localStorage`
  del navegador (`@supabase/auth-js/dist/module/GoTrueClient.js:251-252`), con la clave `sb-<proyecto>-auth-token`
  (`@supabase/supabase-js/dist/index.mjs:651`). El flujo es `implicit` (`index.mjs:40`), así que no hay
  `-code-verifier`. Esa entrada contiene el **token de acceso** (JWT), el **refresh token** y el objeto del usuario (id,
  correo, metadatos): es el único dato sensible que la 3.0 deja en el navegador (inventario abajo).
- **Cómo viaja.** Cada petición a la base y a las funciones lleva el token en `Authorization: Bearer` (lo leen
  `supabase/functions/gestion-cuentas/index.ts:55` y `backend/src/control_entes/core/permisos.py:64`). **No se usan
  cookies** (búsqueda de `cookie` en `frontend/src`: sin resultados).
- **Vencimiento en el servidor.** Lectura de producción (`auth.sessions`): las 7 sesiones abiertas tienen `not_after`
  nulo, es decir, **las sesiones no vencen por tiempo**: el refresh token renueva el acceso mientras el navegador lo
  conserve. La duración del token de acceso (JWT) es configuración del panel de Supabase: **por verificar**.
- **Cierre por inactividad (implementado).** Tras **30 minutos** sin actividad (teclado, ratón, toque o desplazamiento en
  cualquier pestaña de la app) la 3.0 cierra la sesión; **2 minutos antes** muestra «¿Sigue ahí?» con la cuenta
  regresiva y los botones «Seguir conectado» y «Cerrar sesión» (`frontend/src/config/sesion.ts:7-8`;
  `frontend/src/app/inactividad.tsx:35`; `frontend/src/app/App.tsx:77`). El cierre usa
  `signOut({ scope: 'local' })` (`frontend/src/datos/supabase/index.ts:226`): revoca en Supabase el refresh token de
  **esta** sesión y la borra del navegador, sin sacar a la persona de otro equipo donde esté trabajando. El botón «Salir»
  sigue igual (`signOut()` sin opciones, alcance global por defecto de supabase-js). Si el equipo estuvo suspendido más
  de 30 minutos, la sesión se cierra al despertar. Las pestañas comparten la hora de la última actividad
  (`ce_ultima_actividad`), de modo que trabajar en una mantiene abiertas las demás. Pruebas:
  `frontend/src/dominio/inactividad.test.ts`, `frontend/src/app/Inactividad.test.tsx` (incluye el recorrido completo en la
  app: aviso a los 28 minutos, regreso a la pantalla de ingreso a los 30 y `salir('local')`) y
  `frontend/pruebas/sesion-almacen.test.ts`.
- **`localStorage` o `sessionStorage` (decisión de Erika con DATIC).** `frontend/src/config/sesion.ts:20`
  (`ALMACEN_SESION`) elige el almacén; hoy vale `'local'` (comportamiento de siempre). Con `'pestana'` la sesión va a
  `sessionStorage` (`frontend/src/datos/index.ts:26`): se borra al cerrar la pestaña o el navegador, pero cada pestaña
  nueva pide ingresar otra vez (correo, contraseña y, si aplica, el código de dos pasos). Los enlaces de invitación y de
  recuperación siguen sirviendo porque se usan en la misma pestaña que los abre (`frontend/src/app/App.tsx`,
  `ConfirmarEnlace` y `DefinirClave`). **Recomendación técnica:** `'pestana'` si la app se usa en equipos compartidos;
  con el cierre por inactividad activo, `'local'` es aceptable en equipos personales. **Ninguna de las dos protege el
  token de un XSS** (el código de la página puede leer ambos almacenes): esa protección la dan React, que escapa el texto
  (§7.2), y la CSP (§7.6). Una cookie `HttpOnly` solo es posible con el backend propio (sesión en el servidor, B-59b).
- **Inventario de lo que la 3.0 guarda en el navegador** (búsqueda de `localStorage`, `sessionStorage`, `indexedDB`,
  `caches.` y `document.cookie` en `frontend/src`):

  | Almacén          | Clave                       | Contenido                                     | ¿Sensible?                                   | Fuente                                                        |
  | ---------------- | --------------------------- | --------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------- |
  | `localStorage`   | `sb-<proyecto>-auth-token`  | Token de acceso, refresh token, usuario       | **Sí** (credencial): cierre por inactividad y CSP | supabase-js (`index.mjs:651`)                                 |
  | `localStorage`   | `ce3_tema`                  | `claro` u `oscuro`                            | No                                           | `frontend/src/shared/lib/tema.ts:4`                           |
  | `localStorage`   | `ce_ventana`                | Número de días de la ventana del Centro de mando | No                                         | `frontend/src/features/mando/PantallaMando.tsx:52`, `:218`    |
  | `localStorage`   | `ce_collapsed`              | `1` o `0` (menú lateral recogido)             | No                                           | `frontend/src/features/navegacion/Marco.tsx:93`, `:125`       |
  | `localStorage`   | `ce_ultima_actividad`       | Hora de la última actividad (milisegundos)    | No                                           | `frontend/src/app/inactividad.tsx:10`                         |
  | `sessionStorage` | `ce_mfa_aviso`              | `1` (ya se recomendó activar el segundo factor) | No                                         | `frontend/src/app/App.tsx:16`, `:59-60`                       |
  | Cache Storage    | precache de Workbox         | Solo archivos de la app (pantallas, estilos, íconos) | No: `runtimeCaching: []`, nunca respuestas de Supabase | `frontend/vite.config.ts` (`workbox`)                  |

  **No se guardan** en el navegador datos del negocio: ni listados, ni requerimientos, ni celulares, ni el directorio.
  Lo consultado vive en la memoria de la pestaña (React Query) y se borra al salir (`frontend/src/app/App.tsx`,
  `removeQueries`). IndexedDB y cookies: sin uso.

### 1.3 Código de verificación en dos pasos (MFA)

- **Tipo:** TOTP (aplicación de autenticación). Alta: `sb.auth.mfa.enroll({ factorType: 'totp' })`
  (`frontend/src/datos/supabase/index.ts:239`); verificación al entrar: `challengeAndVerify`
  (`frontend/src/datos/supabase/index.ts:192`); nivel de la sesión: `getAuthenticatorAssuranceLevel`
  (`frontend/src/datos/supabase/index.ts:150`).
- **Lo exige la base, no solo la pantalla** (script 27): `current_rol()` devuelve nulo para el Super administrador si la
  sesión no es `aal2`, tenga o no el código activado; para Alcalde y Control Interno, solo si ya lo activaron
  (`supabase/27_admin_exige_codigo.sql:28-42`). Una sesión sin rol no puede nada (script 36,
  `supabase/36_rol_nulo_niega.sql:4-25`). Las funciones `gestion-cuentas` y `respaldo` repiten la regla
  (`supabase/functions/gestion-cuentas/index.ts:33-43`, `:61-62`; `supabase/functions/respaldo/index.ts:81-82`).
- **Por rol** (`frontend/src/dominio/seguridad.ts:14-18`): obligatoria para el Super administrador; recomendada para Alcalde
  y Control Interno; opcional para secretario y enlace. Hacerla obligatoria para más roles es el punto P14, «pendiente de
  decisión» (`docs/LEY_1581_README.md:189`).

### 1.4 Contraseñas

- **Regla de la app:** mínimo 10 caracteres, con letras y números (3.0: `frontend/src/dominio/seguridad.ts:6-8`; 2.6.2:
  `src/js/08-vistas-catalogos-y-seguridad.js:412`). ASVS pide 12; Erika decidió dejarla en 10 y ajustarla si la política
  de DATIC lo exige (CLAUDE.md del proyecto, línea 116).
- **Límite:** esa regla la aplica la **pantalla**. El mínimo configurado en Supabase Auth está **por verificar**
  (`docs/datic/DOCUMENTO_DATIC.md:685-689`): quien cambie su contraseña llamando directo a la API podría usar una más corta.
- **Contraseñas filtradas:** la protección de Supabase contra contraseñas conocidas (HaveIBeenPwned) está **apagada en
  producción** (aviso `auth_leaked_password_protection`, `docs/datic/evidencias/advisors_seguridad_produccion_2026-12-07.md`,
  punto 5). Según la documentación oficial de Supabase («Leaked password protection is available on the Pro Plan and
  above», https://supabase.com/docs/guides/auth/password-security, consultada el 7-dic-2026), **en el plan gratuito actual no se puede activar**: depende de la decisión
  del plan con DATIC (hallazgo F-1). Activarla, si se cambia de plan, es configuración de autenticación y requiere el «sí»
  de Erika.
- **Cambio de contraseña:** desde «Mi cuenta» (`sb.auth.updateUser`, `frontend/src/datos/supabase/index.ts:223`).

### 1.5 Recuperación de contraseña e invitaciones

- **Recuperación:** «¿Olvidaste tu contraseña?» llama a `resetPasswordForEmail` con la dirección de regreso de la app
  (`frontend/src/datos/supabase/index.ts:204`); el enlace del correo se canjea con `verifyOtp` (`:208`) y la persona define
  la nueva contraseña (`:223`).
- **Invitaciones y cuentas** (función `supabase/functions/gestion-cuentas/index.ts`):
  - Solo la atiende un Super administrador activo con sesión `aal2` (`:54-62`); si no, 401 o 403.
  - Solo correos `@cali.gov.co` (`:21`, `:25-28`) y nombre completo (`:29`); roles de una lista cerrada (`:22`).
  - `invitar`: `inviteUserByEmail` con regreso a `SITIO_URL` (`:102-105`); la persona define su propia contraseña.
  - `preparar`: crea la cuenta **bloqueada** (`ban_duration: '876000h'`) con una contraseña aleatoria que nadie conoce
    (`:128-131`; `claveAleatoria`, `:30`).
  - Cambio de titular de una dependencia: el correo pasa al nuevo titular y la contraseña anterior se reemplaza por una
    aleatoria (`:175-176`).
  - Activar o desactivar: bloquea o desbloquea en Auth (`:239-240`).
  - Cada acción queda en `cuentas_eventos` (`:70-71`), tabla auditada (`supabase/10_cuentas.sql:21`).
- `SITIO_URL` de producción apunta a la dirección `/v3/` desde el 7-dic-2026 (CLAUDE.md del proyecto, «PASO 1 HECHO»).

### 1.6 Creación automática del perfil (hallazgo S-2)

- Un disparador en `auth.users` crea el perfil de toda cuenta nueva con rol `enlace`. Hasta el 7-dic-2026 lo dejaba
  **activo si el correo terminaba en `@cali.gov.co`** (`supabase/01_schema.sql:56-69`; disparador `on_auth_user_created`,
  `:72-74`). Desde el script 45 (ejecutado en prueba y producción el 7-dic-2026) lo crea **siempre inactivo**
  (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`). Lo que sigue en esta sección describe el riesgo tal como se
  encontró, antes del 45.
- **Prueba (PGlite, 7-dic-2026, datos ficticios):** al insertar en `auth.users` una cuenta `@cali.gov.co` (lo que haría un
  registro por la API), el perfil quedó `rol = enlace`, `activo = true`, sin dependencia; `current_rol()` devolvió
  `enlace` y la sesión vio el PDF de prueba del depósito `soportes`. Una cuenta de otro dominio quedó inactiva.
- **Riesgo confirmado (mañana del 7-dic-2026):** el registro público de producción estaba **abierto** (`disable_signup:
false`; exigía confirmar el correo, `mailer_autoconfirm: false`), leído en el punto público `/auth/v1/settings`
  (`docs/datic/evidencias/produccion_conteos_2026-12-07.md`). Antes del 45, cualquier persona con un buzón `@cali.gov.co`
  podía crearse una cuenta activa sin invitación; desde el 45 la cuenta queda inactiva, sin rol, y solo ve su propio perfil
  (`profiles_read`, vigente desde `supabase/05_actividad_informes.sql:35-36`). A esa fecha, de 32 perfiles solo 4 están activos y **ninguno nació del registro
  público** (misma evidencia; dos de las activas, la de Control Interno del 17-nov y la de un secretario del 20-nov, se
  crearon sin invitación: las creó la responsable del proyecto, según ella confirmó el 7-dic-2026). El 45 se unió (PR #110,
  `main` e16397e) y se ejecutó el 7-dic-2026 en prueba y en producción (8/8 verificaciones;
  `docs/backend/VALIDACION_SCRIPT_45.md`).
- **Registro público cerrado (7-dic-2026, decisión de Erika: «okey entonces ciérralo»).** Claude lo cerró en el panel de
  `control-entes-prueba` y de producción: Authentication → Sign In / Providers → «Allow new users to sign up» **apagado**;
  lo demás quedó igual (confirmar el correo encendido; vinculación manual e ingreso anónimo apagados). Comprobado en los
  dos proyectos: `/auth/v1/settings` devuelve `disable_signup: true` y un intento de registro con un correo ficticio
  responde **HTTP 422 `signup_disabled`**. La invitación desde el panel de Supabase sigue funcionando
  (probado en prueba: la cuenta invitada quedó con `invited_at` y con el perfil **inactivo**, lo que confirma el 45). En
  producción, la dirección `/v3/` siguió respondiendo 200 y había 32 perfiles, 4 activos (dato del coordinador). Volver
  atrás: encender la misma opción. Fuente: CLAUDE.md del proyecto, «REGISTRO PÚBLICO CERRADO»; salidas en la evidencia,
  «Notas posteriores». Desde entonces las cuentas se crean **solo por invitación** desde Gestión de cuentas. Que «invitar» y «preparar» de Gestión de cuentas (`gestion-cuentas`) funcionen con el registro cerrado: **por verificar** en prueba (`supabase/45_cuentas_nuevas_inactivas.sql:40-45`).
- **Defensa en profundidad que se mantiene:** (1) el script 45: toda cuenta nueva nace **inactiva**; (2) la corrección de
  L-53 en `gestion-cuentas` (PR #113, `main` b86071c): antes de activar o preparar una cuenta que no nació por invitación
  ni la creó la función, le pone una contraseña aleatoria, le quita los factores de dos pasos y envía el enlace para que el
  titular defina la suya (`supabase/functions/gestion-cuentas/index.ts:95-121`; regla de confianza en
  `gestion-cuentas/reglas.js:33`). Esa corrección está **unida en el repositorio pero sin desplegar** en Supabase: por
  desplegar, primero en prueba; (3) el **script 48** (PR #123, `main` 0151090): una cuenta inactiva solo pasa a activa por
  la acción «activar» de `gestion-cuentas` (que usa `service_role`) o desde el SQL Editor; un cambio directo por la API
  con la sesión de un usuario responde 42501 (`supabase/48_activar_solo_por_funcion.sql:95`, `:119`;
  `docs/backend/SCRIPT_48.md`, «Diseño»). Ejecutado el 7-dic-2026 en `control-entes-prueba` y en producción, 6/6
  verificaciones; en producción, antes y después: 32 perfiles (4 activos), auditoría con 513 filas y 0 eslabones rotos
  (`docs/backend/SCRIPT_48.md`, «Ejecución»). La 3.0 ya activa por la función (`frontend/src/dominio/cuentas.ts:115-120`).
  Por verificar en la app con un caso real: «Activar» en Gestión de cuentas y en «Otras cuentas». Procedimiento de
  revisión de cuentas: `GOBIERNO_Y_OPERACION.md` §6.

---

## 2. Roles y matriz de permisos

### 2.1 Roles

Cinco roles de usuario, fijados por una restricción de la columna `profiles.rol` (`supabase/01_schema.sql:49-50`):
`admin` (Super administrador), `alcalde` (Alcalde / Despacho), `control_interno`, `secretario` y `enlace`. «Su dependencia»
es la de la cuenta (`current_dep()`, `supabase/01_schema.sql:81-84`). El rol `ce_app` del script 37 no es de usuario: es la
conexión técnica del backend, sin permisos propios (`supabase/37_rol_aplicacion.sql:4-8`); **no existe en producción**:
el script 37 no se ha ejecutado allí (requiere el «sí» expreso de Erika; `docs/datic/evidencias/produccion_conteos_2026-12-07.md`).
Sí existe en `control-entes-prueba` desde el 7-dic-2026 en la noche (con el «sí» de Erika para la prueba): 16/16
verificaciones, **sin contraseña** (nadie puede entrar con él hasta que Erika la fije) y solo puede convertirse en
`authenticated`; ninguna función `security definer` le queda ejecutable (`docs/backend/VALIDACION_SCRIPT_37.md` §9). Antes
de llevarlo a producción (B-53b) hay que decidir con DATIC el riesgo de `pg_net` (§9.5). La pantalla solo decide qué se
muestra; la seguridad real la da la base (`frontend/src/dominio/roles.ts:2-3`).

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

### 2.3 Cambios de los scripts 39, 40, 41, 44 y 48 (todos ejecutados en producción)

| Script | Qué cambió en permisos                                                                                                                                                                                                                       | Fuente                                                                         | En producción                                 |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------- |
| 39     | El requerimiento solo se cierra con `cerrar_requerimiento` (PDF y huella obligatorios); Control Interno ya no sube soportes de avances; corrige `pm_resolver_prorroga`                                                                       | `supabase/39_alinear_permisos_planes.sql:181-219`, `:498-527`, `:115-117`      | 7-dic-2026, 16/16 (CLAUDE.md, línea 188)      |
| 40     | Solo la dependencia formula causa y acciones y reporta avances; nadie valida lo que él mismo envió; el plan solo se suscribe con todo validado                                                                                               | `supabase/40_suscribir_y_autovalidacion.sql:102-229`, `:252-320`, `:325-379`   | 7-dic-2026, 12/12 (CLAUDE.md, línea 188)      |
| 41     | No cambia permisos: la auditoría deja de guardar el celular en claro                                                                                                                                                                         | `supabase/41_auditoria_oculta_celular.sql:1-16`                                | 5-dic-2026, 6/6 (CLAUDE.md, línea 128)        |
| 44     | **B11 cerrada:** prórrogas solo por sus funciones (disparador `trg_pm_prorrogas_guard`). **B12 cerrada:** el enlace solo escala requerimientos de su dependencia                                                                             | `supabase/44_prorrogas_y_escalar.sql:153-207`, `:134-150`                      | 7-dic-2026, 8/8 (CLAUDE.md, línea 235)        |
| 48     | Una cuenta inactiva solo se activa por la acción «activar» de `gestion-cuentas` (o el SQL Editor); un cambio directo por la API con sesión de usuario, aunque sea del Super administrador, se rechaza (42501; en la app real, por verificar) | `supabase/48_activar_solo_por_funcion.sql:95-119`; `docs/backend/SCRIPT_48.md` | 7-dic-2026, 6/6 (`SCRIPT_48.md`, «Ejecución») |

La matriz (`MATRIZ_PERMISOS_ROLES.md`) se escribió antes del 44: sus brechas B11 y B12 (`:283-295`) quedaron corregidas por
este script. Siguen abiertas las brechas normativas B1 a B10 (la principal: «Aprobar y suscribir» lo hace Control Interno;
script 43 reservado, `MATRIZ_PERMISOS_ROLES.md:46-49`).

---

## 3. Políticas RLS de cada tabla

**Regla general.** Todas las políticas son para el rol `authenticated`; **ninguna es para `anon`** (consulta de
`pg_policies`). Una sesión sin rol (`current_rol()` nulo: cuenta inactiva o Super administrador sin código) no entra en
ninguna condición. Lo que no tiene política está negado. «Supervisión» = admin, alcalde y control_interno. «Su
dependencia» = `dependencia_id = current_dep()` (o el nombre, `organismo = current_dep_name()`, en tablas con texto).
Fuente de verdad: `supabase/00_instalar_todo.sql` (se cita el script de origen de cada política).

| Tabla                                 | Leer                                                               | Crear                                                                                                                            | Cambiar                                                                                                      | Borrar                                                      | Fuente                                                             |
| ------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `requerimientos`                      | Supervisión todo; secretario y enlace su dependencia               | admin; enlace en su dependencia (nace abierto)                                                                                   | Solo admin (estado, ORFEO, fecha de cierre y soporte solo por `cerrar_requerimiento`)                        | Nadie                                                       | `01_schema.sql:354-363`; guarda `39:498-527`                       |
| `alertas_log`                         | Supervisión                                                        | Solo por `escalar_requerimiento`                                                                                                 | Nadie                                                                                                        | Nadie                                                       | `01_schema.sql:366`, `:373-374`; `44:134-150`                      |
| `audit_log`                           | Supervisión                                                        | Solo los disparadores                                                                                                            | Nadie (bloqueado)                                                                                            | Nadie (bloqueado)                                           | `01_schema.sql:368-372`, `:212-226`                                |
| `profiles`                            | Su propio perfil; supervisión todos                                | Solo el disparador de alta                                                                                                       | Solo admin                                                                                                   | Nadie                                                       | `05_actividad_informes.sql:35`; `01_schema.sql:350`                |
| `config`                              | Toda sesión con rol                                                | — (una sola fila)                                                                                                                | Solo admin                                                                                                   | Nadie                                                       | `01_schema.sql:338-339`                                            |
| `entes`, `dependencias`               | Toda sesión con rol                                                | Solo admin                                                                                                                       | Solo admin                                                                                                   | Nadie                                                       | `01_schema.sql:340-345`                                            |
| `historico_requerimientos`            | Supervisión todo; secretario y enlace su dependencia               | Solo por `cargar_historico` (admin)                                                                                              | Nadie                                                                                                        | Nadie (la carga reemplaza)                                  | `03_historico.sql:44`; `16_carga_excel.sql:49-51`                  |
| `historico_cargas`                    | Supervisión                                                        | Por la carga                                                                                                                     | Nadie                                                                                                        | Nadie                                                       | `16_carga_excel.sql:26`                                            |
| `directorio`                          | Supervisión todo; secretario y enlace su dependencia               | admin y alcalde                                                                                                                  | admin y alcalde                                                                                              | Nadie                                                       | `04_directorio_notificaciones.sql:36-40`                           |
| `notificaciones`                      | Supervisión todo; secretario y enlace su dependencia               | Supervisión                                                                                                                      | Nadie                                                                                                        | Nadie                                                       | `04:43-46`                                                         |
| `accesos`                             | Supervisión todo; cada uno los suyos                               | Cada uno, solo con su propio id                                                                                                  | Nadie                                                                                                        | Nadie                                                       | `05_actividad_informes.sql:28-29`                                  |
| `informes`                            | Supervisión todo; cada uno los suyos                               | Cada uno, solo con su propio id                                                                                                  | Nadie                                                                                                        | Nadie                                                       | `05:30-31`                                                         |
| `cuentas_eventos`                     | Supervisión                                                        | Solo la función `gestion-cuentas`                                                                                                | Nadie                                                                                                        | Nadie                                                       | `10_cuentas.sql:16`                                                |
| `cruce_revision`, `tema_manual`       | Toda sesión con rol                                                | Supervisión (la firma la pone el servidor)                                                                                       | Supervisión                                                                                                  | Supervisión                                                 | `08_cruces_temas.sql:58-61`; disparador `firmar_decision`          |
| `eventos_sistema`                     | Solo admin                                                         | Funciones del servidor y `registrar_error_app` (20 por hora)                                                                     | admin (marcar revisado)                                                                                      | Nadie                                                       | `17_respaldos_y_monitoreo.sql:40-44`, `:49-56`                     |
| `pm_planes`                           | Supervisión todo; dependencia los que creó o donde tiene hallazgos | admin y control interno                                                                                                          | admin y control interno (suscribir exige todo validado)                                                      | admin y control interno (no si hay avances de dependencias) | `28_planes_quien_hace_que.sql:196-214`; `39:105-109`; `40:391-425` |
| `pm_hallazgos`                        | Supervisión todo; dependencia lo suyo                              | admin y control interno                                                                                                          | Según columnas: la dependencia formula; control interno valida (disparador)                                  | admin y control interno                                     | `28:218-236`; `39:110-113`; `40:102-171`                           |
| `pm_acciones`                         | Supervisión todo; dependencia lo suyo                              | Dependencia en formulación (admin y control interno solo pasan la política; el disparador les niega las columnas de formulación) | Según columnas (disparador)                                                                                  | admin; dependencia en borrador o devuelto                   | `13:208`; `28:244-262`; `39:96-100`; `40:184-229`                  |
| `pm_avances`                          | Supervisión todo; dependencia lo suyo                              | Solo por `pm_reportar_avance` (dependencia)                                                                                      | Solo por `pm_revisar_avance`                                                                                 | Nadie directo                                               | `13:218`; `40:285-379`                                             |
| `pm_prorrogas`                        | Supervisión                                                        | admin y control interno, solo «solicitada»                                                                                       | Solo radicado, fecha y observaciones mientras está «solicitada»; la decisión solo por `pm_resolver_prorroga` | Solo «solicitada», por control interno o quien la registró  | `20_norma_cgsc_y_memoria.sql:103-108`; `44:153-207`                |
| `pm_traslados`                        | Supervisión                                                        | admin y control interno                                                                                                          | admin y control interno                                                                                      | admin y control interno                                     | `18_planes_pdf_y_traslados.sql:32-37`                              |
| `pm_informes_avance`                  | Supervisión                                                        | admin y control interno                                                                                                          | admin y control interno                                                                                      | admin y control interno                                     | `20:240-245`                                                       |
| `pm_restauraciones`                   | admin y control interno                                            | Solo por `pm_restaurar`                                                                                                          | Nadie                                                                                                        | Nadie                                                       | `20:264`                                                           |
| `archivo_documentos`                  | Supervisión todo; dependencia solo lo que ella subió               | admin y control interno; dependencia en un plan existente                                                                        | admin y control interno (papelera)                                                                           | Solo admin, y solo lo que está en la papelera               | `20:193-205`; `29_planes_importa_dependencia.sql:119-126`          |
| `pm_avisos` (no existe en producción) | admin y control interno                                            | Función `avisos-planes`                                                                                                          | Nadie                                                                                                        | Nadie                                                       | `24_avisos_planes.sql:36`                                          |

**Vistas.** Las tres vistas (`v_requerimientos`, `v_cumplimiento_organismo`, `v_directorio_verificacion`) se crean con
`security_invoker = true` (`22_fecha_colombia.sql:71`, `03_historico.sql:54`, `07_correo_institucional.sql:52`): aplican la
RLS de quien consulta. En la base instalada, `authenticated` solo tiene `SELECT` sobre ellas (consulta de
`information_schema.table_privileges`). Los permisos sobrantes de `anon` en producción se quitaron con el script 26
(CLAUDE.md del proyecto, «Pendientes de seguridad»).

**Funciones del negocio.** Las escrituras sensibles (cerrar, escalar, reportar y revisar avances, enviar y revisar
formulaciones, resolver prórrogas, importar, restaurar, cargar el histórico) son funciones `security definer` con
`search_path = public` que revisan el rol y la dependencia dentro (lista en §9.3). La protección contra rol nulo la agregó
el script 36 (`36_rol_nulo_niega.sql:4-25`).

**Pruebas.** Estas reglas se prueban rol por rol en PostgreSQL real en cada cambio: `tests/rls.test.mjs`,
`permisos-sobrantes`, `rol-nulo-niega`, `permisos-planes-39-40`, `prorrogas-escalar-44` y `auditoria-oculta-celular`
(`tests/ejecutar-pruebas.cjs:8-14`); detalle en `docs/datic/CALIDAD_Y_PRUEBAS.md`.

---

## 4. Archivos (Supabase Storage)

### 4.1 Depósitos

Los cuatro son **privados** (`public = false`) y limitan tipo y tamaño (tabla `storage.buckets` de la base instalada):

| Depósito     | Qué guarda                                                         | Tipos permitidos      | Tamaño máximo | Fuente                                |
| ------------ | ------------------------------------------------------------------ | --------------------- | ------------- | ------------------------------------- |
| `soportes`   | PDF de respuesta de requerimientos y soportes de avances de planes | PDF                   | 10 MB         | `01_schema.sql:389-391`               |
| `archivo`    | Archivo documental de planes                                       | PDF, Excel, Word, CSV | 50 MB         | `20_norma_cgsc_y_memoria.sql:154-160` |
| `respaldos`  | Copias de seguridad diarias (`.json.gz`)                           | gzip, JSON            | 50 MB         | `17_respaldos_y_monitoreo.sql:18-20`  |
| `plantillas` | Hojas membretadas para «Proyectar respuesta»                       | Word (.docx)          | 5 MB          | `30_proyectar_respuesta.sql:19-21`    |

### 4.2 Políticas de los archivos

| Depósito     | Leer                                                                                        | Subir                                                                      | Reemplazar o borrar                  | Fuente                                                          |
| ------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| `soportes`   | Admin todo; los demás, el PDF de un registro que ven o que subieron (script 46; antes, S-1) | admin, secretario y enlace (cualquier ruta)                                | Nadie (no hay política)              | `01_schema.sql:393-396`; `soportes_ins_pm` cerrada `39:115-117` |
| `archivo`    | Supervisión; la dependencia solo lo que ella subió                                          | admin y control interno; la dependencia en la carpeta de un plan existente | Borrar solo admin                    | `20:163-170`; `29:127-133`                                      |
| `respaldos`  | Solo admin                                                                                  | Solo la función `respaldo` (clave de servicio)                             | La función borra las que pasan de 14 | `17:22-23`; `functions/respaldo/index.ts:40`, `:148`            |
| `plantillas` | Toda sesión con rol                                                                         | Solo admin                                                                 | Solo admin                           | `30:25-36`                                                      |

### 4.3 Hallazgo S-1: soportes visibles para cualquier dependencia (corregido el 7-dic-2026)

- **Estado:** corregido con el script 46 (`supabase/46_soportes_por_dependencia.sql:1-31`, `alter policy` en `:81`),
  unido a `main` (PR #111, aab8def) y ejecutado en `control-entes-prueba` y en producción con 5/5 verificaciones en
  verdadero (dato del coordinador, 7-dic-2026). Ahora un objeto de `soportes` lo lee: el Super administrador; quien puede
  ver el requerimiento o el avance al que pertenece (la condición hereda la RLS de esas tablas); o quien lo subió
  (`46:11-22`). Comprobación en prueba, con 4 cuentas ficticias dentro de una transacción deshecha: el administrador vio 2
  PDF, el enlace de la dependencia 1 solo el de su requerimiento, el de la dependencia 2 solo el suyo y una cuenta inactiva
  ninguno. En producción, simulación de solo lectura con las cuentas activas: el único PDF lo ven el administrador y
  Control Interno; el enlace y el secretario de otras dependencias, no. Storage sí llena el dueño (`owner`) de los objetos
  subidos con sesión (datos del coordinador; informe en `docs/backend/VALIDACION_SCRIPT_46.md`).
- **Riesgo residual (medio; corregido con el 47):** hasta el 47, `cerrar_requerimiento` y `pm_reportar_avance` aceptaban cualquier ruta en `p_path`. Quien
  conozca la ruta exacta de un PDF ajeno (ya no la puede listar; incluye la hora en milisegundos) podría colgarlo de un
  registro suyo y leerlo. Reproducido en PGlite por el validador; arreglo: **script 47** (exigir que el objeto
  exista, sea de quien llama, no esté ya en otro registro y tenga el formato esperado)
  (`docs/backend/VALIDACION_SCRIPT_46.md` §5; `LIMITACIONES_Y_PENDIENTES.md` L-02). **Corregido el 7-dic-2026:** el 47 (PR #114,
  `main` b5df5b0) se ejecutó en prueba y producción con 6/6 verificaciones; en prueba, un PDF ajeno, inexistente, fuera
  de formato o reutilizado se rechazó y el propio cerró (CLAUDE.md, «SCRIPT 47»; `docs/backend/VALIDACION_SCRIPT_47.md`).
- **Cómo era antes:** la política de lectura solo pedía un rol: `bucket_id = 'soportes' and public.current_rol() is not null`
  (`01_schema.sql:393-394`).
- Las rutas son previsibles: `<vigencia>/<radicado>_<hora>.pdf` (`frontend/src/dominio/requerimientos.ts:208-215`) y
  `pm/<plan>/<acción>_<hora>.pdf` (`frontend/src/datos/supabase/index.ts:662`); además, con permiso de lectura se puede
  **listar** el depósito.
- **Prueba (PGlite, 7-dic-2026, datos ficticios):** un secretario de otra dependencia vio en `storage.objects` los dos PDF de
  prueba (uno de requerimiento y uno de avance). La simulación de `storage` es la de `tests/rls.test.mjs`; el
  comportamiento exacto de la API de Storage de Supabase con esta política: **por verificar** en `control-entes-prueba`.
- La pantalla no ofrecía ver PDF ajenos (la RLS de `requerimientos` oculta el registro), pero alguien que usara la API sí
  podía. La corrección hecha (script 46) es la que se proponía aquí: la lectura exige que la ruta pertenezca a un
  requerimiento o avance que la persona puede ver, bajo su propia RLS.
- Relacionado (Baja): `soportes_ins` deja subir a cualquier ruta del depósito (`01_schema.sql:395-396`) y
  `archivo_subir_dep` a la carpeta de **cualquier** plan existente, no solo de los suyos (`29:127-130`). No se puede
  sobrescribir (no hay política de actualización y la app sube con `upsert: false`, `index.ts:663-666`, `:1041-1043`).

### 4.4 URL firmadas y descargas

- PDF de soporte: URL firmada de **300 s** (3.0: `frontend/src/datos/supabase/index.ts:1064`; 2.6.2:
  `src/js/04-capa-de-datos.js:624`). Copias de seguridad: **120 s** (`index.ts:922-924`). Archivo documental: descarga
  directa con la sesión (`index.ts:758`, `:850`).
- **Las descargas no quedan registradas** en ninguna tabla (§6.4).

### 4.5 PDF obligatorio con huella al cerrar un requerimiento

- `cerrar_requerimiento` exige ORFEO de 10 a 20 dígitos, fecha no futura ni anterior a la radicación, y un soporte cuya
  ruta empiece por la vigencia y con huella SHA-256 de 64 caracteres hexadecimales
  (`supabase/39_alinear_permisos_planes.sql:200-205`). Solo el dueño de la dependencia (o admin) cierra (`:196-198`).
- El disparador `trg_req_cierre_guard` impide cerrar o cambiar la respuesta por escritura directa (`39:503-527`).
- **Límite honesto:** la huella la calcula el **navegador** (Web Crypto, `frontend/src/dominio/huella-archivo.ts:10-13`) y
  la base solo revisa su forma; el servidor no recalcula la huella del archivo guardado ni comprueba que el archivo exista
  en el depósito. La app comprueba que el archivo empiece por `%PDF-` (`frontend/src/dominio/requerimientos.ts:200`).

---

## 5. Llaves, secretos y variables de entorno

| Qué                                                                | Dónde vive                                                                                                 | ¿En el repositorio?                          | Fuente                                                                                         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Dirección del proyecto y **clave publicable** (`sb_publishable_…`) | `configuracion.json` (2.6.2) y `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (3.0)                        | Sí, la publicable: es pública por diseño     | `configuracion.json`; `frontend/.env.example:4-6`                                              |
| `SUPABASE_SERVICE_ROLE_KEY` (salta la RLS)                         | Secretos de las funciones de Supabase (la pone Supabase) y secreto de GitHub Actions para la copia externa | No                                           | `functions/*/index.ts` (`Deno.env.get`); `.github/workflows/copia-externa.yml:32`, `:42`       |
| `RESUMEN_CLAVE`                                                    | Secreto de las funciones; la tarea programada lo envía en `x-cron-clave`                                   | No                                           | `functions/respaldo/index.ts:66`, `:73-74`                                                     |
| `SITIO_URL`, `SMTP_USER`, `SMTP_PASS`                              | Secretos de las funciones (SMTP pendiente de DATIC)                                                        | No                                           | `functions/resumen-semanal/index.ts`, `functions/avisos-planes/index.ts`                       |
| `ce_proyecto_url`, `ce_resumen_clave`                              | Bóveda (Vault) de Supabase, leída por las tareas `pg_cron`                                                 | No                                           | `supabase/21_programar_tareas_boveda.sql:25-31`; `docs/RESPALDOS.md` («Secretos de la bóveda») |
| `RESPALDO_CLAVE_CIFRADO`                                           | Secreto de GitHub Actions (cifra la copia externa)                                                         | No                                           | `.github/workflows/copia-externa.yml:33`, `:46`                                                |
| `CE_BD_URL` (backend, rol `ce_app`)                                | Entorno del servidor (aún no existe en producción)                                                         | No; solo el nombre en `backend/.env.example` | `backend/.env.example`                                                                         |

**Barreras automáticas contra claves secretas:**

- 2.6.2: `scripts/build.mjs:57-60` se niega a construir si la clave es secreta (`sb_secret_…`), contiene `service_role` o
  es un JWT con ese rol (S-5, prueba en `tests/build-claves.test.mjs`).
- 3.0: `frontend/src/config/entorno.ts:37-40` rechaza `sb_secret_` y `service_role`; `:44-52` exige la forma de la clave
  publicable y una dirección `https://<proyecto>.supabase.co`.
- Backend: rechaza al arrancar cualquier variable con una clave de servicio (`backend/src/control_entes/core/config.py:165-182`).

**`.gitignore`:** excluye `datos_privados/*` (`.gitignore:7-8`) y `.env` con todas sus variantes salvo `.env.example`
(`:17-19`, S-4); el backend excluye `.env` y `.env.*` (`backend/.gitignore:8-10`). **No excluye** las copias `*.json.gz` o los Excel: que no se
suban depende de la disciplina del equipo (regla en CLAUDE.md, «Seguridad: prohibido sin excepción»). **Escáner de
secretos en CI: gitleaks** en cada PR, en cada envío a `main`, cada lunes y a mano, sobre el historial completo de todas
las ramas (`.github/workflows/secretos.yml`; reglas por defecto más las excepciones documentadas de `.gitleaks.toml` y
`.gitleaksignore`; detalle en §8.3).

**Rotación de llaves:** quién rota cada secreto y cada cuánto está **por definir con DATIC**
(`docs/datic/DOCUMENTO_DATIC.md:638`). El CLAUDE.md del proyecto prohíbe escribir valores de secretos en archivos, commits
o mensajes; los crea Erika en el panel.

---

## 6. Auditoría

### 6.1 Cómo funciona

- **Tabla** `audit_log`: tabla, registro, acción, usuario, fila completa (`payload`), cambios «de → a», huella anterior y
  huella propia (`supabase/01_schema.sql:153-164`).
- **Cadena SHA-256:** cada huella incluye la huella anterior, la tabla, la acción, el registro, el usuario, la hora y los
  datos (`01_schema.sql:166-176`). Un candado (`pg_advisory_xact_lock(727001)`, `:188`) serializa las escrituras para que
  la cadena no se bifurque.
- **El usuario lo pone el servidor** (`auth.uid()`, o «sistema» si no hay sesión; `01_schema.sql:185`), no la app.
- **Inmutable:** disparadores que impiden `UPDATE`, `DELETE` y `TRUNCATE` sobre `audit_log` (`01_schema.sql:212-226`); nadie
  tiene política de escritura (`:368-372`).
- **Verificable:** `verificar_cadena_auditoria()` recorre la cadena y devuelve si está íntegra y el primer eslabón roto
  (`01_schema.sql:248-268`); exige una sesión con rol. En producción: 513 filas y 0 eslabones rotos tras el script 44
  (CLAUDE.md del proyecto, líneas 238-240).
- **Límite conocido:** la fórmula no usa una clave secreta: alguien con acceso de administrador a la base podría
  reconstruir una cadena entera. Guardar fuera de Supabase la huella del último eslabón es el punto P9, pendiente
  (`docs/LEY_1581_README.md:184`).

### 6.2 Qué tablas se auditan

Con disparador `audit_trigger` (consulta de `pg_trigger` en la base instalada): `requerimientos`, `profiles` (cambios y
bajas), `alertas_log`, `entes`, `dependencias`, `directorio`, `notificaciones`, `informes`, `cruce_revision`, `tema_manual`,
`cuentas_eventos`, `historico_cargas`, `pm_planes`, `pm_hallazgos`, `pm_acciones`, `pm_avances`, `pm_traslados`,
`pm_prorrogas`, `pm_informes_avance`, `archivo_documentos` y `pm_avisos` (21; en producción 20, porque no existe
`pm_avisos`: CLAUDE.md del proyecto, líneas 131-132).

**Sin auditoría:** `config` (S-3), `accesos` e `historico_requerimientos` (se registra la carga en `historico_cargas`),
`eventos_sistema` y `pm_restauraciones`.

### 6.3 El celular, oculto desde el script 41

Desde el script 41, `audit_trigger` oculta la columna `telefono` (deja los últimos 4 dígitos) en la fila y en los cambios
**antes** de calcular la huella (`supabase/41_auditoria_oculta_celular.sql:10-16`, funciones `:78-106`). Lo ya guardado no
se toca: en producción quedan 125 filas antiguas con un celular completo; qué hacer con ellas lo deciden Jurídica y DATIC
(decisión C9-b, CLAUDE.md del proyecto, línea 132). Otros datos personales en la auditoría (nombre, correo) siguen en claro
(`41:24`).

### 6.4 Lo que NO se registra

- **Descargas y consultas** de PDF y documentos: no quedan en ninguna tabla (`index.ts:758`, `:850`, `:1064`;
  `docs/datic/AUDITORIA_COMPLETA_7DIC.md:83`). Solo quedan los ingresos (`accesos`) y los informes generados (`informes`).
- **Lecturas** de datos en general (quién vio qué registro).
- Cambios de `config` (S-3).

---

## 7. Validaciones de entrada y ataques comunes

### 7.1 Inyección SQL

- **Apps (2.6.2 y 3.0): cubierto.** No arman SQL: usan la API de Supabase con parámetros (`.from()`, `.rpc()`); la capa
  de datos de la 3.0 está en `frontend/src/datos/supabase/index.ts`, con tipos generados de la base que no compilan con un
  nombre mal escrito (`:49-53`).
- **Funciones SQL:** reciben parámetros tipados; las que arman SQL dinámico se revisaron en scripts anteriores
  (por ejemplo `respaldo_lote` tiene `search_path = ''`, consulta de `pg_proc`); revisión completa de todo SQL dinámico de
  las funciones: **por verificar**.
- **Backend:** `asyncpg` con consultas parametrizadas y candados que revisan el código
  (`backend/tests/unit/test_candados_sql.py`; `docs/datic/AUDITORIA_COMPLETA_7DIC.md:64`).

### 7.2 XSS (inyección de código en la página)

- **3.0: cubierto.** React escapa el texto; 0 usos de `dangerouslySetInnerHTML` y 0 de `innerHTML` en `frontend/src`
  (búsqueda, 7-dic-2026).
- **2.6.2: parcial.** 103 asignaciones de `innerHTML` en `src/js` y una función de escape `esc`
  (`src/js/02-utilidades.js:12-16`) usada 274 veces. Búsqueda de líneas con `innerHTML` e interpolación `${…}` sin `esc(` en
  la misma línea: 8; se revisaron y muestran números o textos fijos (por ejemplo
  `src/js/08-vistas-catalogos-y-seguridad.js:177`, `:180`). No se revisaron una a una las plantillas que se arman en otras
  funciones. La 2.6.2 está retirada (redirige a `/v3/` y la salida `?version=2` venció el 5-dic-2026,
  `src/index.html:5-23`), así que esto pesa poco.
- **Lector de PDF:** `isEvalSupported: false` cierra la ejecución de código de CVE-2024-4367
  (`docs/datic/DOCUMENTO_DATIC.md:642`).

### 7.3 CSRF

- **No aplica a la base ni a las funciones:** la sesión viaja en la cabecera `Authorization: Bearer`, no en cookies (§1.2);
  un sitio ajeno no puede hacer que el navegador la envíe sola. Las funciones de Supabase responden CORS con `*`
  (`supabase/functions/gestion-cuentas/index.ts:16-20`), lo que no abre CSRF porque igual exigen el token.
- **Backend:** CORS con lista cerrada, sin credenciales (`allow_credentials=False`) y solo la cabecera `Authorization`
  (`backend/src/control_entes/main.py:136-143`).

### 7.4 Acceso no autorizado

- **Cubierto en la base:** RLS en las 27 tablas (§3), rol nulo negado (script 36), MFA del Super administrador en la base
  (script 27), funciones del negocio que revisan rol y dependencia.
- **Huecos conocidos:** ruta ajena en `p_path` (riesgo residual de S-1): corregida con el script 47 el 7-dic-2026. S-1 (soportes) se cerró con el script 46; S-2 (alta automática) y las funciones que `anon` podía ejecutar (§9.3), con
  el script 45; ambos el 7-dic-2026. Las brechas B1 a B10 de la matriz son de norma, no de acceso técnico.
- **La 2.6.2** mostraba botones que la base ya rechaza (`MATRIZ_PERMISOS_ROLES.md:304-307`); está retirada desde el
  20-nov-2026 y no se puede abrir desde el 5-dic-2026 (`src/index.html:5-23`), así que ya nadie los ve.

### 7.5 Validación de datos

- **La base valida aunque se salte la pantalla:** formato y unicidad del radicado, fechas, cierre con ORFEO
  (`supabase/01_schema.sql:95-116`), cierre con PDF (`39:200-205`), correos `@cali.gov.co` en el directorio
  (`07_correo_institucional.sql:9-11`).
- **Validación en pantalla:** existe (por ejemplo `frontend/src/dominio/seguridad.ts:6-11`, `requerimientos.ts:200`); no se
  revisó formulario por formulario (**por verificar**).

### 7.6 Cabeceras de seguridad y CSP

- **3.0: CSP con `<meta http-equiv="Content-Security-Policy">`.** GitHub Pages no admite cabeceras propias, así que la
  política va dentro del `index.html` construido, justo después de `<meta charset>` y antes de cualquier guion. La arma
  `frontend/src/config/csp.ts:24` con las mismas variables que usa la app (`VITE_SUPABASE_URL`, `VITE_BACKEND_URL`) y la
  inserta el complemento `cspEnIndice` de `frontend/vite.config.ts:24` solo al construir (`apply: 'build'`, `:28`; el
  servidor de desarrollo de Vite necesita guiones en línea). Política de la 3.0 institucional publicada:

  ```
  default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self' data:;
  connect-src 'self' https://<proyecto>.supabase.co wss://<proyecto>.supabase.co [backend, si está configurado];
  worker-src 'self'; manifest-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'
  ```

  Sin `'unsafe-inline'` ni `'unsafe-eval'`: la construcción no tiene guiones ni estilos en línea, y pdf.js corre con
  `isEvalSupported: false` (`frontend/src/features/planes/leer-plan.ts:84-87`). `img-src data:` es para el código QR del
  segundo factor (llega como `data:image/svg+xml`). La app de prueba (`/prueba/`, datos ficticios) solo se conecta a su
  propio sitio (`connect-src 'self'`). Se agrega `<meta name="referrer" content="strict-origin-when-cross-origin">`.
- **La construcción falla sin CSP.** `npm run build` termina con `node scripts/revisar-csp.mjs`
  (`frontend/package.json:12`), que revisa el `index.html` construido: CSP presente y antes de cualquier recurso,
  `default-src 'self'`, `script-src` solo `'self'` (ningún dominio externo), `object-src 'none'`, `base-uri` y
  `form-action 'self'`, sin `unsafe-*` ni comodines (tampoco dentro de una dirección, como `https://*.dominio`), sin
  guiones ni manejadores en línea, y con la política de referencia. `publicar.yml` construye con `npm run build`, así
  que una 3.0 sin CSP no se publica. Pruebas: `frontend/pruebas/csp.test.ts`.
- **Comprobado en el navegador** (Chrome sin ventana, sobre las construcciones servidas en local): la app de prueba
  abre, se ingresa como Super administrador con su código, recorre nueve pantallas (Centro de mando, Requerimientos,
  Planes, Directorio, Histórico, Informe, Auditoría y otras) y lee un PDF con pdf.js y su worker sin ninguna violación de
  CSP ni error en la consola; la pantalla de ingreso de la construcción institucional abre igual, con la dirección de
  producción en `connect-src`. En ambas, un `fetch` a un dominio ajeno queda bloqueado por la CSP. El ingreso real contra
  Supabase con la CSP puesta (contraseña y código) queda **por verificar** en `/v3/` al publicar (la prueba no se
  conectó a Supabase).
- **Lo que una `<meta>` no puede poner** (el navegador lo ignora en `<meta>`) y se pone como **cabecera HTTP cuando DATIC
  aloje la app** detrás de su servidor o proxy: `frame-ancestors 'none'` (evita que otra página meta la app en un marco),
  `Strict-Transport-Security` (HSTS), `X-Content-Type-Options: nosniff`, `Permissions-Policy` y `report-to` para recibir
  los avisos de violación. Mientras la app siga en GitHub Pages, esas cuatro quedan **no implementadas**.
- **2.6.2:** sin CSP; está retirada (redirige a `/v3/`, `src/index.html:5-23`).
- **Backend:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` y `Cache-Control: no-store` en todas las
  respuestas (`backend/src/control_entes/core/cabeceras_seguridad.py:31-35`); HSTS va en el proxy de DATIC, porque el TLS
  termina allí (`cabeceras_seguridad.py:16-18`).

### 7.7 Fuerza bruta y límites de peticiones

- **Inicio de sesión:** la app no bloquea cuentas ni cuenta intentos; depende de los límites de Supabase Auth (**por
  verificar** en el panel). El código de dos pasos reduce el riesgo para el Super administrador.
- **Errores reportados por la app:** máximo 20 por usuario por hora en la base (`17_respaldos_y_monitoreo.sql:49-56`).
- **Backend:** límite de frecuencia solo para operaciones caras, por copia del proceso
  (`backend/src/control_entes/core/limite_frecuencia.py:1-12`); general por usuario y ruta: no implementado (AD-7).

---

## 8. Dependencias vulnerables y secretos (revisión automática en GitHub Actions)

Todo corre dentro de GitHub Actions; nada se instala en los equipos del equipo de trabajo. Los flujos corren en cada PR, en
cada envío a `main`, cada lunes a las 7:00 a. m. de Colombia y a mano. No llevan filtro de rutas, así que pueden volverse
comprobaciones obligatorias de `main` sin dejar PR «pendientes»; hoy no lo son (las obligatorias son `pruebas`,
`frontend (UTC)`, `frontend (America/Bogota)` y `backend-puerta`).

### 8.1 Dependencias de JavaScript y Python (`.github/workflows/vulnerabilidades.yml`)

| Revisión                     | Qué revisa                                                                                              | Cuándo falla                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `npm audit (.)`              | `package-lock.json` de la raíz (2.6.2), **con** dependencias de desarrollo                             | Alguna vulnerabilidad **alta o crítica con arreglo disponible** |
| `npm audit (frontend)`       | `frontend/package-lock.json` (3.0), **con** dependencias de desarrollo                                 | Igual                                                           |
| `pip-audit (backend)`        | Dependencias exactas de `backend/uv.lock` sin las de desarrollo (las que van en la imagen), con huellas | **Cualquier** vulnerabilidad con versión de arreglo             |

- La política la aplica `scripts/revisar-vulnerabilidades.mjs` (pruebas en `tests/revisar-vulnerabilidades.test.mjs`,
  dentro de `npm test`): lee el informe JSON de cada herramienta, falla solo con lo corregible y lista lo demás como
  aviso. Un informe ilegible (por ejemplo, sin red) también falla: nunca se da por bueno sin revisar.
- `pip-audit` no informa la gravedad; por eso en Python se bloquea toda vulnerabilidad que tenga arreglo.
- **Estado actual:** 0 altas y 0 críticas en las dos carpetas de JavaScript. `cross-spawn` está en 7.1.2 (raíz y
  `frontend/`) y `ws` en 8.23.1 (`frontend/`), las versiones con arreglo. Quedan avisos **moderados** solo en
  herramientas de desarrollo: en la raíz, `glob` → `rimraf` → `flat-cache` → `file-entry-cache` → `eslint` (su arreglo
  es `eslint` 10, cambio mayor); en `frontend/`, `terser`, `glob` → `workbox-build` → `vite-plugin-pwa` y `minimatch` →
  `typescript-eslint` (arreglos con cambio mayor). Lo que llega al navegador no tiene vulnerabilidades conocidas: la raíz
  no tiene dependencias de ejecución (`package.json` solo declara `eslint`, `prettier` y `xlsx` en
  `devDependencies`; la 2.6.2 publicada usa sus librerías desde `vendor/`). Backend: `pip-audit` sin vulnerabilidades
  conocidas.
- **Librerías copiadas en `vendor/`:** no las revisa `npm audit` (no tienen `package.json`). La conocida es `pdf.js` 3.x
  (CVE-2024-4367, ejecución de código con un PDF preparado): las dos apps la usan con `isEvalSupported: false`, que la
  cierra (`src/js/19-planes-de-mejoramiento.js:2700-2703`, `frontend/src/features/planes/leer-plan.ts:84-87`).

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

Fuente: `docs/datic/evidencias/advisors_seguridad_produccion_2026-12-07.md` (consulta de solo lectura del coordinador, 7-dic
2026 06:48 UTC, después del script 44). **54 avisos, todos de nivel WARN; ninguno ERROR.**

### 9.1 `function_search_path_mutable` (15 avisos)

- **Qué dice:** 15 funciones no fijan `search_path`. Son guardas de disparador y utilidades **sin** `security definer`
  (`audit_block_changes`, `org_key`, `pm_touch`, `pm_*_guard`, `req_cierre_guard`, etc.).
- **En claro:** si alguien pudiera crear objetos en un esquema que la función busca primero, podría engañarla. Como se
  ejecutan con los permisos de quien escribe (no del dueño), el riesgo es bajo.
- **Qué se hará:** script numerado que agregue `set search_path = public` a las 15, con guarda de huellas y prueba.

### 9.2 `extension_in_public` (1 aviso)

- **Qué dice:** la extensión `pg_net` está en el esquema `public` en producción (en la prueba está en `extensions`,
  CLAUDE.md del proyecto, «EJECUTADO en control-entes-prueba»).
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
    (`01_schema.sql:76-84`, `03_historico.sql:35-39`).
  - **`verificar_cadena_auditoria`:** rechaza una sesión sin rol (`01_schema.sql:257-259`).
  - **`escalar_requerimiento`:** revisa el rol y, desde el 44, la dependencia del enlace (`44:134-150`).
  - **`org_oficial(text)`:** **no revisa la sesión** y lee el histórico y las dependencias con permisos del dueño
    (`06_directorio_validaciones.sql:24-29`): alguien sin cuenta podría averiguar nombres oficiales de dependencias.
    Efecto acotado (hallazgo AD-23).
  - **Las 15 del negocio** para `authenticated` (`cerrar_requerimiento`, `pm_*`, `cargar_historico`, etc.): es el diseño;
    cada una revisa el rol dentro (por ejemplo `39:190-198`).
- **Por qué pasa:** `01_schema.sql:375` quita a `anon` la ejecución de las funciones que existían en ese momento; las
  creadas después reciben el permiso por defecto de Supabase.
- **Qué se hizo (7-dic-2026):** el script 45 quita `EXECUTE` a `public` y `anon` en las 11 funciones; a las 5 de disparador
  también a `authenticated`; las 6 que se usan con sesión quedan para `authenticated` y `service_role`
  (`supabase/45_cuentas_nuevas_inactivas.sql:128-138`); `hoy_colombia` sigue abierta para la consulta diaria (`45:164-166`).
  Ejecutado en prueba y producción con 8/8 verificaciones (dato del coordinador; `docs/backend/VALIDACION_SCRIPT_45.md`).
  Los 26 avisos de `authenticated` son el diseño: cada función revisa el rol dentro.

### 9.4 `auth_leaked_password_protection` (1 aviso)

- **Qué dice:** está apagada la revisión de contraseñas filtradas en Supabase Auth.
- **En claro:** una persona podría usar una contraseña que ya apareció en filtraciones públicas.
- **Qué se hará:** en el plan gratuito actual **no está disponible** (solo en el plan Pro o superior, https://supabase.com/docs/guides/auth/password-security). Se decide
  con DATIC junto con el plan de producción (F-1); si se cambia de plan, se activa con el «sí» de Erika. Mientras tanto,
  la regla de 10 caracteres con letras y números de la pantalla y el código de dos pasos del Super administrador son las
  defensas.

### 9.5 `pg_net` y el rol `ce_app` del backend (riesgo para decidir con DATIC antes de llevar `ce_app` a producción)

No es un aviso del asesor de Supabase: lo encontró la validación del script 37 (hallazgo V37-5) y se amplió al ejecutarlo
en `control-entes-prueba` el 7-dic-2026 en la noche (`docs/backend/VALIDACION_SCRIPT_37.md` §4 y §9).

- **Qué pasa.** La extensión `pg_net` (la que usan las tareas programadas para llamar a las funciones del servidor) le da a
  PUBLIC, es decir a todo rol de la base, todos los permisos sobre su cola `net.http_request_queue` y sus respuestas
  `net._http_response`, y la ejecución de 12 funciones de `net` (entre ellas `http_get`, `http_post`, `http_delete`,
  `worker_restart` y `wake`; ninguna `security definer`). Fuentes: documentación oficial de Supabase citada en la §4 de la
  validación y lectura (8) de la §9, hecha en `control-entes-prueba`.
- **Por qué importa con `ce_app`.** `ce_app` es el primer rol pensado para entrar a la base desde fuera además de
  `postgres`. En prueba no alcanza `cron`, `extensions`, `vault`, `auth` ni `storage`, pero sí `net` (§9 de la
  validación). Quien tuviera su contraseña, o lograra una inyección SQL en el backend, podría: (1) leer la cola mientras una
  llamada espera (unos segundos, a las 04:00 UTC); por ella pasan las llamadas de las tareas programadas con la cabecera
  `x-cron-clave` (`supabase/21_programar_tareas_boveda.sql:26-27`, `:32-33`, según la validación), y con esa clave la
  función `respaldo` crea copias y borra las que pasen de 14; (2) insertar o borrar llamadas en la cola; (3) **deducido de
  la lista de funciones, no probado**, hacer que la base envíe peticiones HTTP hacia afuera. El cambio a `authenticated`
  por transacción no lo evita: lo dado a PUBLIC vale para todos los roles.
- **Por qué no se corrige desde el proyecto.** El dueño de esos objetos es `supabase_admin`; un rol solo puede revocar lo
  que él concedió y PostgreSQL no permite excluir a un rol de lo dado a PUBLIC (documentación de Supabase citada en la §4).
- **Exposición hoy por `ce_app`: ninguna.** `ce_app` no existe en producción y en prueba no tiene contraseña (§2.1).

**Opciones para que DATIC decida** (no se ha elegido ninguna; cada una dice qué falta verificar):

| Opción                                                 | Qué es                                                                                                                                                                                                                                                                                                                                                                 | Qué resuelve                                     | Qué falta verificar                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A. Aceptar el riesgo con controles                     | La contraseña de `ce_app` se trata como la clave `service_role` y vive solo en el servidor del backend; candado en el código del backend que prohíba nombrar `net.`, `vault.` y `cron.`; si la contraseña se expusiera, cambiar `ce_resumen_clave` / `RESUMEN_CLAVE`; que `respaldo` no acepte dos copias en pocos minutos (recomendaciones de la §4 de la validación) | Reduce la probabilidad; no quita el permiso      | Que la lista blanca de SQL del backend ya rechace `net.*` (por su diseño solo deja llamar funciones de sus listas y nombres `esquema.objeto` conocidos, `backend/src/control_entes/core/sql_permitido.py:16-18`, `:37-49`; **sin prueba específica todavía**) |
| B. Limitar por red quién se conecta                    | Que solo la dirección del servidor del backend pueda abrir conexiones directas o por el pooler                                                                                                                                                                                                                                                                         | Sin la red correcta, la contraseña sola no basta | Si el plan de Supabase elegido lo permite y cómo se aplica al pooler (**por verificar** en la documentación y el plan; punto (c) de la §4)                                                                                                                    |
| C. Otro mecanismo para las tareas programadas          | Que las llamadas con la clave no pasen por la cola de `pg_net` (p. ej. programarlas desde fuera, en GitHub Actions como ya corren `copia-externa.yml` y `mantener-activo.yml` (estas dos no usan la clave `x-cron-clave`), o desde un servidor de DATIC)                                                                                                               | Saca la clave de la cola                         | Diseño y ensayo; mientras `pg_net` siga instalada, `ce_app` conserva sus funciones (salidas HTTP); si se puede desinstalar en Supabase sin afectar otras piezas: **por verificar**                                                                            |
| D. Alojar la base donde DATIC controle las extensiones | Supabase autoalojado (B1) o PostgreSQL propio (B2), donde DATIC administre las extensiones y sus permisos (en B2 `pg_net` no viene instalada salvo que se agregue; en B1, por verificar)                                                                                                                                                                               | Quita el problema de raíz                        | B1: si trae `pg_net` con los mismos permisos (L-36, no probado); B2: exige el backend completo (L-13) y reemplazar `pg_cron`/`pg_net`                                                                                                                         |

Decisión: con DATIC, **antes** de ejecutar el script 37 en producción (B-53b), que además exige el «sí» expreso de Erika
(CLAUDE.md, «SÍ DE ERIKA AL SCRIPT 37»). Fila en `LIMITACIONES_Y_PENDIENTES.md`: L-59.

---

## 10. Ley 1581 de 2012 (datos personales)

Revisores definidos por Erika (CLAUDE.md del proyecto, línea 60): **DATIC** (parte técnica; política de seguridad de la
información, NTC ISO/IEC 27001) y el **Departamento de Planeación** (decreto que adopta la política de tratamiento de datos
personales; **número del decreto: por verificar**). Agenda completa: `docs/LEY_1581_README.md`.

### 10.1 Qué datos personales se guardan (columnas de la base instalada)

| Grupo de titulares                   | Tabla y columnas                                                                                                                                                                                                        | Fuente                                                                 |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Funcionarios con cuenta              | `profiles.email`, `profiles.nombre`; correos en `pm_avances.reportado_email` y `revisado_email`, `archivo_documentos.subido_email`; identificadores de usuario en `accesos`, `audit_log.usuario`, `created_by`, `*_por` | `01_schema.sql:45-53`; consulta de `information_schema.columns`        |
| Gabinete y titulares de dependencias | `directorio.nombre`, `telefono` (celular), `correo`; `dependencias.secretario_nombre`, `correo`, `telefono`; `notificaciones.destinatario`, `telefono`, `correo`, `mensaje`                                             | `04_directorio_notificaciones.sql`; `07_correo_institucional.sql:8-14` |
| Titulares de los entes de control    | `entes.titular_nombre`, `titular_cargo`                                                                                                                                                                                 | consulta de columnas                                                   |
| Particulares citados (ciudadanos)    | Texto libre: `requerimientos.asunto`, `historico_requerimientos.asunto` y `observaciones`; contenido de los PDF                                                                                                         | `docs/LEY_1581_README.md` §A                                           |
| Todo lo anterior, copiado            | `audit_log.payload` y `cambios`; copias de seguridad diarias (`respaldos`) y externa                                                                                                                                    | `01_schema.sql:153-164`; `docs/RESPALDOS.md`                           |

- **Cédulas:** no hay columnas de cédula o documento de identidad (búsqueda de `cedula`/`documento` en las columnas: solo
  `pm_hallazgos.causa_documento` y `pm_informes_avance.documento_id`, que no son de personas). Pueden aparecer dentro de
  los textos libres y de los PDF.
- **Datos sensibles o de menores:** no hay columnas propias; podrían venir en textos o PDF (punto P16, «por verificar»,
  `docs/LEY_1581_README.md:191`).

### 10.2 Cómo se protegen hoy

- Acceso por rol y dependencia en la base (§3); auditoría inmutable (§6).
- **Enmascarado en pantalla:** `ocultarDatosPersonales` (3.0, `frontend/src/dominio/historico.ts:201-230`) y `maskPII`
  (2.6.2, `src/js/10-historico-y-directorio-datos.js:395`) ocultan cédulas y nombres de particulares en el asunto. Se
  aplica **en el navegador**: la base entrega el texto completo (punto P13, pendiente, `docs/LEY_1581_README.md:188`).
- **Celular oculto en la auditoría nueva** (script 41, §6.3).
- **Copia externa cifrada** con AES-256 (`.github/workflows/copia-externa.yml:50`); el cifrado no es autenticado (hallazgo
  F-5).
- Transporte por HTTPS (GitHub Pages y Supabase).

### 10.3 Qué falta (con su gravedad)

| Falta                                                                                             | Gravedad | Estado y fuente                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aviso de privacidad en la app (ingreso y donde se piden datos)                                    | Alta     | P2 pendiente; 0 menciones de «privacidad» en `src/js` y `frontend/src` (`AUDITORIA_COMPLETA_7DIC.md:187`)                                                                                                                                                                                   |
| Política de tratamiento de datos de la Alcaldía aplicada a esta app                               | Alta     | P1 por verificar (`docs/LEY_1581_README.md:171`)                                                                                                                                                                                                                                            |
| Canal y registro de consultas y reclamos de titulares (10 y 15 días hábiles)                      | Alta     | P5 y P15 pendientes (`:175`, `:190`)                                                                                                                                                                                                                                                        |
| Contratos con encargados (Supabase, GitHub, correo) y transmisión internacional (base en East US) | Alta     | P6 por verificar (`:176`)                                                                                                                                                                                                                                                                   |
| Procedimiento de incidentes de seguridad                                                          | Alta     | P7 pendiente (`:177`)                                                                                                                                                                                                                                                                       |
| Inscripción en el Registro Nacional de Bases de Datos                                             | Media    | P4 por verificar (`:174`)                                                                                                                                                                                                                                                                   |
| Retención y borrado según la TRD; auditoría frente a supresión                                    | Media    | P10 y P11 pendientes (`:185-186`)                                                                                                                                                                                                                                                           |
| **Cifrado del celular** (pgcrypto con la clave en Vault; script 42)                               | Media    | Decidido por Erika el 5-dic-2026; **sin hacer**: no existe `supabase/42_*` (listado de `supabase/`)                                                                                                                                                                                         |
| Cifrado de las copias de Supabase                                                                 | Media    | P27 pendiente (`:214`)                                                                                                                                                                                                                                                                      |
| Enmascarado en el servidor                                                                        | Media    | P13 pendiente (`:188`); B-38 en curso en el backend (rama `feat/backend-b38`, sin unir): celular con la regla C0 de Erika; asunto igual que hoy hasta que Erika decida P-09 con Jurídica; P-27 (contenido de la auditoría) también abierta (`docs/backend/PREGUNTAS_ABIERTAS.md:16`, `:35`) |
| 125 filas antiguas de auditoría con celular completo                                              | Media    | Decisión C9-b de Jurídica y DATIC                                                                                                                                                                                                                                                           |

---

## 11. Debilidades que deben volverse tareas

| Id    | Debilidad                                                                                                      | Gravedad                                                                      | Propuesta                                                                                                                   | Requiere                                                                                  |
| ----- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| S-1   | Cualquier cuenta activa lee todos los PDF de `soportes`                                                        | **Alta**                                                                      | **Hecho** con el script 46; el `p_path` ajeno (media), **hecho** con el script 47                                           | 46 y 47 ejecutados el 7-dic-2026 en prueba y producción                                   |
| S-2   | Alta automática de cuentas `@cali.gov.co` como `enlace` activo (registro público abierto, confirmado el 7-dic) | **Alta**                                                                      | **Cerrado de raíz:** registro público apagado el 7-dic-2026 (decisión de Erika) y script 45 (perfiles inactivos): **hecho** | Ejecutado el 7-dic-2026 en prueba y producción; L-53 corregida en código, falta desplegar |
| AD-8  | Sin CSP ni cabeceras de seguridad | Alta | **Hecho en la 3.0:** CSP y política de referencia con `<meta>`, revisadas en cada construcción (§7.6). Falta `frame-ancestors`, HSTS y `nosniff` como cabeceras HTTP | DATIC (servidor o proxy) |
| §9.4  | Contraseñas filtradas sin revisar                                                                              | Alta                                                                          | Requiere plan Pro o superior (no disponible en el gratuito); decidir con DATIC (F-1) y activar                              | DATIC (plan); «sí» de Erika                                                               |
| §9.5  | `pg_net` al alcance del rol `ce_app` (leer la cola con `x-cron-clave`; salidas HTTP, no probado)               | Alta antes de producción (fuente: media en prueba, por decidir en producción) | Elegir con DATIC entre las opciones A a D de la §9.5                                                                        | DATIC; antes de B-53b y del «sí» de Erika                                                 |
| §10.3 | Ley 1581: aviso, política, titulares, contratos, incidentes                                                    | Alta                                                                          | Jurídica, DATIC y Planeación                                                                                                | Fuera del código                                                                          |
| §9.3  | Funciones `security definer` ejecutables por `anon` (incluida `org_oficial`)                                   | Media                                                                         | **Hecho** con el script 45 (`45:128-138`)                                                                                   | Ejecutado el 7-dic-2026 en prueba y producción                                            |
| §8    | Moderadas en herramientas de desarrollo cuyo arreglo exige un cambio mayor (`eslint` 10, `vite-plugin-pwa`, `typescript-eslint`) | Baja | Actualización en una tarea aparte; Dependabot, `npm audit`, `pip-audit`, Trivy y gitleaks corren en CI | Validación de otro agente |
| S-3   | `config` sin auditoría                                                                                         | Media                                                                         | Disparador `audit_trigger` en `config` (script numerado)                                                                    | Ensayo en prueba                                                                          |
| §6.4  | Descargas de PDF no registradas                                                                                | Media                                                                         | Registro de descargas (función o backend, B-34)                                                                             | Decisión con Jurídica                                                                     |
| §1.3  | MFA solo obligatorio para el Super administrador                                                               | Media                                                                         | P14: obligatorio para Control Interno y Alcalde                                                                             | Decisión de Erika                                                                         |
| §1.4  | Mínimo de 10 caracteres solo en pantalla                                                                       | Media                                                                         | Fijar el mínimo en Supabase Auth                                                                                            | «Sí» de Erika                                                                             |
| §4.5  | La huella del PDF la calcula el navegador                                                                      | Baja                                                                          | Recalcularla en el servidor (backend, módulo `archivo`)                                                                     | Backend                                                                                   |
| §9.1  | 15 funciones sin `search_path` fijo                                                                            | Baja                                                                          | Script numerado                                                                                                             | Ensayo en prueba                                                                          |
| §9.2  | `pg_net` en `public`                                                                                           | Baja                                                                          | Revisar con las tareas programadas                                                                                          | Ensayo en prueba                                                                          |
| S-4   | `frontend/.env.local` no estaba en `.gitignore`; sin escáner de secretos en CI | Baja | **Hecho:** `.env.*` excluido salvo `.env.example`, con prueba. Falta el escáner en CI | Escáner: ninguno especial |
| S-5   | `build.mjs` no rechazaba `sb_secret_` | Baja | **Hecho:** `scripts/build.mjs:57-58` con `tests/build-claves.test.mjs` | — |
| §1.2 | Sesiones sin vencimiento por tiempo en Supabase (`not_after` nulo) y sesión en `localStorage` | Media | **Hecho:** cierre por inactividad de 30 minutos con aviso. Por decidir: `sessionStorage` (`ALMACEN_SESION`) y vencimiento de sesiones en el panel de Supabase | Decisión de Erika con DATIC |
| §4.3  | `archivo_subir_dep` permite subir a planes de otras dependencias                                               | Baja                                                                          | Limitar a planes donde la dependencia tiene hallazgos                                                                       | Script numerado                                                                           |

---

## 12. Lo que quedó «por verificar»

1. (Resuelto el 7-dic-2026: el registro público estaba **abierto**; S-2 es Alta. Ese mismo día se cerró en prueba y
   producción: `disable_signup: true`. Evidencia: `docs/datic/evidencias/produccion_conteos_2026-12-07.md`.)
2. (Resuelto el 7-dic-2026: comportamiento de `soportes_read` comprobado en `control-entes-prueba` con cuentas ficticias y en
   producción con una simulación de solo lectura; `docs/backend/VALIDACION_SCRIPT_46.md`.)
3. Duración del token y de la sesión, mínimo de contraseña y límites de intentos configurados en Supabase Auth.
4. (Resuelto con la documentación oficial: bcrypt; contraseñas filtradas solo en el plan Pro o superior.) Queda por
   verificar solo el plan que se elija con DATIC.
5. (Resuelto: `pip-audit` del backend corre en GitHub Actions, §8.)
6. Igualdad completa entre las políticas y funciones de producción y las del repositorio (AD-15).
7. Plantillas `innerHTML` de la 2.6.2 que se arman fuera de la línea de asignación; validación formulario por formulario.
8. SQL dinámico dentro de todas las funciones del servidor.
9. Número del decreto de la política de tratamiento de datos de la Alcaldía.
10. (Resuelto: la 2.6.2 está retirada y no se puede abrir desde el 5-dic-2026, `src/index.html:5-23`.)
11. Scripts 47 y 48 en la app real: cerrar un requerimiento con un PDF real; «Activar» en Gestión de cuentas y en «Otras
    cuentas»; que un cambio directo por la API con la sesión del administrador responda 42501 (`docs/backend/SCRIPT_48.md`).
12. `pg_net` (§9.5): que `ce_app` pueda de verdad enviar peticiones HTTP hacia afuera (deducido, no probado); que la lista
    blanca de SQL del backend rechace `net.*`; si el plan de Supabase permite limitar por red las conexiones directas y del
    pooler.
13. Conteo de disparadores de producción después del script 48 (uno más en `profiles`).

---

## 13. Cómo repetir la lectura de la base (para DATIC)

1. Instalar PGlite aparte (como hace `.github/workflows/pruebas.yml:17-21`) y crear la simulación de Supabase de
   `tests/rls.test.mjs:28-40`.
2. Ejecutar `supabase/00_instalar_todo.sql`.
3. Consultar: `select schemaname, tablename, policyname, cmd, roles, qual, with_check from pg_policies order by 1, 2, 3;`,
   `select relname, relrowsecurity from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace;`,
   `select * from storage.buckets;` y los disparadores de `pg_trigger` que no son internos.
4. En un proyecto real de Supabase, las mismas consultas de solo lectura en el SQL Editor muestran el estado verdadero
   (producción incluida), que es lo que falta para cerrar el punto 6 de §12.
