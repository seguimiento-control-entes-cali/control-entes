# Retiro de la copia vieja de sentisalud.github.io · paso a paso para Erika

Fecha de preparación: 5-dic-2026.

**Estado al 20-dic-2026: pasos 1 a 5 HECHOS** (pasos 1 y 2 con el «sí» de Erika del 5-dic y su autorización del 6-dic; paso 5
con su «sí» del 7-dic). Quedan la comprobación del paso 3 (equipo con la 2.6.0 instalada) y el paso 6, opcional y sin decidir.
- **Paso 1** (6-dic-2026 ~11:08 p. m. Colombia = 7-dic 04:07:59 UTC, panel de producción). La Site URL **ya era**
  `https://seguimiento-control-entes-cali.github.io/control-entes/v3/` (no se tocó). Redirect URLs (3): la vieja de
  sentisalud, `…seguimiento…/control-entes/**` y `…seguimiento…/control-entes/v3/`. Secreto `SITIO_URL`: antes
  `https://sentisalud.github.io/control-entes/` (identificado comparando el digest SHA-256 que muestra el panel,
  1f5330d2ee776a55…, con el de las direcciones posibles); después
  `https://seguimiento-control-entes-cali.github.io/control-entes/v3/` (digest b2ee2f34816c89e04b20…, igual al calculado).
  Volver atrás: poner de nuevo el valor anterior.
- **Paso 2** (6-dic-2026 ~10:40 p. m.). Erika entró a la cuenta dueña de `Sentisalud/control-entes`; se subieron
  `index.html` y `sw.js` de `docs/traslado/aviso-sentisalud/` (envío 9c8dce0…, directo a la rama principal de ese
  repositorio). Comprobado con curl: publicado al tercer intento (~1 min); huellas `sw.js` 04d03f33… e `index.html`
  abb3a562…, iguales a las de este plan; título «La aplicación se trasladó · Control de Entes · Alcaldía de Cali»; la
  dirección nueva `/v3/` responde 200.
- **Paso 3**: por decisión de Erika («avísales, no importa») no se espera el día hábil ni el mensaje previo.
  **Por verificar** (sección 7.4): que un equipo con la 2.6.0 instalada muestre el aviso.
- **Paso 4** (scripts 39 y 40): ejecutados en `control-entes-prueba` (39: 16/16; 40: 12/12) y en PRODUCCIÓN el 7-dic-2026
  (~0:20 a. m.; 16/16 y 12/12, tras corregir la guarda del 40 en el PR #101; detalle en el plan, §18).
- **Paso 5** (20-dic-2026, panel de producción). Se quitó **solo** la Redirect URL
  `https://sentisalud.github.io/control-entes/**`. Quedan 2: `…seguimiento…/control-entes/**` y
  `…seguimiento…/control-entes/v3/`. La Site URL no cambió (`…seguimiento…/control-entes/v3/`). Comprobado después: `/v3/`
  responde 200 y la página vieja sigue mostrando el aviso de traslado. Volver atrás: agregarla de nuevo.
  Antes de quitarla se revisaron las plantillas de correo de producción: son las de Supabase por defecto, sin SMTP propio.

Texto original de la preparación (5-dic): «solo preparado. Nada se ha publicado, nada se tocó en Supabase y nada se subió
a `Sentisalud/control-entes`». Todo lo que sigue necesitaba su «sí» expreso (lista completa en la sección 9).

Marcas: lo que dice «por verificar» no se pudo comprobar en esta tarea; no se rellenó con suposiciones.

---

## 1. Qué se quiere y por qué

Decisión de Erika (5-dic-2026): «sí tienes razón en este punto, quítala». Retirar la copia vieja (la 2.6.0 de
`https://sentisalud.github.io/control-entes/`) **antes** de aplicar en producción los scripts 39 y 40 de permisos de
planes, porque con ellos la 2.6.0 mostraría mensajes confusos. El ejemplo más claro, de
`docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md:1016` (§14): Control Interno borra una acción en la 2.6.0, la base
borra 0 filas sin dar error, la 2.6.0 dice «Acción eliminada» y al recargar la acción reaparece. La conclusión del
mismo documento (`:1025-1027`) es retirar la copia o avisar a Control Interno.

Importante: la copia vieja sigue conectada a la base de **producción** (`config.js` publicado apunta al proyecto
`xnerfqmjgunqddpwpoep`, verificado el 5-dic-2026). Por eso no es solo «una página vieja»: es una puerta abierta a los datos reales con
reglas que van a cambiar.

## 2. Lo que se comprobó hoy (solo lectura, sin credenciales)

| Qué | Resultado | Fuente |
|---|---|---|
| El sitio viejo publicado es la 2.6.0 | El `index.html` publicado contiene «2.6.0»; última modificación 25-oct-2026 19:24 GMT; 844.867 bytes | `GET https://sentisalud.github.io/control-entes/` (5-dic-2026) |
| Es el mismo archivo que está en el repositorio viejo | Huella git del publicado = `faa7b494…` = la del `index.html` de la rama `main` de `Sentisalud/control-entes` | API pública de GitHub, `contents/index.html` |
| El `sw.js` publicado es el de la 2.6.0 | Idéntico, byte por byte, a `e5e4f0c:public/sw.js` (caché `control-entes-v18-datic`) | comparación hecha con `diff` |
| El manifiesto publicado es el de la 2.6.0 | Idéntico a `e5e4f0c:public/manifest.webmanifest` (`start_url ./index.html`, `scope ./`) | comparación hecha con `diff` |
| Cómo se registra el service worker en la 2.6.0 | `navigator.serviceWorker.register('sw.js')` al cargar la página; la 2.6.0 queda con alcance en toda la carpeta `/control-entes/` | `e5e4f0c:src/js/21-arranque.js:128-129` y en el `index.html` publicado (búsqueda de `register(`) |
| Cuánto tiempo guarda el navegador cada archivo | `Cache-Control: max-age=600` (10 minutos) en `index.html`, `sw.js`, `config.js` y el manifiesto | encabezados HTTP del sitio publicado |
| El `index.html` publicado no tiene la redirección a la 3.0 | Sin `location.replace` (la redirección es de la 2.6.2, `src/index.html:6-21` del repositorio nuevo) | búsqueda en el archivo publicado |
| `config.js` publicado | Apunta al proyecto de producción (dirección ya anotada en el CLAUDE.md; la clave publicable no se copia aquí) | `GET …/config.js` |
| Cómo se publica el repositorio viejo | **A mano.** No tiene carpeta `.github` (sin flujos de trabajo); los envíos recientes se llaman «Add files via upload» (25-oct-2026); una sola rama, `main`; archivos en la raíz (`index.html`, `sw.js`, `config.js`, `manifest.webmanifest`, `icon-*.png`, `icons/`, `vendor/`, además de `docs/`, `etl/`, `supabase/`, `tests/`, `Demo datos ficticios/` y `README.md`) | API pública de GitHub (`contents`, `commits`) |
| Última vez que se cambiaron `index.html` y `sw.js` en el repositorio viejo | Envío `8293e18` (25-oct-2026 13:49 UTC); `config.js` se cambió después, en `eea9218` (19:23 UTC) | API pública de GitHub, `commits?path=…` |
| Otros sitios en esa cuenta | La cuenta `Sentisalud` solo tiene un repositorio público (`control-entes`) | API pública de GitHub, `users/Sentisalud/repos` |

Por verificar (Erika, en `Settings → Pages` del repositorio viejo): la «Source» exacta de Pages. Por lo anterior
debe ser «Deploy from a branch: main / (root)», pero la API pública no la muestra.
Por verificar: que el `index.html` publicado sea **exactamente** lo que construye `e5e4f0c` (sí es idéntico al del
repositorio viejo; solo no se reconstruyó `e5e4f0c` para compararlo).

## 3. Qué se publicaría (carpeta `docs/traslado/aviso-sentisalud/`)

Se **reemplazan dos archivos** y no se toca nada más:

| Archivo | Qué hace | Por qué |
|---|---|---|
| `index.html` | Aviso «La aplicación se trasladó», con botón a `https://seguimiento-control-entes-cali.github.io/control-entes/` y tres pasos (mismo correo y contraseña; guardar la dirección nueva; si la tenía instalada, instalar la nueva y quitar la vieja). Una sola página: sin Supabase, sin librerías, sin llamadas a otros sitios, sin `config.js`, sin datos de personas. | Es la página que ve todo el que entre a la dirección vieja |
| `sw.js` | Mismo nombre de archivo que registra la 2.6.0, así que el navegador de quien tenía la app instalada lo descarga solo. Se instala sin esperar, borra las cachés que empiezan con `control-entes-`, se da de baja (`unregister`), recarga las ventanas abiertas de esa carpeta y, mientras exista, pide las páginas a la red sin usar la copia guardada (si no hay conexión muestra un aviso con el enlace). No guarda nada. | Sin esto, quien tiene la app instalada seguiría viendo la 2.6.0 guardada en su equipo |

Tres detalles de diseño, para que los conozca (se pueden cambiar):
1. **Cachés:** se pidió «borrar todas las cachés»; se borran solo las de nombre `control-entes-…`. La caché del navegador
   es por dirección de sitio (`sentisalud.github.io`), no por carpeta; borrar todas podría afectar a otro sitio publicado
   en esa misma dirección. Hoy la cuenta solo tiene este repositorio público (sección 2), así que la diferencia es
   teórica; se dejó el filtro por prudencia. La caché de la 2.6.0 (`control-entes-v18-datic`) y la de la 2.6.2 (`control-entes-v21-datic`) entran en el filtro.
2. **Sesión guardada:** el aviso borra del navegador las llaves `sb-…-auth-token` (la sesión que dejó la 2.6.0, nombre
   que usa la librería incluida en `vendor/web/supabase.min.js` y en el sitio publicado). Esto **cierra la sesión solo
   en ese navegador**; no toca la base ni las cuentas.
3. **Enlaces viejos de correo:** si alguien abre un enlace viejo de invitación o de recuperar contraseña que apunta
   a la dirección vieja (`#access_token=…` o `#confirmar=1&token_hash=…`), el aviso lo reenvía tal cual a la dirección
   nueva para que pueda terminar. La 3.0 lee ambos formatos (`frontend/src/dominio/seguridad.ts:21-23` y `:34-48`);
   que el enlace funcione de punta a punta en un navegador real: **por verificar** (hacerlo con una cuenta de prueba).

Lo que **no** se toca en el repositorio viejo: `config.js`, `manifest.webmanifest`, `icons/`, `icon-*.png`, `vendor/`,
`docs/`, `etl/`, `supabase/`, `tests/`, `Demo datos ficticios/`, `README.md`. Motivos: con solo dos archivos cambiados
el retiro es fácil de revisar y de deshacer; el aviso usa el manifiesto y el ícono que ya existen (`manifest.webmanifest`
y `icons/icon-192.png`, verificados en el sitio). Dejar `config.js` no abre nada: ninguna página nueva lo carga. Una
limpieza final del repositorio viejo (borrar `config.js`, `vendor/`, etc., o archivarlo) se puede proponer después; **no se decidió** y requiere su «sí» aparte.

Prueba automática: `tests/aviso-sentisalud.test.mjs` (se ejecuta con `npm test`). Comprueba que el aviso no contiene
«supabase», claves, la dirección del proyecto ni correos; que no carga `config.js` ni scripts externos; que su único enlace
es la dirección nueva; que el `sw.js` se da de baja, borra solo las cachés de la app, recarga solo las ventanas de la
carpeta y muestra el aviso sin conexión (simulado en Node); y que el nombre `sw.js` es el que registra la app
(`src/js/21-arranque.js:129`). **No** es una prueba en un navegador real (sección 7).

## 4. Qué ve cada persona, antes y después

| Quién | Antes (hoy) | Después de publicar el aviso |
|---|---|---|
| Entra escribiendo o por favoritos a la dirección vieja | La 2.6.0 conectada a producción | El aviso con el botón a la dirección nueva (hasta 10 minutos de demora si visitó la página hace menos de 10 minutos: el navegador guarda `index.html` 10 minutos) |
| Tiene la app vieja **instalada** (ícono propio) | La 2.6.0 abre desde la copia guardada o la red | Al abrirla con conexión, ve el aviso; el navegador descarga el `sw.js` nuevo, borra la copia guardada y se da de baja. **Por verificar en un navegador real** |
| Tiene la app vieja abierta en una pestaña | Sigue trabajando | Si abre otra ventana de la dirección vieja, el service worker nuevo recarga la pestaña vieja y pierde lo que no haya guardado. Una pestaña que nadie recargue sigue con la 2.6.0 en memoria. Por eso: avisar antes y publicar a una hora de poco uso (sección 5) |
| Sin conexión | Abre la 2.6.0 desde la copia | Mientras no se conecte, sigue viendo la copia guardada; apenas tenga conexión ve el aviso |
| Abre un correo viejo de invitación o de recuperar contraseña | Entra a la 2.6.0 y define su contraseña | Pasa a la dirección nueva con el mismo enlace (por verificar con una cuenta de prueba) |
| Entra por la dirección nueva | Funciona | Sin cambio |

## 5. Orden recomendado, riesgos y quién decide

Orden acordado el 3-nov-2026 (CLAUDE.md, «Plan de traslado de GitHub»): Redirect URLs → **Site URL y `SITIO_URL`** →
aviso en la dirección vieja → retirar la vieja unas 2 semanas después. Ventana para cambios de Supabase de producción
(Redirect URLs, Site URL, secretos): **solo antes del 18-dic-2026 o después del 7-ene-2027** (el CLAUDE.md no explica el
motivo). **Ya no rige** desde el 7-dic-2026 («voy a trabajar todo el tiempo», Erika). La decisión del 5-dic agrega: retirar la copia **antes** de los scripts 39 y 40 en producción.

| Paso | Qué es | Cuándo (propuesta) | Necesita su «sí» | Riesgo principal | Cómo se deshace |
|---|---|---|---|---|---|
| 0 | Revisar y unir este PR (solo documentos, el aviso y su prueba; no publica nada) · avisar a los usuarios con la plantilla (sección 8) | Esta semana; el mensaje 1 a 2 días antes del paso 2 | Unir el PR: sí (lo valida otro agente). Enviar el mensaje: lo envía usted (yo no envío correos) | Ninguno para los datos | El PR se puede cerrar |
| 1 (b) | **Site URL y secreto `SITIO_URL`** de Supabase de producción → dirección nueva | Hecho el 6-dic-2026 (~11:08 p. m., después del paso 2; CLAUDE.md, «Autonomía»); el límite del 18-dic ya no rige (Erika, 7-dic-2026) | **Sí, expreso**, y sobre el plan exacto (valor actual, valor nuevo). Es configuración de autenticación y un secreto: el CLAUDE.md lo exige aparte | Los enlaces de los correos nuevos (invitar, recuperar, resumen) apuntan a la dirección nueva: si la nueva no está en **Redirect URLs** (el CLAUDE.md dice que sí está desde el 8-nov, por verificar hoy) fallaría el ingreso por enlace. `gestion-cuentas` usa `SITIO_URL` como destino del enlace (`supabase/functions/gestion-cuentas/index.ts:88` y `:104`) | Volver a poner el valor anterior. Antes de cambiar: anotar los dos valores actuales |
| 2 (a) | **Publicar el aviso** en `Sentisalud/control-entes` (dos archivos, sección 6) | Después del paso 1 y, si se puede, de noche o a primera hora, con el mensaje ya enviado | **Sí, expreso**. Publicar en `Sentisalud/control-entes` está en la lista de «sí» del CLAUDE.md | Pestañas abiertas con trabajo sin guardar se recargan (sección 4); los usuarios que no leyeron el mensaje preguntarán | Sección 6, «Volver atrás» |
| 3 | Comprobar (sección 7) y esperar al menos un día hábil con el aviso arriba | Después del paso 2 | No | Que alguien siga con la 2.6.0 en una pestaña abierta | — |
| 4 (d) | **Scripts 39 y 40** primero en `control-entes-prueba`, después en producción, según su propio plan (`docs/datic/PLAN_ALINEAR_PERMISOS_PLANES.md`, rama aparte) | Solo cuando el paso 3 esté verificado y los dos scripts estén validados y unidos | Primero en prueba: autorización permanente del CLAUDE.md. Producción: la que ese plan indique | Si se aplicaran antes del retiro, la 2.6.0 mostraría los mensajes confusos de la sección 1 | Según el plan de esos scripts (no es parte de este PR) |
| 5 (c) | **Quitar la Redirect URL vieja** `https://sentisalud.github.io/control-entes/**` | «~2 semanas después» del paso 2. El paso 2 se hizo el 6-dic-2026 y la ventana cerrada ya no rige (Erika, 7-dic-2026). **Hecho el 20-dic-2026** | Sí, dado el 7-dic-2026 (configuración de autenticación) | Un enlace viejo de correo que siga circulando dejaría de funcionar. Antes de quitarla: confirmar que `SITIO_URL`, las plantillas de correo de Supabase (revisadas: las de Supabase por defecto) y los correos del resumen no usan la dirección vieja | Volver a agregarla |
| 6 | (Opcional, no decidido) limpiar o archivar el repositorio viejo | Más adelante | **Sí, expreso**, con propuesta aparte | Borrar archivos del repositorio viejo no se puede deshacer fuera del historial de GitHub | — |

Si el paso 1 (Supabase) no se alcanza antes del paso 2: se puede publicar el aviso igual. Mientras tanto un enlace
nuevo de invitación o recuperación que salga hacia la dirección vieja pasa por el aviso y llega a la nueva (sección 3,
punto 3, por verificar con una cuenta de prueba).

## 6. Paso a paso para publicar el aviso (GitHub, en el navegador)

Hacerlo solo cuando Erika dé el «sí» del paso 2.

1. Entre a GitHub con la cuenta dueña de `Sentisalud/control-entes`.
2. Baje los dos archivos desde el repositorio nuevo, **ya unido el PR**: `https://github.com/seguimiento-control-entes-cali/control-entes`,
   carpeta `docs/traslado/aviso-sentisalud/`. Abra cada archivo y use el botón de descarga («Download raw file»). Guarde
   los dos en una carpeta vacía. **Los nombres deben quedar exactamente `index.html` y `sw.js`** (si el navegador los
   renombra a `index (1).html`, cámbielos antes de subir).
3. Abra `https://github.com/Sentisalud/control-entes` → botón **Add file** → **Upload files**. Arrastre los dos archivos.
   GitHub reemplaza los que tienen el mismo nombre; así se subieron las versiones anteriores («Add files via upload»).
4. Mensaje del envío: «Aviso de traslado: la aplicación se trasladó» y marque **Commit directly to the main branch**. Botón **Commit changes**.
5. Espere unos minutos a que GitHub Pages publique (pestaña **Actions** del repositorio viejo, ejecución
   «pages build and deployment»; el tiempo exacto: por verificar).
6. Compruebe con la sección 7.

**Volver atrás** (solo si algo sale mal):
- Opción simple: en `https://github.com/Sentisalud/control-entes/commits/main` abra el envío del aviso y use **Revert**
  (GitHub crea un envío que deja los dos archivos como estaban) y únalo.
- Opción manual: volver a subir los dos archivos como estaban en el envío `8293e18` (25-oct-2026), el último donde cambiaron.
- Qué **no** se recupera al volver atrás: las cachés y la sesión que el aviso ya borró en el navegador de cada persona
  (la 2.6.0 las vuelve a crear sola; solo tendrán que ingresar otra vez).
- Si los scripts 39 y 40 ya están en producción, **no conviene** volver a la 2.6.0 (reaparecerían los mensajes
  confusos); en ese caso es mejor corregir el aviso y publicarlo de nuevo.

## 7. Cómo comprobar que quedó

Con el paso 2 hecho (esperar unos minutos y usar una ventana privada del navegador, o Ctrl+R; **no** Ctrl+F5, que salta el service worker):
1. `https://sentisalud.github.io/control-entes/` muestra «La aplicación se trasladó» y el botón lleva a `https://seguimiento-control-entes-cali.github.io/control-entes/`.
2. `https://sentisalud.github.io/control-entes/sw.js` empieza con «// Service worker de RETIRO».
3. Huellas SHA-256 de los archivos de este repositorio (con saltos de línea de Linux; calculadas con `git show`): `index.html`
   `abb3a562a639bb850fe3a155e92f39fc3c18227396ce8b4273ea71290660f5f7`, `sw.js`
   `04d03f33bba9667582ea176081d16b8741d5e4cd1c7f69f6c211779485039928`. Si cambia algún archivo, se recalculan. Los archivos
   descargados de GitHub deberían coincidir; si no, pedir que se revise antes de subir.
4. Un equipo que **tenía la 2.6.0 instalada** (ideal: uno de prueba, que haya abierto la app vieja antes de publicar): al
   abrir la app instalada después del paso 2 debe mostrar el aviso. Si sigue mostrando la 2.6.0 pasados 10 minutos, avisar (no inventar causa).
   *Por verificar:* esto no se pudo probar en un navegador real en esta tarea (la extensión de Chrome no estaba conectada y no se simuló nada
   fuera de Node). Es la comprobación más importante de todo el retiro.
5. Con una cuenta de prueba, abrir un enlace viejo de invitación o recuperación y ver que llega a la 3.0 (ver sección 3, punto 3).
6. Que la dirección nueva sigue funcionando: ingresar con un usuario real y ver el Centro de mando.

## 8. Usuarios afectados (lo que se puede saber sin datos reales) y mensaje

Quiénes **pueden** verse afectados:
- Quien entre a `https://sentisalud.github.io/control-entes/` (favoritos, historial, accesos directos, correos viejos). El
  CLAUDE.md y la memoria del proyecto (24-nov-2026) dicen que Erika «y otros funcionarios entran por ahí»; el plan de permisos
  (`PLAN_ALINEAR_PERMISOS_PLANES.md:994`, §12) menciona a **Control Interno** como usuarios posibles de esa copia.
- Quien tenga la app vieja **instalada** como aplicación (nombre «Control de Entes - Alcaldía de Santiago de Cali», nombre corto «Control Entes», manifiesto de la 2.6.0).
- Quien tenga correos de invitación o de recuperar contraseña ya enviados con la dirección vieja (hoy `SITIO_URL` y la Site URL siguen en la dirección vieja según el
  CLAUDE.md del 8-nov; **por verificar el valor actual** en Supabase).
- Todos los perfiles (administrador, secretario/enlace, Control Interno, etc.): el aviso es igual para todos.

Lo que **no** se puede saber desde el repositorio: cuántas personas ni cuáles usan la dirección vieja. La página no tiene
contador de visitas (sin código de analítica en el archivo publicado) y el repositorio viejo no guarda registros de visitas. Una pista
posible, sin garantía: el último ingreso de cada cuenta en Supabase, pero no dice por cuál dirección entró (y tocar datos reales requiere su aprobación).

Plantilla de mensaje (para que usted la edite y envíe; **no se envió**):

> **Asunto:** Control de Entes cambió de dirección
>
> Buen día. Les informamos que la aplicación Control de Entes se trasladó a una dirección nueva:
> https://seguimiento-control-entes-cali.github.io/control-entes/
>
> A partir del [fecha], la dirección anterior mostrará un aviso y ya no se podrá trabajar en ella.
> Para ingresar use el mismo correo institucional y la misma contraseña de siempre; sus datos son los mismos.
> Por favor guarde la dirección nueva en favoritos. Si tenía la aplicación instalada (ícono en el escritorio o en el celular),
> ábrala desde la dirección nueva, instálela y elimine la anterior.
> Antes del [fecha], guarde y cierre lo que tenga abierto en la dirección anterior para no perder cambios.
>
> Cualquier duda, escriba a [correo de contacto].
>
> [Nombre y cargo]

Completar [fecha], [correo de contacto] y [nombre y cargo]. El aviso de la página dice «escriba a la Oficina de la Secretaría Privada y Despacho del Alcalde»: **confirme esa frase** (la puse por la
responsable indicada en el CLAUDE.md; es una decisión suya y se cambia en `index.html`).

## 9. Qué necesita su «sí» expreso

1. Unir este PR (cuando otro agente lo valide y GitHub esté en verde).
2. Publicar los dos archivos en `Sentisalud/control-entes` (paso 2).
3. Cambiar la Site URL y el secreto `SITIO_URL` en Supabase de producción (paso 1), con el plan exacto mostrado antes.
4. Quitar la Redirect URL vieja (paso 5): dado el 7-dic-2026 y hecho el 20-dic-2026.
5. Cualquier limpieza o archivo del repositorio viejo (paso 6).
6. Confirmar la frase de contacto del aviso y el mensaje a los usuarios (sección 8).
7. La fecha de cada paso (la ventana del 18-dic al 7-ene ya no rige desde el 7-dic-2026).

## 10. Observaciones (se reportan aunque no sean de esta tarea)

- El repositorio viejo es **público** y contiene `config.js` con la dirección de producción y la clave publicable (pública por diseño), los scripts SQL (`supabase/`), pruebas y una carpeta `Demo datos ficticios/`; no se revisó su contenido en esta tarea. Los envíos llevan el correo personal de la cuenta `Sentisalud` (visible en el historial público). Tema para la limpieza del paso 6.
- El CLAUDE.md menciona «borrador del aviso de traslado en la carpeta temporal» (revisión del 5-nov): ese borrador no está en el repositorio; este aviso lo reemplaza y ahora sí queda versionado.
- El navegador guarda 10 minutos los archivos del sitio (`max-age=600`): por eso el aviso puede tardar hasta 10 minutos en verse para quien visitó la página justo antes. El navegador revisa el `sw.js` por separado (por verificar en la práctica).
- No se probó nada en un navegador real ni en el sitio viejo; solo la simulación en Node de la prueba automática.
  Validación (otro agente, 5-dic-2026): ensayo en Microsoft Edge sin interfaz, con perfil temporal propio y un servidor
  local que imitaba la 2.6.0 (página falsa sin Supabase que registra `sw.js`, con el `sw.js` real de `e5e4f0c`) y luego
  publicaba estos dos archivos. Con `max-age=0` y con `max-age=600` (visita justo antes de publicar): la pestaña terminó en
  el aviso, 0 service workers, 0 cachés y la llave `sb-…-auth-token` borrada, con una sola recarga (sin bucle). Un
  navegador que nunca tuvo la 2.6.0: aviso, sin service worker. Sigue **por verificar**: Chrome con la app instalada,
  Firefox, Safari/iPhone y Android.
- Enlaces de correo con otra ruta: el aviso solo corre en `…/control-entes/` (y `index.html`). Si las plantillas de correo
  de Supabase arman el enlace como Site URL + `/v3/#confirmar=1…` y la Site URL sigue en sentisalud, el enlace llega a
  `https://sentisalud.github.io/control-entes/v3/`, que hoy responde **404** (comprobado con `curl` el 5-dic-2026) y no pasa
  por el aviso. Resuelto: la Site URL de producción es la dirección nueva y las plantillas son las de
  Supabase por defecto (leído en el panel el 20-dic-2026). La propuesta de entonces era el paso 1 (Site URL) o
  publicando también una copia del aviso como `404.html` (propuesta, necesita su «sí»).
