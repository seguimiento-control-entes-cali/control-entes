# Guion de la presentación · Control de Entes ante DATIC

**Para Erika** (no se entrega a DATIC). Cita: viernes 11-dic-2026. Duración: **10 minutos**, más las preguntas.

Cómo leerlo:

- Lo que está en **«comillas y negrita»** es lo que usted dice. Frases cortas: léalas en voz alta dos veces antes del
  viernes.
- Lo que está en _cursiva_ es lo que usted hace en la pantalla.
- Las fuentes van al final de cada bloque, en letra pequeña. No las tiene que leer: están para que usted sepa de dónde
  sale cada dato si alguien pregunta.
- **[COMPLETAR POR ERIKA: …]** = un dato que solo usted tiene. Si no lo tiene el viernes, no lo diga; use una frase de
  `FRASES_DE_APOYO.md`.

## Resumen de tiempos

| Bloque | Tema                                      | Desde | Hasta | Duración |
| ------ | ----------------------------------------- | ----- | ----- | -------- |
| 1      | Por qué nació la app                      | 0:00  | 1:00  | 1:00     |
| 2      | Demostración en vivo con datos ficticios  | 1:00  | 6:00  | 5:00     |
| 3      | Resultados del piloto con Control Interno | 6:00  | 6:45  | 0:45     |
| 4      | Cómo está construida                      | 6:45  | 7:45  | 1:00     |
| 5      | Seguridad, con honestidad                 | 7:45  | 8:45  | 1:00     |
| 6      | Qué les entrego y qué necesito de DATIC   | 8:45  | 10:00 | 1:15     |

Si se le acaba el tiempo, recorte la demostración (bloque 2): quite primero el paso 2.5 (Super administrador) y diga
«en el documento está el detalle de ese perfil».

---

## Antes de entrar a la sala (lista para el jueves 10-dic y el viernes temprano)

1. **Use solo la app de prueba con datos ficticios.** Nunca la app real (`/v3/`) para la demostración: ahí están los
   datos reales de la Alcaldía.
2. **Dirección de la app de prueba:** `https://seguimiento-control-entes-cali.github.io/control-entes/prueba/`. El 7-dic
   respondía (comprobado con una consulta a la página: código 200, título «Control de Entes 3.0»). La pantalla de ingreso dice «Control de Entes · APP DE PRUEBA» y
   «Datos ficticios · aquí NO funciona su cuenta real».
3. **Plan B sin internet** (solo si ya lo ensayó): en el computador, en la carpeta `frontend/`, la orden `npm run dev`
   abre la 3.0 con datos ficticios. Ojo: `npm run dev` en la carpeta principal abre la **2.x**, no la 3.0. Que `frontend/`
   tenga sus programas instalados en su portátil: **por verificar** el jueves.
4. **Pida a Claude el jueves** que confirme que la app de prueba publicada tiene la versión más reciente (se publica con
   `node scripts/publicar-pages.mjs`). Si no se confirma, ensaye con lo que hay y no muestre nada que no haya visto
   funcionar en el ensayo.
5. **Ensaye la demostración completa una vez** el jueves, con el cronómetro. Anote cualquier botón que no esté donde dice
   este guion.
6. **No recargue la página** durante la demostración: los datos de ejemplo viven en la memoria de la pestaña y se borran
   al recargar. Para cambiar de perfil use el botón de salir: es un ícono (una flecha que sale de una puerta) **abajo a
   la izquierda**, al pie del menú, junto al correo del usuario y al ícono de la llave; al pasar el mouse dice «Cerrar
   sesión». Luego elija otro usuario. En este guion ese botón se llama «Salir».
7. **No haga clic** en «Probar chat», en enviar por WhatsApp ni en botones que abran WhatsApp: abren `wa.me` con números de
   la semilla, que podrían ser de personas reales. Solo señálelos con el mouse.
8. Tenga a mano, impresos: `CHULETA.md`, `PREGUNTAS_DIFICILES.md` y `FRASES_DE_APOYO.md`.

<sub>Fuentes: `scripts/publicar-pages.mjs:1-3`; `.github/workflows/publicar.yml` (paso «App de prueba … /prueba/»);
`scripts/servidor.mjs:6` (`npm run dev` de la raíz = 2.x); `frontend/package.json` (`"dev": "vite"`);
`frontend/src/features/sesion/PantallaIngreso.tsx:88-93`; riesgos R4 y R11 de `docs/datic/demo/PLAN_CONSTRUCCION_DEMO.md`
§4; `frontend/src/features/navegacion/Marco.tsx:171-198` (tarjeta del usuario al pie del menú; botón con `title="Cerrar
sesión"`, `aria-label="Salir"` e ícono `fa-right-from-bracket`).</sub>

---

## Bloque 1 · Por qué nació la app (0:00 a 1:00)

_Pantalla: la app de prueba abierta en la pantalla de ingreso._

**«Buenos días. Gracias por recibirnos. Vengo a entregarles Control de Entes.»**

**«Es la herramienta con la que la Administración Distrital hace seguimiento a dos cosas: los requerimientos que nos
hacen los entes de control, y los planes de mejoramiento con las contralorías.»**

**«¿Por qué nació? Antes, la Secretaría Privada recibía los oficios en ORFEO y los trasladaba a Control Interno.»**

**«Control Interno construía un Excel de control y lo compartía cada mes. El seguimiento era aleatorio, cada quince días
o cada mes.»**

**«Ahora cada requerimiento y cada plan se sigue en un solo lugar. Cada caso tiene responsable, fecha límite, semáforo,
respuesta con soporte y auditoría.»**

**«La Privada registra y administra. El seguimiento sigue siendo de Control Interno.»**

**«La primera versión es de julio de 2026. Hoy estamos en la versión 3.0.»**

[COMPLETAR POR ERIKA: si quiere, una frase con un caso concreto que la motivó (por ejemplo, un requerimiento que se venció
con el Excel). No hay ningún caso escrito en los documentos.]

> Cuidado: diga el «antes» exactamente así. El Excel lo llevaba **Control Interno**, no la Privada.

<sub>Fuentes: `docs/datic/demo/GUION_DEMO_DATIC.md`, capítulo 1, pasos 1.3 a 1.7 y su nota («no atribuir el Excel a la
Privada»); `docs/datic/DOCUMENTO_DATIC.md`, «Resumen ejecutivo» (el proceso anterior lo contó Erika el 1-dic-2026; no está
escrito en el código); `CHANGELOG.md:193` («1.x · julio a octubre 2026»).</sub>

---

## Bloque 2 · Demostración en vivo (1:00 a 6:00)

**«Les muestro la aplicación funcionando. Es la versión 3.0 con datos de ejemplo: ningún nombre ni radicado es real.»**

**«La app tiene cinco perfiles. Les voy a mostrar lo que ve y hace cada uno, sobre todo en planes de mejoramiento.»**

### Paso 2.1 · La dependencia registra y responde un requerimiento (1:00 a 2:00)

_Ingreso: en la lista «Elija un usuario de prueba», clic en «Enlace operativo · Salud Pública». Clic en «Ingresar»._

**«Entro como el enlace de la Secretaría de Salud. Fíjense: solo ve su dependencia.»**

_Señale el menú de la izquierda: dice «Mi dependencia» y «Mis acciones de mejora»._

_Clic en «Requerimientos» y luego en «Nuevo»._

**«Llega un oficio de un ente de control. El enlace lo registra: radicado, ente, asunto y fechas.»**

_Señale la fecha límite que la ventana propone._

**«La app calcula la fecha límite en días hábiles, sin festivos de Colombia.»**

_Cierre la ventana sin guardar (o guarde con datos inventados, si lo ensayó)._

_Clic en «Cargar respuesta ORFEO»._

**«Para cerrar un requerimiento se necesitan tres cosas: el radicado de salida de ORFEO, la fecha y el PDF de la
respuesta. Sin el PDF la base de datos no lo deja cerrar.»**

_Señale el campo del archivo. No suba nada._

<sub>Fuentes: `frontend/src/features/sesion/PantallaIngreso.tsx:12-18` (usuarios de prueba), `:163` («Ingresar»);
`frontend/src/dominio/menu.ts:31`, `:52` (textos «Mi dependencia» y «Mis acciones de mejora»);
`frontend/src/features/requerimientos/PantallaRequerimientos.tsx:437-439` (botón «Nuevo»), `:235-236` (fecha límite);
`frontend/src/dominio/dias-habiles.ts:52`, `:69-71` (festivos); `docs/datic/FUNCIONALIDADES.md` §3.1 (cerrar con ORFEO y
PDF); `supabase/39_alinear_permisos_planes.sql:190-205`.</sub>

### Paso 2.2 · La dependencia formula su plan de mejoramiento (2:00 a 3:15)

_Clic en «Mis acciones de mejora»._

**«El plan de mejoramiento es de la dependencia. Control Interno hace seguimiento. La Contraloría califica.»**

_Señale el recuadro «Lo que le toca hacer»._

**«Aquí la dependencia ve lo que le toca hacer.»**

_En el plan «Actuación especial de fiscalización a la contratación en salud (DATOS DE EJEMPLO)», clic en «Formular» del
hallazgo 1. Clic en «Análisis de causa»._

**«Analiza la causa con el formato de Calidad: cinco porqués, espina de pescado o árbol de problemas.»**

_Elija «cinco porqués». Escriba una causa raíz inventada (mínimo 10 caracteres). Guarde._

_Clic en «+ Acción». Llene la acción, la meta y las fechas con datos inventados. Guarde._

**«Formula su acción de mejora y la envía a Control Interno.»**

_Clic en «Enviar a Control Interno»._

> Ojo: «Enviar a Control Interno» queda **apagado** (gris) hasta cumplir tres cosas: elegir la herramienta del análisis,
> escribir la causa raíz (10 caracteres o más) y crear **al menos una acción**. Si está gris, pase el mouse por encima:
> dice qué falta. Es el paso más largo; ensáyelo con cronómetro el jueves.

**«La dependencia no valida su propio trabajo. Ese botón no lo tiene.»**

**«El secretario de la dependencia tiene en planes los mismos permisos que su enlace. Por tiempo no lo muestro.»**

<sub>Fuentes: `docs/datic/demo/GUION_DEMO_DATIC.md`, pasos 4.1.1 a 4.1.10 (plan de la semilla
`frontend/src/datos/demo/planes-semilla.ts:245-308`); `frontend/src/features/planes/PantallaPlanes.tsx:1038` («Lo que le
toca hacer»), `:1087` («Formular»); `frontend/src/features/planes/Formulacion.tsx:138` («Análisis de causa»), `:152` («Acción»),
`:170` («Enviar a Control Interno»; apagado si falta algo, `:159-161`); requisitos para enviar:
`frontend/src/dominio/formulacion.ts:128-138` (herramienta, causa raíz de 10 caracteres y al menos una acción); secretario = enlace en planes: `docs/datic/MATRIZ_PERMISOS_ROLES.md` §1.</sub>

### Paso 2.3 · Control Interno revisa (3:15 a 4:30)

_Clic en «Salir». Elija «Control Interno». Clic en «Ingresar». Clic en «Planes de mejoramiento»._

**«Ahora entro como Control Interno. Ve todas las dependencias.»**

_Señale «Pendientes de su revisión»._

**«Lo enviado le llega a su bandeja: pendientes de su revisión.»**

_Abra el mismo plan. Clic en «Ver análisis de causa» del hallazgo 1._

**«Control Interno lee el análisis, pero no lo puede escribir ni crear acciones. Si lo intentara por fuera de la
pantalla, la base de datos lo rechaza.»**

_Clic en «Devolver», escriba una observación inventada (por ejemplo «Falta precisar la meta y el indicador») y confirme._

**«Si falta algo, lo devuelve con una observación. La dependencia corrige y vuelve a enviar.»**

_Clic en «Validar» del hallazgo 2._

**«Si está bien formulado, lo valida.»**

**«Una aclaración importante: validar no es aprobar. Por la Ley 87, Control Interno no aprueba ni refrenda. Revisa.»**

**«Y nadie puede validar lo que él mismo envió. Eso lo controla la base de datos.»**

> No haga clic en «Aprobar y suscribir». Ese texto se va a cambiar por «Registrar la suscripción» (decisión suya del
> 5-dic, todavía sin hacer). Si alguien pregunta, use la respuesta 12 de `PREGUNTAS_DIFICILES.md`.

<sub>Fuentes: `frontend/src/features/planes/PantallaPlanes.tsx:1107` («Pendientes de su revisión»);
`frontend/src/features/planes/Formulacion.tsx:138` («Ver análisis de causa»), `:186` («Validar»), `:194` («Devolver»);
`docs/datic/demo/GUION_DEMO_DATIC.md` pasos 4.2.1 a 4.2.5; Ley 87 de 1993, art. 12, parágrafo, citado en
`docs/datic/MATRIZ_PERMISOS_ROLES.md` §1; nadie valida lo propio: `supabase/40_suscribir_y_autovalidacion.sql:259-272`;
«Aprobar y suscribir» pendiente de cambio: `docs/datic/FUNCIONALIDADES.md` §8, fila 1.</sub>

### Paso 2.4 · El Despacho ve todo, sin cambiar nada en planes (4:30 a 5:10)

_Clic en «Salir». Elija «Alcalde y Despacho». Clic en «Ingresar»._

**«El Alcalde y su Despacho abren en el Centro de mando: ven toda la Administración de un vistazo.»**

_Señale el mosaico de dependencias con su semáforo._

_Clic en «Planes de mejoramiento» y abra el mismo plan._

**«En planes, el Despacho ve todo y el informe de incumplimiento, pero no cambia nada: no tiene botones de edición.»**

**«En requerimientos tampoco registra ni cierra. Sí puede escalar alertas y notificar.»**

<sub>Fuentes: `frontend/src/dominio/menu.ts:94-97` (pantalla inicial por rol); `docs/datic/demo/GUION_DEMO_DATIC.md` paso
4.4.2 y la nota «no decir sin modificar registros» (el Despacho escala y notifica); `docs/datic/FUNCIONALIDADES.md` §4
(Alcalde / Despacho).</sub>

### Paso 2.5 · El Super administrador y la auditoría (5:10 a 6:00)

_Clic en «Salir». Elija «Super administrador». Clic en «Ingresar». La app pide el código de verificación: el de la demo
aparece al lado del usuario en la lista._

**«El Super administrador entra con contraseña y con un código de verificación de seis dígitos. Sin ese código, la base
de datos no le reconoce el perfil de administrador.»**

_Clic en «Cuentas y roles». Baje hasta «Matriz de permisos por rol»._

**«Él crea las cuentas. Y esta es la matriz de permisos. Se aplica en la base de datos, no solo en la pantalla.»**

**«En planes es el respaldo de Control Interno. Pero no escribe la causa ni las acciones, no reporta avances y no valida
lo que él mismo envió.»**

_Clic en «Auditoría». Clic en «Verificar integridad»._

**«Cada cambio queda en una auditoría encadenada: cada registro lleva la huella del registro anterior. Con un clic se
verifica que nadie la alteró.»**

_Señale el mensaje «Cadena íntegra»._

<sub>Fuentes: `frontend/src/features/sesion/PantallaIngreso.tsx:14` (el código de la demo aparece en la lista);
`supabase/27_admin_exige_codigo.sql:28-42`; `frontend/src/features/cuentas/PantallaCuentas.tsx:681` («Matriz de
permisos por rol»); `docs/datic/MATRIZ_PERMISOS_ROLES.md` §1 (Super administrador); `supabase/40_suscribir_y_autovalidacion.sql`;
`frontend/src/features/auditoria/PantallaAuditoria.tsx:74` («Cadena íntegra»), `:93` («Verificar integridad»);
`docs/datic/SEGURIDAD.md` §6.1.</sub>

> **No diga** en la demostración: «funciona sin conexión» (sin internet no carga datos); «el Super administrador puede
> corregir todo» (desde el 7-dic ya no cambia causa ni acciones); «copia diaria» sí lo puede decir, porque corre en
> producción desde el 5-dic y la pantalla ya dice «Todos los días a las 11:00 p. m.».
>
> <sub>Fuentes: `docs/datic/demo/GUION_DEMO_DATIC.md`, «Lo que la demo NO debe decir»; scripts 39 y 40 ejecutados en
> producción el 7-dic (CLAUDE.md, «EJECUTADOS EN PRODUCCIÓN»);
> `frontend/src/features/configuracion/PantallaConfiguracion.tsx:411`; `docs/datic/INSTALACION_Y_MIGRACION.md` §6.</sub>

---

## Bloque 3 · Resultados del piloto con Control Interno (6:00 a 6:45)

_Cierre la sesión de la demostración o deje la pantalla de Auditoría._

**«El piloto con Control Interno se preparó en noviembre. Se recorrieron las 71 pantallas con los cinco perfiles, sin
errores.»**

**«El plan del piloto tiene diez pruebas: centro de mando, expediente, informe, requerimientos y alertas, validar
formulaciones y avances, calificar, exportar, plazos y prórrogas, analítica y auditoría.»**

**«Los resultados: [COMPLETAR POR ERIKA: qué pruebas hizo Control Interno, entre qué fechas, cuántas personas, qué errores
encontraron y si firmaron el visto bueno].»**

**«Hoy la base de producción tiene 204 requerimientos, 3 planes de mejoramiento con 5 hallazgos y 7 acciones, y 513
registros de auditoría con la cadena íntegra.»** (conteo del 7-dic-2026)

**«Además tiene el histórico de radicados de las vigencias 2024 a 2026.»** [COMPLETAR POR ERIKA: si quiere dar la cifra
del histórico, pida a Claude que la confirme el jueves; la copia del 5-dic contó 3.651 registros.]

**«Hay 32 cuentas creadas y 4 activas: Super administrador, Control Interno, un secretario y un enlace. Las otras 27 de
secretarios están preparadas e inactivas, listas para activar.»** (conteo del 7-dic-2026)

> Si no tiene los resultados del piloto el viernes, diga: **«El piloto está preparado y documentado en el manual 1. Los
> resultados se los envío por escrito antes del [fecha].»**

<sub>Fuentes: `docs/migracion/README.md:752` (17-nov-2026: recorrido de 71 pantallas con los 5 roles, PWA instalable sin
errores); Manual 1, «Manual de instalación y puesta en marcha», §3.4 (10 pruebas) y §3.6 (criterio de cierre: las diez
pruebas sin errores, auditoría íntegra y visto bueno firmado de Control Interno); conteos de producción del 7-dic-2026 en
CLAUDE.md, «EJECUTADOS EN PRODUCCIÓN» (3 planes / 5 hallazgos / 7 acciones / 204 requerimientos, auditoría 513 filas y 0
eslabones rotos); cuentas: `docs/datic/evidencias/produccion_conteos_2026-12-07.md`, «Cuentas» (32 perfiles y 4 activos:
1 admin, 1 control_interno, 1 secretario y 1 enlace; inactivas: 1 admin y 27 secretario; Despacho: 0); copia del 5-dic:
CLAUDE.md, «VERIFICADO (Claude, 6-dic-2026)» (histórico 3651).</sub>

---

## Bloque 4 · Cómo está construida (6:45 a 7:45)

**«Les cuento en cinco frases cómo está construida.»**

1. **«Es una aplicación web instalable, en React y TypeScript. Se publica en GitHub Pages. No usamos Vercel.»**
2. **«Los datos están en Supabase: una base PostgreSQL con usuarios, archivos y tareas programadas. Hoy en el plan
   gratuito.»**
3. **«Los permisos los aplica la base de datos, tabla por tabla. Aunque alguien se salte la pantalla, la base no le deja
   ver ni cambiar los registros que no le corresponden. Desde el 7 de diciembre eso vale también para los PDF de
   soporte; se lo cuento en seguridad.»**
4. **«Cada cambio pasa por pruebas automáticas en GitHub antes de unirse. Los permisos se prueban rol por rol en una base
   PostgreSQL real.»**
5. **«Estamos construyendo un servidor propio en Python, con FastAPI. Hoy no está conectado: se conectará por partes, con
   vuelta atrás, cuando ustedes decidan dónde vive.»**

**«Se construyó con inteligencia artificial, con agentes especializados: uno escribe, otro distinto revisa y repite las
pruebas, y un auditor revisa como lo haría DATIC. Yo dirijo y apruebo.»**

<sub>Fuentes: `docs/datic/ARQUITECTURA.md` §1 (GitHub Pages, no Vercel; backend no conectado), §2.1 (React 18.3.1,
TypeScript 5.8.3), §2.3 (PostgreSQL 17.11, plan gratuito), §2.4 (Python 3.12, FastAPI 0.165.0);
`docs/datic/CALIDAD_Y_PRUEBAS.md` §1 y §5.2; `docs/datic/DOCUMENTO_DATIC.md` §6 (agentes);
`docs/datic/REGISTRO_AGENTES.md` («270 agentes del proyecto» al 17-dic-2026, sexto corte).</sub>

---

## Bloque 5 · Seguridad, con honestidad (7:45 a 8:45)

**«Lo que está bien: el Super administrador entra con código de verificación de dos pasos. Los permisos viven en la base
de datos. La auditoría no se puede editar ni borrar desde la aplicación, y se puede verificar. Y la revisión automática no encuentra vulnerabilidades
en las librerías que llegan al navegador; el lector de PDF, que va aparte, tiene una conocida, ya mitigada.»**

**«Les quiero decir también lo que encontramos. El 7 de diciembre, revisando para esta reunión, encontramos dos fallas de
nivel alto. Las llamamos S-1 y S-2.»**

**«S-2: el registro público de cuentas de Supabase estaba abierto. Hasta el 7 de diciembre, quien tuviera un correo
@cali.gov.co y lo confirmara podía crearse una cuenta que nacía activa, sin invitación. Revisamos: ninguna cuenta activa
nació de ahí; no hubo abuso. Ese mismo día lo cerramos de raíz, en prueba y en producción: primero, toda cuenta nueva
nace inactiva, sin permisos, hasta que un administrador la active; y después cerramos el registro público. Hoy las
cuentas se crean solo por invitación, y lo comprobamos: un intento de registro lo rechaza el servidor.»**

**«S-1: cualquier cuenta activa podía leer los PDF de soporte de otras dependencias, si usaba la API por fuera de la
pantalla. La pantalla no lo ofrecía. También quedó corregida el 7 de diciembre, en prueba y en producción: ahora cada
quien ve solo el PDF de un registro que puede ver, y lo comprobamos con cuentas de prueba. Queda un caso más estrecho,
alguien que conozca la ruta exacta de un archivo ajeno, que se cierra con el siguiente script.»**

**«También falta: la política de seguridad de contenido de la página y la protección de contraseñas filtradas, que en el
plan gratuito no está disponible. El aviso de privacidad de la Ley 1581 ya está construido en la aplicación, en la
pantalla de ingreso y en "Mi cuenta", con un correo provisional; falta que DATIC revise el texto. Todo está en el
documento de seguridad, con su gravedad y su plan.»**

> Estado real (7-dic-2026): **S-2 corregida.** El script 45 se unió a `main` (PR #110, e16397e) y se ejecutó en
> `control-entes-prueba` y en producción con 8/8 verificaciones; en producción antes y después: 32 perfiles, 4 activos,
> 513 registros de auditoría, 0 eslabones rotos (`supabase/45_cuentas_nuevas_inactivas.sql`;
> `docs/backend/VALIDACION_SCRIPT_45.md`). El mismo script quitó a quien no ha iniciado sesión las 11 funciones especiales
> que podía llamar. Después, por su decisión del 7-dic-2026, Claude **cerró el registro público** en prueba y producción
> («Allow new users to sign up» apagado; `disable_signup: true`; un registro de prueba responde HTTP 422 `signup_disabled`;
> la invitación desde el panel de Supabase sigue funcionando; la de Gestión de cuentas, por verificar en prueba). **S-1 corregida:** el script 46 se
> unió (PR #111, `main` aab8def) y se ejecutó en prueba y producción con 5/5 verificaciones; en producción, con las cuentas
> activas, el único PDF lo ven el administrador y Control Interno, y no el enlace ni el secretario de otras dependencias
> (`supabase/46_soportes_por_dependencia.sql`; `docs/backend/VALIDACION_SCRIPT_46.md`). Riesgo que queda (medio): una ruta
> ajena pasada a dos funciones; script 47 propuesto (§5 de ese informe).

<sub>Fuentes: `docs/datic/SEGURIDAD.md` §0 (resumen), §1.3 (código de dos pasos), §1.6 y §4.3 (S-2 y S-1), §6 (auditoría),
§7.6 (sin CSP), §8 (`npm audit --omit=dev`: 0 vulnerabilidades), §9.4 (contraseñas filtradas: solo plan Pro), §10.3
(Ley 1581); CLAUDE.md, «HALLAZGOS DE SEGURIDAD (7-dic-2026)» (registro abierto confirmado en producción; sin abuso; script 45) y «REGISTRO PÚBLICO CERRADO» (cierre en prueba y producción); `docs/datic/evidencias/produccion_conteos_2026-12-07.md`,
«Registro público» (lectura de la mañana: `disable_signup: false`, `mailer_autoconfirm: false`), «Cuentas» (ninguna
cuenta activa nació del registro público) y «Notas posteriores» (cierre: `disable_signup: true`, HTTP 422); ramas
de S-2: `supabase/45_cuentas_nuevas_inactivas.sql` y `docs/backend/VALIDACION_SCRIPT_45.md` (`main` e16397e); rama de
S-1: `supabase/46_soportes_por_dependencia.sql` y `docs/backend/VALIDACION_SCRIPT_46.md` (`main` aab8def); lector de PDF:
`docs/datic/DOCUMENTO_DATIC.md` §8.4 (pdf.js 3.11.174, CVE-2024-4367, mitigada con `isEvalSupported: false`).</sub>

---

## Bloque 6 · Qué les entrego y qué necesito de DATIC (8:45 a 10:00)

**«Les entrego cinco cosas.»**

1. **«El repositorio completo en GitHub: código, pruebas y la base de datos en scripts numerados.»**
2. **«El expediente técnico: arquitectura, modelo de datos, seguridad, funcionalidades, instalación, calidad y pruebas,
   limitaciones y preguntas frecuentes.»**
3. **«Cinco manuales en Word y PDF.»**
4. **«La app en uso en la dirección /v3/, y la app de prueba con datos ficticios.»**
5. **«Las copias de seguridad: una diaria en Supabase y una externa cifrada cada semana.»**

**«Y necesito de ustedes, en este orden:»**

1. **«Decidir dónde vive la producción: Supabase en la nube con plan de pago, Supabase en un servidor de la Alcaldía, o
   base y servidor propios. Les digo con claridad: hoy solo la primera funciona sin desarrollo. Para Supabase en un
   servidor de la Alcaldía hay que hacer un ajuste de código, porque la app solo acepta direcciones de Supabase en la
   nube, y ensayar el traslado; para base y servidor propios hay que terminar el backend.»**
2. **«Dónde se instala el servidor propio, y quién lo opera.»**
3. **«Una cuenta de correo institucional para los avisos automáticos, que hoy están apagados.»**
4. **«La revisión técnica de la Ley 1581 y de la política de seguridad de la información.»**
5. **«Acordar cuánto dato se puede perder y en cuánto tiempo se recupera, quién custodia las claves, el monitoreo y el
   soporte.»**

**«Y les pido un responsable técnico de su lado y una fecha para la próxima reunión.»**

**«Muchas gracias. Quedo atenta a sus preguntas.»**

<sub>Fuentes: `docs/datic/ENCARGO_EXPEDIENTE_DATIC_7DIC.md` (Entregable 1); `docs/manuales/` (5 manuales en .docx y .pdf);
`docs/datic/INSTALACION_Y_MIGRACION.md` §6 (copias) y §8 (qué se necesita); `docs/datic/DOCUMENTO_DATIC.md` §9 (11
decisiones); `docs/datic/RESUMEN_EJECUTIVO.md` («Qué se necesita para migrarla»); `docs/datic/PRESENTACION_DATIC.md`,
diapositiva 15 (responsable técnico y fecha de seguimiento).</sub>

---

## Lista de datos que debe completar antes del viernes

La lista completa, con la línea exacta donde va cada dato y la pregunta para usted, está en
`docs/presentacion/DATOS_POR_COMPLETAR.md` (incluye los de esta guía y los del expediente técnico).

Por verificar el jueves con Claude (no son datos suyos): que la app de prueba publicada tenga la última versión; que
`npm run dev` en `frontend/` funcione en su portátil (plan B); que los botones del guion estén donde se dice (ensayo con
cronómetro); el estado del script 47 (`p_path` ajeno). S-1 y S-2 quedaron corregidas el 7-dic-2026.
