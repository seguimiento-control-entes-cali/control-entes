# Gobierno y operación · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
diciembre de 2026.

- **Qué es:** responde por escrito los hallazgos «Importantes» de la auditoría del expediente
  (`AUDITORIA_EXPEDIENTE_DATIC.md` §2 y §5, I-1 a I-12): inventario de activos, matriz de riesgos, continuidad, incidentes,
  cambios, cuentas de usuario, operación diaria, registros, traspaso de cuentas, terceros, uso de inteligencia artificial,
  transferencia de conocimiento y soporte.
- **Autor y base:** agente redactor (Claude), 7-dic-2026. Código leído en `main` **e16397e** (incluye el script 45). Cada
  dato lleva su fuente (`archivo:línea` o sección de otro documento del expediente).
- **Naturaleza:** casi todo lo de aquí son **propuestas** para que DATIC las ajuste con su metodología (MSPI, NTC ISO/IEC 27001) y las apruebe; se marcan **[Propuesta]**. Lo que ya existe en el código o en producción se dice con su fuente. Lo
  no verificado dice **«por verificar»**. No se inventan cifras de servicio ni compromisos que nadie ha asumido.
- No contiene claves, contraseñas ni datos personales.

---

## 1. Inventario de activos de información y clasificación (I-3, D-2)

Clasificación **[Propuesta]** según las categorías de la Ley 1712 de 2014 (pública, pública clasificada, pública
reservada); la decide Jurídica con DATIC. Los datos personales por tabla están en `SEGURIDAD.md` §10.1.

| Activo                                                 | Dónde vive                                                                                     | Contenido                                                                                     | Clasificación propuesta                                                                         | Dueño propuesto                     |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------- |
| Base de datos de producción                            | Supabase, proyecto `xnerfqmjgunqddpwpoep`, plan gratuito (`RESUMEN_EJECUTIVO.md`)              | Requerimientos, histórico, planes, directorio, cuentas, auditoría (26 tablas)                 | Pública clasificada (datos personales de funcionarios; asuntos de entes de control)             | Oficina de la Secretaría Privada    |
| Archivos (`soportes`, `archivo`, `plantillas`)         | Supabase Storage, depósitos privados (`INSTALACION_Y_MIGRACION.md` §3.3)                       | PDF de respuestas y soportes, documentos de planes, hojas membretadas                         | Pública clasificada; algunos documentos podrían ser reservados (**por verificar** con Jurídica) | Cada dependencia; custodia: Oficina |
| Copias diarias                                         | Depósito `respaldos` del mismo proyecto, 14 copias (`supabase/functions/respaldo/index.ts:40`) | Todas las tablas                                                                              | Igual que la base                                                                               | Oficina; DATIC al migrar            |
| Copia externa cifrada                                  | Artefacto de GitHub Actions, 90 días (`.github/workflows/copia-externa.yml:59`)                | Copia de datos más reciente y archivos de `soportes` y `archivo`, cifrados AES-256            | Igual que la base (cifrada)                                                                     | Oficina; custodio de la frase       |
| Cuentas y factores MFA (`auth.users`)                  | Supabase Auth                                                                                  | Correos, contraseñas cifradas por Supabase, factores TOTP                                     | Pública clasificada                                                                             | Super administrador                 |
| Repositorio de código                                  | GitHub `seguimiento-control-entes-cali/control-entes`, **público** (§13)                       | Código, scripts SQL, pruebas, documentación; sin datos reales ni secretos (CLAUDE.md, reglas) | Pública                                                                                         | Oficina; DATIC al recibir           |
| Sitio publicado                                        | GitHub Pages, `/v3/` (`INSTALACION_Y_MIGRACION.md` §1)                                         | Archivos estáticos de la app y clave publicable (pública por diseño)                          | Pública                                                                                         | Oficina                             |
| Funciones del servidor (4)                             | Supabase Edge Functions                                                                        | Código (copia en el repositorio) y secretos de entorno                                        | Código público; secretos: reservados                                                            | Oficina                             |
| Secretos                                               | Vault (2), secretos de funciones, secretos de GitHub (`INSTALACION_Y_MIGRACION.md` §4)         | `service_role`, `RESUMEN_CLAVE`, `RESPALDO_CLAVE_CIFRADO`, entre otros                        | Reservada (seguridad)                                                                           | Custodio por definir con DATIC      |
| Proyecto de prueba                                     | Supabase `control-entes-prueba` (`znyodmfsuqegjhaknggt`)                                       | Solo datos ficticios (CLAUDE.md, «Antes de instalar», punto 4)                                | Pública (ficticios)                                                                             | Oficina                             |
| Imagen del backend                                     | `ghcr.io` (`INSTALACION_Y_MIGRACION.md` §3.8)                                                  | Código del backend empaquetado, sin datos                                                     | Pública                                                                                         | Oficina                             |
| Carpeta `datos_privados/` y portátil de la responsable | Equipo de la responsable; fuera de Git (`.gitignore:7`)                                        | Excel reales de control, script 11 (correos), copias de funciones antes de desplegar          | Pública clasificada                                                                             | Responsable del proyecto            |
| Cuentas administradoras de GitHub y Supabase           | Organizaciones de GitHub y Supabase (§9)                                                       | Acceso total a código, base y secretos                                                        | Reservada (seguridad)                                                                           | Hoy, la responsable (§9)            |

---

## 2. Matriz de riesgos (I-3, D-1)

**[Propuesta]** del redactor: probabilidad e impacto en escala Alta / Media / Baja, valorados con lo que dicen
`LIMITACIONES_Y_PENDIENTES.md` y `SEGURIDAD.md`. DATIC la ajusta con su metodología. «Residual» es el riesgo que queda
después de los controles existentes, antes del tratamiento propuesto.

| #    | Riesgo (activo · amenaza)                                                                                  | Prob.              | Impacto | Controles existentes                                                                                                                                                     | Residual | Tratamiento propuesto (fila de LIMITACIONES)                          |
| ---- | ---------------------------------------------------------------------------------------------------------- | ------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------- |
| R-1  | Archivos · una cuenta activa lee PDF de otras dependencias (S-1; hoy, solo con una ruta ajena en `p_path`) | Baja               | Alto    | Script 46 (7-dic-2026): solo se lee el PDF de un registro que se ve o que uno subió (`supabase/46_soportes_por_dependencia.sql:11-22`); las rutas ya no se pueden listar | Medio    | Script 47 propuesto (L-02; `docs/backend/VALIDACION_SCRIPT_46.md` §5) |
| R-2  | Base · pérdida o pausa del proyecto en el plan gratuito                                                    | Baja               | Alto    | Copia diaria; copia externa semanal cifrada; consulta para que no se pause (`.github/workflows/mantener-activo.yml:20-21`)                                               | Medio    | Decidir alojamiento (L-03); simulacro (§3)                            |
| R-3  | Cuentas · traslado sin método para `auth.users` (identificadores cambian)                                  | Alta (si se migra) | Alto    | Ninguno probado                                                                                                                                                          | Alto     | Ensayo del traslado (L-05)                                            |
| R-4  | Cuentas · alguien se registra por la API con un correo institucional                                       | Baja               | Medio   | Registro público cerrado el 7-dic-2026 (`disable_signup: true`, §6.1); script 45: la cuenta nace inactiva y sin rol (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`) | Bajo     | Revisión semanal (§6); desplegar la corrección de L-53                |
| R-5  | Sesión · robo del token por XSS (sesión en `localStorage`, sin CSP)                                        | Baja               | Alto    | React escapa el texto; 0 usos de `innerHTML` ni `dangerouslySetInnerHTML` en `frontend/src` (búsqueda del 7-dic-2026; `SEGURIDAD.md` §7.2)                               | Medio    | CSP (L-08)                                                            |
| R-6  | Contraseñas · contraseñas débiles o filtradas                                                              | Media              | Medio   | Mínimo de 10 caracteres en la pantalla; MFA obligatorio del administrador (`supabase/27_admin_exige_codigo.sql:28-42`)                                                   | Medio    | Plan de pago para revisar filtradas (L-12); MFA de supervisión (L-24) |
| R-7  | Datos personales · tratamiento sin aviso de privacidad ni acuerdos con encargados                          | Alta               | Medio   | Celular oculto en la auditoría desde el 41; enmascarado en pantalla                                                                                                      | Alto     | Ley 1581 (L-04), cifrado del celular (L-09)                           |
| R-8  | Personas · dependencia de una sola persona para administrar GitHub, Supabase y secretos                    | Alta               | Alto    | Repositorio y documentación completos                                                                                                                                    | Alto     | Traspaso a cuentas institucionales (§9, L-58)                         |
| R-9  | Operación · fallas sin alerta a una persona (copia, errores, cadena de auditoría)                          | Media              | Medio   | «Salud del sistema»; GitHub avisa por correo si falla la copia externa (`docs/RESPALDOS.md`, «Copia externa cifrada»)                                                    | Medio    | Monitoreo con alertas (L-17); operación diaria (§7)                   |
| R-10 | Plantillas · pérdida de las hojas membretadas (sin respaldo)                                               | Baja               | Medio   | Ninguno                                                                                                                                                                  | Medio    | Incluirlas en la copia (L-06)                                         |
| R-11 | Cambios · un cambio en la base rompe permisos                                                              | Baja               | Alto    | Scripts numerados con guardas y verificación; pruebas RLS rol por rol en cada cambio; primero en prueba (§5)                                                             | Bajo     | Mantener; aprobación humana en `main` al final (L-39)                 |
| R-12 | Dependencias · vulnerabilidad en librerías                                                                 | Media              | Medio   | `npm audit` manual; pdf.js mitigado (L-43)                                                                                                                               | Medio    | Revisión automática en CI (L-10)                                      |
| R-13 | Copia externa · se pierde la frase de cifrado y la copia no se puede abrir                                 | Baja               | Alto    | La frase está solo en GitHub y con quien la creó (`docs/RESPALDOS.md`, «Copia externa cifrada»)                                                                          | Medio    | Custodio institucional de secretos (§9)                               |

---

## 3. Continuidad y recuperación (I-4, D-3)

### 3.1 Lo que hay de verdad (7-dic-2026)

| Medida               | Qué hace                                                                                                                             | Fuente                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Copia diaria         | 11:00 p. m. de Colombia; formato 3; se conservan **14** en el depósito `respaldos` del mismo proyecto                                | `supabase/functions/respaldo/index.ts:40`; `docs/RESPALDOS.md:60-70`; primera diaria verificada el 6-dic-2026 (CLAUDE.md) |
| Copia externa        | **Semanal** (lunes 7:00 a. m.): la copia de datos más reciente y los archivos de `soportes` y `archivo`, cifrados, 90 días en GitHub | `.github/workflows/copia-externa.yml:17`; `docs/RESPALDOS.md`, «Copia externa cifrada»                                    |
| Archivos a mano      | ZIP con manifiesto desde Configuración                                                                                               | `INSTALACION_Y_MIGRACION.md` §6                                                                                           |
| Restauración probada | Solo en el **mismo** proyecto de prueba (7-nov-2026), huellas idénticas antes y después                                              | `INSTALACION_Y_MIGRACION.md` §5.1                                                                                         |

**RPO (cuánto dato se puede perder), dicho con honestidad:**

- Si el proyecto sigue vivo (error humano, borrado): hasta **1 día** (`docs/RESPALDOS.md:63-64`).
- Si **se pierde el proyecto** de Supabase: la copia diaria se pierde con él (`docs/RESPALDOS.md:65-66`) y queda solo la
  copia externa **semanal**: se pueden perder **hasta unos 7 días** de trabajo (deducción del redactor a partir de la
  frecuencia semanal de `copia-externa.yml:17`; no está escrito así en `RESPALDOS.md`).
- Las **cuentas** (`auth.users`, MFA) **no están** en ninguna copia (`docs/RESPALDOS.md:20-21`;
  `scripts/restaurar-respaldo.mjs:11`): habría que recrearlas, y
  sus identificadores nuevos no coincidirían con `profiles` ni con los autores guardados (L-05).
- Las **plantillas** no están en ninguna copia (L-06).

**RTO (en cuánto se recupera): no medido y no acordado.** Nunca se ha restaurado en otro proyecto.

### 3.2 Plan de recuperación ante la pérdida del proyecto [Propuesta, no ensayado]

1. Declarar el incidente (§4) y avisar a los usuarios que la app no está disponible.
2. Crear un proyecto nuevo de Supabase (o el servidor que DATIC haya definido) e instalar la base con el `00`
   (`INSTALACION_Y_MIGRACION.md` §3.2) y los depósitos (§3.3).
3. Descargar el último artefacto de «Copia externa cifrada» de GitHub, descifrarlo con la frase de
   `RESPALDO_CLAVE_CIFRADO` y restaurar datos y archivos (`docs/RESPALDOS.md`, «Restaurar desde la copia externa»).
4. Recrear el primer Super administrador (`INSTALACION_Y_MIGRACION.md` §3.9) y las demás cuentas. Como los identificadores
   cambian, los perfiles restaurados quedan sin su usuario: hace falta un procedimiento de equivalencias **que no existe**
   (L-05). Este es el paso más débil del plan.
5. Configurar Auth, funciones, secretos y tareas (`INSTALACION_Y_MIGRACION.md` §3.4-§3.6) y reconstruir la 3.0 apuntando al
   proyecto nuevo (§3.7); con Supabase en la nube basta, con otro dominio aplica L-54.
6. Verificar con `tests/sql/verificar_respaldo.sql` y «Verificar integridad» de la auditoría, y abrir a los usuarios.
7. Informar a los usuarios qué días de trabajo se perdieron, para que los vuelvan a registrar.

### 3.3 Simulacro [Propuesta]

- **Qué:** ejecutar el plan 3.2 completo en un proyecto de prueba nuevo con una copia de `control-entes-prueba` (solo
  datos ficticios), midiendo el tiempo de cada paso. Así se obtiene un RTO real para proponerlo a DATIC.
- **Cada cuánto:** semestral, y siempre antes de la migración definitiva.
- **Quién:** el equipo de desarrollo lo ejecuta; DATIC observa y fija el RTO aceptable.
- **Estado:** no hecho (L-05).

---

## 4. Gestión de incidentes de seguridad (I-5, D-6) [Propuesta]

Hoy solo existe la política de reporte de vulnerabilidades (`SECURITY.md`: reporte privado en GitHub, acuse en 5 días
hábiles). Borrador de procedimiento:

| Paso         | Qué se hace                                                                                                                                                                                                                                                                                                                                            | Responsable propuesto            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| 1. Detectar  | Fuentes: reporte (`SECURITY.md`), «Salud del sistema», «Verificar integridad» con un eslabón roto, aviso de GitHub, avisos de Supabase (advisors), un usuario que ve lo que no debe.                                                                                                                                                                   | Quien lo vea                     |
| 2. Registrar | Anotar fecha y hora, quién lo reporta, qué se vio. Sin copiar datos personales en el registro.                                                                                                                                                                                                                                                         | Administrador de la app          |
| 3. Contener  | Según el caso: desactivar la cuenta comprometida (bloquea el ingreso: `supabase/functions/gestion-cuentas/index.ts:297-307`); quitar el factor MFA y forzar cambio de contraseña; rotar la clave afectada (`INSTALACION_Y_MIGRACION.md` §7); si es una falla de permisos, corregirla con un script numerado de emergencia, ensayado primero en prueba. | Administrador + desarrollo       |
| 4. Evaluar   | Qué datos y de qué personas; desde cuándo; con `audit_log`, `accesos` y `cuentas_eventos` (§8).                                                                                                                                                                                                                                                        | Desarrollo + DATIC               |
| 5. Notificar | A DATIC siempre. Si hay datos personales, a la Oficina responsable del tratamiento y a Jurídica, que decide si se informa a la Superintendencia de Industria y Comercio (Ley 1581 de 2012, deberes del responsable; artículo y plazo exactos: **por verificar** con Jurídica).                                                                         | Responsable del proyecto         |
| 6. Corregir  | Corrección de raíz con prueba que falle sin ella, validada por otra persona o agente (§5).                                                                                                                                                                                                                                                             | Desarrollo                       |
| 7. Cerrar    | Informe corto: causa, alcance, corrección, qué se cambia para que no se repita. Se guarda en `docs/`.                                                                                                                                                                                                                                                  | Responsable del proyecto + DATIC |

Contacto de DATIC para incidentes y horario: **por acordar en la cita**.

---

## 5. Gestión de cambios (I-5, D-7)

Lo que ya se hace (y se puede auditar en GitHub):

1. Todo cambio va en una **rama** y un **pull request**; no se sube directo a `main` (CLAUDE.md, regla de `git push`).
2. Para unir, cuatro **comprobaciones obligatorias** en verde: `pruebas`, `frontend (UTC)`, `frontend (America/Bogota)` y
   `backend-puerta` (`CALIDAD_Y_PRUEBAS.md` §5.2).
3. Un agente o persona **distinto** al que hizo el cambio lo **valida** repitiendo las pruebas (CLAUDE.md, «NO ALUCINAR»,
   punto 4).
4. Los cambios de base de datos son **scripts numerados**, que se pueden repetir, con guardas que se detienen si el estado
   no es el esperado y con verificación al final; se ejecutan **primero en `control-entes-prueba`** y luego en producción
   con una lectura previa (ejemplo: `supabase/45_cuentas_nuevas_inactivas.sql:51-58`, `:171-203`).
5. La publicación se hace solo a mano con `node scripts/publicar-pages.mjs`, que verifica el sitio
   (`INSTALACION_Y_MIGRACION.md` §3.7).
6. Lo que requiere aprobación expresa de la responsable: secretos, configuración de autenticación, borrar datos, conectar
   las apps al backend, el script 37 (CLAUDE.md, regla de Supabase, punto 3).
7. Sin ventana cerrada de fin de año: la responsable decidió el 7-dic-2026 trabajar todo el tiempo («voy a trabajar todo
   el tiempo»; CLAUDE.md del proyecto, «RESPUESTAS de Erika», punto b). Todo cambio en producción sigue la misma regla:
   primero en prueba, lectura previa y verificación al final (puntos 2 a 4).

Lo que falta **[Propuesta]**: (a) exigir aprobación humana en `main` y quitar el salto de administradores (hallazgo F-2,
L-39); (b) un **comité de cambios** en la Alcaldía: quién aprueba un cambio en producción (propuesto: la Oficina para lo
funcional y DATIC para lo técnico), con un formato corto (qué, por qué, riesgo, cómo se prueba, cómo se deshace); (c)
cambios de emergencia: se ejecutan con aviso a DATIC y se documentan después, en 1 día hábil.

---

## 6. Cuentas de usuario: altas, bajas y revisión (I-1, D-8, D-18)

### 6.1 Registro público cerrado: decisión y controles

- **Antes:** el registro público de Supabase Auth estaba **abierto** y exigía confirmar el correo (`disable_signup: false`,
  `mailer_autoconfirm: false`; lectura de la mañana del 7-dic-2026 en `evidencias/produccion_conteos_2026-12-07.md`). La
  app no tiene pantalla de registro (`SEGURIDAD.md` §1.1): solo se podía usar por la API.
- **Decisión:** el 7-dic-2026, con la recomendación de Claude (la app no tiene pantalla de registro y la invitación basta),
  la responsable decidió **cerrarlo** («okey entonces ciérralo»; CLAUDE.md del proyecto, «RESPUESTAS de Erika» y
  «REGISTRO PÚBLICO CERRADO»).
- **Hecho:** Claude lo cerró ese día, primero en `control-entes-prueba` y luego en producción: Authentication → Sign In /
  Providers → «Allow new users to sign up» **apagado**; lo demás quedó igual (confirmar el correo encendido; vinculación
  manual e ingreso anónimo apagados). Comprobado en los dos: `/auth/v1/settings` devuelve `disable_signup: true`; un
  intento de registro con un correo ficticio responde **HTTP 422 `signup_disabled`**; la invitación desde el panel
  de Supabase sigue funcionando (probado en prueba: cuenta invitada con `invited_at` y perfil
  inactivo). En producción, `/v3/` siguió respondiendo 200 y las cuentas eran 32, de ellas 4 activas (dato del coordinador). Salidas
  en `evidencias/produccion_conteos_2026-12-07.md`, «Notas posteriores». **Volver atrás:** encender la misma opción (es
  configuración de autenticación: requiere el «sí» de la responsable).
- **Desde entonces las cuentas se crean solo por invitación**, desde Gestión de cuentas (§6.2). S-2 queda cerrado de raíz.
  Que «invitar» y «preparar» de Gestión de cuentas (`gestion-cuentas`) funcionen con el registro cerrado: **por verificar** en prueba (`supabase/45_cuentas_nuevas_inactivas.sql:40-45`).
- **Defensa en profundidad que se mantiene:**
  1. Script 45 (ejecutado el 7-dic-2026 en prueba y producción, 8/8 verificaciones): toda cuenta nueva nace **inactiva**
     y sin rol (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`). Una cuenta inactiva solo ve su propio perfil
     (política `profiles_read` vigente, `supabase/05_actividad_informes.sql:35-36`; `current_rol()` filtra por `activo`:
     `supabase/27_admin_exige_codigo.sql:41`).
  2. Solo el Super administrador activo, con código de dos pasos, gestiona cuentas
     (`supabase/functions/gestion-cuentas/index.ts:60-68` en `main` b86071c; política `profiles_upd`,
     `supabase/01_schema.sql:350-351`).
  3. Corrección de L-53 (PR #113, `main` b86071c): al activar o preparar una cuenta que no nació por invitación ni la creó
     la función, `gestion-cuentas` le pone una contraseña aleatoria, le quita los factores de dos pasos y envía el enlace
     para que el titular defina la suya (`gestion-cuentas/index.ts:95-121`; `gestion-cuentas/reglas.js:33`). **Unida en el
     repositorio, sin desplegar todavía en Supabase: por desplegar, primero en prueba.**
  4. Revisión semanal de cuentas inactivas nuevas (§6.2).

### 6.2 Procedimiento [Propuesta]

| Caso                                                                                                   | Quién pide                                     | Quién aprueba                                                     | Cómo se hace en la app                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alta de secretario o director                                                                          | La dependencia (oficio o correo institucional) | Oficina de la Secretaría Privada                                  | Cuentas y roles → «Preparar» y «Activar e invitar», o «Crear e invitar ya» (`frontend/src/features/cuentas/PantallaCuentas.tsx:431-460`, `:579`, `:598`, `:616`)                                                                             |
| Alta de enlace, Control Interno, Alcalde                                                               | El jefe de la dependencia o del área           | Oficina de la Secretaría Privada                                  | «Invitar usuario» (`PantallaCuentas.tsx:661`)                                                                                                                                                                                                |
| Cuenta inactiva que nadie pidió (creada antes del cierre del registro el 7-dic-2026, o desde el panel) | Nadie la pidió por el canal                    | Oficina, tras confirmar con la persona por un canal institucional | Si se confirma: en «Otras cuentas», asignar rol y dependencia y activarla (`PantallaCuentas.tsx:328-392` en `main` b86071c; con la corrección de L-53 desplegada, la activación reinicia su contraseña). Si no: dejarla inactiva y anotarla. |
| Cambio de titular (rotación)                                                                           | La dependencia                                 | Oficina                                                           | «Cambiar titular»: el correo pasa al nuevo titular y la contraseña anterior deja de servir (`gestion-cuentas/index.ts:224-248`)                                                                                                              |
| Baja (retiro, traslado)                                                                                | Talento Humano o la dependencia                | Oficina                                                           | «Desactivar»: bloquea el ingreso en Auth y marca el perfil inactivo (`gestion-cuentas/index.ts:297-307`). No se borra la cuenta, para conservar quién hizo cada cosa (los autores se guardan sin llave foránea, L-44).                       |
| Pérdida del celular (MFA)                                                                              | La persona                                     | Administrador                                                     | Authentication → Users → borrar su factor; lo activa de nuevo al ingresar (`docs/DESPLIEGUE.md:113-114`)                                                                                                                                     |

**Revisión periódica [Propuesta]:**

- **Semanal:** cuentas inactivas nuevas en «Otras cuentas» (con el registro público cerrado deberían ser solo invitaciones pendientes). Responsable: **Por definir con DATIC en la reunión del 11-dic-2026**.
- **Trimestral:** lista de cuentas activas contra la planta de personal y los secretarios vigentes; desactivar las que
  sobren; anotar la revisión en `docs/`.
- Cada acción de cuentas queda en `cuentas_eventos` (`gestion-cuentas/index.ts:76-77`), tabla auditada
  (`supabase/10_cuentas.sql:21`).

---

## 7. Operación diaria (I-6)

**[Propuesta]** de lista de chequeo. Todo se hace con la app o GitHub; nada exige entrar a la base.

| Cuándo         | Qué revisar                                                                           | Dónde                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Cada día       | Que exista la copia de la noche anterior y no haya errores nuevos                     | Configuración → copias y «Salud del sistema» (`frontend/src/features/configuracion/PantallaConfiguracion.tsx:490`) |
| Cada día       | Que la consulta para mantener activo el proyecto haya corrido (dos veces al día)      | GitHub → Actions (`.github/workflows/mantener-activo.yml:20-21`)                                                   |
| Cada lunes     | Que la «Copia externa cifrada» haya terminado en verde (GitHub envía correo si falla) | GitHub → Actions (`.github/workflows/copia-externa.yml:17`; `scripts/copia-externa.mjs:33`)                        |
| Cada semana    | Cuentas inactivas nuevas (§6.2)                                                       | Cuentas y roles → «Otras cuentas»                                                                                  |
| Cada semana    | Integridad de la auditoría                                                            | Auditoría → «Verificar integridad» (`frontend/src/features/auditoria/PantallaAuditoria.tsx:26-29`, `:93`)          |
| Cada mes       | Descargar el ZIP de archivos con su manifiesto y guardarlo en un lugar institucional  | Configuración (`INSTALACION_Y_MIGRACION.md` §6)                                                                    |
| Cada mes       | Avisos de seguridad de Supabase (advisors) y de dependencias (`npm audit`)            | Panel de Supabase; repositorio (L-10)                                                                              |
| Cada trimestre | Revisión de cuentas (§6.2) y prueba de restauración en `control-entes-prueba` (§3.3)  | App y proyecto de prueba                                                                                           |

A quién llamar: **por acordar en la cita** (§12).

---

## 8. Registros (logs) (D-16)

| Registro                                                   | Qué guarda                                                          | Cuánto tiempo                                                         | Fuente                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- |
| `audit_log`                                                | Cada cambio en las tablas auditadas, encadenado con SHA-256         | Indefinido: no se puede editar ni borrar desde la app                 | `supabase/01_schema.sql:153`, `:212-226`; `SEGURIDAD.md` §6 |
| `accesos`                                                  | Ingresos a la app                                                   | Sin borrado automático (no hay en los scripts una regla de retención) | `supabase/05_actividad_informes.sql:6`                      |
| `eventos_sistema`                                          | Errores y avisos de las funciones y de la app («Salud del sistema») | Sin borrado automático (igual)                                        | `supabase/17_respaldos_y_monitoreo.sql:5-6`, `:27`          |
| `cuentas_eventos`                                          | Acciones de gestión de cuentas                                      | Sin borrado automático (igual)                                        | `supabase/10_cuentas.sql:7`                                 |
| Registros de la plataforma Supabase (API, Auth, funciones) | Peticiones y errores                                                | **Por verificar** en la documentación del plan contratado             | —                                                           |
| Registros de GitHub Actions                                | Ejecuciones de los flujos                                           | **Por verificar** (configuración de la organización)                  | —                                                           |

La retención de los registros propios se decide con la TRD y Jurídica (L-47).

---

## 9. Traspaso de cuentas a cuentas institucionales (I-10, D-14)

**Situación:** la organización de GitHub `seguimiento-control-entes-cali` se creó con la cuenta de GitHub de la
responsable, y el conector de Supabase ve la organización de Supabase con los proyectos de producción y prueba a través
de su cuenta (CLAUDE.md, «Plan de traslado de GitHub» y «Antes de instalar», punto 5). Otros administradores: **Por definir con DATIC en la reunión del 11-dic-2026**.

**Pasos [Propuesta, no ejecutados]** (los nombres exactos de las pantallas: **por verificar**):

1. DATIC define dos cuentas institucionales (no personales) o dos funcionarios responsables, y un custodio de secretos.
2. GitHub: invitarlos como **dueños** de la organización; activar en ellos verificación en dos pasos; comprobar que ven
   los secretos de Actions y las reglas de `main`.
3. Supabase: invitarlos a la organización con el rol de mayor nivel; comprobar acceso a los dos proyectos.
4. Entregar los secretos que solo están en un lugar (en especial la frase `RESPALDO_CLAVE_CIFRADO`, sin la cual las copias
   externas no se abren) al custodio, por un canal seguro, y **rotarlos** después (`INSTALACION_Y_MIGRACION.md` §7).
5. Cuando todo funcione con las cuentas nuevas, bajar la cuenta personal a un rol sin administración (o retirarla), y
   anotarlo.
6. Revisar que ninguna tarea dependa de un token personal (por verificar en los secretos de GitHub).

---

## 10. Terceros y transferencia internacional (I-11, D-4)

| Proveedor                            | Qué hace                                                                                    | Qué datos recibe                                                              | Dónde (región)                                                                                         | Documento a revisar (Jurídica/DATIC)                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Supabase                             | Base, autenticación, archivos, funciones (plan gratuito)                                    | **Todos** los datos de la app, cuentas y archivos                             | Estados Unidos (East US), según CLAUDE.md, «Estado verificado»; evidencia del panel: **por verificar** | Términos del servicio y acuerdo de tratamiento de datos (DPA) |
| GitHub (Microsoft)                   | Repositorio, publicación (Pages), tareas (Actions), copia externa                           | Código (público); en la copia externa, todos los datos **cifrados** (90 días) | **Por verificar**                                                                                      | Términos y acuerdo de tratamiento de datos                    |
| `ghcr.io` (GitHub)                   | Imagen del backend                                                                          | Ninguno personal                                                              | **Por verificar**                                                                                      | Términos de GitHub                                            |
| `deno.land`                          | Librería de correo `denomailer` que las funciones descargan al arrancar                     | Ninguno (solo descarga código)                                                | —                                                                                                      | No aplica                                                     |
| WhatsApp y el correo de cada usuario | Las alertas se envían a mano desde el WhatsApp o el correo del usuario (`wa.me`, `mailto:`) | El mensaje armado (nombre de la dependencia, asunto, plazos)                  | Según cada servicio                                                                                    | Política de uso de canales institucionales                    |
| Anthropic (Claude)                   | Herramienta de inteligencia artificial usada para **desarrollar** la app (§11)              | Lo que se trató en las conversaciones de desarrollo (§11)                     | **Por verificar**                                                                                      | Términos comerciales y de privacidad del servicio usado       |
| Correo SMTP institucional            | **No configurado** hoy (L-11)                                                               | —                                                                             | —                                                                                                      | Lo define DATIC                                               |

La Ley 1581 de 2012 regula la transferencia y transmisión internacional de datos personales; si con estos proveedores
aplica y qué documento la ampara es **decisión de Jurídica** (pendiente P6, `SEGURIDAD.md` §10.3). Quién acepta esos
términos en nombre de la Alcaldía: **por definir**.

---

## 11. Uso de inteligencia artificial y datos de producción (I-2, D-5)

**Qué se usó.** Claude (Anthropic), mediante Claude Code, para escribir código, pruebas y documentos, con agentes separados
que implementan, validan y auditan (`PREGUNTAS_FRECUENTES_TI.md` n.º 29; `REGISTRO_AGENTES.md`).

**La app se desarrolló con IA, pero al funcionar no usa IA.** Cómo se controló el desarrollo: cada cambio lo hace un
agente implementador en una rama; lo valida **otro** agente distinto, que repite las pruebas y busca errores; pasa las
pruebas obligatorias de GitHub; un agente auditor revisa cada bloque como lo haría DATIC; los cambios de base se ejecutan
primero en la base de prueba y luego en producción; y todo queda en GitHub (CLAUDE.md del proyecto, «Regla para agentes y
subagentes» y regla de Supabase). En funcionamiento, ni la 3.0, ni la 2.6.2, ni el backend, ni la base llaman a un
servicio de inteligencia artificial: la búsqueda de `anthropic|claude|openai|inteligencia artificial` en `frontend/src`,
`src/js`, `backend/src` y `supabase/` (9-dic-2026, `main` e0007f8) da 8 coincidencias, todas comentarios que citan el
archivo de instrucciones `CLAUDE.md` (p. ej. `backend/src/control_entes/core/auth_config.py:41`,
`supabase/49_politicas_rls_rapidas.sql:41`), y no hay librerías de IA en `package.json`, `frontend/package.json` ni
`backend/pyproject.toml`.

**Qué vio de producción** (lo que consta en el CLAUDE.md del proyecto; no hay un inventario fila por fila de cada
lectura):

- **Desde el 4-dic-2026**, la responsable conectó el conector de Supabase con su cuenta; ve la organización con el proyecto
  de producción y el de prueba (CLAUDE.md, «Antes de instalar», punto 5, «ACTUALIZADO 4-dic-2026»).
- **Lecturas de solo lectura en producción**, para verificar el estado antes y después de cada script: conteos (perfiles
  por rol y estado, filas de auditoría, eslabones rotos, requerimientos, planes, hallazgos, acciones, prórrogas), huellas
  de funciones, políticas, disparadores e índices, tareas programadas (`cron.job` y sus corridas), la lista de copias del
  depósito `respaldos`, el conteo de filas de auditoría con un celular completo (125, solo conteo), los avisos de
  seguridad (advisors) y la configuración pública de Auth (CLAUDE.md, secciones de los scripts 32 a 45 y «HALLAZGOS DE
  SEGURIDAD (7-dic-2026)»; `evidencias/`).
- **Lectura de `profiles` y `auth.users`** para comprobar que ninguna cuenta activa nació del registro público (CLAUDE.md,
  «HALLAZGOS DE SEGURIDAD»): esa lectura **pudo mostrar a la herramienta correos y nombres de funcionarios**.
- **De los secretos solo nombres y forma**, nunca valores: «Claude comprobó solo nombres y forma» de los secretos de la
  bóveda de prueba; los valores los escribe la responsable (CLAUDE.md, «AVANCE (5-dic-2026)» y «Autonomía»). Para entrar al
  panel, la responsable decidió el 4-dic-2026 que podía dar su correo, contraseña y código en la conversación, solo en el
  momento de usarlos y nunca escritos en archivos (CLAUDE.md, regla de Supabase, punto 1).
- **Escrituras en producción**, todas con autorización de la responsable (expresa, o la permanente del 4-dic-2026 para
  scripts ya validados por otro agente); los scripts y la función se ensayaron antes en `control-entes-prueba`: scripts 32, 33, 34, 36, 38, 39, 40, 41, 44, 45 y 46; despliegue de la función `respaldo` (versión 6); cambio del
  secreto `SITIO_URL` a la dirección nueva (una dirección pública); cierre del registro público en la configuración de
  Auth el 7-dic-2026, con la decisión expresa de la responsable (§6.1) (CLAUDE.md, secciones de cada script, «PASO 1
  HECHO» y «REGISTRO PÚBLICO CERRADO»; los scripts 45 y 46, dato del coordinador del 7-dic-2026). Para el 46 se hizo además, en producción, una
  simulación de solo lectura de qué PDF de soporte ve cada cuenta activa (`evidencias/produccion_conteos_2026-12-07.md`,
  «Notas posteriores»).
- **Excel reales de control:** se procesaron en el equipo de la responsable para comparar zonas horarias y versiones de
  SheetJS (3 archivos; los Excel no se subieron al repositorio) (CLAUDE.md, «PRIORIDAD ALTA», 28 y 29-oct-2026).
- **Lo que no consta:** que la herramienta haya descargado copias de seguridad completas o PDF de soportes de producción.
  Si se requiere certeza, se revisan los registros de la plataforma de Supabase del período (por verificar si el plan
  gratuito los conserva).

**Regla propuesta a futuro [Propuesta, decide la responsable con DATIC]:** (1) la herramienta de IA trabaja solo con
`control-entes-prueba` y datos ficticios; (2) en producción, solo consultas de conteo y huellas, sin seleccionar columnas
con datos personales; (3) toda ejecución en producción con un ticket de cambio (§5); (4) revisar los términos de
tratamiento de datos del servicio de IA usado (§10).

---

## 12. Transferencia de conocimiento y soporte (I-12, D-12, D-13) [Propuesta]

**Sesiones con DATIC** (2 horas cada una; fechas por acordar en la cita; sin ventana cerrada de fin de año):

| Sesión | Tema                                           | Documentos                                                    | Práctica                                                                 |
| ------ | ---------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1      | Arquitectura, modelo de datos y permisos (RLS) | `ARQUITECTURA.md`, `MODELO_DE_DATOS.md`, `SEGURIDAD.md` §2-§3 | Recorrer la demo con los 5 roles                                         |
| 2      | Instalación desde cero y primer administrador  | `INSTALACION_Y_MIGRACION.md` §3                               | Instalar el `00` en un proyecto de prueba nuevo y crear el administrador |
| 3      | Copias, restauración y continuidad             | `INSTALACION_Y_MIGRACION.md` §5-§6; este documento §3         | Simulacro de §3.3                                                        |
| 4      | Cambios, pruebas e integración continua        | `CALIDAD_Y_PRUEBAS.md`; este documento §5                     | Un cambio pequeño de punta a punta en una rama                           |
| 5      | Backend: estado y plan                         | `docs/backend/PLAN_CONSTRUCCION.md`                           | Levantar el contenedor y la batería de pruebas                           |

**Acompañamiento:** la Oficina acompaña a DATIC durante la migración y un período posterior por acordar.

**Soporte:** hoy no hay acuerdo escrito (L-18). Propuesta para discutir: primer nivel (dudas de uso) en la Oficina de la
Secretaría Privada; segundo nivel (técnico, caídas, cuentas) en DATIC; tiempos de respuesta **por acordar**.

---

## 13. Repositorio público (D-17)

- **Hecho:** el repositorio es público por decisión de la responsable del 3-nov-2026 («Repositorio público, igual que el
  actual»; CLAUDE.md, «Plan de traslado de GitHub»).
- **Riesgo:** quien lo lea conoce la arquitectura, las tablas, las políticas y las funciones; incluye el correo
  institucional de los autores de los commits (misma fuente).
- **Controles:** sin secretos ni datos reales en el repositorio (CLAUDE.md, «Seguridad: prohibido sin excepción»;
  `.gitignore:7`); la seguridad no depende de esconder el código sino de RLS y de las funciones que revisan el rol
  (`SEGURIDAD.md` §3); falta un escáner de secretos en CI (L-10).
- **Decisión:** DATIC dice si debe seguir público o pasar a privado (en privado, las tareas de GitHub y Pages podrían
  tener costo: **por verificar**).

---

## 14. Glosario (M-1)

| Término                  | Qué es                                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| RLS                      | Seguridad por fila de PostgreSQL: la base decide, fila por fila, qué ve y cambia cada usuario.                                          |
| `anon` / `authenticated` | Roles de Supabase: quien no ha iniciado sesión / quien ya inició sesión.                                                                |
| `security definer`       | Función que corre con los permisos de su dueño; por eso debe revisar el rol del usuario por dentro.                                     |
| `aal2`                   | Nivel de la sesión cuando el usuario entró con contraseña **y** código de dos pasos (MFA).                                              |
| MFA / TOTP               | Verificación en dos pasos con un código de 6 dígitos de una app autenticadora.                                                          |
| Edge Function            | Función del servidor de Supabase escrita en Deno (TypeScript); aquí: `respaldo`, `gestion-cuentas`, `resumen-semanal`, `avisos-planes`. |
| Vault                    | Bóveda de secretos dentro de la base de Supabase.                                                                                       |
| `service_role`           | Clave de Supabase que salta la RLS; solo en el servidor, nunca en el navegador.                                                         |
| Clave publicable         | Clave pública de Supabase (`sb_publishable_…`); puede ir en la app porque la RLS protege los datos.                                     |
| PWA                      | Aplicación web que se puede instalar en el celular y abrir sin conexión.                                                                |
| `pg_cron` / `pg_net`     | Extensiones de PostgreSQL para programar tareas y hacer llamadas HTTP desde la base.                                                    |
| RPO / RTO                | Cuánto dato se puede perder / en cuánto tiempo se recupera el servicio.                                                                 |
| PGlite                   | PostgreSQL que corre dentro de Node; se usa en las pruebas automáticas.                                                                 |
| Script numerado          | Archivo `supabase/NN_*.sql` que hace un cambio de base, se puede repetir y se verifica al final.                                        |
