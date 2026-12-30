# Guía paso a paso: conectar la 3.0 al servidor propio

Escrita el 20-dic-2026 sobre `main` `06f353f` y validada ese día por otro agente, con correcciones
([VALIDACION_PR_247.md](VALIDACION_PR_247.md)). Lo que no se pudo comprobar dice «por verificar».

**Estado (28-dic-2026):** pasos 2 a 8 hechos, adelantados frente a las fechas propuestas de la hoja de abajo. El servidor real
`control-entes-backend` corre `be6c519` con los grupos **lectura** y **requerimientos** encendidos (`completo`); **planes** y
**sistema y cuentas** siguen apagados (pasos 9 y 10). Lo realmente ejecutado está en la sección 9.

---

## Hoja de Erika

**Qué vamos a hacer.** Hoy la aplicación habla directo con la base de datos (Supabase). Va a pasar por nuestro propio servidor, que está en
una empresa llamada Render. Lo hacemos por partes, una cada día hábil. La dirección de la aplicación no cambia y las personas no
tienen que hacer nada.

**Si el servidor se cae,** la aplicación vuelve sola a la base y se sigue trabajando.

| Cuándo | Lo que te toca a ti | Tiempo (estimado) |
|---|---|---|
| Sábado 26 o lunes 28-dic | Abrir Supabase → *Usage* y leer conmigo si el consumo empezó de cero | 5 min |
| Lunes 28-dic | Decir «sí» a crear en la base real el usuario que usará el servidor. Nace sin contraseña: nadie puede entrar con él | 2 min |
| Martes 29-dic | En Render: crear el servidor y copiar los valores que te doy. Después, crear la contraseña y pegarla donde te indico | 45 min |
| Miércoles 30-dic | Decir «sí» a publicar la aplicación con todo apagado. No se debe notar ningún cambio | 5 min |
| Lunes 4-ene | Leer el informe, decir «sí» y encender la **lectura** | 15 min |
| Martes 5-ene | Igual, con **requerimientos** | 15 min |
| Miércoles 6-ene | Igual, con **planes** | 15 min |
| Jueves 7-ene | Igual, con **sistema y cuentas** | 15 min |
| Viernes 8-ene | Leer el informe. Si todo está bien, pasar el servidor de ensayos al plan gratuito | 10 min |

Son fechas propuestas. Si un día algo sale mal, se repite ese día y lo demás se corre. Nunca se encienden dos partes para recuperar tiempo.

**En Render vas a ver dos servidores con nombres parecidos**

| Nombre | Para qué es |
|---|---|
| `control-entes-backend` | El **de verdad**. Aquí se enciende y se apaga |
| `control-entes-backend-prueba` | El de **ensayos**, con datos inventados. No se toca |

Antes de cambiar algo, mira el nombre arriba en la página. Si dice «prueba», estás en el equivocado.

**Cómo apagar todo tú sola**

1. Entra a <https://dashboard.render.com> y abre `control-entes-backend` (sin «prueba»).
2. En el menú de la izquierda: **Environment**.
3. Busca `CE_GRUPOS_API` y borra lo que tiene al frente. Déjala vacía.
4. Botón **Save and deploy**. Espera unos minutos.
5. Para comprobar, abre la dirección del servidor terminada en `/api/v1/interruptor`. Debe decir `{"grupos":{}}`.

Esto sirve siempre, también con el monitor encendido.

Si no te deja o no entiendes algo: **Settings** → abajo, **Suspend**. Eso para el servidor, y la aplicación sigue con la base, como hoy.

**Apaga sin preguntarle a nadie si:** varias personas no pueden trabajar, alguien ve datos que no son de su dependencia, o la pantalla
Auditoría dice que la cadena está dañada. Apagar no borra nada. Después me cuentas y buscamos la causa.

**Si el monitor está encendido (desde el paso 7, si su ensayo salió bien)**

- Cada vez que cambies `CE_GRUPOS_API` para **encender**, escribe también en `CE_MONITOR_ENCENDIDO_EL` la fecha y hora de ahora, así:
  `2026-12-28 07:30`. Luego *Save and deploy*. Si la escribes mal, no pasa nada grave: todo queda apagado y lo repites.
- **Si un día amanece todo apagado** (`{"grupos":{}}` sin que nadie lo apagara), el servidor se reinició. Nadie perdió trabajo: la gente
  sigue con la base, como hoy. Me avisas, revisamos el registro y, si no hay nada raro, escribes la hora de ahora y *Save and deploy*.
- **Si el monitor apagó un grupo,** antes de cualquier otro *Save and deploy* quita ese grupo de `CE_GRUPOS_API`.

**Lo que nunca se hace**

- Escribir la contraseña o la cadena de conexión en un chat, un correo, un archivo, una foto o un documento. Quien la tenga puede
  entrar a la base como si fuera cualquier persona. Yo no la veo.
- Prestar tu usuario de Render o dejarlo abierto en otro equipo. Ahí se puede leer esa cadena.
- Usar el botón **Delete** (borrar) o **Rollback** en `control-entes-backend`. Para parar sirve *Suspend*.
- Poner o quitar otra variable por tu cuenta.

**Cuando ya esté conectada, una vez por semana (10 minutos):** Configuración → Salud del sistema, sin avisos nuevos de «volvió a
Supabase»; Auditoría → verificar; que exista la copia de anoche; y el consumo en Supabase (*Usage*) y en Render (*Billing*).

---

## 1. Antes de empezar: qué falta corregir

La sección 6 trae todos los huecos. Estos condicionan pasos concretos. H-3, H-4, H-7, H-8, H-9, H-12 y H-15 quedaron corregidos en el
PR #249 (rama `fix/huecos-conexion`, validado con correcciones: `VALIDACION_PR_249.md`): el día de cada paso se comprueba que esté unido y
que el servidor que se usa corra ese código (`/salud`, campo `commit`).

| Hueco | Frena | Si no está corregido |
|---|---|---|
| H-3 · el servidor no revisa que base, proyecto y entorno coincidan | Paso 5 | Es obligatoria la revisión a mano del paso 5 |
| H-4 · en Render no se puede abrir la consola del servidor | El monitor | Se conecta sin monitor: no hay apagado automático ni aviso |
| H-9 · publicar no revisa la dirección del servidor | Paso 6 | Es obligatoria la revisión a mano del paso 6 |
| H-15 · la dirección puede no ser la que uno supone | Pasos 5 y 6 | La sesión de todos llegaría a un servidor ajeno |

Con el PR #249 unido: H-3 lo impide el servidor al arrancar; H-4 se resuelve con `CE_MONITOR_ENCENDIDO_EL` (sección 3, monitor); H-9 y
H-15 los revisan `scripts/comprobar-backend.mjs` y la lista cerrada `frontend/backends-autorizados.json` antes de publicar. Las revisiones a
mano de los pasos 5 y 6 se hacen igual, como segunda barrera.

### 1.1 Qué servidor sirve la base real

**Decidido por el coordinador (20-dic-2026):** se crea un servicio Starter **nuevo**, `control-entes-backend`, para la base real. El
actual, `control-entes-backend-prueba`, queda para ensayos con la base de prueba.

Se descartó cambiar la base del servicio actual: el servidor real se llamaría «prueba» para siempre, y las protecciones del código que
se guían por ese nombre dejarían de servir.

**Pasar el de ensayos al plan gratuito (paso 11).** Una respuesta antigua del foro de Render dice que se puede
(<https://community.render.com/t/subscription-plan-changed/20083>); la documentación oficial solo describe el paso contrario
(<https://render.com/docs/free>). **Por verificar en el panel.** Si no deja, se suspende el actual y se crea uno gratuito llamado
`control-entes-backend-prueba-gratis`: pasa la guarda de construcción y la del ensayo local, pero hay que agregarlo a
`backend/tests/carga/guardas.py:83` y a la lista de servidores de «Render al día» (`SERVICIOS` en `scripts/render-al-dia.mjs`, o la
variable `CE_RENDER_URLS` de GitHub con la lista completa). Mientras tanto se pagan los dos.

Desde aquí, **SERVIDOR DE ENSAYOS** = `https://control-entes-backend-prueba.onrender.com` y **SERVIDOR REAL** = la dirección que muestre
el panel al crear `control-entes-backend`. **No se da por hecho que sea** `https://control-entes-backend.onrender.com`: si otra persona ya
tiene ese nombre, Render agrega letras al final (H-15). El 20-dic-2026 esa dirección respondía 404, sin servidor detrás.

---

## 2. Pasos 1 a 6: preparar con todo apagado

### Paso 1 · Comprobar que la cuota de Supabase volvió a empezar

- **Quién:** Erika abre el panel; Claude calcula. **Cuándo:** desde el 26-dic. **Cuánto:** 5 minutos (estimado).
- **Lectura previa:** el ciclo que cierra el 25-dic iba en 5,288 GB de 5 GB; la aplicación real usó solo 0,07 GB
  (`PRUEBA_CARGA_B44.md` §4.3).
- **Qué se hace:** Supabase → organización → *Usage* → *Egress*. Anotar consumo, fechas del ciclo y si hay un aviso de
  restricción. Abrir la aplicación: debe cargar normal.
- **Resultado esperado:** ciclo nuevo, consumo cerca de 0 y sin aviso de límite superado.
- **Después:** Claude activa en GitHub `e2e-app-real.yml`. Ojo: al activarlo vuelve también su corrida automática de lunes a viernes a
  las 6:30 a. m. (`e2e-app-real.yml:24-25`), que gasta cuota sin que nadie la pida. `backend-carga.yml` sigue desactivado: conectar
  no exige lanzar ninguna carga.
- **Volver atrás:** desactivar el flujo otra vez.
- **Detiene el avance:** consumo sin reiniciar, aviso de restricción o respuestas 402. En ese caso **no** se conecta: se espera o
  se pasa a un plan de pago.

### Paso 2 · Última corrida del robot

- **Quién:** Claude. **Cuánto:** máximo 45 minutos por corrida (`e2e-app-real.yml:39`).
- **Lectura previa:** `main` en verde y ningún otro robot en curso.
- **Qué se hace:** *Actions* → `e2e-app-real.yml`, rama `main`, con `solo_preparar` sin marcar. Primero sin `con_backend` y luego
  con él.
- **Resultado esperado:** 10 de 10 y 13 de 13. Es lo que dio contra la Supabase local (`E2E_SUPABASE_LOCAL.md` §4). Contra
  `control-entes-prueba` con el servidor propio, la única corrida dio 10 de 13, antes de la corrección
  (`GUIA_ENSAYO_CONEXION_LOCAL.md` §9.6).
- **Después:** leer otra vez *Usage*, anotar cuánto gastó cada corrida y **desactivar el flujo** hasta terminar la conexión. Mientras
  tanto se usa `e2e-app-real-local.yml`, que no gasta cuota.
- **Volver atrás:** no cambia nada de la aplicación. Lo que deja en la base de prueba está en `PRUEBAS_APP_REAL.md` §4.
- **Detiene el avance:** cualquier caso en rojo. Se busca la causa; no se repite «a ver si pasa».
- **Nota:** aquí el servidor corre dentro de GitHub. Esta prueba no demuestra nada de Render.

### Paso 3 · Cerrar los huecos que frenan

- **Quién:** Claude, con un agente que corrige y otro que valida. **Cuándo:** antes del paso 5. **Cuánto:** por estimar.
- **Qué se hace:** unir el PR #249, rama `fix/huecos-conexion` (H-3, H-4, H-7, H-8, H-9, H-12 y H-15), validado con correcciones.
- **Lectura previa:** que el servidor de ensayos siga arrancando con sus variables de hoy. La validación lo comprobó con una copia de
  ellas, también con espacios, barra final, el pooler en el 6543 y `sslmode=require` (`VALIDACION_PR_249.md` §2); si aun así no
  arrancara, Render deja funcionando el anterior y lo dice en *Logs*.
- **Resultado esperado:** PR unido y GitHub en verde. En el servidor de ensayos, `/salud` muestra el commit nuevo y `/salud/lista` dice
  «ok».
- **Volver atrás:** un PR que deshaga el cambio. Nada de esto toca la aplicación publicada.
- **Detiene el avance:** que el servidor de ensayos no arranque con el código nuevo. Sin H-3 se puede seguir solo con la revisión a
  mano del paso 5.

### Paso 4 · El usuario del servidor en la base real (script 37), sin contraseña

- **Quién:** Claude ejecuta con el «sí» expreso de Erika **de ese día**. **Cuánto:** 15 minutos (estimado).
- **Lectura previa:** copia de la noche anterior presente, total de filas de auditoría y 0 eslabones rotos. Y
  `supabase/consultas/lectura_previa_37.sql` en el proyecto `xnerfqmjgunqddpwpoep`; debe salir:
  1. PostgreSQL 17;
  2. `puede_dar_authenticated` en `true` y `createrole_self_grant` vacío;
  3. `ce_app` no existe (0 filas);
  4. sin pertenencias (0 filas);
  5. ningún ajuste llamado `search_path`, `role`, `session_authorization`, `timezone` o `datestyle`, ni que empiece por `request.`,
     `pm.` o `req.`;
  6. ninguna función privilegiada abierta al público;
  7. en las consultas 7 y 8, solo objetos de `net` (riesgo aceptado, L-59). Cualquier otro se revisa antes; si aparece uno de
     `vault` que descifre secretos, no se ejecuta.
- **Qué se hace:** Claude ejecuta `supabase/37_rol_aplicacion.sql`. Huella MD5 leída el 20-dic-2026:
  `9ed3f85378fb55d2d78d5a8cfaeab683`. Si cambió, se revisa por qué. **La contraseña no se pone hoy:** se crea en el paso 5, cuando ya hay
  dónde pegarla, para no tener que guardarla en ninguna parte.
- **Resultado esperado:** las 16 columnas en `true` (así salió en prueba, `VALIDACION_SCRIPT_37.md` §9). Mismas filas de auditoría y 0
  rotos. Para las personas no cambia nada.
- **Volver atrás:** `supabase/consultas/deshacer_37.sql`, con el «sí» de Erika: quita ingreso, contraseña y pertenencia de `ce_app`. No
  borra datos. El rol queda en la lista de la base, sin poder entrar. Si ya hay grupos encendidos, **primero** se apagan.
- **Detiene el avance:** una columna en `false` o una lectura previa distinta.

### Paso 5 · El servidor real en Render, apagado

- **Quién:** Erika en el panel; Claude comprueba desde afuera. **Cuánto:** 45 minutos (estimado).
- **Lectura previa:** pasos 3 y 4 listos, `main` en verde, la transferencia gastada este mes en *Billing* y el ingreso a Render protegido
  con segundo paso de verificación (<https://render.com/docs/login-settings>; si el plan Hobby lo ofrece: por verificar).

**5.1 · Crear el servidor, todavía sin la base.** *New* → *Web Service* → repositorio `seguimiento-control-entes-cali/control-entes`.

| Campo | Valor |
|---|---|
| Name | `control-entes-backend` |
| Language | Docker |
| Branch | `main` |
| Root Directory | `backend` |
| Region | Virginia (la misma del servicio actual) |
| Plan | Starter |
| Health Check Path | `/salud` |
| Auto-Deploy | **Off** durante la conexión (H-5) |

Variables. **Ninguna de esta tabla es secreta:**

| Variable | Valor exacto | Por qué |
|---|---|---|
| `CE_ENTORNO` | `produccion` | Cierra `/docs` y exige base en `/salud/lista` |
| `CE_ORIGENES_PERMITIDOS` | `https://seguimiento-control-entes-cali.github.io` | Solo el sitio publicado; sin `/control-entes` |
| `CE_SUPABASE_URL` | `https://xnerfqmjgunqddpwpoep.supabase.co` | La base real |
| `CE_SUPABASE_CLAVE_PUBLICABLE` | El valor de `supabaseAnonKey` en `configuracion.json` (empieza por `sb_publishable_`) | Es pública por diseño |
| `CE_AUTH_MODO` | `jwks` | Acepta sesiones de ese proyecto y de ningún otro |
| `CE_ALMACEN_MODO` | `supabase` | Por defecto está apagado: sin esto los PDF y las plantillas responden 503 |
| `CE_FUNCIONES_MODO` | `supabase` | Por defecto está apagado: lo usa el grupo 4 |
| `CE_PROCESOS` | `1` | Starter tiene 512 MB; dos procesos piden 1 GB (`INSTALACION_SERVIDOR.md` §4.1) |
| `CE_BD_POOL_MIN` | `1` | Comprueba la conexión al arrancar |
| `CE_BD_POOL_MAX` | `10` | El valor por defecto, el indicado para 512 MB |
| `CE_PROXIES_CONFIABLES` | `0` | Así no se puede falsear la dirección de quien se conecta (H-12, `INSTALACION_SERVIDOR.md` §6) |
| `CE_NIVEL_REGISTRO` | `INFO` | El valor por defecto |
| `PORT` | `8000` | Le dice a Render dónde escucha el servidor (si no, espera el 10000) |
| `CE_GRUPOS_API` | **vacía** | Todo apagado. Si el panel no admite una variable vacía, no se crea: es lo mismo |
| `CE_MONITOR_MODO` | `apagado` | Hasta ensayar el monitor en el servidor de ensayos (paso 7) |

No escribir `CE_AUTH_EMISOR`, `CE_AUTH_AUDIENCIA` ni `CE_AUTH_JWKS_URL`: los valores por defecto salen de `CE_SUPABASE_URL`
(`core/auth_config.py:92-99`).

**Alto.** Copiar la dirección que muestra el panel, arriba: es el SERVIDOR REAL. Claude comprueba `/salud` (200, con el commit de
`main`), `/salud/lista` (**503**, `{"estado":"no_lista","base":"no_configurada"}`: todavía no tiene la base, es lo correcto) y el
interruptor (`{"grupos":{}}`). Si algo no sale así, no se crea la contraseña.

**5.2 · Crear la contraseña y pegarla (Erika sola, todo seguido).**

1. En Supabase, proyecto **control-entes** (la dirección del navegador trae `xnerfqmjgunqddpwpoep`): **Connect** → **Transaction pooler**.
   Copiar solo el servidor, lo que termina en `.pooler.supabase.com`.
2. Claude deja este texto en un archivo (no tiene ningún secreto) y le dice a Erika qué escribir en PowerShell para abrirlo
   (`iex (gc archivo -raw)`). Crea una contraseña nueva y **nunca la muestra**:

   ```powershell
   & {
   $servidor = (Read-Host 'Servidor (termina en .pooler.supabase.com)').Trim()
   if ($servidor -notmatch '^[a-z0-9.-]+\.pooler\.supabase\.com$') { throw 'Ese no es el servidor. Empiece de nuevo.' }
   $r = [Security.Cryptography.RandomNumberGenerator]::Create()
   $b = New-Object byte[] 32; $r.GetBytes($b); $clave = -join ($b | ForEach-Object { $_.ToString('x2') })
   $sal = New-Object byte[] 16; $r.GetBytes($sal)
   $kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($clave, $sal, 4096, [Security.Cryptography.HashAlgorithmName]::SHA256)
   $h = New-Object Security.Cryptography.HMACSHA256 -ArgumentList (,$kdf.GetBytes(32))
   $ck = $h.ComputeHash([Text.Encoding]::ASCII.GetBytes('Client Key')); $sk = $h.ComputeHash([Text.Encoding]::ASCII.GetBytes('Server Key'))
   $st = [Security.Cryptography.SHA256]::Create().ComputeHash($ck)
   Set-Clipboard ('alter role ce_app password ''SCRAM-SHA-256$4096:' + [Convert]::ToBase64String($sal) + '$' + [Convert]::ToBase64String($st) + ':' + [Convert]::ToBase64String($sk) + ''';')
   $null = Read-Host 'PASO A copiado. Peguelo en el SQL Editor de control-entes, oprima Run y vuelva. Luego Enter'
   Set-Clipboard "postgresql://ce_app.xnerfqmjgunqddpwpoep:${clave}@${servidor}:6543/postgres?sslmode=require"
   $null = Read-Host 'PASO B copiado. Peguelo en Render, control-entes-backend, variable CE_BD_URL, y guarde. Luego Enter'
   Set-Clipboard 'listo'; 'Terminado. Cierre esta ventana.'
   }
   ```

3. **Paso A.** En el SQL Editor del proyecto **control-entes**, consulta nueva, pegar y *Run*. Debe decir «Success. No rows returned». Lo
   que se pega es la huella, no la contraseña. Borrar el texto y no guardarlo.
4. **Paso B.** En Render, mirar que arriba diga `control-entes-backend`, **sin «prueba»**. *Environment* → agregar `CE_BD_URL` → pegar →
   *Save and deploy*.
5. Volver a PowerShell, Enter, y cerrar la ventana. Si Windows guarda historial del portapapeles (tecla Windows + V), vaciarlo.

La contraseña no queda anotada en ninguna parte, a propósito: si se necesita otra, se repite 5.2 y la anterior deja de servir. La cadena
**nunca** va a un secreto de GitHub: los flujos de GitHub son de prueba. No usar `GUIA_PRUEBA_REAL_B41.md`, que es la de la base de
prueba (H-14).

- **Si la cadena se pegó en el servidor de ensayos o en cualquier otro sitio:** borrarla de ahí y repetir 5.2 enseguida. Es grave: ese
  servidor aceptaría sesiones de prueba sobre la base real (H-3).
- **Si se canceló a la mitad:** repetir 5.2 desde el principio. Nadie usa todavía el servidor.
- **Revisión a mano (por H-3; el servidor ya se niega a arrancar con un cruce, esto es la segunda barrera).** Erika confirma, sin mostrar la pantalla, que en `control-entes-backend` la cadena dice
  `ce_app.xnerfqmjgunqddpwpoep`, `:6543` y `sslmode=require`; que `znyodmfsuqegjhaknggt` (la de prueba) no está en ninguna variable; y que
  en *Events* de `control-entes-backend-prueba` no hay un cambio de variables de hoy.
- **Resultado esperado** (lo mira Claude, sin sesión):

| Consulta | Respuesta |
|---|---|
| `GET /salud` | 200, `estado: ok`, `commit` = `main` |
| `GET /salud/lista` | 200, `{"estado":"lista","base":"ok"}` |
| `GET /api/v1/interruptor` | 200, `{"grupos":{}}` |
| `GET /api/v1/identidad/yo` sin sesión | 401 |
| `GET /docs` | No abre la documentación |
| `GET /api/v1/interruptor` con el origen del sitio publicado | Trae `access-control-allow-origin` con ese origen |
| La misma con otro origen | No lo trae |

- **Qué NO prueba:** que una sesión real funcione (H-6).
- **Qué queda abierto desde aquí:** con los grupos apagados la 3.0 no usa el servidor, pero el servidor **sí atiende** a quien le escriba
  directo con una sesión real válida. No se salta las reglas de la base: son las mismas de hoy. Para cerrarlo del todo hay que suspenderlo.
- **Volver atrás:** suspender el servicio. Nadie lo usa todavía.
- **Detiene el avance:** `base` distinto de `ok`, algún grupo encendido o un commit distinto. Si el registro dice «password
  authentication failed», esperar unos minutos y *Manual Deploy* → *Deploy latest commit*: el pooler puede tardar en tomar la
  contraseña (`GUIA_PRUEBA_REAL_B41.md` §3).

### Paso 6 · Publicar la 3.0 con la dirección del servidor y todo apagado

- **Quién:** Claude, con el «sí» de Erika. **Cuánto:** el programa espera hasta 20 minutos.
- **Lectura previa:** los resultados del paso 5, otra vez. Anotar el commit que está publicado hoy.
- **Qué se hace:**
  1. PR que agrega a `configuracion.json` la línea `"backendUrl": "<SERVIDOR REAL>"` y la **misma** dirección a la lista `"produccion"` de
     `frontend/backends-autorizados.json` (sin ella no se construye ni se publica, H-15): la dirección **copiada del panel** de Render, no de
     esta guía, en minúsculas y sin barra final. Lo valida otro agente, que comprueba que esa dirección responde `/salud` con el commit del paso 5. Erika
     confirma que es la misma que ve en su panel. Es la revisión más importante de toda la guía (H-15).
  2. Desde una copia limpia de `main`: `node scripts/publicar-pages.mjs`.
- **Resultado esperado:** antes de lanzar la publicación, `publicar-pages.mjs` muestra «Backend …: responde y le da permiso al sitio
  publicado. Grupos encendidos: ninguno.» (`scripts/comprobar-backend.mjs`; si la dirección está mal escrita, no está en la lista, no
  responde o el CORS está mal, no publica). Después, «PUBLICADO Y VERIFICADO». Además, a mano, porque ningún programa lo mira en el
  navegador:
  - lo publicado en `/v3/` contiene la dirección del servidor real y no contiene `backend-prueba`;
  - en el navegador aparece `GET /api/v1/interruptor` con 200 y **ninguna otra** petición al servidor;
  - las pantallas cargan igual.
- **Volver atrás:** PR que quita la línea y publicar de nuevo. Más rápido: suspender el servicio; la 3.0 queda todo apagado y sigue
  con Supabase.
- **Detiene el avance:** error de CORS en el navegador, la aplicación más lenta al abrir, o peticiones de datos al servidor con
  todo apagado.
- **Desde aquí el servicio `control-entes-backend` no se borra nunca** mientras la aplicación publicada tenga su dirección: esa
  dirección no se recupera y no hay garantía de que nadie más la tome (H-15). Para parar se usa *Suspend*. Para retirarlo: quitar la línea,
  publicar, esperar unos días y solo entonces borrar.
- **Dejarlo así al menos un día hábil.** Quien no haya recargado sigue con la versión anterior, directo a Supabase.

---

## 3. Pasos 7 a 10: encender un grupo por día

### La misma rutina los cuatro días

1. **Claude,** antes de las 8:00 a. m., entrega el informe (sección 5) y repite la lectura: `/salud`, `/salud/lista`, `/interruptor`.
2. **Erika** da el «sí» de ese día. Sin respuesta no se enciende.
3. **Erika** cambia `CE_GRUPOS_API` al valor exacto de la tabla y, si el monitor está encendido, escribe en `CE_MONITOR_ENCENDIDO_EL`
   la fecha y hora de ahora (`2026-12-28 07:30`) → *Save and deploy*. Esa opción no vuelve a construir
   (<https://render.com/docs/configure-environment-variables>).
4. **Claude** comprueba otra vez las tres direcciones: deben aparecer **solo** los grupos esperados y el
   commit del paso 5 (con *Auto-Deploy* en Off puede ir detrás de `main`: es lo esperado).
5. **Erika** recarga la aplicación, abre las pantallas del grupo y mira *Configuración → Salud del sistema*. Va **antes** de que entre la
   mayoría. Si ve «La cuenta no tiene perfil» o «Su rol no tiene permiso» donde antes entraba, se apaga de inmediato.
6. Se mira el registro de Render a los 15 minutos, a la hora, al mediodía y a las 5:00 p. m.

Cuánto tarda: unos 15 minutos de Erika (estimado) y el día de uso.

**El monitor (H-4).** Antes del paso 7, con el «sí» de Erika, se ensaya en el servidor de ensayos: `CE_MONITOR_MODO=encendido`, un grupo
y la hora de ahora → debe aparecer en el interruptor; *Manual Deploy* sin cambiar la hora, pasados 25 minutos → debe quedar apagado. Si
sale así, el SERVIDOR REAL pasa a `CE_MONITOR_MODO=encendido` el día 1 y desde ahí cada encendido lleva la hora (paso 3 de la rutina). Lo
que hay que saber: cualquier reinicio deja todo apagado hasta una hora nueva (a propósito: en Render un reinicio suele ser síntoma, y
reencender solo un grupo que tumba el servidor lo haría caer todo el día), y una fecha mal escrita deja todo apagado en vez de impedir
el arranque. Detalle: `B53_MONITOR_Y_APAGADO.md` §6.1. Si el ensayo falla, se sigue sin monitor, como dice la sección 5.

| Paso | Día | `CE_GRUPOS_API` (copiar completo) | Al encender, probar |
|---|---|---|---|
| 7 · Lectura | 1 | `lectura:solo_lectura` | Directorio, Histórico, Auditoría, Actividad y Cruces |
| 8 · Requerimientos | 2 | `lectura:completo,requerimientos:completo` | Un contacto que de verdad haya que corregir; abrir la lista; el primer cierre real con PDF queda una vez y el PDF abre |
| 9 · Planes | 3 | `lectura:completo,requerimientos:completo,planes:completo` | Antes, *Manual Deploy* y publicación con la versión al guardar ([LISTO_GRUPO_PLANES.md](LISTO_GRUPO_PLANES.md) §4). Abrir un plan; el primer avance real queda una vez; un documento descarga |
| 10 · Sistema y cuentas | 4 | `lectura:completo,requerimientos:completo,planes:completo,sistema_cuentas:completo` | Abrir Configuración y Gestión de cuentas |

- **Por qué el día 1 es `solo_lectura`.** Es la primera vez que una sesión real pasa por el servidor: ese día solo lee, y lo que se guarda
  sigue directo a Supabase. El grupo «lectura» también guarda (entes, dependencias, contactos, Excel del histórico, notificaciones,
  temas y revisiones, P-24); eso se enciende el día 2.
- **Cuánto tarda en llegar:** la 3.0 vuelve a leer el interruptor cada 60 segundos (`frontend/src/datos/api/interruptor.ts:38`), más lo
  que tarde el despliegue (por medir en el paso 7).
- **Si la variable queda mal escrita,** el servidor nuevo no arranca y Render mantiene el anterior
  (`GUIA_RENDER_DESPLIEGUE_EN_VERDE.md`): no se cae nada, pero el grupo no enciende.
- **No hay vuelta atrás para lo que ya se guardó.** Apagar un grupo cambia el camino, no deshace registros, y la auditoría no se borra. Por
  eso ningún grupo se enciende sin la copia de la noche anterior. Restaurar esa copia reemplaza **toda** la base y pierde lo del día:
  es el último recurso y pide el «sí» de Erika.
- **No crear datos falsos en la base real.** Las escrituras se comprueban con el primer caso verdadero del día.
- **En el paso 10 no probar** con claves temporales, invitaciones ni correos: son acciones reales, y un correo enviado no se recoge.

### Paso 11 · Cerrar (viernes 8-ene)

- **Claude** entrega el informe del día 4, vigila ese día completo y dice si se cierra la conexión.
- **Erika,** solo si todo está bien: en `control-entes-backend-prueba` (el de ensayos), pasar el plan a gratuito. Si el panel no lo
  permite, sección 1.1. **Volver atrás:** pasarlo otra vez a Starter.
- *Auto-Deploy* del SERVIDOR REAL sigue en **Off**: cada versión nueva se prueba primero en el de ensayos y se pasa al real con *Manual
  Deploy* → *Deploy latest commit*, fuera de las horas de trabajo.

### Cómo se vuelve atrás

| Qué pasó | Qué se hace | Cuánto tarda |
|---|---|---|
| Un grupo falla | Quitarlo de `CE_GRUPOS_API` → *Save and deploy* | El despliegue (por medir) + hasta 60 s por pestaña |
| Todo va mal | Dejar `CE_GRUPOS_API` vacía, o *Suspend* | Igual. Suspendido, cada pestaña vuelve sola en su siguiente operación |
| El servidor se cae | Nada: cada pestaña vuelve a Supabase y no reintenta ese módulo en 5 minutos (`interruptor.ts:40`) | Inmediato si rechaza la conexión; si se queda mudo, hasta 15 s en una lectura y hasta 120 s al guardar (`cliente.ts:89-90`) |
| Se perdió la respuesta de algo que se estaba guardando | La persona ve «No se pudo confirmar». **Revisar si quedó** antes de repetir | — |
| La versión nueva del servidor es mala | Primero dejar `CE_GRUPOS_API` vacía; después, un PR que deshaga el cambio y *Deploy latest commit*. **No usar *Rollback*:** también devuelve las variables de ese día, y un grupo apagado puede volver encendido (<https://render.com/docs/rollbacks>) | El despliegue (por medir) |
| Alguien pudo ver la contraseña o la cadena | Dejar `CE_GRUPOS_API` vacía y repetir 5.2: la contraseña anterior deja de servir. Si Erika no puede en ese momento o hay sospecha de que alguien ya entró, Claude ejecuta `deshacer_37.sql` con su «sí»: además intenta cerrar las conexiones abiertas | Unos minutos |

**Lo que no vuelve solo:** las respuestas 403, 409, 429 y el 404 de un registro se muestran como error; la 3.0 no las repite en Supabase
(`frontend/src/datos/api/cliente.ts:117-135`). Es correcto cuando es una regla, y malo si el servidor está mal configurado. Por eso la
prueba de Erika va temprano y el día 1 solo lee.

**Qué detiene el avance al grupo siguiente:** cualquier caso de la columna «apagar» de la sección 5, un error sin explicar, la
auditoría sin verificar, el informe sin entregar o la falta del «sí». Se repite el día; no se encienden dos juntos para recuperar.

---

## 4. Los flujos de GitHub: que ninguno use el servidor real

| Flujo | Hoy | Al conectar |
|---|---|---|
| `backend-carga.yml`, parte `render` | Lista cerrada con un nombre: `control-entes-backend-prueba` (`backend/tests/carga/guardas.py:83`) | Sin cambios: `control-entes-backend` ya se rechaza (`:112-115`) |
| `backend-carga.yml`, parte `real` | Secreto `CE_PRUEBA_BD_URL`, con guarda contra el proyecto real | No se toca. Nunca poner ahí la cadena real |
| `e2e-app-real.yml` | Base de prueba fija (`:41`) y servidor dentro de GitHub; no usa Render. Tiene horario (`:24-25`) | Desactivado entre el paso 2 y el paso 11, por la cuota |
| `e2e-app-real-local.yml` | Supabase local, con cortafuegos | No se toca. Es el que se usa por defecto |
| `backend-prueba-real.yml` | Base de prueba, doble guarda | No se toca |
| `render-al-dia.yml` | Vigila los servidores de `SERVICIOS` (`scripts/render-al-dia.mjs`; hoy solo el de ensayos), su commit y su base (`/salud/lista`) | Agregar el real a `SERVICIOS` en un PR, o poner en GitHub la variable `CE_RENDER_URLS` con **los dos**, separados por comas (H-8). Como tendrá *Auto-Deploy: Off*, saldrá en rojo cada vez que quede atrás de `main`: es lo esperado. El gratuito se duerme a los 15 minutos y tarda cerca de uno en despertar (<https://render.com/docs/free>); el programa intenta 3 veces con 30 s de espera: por verificar que alcance |
| `publicar.yml` | Sin servidor propio | Lee `backendUrl`, corre `scripts/comprobar-backend.mjs` (lista cerrada, servidor, CORS e interruptor) y la guarda de construcción revisa la combinación |
| `mantener-activo.yml` y `copia-externa.yml` | **Estos sí tocan la base real**, desde antes: una consulta pequeña dos veces al día y la copia de los lunes | No se tocan ni usan el servidor. Gastan algo de cuota |
| `scripts/ensayo-conexion-local.mjs` (no es un flujo) | Servidor de prueba (`:23`) | Sin cambios |

**Segunda barrera que ya existe:** la carga contra Render usa solo sesiones de `control-entes-prueba`, solo lee, y se detiene con el
primer 401 (`backend/tests/carga/render.py`). El servidor real no acepta esas sesiones. Es una red de respaldo, no un permiso.

**Reglas mientras dure la conexión:** ninguna carga contra Render; ninguna cuenta ficticia en la base real; ningún secreto de GitHub
con la cadena real; nadie agrega el servidor real a `SERVICIOS_RENDER_PERMITIDOS`.

**Aviso:** el servidor gratuito no sirve para medir rendimiento. Las cifras de B-44 son del Starter.

---

## 5. Qué se vigila cada día

Umbrales **propuestos** (P-23 sigue abierta). Parten de `B53_MONITOR_Y_APAGADO.md` §5 y de lo medido en `PRUEBA_CARGA_B44.md` §12.

| Qué | De dónde sale | Normal | Investigar | **Apagar el grupo** |
|---|---|---|---|---|
| Respuestas 5xx | Registro de Render | 0 | 1 o 2 en un día | 3 en 5 minutos |
| Vueltas a Supabase | `eventos_sistema`, «Backend: el módulo … volvió a Supabase directo» | 0 | 1 a 4 en un día | 5 en una hora, o de 3 personas |
| 403 a alguien que sí tiene permiso | Registro, `acceso_denegado` | 0 | 1 | 2 personas distintas |
| 401 | Registro | Alguno suelto, por sesión vencida | Se repite en una persona | Varias personas a la vez |
| 429 | Registro | 0 (en las cargas hubo 0) | 1 | Varias personas |
| Tiempo de lectura | Registro | p95 por debajo de 0,5 s | Más de 1 s | 20 % por encima de 2 s, con 20 peticiones o más |
| Memoria | Render → *Metrics* | Por establecer el primer día | 350 MB | 450 MB o un reinicio solo |
| Auditoría | Pantalla Auditoría → verificar | Íntegra | — | **Un eslabón roto: apagar todo** |
| Dato ajeno o registro doble | Aviso de una persona o lectura | Ninguno | — | **Uno basta: apagar todo** |
| Copia de las 11 p. m. | `eventos_sistema` | Creada y cifrada | Falta un día | No apaga; no se enciende otro grupo sin copia |
| Transferencia de Supabase | Panel, *Usage* | Según la sección 7 | 3 GB | 4 GB: parar robots; no apaga la aplicación |
| Transferencia de Render | Panel, *Billing* | Según la sección 7 | 4 GB | 5 GB: empieza a cobrar; no apaga la aplicación |

**Quién mira:** sin monitor, **nadie recibe una alerta automática**. Claude lee la base (solo lectura) y lo público del servidor; el
registro y las métricas de Render los abre Erika, o Claude si el navegador está conectado ese día. Claude **no** abre *Environment* del SERVIDOR REAL:
ahí está la cadena. Lo que no se pudo leer se
escribe «por verificar», y con eso no se enciende otro grupo.

Consulta de solo lectura para el informe:

```sql
select date_trunc('hour', created_at at time zone 'America/Bogota') as hora,
       detalle->>'modulo' as modulo, detalle->>'operacion' as operacion, detalle->>'motivo' as motivo,
       count(*) as veces, count(distinct usuario) as personas
  from public.eventos_sistema
 where detalle->>'origen' = 'backend-b50' and created_at > now() - interval '24 hours'
 group by 1, 2, 3, 4 order by 1 desc;
```

Cuenta de menos: la 3.0 anota un aviso por módulo cada 5 minutos en cada pestaña (`frontend/src/datos/api/combinar.ts:79-98`) y la base
admite 20 por persona cada hora (`supabase/17_respaldos_y_monitoreo.sql`, `registrar_error_app`).

**Informe de una página:** grupo encendido y commit; cada fila de la tabla con su número; qué no se pudo comprobar; y una frase:
«se puede encender el siguiente» o «no se enciende, porque…».

---

## 6. Huecos

Encontrados leyendo el código el 20-dic-2026 y revisados uno por uno en la validación. Ninguno afecta la aplicación publicada: hoy no usa
el servidor. Los marcados «Corregido en el PR #249» se cerraron en la rama `fix/huecos-conexion`.

### Gravedad alta

**H-15 · La dirección del servidor puede terminar siendo de otra persona.** La 3.0 envía la sesión de cada usuario a la dirección de
`backendUrl` (`frontend/src/datos/api/cliente.ts:167`). Dos formas de llegar ahí: escribir `control-entes-backend.onrender.com` cuando
Render dio otra porque el nombre estaba tomado, o borrar después el servicio. Según respuestas antiguas
del foro de Render, una dirección borrada no se vuelve a entregar; la documentación no lo garantiza. A ese servidor ajeno le
bastaría responder el interruptor para recibir sesiones válidas de la base real. La guarda de construcción no lo detecta: solo busca
`backend-prueba` (`frontend/guarda-construccion.ts:45-49`).
*Qué se hace:* copiar la dirección del panel, la revisión del paso 6 y no borrar el servicio. *Corregido en el PR #249:* lista cerrada
`frontend/backends-autorizados.json`, que revisan la guarda de construcción y `scripts/comprobar-backend.mjs`; hoy está vacía, así que con
la base real no se publica ningún servidor.

**H-3 · El servidor arranca aunque la base, el proyecto y el entorno no coincidan. Corregido en el PR #249** (`core/destino_bd.py`):
no arranca si `CE_BD_URL`, `CE_SUPABASE_URL`, `CE_AUTH_EMISOR` o `CE_AUTH_JWKS_URL` nombran proyectos distintos, si una base de Supabase no
dice de qué proyecto es, ni con el entorno equivocado. El mensaje nombra las variables, nunca la cadena. Texto original:
`backend/src/control_entes/core/config.py:213-258` revisa cada variable por separado. Tres cruces posibles:

- **el peor: sesiones de prueba con la base real** (la cadena real pegada en el servidor de ensayos). Normalmente esas cuentas no existen
  en la base real y sale 403. Pero el servidor le cree al número de usuario que trae la sesión: quien administre el proyecto de prueba
  podría crear allí una cuenta con el número de una persona real y entrar como ella;
- sesiones reales con la base de prueba: sale 403 (`core/permisos.py:161-162`) y la 3.0 **no vuelve a Supabase** (`cliente.ts:117-135`).
  `/salud/lista` diría «ok»;
- `CE_ENTORNO=prueba` con la base real: arranca, con reglas menos estrictas.

*Propuesta:* al arrancar, comparar el proyecto del usuario de `CE_BD_URL` (`ce_app.<proyecto>`) con el de `CE_SUPABASE_URL`, y exigir
`produccion` si y solo si es el proyecto real. Mensaje sin mostrar la cadena.

**H-4 · El monitor no se puede usar en Render. Corregido en el PR #249** sin consola: orden fechada `CE_MONITOR_ENCENDIDO_EL`
(`B53_MONITOR_Y_APAGADO.md` §6.1); la propuesta de abajo se descartó. Texto original:
Para encender un grupo hay que correr una orden dentro del servidor (`B53_MONITOR_Y_APAGADO.md` §6). La imagen usa un usuario sin consola
ni carpeta propia (`backend/Dockerfile`, `--no-create-home --shell /usr/sbin/nologin`), y Render pide las dos cosas
(<https://render.com/docs/ssh>). Con el monitor encendido, todo quedaría apagado sin forma de encenderlo. Sin monitor, no hay apagado
automático ni alerta. Además, sin disco de pago los archivos se pierden en cada despliegue (<https://render.com/docs/disks>).
*Propuesta:* dar consola y carpeta `~/.ssh` (permisos 0700) a ese usuario, y ensayar con `CE_MONITOR_DIRECTORIO=/tmp` en un servicio **de
pago**, porque el gratuito no tiene consola. Hay que entrar a la copia que está atendiendo: las consolas «efímeras» de Render abren
**otra** copia, y una orden dada allí no cambia nada. Que la consola del panel pida lo mismo que SSH: por verificar, la página no lo
separa.

### Gravedad media

**H-5 · Un cambio en `backend/` se despliega solo** si se copia la configuración del servicio de ensayos («After CI Checks Pass»).
*Resuelto en la guía* con *Auto-Deploy: Off* en el SERVIDOR REAL. Además protege la cadena: el código nuevo no corre junto a ella hasta
que alguien lo despliega.

**H-6 · No hay forma de encender para una sola persona.** `core/config.py:69-78` y `main.py:163-170`: el interruptor es igual para todos.
Y el servidor real no admite una 3.0 local (`core/config.py:391-406`). Pero **sí** se puede probar antes una sesión real: los grupos
apagados solo los mira la 3.0, y el servidor responde igual.
*Propuesta:* un programa pequeño que Erika corra en su equipo entre los pasos 5 y 7: ella escribe su clave y su código, el programa pide
`/api/v1/identidad/yo`, muestra solo el resultado y cierra la sesión. Trabajo nuevo, por encargar. Sin él, la primera sesión real se ve
en el paso 7, en `solo_lectura`.

**H-8 · La vigilancia diaria mira un solo servidor y solo el commit. Corregido en el PR #249** (lista de servidores y `/salud/lista`;
los grupos encendidos todavía no se vigilan). Texto original: `scripts/render-al-dia.mjs:23` y `:51`. No mira
`/salud/lista` ni los grupos encendidos. El control de salud de Render tampoco ve la base: `/salud` no la consulta (`main.py:95-98`).

**H-9 · Publicar no comprueba la conexión. Corregido en el PR #249** (`scripts/comprobar-backend.mjs` en los dos caminos de publicación y
dirección mal escrita detenida en la construcción). Texto original: `scripts/publicar-pages.mjs:1-10` revisa versión y archivos, no la dirección
del servidor, el permiso de origen ni el interruptor. Además, una dirección mal escrita deja el servidor desactivado sin avisar
(`frontend/src/config/entorno.ts:32-36`); `publicar.yml:80-87` solo mira que empiece por `https://`.

**H-16 · La cuenta de Render queda como llave de la base real.** Quien entre a ella lee `CE_BD_URL` en *Environment* y puede actuar como
cualquier persona de la aplicación. También podría quien logre desplegar código propio desde `main`, que hoy los administradores pueden
cambiar sin revisión (F-2).
*Qué se hace:* segundo paso de verificación en Render y en el correo con que se entra, nadie más en esa cuenta, y *Auto-Deploy* en Off.

**H-17 · *Rollback* devuelve también las variables** (<https://render.com/docs/rollbacks>). Encender o apagar un grupo es un despliegue:
volver a uno anterior trae los grupos **y la cadena** de ese momento. *Resuelto en la guía:* no se usa.

### Gravedad baja

- **H-7 · El servidor acepta la cadena sin `sslmode`. Corregido en el PR #249:** sin `sslmode` exige `require`; con `disable`, `allow` o
  `prefer` no arranca, salvo en el mismo equipo. Texto original: `core/config.py:99` y `:256-258`; `core/bd.py` (`crear_pool`) no lo
  exige. Sin ese dato la librería intenta cifrar y solo va en claro si el otro lado no cifra, así que no es lo normal. La cadena de 5.2 lo
  trae. Ojo: `require` cifra, pero no comprueba el certificado.
- **H-10 · La memoria en Render no se ha medido.** Con 100 veces los datos de hoy un proceso llega a unos 390 MB de 512
  (`RENDIMIENTO_X100.md` §4): no es un riesgo de estos días. Con los de 5 años el límite fue otro, probablemente la CPU
  (`PRUEBA_CARGA_B44.md` §12.1). Mirar *Metrics* el primer día.
- **H-12 · Detrás de Render, quienes no tienen sesión pueden compartir un solo tope. Resuelto en el PR #249 dejando 0 y sin confiar en
  `FORWARDED_ALLOW_IPS=*`** (`CE_PROXIES_CONFIABLES=0`). Con sesión
  válida se cuenta por persona, el interruptor no cuenta (`core/limite_peticiones.py:8-15`) y el ingreso no pasa por el servidor: casi
  no se notaría. Un número de más permite falsear la dirección; medir antes de cambiarlo.
- **H-14 · La guía de la contraseña era solo de prueba** (`GUIA_PRUEBA_REAL_B41.md:3`) y terminaba guardando la cadena en GitHub.
  *Resuelto:* el paso 5.2 la reemplaza.

### No aplican

- **H-1 y H-2** (la guarda de construcción y la prueba de carga se guían por `backend-prueba`) y **H-11** (el ensayo local apunta a ese
  servidor): eran ciertos solo si el servicio actual pasaba a la base real. Con el servicio nuevo, esas protecciones trabajan a favor.
- **H-13** (la política de contenido del PR #168 bloquearía el servidor): no es un hueco. Esa rama ya agrega `backendUrl` a las direcciones
  permitidas y lo prueba (`frontend/pruebas/csp.test.ts`). Si se une, se repite la revisión del paso 6.

**Revisado y sin hueco:** origen permitido exacto; las respuestas del servidor no se guardan en el navegador (`cache: 'no-store'`); el
interruptor sin respuesta deja todo apagado; el servidor no arranca si la cadena es de `postgres` o de otro rol con privilegios
(`core/bd.py:66-71`) ni si alguien pone una clave secreta (`core/config.py:409-431`); L-54 no estorba, porque la base sigue siendo
`*.supabase.co`.

---

## 7. Cuánta transferencia se espera

**Regla:** 5 GB por ciclo para toda la organización, prueba y base real juntas. Lo que el servidor lee de la base por el pooler también
cuenta (<https://supabase.com/docs/guides/platform/manage-your-usage/egress>).

**Cuenta 1, desde lo que usó la aplicación real.** 0,07 GB en el ciclo con 4 personas activas ≈ 0,0175 GB por persona. Son pocas
personas y no se sabe cuánto usaron: da una idea, no una medida.

| Personas al mes | Cuenta | GB |
|---|---|---|
| 80 | 80 × 0,0175 | 1,4 |
| 240 | 240 × 0,0175 | 4,2 |

**Cuenta 2, desde el tamaño del histórico.** Medido con el volumen de hoy: 1.260.687 bytes para supervisión y 39.919 para una dependencia
(`PRUEBA_CARGA_B44.md` §12). Supuestos **no medidos**: 3 cargas completas por persona al día, 22 días (66 al mes), y la misma
proporción de supervisión que la prueba de carga (43 de 240).

| Personas | Supervisión | Dependencias | Total |
|---|---|---|---|
| 80 | 14 × 66 × 1,26 MB = 1,16 GB | 66 × 66 × 0,04 MB = 0,17 GB | **1,3 GB** |
| 240 | 43 × 66 × 1,26 MB = 3,58 GB | 197 × 66 × 0,04 MB = 0,52 GB | **4,1 GB** |

Las dos cuentas dan parecido: **cerca de 1,4 GB al mes con 80 personas**. Con 240 cabría solo si casi no se usa la base de prueba.
A 5 años el histórico pesa 2,4 veces más (2.990.782 bytes): con 80 personas, unos 3,2 GB.

**Qué cambia al conectar.** Los datos salen de la base hacia el servidor en vez de hacia el navegador. Debería bajar, porque si la lista
no cambió la base no la envía otra vez (`RENDIMIENTO_X100.md` §6.2). Puede subir si Supabase comprimía lo que iba al navegador y por el pooler
va sin comprimir: **por verificar** comparando un día hábil antes y uno después del paso 7. Cuando una lectura falla y se repite, ese
dato puede pagarse dos veces.

**Lo que no está en la cuenta:** las demás pantallas, los PDF, el peso de cada corrida del robot contra la base de prueba y la copia
externa semanal. No se encontró su medida en los documentos leídos.

**Gasto de pruebas que se conoce:** una carga de 240 personas con el volumen de 5 años y la lista completa gasta cerca de **0,9 GB en 6
minutos** (cálculo de `PRUEBA_CARGA_B44.md` §4.3). Por eso no se lanza ninguna durante la conexión.

**Render también cobra por esto.** El plan Hobby incluye 5 GB de salida al mes; después, 0,15 USD por GB si hay tarjeta
(<https://render.com/docs/outbound-bandwidth>). Sin tarjeta, apaga los servicios hasta el mes siguiente. Es para **toda** la cuenta: el
servidor real y el de ensayos suman. Render comprime las respuestas (visto el 20-dic-2026: `content-encoding: br`), así que debería salir
menos que en las tablas; cuánto menos, por medir. Ver en *Billing* lo que ya gastaron las cargas de diciembre.

---

## 8. Por verificar

| Qué | Cuándo se sabe |
|---|---|
| Si la cuota se reinició y si ya se usó el periodo de gracia | Paso 1 |
| Robot con servidor propio contra `control-entes-prueba`, después de la corrección | Paso 2 |
| Servidor del pooler de la base real y su límite de conexiones | Paso 5 |
| Si Render deja bajar un servicio de Starter a gratuito | Paso 11 |
| Cuánto cobra los días con dos servicios de pago | Antes del paso 5 |
| Si el plan Hobby de Render ofrece el segundo paso de verificación | Antes del paso 5 |
| Si el panel admite una variable vacía | Paso 5 |
| Cuántos procesos y cuánta memoria usa hoy el servidor de prueba | *Metrics*, antes del paso 5 |
| Que el servidor acepte una sesión **de la base real** (con sesiones de prueba ya se vio, `PRUEBA_CARGA_B44.md` §12) | Paso 7 |
| Cuánto tarda un cambio de `CE_GRUPOS_API` de punta a punta | Paso 7 |
| Que el monitor encienda con la hora y no con una vieja en Render (en GitHub ya se probó con la imagen) | Ensayo del monitor, antes del paso 7 |
| Si el gratuito despierta a tiempo para la vigilancia diaria | Después del paso 11 |
| Umbrales y quién recibe el aviso (P-23); quién hace el informe si Claude no está (P-25) | Antes del paso 7 |

## 9. Registro de la ejecución (se llena ese día)

Los pasos 2 a 8 se copiaron del registro de la sesión de trabajo de esos días; las lecturas del 28-dic son `curl` a
`/api/v1/interruptor`, `/salud` y `/salud/lista` de `control-entes-backend.onrender.com`.

| Paso | Fecha y hora | Quién | Resultado real | ¿Se siguió? |
|---|---|---|---|---|
| 1 | | | Por anotar (no quedó registro de esta lectura) | |
| 2 | 27-dic-2026 | Claude | Robots con backend (ejecución 52160335169) y sin backend (52165175732): success. Después, `e2e-app-real` y `backend-carga` desactivados otra vez | Sí |
| 3 | 27-dic-2026 | Claude | Huecos cerrados en el código y unidos a `main` (b354163) | Sí |
| 4 | 27-dic-2026, 4:09 p. m. | Erika en el SQL Editor de producción (líneas 1-222 del 37) | Lectura previa como se esperaba; 15 columnas vistas en true; después `ce_app` existe, sin contraseña, sin poderes especiales, solo miembro de `authenticated` (admin false, inherit false, set true); auditoría 550, 0 eslabones rotos; 204 requerimientos; 4 cuentas activas | Sí |
| 5 | 27-dic-2026, 5:11 p. m. | Erika en el panel de Render | `control-entes-backend`: Docker, Root Directory `backend`, Virginia, Starter, Health `/salud`, Auto-Deploy Off, sin `CE_BD_URL` ni `CE_GRUPOS_API`. Comprobado: `/salud` 200 (b354163), `/salud/lista` 503 `no_configurada`, interruptor vacío, `/docs` 404, sin sesión 401 | Sí |
| 5.2 | 27-dic-2026, 6:12-6:32 p. m. | Erika (la clave no la vio Claude) | Contraseña nueva de `ce_app` fijada con su huella SCRAM y `CE_BD_URL` guardada en Render. Comprobado: `/salud` 48669b0, `/salud/lista` {"estado":"lista","base":"ok"}, sin sesión 401, interruptor vacío | Sí |
| 6 | 27-dic-2026, ~8:30 p. m. | Claude | `backendUrl` en `configuracion.json` y `frontend/backends-autorizados.json` (main 25cb9dd); 3.0 publicada (ejecución #75 de «Publicar en GitHub Pages», run 52203303393): «PUBLICADO Y VERIFICADO», «Grupos encendidos: ninguno» | Sí |
| 7 | 27-dic-2026, 9:44 p. m. | Erika (`CE_GRUPOS_API=lectura:solo_lectura`, con su «sí») | A las 9:45 p. m.: interruptor {"grupos":{"lectura":"solo_lectura"}}, `/salud` 25cb9dd, base ok, sin sesión 401. Erika recorrió con su cuenta Centro de mando, Directorio, Histórico, Cruces, Actividad, Auditoría y Salud del sistema sin errores de perfil ni de rol; el registro de Render mostró `GET /api/v1/historico/radicados` con rol admin, 304, 81-177 ms. 28-dic, 07:58 UTC (2:58 a. m. de Colombia): interruptor igual, `/salud` 7cb9b6f, `/salud/lista` base ok | Sí |
| 7.1 | 27-dic-2026, 10:40-11:11 p. m. | Erika en el SQL Editor y en el panel de Render; Claude publica | Fuera de la rutina de grupos, con el grupo «lectura» encendido: script 62 en `control-entes-prueba` (lectura previa como se esperaba, 6/6 true, mismos conteos) y en producción (verificación vista en true; la lectura previa no se hizo porque se pegó el 62 en su lugar; la lectura posterior mostró «con el 62», 204 requerimientos, 0 corregidos y 0 eslabones rotos: no cambió datos). Manual Deploy de `control-entes-backend` desde 7cb9b6f (`/salud` 7cb9b6f, base ok, interruptor {"grupos":{"lectura":"solo_lectura"}}, sin sesión 401) y 3.0 publicada desde 7cb9b6f (ejecución #76, run 52222231158, «PUBLICADO Y VERIFICADO») | Sí |
| 7.2 | 28-dic-2026, 5:39-6:29 p. m. | Erika en el SQL Editor de Edge (prueba 5:39-5:44 p. m., producción 5:48-6:02 p. m.) y en el panel de Render (Manual Deploy) | Fuera de la rutina de grupos: scripts 63 (reabrir requerimiento) y 64 (la siembra no repite lo registrado a mano) en `control-entes-prueba` y en producción, cada uno con su lectura previa: 63 → 6/6 true y 64 → 5/5 true en las dos bases. Conteos de producción después del 63 (lectura previa del 64, 6:01 p. m., captura de Erika): 204 requerimientos, auditoría 551 filas, 0 eslabones rotos; el 64 solo reemplaza una función. Manual Deploy de `control-entes-backend` a be6c519 (Live 6:06 p. m.) y 3.0 publicada desde be6c519 (ejecución #77 de «Publicar en GitHub Pages», run 52408641604, success, 6:29 p. m.; trae «Reabrir») | Sí |
| 8 | 28-dic-2026, 7:13-7:29 p. m. | Erika en el panel de Render: `CE_GRUPOS_API=lectura:completo,requerimientos:completo` (~7:13 p. m.); el despliegue que lo aplicó fue un Manual Deploy a las 7:28 p. m. (dep-dcpfteei0phs73cqunh0); por verificar por qué el cambio de las 7:13 no se aplicó al guardar | Interruptor encendido a las 7:29:22 p. m. Registro de Render, 7:54 p. m.: `GET /api/v1/requerimientos?vigencia=2021..2026` con rol admin, 200, 50-108 ms. Lectura de esta tarea, 29-dic 01:06 UTC (28-dic, 8:06 p. m. de Colombia): interruptor {"grupos":{"lectura":"completo","requerimientos":"completo"}}, `/salud` commit be6c519, `/salud/lista` {"estado":"lista","base":"ok"}. Planes y sistema y cuentas siguen apagados. Por verificar: el primer cierre real con PDF por el servidor | Sí |
| 9 | | | | |
| 10 | | | | |
| 11 | | | | |
