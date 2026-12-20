# Auditoría DATIC del 16 de diciembre de 2026

Revisión como si DATIC fuera a recibir la aplicación y a conectar la 3.0 al backend. Base revisada: `main` en `f8a651b`. Solo
lectura de archivos, de GitHub y de direcciones públicas; no se consultó Supabase ni Render y no se corrieron baterías (las cifras
de pruebas salen de los registros de GitHub Actions de ese commit). Sigue la serie `AD-` de
[AUDITORIA_DATIC.md](AUDITORIA_DATIC.md) y [AUDITORIA_DATIC_BLOQUE_C.md](AUDITORIA_DATIC_BLOQUE_C.md). **Sin validar por otro
agente.** Puesta al día con `main` en `df48850` (17-dic-2026) por el validador: estado de cada hallazgo en la sección 2b.

**Dueño de cada hallazgo:** (a) el equipo lo hace solo · (b) necesita a la responsable · (c) lo decide DATIC.

## 1. Veredicto

- **La aplicación en uso (3.0 sobre Supabase en la nube): se puede recibir, con condiciones.** Las reglas las aplica la base, hay
  pruebas rol por rol, auditoría encadenada, copia diaria cifrada y vuelta atrás por script. Las condiciones: plan de Supabase con
  garantía (F-1), copia completa (AD-43), custodia de claves (AD-47), CSP y cierre por inactividad (AD-48) y soporte con nombre (AD-22).
- **Conectar la 3.0 al backend: todavía no.** El backend está construido y bien probado, pero el monitor con apagado y la vuelta atrás
  tienen pruebas automáticas, pero faltan el ensayo previo, el monitor en el servidor real, el ingreso real con segundo factor y la
  decisión de alojamiento (AD-45, AD-46).
- **Instalar en un servidor de la Alcaldía (B1 o B2): hoy no es posible sin desarrollo** (L-54) y no se ha ensayado (AD-50).

## 2. Hallazgos nuevos

| Id | Gravedad | Hallazgo y evidencia | Tarea | Dueño |
|---|---|---|---|---|
| AD-43 | Alta | **La tabla `descargas` no entra en la copia de seguridad.** No está en `TABLAS` (`supabase/functions/respaldo/index.ts:35`) ni en la lista que admite `respaldo_lote` (`supabase/23_respaldo_texto.sql:18`). Al restaurar queda vacía; sus registros sí están en `audit_log` (`EJECUCION_SCRIPTS_52_53.md:40`). De fondo: nada obliga a que una tabla nueva entre en la copia | Script nuevo que reemplace `respaldo_lote`, función `respaldo` al día, y una prueba que falle si una tabla de `huella_esquema.json` no está en la copia ni en una lista de excepciones | a |
| AD-44 | Alta | **La guía del backend llevaba a una instalación que no cumple la meta.** La imagen arranca un solo proceso (`backend/Dockerfile:47`) y el pool por defecto es 10; la carga se cumplió con 2 procesos y 20 conexiones (`PRUEBA_CARGA_B44.md:223`). La guía ya lo dice (§5); la imagen sigue igual | Variable propia para el número de procesos en la imagen, con prueba en CI; comprobar cuántos usa la preproducción (por verificar) | a |
| AD-45 | Alta | **Condiciones para conectar la 3.0 sin cumplir:** B-52 (ensayo de procesos poco frecuentes), B-53 y B-55 en el servidor real (hechos y validados solo con pruebas automáticas: `B53_MONITOR_Y_APAGADO.md` §8 y §9), B-53b (rol del backend en producción) y B-54 (modo sombra): `PLAN_CONSTRUCCION.md:313-317`. P-23 tiene umbrales propuestos sin decidir; P-24 y P-25 siguen abiertas (`PREGUNTAS_ABIERTAS.md:31-33`) | B-52 contra la base de prueba; encender el monitor en preproducción y ensayar la vuelta atrás; llevar P-23 a P-25 a una sola aprobación | a, b |
| AD-46 | Alta | **El camino completo del backend no se ha probado con una sesión real.** Pasó la conexión a la base (6 pruebas); faltan ingreso con `aal2`, Storage y funciones del Supabase real (`PLAN_CONSTRUCCION.md:295`). B-51 usa PostgREST y Storage reales en contenedor, no Auth ni las Edge Functions | Encender `CE_AUTH_MODO=jwks` en preproducción y repetir B-43 con cuentas ficticias; agregar esos pasos a B-51 | b, luego a |
| AD-47 | Alta | **Claves que solo guarda una persona.** Sin `RESPALDO_CLAVE` las copias diarias no se abren (`docs/RESPALDOS.md:164-182`); sin `RESPALDO_CLAVE_CIFRADO`, tampoco la externa. El riesgo R-13 solo cuenta la segunda (`docs/datic/GOBIERNO_Y_OPERACION.md:60`). Pronto habrá una tercera, `ce_clave_celular` | Nombrar dos custodios, sobre sellado o gestor institucional y prueba semestral de apertura; ampliar R-13 a las tres claves | c, b |
| AD-48 | Alta | **CSP y cierre por inactividad, sin publicar.** La sesión persiste en el navegador (`frontend/src/datos/supabase/index.ts:54`) y no vence en el servidor. La corrección está en el PR #168 (verde, atrasado frente a `main`), detenida porque en un ensayo la pantalla inicial no terminó de cargar y la causa no se conoce | Ponerlo al día, añadir diagnóstico de la carga y repetir el ensayo con la responsable mirando las conexiones; con DATIC, duración máxima de la sesión (según el plan: por verificar) | a, b, c |
| AD-49 | Media | **La imagen del backend pide credencial.** `ghcr.io` respondió 401 a una consulta sin cuenta (16-dic-2026); la guía decía `docker pull` directo. Corregida en esta rama | Hacer público el paquete o entregar un token de solo lectura | b o c |
| AD-50 | Alta | **Instalación de punta a punta sin repetir.** El `00` actual (scripts 01 a 54) solo se ha instalado completo en PGlite; en Supabase vacío, la última fue con 01 a 24 (L-20). Restauración en otro servidor real: nunca (L-05). El generador no tiene modo «como producción» (L-56) | Ensayo completo con cronómetro en un proyecto vacío siguiendo solo la guía, y opción `--como-produccion` con prueba | a (opción); b (proyecto) |
| AD-51 | Alta | **El script 42 no oculta el celular por sí solo.** Agrega la columna cifrada; `telefono` sigue en claro hasta C6, y antes de C6 falta un script que recifre al cambiar de clave (`SCRIPT_42_CIFRADO_CELULAR.md:152-169`). Los documentos del expediente ya lo dicen así | Planear C5, recifrado y C6 con fecha; ejecutar el 42 cuando exista la clave | a, b (clave) |
| AD-52 | Media | **5 hallazgos de producción sin dependencia y sin forma de corregirlos en la app** porque ya están validados (`DEPENDENCIA_DEL_HALLAZGO.md` §3). Nadie queda bloqueado: sus acciones sí la tienen | Script con regla acotada (en construcción en otra rama) y asignación por Control Interno | a, b |
| AD-53 | Media | **La 3.0 no dice en qué falla la dirección B1.** La regla `https://<20 caracteres>.supabase.co` está en cuatro lugares (`frontend/src/config/entorno.ts:62`, `core/config.py:82`, `scripts/mantener-activo.mjs:12`, `scripts/copia-externa.mjs:98`) con dos patrones distintos (20 exactos y uno o más) | Una lista de dominios permitidos fijada al construir, la misma en los cuatro, con pruebas. Cierra L-54 y AD-14 | a (si DATIC elige B1) |
| AD-54 | Media | **Paridad y seguridad no bloquean la unión.** Las obligatorias son cuatro; `paridad`, `secretos` y `vulnerabilidades` no. `paridad` tiene filtro de rutas (`backend-paridad.yml:8-16`), así que hoy no podría ser obligatoria sin dejar PR esperando, y su lista no incluye las funciones del servidor | Trabajo «puerta» como el del backend; volver obligatorias `secretos` y `vulnerabilidades` | a, b |
| AD-55 | Media | **`uv` en dos versiones:** 0.13.14 en la imagen y el resto de flujos, 0.13.12 en `.github/workflows/backend-paridad.yml:49` | Igualarla y añadir una prueba que compare las versiones | a |
| AD-56 | Media | **El PDF para DATIC no menciona riesgos abiertos.** `docs/datic/pdf/SEGURIDAD.md` §0 dice «Cubierto» en los temas técnicos y no habla de CSP, sesiones, celular en claro, `pg_net` ni de la carga con 100 veces más datos. Es una decisión editorial de la responsable; los documentos detallados sí los cuentan. Como receptor, lo preguntaría | Mantener la decisión y llevar a la reunión `LIMITACIONES_Y_PENDIENTES.md` a la mano; no afirmar de viva voz «todo cubierto» | b |
| AD-57 | Media | **El PDF quedó detrás de su texto.** Las cifras de `docs/datic/pdf/*.md` se corrigieron en esta rama; el archivo `.pdf` es del commit `eed2e8b` | Regenerarlo después de validar esta rama y comprobar las cifras en el resultado | a |
| AD-58 | Media | **Guías con dos caminos.** `docs/DESPLIEGUE.md` es una guía por versiones de la 2.x (retirada): decía que cambiar de servidor era solo editar `config.js` y mandaba vaciar el histórico sin advertir. Corregido lo peligroso y puesto un aviso al inicio | Reducirla a lo que no esté en `datic/INSTALACION_Y_MIGRACION.md` | a |
| AD-59 | Baja | **Documentos de entrega con forma de bitácora:** `docs/RESPALDOS.md` y `MATRIZ_PERMISOS_ROLES.md` citan personas, fechas de corrección y PR | Reescribirlos en presente; la historia queda en git | a |
| AD-60 | Baja | **Citas a archivos que no existen** en `main` (§6) | Traer los dos dictámenes que faltan o quitar las citas | a |
| AD-62 | Alta | **El servidor de preproducción en Render no se actualiza solo.** El panel muestra en vivo la versión `3dc16f8` (8-dic-2026) y, después, solo mantenimientos de Render, pese a «Auto-Deploy On Commit». Comprobado también por rutas: `POST /planes/{id}/plan-firmado` (script 51) no existe ahí; `/salud` responde bien y por eso no se notó (lectura del coordinador, 16-dic-2026). Hasta corregirlo, B-44 y los ensayos contra Render **no prueban lo nuevo** | Revisar eventos y configuración del servicio (rama, ruta, gancho de despliegue); desplegar a mano y comprobar la versión con una ruta nueva; agregar al monitor una comprobación de versión | b, luego a |
| AD-63 | Media | **`npm audit (frontend)` en rojo en `main`:** `vite` 6.4.5 (`frontend/package.json:49`) tiene una vulnerabilidad crítica con arreglo («BLOQUEA: vite (critical, con arreglo) 4.0.0 - 6.4.5», flujo `Vulnerabilidades` sobre `df48850`). Es herramienta de desarrollo y construcción: no llega al navegador. Como la comprobación no es obligatoria (AD-54), los PR se siguen uniendo con ella en rojo | Subir `vite` a la versión corregida con su prueba completa (construcción, Vitest y publicación) en un PR propio | a |
| AD-61 | Baja | **Actualizaciones de librerías detenidas:** cinco PR de Dependabot abiertos, algunos en rojo por cambio de versión mayor (ESLint 10, PGlite 0.6, `checkout` 7) | Resolver los que pasan; agrupar los mayores en una tarea con pruebas | a |

## 2b. Estado con `main` en `df48850` (17-dic-2026)

| Id | Estado | Evidencia |
|---|---|---|
| AD-43 | **Cerrado en el repositorio** (PR #195); en producción, el script 56 ya está ejecutado, pero la función `respaldo` nueva **no está desplegada** (espera aprobación): las copias de producción siguen sin `descargas` | `supabase/functions/respaldo/index.ts:44-45`; `supabase/56_copia_incluye_descargas.sql`; `tests/copia-descargas-56.test.mjs`; toda tabla nueva debe entrar en la copia o en la lista de exclusiones (`supabase/README.md`) |
| AD-44 | **Cerrado** (PR #195): `CE_PROCESOS` (1 a 8; por defecto 1) | `backend/src/control_entes/servidor.py:36-38`; `backend/Dockerfile:46-48`; `INSTALACION_SERVIDOR.md` §4.1. Cuántos procesos usa la preproducción: por verificar (además, AD-62) |
| AD-45 | Abierto. El monitor B-53 recibió una corrección (PR #196: dos revisiones a la vez ya no apagan todos los grupos); sigue sin ensayo en el servidor real | `B53_MONITOR_Y_APAGADO.md` §3 («Con el servidor real: por verificar») |
| AD-50 | **Parcial** (PR #195): existe `--como-produccion` con prueba en PGlite; el ensayo completo en un proyecto vacío sigue pendiente | `scripts/generar-instalador.mjs:9`, `:32-34`; `tests/instalar-como-produccion.test.mjs` |
| AD-52 | **Parcial**: script 55 (PR #192, ejecutado en prueba y en producción) y botón «Asignar dependencia» (PR #197, validado; 3.0 publicada desde `df48850`, flujo «Publicar en GitHub Pages» en verde). Los 5 hallazgos de producción siguen sin el dato hasta que Control Interno lo asigne o se apruebe completarlo | `DEPENDENCIA_DEL_HALLAZGO.md` §3; asignación real: por verificar |
| AD-55 | **Cerrado** (PR #195): `uv` 0.13.14 en todos los flujos | `.github/workflows/backend-paridad.yml:49`, `backend.yml:78`, `backend-carga.yml:105`, `backend-prueba-real.yml:66` |
| AD-33, AD-34, AD-36, AD-40 | **Cerrados** (PR #194, validado) | `DISENO_BACKEND.md` §26; tope general en `core/limite_peticiones.py`; rutas `/planes`, `/planes/hallazgos`, `/planes/acciones`, `/planes/traslados` en `openapi.json` (70 rutas, 88 operaciones) |
| AD-39 | Procedimiento escrito (PR #194); **borrar o no, por decidir** | `INSTALACION_SERVIDOR.md` §8.1 |
| AD-46, AD-47, AD-48, AD-49, AD-51, AD-53, AD-54, AD-56 a AD-61 | Abiertos, sin cambio | — |
| AD-62 | **Corregido, por confirmar en *Events* (20-dic-2026)**: `/salud` mostró `fd2701b` y luego `f4bbd33`, los dos con GitHub en verde y sin un despliegue manual anotado (L-63 de `docs/datic/LIMITACIONES_Y_PENDIENTES.md`). PR #212: `/salud` muestra el commit desplegado; flujo diario «Render al día» lo compara con el último backend de `main` en verde; guía para pasar Render a «After CI Checks Pass» (la aplica la responsable en el panel). Causa en el panel: por verificar | `docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md`; `scripts/render-al-dia.mjs`; `.github/workflows/render-al-dia.yml` |
| AD-63 | **Cerrado** (PR #199, validado sin correcciones por otro agente, unido en `main` ba5a886 el 17-dic-2026): `vite` 6.4.5 → 6.4.6; aviso GHSA-p4f5-76q4-ffq7 (CVE-2026-140097), solo afecta al servidor de desarrollo expuesto a la red; build publicado igual salvo `sw.js.map` (carpeta temporal de workbox-build, cambia también entre dos builds iguales). Observación del validador: `sw.js.map` se publica en /v3/ con esa ruta temporal (no es secreto) | `frontend/package.json:49`; `docs/backend/VALIDACION_PR_199.md` |

## 3. Hallazgos anteriores que siguen abiertos

| Id | Estado hoy | Dueño |
|---|---|---|
| F-1 | Producción en plan gratuito, sin garantía de servicio ni copias del proveedor | c |
| F-2 | `main` sin aprobación humana obligatoria y con salto para administradores (leído en la API el 16-dic) | b |
| F-3, F-4 | `pruebas.yml`, `frontend.yml`, `publicar.yml` y `copia-externa.yml` usan acciones por etiqueta; las dos primeras no declaran permisos | a |
| L-59 (`pg_net` y `ce_app`) | El rol del backend alcanza funciones de red de la base. Solo en la base de prueba; se decide antes de B-53b | c |
| L-06 | El depósito `plantillas` no tiene copia | a |
| L-12 | Contraseñas filtradas sin revisar (depende del plan) y mínimo de 10 caracteres solo en la pantalla | c, b |
| L-14 | 100 veces el volumen no cumple; falta medir el servidor definitivo | a |
| L-21 (F-5) | La copia externa usa un cifrado sin autenticación | a |
| L-24 | Segundo factor obligatorio solo para el Super administrador | b |
| AD-10 | Los fallos quedan en pantalla; nadie recibe un aviso | a, c |
| AD-15 | Comparación completa del esquema de producción con el repositorio: por verificar | a |
| AD-20, AD-21, AD-22 | Cobertura y recorrido de pantallas; licencia; documento de operación y soporte | a; b; c |
| AD-39 | Archivos sueltos en Storage: procedimiento escrito; decidir si se borran (AD-33, AD-34, AD-36 y AD-40, cerrados: sección 2b) | b |
| C9-b | 125 filas antiguas de auditoría con un celular completo | c |
| Ley 1581 | Borradores listos en `docs/datic/ley1581/`; falta que DATIC los revise y poner el aviso en la app | c, luego a |

**Cerrados desde la auditoría anterior:** QA-2 y QA-5 (script 54, en prueba y producción), integridad de planes (script 50), S-3
(scripts 52 y 53, y la 3.0 registra cada descarga), AD-9 (revisión de librerías y secretos), B-51 (1.520 comparaciones, ninguna
diferencia sin explicar; [VALIDACION_B51.md](VALIDACION_B51.md)) y los defectos D-01 a D-04 del camino directo.

## 4. Riesgos abiertos: ¿están contados con honestidad?

| Riesgo | Documentos detallados | PDF |
|---|---|---|
| Sin CSP | Sí (`SEGURIDAD.md` §7.6, L-08) | No |
| Sesiones sin vencimiento | No estaba; agregado (§1.2, L-62) | No |
| `pg_net` al alcance de `ce_app` | Sí (§9.5, L-59) | No |
| Celular en claro hasta C6 | Sí; tres documentos decían que el 42 no existía, corregido | No |
| Copia sin `descargas` | Solo en un informe de ejecución; agregado (L-60) | No |
| Carga con 100 veces más datos | Sí (L-14) | No |
| Sin prueba de penetración externa | Sí (pregunta 13) | No |

Los textos detallados son francos. Los de resumen tenían el problema contrario: decían pendientes cosas ya hechas.

## 5. Cifras y afirmaciones viejas, corregidas en esta rama

| Dónde | Decía | Dice |
|---|---|---|
| `pdf/RESUMEN_EJECUTIVO.md`, `pdf/CALIDAD_Y_PRUEBAS.md`, `PREGUNTAS_FRECUENTES_TI.md` | 3.851 pruebas del backend; 485 de la 3.0 en 104 o 105 archivos | **3.949**; **610 en 114 archivos** |
| `pdf/CALIDAD_Y_PRUEBAS.md`, `CALIDAD_Y_PRUEBAS.md`, `tests/README.md` | 33, 25 y 20 archivos en la raíz | **40** |
| `CALIDAD_Y_PRUEBAS.md` | Frontend 99 y 416; backend 50 y 575 | **114 y 563** escritos; **94 y 1.139** |
| `pdf/ARQUITECTURA.md`, `ARQUITECTURA.md`, `INSTALACION_Y_MIGRACION.md`, `INSTALACION_SERVIDOR.md` | uv 0.13.12 | **0.13.14** |
| `pdf/ARQUITECTURA.md`, `pdf/CALIDAD_Y_PRUEBAS.md`, `ARQUITECTURA.md`, `PRESENTACION_DATIC.md` | 6 flujos de GitHub | **11** |
| `ARQUITECTURA.md`, `SEGURIDAD.md`, `RESUMEN_EJECUTIVO.md`, `PRESENTACION_DATIC.md`, `LIMITACIONES_Y_PENDIENTES.md` | 26 o 27 tablas, 73 políticas, 48 disparadores | **28 tablas (27 en producción), 75 políticas, 55 disparadores** (54 y 1) |
| `backend/README.md`, `INSTALACION_SERVIDOR.md` | 70 rutas, 86 operaciones, 19 variables; «no se ha probado contra un Supabase real» | **72, 88 y 32**; conexión a la base probada, el resto por verificar |
| `README.md`, `docs/DESPLIEGUE.md` | Scripts 01 a 37; cuatro excluidos del `00` | **01 a 54; seis** |
| `MODELO_DE_DATOS.md`, `FUNCIONALIDADES.md`, `SEGURIDAD.md`, `supabase/README.md` | El script 42 no existe | Existe, validado, **sin ejecutar** |
| `supabase/README.md`, `DOCUMENTO_DATIC.md` | Registro público abierto | **Cerrado** |
| `SEGURIDAD.md`, `LIMITACIONES_Y_PENDIENTES.md`, `supabase/README.md` | 15 funciones sin `search_path` fijo | **4, a propósito** |
| `PREGUNTAS_FRECUENTES_TI.md` | 513 filas de auditoría; sin escáner de secretos; `pip-audit` sin instalar; ruta ajena de PDF abierta | **515**; gitleaks, `npm audit` y `pip-audit` corren en cada cambio; ruta cerrada |
| `INSTALACION_SERVIDOR.md` | No se encontró tope de tamaño en las rutas JSON | 2 MiB, 23,5 MB y 48,8 MB |
| `INSTALACION_Y_MIGRACION.md` | Verificación JWT de `gestion-cuentas` por verificar; solo `avisos-planes` tiene dos archivos | **Apagada**; son **tres** funciones |
| `SECURITY.md` | 2.6.2 en uso; backend en construcción | Retirada; construido, en preproducción |
| `PLAN_CONSTRUCCION.md` | B-40, B-41, B-43, B-44, B-50 y RS-1 sin hacer o sin validar | Estado real |
| Diez documentos del expediente | «Estado al 9 de diciembre»; «por definir en la reunión del 11-dic» | 16 de diciembre; «por definir con DATIC» |

**Al día con `df48850` (validador, 17-dic-2026):** 70 rutas y 88 operaciones (AD-40 unió nombres; `backend/openapi.json`); 54
scripts del 01 al 56; batería raíz de 43 archivos; frontend 114 archivos, 580 casos escritos y 629 ejecutados; backend 98
archivos, 1.187 funciones `def test_` y 4.049 pruebas ejecutadas (flujos `Frontend 3.0` y `Backend` sobre `df48850`).

**Sin tocar:** las cifras con fecha propia (conteo de producción del 7-dic, informes de validación, registro de agentes) y las citas de
línea de `ANEXO_EVIDENCIAS.md`, que pueden haberse corrido (por verificar).

## 6. Organización del repositorio (propuestas; no se movió ni se borró nada)

- **Raíz limpia.** Nada suelto. `docs/` tiene 167 archivos, 44 de ellos validaciones.
- **Validaciones entre los entregables** (continúa AD-42): mover los `VALIDACION_*`, `PLAN_REVISION_EDITORIAL`,
  `INFORME_REVISION_EDITORIAL` y `ENCARGO_*` de `docs/datic/` a `docs/datic/historial/`, y las `VALIDACION_*` de `docs/backend/` a
  `docs/backend/validaciones/`. Motivo: DATIC abre la carpeta y no sabe qué leer. Exige ajustar las citas.
- **Documentos duplicados:** `docs/ARQUITECTURA.md`, `docs/MODELO_DE_DATOS.md`, `docs/SEGURIDAD.md` y `datic/DOCUMENTO_DATIC.md` son
  versiones anteriores del expediente. El índice `docs/README.md` ahora dice cuál vale; propuesta: pasarlos a historial.
- **Huérfanos:** `SCRIPT_51.md` cita `docs/datic/FLUJO_FIRMA_PLAN_MEJORAMIENTO.md` y `VALIDACION_PR_161.md` cita
  `docs/datic/PLANTILLA_OFICIAL_PLAN_MEJORAMIENTO.md`; ambos existen solo en las ramas `docs/flujo-firma-planes` y
  `docs/plantilla-oficial-plan`. Son el sustento normativo de las dos firmas: **deben unirse**. También se citan informes
  `pruebas-ramas/informes/validacion-pr*.md`, que nunca estuvieron en el repositorio.
- **Ramas:** 222 en GitHub. Propuesta: borrar las ya unidas tras listar una por una su último commit.
- `CLAUDE.md` aparece citado en documentos internos y no está en el repositorio: cambiar esas citas por el documento público
  equivalente cuando se toque cada archivo.

## 7. ¿Puede un técnico nuevo operar solo con los documentos?

| Tarea | Respuesta | Dónde se traba |
|---|---|---|
| Instalar la 3.0 sobre Supabase en la nube | **Sí, con ayuda** | Ningún ensayo completo con los scripts actuales (AD-50); límites y duración del token sin anotar (L-55) |
| Instalar el backend | **Sí, después de esta corrección** | Credencial de la imagen (AD-49) y número de procesos (AD-44) |
| Respaldar | **Sí** | Es automático; nadie recibe aviso si falla (AD-10) |
| Restaurar los datos en el mismo proyecto | **Sí** | Necesita la frase (AD-47); `descargas` queda vacía (AD-43) |
| Restaurar en otro servidor, con cuentas | **Por verificar** | Solo ensayado con datos ficticios en PostgreSQL; plantillas sin copia (L-06) |
| Operar cada día | **A medias** | No hay responsable, horario ni tiempos de respuesta (AD-22) |
| Llevarla a un servidor de la Alcaldía | **No** | Exige cambiar código (AD-53) |

## 8. Orden recomendado

1. **El equipo, ya:** AD-62 (Render), desplegar la función `respaldo` en producción (AD-43, con aprobación), AD-63 (cerrado el 17-dic), AD-60, F-3 y F-4,
   L-06; después B-52, B-53 y B-55 en preproducción. (AD-33, AD-34, AD-36, AD-40, AD-44 y AD-55: hechos.)
2. **Con la responsable, en una sola sesión:** `jwks` en preproducción (AD-46), ensayo de CSP (AD-48), clave del celular (AD-51),
   paquete de la imagen (AD-49), comprobaciones obligatorias (AD-54).
3. **DATIC:** alojamiento y plan (F-1), `pg_net` (L-59), custodia de claves (AD-47), soporte y avisos (AD-22, AD-10), Ley 1581.

## 9. Por verificar

Cuántos procesos corre la preproducción; si el plan actual permite limitar la sesión; mínimo de contraseña y límites de Supabase
Auth; igualdad de producción con el repositorio (AD-15); citas de línea del anexo; comportamiento real de una descarga registrada y
de «Activar» en producción con un caso real.
