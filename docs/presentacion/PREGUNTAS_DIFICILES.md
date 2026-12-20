# Las 20 preguntas más difíciles que puede hacer DATIC

**Para Erika** (no se entrega a DATIC). Cada pregunta trae:

- **Respuesta corta**: dígala con calma, en sus palabras. No hace falta decirla completa.
- **Si insisten**: una segunda frase.
- **Respuesta técnica completa**: el documento y la sección donde está el detalle, para decir «está en el documento X,
  sección Y» y entregarlo.

Regla de oro: si no sabe, no invente. Use una frase de `FRASES_DE_APOYO.md` y comprométase con una fecha.

Los documentos citados están en la carpeta `docs/datic/` del repositorio. Las secciones se comprobaron el 7-dic-2026.
`PREGUNTAS_FRECUENTES_TI.md` (30 preguntas, numeradas) y `LIMITACIONES_Y_PENDIENTES.md` (pendientes con código L-01,
L-02…) se citan por número; se comprobaron en la rama `docs/expediente-datic` el 7-dic-2026.

---

## Sobre dónde vive y quién la sostiene

### 1. ¿Por qué Supabase y no nuestros servidores?

- **Respuesta corta:** «Supabase nos dio en un solo paquete la base de datos, los usuarios y los archivos, y ha
  funcionado bien. Cuando planeamos la versión 3.0 decidimos dejar la base ahí para no correr el riesgo de un traslado a
  mitad del trabajo. Supabase usa PostgreSQL, que es estándar, así que se puede trasladar. Justamente por eso estoy aquí:
  para que DATIC decida dónde debe vivir.»
- **Si insisten:** «Hay tres opciones escritas: Supabase de pago, Supabase instalado en un servidor de la Alcaldía, o base
  y servidor propios. Ninguna se ha descartado, pero hoy solo la primera funciona sin desarrollo: la segunda necesita un
  ajuste de código, porque la app solo acepta direcciones de Supabase en la nube, y un ensayo del traslado; la tercera
  necesita terminar el backend.» (`frontend/src/config/entorno.ts:43-44`; `LIMITACIONES_Y_PENDIENTES.md` L-54, L-36, L-13.)
- **Respuesta técnica:** `ARQUITECTURA.md` §2.3 (decisión D-05: «Funciona bien; sin riesgo de traslado»,
  `docs/migracion/README.md:121`) y §6; `INSTALACION_Y_MIGRACION.md` §2; `DOCUMENTO_DATIC.md` §9, punto 1; `PREGUNTAS_FRECUENTES_TI.md` n.º 24; `LIMITACIONES_Y_PENDIENTES.md` L-03.
- [COMPLETAR POR ERIKA: por qué se eligió Supabase al comienzo (julio de 2026) y si alguna vez se pidió un servidor a
  DATIC, con fecha y respuesta. No está escrito en los documentos.]

### 2. ¿Qué pasa si Supabase se cae, cierra o empieza a cobrar?

- **Respuesta corta:** «Hoy estamos en el plan gratuito, sin acuerdo de servicio: es el riesgo principal y lo digo de
  frente. Para cubrirlo hay una copia diaria, una copia externa cifrada cada lunes fuera de Supabase, y una tarea que evita
  que el proyecto se pause.»
- **Si insisten:** «Con la copia diaria se perdería como máximo un día. Restaurar en otro servidor todavía no se ha
  ensayado; está en el plan de migración.»
- **Respuesta técnica:** `INSTALACION_Y_MIGRACION.md` §5 y §6; `ARQUITECTURA.md` §6; `DOCUMENTO_DATIC.md` §10 (riesgos); `PREGUNTAS_FRECUENTES_TI.md` n.º 17 y 24; `LIMITACIONES_Y_PENDIENTES.md` L-03 y L-05.
- Costo del plan de pago: **por verificar** (no está en los documentos).

### 3. ¿Quién mantiene esto si usted se va?

- **Respuesta corta:** «Por eso lo entrego completo: el código, las pruebas, la base en scripts numerados, cinco manuales
  y el expediente técnico. Cualquier desarrollador puede retomarlo. Lo que falta es nombrar un responsable técnico, y eso
  se lo pido a DATIC.»
- **Si insisten:** «Las tecnologías son de código abierto y de uso general: React, TypeScript, PostgreSQL y Python. Los
  servicios en la nube son Supabase y GitHub.»
- **Respuesta técnica:** `DOCUMENTO_DATIC.md` §9, punto 8; `INSTALACION_Y_MIGRACION.md` §3 (instalación paso a paso);
  `CALIDAD_Y_PRUEBAS.md` §7 (cómo correr las pruebas); `PREGUNTAS_FRECUENTES_TI.md` n.º 19 y 29.

### 4. ¿Cómo confiamos en un código hecho con inteligencia artificial?

- **Respuesta corta:** «No pido confianza ciega. Cada cambio lo escribe un agente y lo valida otro distinto, que repite
  las pruebas y busca errores. Hay pruebas automáticas obligatorias en GitHub. Y un auditor revisó todo como lo haría
  DATIC. Yo dirijo y apruebo cada paso.»
- **Si insisten:** «Lo mejor es que ustedes lo revisen: el código es público y las pruebas se pueden repetir. Los
  hallazgos del auditor no se escondieron: están en el expediente con su plan.»
- **Respuesta técnica:** `DOCUMENTO_DATIC.md` §6; `REGISTRO_AGENTES.md`, «Cifra»; `CALIDAD_Y_PRUEBAS.md` §1 y §5;
  `AUDITORIA_COMPLETA_7DIC.md` §14; `PREGUNTAS_FRECUENTES_TI.md` n.º 29.
- **Ojo:** hoy no se exige aprobación humana en GitHub y los administradores pueden saltarse las reglas (hallazgo F-2).
  Si lo preguntan, dígalo: «Lo decidimos así mientras trabajan los agentes y se corrige al final.»
  (`CALIDAD_Y_PRUEBAS.md` §5.2).

### 5. ¿Quién aprobó esto? ¿Con qué autorización se usa con datos reales?

- **Respuesta corta:** [COMPLETAR POR ERIKA: quién autorizó desarrollar y usar la aplicación en la Secretaría Privada
  (cargo, fecha y si hay un acto o correo). No está escrito en los documentos.]
- **Si preguntan por cada cambio:** «Cada cambio a la base de datos lo apruebo yo, primero se ensaya en un proyecto de
  prueba y solo después va a producción, con verificación al final.»
- **Respuesta técnica:** `DOCUMENTO_DATIC.md` §6 (reglas de Supabase); `INSTALACION_Y_MIGRACION.md` §3.2.

---

## Sobre seguridad

### 6. ¿Cumple la Ley 1581 de protección de datos?

- **Respuesta corta:** «Parcialmente, y lo digo así. Hay permisos por rol y dependencia, auditoría, datos de ciudadanos
  ocultos en pantalla y el celular oculto en la auditoría nueva. El aviso de privacidad ya está construido en la
  aplicación, con un correo provisional y sin revisión de DATIC todavía. Faltan aplicar la política de la Alcaldía, el
  canal definitivo para reclamos y el procedimiento de incidentes. Por eso pido la revisión de DATIC.»
- **Si insisten:** «No guardamos cédulas en columnas propias. Pueden aparecer dentro de un asunto o un PDF, y por eso se
  ocultan al mostrar. Ese ocultamiento lo hace hoy el navegador; que lo haga el servidor está pendiente.»
- **Respuesta técnica:** `SEGURIDAD.md` §10 (10.1 qué datos, 10.2 cómo se protegen, 10.3 qué falta); `PREGUNTAS_FRECUENTES_TI.md` n.º 15; `LIMITACIONES_Y_PENDIENTES.md` L-04.
- Número del decreto de la política de datos de la Alcaldía: **por verificar**.

### 7. ¿Alguien puede crearse una cuenta sin invitación? (hallazgo S-2)

- **Respuesta corta:** «Ya no. Lo encontramos nosotros mismos el 7 de diciembre, revisando para esta reunión: el ajuste
  de Supabase que permite registrarse estaba abierto, y la base dejaba activa a toda cuenta @cali.gov.co que confirmara
  su correo. Revisamos: ninguna cuenta activa nació de ahí, no hubo abuso. Ese mismo día lo cerramos de raíz, en prueba y
  en producción: toda cuenta nueva nace inactiva, sin permisos, hasta que un administrador la active, y además cerramos
  el registro público. Hoy las cuentas se crean solo por invitación, desde Gestión de cuentas. Lo comprobamos: un intento
  de registro lo rechaza el servidor.»
- **Si insisten:** «Antes de la corrección, una cuenta así no veía requerimientos, planes, histórico ni directorio,
  porque no tenía dependencia; sí veía la lista de entes, de dependencias y la configuración, y por la falla S-1 (también
  corregida el 7 de diciembre) podía leer los PDF de soporte. Ahora no ve nada salvo su propio perfil.»
- **Cuidado:** la app no tiene pantalla de registro (`docs/datic/SEGURIDAD.md` §1.1); no diga que el funcionario «se
  registra desde la app».
- **Cuidado:** no diga que ya se probó «Invitar» desde Gestión de cuentas con el registro cerrado: se probó la
  invitación desde el panel de Supabase; la de la app está **por verificar** en prueba.
- **Respuesta técnica:** `SEGURIDAD.md` §1.6 y §11 (fila S-2); `PREGUNTAS_FRECUENTES_TI.md` n.º 10; `LIMITACIONES_Y_PENDIENTES.md` L-01.
- Estado al 7-dic: script 45 **unido y ejecutado** en prueba y producción (PR #110, `main` e16397e; 8/8 verificaciones;
  `supabase/45_cuentas_nuevas_inactivas.sql`; `docs/backend/VALIDACION_SCRIPT_45.md`). **Registro público cerrado** en
  prueba y producción (`disable_signup: true`; un registro de prueba responde HTTP 422 `signup_disabled`;
  `GOBIERNO_Y_OPERACION.md` §6.1). La corrección de «invitar» y «activar» sobre una cuenta que no nació por invitación
  (`LIMITACIONES_Y_PENDIENTES.md` L-53) está unida en el código (PR #113, `main` b86071c) y falta desplegarla; con el
  registro cerrado ese caso ya casi no puede darse.

### 8. ¿Una dependencia puede ver los documentos de otra? (hallazgo S-1)

- **Respuesta corta:** «Hoy no. El 7 de diciembre encontramos que, usando la API por fuera de la pantalla, una cuenta
  activa podía leer los PDF de soporte de otras dependencias. Era una falla alta, la reportamos nosotros y la corregimos
  ese mismo día en prueba y en producción: ahora cada quien ve solo el PDF de un registro que puede ver.»
- **Si insisten:** «Lo comprobamos en el proyecto de prueba con cuentas ficticias, y en producción con una simulación de
  solo lectura: el único PDF lo ven el administrador y Control Interno, no las otras dependencias. Queda un caso más
  estrecho: quien conozca la ruta exacta de un archivo ajeno podría colgarlo de un registro suyo; ya no puede listar las
  rutas, y lo cerramos con el siguiente script.»
- **Respuesta técnica:** `SEGURIDAD.md` §4.2, §4.3 y §11 (fila S-1); `PREGUNTAS_FRECUENTES_TI.md` n.º 10; `LIMITACIONES_Y_PENDIENTES.md` L-02.
- Estado al 7-dic: script 46 **unido y ejecutado** en prueba y producción (PR #111, `main` aab8def; 5/5 verificaciones;
  `supabase/46_soportes_por_dependencia.sql`; `docs/backend/VALIDACION_SCRIPT_46.md`). Riesgo residual medio: `p_path` ajeno,
  script 47 propuesto (informe §5; `LIMITACIONES_Y_PENDIENTES.md` L-02). [COMPLETAR el jueves: estado del script 47.]

### 9. ¿Por qué no está integrada con el directorio activo?

- **Respuesta corta:** «Porque se construyó con las cuentas de Supabase, que solo quedan activas con correos
  @cali.gov.co y las crea el Super administrador, solo por invitación. Integrarla con el directorio activo es posible, pero hoy no hay código
  para eso. Si DATIC lo exige, lo planeamos.»
- **Puede decir** «solo por invitación»: el registro público se cerró el 7-dic-2026 en prueba y producción (pregunta 7).
- **Respuesta técnica:** `SEGURIDAD.md` §1.1; `INSTALACION_Y_MIGRACION.md` §8, punto 9; `PREGUNTAS_FRECUENTES_TI.md` n.º 7.

### 10. ¿Dónde están las claves con privilegio y quién las tiene?

- **Respuesta corta:** «En el código solo está la clave publicable, que es pública por diseño. Las claves con privilegio
  están en los secretos de GitHub, en los secretos de las funciones de Supabase y en la bóveda de Supabase. Quién las
  custodia y cada cuánto se cambian lo quiero definir con DATIC.»
- **Si insisten:** «Hay barreras automáticas: la construcción de la app y el backend se niegan a usar una clave de
  servicio.»
- **Respuesta técnica:** `SEGURIDAD.md` §5; `INSTALACION_Y_MIGRACION.md` §4 y §7 (rotación); `DOCUMENTO_DATIC.md` §8.1; `PREGUNTAS_FRECUENTES_TI.md` n.º 12.

### 11. ¿Tiene vulnerabilidades? ¿Le hicieron prueba de penetración?

- **Respuesta corta:** «Las librerías que llegan al navegador tienen cero vulnerabilidades conocidas según npm audit. El
  lector de PDF, que va aparte, tiene una conocida y la tenemos mitigada. Hay algunas en herramientas que solo usa el
  programador. El revisor de Supabase dio 54 advertencias, ninguna de nivel error. Prueba
  de penetración externa no se ha hecho; si DATIC la exige, la necesitamos.»
- **Si insisten:** «Faltan la política de contenido de la página (CSP) y las cabeceras de seguridad. Están en la lista.»
- **Respuesta técnica:** `SEGURIDAD.md` §7.6, §8 y §9; `DOCUMENTO_DATIC.md` §8.4 (pdf.js) y §9, punto 10;
  `PREGUNTAS_FRECUENTES_TI.md` n.º 13; `LIMITACIONES_Y_PENDIENTES.md` L-08 y L-10.

### 12. ¿Por qué Control Interno «aprueba y suscribe» el plan si por ley no puede aprobar?

- **Respuesta corta:** «Tienen razón, y ya lo decidí: ese botón pasa a llamarse "Registrar la suscripción" y anotará el
  nombre y cargo de quien firmó el plan. Control Interno registra, no aprueba. Esa corrección está pendiente.»
- **Si insisten:** «Lo que sí controla hoy la base es que un plan solo se suscribe con todos los hallazgos validados.»
- **Respuesta técnica:** `MATRIZ_PERMISOS_ROLES.md` §1 (brecha 1) y §5.1; `FUNCIONALIDADES.md` §8, fila 1;
  `LIMITACIONES_Y_PENDIENTES.md` L-15 (script 43 sin hacer).

### 13. ¿Cumple la política de contraseñas? ¿Por qué el código de dos pasos no es obligatorio para todos?

- **Respuesta corta:** «La app exige mínimo 10 caracteres con letras y números. El código de dos pasos es obligatorio
  para el Super administrador y lo exige la base. Si la política de DATIC pide 12 caracteres o el código para más
  perfiles, lo ajustamos.»
- **Si insisten:** «Ese mínimo lo revisa la pantalla; el mínimo del panel de Supabase está por verificar. Y la protección
  de contraseñas filtradas solo existe en el plan de pago.»
- **Respuesta técnica:** `SEGURIDAD.md` §1.3, §1.4 y §9.4; `DOCUMENTO_DATIC.md` §8.3; `PREGUNTAS_FRECUENTES_TI.md` n.º 6.

---

## Sobre capacidad, calidad y datos

### 14. ¿Hicieron pruebas de carga? ¿Aguanta 80 usuarios al tiempo?

- **Respuesta corta:** «No, todavía no. La meta de diseño es 80 usuarios simultáneos con respuesta menor de dos segundos.
  La prueba de carga está planeada, pero necesita el servidor donde va a vivir. Hoy los datos son pequeños: una copia
  completa pesa menos de medio megabyte.»
- **Respuesta técnica:** `RESUMEN_EJECUTIVO.md` («Quién la usa»); `INSTALACION_Y_MIGRACION.md` §2 (tamaño de la copia,
  352 a 414 KB); `DOCUMENTO_DATIC.md` §8.2 (AD-4); `PREGUNTAS_FRECUENTES_TI.md` n.º 20.

### 15. ¿Qué porcentaje del código está probado?

- **Respuesta corta:** «La cobertura no está medida; es un pendiente. Lo que sí hay son pruebas en las tres capas, y los
  permisos se prueban rol por rol en una base PostgreSQL real en cada cambio.»
- **Respuesta técnica:** `CALIDAD_Y_PRUEBAS.md` §1, §3 y §4 (cómo medirla); `PREGUNTAS_FRECUENTES_TI.md` n.º 28.

### 16. ¿Las copias de seguridad sirven de verdad? ¿Ya restauraron alguna?

- **Respuesta corta:** «Sí. En el proyecto de prueba restauramos una copia y las huellas de los datos y de la auditoría
  quedaron idénticas. La copia diaria corre en producción desde el 5 de diciembre y la primera se verificó el 6.»
- **Si insisten:** «Lo que no se ha ensayado es restaurar en otro servidor, ni trasladar las cuentas de usuario. Las
  plantillas de oficio no tienen copia. Está escrito como pendiente.»
- **Respuesta técnica:** `INSTALACION_Y_MIGRACION.md` §5 y §6; `DOCUMENTO_DATIC.md` §7; `PREGUNTAS_FRECUENTES_TI.md` n.º 18; `LIMITACIONES_Y_PENDIENTES.md` L-05 y L-06.

### 17. ¿Dónde están físicamente los datos? ¿Salen del país?

- **Respuesta corta:** «La base de producción está en Supabase, en la región Este de Estados Unidos. La transmisión
  internacional de datos es uno de los puntos de la Ley 1581 que necesito revisar con ustedes.»
- **Respuesta técnica:** `SEGURIDAD.md` §10.3 (fila de contratos con encargados y transmisión internacional);
  `ARQUITECTURA.md` §1 (diagrama: «proyecto de producción (East US)»); `PREGUNTAS_FRECUENTES_TI.md` n.º 16.

### 18. ¿Por qué el repositorio es público?

- **Respuesta corta:** «Porque el código no tiene claves ni datos reales, y así se puede revisar con transparencia. Las
  copias que pasan por GitHub van cifradas.»
- **Si insisten:** «Si DATIC prefiere un repositorio privado o institucional, se puede trasladar.»
- **Respuesta técnica:** `SEGURIDAD.md` §5 (solo la clave publicable; barreras contra claves); `DOCUMENTO_DATIC.md` §8.2
  (F-5: copia externa cifrada en repositorio público); `PREGUNTAS_FRECUENTES_TI.md` n.º 30.
- [COMPLETAR POR ERIKA: si quiere, por qué eligió que fuera público (decisión del 3-nov-2026: «Repositorio público, igual
  que el actual»).]

### 19. ¿Qué licencia tiene y cuánto cuesta?

- **Respuesta corta:** «Las librerías son de código abierto. Sus licencias están en el archivo LICENCIAS-TERCEROS, que
  hay que completar con las de la 3.0 y el backend. Del código propio falta definir la licencia, con Jurídica. Supabase
  está en el plan gratuito.»
- **Si insisten:** «El costo de pasar a un plan de pago está por verificar, y depende de la opción que elija DATIC.»
- **Respuesta técnica:** `LICENCIAS-TERCEROS.md` (raíz del repositorio); `DOCUMENTO_DATIC.md` §8.2 (AD-21) y §5;
  `INSTALACION_Y_MIGRACION.md` §2; `PREGUNTAS_FRECUENTES_TI.md` n.º 23 y 30.
- Costo de GitHub y del plan de pago de Supabase: **por verificar**. [COMPLETAR POR ERIKA: si la organización de GitHub
  tiene algún costo hoy.]
- `LICENCIAS-TERCEROS.md` lista solo los componentes de la 2.6.2 (`PREGUNTAS_FRECUENTES_TI.md` n.º 30).

### 20. ¿Por qué entregan algo con el servidor propio sin terminar?

- **Respuesta corta:** «Porque la aplicación ya funciona sin él: habla con la base y la base aplica los permisos. El
  servidor propio es para que DATIC pueda tenerlo en sus servidores y para quitar la conexión directa a la base. Va por
  partes y no toca lo que funciona hoy.»
- **Si insisten:** «Tiene siete módulos hechos: identidad, auditoría, catálogos, directorio, histórico, actividad y
  cruces. Faltan archivo, requerimientos, planes y sistema y cuentas. El calendario depende de lo que decidamos hoy sobre
  dónde vive.»
- **Respuesta técnica:** `ARQUITECTURA.md` §1, §5 y §6; `DOCUMENTO_DATIC.md` §3.6 y §10; `PREGUNTAS_FRECUENTES_TI.md` n.º 27;
  `LIMITACIONES_Y_PENDIENTES.md` L-13.

---

## Pregunta extra, por si aparece: ¿siguen usando la versión 2.x?

- **Respuesta corta:** «No. La dirección principal lleva sola a la 3.0 desde el 20 de noviembre. Hubo una salida de
  emergencia a la 2.x hasta el 5 de diciembre; desde entonces la dirección principal siempre abre la 3.0.»
- **Fuente:** `src/index.html:6-22` (redirección a `/v3/` y salida de emergencia `?version=2` solo hasta el 5-dic-2026);
  Manual 1, «Manual de instalación y puesta en marcha», §1.
- **Ya corregido en el expediente** (validación del 7-dic): `ARQUITECTURA.md` §1 y `FUNCIONALIDADES.md` §7 dicen que la
  2.6.2 está retirada desde el 20-nov-2026 (`VALIDACION_EXPEDIENTE.md` §3, fila h1). Si preguntan por qué el código
  sigue ahí: «El código de la 2.x sigue en el repositorio, pero la dirección ya no lo abre» (`LIMITACIONES_Y_PENDIENTES.md`
  L-16). Ojo: el documento viejo `DOCUMENTO_DATIC.md` (5-dic) no se revisó línea por línea.
