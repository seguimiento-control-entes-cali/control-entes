# Validación independiente de la guía de presentación (7-dic-2026)

- **Quién:** agente validador distinto del que escribió la guía (regla «ningún agente valida su propio trabajo»,
  CLAUDE.md).
- **Qué se validó:** `GUION_PRESENTACION.md`, `EXPLICACION_SENCILLA.md`, `PREGUNTAS_DIFICILES.md`, `FRASES_DE_APOYO.md`
  y `CHULETA.md` de `docs/presentacion/`.
- **Base:** rama `docs/presentacion-erika` (c5092ab) unida con `origin/docs/expediente-datic` (fb9ef53, expediente ya
  validado; ver `docs/datic/VALIDACION_EXPEDIENTE.md`). Unión: c0fbe43.
- **No hice:** consultar Supabase, ejecutar la app, correr pruebas, lanzar subagentes, borrar archivos.

## 1. Método

1. Cada cifra de la guía se comparó con el expediente validado y con `docs/datic/evidencias/produccion_conteos_2026-12-07.md`.
2. Cada remisión («§X», «pregunta N», «L-xx», «diapositiva N», «Manual 1 §3.x») se buscó en el documento citado: lista
   de encabezados de los 9 documentos del expediente, `DOCUMENTO_DATIC.md`, `MATRIZ_PERMISOS_ROLES.md`,
   `AUDITORIA_COMPLETA_7DIC.md`, `PRESENTACION_DATIC.md`, `REGISTRO_AGENTES.md`, la tabla de `LIMITACIONES_Y_PENDIENTES.md`
   (L-01 a L-40) y el texto del Manual 1 (`.docx`, leído con `unzip -p … word/document.xml`).
3. Cada botón y pantalla de la demostración se buscó en el código de `frontend/src` (archivo:línea abajo), y se siguió la
   lógica de la demo en memoria (`frontend/src/datos/demo/index.ts`, `planes-semilla.ts`, `dominio/formulacion.ts`).
4. Direcciones con `curl -s -o /dev/null -w "%{http_code}"` (7-dic-2026): `…/control-entes/prueba/` **200** (título
   «Control de Entes 3.0»), `…/control-entes/v3/` **200**, `…/control-entes/` **200**,
   `https://github.com/seguimiento-control-entes-cali/control-entes` **200**.
5. Estado de S-1 y S-2 en las ramas remotas (`git log`): `origin/fix/cuentas-nuevas-inactivas-45` c67fa2a «Validación 45:
   …»; `origin/fix/soportes-por-dependencia-46` 7685101 «en curso: script 46 con lectura previa, reversa y prueba en
   PGlite (105 verificaciones)». Ninguna de las dos está en `main` (d4ae415).

## 2. Veredicto por documento

| Documento                 | Veredicto           | Correcciones principales                                                                                                                                                                                                                                         |
| ------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GUION_PRESENTACION.md`   | CON CORRECCIONES    | Paso 2.2 no funcionaba tal cual (faltaban elegir la herramienta y crear la acción: «Enviar» queda apagado); botón «Salir» mal ubicado; cuentas completadas; S-2 en presente; S-1/S-2 con estado real; pdf.js; excepción S-1 en el bloque 4; lista final remitida |
| `EXPLICACION_SENCILLA.md` | CON CORRECCIONES    | 4 frases prometían de más (RLS sin excepción S-1, depósitos, `anon`, «solo por invitación»); backend 4 → 7 módulos; funciones del servidor; npm audit sin pdf.js; copias sin cifrar y AES-CBC no autenticado; 2 fuentes mal citadas                              |
| `PREGUNTAS_DIFICILES.md`  | CON CORRECCIONES    | S-2 en presente y alcance real (entes, dependencias, configuración); S-1/S-2 estado; pregunta 9 «por invitación»; pregunta 11 pdf.js; pregunta 20 módulos; nota de la 2.x ya corregida en el expediente; ocultamiento de datos solo en el navegador              |
| `FRASES_DE_APOYO.md`      | APROBADO (1 ajuste) | «No hubo abuso» para S-1 y S-2 → «ninguna cuenta activa nació del registro público» (las descargas de PDF no se registran, L-26, así que no se puede afirmar para S-1)                                                                                           |
| `CHULETA.md`              | CON CORRECCIONES    | Backend 7 módulos; cuentas 32/4; S-1/S-2 estado; funciones (resumen apagado, avisos no instalado); pdf.js; 2.x retirada; reducida de 70 a **57 líneas de contenido** (más 8 de fuentes en letra pequeña)                                                         |

Ningún documento RECHAZADO. Todas las remisiones existen (ver §4).

## 3. Correcciones hechas (con su fuente)

### 3.1 Demostración (GUION, bloque 2)

| #   | Problema                                                                                                                                                                          | Corrección                                                                                                      | Fuente                                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D1  | Paso 2.2 pedía escribir la causa raíz y pulsar «Enviar a Control Interno». El botón queda **apagado** si no se elige la herramienta y si el hallazgo no tiene al menos una acción | Se agregan «Elija cinco porqués» y «Clic en + Acción … Guarde», y un aviso de por qué el botón puede estar gris | `frontend/src/dominio/formulacion.ts:128-138`; `Formulacion.tsx:152`, `:159-161`; semilla: hallazgo 1 en `borrador` sin acciones (`planes-semilla.ts:272-281`, acción solo del hallazgo 2, `:311-326`) |
| D2  | «Salir (arriba a la derecha)»: no hay botón con ese texto ahí                                                                                                                     | Es un ícono al pie del menú izquierdo, junto al correo y la llave; al pasar el mouse dice «Cerrar sesión»       | `frontend/src/features/navegacion/Marco.tsx:171-198` (`title="Cerrar sesión"`, `aria-label="Salir"`)                                                                                                   |
| D3  | Fuente del botón citada en `Marco.tsx:191-193`                                                                                                                                    | `Marco.tsx:171-198`                                                                                             | Igual                                                                                                                                                                                                  |

Comprobado sin cambios (el resto de la demostración funciona según el código):

- Usuarios de prueba y textos de ingreso: `PantallaIngreso.tsx:12-18`, `:88-93`, `:163`. El código de la demo aparece en
  la lista (`:14`). El guion no escribe contraseña ni código.
- Enlace (dependencia 21) ve «Mi dependencia» y «Mis acciones de mejora» (`menu.ts:31`, `:52`, `menuDe` `:84-92`); puede
  registrar («Nuevo», `PUEDE_REGISTRAR = ['admin','enlace']`, `requerimientos/comun.tsx:81`;
  `PantallaRequerimientos.tsx:437-441`) y ve «Cargar respuesta ORFEO» (`menu.ts:41`). Cierre exige PDF:
  `supabase/39_alinear_permisos_planes.sql:202-204`.
- Plan «Actuación especial de fiscalización a la contratación en salud (DATOS DE EJEMPLO)» de la dependencia 21, hallazgo 1
  en `borrador` y hallazgo 2 `enviado` por `secretario.demo` (`planes-semilla.ts:245-309`; la demo lo carga,
  `datos/demo/index.ts:146-152`). Así, Control Interno puede **devolver** el 1 (que envió el enlace) y **validar** el 2
  (que no envió él): `formulacion.ts` `puedeRevisarFormulacion` y `loEnvioLaSesion`; base
  `supabase/40_suscribir_y_autovalidacion.sql:259-272`.
- «Lo que le toca hacer» `PantallaPlanes.tsx:1038`, «Formular» `:1087`, «Pendientes de su revisión» `:1107`; «Ver análisis
  de causa» / «Análisis de causa» `Formulacion.tsx:138`, «Validar» `:186`, «Devolver» `:194`.
- Despacho abre en Centro de mando (`menu.ts:94-97`; primera opción de supervisión `:30`).
- Super administrador: «Matriz de permisos por rol» `PantallaCuentas.tsx:681`; «Verificar integridad» y «Cadena íntegra»
  `PantallaAuditoria.tsx:93`, `:74`.
- No pide pulsar nada que la base rechace tras 39, 40 y 44: el Super administrador no formula ni reporta avances en la
  demo; Control Interno solo lee, devuelve y valida; el guion prohíbe pulsar «Aprobar y suscribir» (el 43 no existe,
  L-15).
- Texto de copias «Todos los días a las 11:00 p. m.» en `PantallaConfiguracion.tsx:409-411`.

### 3.2 Frases que prometían algo falso o incompleto

| #   | Documento: frase                                                                                                      | Problema                                                                                   | Corrección                                                                  | Fuente                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| F1  | GUION bloque 4 y EXPLICACION «RLS»: la base no deja ver lo que no corresponde                                         | Falso para los PDF de soporte mientras S-1 esté abierto                                    | «los registros»; «hay una excepción en los PDF de soporte»; límite honesto  | `SEGURIDAD.md` §4.3; L-02                                            |
| F2  | EXPLICACION «Storage»                                                                                                 | Igual (S-1)                                                                                | Límite honesto agregado                                                     | Igual                                                                |
| F3  | EXPLICACION «Directorio activo» y PREGUNTAS 9: cuentas «por invitación»                                               | Falso mientras el registro público siga abierto (S-2)                                      | «las crea el Super administrador» + aviso de no decir «solo por invitación» | evidencias, «Registro público»; L-01                                 |
| F4  | EXPLICACION «anon»                                                                                                    | `org_oficial` responde sin sesión                                                          | Límite honesto                                                              | L-07; `SEGURIDAD.md` §9.3                                            |
| F5  | GUION bloque 5, CHULETA, PREGUNTAS 11, EXPLICACION «npm audit»: «lo que llega al navegador no tiene vulnerabilidades» | npm audit no revisa pdf.js (va en `vendor/`), que tiene CVE-2024-4367 mitigada             | «las librerías» + mención de pdf.js mitigado                                | `SEGURIDAD.md` §8; `DOCUMENTO_DATIC.md` §8.4                         |
| F6  | GUION y PREGUNTAS 7: S-2 en pasado («estaba abierto»)                                                                 | Sigue abierto al 7-dic; además exige confirmar el correo (`mailer_autoconfirm: false`)     | Presente; «quien tenga un correo @cali.gov.co y lo confirme»                | evidencias, «Registro público»                                       |
| F7  | PREGUNTAS 7 «no veía requerimientos, planes ni directorio»                                                            | Incompleto: sí vería entes, dependencias y configuración                                   | Agregado                                                                    | `supabase/45_cuentas_nuevas_inactivas.sql` (rama del 45), encabezado |
| F8  | FRASES «No hubo abuso» (S-1 y S-2)                                                                                    | Para S-1 no se puede afirmar: las descargas no se registran                                | «Ninguna cuenta activa nació del registro público»                          | evidencias, «Cuentas»; L-26                                          |
| F9  | EXPLICACION «Edge Functions»: «los dos últimos están apagados»                                                        | `avisos-planes` ni siquiera está instalado en producción                                   | «el resumen está apagado y el aviso diario no está instalado»               | `FUNCIONALIDADES.md` §6.1                                            |
| F10 | EXPLICACION «Clave publicable»: «la construcción se niega»                                                            | La de la 2.6.2 no revisa `sb_secret_`                                                      | «la de la 3.0 y el backend» + límite                                        | `SEGURIDAD.md` §5; L-32                                              |
| F11 | EXPLICACION «Copia» y «AES-256»                                                                                       | Faltaba decir que las 14 copias diarias no van cifradas y que el AES-CBC no es autenticado | Límites honestos                                                            | `INSTALACION_Y_MIGRACION.md` §6; L-21                                |
| F12 | PREGUNTAS 6: datos ocultos «al mostrar»                                                                               | Lo hace el navegador; la base entrega el texto completo                                    | Agregado                                                                    | `SEGURIDAD.md` §10.2                                                 |

### 3.3 Cifras y estados

| #   | Antes                                                      | Ahora                                                                                                                                                | Fuente                                                                                    |
| --- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| C1  | Backend «4 módulos» (EXPLICACION, PREGUNTAS 20, CHULETA)   | **7 módulos** (identidad, auditoría, catálogos, directorio, histórico, actividad, cruces); faltan archivo, requerimientos, planes, sistema y cuentas | `VALIDACION_EXPEDIENTE.md` §1 y §3 (g); L-13; `backend/src/control_entes/main.py:148-155` |
| C2  | Cuentas «[COMPLETAR]» (GUION, CHULETA)                     | 32 perfiles, 4 activos; 27 de secretario preparadas e inactivas                                                                                      | evidencias, «Cuentas»                                                                     |
| C3  | S-2 «en curso, sin validar»; S-1 «por hacer»               | S-2 **en validación** (c67fa2a); S-1 **en construcción** (7685101); `[COMPLETAR el jueves]`                                                          | `git log` de las dos ramas                                                                |
| C4  | PREGUNTAS extra: «el expediente todavía dice 2.6.2 en uso» | Ya corregido en el expediente (h1); remite a L-16                                                                                                    | `VALIDACION_EXPEDIENTE.md` §3, h1                                                         |
| C5  | Auditoría «tiene 513»                                      | «el 7 de diciembre tenía 513» (la cifra crece)                                                                                                       | CLAUDE.md, «EJECUTADOS EN PRODUCCIÓN»                                                     |

Comprobadas sin cambio: 27/26 tablas, 53 funciones, 204/3/5/7, 513 y 0 eslabones, 54 avisos (15+1+11+26+1), 4 depósitos,
14 copias, externa lunes 90 días, 84 agentes (32/39/13, `REGISTRO_AGENTES.md`, «Cifra»), versiones (ARQUITECTURA §2),
primera versión julio de 2026 (`CHANGELOG.md:193`), 71 pantallas el 17-nov (`docs/migracion/README.md:752`), 2.x
retirada el 20-nov con salida `?version=2` hasta el 5-dic (`src/index.html:5-23`; Manual 1 §1).

### 3.4 Fuentes mal citadas

- EXPLICACION: «81 ataques de SQL» se citaba en `DOCUMENTO_DATIC.md` §6; está en §3.6. Además, la línea que §3.6 da
  (`docs/backend/PLAN_CONSTRUCCION.md:195-197`) quedó corrida: hoy es `:216-218`. **Reporte al expediente:** corregir esa
  cita en `DOCUMENTO_DATIC.md:316`.

### 3.5 Expediente (fuera de la guía)

- `docs/datic/PREGUNTAS_FRECUENTES_TI.md:272`: la lista «Datos por completar» seguía pidiendo el número de cuentas, que
  ya se completó (pregunta 1). Marcado como completado. **El PDF del expediente (fb9ef53) no lo refleja:** hay que
  regenerarlo con `scripts/expediente-pdf.mjs` antes de entregarlo (no lo hice: no ejecuto programas que abren Edge).

## 4. Remisiones comprobadas (todas existen)

- `SEGURIDAD.md` §0, §1.1-§1.6, §2.1, §3, §4.1-§4.5, §5, §6, §6.1, §7.1-§7.6, §8, §9, §9.3, §9.4, §10, §10.1-§10.3, §11.
- `ARQUITECTURA.md` §1, §2.1, §2.3, §2.4, §2.5, §3, §3.1, §4, §5, §6.
- `INSTALACION_Y_MIGRACION.md` §2, §3, §3.2, §4, §5, §5.1, §6, §7, §8 (punto 9 = directorio activo).
- `CALIDAD_Y_PRUEBAS.md` §1, §3, §4, §5, §5.1, §5.2, §7. `FUNCIONALIDADES.md` §3.1, §4, §6.1, §6.2, §7, §8.
- `DOCUMENTO_DATIC.md` «Resumen ejecutivo», §3.6, §5, §6, §7, §8.1-§8.4, §9 (puntos 1, 8 y 10), §10, §11.1.
- `MATRIZ_PERMISOS_ROLES.md` §1 (brecha 1, «Aprobar y suscribir») y §5.1. `AUDITORIA_COMPLETA_7DIC.md` §14.
- `PRESENTACION_DATIC.md` diapositivas 9 y 15. `REGISTRO_AGENTES.md` «Cifra».
- `PREGUNTAS_FRECUENTES_TI.md` n.º 6, 7, 10, 12, 13, 15, 16, 17, 18, 19, 20, 23, 24, 27, 28, 29 y 30 (el tema de cada una
  coincide con la pregunta de la guía que la cita).
- `LIMITACIONES_Y_PENDIENTES.md` L-01 a L-06, L-07, L-08, L-10, L-13, L-15, L-16, L-21, L-26, L-32 (tema coincide).
- Manual 1: §1 (retiro de la 2.x), §3.4 (qué prueba Control Interno), §3.6 (criterio de cierre: diez pruebas, auditoría
  íntegra, visto bueno firmado).
- `docs/datic/demo/GUION_DEMO_DATIC.md`: capítulo 1 pasos 1.3-1.7, pasos 4.1.1-4.1.10, 4.2.1-4.2.5, 4.4.2 y «Lo que la
  demo NO debe decir». Ojo: esa lista prohíbe decir «nadie se valida a sí mismo» (H3) porque se escribió antes del 40; el
  40 ya está en producción (7-dic) y la demo lo aplica, así que el guion de Erika sí puede decirlo.

## 5. Tiempos y tamaño

- Bloques: 1:00 + 5:00 + 0:45 + 1:00 + 1:00 + 1:15 = **10:00**. Pasos de la demostración: 1:00 + 1:15 + 1:15 + 0:40 + 0:50
  = **5:00**. Coinciden con la tabla del guion.
- Riesgo: el paso 2.2, con la acción agregada (D1), es el más apretado; el guion ahora lo advierte. Plan de recorte ya
  escrito: quitar el paso 2.5.
- `CHULETA.md`: 57 líneas de contenido + 8 de fuentes en letra pequeña (antes 70 + 8). Cabe en una página.

## 6. Seguridad del contenido

Búsqueda en los 5 documentos: sin contraseñas, claves, códigos, tokens ni correos reales. La guía dice que la contraseña
y el código de la demo salen en la pantalla de ingreso, sin escribirlos. Los únicos correos del repositorio que aparecen
cerca son los ficticios de la demo en el código (no se copiaron a la guía). Sin nombres de personas reales salvo Erika
como responsable.

## 7. Datos por completar

Lista consolidada (guía y expediente), con archivo:línea y pregunta: `docs/presentacion/DATOS_POR_COMPLETAR.md`.

## 8. Por verificar (no lo pude comprobar)

- Que la app publicada en `/prueba/` sea la versión de `main` (respondió 200, pero no comparé el contenido con el
  código). La demostración se basa en el código de `main` d4ae415 tal como está unido en esta rama.
- Que los campos obligatorios de la ventana «Acción» sean solo acción, meta y fechas (no revisé el formulario entero:
  el guion dice «llene … con datos inventados» y el ensayo del jueves lo confirma).
- Que `npm run dev` en `frontend/` funcione en el portátil de Erika (plan B).
