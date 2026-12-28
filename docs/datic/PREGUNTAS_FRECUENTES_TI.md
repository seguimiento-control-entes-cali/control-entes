# Preguntas frecuentes de TI · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
Estado al 16 de diciembre de 2026.

- **Qué es:** las 30 preguntas que con más probabilidad hará un equipo de TI de una entidad pública al recibir esta
  aplicación, con una respuesta técnica corta y su fuente. El detalle está en los demás documentos de esta carpeta.
- **Fuentes:** el repositorio y las evidencias de producción del 7-dic-2026 (`docs/datic/evidencias/`). Lo no comprobado dice **«por verificar»**; lo que aún debe acordarse dice
  **«Por definir con DATIC»**.
- Sin datos personales, correos reales ni claves.

---

## A. La aplicación

### 1. ¿Qué hace y quién la usa?

Registra los requerimientos de los entes de control, los asigna a una dependencia, controla el plazo con un semáforo y
recibe la respuesta (radicado ORFEO de salida y PDF); además gestiona los planes de mejoramiento (formulación, validación
por Control Interno, avances, prórrogas, exportación a formatos oficiales) (`FUNCIONALIDADES.md` §3). Cinco roles en la base:
`admin`, `alcalde`, `control_interno`, `secretario` y `enlace` (`supabase/01_schema.sql`). Cuentas en
producción (conteo del 7-dic-2026): **32 perfiles, 4 activos**.

### 2. ¿Con qué tecnologías está construida?

Una interfaz web instalable (PWA): la **3.0** (React 18.3.1, TypeScript 5.8.3, Vite 6.4.5, supabase-js 2.118.0), la única
en uso y la que se entrega. La **2.6.2** (JavaScript en un solo `index.html`, supabase-js 2.45.4) está **retirada** desde el
20-nov-2026: su dirección redirige a `/v3/` (`src/index.html`); su código sigue en `src/`.
Servicios de **Supabase**: PostgreSQL 17.11 con RLS, Auth, Storage y 4 Edge Functions en Deno. **Backend propio** en
Python 3.12 + FastAPI 0.165.0 + asyncpg, conectado a la 3.0 por grupos: hoy solo el grupo «lectura», en modo solo lectura (`ARQUITECTURA.md` §1-§2). Publicación en **GitHub Pages**; no se
usa Vercel (`ARQUITECTURA.md` §1).

### 3. ¿Funciona en celular y sin internet? ¿Qué navegadores?

Se instala como app y el diseño se adapta al celular (barra inferior con hasta 4 accesos por rol,
`frontend/src/dominio/menu.ts`). El _service worker_ guarda **solo la aplicación, nunca datos**
(`frontend/vite.config.ts`): sin conexión abre, pero los datos necesitan internet. Se probó en Edge (recorrido
de 71 pantallas con los 5 roles, `docs/migracion/README.md`) y Chrome (`ARQUITECTURA.md` §1). Lista
oficial de navegadores soportados: **por verificar** (no está escrita).

### 4. ¿Se integra con ORFEO u otros sistemas?

**No hay integración por API con ORFEO.** La app solo guarda el **número** del radicado de salida (10 a 20 dígitos, validado
por la base, `supabase/39_alinear_permisos_planes.sql`) y el PDF de la respuesta; búsqueda de llamadas HTTP a ORFEO en
`frontend/src`, `supabase/functions` y `backend/src`: ninguna. Los datos de ORFEO llegan por el **Excel de
control**, que el Super administrador carga en la app (`FUNCIONALIDADES.md` §3.4). WhatsApp y correo se abren con enlaces
`wa.me` y `mailto:`/Gmail; la persona envía el mensaje a mano (`frontend/src/dominio/notificaciones.ts`;
`frontend/src/dominio/requerimientos.ts`). Con el SIA Contralorías solo se anota la fecha de cargue
(`FUNCIONALIDADES.md` §3.5). No hay otras integraciones.

### 5. ¿La app envía correos automáticos?

Están construidos pero **apagados**: el resumen semanal (tarea desactivada) y el aviso diario de planes (script 24 no
instalado en producción) necesitan una cuenta SMTP institucional que no existe todavía (`SMTP_USER`, `SMTP_PASS`)
(`FUNCIONALIDADES.md` §6.1). Las invitaciones y la recuperación de contraseña los envía Supabase Auth; el correo por defecto
de Supabase permite pocos envíos por hora (`INSTALACION_Y_MIGRACION.md` §3.4).

## B. Seguridad

### 6. ¿Cómo ingresan los usuarios? ¿Hay doble factor (MFA)?

Supabase Auth con correo y contraseña (`frontend/src/datos/supabase/index.ts`). Código TOTP de app autenticadora. El MFA lo **exige la base**, no solo la pantalla: sin sesión `aal2`, `current_rol()` no reconoce al Super
administrador, y tampoco al Alcalde ni a Control Interno si ya lo activaron. Para
secretario y enlace es opcional. El Super administrador invita o crea las cuentas solo con
correo `@cali.gov.co` (`supabase/functions/gestion-cuentas/index.ts`). **Las cuentas se crean solo por invitación:** el registro público de Supabase Auth está cerrado en prueba y producción (`disable_signup: true`; un intento de registro responde HTTP 422 `signup_disabled`; pregunta 10). Como segunda barrera, desde el script 45 toda cuenta nueva nace inactiva y sin rol hasta que el Super administrador la active.

### 7. ¿Se integra con el directorio activo o con inicio de sesión único?

**No.** No hay código de OAuth, SSO ni LDAP (búsqueda de `signInWithOAuth`/`signInWithSSO`: sin resultados); las cuentas son
propias de Supabase Auth (`SEGURIDAD.md` §1.1). Integrarlo es una decisión pendiente con DATIC (`INSTALACION_Y_MIGRACION.md`
§8, punto 9).

### 8. ¿Cómo se guardan las contraseñas y las sesiones?

La app no guarda contraseñas (`profiles` no tiene columna de clave, `supabase/01_schema.sql`); Supabase Auth guarda la
huella bcrypt (documentación oficial de Supabase, citada en `SEGURIDAD.md` §1.1). Regla de la app: 10 caracteres o más con
letras y números, **aplicada solo en la pantalla** (`frontend/src/dominio/seguridad.ts`); el mínimo de Supabase Auth está
**por verificar**. La sesión es un token en `localStorage`, enviado como `Authorization: Bearer`, sin cookies; su duración
está **por verificar** en el panel (`SEGURIDAD.md` §1.2). La protección contra contraseñas filtradas está apagada y solo
existe en el plan Pro (`SEGURIDAD.md` §1.4).

### 9. ¿Cómo se controla qué ve y qué cambia cada usuario?

En la **base**: RLS activo en todas las tablas (27 en el repositorio, 26 en producción), políticas solo para
`authenticated`, ninguna para `anon`, y funciones `security definer` que revisan rol y dependencia antes de cerrar, validar o
resolver (`SEGURIDAD.md` §3). La pantalla solo oculta lo que el rol no ve (`frontend/src/dominio/roles.ts`). Matriz
completa por rol y módulo: `MATRIZ_PERMISOS_ROLES.md` y `SEGURIDAD.md` §2.2.

### 10. ¿Qué debilidades de seguridad conocidas tiene hoy?

Las dos más serias **ya están corregidas en producción**. (1) **Cualquier cuenta activa podía
leer todos los PDF del depósito `soportes`** (S-1): corregido con el script 46 (`supabase/46_soportes_por_dependencia.sql`;
validación en `docs/backend/VALIDACION_SCRIPT_46.md`), ejecutado en prueba y producción con 5/5 verificaciones; ahora cada
quien lee solo el PDF de un registro que puede ver o que subió, y el Super administrador todos. Una ruta ajena pasada a `cerrar_requerimiento` o `pm_reportar_avance` también se rechaza (script 47; L-02). (2) El **registro público de Supabase Auth abierto** con alta automática de cuentas `@cali.gov.co`
(S-2), **está cerrado de raíz**: primero el script 45 (`supabase/45_cuentas_nuevas_inactivas.sql`; validación
en `docs/backend/VALIDACION_SCRIPT_45.md`), ejecutado en prueba y en producción con 8/8 verificaciones, hizo que toda cuenta
nueva nazca inactiva y sin rol; después, por decisión de la responsable, se **cerró el registro público** en prueba y
producción (`disable_signup: true`; un registro de prueba responde HTTP 422 `signup_disabled`; la invitación desde el panel
de Supabase sigue funcionando; desde Gestión de cuentas, por verificar en prueba; `GOBIERNO_Y_OPERACION.md` §6.1). Las cuentas se crean solo por invitación y el 45 queda como segunda barrera.
El caso de «invitar» o «activar» sobre una cuenta que no nació por invitación (L-53) está corregido y desplegado en prueba y en producción; falta comprobarlo con un caso real. El mismo script 45 quitó a `anon` las 11 funciones `security definer`
que podía ejecutar sin sesión. Lo que sigue abierto: sin CSP y contraseñas filtradas sin revisar. Lista completa y priorizada:
`LIMITACIONES_Y_PENDIENTES.md` §2-§4 (`SEGURIDAD.md` S-1 y S-2).

### 11. ¿Está protegida contra inyección SQL, XSS y CSRF?

**Inyección SQL:** las apps no arman SQL, usan la API de Supabase con parámetros; el backend usa consultas parametrizadas y una
prueba que falla si alguien arma SQL con texto (`backend/tests/unit/test_candados_sql.py`). **XSS:** la 3.0 no usa
`dangerouslySetInnerHTML` ni `innerHTML` (React escapa el texto); la 2.6.2 tiene 103 `innerHTML` con una función de escape, sin
revisión una a una. **CSRF:** no aplica porque el token viaja en una cabecera y no en cookies. **CSP: no implementada**
(`SEGURIDAD.md` §7).

### 12. ¿Hay claves o secretos en el código?

Solo la **clave publicable** de Supabase (`sb_publishable_…`), pública por diseño y protegida por RLS. La construcción de la
3.0 y el backend se niegan a arrancar con una clave de servicio (`frontend/src/config/entorno.ts`;
`backend/src/control_entes/core/config.py`); la de la 2.6.2 rechaza `service_role` pero no `sb_secret_` (S-5). Los
secretos viven en Supabase (funciones y Vault) y en GitHub Actions; en el repositorio solo están sus nombres
(`SEGURIDAD.md` §5; `INSTALACION_Y_MIGRACION.md` §4). El escáner gitleaks corre en cada cambio (`.github/workflows/secretos.yml`).

### 13. ¿Tiene dependencias vulnerables? ¿Se ha hecho prueba de penetración?

`npm audit --omit=dev` (lo que llega al navegador): **0 vulnerabilidades** en las dos apps. Fuera de npm, pdf.js 3.11.174 (en `vendor/`) tiene la CVE-2024-4367, mitigada con `isEvalSupported: false` (`frontend/src/features/planes/leer-plan.ts`; `LIMITACIONES_Y_PENDIENTES.md` L-43). En las herramientas de
desarrollo: 0 altas y 0 críticas (`SEGURIDAD.md` §8). `npm audit`, `pip-audit` y Trivy corren en cada cambio
(`.github/workflows/vulnerabilidades.yml`). Los avisos de seguridad de Supabase
en producción son 54, todos WARN, ninguno ERROR (`evidencias/advisors_seguridad_produccion_2026-12-07.md`). **No se ha hecho
prueba de penetración externa**; se pregunta a DATIC si la exige (`DOCUMENTO_DATIC.md` §9, punto 10).

### 14. ¿Hay auditoría? ¿Se puede alterar?

Sí. `audit_log` guarda tabla, acción, usuario (lo pone el servidor), hora, fila completa y cambios «de → a», encadenados con
SHA-256; disparadores impiden `UPDATE`, `DELETE` y `TRUNCATE`, y `verificar_cadena_auditoria()` comprueba la cadena
(`supabase/01_schema.sql`). En producción: 550 filas y 0 eslabones rotos (`docs/backend/EJECUCION_GESTION_CUENTAS_PR_240.md`). Límites: alguien con acceso de administrador a la base podría reconstruir la cadena (no usa clave secreta); los
cambios de `config` se auditan desde el script 52; las descargas de archivos desde la 3.0 quedan registradas con
`registrar_descarga` (script 53); una lectura directa por la API de Storage no (`SEGURIDAD.md` §6).

### 15. ¿Qué datos personales guarda y cómo cumple la Ley 1581 de 2012?

Nombre y correo de funcionarios; nombre, celular y correo de titulares de dependencias (directorio); titulares de entes; y
texto libre que puede citar ciudadanos (asunto de requerimientos y PDF). No hay columnas de cédula (`SEGURIDAD.md` §10.1).
Protección hoy: acceso por rol, auditoría, enmascarado en pantalla, celular oculto en la auditoría nueva (script 41), copia
diaria y copia externa cifradas. El aviso de privacidad está construido en la 3.0 (correo provisional, sin revisión de DATIC). **Falta:** política aplicada, canal de titulares, contratos con encargados, procedimiento
de incidentes, ocultar el celular en claro (el cifrado del script 42 está ejecutado; falta retirar la columna en claro, paso C6) y retención (`SEGURIDAD.md` §10.3). Revisa:
DATIC, que pide concepto jurídico si lo considera necesario.

### 16. ¿Dónde están físicamente los datos?

En el proyecto de Supabase de producción, región **East US** (Estados Unidos). Es
transmisión internacional de datos: el contrato con Supabase y su tratamiento bajo la Ley 1581 están **por verificar** (P6,
`SEGURIDAD.md` §10.3). El backend en preproducción corre en Render, región Virginia (EE. UU.), y hoy solo maneja la base
de **prueba** con datos ficticios (`ARQUITECTURA.md` §1); antes de pasarle datos reales va el aviso de Ley 1581. La copia externa cifrada se guarda como artefacto de GitHub Actions (`INSTALACION_Y_MIGRACION.md` §6).

## C. Operación y continuidad

### 17. ¿Hay copias de seguridad? ¿Cuánto se puede perder y en cuánto se recupera?

Copia **diaria** de todas las tablas, cifrada con AES-256-GCM (11:00 p. m. de Colombia, se conservan 14), en un depósito privado del mismo proyecto,
verificada; copia **externa semanal** cifrada con AES-256, guardada 90 días en GitHub; ZIP de
archivos a mano desde Configuración (`INSTALACION_Y_MIGRACION.md` §6). **RPO:** hasta 1 día. **RTO y simulacro periódico:
no acordados** (`docs/RESPALDOS.md`). Huecos: el depósito `plantillas` no tiene respaldo y las cuentas de `auth.users`
no están en la copia (`INSTALACION_Y_MIGRACION.md` §5.1).

### 18. ¿Se ha probado restaurar?

Sí, **en el mismo proyecto de prueba**: copia descargada, `restaurar.sql` ejecutado sin error y huellas de datos
y de auditoría idénticas antes y después (`INSTALACION_Y_MIGRACION.md` §5.1). También **en un servidor nuevo**, con datos
ficticios y dentro de GitHub Actions: se borra el origen y se recuperan base, cuentas, datos y archivos, con huellas iguales y los 5
roles ingresando (`docs/backend/ENSAYO_RECUPERACION.md`). **Falta** hacerlo en un proyecto real en la nube o en el servidor de la Alcaldía
y medir el tiempo con personas (`INSTALACION_Y_MIGRACION.md` §9).

### 19. ¿Qué disponibilidad tiene y quién da soporte?

No hay acuerdo de nivel de servicio. Hoy depende de GitHub Pages y del **plan gratuito** de Supabase, que no da garantía ni
copias del proveedor y pausa el proyecto por inactividad; una tarea de GitHub lo consulta dos veces al día para evitarlo
(`ARQUITECTURA.md` §2.5, §6; `.github/workflows/mantener-activo.yml`). La cuota de transferencia es una sola para prueba y
producción, y las pruebas la superaron en el ciclo que cierra el 25 de diciembre de 2026; por eso están detenidas
(`LIMITACIONES_Y_PENDIENTES.md` L-64). No existe documento de operación y soporte
(AD-22); solo un plazo objetivo de 5 días hábiles para reportes de vulnerabilidades (`SECURITY.md`). Quién da soporte después
de la entrega: **Por definir con DATIC** (responsable y horario).

### 20. ¿Soporta 240 usuarios a la vez?

Es la meta: hoy la usan unas 80 personas y, por decisión de la responsable, debe aguantar **240 a la vez** (el
triple) con menos de 2 segundos por pantalla (`docs/backend/PLAN_CONSTRUCCION.md`; `docs/HOJA_DE_RUTA_README.md`).
**La prueba de carga B-44 se hizo el 8-dic-2026** (`docs/backend/PRUEBA_CARGA_B44.md` §8):

- Con los **datos de hoy**, contra la base de prueba (mismo plan gratuito que producción) y con 2 procesos del backend y
  20 conexiones por proceso, **80, 150 y 240 usuarios cumplen en 4 de 5 corridas** (p95 de 0,11 a 1,07 s y 0 errores);
  una corrida de 150 no cumplió y su causa no se determinó.
- Con **10 veces** el volumen cumple después del script 49 (p95 peor 0,546 s, 0 errores 5xx).
- Con **100 veces** el volumen, medido de nuevo el 18-dic-2026, no hay errores 5xx; el histórico completo **no cumple** (p95
  de 2,07 y 2,76 s) y pidiendo solo una vigencia sí (0,60 y 0,68 s).

En esas corridas el backend y el generador de carga compartieron la máquina de GitHub. El 19 y el 20-dic-2026 se repitió
**contra el servidor de prueba en Render**, con datos ficticios y solo lecturas (§12.1):

- Volumen de **hoy**, 240 usuarios: cumple (p95 peor 0,409 s).
- Volumen de dentro de **5 años**: 80 y 150 usuarios cumplen. Con 240, **no cumple** si cada vez se baja la lista completa
  del histórico (2,33 y 2,18 s) y cumple si no se vuelve a bajar lo que no cambió, como hará la 3.0 al leer del backend (0,298 s). Esto último
  mide a quien ya tiene la lista abierta, no a 240 personas cargándola completa al mismo tiempo.

La causa probable es la CPU del plan Starter de Render (**por verificar**); la memoria no se ha medido. Puntos a vigilar: el candado global de la auditoría serializa las escrituras auditadas
(`MODELO_DE_DATOS.md` §11, punto 6) y los límites del plan gratuito de Supabase (**por verificar**). Los datos hoy son pequeños: una copia completa pesa entre 352 y 414 KB
(`INSTALACION_Y_MIGRACION.md` §2).

### 21. ¿Hay monitoreo y alertas?

Parcial. Los errores del navegador llegan a «Configuración → Salud del sistema» (tabla `eventos_sistema`, máximo 20 por usuario
por hora) y las copias registran su resultado allí; el backend escribe registros JSON sin datos personales. **Nadie recibe un
aviso automático** fuera de GitHub cuando falla una copia o se rompe la cadena (`AUDITORIA_COMPLETA_7DIC.md` §11). La
plataforma de monitoreo se define con DATIC (`INSTALACION_Y_MIGRACION.md` §8).

### 22. ¿Cómo se publican los cambios y cómo se versiona la base de datos?

Las apps se publican **solo a mano** (`publicar.yml` o `node scripts/publicar-pages.mjs`), después de correr todas las pruebas
en dos zonas horarias (`INSTALACION_Y_MIGRACION.md` §3.7). Cada cambio de base es un **script numerado, idempotente y con
verificación al final** (hoy **61 scripts** numerados del 01 al 64, sin 11, 35 ni 59); `00_instalar_todo.sql` se genera y la CI comprueba que la huella del
esquema coincida (`MODELO_DE_DATOS.md` §1). Se ejecutan primero en el proyecto de prueba y después en producción, con lectura
previa. Hay guiones de vuelta atrás para los scripts 28, 37, 39, 40, 43 a 49, 51, 52 y 53
(`AUDITORIA_COMPLETA_7DIC.md` §2).

## D. Proveedores, costos y migración

### 23. ¿Cuánto cuesta hoy y cuánto costaría en producción institucional?

Hoy Supabase está en el **plan gratuito** (`ARQUITECTURA.md` §2.3) y el sitio en GitHub Pages con repositorio público. Costo
de pasar a un plan de pago de Supabase: **por verificar** (no está en el repositorio; `INSTALACION_Y_MIGRACION.md` §2).
Servidor propio provisional del backend (preproducción): Render, plan Starter, **7 USD al mes** según la página de precios
de Render (precio por reconfirmar en la factura; lo paga la responsable). Costo del plan de GitHub de la organización y del servidor definitivo: **Por definir con DATIC**. No hay
licencias de software de pago en la aplicación: sus componentes de terceros son de código abierto (MIT, Apache 2.0, SIL OFL,
CC BY; `LICENCIAS-TERCEROS.md`).

### 24. ¿Qué tan atada está a Supabase? ¿Se puede salir?

La base es **PostgreSQL estándar** instalada con scripts propios del repositorio, y la copia de datos es un formato propio en
JSON con su herramienta de restauración (`scripts/restaurar-respaldo.mjs`) (`INSTALACION_Y_MIGRACION.md` §3.2, §5). Lo que
ata a Supabase: Auth (esquema `auth`, MFA, invitaciones), Storage, Edge Functions, `pg_cron`/`pg_net`/Vault y la Data API
(`INSTALACION_Y_MIGRACION.md` §2.1). El backend propio está pensado para ser el único intermediario y luego apagar la Data API
pública, pero **no está terminado** (`ARQUITECTURA.md` §6). Supabase autoalojado: **no probado**.

### 25. ¿Qué tan atada está a GitHub?

GitHub guarda el código, corre las pruebas, publica el sitio (Pages), mantiene activo el proyecto gratuito, hace la copia
externa y publica la imagen del backend en `ghcr.io` (`ARQUITECTURA.md` §2.5). Las apps son archivos estáticos que se pueden
construir y servir desde cualquier hosting con HTTPS (`INSTALACION_Y_MIGRACION.md` §3.7); la 3.0 se ha publicado solo en
`/v3/` (servirla en otra ruta: no probado).

### 26. ¿Se puede instalar en servidores de la Alcaldía? ¿Qué se necesita?

Tres opciones: A) Supabase en la nube con plan de pago; B1) Supabase autoalojado (no probado); B2) PostgreSQL y backend propios
(no disponible hasta terminar el backend). Se necesita: decisión de alojamiento, servidor con Docker (si B1/B2), dominio y
certificado TLS, cuenta SMTP, custodio de secretos, RTO/RPO, monitoreo, ventana y responsable de soporte
(`INSTALACION_Y_MIGRACION.md` §2, §8). La 3.0 debe **reconstruirse** al cambiar de servidor porque su dirección se fija al
construir (§2.2). **No hay `docker-compose`** (§3.8).

### 27. ¿Qué es el backend y en qué estado está?

Un API en FastAPI que se interpondrá entre la 3.0 y la base, conectándose con un rol `ce_app` sin `BYPASSRLS` que cambia a
`authenticated` por transacción, para que las mismas políticas y la auditoría sigan decidiendo (`ARQUITECTURA.md` §5). 
tiene 11 módulos (identidad, auditoría, catálogos, directorio, histórico, actividad, cruces, requerimientos, sistema, cuentas y planes; `backend/openapi.json`: 75 rutas con 93 operaciones; tras la auditoría DATIC del bloque C ya trae tope de tamaño de los cuerpos, cabeceras de seguridad, `/salud/lista` y el contrato de errores publicado) y el adaptador de archivos con el token del usuario, contenedor con usuario sin privilegios
y validación del token por JWKS. **La 3.0 ya lo usa por grupos**: hoy solo el grupo «lectura», en modo
solo lectura, por el servidor `control-entes-backend` y el rol `ce_app` de producción (`docs/backend/GUIA_CONEXION_PASO_A_PASO.md`
§3 y §9); si el servidor falla, vuelve sola a Supabase (`ARQUITECTURA.md` §1). Ya se hicieron las pruebas reales
contra `control-entes-prueba` (B-43) y la prueba de carga (B-44, pregunta 20), y corre en
servidores propios provisionales de **Render** (Virginia, plan Starter): `control-entes-backend`, con la base de
producción y despliegue manual, y `control-entes-backend-prueba`, de ensayos, con despliegue automático desde `main`, base
de prueba y datos ficticios; en los dos, `/salud/lista` responde con la base «ok» (`ARQUITECTURA.md` §1). DATIC decide si sigue ahí o pasa a servidores de la Alcaldía (`LIMITACIONES_Y_PENDIENTES.md` L-13).

## E. Calidad, desarrollo y propiedad

### 28. ¿Cómo se probó? ¿Hay cobertura?

Tres baterías en GitHub Actions: raíz (reglas, permisos en PostgreSQL real con PGlite rol por rol, auditoría, copias,
instalador), 3.0 y backend (con PostgreSQL 17 real); todo corre en UTC y America/Bogota. Cifras más recientes: 3.0, **114
archivos y 629 pruebas** en Vitest, en verde en UTC y Bogotá; backend, **4.049 pruebas** en verde. Cuatro comprobaciones obligatorias
para unir a `main` (`CALIDAD_Y_PRUEBAS.md` §1, §5). Cada script de base que cambia
permisos trae una prueba que falla sin él. **La cobertura no se ha medido** y no hay recorrido de pantallas automático para
la 3.0 (`CALIDAD_Y_PRUEBAS.md` §3.4, §4).

### 29. ¿Quién la desarrolló y con qué herramientas? ¿Se usó inteligencia artificial?

La desarrolló **Erika Yovanna Torres Valencia**, funcionaria de la Secretaría de Gobierno que presta sus servicios en la Oficina de la
Secretaría Privada, con **inteligencia artificial generativa (Claude, de Anthropic)** usada mediante Claude Code
en Visual Studio Code (`DOCUMENTO_DATIC.md` §5.7, §6). **La app se desarrolló con IA, pero al funcionar no usa IA:** no
llama a ningún servicio de inteligencia artificial (ninguna librería de IA en `package.json`, `frontend/package.json` ni
`backend/pyproject.toml`). El trabajo se organizó en agentes con papeles separados: el implementador escribe código y
pruebas, **otro** agente lo valida repitiendo las pruebas y buscando errores, y un auditor revisa cada bloque como lo haría
DATIC; ningún agente da por válido su propio trabajo. La cadena de control de cada cambio: implementador en una rama → validador
distinto (repite pruebas y prueba mutaciones) → pruebas obligatorias de GitHub → auditor DATIC → base de prueba antes de
producción → todo queda en GitHub. Cifra de agentes: **270 agentes al 17-dic-2026** (conteo con el método de
`REGISTRO_AGENTES.md`: 95 implementadores, 117 validadores y 58 de análisis, diseño, auditoría y documentos; 214 con Opus, 49 con Sonnet y 7 consultas web con Haiku); la cifra es un mínimo. Las decisiones, los
cambios en Supabase y la publicación los aprueba la responsable. Todo el historial está en el repositorio.

**¿Qué datos de producción vio la herramienta?** Con autorización de la responsable, el conector de
Supabase hizo lecturas en producción para verificar el estado antes y después de cada script (conteos, huellas de
funciones, políticas, tareas programadas, lista de copias, avisos de seguridad) y ejecutó scripts ensayados antes en prueba, con autorización
expresa de la responsable o la permanente para scripts validados por otro agente (32, 33, 34, 36, 38, 39, 40, 41, 44, 45 y 46); además, con su decisión expresa, cerró el registro público en la configuración de Auth. Una lectura de `profiles` y `auth.users` pudo
mostrarle correos y nombres de funcionarios. De los secretos solo vio nombres, nunca valores. Detalle, lo que no consta y
una regla propuesta a futuro: `GOBIERNO_Y_OPERACION.md` §11.

### 30. ¿Bajo qué licencia está y de quién es el código?

El repositorio es **público** en la organización de GitHub `seguimiento-control-entes-cali`. **No tiene archivo `LICENSE`** (listado de la raíz): la licencia del código propio está por definir con
Jurídica (AD-21). Titularidad de los derechos sobre el código: **por definir con Jurídica** (concepto pendiente).
Componentes de terceros: `LICENCIAS-TERCEROS.md` lista los de la 2.6.2 (supabase-js MIT, SheetJS Apache 2.0, pdf.js Apache 2.0,
Font Awesome, fuentes SIL OFL), pero **falta agregar** los de la 3.0 y el backend (React, FastAPI, asyncpg y otros)
(`AUDITORIA_COMPLETA_7DIC.md` §12).

---

## Datos por definir

1. Responsable y horario de soporte acordados con DATIC (pregunta 19).
2. Costo del plan de GitHub de la organización y del servidor definitivo (pregunta 23; el provisional de Render ya tiene
   precio de lista).
3. Titularidad de los derechos sobre el código, según Jurídica (pregunta 30).
