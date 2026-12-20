# Validación del PR #247 · Guía para conectar la 3.0 al servidor propio

20-dic-2026. Validador distinto de quien la escribió. Leído sobre `b86ff48` (`main` `06f353f`). No se tocó Supabase, Render, secretos ni
código, y no se lanzó ningún flujo.

**Veredicto: aprobada con correcciones.** Las citas y las cuentas estaban bien. Los errores estaban en el orden de los pasos y en tres riesgos
que la guía no veía.

## 1. La pregunta clave

*¿Siguiendo la guía al pie de la letra, alguien podía dañar o exponer la base real?* **Exponerla, sí, por dos caminos. Dañarla, no se encontró
cómo.** Los dos caminos quedan cerrados en la guía con revisiones a mano; falta que el código también los impida.

| Camino | Qué decía la guía | Corrección |
|---|---|---|
| La cadena de la base real fuera de lugar | Contraseña el lunes y servidor el martes: un día entero sin dónde guardarla, contra su propia regla. Remitía a la guía de prueba, que termina guardándola en GitHub. Y no decía qué pasa si se pega en el servidor de ensayos, de nombre casi igual | El 37 se ejecuta sin contraseña. Se crea y se pega el mismo día, con el servidor ya creado, sin mostrarla. Aviso y remedio si cae en otro servidor |
| Las sesiones de todos hacia un servidor ajeno | Escribía la dirección `control-entes-backend.onrender.com` en el paso 6. Si otra persona ya tiene ese nombre, Render da otra dirección | La dirección se copia del panel y la revisan dos personas. El servicio no se borra mientras esté publicado |

## 2. Otras correcciones

- **`Rollback` podía volver a encender un grupo apagado:** devuelve también las variables de ese despliegue
  (<https://render.com/docs/rollbacks>). La guía lo recomendaba. Ahora lo prohíbe.
- **El día 1 pasa a `lectura:solo_lectura`.** Era opcional. Es la primera sesión real que pasa por el servidor: ese día no guarda nada.
- **Activar `e2e-app-real.yml` reactiva su horario** de lunes a viernes, que gasta la cuota que se quiere cuidar. Se desactiva al terminar el
  paso 2.
- **Faltaban dos flujos que sí tocan la base real:** `mantener-activo.yml` y `copia-externa.yml`. No cambian.
- **«Apagado» no es «cerrado»:** con los grupos apagados el servidor atiende a una sesión real que le escriba directo. Queda dicho.
- **Al guardar, la espera puede ser de 120 s,** no de 15 (`cliente.ts:90`).
- **Lo que no se deshace:** registros guardados, auditoría, correos enviados, la dirección de un servicio borrado y el rol en la lista de la base.
  Solo se decía del rol.
- **Camino B retirado,** por decisión del coordinador. Paso 11 nuevo: cerrar y pasar el de ensayos al plan gratuito.
- **Hoja de Erika reescrita:** cuál servidor es cuál, cómo apagar sola, qué nunca se hace y qué mirar cada semana.

## 3. Los huecos, uno por uno

| Hueco | Resultado |
|---|---|
| H-1, H-2, H-11 | Ciertos solo con el camino B. **Ya no aplican** |
| H-3 | **Cierto y peor de lo escrito:** faltaba el cruce de sesiones de prueba con la base real |
| H-4 | **Cierto.** Se agrega que la consola «efímera» de Render abre otra copia del servidor |
| H-5 | Cierto. Resuelto con *Auto-Deploy: Off* |
| H-6 | **Exagerado:** sí se puede probar una sesión real antes de encender; falta el programa para hacerlo |
| H-7 | **Exagerado:** sin `sslmode` la librería intenta cifrar. Pasa a gravedad baja |
| H-8, H-9 | Ciertos |
| H-10 | Exagerado para estos días: 390 MB es con 100 veces los datos. Pasa a baja |
| H-12 | Cierto, con poco efecto: el ingreso y el interruptor no pasan por ese tope |
| H-13 | **Falso:** la rama del PR #168 ya permite la dirección del servidor y lo prueba |
| H-14 | Cierto. Resuelto en el paso 5.2 |
| H-15 | **Nuevo, alto:** la dirección puede ser de otra persona |
| H-16 | **Nuevo, medio:** la cuenta de Render pasa a ser llave de la base real |
| H-17 | **Nuevo, medio:** *Rollback* devuelve variables y cadena. Resuelto en la guía |

## 4. Qué se comprobó y cómo

- **Citas archivo:línea:** abiertas en el código; correctas, salvo la de la espera al guardar (arriba).
- **Variables:** las 14 `CE_*` de la tabla existen en `config.py`, `auth_config.py` o `servidor.py`, y sus valores son válidos. `PORT` la usa Render, que sin ella
  espera el 10000 (<https://render.com/docs/web-services>).
- **Script 37:** la huella MD5 coincide.
- **Cuentas de transferencia:** rehechas; dan 1,4 y 4,2 GB, y 1,3 y 4,1 GB. A 5 años, 2,37 veces más: 3,2 GB. Falta la compresión de Render, que
  bajaría la salida.
- **Calendario:** el 28-dic es lunes, el 4-ene lunes y el 7-ene jueves; el festivo de Reyes pasa al lunes 11. No hay festivo en los días de
  encendido.
- **Texto de PowerShell del paso 5.2:** ejecutado con un servidor inventado y el portapapeles simulado. Copia la huella, luego la cadena y luego
  «listo»; las dos tienen la forma esperada y la contraseña no queda en la ventana. No se probó contra una base; el cálculo es el mismo de
  `GUIA_PRUEBA_REAL_B41.md`.
- **Render, documentación oficial:** el gratuito se duerme a los 15 minutos y no tiene consola; la consola exige usuario con consola y `~/.ssh`;
  «Save and deploy» no reconstruye; 5 GB de salida en Hobby y 0,15 USD por GB después.
- **Servidor de ensayos** (solo lectura pública): commit `06f353f`, base «ok», todo apagado. `control-entes-backend.onrender.com`: 404, sin
  servidor.

## 5. Por verificar

- Pasar de Starter a gratuito: solo una respuesta antigua del foro dice que se puede.
- Cobro de los días con dos servicios, segundo paso de verificación en el plan Hobby y si el panel admite una variable vacía.
- Que la consola del panel pida lo mismo que SSH.
- Cuánto tarda en aplicarse un cambio de `CE_GRUPOS_API`, y la memoria real.
- Que la rama `fix/huecos-conexion` quede como la guía supone: al validar, aún no estaba en GitHub.

## 6. Propuestas para el coordinador (código, no hecho aquí)

1. Escribir la dirección del servidor real en la guarda de construcción, en una lista cerrada, cuando exista (H-15).
2. El programa para probar una sesión real antes del paso 7 (H-6).
3. En H-3, incluir el cruce de sesiones de prueba con la base real.
