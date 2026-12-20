# Guía paso a paso: conectar la 3.0 al servidor propio

Escrita el 20-dic-2026 sobre `main` `06f353f`. **Sin validar.** Nada de lo que dice se ha ejecutado. Empieza el 26-dic-2026.
Lo que no se pudo comprobar en el repositorio dice «por verificar».

---

## Hoja de Erika (una página)

**Qué vamos a hacer.** Hoy la aplicación habla directo con Supabase. Va a pasar por nuestro servidor en Render, por partes:
una parte cada día hábil. La dirección de la aplicación no cambia y las personas no tienen que hacer nada.

**Si el servidor falla,** la aplicación vuelve sola a Supabase y se sigue trabajando. Si algo no nos gusta, se apaga.

| Cuándo | Lo que te toca a ti | Cuánto te toma (estimado) |
|---|---|---|
| Sábado 26 o lunes 28-dic | Abrir Supabase → *Usage* y mirar conmigo si el consumo volvió a empezar | 5 min |
| Lunes 28-dic | Decir «sí» a crear el usuario del servidor en la base real (script 37). Después, ponerle contraseña con los pasos que te doy | 20 min |
| Martes 29-dic | En Render: crear el servicio, escribir las variables de la tabla del paso 5 y pegar **tú** la cadena de conexión | 30 min |
| Miércoles 30-dic | Decir «sí» a publicar la aplicación con todo apagado. No se debe notar ningún cambio | 5 min |
| Lunes 4-ene | Leer el informe, decir «sí» y encender **lectura** | 15 min |
| Martes 5-ene | Igual, con **requerimientos** | 15 min |
| Miércoles 6-ene | Igual, con **planes** | 15 min |
| Jueves 7-ene | Igual, con **sistema y cuentas** | 15 min |

Las fechas son una propuesta: un grupo por día hábil, sin encender nada antes del puente del 1 de enero.

**Tres cosas que solo haces tú**

1. Escribir la contraseña y la cadena de conexión. Nunca en el chat, en un correo ni en un archivo. Claude no las ve.
2. Cambiar variables en Render y aceptar costos. La cuenta es tuya.
3. Dar el «sí» de cada día. Sin informe no hay «sí».

**Para apagar todo.** Render → el servicio de la base real → *Environment* → dejar **vacía** la variable `CE_GRUPOS_API` →
*Save and deploy*. Si eso no funciona, en el mismo servicio usa *Suspend*. En los dos casos la aplicación sigue con Supabase.

**Cuándo apagar sin preguntarle a nadie:** si varias personas dicen que no pueden trabajar, si alguien ve datos que no son de
su dependencia, o si la auditoría sale dañada.

---

## 1. Antes de empezar: qué falta corregir

La sección 6 trae todos los huecos del código. **Estos frenan pasos concretos:**

| Hueco | Frena | Si no se corrige |
|---|---|---|
| H-1 · el nombre `backend-prueba` impide publicar con la base real | Paso 6 (solo camino B) | La publicación falla |
| H-2 · la prueba de carga tiene permitido ese mismo servidor | Paso 5 (solo camino B) | Una carga podría lanzarse contra el servidor real |
| H-3 · el servidor no revisa que base, proyecto y entorno coincidan | Paso 5 | Un cruce deja a todos con «La cuenta no tiene perfil», sin vuelta a Supabase |
| H-4 · en Render no se puede abrir la consola del servidor | El monitor | Con el monitor puesto, ningún grupo llegaría a encenderse. Sin él, no hay apagado automático |
| H-5 · un cambio en `backend/` se despliega solo | Pasos 7 a 10 | El servidor se actualiza en pleno uso |

### 1.1 Qué servidor sirve la base real (lo confirma el coordinador)

La decisión sigue igual: un servicio Starter de pago para la base real y uno gratuito para ensayos. Falta escoger **cómo**
llegar ahí, porque la dirección de un servicio de Render no cambia al cambiarle el nombre (foro de Render, respuestas antiguas:
<https://community.render.com/t/how-do-i-change-url-of-a-web-service/11980>; por verificar hoy).

| | Camino A (recomendado) | Camino B |
|---|---|---|
| Qué se hace | Crear un servicio Starter **nuevo** para la base real y dejar de pagar el actual, que queda para ensayos | Cambiar la base del servicio actual y crear uno gratuito nuevo |
| Nombre de la base real | `control-entes-backend` | `control-entes-backend-prueba`, para siempre |
| Código por cambiar antes | Nada por H-1 ni H-2: las guardas siguen valiendo | Guarda de construcción, carga, vigilancia diaria, ensayo local y sus pruebas |
| Riesgo | Unos días con dos servicios de pago | El servidor real se llama «prueba»: una guarda olvidada deja pasar algo |
| Costo final | El mismo: un Starter | El mismo |

Para el camino A hay que saber si Render deja pasar un servicio de pago a gratuito: su documentación solo describe el paso
contrario (<https://render.com/docs/free>), **por verificar en el panel**. Si no deja, se suspende el actual y se crea uno gratuito
llamado `control-entes-backend-prueba-gratis`. Ese nombre pasa la guarda de construcción y la del ensayo local, pero **hay que
agregarlo** a la lista de la prueba de carga (`backend/tests/carga/guardas.py:83`) y a `CE_RENDER_URL` de `render-al-dia.yml`.

Desde aquí, **SERVIDOR REAL** = `https://control-entes-backend.onrender.com` y **SERVIDOR DE ENSAYOS** =
`https://control-entes-backend-prueba.onrender.com`. Si el nombre está ocupado, la dirección puede ser otra: se usa la que muestre
el panel, exacta. La real **no** debe llevar «prueba» ni «ensayo».

---

## 2. Pasos 1 a 6: preparar con todo apagado

### Paso 1 · Comprobar que la cuota de Supabase volvió a empezar

- **Quién:** Erika abre el panel; Claude calcula. **Cuándo:** desde el 26-dic. **Cuánto:** 5 minutos (estimado).
- **Lectura previa:** el ciclo que cierra el 25-dic iba en 5,288 GB de 5 GB; la aplicación real usó solo 0,07 GB
  (`PRUEBA_CARGA_B44.md` §4.3).
- **Qué se hace:** Supabase → organización → *Usage* → *Egress*. Anotar consumo, fechas del ciclo y si hay un aviso de
  restricción. Abrir la aplicación: debe cargar normal.
- **Resultado esperado:** ciclo nuevo, consumo cerca de 0 y sin aviso de límite superado.
- **Después:** Claude activa en GitHub `e2e-app-real.yml`. `backend-carga.yml` se activa solo si se escogió el camino A, o cuando
  H-2 esté corregido. Conectar no exige lanzar ninguna carga.
- **Volver atrás:** desactivar el flujo otra vez.
- **Detiene el avance:** consumo sin reiniciar, aviso de restricción o respuestas 402. En ese caso **no** se conecta: se espera o
  se decide un plan de pago.

### Paso 2 · Última corrida del robot

- **Quién:** Claude. **Cuánto:** máximo 45 minutos por corrida (`e2e-app-real.yml:39`).
- **Lectura previa:** `main` en verde y ningún otro robot en curso.
- **Qué se hace:** *Actions* → `e2e-app-real.yml`, rama `main`, con `solo_preparar` sin marcar. Primero sin `con_backend` y luego
  con él.
- **Resultado esperado:** 10 de 10 y 13 de 13. Es lo que dio contra la Supabase local (`E2E_SUPABASE_LOCAL.md` §4). Contra
  `control-entes-prueba` con el servidor propio, la única corrida dio 10 de 13, antes de la corrección
  (`GUIA_ENSAYO_CONEXION_LOCAL.md` §9.6).
- **Volver atrás:** no cambia nada de la aplicación. Lo que deja en la base de prueba está en `PRUEBAS_APP_REAL.md` §4.
- **Detiene el avance:** cualquier caso en rojo. Se busca la causa; no se repite «a ver si pasa».
- **Nota:** aquí el servidor corre dentro de GitHub. Esta prueba no demuestra nada de Render.

### Paso 3 · Cerrar los huecos que frenan

- **Quién:** Claude, con un agente que corrige y otro que valida. **Cuánto:** por estimar al encargarlo.
- **Qué se hace:** H-3; con el camino B, también H-1 y H-2; para usar el monitor, H-4.
- **Resultado esperado:** PR unidos y GitHub en verde. En el servidor de ensayos, `/salud` muestra el commit nuevo.
- **Volver atrás:** un PR que deshaga el cambio. Nada de esto toca la aplicación publicada.
- **Detiene el avance:** H-1 y H-2 sin corregir impiden el camino B. Sin H-3, la revisión a mano del paso 5 es obligatoria.

### Paso 4 · El usuario del servidor en la base real (script 37)

- **Quién:** Claude ejecuta con el «sí» expreso de Erika **de ese día**. Erika pone la contraseña. **Cuánto:** 30 minutos
  (estimado).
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
- **Qué se hace:**
  1. Claude ejecuta `supabase/37_rol_aplicacion.sql`. Huella MD5 leída hoy: `9ed3f85378fb55d2d78d5a8cfaeab683`. Si cambió, se revisa por
     qué.
  2. Erika crea la contraseña y su huella con `GUIA_PRUEBA_REAL_B41.md` §1.1 y pega **solo la huella** en el SQL Editor del proyecto
     **control-entes**. Esa guía está escrita para la base de prueba: aquí cambia el proyecto, y la contraseña tiene que ser
     **distinta** de la de prueba.
  3. Erika arma la cadena con el servidor que muestre *Connect* → *Transaction pooler* del proyecto real:
     `postgresql://ce_app.xnerfqmjgunqddpwpoep:CONTRASEÑA@SERVIDOR:6543/postgres?sslmode=require`
  4. La cadena va **solo** a Render, en el paso 5. **Nunca** a un secreto de GitHub: los flujos de GitHub son de prueba. Si el paso 5
     queda para otro día, es mejor crear la contraseña ese día.
- **Resultado esperado:** las 16 columnas en `true` (así salió en prueba, `VALIDACION_SCRIPT_37.md` §9). La huella responde «Success. No
  rows returned». Mismas filas de auditoría y 0 rotos. Para las personas no cambia nada.
- **Volver atrás:** `supabase/consultas/deshacer_37.sql`, con el «sí» de Erika: quita ingreso, contraseña y pertenencia de `ce_app`. No
  borra datos ni el rol.
- **Detiene el avance:** una columna en `false`, una lectura previa distinta, o la contraseña escrita donde no iba (se cambia antes
  de seguir).
- **Cuidado:** quien tenga esa contraseña puede actuar como cualquier persona de la aplicación. Se cuida igual que la llave
  maestra.

### Paso 5 · El servidor real en Render, apagado

- **Quién:** Erika en el panel; Claude comprueba desde afuera. **Cuánto:** 30 minutos (estimado).
- **Lectura previa:** pasos 3 y 4 listos, `main` en verde, y en *Billing* la transferencia gastada este mes.
- **Qué se hace (camino A):** *New* → *Web Service* → repositorio `seguimiento-control-entes-cali/control-entes`.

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
| `CE_ORIGENES_PERMITIDOS` | `https://seguimiento-control-entes-cali.github.io` | Solo el sitio publicado; sin `/control-entes` ni barra final |
| `CE_SUPABASE_URL` | `https://xnerfqmjgunqddpwpoep.supabase.co` | La base real |
| `CE_SUPABASE_CLAVE_PUBLICABLE` | El valor de `supabaseAnonKey` en `configuracion.json` (empieza por `sb_publishable_`) | Es pública por diseño |
| `CE_AUTH_MODO` | `jwks` | Acepta sesiones de ese proyecto y de ningún otro |
| `CE_ALMACEN_MODO` | `supabase` | Por defecto está apagado: sin esto fallan los PDF y las plantillas |
| `CE_FUNCIONES_MODO` | `supabase` | Por defecto está apagado: lo usa el grupo 4 |
| `CE_PROCESOS` | `1` | Starter tiene 512 MB; dos procesos piden 1 GB (`INSTALACION_SERVIDOR.md` §4.1) |
| `CE_BD_POOL_MIN` | `1` | Comprueba la conexión al arrancar |
| `CE_BD_POOL_MAX` | `10` | El valor por defecto, el indicado para 512 MB |
| `CE_PROXIES_CONFIABLES` | `0` | Cuántos intermediarios pone Render: por verificar (H-12) |
| `CE_NIVEL_REGISTRO` | `INFO` | El valor por defecto |
| `PORT` | `8000` | Le dice a Render dónde escucha el servidor |
| `CE_GRUPOS_API` | **vacía** | Todo apagado |
| `CE_MONITOR_MODO` | `apagado` | Hasta corregir H-4 |

No escribir `CE_AUTH_EMISOR`, `CE_AUTH_AUDIENCIA` ni `CE_AUTH_JWKS_URL`: los valores por defecto salen de `CE_SUPABASE_URL`
(`core/auth_config.py:92-99`).

| Secreto | Dónde va | Quién |
|---|---|---|
| `CE_BD_URL` | Solo en *Environment* del SERVIDOR REAL | Erika |

- **Revisión a mano (por H-3).** Erika confirma, sin mostrar la pantalla ni leer la contraseña, que la cadena dice
  `ce_app.xnerfqmjgunqddpwpoep`, `:6543` y `sslmode=require`, y que `znyodmfsuqegjhaknggt` (la de prueba) no está en ninguna
  variable.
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

- **Qué NO prueba:** que una sesión real funcione. Eso solo se ve al encender el primer grupo (H-6).
- **Volver atrás:** suspender el servicio. Nadie lo usa todavía.
- **Detiene el avance:** `base` distinto de `ok`, algún grupo encendido o un commit distinto. Si el registro dice «password
  authentication failed», esperar unos minutos: el pooler puede tardar en tomar la contraseña (`GUIA_PRUEBA_REAL_B41.md` §3).

**Camino B, orden obligatorio:** (1) H-1, H-2 y H-3 unidos; (2) crear el servicio de ensayos y apuntarle la vigilancia; (3) cambiar
**todas** las variables del servicio actual con *Save only*; (4) desplegar una sola vez. Nunca una variable a la vez con
despliegue: quedaría un rato con la base de un proyecto y las sesiones del otro. **Para volver atrás,** hay que tener anotados
los valores anteriores y la cadena de prueba, que Erika tendría que escribir otra vez.

### Paso 6 · Publicar la 3.0 con la dirección del servidor y todo apagado

- **Quién:** Claude, con el «sí» de Erika. **Cuánto:** el programa espera hasta 20 minutos.
- **Lectura previa:** los resultados del paso 5, otra vez. Anotar el commit que está publicado hoy.
- **Qué se hace:**
  1. PR que agrega **una línea** a `configuracion.json`: `"backendUrl": "https://control-entes-backend.onrender.com"`, sin barra final.
     Lo valida otro agente.
  2. Desde una copia limpia de `main`: `node scripts/publicar-pages.mjs`.
- **Resultado esperado:** «PUBLICADO Y VERIFICADO». Además, a mano, porque el programa no lo revisa (H-9):
  - lo publicado en `/v3/` contiene la dirección del servidor real y no contiene `backend-prueba`;
  - en el navegador aparece `GET /api/v1/interruptor` con 200 y **ninguna otra** petición al servidor;
  - las pantallas cargan igual.
- **Volver atrás:** PR que quita la línea y publicar de nuevo. Más rápido: suspender el servicio; la 3.0 queda todo apagado y sigue
  con Supabase.
- **Detiene el avance:** error de CORS en el navegador, la aplicación más lenta al abrir, o peticiones de datos al servidor con
  todo apagado.
- **Dejarlo así al menos un día hábil.** Quien no haya recargado sigue con la versión anterior, directo a Supabase.

---

## 3. Pasos 7 a 10: encender un grupo por día

### La misma rutina los cuatro días

1. **Claude,** antes de las 8:00 a. m., entrega el informe (sección 5) y repite la lectura: `/salud`, `/salud/lista`, `/interruptor`.
2. **Erika** da el «sí» de ese día. Sin respuesta no se enciende.
3. **Erika** cambia `CE_GRUPOS_API` al valor exacto de la tabla → *Save and deploy*. Esa opción no vuelve a construir
   (<https://render.com/docs/configure-environment-variables>).
4. **Claude** comprueba otra vez las tres direcciones: deben aparecer **solo** los grupos esperados.
5. **Erika** entra, abre las pantallas del grupo y mira *Configuración → Salud del sistema*. Es la primera prueba con una sesión
   real: va **antes** de que entre la mayoría.
6. Se mira el registro de Render a los 15 minutos, a la hora, al mediodía y a las 5:00 p. m.

Cuánto tarda: unos 15 minutos de Erika (estimado) y el día de uso.

| Paso | Día | `CE_GRUPOS_API` (copiar completo) | Al encender, probar |
|---|---|---|---|
| 7 · Lectura | 1 | `lectura:completo` | Directorio, Histórico, Auditoría, Actividad y Cruces; un contacto que de verdad haya que corregir |
| 8 · Requerimientos | 2 | `lectura:completo,requerimientos:completo` | Abrir la lista; el primer cierre real con PDF queda una vez y el PDF abre |
| 9 · Planes | 3 | `lectura:completo,requerimientos:completo,planes:completo` | Abrir un plan; el primer avance real queda una vez; un documento descarga |
| 10 · Sistema y cuentas | 4 | `lectura:completo,requerimientos:completo,planes:completo,sistema_cuentas:completo` | Abrir Configuración y Gestión de cuentas |

- **Opción más prudente para el paso 7, que decide Erika:** `lectura:solo_lectura`. El servidor solo lee, y lo que se guarda en esas
  pantallas sigue directo a Supabase. Importa porque el grupo «lectura» también guarda: entes, dependencias, contactos, Excel del
  histórico, notificaciones, temas y revisiones (P-24). El día 2 pasaría a `lectura:completo,requerimientos:completo`.
- **Cuánto tarda en llegar:** la 3.0 vuelve a leer el interruptor cada 60 segundos (`frontend/src/datos/api/interruptor.ts:38`), más lo
  que tarde el despliegue (por medir en el paso 7).
- **Si la variable queda mal escrita,** el servidor nuevo no arranca y Render mantiene el anterior
  (`GUIA_RENDER_DESPLIEGUE_EN_VERDE.md`): no se cae nada, pero el grupo no enciende.
- **No crear datos falsos en la base real.** Las escrituras se comprueban con el primer caso verdadero del día.
- **En el paso 10 no probar** con claves temporales, invitaciones ni correos: son acciones reales.

### Cómo se vuelve atrás

| Qué pasó | Qué se hace | Cuánto tarda |
|---|---|---|
| Un grupo falla | Quitarlo de `CE_GRUPOS_API` → *Save and deploy* | El despliegue (por medir) + hasta 60 s por pestaña |
| Todo va mal | Dejar `CE_GRUPOS_API` vacía, o *Suspend* | Igual. Suspendido, cada pestaña vuelve sola en su siguiente operación |
| El servidor se cae | Nada: cada pestaña vuelve a Supabase y no reintenta ese módulo en 5 minutos (`interruptor.ts:40`) | Inmediato si rechaza la conexión; hasta 15 s en una lectura si se queda mudo (`cliente.ts:89`) |
| Se perdió la respuesta de algo que se estaba guardando | La persona ve «No se pudo confirmar». **Revisar si quedó** antes de repetir | — |
| La versión nueva del servidor es mala | *Rollback* en Render. Apaga el Auto-Deploy | Por medir |

**Lo que no vuelve solo:** las respuestas 403, 409, 429 y el 404 de un registro se muestran como error; la 3.0 no las repite en Supabase
(`frontend/src/datos/api/cliente.ts:117-135`). Es correcto cuando es una regla, y malo si el servidor está mal configurado. Por eso la
prueba de Erika va temprano.

**Qué detiene el avance al grupo siguiente:** cualquier caso de la columna «apagar» de la sección 5, un error sin explicar, la
auditoría sin verificar, el informe sin entregar o la falta del «sí». Se repite el día; no se encienden dos juntos para recuperar.

---

## 4. Los flujos de GitHub: que ninguno toque la base real

| Flujo | Hoy | Al conectar |
|---|---|---|
| `backend-carga.yml`, parte `render` | Lista cerrada con un nombre: `control-entes-backend-prueba` (`backend/tests/carga/guardas.py:83`) | **Camino A:** sin cambios; `control-entes-backend` ya se rechaza (`:112-115`). **Camino B:** quitar ese nombre **antes** de cambiar la base, agregar el de ensayos y cambiar `backend-carga.yml:63` |
| `backend-carga.yml`, parte `real` | Secreto `CE_PRUEBA_BD_URL`, con guarda contra el proyecto real | No se toca. Nunca poner ahí la cadena real |
| `e2e-app-real.yml` | Base de prueba fija (`:41`) y servidor dentro de GitHub; no usa Render | No se toca. Gasta cuota: ver sección 7 |
| `e2e-app-real-local.yml` | Supabase local, con cortafuegos | No se toca. Es el que se usa por defecto |
| `backend-prueba-real.yml` | Base de prueba, doble guarda | No se toca |
| `render-al-dia.yml` | Vigila un solo servidor (`scripts/render-al-dia.mjs:23`) | Vigilar los dos (H-8). El gratuito se duerme a los 15 minutos y tarda cerca de uno en despertar (<https://render.com/docs/free>); el programa intenta 3 veces con 30 s de espera: por verificar que alcance |
| `publicar.yml` | Sin servidor propio | Lee `backendUrl` (`:80-87`) y la guarda revisa la combinación |
| `scripts/ensayo-conexion-local.mjs` (no es un flujo) | Servidor de prueba (`:23`) | Camino A: sin cambios. Camino B: cambiar la dirección (H-11) |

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
registro y las métricas de Render los abre Erika, o Claude si el navegador está conectado ese día. Lo que no se pudo leer se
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

## 6. Huecos del código

Encontrados leyendo el código hoy. **No se corrigieron.** Ninguno afecta la aplicación publicada: hoy no usa el servidor.

### Gravedad alta

**H-1 · No se puede publicar con la base real si la dirección dice `backend-prueba`.**
`frontend/guarda-construccion.ts:19` y `:45-49`. Es una protección correcta, pero se apoya en el nombre. Con el camino B la construcción
se detiene en el paso 6.
*Propuesta:* camino A, sin tocar nada. Con el camino B: lista explícita «dirección → base» en un solo archivo, usada por la guarda, la
carga, la vigilancia y el ensayo. No borrar la marca sin reemplazo.

**H-2 · La prueba de carga seguiría permitida contra el servidor que pase a la base real.**
`backend/tests/carga/guardas.py:75` y `:83`; `.github/workflows/backend-carga.yml:63`. Solo con el camino B. El 401 detendría la corrida,
pero la primera barrera quedaría abierta.
*Propuesta:* quitar el nombre antes del cambio. Además, que `/salud` diga el entorno y la carga exija `prueba`.

**H-3 · El servidor arranca aunque la base, el proyecto y el entorno no coincidan.**
`backend/src/control_entes/core/config.py:213-258` revisa cada variable por separado. Dos cruces posibles:

- sesiones reales con la base de prueba: las cuentas no existen allí, sale 403 (`core/permisos.py:161-162`) y la 3.0 **no vuelve a
  Supabase** (`cliente.ts:117-135`). `/salud/lista` diría «ok»;
- `CE_ENTORNO=prueba` con la base real: arranca, con las reglas menos estrictas.

*Propuesta:* al arrancar, comparar el proyecto del usuario de `CE_BD_URL` (`ce_app.<proyecto>`) con el de `CE_SUPABASE_URL`, y exigir
`produccion` si y solo si es el proyecto real. Mensaje sin mostrar la cadena.

**H-4 · El monitor no se puede usar en Render.**
Para encender un grupo hay que correr una orden dentro del servidor (`B53_MONITOR_Y_APAGADO.md` §6). La imagen usa un usuario sin consola ni
carpeta propia (`backend/Dockerfile`, `--no-create-home --shell /usr/sbin/nologin`), y Render pide las dos cosas
(<https://render.com/docs/ssh>). Con el monitor encendido, todo quedaría apagado sin forma de encenderlo. Sin monitor, no hay apagado
automático ni alerta. Además, sin disco de pago los archivos se pierden en cada despliegue o reinicio
(<https://render.com/docs/disks>), y el monitor amanece con todo apagado.
*Propuesta:* dar consola y carpeta `~/.ssh` (permisos 0700) a ese usuario, y ensayar con `CE_MONITOR_DIRECTORIO=/tmp` (por verificar). Es
aceptable perderlo: un reinicio deja todo en Supabase. El ensayo va en un servicio **de pago**, porque el gratuito no tiene consola.
La alternativa, encender por una dirección protegida, abre una puerta nueva y no se recomienda.

### Gravedad media

**H-5 · Un cambio en `backend/` se despliega solo en el servidor real** si se copia la configuración actual («After CI Checks Pass»,
`GUIA_RENDER_DESPLIEGUE_EN_VERDE.md`). Una unión cualquiera reiniciaría el servidor en horas de trabajo.
*Propuesta:* *Auto-Deploy: Off* hasta cerrar el grupo 4 y desplegar a mano con *Deploy latest commit*. Si la vigilancia diaria ya mira
ese servidor, avisará que está atrás: es lo esperado.

**H-6 · No hay forma de encender para una sola persona.** `core/config.py:69-78` y `main.py:163-170`: el interruptor es igual para todos. Y el
servidor real no admite una 3.0 local (`core/config.py:391-406`). La primera sesión real se prueba con todos dentro.
*Propuesta:* encender temprano (sección 3) o agregar un modo de ensayo por pestaña para cuentas escogidas. Lo segundo es trabajo nuevo.

**H-7 · La conexión a la base puede ir sin cifrar y nadie lo nota.** `core/config.py:99` y `:256-258` aceptan la cadena sin `sslmode`, y
`core/bd.py` (`crear_pool`) no lo exige. El flujo de prueba sí lo hace; el servidor no.
*Propuesta:* en `produccion`, no arrancar sin `sslmode=require` o más estricto.

**H-8 · La vigilancia diaria mira un solo servidor y solo el commit.** `scripts/render-al-dia.mjs:23` y `:51`. No mira `/salud/lista` ni los
grupos encendidos. El control de salud de Render tampoco ve la base: `/salud` no la consulta (`main.py:95-98`), así que Render seguiría
mostrando «vivo» con la base caída.
*Propuesta:* revisar los dos servidores, la base y que los grupos encendidos sean los esperados.

**H-9 · Publicar no comprueba la conexión.** `scripts/publicar-pages.mjs:1-10` revisa versión y archivos, no la dirección del servidor, el
permiso de origen ni el interruptor. Además, una dirección mal escrita deja el servidor desactivado sin avisar
(`frontend/src/config/entorno.ts:32-36`); `publicar.yml:80-87` solo mira que empiece por `https://`.
*Propuesta:* agregar esas tres comprobaciones y rechazar la dirección inválida al construir.

**H-10 · 512 MB puede no alcanzar con el tiempo.** El histórico completo de supervisión es una sola respuesta. Con 100 veces los datos de hoy,
un proceso llega a unos 390 MB (`RENDIMIENTO_X100.md` §4). La memoria en Render **no se ha medido**.
*Propuesta:* mirar *Metrics* el primer día; un proceso, no dos.

### Gravedad baja

- **H-11 · El ensayo local apunta por defecto al servidor actual** (`scripts/ensayo-conexion-local.mjs:23`). Con el camino B ensayaría contra
  el servidor real, que rechazaría la sesión. *Propuesta:* cambiarlo en el mismo PR que H-1.
- **H-12 · Detrás de Render, quienes no tienen sesión pueden compartir un solo tope** (`CE_PROXIES_CONFIABLES=0`). Con sesión válida se cuenta por
  persona, y el interruptor no cuenta (`core/limite_peticiones.py:8-15`). *Propuesta:* medir cuántos intermediarios hay antes de
  cambiarlo; un número de más permite falsear la dirección.
- **H-13 · Si se une el PR #168 (política de contenido),** tiene que permitir la dirección del servidor. Si no, el navegador bloquea las
  peticiones y la 3.0 queda en Supabase.
- **H-14 · La guía de la contraseña dice «solo prueba»** (`GUIA_PRUEBA_REAL_B41.md:3`). *Propuesta:* una versión para la base real, para no cambiar el
  proyecto de memoria.

**Revisado y sin hueco:** origen permitido exacto; las respuestas del servidor no se guardan en el navegador (`cache: 'no-store'`, sin
reglas de guardado para otros sitios); el interruptor sin respuesta deja todo apagado; L-54 no estorba, porque la base sigue siendo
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
(<https://render.com/docs/outbound-bandwidth>, leído hoy). Con 80 personas alcanza; con 240 queda cerca del límite. Ver en *Billing* lo que
ya gastaron las cargas de diciembre.

---

## 8. Por verificar

| Qué | Cuándo se sabe |
|---|---|
| Si la cuota se reinició y si ya se usó el periodo de gracia | Paso 1 |
| Robot con servidor propio contra `control-entes-prueba`, después de la corrección | Paso 2 |
| Servidor del pooler de la base real y su límite de conexiones | Pasos 4 y 5 |
| Si Render deja bajar un servicio de Starter a gratuito; cuánto cobra los días con dos | Antes del paso 5 |
| Si la dirección de un servicio de Render cambia al renombrarlo (lo que se halló es antiguo) | Antes del paso 5 |
| Cuántos procesos y cuánta memoria usa hoy el servidor de prueba | *Metrics*, antes del paso 5 |
| Que el servidor acepte una sesión **de la base real** (con sesiones de prueba ya se vio, `PRUEBA_CARGA_B44.md` §12) | Paso 7 |
| Cuánto tarda un cambio de `CE_GRUPOS_API` de punta a punta | Paso 7 |
| Si la consola de Render recibe las variables del servicio | Ensayo del monitor |
| Si el gratuito despierta a tiempo para la vigilancia diaria | Después del paso 5 |
| Umbrales y quién recibe el aviso (P-23); lectura completa o solo lectura (P-24); quién hace el informe (P-25) | Erika, antes del paso 7 |
| Quién vigila el primer día hábil después del grupo 4 | Erika, antes del paso 10 |

## 9. Registro de la ejecución (se llena ese día)

| Paso | Fecha y hora | Quién | Resultado real | ¿Se siguió? |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |
| 4 | | | | |
| 5 | | | | |
| 6 | | | | |
| 7 | | | | |
| 8 | | | | |
| 9 | | | | |
| 10 | | | | |
