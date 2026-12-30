# Solicitud: consulta de solo lectura a ORFEO para la aplicación Control de Entes

**Para:** DATIC, o el área que administre ORFEO
**De:** Oficina de la Secretaría Privada y Despacho del Alcalde
**Asunto:** Acceso de solo consulta a ORFEO para verificar respuestas a requerimientos de entes de control

## 1. Qué necesitamos

La aplicación Control de Entes hace seguimiento a los requerimientos de los entes de control. Cada requerimiento entra a ORFEO con un número de radicado de entrada. Hoy, para saber si una dependencia ya respondió, se busca cada número en ORFEO, uno por uno.

Solicitamos un **acceso de solo consulta** que le permita al servidor de la aplicación hacer lo siguiente con un número de radicado de entrada:

1. Saber si ya existe un radicado de respuesta asociado (anexo o radicado de salida), con su número y su fecha.
2. Saber si el radicado está archivado y la fecha en que se archivó.

No se necesita consultar contenidos de documentos ni datos personales. Tampoco se necesita crear, modificar, reasignar ni archivar nada en ORFEO.

## 2. Cómo se usaría

- **Quién consulta:** solo el servidor de la aplicación. El navegador de los usuarios no se conecta a ORFEO.
- **Qué consulta:** únicamente los radicados de entrada de requerimientos de entes de control que la aplicación tiene abiertos. Hoy son alrededor de 200.
- **Con qué frecuencia:** una vez cada 5 días hábiles o una vez al día, fuera del horario de mayor uso.
- **Qué hace con el resultado:** muestra en la aplicación «respuesta encontrada en ORFEO: radicado X», para que la Super administradora revise y cierre el requerimiento. La aplicación no cierra nada sola.

## 3. Formas posibles (la que DATIC prefiera)

1. **Servicio web de consulta** de ORFEO, si existe, con una credencial técnica de solo lectura.
2. **Vista de solo lectura** en la base de datos de ORFEO, limitada a los campos del punto 1 (radicado de entrada, radicado de respuesta, fecha y estado de archivo), con un usuario técnico que solo pueda leer esa vista.
3. Otra forma que DATIC considere más segura.

## 4. Seguridad

- **Credencial técnica propia de la aplicación.** No se usa el usuario ni la contraseña de ningún funcionario.
- **Guardada como secreto** en la configuración del servidor. No va en el código ni en los documentos.
- **Solo lectura**, limitada a los campos indicados. Si DATIC lo pide, también se limita a las direcciones de red que se acuerden.
- **Sin datos personales.** Solo números de radicado, fechas y estado.
- **Registro de cada consulta** que hace el servidor, para que DATIC pueda revisarlas si lo necesita.
- **Revocable:** DATIC puede retirar el acceso en cualquier momento sin afectar el resto de la aplicación. Si se retira, la verificación vuelve a hacerse a mano.

## 5. Por qué es útil

- Los requerimientos ya respondidos se cierran a tiempo y dejan de aparecer como vencidos.
- Los informes y el tablero muestran el estado real de cada dependencia.
- Se ahorra la búsqueda manual, uno por uno, en ORFEO.

## 6. Qué le pedimos a DATIC

1. Confirmar si autoriza el acceso y con cuál de las formas del punto 3.
2. Indicar quién entrega la credencial técnica y cómo se entrega de forma segura.
3. Indicar cualquier condición adicional de su política de seguridad de la información.

Quedamos atentos para una reunión corta si se necesita aclarar algo.
