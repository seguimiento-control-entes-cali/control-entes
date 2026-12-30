# Seguridad · Control de Entes

Expediente técnico para DATIC · Estado al 29 de diciembre de 2026. Cubre autenticación, roles y permisos, políticas RLS,
archivos, secretos, auditoría, ataques comunes, dependencias, y Ley 1581 de 2012.

**Cómo se verificó la base:** se instaló `supabase/00_instalar_todo.sql` en un PostgreSQL real (PGlite) y se consultaron
sus catálogos: 30 tablas en `public` con RLS activo, 77 políticas (64 de tablas y 13 de archivos), 4 depósitos y 59
disparadores en `public` más 1 sobre `auth.users`. Producción tiene todas menos `pm_avisos` (a propósito) y, desde que la 3.0
se conectó al backend, el rol `ce_app` (su contraseña vive solo en el entorno del servidor `control-entes-backend`).

## 0. Resumen en una página

| Tema                           | Estado                                            | En una frase                                                                                                           |
| ------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Inicio de sesión               | **Cubierto**                                      | Correo y contraseña; código de dos pasos (TOTP) obligatorio para el Super administrador, exigido por la base.          |
| Permisos por rol y dependencia | **Cubierto**                                      | RLS en todas las tablas; las funciones del negocio revisan el rol dentro; pruebas rol por rol en cada cambio.          |
| Archivos (PDF)                 | **Cubierto**                                      | Depósitos privados, tipo y tamaño limitados, URL firmadas de 2 a 5 minutos; cada cuenta lee solo lo de su dependencia. |
| Secretos                       | **Cubierto**                                      | Solo la clave publicable en el código; la construcción y el backend rechazan claves de servicio.                       |
| Auditoría                      | **Cubierto**                                      | Bitácora encadenada SHA-256 que no se puede editar ni borrar.                                                          |
| Inyección SQL, XSS, CSRF       | **Cubierto**                                      | Consultas parametrizadas; React escapa el texto; token Bearer, no cookies.                                             |
| Dependencias                   | **0 vulnerabilidades** en lo que llega al usuario | Revisión automática en cada cambio (gitleaks, npm audit, pip-audit, Trivy).                                            |
| Ley 1581                       | **En preparación con DATIC**                      | Acceso por rol, enmascarado y celular oculto en la auditoría nueva; borradores del aviso y la política listos.         |

## 1. Autenticación

### 1.1 Método

Supabase Auth con correo y contraseña. La app no tiene pantalla de registro: las cuentas se crean **solo por invitación** desde
Gestión de cuentas. La app no guarda contraseñas; Supabase Auth guarda solo la huella bcrypt.

### 1.2 Sesiones

La sesión vive en el `localStorage` del navegador y cada petición lleva el token en `Authorization: Bearer`; no se usan
cookies. Tras 30 minutos sin actividad la app cierra la sesión en ese equipo, con aviso 2 minutos antes; también al reabrir el
navegador o despertar el equipo pasado ese tiempo.

### 1.3 Código de verificación en dos pasos (MFA)

TOTP con app autenticadora. **Lo exige la base** (script 27): sin sesión `aal2`, `current_rol()` no reconoce al Super
administrador, y tampoco a Alcalde y Control Interno si ya lo activaron. Una sesión sin rol no puede nada (script 36).
Obligatorio para el Super administrador; disponible para todos los demás roles.

### 1.4 Contraseñas

Mínimo 10 caracteres con letras y números. Supabase Auth guarda solo la huella bcrypt.

### 1.5 Recuperación de contraseña e invitaciones

La recuperación envía un enlace que regresa a la app. La función `gestion-cuentas` solo atiende a un Super administrador
activo con código de dos pasos, solo acepta correos `@cali.gov.co` y roles de una lista cerrada; invita, prepara cuentas
bloqueadas, cambia el titular de una dependencia, activa y desactiva. Cada acción queda en `cuentas_eventos` (auditada).

### 1.6 Creación automática del perfil

Toda cuenta nueva nace con rol `enlace` e **inactiva** (script 45). Defensa en profundidad: (1) registro público cerrado;
(2) script 45; (3) `gestion-cuentas` reinicia la contraseña y quita los factores de una cuenta que no nació por invitación
antes de activarla; (4) **script 48**: una cuenta inactiva solo pasa a activa por `gestion-cuentas` o el SQL Editor; un
cambio directo por la API responde 42501.

## 2. Roles y matriz de permisos

### 2.1 Roles

Cinco roles de usuario: `admin` (Super administrador), `alcalde` (Alcalde / Despacho), `control_interno`, `secretario` y
`enlace`. Los tres primeros son «supervisión» y ven todas las dependencias; secretario y enlace, solo la suya. El rol
`ce_app` no es de usuario: es la conexión técnica del backend, sin permisos propios: solo puede convertirse en `authenticated`, en prueba y en producción. La
pantalla solo decide qué se muestra; **la seguridad real la da la base**.

### 2.2 Qué ve y qué hace cada rol, por módulo

| Módulo                                  | Super administrador                                            | Alcalde         | Control Interno                                                   | Secretario                                              | Enlace                                |
| --------------------------------------- | -------------------------------------------------------------- | --------------- | ----------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------- |
| Requerimientos                          | Ve todo; registra, corrige y cierra (cualquier dependencia)    | Ve todo; escala | Ve todo; escala                                                   | Ve y cierra lo suyo                                     | Ve, registra, cierra y escala lo suyo |
| Histórico, cumplimiento, tableros       | Todo                                                           | Todo            | Todo                                                              | Su dependencia                                          | Su dependencia                        |
| Directorio y notificaciones             | Edita; notifica                                                | Edita; notifica | Ve; notifica                                                      | Ve lo suyo                                              | Ve lo suyo                            |
| Planes de mejoramiento                  | Administra; respaldo de Control Interno; no formula ni reporta | Solo ve         | Valida, califica, registra la suscripción, prórrogas y evaluación | Formula, envía, carga el plan firmado y reporta avances | Igual que secretario                  |
| Auditoría y actividad                   | Ve                                                             | Ve              | Ve                                                                | Solo su actividad                                       | Solo su actividad                     |
| Cuentas, configuración, copias, eventos | Únicamente él                                                  | No              | No                                                                | No                                                      | No                                    |

### 2.3 Reglas de planes que la base hace cumplir

- Solo la dependencia formula causa y acciones y reporta avances; nadie valida lo que él mismo envió o reportó.
- El plan solo se suscribe cuando Control Interno validó la formulación de **todos** los hallazgos.
- **Dos firmas** en el PM_01 (representante legal y ordenador del gasto): la dependencia carga el PDF firmado; Control
  Interno **registra** la suscripción y quien cargó el PDF no la registra (scripts 43 y 51).
- Las prórrogas solo se deciden por su función; el enlace solo escala requerimientos de su dependencia.
- El requerimiento solo se cierra con `cerrar_requerimiento`, con PDF y huella obligatorios.

## 3. Políticas RLS de cada tabla

**Regla general:** todas las políticas son para `authenticated`; **ninguna para `anon`**. Lo que no tiene política está
negado. «Supervisión» = admin, alcalde y control interno; «su dependencia» = la de la cuenta.

| Tabla                                      | Leer                                       | Crear                                                      | Cambiar                                     | Borrar                               |
| ------------------------------------------ | ------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------- | ------------------------------------ |
| `requerimientos`                           | Supervisión todo; dependencia lo suyo      | admin; enlace en su dependencia                            | Solo admin; el cierre solo por su función   | Nadie                                |
| `audit_log`                                | Supervisión                                | Solo los disparadores                                      | Nadie (bloqueado)                           | Nadie                                |
| `profiles`                                 | Su perfil; supervisión todos               | Solo el disparador de alta                                 | Solo admin (activar, solo por la función)   | Nadie                                |
| `historico_requerimientos`                 | Supervisión todo; dependencia lo suyo      | Solo por la carga del Excel (admin)                        | Nadie                                       | Nadie                                |
| `directorio`, `notificaciones`             | Supervisión todo; dependencia lo suyo      | admin y alcalde (directorio); supervisión (notificaciones) | admin y alcalde (directorio)                | Nadie                                |
| `pm_planes`, `pm_hallazgos`, `pm_acciones` | Supervisión todo; dependencia lo suyo      | admin y control interno; la dependencia formula            | Según columnas, por guardas por rol         | admin y control interno, sin avances |
| `pm_avances`                               | Supervisión todo; dependencia lo suyo      | Solo por `pm_reportar_avance` (dependencia)                | Solo por `pm_revisar_avance`                | Nadie directo                        |
| `pm_prorrogas`                             | Supervisión                                | admin y control interno («solicitada»)                     | La decisión solo por `pm_resolver_prorroga` | Solo «solicitada»                    |
| `archivo_documentos`                       | Supervisión todo; dependencia lo que subió | admin, control interno y dependencia                       | admin y control interno (papelera)          | Solo admin, desde la papelera        |
| `config`, `entes`, `dependencias`          | Toda sesión con rol                        | Solo admin                                                 | Solo admin                                  | Nadie                                |
| `eventos_sistema`                          | Solo admin                                 | Funciones del servidor (20 por hora por usuario)           | admin (marcar revisado)                     | Nadie                                |

Las tres vistas usan `security_invoker = true` (aplican la RLS de quien consulta). Las escrituras sensibles son funciones
`security definer` con `search_path` fijo que revisan rol y dependencia por dentro. Estas reglas se prueban rol por rol en
PostgreSQL real en cada cambio.

## 4. Archivos (Supabase Storage)

### 4.1 Depósitos

Los cuatro son **privados** y limitan tipo y tamaño: `soportes` (PDF, 10 MB), `archivo` (PDF, Excel, Word, CSV, 50 MB),
`respaldos` (gzip y JSON, 50 MB) y `plantillas` (Word, 5 MB).

### 4.2 Políticas de los archivos

| Depósito     | Leer                                                            | Subir                                                       | Borrar                               |
| ------------ | --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------ |
| `soportes`   | Admin todo; los demás, el PDF de un registro que ven o subieron | admin, secretario y enlace                                  | Nadie                                |
| `archivo`    | Supervisión; la dependencia lo que ella subió                   | admin, control interno; la dependencia en un plan existente | Solo admin                           |
| `respaldos`  | Solo admin                                                      | Solo la función `respaldo`                                  | La función borra las que pasan de 14 |
| `plantillas` | Toda sesión con rol                                             | Solo admin                                                  | Solo admin                           |

Los PDF se descargan con URL firmadas de corta duración. Al cerrar un requerimiento el PDF es obligatorio y se guarda su
huella SHA-256.

## 5. Llaves, secretos y variables de entorno

| Qué                                                    | Dónde vive                                              | ¿En el repositorio?       |
| ------------------------------------------------------ | ------------------------------------------------------- | ------------------------- |
| Dirección y **clave publicable** (`sb_publishable_…`)  | Construcción de la 3.0                                  | Sí: es pública por diseño |
| `SUPABASE_SERVICE_ROLE_KEY` (salta la RLS)             | Secretos de las funciones y de GitHub Actions           | No                        |
| `RESUMEN_CLAVE`, `RESPALDO_CLAVE`, `SITIO_URL`, `SMTP_USER`, `SMTP_PASS` | Secretos de las funciones (`SMTP_PASS` es una contraseña de aplicación de la cuenta institucional, solo para enviar los avisos) | No                        |
| `ce_proyecto_url`, `ce_resumen_clave`                  | Bóveda (Vault) de Supabase, para las tareas programadas | No                        |
| `RESPALDO_CLAVE_CIFRADO`                               | Secreto de GitHub Actions (cifra la copia externa)      | No                        |
| `CE_BD_URL` (backend, rol `ce_app`)                    | Entorno del servidor del backend                        | No; solo el nombre        |

La 3.0 y el backend se niegan a arrancar con una clave de servicio. En cada cambio, `gitleaks` revisa que ningún secreto
entre al repositorio.

## 6. Auditoría

### 6.1 Cómo funciona

`audit_log` guarda tabla, registro, acción, usuario (lo pone el servidor), hora, fila completa y cambios «de → a». Cada
eslabón incluye la huella SHA-256 del anterior; un candado serializa las escrituras. Disparadores impiden `UPDATE`, `DELETE`
y `TRUNCATE`; `verificar_cadena_auditoria()` recorre la cadena y señala el primer eslabón roto. En producción, al 29-dic-2026: más de 600 filas y 0
eslabones rotos.

### 6.2 Qué se audita

25 tablas tienen disparador de auditoría (24 en producción, sin `pm_avisos`), entre ellas la configuración, el registro de descargas y los avisos de vencimiento enviados (`req_avisos`). La app
registra cada descarga antes de entregar el archivo.

### 6.3 El celular, oculto

Desde el script 41 la auditoría guarda solo los últimos 4 dígitos del celular.

## 7. Validaciones de entrada y ataques comunes

### 7.1 Inyección SQL

La app no arma SQL: usa la API de Supabase con parámetros. El backend usa consultas parametrizadas y una prueba que falla
si alguien arma SQL con texto.

### 7.2 XSS

La 3.0 no usa `innerHTML` ni `dangerouslySetInnerHTML`: React escapa el texto. El visor de PDF corre con `isEvalSupported: false`.

### 7.3 CSRF

No aplica: el token viaja en una cabecera, no en cookies.

### 7.4 Acceso no autorizado

Lo niega la base (RLS y funciones), no la pantalla; una sesión sin rol no ve nada.

### 7.5 Validación de datos

Restricciones `check`, llaves y guardas en la base; las fechas «no futuras» usan la fecha de Colombia.

### 7.6 Límites de peticiones

Supabase Auth limita los intentos de ingreso. Errores reportados por la app: máximo 20 por usuario por hora.

## 8. Dependencias

`npm audit --omit=dev` (lo que llega al navegador): **0 vulnerabilidades**. En GitHub Actions corren en cada cambio y cada semana: `gitleaks` (secretos en el
repositorio), `npm audit`, `pip-audit` (backend), Trivy (contenedor del backend) y Dependabot. Un hallazgo alto o crítico
en lo que se publica marca el cambio en rojo.

## 9. Ley 1581 de 2012 (datos personales)

### 9.1 Qué datos personales se guardan

Nombre y correo de funcionarios; nombre, celular y correo de titulares de dependencias (directorio); titulares de entes; y
texto libre que puede citar ciudadanos (asunto de requerimientos y PDF). No hay columnas de cédula.

### 9.2 Cómo se protegen hoy

Acceso por rol en la base, auditoría, enmascarado en pantalla, celular oculto en la auditoría nueva, copia externa cifrada.
