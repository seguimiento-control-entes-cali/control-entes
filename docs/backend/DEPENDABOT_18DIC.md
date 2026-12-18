# Revisión de los PR de Dependabot · 18-dic-2026

Analista Dependabot (agente), 18-dic-2026. Solo lectura de GitHub (API) y del código; no se unió ni se cerró ningún PR, no se
publicó, no se tocó Supabase y no se actualizó ninguna rama de Dependabot. Fuente de cada dato: la API de GitHub leída el
18-dic-2026 (`/pulls`, `/commits/{sha}/check-runs`, registros de los jobs), el cuerpo de cada PR (notas de cambios) y el
código de la rama `origin/main` (7001a1c).

## 1. Resumen

Hay 10 PR de Dependabot abiertos: #169, #176 y #200 a #207 (los #173, #174 y #175 están cerrados desde el 17-dic 07:24-07:25 UTC; sus
versiones nuevas son hoy los #202, #204 y #207). Los 10 llevan `mergeable: true` pero `mergeable_state: behind`: la rama está
atrasada respecto a `main` (7001a1c); Dependabot las creó sobre a4f2920 (#200 a #207), 998d938 (#169) y ba5a886 (#176). Para unirlos
hay que pedir a Dependabot `@dependabot rebase` (no se hizo: la regla de esta tarea lo prohíbe). Ninguno de los cuerpos
menciona un aviso de seguridad (son actualizaciones de versión).

| Grupo | PR | Recomendación |
|---|---|---|
| Se pueden unir (verdes) | #201, #203, #205 | Unir uno por uno (tras `@dependabot rebase`) |
| Unir tras un ajuste pequeño (ya hecho en un PR nuevo) | #169 → PR #215, #206 → PR #216, #204 → PR #217 | Unir el PR de reemplazo y cerrar el de Dependabot |
| Esperar o decidir | #176 (config de límites de capas), #207 (PGlite = PostgreSQL 19) | Esperar con tarea propia |
| Cerrar / ignorar | #200 (Python 3.12 → 3.15), #202 (ESLint 8 → 10) | No unir; ver razones |

## 2. Tabla

Comprobaciones = resultado de `check-runs` del último commit del PR (17-dic, sobre su base antigua). «Rojo por X» = causa leída en el registro.

| PR | Paquete | De → a | Dónde | Alcance | Riesgo | Comprobaciones | Recomendación | Por qué |
|---|---|---|---|---|---|---|---|---|
| #201 | actions/upload-artifact | 4 → 7 (mayor, SHA v7.0.2) | `.github/workflows/backend-paridad.yml`, `copia-externa.yml` | Acciones (CI) | Bajo-medio | Todas verdes | **Unir** (tras rebase) | Los pasos usan `name`, `path`, `if-no-files-found`, `retention-days` (backend-paridad.yml:67-72, copia-externa.yml:55-60); la novedad de v7 (`archive: false`) es opcional. v6 pide runner ≥ 2.327.1 (cuerpo del PR) y los 20 `runs-on` son `ubuntu-latest`. Tras unir, lanzar a mano «Copia externa cifrada» (workflow_dispatch): su subida solo corre los lunes y no la probó ningún PR. Observación: en `copia-externa.yml:55` la acción va por etiqueta (`@v4` → `@v7`), no por SHA como en `backend-paridad.yml:67` (ya era así antes del PR) |
| #203 | fastapi | 0.165.0 → 0.168.0 | `backend/uv.lock` (3 líneas) | Backend (publicado: se ejecuta en Render) | Bajo | Todas verdes (calidad UTC/Bogotá con 4064 pruebas, paridad, backend-puerta, contenedor, Trivy, pip-audit) | **Unir** (tras rebase) | Notas 0.166 a 0.168: solo funciones nuevas (dependencias de «lifespan», `@contextmanager`, `Annotated` en `dependencies=`) y una corrección de OpenTelemetry (0.165.2); ningún cambio que rompa. `pyproject.toml:8` pide `fastapi>=0.165.0`, no cambia |
| #205 | ruff | 0.17.6 → 0.17.7 | `backend/uv.lock` (21 líneas) | Backend, solo desarrollo (análisis de código) | Bajo | Todas verdes | **Unir** (tras rebase) | Versión de corrección; no llega a la imagen. Comparte `uv.lock` con #203: unir uno y rebasar el otro |
| #169 | actions/checkout | 4 → 7 (mayor, SHA v7.0.1) | 11 flujos en `.github/workflows/` (no `render-al-dia.yml`, que llegó a `main` después de la base 998d938) | Acciones (CI) | Bajo | **Rojas**: `pruebas` y `frontend (UTC / Bogotá)` por `tests/mantener-activo.test.mjs:160` (exige `# v4`); lo demás verde | **Unir tras ajuste** → PR #215 | Único cambio de v7 con efecto (notas del PR): bloquea el checkout de PR de forks bajo `pull_request_target`/`workflow_run`; el repositorio no usa ninguno (`git grep` en `.github`: 0). El ajuste es de la prueba, no del flujo |
| #206 | astral-sh/uv (imagen) | 0.13.14 → 0.13.17 | `backend/Dockerfile:10` | Backend (imagen que se publica) y CI | Bajo-medio | **Rojas**: `calidad (UTC / Bogotá)` y `backend-puerta` por `backend/tests/unit/test_empaquetado.py:45` (AD-55: `setup-uv` debe usar la versión de la imagen; los 6 flujos tenían 0.13.14); Trivy verde (la imagen se construyó) | **Unir tras ajuste** → PR #216 | Igualar `version:` de `setup-uv` en 6 usos. Por verificar: que setup-uv v10.4.1 instale 0.13.17 (lo muestra el PR #216) |
| #204 | prettier | 3.3.3 → 3.10.3 (7 menores) | `package.json`, `package-lock.json` raíz | Desarrollo (formato de `src/`, la app 2.x retirada) | Bajo | **Rojo**: `pruebas` por `npm run formato:revisar` (5 archivos CSS); lo demás verde | **Unir tras ajuste** → PR #217 | Solo cambia cómo parte líneas en listas CSS separadas por coma; reformatear los 5 archivos (16 líneas) con la misma versión |
| #207 | @electric-sql/pglite | 0.5.15 → 0.6.3 (0.6 = **PostgreSQL 19**) | `frontend/package.json`, lock | Desarrollo (tipos y huella del esquema, pruebas) | Medio (conceptual) | Todas verdes | **Esperar** | Producción es PostgreSQL 17.11 (Supabase, CLAUDE.md); PGlite 0.5.x (motor 18, VALIDACION_SCRIPT_54.md:3) ya se aleja y 0.6.0 sube a 19 (notas del PR: «PostgreSQL 19.0»). Además el flujo raíz instala `@electric-sql/pglite@0.5.15` fijo (`.github/workflows/pruebas.yml:20`): este PR cambiaría solo la parte del frontend y dejaría dos versiones. Las huellas del 49 y las validaciones de scripts se calcularon con 0.5.15 (SCRIPT_49.md:59, :192) |
| #176 | eslint-plugin-boundaries | 5.0.1 → 7.4.5 (2 mayores) | `frontend/package.json`, lock | Desarrollo (reglas de capas del frontend) | Medio | **Rojas**: `frontend (UTC / Bogotá)`: 8 errores `boundaries/no-unknown`; avisos de configuración obsoleta | **Esperar** (tarea propia) | `frontend/eslint.config.js:24-44` usa la sintaxis de la v5 (`mode: 'full'`, `boundaries/no-unknown`, `boundaries/element-types`, `${file.type}`) que la v7 declara obsoleta; los 8 errores son imports a `plantillas/` y `vendor/` (fuera de `src/`, p. ej. `Exportar.tsx:19`, `datos/demo/index.ts:125`, `leer-plan.ts:5-6`) que la v7 trata como «desconocidos». Se arregla con migración de la configuración y de las reglas, no con un parche de una línea; no se pudo ensayar sin instalar el frontend (poca RAM) |
| #202 | eslint | 8.57.0 → 10.17.0 (2 mayores) | `package.json`, lock raíz | Desarrollo (lint de la app 2.x retirada) | Alto para el CI | **Rojo**: `pruebas` — «ESLint couldn't find an eslint.config.* file» | **Cerrar / ignorar la versión mayor** | ESLint 10 ya no lee `.eslintrc.json` (`/.eslintrc.json` es la configuración de la raíz). Migrar a configuración plana exige paquetes nuevos (`@eslint/js`, `globals`) y es para una app (`src/`) retirada desde el 20-nov. El frontend (la 3.0) ya usa ESLint 9.29 con configuración plana (`frontend/eslint.config.js`) y no se afecta |
| #200 | python (imagen base) | 3.12.16-slim → 3.15.3-slim | `backend/Dockerfile` (2 líneas `FROM`) | Backend (publicado) | Alto | **Rojas**: `Trivy` porque `uv sync` falla al construir la imagen («Python 3.15.3 … incompatible with the project's Python requirement: `==3.12.*`»); `calidad (UTC / Bogotá)` porque `test_empaquetado.py:27` exige `python:3.12`; `backend-puerta` porque `calidad` falló | **Cerrar y pedir a Dependabot ignorar la versión mayor** | El proyecto está declarado y probado para Python 3.12 (`backend/pyproject.toml:5` `>=3.12,<3.13`, `:72`; flujos con `python-version: '3.12'`; `uv.lock`). Subir de versión es una decisión de plataforma (con DATIC) que exige reconstruir `uv.lock`, cambiar la prueba y repetir B-44; no es un cambio de Dependabot |

## 3. Detalle de lo leído

- **Lista confirmada** (`GET /pulls?state=open`, 18-dic): #207, #206, #205, #204, #203, #202, #201, #200, #176, #169 (Dependabot) y #168, #152 (de Erika, fuera de esta tarea).
- **#169 (caso conocido).** Registro del job `pruebas`: `AssertionError … The input did not match the regular expression /actions\/checkout@[0-9a-f]{40} # v4/` (`tests/mantener-activo.test.mjs:160`); «2 prueba(s) fallaron» = la misma prueba en UTC y en America/Bogota. Los 614 tests del frontend pasan en ese job (la misma falla aparece en el paso de pruebas de la raíz). La línea 161 (`setup-node … # v4`) fallará igual en cuanto Dependabot suba `setup-node`: el ajuste la generaliza también.
- **#206.** `backend/tests/unit/test_empaquetado.py:45`: «backend-carga.yml: uv distinto al de la imagen · '0.13.14' == '0.13.17'». Los 6 usos de `setup-uv`: `backend-carga.yml:105,162`, `backend-paridad.yml:49`, `backend-prueba-real.yml:66`, `backend.yml:78`, `vulnerabilidades.yml:53`. Aviso del PR: «Cooldown could not be applied because no publication date was available from the registry».
- **#204.** Reproducido en local con prettier 3.10.3 (instalado fuera del repositorio): mismos 5 archivos (`src/css/02-estructura.css`, `04-modal-avisos-ingreso.css`, `07-centro-de-mando.css`, `10-celular.css`, `11-tema-sala-de-control.css`); las diferencias son solo saltos de línea tras `background:` / `background-image:`.
- **#200.** El Dockerfile también depende de `ghcr.io/astral-sh/uv` y de `UV_PYTHON=/usr/local/bin/python`; con 3.15 `uv` se niega a instalar.
- **#207 y las pruebas de la raíz.** `frontend/scripts/huella-bd.mjs:7` y `tipos-bd.mjs:7` importan PGlite del frontend; las pruebas de la raíz usan `CE_PGLITE` (instalado fijo en `.github/workflows/pruebas.yml:19-21`). Por eso un PGlite 0.6 en el frontend no ejercita las pruebas de RLS de la raíz.
- **Conflictos entre PR (ensayo con `git merge-tree`, sin escribir nada):** #203 y #205 (ambos `backend/uv.lock`) se combinan sin conflicto, pero GitHub los marca «behind» y exigirá rebase; #202 y #204 chocan en `package.json` y `package-lock.json` de la raíz (si se une el #217, el #202 queda en conflicto, otro motivo para cerrarlo); #169, #201, #206 y los PR de reemplazo se combinan entre sí sin conflicto.

## 4. PR de reemplazo creados (ramas propias; las ramas de Dependabot no se tocaron)

| PR nuevo | Rama (desde la rama de Dependabot) | Ajuste | Reemplaza a |
|---|---|---|---|
| #215 | `fix/dependabot-169` | `tests/mantener-activo.test.mjs:160-161`: `# v4` → `# v\d+` (sigue exigiendo el SHA completo). `node tests/mantener-activo.test.mjs`: 110 verificaciones correctas. Añadido por el validador: rama puesta al día con `main` y `render-al-dia.yml:28` también con checkout v7.0.1 (más los comentarios de versión de `mantener-activo.yml:16` y `render-al-dia.yml:14`) | #169 |
| #216 | `fix/dependabot-206` | `version: '0.13.17'` en los 6 usos de `setup-uv` y comentario del Dockerfile | #206 |
| #217 | `fix/dependabot-204` | `prettier --write` (3.10.3) en 5 CSS; `prettier --check "src/**/*.{js,css}"` local: «All matched files use Prettier code style!» | #204 |

Estado de comprobaciones de los tres PR nuevos (leídas el 18-dic al cierre de este análisis): ver la sección 5.

## 5. Resultado de las comprobaciones de los PR nuevos

Lectura de `check-runs` el 18-dic-2026 al terminar las ejecuciones (los tres con `mergeable: true`, `mergeable_state: behind`, es decir, atrasados respecto a `main` hasta que se rebasen):

| PR | Comprobaciones en verde | Omitidas | En rojo | Lo que antes fallaba, ahora |
|---|---|---|---|---|
| #215 | 17 | 1 (`publicar`) | 0 | `pruebas` y `frontend (UTC / Bogotá)` en verde |
| #216 | 17 | 1 (`publicar`) | 0 | `calidad (UTC / Bogotá)`, `backend-puerta` y `pruebas` en verde |
| #217 | 13 | 3 (`publicar`, `contenedor`, `calidad`: no corren si no cambia el backend) | 0 | `pruebas` (formato) en verde |

Queda sin validar por otro agente (regla del proyecto: nadie marca su propio trabajo como validado).

## 6. Orden sugerido para unir (cada uno con GitHub en verde y, según las reglas, validado por otro agente)

1. #205 y luego #203 (backend; después de unir el primero, `@dependabot rebase` en el otro).
2. #201 (y lanzar a mano «Copia externa cifrada» para comprobar la subida).
3. #215 (checkout 7), #216 (uv 0.13.17), #217 (prettier); cerrar #169, #206 y #204.
4. Decidir: #207 y #176 esperan; #200 y #202 se cierran con «ignorar versión mayor» (comando de Dependabot `@dependabot ignore this major version`; lo decide quien cierre el PR).

## 7. Por verificar

- Que la v7.0.1 de `checkout` y la v7.0.2 de `upload-artifact` funcionen en las ejecuciones reales de lunes (`copia-externa.yml`) y a diario (`mantener-activo.yml`, `render-al-dia.yml`): los PR solo ejercitan las ejecuciones por `pull_request`.
- Si `setup-uv` v10.4.1 acepta uv 0.13.17 (lo dirá el PR #216).
- Que el digest `sha256:83780471…` de uv 0.13.17 propuesto por Dependabot coincide con el registro ghcr.io (no se consultó a mano; la imagen sí se construyó en Actions en el #206).
- Cuántas versiones de eslint-plugin-boundaries admiten ESLint 9.29 como dependencia par (no se leyó su `package.json`; el frontend instaló y corrió con la 7.4.5 en el #176).
- Los documentos en `docs/` que mencionan «uv 0.13.14» quedarían desactualizados al unir el #216; no se editaron. Lista completa (`git grep "0.13.14"` en `origin/main`, sin contar la auditoría del 16-dic, que es histórica): `docs/datic/ARQUITECTURA.md:190`, `docs/datic/DOCUMENTO_DATIC.md:478`, `docs/datic/INSTALACION_Y_MIGRACION.md:51`, `docs/datic/pdf/ARQUITECTURA.md:102` y `docs/backend/INSTALACION_SERVIDOR.md:56`.
- Las comprobaciones de #201, #203, #205 y #207 se corrieron sobre una base antigua (a4f2920); tras `@dependabot rebase` deben repetirse.

## 8. Validación (validador distinto del autor, 18-dic-2026)

Lectura de la API de GitHub (PR, `check-runs`, registros de los jobs), de las notas de cada PR y del código de `origin/main` 7001a1c.

| PR | Veredicto | Evidencia principal |
|---|---|---|
| #201 | VALIDADO | Solo cambia 2 líneas `uses:`; entradas usadas: `name`, `path`, `if-no-files-found`, `retention-days` (backend-paridad.yml:67-72, copia-externa.yml:55-60); ningún `download-artifact`; SHA `cf430e03…` = etiqueta v7.0.2 de actions/upload-artifact (API); 14 verdes, 3 omitidas (no toca el backend) |
| #203 | VALIDADO | Solo `uv.lock` (3 líneas); el backend no usa dependencias con `@contextmanager` ni de «lifespan» (los `Depends(...)` son `Politica(...)` y `guardia_negar_por_defecto`: core/permisos.py:194-206, main.py:271), así que lo nuevo de 0.166-0.168 no cambia su conducta; usa `iter_route_contexts` de `fastapi.routing` (permisos.py:27, contrato_openapi.py:43, tope_cuerpo.py:29) y la batería pasa: 17 verdes, 1 omitida |
| #205 | VALIDADO | Solo `uv.lock`, ruff 0.17.6 → 0.17.7 (corrección); 17 verdes, 1 omitida |
| #215 | CON CORRECCIONES | La prueba sigue exigiendo SHA de 40 caracteres en todo `uses:` (`tests/mantener-activo.test.mjs:159`) y además `# v\d+`. Mutaciones con node solo esa prueba: `checkout@v7` → falla («acción sin fijar por SHA»); SHA corto `3d3c42e` → falla; SHA completo sin comentario de versión → falla; original → 110 correctas. SHA `3d3c42e5…` = etiqueta v7.0.1 (API). Corrección: `render-al-dia.yml` (llegó a `main` después de la base de Dependabot) quedaba en checkout v4.4.0; rama puesta al día con `main` y actualizado (render-al-dia 46 OK, mantener-activo 110 OK) |
| #216 | VALIDADO | 6 `version:` de `setup-uv` = 0.13.17 y el Dockerfile 0.13.17; no queda «0.13.14» en código ni flujos (solo en 5 documentos, §7); digest `8378047194bd…64fe9` idéntico al del #206; `test_empaquetado.py:45` compara todos los flujos con la imagen; 17 verdes, 1 omitida |
| #217 | VALIDADO | Los 5 CSS, quitando todo espacio y salto de línea, dan la misma huella md5 antes y después: solo cambian saltos de línea tras `background:`/`background-image:` (sin cambio visual); `package-lock.json` solo cambia prettier; 13 verdes, 3 omitidas |
| #219 | CON CORRECCIONES | Citas comprobadas (pyproject.toml:5 y :72, test_empaquetado.py:27 y :45, pruebas.yml:20, eslint.config.js:24-44, Exportar.tsx:19, datos/demo/index.ts:125, leer-plan.ts:5-6, VALIDACION_SCRIPT_54.md:3, SCRIPT_49.md:59 y :192). Corregido: causa exacta de cada rojo del #200, flujos del #169 sin `render-al-dia.yml`, lista completa de documentos con uv 0.13.14 y observación sobre `copia-externa.yml:55`; fila del analista en REGISTRO_AGENTES.md sin la columna «Rama / PR» (completada) |

Recomendaciones de esperar o cerrar: **#207 esperar** bien fundado (notas del PR: «PostgreSQL 19.0»; `pruebas.yml:20` fija 0.5.15; `frontend/package.json:34` 0.5.15). **#176 esperar** bien fundado (registro: «✖ 8 problems (8 errors…)» `boundaries/no-unknown` y aviso de regla renombrada a `no-unknown-dependencies`). **#202 cerrar** bien fundado (registro: «ESLint couldn't find an eslint.config.* file»; la raíz usa `.eslintrc.json`; el frontend tiene su propio ESLint 9.29.0). **#200 cerrar** bien fundado (registro de Trivy: «Python 3.15.3, which is incompatible… `==3.12.*`»; `pyproject.toml:5`).

No se unió ni cerró ningún PR, no se publicó y no se tocó Supabase.
