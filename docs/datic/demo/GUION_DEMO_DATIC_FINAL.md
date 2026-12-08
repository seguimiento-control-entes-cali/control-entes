# Guion definitivo de la demostración para DATIC · Control de Entes 3.0 (11-dic-2026)

**Estado: SIN VALIDAR.** Lo escribió un agente (ingeniero DATIC y experto en demostraciones) el 8-dic-2026 sobre
`origin/main` **2505b7b**. Falta que otro agente repita la pasada técnica y revise cada cita (regla 4 de NO ALUCINAR).

Reemplaza en duración y orden al guion de la fase 1 (`GUION_DEMO_DATIC.md`, 14 min), del que conserva el estilo, la voz y
el motor (`PLAN_CONSTRUCCION_DEMO.md` §1). Lo que cambió desde el 5-dic y obliga a rehacerlo: los scripts 39, 40 y 44 a 48
ya corren en producción (CLAUDE.md del proyecto, «EJECUTADOS EN PRODUCCIÓN» y «SCRIPT 44» a «SCRIPT 48»), el registro
público se cerró (CLAUDE.md:294), la copia es diaria (`frontend/src/features/configuracion/PantallaConfiguracion.tsx:411`),
hay prueba de carga (`docs/backend/PRUEBA_CARGA_B44.md` §8) y el backend tiene interruptor (`frontend/src/datos/api/interruptor.ts:1-5`).

Pedidos de Erika para esta versión (8-dic-2026, por el coordinador): **lo más corta posible sin perder lo esencial,
idealmente 10 minutos y nunca más de 12**; la atención en la pantalla todo el tiempo; cambio visual cada 15 a 20
segundos; **un momento que impresione cada 1,5 a 2 minutos, siempre REAL** y comprobable en la app o en el repositorio.

## Reglas de este guion

- Corre sobre la **3.0 en variante de demostración**: datos ficticios en memoria, sin red y sin Supabase
  (`frontend/src/datos/demo/index.ts:1`). La pantalla lo dice: «Versión de demostración con datos de ejemplo»
  (`frontend/src/features/navegacion/Marco.tsx:229`).
- Cinco cuentas ficticias, una por rol (`frontend/src/datos/demo/index.ts:50-96`); la del Super administrador pide el
  código ficticio `123456` (`index.ts:2-3`, `:53`). Las cuentas usan el dominio `@cali.gov.co` por decisión de Erika (H12,
  CLAUDE.md:179): **son ficticias** y la voz lo dice una vez (frase 0.3).
- Toda cita es `archivo:línea` de `origin/main` 2505b7b, leída en esta tarea. «CLAUDE.md» sin carpeta es el del
  directorio padre (`Proyecto-codigo-actual/CLAUDE.md`), que no está en el repositorio.
- Voz: Microsoft Gonzalo (Natural), Edge con internet, sincronización frase a frase, **18 palabras o menos por frase**
  (`PLAN_CONSTRUCCION_DEMO.md:46-48`). Nada de siglas sin explicar en la voz.
- **Ninguna frase de la voz afirma algo marcado «por verificar».** Lo que no está demostrado no se dice.
- Nunca se hace clic en «Probar chat» ni en el envío por WhatsApp: abren `wa.me` con números de la semilla
  (`PLAN_CONSTRUCCION_DEMO.md:89`).

---

## 1. Lo que DATIC quiere ver (priorizado) y por qué

Orden por lo que un ingeniero que recibe aplicaciones pregunta primero. La columna «En la demo» dice dónde se responde;
lo que no cabe en 10 minutos se **remite al PDF del expediente** (`docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf`).

| #   | Lo que quiere ver                                                     | Pregunta típica de DATIC                                                        | En la demo                                                                   | Fuente principal                                                                                                                 |
| --- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Seguridad aplicada en la base, no en la pantalla**                  | «¿Qué pasa si alguien llama a la API sin pasar por su pantalla?»                | Cap. 3 (rechazo en vivo con el mismo texto que da la base) y cap. 4          | `supabase/40_suscribir_y_autovalidacion.sql:421`; `frontend/src/dominio/planes-oficio.ts:83-87`; `docs/datic/SEGURIDAD.md:42-44` |
| 2   | **Roles con los ojos de cada perfil**: qué ve, qué hace, qué NO puede | «¿Una dependencia ve lo de otra? ¿Control Interno puede cambiar lo que audita?» | Cap. 1, 2 y 3 (cambio de perfil sin recargar)                                | `frontend/src/features/requerimientos/comun.tsx:81-83`; `frontend/src/dominio/planes.ts:712`; `supabase/40_…sql:153`, `:219`     |
| 3   | **Integridad de la información**                                      | «¿Cómo sé que nadie alteró un registro?»                                        | Cap. 4 (auditoría encadenada que detecta la alteración)                      | `frontend/src/features/auditoria/PantallaAuditoria.tsx:38-43`, `:74-80`; `frontend/pruebas/auditoria.test.ts:64`, `:69`          |
| 4   | **Identidad y cuentas**                                               | «¿Quién crea las cuentas? ¿Hay doble factor?»                                   | Cap. 4 (código del Super administrador; registro cerrado; cuentas inactivas) | `supabase/27_admin_exige_codigo.sql:9-12`; `supabase/45_cuentas_nuevas_inactivas.sql:113-126`; CLAUDE.md:294                     |
| 5   | **Arquitectura y dónde corre**                                        | «¿Qué tecnologías? ¿De quién dependemos? ¿Dónde están los datos?»               | Cap. 5 (diagrama)                                                            | `docs/datic/RESUMEN_EJECUTIVO.md:24-35`; `docs/datic/ARQUITECTURA.md` §1                                                         |
| 6   | **Rendimiento con números reales y sus límites**                      | «¿Aguanta? ¿Lo midieron?»                                                       | Cap. 5 (prueba de carga, dicha con honestidad)                               | `docs/backend/PRUEBA_CARGA_B44.md:225-233`, `:279-287`; CLAUDE.md:414-418                                                        |
| 7   | **Backend propio y conexión sin riesgo**                              | «¿Cómo pasan al backend sin tumbar la operación?»                               | Cap. 5 (interruptor, 4 grupos, 8 días hábiles)                               | `frontend/src/datos/api/interruptor.ts:1-9`; `docs/backend/CONVIVENCIA_SIN_RIESGO.md:99`                                         |
| 8   | **Calidad: pruebas automáticas y GitHub**                             | «¿Qué impide que un cambio roto llegue a producción?»                           | Cap. 6 (cifras reales)                                                       | `docs/datic/CALIDAD_Y_PRUEBAS.md:20-22`, `:86-88`, `:173`                                                                        |
| 9   | **Continuidad: copias y restauración**                                | «¿Y si Supabase se cae o se borra algo?»                                        | Cap. 4 (una frase y la pantalla de Configuración)                            | `PantallaConfiguracion.tsx:409-411`; `supabase/functions/respaldo/index.ts:40`; CLAUDE.md:101                                    |
| 10  | **Datos personales (Ley 1581)**                                       | «¿Qué datos personales guardan y quién los ve?»                                 | Cap. 4 (celular oculto; cifrado en curso; lo demás, al PDF)                  | `docs/datic/SEGURIDAD.md:52`                                                                                                     |
| 11  | **Cómo se construyó (IA con control)**                                | «¿Lo escribió una IA? ¿Quién lo revisó?»                                        | Cap. 6 (agentes y validadores)                                               | `docs/datic/REGISTRO_AGENTES.md:12`, `:24`                                                                                       |
| 12  | **Qué se le pide a DATIC**                                            | «¿Qué decisión nos toca y para cuándo?»                                         | Cap. 7 (cierre)                                                              | `docs/datic/RESUMEN_EJECUTIVO.md:58-73`; `docs/datic/PRESENTACION_DATIC.md:132-137`                                              |

---

## 2. Tabla de tiempos (meta 10:30, tope 12:00)

Los tiempos son **estimados** (voz a unas 145 palabras por minuto más las acciones, criterio de `GUION_DEMO_DATIC.md:24-25`).
La duración real se mide en dos pasadas en Edge antes del 11-dic (`PLAN_CONSTRUCCION_DEMO.md:49-51`).

| Cap. | Tema                                      | Desde | Hasta | Duración  | Momentos que impresionan (segundo en que caen)                                                                                                                    |
| ---- | ----------------------------------------- | ----- | ----- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | Apertura                                  | 0:00  | 0:35  | 0:35      | **M1 · 0:15** el Centro de mando reproduce mes a mes la evolución del semáforo                                                                                    |
| 1    | Qué resuelve y quién la usa               | 0:35  | 1:40  | 1:05      | **M2 · 1:20** cambio de perfil sin recargar: el menú se reduce a lo que ese rol puede hacer                                                                       |
| 2    | Un requerimiento de punta a punta         | 1:40  | 3:20  | 1:40      | **M3 · 2:10** la fecha límite salta el festivo del 8 de diciembre · **M4 · 2:50** cierre con huella SHA-256 del PDF                                               |
| 3    | Planes de mejoramiento, perfil por perfil | 3:20  | 5:20  | 2:00      | **M5 · 4:20** suscribir con hallazgos sin validar: rechazado, mismo texto que la base · **M6 · 5:05** el Despacho abre el mismo plan y no tiene botones de cambio |
| 4    | Seguridad e integridad                    | 5:20  | 7:10  | 1:50      | **M7 · 5:50** se altera un registro y la cadena de auditoría lo detecta · **M8 · 6:45** registro cerrado: HTTP 422 en producción                                  |
| 5    | Arquitectura, backend y carga             | 7:10  | 8:55  | 1:45      | **M9 · 7:45** 81 ataques de inyección SQL, ninguno llega a la base · **M10 · 8:20** 240 usuarios, 0 errores, 1,2 s                                                |
| 6    | Cómo se construyó                         | 8:55  | 9:35  | 0:40      | **M11 · 9:10** 141 agentes, 67 validadores; 4 comprobaciones obligatorias en GitHub                                                                               |
| 7    | Qué necesitamos de DATIC y cierre         | 9:35  | 10:30 | 0:55      | (cierre, sin momento: pedido claro)                                                                                                                               |
|      | **Total estimado**                        |       |       | **10:30** | 11 momentos; el mayor intervalo entre dos es de 1:30 (M4 → M5)                                                                                                    |

Si la medición real pasa de 12:00, se recorta en este orden: frase 2.6 (escalamiento), 1.2 (la lista de organismos),
5.3 (capas del backend), 6.3.

---

## 3. Guion por capítulos

Formato: **#** · **Voz** (lo que dice Gonzalo; ≤18 palabras) · **Pantalla / acción** (perfil, ruta y elemento, o «Capa»
cuando es un gráfico del motor) · **Fuente**.
Rutas: cada pantalla es `/#/<id>` (`Marco.tsx:238-298`). Cambio de perfil: función `entrar` del motor, que sale con
«Salir» (`Marco.tsx:191-193`) y entra con la cuenta ficticia **sin recargar** (`PLAN_CONSTRUCCION_DEMO.md:29-31`).

### Capítulo 0 · Apertura (0:00-0:35)

| #   | Voz                                                                                                 | Pantalla / acción                                   | Fuente                                                                 |
| --- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| 0.1 | «Esto es Control de Entes, versión tres punto cero, en uso hoy en la Alcaldía de Santiago de Cali.» | Super administrador · `/mando`; `revelar`           | Ruta `Marco.tsx:238`; 3.0 en uso, `docs/datic/RESUMEN_EJECUTIVO.md:26` |
| 0.2 | «Así evolucionó el cumplimiento de las dependencias, mes a mes.»                                    | **M1 (0:15)** `clic` en «Reproducir»; 5 s; «Pausar» | `frontend/src/features/mando/PantallaMando.tsx:319-324`                |
| 0.3 | «Todo lo que verán usa datos y cuentas de ejemplo. Ningún nombre ni radicado es real.»              | Halo en el aviso de demostración                    | `Marco.tsx:229`; H12, CLAUDE.md:179                                    |

### Capítulo 1 · Qué resuelve y quién la usa (0:35-1:40)

| #   | Voz                                                                                                   | Pantalla / acción                                                                            | Fuente                                                                                                                 |
| --- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1.1 | «Sirve para responder a tiempo a los organismos de control y cumplir los planes de mejoramiento.»     | Capa «Qué resuelve» (vidrio)                                                                 | `RESUMEN_EJECUTIVO.md:7-9`                                                                                             |
| 1.2 | «Contraloría, Procuraduría, Personería y Defensoría, con plazos que no se pueden perder.»             | Capa: cuatro íconos                                                                          | `PRESENTACION_DATIC.md:22`                                                                                             |
| 1.3 | «Antes, Control Interno llevaba un Excel de control y hacía seguimiento cada quince días o cada mes.» | Capa «Antes»                                                                                 | `PRESENTACION_DATIC.md:31-32` (según Erika; texto exacto de `GUION_DEMO_DATIC.md:60-66`)                               |
| 1.4 | «Ahora cada caso tiene responsable, plazo, semáforo, soporte y auditoría, en un solo lugar.»          | Capa «Ahora»                                                                                 | `RESUMEN_EJECUTIVO.md:11-12`                                                                                           |
| 1.5 | «Hay cinco perfiles. El Super administrador tiene el menú completo.»                                  | `/mando`; halo en el menú lateral                                                            | Cinco roles `supabase/01_schema.sql:49-50` (`RESUMEN_EJECUTIVO.md:14`)                                                 |
| 1.6 | «Miren el mismo sistema con los ojos del enlace de la Secretaría de Salud.»                           | **M2 (1:20)** `entrar` como Enlace; aterriza en `/dependencia`; halo en el menú, ya reducido | Cuenta `datos/demo/index.ts:89-95`; menú por rol `frontend/src/dominio/menu.ts` (pantallas por rol, `Marco.tsx:39-40`) |
| 1.7 | «Solo ve su dependencia. Y eso no lo decide la pantalla: lo decide la base de datos.»                 | Halo en el título de la dependencia                                                          | RLS en todas las tablas, `SEGURIDAD.md:43`                                                                             |

### Capítulo 2 · Un requerimiento de punta a punta (1:40-3:20)

| #   | Voz                                                                                            | Pantalla / acción                                                                                                                             | Fuente                                                                                                                       |
| --- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2.1 | «Llega un oficio de un organismo de control. El enlace lo registra.»                           | Enlace · `/requerimientos`; `clic` en «Nuevo»; `escribir` el radicado ficticio                                                                | Botón `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:438-439`; campo `:284`; quién registra `comun.tsx:81` |
| 2.2 | «Radicado el primero de diciembre, con quince días hábiles para responder.»                    | `campo` fecha de radicación = 2026-12-01; `escribir` 15 en «Término para responder (días hábiles)»                                            | `PantallaRequerimientos.tsx:342-353`                                                                                         |
| 2.3 | «La fecha límite se calcula sola: sin fines de semana y sin el festivo del ocho de diciembre.» | **M3 (2:10)** halo en «Fecha límite de respuesta»: debe mostrar **23-dic-2026** (calculado en esta tarea; por verificar en la pasada técnica) | `PantallaRequerimientos.tsx:240-243`, `:358-362`; `frontend/src/dominio/dias-habiles.ts:52-66`, `:69-82`                     |
| 2.4 | «Cada caso entra al semáforo, por ente de control, con sus próximos vencimientos.»             | Guardar; `navegar` a `/tablero`; halo en las dos tarjetas                                                                                     | `frontend/src/features/requerimientos/PantallaTablero.tsx:48`, `:75`                                                         |
| 2.5 | «Para cerrarlo se exige el radicado de salida de Orfeo y el PDF de soporte.»                   | `/carga`; elegir el requerimiento; `escribir` radicado ficticio; halo en «Soporte PDF»                                                        | `frontend/src/features/requerimientos/PantallaCarga.tsx:69`, `:129`, `:148-150`                                              |
| 2.6 | «Del PDF se calcula su huella digital: si alguien lo cambia después, se nota.»                 | **M4 (2:50)** halo en «se calcula su huella SHA-256»; si el motor adjunta el PDF ficticio, mostrar el aviso «cerrado · huella …»              | `PantallaCarga.tsx:73`, `:150` (adjuntar archivo: por verificar con `soltar`, ver §4)                                        |
| 2.7 | «Si algo se atrasa, Control Interno lo ve en Alertas y lo escala.»                             | `entrar` como Control Interno · `/alertas`; halo en «Registrar escalamiento»                                                                  | `frontend/src/features/requerimientos/PantallaAlertas.tsx:104`; `comun.tsx:83`                                               |

### Capítulo 3 · Planes de mejoramiento, perfil por perfil (3:20-5:20)

Plan de la semilla «Actuación especial de fiscalización a la contratación en salud (DATOS DE EJEMPLO)», en formulación,
de la Secretaría de Salud (dependencia 21): hallazgo 1 en borrador, hallazgo 2 ya enviado a Control Interno por el
secretario (`frontend/src/datos/demo/planes-semilla.ts:252`, `:261`, `:270-280`, `:308-310`).

| #   | Voz                                                                                            | Pantalla / acción                                                                                                    | Fuente                                                                                                                                                          |
| --- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 | «El plan de mejoramiento es de la dependencia. Control Interno hace seguimiento.»              | Capa-cortina con esa frase                                                                                           | `supabase/40_…sql:153`, `:208` (textos de la regla)                                                                                                             |
| 3.2 | «El enlace ve lo que le toca hacer y formula el hallazgo uno.»                                 | `entrar` como Enlace · `/planes`; halo en «Lo que le toca hacer»; `clic` en «Formular»                               | `frontend/src/features/planes/PantallaPlanes.tsx:1038`, `:1087`                                                                                                 |
| 3.3 | «Analiza la causa con los cinco porqués y escribe la causa raíz.»                              | «Análisis de causa»; `elegir` «5 porqués»; `escribir` causa raíz ficticia; guardar                                   | `frontend/src/features/planes/Formulacion.tsx:136-139`, `:282`, `:381`, `:392`                                                                                  |
| 3.4 | «Agrega su acción de mejora y la envía a Control Interno.»                                     | `clic` en «Acción»; llenar; guardar; `clic` en «Enviar a Control Interno»                                            | `Formulacion.tsx:150-153`, `:155-171`                                                                                                                           |
| 3.5 | «Control Interno la recibe. ¿Y si quisiera suscribir el plan sin revisar todo?»                | `entrar` como Control Interno; abrir el plan; `clic` en «Aprobar y suscribir»                                        | `PantallaPlanes.tsx:1562-1566`; ventana `frontend/src/features/planes/Oficio.tsx:159-172`                                                                       |
| 3.6 | «No se puede: faltan hallazgos por validar. La base de datos da exactamente el mismo mensaje.» | **M5 (4:20)** halo en «Antes de aprobar: Faltan 2 hallazgo(s) por validar por Control Interno…»; botón deshabilitado | Pantalla `Oficio.tsx:169`, `:177-182`; regla `frontend/src/dominio/planes-oficio.ts:83-87`; base `supabase/40_…sql:421` (texto idéntico; autoprueba `:485-486`) |
| 3.7 | «Control Interno lee el análisis, solo para leerlo, y valida los dos hallazgos.»               | Cerrar ventana; «Ver análisis de causa»; `clic` en «Validar» en cada hallazgo                                        | `Formulacion.tsx:138`, `:175-187`; CI no cambia la causa: base `40:153`, demo `datos/demo/index.ts:349-356`                                                     |
| 3.8 | «Ahora sí: todo validado, el plan queda listo para suscribirse.»                               | Abrir de nuevo la ventana; halo en la nota verde «Todos los hallazgos están validados…» (no pulsar)                  | `Oficio.tsx:184-188`                                                                                                                                            |
| 3.9 | «Y el Despacho del Alcalde abre el mismo plan: lo ve todo, pero no cambia nada.»               | **M6 (5:05)** `entrar` como Despacho · `/planes`; abrir el mismo plan; halo donde estaban los botones                | `planes.ts:712` (solo admin y Control Interno editan); `PantallaPlanes.tsx:1562-1572`                                                                           |

No pulsar «Aprobar y suscribir» en 3.8: por decisión de Erika ese paso pasará a llamarse «Registrar la suscripción» (script 43,
en construcción; CLAUDE.md, «DECISIONES tras el informe del experto en Control Interno», punto 1). La voz no nombra el botón.

### Capítulo 4 · Seguridad e integridad (5:20-7:10)

| #    | Voz                                                                                                       | Pantalla / acción                                                                                                                    | Fuente                                                                                                                            |
| ---- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 4.1  | «Cada cambio queda en una auditoría encadenada: cada registro lleva la huella del anterior.»              | `entrar` como Super administrador (con el código ficticio); `/auditoria`; `clic` en «Verificar integridad»; halo en «Cadena íntegra» | `PantallaAuditoria.tsx:65-80`, `:92-93`; `frontend/src/dominio/auditoria.ts:41-47`                                                |
| 4.2  | «Ahora alteramos a propósito un registro, como haría un intruso.»                                         | `clic` en «Simular manipulación» (existe solo en la demostración)                                                                    | `PantallaAuditoria.tsx:38-43`, `:87-90`; `datos/demo/index.ts:702-707`                                                            |
| 4.3  | «Verificamos de nuevo: la cadena se rompe justo en el registro alterado.»                                 | **M7 (5:50)** `clic` en «Verificar integridad»; halo rojo en «Integridad comprometida… evento #2»                                    | `PantallaAuditoria.tsx:76-80`; prueba automática `frontend/pruebas/auditoria.test.ts:64`, `:69`                                   |
| 4.4  | «En la base real, esta auditoría no se puede editar ni borrar desde la aplicación.»                       | Capa                                                                                                                                 | `SEGURIDAD.md:46`; `RESUMEN_EJECUTIVO.md:38-39`                                                                                   |
| 4.5  | «El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora.» | Repetición corta del ingreso: pantalla del código                                                                                    | `frontend/src/features/sesion/PantallaIngreso.tsx:64`, `:152`. etiqueta «Código de 6 dígitos de la app autenticadora»             |
| 4.6  | «Sin ese código, la base de datos no le reconoce el rol de administrador.»                                | Capa                                                                                                                                 | `supabase/27_admin_exige_codigo.sql:9-12`                                                                                         |
| 4.7  | «Nadie puede registrarse solo: el registro público está cerrado. Las cuentas se crean por invitación.»    | **M8 (6:45)** Capa con la evidencia real: «registro de prueba → HTTP 422 signup_disabled»                                            | CLAUDE.md:294-300; `SEGURIDAD.md:75-78`                                                                                           |
| 4.8  | «Y toda cuenta nueva nace inactiva hasta que un administrador la activa.»                                 | Capa                                                                                                                                 | `supabase/45_cuentas_nuevas_inactivas.sql:113-126`; script 48 (CLAUDE.md, «SCRIPT 48»)                                            |
| 4.9  | «Cada dependencia solo abre sus propios documentos en PDF. El celular se oculta en la auditoría.»         | Capa                                                                                                                                 | `SEGURIDAD.md:44` (script 46), `:52` (script 41)                                                                                  |
| 4.10 | «Hay una copia completa todos los días, y se guardan las últimas catorce.»                                | `/config`; halo en «Copias de seguridad»                                                                                             | `PantallaConfiguracion.tsx:409-411`; `supabase/functions/respaldo/index.ts:40`; primera copia diaria verificada CLAUDE.md:101-104 |

Lo que **no** se dice en la voz y va al PDF: cifrado del celular (script 42, aún no hecho; CLAUDE.md, «Cifrado del
celular»), Ley 1581 completa (estado «Parcial», `SEGURIDAD.md:52`), cabeceras y CSP (no implementado, `SEGURIDAD.md:48`
fila «Cabeceras y CSP»), los 54 avisos de Supabase (`SEGURIDAD.md:51`). Si DATIC pregunta, la respuesta está en
`SEGURIDAD.md` §10 y §11.

### Capítulo 5 · Arquitectura, backend y carga (7:10-8:55)

| #   | Voz                                                                                                   | Pantalla / acción                                                                                          | Fuente                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1 | «Por dentro: una aplicación web en React y TypeScript, sobre PostgreSQL en Supabase.»                 | Capa: diagrama «Despliegue actual» (GitHub Pages → Supabase: Auth, PostgreSQL, Storage, funciones)         | `RESUMEN_EJECUTIVO.md:32-35`; `ARQUITECTURA.md` §1                                                                                                                                        |
| 5.2 | «Construimos además un servicio propio en Python, con FastAPI, que hará de intermediario.»            | Capa: diagrama «Arquitectura objetivo» (3.0 → backend → PostgreSQL)                                        | `backend/pyproject.toml:5`, `:8`; `RESUMEN_EJECUTIVO.md:29`                                                                                                                               |
| 5.3 | «Hoy tiene setenta y una rutas y actúa como el usuario: los permisos de la base siguen intactos.»     | Capa: contador `contar` hasta 71                                                                           | 71 rutas y 87 operaciones contadas en esta tarea con node sobre `backend/openapi.json` (main 2505b7b); `set local role authenticated`, `backend/src/control_entes/core/contexto_bd.py:97` |
| 5.4 | «Los revisores sembraron ochenta y un ataques de inyección contra la base. Ninguno llegó.»            | **M9 (7:45)** Capa: `contar` 0 → 81, luego «0 llegan»                                                      | `docs/backend/PLAN_CONSTRUCCION.md:216-218`                                                                                                                                               |
| 5.5 | «Medimos la carga: doscientas cuarenta personas a la vez, tres veces las de hoy.»                     | Capa: barras 80 / 150 / 240                                                                                | Meta, CLAUDE.md:381; `PRUEBA_CARGA_B44.md:16-17`                                                                                                                                          |
| 5.6 | «Con los datos de hoy: cero errores y la pantalla más lenta en un segundo y dos décimas.»             | **M10 (8:20)** Capa: «240 usuarios · 0 errores de 20 556 · p95 1,2 s»                                      | `PRUEBA_CARGA_B44.md:231`, `:279-283`                                                                                                                                                     |
| 5.7 | «Con diez veces más datos no cumple. Encontramos la causa y su corrección está en revisión.»          | Capa: barra roja ×10 y la causa («regla de permisos que se evalúa fila por fila»)                          | `PRUEBA_CARGA_B44.md:286-287`, `:296-310`; corrección = script 49, PR #149 en validación (CLAUDE.md:449)                                                                                  |
| 5.8 | «El backend se enciende por grupos, con un interruptor, en ocho días hábiles. Hoy está todo apagado.» | Capa: 4 grupos (lectura 2, requerimientos 2, planes 3, sistema y cuentas 1) con interruptores en «apagado» | `interruptor.ts:1-9`; `CONVIVENCIA_SIN_RIESGO.md:99`; nada conectado, `RESUMEN_EJECUTIVO.md:29`                                                                                           |

Honestidad que el guion **no** omite, pero que va al PDF por tiempo: la primera prueba contra la base real de prueba, con 80
usuarios, **no cumplió** (p95 de 9,7 a 10,4 s, antes de la mejora RS-1) y se repite tras unir esa mejora (CLAUDE.md:414-418).
Si DATIC pregunta, Erika lo dice tal cual. **No** decir en la voz «aguanta 240 usuarios» sin «con los datos de hoy».

### Capítulo 6 · Cómo se construyó (8:55-9:35)

| #   | Voz                                                                                                              | Pantalla / acción                                                  | Fuente                                                                               |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 6.1 | «Se construyó con inteligencia artificial y reglas de ingeniería, bajo la supervisión de su autora.»             | Capa: flujo «Tarea → rama → pruebas → validador → unión → auditor» | `PRESENTACION_DATIC.md:107`, `:114`                                                  |
| 6.2 | «Ciento cuarenta y un agentes registrados. Sesenta y siete fueron validadores: nadie aprueba su propio trabajo.» | **M11 (9:10)** Capa: `contar` 141 y barras 50 / 67 / 24            | `docs/datic/REGISTRO_AGENTES.md:12`, `:24`; desglose `PRESENTACION_DATIC.md:108-109` |
| 6.3 | «Cada cambio se une con cuatro comprobaciones automáticas obligatorias en GitHub.»                               | Capa: los 4 nombres de las comprobaciones en verde                 | `CALIDAD_Y_PRUEBAS.md:173-174`                                                       |

Cifra de agentes: se dice **141** (cuarto corte, validado). El dato de 155 (`REGISTRO_AGENTES.md:14-17`) está **sin
validar**; si antes del 11-dic se valida un quinto corte, actualizar la frase 6.2 y la capa con esa fuente.
Frase 6.3: dice «se une con» y no «ningún cambio entra sin», porque hoy los administradores pueden saltarse las reglas de
`main` (F-2, `CALIDAD_Y_PRUEBAS.md:176-177`; se corrige al final por decisión de Erika). Si DATIC pregunta, se dice tal cual.

### Capítulo 7 · Qué necesitamos de DATIC y cierre (9:35-10:30)

| #   | Voz                                                                                                                                                                                             | Pantalla / acción               | Fuente                                                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------- |
| 7.1 | «Para llevarla a producción definitiva, necesitamos de DATIC cuatro decisiones.»                                                                                                                | Capa «Qué necesitamos de DATIC» | `RESUMEN_EJECUTIVO.md:58`                                            |
| 7.2 | «Primera: dónde vive la producción. Hoy está en un plan gratuito, sin garantía de servicio.»                                                                                                    | Ítem 1 (opciones A, B1, B2)     | `RESUMEN_EJECUTIVO.md:28`, `:60-64`                                  |
| 7.3 | «Segunda: dónde se instala el backend y quién lo monitorea.»                                                                                                                                    | Ítem 2                          | `PRESENTACION_DATIC.md:135-136`                                      |
| 7.4 | «Tercera: el correo institucional para los avisos automáticos, hoy apagados.»                                                                                                                   | Ítem 3                          | `RESUMEN_EJECUTIVO.md:65-66`                                         |
| 7.5 | «Cuarta: la revisión de seguridad y de datos personales, con un responsable técnico de DATIC.»                                                                                                  | Ítem 4                          | `RESUMEN_EJECUTIVO.md:67-71`; `PRESENTACION_DATIC.md:144`            |
| 7.6 | «El detalle técnico completo, con cada fuente, está en el expediente que les entregamos.»                                                                                                       | Portada del PDF del expediente  | `docs/datic/Control de Entes - Documentacion tecnica para DATIC.pdf` |
| 7.7 | «Control de Entes: cumplir a tiempo, con evidencia, y preservar la memoria de la Administración Distrital.»                                                                                     | Pantalla final                  | `GUION_DEMO_DATIC.md:264`                                            |
| 7.8 | «Desarrollada por Erika Yovanna Torres Valencia, funcionaria de la Secretaría de Gobierno…» (texto completo de `GUION_DEMO_DATIC.md:265`; se divide en dos frases de ≤18 palabras al construir) | Crédito                         | Texto pedido por Erika (`GUION_DEMO_DATIC.md:265`)                   |

---

## 4. Momentos que impresionan: cómo se implementan en el motor (todos reales)

Funciones del motor según `PLAN_CONSTRUCCION_DEMO.md:26-31`. Cada momento es una acción real de la app o una cifra con
fuente; ninguno es un efecto inventado.

| M   | Qué se ve                                            | Por qué es real                                                                                                                                                       | Cómo en el motor                                                                                                             |
| --- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| M1  | El Centro de mando anima la evolución mes a mes      | Botón real «Reproducir» (`PantallaMando.tsx:319-324`)                                                                                                                 | `clic('Reproducir')`, `espera(5000)`, `clic('Pausar')`                                                                       |
| M2  | Cambio de perfil sin recargar: el menú se reduce     | Menú y rutas por rol (`Marco.tsx:39-40`, `:238-298`)                                                                                                                  | `entrar('enlace')`, `marca` en el menú                                                                                       |
| M3  | La fecha límite salta el festivo del 8-dic           | Cálculo real de días hábiles con festivos de Colombia (`dias-habiles.ts:52-82`)                                                                                       | `campo` fecha de radicación, `escribir` 15, `marca` en la fecha límite                                                       |
| M4  | Huella SHA-256 del PDF al cerrar                     | Cálculo real (`PantallaCarga.tsx:73`, `:150`)                                                                                                                         | `marca`; adjuntar el PDF ficticio con `soltar` (**por verificar** que `soltar` llene un `input type=file`; si no, solo halo) |
| M5  | Suscribir con hallazgos sin validar: bloqueado       | Misma regla en pantalla (`planes-oficio.ts:83-87`) y en la base, con texto idéntico (`40_…sql:421`)                                                                   | `clic('Aprobar y suscribir')`, `marca` en la nota roja, `rotulo('La base da el mismo mensaje')`                              |
| M6  | El Despacho abre el mismo plan sin botones de cambio | `puedeEditarPlanes` = solo admin y Control Interno (`planes.ts:712`)                                                                                                  | `entrar('alcalde')`, `abrirPlan`, `marca`                                                                                    |
| M7  | Alteración detectada por la cadena                   | Botón real de la demo (`PantallaAuditoria.tsx:87-90`) y verificación SHA-256 real (`auditoria.ts:41-47`); la prueba automática hace lo mismo (`auditoria.test.ts:64`) | `clic('Verificar integridad')`, `clic('Simular manipulación')`, `clic('Verificar integridad')`, `marca`                      |
| M8  | HTTP 422 al intentar registrarse                     | Comprobado en producción el 7-dic (CLAUDE.md:294-300)                                                                                                                 | `mostrar` capa con la respuesta textual                                                                                      |
| M9  | 81 ataques, 0 llegan                                 | `PLAN_CONSTRUCCION.md:216-218`                                                                                                                                        | `contar(81)` en capa                                                                                                         |
| M10 | 240 usuarios, 0 errores, 1,2 s                       | `PRUEBA_CARGA_B44.md:231`                                                                                                                                             | `contar` y barras en capa; la barra ×10 en rojo (honestidad)                                                                 |
| M11 | 141 agentes, 67 validadores                          | `REGISTRO_AGENTES.md:12`, `:24`                                                                                                                                       | `contar(141)`, barras                                                                                                        |

Ideas descartadas por no ser verificables hoy: importar el Excel de control en vivo (necesita `soltar` con un archivo y el
archivo ficticio de `Escritorio/Demostracion/Archivos de prueba/`, fuera del repositorio; queda como **opcional** si la
pasada técnica comprueba que funciona, en el cap. 2 tras 2.4, +0:20); mostrar al backend respondiendo en vivo (no está
conectado a la 3.0; `RESUMEN_EJECUTIVO.md:29`).

---

## 5. Lo que se recortó y por qué (para el PDF)

| Recortado (de la fase 1)                                                                                             | Por qué                                                                                 | Dónde queda                                               |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Recorrido módulo por módulo (Directorio, Entes, Histórico, Cumplimiento, Cruces, Informe, Reportes, Actividad; 4:30) | No responde una pregunta clave de DATIC; es funcionalidad, no arquitectura ni seguridad | `docs/datic/FUNCIONALIDADES.md`; PDF del expediente       |
| Lista detallada de organismos (fiscales y disciplinarios)                                                            | Contexto que DATIC no necesita para decidir                                             | Diapositiva 2 de la presentación                          |
| Proyectar respuesta, aviso por WhatsApp y bitácora de notificaciones                                                 | Riesgo de clic en `wa.me` y no es de interés técnico                                    | `GUION_DEMO_DATIC.md` 3.2.4, 3.2.9-3.2.10                 |
| Devolver un hallazgo y su corrección (ida y vuelta)                                                                  | Repite el patrón «la base lo impide»; M5 lo muestra mejor en menos tiempo               | `MATRIZ_PERMISOS_PLANES.md`                               |
| Avances, verificación de metas y evaluación de la Contraloría                                                        | Cuarenta segundos más de flujo de negocio; DATIC lo lee en el PDF                       | `GUION_DEMO_DATIC.md` 4.3                                 |
| Secretario y Super administrador en planes                                                                           | Ya se ve el principio con el Despacho (M6)                                              | `MATRIZ_PERMISOS_ROLES.md`                                |
| Matriz de permisos en pantalla y Mi cuenta                                                                           | Pantallas estáticas; la matriz completa está en el expediente                           | `PantallaCuentas.tsx:691`; `MATRIZ_PERMISOS_ROLES.md`     |
| Detalle del backend (capas, lista blanca, pool, contenedor)                                                          | Una frase basta; el detalle es para la sesión de preguntas                              | `DISENO_BACKEND.md`; `ARQUITECTURA.md` §3.2 y §5          |
| Lista completa de pendientes (CSP, Ley 1581, 54 avisos de Supabase, pg_net)                                          | Se dicen de frente en el PDF y la presentación, no en la demo                           | `SEGURIDAD.md` §0, §9-§11; `LIMITACIONES_Y_PENDIENTES.md` |

---

## 6. Tabla de fuentes (cifras y afirmaciones técnicas de la voz)

| Afirmación                                                                                            | Fuente                                                                                                                       |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cinco perfiles                                                                                        | `supabase/01_schema.sql:49-50`; `datos/demo/index.ts:50-96`                                                                  |
| Enlace registra; admin, secretario y enlace cierran; escalan admin, alcalde, Control Interno y enlace | `frontend/src/features/requerimientos/comun.tsx:81-83`                                                                       |
| Fecha límite sin fines de semana ni festivos de Colombia                                              | `PantallaRequerimientos.tsx:358-362`; `dias-habiles.ts:52-82`                                                                |
| 1-dic-2026 + 15 hábiles = 23-dic-2026 (8-dic festivo)                                                 | Cálculo hecho en esta tarea con la misma regla (8-dic-2026 es martes); **por verificar en la app**                           |
| Cierre exige radicado ORFEO y PDF; huella SHA-256                                                     | `PantallaCarga.tsx:69`, `:73`, `:129`, `:148-150`                                                                            |
| Plan sin todo validado no se suscribe; mismo texto en la base                                         | `planes-oficio.ts:83-87`; `Oficio.tsx:169-182`; `supabase/40_suscribir_y_autovalidacion.sql:421`, `:485-486`                 |
| Control Interno no cambia la causa ni las acciones                                                    | `40_…sql:153`, `:208`, `:219`; `datos/demo/index.ts:336-356`                                                                 |
| Solo admin y Control Interno editan planes; el Despacho solo ve                                       | `frontend/src/dominio/planes.ts:712`                                                                                         |
| Auditoría encadenada SHA-256; detecta alteración y borrado                                            | `auditoria.ts:41-47`; `PantallaAuditoria.tsx:65-80`; `frontend/pruebas/auditoria.test.ts:64`, `:69`                          |
| Auditoría no editable ni borrable desde la aplicación                                                 | `SEGURIDAD.md:46`; `RESUMEN_EJECUTIVO.md:38-39`                                                                              |
| Código de 6 dígitos para el Super administrador; la base lo exige                                     | `PantallaIngreso.tsx:64`, `:152`; `supabase/27_admin_exige_codigo.sql:9-12`                                                  |
| Registro público cerrado; 422 `signup_disabled`                                                       | CLAUDE.md:294-300; `SEGURIDAD.md:75-78`                                                                                      |
| Cuenta nueva nace inactiva                                                                            | `supabase/45_cuentas_nuevas_inactivas.sql:113-126`                                                                           |
| PDF por dependencia (S-1); celular oculto en la auditoría nueva                                       | `SEGURIDAD.md:44`, `:52`                                                                                                     |
| Copia diaria, se conservan 14                                                                         | `PantallaConfiguracion.tsx:411`; `supabase/functions/respaldo/index.ts:40`; CLAUDE.md:101-104                                |
| React, TypeScript, PostgreSQL en Supabase; Python 3.12 y FastAPI                                      | `RESUMEN_EJECUTIVO.md:32-35`; `backend/pyproject.toml:5`, `:8`                                                               |
| 71 rutas, 87 operaciones                                                                              | Conteo con node sobre `backend/openapi.json` en 2505b7b (el expediente dice 70/86, `PRESENTACION_DATIC.md:79`: actualizarlo) |
| El backend actúa como el usuario (RLS intacta)                                                        | `backend/src/control_entes/core/contexto_bd.py:97`                                                                           |
| 81 ataques sembrados, ninguno llega a la base                                                         | `docs/backend/PLAN_CONSTRUCCION.md:216-218`                                                                                  |
| Meta 240 usuarios (3 × 80)                                                                            | CLAUDE.md:381; `PRUEBA_CARGA_B44.md:16-17`                                                                                   |
| 240 usuarios ×1: 0 de 20 556 con error, p95 peor 1,212 s                                              | `PRUEBA_CARGA_B44.md:231`, `:279-283`                                                                                        |
| ×10 no cumple; causa: política evaluada fila por fila                                                 | `PRUEBA_CARGA_B44.md:232`, `:286-310`                                                                                        |
| Prueba real con 80 usuarios contra la base de prueba no cumplió (antes de RS-1)                       | CLAUDE.md:414-418                                                                                                            |
| Interruptor por grupos, todo apagado si falla; 8 días hábiles                                         | `interruptor.ts:1-9`; `CONVIVENCIA_SIN_RIESGO.md:99`                                                                         |
| 141 agentes; 50 / 67 / 24                                                                             | `REGISTRO_AGENTES.md:12`, `:24`; `PRESENTACION_DATIC.md:108-109`                                                             |
| 4 comprobaciones obligatorias                                                                         | `CALIDAD_Y_PRUEBAS.md:173-174` (confirmación con cuenta administradora: por verificar, `:175-176`)                           |
| Plan gratuito sin garantía; SMTP apagado; decisiones de DATIC                                         | `RESUMEN_EJECUTIVO.md:28`, `:58-73`                                                                                          |

---

## 7. Por verificar y riesgos de la demo

### 7.1 Por verificar (antes de grabar; nada de esto entra en la voz sin confirmarse)

1. Que la fecha límite del ejemplo dé **23-dic-2026** en la app (frase 2.3) y que la validación del formulario acepte
   radicación 2026-12-01 (`validarNuevo`, `PantallaRequerimientos.tsx:246`).
2. Que `soltar` del motor adjunte un PDF a `input type=file` (M4 y la idea opcional del Excel). Si no, solo halo.
3. Que el enlace pueda dejar el hallazgo 1 listo para enviar con una sola acción (requisitos de `puedeEnviar` y la lista
   `falta`, `Formulacion.tsx:155-171`; reglas en `frontend/src/dominio/formulacion.ts`).
4. Que, tras validar los dos hallazgos, la ventana muestre la nota verde (3.8): el hallazgo 1 debe tener acción.
5. Que el Despacho llegue a `/planes` y vea el plan en formulación (3.9) y que no aparezca ningún botón de edición.
6. Que «Simular manipulación» encuentre al menos 2 eventos (`datos/demo/index.ts:703-704`): en ese punto ya hubo
   registro, cierre y validaciones, así que sí debería; comprobar en la pasada.
7. (Resuelto en el guion: la frase 4.5 ya no dice «treinta segundos»; solo lo que muestra la pantalla.)
8. Cifra de agentes: 141 validado; 155 sin validar (`REGISTRO_AGENTES.md:14-17`).
9. Resultado de la repetición de la prueba de carga con RS-1 y del script 49 (PR #149): si llegan antes del 11-dic con
   validación, actualizar 5.6-5.7 y su capa con la nueva fuente.
10. Que el texto «Aprobar y suscribir» siga así al construir (script 43 lo cambiará).
11. Duración real en dos pasadas (`PLAN_CONSTRUCCION_DEMO.md:49-51`).
12. Que las 4 comprobaciones sigan siendo obligatorias (confirmar con cuenta administradora, `CALIDAD_Y_PRUEBAS.md:175-176`).

### 7.2 Riesgos

| Riesgo                                                                                                                     | Control                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Selectores frágiles (textos de botones cambian con los PR de estos días: 43, bloque E)                                     | Construir desde `main` el día anterior; pasada sin voz con `window.TG_SILENCIO` (`PLAN_CONSTRUCCION_DEMO.md:52-54`)           |
| Correos `@cali.gov.co` ficticios visibles al cambiar de perfil (el ingreso de la demo los lista, `PantallaIngreso.tsx:14`) | Decisión H12 de Erika: se deja; la frase 0.3 dice que las cuentas son de ejemplo y la presentación lo explica (CLAUDE.md:179) |
| Recargar la página a mitad de la demo borra lo hecho en memoria                                                            | No recargar; el motor cambia de perfil sin recargar (`PLAN_CONSTRUCCION_DEMO.md:82`)                                          |
| Clic accidental en WhatsApp                                                                                                | El guion no pasa por Directorio ni Expediente                                                                                 |
| Sin internet o sin Edge no hay voz Gonzalo                                                                                 | Plan B de `PLAN_CONSTRUCCION_DEMO.md:90` (portátil propio, MP4, guía de práctica)                                             |
| DATIC pregunta por lo que no está (CSP, Ley 1581, pg_net, carga ×10)                                                       | Respuestas en `SEGURIDAD.md` §0 y §9.5, `PRUEBA_CARGA_B44.md` §9; Erika lo dice de frente                                     |
| Mostrar algo como hecho cuando no lo está (cifrado del celular, backend conectado)                                         | La voz no lo afirma (cap. 4 y 5); va al PDF como pendiente                                                                    |
| Las capas de cifras quedan viejas si cambian el 9 o 10-dic                                                                 | Repasar la tabla del §6 contra `main` el 10-dic en la noche                                                                   |
