# Resumen ejecutivo · Control de Entes

Expediente técnico para DATIC · Alcaldía de Santiago de Cali · Oficina de la Secretaría Privada y Despacho del Alcalde ·
diciembre de 2026. Base leída: `origin/main` **a772665** (7-dic-2026; backend y seguridad al día con **f0c4519**, 7-dic-2026 en la noche; estado del backend revisado de nuevo con **156b004**, 8-dic-2026; **puesto al día el 9-dic-2026 con `main` e0007f8**: prueba de carga B-44, servidor de preproducción en Render, firma del plan con el script 51, cifras de scripts y rutas, IA y hallazgos). Detalle y fuentes completas en los demás documentos
de esta carpeta; aquí cada dato lleva su fuente entre paréntesis.

**Qué problema resuelve.** El seguimiento de los requerimientos que los entes de control (Contraloría, Procuraduría,
Personería y otros) dirigen a las dependencias de la Alcaldía, y de los planes de mejoramiento suscritos con la Contraloría
General de Santiago de Cali y la Contraloría General de la República. Antes se hacía con un Excel de control que llevaba
Control Interno y un seguimiento por muestreo (según Erika, `DOCUMENTO_DATIC.md`, «Resumen ejecutivo»; no está escrito en el
código). Hoy cada requerimiento tiene responsable, fecha límite, semáforo, cierre con radicado ORFEO y PDF, y auditoría
encadenada (`FUNCIONALIDADES.md` §3.1 y §5.1).

**Quién la usa.** Cinco roles fijados en la base (`supabase/01_schema.sql:49-50`): Super administrador, Alcalde / Despacho y
Control Interno (ven todas las dependencias); Secretario(a) / Director(a) y Enlace operativo (solo su dependencia)
(`FUNCIONALIDADES.md` §1). Cuentas en producción al 7-dic-2026: **32 perfiles, 4 activos** (1 por rol: Super administrador, Control Interno,
secretario y enlace; 27 cuentas de secretario preparadas e inactivas y 1 de Super administrador inactiva) (`evidencias/produccion_conteos_2026-12-07.md`). Piloto con Control Interno: su **preparación** está registrada el
17-nov-2026 (recorrido de 71 pantallas con los 5 roles; `docs/migracion/README.md:752`); fechas, participantes y resultados del piloto: **Por definir con DATIC en la reunión del 11-dic-2026**. Meta de diseño del backend: **240 usuarios a la vez** (el triple de las unas 80 personas que la usan hoy; decisión de Erika del
8-dic-2026) con respuesta menor de 2 s (`docs/backend/PLAN_CONSTRUCCION.md:23`; `docs/HOJA_DE_RUTA_README.md:148`).
**Prueba de carga B-44 hecha el 8-dic-2026** (`docs/backend/PRUEBA_CARGA_B44.md` §8): con los datos de hoy, contra la base
de prueba (mismo plan que producción), **80, 150 y 240 usuarios cumplen** con 2 procesos del backend y 20 conexiones por
proceso en **4 de 5 corridas** (una de 150 no cumplió, causa no determinada; `:207-223`); con **10 veces** el volumen cumple
después del script 49 (p95 peor 0,546 s; `:301`); con **100 veces** el volumen **todavía no cumple** (p95 de 6,5 a 10,2 s;
`:302`, `:311-314`): es trabajo en curso.

**Estado actual (7-dic-2026).**

| Pieza                             | Estado                                                                                                                                                                                                                                                                                            | Fuente                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| App 3.0 (React + TypeScript)      | **Única en uso**, en `/v3/` de GitHub Pages, conectada directo a Supabase de producción. Es la que se entrega                                                                                                                                                                                     | `ARQUITECTURA.md` §1                                                                  |
| App 2.6.2 (JavaScript)            | **Retirada el 20-nov-2026:** la dirección principal redirige a `/v3/`; la salida de emergencia `?version=2` venció el 5-dic-2026                                                                                                                                                                  | `src/index.html:5-23`; `ARQUITECTURA.md` §1                                           |
| Base de datos y servicios         | Supabase, **plan gratuito** (sin acuerdo de servicio ni copias del proveedor), PostgreSQL 17.11, 26 tablas con RLS en producción                                                                                                                                                                  | `ARQUITECTURA.md` §2.3; `evidencias/produccion_conteos_2026-12-07.md`                 |
| Backend propio (Python + FastAPI) | **En construcción y no conectado** (al 8-dic-2026): identidad, auditoría, catálogos, directorio, histórico, actividad, cruces, requerimientos, sistema y cuentas, el adaptador de archivos, planes completo y el celular oculto según el rol en el servidor (72 rutas, 88 operaciones en `main` e0007f8; endurecido tras la auditoría DATIC del bloque C, PR #136 y #138 a #140). Encendido en **preproducción** en un servidor propio provisional (Render, servicio `control-entes-backend-prueba`, región Virginia, EE. UU.) con la base de prueba y datos ficticios; **la 3.0 aún no lo usa** | `ARQUITECTURA.md` §1, §6; `LIMITACIONES_Y_PENDIENTES.md` L-13; `backend/openapi.json`; `docs/backend/SCRIPT_51.md:90-93` |
| Copias de seguridad               | Diaria (14 copias) en Supabase y externa semanal cifrada en GitHub                                                                                                                                                                                                                                | `INSTALACION_Y_MIGRACION.md` §6                                                       |

**Tecnologías** (versiones exactas en `ARQUITECTURA.md` §2): React 18.3.1, TypeScript 5.8.3 y Vite 6.4.5 (3.0);
supabase-js 2.118.0 (3.0) y 2.45.4 (2.6.2); Supabase Auth con contraseña y código TOTP, PostgreSQL con RLS en todas las
tablas, Storage privado y 4 Edge Functions en Deno; backend en Python 3.12 con FastAPI 0.165.0 y asyncpg, empaquetado en
contenedor; GitHub Pages y GitHub Actions. **No se usa Vercel** (`ARQUITECTURA.md` §1).

**Fortalezas que se pueden mostrar.** Permisos aplicados por la base (no solo la pantalla) y probados rol por rol en
PostgreSQL real en cada cambio (`CALIDAD_Y_PRUEBAS.md` §3.1); auditoría encadenada con SHA-256, inalterable desde la aplicación y verificable (el dueño de la base sí podría
alterarla; por eso se verifica la cadena; `SEGURIDAD.md` §6 y §6.1); 0 vulnerabilidades de `npm audit` en las dependencias que llegan al navegador (`SEGURIDAD.md` §8; aparte, pdf.js 3.11.174 servido desde `vendor/` tiene la CVE-2024-4367, mitigada con `isEvalSupported: false`, `frontend/src/features/planes/leer-plan.ts:84-87`, L-43); cuatro comprobaciones
obligatorias en GitHub para unir cambios (`CALIDAD_Y_PRUEBAS.md` §5.2).

**Debilidades que se dicen de frente** (lista priorizada en `LIMITACIONES_Y_PENDIENTES.md`). Las dos fallas altas del 7-dic-2026
**ya están corregidas en producción**: PDF de soportes legibles por cualquier cuenta activa (S-1), corregido con el script
46 el 7-dic-2026 en prueba y producción, 5/5 verificaciones (`supabase/46_soportes_por_dependencia.sql`; validación en
`docs/backend/VALIDACION_SCRIPT_46.md`; el riesgo medio que quedaba, una ruta ajena en dos funciones, lo corrigió el script 47 el mismo día); y registro público de cuentas abierto (S-2): hasta el 7-dic-2026 una cuenta `@cali.gov.co` nacía activa. **Ese día se
cerró de raíz:** el script 45, ejecutado en prueba y en producción con 8/8 verificaciones, hace que toda cuenta nueva nazca
inactiva y sin rol (`supabase/45_cuentas_nuevas_inactivas.sql:113-126`; validación en
`docs/backend/VALIDACION_SCRIPT_45.md`), y por decisión de la responsable el **registro público quedó cerrado** en prueba y
producción (`disable_signup: true`; un intento de registro responde HTTP 422): **las cuentas se crean solo por invitación**
(`SEGURIDAD.md` S-1, S-2 y §1.6). **Siguen abiertas:** sin CSP; Ley 1581 parcial; antes de llevar a producción el rol
de conexión del backend (`ce_app`, hoy solo en el proyecto de prueba y sin contraseña) hay que decidir con DATIC el riesgo
de la extensión `pg_net`, que Supabase deja al alcance de todo rol y no se puede revocar desde el proyecto (`SEGURIDAD.md`
§9.5; L-59);
restauración en otro servidor y traslado de cuentas nunca probados; cobertura de pruebas no medida; solo la opción A de
alojamiento funciona sin desarrollo. Gobierno, riesgos, continuidad y operación:
`GOBIERNO_Y_OPERACION.md`.

**Qué se necesita para migrarla** (`INSTALACION_Y_MIGRACION.md` §2 y §8; `DOCUMENTO_DATIC.md` §9):

1. **Decidir dónde vive la producción:** A) Supabase en la nube con plan de pago (precio **por verificar**), B1) Supabase
   autoalojado en un servidor de la Alcaldía (no probado) o B2) PostgreSQL y backend propios (cuando el backend esté
   completo). **Hoy solo la opción A funciona sin desarrollo.** B1 requiere cambiar código (la 3.0, dos scripts y el
   backend solo aceptan direcciones `https://<proyecto>.supabase.co`: `frontend/src/config/entorno.ts:43-44`; L-54) y un
   ensayo completo en un servidor de prueba (L-36); B2 requiere terminar el backend (L-13).
   **Además, decidir dónde queda el backend:** hoy corre, provisional y en preproducción, en un servidor propio de Render
   (Virginia, EE. UU., la misma región de Supabase), pagado por la responsable mientras DATIC decide si sigue ahí o pasa a
   servidores de la Alcaldía (`ARQUITECTURA.md` §1).
2. Servidor (si B1 o B2), dominio institucional con certificado TLS y cuenta **SMTP** institucional (hoy los correos
   automáticos están apagados por falta de ella).
3. Custodio de secretos, RTO/RPO y simulacro acordados, monitoreo, responsable de soporte y ventana de mantenimiento.
4. Revisión de Ley 1581 (DATIC, parte técnica; Planeación, decreto de la política, número **por verificar**) y decisión
   sobre directorio activo (hoy **no integrado**). Además, dos decisiones de Erika con Jurídica que fijan qué datos ve
   cada rol desde el backend: quién ve el asunto completo de un requerimiento (P-09) y el contenido completo de la
   auditoría (P-27) (`docs/backend/PREGUNTAS_ABIERTAS.md:16`, `:35`; `LIMITACIONES_Y_PENDIENTES.md` L-48).
5. Ensayo completo del traslado (base, archivos, plantillas y cuentas de `auth.users`) en un servidor de prueba antes de
   tocar producción.
