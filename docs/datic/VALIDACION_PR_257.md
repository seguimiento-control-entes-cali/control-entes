# Validación del PR #257: cierre de sesión por inactividad

20-dic-2026. Validador distinto del implementador. Rama `feat/cierre-por-inactividad`. **Resultado: VALIDADO CON CORRECCIONES.**
Sin unir, sin publicar y sin tráfico a Supabase.

## Fallas encontradas y corregidas

| N.º | Falla | Cómo se comprobó | Corrección |
|---|---|---|---|
| V-1 | Con un formulario abierto, el aviso «¿Sigue ahí?» perdía el cursor cada segundo: la cuenta regresiva volvía a dibujar toda la app y la ventana de atrás recuperaba el foco. Con teclado no se podía usar el aviso y las teclas caían en el formulario | Edge, planes → «Nuevo plan»: el cursor terminaba en el primer campo del formulario | La vigilancia y el aviso son un componente aparte (`CierrePorInactividad`); solo él se redibuja |
| V-2 | Al quitar el aviso, el cursor no volvía a la casilla donde se escribía | Lectura del código; ensayo en Edge | Se guarda y se devuelve el foco |
| V-3 | Otra pestaña que se cerrara por inactividad borraba la sesión de quien estaba escribiendo el código de verificación: la hora solo se anotaba al terminar el ingreso | Lectura del código; ensayo B14 con la corrección | La hora se anota al aceptar la contraseña |
| V-4 | La demostración (`/prueba/`) comparte el almacenamiento con la app real y borraba o renovaba su hora: al día siguiente la sesión real podía seguir abierta | Lectura del código; ensayo D3 con la corrección | La demostración no toca esa hora |
| V-5 | Almacenamiento lleno: si la hora vieja no se podía reemplazar, cerraba la sesión recién iniciada | Prueba que falla sin la corrección | Si no se puede escribir, se quita la vieja |
| V-6 | Tras un cierre, si se ingresaba desde otra pestaña, «Salir» volvía a mostrar «Su sesión se cerró por seguridad» | Prueba que falla sin la corrección | El mensaje se borra en cuanto hay sesión |

También: la vigilancia cubre ahora la pantalla de espera de la verificación obligatoria, que antes no mostraba el aviso.

## Ensayo en navegador real

Edge sin ventana, app construida en variante institucional, servidor simulado en `127.0.0.1` y todos los demás dominios
bloqueados. Consola sin errores en todas las corridas.

- **Con los 30 minutos reales, 12 de 12:** ingreso; tres recargas con el service worker activo; reabrir con sesión vencida
  (ingreso con mensaje en 0,3 s, cero consultas de datos; la renovación del token que venía en camino no revive la sesión);
  volver a ingresar sin ciclo de cierres; enlace de recuperación con hora de 10 horas atrás; suspensión de 8 horas sin red
  (cierra en 0,05 s con el primer movimiento); hora atrasada y adelantada 36 minutos; almacenamiento bloqueado y lleno.
- **Con una copia de 30 segundos:** aviso, foco, encima de un formulario, ratón, «Seguir conectado», Escape, «Cerrar sesión», dos
  pestañas, cierre de ambas, mensaje que permanece, código de verificación con otra pestaña abierta, celular de 360×640 y
  demostración. Todo bien. (Un caso, el de la demostración, falló primero por un error del programa de ensayo al ingresar;
  repetido aparte, 3 de 3.)

El «Cargando…» del PR #168 **no se reprodujo** en ninguno de los arranques. Su causa sigue sin conocerse.

## Pruebas y mutaciones

Pruebas nuevas en `Inactividad.test.tsx`: 12. Se dañó el código a propósito de 37 formas; las 37 quedan detectadas. Tres
sobrevivían y se les agregó prueba: no anotar la hora al ingresar, dibujar el aviso debajo de la ventana y no escribir la hora si
el reloj se atrasa.

## Observaciones que no bloquean

1. **Falla anterior a este cambio, en `Modal`** (`frontend/src/shared/ui/superpuestos.tsx`): si la pantalla de atrás se redibuja mientras hay una
   ventana abierta, el cursor puede saltar al primer campo. Este PR ya no lo provoca; conviene corregirlo aparte.
2. Una dirección terminada en `type=recovery` evita la revisión del plazo al abrir. Exige tener el equipo a la mano; quedó en los límites
   conocidos.
3. Si la hora del equipo se corrige 30 minutos o más hacia adelante con la app abierta, hay un cierre, uno solo. Aplica al portátil que va 36
   minutos atrasado.

## Por verificar por una persona

- Con la app publicada: suspender de verdad el portátil más de 30 minutos y abrirlo; lo mismo en un celular real.
- Una carga real de un PDF que coincida con el límite (aquí se probó con operaciones simuladas).
