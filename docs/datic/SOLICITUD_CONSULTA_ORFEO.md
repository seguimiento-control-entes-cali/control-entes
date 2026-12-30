# Solicitud: consulta de solo lectura a ORFEO para la aplicación Control de Entes

**Para:** DATIC, o el área que administre ORFEO
**De:** Oficina de la Secretaría Privada y Despacho del Alcalde
**Asunto:** Acceso de solo consulta a ORFEO para verificar respuestas a requerimientos de entes de control

## 1. Qué necesitamos

La aplicación Control de Entes hace seguimiento a los requerimientos de los entes de control. Los que llegan por ORFEO tienen un número de radicado de entrada (el de ORFEO, distinto del radicado que les pone el ente de control). Hoy, para verificar en ORFEO si una dependencia ya respondió, se busca cada número a mano, uno por uno.

Solicitamos un **acceso de solo consulta** que le permita al servidor de la aplicación hacer lo siguiente con un número de radicado de entrada de ORFEO:

1. Saber si ya existe una respuesta asociada (radicado de salida o anexo), con su número, su fecha y cuál de los dos es. Si hay varias, todas, con la dependencia que respondió cada una, porque una misma entrada puede estar repartida entre varias dependencias.
2. Saber si el radicado está archivado y la fecha en que se archivó.

No se necesita consultar el contenido de documentos ni datos personales. Tampoco se necesita crear, modificar, reasignar ni archivar nada en ORFEO.

## 2. Cómo se usaría

La integración aún no está construida: se desarrollará cuando DATIC autorice el acceso y defina la forma.

- **Quién consultará:** solo el servidor de la aplicación. El navegador de los usuarios no se conecta a ORFEO.
- **Desde dónde:** hoy el servidor está en el servicio Render, región Virginia (EE. UU.), fuera de la red de la Alcaldía. ORFEO, o el servicio que lo exponga, tendría que poder recibir esa conexión cifrada desde Internet, por el medio que DATIC defina.
- **Qué consultará:** únicamente los radicados de entrada de ORFEO de los requerimientos que la aplicación tiene abiertos. En diciembre de 2026 son menos de 200. Los que no tienen número de ORFEO registrado en la aplicación, como los que llegaron por correo, no se consultan.
- **Con qué frecuencia:** entre una vez al día y una vez cada 5 días hábiles, fuera del horario de mayor uso.
- **Qué hará con el resultado:** lo guardará en la base de datos de la aplicación (Supabase, región us-east-1, EE. UU.) y mostrará «respuesta encontrada en ORFEO: radicado X», para que el Super administrador la revise y cierre el requerimiento. La aplicación no cerrará nada sola.

## 3. Formas posibles (la que DATIC prefiera)

1. **Servicio web de consulta** de ORFEO, si existe, con una credencial técnica de solo lectura.
2. **Vista de solo lectura** en la base de datos de ORFEO, limitada a los datos del punto 1 (radicado de entrada, radicado o anexo de respuesta, fecha, dependencia que responde y estado y fecha de archivo), con un usuario técnico que solo pueda leer esa vista.
3. Otra forma que DATIC considere más segura, por ejemplo un archivo periódico con esos mismos datos, sin conexión directa a ORFEO.

## 4. Seguridad

- **Credencial técnica propia de la aplicación.** No se usará ni se guardará el usuario o la contraseña de ningún funcionario.
- **Guardada como secreto** en la configuración del servidor. No irá en el código ni en los documentos.
- **Solo lectura**, limitada a los datos indicados.
- **Restricción por red:** si DATIC quiere limitar el acceso por dirección IP, hay que tener en cuenta que las direcciones de salida de Render se comparten con otros servicios de la misma región; para una dirección exclusiva se requiere contratarla aparte. La restricción por IP no reemplaza la credencial.
- **Sin datos personales.** Solo números de radicado, fechas, estado y nombre de la dependencia.
- **Registro de cada consulta** del servidor, para que DATIC pueda revisarlas si lo necesita.
- **Revocable:** DATIC puede retirar el acceso en cualquier momento sin afectar el resto de la aplicación. Si se retira, la verificación vuelve a hacerse a mano.

## 5. Por qué es útil

- Los requerimientos ya respondidos se podrán cerrar a tiempo y dejarán de aparecer como vencidos.
- Los informes y el tablero mostrarán mejor el estado real de cada dependencia.
- Se ahorra la búsqueda manual en ORFEO.

## 6. Qué le pedimos a DATIC

1. Confirmar si autoriza el acceso y con cuál de las formas del punto 3.
2. Indicar quién entrega la credencial técnica y cómo se entrega de forma segura.
3. Indicar cualquier condición adicional de su política de seguridad de la información y de protección de datos personales (Ley 1581 de 2012).

Quedamos atentos para una reunión corta si se necesita aclarar algo.
