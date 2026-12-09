# Seguridad · Control de Entes

Expediente técnico para DATIC · Estado al 9 de diciembre de 2026. Cubre autenticación, roles y permisos, políticas RLS,
archivos, secretos, auditoría, ataques comunes, dependencias, avisos de Supabase y Ley 1581 de 2012. Criterio del proyecto:
se prefiere mostrar una debilidad honesta a una afirmación falsa. Lo no comprobado dice **«por verificar»**.

**Cómo se verificó la base:** se instaló `supabase/00_instalar_todo.sql` en un PostgreSQL real (PGlite) y se consultaron
sus catálogos: 27 tablas en `public` con RLS activo, 73 políticas (60 de tablas y 13 de archivos), 4 depósitos y 47
disparadores en `public` más 1 sobre `auth.users`. Producción tiene 26 tablas (sin `pm_avisos`, a propósito) y no tiene el
rol `ce_app` del backend.

## 0. Resumen en una página

| Tema                            | Estado                          | En una frase                                                                                                     |
| ------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Inicio de sesión                | **Cubierto**                    | Correo y contraseña; código de dos pasos (TOTP) obligatorio para el Super administrador, exigido por la base.    |
| Permisos por rol y dependencia  | **Cubierto**                    | RLS en todas las tablas; las funciones del negocio revisan el rol dentro; pruebas rol por rol en cada cambio.   |
| Archivos (PDF)                  | **Cubierto**                    | Depósitos privados, tipo y tamaño limitados, URL firmadas de 2 a 5 minutos; cada cuenta lee solo lo de su dependencia. |
| Secretos                        | **Cubierto**                    | Solo la clave publicable en el código; la construcción y el backend rechazan claves de servicio.                 |
| Auditoría                       | **Cubierto, con límites**       | Bitácora encadenada SHA-256 que no se puede editar ni borrar; no registra descargas ni cambios de `config`.     |
| Inyección SQL, XSS, CSRF        | **Cubierto**                    | Consultas parametrizadas; React escapa el texto; token Bearer, no cookies.                                       |
| Cabeceras y CSP                 | **No implementado**             | Ni CSP ni cabeceras de seguridad en la app publicada.                                                            |
| Fuerza bruta                    | **Por verificar**               | Depende de los límites de Supabase Auth; la app no bloquea cuentas.                                              |
| Dependencias                    | **0 vulnerabilidades** en lo que llega al usuario | Las encontradas están solo en herramientas de desarrollo.                                    |
| Avisos de Supabase              | **54 avisos WARN, 0 ERROR**     | El más importante: protección de contraseñas filtradas apagada (solo en plan de pago).                         |
| Ley 1581                        | **Parcial**                     | Enmascarado y celular oculto en la auditoría nueva; faltan aviso de privacidad, política, canal de titulares y cifrado. |

**Hallazgos de seguridad:**

- **S-1 · Alta · corregido.** Cualquier sesión con rol podía leer todos los PDF del depósito `soportes`. Corregido con el
  **script 46** (cada quien lee solo el PDF de un registro que ve o que subió) y el **script 47** (una ruta ajena se rechaza).
- **S-2 · Alta · cerrado de raíz.** El registro público de Supabase Auth estaba abierto y toda cuenta `@cali.gov.co` nacía
  activa. Hoy: **registro público apagado** (un intento responde HTTP 422 `signup_disabled`) y **script 45** (toda cuenta
  nueva nace inactiva y sin rol). Ninguna cuenta activa de producción nació del registro público.
- **S-3 · Media.** `config` no tiene disparador de auditoría.
- **S-4 y S-5 · Bajas.** `frontend/.env.local` no está en `.gitignore`; una barrera de construcción no reconoce el prefijo
  `sb_secret_`.

## 1. Autenticación

### 1.1 Método

Supabase Auth con correo y contraseña. **No hay** inicio de sesión con redes sociales ni con el directorio activo de la
Alcaldía (**no implementado**). La app no tiene pantalla de registro: las cuentas se crean **solo por invitación** desde
Gestión de cuentas. La app no guarda contraseñas; Supabase Auth guarda solo la huella bcrypt.

### 1.2 Sesiones

La sesión vive en el `localStorage` del navegador y cada petición lleva el token en `Authorization: Bearer`; no se usan
cookies. La duración del token está **por verificar** en el panel. Como la sesión vive en `localStorage`, la CSP (§7.6)
importa.

### 1.3 Código de verificación en dos pasos (MFA)

TOTP con app autenticadora. **Lo exige la base** (script 27): sin sesión `aal2`, `current_rol()` no reconoce al Super
administrador, y tampoco a Alcalde y Control Interno si ya lo activaron. Una sesión sin rol no puede nada (script 36).
Obligatorio para el Super administrador; recomendado para Alcalde y Control Interno; opcional para secretario y enlace.

### 1.4 Contraseñas

Mínimo 10 caracteres con letras y números, aplicado por la pantalla (ASVS pide 12; se ajusta si la política de DATIC lo
exige). El mínimo de Supabase Auth está **por verificar**. La protección contra contraseñas filtradas está apagada: solo
existe en el plan Pro o superior; depende de la decisión del plan con DATIC.

### 1.5 Recuperación de contraseña e invitaciones

La recuperación envía un enlace que regresa a la app. La función `gestion-cuentas` solo atiende a un Super administrador
activo con código de dos pasos, solo acepta correos `@cali.gov.co` y roles de una lista cerrada; invita, prepara cuentas
bloqueadas, cambia el titular de una dependencia, activa y desactiva. Cada acción queda en `cuentas_eventos` (auditada).

### 1.6 Creación automática del perfil

Toda cuenta nueva nace con rol `enlace` e **inactiva** (script 45). Defensa en profundidad: (1) registro público cerrado;
(2) script 45; (3) `gestion-cuentas` reinicia la contraseña y quita los factores de una cuenta que no nació por invitación
antes de activarla; (4) **script 48**: una cuenta inactiva solo pasa a activa por `gestion-cuentas` o el SQL Editor; un
cambio directo por la API responde 42501. Por verificar con un caso real en la app.

## 2. Roles y matriz de permisos

### 2.1 Roles

Cinco roles de usuario: `admin` (Super administrador), `alcalde` (Alcalde / Despacho), `control_interno`, `secretario` y
`enlace`. Los tres primeros son «supervisión» y ven todas las dependencias; secretario y enlace, solo la suya. El rol
`ce_app` no es de usuario: es la conexión técnica del backend, sin permisos propios; solo existe en la base de prueba. La
pantalla solo decide qué se muestra; **la seguridad real la da la base**.

### 2.2 Qué ve y qué hace cada rol, por módulo

| Módulo                                 | Super administrador                                            | Alcalde                 | Control Interno                                                     | Secretario                             | Enlace                                     |
| -------------------------------------- | -------------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------ |
| Requerimientos                         | Ve todo; registra, corrige y cierra (cualquier dependencia)    | Ve todo; escala         | Ve todo; escala                                                     | Ve y cierra lo suyo                    | Ve, registra, cierra y escala lo suyo      |
| Histórico, cumplimiento, tableros      | Todo                                                           | Todo                    | Todo                                                                | Su dependencia                         | Su dependencia                             |
| Directorio y notificaciones            | Edita; notifica                                                | Edita; notifica         | Ve; notifica                                                        | Ve lo suyo                             | Ve lo suyo                                 |
| Planes de mejoramiento                 | Administra; respaldo de Control Interno; no formula ni reporta | Solo ve                 | Valida, califica, registra la suscripción, prórrogas y evaluación   | Formula, envía, carga el plan firmado y reporta avances | Igual que secretario      |
| Auditoría y actividad                  | Ve                                                             | Ve                      | Ve                                                                  | Solo su actividad                      | Solo su actividad                          |
| Cuentas, configuración, copias, eventos | Únicamente él                                                 | No                      | No                                                                  | No                                     | No                                         |

### 2.3 Reglas de planes que la base hace cumplir

- Solo la dependencia formula causa y acciones y reporta avances; nadie valida lo que él mismo envió o reportó.
- El plan solo se suscribe cuando Control Interno validó la formulación de **todos** los hallazgos.
- **Dos firmas** en el PM_01 (representante legal y ordenador del gasto): la dependencia carga el PDF firmado; Control
  Interno **registra** la suscripción y quien cargó el PDF no la registra (scripts 43 y 51).
- Las prórrogas solo se deciden por su función; el enlace solo escala requerimientos de su dependencia (script 44).
- El requerimiento solo se cierra con `cerrar_requerimiento`, con PDF y huella obligatorios.

## 3. Políticas RLS de cada tabla

**Regla general:** todas las políticas son para `authenticated`; **ninguna para `anon`**. Lo que no tiene política está
negado. «Supervisión» = admin, alcalde y control interno; «su dependencia» = la de la cuenta.

| Tabla                         | Leer                                         | Crear                                           | Cambiar                                          | Borrar          |
| ----------------------------- | -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------ | --------------- |
| `requerimientos`              | Supervisión todo; dependencia lo suyo        | admin; enlace en su dependencia                 | Solo admin; el cierre solo por su función        | Nadie           |
| `audit_log`                   | Supervisión                                  | Solo los disparadores                           | Nadie (bloqueado)                                | Nadie           |
| `profiles`                    | Su perfil; supervisión todos                 | Solo el disparador de alta                      | Solo admin (activar, solo por la función)        | Nadie           |
| `historico_requerimientos`    | Supervisión todo; dependencia lo suyo        | Solo por la carga del Excel (admin)             | Nadie                                            | Nadie           |
| `directorio`, `notificaciones` | Supervisión todo; dependencia lo suyo       | admin y alcalde (directorio); supervisión (notificaciones) | admin y alcalde (directorio)          | Nadie           |
| `pm_planes`, `pm_hallazgos`, `pm_acciones` | Supervisión todo; dependencia lo suyo | admin y control interno; la dependencia formula | Según columnas, por guardas por rol             | admin y control interno, sin avances |
| `pm_avances`                  | Supervisión todo; dependencia lo suyo        | Solo por `pm_reportar_avance` (dependencia)     | Solo por `pm_revisar_avance`                     | Nadie directo   |
| `pm_prorrogas`                | Supervisión                                  | admin y control interno («solicitada»)          | La decisión solo por `pm_resolver_prorroga`      | Solo «solicitada» |
| `archivo_documentos`          | Supervisión todo; dependencia lo que subió   | admin, control interno y dependencia            | admin y control interno (papelera)               | Solo admin, desde la papelera |
| `config`, `entes`, `dependencias` | Toda sesión con rol                      | Solo admin                                      | Solo admin                                       | Nadie           |
| `eventos_sistema`             | Solo admin                                   | Funciones del servidor (20 por hora por usuario) | admin (marcar revisado)                         | Nadie           |

Las tres vistas usan `security_invoker = true` (aplican la RLS de quien consulta). Las escrituras sensibles son funciones
`security definer` con `search_path` fijo que revisan rol y dependencia por dentro. Estas reglas se prueban rol por rol en
PostgreSQL real en cada cambio.

## 4. Archivos (Supabase Storage)

### 4.1 Depósitos

Los cuatro son **privados** y limitan tipo y tamaño: `soportes` (PDF, 10 MB), `archivo` (PDF, Excel, Word, CSV, 50 MB),
`respaldos` (gzip y JSON, 50 MB) y `plantillas` (Word, 5 MB).

### 4.2 Políticas de los archivos

| Depósito     | Leer                                                          | Subir                                              | Borrar                         |
| ------------ | ------------------------------------------------------------- | -------------------------------------------------- | ------------------------------ |
| `soportes`   | Admin todo; los demás, el PDF de un registro que ven o subieron | admin, secretario y enlace                       | Nadie                          |
| `archivo`    | Supervisión; la dependencia lo que ella subió                 | admin, control interno; la dependencia en un plan existente | Solo admin          |
| `respaldos`  | Solo admin                                                    | Solo la función `respaldo`                         | La función borra las que pasan de 14 |
| `plantillas` | Toda sesión con rol                                           | Solo admin                                         | Solo admin                     |

Los PDF se descargan con URL firmadas de corta duración. Al cerrar un requerimiento el PDF es obligatorio y se guarda su
huella SHA-256 (la calcula el navegador; recalcularla en el servidor queda para el backend).

## 5. Llaves, secretos y variables de entorno

| Qué                                           | Dónde vive                                             | ¿En el repositorio?            |
| --------------------------------------------- | ------------------------------------------------------ | ------------------------------ |
| Dirección y **clave publicable** (`sb_publishable_…`) | Construcción de la 3.0                          | Sí: es pública por diseño      |
| `SUPABASE_SERVICE_ROLE_KEY` (salta la RLS)    | Secretos de las funciones y de GitHub Actions          | No                             |
| `RESUMEN_CLAVE`, `SITIO_URL`, `SMTP_USER`, `SMTP_PASS` | Secretos de las funciones (SMTP pendiente de DATIC) | No                          |
| `ce_proyecto_url`, `ce_resumen_clave`         | Bóveda (Vault) de Supabase, para las tareas programadas | No                            |
| `RESPALDO_CLAVE_CIFRADO`                      | Secreto de GitHub Actions (cifra la copia externa)     | No                             |
| `CE_BD_URL` (backend, rol `ce_app`)           | Entorno del servidor del backend                       | No; solo el nombre             |

La 3.0 y el backend se niegan a arrancar con una clave de servicio. **Escáner de secretos en CI: no implementado.** Quién
rota cada secreto y cada cuánto: **por definir con DATIC**.

## 6. Auditoría

### 6.1 Cómo funciona

`audit_log` guarda tabla, registro, acción, usuario (lo pone el servidor), hora, fila completa y cambios «de → a». Cada
eslabón incluye la huella SHA-256 del anterior; un candado serializa las escrituras. Disparadores impiden `UPDATE`, `DELETE`
y `TRUNCATE`; `verificar_cadena_auditoria()` recorre la cadena y señala el primer eslabón roto. En producción: 513 filas y 0
eslabones rotos. **Límite:** la fórmula no usa una clave secreta; alguien con acceso de administrador a la base podría
reconstruir la cadena; por eso se propone guardar fuera la huella del último eslabón.

### 6.2 Qué se audita

21 tablas tienen disparador de auditoría. Sin auditoría por fila: `config`, `accesos`, `eventos_sistema`,
`historico_requerimientos` (se registra cada carga) y `pm_restauraciones`.

### 6.3 El celular, oculto

Desde el script 41 la auditoría guarda solo los últimos 4 dígitos del celular. 125 filas antiguas conservan el número
completo: no se pueden borrar sin romper la cadena; lo deciden Jurídica y DATIC.

### 6.4 Lo que NO se registra

Las descargas y consultas de PDF, y los cambios de `config`.

## 7. Validaciones de entrada y ataques comunes

### 7.1 Inyección SQL

La app no arma SQL: usa la API de Supabase con parámetros. El backend usa consultas parametrizadas y una prueba que falla
si alguien arma SQL con texto.

### 7.2 XSS

La 3.0 no usa `innerHTML` ni `dangerouslySetInnerHTML`: React escapa el texto. pdf.js 3.11.174 tiene la CVE-2024-4367,
mitigada con `isEvalSupported: false`; falta actualizarlo.

### 7.3 CSRF

No aplica: el token viaja en una cabecera, no en cookies.

### 7.4 Acceso no autorizado

Lo niega la base (RLS y funciones), no la pantalla; una sesión sin rol no ve nada.

### 7.5 Validación de datos

Restricciones `check`, llaves y guardas en la base; las fechas «no futuras» usan la fecha de Colombia.

### 7.6 Cabeceras de seguridad y CSP

**No implementado.** GitHub Pages no permite cabeceras propias: la opción es una CSP con `<meta>` en la 3.0 y cabeceras en
el proxy de DATIC. El backend ya envía cabeceras de seguridad.

### 7.7 Fuerza bruta y límites de peticiones

La app no bloquea cuentas; depende de Supabase Auth (**por verificar**). Errores reportados por la app: máximo 20 por
usuario por hora. El backend limita las operaciones caras.

## 8. Dependencias vulnerables

`npm audit --omit=dev` (lo que llega al navegador): **0 vulnerabilidades**. Con herramientas de desarrollo: 1 crítica y 1
alta, en herramientas que no se publican. `pip-audit` del backend: **por verificar**. Revisión automática de dependencias en
CI: en preparación.

## 9. Avisos de seguridad de Supabase (advisors) de producción

**54 avisos, todos de nivel WARN; ninguno ERROR.**

### 9.1 Funciones sin `search_path` fijo (15)

Guardas que no son `security definer`; gravedad baja. Se corrigen con un script numerado.

### 9.2 `pg_net` en el esquema `public` (1)

Gravedad baja; se revisa con las tareas programadas.

### 9.3 Funciones `security definer` ejecutables por `anon` (11)

**Corregido** con el script 45. Las ejecutables por `authenticated` revisan el rol por dentro.

### 9.4 Contraseñas filtradas (1)

Apagada; solo existe en el plan Pro o superior. Se decide con el plan.

### 9.5 `pg_net` y el rol `ce_app` del backend (para decidir con DATIC)

La extensión `pg_net` (la que usan las tareas programadas) da a todo rol de la base acceso a su cola de llamadas HTTP y a
12 funciones de `net`. Con el rol `ce_app` del backend, quien tuviera su contraseña podría leer esa cola (por ella pasa la
clave de las tareas programadas) y, deducido y no probado, hacer que la base envíe peticiones hacia afuera. No se puede
corregir desde el proyecto (el dueño de esos objetos es Supabase). **Exposición hoy: ninguna**, porque `ce_app` no existe en
producción.

| Opción                                    | Qué es                                                                                       |
| ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| A. Aceptar con controles                  | La contraseña de `ce_app` solo en el servidor; el backend prohíbe nombrar `net.`, `vault.` y `cron.` |
| B. Limitar por red                        | Solo la dirección del backend puede conectarse a la base (si el plan lo permite)            |
| C. Otro mecanismo para las tareas         | Programar las tareas desde fuera (GitHub Actions o un servidor de DATIC)                     |
| D. Base donde DATIC controle extensiones  | Supabase autoalojado o PostgreSQL propio                                                     |

Decisión: con DATIC, **antes** de llevar `ce_app` a producción.

## 10. Ley 1581 de 2012 (datos personales)

### 10.1 Qué datos personales se guardan

Nombre y correo de funcionarios; nombre, celular y correo de titulares de dependencias (directorio); titulares de entes; y
texto libre que puede citar ciudadanos (asunto de requerimientos y PDF). No hay columnas de cédula.

### 10.2 Cómo se protegen hoy

Acceso por rol en la base, auditoría, enmascarado en pantalla, celular oculto en la auditoría nueva, copia externa cifrada.

### 10.3 Qué falta

| Falta                                                                     | Gravedad |
| ------------------------------------------------------------------------- | -------- |
| Aviso de privacidad en la app                                             | Alta     |
| Política de tratamiento de la Alcaldía aplicada a esta app (decreto por verificar) | Alta |
| Canal y registro de consultas y reclamos de titulares                     | Alta     |
| Contratos con encargados (Supabase, GitHub, correo) y transmisión internacional (base en East US) | Alta |
| Procedimiento de incidentes de seguridad                                  | Alta     |
| Inscripción en el Registro Nacional de Bases de Datos                     | Media    |
| Retención y borrado según la TRD                                          | Media    |
| Cifrado del celular (pgcrypto con la clave en Vault; decidido, sin hacer) | Media    |
| Cifrado de las copias dentro de Supabase                                  | Media    |

## 11. Debilidades que deben volverse tareas

| Debilidad                                          | Gravedad | Propuesta                                         |
| -------------------------------------------------- | -------- | ------------------------------------------------- |
| Sin CSP ni cabeceras de seguridad                  | Alta     | CSP con `<meta>` en la 3.0; cabeceras en el proxy de DATIC |
| Contraseñas filtradas sin revisar                  | Alta     | Plan de pago y activarla                          |
| `pg_net` al alcance de `ce_app`                    | Alta antes de producción | Elegir con DATIC una opción de §9.5 |
| Ley 1581 (aviso, política, titulares, contratos)   | Alta     | Jurídica, DATIC y Planeación                      |
| `config` sin auditoría                             | Media    | Disparador de auditoría en `config`               |
| Descargas de PDF no registradas                    | Media    | Registro de descargas (backend)                   |
| MFA obligatorio solo para el Super administrador   | Media    | Obligatorio para Control Interno y Alcalde        |
| Mínimo de contraseña solo en pantalla              | Media    | Fijarlo en Supabase Auth                          |
| 15 funciones sin `search_path` fijo                | Baja     | Script numerado                                   |
| `.env.local` fuera de `.gitignore`; sin escáner de secretos | Baja | Agregar la regla y un escáner en CI          |

## 12. Lo que quedó «por verificar»

1. Duración del token, mínimo de contraseña y límites de intentos configurados en Supabase Auth.
2. Plan de Supabase que se elija con DATIC.
3. `pip-audit` del backend.
4. Igualdad completa entre las políticas y funciones de producción y las del repositorio.
5. Número del decreto de la política de tratamiento de datos de la Alcaldía.
6. Casos reales en la app: cerrar un requerimiento con PDF, «Activar» una cuenta, cargar el plan firmado y registrar la
   suscripción.
7. `pg_net`: que `ce_app` pueda de verdad enviar peticiones hacia afuera (deducido, no probado).
