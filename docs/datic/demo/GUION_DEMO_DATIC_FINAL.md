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
  CLAUDE.md:179): **son ficticias** y la voz lo dice una vez (frase 1.11).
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

| Cap. | Tema                                      | Desde | Hasta | Duración   | Momentos que impresionan (segundo en que caen)                                                                                                                                                                                                                                                                                                     |
| ---- | ----------------------------------------- | ----- | ----- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | El por qué (cinemático)                   | 0:00  | 0:55  | 0:55       | Palabras e íconos; capítulo 0b «Por qué importa» (~0:30): el oficio en papel con su norma se transforma en el tablero                                                                                                                                                                                                                              |
| 1    | El problema, la idea y cómo funciona      | 0:40  | 2:20  | 1:40       | **M1 · ~1:25** el escudo abre la app y el Centro de mando reproduce la evolución · **M2 · ~2:00** cambio de perfil sin recargar                                                                                                                                                                                                                    |
| 2    | Un requerimiento de punta a punta         | 1:40  | 3:20  | 1:40       | **M3 · 2:10** la fecha límite salta el festivo del 8 de diciembre · **M4 · 2:50** cierre con huella SHA-256 del PDF                                                                                                                                                                                                                                |
| 3    | Planes de mejoramiento, perfil por perfil | 3:20  | 5:20  | 2:00       | **M5 · 4:20** suscribir con hallazgos sin validar: rechazado, mismo texto que la base · **M6 · 5:05** el Despacho abre el mismo plan y no tiene botones de cambio                                                                                                                                                                                  |
| 4    | Seguridad e integridad                    | 5:20  | 7:10  | 1:50       | **M7 · 5:50** se altera un registro y la cadena de auditoría lo detecta · **M8 · 6:45** registro cerrado: HTTP 422 en producción                                                                                                                                                                                                                   |
| 5    | Arquitectura en tres diagramas, y carga   |       |       | 1:35       | **M9** diagrama del frontend · **M10** diagrama del backend (hoy/mañana, cables que se encienden, escudos) · **M11** diagrama de la estructura · **M12** prueba real: 240 usuarios, 0 errores                                                                                                                                                      |
| 6    | Cómo se construyó                         |       |       | 0:45       | **M13** galería de los agentes que más pesaron; 141 agentes, dirección de Erika                                                                                                                                                                                                                                                                    |
| E    | Cómo se entrega                           |       |       | 0:20       | Versión liberada: lo que existe hoy y lo que es plan                                                                                                                                                                                                                                                                                               |
| 7    | Qué necesitamos de DATIC y cierre         |       |       | 0:50       | Cierre: el nombre de Erika en grande, último momento                                                                                                                                                                                                                                                                                               |
|      | **Total estimado**                        |       |       | **~12:00** | EN EL TOPE. Voz: 70 frases, 1010 palabras (~7,0 min a 145 por minuto) + acciones. Recortes del 8-dic noche para compensar diagramas, galería y entrega: 2.7 (y sus dos cambios de perfil), 4.6, 4.8, 4.9, 5.5, 6.5, 7.2 y 7.6 (fundidas), además de 0.3, 5.3, 5.5 y 6.3 de antes. **Se fija con la medición real** (registro de tiempos del motor) |

Si la medición real pasa de 12:00, se recorta en este orden: 2.4 (semáforo), 5.7b (volumen ×10, que queda en el expediente), 4.4 (la lámina de auditoría), 6.3 (tarjeta de rendimiento sin voz).

---

## 3. Guion por capítulos

Formato: **#** · **Voz** (lo que dice Gonzalo; ≤18 palabras) · **Pantalla / acción** (perfil, ruta y elemento, o «Capa»
cuando es un gráfico del motor) · **Fuente**.
Rutas: cada pantalla es `/#/<id>` (`Marco.tsx:238-298`). Cambio de perfil: función `entrar` del motor, que sale con
«Salir» (`Marco.tsx:191-193`) y entra con la cuenta ficticia **sin recargar** (`PLAN_CONSTRUCCION_DEMO.md:29-31`).

### Capítulos 0 y 1 · El por qué, el problema, la idea y cómo funciona (0:00-2:20)

> **Cambiado el 9-dic-2026** (pedidos de Erika): la voz vigente de este capítulo está en §4e y en `fuente/guion-datic.js`; la tabla de abajo es la del 8-dic.

**CAMBIO DE ERIKA (8-dic-2026, noche, por el coordinador)**: reemplaza los capítulos 0 y 1 anteriores. Apertura cinemática y
sobria: fondo oscuro, palabras al ritmo de la voz, íconos que entran uno a uno, diagrama «Antes» (ORFEO → Secretaría
Privada → Control Interno → Excel con filas que se desplazan y fechas que se ponen rojas) y una transición en la que el
escudo «abre» la app real en vivo (1.6). Hechos que Erika exige: el Excel lo llevaba Control Interno (no la Privada); el
seguimiento era aleatorio, cada 15 días o cada mes, por una persona con otras funciones; la Privada es Super administrador;
el seguimiento es de Control Interno; el plan es de la dependencia; **nunca «tiempo real»**.
**Capítulo 0b · Por qué importa (CAMBIO del 8-dic-2026, noche, por el coordinador)**: va después de la 0.2 y **reemplaza
la 0.3**. Frases verificadas por un agente abogado con fuentes oficiales; cada norma está en
[FUENTES_NORMATIVAS_DEMO.md](FUENTES_NORMATIVAS_DEMO.md). Visual: fondo oscuro; un oficio en papel con su hallazgo escrito;
abajo, un rótulo con la norma que cambia con cada frase; en la 0b.6 el papel se transforma en el tablero. **Qué no se dice**
(lista del abogado): REG-ORG-0066 como vigente;
«Control Interno aprueba»; «incumplir el plan genera responsabilidad fiscal» (exige daño patrimonial); «la ley obliga a
usar esta app»; «150 salarios mínimos» o cualquier multa del DL 403 art. 83; «todos los secretarios son ordenadores del gasto»; los arts. 78 a 82 del Decreto Ley 403 de 2020 (inexequibles, Sentencia C-209 de 2023); y la Ley 42 de 1993 arts. 99-104, revividos por esa sentencia (texto vigente por verificar). Ver FUENTES_NORMATIVAS_DEMO.md.

| #       | Voz                                                                                                                     | Pantalla / acción                                                                        | Fuente                                                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 0.1     | «Cada semana, la Alcaldía de Cali recibe preguntas de quienes la vigilan.»                                              | Lámina oscura; palabras que aparecen                                                     | Texto de Erika                                                                                 |
| 0.2     | «La Contraloría, la Procuraduría, la Personería. Cada pregunta trae un plazo.»                                          | Íconos uno a uno; «Ejemplo: plazo de 15 días hábiles»                                    | `PRESENTACION_DATIC.md:22-23`                                                                  |
| ~~0.3~~ | ~~«Y un plazo perdido…»~~ **QUITADA** (la reemplaza el capítulo 0b)                                                     | —                                                                                        | —                                                                                              |
| 0b.1    | «La Alcaldía avanza en su transformación digital, y este proceso es de los que más importan.»                           | Lámina oscura; aparece el oficio en papel; rótulo «Transformación digital»               | FUENTES_NORMATIVAS_DEMO.md (0b.1)                                                              |
| 0b.2    | «El alcalde dirige el gasto y la contratación con sus secretarios; responder bien a los controles protege esa gestión.» | Rótulo «Ordenación del gasto y delegación»                                               | FUENTES_NORMATIVAS_DEMO.md (0b.2)                                                              |
| 0b.3    | «Cada hallazgo tiene un responsable: la dependencia que gestiona esos recursos debe corregirlo.»                        | Rótulo «Responde quien gestiona los recursos»                                            | FUENTES_NORMATIVAS_DEMO.md (0b.3)                                                              |
| 0b.4    | «No responder a tiempo a un organismo de control no es un descuido: puede ser una falta disciplinaria.»                 | El oficio pasa a «Plazo vencido» (rojo); rótulo «Puede ser una falta disciplinaria»      | FUENTES_NORMATIVAS_DEMO.md (0b.4; CORREGIDA 8-dic noche, sin el DL 403)                        |
| 0b.5    | «Y la Contraloría califica si el plan de mejoramiento corrigió de verdad la causa del hallazgo.»                        | Rótulo «La Contraloría califica la efectividad del plan»                                 | FUENTES_NORMATIVAS_DEMO.md (0b.5; CORREGIDA 8-dic noche, sin el DL 403)                        |
| 0b.6    | «Por eso este proceso debía pasar del oficio en papel a una realidad que se ve en segundos.»                            | Flecha y tablero: el papel se transforma en la pantalla                                  | FUENTES_NORMATIVAS_DEMO.md (0b.6)                                                              |
| 0.4     | «Esta es la historia de cómo dejamos de perseguir los plazos y empezamos a verlos venir.»                               | Aparece «Control de Entes»                                                               | Texto de Erika                                                                                 |
| 1.1     | «Antes, cada solicitud llegaba por ORFEO y la Secretaría Privada la pasaba a Control Interno.»                          | Diagrama «Antes» animado                                                                 | `PRESENTACION_DATIC.md:31-32` (según Erika)                                                    |
| 1.2     | «Allí, una persona con otras funciones revisaba el Excel por muestreo, cada quince días o cada mes.»                    | Hoja ilustrativa (datos de ejemplo) con filas que ruedan; fechas en rojo                 | `RESUMEN_EJECUTIVO.md:9-10`                                                                    |
| ~~1.3~~ | **RECORTADA (revisión del público, 8-dic noche)**: unida a la 1.2 para que la app aparezca antes                        | —                                                                                        | —                                                                                              |
| 1.4     | «Y la pregunta de cada lunes: ¿qué vence esta semana, y quién debe responder?»                                          | La pregunta en grande                                                                    | Texto de Erika                                                                                 |
| ~~1.5~~ | **RECORTADA (revisión del público, 8-dic noche)**: unida a la 1.2 para que la app aparezca antes                        | —                                                                                        | —                                                                                              |
| 1.6     | «Por eso nació Control de Entes: un tablero que responde esa pregunta apenas se abre.»                                  | **M1** El escudo abre la app en `/mando` (Super administrador); «Reproducir» 5 s y pausa | `PantallaMando.tsx:323-324`                                                                    |
| 1.7     | «Cada caso tiene responsable, fecha límite en días hábiles, semáforo, soporte y auditoría.»                             | Lámina de vidrio «Ahora» sobre la app                                                    | `RESUMEN_EJECUTIVO.md:11-12`                                                                   |
| 1.8     | «Los datos llegan del Excel que se alimenta desde ORFEO; se puede cargar cada semana.»                                  | `/config`; halo en «Cargar Excel de control»                                             | `PantallaConfiguracion.tsx:305`; `VentanaExcel.tsx:179`; `PRESENTACION_DATIC.md` diapositiva 3 |
| 1.9     | «Control de Entes no reemplaza a ORFEO: lo complementa. ORFEO tramita; aquí se vigilan los plazos.»                     | Lámina de vidrio ORFEO / Control de Entes                                                | Texto de Erika                                                                                 |
| 1.10    | «También lleva los planes de mejoramiento con la Contraloría de Cali y la General de la República.»                     | Lámina de las dos contralorías (PM_01; Formularios 14 y 14.1)                            | `RESUMEN_EJECUTIVO.md:9-10`; `PRESENTACION_DATIC.md:23`                                        |
| 1.11    | «Usamos datos de ejemplo, sin conexión a la base; en la app real, la base aplica cada regla.»                           | Halo en el aviso de demostración                                                         | `Marco.tsx:229`; H12                                                                           |
| 1.12    | «Hay cinco perfiles, y cada uno ve solo lo que le corresponde.»                                                         | Halo en el menú completo                                                                 | `supabase/01_schema.sql:49-50`; `dominio/menu.ts:84-91`                                        |
| 1.13    | «El Despacho y Control Interno ven toda la Administración; una secretaría, solo lo suyo.»                               | Lámina de vidrio con los dos grupos                                                      | `dominio/menu.ts:23-24`, `:84-91`                                                              |
| 1.14    | «Miren el mismo sistema con los ojos del enlace de la Secretaría de Salud.»                                             | **M2** Cambio de perfil a Enlace sin recargar; halo en el menú reducido                  | `datos/demo/index.ts:89-95`; `dominio/menu.ts:26-81`                                           |
| 1.15    | «Solo ve su dependencia. Y eso no lo decide la pantalla: lo decide la base de datos.»                                   | Halo en el nombre de la dependencia                                                      | `PantallaExpediente.tsx:228`; `SEGURIDAD.md:43`                                                |
| 1.16    | «Control Interno no registra ni cierra requerimientos: los vigila. En los planes, hace el seguimiento.»                 | Lámina de vidrio con el papel de Control Interno                                         | `requerimientos/comun.tsx:81-83`; `supabase/40_…sql:153`, `:208`                               |

### Capítulo 2 · Un requerimiento de punta a punta (1:40-3:20)

| #       | Voz                                                                                                                                                                            | Pantalla / acción                                                                                                                             | Fuente                                                                                                                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 2.1     | «Llega un oficio de un organismo de control. El enlace lo registra.»                                                                                                           | Enlace · `/requerimientos`; `clic` en «Nuevo»; `escribir` el radicado ficticio                                                                | Botón `frontend/src/features/requerimientos/PantallaRequerimientos.tsx:438-439`; campo `:284`; quién registra `comun.tsx:81` |
| 2.2     | «Radicado el primero de diciembre, con quince días hábiles para responder.»                                                                                                    | `campo` fecha de radicación = 2026-12-01; `escribir` 15 en «Término para responder (días hábiles)»                                            | `PantallaRequerimientos.tsx:342-353`                                                                                         |
| 2.3     | «La fecha límite se calcula sola: sin fines de semana y sin el festivo del ocho de diciembre.»                                                                                 | **M3 (2:10)** halo en «Fecha límite de respuesta»: debe mostrar **23-dic-2026** (calculado en esta tarea; por verificar en la pasada técnica) | `PantallaRequerimientos.tsx:240-243`, `:358-362`; `frontend/src/dominio/dias-habiles.ts:52-66`, `:69-82`                     |
| 2.4     | «Cada caso entra al semáforo, por ente de control, con sus próximos vencimientos.»                                                                                             | Guardar; `navegar` a `/tablero`; halo en las dos tarjetas                                                                                     | `frontend/src/features/requerimientos/PantallaTablero.tsx:48`, `:75`                                                         |
| 2.5     | «Para cerrarlo se exige el radicado de salida de ORFEO y el PDF de soporte.»                                                                                                   | `/carga`; elegir el requerimiento; `escribir` radicado ficticio; halo en «Soporte PDF»                                                        | `frontend/src/features/requerimientos/PantallaCarga.tsx:69`, `:129`, `:148-150`                                              |
| 2.6     | «Del PDF se guarda su huella digital: con ella se prueba después que el soporte no cambió.»                                                                                    | **M4 (2:50)** halo en «se calcula su huella SHA-256»; si el motor adjunta el PDF ficticio, mostrar el aviso «cerrado · huella …»              | `PantallaCarga.tsx:73`, `:150` (adjuntar archivo: por verificar con `soltar`, ver §4)                                        |
| ~~2.7~~ | **RECORTADA (8-dic, noche)**: ahorra dos cambios de perfil para dar tiempo a los diagramas (era la primera del orden de recorte); selector que usaba `PantallaAlertas.tsx:104` | —                                                                                                                                             | —                                                                                                                            |

### Capítulo 3 · Planes de mejoramiento, perfil por perfil (3:20-5:20)

Plan de la semilla «Actuación especial de fiscalización a la contratación en salud (DATOS DE EJEMPLO)», en formulación,
de la Secretaría de Salud (dependencia 21): hallazgo 1 en borrador, hallazgo 2 ya enviado a Control Interno por el
secretario (`frontend/src/datos/demo/planes-semilla.ts:252`, `:261`, `:270-280`, `:308-310`).

| #   | Voz                                                                                                                             | Pantalla / acción                                                                                                    | Fuente                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 | **CAMBIADA (8-dic)**: «La dependencia formula y cumple su plan; Control Interno hace el seguimiento, sin aprobar ni refrendar.» | Lámina con esa frase                                                                                                 | FUENTES*NORMATIVAS_DEMO.md (planes); `supabase/40*…sql:153`, `:208`                                                                                             |
| 3.2 | «El enlace ve lo que le toca hacer y formula el hallazgo uno.»                                                                  | `entrar` como Enlace · `/planes`; halo en «Lo que le toca hacer»; `clic` en «Formular»                               | `frontend/src/features/planes/PantallaPlanes.tsx:1038`, `:1087`                                                                                                 |
| 3.3 | «Analiza la causa con los cinco porqués y escribe la causa raíz.»                                                               | «Análisis de causa»; `elegir` «5 porqués»; `escribir` causa raíz ficticia; guardar                                   | `frontend/src/features/planes/Formulacion.tsx:136-139`, `:282`, `:381`, `:392`                                                                                  |
| 3.4 | «Agrega su acción de mejora y la envía a Control Interno.»                                                                      | `clic` en «Acción»; llenar; guardar; `clic` en «Enviar a Control Interno»                                            | `Formulacion.tsx:150-153`, `:155-171`                                                                                                                           |
| 3.5 | **CAMBIADA (Erika, 8-dic noche)**: «Control Interno la recibe y revisa cada hallazgo: lo valida, o lo devuelve a la dependencia para que lo corrija.» | `entrar` como Control Interno; abrir el plan; halo en «Validar» y en «Devolver» (no se abre la ventana de suscripción) | `frontend/src/features/planes/Formulacion.tsx:172-196` (rama 43) |
| 3.6 | **CAMBIADA**: «Mientras falte un hallazgo por validar, el plan no puede darse por suscrito: lo impiden la pantalla y la base de datos.» | **M5** rótulo «La misma regla en la pantalla y en la base de datos»; halo en «Validar» | Regla `frontend/src/dominio/planes-oficio.ts:82-87`; base `supabase/40_…sql:421` |
| 3.7 | «Control Interno lee el análisis, solo para leerlo, y valida los dos hallazgos.» | «Ver análisis de causa»; cerrar; `clic` en «Validar» en cada hallazgo | `Formulacion.tsx:138`, `:172-186`; CI no cambia la causa: base `40:153`, demo `datos/demo/index.ts:349-356` |
| 3.8 | **CAMBIADA (Erika)**: «Todo validado: el plan vuelve a la dependencia, que lo imprime para la firma del secretario, ordenador del gasto, y del alcalde.» | Rótulo «Vuelve a la dependencia para la firma»; halo en la cabecera del plan (`.pm-head`) | Decisión de Erika del 8-dic-2026 (noche), recibida por el coordinador; el detalle lo rectifica el experto en Control Interno |
| 3.9 | «Y el Despacho del Alcalde consulta el mismo plan: lo ve todo, pero no cambia nada.» | **M6** `entrar` como Despacho · `/planes`; abrir el plan; halo en la barra (`.pm-top`); rótulo «El Despacho del Alcalde solo consulta: ve todo, no cambia nada» | `planes.ts:712` (solo admin y Control Interno editan); `PantallaPlanes.tsx:1554-1575` (rama 43) |

CORRECCIÓN DE ERIKA (8-dic-2026, noche): al validar Control Interno, el plan vuelve a la dependencia, que lo imprime y lo firman
el secretario (ordenador del gasto) y el alcalde. La demo ya NO abre la ventana «Registrar la suscripción» (registra un solo firmante y su diseño va a cambiar); no dice que Control Interno registre la firma ni que el Despacho firme o imprima. Control Interno no aprueba ni refrenda (Ley 87 de 1993, art. 12, parágrafo).

### Capítulo 4 · Seguridad e integridad (5:20-7:10)

| #       | Voz                                                                                                                                               | Pantalla / acción                                                                                                                    | Fuente                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| 4.1     | «Cada cambio queda en una auditoría encadenada: cada registro lleva la huella del anterior.»                                                      | `entrar` como Super administrador (con el código ficticio); `/auditoria`; `clic` en «Verificar integridad»; halo en «Cadena íntegra» | `PantallaAuditoria.tsx:65-80`, `:92-93`; `frontend/src/dominio/auditoria.ts:41-47`                                                |
| 4.2     | «Ahora alteramos a propósito un registro, como haría un intruso.»                                                                                 | `clic` en «Simular manipulación» (existe solo en la demostración)                                                                    | `PantallaAuditoria.tsx:38-43`, `:87-90`; `datos/demo/index.ts:702-707`                                                            |
| 4.3     | «Verificamos de nuevo: la cadena se rompe justo en el registro alterado.»                                                                         | **M7 (5:50)** `clic` en «Verificar integridad»; halo rojo en «Integridad comprometida… evento #2»                                    | `PantallaAuditoria.tsx:76-80`; prueba automática `frontend/pruebas/auditoria.test.ts:64`, `:69`                                   |
| 4.4     | «En la base real, esta auditoría no se puede editar ni borrar desde la aplicación.»                                                               | Capa                                                                                                                                 | `SEGURIDAD.md:46`; `RESUMEN_EJECUTIVO.md:38-39`                                                                                   |
| 4.5     | «El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora.»                                         | Repetición corta del ingreso: pantalla del código                                                                                    | `frontend/src/features/sesion/PantallaIngreso.tsx:64`, `:152`. etiqueta «Código de 6 dígitos de la app autenticadora»             |
| ~~4.6~~ | **RECORTADA (8-dic, noche)**: su idea pasa al rótulo de la 4.5 («Sin el código, la base no le reconoce el rol», `27_admin_exige_codigo.sql:9-12`) | —                                                                                                                                    | —                                                                                                                                 |
| 4.7     | «Nadie puede registrarse solo: el registro público está cerrado. Las cuentas se crean por invitación.»                                            | **M8 (6:45)** Capa con la evidencia real: «registro de prueba → HTTP 422 signup_disabled»                                            | CLAUDE.md:294-300; `SEGURIDAD.md:75-78`                                                                                           |
| ~~4.8~~ | **RECORTADA (8-dic, noche)**: pasa a la lámina de la 4.7 (cuenta nueva inactiva, scripts 45 y 48)                                                 | —                                                                                                                                    | —                                                                                                                                 |
| ~~4.9~~ | **RECORTADA (8-dic, noche)**: el hallazgo S-1 de los PDF se cuenta en la galería de agentes (6.2)                                                 | —                                                                                                                                    | —                                                                                                                                 |
| 4.10    | «Hay una copia completa todos los días, y se guardan las últimas catorce.»                                                                        | `/config`; halo en «Copias de seguridad»                                                                                             | `PantallaConfiguracion.tsx:409-411`; `supabase/functions/respaldo/index.ts:40`; primera copia diaria verificada CLAUDE.md:101-104 |

Lo que **no** se dice en la voz y va al PDF: cifrado del celular (script 42, aún no hecho; CLAUDE.md, «Cifrado del
celular»), Ley 1581 completa (estado «Parcial», `SEGURIDAD.md:52`), cabeceras y CSP (no implementado, `SEGURIDAD.md:48`
fila «Cabeceras y CSP»), los 54 avisos de Supabase (`SEGURIDAD.md:51`). Si DATIC pregunta, la respuesta está en
`SEGURIDAD.md` §10 y §11.

### Capítulo 5 · Arquitectura en tres diagramas, y carga (CAMBIO de Erika, 8-dic-2026, noche)

> **Cambiado el 9-dic-2026** (pedidos de Erika): la voz vigente de este capítulo está en §4e y en `fuente/guion-datic.js`; la tabla de abajo es la del 8-dic.

Tres diagramas que se arman pieza por pieza al ritmo de la voz, con cables que se encienden. **Cada pieza lleva la
etiqueta de su tecnología con la versión leída del repositorio** (tabla del §8); la voz nombra solo las principales.
Reemplazan las frases 5.1, 5.2, 5.4 (81 ataques: queda en el expediente) y 5.8 (el interruptor entra en el diagrama 2).

| #    | Voz                                                                                                                   | Pantalla / acción                                                                                                | Fuente                                                                                                                                                                  |
| ---- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5.1  | «Por dentro, la aplicación: React y TypeScript, publicada en GitHub Pages e instalable en el celular.»                | **M9 · Diagrama 1 (frontend)**: caja «Navegador · PWA» con sus tecnologías; cable; 7 grupos de módulos uno a uno | `frontend/package.json:26-51`; `vendor/web/LEEME.md:8`, `:10`; `dominio/menu.ts:26-80`                                                                                  |
| 5.1b | «Siete grupos de módulos; el menú cambia según el rol.»                                                               | Chips de los 5 roles; se elige «Enlace operativo» y se apagan Directorio, Seguridad y Sistema                    | `menu.ts:23-24`, `:56-80`; `dominio/roles.ts:8-14`                                                                                                                      |
| 5.2  | «Hoy, la aplicación habla directo con Supabase: base de datos, autenticación y archivos.»                             | **M10 · Diagrama 2 (backend)**: fila «Hoy» Navegador → Supabase; el cable se enciende                            | `RESUMEN_EJECUTIVO.md:24-35`; `01_schema.sql:11`; `21_programar_tareas_boveda.sql:25`                                                                                   |
| 5.3  | «Mañana, en el medio, nuestro backend en Python y FastAPI; se conecta por grupos, con un interruptor.»                | Fila «Mañana» Navegador → Backend propio (Render, Virginia) → Supabase; los 4 grupos del interruptor, apagados   | `backend/Dockerfile:10-41`; `backend/uv.lock`; CLAUDE.md del proyecto (Render, /salud/lista «base ok»); `interruptor.ts:2-9`, `:28`; `CONVIVENCIA_SIN_RIESGO.md:95-100` |
| 5.4  | «Cuatro candados: identidad verificada, permisos mínimos, límite de tamaño y auditoría encadenada.»                   | 4 escudos: token JWKS, rol ce_app con RLS, tope de cuerpo (413), auditoría encadenada                            | `core/auth_config.py:22`; `DISENO_BACKEND.md:145`, `:659`; `core/tope_cuerpo.py:9-11`                                                                                   |
| 5.6a | «Todo vive en un solo repositorio, y cada cambio se prueba automáticamente antes de aceptarse.»                       | **M11 · Diagrama 3 (estructura)**: carpetas del repositorio con sus herramientas                                 | `ls` del repositorio; 45 scripts `supabase/NN_*.sql`; 8 flujos en `.github/workflows/`; `frontend.yml:14`, `backend.yml:48`                                             |
| 5.6b | «La base tiene veintiséis tablas en producción, todas con permisos por fila, auditoría encadenada y copia diaria.»                 | Bloque de la base: 27 tablas con RLS, 4 dominios, copia diaria (14)                                              | `MODELO_DE_DATOS.md:36`; `supabase/huella_esquema.json`; `respaldo/index.ts:40`                                                                                         |
| 5.7a | «En la base de prueba en la nube aguantó doscientas cuarenta personas a la vez, respondiendo en menos de un segundo.» | **M12** prueba real en la nube (sin cambios desde la versión anterior)                                           | Runs del coordinador, **por verificar**                                                                                                                                 |
| 5.7b | «Con diez veces más datos al principio no cumplía. Encontramos las causas: una regla de permisos que se evaluaba fila por fila y un solo proceso del servidor. Las corregimos, y hoy cumple: doscientas cuarenta personas, en menos de un segundo.» | Barras ×10 · 240: «Antes · 1 proceso» p95 15,8 s (roja; 1 copia y 10 conexiones, PRUEBA_CARGA_B44.md:207-216) y «Después · 2 procesos + script 49» p95 0,55 s (verde; 2 procesos y 20 conexiones, con RS-1); dos causas corregidas; 0 errores del servidor en 21.258 peticiones; línea pequeña: «Con cien veces más datos todavía no cumple: siguiente tarea de rendimiento.» (corrida 48196552958: p95 6,5-10,2 s, 1.667 de 14.760 con 5xx) | `PRUEBA_CARGA_B44.md:232`; corrida 48195219361 de backend-carga.yml (main ccf4d49), leída por el coordinador el 8-dic-2026 |

### Capítulo 6 · Cómo se construyó: los agentes que más pesaron (CAMBIO de Erika, 8-dic-2026, noche)

> **Cambiado el 9-dic-2026** (pedidos de Erika): la voz vigente de este capítulo está en §4e y en `fuente/guion-datic.js`; la tabla de abajo es la del 8-dic.

Galería de 7 tarjetas (rol → lo que encontró o construyó → impacto con una cifra real, con su fuente en la tarjeta).
Se descartó la tarjeta del abogado de control fiscal: su hallazgo inicial (Ley 42 de 1993, art. 101 derogado) resultó incorrecto: la C-209 de 2023 lo revivió; además no está en el
repositorio fuera de esta rama (`FUENTES_NORMATIVAS_DEMO.md`).

| #   | Voz                                                                                                              | Pantalla / acción                                                                                                                                         | Fuente                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| 6.1 | «Los agentes que más pesaron: el auditor de DATIC, con cuarenta y dos hallazgos convertidos en tareas.»          | Tarjeta 1 · Auditor DATIC: AD-1 a AD-42; ej. 35 rutas sin tope → cerrado (PR #138)                                                                        | `AUDITORIA_DATIC.md:71`; `AUDITORIA_DATIC_BLOQUE_C.md:6`, `:46`, `:61`                                                                                |
| 6.2 | «El de seguridad halló el registro abierto y soportes visibles entre dependencias; se corrigieron el mismo día.» | Tarjeta 2 · Seguridad: S-2 y S-1; scripts 45, 46 y 47 el 7-dic                                                                                            | `SEGURIDAD.md:56`, `:64`; CLAUDE.md del proyecto (scripts 45-47)                                                                                      |
| 6.3 | «El de rendimiento bajó de treinta y seis a doce los viajes a la base por petición.»                             | Tarjeta 3 · Rendimiento: 36 → 12 viajes por petición (RS-1, PR #147)                                                                                      | `DISENO_BACKEND.md:2073`; `REVISION_SENIOR_8DIC.md:101`                                                                                               |
| 6.4 | «La matriz de permisos, la prueba de carga y el experto en Control Interno también cambiaron el rumbo.»          | Tarjetas 4 a 7: matriz (2 huecos → script 44), carga (2169 → 18 ms → script 49), Control Interno (no aprueba ni refrenda), validador (261 → 0 falsos 503) | `MATRIZ_PERMISOS_ROLES.md:283`, `:291`; `VALIDACION_B44.md:102`; `CONTROL_INTERNO_QUE_HACE.md:32-34`, `:65-66`; `VALIDACION_PR_139.md:54`, `:136-139` |
| 6.6 | «Ciento cuarenta y un agentes; ninguno se aprueba a sí mismo. La dirección y las decisiones de fondo fueron de Erika.»           | 141 agentes: 67 validan, 50 construyen, 24 analizan; «Dirección y decisiones: Erika Yovanna Torres Valencia»                                              | `REGISTRO_AGENTES.md:12`, `:22`, `:24`                                                                                                                |

### Cómo se entrega (NUEVO, pedido de Erika, 8-dic-2026, noche)

Seis tarjetas; lo que **existe hoy** se marca en verde y lo que es **plan** con borde punteado. La 7.6 (expediente) quedó
dentro de esta lámina.

| #    | Voz                                                                                                       | Pantalla / acción                                                                                                                                                    | Fuente                                                                                                                                    |
| ---- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 7.0a | «Al terminar las pruebas de aceptación, entregamos una versión liberada, con su etiqueta.»                | Tarjeta «Versión liberada con etiqueta» (plan)                                                                                                                       | Plan; hoy solo existe la etiqueta `v3.0-piloto` (`git tag`)                                                                               |
| 7.0b | «Contenedor, base versionada, aplicación y manuales, lista para instalar en la infraestructura de DATIC.» | Contenedor (Dockerfile, hoy), base versionada (45 scripts + 00, hoy), aplicación construida (hoy), manuales y expediente (hoy), transferencia de conocimiento (plan) | `backend/Dockerfile`; `supabase/00_instalar_todo.sql`; `INSTALACION_Y_MIGRACION.md`; `INSTALACION_SERVIDOR.md`; `GOBIERNO_Y_OPERACION.md` |

### Capítulo 7 · Qué necesitamos de DATIC y cierre

| #    | Voz                                                                                                                                                                         | Pantalla / acción                                                                  | Fuente                                                                                             |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 7.1  | «De DATIC necesitamos once decisiones; hoy, las cuatro urgentes. Primera: dónde vive la producción.»                                                                        | Lámina de las 4 decisiones; aparece la primera (la 7.2 quedó dentro de esta frase) | `RESUMEN_EJECUTIVO.md:28`, `:58-73`                                                                |
| 7.3  | «Segunda: dónde se instala el backend y quién lo monitorea.»                                                                                                                | Aparece la segunda                                                                 | `PRESENTACION_DATIC.md:135-136`                                                                    |
| 7.4  | «Tercera: el correo institucional para los avisos automáticos, hoy apagados.»                                                                                               | Aparece la tercera                                                                 | `RESUMEN_EJECUTIVO.md:58-73`                                                                       |
| 7.5  | «Cuarta: la revisión de seguridad y de datos personales, con un responsable técnico de DATIC.»                                                                              | Aparece la cuarta                                                                  | `PRESENTACION_DATIC.md:144`                                                                        |
| 7.7  | «Una idea, una funcionaria y un equipo de inteligencia artificial bajo su dirección.»                                                                                       | Pantalla final con el escudo y «Control de Entes»                                  | Pedido de Erika (8-dic): el cierre es de ella                                                      |
| 7.8a | «Control de Entes fue creada por Erika Yovanna Torres Valencia,»                                                                                                            | **Último momento**: pantalla limpia con su nombre en grande                        | Texto exacto del crédito (Erika, 8-dic-2026, con la corrección «Oficina de la Secretaría Privada») |
| 7.8b | «funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina de la Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.» | Aparece el resto del crédito. Nada después                                         | Ídem                                                                                               |

## 3b. Cambios por la revisión del público (PR #155, 8-dic-2026, noche; decisiones del coordinador)

- 5.7a con los datos verificados por el coordinador en GitHub Actions; barras proporcionales al p95 frente a la meta de 2 s y
  la nota «4 de 5 corridas cumplieron; una atípica, de 150 usuarios, en estudio». Sin «por verificar» en pantalla.
- Pies sin «CLAUDE.md», «según Erika» ni «por verificar»; letra mínima de 16 px en láminas, pies y rótulos.
- 3.5: rótulo «Este botón pasa a llamarse “Registrar la suscripción”»; 3.8: «…listo para que el alcalde lo firme.»
- 0b.1 y 0b.2 conservadas (pedido de Erika) y pulidas como fortaleza; 0b.3 nueva (REG-ORG-0073 de 2026, arts. 64-65).
- 1.11 (datos de ejemplo sin conexión a la base), lámina 4.4, 2.6, 7.1 (once decisiones, cuatro urgentes; opciones en
  palabras), remate de la 1.6 (cifras «sin respuesta registrada» y «por vencer en término», `PantallaMando.tsx:404-411`),
  rótulo comparativo de la 3.9 (`PantallaPlanes.tsx:1559-1574`), 5.4, 5.6a, 6.2, rótulo 1.12, portada «unos 12 minutos»,
  coma y punto del crédito en la pantalla final.
- 1.1-1.5 más cortas (1.3 y 1.5 unidas a la 1.2): unas 185 palabras antes de que se abra la app (≈ 1:17 de voz más las
  animaciones; meta ≤ 1:30, por medir).
- Respuestas para la sesión de preguntas: `PREGUNTAS_PREVISTAS_DATIC.md`.

## 4. Momentos que impresionan: cómo se implementan en el motor (todos reales)

> Renumerado el 8-dic-2026 (noche): M9 a M11 son ahora los tres diagramas del capítulo 5, M12 la prueba real en la nube
> (antes M10) y M13 la galería de agentes (antes M11, «141 agentes»). Los «81 ataques» (antes M9) quedan en el expediente.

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

## 4b. Recorte por ritmo (Erika, 8-dic-2026, noche: «la demo es muy lenta… se vuelve aburrido»)

Qué cambió (rama `feat/demo-datic-construccion`, commit 65359ff y siguiente):

- **Voz más rápida:** velocidad 1,2 en todas las voces (`motor.js`, `VEL`; se puede probar otra con `?vel=1.15` o
  `?vel=1.25`, entre 0,8 y 1,5). Cómo suena con Salome: **por verificar** en la pasada con voz de Erika.
- **Sin silencios muertos:** 200 ms entre frases (antes 300 ms más 350 ms al terminar la voz), sin pausa entre trozos, y
  las esperas de cada paso se cortan cuando la voz ya terminó (`A.espera`). En el escritorio la frase no se parte si cabe
  en 3 líneas; en el celular se sigue partiendo.
- **Frases más cortas:** 44 de 68 frases recortadas; de 1055 a 898 palabras. Se conservan sin cambio la apertura (0.1, 0.2),
  la 3.8 (texto exacto de Erika), el crédito final (7.8a y 7.8b) y los momentos fuertes (bloqueo H1, auditoría que se
  rompe, 240 usuarios, diagramas, agentes, entrega). Donde una corrección de contenido de la revisión DATIC chocaba con
  un recorte, ganó la corrección, dicha en corto (5.6b «veintiséis tablas en producción», 5.7b «las dos causas», 5.7a
  «usuarios simulados», 6.6 «la dirección y las decisiones de fondo fueron de Erika»).
- **Duración estimada con voz: 5:57** (antes de las correcciones finales). Método: pasada `?silencio=1` en Edge sin ventana a
  1366x768 que mide lo que tarda la acción de cada frase; por frase, máx(voz, acción) + transición + 200 ms; voz = palabras ×
  312 ms (375 ms a velocidad 1, `CONSTRUCCION_DEMO_DATIC.md` §3, entre 1,2) + 300 ms de arranque (suposición, **por
  verificar**). La duración real solo se sabe con la voz de Salome.

| Frase | Antes (palabras) | Después (palabras) |
| ----- | ---------------- | ------------------ |
| 0b.1 | La Alcaldía avanza en su transformación digital, y este proceso es de los que más importan. (16) | La Alcaldía avanza en su transformación digital, y este proceso es clave. (12) |
| 0b.4 | No responder a tiempo a un organismo de control no es un descuido: puede ser una falta disciplinaria. (18) | No responder a tiempo a un organismo de control puede ser una falta disciplinaria. (14) |
| 0b.5 | Y la Contraloría califica si el plan de mejoramiento corrigió de verdad la causa del hallazgo. (16) | Y la Contraloría califica si el plan corrigió de verdad la causa del hallazgo. (14) |
| 0b.6 | Por eso este proceso debía pasar del oficio en papel a una realidad que se ve en segundos. (18) | Por eso este proceso debía pasar del papel a una pantalla que responde en segundos. (15) |
| 0.4 | Esta es la historia de cómo dejamos de perseguir los plazos y empezamos a verlos venir. (16) | Así dejamos de perseguir los plazos y empezamos a verlos venir. (11) |
| 1.2 | Allí, una persona con otras funciones revisaba el Excel por muestreo, cada quince días o cada mes. (17) | Allí, una persona con otras funciones revisaba el Excel por muestreo. (11) |
| 1.4 | Y la pregunta de cada lunes: ¿qué vence esta semana, y quién debe responder? (14) | Y la pregunta de cada lunes: ¿qué vence esta semana, y quién responde? (13) |
| 1.6 | Por eso nació Control de Entes: un tablero que responde esa pregunta apenas se abre. (15) | Por eso nació Control de Entes: un tablero que responde esa pregunta al abrirlo. (14) |
| 1.8 | Los datos llegan del Excel que se alimenta desde ORFEO; se puede cargar cada semana. (15) | Los datos llegan del Excel de ORFEO, y se pueden cargar cada semana. (13) |
| 1.9 | Control de Entes no reemplaza a ORFEO: lo complementa. ORFEO tramita; aquí se vigilan los plazos. (16) | No reemplaza a ORFEO: ORFEO tramita; aquí se vigilan los plazos. (11) |
| 1.10 | También lleva los planes de mejoramiento con la Contraloría de Cali y la General de la República. (17) | También lleva los planes de mejoramiento con las contralorías de Cali y de la República. (15) |
| 1.11 | Usamos datos de ejemplo, sin conexión a la base; en la app real, la base aplica cada regla. (18) | Son datos de ejemplo; en la app real, la base aplica cada regla. (13) |
| 1.12 | Hay cinco perfiles, y cada uno ve solo lo que le corresponde. (12) | Hay cinco perfiles; cada uno ve solo lo suyo. (9) |
| 1.14 | Miren el mismo sistema con los ojos del enlace de la Secretaría de Salud. (14) | Así lo ve el enlace de la Secretaría de Salud. (10) |
| 1.15 | Solo ve su dependencia. Y eso no lo decide la pantalla: lo decide la base de datos. (17) | Solo ve su dependencia. Y no lo decide la pantalla: lo decide la base de datos. (16) |
| 1.16 | Control Interno no registra ni cierra requerimientos: los vigila. En los planes, hace el seguimiento. (15) | Control Interno no registra ni cierra requerimientos: los vigila. (9) |
| 2.2 | Radicado el primero de diciembre, con quince días hábiles para responder. (11) | Radicado el primero de diciembre, con quince días hábiles. (9) |
| 2.3 | La fecha límite se calcula sola: sin fines de semana y sin el festivo del ocho de diciembre. (18) | La fecha límite se calcula sola, sin fines de semana ni el festivo del ocho de diciembre. (17) |
| 2.4 | Cada caso entra al semáforo, por ente de control, con sus próximos vencimientos. (13) | Entra al semáforo con sus próximos vencimientos. (7) |
| 2.6 | Del PDF se guarda su huella digital: con ella se prueba después que el soporte no cambió. (17) | Del PDF se guarda su huella digital: prueba que el soporte no cambió. (13) |
| 3.2 | El enlace ve lo que le toca hacer y formula el hallazgo uno. (13) | El enlace formula el hallazgo uno. (6) |
| 3.3 | Analiza la causa con los cinco porqués y escribe la causa raíz. (12) | Analiza la causa con los cinco porqués. (7) |
| 3.5 | Control Interno la recibe y revisa cada hallazgo: lo valida, o lo devuelve a la dependencia para que lo corrija. (20) | Control Interno revisa cada hallazgo: lo valida o lo devuelve para corregirlo. (12) |
| 3.6 | Mientras falte un hallazgo por validar, el plan no puede darse por suscrito: lo impiden la pantalla y la base de datos. (22) | Sin todo validado, el plan no puede darse por suscrito: lo impiden la pantalla y la base de datos. (19) |
| 3.7 | Control Interno lee el análisis, solo para leerlo, y valida los dos hallazgos. (13) | Lee el análisis, sin cambiarlo, y valida los dos hallazgos. (10) |
| 3.9 | Y el Despacho del Alcalde consulta el mismo plan: lo ve todo, pero no cambia nada. (16) | El Despacho del Alcalde consulta el plan: lo ve todo, sin cambiar nada. (13) |
| 4.2 | Ahora alteramos a propósito un registro, como haría un intruso. (10) | Ahora alteramos un registro, como haría un intruso. (8) |
| 4.3 | Verificamos de nuevo: la cadena se rompe justo en el registro alterado. (12) | Verificamos: la cadena se rompe justo ahí. (7) |
| 4.4 | En la base real, esta auditoría no se puede editar ni borrar desde la aplicación. (15) | En la base real, esta auditoría no se puede editar ni borrar. (12) |
| 4.5 | El Super administrador entra con contraseña y un código de seis dígitos de su aplicación autenticadora. (16) | El Super administrador entra con contraseña y un código de seis dígitos. (12) |
| 4.7 | Nadie puede registrarse solo: el registro público está cerrado. Las cuentas se crean por invitación. (15) | Nadie se registra solo: las cuentas se crean por invitación. (10) |
| 4.10 | Hay una copia completa todos los días, y se guardan las últimas catorce. (13) | Hay una copia completa diaria, y se guardan las últimas catorce. (11) |
| 5.1 | Por dentro, la aplicación: React y TypeScript, publicada en GitHub Pages e instalable en el celular. (16) | Por dentro: React y TypeScript, publicada en GitHub Pages e instalable en el celular. (14) |
| 5.2 | Hoy, la aplicación habla directo con Supabase: base de datos, autenticación y archivos. (13) | Hoy, la aplicación habla directo con Supabase. (7) |
| 5.6a | Todo vive en un solo repositorio, y cada cambio se prueba automáticamente antes de aceptarse. (15) | Todo vive en un repositorio, y cada cambio se prueba solo antes de aceptarse. (14) |
| 5.6b | La base tiene veintiséis tablas en producción, todas con permisos por fila, auditoría encadenada y copia diaria. (17) | Veintiséis tablas en producción, todas con permisos por fila, auditoría y copia diaria. (13) |
| 5.7a | En la base de prueba en la nube aguantó doscientas cuarenta personas a la vez, respondiendo en menos de un segundo. (21) | En la base de prueba en la nube aguantó doscientos cuarenta usuarios simulados a la vez, en menos de un segundo. (20) |
| 5.7b | Con diez veces más datos al principio no cumplía. Encontramos las causas: una regla de permisos que se evaluaba fila por fila y un solo proceso del servidor. Las corregimos, y hoy cumple: doscientas cuarenta personas, en menos de un segundo. (41) | Con diez veces más datos al principio no cumplía. Corregimos las dos causas, una regla de permisos fila por fila y un solo proceso del servidor, y hoy cumple. (29) |
| 6.2 | El de seguridad halló el registro abierto y soportes visibles entre dependencias; se corrigieron el mismo día. (17) | El de seguridad halló el registro abierto y soportes visibles entre dependencias: corregido el mismo día. (16) |
| 6.4 | La matriz de permisos, la prueba de carga y el experto en Control Interno también cambiaron el rumbo. (18) | La matriz de permisos y el experto en Control Interno también cambiaron el rumbo. (14) |
| 7.0a | Al terminar las pruebas de aceptación, entregamos una versión liberada, con su etiqueta. (13) | Al terminar las pruebas de aceptación, entregamos una versión liberada. (10) |
| 7.0b | Contenedor, base versionada, aplicación y manuales, lista para instalar en la infraestructura de DATIC. (14) | Contenedor, base versionada, aplicación y manuales, lista para la infraestructura de DATIC. (12) |
| 7.1 | De DATIC necesitamos once decisiones; hoy, las cuatro urgentes. Primera: dónde vive la producción. (14) | De DATIC necesitamos once decisiones; cuatro urgentes. Primera: dónde vive la producción. (12) |
| 7.5 | Cuarta: la revisión de seguridad y de datos personales, con un responsable técnico de DATIC. (15) | Cuarta: la revisión de seguridad y datos personales, con un responsable de DATIC. (13) |

### 4c. Ritmo visual (Erika, 8-dic-2026, noche: «me gusta el contenido, no cómo se presenta: muy monótona»)

Se aplicaron el informe del espectador (`REVISION_RITMO_ESPECTADOR.md`) y la revisión DATIC de la pasada con voz
(`REVISION_DATIC_PASADA_CON_VOZ.md`). Ninguna cifra cambió; el crédito (7.8a y 7.8b) y la 3.8 conservan su texto exacto.
Ninguna frase dice «tiempo real». Quedan 64 frases y 893 palabras.

**Orden y frases**
- La demo abre con la pregunta del lunes (1.4), en grande y sin caja de subtítulos. Tres fechas de ejemplo se ponen rojas.
- Frases fundidas en una:
  - 0.1 + 0.2: los organismos aparecen al nombrarlos y el plazo late.
  - 0b.1 se dice dentro de la 0b.6.
  - 1.9 + 1.10: ORFEO → Control de Entes, y debajo las dos contralorías.
  - 1.12 + 1.13: cinco perfiles que se separan en dos grupos.
  - 7.0a + 7.0b.
- La 5.7b se partió en dos: 5.7b muestra solo la barra roja y 5.7c la verde, con las dos causas.
- La 0.4 pasó al cierre: muestra el Centro de mando y luego la marca.
- Textos nuevos:
  - 2.4 recupera «por ente de control».
  - 3.3 recupera «y escribe la causa raíz».
  - 4.5 agrega «de su aplicación autenticadora». Fuente: `frontend/src/datos/contratos/index.ts:46` y `features/sesion/MiCuenta.tsx:171` (rama del 43).
  - 5.7a: «Base de prueba en la nube: doscientos cuarenta usuarios simulados a la vez…».
  - 6.1 a 6.3 quedan más cortas, sin cambiar las cifras.
  - 7.1: «Cuatro son urgentes».

**En pantalla**
- Bloque 0b: algo nuevo en cada frase. Cae un sello de ordenación del gasto, aparece la etiqueta del responsable, el oficio vencido se sacude y se llena el medidor de efectividad (ilustrativo, sin cifra).
- 3.1: dos columnas, con «Aprueba» y «Refrenda» tachadas.
- 3.6: pantalla partida con el mismo mensaje en la pantalla y en la base. Fuente: `dominio/planes-oficio.ts:85-86` y `supabase/40_suscribir_y_autovalidacion.sql:421`, copiado de la rama del 43, fe1d99c.
- 4.7: la consola se teclea línea por línea.
- 5.4: cada candado aparece con su palabra y al final brillan los cuatro.
- 5.7a: el «240» solo y grande como clímax; después vienen las tarjetas.
- 6.1 a 6.4, 7.0 y 7.1 a 7.5: las tarjetas aparecen todas desde el principio, atenuadas, y se encienden al nombrarlas. En la 7.1, de once puntos se encienden cuatro en dorado.

**Tiempos** (en `motor.js`)
- Escritura: los textos de más de 30 letras van a 11 ms por letra; los radicados y códigos siguen a 32 ms.
- Cursor: 280-500 ms (antes 450-900 ms).
- Esperas: menos tiempo fijo en clics, navegación e ingreso.
- Cortinas: mínimo de 900 ms y salida de 300 ms.
- Pausas:
  - 180 ms entre frases y 650 ms al cambiar de capítulo.
  - Tres respiros a propósito: 1.6 (1 s), 4.3 (0,8 s, con la cadena rota que late) y 5.7c (0,6 s).
  - En la 1.6, «Reproducir» queda a la vista 2,3 s fijos.

**Crédito ágil** (Erika: «que sea rápido, no tan pausado»)
- Sin caja de subtítulos.
- Las tres partes de la 7.8b aparecen seguidas, con 0,45 s entre una y otra.
- La pantalla final («Al servicio…») aparece en 0,3 s (antes 1,6 s).
- Si la página tiene una dirección de salida al terminar la demo, el salto ocurre a los 0,8 s.
- El texto no cambió.

**Duración estimada con voz: 6:27** (dentro de la meta de 6:00-6:45). Está **por verificar** con Salome.
- Calibración: en la pasada real con voz a 1,0 (`pasada_final`) las frases sin acción (0b.3, 0b.4, 6.2, 6.3, 7.3 y 7.4) dieron unos 444 ms por palabra. A 1,2 serían unos 370 ms, suponiendo que la velocidad escala en proporción (por verificar).
- Con 312 ms por palabra la estimación da 5:39; con 400 ms, 6:51.
- Método: pasada `?silencio=1` a 1366x768. Por frase, máx(voz, acción) + transición + 200 ms, con 300 ms de arranque por frase.

### 4d. Revisión de tres miradas (9-dic-2026: ingeniero de DATIC, espectador de otra secretaría y experto en Control Interno)

Revisión independiente en la rama `docs/revision-demo-tres-miradas` (`REVISION_TRES_MIRADAS.md`, sobre el commit 45904ab).
Erika vio la demo cortada: su portátil es 1920x1080 al 150 %, es decir, 1280x600 visibles con el navegador abierto.

| # | Corrección | Dónde (`fuente/`) | Voz |
|---|---|---|---|
| 1 | Pantallas de poco alto (`min-width:761px` y `max-height:760px`): en el diagrama 2 se ocultan las versiones (`.tec`); la lámina de entrega, los títulos y las entradas son más compactos. Rótulo superior: 11→13 px y 15→16 px | `datic.css` (bloque «Revisión de tres miradas»), `extra.css:132-133` | no |
| 2 | La 3.6 pasa a ir DESPUÉS de la 3.8: «Con las dos firmas, Control Interno registra la suscripción; sin todo validado, la pantalla y la base de datos lo impiden.» Título: «Sin todo validado, no se registra la suscripción» | `guion-datic.js` | sí (+2 palabras) |
| 3 | 3.8: «…que lo imprime en el formato de la Contraloría y consigue dos firmas: la del secretario y la del alcalde.» Lámina nueva: hoja del PM_01 con dos firmas, una bajo otra, y la nota de la CGR (SIRECI, sin papel). Se quitó «ordenador del gasto» de la voz: el decreto de delegación de Cali está por verificar | `guion-datic.js`, `datic.css` (`.pm01`) | sí (+6) |
| 4 | 0b.6: «…este proceso pasó del papel a una pantalla.» (la lámina ya dice «En segundos») | `guion-datic.js` | sí (−5) |
| 5 | Lámina 3.1 con tres tarjetas: la dependencia formula, cumple, reporta los avances, imprime y consigue las firmas; Control Interno valida o devuelve, revisa los avances y registra la suscripción y las prórrogas que concede la Contraloría; el Super administrador es respaldo técnico (no formula, no reporta avances, nunca valida lo que él mismo envió; `40_suscribir_y_autovalidacion.sql:338-341`) | `guion-datic.js` | no |
| 6 | Lámina 1.9: CGR «Planes · se registran en SIRECI (sin formato en papel).» | `guion-datic.js` | no |
| 7 | Rótulo de la 3.9: «Solo consulta: la firma la trae la dependencia». La marca sigue en la barra sin botones de edición, no en la cabecera con la fecha de suscripción de los datos de ejemplo (esa fecha la corrige el coordinador en otro PR, `planes-semilla.ts:260-261`) | `guion-datic.js` | no |
| 8 | 1.11: «…la base de datos aplica los permisos.»; 4.1: «Cada cambio de datos…»; 5.6b: «…todas con permisos por fila, y una copia completa diaria.» (en el repositorio hay 21 disparadores de auditoría para 27 tablas; no todas se auditan); 5.7a: «…muy por debajo de la meta de dos segundos.» (la lámina muestra 1,07 s para 80 usuarios) | `guion-datic.js` | sí (+7) |
| 9 | «Enlace» y «Secretario(a)» explicados en la lámina 1.12; «p95» explicado en la tarjeta de la 5.7a («95 de cada 100 respuestas»); «suscripción» llega pegada a «las dos firmas» | `guion-datic.js`, `datic.css` | no |
| 10 | Comentario de la revisión de Control Interno corregido (antes decía «Control Interno no registra la firma») | `guion-datic.js` | no |
| 11 | Rótulo de la 4.5 acortado: «Sin el código, la base no le da el rol» | `guion-datic.js` | no |
| 12 | «OFICIO» del papel y título de la base a 16 px | `datic.css` | no |
| 13 | Respuestas listas para DATIC: «identidad verificada» en Render (modo `apagado`) y dónde corrió la prueba de 240 | `PREGUNTAS_PREVISTAS_DATIC.md` (14 y 15) | no |
| 14 | Motor: al cambiar de perfil, la lámina anterior se retira detrás de la cortina (la 3.6 ya no reaparece al entrar el Despacho) | `motor.js` | no |

No se cambió: ninguna cifra, el crédito (7.7-7.8b), los datos de la app. No se usa «tiempo real». Balance de voz: +10 palabras
(unos 4 s a 370 ms por palabra): la duración estimada pasa de 6:27 a unas 6:31 (**por verificar** con Salome).

**Medición sin voz tras las correcciones (9-dic-2026, armado de prueba 558f0166…, herramienta del revisor `medir_rev3.mjs`, un solo Edge a la vez y cerrado al terminar cada tamaño):**

| Tamaño | Frases | FIN | Faltas | Excepciones | Lámina debajo del subtítulo | Lo último que apareció, tapado | Fuera de pantalla |
|---|---|---|---|---|---|---|---|
| 1280x600 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1280x720 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1366x657 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1536x730 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 1920x960 | 64 | sí | 0 | 0 | 0 | 0 | 0 |
| 390x844 (iPhone) | 64 | sí | 0 | 0 | ver nota | 0 | 0 |

Quedan solo avisos que no tapan nada: la palabra pequeña del rótulo en 13 px (la herramienta marca bajo 14 px; el revisor propuso 13), las barras de desplazamiento propias de la app (menú y ventana «Nuevo requerimiento», que la demo no cambia) y la portada con desplazamiento en 1280x600. En el iPhone, las láminas largas del capítulo 5, 6 y 7.0 se desplazan dentro de su panel (diseño de §8 de CONSTRUCCION): la herramienta del revisor las cuenta como «más altas que la pantalla», pero lo último que aparece siempre queda a la vista. La herramienta del constructor (`dispositivos.mjs`) en el iPhone dio 64 frases, 0 faltas, 0 excepciones y 1 aviso intermitente: en la 1.6 el resaltado de «8 por vencer» se midió bajo el subtítulo durante la animación (en la captura se ve a la vista; la 1.6 no cambió en esta ronda y la otra herramienta, con el mismo armado, no lo marcó). **Por verificar** en el portátil de Erika con F11 y sin F11.

### 4e. Pedidos de Erika del 9-dic-2026 (servidor propio, cadena de controles, IA, hallazgos y ejemplo de secretaría)

Pedidos recibidos por el coordinador. Topes: el bloque «cómo está construida por dentro» (capítulos 5 y 6) crece como
máximo unos 40 s; la apertura (hallazgos y umbral) unos 10-20 s; el ejemplo de secretaría unos 3-4 s, aparte. Las fuentes
de la voz están en los comentarios de `fuente/guion-datic.js` junto a cada frase.

| #    | Voz (texto exacto)                                                                                                                                                                                       | Dónde                                    | Fuente principal                                                                                                                                                                  |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0.1b | «Todo hallazgo de la Contraloría es administrativo y va al plan de mejoramiento. Además, puede tener incidencia fiscal, disciplinaria, penal u otra. La aplicación registra esa incidencia y sus traslados.» | Apertura, después de la 0.1 (organismos) | `FUENTES_NORMATIVAS_DEMO.md` (Res. CGSC 24.043 de 2024 art. 2 par. único y art. 3; `13_planes_mejoramiento.sql:51-52`, `20_…sql:33-37`, `18_…sql:14-24`, `planes.ts:26-33`)        |
| 0.1c | «Si el plan obtiene menos de 80 puntos, la Contraloría de Cali debe solicitar un proceso sancionatorio. La aplicación calcula una calificación estimada para verlo a tiempo.»                                   | Apertura, después de la 0.1b             | `FUENTES_NORMATIVAS_DEMO.md` (Res. 24.043 art. 17; Ley 42 de 1993 arts. 99-104 y C-209 de 2023; `planes.ts:399`, `:431-443`; `PantallaPlanes.tsx:1245-1257`)                        |
| 1.14 | «Para ver cómo trabaja una secretaría, tomamos como ejemplo la Secretaría de Salud Pública. Así la ve su enlace.» (antes: «Así lo ve el enlace de la Secretaría de Salud.»)                                  | Inicio de «Con los ojos del enlace»      | Nombre en pantalla: `frontend/src/datos/demo/catalogos-semilla.ts:179-180` (dependencia 21 de la cuenta enlace.demo) y captura de la 1.15; rótulo «Enlace · Ejemplo: Secretaría de Salud Pública» también en el capítulo de planes |
| 5.3b | «Ya corre, provisional, en nuestro servidor en la nube: control-entes-backend-prueba, en Render, en Virginia, la región de la base.»                                                                     | Diagrama 2, después de la 5.3            | CLAUDE.md del proyecto:387, :458-464, :470; `docs/backend/SCRIPT_51.md:90`                                                                                                        |
| 5.3c | «Hoy está en preproducción, con la base de prueba; DATIC decide si sigue ahí o pasa a los servidores de la Alcaldía.»                                                                                    | Diagrama 2                               | CLAUDE.md:460-464 (variables de control-entes-prueba; la 3.0 no apunta al backend); decisión P-15 (CLAUDE.md, «DECISIÓN de Erika (8-dic-2026)»)                                     |
| 6.0a | «¿Por qué agentes? Para trabajar como un equipo completo, donde nadie se revisa a sí mismo.»                                                                                                              | Lámina nueva «cadena de controles»       | CLAUDE.md:22; `DOCUMENTO_DATIC.md:568-569`                                                                                                                                         |
| 6.0b | «Primero, un agente construye cada cambio en una rama aparte.»                                                                                                                                            | Tarjeta 1                                | CLAUDE.md:40-41, :549-551                                                                                                                                                          |
| 6.0c | «Otro agente, distinto, lo valida: repite las pruebas y daña el código a propósito.»                                                                                              | Tarjeta 2                                | CLAUDE.md:22; `VALIDACION_PR_161.md:25`, `:62-80` (13 mutaciones; 3 sobrevivían y el validador agregó la prueba); `VALIDACION_PR_162.md:61` (26/26)                                  |
| 6.0d | «GitHub corre las pruebas obligatorias: sin verde, no se une. Y un auditor tipo DATIC revisa cada bloque.»                                                                                                 | Tarjetas 3 y 4                           | CLAUDE.md:105-107 (pruebas, frontend UTC, frontend America/Bogota y backend-puerta), :551; CLAUDE.md:27-29; `AUDITORIA_DATIC_BLOQUE_C.md:61` (AD-42)                                  |
| 6.0e | «La base cambia primero en prueba y luego en producción. Y todo queda en GitHub.»                                                                                                                         | Tarjetas 5 y 6 y la regla                | CLAUDE.md:528, :533, :541; CLAUDE.md:40-44; `REGISTRO_AGENTES.md`                                                                                                                  |
| 6.0f | «Se desarrolló con inteligencia artificial, con Claude Code; pero al funcionar no la usa ni envía datos a servicios de IA.»                   | Lámina nueva «Para construir, no para funcionar» | `GOBIERNO_Y_OPERACION.md:290-292`; `PREGUNTAS_FRECUENTES_TI.md:257-263`; búsqueda en el código (abajo)                                                                   |
| 6.1  | «Algunos aportes: el auditor halló cuarenta y dos puntos, y los expertos en normas y en Control Interno cambiaron el rumbo.» (reúne las antiguas 6.1 a 6.4)             | Galería (sin cambios en las tarjetas)    | Las mismas de la galería (§3, capítulo 6)                                                                                                                                         |
| 6.6  | «Al nueve de diciembre, doscientos cuatro agentes. La dirección y las decisiones fueron de Erika.» | Lámina: 204 (conteo por validar) y el último corte validado (141: 67 validadores, 50 implementadores, 24 de análisis) | Conteo del constructor (abajo); `REGISTRO_AGENTES.md:12-17`, `:21-24`; CLAUDE.md:399 |
| 1.3d | «La Política de Gobierno Digital del Gobierno nacional pide a las entidades procesos digitales y automatizados. Así, el seguimiento dejó el Excel por muestreo y pasó a este tablero.» | Entre la 1.2 y la 1.6 | `FUENTES_NORMATIVAS_DEMO.md` (Decreto 767 de 2022); la 0b.6 pasa a «Por eso, este proceso pasó del papel a una pantalla.» |
| 3.6  | «Con las dos firmas, la dependencia carga el PDF firmado y Control Interno registra la suscripción; quien cargó el PDF no la registra. Sin todo validado, la pantalla y la base de datos lo impiden.» | Lámina «Regla en dos capas» con la nota del script 51 | `51_suscripcion_dos_firmas.sql:196-203`; `SCRIPT_51.md:9-10` |
| 3.10 | «El informe ejecutivo, el histórico y el cumplimiento por secretaría muestran cómo responde la Administración y qué sigue abierto, por dependencia. Así, al terminar el periodo, el empalme y el acta de informe de gestión parten de datos, y los pendientes pueden cerrarse antes.» | Despacho: /informe y /cumplimiento | `FUENTES_NORMATIVAS_DEMO.md` (Ley 951 de 2005) |
| 5.7c | «Dos causas: una regla de permisos fila por fila y un solo proceso del servidor. Corregidas, con diez veces los datos de hoy cumple; con cien veces todavía no, y ya trabajamos en ello.» | Diagrama de carga | CLAUDE.md, «B-44 VOLUMEN TRAS EL 49» (corridas 48195219361 y 48196552958) |

Además: 5.6a pasa a «Todo vive en un repositorio, con sus pruebas.» (la cadena del capítulo 6 ya explica cómo se prueba cada
cambio); salen las antiguas 6.2 a 6.4 (su contenido quedó en la 6.1). La caja «Backend propio» del diagrama 2 dice ahora
«Contenedor Docker en Render · control-entes-backend-prueba · Preproducción · Virginia» y se ilumina en la 5.3b.

**Búsqueda de IA en el código que corre** (constructor, 9-dic-2026, `origin/main` e0007f8):
`git grep -n -i -E "anthropic|claude|openai|inteligencia artificial" origin/main -- frontend/src src/js backend/src supabase`
da 9 líneas, todas comentarios que citan el archivo `CLAUDE.md` (p. ej. `backend/src/control_entes/core/auth_config.py:41`,
`supabase/37_rol_aplicacion.sql:19`); ninguna llamada a un servicio de IA. `frontend/package.json`, `package.json` y
`backend/pyproject.toml` no tienen librerías de IA (búsqueda de anthropic, openai, claude, langchain, gemini).

**Cifra de agentes (cambiada por indicación del coordinador: «si cuentas tú una cifra más reciente, usa esa»):** la demo dice
**204 al 9-dic-2026, 7:22 a. m.** Conteo del constructor con el método de `REGISTRO_AGENTES.md`: 205 archivos
`subagents/agent-*.meta.json` en la carpeta del proyecto en `~/.claude/projects/`; menos el excluido («Leer consolidado CNE
declaraciones», web-fetch, Haiku) = **204** (incluye a este agente; 197 general-purpose y 7 web-fetch del proyecto; 158 Opus,
39 Sonnet y 7 Haiku). **Por validar** (otro agente debe repetirlo) y **no coincide** con `PRESENTACION_DATIC.md:108`,
`DOCUMENTO_DATIC.md:571` y `PREGUNTAS_FRECUENTES_TI.md:263` (141, cuarto corte) ni con `REGISTRO_AGENTES.md:12-17` (155, sin
validar): hay que llevar el quinto corte a esos documentos. La lámina conserva el último corte validado (141 y su desglose).
Scripts: 47 numerados (01 a 51, sin 11, 35, 42 ni 50; `git ls-tree origin/main` e0007f8) en las láminas 5.6a y 7.0 (antes 45).
Tablas: 27 en el repositorio (`create table` en los scripts; `MODELO_DE_DATOS.md:36`) y 26 en producción, que no tiene
`pm_avisos` (script 24 no instalado a propósito, CLAUDE.md «Qué es la aplicación»).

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

| Afirmación                                                                                                                                                                  | Fuente                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cinco perfiles                                                                                                                                                              | `supabase/01_schema.sql:49-50`; `datos/demo/index.ts:50-96`                                                                                                    |
| Enlace registra; admin, secretario y enlace cierran; escalan admin, alcalde, Control Interno y enlace                                                                       | `frontend/src/features/requerimientos/comun.tsx:81-83`                                                                                                         |
| Fecha límite sin fines de semana ni festivos de Colombia                                                                                                                    | `PantallaRequerimientos.tsx:358-362`; `dias-habiles.ts:52-82`                                                                                                  |
| 1-dic-2026 + 15 hábiles = 23-dic-2026 (8-dic festivo)                                                                                                                       | Cálculo hecho en esta tarea con la misma regla (8-dic-2026 es martes); **por verificar en la app**                                                             |
| Cierre exige radicado ORFEO y PDF; huella SHA-256                                                                                                                           | `PantallaCarga.tsx:69`, `:73`, `:129`, `:148-150`                                                                                                              |
| Plan sin todo validado no se suscribe; mismo texto en la base                                                                                                               | `planes-oficio.ts:83-87`; `Oficio.tsx:169-182`; `supabase/40_suscribir_y_autovalidacion.sql:421`, `:485-486`                                                   |
| Control Interno no cambia la causa ni las acciones                                                                                                                          | `40_…sql:153`, `:208`, `:219`; `datos/demo/index.ts:336-356`                                                                                                   |
| Solo admin y Control Interno editan planes; el Despacho solo ve                                                                                                             | `frontend/src/dominio/planes.ts:712`                                                                                                                           |
| Auditoría encadenada SHA-256; detecta alteración y borrado                                                                                                                  | `auditoria.ts:41-47`; `PantallaAuditoria.tsx:65-80`; `frontend/pruebas/auditoria.test.ts:64`, `:69`                                                            |
| Auditoría no editable ni borrable desde la aplicación                                                                                                                       | `SEGURIDAD.md:46`; `RESUMEN_EJECUTIVO.md:38-39`                                                                                                                |
| Código de 6 dígitos para el Super administrador; la base lo exige                                                                                                           | `PantallaIngreso.tsx:64`, `:152`; `supabase/27_admin_exige_codigo.sql:9-12`                                                                                    |
| Registro público cerrado; 422 `signup_disabled`                                                                                                                             | CLAUDE.md:294-300; `SEGURIDAD.md:75-78`                                                                                                                        |
| Cuenta nueva nace inactiva                                                                                                                                                  | `supabase/45_cuentas_nuevas_inactivas.sql:113-126`                                                                                                             |
| PDF por dependencia (S-1); celular oculto en la auditoría nueva                                                                                                             | `SEGURIDAD.md:44`, `:52`                                                                                                                                       |
| Copia diaria, se conservan 14                                                                                                                                               | `PantallaConfiguracion.tsx:411`; `supabase/functions/respaldo/index.ts:40`; CLAUDE.md:101-104                                                                  |
| React, TypeScript, PostgreSQL en Supabase; Python 3.12 y FastAPI                                                                                                            | `RESUMEN_EJECUTIVO.md:32-35`; `backend/pyproject.toml:5`, `:8`                                                                                                 |
| 71 rutas, 87 operaciones                                                                                                                                                    | Conteo con node sobre `backend/openapi.json` en 2505b7b (el expediente dice 70/86, `PRESENTACION_DATIC.md:79`: actualizarlo)                                   |
| El backend actúa como el usuario (RLS intacta)                                                                                                                              | `backend/src/control_entes/core/contexto_bd.py:97`                                                                                                             |
| 81 ataques sembrados, ninguno llega a la base                                                                                                                               | `docs/backend/PLAN_CONSTRUCCION.md:216-218`                                                                                                                    |
| Meta 240 usuarios (3 × 80)                                                                                                                                                  | CLAUDE.md:381; `PRUEBA_CARGA_B44.md:16-17`                                                                                                                     |
| 240 usuarios ×1: 0 de 20 556 con error, p95 peor 1,212 s                                                                                                                    | `PRUEBA_CARGA_B44.md:231`, `:279-283`                                                                                                                          |
| Prueba REAL en la nube (frase 5.7a, antes 5.6): 240 usuarios p95 ≤ 0,26 s, 0 errores en 21.286; 80 p95 ≤ 1,07 s; 150 p95 ≤ 1,0 s; 1 de 5 corridas atípica                   | Dato del coordinador (8-dic-2026): runs 48166960293, 48163855876, 48169931808, 48168539343 y 48165457173 de GitHub Actions; **por verificar** por el validador |
| Capítulo 0b (transformación digital, ordenación del gasto, responsabilidad, sanción por no responder, hallazgo sin corregir) y 3.1 (Control Interno no aprueba ni refrenda) | [FUENTES_NORMATIVAS_DEMO.md](FUENTES_NORMATIVAS_DEMO.md), una fila por frase (agente abogado, 8-dic-2026)                                                      |
| ×10 antes del 49: p95 15,81 s (histórico); después del 49: p95 0,546 s, 0 respuestas 5xx en 21.258 peticiones, «Cumple el criterio: SÍ» | `PRUEBA_CARGA_B44.md:232`, `:286-310`; corrida 48195219361 (coordinador, 8-dic-2026) |
| Prueba real con 80 usuarios contra la base de prueba no cumplió (antes de RS-1)                                                                                             | CLAUDE.md:414-418                                                                                                                                              |
| Interruptor por grupos, todo apagado si falla; 8 días hábiles                                                                                                               | `interruptor.ts:1-9`; `CONVIVENCIA_SIN_RIESGO.md:99`                                                                                                           |
| 141 agentes; 50 / 67 / 24                                                                                                                                                   | `REGISTRO_AGENTES.md:12`, `:24`; `PRESENTACION_DATIC.md:108-109`                                                                                               |
| 4 comprobaciones obligatorias                                                                                                                                               | `CALIDAD_Y_PRUEBAS.md:173-174` (confirmación con cuenta administradora: por verificar, `:175-176`)                                                             |
| Plan gratuito sin garantía; SMTP apagado; decisiones de DATIC                                                                                                               | `RESUMEN_EJECUTIVO.md:28`, `:58-73`                                                                                                                            |

---

## 7. Por verificar y riesgos de la demo

### 7.1 Por verificar (antes de grabar; nada de esto entra en la voz sin confirmarse)

1. Que la fecha límite del ejemplo dé **23-dic-2026** en la app (frase 2.3) y que la validación del formulario acepte
   radicación 2026-12-01 (`validarNuevo`, `PantallaRequerimientos.tsx:246`).
2. Que `soltar` del motor adjunte un PDF a `input type=file` (M4 y la idea opcional del Excel). Si no, solo halo.
3. Que el enlace pueda dejar el hallazgo 1 listo para enviar con una sola acción (requisitos de `puedeEnviar` y la lista
   `falta`, `Formulacion.tsx:155-171`; reglas en `frontend/src/dominio/formulacion.ts`).
4. (Ya no aplica desde la corrección de Erika del 8-dic, noche: la 3.8 no abre la ventana de suscripción.)
5. Que el Despacho llegue a `/planes` y vea el plan en formulación (3.9) y que no aparezca ningún botón de edición.
6. Que «Simular manipulación» encuentre al menos 2 eventos (`datos/demo/index.ts:703-704`): en ese punto ya hubo
   registro, cierre y validaciones, así que sí debería; comprobar en la pasada.
7. (Resuelto en el guion: la frase 4.5 ya no dice «treinta segundos»; solo lo que muestra la pantalla.)
8. Cifra de agentes: 141 validado; 155 sin validar (`REGISTRO_AGENTES.md:14-17`).
9. Resuelto (8-dic-2026, noche): la carga ×10 con 240 usuarios tras el script 49 cumple (corrida 48195219361); 5.7b y
   su capa actualizadas con ese resultado.
10. Resuelto (8-dic-2026, noche): la demo se arma con la 3.0 de la rama feat/script-43-registrar-suscripcion (fe1d99c, PR #154):
    sin palabra «aprobar» en pantalla. Desde la corrección de Erika (8-dic, noche) la demo no abre la ventana «Registrar la
    suscripción» (un solo firmante; su diseño va a cambiar): 3.5-3.9 muestran la revisión de Control Interno y la consulta del Despacho.
11. Duración real en dos pasadas (`PLAN_CONSTRUCCION_DEMO.md:49-51`).
12. Que las 4 comprobaciones sigan siendo obligatorias (confirmar con cuenta administradora, `CALIDAD_Y_PRUEBAS.md:175-176`).

### 7.2 Riesgos

| Riesgo                                                                                                                     | Control                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Selectores frágiles (textos de botones cambian con los PR de estos días: 43, bloque E)                                     | Construir desde `main` el día anterior; pasada sin voz con `window.TG_SILENCIO` (`PLAN_CONSTRUCCION_DEMO.md:52-54`)            |
| Correos `@cali.gov.co` ficticios visibles al cambiar de perfil (el ingreso de la demo los lista, `PantallaIngreso.tsx:14`) | Decisión H12 de Erika: se deja; la frase 1.11 dice que las cuentas son de ejemplo y la presentación lo explica (CLAUDE.md:179) |
| Recargar la página a mitad de la demo borra lo hecho en memoria                                                            | No recargar; el motor cambia de perfil sin recargar (`PLAN_CONSTRUCCION_DEMO.md:82`)                                           |
| Clic accidental en WhatsApp                                                                                                | El guion no pasa por Directorio ni Expediente                                                                                  |
| Sin internet o sin Edge no hay voz Gonzalo                                                                                 | Plan B de `PLAN_CONSTRUCCION_DEMO.md:90` (portátil propio, MP4, guía de práctica)                                              |
| DATIC pregunta por lo que no está (CSP, Ley 1581, pg_net, carga ×10)                                                       | Respuestas en `SEGURIDAD.md` §0 y §9.5, `PRUEBA_CARGA_B44.md` §9; Erika lo dice de frente                                      |
| Mostrar algo como hecho cuando no lo está (cifrado del celular, backend conectado)                                         | La voz no lo afirma (cap. 4 y 5); va al PDF como pendiente                                                                     |
| Las capas de cifras quedan viejas si cambian el 9 o 10-dic                                                                 | Repasar la tabla del §6 contra `main` el 10-dic en la noche                                                                    |

## 8. Tecnologías por capa (versión y fuente)

Versiones leídas del repositorio en esta rama (main 2505b7b contenida) el 8-dic-2026. Van escritas en las etiquetas de
cada pieza de los diagramas; la voz nombra solo React, TypeScript, GitHub Pages, Python, FastAPI, Supabase y GitHub
Actions. **No se mencionan** Dependabot, npm audit, pip-audit ni Trivy: no hay `dependabot.yml` ni flujo con esas
herramientas en `.github/` de main (PR #84 sin unir).

| Capa                 | Tecnología                                                    | Versión                 | Fuente                                                              |
| -------------------- | ------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| Frontend             | React y React DOM                                             | 18.3.1                  | `frontend/package.json:28-29`                                       |
| Frontend             | TypeScript                                                    | 5.8.3                   | `frontend/package.json:47`                                          |
| Frontend             | Vite                                                          | 6.4.5                   | `frontend/package.json:49`                                          |
| Frontend             | vite-plugin-pwa (PWA)                                         | 2.0.0                   | `frontend/package.json:50`                                          |
| Frontend             | React Router                                                  | 7.18.5                  | `frontend/package.json:30`                                          |
| Frontend             | TanStack Query                                                | 5.80.7                  | `frontend/package.json:27`                                          |
| Frontend             | Cliente de Supabase (supabase-js)                             | 2.118.0                 | `frontend/package.json:26`                                          |
| Frontend             | SheetJS (xlsx)                                                | 0.20.3                  | `frontend/package.json:31`; `vendor/web/LEEME.md:8`                 |
| Frontend             | pdf.js (pdfjs-dist)                                           | 3.11.174                | `vendor/web/LEEME.md:10`; `features/planes/leer-plan.ts:5-6`        |
| Calidad frontend     | Vitest · ESLint · Prettier                                    | 4.1.12 · 9.29.0 · 3.3.3 | `frontend/package.json:41`, `:46`, `:51`                            |
| Calidad base         | PGlite (PostgreSQL en memoria para probar los scripts)        | 0.5.15                  | `frontend/package.json:34`                                          |
| Backend              | Python (imagen)                                               | 3.12.16                 | `backend/Dockerfile:12`, `:26`; `pyproject.toml:5`                  |
| Backend              | FastAPI · Starlette                                           | 0.165.0 · 1.10.0        | `backend/uv.lock:253-254`, `:640-641`                               |
| Backend              | Uvicorn                                                       | 0.55.0                  | `backend/uv.lock:692-693`; `Dockerfile:41`                          |
| Backend              | asyncpg (controlador de PostgreSQL)                           | 0.32.0                  | `backend/uv.lock:81-82`                                             |
| Backend              | Pydantic                                                      | 2.14.4                  | `backend/uv.lock:500-501`                                           |
| Backend              | PyJWT[crypto] (JWKS, ES256) · cryptography                    | 2.15.1 · 51.0.1         | `backend/uv.lock:554-555`, `:195-196`; `core/auth_config.py:22`     |
| Backend              | uv (gestor de paquetes)                                       | 0.13.12                 | `backend/Dockerfile:10`                                             |
| Calidad backend      | pytest · ruff · mypy                                          | 9.2.0 · 0.17.6 · 2.4.1  | `backend/uv.lock:568-569`, `:615-616`, `:421-422`                   |
| Backend              | Docker (contenedor)                                           | —                       | `backend/Dockerfile`                                                |
| Preproducción        | Render, región Virginia (servicio web Docker)                 | —                       | CLAUDE.md del proyecto, «RENDER» (8-dic-2026)                       |
| Base                 | PostgreSQL (Supabase)                                         | 17.11                   | CLAUDE.md del proyecto (producción y prueba)                        |
| Base                 | pgcrypto · Vault                                              | —                       | `supabase/01_schema.sql:11`; `21_programar_tareas_boveda.sql:25`    |
| Base                 | pg_cron · pg_net                                              | 1.6.4 · 0.20.4          | CLAUDE.md del proyecto (líneas 71 y 83)                             |
| Servicios            | Supabase Auth, Storage, Edge Functions (Deno y TypeScript)    | —                       | `supabase/functions/*/index.ts` (`respaldo/index.ts:60`)            |
| Integración continua | GitHub Actions, en UTC y America/Bogota; Node 22; Python 3.12 | —                       | `.github/workflows/frontend.yml:14`, `:21`; `backend.yml:48`, `:79` |
| Publicación          | GitHub Pages                                                  | —                       | `RESUMEN_EJECUTIVO.md:24-35`                                        |

### §4e.1 Duración medida con voz (9-dic-2026)

Segunda pasada en Edge, armado e948ee83… (guion 5af8b09): 73 frases, 0 errores, total 7:53 (antes 6:30). Capítulos 5 y 6:
128 s (antes 92 s, +36 s, dentro del tope de +40 s). Servidor propio (5.3b): 5:18. Ejemplo de secretaría (1.14): 2:10.
Detalle por bloque: `CONSTRUCCION_DEMO_DATIC.md` §10.2.
