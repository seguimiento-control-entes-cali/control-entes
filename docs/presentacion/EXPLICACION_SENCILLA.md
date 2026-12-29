# Explicación sencilla de los conceptos técnicos

**Para Erika** (no se entrega a DATIC). Cada palabra técnica que aparece en el expediente, con:

- **Qué es**, en una línea.
- **Analogía** de la vida diaria, para que usted la entienda.
- **Frase para decir** si le preguntan: corta, exacta y verdadera para Control de Entes.

Las fuentes van al final de cada grupo, en letra pequeña. Si le piden más detalle, remita al documento que se indica.

---

## 1. Las piezas de la aplicación

### Frontend (interfaz)

- **Qué es:** la parte que el usuario ve y toca: pantallas, botones, formularios.
- **Analogía:** la ventanilla de atención. El ciudadano ve la ventanilla, no el archivo de atrás.
- **Frase para decir:** «El frontend es la aplicación que se ve en el navegador. Es la versión 3.0, hecha en React y
  TypeScript.»

### Backend (servidor intermedio)

- **Qué es:** un programa que se pone entre la aplicación y la base de datos y aplica reglas.
- **Analogía:** el funcionario de la ventanilla que recibe la solicitud, revisa que esté completa y la lleva al archivo.
- **Frase para decir:** «Hoy la aplicación habla directo con la base, protegida por los permisos de la base. Tenemos
  un backend propio en Python, en nuestro servidor de Render. Se conecta por partes: hoy ya pasan por él la lectura y los
  requerimientos; faltan planes y sistema y cuentas. Si el servidor falla, la aplicación vuelve sola a la base.»

### React

- **Qué es:** una librería gratuita, de código abierto, para construir pantallas web.
- **Analogía:** un juego de piezas prefabricadas para armar ventanillas iguales y ordenadas.
- **Frase para decir:** «La 3.0 está hecha con React 18, una de las librerías más usadas del mundo para aplicaciones
  web.»

### TypeScript

- **Qué es:** JavaScript con «tipos»: el programa revisa, antes de funcionar, que cada dato sea del tipo correcto.
- **Analogía:** un formulario que no deja escribir letras donde va la cédula.
- **Frase para decir:** «Usamos TypeScript en modo estricto: muchos errores se detectan antes de publicar, no cuando el
  usuario ya está usando la app.»

### PWA (aplicación web instalable)

- **Qué es:** una página web que se puede instalar en el computador o el celular como si fuera una app.
- **Analogía:** un acceso directo en el escritorio que abre la página como programa propio.
- **Frase para decir:** «Es una aplicación web instalable. Se abre en el navegador o se instala; los datos siempre vienen
  de la base, en línea.»
- **Cuidado:** no diga «funciona sin conexión»: sin internet no carga datos.

### API

- **Qué es:** la puerta por la que un programa le pide datos a otro, con reglas fijas.
- **Analogía:** la ventanilla de radicación: solo recibe por ahí, con el formato establecido.
- **Frase para decir:** «La aplicación pide los datos por la API de Supabase, siempre con la identidad del usuario. Los
  permisos los revisa la base en cada petición.»

### RPC o funciones de la base

- **Qué es:** procedimientos guardados dentro de la base de datos que hacen una tarea completa y revisan permisos.
- **Analogía:** un trámite con lista de chequeo: no se cierra un requerimiento si falta el PDF o el radicado.
- **Frase para decir:** «Las acciones delicadas, como cerrar un requerimiento o validar un avance, son funciones de la
  base que revisan el rol y la dependencia por dentro.»

### Monolito modular

- **Qué es:** un solo programa, dividido por dentro en módulos separados (requerimientos, planes, cuentas…).
- **Analogía:** un edificio con oficinas separadas por paredes, pero con una sola entrada.
- **Frase para decir:** «El backend es un monolito modular: un solo servicio, fácil de operar, con módulos separados
  para poder mantenerlo.»

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §1, §2.1 (React 18.3.1, TypeScript 5.8.3 estricto), §2.4 (backend), §4
(flujo de una petición por la API); `docs/datic/demo/GUION_DEMO_DATIC.md`, «Lo que la demo NO debe decir»
(sin conexión); `docs/datic/SEGURIDAD.md` §3 (funciones del negocio); `docs/datic/PRESENTACION_DATIC.md`, diapositiva 9
(«monolito modular FastAPI»).</sub>

---

## 2. Dónde viven los datos

### Supabase

- **Qué es:** un servicio en la nube que entrega, en un solo paquete, la base de datos PostgreSQL, el manejo de usuarios,
  el almacenamiento de archivos y funciones pequeñas de servidor.
- **Analogía:** arrendar una oficina amoblada: trae escritorios, archivadores y portería incluidos.
- **Frase para decir:** «Supabase es el proveedor de la base de datos, los usuarios y los archivos. Hoy está en el plan
  gratuito, sin acuerdo de servicio; por eso necesitamos que DATIC decida dónde vive la producción.»

### PostgreSQL

- **Qué es:** el motor de base de datos, gratuito y de código abierto, uno de los más usados en el mundo.
- **Analogía:** el archivo central, con estantes, carpetas y reglas de quién puede abrir qué cajón.
- **Frase para decir:** «La base es PostgreSQL versión 17. Es estándar: se puede trasladar a un servidor de la
  Alcaldía.»

### Tablas (27 en el repositorio, 26 en producción)

- **Qué es:** cada tabla guarda un tipo de información (requerimientos, planes, auditoría…).
- **Analogía:** cada tabla es un libro de registro distinto.
- **Frase para decir:** «Los scripts crean 29 tablas. Producción tiene 28 porque la tabla de avisos diarios de planes no
  se instaló a propósito: esos avisos esperan el correo institucional.»

### Storage o depósitos de archivos

- **Qué es:** el lugar donde se guardan los PDF y documentos, separado de la base.
- **Analogía:** el archivo de gestión con cajas marcadas: soportes, archivo documental, copias y plantillas.
- **Frase para decir:** «Hay cuatro depósitos privados: soportes, archivo, respaldos y plantillas. Limitan el tipo y el
  tamaño de archivo, y las descargas usan enlaces que vencen en minutos.»
- **Límite honesto:** hasta el 7 de diciembre cualquier cuenta activa podía leer los PDF del depósito de soportes de otra
  dependencia usando la API (falla S-1). Ese día se corrigió con el script 46 en prueba y producción. Puede decir «cada
  dependencia solo ve los PDF de sus registros», con un matiz: queda un caso estrecho (una ruta ajena exacta pasada a dos
  funciones) que cierra el script 47.

### Edge Functions (funciones del servidor)

- **Qué es:** programas pequeños que corren en Supabase para tareas que no puede hacer el navegador.
- **Analogía:** un mensajero interno que hace encargos puntuales: sacar la copia, crear una cuenta.
- **Frase para decir:** «En el código hay cuatro funciones de servidor: la copia de seguridad, la gestión de cuentas, el
  resumen semanal y el aviso diario de planes. El resumen está apagado y el aviso diario no está instalado en producción;
  los dos esperan el correo institucional.»

### Deno

- **Qué es:** el programa en el que corren esas funciones de Supabase.
- **Analogía:** el motor del vehículo del mensajero.
- **Frase para decir:** «Las funciones corren en Deno, el entorno que trae Supabase.»

### pg_cron (tareas programadas)

- **Qué es:** un reloj dentro de la base que ejecuta tareas a una hora fija.
- **Analogía:** una alarma que todas las noches le recuerda al archivista sacar la copia.
- **Frase para decir:** «Con pg_cron la copia de seguridad se saca sola todos los días a las 11 de la noche.»

### Vault (bóveda)

- **Qué es:** un lugar cifrado dentro de Supabase para guardar claves.
- **Analogía:** la caja fuerte de la oficina.
- **Frase para decir:** «Las claves que usan las tareas programadas están en la bóveda de Supabase, no en el código.»

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §2.3 (PostgreSQL 17.11, plan gratuito); `docs/datic/evidencias/produccion_conteos_2026-12-07.md`
(entonces 26 tablas en producción y 27 en el repositorio; hoy 28 y 29: `supabase/huella_esquema.json`; falta `pm_avisos`); `docs/datic/SEGURIDAD.md` §4.1 (4 depósitos), §4.4
(enlaces de 300 y 120 segundos), §4.3 (S-1), §5 (bóveda); `docs/datic/FUNCIONALIDADES.md` §6.1 y §6.2 (funciones y tareas);
`docs/datic/INSTALACION_Y_MIGRACION.md` §6 (copia diaria 11:00 p. m.).</sub>

---

## 3. Permisos y acceso

### RLS (seguridad por filas)

- **Qué es:** reglas escritas dentro de la base que deciden qué filas puede ver o cambiar cada usuario.
- **Analogía:** el archivista revisa el carné antes de entregar cada carpeta, aunque la persona haya entrado por la
  puerta de atrás.
- **Frase para decir:** «Los permisos no dependen de la pantalla. Están en la base, tabla por tabla. Un secretario solo
  recibe los registros de su dependencia aunque use herramientas técnicas.»
- **Límite honesto:** desde el 7 de diciembre vale también para los PDF de soporte (falla S-1 corregida con el script 46).
  Si le preguntan por archivos, mencione el caso estrecho que queda (script 47).

### Roles

- **Qué es:** los perfiles de usuario: Super administrador, Alcalde / Despacho, Control Interno, Secretario(a) /
  Director(a) y Enlace operativo.
- **Analogía:** los distintos carnés de un edificio: cada uno abre ciertas puertas.
- **Frase para decir:** «Hay cinco perfiles. Los tres de supervisión ven toda la Administración; secretario y enlace, solo
  su dependencia.»

### Security definer

- **Qué es:** una función de la base que corre con permisos de su dueño, no del usuario; por eso tiene que revisar el rol
  por dentro.
- **Analogía:** un funcionario con llave maestra que solo abre después de revisar la autorización.
- **Frase para decir:** «Las funciones con permisos especiales revisan el rol y la dependencia por dentro. Supabase nos
  avisó que 11 se podían llamar sin iniciar sesión; el script 45 lo corrigió el 7 de diciembre en prueba y en producción.»

### anon y authenticated

- **Qué es:** «anon» es quien llega sin iniciar sesión; «authenticated» es quien ya ingresó.
- **Analogía:** visitante en la portería versus funcionario con carné.
- **Frase para decir:** «Ninguna regla de las tablas le da datos a quien no ha iniciado sesión.»
- **Límite honesto:** hasta el 7-dic-2026 una función (`org_oficial`) respondía sin sesión y dejaba averiguar nombres
  oficiales de dependencias; el script 45 se lo quitó a quien no ha iniciado sesión (L-07). La consulta diaria de la
  fecha (`hoy_colombia`) sigue abierta a propósito.

### Directorio activo (inicio de sesión único)

- **Qué es:** el sistema de cuentas de la Alcaldía con el que se entra a varios programas con el mismo usuario.
- **Analogía:** un solo carné para todos los edificios.
- **Frase para decir:** «Hoy no está integrada con el directorio activo. Usa cuentas propias, solo con correo
  @cali.gov.co, que crea el Super administrador, solo por invitación. Si DATIC lo pide, se integra; hoy no hay código
  para eso.»
- **Ahora sí puede decir «solo por invitación»:** el 7-dic-2026 se cerró el registro público en prueba y producción; un
  intento de registro lo rechaza el servidor (falla S-2, cerrada de raíz).

<sub>Fuentes: `docs/datic/SEGURIDAD.md` §2.1 (cinco roles), §3 (RLS en todas las tablas, hoy 29; ninguna política para `anon`), §9.3
(funciones `security definer`), §1.1 (sin directorio activo), §1.6 (S-2 y cierre del registro público), §4.3 (S-1);
`docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-01, L-02 y L-07 (11 funciones para `anon`, `org_oficial`);
`docs/datic/INSTALACION_Y_MIGRACION.md` §8, punto 9.</sub>

---

## 4. Contraseñas, ingreso y claves

### MFA o verificación en dos pasos (TOTP)

- **Qué es:** además de la contraseña, un código de seis dígitos que cambia cada 30 segundos en una app del celular.
- **Analogía:** la puerta con llave y además clave numérica.
- **Frase para decir:** «El Super administrador está obligado a usar el código de dos pasos, y lo exige la base de datos,
  no solo la pantalla. Para los demás perfiles es opcional o recomendado.»

### aal2

- **Qué es:** la marca de una sesión que entró con contraseña y código.
- **Analogía:** el sello de «verificado dos veces» en el carné del día.
- **Frase para decir:** «Sin esa marca, la base no le reconoce el perfil al Super administrador.»

### bcrypt

- **Qué es:** la forma en que Supabase guarda las contraseñas: no guarda la contraseña, sino una huella que no se puede
  devolver.
- **Analogía:** guardar la huella dactilar, no el dedo.
- **Frase para decir:** «La aplicación no guarda contraseñas. Las maneja Supabase, que guarda solo una huella bcrypt.»

### Token (JWT) y sesión

- **Qué es:** un pase digital temporal que recibe el usuario al ingresar y que acompaña cada petición.
- **Analogía:** la escarapela de visitante que vence al final del día.
- **Frase para decir:** «Cada petición lleva el token del usuario en una cabecera, no en cookies. La duración exacta de la
  sesión está en el panel de Supabase y está por verificar.»

### JWKS

- **Qué es:** las claves públicas con las que se comprueba que un token es auténtico.
- **Analogía:** el sello de la entidad que permite saber si un documento es original.
- **Frase para decir:** «El backend comprobará la firma de cada ingreso con las claves públicas del proyecto.»

### Clave publicable y clave secreta

- **Qué es:** la publicable (`sb_publishable_…`) identifica la aplicación y es pública por diseño; la secreta o de
  servicio salta todos los permisos y nunca va en el código.
- **Analogía:** la publicable es la dirección del edificio; la secreta es la llave maestra.
- **Frase para decir:** «En el código solo está la clave publicable, que es pública por diseño. Las claves con privilegio
  están en los secretos de GitHub, de Supabase y en la bóveda. La construcción de la 3.0 y el backend se niegan a usar una
  clave de servicio.»
- **Límite honesto:** la construcción de la 2.6.2 (ya retirada) no revisa las claves nuevas `sb_secret_` (S-5, L-32).

### Variables de entorno y secretos

- **Qué es:** datos de configuración que se le dan al programa al encenderlo, fuera del código.
- **Analogía:** la combinación de la caja fuerte se le dice al cajero; no se pinta en la puerta.
- **Frase para decir:** «Las claves se entregan como variables de entorno o secretos. En el repositorio solo están los
  nombres, nunca los valores.»

<sub>Fuentes: `docs/datic/SEGURIDAD.md` §1.1 (bcrypt, documentación oficial de Supabase), §1.2 (token en cabecera, sin
cookies; duración por verificar), §1.3 (TOTP, aal2, script 27), §5 (claves y barreras: 3.0 y backend sí, 2.6.2 sin
`sb_secret_`); `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-32; `docs/datic/ARQUITECTURA.md` §5
(JWKS en el backend).</sub>

---

## 5. Auditoría, huellas y copias

### Hash o huella (SHA-256)

- **Qué es:** un resumen de 64 caracteres que se calcula a partir de un contenido. Si cambia una coma, cambia toda la
  huella.
- **Analogía:** la huella dactilar de un documento.
- **Frase para decir:** «Cada PDF de respuesta queda con su huella SHA-256. Si alguien lo cambia, la huella ya no
  coincide.»
- **Límite honesto:** la huella del PDF la calcula el navegador; el servidor todavía no la recalcula.

### Auditoría con huellas encadenadas

- **Qué es:** cada cambio queda registrado, y la huella de cada registro incluye la huella del anterior.
- **Analogía:** un libro foliado y cosido: si se arranca o se cambia una hoja, se nota en la siguiente.
- **Frase para decir:** «La auditoría no se puede editar ni borrar, y con un botón se verifica que la cadena esté
  íntegra. En producción, el 7 de diciembre, tenía 513 registros y ningún eslabón roto.»
- **Límite honesto:** alguien con acceso total de administrador a la base podría rehacer la cadena completa; guardar la
  última huella fuera de Supabase está pendiente.

### Copia de seguridad

- **Qué es:** una copia de toda la información para recuperarla si algo se daña.
- **Analogía:** la fotocopia del expediente guardada en otra oficina.
- **Frase para decir:** «Hay una copia diaria a las 11 de la noche, se conservan 14, y una copia externa cifrada cada
  lunes en GitHub por 90 días. La restauración se probó en el proyecto de prueba con las huellas idénticas.»
- **Límite honesto:** la recuperación completa en otro servidor se ensayó solo con datos ficticios, en una Supabase que
  nace y muere dentro de GitHub Actions: copia, borrado del servidor y recuperación en uno vacío, 13 de 13 comprobaciones
  en los dos casos (ensayo del 26-dic-2026, PR #258). No se ha hecho en un proyecto de Supabase en la nube ni en un
  servidor de la Alcaldía, y no mide el tiempo real de recuperación con personas. Las plantillas de oficio no tienen copia;
  las 14 copias diarias viven en el mismo proyecto de Supabase. Salen cifradas con AES-256-GCM mientras exista el secreto
  `RESPALDO_CLAVE` (la de producción del 17-dic-2026 salió cifrada); si faltara, se guardan sin cifrar y queda un aviso.

### RPO y RTO

- **Qué es:** RPO = cuánta información se puede perder (en tiempo). RTO = cuánto se demora volver a funcionar.
- **Analogía:** RPO: «perdemos como máximo lo del último día». RTO: «en cuántas horas reabrimos la ventanilla».
- **Frase para decir:** «Con la copia diaria, lo máximo que se perdería es un día. El tiempo de recuperación no está
  acordado: es una de las cosas que necesito definir con ustedes.»

### Cifrado AES-256

- **Qué es:** un método estándar para volver ilegible un archivo sin la clave.
- **Analogía:** meter la copia en un sobre con candado de combinación.
- **Frase para decir:** «La copia externa sale cifrada con AES-256. La clave de cifrado se debe custodiar fuera de
  GitHub.»
- **Límite honesto:** las copias van cifradas y, si alguien cambia el archivo, no se abre (L-21); los datos de la base en uso
  son otra cosa: no diga «todo está cifrado».

<sub>Fuentes: `docs/datic/SEGURIDAD.md` §4.5 (huella del PDF y su límite), §6.1 (cadena, inmutable, límite P9);
CLAUDE.md, «EJECUTADOS EN PRODUCCIÓN» (513 filas, 0 eslabones rotos, 7-dic-2026); `docs/datic/INSTALACION_Y_MIGRACION.md`
§5.1 (plantillas sin copia), §6 (diaria, 14 copias, externa, RPO, RTO no acordado, AES-256);
`docs/backend/ENSAYO_RECUPERACION.md` §3 y §5 (13/13 con datos ficticios en GitHub Actions; sin probar en la nube ni en la
Alcaldía; PR #258); `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-21 (copias cifradas con AES-256-GCM) y L-60 (copia diaria
de producción del 17-dic-2026 cifrada); `supabase/functions/respaldo/index.ts:18-21` y `:168` (cifra si existe `RESPALDO_CLAVE`;
si no, aviso «Copia guardada SIN cifrar»).</sub>

---

## 6. Cambios a la base de datos

### Migraciones o scripts numerados

- **Qué es:** cada cambio a la base se escribe como un archivo numerado (01, 02… 44) que se ejecuta en orden.
- **Analogía:** las actas numeradas de un comité: se sabe qué se decidió, cuándo y en qué orden.
- **Frase para decir:** «La base está bajo control de versiones: cada cambio es un script numerado, se puede repetir sin
  daño y trae una verificación al final. Primero se ejecuta en el proyecto de prueba y después en producción.»

### Idempotente

- **Qué es:** que se puede ejecutar dos veces sin dañar nada.
- **Analogía:** tocar el timbre dos veces no hace que entren dos personas.
- **Frase para decir:** «Los scripts son idempotentes: si se ejecutan de nuevo, no duplican nada.»

### Instalador (script 00)

- **Qué es:** un archivo que junta todos los scripts para instalar la base desde cero de una vez.
- **Analogía:** el paquete completo de planos para construir el edificio otra vez.
- **Frase para decir:** «El script 00 instala la base completa en un servidor nuevo, en una sola transacción. Se genera
  automáticamente.»

### Huella del esquema

- **Qué es:** una descripción automática de todas las tablas, funciones y permisos, que GitHub revisa en cada cambio.
- **Analogía:** el inventario del edificio que se compara con los planos.
- **Frase para decir:** «Tenemos una huella del esquema que detecta si la base y los scripts dejan de coincidir.»

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §3 (61 scripts 01-64 e instalador 00 generado); `docs/datic/DOCUMENTO_DATIC.md` §7
(idempotentes, huella del esquema); CLAUDE.md, «Seguridad», regla de Supabase (primero prueba, luego producción).</sub>

---

## 7. Código, publicación y pruebas

### GitHub

- **Qué es:** el servicio donde se guarda el código con todo su historial de cambios.
- **Analogía:** el archivo histórico de la oficina, donde cada versión queda guardada con fecha y autor.
- **Frase para decir:** «Todo el código, las pruebas y la documentación están en GitHub, en la organización
  seguimiento-control-entes-cali.»

### Rama, PR y main

- **Qué es:** una rama es una copia de trabajo; un PR es la solicitud de unir esos cambios; `main` es la versión oficial.
- **Analogía:** el borrador, la solicitud de revisión del borrador, y el documento firmado.
- **Frase para decir:** «Nadie escribe directo en la versión oficial. Cada cambio llega por una solicitud de cambio, pasa
  pruebas y lo revisa un agente distinto al que lo hizo.»
- **Límite honesto:** hoy los administradores pueden saltarse las reglas de `main` y no se exige aprobación humana; se
  corrige al terminar el trabajo con agentes.

### GitHub Pages

- **Qué es:** el servicio de GitHub que publica páginas web estáticas.
- **Analogía:** la cartelera donde se publica el documento ya firmado.
- **Frase para decir:** «La aplicación se publica en GitHub Pages. No usamos Vercel ni otro hospedaje.»

### GitHub Actions o CI (integración continua)

- **Qué es:** robots de GitHub que ejecutan pruebas y tareas automáticamente.
- **Analogía:** un revisor que lee cada borrador antes de que llegue a firma, sin cansarse.
- **Frase para decir:** «En cada cambio, GitHub Actions corre las pruebas en dos zonas horarias. Hay cuatro
  comprobaciones obligatorias para unir un cambio. También hay tareas que mantienen activo Supabase y sacan la copia
  externa.»

### Pruebas automáticas

- **Qué es:** programas que revisan que la aplicación haga lo que debe, cada vez que algo cambia.
- **Analogía:** la lista de chequeo que se pasa siempre antes de firmar.
- **Frase para decir:** «Hay pruebas en las tres capas: la base, la aplicación y el backend. Los permisos se prueban rol
  por rol en una base PostgreSQL real.»
- **Límite honesto:** la cobertura (qué porcentaje del código se prueba) no está medida.

### PGlite

- **Qué es:** un PostgreSQL real que corre dentro de un programa, sin servidor, para hacer pruebas.
- **Analogía:** un simulador de vuelo: es el mismo tablero, sin despegar.
- **Frase para decir:** «Las reglas de la base se prueban en PGlite, que es PostgreSQL real, con datos ficticios, sin
  tocar producción.»

### npm audit

- **Qué es:** una revisión automática que busca vulnerabilidades conocidas en las librerías que usa el programa.
- **Analogía:** consultar la lista de productos retirados del mercado antes de usarlos.
- **Frase para decir:** «npm audit da cero vulnerabilidades en las librerías que llegan al navegador. Hay algunas en
  herramientas que solo usa el programador; están identificadas con su plan.»
- **Límite honesto:** npm audit no revisa el lector de PDF (pdf.js), que va incluido aparte y tiene una vulnerabilidad
  conocida, mitigada (ver «CVE» más abajo). No diga «la app no tiene vulnerabilidades».

### Dependabot

- **Qué es:** un robot de GitHub que avisa y propone actualizar librerías con fallas.
- **Analogía:** el aviso automático de vencimiento de un medicamento en la farmacia.
- **Frase para decir:** «Dependabot todavía no está activo en la rama oficial; está preparado en una solicitud de cambio
  aparte.»

### Docker, contenedor e imagen

- **Qué es:** un paquete que lleva el programa con todo lo que necesita, para que funcione igual en cualquier servidor.
- **Analogía:** un contenedor de barco: se carga igual en cualquier puerto.
- **Frase para decir:** «El backend se entrega como contenedor Docker, que corre sin permisos de administrador. GitHub lo
  construye automáticamente.»

### FastAPI y Python

- **Qué es:** Python es un lenguaje de programación muy usado; FastAPI es una herramienta de Python para construir
  servicios web.
- **Analogía:** Python es el idioma; FastAPI es el formato de oficio para escribir en ese idioma.
- **Frase para decir:** «El backend está en Python 3.12 con FastAPI. Tiene once módulos: identidad, auditoría,
  catálogos, directorio, histórico, actividad, cruces, requerimientos, planes, sistema y cuentas; 75 rutas con 93
  operaciones.»

### Vite, ESLint y Prettier

- **Qué es:** Vite construye la aplicación; ESLint revisa reglas del código; Prettier lo deja con un formato uniforme.
- **Analogía:** la imprenta, el corrector de estilo y el diagramador.
- **Frase para decir:** «Hay revisores automáticos de reglas y de formato; una regla impide que las pantallas hablen
  directo con Supabase.»

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §1 (GitHub Pages, no Vercel), §2.1, §2.4, §2.5, §3.1; `docs/datic/CALIDAD_Y_PRUEBAS.md`
§1 (tres capas; cobertura no medida), §5.1 y §5.2 (cuatro comprobaciones obligatorias; F-2); `docs/datic/SEGURIDAD.md` §8
(`npm audit`; Dependabot no está en `main`, PR #84); `backend/Dockerfile` citado en `ARQUITECTURA.md` §2.4; módulos
del backend: `docs/datic/LIMITACIONES_Y_PENDIENTES.md` L-13 y `docs/datic/VALIDACION_EXPEDIENTE.md` §1
(`backend/src/control_entes/main.py:148-155`).</sub>

---

## 8. Ataques y defensas

### Inyección SQL

- **Qué es:** un ataque en el que alguien escribe órdenes de base de datos en un campo de texto para que se ejecuten.
- **Analogía:** meter una orden falsa dentro de un formulario para que el archivista la obedezca.
- **Frase para decir:** «La aplicación no arma órdenes SQL con texto del usuario: usa la API con parámetros. En el
  backend, los validadores sembraron 81 ataques de SQL y ninguno llega a la base.»

### XSS

- **Qué es:** un ataque en el que se mete código en un texto para que se ejecute en el navegador de otro usuario.
- **Analogía:** una nota escrita con tinta que, al leerla, da órdenes.
- **Frase para decir:** «En la 3.0, React escapa el texto y no usamos inserción de HTML directa. Lo que falta es la CSP.»

### CSP (política de seguridad de contenido)

- **Qué es:** una regla que le dice al navegador de dónde puede cargar programas una página.
- **Analogía:** la lista de proveedores autorizados en la portería.
- **Frase para decir:** «No tenemos CSP todavía. GitHub Pages no permite cabeceras propias; se puede poner en la página
  o en el proxy de DATIC. Está en la lista de pendientes.»

### CSRF

- **Qué es:** un ataque que usa la sesión abierta de alguien desde otra página.
- **Analogía:** que alguien use su firma escaneada sin que usted sepa.
- **Frase para decir:** «No aplica de la misma forma: la sesión va en una cabecera, no en cookies, y otra página no la
  puede enviar sola.»

### CVE

- **Qué es:** el número público con el que se identifica una vulnerabilidad conocida.
- **Analogía:** el número de radicado de una falla.
- **Frase para decir:** «El lector de PDF tiene una vulnerabilidad conocida; la tenemos mitigada desactivando la función
  afectada, y actualizarlo está pendiente.»

### Advisors de Supabase

- **Qué es:** el revisor automático de seguridad del panel de Supabase.
- **Analogía:** la visita de inspección que deja observaciones.
- **Frase para decir:** «El revisor de Supabase dio 54 avisos, todos de nivel advertencia y ninguno de nivel error. Cada
  uno tiene su explicación y su plan en el documento de seguridad.»

### ASVS e ISO 27001

- **Qué es:** ASVS es una lista de verificación internacional de seguridad para aplicaciones (de OWASP); la NTC ISO/IEC
  27001 es la norma de gestión de seguridad de la información.
- **Analogía:** la lista de chequeo del inspector y el reglamento del edificio.
- **Frase para decir:** «El auditor interno revisó con ASVS 4.0.3. La alineación con la política de la Alcaldía, que se
  basa en la ISO 27001, la necesito revisar con ustedes.»

<sub>Fuentes: `docs/datic/SEGURIDAD.md` §7.1 a §7.6, §9 (54 avisos WARN, ninguno ERROR), §10;
`docs/datic/DOCUMENTO_DATIC.md` §3.6 (81 ataques de SQL; la línea exacta hoy es `docs/backend/PLAN_CONSTRUCCION.md:216-218`), §8.4 (pdf.js, CVE-2024-4367 mitigado), §6 tabla de roles (ASVS
4.0.3); CLAUDE.md, «Decisiones de Erika sobre la auditoría DATIC» (ISO 27001).</sub>

---

## 9. Cómo se trabajó

### Agentes de IA

- **Qué es:** instancias de un modelo de inteligencia artificial (Claude, de Anthropic) a las que se les da una tarea
  concreta con reglas escritas.
- **Analogía:** un equipo de contratistas especializados, cada uno con su encargo por escrito y un interventor que revisa.
- **Frase para decir:** «Trabajamos con agentes de IA bajo reglas: cada afirmación con su fuente, nada se da por listo
  sin la prueba, y ningún agente valida su propio trabajo. Hasta el 17 de diciembre fueron 270 agentes: 95 escribieron, 117
  validaron y 58 analizaron, diseñaron o auditaron. Yo dirijo y apruebo cada paso.»

### Validador independiente y auditor DATIC

- **Qué es:** el validador es otro agente que repite las pruebas y busca errores; el auditor revisa como lo haría DATIC al
  recibir la aplicación.
- **Analogía:** el interventor de obra y la visita de recibo.
- **Frase para decir:** «Sus hallazgos quedan escritos y se vuelven tareas. No se esconden: están en el expediente.»

### Modo sombra

- **Qué es:** encender el backend en paralelo para comparar sus respuestas, sin que el usuario lo note.
- **Analogía:** un funcionario nuevo que hace el mismo trámite en paralelo para comparar, sin firmar nada.
- **Frase para decir:** «No lo pusimos en sombra: antes de conectarlo comparamos automáticamente sus respuestas con las
  de la base, en la base de prueba, y después lo encendimos por partes, el primer día solo en lectura.»

<sub>Fuentes: `docs/datic/DOCUMENTO_DATIC.md` §6 (roles y reglas), §11.1 (modo sombra); `docs/datic/REGISTRO_AGENTES.md`,
«Cifra» (270 agentes al 17-dic-2026: 95, 117 y 58; cifra mínima).</sub>
