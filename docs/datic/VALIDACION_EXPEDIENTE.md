# Validación independiente del expediente técnico para DATIC (7-dic-2026)

- **Quién:** agente validador y editor técnico, distinto de los que escribieron los documentos (regla «ningún agente valida
  su propio trabajo», CLAUDE.md).
- **Qué se validó:** los 9 documentos de `docs/datic/`: `RESUMEN_EJECUTIVO.md`, `ARQUITECTURA.md`, `MODELO_DE_DATOS.md`,
  `SEGURIDAD.md`, `FUNCIONALIDADES.md`, `INSTALACION_Y_MIGRACION.md`, `CALIDAD_Y_PRUEBAS.md`,
  `LIMITACIONES_Y_PENDIENTES.md` y `PREGUNTAS_FRECUENTES_TI.md`.
- **Base:** rama `docs/expediente-datic` (506af1f) unida con `origin/main` **d4ae415** (PR #109, backend B-32/B-33). Las
  evidencias de producción son las de `docs/datic/evidencias/` (solo lectura del coordinador, 7-dic-2026). Este validador
  **no consultó Supabase**.

## 1. Método

1. **Todas las citas, de forma automática.** Un programa de apoyo (fuera del repositorio) extrajo de los 9 documentos
   cada cita con forma `archivo.ext:línea` o `archivo.ext:línea-línea` y comprobó que el archivo existe en la rama y que
   las líneas están dentro del archivo. Para nombres cortos (`01_schema.sql:340`, `index.ts:758`) buscó el archivo por su
   nombre en el repositorio. No captura las citas abreviadas que solo dan `:línea` tras una cita anterior.
2. **Muestra al azar, leyendo el contenido.** Para cada documento se imprimió, junto a la frase del documento, el texto
   real de la línea citada, y se comparó a mano que dice lo afirmado. En los documentos con pocas citas se revisaron todas.
3. **Cifras clave con comandos** (salidas reales del 7-dic-2026):
   - `supabase/huella_esquema.json`: tablas 27, vistas 3, índices 77, columnas 327, funciones 53 (33 `security definer`,
     todas con `search_path` fijo), políticas 60, disparadores 44 (21 de auditoría, 2 de inmutabilidad, 9 guardas, 3 de
     borrado protegido, 9 de llenado automático), restricciones 122 (32 llaves foráneas), permisos de tablas 70 y de
     funciones 103. Políticas de `storage.objects` en el `00`: 13 `create policy`.
   - Versiones desde `frontend/package-lock.json` y `backend/uv.lock`: React 18.3.1, TypeScript 5.8.3, Vite 6.4.5,
     supabase-js 2.118.0, React Router 7.18.5, TanStack Query 5.80.7, vite-plugin-pwa 2.0.0, Vitest 4.1.12, PGlite 0.5.15,
     ESLint 9.29.0 (raíz 8.57.0), Prettier 3.3.3; FastAPI 0.165.0, Starlette 1.10.0, Pydantic 2.14.4, uvicorn 0.55.0,
     asyncpg 0.32.0, PyJWT 2.15.1, cryptography 51.0.1, ruff 0.17.6, mypy 2.4.1, import-linter 2.17, pytest 9.2.0; Python
     3.12. `@supabase/auth-js` 2.118.0 guarda la sesión en `localStorage` con la clave `supabase.auth.token`
     (`dist/main/GoTrueClient.js:254-255`, `dist/main/lib/constants.js:23`, leído en `frontend/node_modules` del
     repositorio principal). **Todas coinciden con lo escrito en `ARQUITECTURA.md` §2.**
   - Menú de la 3.0 (`frontend/src/dominio/menu.ts:26-81`): 20 pantallas en 7 grupos, igual que `FUNCIONALIDADES.md` §2.
   - Batería de la raíz (`tests/ejecutar-pruebas.cjs:8-14`): 22 + 3 = 25 archivos. Pruebas del backend tras d4ae415: 50
     archivos y 575 funciones `def test_` (130 líneas con `parametrize`); en a772665 eran 45 y 524.
   - Módulos del backend (`ls backend/src/control_entes/modules/`): 7 (actividad, auditoria, catalogos, cruces,
     directorio, historico, identidad), los 7 registrados en `backend/src/control_entes/main.py:148-155`; 22 rutas en
     `backend/openapi.json`.
   - Retiro de la 2.6.2: `src/index.html:5-23` redirige a `/v3/` con `location.replace`, conserva `#access_token=…` y la
     salida `?version=2` solo vale hasta `2026-12-05T05:00:00Z` (línea 11).

## 2. Citas revisadas por documento

| Documento                      | Citas con `archivo:línea` | Comprobación automática (existe y la línea está)                                            | Revisadas leyendo el contenido | Citas con línea errónea            | Afirmaciones corregidas                                                            | Veredicto           |
| ------------------------------ | ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------- | ------------------- |
| `RESUMEN_EJECUTIVO.md`         | 3                         | 3/3                                                                                         | 3 (todas)                      | 0                                  | 3 (cuentas, 2.6.2, módulos del backend)                                            | CON CORRECCIONES    |
| `ARQUITECTURA.md`              | 118                       | 118/118 (1 aviso falso: `supabase/functions/*/index.ts`, comodín)                           | 30                             | 1 (`main.py:146-150` → `:148-155`) | 8 (2.6.2, diagrama 26/43, `pgcrypto` 1.3, E2E, módulos ×3, «4 de 11»)              | CON CORRECCIONES    |
| `MODELO_DE_DATOS.md`           | 324                       | 324/324                                                                                     | 45                             | 0                                  | 3 (§1 y §10 «solo de CLAUDE.md», §12 políticas de storage)                         | CON CORRECCIONES    |
| `SEGURIDAD.md`                 | 137                       | 137/137 (6 avisos falsos: 2 de `node_modules`, 4 de `index.ts` ambiguo; comprobadas a mano) | 51                             | 0                                  | 7 (S-2 en §0, §1.6, §11, §12; conteo de disparadores; 2.6.2 en §7.2, §7.4, §12)    | CON CORRECCIONES    |
| `FUNCIONALIDADES.md`           | 231                       | 231/231                                                                                     | 30                             | 0                                  | 2 (2.6.2 en §7 y en «por verificar»)                                               | CON CORRECCIONES    |
| `INSTALACION_Y_MIGRACION.md`   | 150                       | 150/150 (1 aviso falso: comodín)                                                            | 28                             | 0                                  | 2 (2.6.2 en §1; 27 tablas → 26 en producción)                                      | CON CORRECCIONES    |
| `CALIDAD_Y_PRUEBAS.md`         | 42                        | 42/42                                                                                       | 27                             | 0                                  | 1 (conteo del backend tras d4ae415, agregado)                                      | APROBADO (con nota) |
| `LIMITACIONES_Y_PENDIENTES.md` | 13                        | 13/13                                                                                       | 13 (todas)                     | 0                                  | 3 (L-13 módulos, L-16 2.6.2, §6 marcada como corregida)                            | CON CORRECCIONES    |
| `PREGUNTAS_FRECUENTES_TI.md`   | 21                        | 21/21                                                                                       | 21 (todas)                     | 0                                  | 4 (preguntas 1 cuentas, 2 la 2.6.2, 27 módulos del backend y 28 conteo de pruebas) | CON CORRECCIONES    |
| **Total**                      | **1039**                  | **1039/1039**                                                                               | **248**                        | **1**                              | **33**                                                                             | Ninguno RECHAZADO   |

Notas:

- Los 25 por documento que pedía el encargo no son posibles en `RESUMEN_EJECUTIVO.md` (3 citas), `LIMITACIONES_Y_PENDIENTES.md`
  (13) y `PREGUNTAS_FRECUENTES_TI.md` (21): se revisaron **todas**. Esos documentos remiten sobre todo a secciones de los
  otros, que sí se revisaron.
- Ninguna cita apuntaba a un archivo inexistente ni a una línea fuera del archivo. La calidad de las citas es alta; los
  errores encontrados fueron de **afirmaciones desactualizadas** (escritas sobre a772665 o antes de las evidencias del
  7-dic), no de líneas mal puestas.

## 3. Inconsistencias corregidas

| #   | Inconsistencia                                                                                                                                                                                                                                      | Corrección                                                                                                                                                                                                          | Fuente                                                                  |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| a   | `SEGURIDAD.md` dejaba S-2 «por verificar» (§0, §1.6, §11, §12)                                                                                                                                                                                      | S-2 **confirmado, Alta**: registro público abierto (`disable_signup: false`), ninguna cuenta activa nació de él, script 45 en curso (rama `fix/cuentas-nuevas-inactivas-45`, sin unir)                              | `evidencias/produccion_conteos_2026-12-07.md`; `git branch -r`          |
| b   | `ARQUITECTURA.md` §1 (diagrama): producción con 27 tablas y 44 disparadores; `SEGURIDAD.md` decía 45 sin explicar                                                                                                                                   | Diagrama: 26 tablas y 43 disparadores en `public` (repositorio 27 y 44). Forma única de contar: **44 en tablas de `public` + 1 sobre `auth.users` = 45** (así en MODELO y SEGURIDAD)                                | `huella_esquema.json`; evidencias                                       |
| c   | `pgcrypto` «por verificar» en `ARQUITECTURA.md` §2.3 y §7                                                                                                                                                                                           | 1.3 en producción                                                                                                                                                                                                   | evidencias                                                              |
| d   | `MODELO_DE_DATOS.md` §12 «cuántas políticas de storage hay» y §1/§10 «viene solo de CLAUDE.md»                                                                                                                                                      | 13 verificadas; queda por verificar solo que su **texto** sea igual. §1 y §10 citan también las evidencias                                                                                                          | evidencias                                                              |
| e   | Herramienta E2E: «por verificar» en ARQUITECTURA, Playwright en CALIDAD                                                                                                                                                                             | Una sola versión: Playwright para Python, instalado aparte, sin versión fijada; solo para la 2.6.2, a mano                                                                                                          | `tests/e2e/recorrido.py:5`, `:13`                                       |
| f   | Cuentas «[DATO POR COMPLETAR]» en RESUMEN y pregunta 1                                                                                                                                                                                              | 32 perfiles, 4 activos                                                                                                                                                                                              | evidencias, «Cuentas»                                                   |
| g   | Backend con «4 módulos» (RESUMEN, ARQUITECTURA §3, §5, §6, diagrama, tabla de evidencias; LIMITACIONES L-13; pregunta 27)                                                                                                                           | 7 módulos; faltan archivo, requerimientos, planes y sistema/cuentas (B-34 a B-37) y B-38                                                                                                                            | `backend/src/control_entes/modules/`; `main.py:148-155`; `openapi.json` |
| h1  | **2.6.2 «en uso» y «retiro por decidir»** (RESUMEN, ARQUITECTURA §1 y §6-§7, FUNCIONALIDADES §7, INSTALACION §1, SEGURIDAD §7.2, §7.4 y §12, LIMITACIONES L-16, pregunta 2). Señalado por el coordinador y comprobado por el validador en el código | La 2.6.2 está **retirada desde el 20-nov-2026**: la raíz redirige a `/v3/`, conserva los enlaces `#access_token`, la salida `?version=2` venció el 5-dic-2026; su código sigue en `src/`. La 3.0 es la única en uso | `src/index.html:5-23`                                                   |
| h2  | Conteo de pruebas del backend de a772665 sin la unión de d4ae415                                                                                                                                                                                    | Se agrega 50 archivos / 575 funciones (CALIDAD §1 y §2, pregunta 28)                                                                                                                                                | `git ls-files backend` + `grep` (comandos de CALIDAD §2)                |
| h3  | «Datos de las 27 tablas» en la restauración (INSTALACION §5)                                                                                                                                                                                        | «(26 en producción, sin `pm_avisos`)»                                                                                                                                                                               | evidencias                                                              |
| h4  | Esfuerzo de L-13 calculado con B-32 y B-33 pendientes                                                                                                                                                                                               | Se deja la estimación original marcada «por reestimar» (el validador no inventa una nueva)                                                                                                                          | —                                                                       |
| h5  | Cifra de agentes (60, 68, 84)                                                                                                                                                                                                                       | En los 9 documentos solo aparece 84 con su fecha (6-dic-2026); 60 y 68 están en documentos anteriores                                                                                                               | `REGISTRO_AGENTES.md:12`                                                |

## 4. Documentos viejos

- `docs/datic/DOCUMENTO_DATIC.md` (5-dic): aviso al inicio y **cinco frases falsas corregidas**, marcadas con «corregido el
  7-dic-2026»: (1) §2.2, Control Interno «reporta avances de cualquier acción» → no reporta avances desde los scripts 39/40
  (`supabase/40_suscribir_y_autovalidacion.sql:339-341`); (2) §2.2, secretario y enlace «crean e importan planes» → solo
  importan; crear planes y hallazgos es de admin y Control Interno (`supabase/39_alinear_permisos_planes.sql:105-111`);
  (3) §7, «el 35 está reservado al cifrado del celular» → el cifrado será el 42; (4) §8.1, «Cuentas: solo por
  invitación» → el registro público está abierto (S-2); (5) §8.3, tres comprobaciones obligatorias → son cuatro, con
  `backend-puerta` (CLAUDE.md, «HECHO (5-dic-2026, 2:39 p. m.)»). El resto del documento no se revisó línea por línea.
- `docs/ARQUITECTURA.md`, `docs/MODELO_DE_DATOS.md` y `docs/SEGURIDAD.md`: solo el aviso al inicio con el documento
  vigente de `docs/datic/`. No se borró nada.
- `docs/backend/PLAN_CONSTRUCCION.md`: B-24 a B-27 (PR #100), B-30 y B-31 (PR #103) y B-32 y B-33 (PR #109) pasan de `[~]` a
  `[x]` con la nota «Validado por otro agente y unido a main». Comprobado con `git log origin/main`: los tres PR están
  unidos (0eca619, de2a8d3, d4ae415) y cada uno tiene su commit «Validación PR #…» (24d1e0b, b997369, 3c2756c).

## 5. Lo que quedó «por verificar» (consolidado)

De producción y de Supabase (requieren lectura en el panel o el conector):

1. Que el **texto** de las políticas y funciones de producción sea igual al del repositorio (AD-15), en especial
   `directorio_validar`, `cargar_historico` y `pm_importar`; ejecución individual de los scripts 27 a 31.
2. Duración del token y de la sesión, mínimo de contraseña y límites de intentos de Supabase Auth.
3. Comportamiento real de la API de Storage con `soportes_read` (S-1 confirmado solo en PGlite).
4. Versión desplegada de cada Edge Function, «Verify JWT» de `gestion-cuentas`, si `avisos-planes` está desplegada;
   versión de Deno.
5. Que el disparador `on_auth_user_created` exista en producción (el conteo de 43 disparadores solo mira `public`).
6. Plan y costo de Supabase de pago; contraseñas filtradas (solo Pro o superior según la documentación de Supabase).

Del repositorio o de pruebas que no se han hecho:

7. Instalación desde cero de los scripts 25 a 44 en un Supabase vacío; Supabase autoalojado; traslado de `auth.users` y
   factores MFA; restauración real de archivos.
8. Prueba de carga (80 usuarios, B-44); `pip-audit`; resultado actual de `pytest` completo del backend (el validador no
   corrió pruebas pesadas; el PR #109 anota «1418 y 600 passed», commit f8067a9).
9. Diagramas Mermaid: revisados a mano, no renderizados.
10. Manuales de `docs/manuales/` frente a la 3.0; texto de la Res. 1000.30.00.24.043 de 2024 y decreto de delegación para
    suscribir; número del decreto de la política de tratamiento de datos (Ley 1581).
11. Regla de protección de `main` vista con cuenta administradora; número de pruebas ejecutadas en las corridas de GitHub.

## 6. Datos que debe completar Erika (lista completa en los 9 documentos)

Búsqueda de «DATO POR COMPLETAR» (incluidas las que ocupan dos líneas) en los 9 documentos, después de las correcciones:

| #   | Documento y línea                | Dato                                                                                        |
| --- | -------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | `RESUMEN_EJECUTIVO.md:18`        | Fechas, participantes y resultados del piloto con Control Interno                           |
| 2   | `PREGUNTAS_FRECUENTES_TI.md:169` | Responsable de soporte y horario acordados con DATIC (pregunta 19)                          |
| 3   | `PREGUNTAS_FRECUENTES_TI.md:201` | Costo del plan de GitHub de la organización y de un servidor propio (o DATIC) (pregunta 23) |
| 4   | `PREGUNTAS_FRECUENTES_TI.md:250` | Nombre y cargo de quien desarrolló, como Erika quiera que figuren (pregunta 29)             |
| 5   | `PREGUNTAS_FRECUENTES_TI.md:263` | Concepto de Jurídica sobre la licencia y la titularidad del código (pregunta 30)            |

(`PREGUNTAS_FRECUENTES_TI.md:10` solo explica la convención.) El dato de cuentas que estaba en `RESUMEN_EJECUTIVO.md` y en
la pregunta 1 ya se completó con la evidencia del 7-dic-2026 (32 perfiles, 4 activos).

## 7. Lo que no hizo este validador

- No consultó Supabase ni corrió pruebas pesadas (`npm test`, `pytest`); los conteos son por búsqueda en el código.
- No revisó línea por línea `DOCUMENTO_DATIC.md` ni los documentos viejos de `docs/` (solo el aviso y las frases pedidas).
- No tocó `docs/presentacion/` (lo trabaja otro agente en otra rama).
