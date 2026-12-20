# Validación del PR #240: función `gestion-cuentas`

Rama `fix/gestion-cuentas-errores`, partiendo de 21bd53c. Validador distinto del implementador, 20-dic-2026.
**Veredicto: aprobado con correcciones** (en esta misma rama). Durante esta validación la función no se desplegó ni se ejecutó nada en Supabase.

> Después de la validación, el 20-dic-2026, se desplegó en `control-entes-prueba`, se ejecutó §5 (comprobaciones 1 a 9 y
> robot, correctas) y se desplegó en producción: [EJECUCION_GESTION_CUENTAS_PR_240.md](EJECUCION_GESTION_CUENTAS_PR_240.md).

Archivos citados: `index.ts` y `reglas.js` de `supabase/functions/gestion-cuentas/`. El servidor de Auth se consultó en el
código público de `supabase/auth` (rama master, 20-dic-2026); la versión exacta instalada en el proyecto está por verificar.

## 1. Errores encontrados y corregidos

| N.º | Gravedad | Qué pasaba en 21bd53c | Corrección |
|---|---|---|---|
| V-1 | Alta | La 3.0 llama a `cambiar_correo` también al corregir solo el celular o el cargo (`PantallaCuentas.tsx:80-81`). Con el mismo titular, la función reiniciaba su contraseña, ponía `activo = true`, **quitaba el bloqueo** y enviaba el enlace: una cuenta preparada o desactivada quedaba abierta para la misma persona. Antes del PR el bloqueo de Auth lo impedía, así que el PR lo agravaba | Mismo correo (en el perfil y en Auth) y mismo nombre, sin nada pendiente: no se toca la cuenta y el mensaje lo dice |
| V-2 | Alta | `cambiar_correo` y `activar_invitar` aceptaban la cuenta de quien llama: cierra sus sesiones, cambia su contraseña y le quita el segundo factor. El único Super administrador podía quedarse fuera | Rechazo 400, igual que en las demás acciones |
| V-3 | Media | Las guardas de «su propia cuenta» comparaban texto; PostgreSQL y Auth entienden el mismo uuid en mayúsculas, sin guiones o entre llaves | `idDe`: solo la forma canónica |
| V-4 | Media | Cambio de titular a medias (Auth con el correo nuevo, perfil con el anterior) y luego «Activar»: respondía «se envió el enlace» al correo del titular **anterior**. Auth responde 200 sin enviar nada si el correo no existe (`recover.go`), y el nuevo titular quedaba activo sin enlace | El enlace va al correo de Auth, se corrige el perfil y el mensaje lo avisa |
| V-5 | Media | En el mismo estado, «Invitar» o «Preparar» con el correo anterior encontraba el perfil viejo y activaba la cuenta que ya es de otra persona | Se detiene sin tocar nada si el correo de Auth es otro |
| V-6 | Media | «Clave temporal» sobre una cuenta a medias ponía la marca de confianza: entregaba una clave inútil (faltaba quitar el segundo factor ajeno) y «Activar» ya no lo corregía | Rechazo 409: repetir primero la acción pendiente |
| V-7 | Baja | Auth combina `user_metadata` clave por clave (`models/user.go`, `UpdateUserMetaData`): el nuevo titular heredaba `debe_cambiar_clave` del anterior. El simulador de las pruebas la reemplazaba entera y lo ocultaba | Se borra con `null`; simulador corregido |

Con las pruebas nuevas, el código de 21bd53c falla; el corregido pasa.

## 2. Lo que se revisó y está bien

- **Quién puede llamar:** sesión válida, perfil `admin` activo y `aal2`; no cambió. Se agregaron pruebas de rechazo (sin `aal2`, inactivo, otros roles, sesión inválida).
- **Bloqueo:** `876000h` es una duración válida y `none` deja `banned_until` nulo (`admin.go`, `Ban`). Una cuenta bloqueada no ingresa con contraseña (`token.go`) ni renueva la sesión (`tokens/service.go`).
- **Contraseña y correo:** cambiar la contraseña cierra todas las sesiones; cambiar el correo anula los enlaces pendientes (`admin.go`). Los factores vienen en `getUserById` (`findUser` carga el usuario con ellos).
- **Marca en `false`:** en el historial de `supabase/`, solo este PR la escribe en `false`; las cuentas que nunca la tuvieron siguen la regla de siempre. No cambia el trato de las cuentas existentes. (No se consultó producción.)
- **Fallos a mitad de camino:** no queda una cuenta inactiva con acceso a datos ni se envía el enlace antes de terminar.
- **Claves:** la temporal solo va en el campo `clave`; ni en el mensaje ni en el registro (con prueba nueva).
- **Script 48:** la función escribe con `service_role`, que la guarda admite. **`10_cuentas.sql:9`:** los tres nombres nuevos se guardan con uno admitido.
- **3.0 y backend:** mismos campos de entrada y salida; el backend envía el uuid en forma canónica (`rutas.py:59`) y reenvía el cuerpo igual.

## 3. Riesgos que quedan (no los introduce este PR)

1. Un token de acceso ya emitido sirve contra la base hasta que vence (duración configurada: por verificar). Tras «Cambiar titular», la cuenta sigue activa, así que el saliente con la aplicación abierta podría ver datos ese rato. Si es urgente: desactivar, esperar y luego cambiar el titular. Al desactivar no ocurre, porque el perfil queda inactivo.
2. No hay candado entre dos administradores: en acciones simultáneas sobre la misma cuenta gana la última, y dos administradores podrían desactivarse entre sí en el mismo instante. Si quedan datos distintos entre Auth y el perfil, V-4 y V-5 lo detectan; se repite la acción. Sin administradores, se recupera desde el SQL Editor.
3. «Reenviar enlace» responde «enviado» aunque el correo no tenga cuenta: Auth no lo informa.
4. La comprobación de tipos marca 2 avisos que ya estaban en 21bd53c (`req` sin tipo y dos campos opcionales de `mensajeCuenta`); no cambian el funcionamiento.

## 4. Pruebas

- `node tests/gestion-cuentas.test.mjs`: `OK: 377 verificaciones` (antes 332).
- Mutaciones propias: 28 de 28 detectadas. En la primera pasada sobrevivieron 2 (espacios del nombre y clave temporal en el registro) y se agregaron sus pruebas.
- Auth y la base están simulados: lo real se comprueba con la lista siguiente.

## 5. Comprobaciones en `control-entes-prueba` después de desplegar

Solo con cuentas ficticias. Guardar antes la versión actual. Desplegar `index.ts` y `reglas.js` juntos, con `verify_jwt` igual que hoy (false).

1. Llamada sin sesión: 401. Con sesión de admin sin código (`aal1`): 403. Con sesión de Control Interno: 403.
2. Preparar una cuenta: `banned_until` con valor, `activo = false`, `ce_cuenta_segura = true`; evento `invitar` con `detalle.operacion = preparar`.
3. En esa cuenta preparada, «Cambiar titular» cambiando solo el celular: mensaje «no cambió… Sigue sin activar», `banned_until` y `activo` iguales, `recovery_sent_at` sin cambio y sin evento nuevo.
4. «Activar e invitar»: `banned_until` nulo, `activo = true`; evento `activar` con `operacion = activar_invitar`.
5. Clave temporal: ingresa y pide cambiarla; evento `enlace_clave` con `operacion = clave_temporal` y sin la clave.
6. A esa cuenta, sin cambiar la clave y con un segundo factor inscrito, cambiarle el titular a otro correo y nombre: 0 filas en `auth.mfa_factors` y en `auth.sessions`, `debe_cambiar_clave` ausente, `ce_cuenta_segura = true`, `banned_until` nulo, perfil con el correo y nombre nuevos, `factores_quitados = 1`. La clave anterior ya no ingresa.
7. Corregir solo el celular de una cuenta activa con segundo factor: conserva contraseña, sesión y factor.
8. Desactivar desde «Otras cuentas»: `banned_until` con valor, `activo = false` y no puede ingresar. Activar de nuevo: ingresa.
9. Con la propia cuenta del administrador, `cambiar_correo`, `activar_invitar` y `desactivar`: 400 y todo igual.
10. Al final: auditoría sin eslabones rotos y correr el robot E2E completo.
