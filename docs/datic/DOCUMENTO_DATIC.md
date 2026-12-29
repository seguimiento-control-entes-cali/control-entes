# Control de Entes · Documento para DATIC

> **Documento histórico (anterior al expediente del 7-dic-2026); prevalecen los 10 documentos del expediente.** No forma
> parte del PDF del expediente (al que se sumó `GOBIERNO_Y_OPERACION.md`); donde diga algo distinto, vale el expediente.

> **Aviso (validación del 7-dic-2026):** documento anterior al expediente técnico del 7-dic-2026; la versión vigente es
> `docs/datic/RESUMEN_EJECUTIVO.md` y los demás documentos de `docs/datic/` (ARQUITECTURA, MODELO_DE_DATOS, SEGURIDAD,
> FUNCIONALIDADES, INSTALACION_Y_MIGRACION, CALIDAD_Y_PRUEBAS, LIMITACIONES_Y_PENDIENTES, PREGUNTAS_FRECUENTES_TI). Solo se
> corrigieron aquí cinco frases falsas, marcadas con «corregido el 7-dic-2026». Se conserva como historia; no se actualiza.
> El 7-dic-2026 en la noche se corrigieron además tres frases sobre el estado del backend que ya no eran ciertas, marcadas
> con «corregido el 7-dic-2026, noche»; el estado vigente está en `LIMITACIONES_Y_PENDIENTES.md` L-13 y `ARQUITECTURA.md` §6.
>
> **Cifras vigentes (28-dic-2026), que reemplazan las de este documento:** 61 scripts numerados del 01 al 64 (sin 11, 35
> ni 59); 29 tablas en el repositorio y 28 en producción (falta solo `pm_avisos`, a propósito); el script 37 (rol `ce_app`)
> está ejecutado en producción; el backend tiene 11 módulos y `backend/openapi.json` 75 rutas con 93 operaciones; la 3.0
> usa el servidor propio `control-entes-backend` (Render) con los grupos «lectura» y «requerimientos» encendidos, y planes y
> sistema y cuentas apagados.

**Para:** Departamento Administrativo de Tecnologías de la Información y las Comunicaciones (DATIC), Alcaldía Distrital
de Santiago de Cali · **Cita:** 11 de diciembre de 2026 · **Fecha del documento:** 5 de diciembre de 2026
**Repositorio (público):** https://github.com/seguimiento-control-entes-cali/control-entes · **Base revisada:** `origin/main`
en `61ec4d9` (5-dic-2026, incluye la auditoría DATIC del PR #83).

Desarrollada por **Erika Yovanna Torres Valencia**, funcionaria de la Secretaría de Gobierno que presta sus servicios en la
Secretaría Privada, al servicio de la Administración Distrital de Santiago de Cali.

> **Cómo leer este documento.** Cada afirmación técnica lleva su fuente (`archivo:línea` del repositorio, o la consulta que
> la produjo). Lo que no se pudo comprobar dice **«por verificar»**. No contiene claves, correos, identificadores de proyectos
> ni datos reales. **Validado por otro agente el 5-dic-2026** (informe `validacion-pr86-ronda2.md`; regla del
> proyecto: nadie valida su propio trabajo). Complementa y actualiza a `docs/ENTREGA_DATIC.md` (16-nov-2026); las partes de
> ese documento que quedaron desactualizadas se listan en el §11.2.

---

## Resumen ejecutivo

**Qué es.** Control de Entes es la aplicación web del Despacho del Alcalde para hacer seguimiento a los
requerimientos que los organismos de control (Contraloría, Procuraduría, Personería, Defensoría y otros) dirigen a las
dependencias de la Alcaldía, y a los planes de mejoramiento suscritos con la Contraloría General de Santiago de Cali (formato
PM_01) y la Contraloría General de la República (Formularios 14 y 14.1) (`README.md:3-13`; `docs/PLANES_DE_MEJORAMIENTO.md:3-6`). Los requerimientos se
tramitan en ORFEO; con esa información se alimenta el Excel de control, que se carga en la app (se puede hacer cada
semana) (aclaración de Erika, 5-dic-2026). Los días restantes y el semáforo los calcula la app con la fecha del día
cada vez que muestra los datos (`src/js/05-reglas-de-negocio.js:13-15`, `src/js/02-utilidades.js:47`).

**Qué problema resolvió.** Antes, la Secretaría Privada recibía las solicitudes en ORFEO y las trasladaba a Control Interno,
que llevaba un Excel de control y hacía un seguimiento por muestreo cada 15 días o cada mes (según Erika, 1-dic-2026; no
está escrito en el repositorio). Hoy cada requerimiento y cada acción de mejora tiene semáforo, responsable, soporte y
auditoría en línea; el seguimiento sigue a cargo de Control Interno.

**Estado actual.**

| Pieza | Estado | Fuente |
|---|---|---|
| Versión 2.6.2 (HTML y JavaScript) | En uso, publicada el 10-nov-2026 en GitHub Pages | `package.json:3`; `CLAUDE.md` («Qué es la aplicación») |
| Versión 3.0 (React y TypeScript) | En uso en `/v3/` del mismo sitio, conectada a la misma base | `.github/workflows/publicar.yml:9-16`; `docs/ENTREGA_DATIC.md:39` |
| Base de datos, usuarios, archivos y tareas | Supabase (PostgreSQL 17.11 en producción, medido el 4-dic-2026) | `docs/backend/PREGUNTAS_ABIERTAS.md:21` |
| Backend propio (Python, FastAPI) | En construcción y sin conectar: al 7-dic-2026 en la noche tiene los módulos de requerimientos, sistema y cuentas y la lectura de planes, validados por otro agente; faltan las escrituras de planes y el enmascarado (`LIMITACIONES_Y_PENDIENTES.md` L-13; corregido el 7-dic-2026, noche); aún no se puede recibir para producción | `docs/backend/PLAN_CONSTRUCCION.md:26-84`; `docs/backend/AUDITORIA_DATIC.md:19-24` (AD-1) |

**Qué se necesita de DATIC (detalle en el §9).**
1. **Decidir dónde vive la producción.** Hoy está en el plan gratuito de Supabase: sin acuerdo de servicio, sin copias del
   proveedor y con pausa por inactividad que se evita con una tarea de GitHub dos veces al día (`docs/RESPALDOS.md:247`;
   `.github/workflows/mantener-activo.yml:20-21`).
2. **Dónde se instala el backend** (servidor o servicio de contenedores) y quién lo opera.
3. **Correo institucional (SMTP)** para los avisos automáticos, hoy apagados.
4. **Revisión técnica de la Ley 1581** y alineación con la política de seguridad de la información (NTC ISO/IEC 27001).
5. **Copias, monitoreo y acuerdos de operación** (cuánto dato se puede perder, en cuánto se recupera, quién atiende).

---

## Índice

1. Qué es la aplicación y a quién sirve
2. Cómo funciona: módulos, perfiles y ciclos
3. Cómo está construida: arquitectura, mapas y backend
4. Mapa del repositorio
5. Programas y tecnologías que usa la aplicación
6. Cómo trabajan los agentes
7. Base de datos y datos
8. Seguridad: lo hecho y lo que falta
9. Qué se necesita de DATIC
10. Pendientes, cronograma y riesgos
11. Anexos: glosario, documentos desactualizados, índice de documentos, fuentes

---

## 1. Qué es la aplicación y a quién sirve

| Pregunta | Respuesta | Fuente |
|---|---|---|
| ¿Qué hace? | Registra cada requerimiento de un ente de control, lo asigna a una dependencia, controla el plazo con un semáforo, avisa por WhatsApp y correo, recibe la respuesta (radicado ORFEO y PDF) y deja todo auditado. Además gestiona los planes de mejoramiento: formulación, avances con soporte, validación por Control Interno, prórrogas y exportación a los formatos oficiales | `README.md:3-13`; `docs/ENTREGA_DATIC.md:19-27` |
| ¿A quién sirve? | Despacho del Alcalde y Secretaría Privada (registro y administración), Control Interno (seguimiento y validación), secretarios, directores y enlaces de cada dependencia (responden lo suyo) | `docs/REGLAS_DE_NEGOCIO.md:43-50` |
| ¿Cuántos usuarios? | Hoy unos 80 simultáneos; meta de diseño (decisión de Erika del 8-dic-2026): aguantar 240, con respuesta menor de 2 segundos por pantalla | `docs/backend/PREGUNTAS_ABIERTAS.md:12`; `docs/HOJA_DE_RUTA_README.md:148` |
| ¿Dónde se usa? | Navegador de computador o celular; se instala como app (PWA) y abre sin conexión | `README.md:13`; `public/sw.js:9` |
| ¿Qué datos maneja? | Requerimientos, histórico por vigencia, directorio de responsables, planes de mejoramiento, auditoría. Puede haber datos personales de ciudadanos dentro del asunto de un requerimiento; se ocultan en listas, informes y exportaciones | `docs/SEGURIDAD.md:9-11` |

---

## 2. Cómo funciona

### 2.1 Módulos

| Módulo | Qué hace | 2.6.2 (`src/js/`) | 3.0 (`frontend/src/features/`) |
|---|---|---|---|
| Centro de mando | Resumen para el Alcalde: incumplimiento global, semáforo por dependencia, cola de acción | `12-centro-de-mando.js` | `mando/` |
| Expediente por dependencia | Cada secretario o director ve solo la suya | `13-expediente-dependencia.js` | `dependencia/` |
| Requerimientos, carga y alertas | Tablero, registro, cierre con ORFEO y PDF, alertas y escalamiento. En la 3.0, además, **Proyectar respuesta**: arma el borrador del oficio en la plantilla Word de la dependencia (no radica en ORFEO) | `07-vistas-operacion.js` | `requerimientos/` (`supabase/30_proyectar_respuesta.sql:1-11`; `frontend/src/dominio/oficio-respuesta.ts`) |
| Catálogos | Entes de control y dependencias (y su titular, para el oficio) | `08-vistas-catalogos-y-seguridad.js` | `catalogos/` |
| Histórico y cumplimiento | Histórico por vigencia (desde el Excel de control) e indicadores por organismo | `09-…`, `10-…`, `20-carga-excel.js` | `historico/`, `cumplimiento/` |
| Directorio y notificaciones | Responsables por dependencia; avisos por WhatsApp y correo con bitácora | `14-notificaciones.js`, `15-directorio.js` | `directorio/`, `notificaciones/` |
| Cruces y temas | Relaciona radicados por identificador y por tema entre entes distintos | `11-cruces-y-temas.js` | `cruces/` |
| Informe ejecutivo | Informe con huella SHA-256 | `16-informe-ejecutivo.js` | `informe/` |
| Planes de mejoramiento | Formulación, avances, validación, prórrogas, traslados, papelera, importación y exportación | `19-planes-de-mejoramiento.js`, `19-planes-norma-y-memoria.js` | `planes/` |
| Auditoría, actividad, cuentas, configuración | Cadena de auditoría, actividad por usuario, cuentas por invitación, copias de seguridad | `08-…`, `17-actividad.js` | `auditoria/`, `actividad/`, `cuentas/`, `configuracion/` |

Fuentes: `docs/ARQUITECTURA.md:47-84`; listado de `frontend/src/features/`.

### 2.2 Perfiles y permisos

Hay cinco roles (`supabase/01_schema.sql:50`; `frontend/src/dominio/roles.ts:5-14`). Tres son de **supervisión** y ven todas
las dependencias; dos ven solo la suya (`frontend/src/dominio/roles.ts:16-17`). **La protección real está en la base de
datos (RLS)**; la interfaz solo oculta lo que un rol no ve (`docs/ARQUITECTURA.md:86-87`; `frontend/src/dominio/roles.ts:2-3`).

**Requerimientos** (`docs/REGLAS_DE_NEGOCIO.md:43-50`):

| Rol | Ve | Crea | Cierra con ORFEO | Escala / notifica | Auditoría y actividad |
|---|---|---|---|---|---|
| Super administrador (`admin`) | Todo | Sí | Sí (cualquiera) | Sí | Sí |
| Alcalde / Despacho (`alcalde`) | Todo | No | No | Sí | Sí |
| Control Interno (`control_interno`) | Todo | No | No | Sí | Sí |
| Secretario(a) / Director(a) (`secretario`) | Su dependencia | No | Su dependencia | No | No |
| Enlace operativo (`enlace`) | Su dependencia | Su dependencia | Su dependencia | Sí (alertas) | No |

**Planes de mejoramiento** (`docs/migracion/MATRIZ_PERMISOS.md:90`, `:176-182`, `:220-230`):

| Rol | Qué hace |
|---|---|
| Super administrador | Todo, con código de dos pasos |
| Alcalde / Despacho | Consulta todo; no reporta avances |
| Control Interno | Crea e importa planes; crea hallazgos; registra traslados, prórrogas e informes de avance; **no reporta avances** desde los scripts 39/40, los reporta la dependencia (`supabase/40_suscribir_y_autovalidacion.sql:339-341`; corregido el 7-dic-2026); **valida o devuelve** formulaciones y avances; resuelve prórrogas; elimina planes y los restaura desde la papelera. En las acciones solo cambia observación, calificación, verificación y dependencia |
| Secretario(a) y enlace | Importan planes (quedan «en formulación»); **no crean planes ni hallazgos a mano** (`supabase/39_alinear_permisos_planes.sql:105-111`; corregido el 7-dic-2026); formulan hallazgos y acciones de su dependencia mientras estén en borrador o devueltos; envían la formulación; reportan avances de sus acciones; marcan el cargue en el SIA |

### 2.3 Ciclo de un requerimiento

```mermaid
flowchart TD
    A["Llega el oficio del ente de control<br/>(radicado en ORFEO)"] --> B["Registro en la app<br/>radicado, ente, dependencia, asunto, fecha límite"]
    B --> C{"Semáforo"}
    C -->|"faltan más días que el umbral"| D["Amarillo"]
    C -->|"faltan pocos días o venció"| E["Rojo"]
    D --> F["Aviso por WhatsApp o correo<br/>(queda en la bitácora)"]
    E --> F
    E --> G["Escalamiento<br/>escalar_requerimiento"]
    F --> H["La dependencia responde<br/>radicado ORFEO de salida + PDF de soporte"]
    G --> H
    H --> I["cerrar_requerimiento en la base<br/>valida rol, dependencia, formato ORFEO y fechas"]
    I --> J["Verde: cerrado<br/>PDF en el depósito soportes con su huella"]
    B -.-> K[("audit_log<br/>cadena SHA-256")]
    I -.-> K
```

Detalle verificado:
- El radicado debe cumplir un formato fijo y no puede repetirse; la fecha límite no puede ser anterior a la radicación
  (`supabase/01_schema.sql:107-116`).
- La base calcula el semáforo con la fecha de Colombia: verde si está cerrado, rojo si los días restantes son menores o iguales
  al umbral de `config.dias_rojo`, amarillo en otro caso (`supabase/22_fecha_colombia.sql:71-83`, que reemplazó la versión con
  `current_date` de `supabase/01_schema.sql:124-137`). La app también lo calcula en el navegador con días hábiles
  (`src/js/05-reglas-de-negocio.js:14`, citado en `CLAUDE.md`).
- El cierre lo hace una función de la base que solo acepta `admin`, `secretario` o `enlace`; exige que el requerimiento sea de la
  dependencia de quien cierra, **salvo para el Super administrador, que puede cerrar cualquiera**; exige un radicado ORFEO de 10 a
  20 dígitos y una fecha no futura (en hora de Colombia) ni anterior a la radicación (`supabase/36_rol_nulo_niega.sql:68-100`; la
  excepción está en `:83`).
- Los mensajes de WhatsApp y correo no incluyen el asunto (`docs/SEGURIDAD.md:10-11`).

### 2.4 Ciclo de un plan de mejoramiento

```mermaid
flowchart TD
    P["Plan<br/>PM_01 CGSC o Formulario 14 CGR"] --> H["Hallazgos<br/>condición, causa, efecto"]
    H --> FA["Formulación por la dependencia<br/>borrador"]
    FA -->|"pm_enviar_formulacion"| FB["Enviado"]
    FB -->|"pm_revisar_formulacion<br/>Control Interno"| FV{"¿Correcta?"}
    FV -->|"sí"| AC["Acciones validadas<br/>meta, fechas, responsable"]
    FV -->|"no, con observación"| FD["Devuelto"]
    FD --> FA
    AC --> AV["Avance con fecha de corte, ORFEO y PDF<br/>estado: reportado"]
    AV -->|"pm_revisar_avance<br/>Control Interno"| AR{"¿Validado?"}
    AR -->|"sí"| IN["Cuenta en los indicadores<br/>CPM y AP del Formulario 14.1"]
    AR -->|"no, con observación"| AD["Devuelto"]
    AD --> AV
    AC --> PR["Prórroga<br/>solicitada, concedida o negada"]
    IN --> EX["Exportación al formato oficial<br/>de cada contraloría"]
```

Fuentes: modelo plan → hallazgo → acción → avance (`docs/PLANES_DE_MEJORAMIENTO.md:13-20`); estados de la formulación
(`supabase/28_planes_quien_hace_que.sql:32-33`); estados del avance (`supabase/13_planes_mejoramiento.sql:96`); estados de la
prórroga (`supabase/20_norma_cgsc_y_memoria.sql:86`); quién puede llamar cada función (`docs/migracion/MATRIZ_PERMISOS.md:220-230`);
indicadores solo con avances validados (`docs/PLANES_DE_MEJORAMIENTO.md:45-56`).

---

## 3. Cómo está construida

### 3.1 Contexto (hoy)

```mermaid
flowchart LR
    U["Usuarios<br/>Despacho, Control Interno,<br/>dependencias"] --> PWA["PWA en GitHub Pages<br/>2.6.2 en la raíz · 3.0 en /v3/"]
    subgraph SB["Supabase (plan gratuito)"]
        AUTH["Auth<br/>contraseña + código de dos pasos"]
        PG[("PostgreSQL 17.11<br/>RLS en todas las tablas<br/>auditoría encadenada")]
        ST["Storage<br/>soportes · archivo · respaldos · plantillas"]
        EF["Edge Functions (Deno)<br/>gestion-cuentas · respaldo · resumen-semanal<br/>(avisos-planes: en el repositorio;<br/>en producción por verificar)"]
        CR["pg_cron + pg_net + Vault<br/>tareas programadas"]
    end
    subgraph GH["GitHub"]
        REPO["Repositorio público<br/>código, scripts, pruebas, documentos"]
        ACT["Actions<br/>pruebas, publicación,<br/>copia externa cifrada, mantener activo"]
        ART["Artefacto cifrado<br/>90 días"]
    end
    PWA -->|"supabase-js con clave pública<br/>la protección es RLS"| AUTH
    PWA --> PG
    PWA --> ST
    CR --> EF
    EF --> PG
    EF --> ST
    ACT -->|"publica"| PWA
    ST -->|"cada lunes: copia y archivos"| ACT
    ACT -->|"guarda cifrado AES-256"| ART
    ACT -->|"consulta 2 veces al día"| PG
```

Fuentes: `docs/ARQUITECTURA.md:3-12`, `:26-43`; `docs/ENTREGA_DATIC.md:84-94`; depósitos en `supabase/01_schema.sql:389-390`,
`supabase/17_respaldos_y_monitoreo.sql:18-19`, `supabase/20_norma_cgsc_y_memoria.sql:154-155`,
`supabase/30_proyectar_respuesta.sql:19-21`; tareas en `supabase/21_programar_tareas_boveda.sql:17-18`, `:25-31`, `:57`, `:66`;
copia externa en `.github/workflows/copia-externa.yml:1-6` y `docs/RESPALDOS.md:242-248`; `avisos-planes`: el script 24 y su
tabla no se instalaron en producción a propósito (`CLAUDE.md`, traslado de GitHub), y si la función está desplegada allí está
**por verificar**.

### 3.2 Despliegue actual

```mermaid
flowchart TB
    DEV["Equipo de desarrollo<br/>VS Code + Claude Code"] -->|"rama + PR"| GHR["GitHub: repositorio"]
    GHR --> CI["Actions: Pruebas, Frontend 3.0, Backend<br/>(UTC y America/Bogota)"]
    CI -->|"3 revisiones obligatorias en verde<br/>+ validador independiente"| MAIN["main"]
    MAIN -->|"publicar.yml, solo a mano<br/>scripts/publicar-pages.mjs"| PAGES["GitHub Pages<br/>/ = 2.6.2 · /v3/ = 3.0"]
    MAIN -->|"backend.yml al unir"| GHCR["ghcr.io<br/>imagen del backend"]
    SQL["Scripts numerados supabase/NN_*.sql"] -->|"primero control-entes-prueba,<br/>luego producción"| SUPA[("Supabase producción")]
    PAGES --> SUPA
```

Fuentes: `.github/workflows/publicar.yml:5-7` (solo a mano), `:96-101`; `.github/workflows/backend.yml:117-142`; revisiones
obligatorias de `main`: `pruebas`, `frontend (UTC)` y `frontend (America/Bogota)` (API de GitHub; `docs/backend/AUDITORIA_DATIC.md`,
F-2); regla de scripts en `docs/backend/CONVIVENCIA_SIN_RIESGO.md:14`; proyecto de prueba en `CLAUDE.md`.

### 3.3 Arquitectura objetivo (con backend)

```mermaid
flowchart LR
    U["Usuarios"] --> V3["3.0 en el navegador"]
    subgraph SRV["Servidor o contenedor (lo define DATIC)"]
        PX["Proxy inverso HTTPS"] --> API["Backend FastAPI<br/>contenedor sin root"]
    end
    V3 -->|"módulos encendidos<br/>HTTPS + token"| PX
    V3 -.->|"módulos apagados<br/>(vuelta atrás)"| SBD["Supabase Data API"]
    API -->|"rol ce_app sin permisos propios<br/>se cambia a authenticated por transacción"| PG[("PostgreSQL<br/>RLS intacta, auditoría")]
    API -->|"token del usuario"| EF["Edge Functions<br/>(un tiempo, como proxy)"]
    API --> AUTH["Supabase Auth<br/>verificación local de la firma (JWKS)"]
    V2["2.6.2"] -->|"sigue directo hasta su retiro"| SBD
```

Fuentes: `docs/backend/DISENO_BACKEND.md:11-35`; `docs/backend/CONVIVENCIA_SIN_RIESGO.md:51` (rol `ce_app`) y `:98` (la 2.x
nunca dependió del backend); P-13 en `docs/backend/PREGUNTAS_ABIERTAS.md:20` (la 2.x no se conecta al backend); P-01 y P-04 en
`:8`, `:11`.

### 3.4 Frontend 3.0: capas

```mermaid
flowchart TB
    MAIN["main.tsx"] --> APP["app/<br/>arranque y rutas"]
    APP --> FEAT["features/<br/>una carpeta por módulo"]
    FEAT --> SH["shared/<br/>componentes de interfaz"]
    FEAT --> DOM["dominio/<br/>reglas puras: semáforo, días hábiles,<br/>indicadores, lector del Excel"]
    FEAT --> CONT["datos/contratos/<br/>12 repositorios: auth, identidad, catalogos,<br/>directorio, historico, auditoria, actividad,<br/>cruces, requerimientos, cuentas, sistema, planes"]
    APP --> ENT["datos/index.ts<br/>elige la implementación"]
    ENT --> SUP["datos/supabase/<br/>supabase-js"]
    ENT --> DEMO["datos/demo/<br/>datos ficticios en memoria"]
    ENT -.-> APIF["datos/api/<br/>(futuro: backend)"]
    SUP --> CONT
    DEMO --> CONT
```

Dos reglas de lint lo garantizan: las capas y qué puede importar cada una (`eslint-plugin-boundaries`,
`frontend/eslint.config.js:24-36`) y la prohibición de importar `@supabase/supabase-js` fuera de `src/datos/supabase/`
(`frontend/eslint.config.js:74-79`). Los 12 contratos están en `frontend/src/datos/contratos/index.ts:374-386`. Por eso el cambio
al backend se hace contrato por contrato sin tocar pantallas (`docs/backend/CONVIVENCIA_SIN_RIESGO.md:63-69`).

La **2.6.2** es un solo `index.html` que `scripts/build.mjs` arma uniendo **22 archivos** de `src/js/` (dos llevan el número 19) en
un único ámbito, no como módulos, y 14 de `src/css/` (`docs/ARQUITECTURA.md:14-16`, `:97-107`; listado de `src/js/`).

### 3.5 Backend: capas

```mermaid
flowchart LR
    subgraph MOD["modules/(módulo), por construir"]
        A1["api<br/>rutas y esquemas"] --> A2["aplicacion<br/>casos de uso"]
        A2 --> A3["dominio<br/>reglas puras"]
        A4["infraestructura<br/>SQL, Auth, Storage, SMTP"] --> A3
    end
    CORE["core/ (hecho)<br/>config · sesion · permisos (niega por defecto)<br/>bd + contexto_bd (usuario por transacción)<br/>sql_permitido (lista blanca) · errores · registro"]
    A1 --> CORE
    A4 --> CORE
```

Las fronteras las revisa `import-linter` con 4 contratos (`backend/pyproject.toml:72-104`). Hoy `modules/` solo tiene
`__init__.py` (listado de `backend/src/control_entes/`; `docs/backend/AUDITORIA_DATIC.md`, AD-1).

### 3.6 Backend: estado y plan de conexión

**Tecnología y estructura.** Python 3.12 + FastAPI, **monolito modular** con capas por módulo (api → aplicacion → dominio ←
infraestructura) verificadas por `import-linter` (`docs/backend/DISENO_BACKEND.md:11-35`, `:39-55`; `backend/pyproject.toml:72-104`).

**Contratos con la 3.0.** Un grupo de rutas por cada contrato de la 3.0 (12 contratos), con el código interno organizado por
módulo (`docs/backend/DISENO_BACKEND.md:57-80`; P-03).

**Filtro SQL de lista blanca.** Todo SQL del backend pasa por `core/sql_permitido.py`. La prueba de candados tiene 250 casos
(`docs/backend/PLAN_CONSTRUCCION.md:211`). Aparte, los 81 ataques que sembraron los validadores se envían también en ejecución
y ninguno llega a la base (`docs/backend/PLAN_CONSTRUCCION.md:216-218`).

**Usuario por transacción.** El backend entra con el rol `ce_app` (sin permisos propios ni BYPASSRLS) y en cada transacción se
convierte en `authenticated` con los datos del usuario real, así que la RLS y la auditoría siguen funcionando igual
(`docs/backend/PLAN_CONSTRUCCION.md:101-103`). El script 37 que crea ese rol se ejecutó primero en el proyecto de prueba
y después en producción, donde `ce_app` tiene contraseña solo en el entorno del servidor `control-entes-backend`; el riesgo de
`pg_net` quedó como riesgo residual aceptado y documentado (`docs/backend/VALIDACION_SCRIPT_37.md` §9; `SEGURIDAD.md` §9.5;
`docs/backend/GUIA_CONEXION_PASO_A_PASO.md` §9).

**Pruebas (cifras escritas, no repetidas en esta tarea).** 873 pasan y 3 fallos esperados con PostgreSQL 17.12 en UTC y
America/Bogota (`docs/backend/PLAN_CONSTRUCCION.md:230`; registro de Actions citado en `docs/backend/AUDITORIA_DATIC.md` §2).
Frontend 3.0: 390 pruebas de Vitest el 2-dic-2026 (`docs/backend/PLAN_CONSTRUCCION.md:110`). Cobertura: no se mide (AD-20).

**Contenedor.** Imagen en tres etapas con bases fijadas por huella, usuario sin privilegios, comprobación de salud en `/salud` y
sin claves dentro (`backend/Dockerfile:10-40`); se publica en ghcr.io al unir a `main` (`docs/backend/PLAN_CONSTRUCCION.md:41`).
**Ojo (AD-14):** hoy el backend solo acepta direcciones de Supabase en la nube (`*.supabase.co`); con Supabase instalado en un
servidor propio o con PostgreSQL propio habría que adaptarlo.

**Estado por bloque.**

| Bloque | Qué | Estado | Fuente |
|---|---|---|---|
| A | Esqueleto sin base | Validado | `PLAN_CONSTRUCCION.md:26-65` |
| B | Base local con RLS, seguridad del contexto, token, primeros módulos | Parte 1 validada; rondas 2 a 4 sin registrar su validación (AD-12); B-23 (token) en curso; B-24 a B-27 pendientes | `:71-84` |
| C | Módulos de negocio (catálogos a planes, enmascarado) | En curso: B-34 a B-37 hechos y validados, salvo las partes 2 a 4 de planes (la 2, en validación); B-38 en curso (corregido el 7-dic-2026, noche) | `:233-247`; `LIMITACIONES_Y_PENDIENTES.md` L-13 |
| D | Prueba real en el proyecto de prueba, alojamiento, carga | Pendiente; preproducción en alojamiento propio (decisión de Erika del 8-dic-2026, P-15), por montar; prueba de carga (B-44) pendiente; el alojamiento definitivo lo decide DATIC | `:249-257` |
| E | Conexión de la 3.0 | Pendiente | `:259-265` |

**Plan de conexión en semana y media (decisión de Erika, 5-dic-2026).** 8 días hábiles en 4 grupos: lectura (2 días),
requerimientos (2), planes (3), sistema y cuentas (1); el ingreso (`auth`) aparte y al final. Cada grupo se enciende con un
**interruptor en tiempo de ejecución** sin publicar, con **comparación automática previa** backend contra Supabase en el
proyecto de prueba, **ensayos previos** de los procesos poco frecuentes, un **monitor que apaga** el módulo si falla, un
**informe diario** de agentes (lee los **registros del backend**, no Supabase; si alguna vez leyera Supabase de producción sería
solo lectura y bajo la regla de Supabase) y la **aprobación de Erika** por grupo. El **modo sombra** (el backend recibe copia de
las lecturas reales y compara) **exige que el backend lea la base de producción**: está **aprobado en principio** por Erika,
solo lectura y nunca escrituras, después del bloque D y con su confirmación el día de encenderlo; si ese día no lo confirma, se
hace una comparación más larga en el proyecto de prueba. La vuelta atrás está **diseñada para tomar segundos, y está por
ensayar** (B-55). La 2.6.2 nunca se conecta al backend. Fuentes: `CLAUDE.md` («Backend»); `docs/backend/CONVIVENCIA_SIN_RIESGO.md`
§4.3 a §4.9 y §5 (PR #82, unido a main el 5-dic-2026). Las fechas no están fijadas: deben caer
en días hábiles sin festivos; la ventana sin cambios de fin de año ya no rige (Erika, 7-dic-2026).

---

## 4. Mapa del repositorio

Primer y segundo nivel de `origin/main` (`git ls-tree`, 5-dic-2026).

```text
control-entes/
├── .github/workflows/      6 flujos de GitHub Actions (§5.6)
├── .vscode/                extensions.json, settings.json (recomendaciones del editor)
├── backend/                Backend FastAPI (Python 3.12)
│   ├── src/control_entes/  main.py, core/ (seguridad, base, permisos), herramientas/, modules/ (vacío), shared/
│   ├── tests/              unit/, contrato/, permisos/, integracion/
│   ├── Dockerfile          imagen del contenedor
│   └── pyproject.toml, uv.lock, .python-version, .env.example (sin valores), openapi.json, README.md
├── datos/demo/             directorio.json, historico.json: datos FICTICIOS de la demostración
├── docs/                   documentación (índice en docs/README.md)
│   ├── backend/            diseño, plan de construcción, inventario, convivencia, instalación, preguntas abiertas,
│   │                       auditoría DATIC
│   ├── datic/              documento, presentación, registro de agentes y demo/ para DATIC
│   ├── diseno/             tokens.json (colores del diseño)
│   ├── imagenes/demo-2x/   capturas de la demo de planes (antes sueltas en la raíz)
│   ├── manuales/           5 manuales en Word y PDF (instalación, manejo, módulos, técnico, planes)
│   ├── migracion/          plan de migración 2.x → 3.0, matriz de permisos, F4, adr/ (3 decisiones)
│   └── *.md                arquitectura, despliegue, modelo de datos, reglas, seguridad, respaldos, Ley 1581, hoja de ruta
├── etl/                    Python: Excel de control → CSV (clean.py, extract_directorio.py, load.py, run_etl.py)
├── frontend/               Versión 3.0 (React + TypeScript + Vite)
│   ├── src/                app/, config/, datos/, dominio/, features/, shared/, styles/
│   ├── pruebas/            pruebas de datos y de paridad con la 2.x
│   ├── plantillas/         formatos base: PM_01 CGSC, análisis de causas (Calidad, MEDE01.05.02.P019.F002), oficio de ejemplo
│   └── public/, scripts/   íconos; scripts de tipos y huella de la base
├── public/                 sw.js (service worker), manifest.webmanifest, icons/ (2.6.2)
├── scripts/                build, servidor local, publicar-pages, generar-instalador, copia externa,
│                           restaurar respaldo y archivos, mantener activo, funcion-para-pegar, extraer-js
├── src/                    Versión 2.6.2: js/ (22), css/ (14), assets/ (escudo), index.html
├── supabase/               00 (instalador generado) + scripts 01 a 64 (sin 11, 35 ni 59), consultas/, functions/ (4),
│                           huella_esquema.json
├── tests/                  pruebas de la 2.x, de la base (PGlite) y de las funciones; e2e/, fixtures/
├── vendor/                 librerías incluidas: web/ (supabase-js, SheetJS, pdf.js, Font Awesome, fuentes), npm/ (xlsx)
└── raíz                    package.json, package-lock.json, configuracion.json, README.md, CHANGELOG.md,
                            LICENCIAS-TERCEROS.md, .editorconfig, .eslintrc.json, .prettierrc.json, .gitignore
```

### 4.1 Orden del repositorio (5-dic-2026)

Ya no hay archivos sueltos. Con el «sí» de Erika (PR #87, `docs/PROPUESTA_ORDEN_REPOSITORIO.md`): las tres capturas
de la raíz (`m_plan.png`, `m_resumen.png`, `m_sec.png`) pasaron a `docs/imagenes/demo-2x/` con nombres que dicen
qué muestran; `docs/tokens.json` pasó a `docs/diseno/tokens.json` (ningún código lo importa; se ajustaron sus 4
referencias en documentos), y se retiró `correccion_lector_planes_2.6.1.patch`, que ya estaba incorporado en
`src/js/19-planes-de-mejoramiento.js` (queda en el historial, commit `e5e4f0c`). Cada carpeta principal de código, base,
pruebas, scripts, datos y documentos tiene su `README.md` (`public/` y `.vscode/` no lo necesitan). Queda abierto: `etl/requirements.txt` sin versiones fijas (AD-26; se fija o se retira con el ETL en F8).

---

## 5. Programas y tecnologías que usa la aplicación

Versiones leídas de los archivos del repositorio el 5-dic-2026. Licencias: de `vendor/web/LEEME.md`, `LICENCIAS-TERCEROS.md`,
`package-lock.json` y `frontend/package-lock.json` (campo `license`) o de los metadatos de los paquetes de Python instalados en un
entorno de prueba del backend. **Costo:** el software listado es de código abierto y sin costo de licencia; los servicios en la
nube son Supabase y GitHub, y el desarrollo usa además productos de Microsoft (VS Code, Office) y de Anthropic (Claude). Planes y
costos de esos servicios: por verificar donde no hay fuente. Hay versiones y licencias «por verificar»: se dicen en cada fila.

### 5.1 Versión 2.6.2 (corre en el navegador del usuario)

| Programa | Versión | Qué es | Para qué se usa aquí | Licencia | Fuente |
|---|---|---|---|---|---|
| HTML, CSS y JavaScript sin marco | — | Página web en un solo archivo | Toda la aplicación 2.6.2 | Código propio (licencia del repositorio: por definir, AD-21) | `docs/ARQUITECTURA.md:3-16` |
| supabase-js | 2.45.4 | Cliente oficial de Supabase | Ingreso, lecturas y escrituras | MIT | `vendor/web/LEEME.md:7` |
| SheetJS Community Edition (xlsx) | 0.20.3 | Lector y escritor de Excel | Cargar el Excel de control, importar y exportar planes | Apache 2.0 | `vendor/web/LEEME.md:8`, `:13` |
| pdf.js (pdfjs-dist, Mozilla) | 3.11.174 | Lector de PDF | Leer el texto del informe final al importar planes | Apache 2.0 | `vendor/web/LEEME.md:10`; `src/js/19-planes-de-mejoramiento.js:2673` |
| Font Awesome Free | 6.4.0 | Íconos | Íconos de la interfaz | Íconos CC BY 4.0, fuentes SIL OFL 1.1, código MIT | `vendor/web/LEEME.md:9` |
| Inter, Archivo, JetBrains Mono (@fontsource-variable) | sin versión registrada | Tipografías | Textos de la interfaz | SIL OFL 1.1 | `vendor/web/LEEME.md:11` |
| Service worker propio | caché `control-entes-v21-datic` | Programa del navegador para trabajar sin conexión | Abrir la app sin internet | Código propio | `public/sw.js:9` |
| Manifiesto web | — | Ficha de instalación de la PWA | Instalar como app | Código propio | `public/manifest.webmanifest` |

Todas viajan dentro de `vendor/`: la aplicación no descarga nada de internet (`vendor/web/LEEME.md:3`, `:20`).

### 5.2 Versión 3.0 (corre en el navegador; se construye en GitHub)

Dependencias de **ejecución** (van dentro de la app):

| Programa | Versión | Qué es | Para qué | Licencia | Fuente |
|---|---|---|---|---|---|
| React y React DOM | 18.3.1 | Biblioteca de interfaces | Pantallas | MIT | `frontend/package.json:28-29`; `frontend/package-lock.json` |
| React Router | 7.18.5 | Navegación entre pantallas | Rutas | MIT | `frontend/package.json:30` |
| TanStack Query | 5.80.7 | Manejo de datos en memoria | Cargar y refrescar datos | MIT | `frontend/package.json:27` |
| supabase-js | 2.118.0 | Cliente de Supabase | Capa `datos/supabase/` | MIT | `frontend/package.json:26` |
| SheetJS (xlsx) | 0.20.3 | Excel | Importar y exportar | Apache 2.0 | `frontend/package.json:31` |
| pdf.js | 3.11.174 (el mismo archivo de `vendor/web/`) | Lector de PDF | Importar planes | Apache 2.0 | `frontend/src/features/planes/leer-plan.ts:5` |

Dependencias de **desarrollo** (no van en la app):

| Programa | Versión | Para qué | Licencia | Fuente |
|---|---|---|---|---|
| TypeScript | 5.8.3 | Tipos estrictos | Apache 2.0 | `frontend/package.json:47` |
| Vite | 6.4.5 | Construir la app | MIT | `frontend/package.json:49` |
| vite-plugin-pwa (usa workbox-build 7.4.1) | 2.0.0 | Service worker y manifiesto de la 3.0 | MIT (ambos) | `frontend/package.json:50`; `frontend/vite.config.ts:30-51`; `frontend/package-lock.json` |
| @vitejs/plugin-react | 4.5.2 | React en Vite | MIT | `frontend/package.json:40`; `frontend/package-lock.json` |
| Vitest | 4.1.12 | Pruebas | MIT | `frontend/package.json:51` |
| Testing Library (dom 10.4.0, react 16.3.0) y jsdom 26.1.0 | — | Pruebas de pantallas | MIT | `frontend/package.json:36-37`, `:45` |
| PGlite | 0.5.15 | PostgreSQL dentro de Node, para pruebas de la base | Apache 2.0 | `frontend/package.json:34` |
| ESLint 9.29.0 con @eslint/js 9.29.0, typescript-eslint 8.34.1, eslint-plugin-boundaries 7.4.5, eslint-plugin-react-hooks 5.2.0, globals 16.2.0 | — | Revisión de código y de capas | MIT (todos, según `frontend/package-lock.json`) | `frontend/package.json:35`, `:41-44`, `:48` |
| Prettier | 3.3.3 | Formato | MIT | `frontend/package.json:46` |
| @types/react 18.3.23, @types/react-dom 18.3.7 | — | Tipos | MIT (según `frontend/package-lock.json`) | `frontend/package.json:38-39` |

### 5.3 Backend (corre en un contenedor; servidor por definir)

| Programa | Versión fijada | Qué es | Para qué | Licencia | Fuente |
|---|---|---|---|---|---|
| Python | 3.12 (imagen 3.12.16) | Lenguaje | Todo el backend | PSF (por verificar) | `backend/.python-version`; `backend/pyproject.toml:5`; `backend/Dockerfile:12` |
| FastAPI | 0.165.0 | Marco web | Rutas de la API | MIT | `backend/uv.lock:173` |
| Starlette | 1.10.0 | Base de FastAPI | Peticiones HTTP | BSD-3-Clause | `backend/uv.lock:546` |
| Pydantic (pydantic-core 2.50.5) | 2.14.4 | Validación de datos | Esquemas de entrada y salida | MIT | `backend/uv.lock:411`, `:426` |
| uvicorn | 0.55.0 | Servidor de aplicaciones | Atender peticiones | BSD-3-Clause | `backend/uv.lock:598`; `backend/Dockerfile:40` |
| asyncpg | 0.32.0 | Conector de PostgreSQL | Conexión a la base | Apache 2.0 | `backend/uv.lock:82` |
| uv | 0.13.17 | Gestor de Python | Instalar con versiones exactas (`--locked`) | por verificar | `backend/Dockerfile:10`, `:21`, `:24` |
| uv_build | >=0.13.12, <0.14.0 | Constructor del paquete del backend | Empaquetar `control_entes` | por verificar | `backend/pyproject.toml:25-27` |
| Imagen base `python:3.12.16-slim` | fijada por huella SHA-256 | Sistema del contenedor | Ejecutar el backend sin root (usuario 10001) | por verificar | `backend/Dockerfile:12`, `:26-29` |

**Dependencias indirectas que también van dentro del contenedor** (las traen FastAPI, Pydantic, Starlette y uvicorn, según el
árbol de `backend/uv.lock`): anyio 4.16.0, idna 3.20, typing-extensions 4.16.0, typing-inspection 0.4.5, annotated-types 0.8.0,
annotated-doc 0.0.7, click 8.5.1, h11 0.16.0 y **opentelemetry-api 1.45.3** (la declara FastAPI 0.165.0) (`backend/uv.lock:172-190`,
`:410-425`, `:545-558`, `:597-612`). Licencias según sus metadatos: MIT (anyio, typing-inspection, annotated-types,
annotated-doc, h11), BSD-3-Clause (idna, click), PSF-2.0 (typing-extensions) y Apache-2.0 (opentelemetry-api).

Solo de desarrollo y pruebas (`backend/pyproject.toml:12-23`): pytest 9.2.0 (MIT), PyJWT 2.15.1 (MIT), ruff 0.17.6 (MIT),
mypy 2.4.1 (MIT), import-linter 2.17 (BSD 2-Clause), httpx2 2.17.0 (BSD-3-Clause), PyYAML 6.0.4 (MIT), types-pyyaml y
asyncpg-stubs 0.32.0 (versiones en `backend/uv.lock:465`, `:474`, `:521`, `:341`, `:271`, `:236`, `:490`, `:568`, `:99`;
licencias de los paquetes de tipos: por verificar). El archivo `uv.lock` tiene 41 entradas (40 paquetes y el propio
proyecto), cada una con su huella.

### 5.4 Base de datos y servicios de Supabase

| Componente | Versión | Para qué | Dónde corre | Costo | Fuente |
|---|---|---|---|---|---|
| Supabase (plataforma) | — | Base, usuarios, archivos y funciones | Nube de Supabase, región Este de EE. UU. | Plan gratuito hoy (por verificar en el panel, F-1) | `docs/RESPALDOS.md:247`; `docs/LEY_1581_README.md:111`, `:176` (East US) |
| PostgreSQL | 17.11 en producción y en prueba | Base de datos | Supabase | incluido | `docs/backend/PREGUNTAS_ABIERTAS.md:21` |
| Supabase Auth | por verificar | Ingreso con contraseña y código de dos pasos | Supabase | incluido | `supabase/27_admin_exige_codigo.sql:1-12` |
| Supabase Storage | — | 4 depósitos privados: `soportes` (PDF, 10 MB), `respaldos` (50 MB), `archivo` (50 MB), `plantillas` (Word, 5 MB) | Supabase | incluido | `supabase/01_schema.sql:389-390`; `17_…:18-19`; `20_…:154-155`; `30_…:19-21` |
| Edge Functions (Deno) | — | `gestion-cuentas`, `respaldo`, `resumen-semanal` y `avisos-planes` (esta última en el repositorio; desplegada en producción: por verificar); usan supabase-js 2.45.4 (JSR) | Supabase | incluido | `supabase/functions/*/index.ts` (líneas 14-20) |
| denomailer | 1.6.0 | Envío de correo por SMTP desde las funciones | Supabase | por verificar | `supabase/functions/resumen-semanal/index.ts:21`; `avisos-planes/index.ts:20` |
| pg_cron | 1.6.4 | Tareas programadas | Supabase | incluido | `docs/backend/PREGUNTAS_ABIERTAS.md:27` |
| pg_net | 0.20.4 (en el esquema `public`, F-8) | Llamar a las funciones desde las tareas | Supabase | incluido | mismo |
| Supabase Vault | 0.3.1 | Guardar la dirección y la clave de las tareas | Supabase | incluido | mismo; `supabase/21_programar_tareas_boveda.sql:25-31` |
| pgcrypto | 1.3 | Huellas SHA-256 de la auditoría | Supabase | incluido | mismo; `supabase/01_schema.sql:11`, `:171-174` |
| pg_stat_statements 1.11, uuid-ossp 1.1, plpgsql 1.0 | — | Extensiones presentes en producción | Supabase | incluido | `docs/backend/PREGUNTAS_ABIERTAS.md:27` |

### 5.5 Herramientas del repositorio raíz, pruebas y ETL

| Programa | Versión | Para qué | Licencia | Fuente |
|---|---|---|---|---|
| Node.js | 22 en GitHub Actions; 24.22.1 en el equipo; mínimo 18 (raíz) y 20 (3.0) | Construir, probar y publicar | MIT | `.github/workflows/pruebas.yml:13`; `package.json:7-9`; `frontend/package.json:7-9`; `node --version` |
| ESLint | 8.57.0 | Revisión de la 2.6.2 | MIT | `package.json:21` |
| Prettier | 3.3.3 | Formato de la 2.6.2 | MIT | `package.json:22` |
| xlsx (paquete local) | 0.20.3 | Pruebas en Node con Excel | Apache 2.0 | `package.json:23`; `vendor/web/LEEME.md:17-18` |
| PGlite (desde `frontend/`) | 0.5.15 | Pruebas de RLS y de scripts en la raíz (`CE_PGLITE`) | Apache 2.0 | `CLAUDE.md` (pendiente 5 de la 2.6.1) |
| Playwright para Python | no fijada (por verificar) | Recorrido de punta a punta en navegador real (`tests/e2e/recorrido.py`); no corre en GitHub (AD-20) | por verificar | `tests/e2e/recorrido.py:13` |
| Scripts propios (`scripts/*.mjs`) | — | Construir, publicar, generar el instalador, copias, restaurar | Código propio | `git ls-tree origin/main scripts/` |
| ETL en Python: pandas (>=2.0), numpy (sin versión), openpyxl (>=3.1), holidays (>=0.106) | sin fijar | Excel de control → CSV; festivos de Colombia (se retira en F8) | por verificar | `etl/requirements.txt` (AD-26) |

### 5.6 GitHub

| Servicio o flujo | Qué hace | Acciones usadas (versión) | Fuente |
|---|---|---|---|
| Repositorio público | Código, historial, PR | — | `docs/ENTREGA_DATIC.md:6` |
| `pruebas.yml` «Pruebas» | Pruebas de la 2.x y de la base en cada envío y PR | checkout v4, setup-node v4 (por etiqueta, F-3) | `.github/workflows/pruebas.yml:2-13` |
| `frontend.yml` «Frontend 3.0» | Tipos, formato, lint, pruebas, compilación | checkout v4, setup-node v4 (por etiqueta) | `.github/workflows/frontend.yml:4-21` |
| `backend.yml` «Backend» | Pruebas con PostgreSQL 17.12 de servicio, contenedor, publicación en ghcr.io | checkout v4.4.0, setup-uv v10.4.1, setup-buildx v4.4.1, build-push v7.4.0, login v4.8.0, metadata v6.2.0, **todas por huella SHA** | `.github/workflows/backend.yml:33`, `:52-54`, `:78-80`, `:122-139` |
| `publicar.yml` «Publicar en GitHub Pages» | Solo a mano: construye 2.6.2 y 3.0 y publica | checkout v4, setup-node v4, configure-pages v5, upload-pages-artifact v3, deploy-pages v4 (por etiqueta) | `.github/workflows/publicar.yml:5-7`, `:40-43`, `:96-101` |
| `copia-externa.yml` «Copia externa cifrada» | Lunes 7:00 a. m.: descarga la copia de datos y los archivos de Supabase, los cifra con AES-256-GCM (`scripts/cifrar-copia.mjs`) y los guarda como artefacto 90 días | checkout v7, setup-node v4, upload-artifact v7 (por etiqueta) | `.github/workflows/copia-externa.yml:1-6`, `:17`, `:26-29`, `:50`, `:55` |
| `mantener-activo.yml` «Mantener activo Supabase» | Consulta a las 8:00 a. m. y 8:00 p. m. para que el plan gratuito no se pause | checkout v4.4.0 y setup-node v4.4.0 por huella | `.github/workflows/mantener-activo.yml:17-33` |
| GitHub Pages | Aloja la app (sin cabeceras HTTP propias) | — | `docs/DESPLIEGUE.md`; AD-8 |
| GitHub Container Registry (ghcr.io) | Guarda la imagen del backend; visibilidad del paquete por verificar | — | `docs/backend/PLAN_CONSTRUCCION.md:41`; AD-19 |
| Secretos de GitHub Actions | `SUPABASE_SERVICE_ROLE_KEY` y `RESPALDO_CLAVE_CIFRADO` (solo nombres; ver §8.1) | — | `.github/workflows/copia-externa.yml:7-10` |
| Dependabot, npm audit, pip-audit, Trivy | Revisión de vulnerabilidades: **en preparación** (PR #84, borrador) | — | API de GitHub, 5-dic-2026 |
| Git Credential Manager | Guarda la credencial de GitHub en el equipo | — | `CLAUDE.md` (traslado de GitHub) |
| Costo de GitHub | Organización con repositorio público; plan: por verificar | — | — |

### 5.7 Equipo de desarrollo

| Programa | Versión | Para qué | Fuente |
|---|---|---|---|
| Git (PortableGit) | 2.56.0 | Control de versiones | `git --version` (5-dic-2026) |
| Visual Studio Code | 1.149.0 | Editor | `code --version` (5-dic-2026) |
| Claude Code (extensión de VS Code, Anthropic) con el modelo Claude | extensión 2.1.337 | Asistente de IA que escribe, prueba y documenta bajo las reglas del proyecto (§6) | carpeta de extensiones de VS Code (5-dic-2026) |
| Claude in Chrome y conector de Supabase | por verificar | Ejecutar scripts aprobados en el panel de Supabase | `CLAUDE.md` («Supabase», regla del 4-dic-2026) |
| Python 3.12.16, uv 0.13.12 | — | Backend en el equipo (instalados por usuario, sin administrador) | `C:\Users\…\Herramientas\LEEME.txt`; `uv --version` |
| PostgreSQL portátil | 17.12 | Pruebas del backend con datos ficticios, solo en 127.0.0.1 | mismo; `postgres --version` |
| Docker | no instalado (requiere administrador) | El contenedor se construye en GitHub Actions | mismo |
| Microsoft Word y PowerPoint | 16.0 | Manuales y presentación | consulta COM de Windows |
| Navegadores Edge y Chrome | por verificar | Probar la app | `CLAUDE.md` (bloqueo 6) |
| Carpeta `poppler` en Herramientas | por verificar | Uso no documentado | listado de la carpeta |

Las versiones de esta tabla salen de comandos del 5-dic-2026 en el equipo; un segundo agente no las repitió (por verificar).

### 5.8 Correo

Las funciones `resumen-semanal` y `avisos-planes` envían por SMTP con denomailer 1.6.0. Los secretos `SMTP_USER` y `SMTP_PASS`
**no están configurados** (pendiente de DATIC) y ambos avisos están **apagados** (`CLAUDE.md`, «Estado verificado»;
`docs/ENTREGA_DATIC.md:55`, `:217`).

---

## 6. Cómo trabajan los agentes

La aplicación se construyó con **IA generativa (Claude, de Anthropic)** usada como equipo de agentes especialistas, bajo la
dirección y aprobación de Erika. Las reglas están escritas en `CLAUDE.md` y se copian en cada encargo.

**Cifra:** **270 agentes del proyecto al 17-dic-2026**: 95 implementadores, 117 validadores independientes
y 58 de análisis, diseño, auditoría, documentos y demo (214 con el modelo Opus, 49 con Sonnet y 7 consultas web con Haiku). Detalle por agente, fecha, método de conteo y límites (por
ejemplo, antes de las sesiones con registro pudo haber otros) en [`REGISTRO_AGENTES.md`](REGISTRO_AGENTES.md). El registro se
actualiza cada vez que se crea un agente, y el conteo se puede repetir con `scripts/contar-agentes.mjs`.

| Rol | Qué hace | Qué revisa | Qué NO puede hacer |
|---|---|---|---|
| **Coordinador** (Claude, conversación principal; no entra en la cifra) | Reparte tareas, une los PR validados, ejecuta en Supabase lo autorizado, informa a Erika | Que cada tarea tenga validador y pruebas en verde | Unir sin validación; tocar `main` directo; secretos o autenticación sin «sí» de Erika |
| **Arquitecto / análisis** | Diseña (p. ej. `docs/backend/DISENO_BACKEND.md`), inventaria, prepara documentos y demo | Coherencia con el código real (cita cada fuente) | Escribir código de producción sin plan |
| **Implementador** | Escribe código, scripts y pruebas; marca `[~]` | Sus propias pruebas | Marcar su trabajo como validado |
| **Validador independiente** | Repite todas las pruebas, siembra ataques y mutaciones, busca errores; solo él marca `[x]` | El trabajo de otro agente | Validar lo que él mismo escribió |
| **Auditor DATIC** | Hace de ingeniero de DATIC que recibe la app al cerrar cada bloque y al final; sus hallazgos se vuelven tareas (`docs/backend/AUDITORIA_DATIC.md`) | Todo lo entregado, con norma de referencia (OWASP ASVS 4.0.3) | Cambiar código |

Fuentes: `CLAUDE.md` (reglas NO ALUCINAR 1-7 y NADA SE PIERDE); `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:10-19`;
`docs/backend/PLAN_CONSTRUCCION.md:7-9`; `docs/backend/AUDITORIA_DATIC.md:1-13`.

```mermaid
flowchart LR
    T["Tarea en el plan<br/>(casilla vacía)"] --> R["Rama propia"]
    R --> I["Implementador<br/>código + pruebas, marca en curso"]
    I --> PR["PR en GitHub"]
    PR --> CI["Pruebas automáticas<br/>UTC y America/Bogota"]
    CI --> V["Validador independiente<br/>repite, ataca, muta, marca validado"]
    V -->|"hallazgos"| I
    V --> U["Coordinador une a main"]
    U --> AU["Auditor DATIC<br/>al cerrar cada bloque"]
    AU -->|"faltantes = tareas nuevas"| T
```

**Reglas.**
- **NO ALUCINAR:** cada afirmación con su fuente; lo no verificado dice «por verificar»; nada es «listo» sin la salida real
  de la prueba; no se inventan tablas, funciones, versiones ni comportamientos de Supabase (`CLAUDE.md`).
- **NADA SE PIERDE:** commit y `git push` de la rama en cada paso con sentido; todo resultado anotado en el repositorio
  (`CLAUDE.md`).
- **Supabase:** primero el proyecto de prueba, después producción; antes de cada ejecución se muestran riesgos y pruebas;
  siguen requiriendo «sí» expreso de Erika el rol del backend (script 37), secretos, autenticación, borrar datos y conectar
  las apps al backend (`CLAUDE.md`, «Seguridad»).
- **Cuidado del equipo:** como máximo 2 o 3 agentes a la vez y uno solo con pruebas pesadas; lo pesado se corre en GitHub
  Actions (decisión de Erika registrada en la memoria de trabajo de Claude; **por anotar en el repositorio**).

**PR en GitHub** (API de GitHub, consulta del 8-dic-2026 a las 14:33 UTC = 9:33 a. m. de Colombia; se vuelve a consultar
justo antes del 11-dic): **140 PR** creados, **138 unidos**, 1 cerrado sin unir (#93) y 1 abierto en borrador (#84). El
primero se unió el 8-nov-2026 y el último, el #140 (contrato de errores, candado del histórico y pool del backend), el
8-dic-2026 a las 12:59 UTC. (Consulta anterior, 5-dic-2026 15:41 UTC: 88 PR, 81 unidos.)

**Ejemplo real de validación.** En el bloque B1 del backend los validadores sembraron 81 ataques de SQL que antes pasaban; hoy
ninguno llega a la base (`docs/backend/PLAN_CONSTRUCCION.md:216-218`). Al mismo tiempo, el auditor señaló que esa ronda se unió
a `main` sin registrar su validación (AD-12): se informa, no se esconde.

---

## 7. Base de datos y datos

| Tema | Hecho | Fuente |
|---|---|---|
| Tablas | **29** en los scripts del repositorio (requerimientos, histórico, directorio, notificaciones, planes, auditoría, configuración, cuentas, descargas, motivos…). Producción tiene **28**: el script 24 (avisos de planes, tabla `pm_avisos`) no se instaló a propósito | `create table` en `supabase/01` a `64`; `supabase/huella_esquema.json`; `CLAUDE.md` (traslado de GitHub: «NO se instaló el 24») |
| RLS | Activa en todas: 27 `enable row level security` en el instalador | `supabase/00_instalar_todo.sql` (conteo) |
| Pruebas de permisos | 172 verificaciones rol por rol en PostgreSQL (PGlite) | `docs/backend/AUDITORIA_DATIC.md` §7 (salida real del 5-dic-2026) |
| Auditoría encadenada | Cada cambio en tablas sensibles queda en `audit_log` con huella SHA-256 encadenada; la app nunca escribe ahí; `verificar_cadena_auditoria()` comprueba la cadena | `supabase/01_schema.sql:153`, `:171-174`; `docs/ARQUITECTURA.md:95`; `docs/SEGURIDAD.md:12-13` |
| Scripts | 61 scripts numerados (01 a 64; no existen el 11, el 35 ni el 59), idempotentes y con verificación al final; `00_instalar_todo.sql` lo genera `scripts/generar-instalador.mjs` | listado de `supabase/`; `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:198-201`; `docs/backend/CONVIVENCIA_SIN_RIESGO.md:42-47` |
| Huella del esquema | Describe tablas, funciones, políticas y permisos; GitHub la exige al día | `docs/ENTREGA_DATIC.md:108-113` |
| Copia de seguridad | Automática **diaria** (todos los días 11:00 p. m. de Colombia, desde el 5-dic-2026; antes, cada domingo), 28 tablas en producción, formato 3 con decimales exactos; se conservan las 14 más recientes (dos semanas); manual desde Configuración | `docs/RESPALDOS.md:4-8`, `:10-13`, `:24-27`; `supabase/21_programar_tareas_boveda.sql:57` |
| Copia diaria | **Ejecutada el 5-dic-2026** en `control-entes-prueba` y en producción (función `respaldo` con 14 copias, versión 6, y después el 38: verificación 7/7 `true`; primera copia diaria real: la del 5-dic 11:00 p. m., verificada el 6-dic-2026: `respaldo_2026-12-05_2300.json.gz`, 414 KB, formato 3). Antecedente: decisión de Erika del 5-dic-2026, hallazgo AD-6; script nuevo numerado, primero en prueba. Preparado en el PR #92 (`supabase/38_respaldo_diario.sql`, entonces sin ejecutar). Erika decidió conservar 14 copias (la función `respaldo` cambia de 12 a 14) y aceptó que las copias semanales de hoy se reemplacen por las diarias en dos semanas, porque la copia externa de GitHub guarda la historia más vieja. Orden: primero desplegar la función, después ejecutar el 38 (`docs/RESPALDOS.md`, «Copia diaria (script 38)») | `CLAUDE.md` («Decisiones de Erika sobre la auditoría DATIC») |
| Copia externa | Lunes: datos y todos los archivos, cifrados AES-256, en GitHub por 90 días; aviso si la copia de datos más reciente tiene más de 3 días | `docs/RESPALDOS.md:242-248` |
| Restauración probada | En el proyecto de prueba (7-nov-2026): las huellas de datos y de auditoría quedaron idénticas antes y después; antes, prueba con 1.869 registros borrados y restaurados con huellas idénticas | `CLAUDE.md` (bloqueo 4); `docs/RESPALDOS.md:210-213` |
| Archivos | Inventario con huella SHA-256; verificación y descarga en ZIP con manifiesto | `docs/RESPALDOS.md:216-223` |
| Datos en el repositorio | Ninguno real; la demostración usa datos ficticios | `docs/ENTREGA_DATIC.md:129` |

---

## 8. Seguridad

### 8.1 Lo que ya está

| Control | Detalle | Fuente |
|---|---|---|
| Permisos en la base (RLS) | Secretario y enlace solo reciben su dependencia, aunque usen herramientas del navegador | `docs/SEGURIDAD.md:3-4` |
| Código de dos pasos | Obligatorio para el Super administrador: sin el código (aal2) la base no le reconoce el rol. Para supervisión, si la cuenta lo activó | `supabase/27_admin_exige_codigo.sql:1-12`; `docs/ENTREGA_DATIC.md:121-122` |
| Cuentas | Se crean por invitación y solo con correos institucionales, el registro público de Supabase Auth está cerrado y toda cuenta nueva nace inactiva (hallazgo S-2, `docs/datic/SEGURIDAD.md`); la función verifica en el servidor que quien la llama es Super administrador | `docs/SEGURIDAD.md:15-18` |
| Claves en el código | En el código solo la clave pública; la construcción se niega si detecta una clave de servicio; el backend no arranca con claves secretas | `docs/SEGURIDAD.md:5-6`; `docs/backend/PLAN_CONSTRUCCION.md:32` |
| **Dónde están las claves con privilegio** (solo nombres, nunca valores) | (1) **Secretos de GitHub Actions:** `SUPABASE_SERVICE_ROLE_KEY` (clave de servicio de Supabase, salta la RLS) y `RESPALDO_CLAVE_CIFRADO` (frase de la copia externa), usados por «Copia externa cifrada». (2) **Secretos de las Edge Functions en Supabase:** `SUPABASE_SERVICE_ROLE_KEY`, `RESUMEN_CLAVE`, `SITIO_URL` y, cuando DATIC los entregue, `SMTP_USER` y `SMTP_PASS`. (3) **Vault de Supabase:** la dirección del proyecto y la clave con que las tareas programadas llaman a las funciones. Quién los rota y cada cuánto: **por definir con DATIC** | `.github/workflows/copia-externa.yml:7-10`; `supabase/functions/*/index.ts` (`Deno.env.get`, p. ej. `respaldo/index.ts:64-66`, `resumen-semanal/index.ts:113-118`); `supabase/21_programar_tareas_boveda.sql:25-31` |
| Auditoría inmutable | Cadena SHA-256; los disparadores impiden modificarla o borrarla | `docs/SEGURIDAD.md:12-13` |
| Datos personales | `maskPII` oculta nombres y documentos en listas, informes y exportaciones | `docs/SEGURIDAD.md:9-11` |
| Dependencias fijadas | Versiones exactas en `package.json`, `package-lock.json` y `uv.lock`; imágenes del contenedor por huella; contenedor sin root | `frontend/package.json:25-51`; `backend/Dockerfile:10-40` |
| Lector de PDF | `isEvalSupported: false` en las dos versiones cierra la ejecución de código de CVE-2024-4367 | `src/js/19-planes-de-mejoramiento.js:2700-2703`; `frontend/src/features/planes/leer-plan.ts:84-87` |
| Backend | Niega por defecto toda ruta sin regla; no arranca si falta una; usuario por transacción con RLS intacta; lista blanca de SQL | `backend/src/control_entes/main.py:76`, `:96-98`; `docs/backend/PLAN_CONSTRUCCION.md:103`, `:195-197` |

### 8.2 Lo que falta (tabla del auditor DATIC, ronda 1, 5-dic-2026)

| Id | Tema | Severidad | Plan |
|---|---|---|---|
| AD-1 | Backend sin módulos de negocio | Bloqueante | Bloques B y C |
| AD-2 | Backend no valida todavía el token real (B-23, PR #85 en pausa) | Bloqueante | Terminar B-23 y validarlo |
| AD-3 | Backend no se conecta a ninguna base fuera de pruebas | Bloqueante | Bloques B y D |
| AD-4 | Sin prueba de carga (meta < 2 s con 240 usuarios; hoy unos 80) | Bloqueante | B-44 |
| AD-5 | Ley 1581: política, aviso de privacidad, reclamos, contratos con encargados, incidentes | Bloqueante | DATIC (§9) |
| AD-6 | Copia solo semanal; sin tiempos de recuperación acordados | Alta | Copia diaria HECHA (5-dic-2026, prueba y producción); falta acordar con DATIC los tiempos de recuperación (RPO/RTO) y el simulacro |
| AD-7 | Sin límite de peticiones en el backend | Alta | Bloque C |
| AD-8 | Sin cabeceras de seguridad ni CSP | Alta | Backend o proxy de DATIC; CSP en la 3.0 |
| AD-9 | Sin revisión automática de vulnerabilidades; acciones por etiqueta (F-3); flujos sin `permissions` (F-4) | Alta | PR #84 en preparación |
| AD-10 | Sin monitoreo ni alertas | Alta | Con la plataforma de DATIC |
| AD-11 | Pruebas del backend no obligatorias en `main` | Alta | Trabajo «puerta» (decisión de Erika) |
| AD-12 | Una ronda del backend unida sin registrar su validación | Alta | Validación pendiente |
| AD-13 | Documentos desactualizados | Alta | §11.2 de este documento |
| AD-14 | El backend solo sirve hoy con Supabase en la nube | Alta | Según la opción que elija DATIC |
| AD-15 | 5 funciones distintas entre repositorio y producción | Alta | Comparar y corregir antes del bloque C |
| AD-16 | Enmascarado solo en el navegador | Media | B-38, con decisión de Jurídica |
| AD-17 | Conservación de datos (las copias en Supabase se cifran desde el 11-dic-2026) | Media | Con DATIC y la TRD |
| AD-18 | Contraseñas de 10 caracteres con letras y números (ASVS pide 12, sin reglas de composición); MFA de supervisión opcional | Alta / Media | Ver decisión abajo |
| AD-19 | Manual de instalación con puntos por verificar | Media | Completar con DATIC |
| AD-20 | Sin medida de cobertura; recorrido E2E fuera de CI | Media | Transversal |
| AD-21 | Sin archivo de licencia del código propio | Media | Decidir con Jurídica |
| AD-22 | Sin acuerdos de servicio ni soporte | Media | Con DATIC |
| AD-23 | `org_oficial(text)` ejecutable sin usuario (efecto acotado) | Media | Script numerado |
| AD-24 | Calendario de conexión corto frente a lo pendiente | Media | Atar el inicio a criterios de salida |
| AD-25 | `/salud` muestra la versión | Baja | Aceptar o limitar |
| AD-26 | Archivos sueltos (cerrado el 5-dic-2026, PR #87) y ETL sin versiones fijas (abierto) | Baja | §4.1 |
| F-1 | Producción en plan gratuito, sin copias del proveedor ni acuerdo de servicio | Alta | **Decisión de DATIC el 11-dic** |
| F-2 | Protección de `main`: administradores pueden saltarse las reglas y 0 aprobaciones | Alta | Ver decisión abajo |
| F-5 | Copia externa en repositorio público (el cifrado ya es autenticado, L-21) | Media | Almacenamiento institucional |
| F-7 | Sin `SECURITY.md` ni `CODEOWNERS` | Baja | Transversal |
| F-8 | `pg_net` en el esquema `public` | Baja | Revisar con el asesor de Supabase |

Fuente: `docs/backend/AUDITORIA_DATIC.md` §3 (en `main` desde el PR #83, validado en las rondas 1b y 1c).

### 8.3 Decisiones de Erika que DATIC debe conocer (5-dic-2026)

- **Contraseñas:** se quedan en mínimo 10 caracteres con letras y números y se ajustan si la política de DATIC lo exige. **Ese
  mínimo lo valida la pantalla de la app** (`docs/SEGURIDAD.md:19`; `src/js/08-vistas-catalogos-y-seguridad.js:411-412`); el
  mínimo configurado en Supabase Auth está **por verificar** (`docs/backend/AUDITORIA_DATIC.md` §6, punto 8), así que una cuenta
  que cambie su contraseña llamando directamente a la API podría usar una más corta. Cambiarlo toca la configuración de
  autenticación de Supabase, que requiere la aprobación de Erika.
- **Protección de `main`:** se deja como está mientras trabajan los agentes (hoy son obligatorias 4 comprobaciones: `pruebas`,
  `frontend (UTC)`, `frontend (America/Bogota)` y `backend-puerta`, esta desde el 5-dic-2026 —corregido el 7-dic-2026—; 0 aprobaciones; administradores pueden saltarse las reglas) y se corrige
  al final. Mientras tanto, la separación de funciones la da la regla escrita: ningún agente valida su propio trabajo.
- **Pruebas del backend obligatorias** mediante un trabajo «puerta» que siempre corre.
- **Copia diaria** en lugar de semanal, sin borrar copias viejas sin su «sí».
- **Modo sombra** aprobado en principio, con las condiciones del §3.6 (lee producción, solo lectura, confirmación del día).

Fuente: `CLAUDE.md`, «Decisiones de Erika sobre la auditoría DATIC (5-dic-2026)» y «Backend».

### 8.4 Pendiente: lector de PDF

pdf.js 3.11.174 está afectado por CVE-2024-4367 en su configuración por defecto. Las dos versiones de la app lo usan con
`isEvalSupported: false`, que desactiva el camino de ejecución de código (§8.1). **Queda pendiente actualizar pdf.js** a una
versión corregida y repetir las pruebas de importación de planes; la versión corregida exacta: por verificar en el aviso del
proveedor.

---

## 9. Qué se necesita de DATIC

| # | Decisión o apoyo | Por qué | Opciones o propuesta | Fuente |
|---|---|---|---|---|
| 1 | **Dónde vive la producción** | Plan gratuito: sin copias del proveedor, sin acuerdo de servicio, pausa por inactividad | A · Supabase en la nube con plan de pago (costo por verificar) · B1 · Supabase instalado en un servidor de la Alcaldía (cambio mínimo en la app; el backend hoy solo acepta Supabase en la nube, AD-14, y habría que adaptarlo) · B2 · PostgreSQL propio y backend en servidor de la Alcaldía | F-1; P-06 (`PREGUNTAS_ABIERTAS.md:13`); `docs/ENTREGA_DATIC.md:133-177` |
| 2 | **Alojamiento del backend** (definitivo) | El contenedor ya se construye en GitHub; mientras DATIC decide el definitivo, se enciende en un alojamiento propio, primero sin datos reales (decisión de Erika del 8-dic-2026, P-15) | Servidor con Docker y proxy HTTPS, o servicio de contenedores; requisitos de memoria por verificar con la prueba de carga | P-15 (`:22`); `docs/backend/INSTALACION_SERVIDOR.md`; AD-19 |
| 3 | **Correo SMTP institucional** | Avisos diarios de planes y resumen semanal están apagados | Cuenta de envío y secretos `SMTP_USER` y `SMTP_PASS` | `CLAUDE.md` («Estado verificado») |
| 4 | **Ley 1581 y seguridad de la información** | Requisito previo para operar con datos personales | DATIC: revisión de los borradores y alineación con la política de seguridad (NTC ISO/IEC 27001) y con la política de tratamiento que la Alcaldía ya tiene, en la que se apoya el aviso de privacidad (número del decreto por verificar); pide concepto jurídico si lo considera necesario. Los agentes preparan borradores | AD-5; `CLAUDE.md` (decisiones del 5-dic) |
| 5 | **Continuidad** | Copia diaria desde el 5-dic-2026 (14 copias en Supabase) y copia externa cifrada semanal en GitHub | Acordar cuánto dato se puede perder y en cuánto se recupera; almacenamiento institucional para la copia externa; simulacro periódico | AD-6; F-5 |
| 6 | **Secretos con privilegio** | Hoy en GitHub Actions, en las funciones de Supabase y en Vault (§8.1) | Definir custodio, rotación y si pasan a una bóveda institucional | §8.1 |
| 7 | **Monitoreo y registros** | El backend escribe registros sin datos personales, sin plataforma definida | Plataforma de monitoreo, alertas, conservación de registros | AD-10 |
| 8 | **Operación y soporte** | No hay acuerdos de servicio | Responsable, horario, tiempos de respuesta | AD-22 |
| 9 | **Política de contraseñas y MFA** | Hoy 10 caracteres validados en la app; MFA obligatorio solo para el Super administrador | Confirmar si la política de DATIC exige otra cosa | AD-18 |
| 10 | **Exigencias de recepción** | Para preparar lo que falte | ¿Prueba de penetración externa, análisis de la imagen, versión de ASVS que usa DATIC? (por confirmar) | `docs/backend/AUDITORIA_DATIC.md` §6, punto 6 |
| 11 | **Piloto** | Los avisos automáticos no se encienden sin autorización | Autorizar el piloto con Control Interno | `docs/ENTREGA_DATIC.md:217` |

---

## 10. Pendientes, cronograma y riesgos

| Orden | Qué | Depende de |
|---|---|---|
| 1 | Terminar el bloque B (token B-23, identidad, auditoría, matriz y RLS por el backend) y validar las rondas 2 a 4 | Agentes |
| 2 | Bloque C (módulos), límite de peticiones, cabeceras, revisión de vulnerabilidades | Agentes |
| 3 | Bloque D: script 37 en prueba, alojamiento, ingreso real, prueba de carga | Erika y DATIC |
| 4 | Modo sombra (si Erika lo confirma ese día) o comparación larga en prueba | Erika |
| 5 | Bloque E: 8 días hábiles de conexión | Erika por grupo |
| Paralelo | Copia diaria; Ley 1581; corrección de documentos; pdf.js | Agentes, DATIC |

**Ya no hay ventana sin cambios de fin de año** (Erika, 7-dic-2026; `docs/backend/CONVIVENCIA_SIN_RIESGO.md:17`). Fechas del bloque
D en adelante: **por definir** con DATIC tras la cita.

| Riesgo | Mitigación | Fuente |
|---|---|---|
| Pérdida o pausa del proyecto gratuito | Copia externa cifrada semanal; tarea que lo mantiene activo; decisión de alojamiento (F-1) | `docs/RESPALDOS.md:242-248` |
| El backend rompe lo que corre | Vive aparte, no se publica, la 2.x nunca se conecta, vuelta atrás por módulo diseñada para tomar segundos (por ensayar) | `docs/backend/CONVIVENCIA_SIN_RIESGO.md:20-38`, §5 |
| Un error del backend salta permisos | `ce_app` sin permisos, RLS intacta, lista blanca de SQL, negar por defecto | §3.6 |
| Pocos días de uso real no cubren todos los picos | Sombra previa, ensayos, monitor con apagado, informe diario | CONVIVENCIA §4.3 (PR #82) |
| Diferencias entre repositorio y producción | Comparar huellas y corregir con scripts (AD-15) | `PREGUNTAS_ABIERTAS.md:23` |
| Unión sin revisión humana | Validador independiente obligatorio; protección de `main` se corrige al final (F-2) | `CLAUDE.md` |
| Secretos con privilegio fuera de una bóveda institucional | Solo nombres en el repositorio; definir custodio y rotación con DATIC | §8.1 |

---

## 11. Anexos

### 11.1 Glosario

| Término | Significado sencillo |
|---|---|
| PWA | Página web que se instala como app y abre sin conexión |
| RLS | Reglas dentro de la base que deciden qué filas ve cada usuario |
| Supabase | Servicio en la nube con base PostgreSQL, usuarios, archivos y funciones |
| Edge Function | Programa pequeño que corre en Supabase (copias, cuentas, correos) |
| Backend | Programa intermedio entre la app y la base, con sus propias reglas |
| FastAPI | Herramienta de Python para construir el backend |
| Contenedor | Paquete que lleva el programa con todo lo que necesita para correr igual en cualquier servidor |
| PR | Solicitud de cambio en GitHub, que se revisa y prueba antes de unirse |
| Huella (SHA-256) | Resumen numérico que cambia si el contenido cambia; sirve para detectar alteraciones |
| aal2 | Sesión iniciada con contraseña y código de dos pasos |
| JWKS | Claves públicas con las que el backend verifica que un ingreso es auténtico |
| Modo sombra | El backend responde en paralelo sin que el usuario lo note, solo para comparar |
| Clave de servicio (`service_role`) | Clave de Supabase que salta la RLS; nunca va en la app |

### 11.2 Documentos del repositorio desactualizados (hallazgos; no se cambian aquí)

| Documento | Qué dice | Qué es lo vigente |
|---|---|---|
| `docs/ENTREGA_DATIC.md:49`, `:181-191` | F5 a F8 son «hoja de ruta para DATIC» | Desde el 1-dic-2026 el backend lo construye el equipo (`CLAUDE.md`, «Backend») |
| `docs/ENTREGA_DATIC.md:202-204` | Scripts 32 a 34 «falta ensayarlos» | Ejecutados en prueba y producción el 4-dic-2026 (`CLAUDE.md`, bloqueo 5) |
| `docs/ENTREGA_DATIC.md:101-102` | «ningún cambio entra a `main` sin las seis revisiones» | Obligatorias solo 3 (F-2) |
| `docs/ARQUITECTURA.md:11-12` | supabase-js e íconos por CDN | Todo va en `vendor/`; nada se descarga de internet (`vendor/web/LEEME.md:3`) |
| `docs/ARQUITECTURA.md:14` | «los 21 archivos de `src/js/`» | Son 22 (dos con el número 19) |
| `docs/backend/PLAN_CONSTRUCCION.md:264` | Un módulo a la vez, una semana cada uno | Semana y media en 4 grupos (decisión del 5-dic-2026; PR #82, unido el 5-dic-2026) |
| `CLAUDE.md` («Qué es la aplicación») | 21 archivos en `src/js/`, scripts 01 a 23 y 26 tablas | 22 archivos; scripts hasta el 37; 27 tablas en el repositorio (26 en producción) |
| `README.md:20` | Node.js 18 o superior | Actions usa Node 22; la 3.0 exige 20 o más (`frontend/package.json:7-9`) |
| `docs/LEY_1581_README.md:218` | «no hay código de backend» (P31) | Existe `backend/` (AD-13) |

### 11.3 Índice de documentos

| Documento | Contenido |
|---|---|
| `README.md` | Presentación e inicio rápido |
| `docs/ARQUITECTURA.md` | Arquitectura de la 2.6.2 |
| `docs/DESPLIEGUE.md` | Publicación |
| `docs/MODELO_DE_DATOS.md`, `docs/REGLAS_DE_NEGOCIO.md` | Datos y reglas |
| `docs/PLANES_DE_MEJORAMIENTO.md` | Módulo de planes e indicadores |
| `docs/SEGURIDAD.md`, `docs/LEY_1581_README.md`, `docs/PROPUESTA_MINIMIZACION_DATOS.md` | Seguridad y protección de datos |
| `docs/RESPALDOS.md` | Copias y restauración |
| `docs/ENTREGA_DATIC.md` | Entrega del 16-nov-2026 |
| `docs/HOJA_DE_RUTA_README.md`, `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md` | Hoja de ruta, plan y bitácora |
| `docs/migracion/` | Plan 2.x → 3.0, matriz de permisos, F4, ADR |
| `docs/backend/` | Diseño, plan, inventario, convivencia, instalación, preguntas abiertas, auditoría DATIC |
| `docs/manuales/` | 5 manuales en Word y PDF |
| `docs/datic/` | Este documento, el guion de la presentación y el registro de agentes |

### 11.4 Fuentes adicionales y método

- Consultas a la API de GitHub (`pulls?state=all`, 5-dic-2026 15:09 y 15:41 UTC) con la credencial del equipo, solo en memoria.
- Versiones del equipo: `node --version` (24.22.1), `git --version` (2.56.0), `code --version` (1.149.0), `uv --version`
  (0.13.12), `postgres --version` (17.12); Word y PowerPoint 16.0 por COM de Windows.
- Licencias de Python: metadatos de un entorno del backend ya instalado en el equipo (fuera del repositorio).
- Cifra de agentes: `docs/datic/REGISTRO_AGENTES.md`.
- No se ejecutó nada en Supabase ni se cambió código; no se corrieron pruebas en esta tarea (trabajo de solo lectura y
  escritura de documentos).
