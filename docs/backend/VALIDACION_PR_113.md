# Validación del PR #113 · gestion-cuentas con el registro público abierto (L-53)

- Fecha: 7-dic-2026. Validador independiente (no escribió el código del implementador).
- Rama `fix/gestion-cuentas-registro-abierto`. Recibida en 80ef035 (sobre main aab8def). Puesta al día con origin/main
  ca3bf11 (unión 15f8825, sin choques). Correcciones del validador: c48971c.
- Sin Supabase: nada se desplegó ni se ejecutó en `control-entes-prueba` ni en producción.

## Veredicto

**APROBADO CON OBSERVACIONES**, después de las correcciones del validador (c48971c). El diseño del implementador es
correcto y las pruebas fallan sin la corrección; el validador encontró y corrigió 5 defectos (sección 2). Quedan 5
observaciones que no se corrigen en este PR (sección 3); ninguna impide unirlo, pero la O1 y la O2 deben quedar
anotadas para DATIC.

## 1. Qué se verificó (con su fuente)

| # | Pregunta | Resultado |
|---|----------|-----------|
| 1 | ¿Cambiar la contraseña desde la llave de servicio cierra las sesiones del atacante? | Sí. supabase/auth (master): `internal/api/admin.go` llama `user.UpdatePassword(tx, nil)` cuando viene `password`; `internal/models/user.go` `UpdatePassword` con `sessionID == nil` llama `Logout(tx, u.ID)`, y `internal/models/sessions.go:364-366` borra TODAS las sesiones (y con ellas los refresh tokens). También borra los tokens de un solo uso (confirmación, recuperación, cambio de correo). Versión del servidor de Auth del proyecto: por verificar (se leyó la rama master). |
| 2 | ¿app_metadata se combina o se reemplaza? | Se combina clave por clave (`models/user.go` `UpdateAppMetaData`): la marca no borra `provider`/`providers`. |
| 3 | ¿El usuario puede ponerse la marca él mismo? | No: `app_metadata` solo con llave de servicio (auth-js 2.65.0, `src/lib/types.ts:396-404`). `user_metadata` sí la escribe el usuario, y la regla la ignora (prueba 2h). |
| 4 | ¿Existen en la versión importada los métodos usados? | `jsr:@supabase/supabase-js@2.45.4` depende de `@supabase/auth-js` 2.65.0 (`npm view @supabase/supabase-js@2.45.4 dependencies`). En ese paquete: `getUserById` (GoTrueAdminApi.ts:221), `updateUserById` (:243), `mfa.deleteFactor` (:51, :311); tipos `ban_duration`, `email_confirm`, `app_metadata` (types.ts:404-430), `User.invited_at` (:335) y `created_at` (:339). |
| 5 | ¿getUserById trae los factores de dos pasos? | Sí: el servidor carga el usuario con `Eager()` (`models/user.go` `findUser`) y `Factors` es `json:"factors,omitempty"`. |
| 6 | ¿Falla cerrada? | Sí: `asegurar` (index.ts:100-122) devuelve error si no puede leer la cuenta, cambiarle la clave o quitarle un factor, y en los 4 llamados (index.ts:140, 184, 212, 309) se responde 400 ANTES de poner `activo = true`. Pruebas 2i y 2m. |
| 7 | ¿Flujos legítimos intactos? | Invitar nuevo (2e), reactivar invitado (2f), preparar → activar e invitar (2g), cambiar titular y clave temporal (2k, dejan la marca: index.ts:237 y 284), desactivar (2k; index.ts:302-307 bloquea). |
| 8 | ¿Se puede activar escribiendo directo en `profiles`? | SÍ, pero solo el Super administrador: `profiles_upd` (supabase/01_schema.sql:350-351) y `grant update` (01_schema.sql:379). Ver observación O1. La 2.x, que lo hacía (src/js/04-capa-de-datos.js:579-580), está retirada (src/index.html:5-23 redirige a /v3/). La 3.0 ya no lo hace para activar (frontend/src/dominio/cuentas.ts:107-124). |
| 9 | ¿La prueba nueva corre de verdad en GitHub? | Los workflows usan `node-version: 22` (.github/workflows/pruebas.yml:13, frontend.yml:21, publicar.yml:43). `module.stripTypeScriptTypes` existe desde Node 22.13 (documentación de Node; no se pudo comprobar en un Node 22 local). Antes del validador, si faltaba, la prueba salía con 0 «se omiten» (defecto). El registro de GitHub de 80ef035 no se pudo leer (la API pide sesión: HTTP 403), así que si corrió antes es «por verificar». Ahora falla (tests/gestion-cuentas.test.mjs:24-29): un GitHub en verde con c48971c prueba que corrió. |

## 2. Defectos encontrados y corregidos por el validador (c48971c)

1. **invited_at no basta** (reglas.js:11-44). Invitar un correo que ya existe SIN confirmar (p. ej. desde el panel,
   «Invite user») no crea otra cuenta: reenvía la invitación y pone `invited_at` conservando la contraseña de quien la
   registró (supabase/auth `internal/api/invite.go`: si existe y no está confirmada, no hay error; `internal/api/mail.go`
   `sendInvite`: `InvitedAt = now`). Con la regla anterior esa cuenta contaba como «de confianza» y NO se reiniciaba.
   Ahora se exige que haya NACIDO por invitación: `invited_at` entre 0 y 5 minutos después de `created_at`
   (`VENTANA_INVITACION_MS`, reglas.js:30). Reenviar la invitación a una cuenta legítima no aceptada la deja fuera, sin
   daño: no tiene contraseña propia todavía. Prueba 2l.
2. **Verificación en dos pasos del atacante** (index.ts:113-121). Si quien registró la cuenta inscribió un TOTP, tras
   el reinicio el titular real quedaba bloqueado (se le pediría un código que no tiene) y ni la clave temporal lo
   arreglaba. Ahora `asegurar` quita los factores (`admin.auth.admin.mfa.deleteFactor`); si falla, no activa. El evento
   anota `factores_quitados`. Prueba 2m. Los factores de una cuenta de confianza no se tocan.
3. **Comodines de ilike** (index.ts:90, reglas.js:44-47). `usuarioPorCorreo` usaba `.ilike('email', correo)` y el
   correo admite `_` y `%` (index.ts:27). «juan_perez@…» encontraba también a «juanXperez@…»: con este PR eso habría
   reiniciado la contraseña de OTRA persona. Ahora se escapan `\`, `%` y `_`. Prueba 2n. (El defecto venía de antes.)
4. **«Otras cuentas» con datos viejos** (PantallaCuentas.tsx:349). La fila no se recargaba al guardar: desactivar y
   volver a activar en la misma pantalla veía `p.activo = true` y guardaba `activo = true` directo en `profiles`, sin la
   función. Ahora recarga la lista (la clave de la fila incluye `activo`, PantallaCuentas.tsx:678). Prueba nueva en
   frontend/src/app/Cuentas.test.tsx.
5. **Prueba que se omitía en silencio** (tests/gestion-cuentas.test.mjs:24-29): ahora sale con 1.

## 3. Observaciones que quedan (no corregidas aquí)

- **O1 · Camino directo en profiles.** El Super administrador aún puede poner `activo = true` con PostgREST
  (01_schema.sql:350-351, :379) sin pasar por la función. Ninguna pantalla de la 3.0 lo hace ya para activar. Cerrarlo
  de raíz exige un script nuevo (disparador que solo deje pasar de inactivo a activo a `service_role`), con número a
  asignar por el coordinador y ensayo en prueba. Propuesta, no hecho.
- **O2 · Ventana del token de acceso.** Cerrar las sesiones no invalida el token de acceso (JWT) ya emitido: PostgREST
  solo revisa la firma y la vigencia. Si el atacante tenía sesión (la cuenta confirmada: según la memoria del proyecto,
  el filtro del correo institucional abre los enlaces solo), tras «Activar» puede usar su último token hasta que venza
  (vigencia del JWT del proyecto: por verificar en el panel; Supabase usa 3600 s por defecto). Opciones: vigencia más
  corta, o preparar la cuenta (queda asegurada y bloqueada) y activarla una hora después. Decisión de Erika/DATIC.
- **O3 · Desactivar desde «Otras cuentas»** solo escribe `profiles.activo = false` (cuentas.ts:117-121) y no bloquea en
  Auth, a diferencia de la acción `desactivar` de la función (index.ts:302-307). Los datos quedan protegidos (RLS
  exige `activo`, 01_schema.sql:76-79), pero conviene pasarlo por la función. Venía de antes.
- **O4 · Correo ocupado al cambiar titular.** Si alguien registró antes el correo del titular nuevo, «Cambiar titular»
  responde 409 «Ese correo ya pertenece a otra cuenta» (index.ts:230-231). Venía de antes; hay que resolverlo a mano.
- **O5 · Otros métodos de ingreso: por verificar en el panel** (Authentication > Sign In / Providers): teléfono,
  inicio anónimo, vinculación manual de identidades y proveedores OAuth deben estar apagados. Si alguno estuviera
  encendido, quien tuvo sesión pudo agregar un teléfono o una identidad que `asegurar` no quita. Los enlaces mágicos y
  códigos por correo van al buzón del titular, no al atacante.

## 4. Mutaciones (se quita la corrección por partes; las pruebas deben fallar)

Función unida con `scripts/funcion-para-pegar.mjs` y alterada con sed; se corre con `CE_GC_FUENTE=<archivo>`.

| Mutación | Resultado |
|----------|-----------|
| index.ts de main (sin la corrección) | FALLA: «la contraseña de quien registró la cuenta sigue sirviendo» |
| cuentaDeConfianza siempre true | FALLA (misma) |
| asegurar sin contraseña (solo desbloquea) | FALLA (misma) — probada en 80ef035 |
| invitar / preparar / activar_invitar / activar sin `asegurar` (4 mutaciones) | FALLAN las 4 |
| falla abierta al no poder leer la cuenta | FALLA — probada en 80ef035 |
| la marca en user_metadata cuenta | FALLA — probada en 80ef035 |
| invited_at basta (sin ventana) | FALLA: «invited_at posterior al registro no basta para confiar» |
| sin escapar los comodines | FALLA |
| sin quitar factores | FALLA |
| error al quitar un factor ignorado | FALLA |
| reglas.js puro sin ventana | FALLA |
| frontend: guardarOtraCuenta escribe `activo` directo / sin la rama de activar | FALLAN 2 y 1 pruebas |
| frontend: FilaOtra sin recargar / la pantalla guarda directo | FALLA la prueba nueva de pantalla en los dos casos |
| Node sin stripTypeScriptTypes (simulado con `--import`) | sale con 1 (antes 0) |

## 5. Comandos ejecutados (salida real, c48971c)

- Raíz: `npm run formato:revisar` → «All matched files use Prettier code style!»; `npm run lint` → sin errores;
  `npm test` → salida 0, «OK: 111 verificaciones de gestion-cuentas» en UTC y en America/Bogota, «Todas las pruebas
  pasaron en UTC y America/Bogota.» (las pruebas con PGlite se omiten sin `CE_PGLITE`, como siempre; corren en GitHub).
- frontend: `npm run formato:revisar` → OK; `npm run lint` → sin errores; `npx tsc --noEmit -p .` → salida 0;
  `npx vitest run` → «Test Files 100 passed (100) · Tests 422 passed (422)».
- Node local v24.22.1.

## 6. Ensayo en `control-entes-prueba` (pendiente; lo hace el coordinador con las reglas de Supabase)

Antes: desplegar la función requiere el procedimiento de la regla de Supabase (CLAUDE.md, «Seguridad»): descargar la
versión actual, pegar la unida (`node scripts/funcion-para-pegar.mjs gestion-cuentas` desde c48971c o posterior) con la
misma configuración (Verify JWT como hoy). Lectura previa: que el 45 esté instalado en prueba (cuentas nuevas
inactivas) y la configuración de O5. Correo: toda acción con enlace envía un correo real a una dirección @cali.gov.co;
usar direcciones que Erika controle o aceptar el rebote (decisión de ella).

Cuentas ficticias (crear desde el panel, Authentication > Users > Add user, con contraseña y «Auto Confirm User»; así
quedan sin `invited_at` ni marca, igual que una del registro público ya confirmada, y sin enviar correo):

1. `prueba.l53.a@cali.gov.co` (contraseña conocida X). Comprobar que con X se ingresa y que el perfil está inactivo.
   Desde la 3.0: Cuentas y roles > Otras cuentas > Activo «Sí» > Guardar. Esperado: mensaje «Cuenta activada. La cuenta
   no se creó por invitación, así que se reinició su contraseña…»; ingresar con X FALLA («Invalid login credentials»);
   un refresh token obtenido antes FALLA; en SQL (solo lectura):
   `select email, invited_at, created_at, banned_until, email_confirmed_at, raw_app_meta_data->'ce_cuenta_segura' from auth.users where email like 'prueba.l53.%';`
   → marca true, banned_until nulo; `select count(*) from auth.sessions where user_id = '<id>';` → 0;
   `select accion, detalle from public.cuentas_eventos order by id desc limit 3;` → `activar` con `clave_reiniciada`
   true y `factores_quitados` 0.
2. `prueba.l53.b@cali.gov.co` igual que la 1, pero con «Activar e invitar» (si aparece) o «Invitar usuario» con ese
   correo. Esperado: mensaje «…ya existía y no se creó por invitación…», NO dice «Invitación enviada», X ya no sirve.
3. `prueba.l53.c@cali.gov.co` creada con «Preparar cuenta» desde la app (sin correo). Esperado: marca true,
   banned_until en el futuro; luego «Activar e invitar»: mensaje de siempre, `clave_reiniciada` false.
4. Desactivar la 3 desde la función (botón de la fila de dependencias) → banned_until en el futuro y no puede ingresar;
   activarla de nuevo → «Cuenta activada.» sin reinicio.
5. Comodines: con `pruebaxl53@cali.gov.co` creada (Add user), preparar `prueba_l53@cali.gov.co` desde la app → se crea
   una cuenta NUEVA; la de `pruebaxl53` no cambia (misma huella de `encrypted_password`:
   `select md5(encrypted_password) from auth.users where email = 'pruebaxl53@cali.gov.co';` antes y después).
6. (Opcional) Factor de dos pasos: ingresar con la cuenta 1 recreada, inscribir un TOTP y activarla → `auth.mfa_factors`
   sin filas para ese usuario y `factores_quitados` 1.
7. Al final: dejar las cuentas ficticias desactivadas. Borrarlas es «borrar datos»: requiere el «sí» de Erika.
