# Guion de la demostración para DATIC · Control de Entes 3.0

**Validado por otro agente el 5-dic-2026** (informes `validacion-pr88.md` y `validacion-pr88-ronda2.md`, en `pruebas-ramas/informes/`, fuera del repositorio); correcciones de ambas rondas aplicadas.

Fase 1 de la demo para la cita con DATIC (11-dic-2026): **guion verificado contra el código**. La construcción con voz
es la fase 2 (`PLAN_CONSTRUCCION_DEMO.md`). Los permisos de Planes de mejoramiento, con su doble fuente, están en
`MATRIZ_PERMISOS_PLANES.md`.

## Reglas del guion

- Se ejecuta sobre la **3.0 en variante de demostración**: datos ficticios en memoria, sin red y sin Supabase
  (`frontend/src/datos/demo/index.ts:1`). La pantalla lo dice en el aviso «Versión de demostración con datos de
  ejemplo» (`frontend/src/features/navegacion/Marco.tsx:229`).
- Cada perfil entra con su **cuenta ficticia** de la semilla (`frontend/src/datos/demo/index.ts:50-95`). En este
  documento se nombran por perfil, no por su dirección. El Super administrador pide además el código de verificación
  ficticio de la demo (`index.ts:2-3`, `:51`).
- Todas las citas son `archivo:línea` de `origin/main` en el commit `084f3cd` (5-dic-2026). Lo que no se pudo
  comprobar en esta tarea dice **por verificar**. La demo **no muestra nada que la app no haga**.
- Estilo de la demo aprobada 3.3: tono ejecutivo-técnico, frases cortas (18 palabras o menos para la voz), halo que
  marca lo que se nombra, subtítulo fijo, sin nombre del público. Denominaciones: Administración Distrital, Personería
  Distrital, organismos de control.
- Rutas: cada pantalla es `/#/<id del menú>` (`frontend/src/features/navegacion/Marco.tsx:238-298`); un perfil que
  pide una pantalla que no tiene vuelve a su pantalla inicial (`Marco.tsx:39-40`).
- Duración estimada: palabras de la voz a unas 145 por minuto, más las pausas de las acciones en pantalla. **La
  duración real se mide en la fase 2** (regla de la demo aprobada: medir siempre).

## Resumen de capítulos y tiempos

| Cap. | Tema | Duración estimada |
|---|---|---|
| 0 | Apertura | 0:30 |
| 1 | Qué es y por qué existe | 1:00 |
| 2 | Los perfiles | 1:00 |
| 3 | Módulo por módulo, haciendo las cosas | 4:30 |
| 4 | Planes de mejoramiento con los ojos de cada perfil | 4:00 |
| 5 | Seguridad visible | 1:00 |
| 6 | Lo que no se ve | 1:30 |
| 7 | Cierre | 0:30 |
| | **Total estimado** | **14:00** (margen hasta 15:00) |

Formato de cada paso: **Pantalla** (perfil y ruta) · **Voz** (lo que dice Gonzalo) · **Acción** (lo que hace el motor)
· **Fuente** (dónde demuestra el código que la app lo hace).

---

## Capítulo 0 · Apertura (0:30)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 0.1 | Super administrador · `/mando` | «Esto es Control de Entes, versión tres punto cero.» | Revelar el Centro de mando | Ruta `Marco.tsx:238` |
| 0.2 | Igual | «La plataforma de la Administración Distrital para responder a tiempo a los organismos de control.» | Título «Centro de mando · Requerimientos Entes de Control» (Erika, 5-dic-2026) | Título `frontend/src/dominio/menu.ts:130` |
| 0.3 | Igual | «Lo que verán usa datos de ejemplo. Ningún nombre ni radicado es real.» | Halo en el aviso de demostración | `Marco.tsx:229` |

## Capítulo 1 · Qué es y por qué existe (1:00)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 1.1 | Diapositiva «A quién respondemos» (vidrio) | «En lo fiscal respondemos a la Contraloría General de Santiago de Cali y a la Contraloría General de la República.» | Ítem 1 | Diapositiva de la demo aprobada 3.3 (`presentaciones/Demo_guiada_Control_de_Entes_3.0.html:562-566`, fuera del repositorio) |
| 1.2 | Igual | «En lo disciplinario, a la Procuraduría y a la Personería Distrital. Y a la Defensoría del Pueblo.» | Ítems 2 y 3 | Igual |
| 1.3 | Diapositiva «Antes» | «Antes, la Secretaría Privada recibía los oficios en Orfeo y los trasladaba a Control Interno.» | Ítem 1 | Proceso anterior según Erika (memoria `proceso-antes-excel`, 1-dic-2026) |
| 1.4 | Igual | «Control Interno construía un Excel de control y lo compartía cada mes.» | Ítem 2 | Igual |
| 1.5 | Igual | «El seguimiento era aleatorio, cada quince días o cada mes.» | Ítem 3 | Igual |
| 1.6 | Diapositiva «Ahora» | «Ahora, cada requerimiento y cada plan se sigue en un solo lugar; los requerimientos se actualizan con la carga del Excel que se alimenta desde ORFEO, que se puede hacer cada semana.» | Ítem 4 | Módulos del menú (`menu.ts:26-81`) |
| 1.7 | Igual | «La Privada registra y administra. El seguimiento sigue siendo de Control Interno.» | Ítem 5 | Roles (`frontend/src/dominio/roles.ts:8-14`); permisos (`frontend/src/dominio/cuentas.ts:101-107`) |

Nota: el «antes» se dice **exactamente así** (lo corrigió Erika dos veces); no atribuir el Excel a la Privada.

## Capítulo 2 · Los perfiles (1:00)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 2.1 | Super administrador · `/cuentas` | «Hay cinco perfiles. El Super administrador tiene el menú completo y crea las cuentas.» | Halo en el menú; luego en «Cuentas por dependencia» | Menú `menu.ts:77-80`; `frontend/src/features/cuentas/PantallaCuentas.tsx:491` |
| 2.2 | Igual | «La matriz de permisos se aplica en la base de datos, no solo en la pantalla.» | Bajar a «Matriz de permisos por rol» | `PantallaCuentas.tsx:681-682`; datos `cuentas.ts:101-107` |
| 2.3 | Alcalde / Despacho · `/mando` | «El Alcalde y su Despacho ven toda la Administración y su cola de acción, sin registrar ni cerrar requerimientos.» | Cambiar de perfil; halo en «Cola de acción» | `frontend/src/features/mando/PantallaMando.tsx:477`; `cuentas.ts:103` |
| 2.4 | Control Interno · `/alertas` | «Control Interno vigila los requerimientos y hace seguimiento a los planes de mejoramiento.» | Cambiar de perfil; halo en el menú | Menú `menu.ts:43-46`, `:52`; `cuentas.ts:104` |
| 2.5 | Secretario · `/dependencia` | «Cada secretario o director ve solo su dependencia. Aquí, la Secretaría de Salud Pública.» | Cambiar de perfil; halo en el título | `menu.ts:31`, `:85-91`; dependencia de la cuenta `datos/demo/index.ts:81-83`; nombre `datos/demo/catalogos-semilla.ts:179-180` |
| 2.6 | Enlace · `/dependencia` | «Su enlace operativo registra los requerimientos de la dependencia, carga respuestas y reporta avances.» | Cambiar de perfil; halo en «Cargar respuesta ORFEO» y «Mis acciones de mejora» | `frontend/src/features/requerimientos/comun.tsx:81-82`; `menu.ts:41`, `:52` |

## Capítulo 3 · Módulo por módulo, haciendo las cosas (4:30)

Todos los módulos de esta sección existen en la 3.0: las 20 pantallas del menú (`menu.ts:26-81`) tienen su ruta en
`Marco.tsx:238-292`. Planes de mejoramiento va completo en el capítulo 4.

### 3.1 Centro de mando y Tablero (0:35)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.1.1 | Super administrador · `/mando` | «De un vistazo: cuántas dependencias están en rojo en la ventana elegida.» | Halo en el párrafo «… dependencias están en rojo» | `PantallaMando.tsx:430` |
| 3.1.2 | Igual | «Se puede ver a tres, seis o doce meses.» | Clic en 3, 12 y 6 meses | `PantallaMando.tsx:338-346` |
| 3.1.3 | Igual | «Y el botón Reproducir muestra la evolución mes a mes.» | Clic en «Reproducir», esperar 4 s, «Pausar» | `PantallaMando.tsx:319-324` |
| 3.1.4 | `/tablero` | «El tablero muestra el semáforo por ente de control y los próximos vencimientos.» | Navegar; halo en las dos tarjetas | `frontend/src/features/requerimientos/PantallaTablero.tsx:48`, `:75` |

### 3.2 Requerimientos, de la llegada al cierre (1:30)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.2.1 | Enlace · `/requerimientos` | «Llega un oficio de un organismo de control. El enlace lo registra.» | Clic en «Nuevo»; escribir el radicado ficticio | Botón `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:437-439`; campo `:286`; quién registra `comun.tsx:81` y base `supabase/01_schema.sql:358-361` |
| 3.2.2 | Igual | «Elige el ente y escribe el asunto.» | Elegir el ente; escribir el asunto | `PantallaRequerimientos.tsx:299`, `:321` |
| 3.2.3 | Igual | «La plataforma calcula la fecha límite en días hábiles, sin festivos de Colombia.» | Escribir 15 días; halo en la fecha límite | `PantallaRequerimientos.tsx:344`, `:359`; festivos `frontend/src/dominio/dias-habiles.ts:52`, `:69-71` |
| 3.2.4 | Igual | «Con Proyectar respuesta descarga el borrador del oficio en la plantilla de su dependencia.» | Abrir un requerimiento; halo en «Proyectar respuesta» (no descargar) | `PantallaRequerimientos.tsx:28`, `:125`, `:133` |
| 3.2.5 | Enlace · `/carga` | «La respuesta se cierra con el radicado de salida de Orfeo.» | Elegir el requerimiento; escribir el radicado ficticio | `frontend/src/features/requerimientos/PantallaCarga.tsx:119`, `:131` |
| 3.2.6 | Igual | «Y con el PDF de soporte: la plataforma calcula su huella SHA-256.» | Halo en el campo del archivo | `PantallaCarga.tsx:149-150`; cierre y huella `:73`; base `supabase/36_rol_nulo_niega.sql:77` |
| 3.2.7 | Control Interno · `/alertas` | «Si algo se atrasa, Control Interno lo ve en Alertas y lo escala.» | Cambiar de perfil; halo en «Registrar escalamiento» | `frontend/src/features/requerimientos/PantallaAlertas.tsx:104`; quién escala `comun.tsx:83` |
| 3.2.8 | Igual | «Control Interno vigila: no registra ni cierra requerimientos.» | Halo en el menú (sin «Cargar respuesta ORFEO») | `menu.ts:41`; `comun.tsx:81-82`; base `01_schema.sql:358-363` |
| 3.2.9 | Super administrador · `/dependencia` | «Desde el expediente de la dependencia se arma el aviso por WhatsApp con cada radicado vencido.» | Clic en «Notificar por WhatsApp»; mostrar la ventana | `frontend/src/features/dependencia/PantallaExpediente.tsx:181`, `:263-265` |
| 3.2.10 | Igual | «Cada aviso queda registrado en la bitácora de notificaciones.» | Navegar a `/notificaciones` | Registro `frontend/src/features/notificaciones/Ventanas.tsx:110-121`; título `menu.ts:132` |

### 3.3 Directorio (0:20)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.3.1 | Super administrador · `/directorio` | «El directorio del gabinete tiene a cada secretario y director, con su celular para avisarle.» | Navegar; halo en una tarjeta y en el botón de WhatsApp | `menu.ts:133`; `frontend/src/features/directorio/PantallaDirectorio.tsx:283` |
| 3.3.2 | `/entes` | «Y los organismos de control, con su titular.» | Navegar a Entes de control | `menu.ts:58`, `:140`; ruta `Marco.tsx:274` |

### 3.4 Histórico (0:20)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.4.1 | `/historico` | «El Histórico guarda la memoria de las vigencias anteriores, lista para el empalme.» | Navegar; filtrar por vigencia | `menu.ts:143`; filtros `frontend/src/features/historico/PantallaHistorico.tsx:76-96`; exportar `:110` |

Por verificar en la fase 2: qué vigencias trae la semilla del histórico de la demo (`frontend/src/datos/demo/historico-demo.ts:3`, `datos/demo/historico.json`).

### 3.5 Cumplimiento (0:20)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.5.1 | `/cumplimiento` | «Cumplimiento por secretaría: quién responde tarde o incumple, por vigencia y por organismo.» | Navegar; cambiar vigencia y orden | `menu.ts:142`; `frontend/src/features/cumplimiento/PantallaCumplimiento.tsx:62`, `:70`, `:77` |

### 3.6 Informes (0:40)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.6.1 | `/cruces` | «Cruces y temas detecta cuando varios entes piden sobre el mismo asunto.» | Halo en «Mismo tema, varios entes» | `frontend/src/features/cruces/PantallaCruces.tsx:118`; título `menu.ts:125-128` |
| 3.6.2 | `/informe` | «El informe ejecutivo resume el cumplimiento de toda la Administración.» | Recorrer bajando 6 s | `frontend/src/features/informe/PantallaInforme.tsx:404`, `:417` |
| 3.6.3 | Igual | «Se descarga en PDF y queda registrado con su huella de verificación.» | Halo en «Descargar PDF» (no imprimir) | `PantallaInforme.tsx:3`, `:274`, `:369-374` |
| 3.6.4 | Secretario · `/informe` | «Cada dependencia tiene el suyo.» | Cambiar de perfil; recorrer 4 s | Texto propio «Informe de mi dependencia» `menu.ts:33` |
| 3.6.5 | Super administrador · `/reportes` | «Y el consolidado por vigencia se exporta en CSV.» | Halo en «Exportar CSV» | `frontend/src/features/requerimientos/PantallaReportes.tsx:28`, `:32` |

### 3.7 Actividad (0:15)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.7.1 | `/actividad` | «Actividad y cambios: quién modificó, quién notificó y quién ingresó.» | Navegar; abrir el filtro de usuario | `menu.ts:135`; `frontend/src/features/actividad/PantallaActividad.tsx:95`, `:122`, `:128` |

### 3.8 Auditoría (0:20)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.8.1 | `/auditoria` | «Cada cambio queda en una auditoría encadenada: cada registro lleva la huella del anterior.» | Halo en «Cadena de custodia» | `frontend/src/features/auditoria/PantallaAuditoria.tsx:2`, `:64-70`; base `supabase/01_schema.sql:6`, `:151` |
| 3.8.2 | Igual | «Con un clic se verifica que la cadena esté íntegra.» | Clic en verificar; halo en «Cadena íntegra» | `PantallaAuditoria.tsx:74`, `:92`; función `01_schema.sql:248` |

### 3.9 Cuentas y Configuración (0:30)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 3.9.1 | `/cuentas` | «El Super administrador invita usuarios o entrega una clave temporal en persona.» | Halo en «Invitar usuario» y «Clave temporal» | `PantallaCuentas.tsx:651`, `:255`, `:289`; solo admin `menu.ts:77` |
| 3.9.2 | `/config` | «En Configuración se ajusta el semáforo y se carga el Excel de control.» | Halo en «Parámetros del semáforo» y «Cargar Excel de control» | `frontend/src/features/configuracion/PantallaConfiguracion.tsx:59`, `:299-305` |
| 3.9.3 | Igual | «Y se ve el estado de las copias de seguridad y la salud del sistema.» | Halo en «Copias de seguridad» y «Salud del sistema» | `PantallaConfiguracion.tsx:408-411`, `:489` |

Cuidado (3.9.3): la copia **diaria** corre en producción desde el 5-dic-2026 (script 38) y el texto de la pantalla ya dice
«Todos los días a las 11:00 p. m.» (`PantallaConfiguracion.tsx:411`) en la rama `docs/copia-diaria-textos`. La voz dice
«diaria» solo si ese cambio está unido y publicado al construir la demo (por verificar en la fase 2).

## Capítulo 4 · Planes de mejoramiento con los ojos de cada perfil (4:00)

Hilo: **el mismo plan** pasa de un perfil a otro. Plan de la semilla «Actuación especial de fiscalización a la
contratación en salud (DATOS DE EJEMPLO)», en formulación, con el hallazgo 1 en borrador y el hallazgo 2 enviado a
Control Interno, de la Secretaría de Salud Pública (`frontend/src/datos/demo/planes-semilla.ts:245-308`, dependencia
`DEPS[0]` = 21 en `:7`). Para la ejecución (avances, verificación y evaluación) se usa el plan en ejecución de la
semilla, «Auditoría de cumplimiento a la contratación (DATOS DE EJEMPLO)» (`planes-semilla.ts:16-32`), y la voz lo
dice. Permisos con doble fuente: `MATRIZ_PERMISOS_PLANES.md`.

Cortina: «El plan de mejoramiento es de la dependencia · Control Interno hace seguimiento · La Contraloría califica».

### 4.1 La dependencia: el enlace de Salud Pública (1:15)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 4.1.1 | Enlace · `/planes` | «El plan nace de un hallazgo de la Contraloría. Es de la dependencia, no de Control Interno.» | Halo en «Mis acciones de mejora» | `PantallaPlanes.tsx:920`; regla `supabase/28_planes_quien_hace_que.sql:4-6` |
| 4.1.2 | Igual | «La dependencia carga el informe de la Contraloría, con el número del informe.» | Halo en «Cargar informe de la Contraloría» (abrir y cerrar la ventana) | `PantallaPlanes.tsx:925-931`; número obligatorio `Importar.tsx:130`; base `29_planes_importa_dependencia.sql:38-39` |
| 4.1.3 | Igual | «Si el informe ya fue cargado, no se carga dos veces.» | Sin acción (solo voz) | `29:42-49`; `Importar.tsx:206`, `:258`. No mostrar el aviso en pantalla (trae un correo: H8 de la matriz) |
| 4.1.4 | Igual | «Aquí ve lo que le toca hacer.» | Halo en «Lo que le toca hacer» | `PantallaPlanes.tsx:1036-1043` |
| 4.1.5 | Ficha del plan | «Analiza la causa con el formato de Calidad: cinco porqués, espina de pescado o árbol de problemas.» | Clic en «Formular» del hallazgo 1; «Análisis de causa»; elegir 5 porqués | `PantallaPlanes.tsx:1087`; `Formulacion.tsx:131`, `:373`; herramientas `frontend/src/dominio/detalle-causas.ts:14` |
| 4.1.6 | Ventana | «Escribe la causa raíz.» | Escribir la causa raíz ficticia; guardar | `Formulacion.tsx:384`; mínimo 10 caracteres `formulacion.ts:100` |
| 4.1.7 | Ficha | «El formato oficial de Calidad se descarga lleno, con su diseño.» | Halo en «Formato de Calidad» (no descargar) | `Formulacion.tsx:137-141`, `:341` |
| 4.1.8 | Ficha | «Formula su acción de mejora, con meta y fechas.» | Clic en «Acción»; llenar; guardar | `Formulacion.tsx:143-147`; base `28:244-247` |
| 4.1.9 | Ficha | «Y la envía a Control Interno.» | Clic en «Enviar a Control Interno» | `Formulacion.tsx:148-164`; requisitos `formulacion.ts:94-103` = base `28:281-286` |
| 4.1.10 | Ficha | «La dependencia no valida su propio trabajo: ese botón no lo tiene.» | Halo en el estado «En revisión de Control Interno» | `formulacion.ts:17-20`, `:55-56`; base `28:302-304` |

### 4.2 Control Interno (1:15)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 4.2.1 | Control Interno · `/planes` | «Control Interno lo ve en su bandeja: pendientes de su revisión.» | Cambiar de perfil; halo en la bandeja | `PantallaPlanes.tsx:550`, `:1107` |
| 4.2.2 | Ficha del mismo plan | «Abre el análisis de causa, solo para leerlo.» | Clic en «Ver análisis de causa» del hallazgo 1 | `Formulacion.tsx:131` |
| 4.2.3 | Igual | «No puede escribirlo ni crear acciones. Si lo intentara por fuera de la app, la base lo rechaza.» | Halo en la ventana sin campos editables | Base `28:142-146`, `31_seguimiento_daci_metas.sql:34-35`; demo `datos/demo/index.ts:236-238`, `:253-255` |
| 4.2.4 | Igual | «Si falta algo, lo devuelve con una observación.» | Clic en «Devolver»; escribir la observación ficticia; confirmar | `Formulacion.tsx:186-188`, `:630-656`; observación obligatoria `28:311-313` |
| 4.2.5 | Igual | «El hallazgo dos está bien formulado: lo valida.» | Clic en «Validar» del hallazgo 2 | `Formulacion.tsx:170-180`; base `28:302-310` |
| 4.2.6 | Enlace · ficha | «La dependencia recibe la observación, corrige y reenvía.» | Cambiar de perfil; «Corregir»; ajustar la causa raíz; «Enviar a Control Interno» | `PantallaPlanes.tsx:1088`, `:1073-1077`; estado devuelto `formulacion.ts:22-26`, `:88` |
| 4.2.7 | Control Interno · ficha | «Ahora sí lo valida. Con todo validado, aprueba y suscribe el plan.» | Cambiar de perfil; «Validar»; «Aprobar y suscribir» | `Formulacion.tsx:170-180`; `PantallaPlanes.tsx:1548-1551`; `Oficio.tsx:159-172` |
| 4.2.8 | Enlace · ficha | «Validado, la dependencia lo sube al SIA Contralorías y lo anota aquí.» | Cambiar de perfil; «Anotar que ya se subió al SIA» | `Formulacion.tsx:103-108`, `:191-194`; base `28:329-340` |

Orden obligatorio en 4.2.7: **validar todos los hallazgos antes de aprobar** (la app permite aprobar sin eso: H1 de
la matriz; la demo no debe mostrarlo al revés).

### 4.3 La ejecución: avances, verificación y evaluación (1:00)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 4.3.1 | Enlace · plan en ejecución | «En un plan ya suscrito, la dependencia reporta su avance con soporte.» | Abrir «Auditoría de cumplimiento…»; «Reportar avance»; adjuntar el PDF ficticio | `PantallaPlanes.tsx:225-229`, `:319-323`; soporte o radicado obligatorio **solo en la pantalla** (`frontend/src/dominio/planes.ts:688`, aviso `Formularios.tsx:829-831`); permisos en la base `22_fecha_colombia.sql:182-186` (la base no exige el soporte: H10 de la matriz) |
| 4.3.2 | Control Interno · mismo plan | «Control Interno revisa cada soporte y valida o devuelve.» | Cambiar de perfil; «Revisar avance» | `PantallaPlanes.tsx:324-331`; base `19_planes_calificacion_cgsc.sql:122-123` |
| 4.3.3 | Igual | «Verifica las metas cumplidas y califica cada acción.» | Halo en «Seguimiento del DACI» y en «Calificar» | `SeguimientoDaci.tsx:37`, `:86-93`; `PantallaPlanes.tsx:345-349`; base `31:47-59` |
| 4.3.4 | Igual | «Y registra la evaluación de la Contraloría: quien califica oficialmente es la Contraloría.» | «Registrar evaluación»; puntaje ficticio | `Evaluacion.tsx:52-56`, `:174`; base `28:84-87`, `:138-141` |
| 4.3.5 | Igual | «El informe de incumplimiento ordena a las dependencias más atrasadas, y se les puede notificar.» | Volver a Planes; halo en el informe y en «Notificar» | `PantallaPlanes.tsx:770-788`, `:829` |
| 4.3.6 | Igual | «El formato se exporta con la plantilla de la Contraloría.» | Halo en «Exportar formato» | `PantallaPlanes.tsx:1545-1547`; `Exportar.tsx:142` |

Por verificar en la fase 2: que el avance reportado en 4.3.1 sea el mismo que se revisa en 4.3.2. En la semilla, el
avance ya pendiente es de otra dependencia (`planes-semilla.ts:150-167`, `dep(1)`); la dependencia de Salud tiene sus
acciones en `:115-140`. Lo seguro es revisar el que acaba de reportar el enlace.

### 4.4 Secretario, Despacho y Super administrador (0:30)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 4.4.1 | Secretario · `/planes` | «El secretario tiene en planes los mismos permisos que su enlace, solo en su dependencia.» | Cambiar de perfil; halo en «Mis acciones de mejora» | `formulacion.ts:37`; `planes.ts:705`; base `28:198` |
| 4.4.2 | Alcalde / Despacho · `/planes` | «El Despacho ve todos los planes y el informe de incumplimiento, pero no cambia nada.» | Cambiar de perfil; abrir el mismo plan: sin botones de edición | `PantallaPlanes.tsx:96-97`, `:788`; base: no reporta avances `22:183`, no importa `29:27-28` |
| 4.4.3 | Super administrador · ficha | «El Super administrador puede corregir todo, y cada corrección queda en la auditoría.» | Cambiar de perfil; halo en «Editar plan» | `PantallaPlanes.tsx:1553-1557`; regla `28:16`; auditoría: disparadores de `pm_*` `13_planes_mejoramiento.sql:171-177`, cadena `01_schema.sql:149-151` |

No decir «nadie se valida a sí mismo» (H3 de la matriz: el Super administrador puede formular y validar).

## Capítulo 5 · Seguridad visible (1:00)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 5.1 | Ingreso | «El Super administrador entra con contraseña y con un código de verificación de seis dígitos.» | Salir; entrar con la cuenta ficticia; pantalla del código | `frontend/src/features/sesion/PantallaIngreso.tsx:61-65`, `:152`; demo `datos/demo/index.ts:51` |
| 5.2 | Igual | «Sin ese código, la base de datos no le reconoce el perfil de administrador.» | Diapositiva corta | `supabase/27_admin_exige_codigo.sql:2`, `:10-12`, `:31-35` |
| 5.3 | Mi cuenta | «Cualquier usuario puede activar la verificación en dos pasos desde Mi cuenta.» | Abrir Mi cuenta; halo en el paso 3 | `frontend/src/features/sesion/MiCuenta.tsx:196-203` |
| 5.4 | Diapositiva | «Los permisos los aplica la base de datos, en las veintiséis tablas operativas, no solo la pantalla.» | Ítem | `roles.ts:2-3`; RLS por tabla (`docs/migracion/MATRIZ_PERMISOS.md`). Número de tablas: por verificar al construir (CLAUDE.md dice 26; `pm_avisos` hace 27 donde se instaló el 24) |
| 5.5 | `/auditoria` | «Y todo cambio queda en la auditoría encadenada, verificable.» | Volver a la cadena íntegra | `PantallaAuditoria.tsx:74`; `01_schema.sql:248` |

## Capítulo 6 · Lo que no se ve (1:30)

Diapositivas (vidrio), una frase por ítem. Solo afirmaciones con respaldo en el repositorio.

| # | Voz | Fuente |
|---|---|---|
| 6.1 | «Por dentro: una aplicación web instalable, en React y TypeScript, conectada a una base PostgreSQL en Supabase.» | `frontend/package.json:26-28`, `:47`; `docs/ARQUITECTURA.md` |
| 6.2 | «Las reglas de negocio están separadas de las pantallas y tienen pruebas automáticas.» | `frontend/src/dominio/` (archivos `*.test.ts`, p. ej. `dominio.test.ts`, `incumplimiento.test.ts`) |
| 6.3 | «Los cambios se unen por solicitud de cambio, con pruebas automáticas obligatorias en GitHub.» | `.github/workflows/frontend.yml`, `pruebas.yml`, `backend.yml`. No decir «cada cambio» ni «siempre»: hoy los administradores pueden saltarse las reglas de `main` (hallazgo F-2, CLAUDE.md, «Decisiones de Erika sobre la auditoría DATIC»); se explica en el documento para DATIC |
| 6.4 | «Está en construcción un servicio propio en Python, con FastAPI, que hará de intermediario con la base.» | `backend/pyproject.toml:2-8`; `docs/backend/DISENO_BACKEND.md`; reglas de capas `backend/pyproject.toml:77-101` |
| 6.5 | «Se prueba solo con datos ficticios. La conexión de la aplicación se hará por módulos, reversible.» | CLAUDE.md, sección «Backend (decisión de Erika, 1-dic-2026)»; `docs/backend/CONVIVENCIA_SIN_RIESGO.md` |
| 6.6 | «Hay copias de seguridad programadas y se ha probado restaurarlas con datos ficticios.» | `PantallaConfiguracion.tsx:408-411`; `docs/RESPALDOS.md`; restauración probada en `control-entes-prueba` (CLAUDE.md, bloqueo 4). No decir «diaria» (ver 3.9.3) |
| 6.7 | «Se construyó con inteligencia artificial generativa y agentes especialistas, con supervisión de su autora.» | Demo aprobada 3.3 (`presentaciones/Demo_guiada_Control_de_Entes_3.0.html:712-726`) |
| 6.8 | «Un agente implementa, otro valida repitiendo las pruebas, y un auditor revisa como lo haría DATIC.» | CLAUDE.md, reglas «NO ALUCINAR» 4 y 7; hallazgos en `docs/backend/` |
| 6.9 | «En funcionamiento, la aplicación sigue reglas fijas y comprobables. Las decisiones las toman las personas.» | Demo aprobada 3.3 (`…3.0.html:721`) |

Por verificar al construir: si a esa fecha el documento para DATIC ya trae la lista de programas y agentes; las
diapositivas 6.x deben coincidir con él, palabra por palabra en las cifras.

## Capítulo 7 · Cierre (0:30)

| # | Pantalla | Voz | Acción | Fuente |
|---|---|---|---|---|
| 7.1 | Pantalla final | «Control de Entes: cumplir a tiempo, con evidencia, y preservar la memoria de la Administración Distrital.» | Mostrar el cierre | Demo aprobada 3.3 (`…3.0.html:728`) |
| 7.2 | Crédito | «Desarrollada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina de la Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.» | Crédito en pantalla y en voz | Texto pedido por Erika (memoria `demo-guiada`) |

## Lo que la demo NO debe decir ni mostrar

- «Funciona sin conexión»: sin internet no carga datos (memoria `demo-guiada`, 24-nov).
- Hacer clic en «Probar chat» del directorio (`frontend/src/features/directorio/PantallaDirectorio.tsx:283-285`) ni en
  el envío por WhatsApp de 3.2.9: abren `wa.me` con números de la semilla, que podrían ser reales. Solo se marcan con
  el halo.
- «Sin modificar registros» para el Despacho: escala y notifica (`comun.tsx:83`, `PantallaExpediente.tsx:181`); se
  dice «sin registrar ni cerrar requerimientos» (H11 de la matriz).
- Correos de las cuentas ficticias en el campo de ingreso al cambiar de perfil: decisión pendiente (H12 de la matriz).
- «Copia diaria» mientras no esté en `main` y publicada (3.9.3).
- «Nadie se valida a sí mismo» (H3) ni aprobar un plan con hallazgos sin validar (H1).
- El aviso de informe duplicado con un correo en pantalla (H8).
- Cualquier dirección de correo, clave, código o identificador de proyecto en subtítulos o diapositivas.
- El nombre del público al que se presenta.
