# Cierre de sesión por inactividad (L-62)

Aprobado por la responsable de la aplicación el 20-dic-2026. Código: `frontend/src/app/inactividad.tsx`,
`frontend/src/app/cargas.ts`, `frontend/src/dominio/inactividad.ts` y el uso en `frontend/src/app/App.tsx`.

## Cómo funciona

- **Tiempo:** 30 minutos sin teclado, ratón ni toque; aviso 2 minutos antes. Se cambia en un solo lugar,
  `MINUTOS_INACTIVIDAD` (`frontend/src/config/sesion.ts`); 0 lo apaga. Sustento: NIST SP 800-63B-3 §4.2.3 (nivel AAL2) pide
  volver a autenticar tras 30 minutos de inactividad; OWASP (*Session Management Cheat Sheet*) da de 15 a 30 minutos para
  aplicaciones de bajo riesgo y de 2 a 5 para las de alto valor. Se toma el tope porque aquí se trabaja leyendo expedientes en papel o en PDF.
- **Aviso:** «¿Sigue ahí?» con cuenta regresiva, «Seguir conectado» y «Cerrar sesión». Queda encima de cualquier ventana
  abierta y cambia el título de la pestaña. Mover el ratón no lo quita: decide la persona con los botones (o Escape). Al
  quitarlo, el cursor vuelve a la casilla donde se escribía.
- **Varias pestañas:** comparten la hora de la última actividad por `localStorage` (`ce_ultima_actividad`, solo un número).
  También se anota al aceptar la contraseña, para que otra pestaña no borre la sesión mientras se escribe el código.
- **Almacenamiento bloqueado o lleno:** nadie queda por fuera; cuenta solo la actividad de cada pestaña.
- **Equipo suspendido o navegador reabierto:** si ya pasó el límite, la sesión se cierra antes de pedir datos. El primer
  movimiento del ratón al despertar no la revive.
- **Archivos en curso:** subir un PDF, cargar el Excel, importar un plan o descargar archivos cuenta como actividad (cada
  operación, 30 minutos como máximo, para que una colgada no deje la sesión abierta para siempre).
- **Alcance:** solo la sesión de este equipo. Se borra del navegador de inmediato, también sin conexión, y después se le avisa
  al servidor. Si el token ya había vencido, el servidor no acepta el aviso: la sesión queda registrada allá, pero su token
  de renovación ya no existe en el equipo.
- **Mensaje:** la pantalla de ingreso explica por qué se cerró, y el mensaje sigue ahí cuando la persona vuelve.
- **No aplica** en el modo demo (que tampoco toca la hora de la app real, aunque comparten navegador) ni mientras un enlace de invitación o recuperación está por confirmar.

## ¿Pudo la inactividad causar el «Cargando…» del PR #168?

**No se encontró cómo.** Lectura del código de ese PR (rama `fix/seguridad-app-10dic`):

1. El contador solo se encendía con el perfil ya cargado, y lo primero que hacía era escribir una marca nueva (`marcar()` al inicio
   del efecto). Una marca vieja no podía cerrar ni bloquear nada al arrancar.
2. Mientras no había aviso solo revisaba la hora cada segundo: no hacía consultas ni volvía a dibujar la pantalla.
3. El almacén de la sesión, configurable en ese PR, quedaba en `'local'`: el cliente de Supabase se creaba igual que siempre.

La causa del «Cargando…» **sigue sin conocerse**: quedan la CSP de ese PR y la conexión de ese momento, sin prueba de ninguna.
Nada de la CSP está en este cambio.

## Fallas de la versión del PR #168 corregidas aquí

| Falla | Efecto | Ahora |
|---|---|---|
| Al arrancar escribía una marca nueva | Reabrir el navegador al día siguiente dejaba la sesión abierta | Se revisa la marca antes de pedir datos |
| Cualquier evento marcaba actividad sin revisar el plazo | Al despertar el equipo, mover el ratón revivía la sesión vencida | Primero se revisa y después se marca |
| `signOut({ scope: 'local' })` | Con el token vencido y sin red reintenta hasta 30 s, devuelve error y **deja la sesión guardada** (`auth-js` 2.118.0) | Se borra primero del navegador |
| Al cerrar volvía a consultar el perfil | Sin red, los datos podían quedar a la vista | Pasa al ingreso sin esperar respuesta |
| El aviso se dibujaba antes que la pantalla | Quedaba detrás de un formulario abierto | Va encima |
| Mover el ratón quitaba el aviso | Desaparecía al ir a oprimir un botón | Solo lo quitan los botones o Escape |
| El mensaje de cierre duraba 4 segundos | Quien volvía no sabía qué pasó | Queda en la pantalla de ingreso |
| No miraba las cargas de archivos | Podía cortar una carga | Cuentan como actividad |

## Límites conocidos

- Con el equipo suspendido más de 30 minutos no hay aviso posible: lo escrito sin guardar se pierde y el mensaje lo dice.
- Si el reloj del equipo se adelanta de golpe 30 minutos o más (corrección de la hora), la app no lo distingue de una suspensión y
  cierra la sesión. Si se atrasa, el plazo empieza a contar de nuevo.
- Leer más de 30 minutos un PDF en otra pestaña cuenta como inactividad: la app solo ve su propia pestaña.
- Abrir la página con una dirección que termine en `type=recovery` o `type=invite` cuenta como llegada desde el correo y no revisa
  el plazo. Quien tenga el equipo a la mano también podría borrar la hora guardada: esto protege del descuido, no de un ataque.
- Es un control del navegador. Un límite de duración en el servidor es configuración de Supabase Auth y se define con DATIC.
