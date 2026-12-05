# Auditoría de recepción · mirada de DATIC (ronda 1)

> **Fecha:** 5-dic-2026 · **Autor:** agente auditor (Claude), con el papel de un ingeniero de DATIC que recibe la
> aplicación para producción. **Base revisada:** `origin/main` en `084f3cd` (5-dic-2026). Ramas abiertas (PR #78,
> `feat/backend-b23-token`, PR #82 `docs/conexion-una-semana`) solo se consideran «en curso».
> **Corrección (ronda 1b, 5-dic-2026):** este informe fue validado por otro agente (informe del validador del PR #83) y se
> corrigieron las citas de `PREGUNTAS_ABIERTAS.md`, la tarea de AD-11 y los hallazgos que faltaban (F-1, F-2, F-5, F-7,
> F-8 y los puntos nuevos de AD-9 y AD-18). Tras la validación aparecieron en GitHub el PR #84 (revisión de
> vulnerabilidades, borrador en curso) y el PR #85 (B-23, borrador pausado, sin validar); la rama `ci/puerta-backend`
> sigue sin PR (consulta de la API de GitHub del 5-dic-2026 a las ramas abiertas).
> **Regla:** cada afirmación lleva su fuente `archivo:línea` leída en esta tarea o la salida real de un comando de esta
> tarea. Lo que no se pudo comprobar dice **«por verificar»**. Lo que es costumbre de una oficina de TI y no una norma
> escrita dice **«práctica habitual, por confirmar con DATIC»**. No se ejecutó nada contra Supabase; no se cambió código.

## 1. Resumen para Erika (en sencillo)

1. **La aplicación en uso (2.6.2 y 3.0) está bien cuidada**: pruebas automáticas, permisos en la base (RLS), auditoría
   encadenada, copias semanales con restauración probada y documentación abundante.
2. **El backend todavía no se puede recibir para producción**: hoy es un cimiento muy sólido y muy probado (873 pruebas en
   GitHub), pero **no tiene ningún módulo de negocio**, **no valida todavía el ingreso real** (B-23 está en una rama, sin
   unir) y **no se conecta a ninguna base fuera de las pruebas**. DATIC no tendría nada que «poner a andar» para los usuarios.
3. **Faltan piezas que DATIC suele exigir** antes de recibir: límite de peticiones, cabeceras de seguridad, revisión
   automática de vulnerabilidades de librerías, monitoreo con alertas, prueba de carga, plan de continuidad con tiempos
   (cuánto dato se puede perder y en cuánto se recupera) y acuerdos de servicio.
4. **Protección de datos (Ley 1581)**: siguen pendientes la política, el aviso de privacidad, el procedimiento de
   incidentes y los contratos con Supabase y GitHub (transmisión internacional). Eso no es código, pero bloquea la recepción.
5. **Hay documentos desactualizados** que confundirían a DATIC (por ejemplo, el documento de entrega todavía dice que el
   backend lo hace DATIC y que los scripts 32 a 34 faltan por ensayar).
6. **Riesgo para lo que corre hoy: bajo.** El backend vive aparte y no toca la 2.6.2 ni la 3.0. El riesgo aparece en el
   bloque E (conectar la 3.0), y el calendario propuesto en la rama `docs/conexion-una-semana` es muy corto para lo que falta.
7. **Dos temas que DATIC preguntará primero** (F-1 y F-2 de la tabla): la producción corre en el plan gratuito de
   Supabase (sin copias propias ni acuerdo de servicio; dónde vive la producción se define en la cita con DATIC del
   11-dic-2026), y `main` se puede unir sin aprobación humana por el flujo de trabajo con agentes que Erika aprobó
   (decisión de Erika del 5-dic-2026, registrada en las instrucciones del proyecto: se deja así mientras trabajan los
   agentes, se corrige al final y se explica a DATIC). Además, las contraseñas de la app (mínimo 10 con letras y
   números) no cumplen ASVS nivel 1 (AD-18); por decisión de Erika del 5-dic-2026 se mantienen, se le explica a DATIC y
   se ajustan solo si su política lo exige.

## 2. Alcance y método

- Leídos: `CLAUDE.md`; `docs/backend/` (PLAN_CONSTRUCCION, DISENO_BACKEND §6-§10, CONVIVENCIA_SIN_RIESGO,
  INSTALACION_SERVIDOR, INVENTARIO, PREGUNTAS_ABIERTAS); `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` (Fase 2 y bitácora);
  `docs/ENTREGA_DATIC.md`; `docs/RESPALDOS.md`; `docs/SEGURIDAD.md`; `docs/LEY_1581_README.md`; `LICENCIAS-TERCEROS.md`;
  `backend/` (código, `Dockerfile`, `pyproject.toml`, `.env.example`); `.github/workflows/backend.yml`.
- No se leyeron a fondo: `docs/ARQUITECTURA.md`, `docs/DESPLIEGUE.md` (solo títulos), los manuales en Word/PDF de
  `docs/manuales/` y el código de `frontend/` y `supabase/functions/` (solo búsquedas puntuales). Lo que dependa de ellos
  queda «por verificar».
- Comandos ejecutados en esta tarea (salida real, resumida):

| Comando | Resultado |
|---|---|
| `uv sync --locked` + `uv run pytest -q` en `backend/` (sin base) | `578 passed, 295 skipped, 3 xfailed in 107.90s` (las 295 omitidas son de integración: «Falta CE_PG_ADMIN_URL») |
| `uv run lint-imports` | `Contracts: 4 kept, 0 broken.` |
| `uv run mypy` | `Success: no issues found in 48 source files` |
| Registro de Actions, flujo «Backend», trabajo `calidad (UTC)` del commit `44baa8d` (unión del PR #74) | `873 passed, 3 xfailed in 9.99s`; los 4 trabajos (`calidad` ×2, `contenedor`, `publicar`) en success |
| API de GitHub, `branches/main/protection/required_status_checks` | obligatorios solo `pruebas`, `frontend (America/Bogota)` y `frontend (UTC)` |
| `GET https://ghcr.io/token?scope=repository:seguimiento-control-entes-cali/control-entes/backend:pull` sin credenciales | `401 {"code":"UNAUTHORIZED","message":"authentication required"}` |
| `npm ci` + `npm test` en la raíz con `CE_PGLITE` | «Todas las pruebas pasaron en UTC y America/Bogota», incluidas 172 verificaciones de RLS y 146 del script 37 (ver §7) |

- **No se corrió** la integración del backend con la base local: el PostgreSQL portátil (`127.0.0.1:54329`) ya estaba
  encendido por otro proceso y esas pruebas crean y borran el rol de clúster `ce_app`; correrlas a la vez que otro agente
  podía dañar su trabajo. Se usó en su lugar el registro de Actions de `main` (fila de arriba).

## 3. Tabla de hallazgos

Severidad: **Bloqueante** (DATIC no lo recibe así) · **Alta** (debe estar antes de producción) · **Media** (antes o justo
después del piloto) · **Baja** (mejora).

| Id | Área | Severidad | Evidencia | Qué falta | Tarea propuesta | Bloque del plan |
|---|---|---|---|---|---|---|
| AD-1 | Funcionalidad del backend | **Bloqueante** | `backend/src/control_entes/modules/` solo tiene `__init__.py` (listado de archivos); `main.py:94` solo incluye `router_salud`; PLAN_CONSTRUCCION B-24 a B-38 en `[ ]` (`docs/backend/PLAN_CONSTRUCCION.md:81-84`, `:239-247`) | Ningún módulo de negocio: no hay endpoints de identidad, auditoría, requerimientos, planes, etc. | Ejecutar bloques B (B-24 a B-27) y C completos, con paridad | B y C |
| AD-2 | Seguridad · autenticación | **Bloqueante** | `main.py:79` usa `VerificadorRechazaTodo` por defecto; B-23 `[ ]` «Todavía no implementado» (`PLAN_CONSTRUCCION.md:80`); la verificación JWKS está solo en la rama `feat/backend-b23-token` (último commit `18f5e9a` «en curso: B-23 validación real del token…», 18 archivos, +2570 líneas; hoy PR #85 en borrador, «PAUSADO», sin validar por otro agente) | El backend no puede validar un token real de Supabase. ASVS 4.0.3 cap. V3 (sesiones) y V2 (autenticación) | Terminar B-23, validarlo con otro agente y confirmar en el panel que el proyecto usa «JWT signing keys» asimétricas (`PREGUNTAS_ABIERTAS.md:8`, P-01 «por verificar en el panel») | B (B-23) |
| AD-3 | Datos · conexión | **Bloqueante** | `main.py` no abre ningún pool (`crear_pool` existe en `core/bd.py:76` pero `crear_app`, `main.py:55-99`, no lo usa); `backend/.env.example` no tiene variables de **conexión** a la base (solo trae, comentada, `CE_BD_VERIFICAR_IDENTIDAD_POR_SENTENCIA`, `backend/.env.example:23`) y `INSTALACION_SERVIDOR.md:42-43` dice «Las variables de conexión a la base (bloque B) todavía no existen» | El servicio instalado no llega a ninguna base; tampoco existe `GET /salud/lista` (`INSTALACION_SERVIDOR.md:127`) | Variables de conexión, arranque del pool en el ciclo de vida de la app, `/salud/lista`, y script 37 ejecutado en `control-entes-prueba` (B-40, `[E]`) | B y D |
| AD-4 | Rendimiento | **Bloqueante** | B-44 `[B]` (`PLAN_CONSTRUCCION.md:257`); E4 `[B]` (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:239-240`); la meta (< 2 s con 80 usuarios) está decidida (P-05, `PREGUNTAS_ABIERTAS.md:12`) pero cómo se mide «pantalla normal» sigue «por definir» (misma línea); requisitos de memoria «por verificar con la prueba de carga» (`INSTALACION_SERVIDOR.md:21`) | Sin prueba de carga no se puede dimensionar el servidor ni demostrar la meta de < 2 s con 80 usuarios. Cuello conocido: candado global de auditoría (`DISENO_BACKEND.md:199-203`) | Definir «pantalla normal» (consultas y percentil, p. ej. p95), herramienta, y correr B-44 con datos ×10 y ×100 | D (B-44) |
| AD-5 | Protección de datos (Ley 1581) | **Bloqueante** | `docs/LEY_1581_README.md:171-177`: P1 política «Por verificar», P2 aviso de privacidad «Pendiente», P5 canal de reclamos «Pendiente», P6 contratos con encargados y transmisión internacional (East US) «Por verificar», P7 procedimiento de incidentes «Pendiente» | Requisitos legales previos a operar con datos personales; no dependen del código | Que Jurídica y DATIC los cierren (paso D1, `PLAN_EJECUCION_HOJA_DE_RUTA.md:217`) | Fase 1 bloque D |
| AD-6 | Continuidad · copias | **Alta** · **script de la copia diaria listo en el repositorio, sin ejecutar ni validar** (5-dic-2026, PR #92) | Copia automática solo semanal (`docs/RESPALDOS.md:24-27`); copia externa por 90 días como artefacto de GitHub (`RESPALDOS.md:243-248`); plan gratuito «no tiene copias propias» (`RESPALDOS.md:247`; el fondo del problema es F-1) | Con copia semanal se pueden perder hasta 7 días de trabajo. No hay RPO/RTO (cuánto dato se puede perder y en cuánto se vuelve) escritos ni aprobados. La restauración se probó en `control-entes-prueba` (CLAUDE.md, bloqueo 4) pero no hay simulacro periódico | **Decisión de Erika del 5-dic-2026** (registrada en las instrucciones del proyecto): pasar de copia semanal a **DIARIA**, con script nuevo numerado y validado por otro agente, primero en `control-entes-prueba` y luego en producción, sin borrar copias viejas sin su «sí». Falta además: documento de continuidad con RPO/RTO acordados con DATIC; plan con recuperación a un punto en el tiempo (por verificar costo); simulacro de restauración programado (p. ej. trimestral). **Avance del 5-dic-2026 (PR #92, borrador, falta la nueva validación por otro agente):** `supabase/38_respaldo_diario.sql` cambia solo el horario de la tarea `respaldo-semanal` a `0 4 * * *` (11:00 p. m. de Colombia), con guardias y verificación de 7 columnas; prueba `tests/respaldo-diario.test.mjs` con pg_cron simulado en PGlite (no demuestra el pg_cron real). **Retención (decisión de Erika del 5-dic-2026):** la función `respaldo` pasa de conservar 12 copias a **14** (`supabase/functions/respaldo/index.ts:40`, prueba en `tests/respaldo.test.cjs`). Con 12 y copia diaria el borrado empezaba en cuanto hubiera más de 12 copias (si hoy hay N, en la ejecución diaria 13 − N; con 12, desde la primera; cuenta también las manuales) y tras 12 ejecuciones no quedaba ninguna semanal. Con 14 y 12 copias semanales hoy, las dos primeras copias diarias no borran nada, desde la tercera se reemplazan las semanales y tras 14 corridas solo quedan diarias; Erika lo aceptó porque la copia externa de GitHub (semanal, 90 días) guarda la historia más vieja. **Orden obligatorio:** primero desplegar la función con 14 (prueba y luego producción), después ejecutar el 38. **Falta:** esos dos pasos en `control-entes-prueba` y luego en producción (`docs/RESPALDOS.md`, «Copia diaria (script 38)»); tras ejecutar el 38, bajar `MAX_DIAS` de la copia externa de 9 a 2 o 3 (`scripts/copia-externa.mjs:28`; la copia externa sigue semanal por decisión de Erika) y actualizar el texto de Configuración y `DOCUMENTO_DATIC.md:616` | D (y decisión P-06) |
| AD-7 | Seguridad · límite de peticiones | **Alta** | Búsqueda de `limit`, `rate`, `slowapi` en `backend/src` sin ningún límite de peticiones (la única coincidencia es la palabra SQL `limit` en `core/sql_permitido.py:218`); el diseño lo pide (`DISENO_BACKEND.md:226`) y P-10 lo deja abierto (`PREGUNTAS_ABIERTAS.md:17`) | Control contra abuso/automatización. ASVS 4.0.3 V11.1.4 (controles anti-automatización) y V2.2.1 (anti fuerza bruta) | Límite por usuario y ruta (más estricto en verificación de cadena, carga de Excel e importación), con prueba | C (antes de B-50) |
| AD-8 | Seguridad · cabeceras | **Alta** | `main.py:84-92` solo agrega CORS y registro; búsqueda de `Strict-Transport-Security`, `X-Content-Type-Options`, `Content-Security-Policy` en `backend/src` sin resultados; tampoco hay CSP en `frontend/index.html` ni `src/index.html` (búsqueda sin resultados) | ASVS 4.0.3 V14.4 (cabeceras HTTP: `X-Content-Type-Options`, HSTS, CSP). En GitHub Pages las cabeceras HTTP no se pueden fijar (por verificar si se usaría `<meta http-equiv>`) | Middleware de cabeceras en el backend (o en el proxy de DATIC, documentado en INSTALACION §6) y CSP para la 3.0 | A/C (y bloque E para la 3.0) |
| AD-9 | Seguridad · dependencias | **Alta** | `.github/workflows/` sin `pip-audit`, `npm audit`, CodeQL, Dependabot ni escáner del contenedor (búsqueda de `audit\|codeql\|dependabot\|pip-audit\|trivy\|grype\|sbom` solo halla `--no-audit` en `pruebas.yml:20`); no existe `.github/dependabot.yml` | Revisión automática de vulnerabilidades de librerías e imagen. ASVS 4.0.3 V14.2.1 (componentes al día con verificador de dependencias). Lo bueno: versiones fijadas en `uv.lock` y `--locked/--frozen` en el `Dockerfile:21,24`; imágenes por digest (`Dockerfile:10,12,26`). **F-3 (Media):** 4 flujos usan acciones por etiqueta y no por huella SHA: `copia-externa.yml:26-27,55` (maneja `SUPABASE_SERVICE_ROLE_KEY`), `frontend.yml:18-19`, `pruebas.yml:10-11` y `publicar.yml:40-41,96-97,101` (publica en Pages); en cambio `backend.yml` y `mantener-activo.yml:30-31` sí las fijan por huella. **F-4 (Media):** `pruebas.yml` y `frontend.yml` no declaran `permissions:` (búsqueda de `permissions` en `.github/workflows`: solo `backend.yml`, `copia-externa.yml`, `mantener-activo.yml` y `publicar.yml`); el permiso por defecto del repositorio: por verificar en Settings | Agregar revisión de vulnerabilidades (Python, npm e imagen) en CI y una lista de componentes (SBOM) por versión; fijar por huella las acciones de los 4 flujos (F-3); declarar `permissions: contents: read` en `pruebas.yml` y `frontend.yml` (F-4). **En curso:** PR #84 (borrador, «pausado por temperatura», sin probar, no obligatorio) con Dependabot, `npm audit`, `pip-audit` y Trivy; que ese PR también corrija F-3 y F-4 (sus flujos viejos): por verificar, su descripción solo menciona su propio flujo nuevo | A (mejora de B-10) |
| AD-10 | Operación · monitoreo y alertas | **Alta** | Registros solo a la salida estándar (`INSTALACION_SERVIDOR.md:133-134`); rotación y conservación «por verificar con DATIC» (`:139`); métricas solo en el diseño (`DISENO_BACKEND.md:236`), sin código (búsqueda de `prometheus`/`métrica` en `backend/src` sin resultados) | Métricas (latencia, errores, espera del pool), tablero, alertas a un responsable y conservación de registros | Definir con DATIC su plataforma de monitoreo; exponer métricas; umbrales y canal de aviso (ver P-23 de la rama `docs/conexion-una-semana`) | D |
| AD-11 | Calidad · CI obligatoria | **Alta** | Protección de `main`: solo `pruebas` y `frontend` ×2 son obligatorios (salida de la API, §2); el plan ya lo anticipaba: «sí para volverlo obligatorio en `main`» (`PLAN_CONSTRUCCION.md:39`). Pero `backend.yml:6-14` solo se dispara si cambia `backend/**` o el propio flujo (filtro `paths`): los PR que solo tocan `docs/` (como este, #83) no ejecutan ningún trabajo del flujo «Backend» | Un PR podría unirse con el backend en rojo. **Ojo:** volver obligatorios `calidad (UTC)`, `calidad (America/Bogota)` y `contenedor` tal cual dejaría esperando para siempre a todo PR que no toque el backend | Un trabajo final «`backend-puerta`» que corra siempre y falle si falla o se cancela un trabajo pesado **Estado (5-dic-2026): implementado en el PR #90** (rama `ci/puerta-backend`: sin filtro `paths`, trabajo «cambios» con el detector `scripts/detectar-cambios-backend.mjs` y su prueba `tests/detectar-cambios-backend.test.mjs`, y la puerta que espera a `cambios`, `calidad`, `contenedor` y `publicar`; detalle y resultados en `PLAN_CONSTRUCCION.md`, «Nota de CI, comprobación obligatoria de `main`»). **Falta la validación de otro agente y que Erika agregue SOLO «backend-puerta»**; el agente no tocó la protección de `main`. Después, que Erika agregue **solo `backend-puerta`** como comprobación obligatoria de `main` (decisión de ella, ver F-2) | A (cierre de B-10) |
| AD-12 | Proceso · validación | **Alta** | B-22c (rondas 2 a 4) sigue `[~]` «falta la validación por otro agente» (`PLAN_CONSTRUCCION.md:79`, `:230-231`) aunque ya está en `main` (PR #74 unido el 5-dic-2026 01:52 UTC, cuerpo del PR: «Borrador: falta la validación por otro agente»); el PR #78 dice que el validador aprobó el bloque B1 | El registro del plan no muestra la validación del código que ya está en `main`; DATIC no puede saber qué está validado | Anotar en PLAN_CONSTRUCCION la validación de las rondas 2-4 (con su evidencia) o, si no existió, validarlas. **Tarea registrada: «validación de B-22c por otro agente», pendiente.** Hallazgo vigente, no se esconde: unir un PR cuyo cuerpo dice «falta la validación» choca con la regla de `CLAUDE.md` (unir solo lo validado por otro agente) | B |
| AD-13 | Documentación de entrega | **Alta** | `docs/ENTREGA_DATIC.md:49` («F5 a F8 … Hoja de ruta para DATIC»), `:203` (32 a 34 «Falta ensayarlos»), fecha 16-nov (`:3`); `docs/LEY_1581_README.md:218` P31 «no hay código de backend en el repositorio»; `CONVIVENCIA_SIN_RIESGO.md:15` («Nada se ejecuta contra Supabase desde los agentes») frente a la regla del 4-dic de `CLAUDE.md` | Documentos que contradicen el estado real (decisión del 1-dic: el backend lo construimos nosotros; 32 a 34 ya en producción según CLAUDE.md) | Actualizar ENTREGA_DATIC, LEY_1581 (P20-P22, P31) y CONVIVENCIA con fecha y fuente | Transversal |
| AD-14 | Arquitectura · opciones de alojamiento | **Alta** | `core/config.py:39` exige `https://<20 letras>.supabase.co`; el contexto depende de `auth.uid()` y `request.jwt.claims` de Supabase (`core/contexto_bd.py:6-11`); ENTREGA_DATIC opción B1 (Supabase en casa) y B2 (PostgreSQL propio) (`ENTREGA_DATIC.md:149-165`) | El backend, tal como está, solo sirve con la opción A (Supabase en la nube). Con Supabase autohospedado la URL no pasaría la validación; con PostgreSQL propio faltarían Auth, Storage y funciones | Decidir con DATIC la opción (D-19); si es B1, permitir la URL propia; escribir en ENTREGA_DATIC qué opción cubre el backend | 0 / D (B-42) |
| AD-15 | Base de datos · paridad | **Alta** | P-16: 5 funciones distintas entre repositorio y producción (`audit_trigger`, `directorio_validar`, `cargar_historico`, `pm_revisar_avance`, `pm_importar`), «Resolverlas antes del bloque C» (`PREGUNTAS_ABIERTAS.md:23`; origen `docs/migracion/README.md:753`); no se halló una comparación posterior «sin diferencias» (búsqueda en `docs/`) | Las pruebas del backend usan los scripts; si producción difiere, la paridad no vale | Nueva comparación de huella con producción (solo lectura) y scripts numerados para las diferencias | Antes de C |
| AD-16 | Datos personales · servidor | **Media** | P13 enmascarado en el servidor «Pendiente» (`LEY_1581_README.md:188`); P-09 quién ve el dato completo, sin decidir (`PREGUNTAS_ABIERTAS.md:16`); B-38 `[ ]` (`PLAN_CONSTRUCCION.md:247`); medición del 4-dic: 18 textos con «menor de edad» y 30 de salud (bitácora de `PLAN_EJECUCION_HOJA_DE_RUTA.md`, fila del 4-dic) | Minimización (art. 4 de la Ley 1581, principio de finalidad/acceso restringido): hoy el dato completo viaja al navegador | Decidir P-09 con Jurídica y hacer B-38 con paridad de `maskPII` | C (B-38) |
| AD-17 | Datos · conservación y cifrado | **Media** | P11 plazos de conservación «Pendiente (depende de la TRD)» (`LEY_1581_README.md:186`); P27 copias semanales sin cifrar (`:214`); P10 auditoría inmutable frente a supresión (`:185`) | Política de retención y borrado; cifrado de copias en Supabase | Decisión con Jurídica y TRD; script y prueba cuando se decida | Fase 1 bloque C / D |
| AD-18 | Seguridad · contraseñas y MFA | **Alta** (contraseñas); **Media** (MFA de supervisión) | Contraseñas: mínimo 10 caracteres con letras y números (`docs/SEGURIDAD.md:19`; en el código, `src/js/08-vistas-catalogos-y-seguridad.js:411-412`: `a.length < 10` y exige letra y número). ASVS 4.0.3 (texto oficial de la etiqueta `v4.0.3`, nivel 1 en los tres): **V2.1.1** pide contraseñas de al menos 12 caracteres; **V2.1.9** pide que no haya reglas de composición («no requirement for upper or lower case or numbers or special characters»); la app incumple ambas hoy. MFA: dos pasos solo para el Super administrador (`ENTREGA_DATIC.md:121-122`; P14 «Pendiente de decisión», `LEY_1581_README.md:189`); **V4.3.1** (nivel 1) pide MFA apropiado en las interfaces administrativas; el capítulo V2 dice que el MFA general es opcional («NIST does not require mandatory MFA»), así que para Alcalde y Control Interno es decisión de política, no un requisito escrito de ASVS | Contraseñas más cortas y con regla de composición que lo que pide ASVS nivel 1. Alcalde y Control Interno ven todo sin segundo factor obligatorio. Longitud mínima que aplica Supabase Auth en el servidor y si comprueba contraseñas filtradas (V2.1.7): **por verificar** (no está en el repositorio) | **Contraseñas: decisión de Erika del 5-dic-2026** (registrada en las instrucciones del proyecto): se mantienen en 10 caracteres con letras y números; se explica a DATIC la diferencia frente a ASVS V2.1.1 y V2.1.9, y se ajustan solo si la política de DATIC lo exige (en ese caso tocaría la pantalla y la configuración de autenticación de Supabase, que requiere el «sí» expreso de Erika). MFA: decidir si es obligatorio al menos para los roles de supervisión y los administrativos | Decisión (fuera del backend) |
| AD-19 | Operación · instalación | **Media** | `INSTALACION_SERVIDOR.md:20` (Windows Server «por verificar»), `:24` (versión de Docker «por verificar»), `:54-58` (visibilidad del paquete), `:97` (servicio systemd «por verificar»), `:118-119` (dirección del proxy con Docker), `:139` (registros); y el paquete de `ghcr.io` pide autenticación (401, §2). **Indicio, no prueba:** pedir el token de extracción de ese paquete sin credenciales da `401 UNAUTHORIZED`, mientras que un nombre inexistente de la misma organización da `DENIED` (repetido el 5-dic-2026): sugiere que el paquete existe y es privado | El manual todavía no permite instalar sin preguntar: faltan decisiones del servidor, visibilidad del paquete y una unidad de servicio de ejemplo. Bien explicado lo que hay | Completar con DATIC; publicar el paquete o documentar el token `read:packages` | D (B-42) |
| AD-20 | Calidad · cobertura | **Media** | Sin `pytest-cov` en `backend/pyproject.toml:12-23` ni cobertura en `frontend/package.json:10-24` (búsqueda de `cov` sin resultados); el recorrido de punta a punta `tests/e2e/recorrido.py` no está en ningún flujo (búsqueda de `recorrido\|e2e\|playwright` en `.github/workflows` sin resultados); ENTREGA_DATIC lo reconoce (`:52`) | Medida de cobertura publicada y E2E en CI. Lo fuerte: mutaciones sembradas y validadores (ver §4) | Agregar cobertura (informativa al principio) y correr el recorrido E2E en CI | A / transversal |
| AD-21 | Licencias | **Media** | No existe archivo `LICENSE` en la raíz (`ls LICENSE*` sin resultado); `LICENCIAS-TERCEROS.md` solo lista los componentes de la 2.x (supabase-js 2.45.4, SheetJS, pdf.js…) y no FastAPI, asyncpg, uvicorn ni React (búsqueda sin resultados), aunque la 3.0 usa supabase-js 2.118.0 (`frontend/package.json:26`) | Licencia del código propio (repositorio público) e inventario de licencias de la 3.0 y el backend. **Práctica habitual, por confirmar con DATIC** y Jurídica | Elegir licencia (o declarar «todos los derechos reservados» de la Alcaldía) y generar el inventario de licencias desde `uv.lock` y `package-lock.json` | Transversal |
| AD-22 | Operación · SLA y soporte | **Media** | Búsqueda de «SLA», «acuerdo de nivel», «disponibilidad» en `docs/` solo halla `ENTREGA_DATIC.md:157` («DATIC asume … disponibilidad») | Acuerdos de nivel de servicio, horario de soporte, mesa de ayuda, responsable de guardia. **Práctica habitual, por confirmar con DATIC** | Documento corto de operación: quién atiende, en qué horario, tiempos de respuesta | D |
| AD-23 | Seguridad · funciones de la base | **Media** | P-17: `org_oficial(text)` security definer ejecutable por PUBLIC sin exigir usuario (`PREGUNTAS_ABIERTAS.md:25`) | Lectura que salta la RLS (efecto acotado, ver fuente) | Script numerado con `revoke` tras confirmar que nadie la llama por la API | B |
| AD-24 | Plan · calendario de conexión | **Media** (en curso) | Rama `docs/conexion-una-semana` (PR #82, borrador): conexión de la 3.0 en 8 días hábiles en 4 grupos, con monitor, modo sombra en producción y vuelta atrás aún por diseñar (B-53, B-54, B-55, «por diseñar»/«por definir») | El calendario corto supone que AD-1 a AD-4 y AD-10 ya están resueltos. El modo sombra lee producción: necesita el script 37 en producción y revisión de privacidad (P-21) | Atar la fecha de inicio del bloque E a criterios de salida, no a días; mantener la vuelta atrás ensayada (B-55) como condición | E |
| AD-25 | Seguridad · versión expuesta | **Baja** | `GET /salud` público devuelve la versión (`main.py:44-52`) | Revela la versión exacta a cualquiera | Aceptar el riesgo por escrito o limitar la versión a la red interna | A |
| AD-26 | Orden del repositorio | **Baja** · **parte de archivos sueltos CERRADA** (5-dic-2026, con el «sí» de Erika, PR #87: el parche se retiró porque ya estaba incorporado en `src/js/19-planes-de-mejoramiento.js`; las capturas `m_*.png` pasaron a `docs/imagenes/demo-2x/` y `docs/tokens.json` a `docs/diseno/`; ver `docs/PROPUESTA_ORDEN_REPOSITORIO.md`). Sigue abierto `etl/requirements.txt` | Hallazgo original: `correccion_lector_planes_2.6.1.patch` en la raíz (desde el commit inicial `e5e4f0c`); `etl/requirements.txt` con versiones sin fijar (`pandas>=2.0`, `numpy`) | Archivos sueltos y dependencias sin fijar en el ETL (se retira en F8) | Mover o retirar con aprobación de Erika (borrar archivos la requiere) | F8 |
| F-1 | Continuidad · proveedor | **Alta** (DATIC lo preguntará primero) | `docs/RESPALDOS.md:247`: «El plan gratuito de Supabase no tiene copias propias»; `.github/workflows/mantener-activo.yml:1` existe «para que el proyecto gratuito de Supabase no se pause por inactividad»; `PREGUNTAS_ABIERTAS.md:13` (P-06) deja abierto si se mantiene el plan gratuito. Que el panel de producción muestre hoy el plan gratuito: por verificar | La producción depende de un plan sin copias del proveedor, sin acuerdo de servicio y que se pausa por inactividad (evitado solo con una tarea externa de GitHub) | Dónde vive la producción se define en la **cita con DATIC del 11-dic-2026** (decisión de Erika del 5-dic-2026, registrada en las instrucciones del proyecto): plan de pago, Supabase en casa u otra opción (ENTREGA_DATIC opciones B1/B2, `:149-165`); de eso dependen AD-6, AD-10, AD-14 y AD-22 | 0 / D |
| F-2 | Proceso · protección de `main` | **Alta** | Consulta del 5-dic-2026 a la API de GitHub (`branches/main/protection`): `enforce_admins` = `false` y `required_approving_review_count` = 0 (obligatorios solo `pruebas`, `frontend (America/Bogota)`, `frontend (UTC)`, con `strict` = true); el PR #74 se unió con el cuerpo «Borrador: falta la validación por otro agente» (ver AD-12) | Un administrador puede saltarse las reglas de `main` y ningún PR exige aprobación de una persona; no hay separación de funciones (quien escribe no aprueba) más que la regla escrita de `CLAUDE.md`. **Hoy es así por el flujo de trabajo con agentes que aprobó Erika** (los PR los unen los agentes cuando otro agente los validó); **decisión de Erika del 5-dic-2026** (registrada en las instrucciones del proyecto): se deja así mientras trabajan los agentes, se corrige al final y se explica en el documento para DATIC | Dejar así por ahora (decidido). Al final: exigir al menos una aprobación humana, aplicar las reglas a administradores y, como mínimo, registrar quién validó cada unión; explicarlo a DATIC | Transversal |
| F-5 | Seguridad · copia externa | Media | `.github/workflows/copia-externa.yml:1-6` y `docs/RESPALDOS.md:243-248`: la copia completa (datos y PDF) se guarda como artefacto de un repositorio **público** (el propio flujo lo dice en `:4`), cifrada con `openssl enc -aes-256-cbc -pbkdf2` (`copia-externa.yml:50`) | Toda la confidencialidad depende de la frase del secreto; AES-CBC no detecta alteraciones del archivo. Quién puede descargar artefactos de un repositorio público: por verificar en la documentación de GitHub | Evaluar cifrado autenticado (p. ej. `age` o GPG) y guardar la copia en un almacenamiento institucional | D |
| F-7 | Repositorio · política de seguridad | Baja | `git ls-files` no lista `SECURITY.md` ni `CODEOWNERS` (búsqueda de `SECURITY`, `CODEOWNERS`, `LICENSE` sin resultados) | Repositorio público sin canal para reportar vulnerabilidades ni dueños de código. **Práctica habitual, por confirmar con DATIC** | Agregar `SECURITY.md` (y, si se decide en F-2, `CODEOWNERS`) | Transversal |
| F-8 | Base de datos · extensiones | Baja | `PREGUNTAS_ABIERTAS.md:27` (P-19, medición del 4-dic-2026, sin validar): `pg_net` 0.20.4 está en el esquema `public` en producción | Extensión en `public`; si el asesor de Supabase lo advierte: por verificar en el panel (no se consultó) | Revisar con el asesor de seguridad de Supabase antes de producción | D |

**Nota sobre la numeración:** F-3 y F-4 (acciones sin huella y flujos sin `permissions`) van dentro de AD-9; F-6 (contraseñas) va dentro de AD-18. Por eso la tabla salta de F-2 a F-5.

## 4. Lo que está bien (con evidencia)

- **Negar por defecto**: toda ruta debe declarar su regla o la app no arranca (`main.py:96-98`); la guardia se aplica
  globalmente (`main.py:76`). ASVS 4.0.3 V4.1.3/V4.1.5 (mínimo privilegio, fallar de forma segura) como referencia.
- **Usuario por transacción con RLS intacta** (`core/contexto_bd.py`, descrito en `:6-11`): el backend no salta la RLS;
  la auditoría firma con el usuario real (`PLAN_CONSTRUCCION.md:103`). Rol `ce_app` sin BYPASSRLS ni permisos propios
  (`supabase/37_rol_aplicacion.sql`, evidencia en `PLAN_CONSTRUCCION.md:101`).
- **Rigor de pruebas poco común**: 873 pruebas con PostgreSQL 17.12 en Actions (registro del commit `44baa8d`); validadores
  independientes con ataques reales y mutaciones (`PLAN_CONSTRUCCION.md:135-182`); en este equipo, sin base, 578 pasan y
  295 se omiten avisando (salida de §2); en Actions, sin base, fallan en vez de omitirse (`CE_EXIGIR_BD=1`,
  `PLAN_CONSTRUCCION.md:102`).
- **Secretos**: el backend se niega a arrancar con claves `sb_secret_`/`service_role` (`INSTALACION_SERVIDOR.md:41-43`;
  `core/config.py:82`); `.env.example` sin valores secretos.
- **Registros sin datos personales** y con id de petición (`INSTALACION_SERVIDOR.md:133-138`); errores en
  `application/problem+json` (`core/errores.py:111`). ASVS 4.0.3 V7.1.1 y V7.4.1 como referencia.
- **Cadena de suministro**: dependencias fijadas en `uv.lock`, instalación `--locked/--frozen` (`Dockerfile:21,24`),
  imágenes base por digest (`Dockerfile:10,12,26`), acciones de GitHub por huella SHA en el backend (`backend.yml:52-54`, `:77-80`) y en `mantener-activo.yml:30-31` (no en los demás flujos: ver F-3 en AD-9),
  contenedor sin root (`Dockerfile:28-34`) con comprobación de salud (`Dockerfile:36-37`).
- **Capas verificadas automáticamente**: `lint-imports` 4 contratos cumplidos (salida de §2); `mypy` estricto sin errores.
- **CORS sin comodines** y solo `https` en producción (`.env.example`; `core/config.py:101`); `/docs` y `/openapi.json`
  solo en desarrollo (`core/config.py:74-77`, `main.py:73-75`).
- **Convivencia sin riesgo** bien pensada: carpeta y CI aparte, 2.x nunca conectada al backend, vuelta atrás por módulo
  (`CONVIVENCIA_SIN_RIESGO.md:20-38`, `:93-105`).
- **Copias con restauración probada por huellas** (`RESPALDOS.md:210-213`) y copia externa cifrada AES-256
  (`RESPALDOS.md:243-248`).
- **Manual de instalación honesto**: dice qué no hace y qué falta (`INSTALACION_SERVIDOR.md:9-14`, `:158-169`) y explica
  cómo volver a la versión anterior (`:141-156`).

## 5. Riesgo de dañar la 2.6.2 o la 3.0

| Tema | Riesgo hoy | Evidencia |
|---|---|---|
| Código del backend | Nulo: nadie lo llama; no se publica en Pages | `INSTALACION_SERVIDOR.md:14`; `CONVIVENCIA_SIN_RIESGO.md:37-38` |
| Script 37 en Supabase | Bajo: rol nuevo sin permisos; no ejecutado | `CONVIVENCIA_SIN_RIESGO.md:51`; `PLAN_EJECUCION_HOJA_DE_RUTA.md:247` |
| Bloque E (conectar la 3.0) | **Medio-alto** cuando empiece: cambia `publicar.yml` y la capa de datos (`PLAN_CONSTRUCCION.md:263`); el diseño de pantallas no cambia porque las pantallas no importan `supabase-js` (`CONVIVENCIA_SIN_RIESGO.md:69`) | ver AD-24 |
| Modo sombra en producción (rama en curso) | Por verificar (privacidad y carga, P-21 de esa rama) | PR #82 |

## 6. Por verificar

1. Si el proyecto de Supabase firma los tokens con claves asimétricas (requisito de B-23; `PREGUNTAS_ABIERTAS.md:8`, P-01).
2. Si el paquete `ghcr.io/.../backend` existe y es privado. **Indicio, no prueba:** sin credenciales responde
   `401 UNAUTHORIZED`, y un nombre inexistente de la misma organización responde `DENIED`; no se pudo consultar la API
   de paquetes (haría falta un token con permiso `read:packages`; **por verificar**).
3. Si los manuales de `docs/manuales/` (último cambio 23-nov-2026, `git log`) cubren la 3.0; no cubren el backend, que
   empezó el 2-dic.
4. Si la validación de las rondas 2 a 4 de B-22c existió (AD-12): el PR #78 la menciona, el plan no la registra. Tarea:
   «validación de B-22c por otro agente», pendiente.
5. **Verificado** el 5-dic-2026 contra el texto oficial de la etiqueta `v4.0.3` de OWASP ASVS (V2.1.1, V2.1.7, V2.1.9,
   V2.2.1, V4.1.3, V4.1.5, V4.3.1, V7.1.1, V7.4.1, V11.1.4, V14.2.1, V14.4.3 a V14.4.5): todos existen y dicen lo que
   este informe les atribuye. Sigue por confirmar con DATIC qué versión usa; con ASVS 5.0 la numeración cambia.
6. Si DATIC exige pruebas de penetración externas, análisis de vulnerabilidades de la imagen o certificación propia antes
   de recibir (**práctica habitual, por confirmar con DATIC**).
7. Lo pendiente de Supabase ya listado en P-18 y P-19 (`PREGUNTAS_ABIERTAS.md:26-27`).
8. Plan real de producción en el panel de Supabase (F-1), permiso por defecto del `GITHUB_TOKEN` del repositorio (F-4),
   quién puede descargar artefactos de un repositorio público (F-5), longitud mínima y lista de contraseñas filtradas en
   Supabase Auth (AD-18), asesor de seguridad de Supabase sobre `pg_net` (F-8), y si el PR #84 también corrige F-3 y F-4.

## 7. Resultado de las pruebas de la raíz

Ejecutado en esta tarea, en el worktree de la rama, con `CE_PGLITE` apuntando a `control-entes/frontend` (últimas 15 líneas de la salida real, `npm test | tail -15`; código de salida 0):

```text
(node:20712) ExperimentalWarning: stripTypeScriptTypes is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
OK: 4 verificaciones del orden de las comprobaciones en las funciones del servidor
mantener-activo: 110 verificaciones correctas
copia-externa: 10 verificaciones correctas
OK: 172 verificaciones de permisos (RLS) rol por rol en PostgreSQL
permisos-sobrantes.test.mjs: 18 verificaciones OK
medir-p20-p22.test.mjs: 30 verificaciones OK
medir-p16.test.mjs: 19 verificaciones OK
llaves-foraneas.test.mjs: 99 verificaciones OK
respaldo-con-ids.test.mjs: 94 verificaciones OK
rol-nulo-niega.test.mjs: 135 verificaciones OK
OK: 146 verificaciones del script 37 (rol ce_app)
Todas las pruebas pasaron en UTC y America/Bogota.
```
