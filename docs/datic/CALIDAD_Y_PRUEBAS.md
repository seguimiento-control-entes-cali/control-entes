# Calidad y pruebas · Control de Entes (expediente técnico para DATIC)

- **Para quién:** DATIC, que recibe la aplicación para revisarla y migrarla. **Estado al 16 de diciembre de 2026.**
- **Qué cubre:** qué pruebas automáticas existen en cada capa, cuántas son y cómo se contaron, qué cubren, qué no se ha
  medido (cobertura), las herramientas de calidad, la integración continua en GitHub Actions y los comandos exactos para
  ejecutar cada batería.
- **Cómo se lee:** cada afirmación lleva el archivo de donde se tomó (líneas en el «Anexo: evidencias»). Lo no comprobado
  dice **«por verificar»**.
- **Alcance de las cifras:** las baterías completas no se corrieron para este documento (el equipo de desarrollo tiene poca
  memoria: 5,9 GB). Como evidencia de que pasan se citan las **últimas ejecuciones de GitHub Actions sobre `main`**,
  consultadas en GitHub (§5.3). Los conteos son **conteos de archivos y de casos escritos**
  hechos con `git ls-files` y `grep` (§2), no resultados de una ejecución.

---

## 1. Resumen

| Capa                                                                  | Herramienta                                  | Archivos de prueba           | Casos escritos (conteo por búsqueda)                                 | Corre en GitHub                                                                                              |
| --------------------------------------------------------------------- | -------------------------------------------- | ---------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Raíz: app 2.6.2, base de datos (SQL), funciones del servidor, scripts | Node (`assert`) y PostgreSQL real con PGlite | 40 en la batería             | Cientos por archivo (cada uno cuenta sus «verificaciones»; ver §3.1) | Sí: `pruebas` y los dos `frontend`                                                                           |
| Frontend 3.0 (`frontend/`)                                            | Vitest                                       | 113 | 554 (`it(` / `test(`); **597 pruebas ejecutadas, en verde** | Sí: `frontend (UTC)` y `frontend (America/Bogota)`                                                           |
| Backend (`backend/`)                                                  | pytest                                       | 90 | 1.099 funciones `def test_`; **3.885 pruebas ejecutadas, en verde**, 6 omitidas y 9 fallos esperados marcados                    | Sí: `calidad (UTC)` y `calidad (America/Bogota)`, solo si cambia el backend; puerta `backend-puerta` siempre |
| Recorrido de pantallas 2.6.2                                          | Playwright (Python)                          | 1 (`tests/e2e/recorrido.py`) | Abre todas las vistas por rol                                        | **No** (se corre a mano)                                                                                     |

- **Cobertura (porcentaje de código probado): no medida** en ninguna capa (§4).
- **Lo más fuerte para DATIC:** las reglas de permisos se prueban **en PostgreSQL real, rol por rol**, en cada cambio, y
  cada script de base que cambia permisos trae una prueba que **falla sin la corrección** (por ejemplo el 44:
  `docs/backend/VALIDACION_SCRIPT_44.md`).
- **Lo más débil:** sin cobertura medida, sin recorrido de pantallas en CI para la 3.0.

---

## 2. Cómo se contó

Comandos de conteo (solo lectura), con su resultado al final:

```bash
# Raíz: archivos de prueba
git ls-files tests | grep -E "\.test\.(cjs|mjs)$" | wc -l   # 40
# Frontend: archivos y casos escritos
git ls-files frontend | grep -E "\.test\.(ts|tsx)$" | wc -l   # 113
git ls-files frontend | grep -E "\.test\.(ts|tsx)$" | tr '\n' '\0' \
  | xargs -0 grep -hE "^\s*(it|test)(\.each\([^)]*\))?\(" | wc -l   # 554
# Backend: archivos y funciones de prueba
git ls-files backend | grep -E "test_.*\.py$" | wc -l   # 90
git ls-files backend | grep -E "test_.*\.py$" | tr '\n' '\0' \
  | xargs -0 grep -hE "^\s*(async )?def test_" | wc -l   # 1099
```

Conteo vigente: raíz 40, frontend 113, backend **90 archivos y 1.099 funciones `def test_`**.

**Límites del conteo:** un caso con `it.each` o `@pytest.mark.parametrize` se ejecuta varias veces y aquí cuenta una
sola; un caso escrito en una línea que no empieza por `it(` o `test(` no se cuenta. El número real de ejecuciones es mayor:
el flujo `Backend` de `main` (commit `d0272af`) registra
**3.885 passed, 6 skipped y 9 xfailed**, y `Frontend 3.0`, **597 pruebas en 113 archivos**, en cada zona horaria.

---

## 3. Pruebas por capa

### 3.1 Raíz (`tests/`): app 2.6.2, base de datos y funciones del servidor

- **Cómo corren:** `npm test` construye la 2.6.2 y ejecuta `tests/ejecutar-pruebas.cjs` (`package.json`, script `test`),
  que corre **cada archivo dos veces**, con `TZ=UTC` y con `TZ=America/Bogota` (`tests/ejecutar-pruebas.cjs`), para
  que un cálculo de fechas que dependa de la zona horaria falle en las pruebas y no en producción.
- **PostgreSQL real sin Supabase:** las pruebas de base usan PGlite (PostgreSQL compilado para Node), indicado con la
  variable `CE_PGLITE`; si falta, **se omiten y lo dicen** (`tests/rls.test.mjs`). En GitHub no se omiten:
  el flujo instala PGlite 0.5.15 y fija `CE_PGLITE`. Simulan de Supabase los roles
  `anon`, `authenticated` y `service_role`, `auth.users`, `auth.uid()` y `storage`.
- **La batería son 40 archivos** (`tests/ejecutar-pruebas.cjs`); la tabla muestra los principales, y cada script desde el 39 trae
  además el suyo (`…-NN.test.mjs`):

| Grupo                        | Archivos                                                                                                                                                               | Qué cubren                                                                                                                                                                              |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reglas de negocio 2.6.2      | `reglas.test.cjs`, `planes.test.cjs`, `excel-control.test.cjs`, `dependencias.test.cjs`                                                                                | Semáforo, días hábiles, planes de mejoramiento, lectura de los Excel de control y de planes, reconocimiento de dependencias; usan el código real de `src/js/` (`tests/reglas.test.cjs`) |
| Permisos en la base (PGlite) | `rls.test.mjs`, `permisos-sobrantes.test.mjs`, `rol-nulo-niega.test.mjs`, `rol-aplicacion.test.mjs`, `permisos-planes-39-40.test.mjs`, `prorrogas-escalar-44.test.mjs` | Qué ve y qué puede cambiar cada rol en cada tabla; scripts 26, 36, 37, 39, 40 y 44. Las de los scripts corren la misma batería sobre la base **antes** y **después** del script         |
| Auditoría y datos (PGlite)   | `auditoria-oculta-celular.test.mjs`, `llaves-foraneas.test.mjs`, `medir-p16.test.mjs`, `medir-p20-p22.test.mjs`                                                        | Script 41 (celular oculto y cadena íntegra); scripts 32-34 (llaves e índices); consultas de medición                                                                                    |
| Copias de seguridad          | `respaldo.test.cjs`, `respaldo-con-ids.test.mjs`, `respaldo-diario.test.mjs`, `copia-externa.test.mjs`                                                                 | Formato 3 con decimales exactos, restauración, copia diaria (script 38), copia externa                                                                                                  |
| Instalador y fechas          | `instalador.test.cjs`, `fecha-colombia.test.cjs`                                                                                                                       | `00_instalar_todo.sql` al día con los scripts; fecha de Colombia en la base (script 22)                                                                                                 |
| Funciones del servidor       | `funciones.test.cjs`, `avisos-planes.test.cjs`                                                                                                                         | Orden de las comprobaciones de las funciones Deno; reglas del aviso diario de planes                                                                                                    |
| Operación                    | `mantener-activo.test.mjs`, `detectar-cambios-backend.test.mjs`, `aviso-sentisalud.test.mjs`                                                                           | Consulta diaria; detector del flujo del backend; aviso de traslado de la dirección vieja                                                                                                |

- **Cifras reales de la última corrida registrada** (validación del script 44,
  `docs/backend/VALIDACION_SCRIPT_44.md`): `rls.test.mjs` «173 verificaciones», `permisos-planes-39-40.test.mjs`
  «716 verificaciones OK», `rol-nulo-niega.test.mjs` «130 verificaciones OK», `instalador.test.cjs` «52 verificaciones»,
  `prorrogas-escalar-44.test.mjs` «255 verificaciones OK»; y sobre una base **sin** el 44, la prueba del 44 da 21 fallas
  (demuestra que la prueba detecta el hueco).
- **Fuera de la batería (se corren a mano):** `tests/comparar-zonas-excel.cjs` y `tests/comparar-versiones-xlsx.cjs`
  (comparan con los Excel reales, que no están en el repositorio), `tests/paridad-etl.cjs` y `tests/e2e/recorrido.py`.

### 3.2 Frontend 3.0 (`frontend/`): Vitest

- **Configuración:** Vitest incluye `src/**/*.test.{ts,tsx}` y `pruebas/**/*.test.ts`, entorno `node`
  (`frontend/vite.config.ts`).
- **113 archivos:** 56 en `frontend/pruebas/` y 57 junto al código en `frontend/src/`.
- **Qué cubren (por nombre de archivo en `frontend/pruebas/`):** paridad con la 2.x (`paridad-*`, 22 archivos: misma salida
  que la 2.6.2 para las mismas entradas), capa de datos (`datos-*`), planes, Excel, respaldos, permisos de planes (39),
  modo sin conexión (`pwa.test.ts`), fronteras entre capas (`fronteras.test.ts`), auditoría, tipos y arranque.
- **Contra la base:** las pruebas de Vitest **no** usan PostgreSQL (búsqueda de `pglite` en `frontend/pruebas` y
  `frontend/src`: solo aparece en el archivo de tipos generado). PGlite lo usan los scripts `frontend/scripts/tipos-bd.mjs` y
  `frontend/scripts/huella-bd.mjs`, que instalan los scripts de la base para comprobar que los tipos y la huella del esquema
  están al día (`npm run verificar`). Por ejemplo, `frontend/pruebas/permisos-planes-39-40.test.ts` prueba los textos y
  las reglas de la 3.0 y de la demo, con datos ficticios y sin Supabase.

### 3.3 Backend (`backend/`): pytest

| Carpeta                     | Archivos | Funciones `def test_` | Qué cubren                                                                                                                                                                                                                                                                |
| --------------------------- | -------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/tests/unit` | 42 | 634 | Configuración y rechazo de claves secretas, CORS, errores RFC 9457, registro sin datos sensibles, verificación del token (JWKS, firmas, HTTP), sesión, límite de frecuencia, **candados del código y del SQL** (`test_candados_sql.py`, `test_candados_codigo.py`), capas |
| `backend/tests/contrato` | 16 | 120 | `openapi.json`, `/salud`, contratos de catálogos y directorio                                                                                                                                                                                                             |
| `backend/tests/permisos`    | 3        | 24                    | Matriz ruta × rol esperada; negar por defecto toda ruta sin regla; guardia de conexiones                                                                                                                                                                                  |
| `backend/tests/integracion` | 28 | 315 | Contra PostgreSQL 17 real: RLS aplicada a través del backend, rol `ce_app`, token a base, auditoría, catálogos, directorio, identidad, SQL en ejecución                                                                                                                   |

- Las de integración necesitan una base: sin `CE_PG_ADMIN_URL` se omiten; con `CE_EXIGIR_BD=1` (lo pone GitHub) la falta de
  base es un error y no una omisión (`backend/tests/integracion/conftest.py`; `backend/README.md`).
- `pytest` corre con `--strict-markers --strict-config` (`backend/pyproject.toml`).
- **Candados del SQL:** una prueba lee el árbol sintáctico de todo `src/control_entes` y falla si alguien arma SQL con texto
  (f-strings, `+`, `%`, `.format()`), si el primer argumento de una consulta no es un texto literal o constante, o si el
  cambio de identidad (`set role`, `set_config`, `request.jwt`, `pm.interno`) aparece fuera de `core/contexto_bd.py`
  (`backend/tests/unit/test_candados_sql.py`).

### 3.4 Recorrido de pantallas (E2E)

- `tests/e2e/recorrido.py` (Playwright): para cada rol abre todas las vistas permitidas de la **2.6.2** y pulsa cada botón,
  registrando errores de JavaScript (`tests/e2e/recorrido.py`). Se corre a mano; **no está en GitHub Actions**
  (búsqueda de `e2e`/`playwright` en `.github/workflows`: sin resultados). **Para la 3.0: no implementado** (hallazgo
  AD-20).

---

## 4. Cobertura: no medida

- **Estado:** no hay medición de cobertura en ninguna capa. Búsqueda de `coverage`, `--cov`, `pytest-cov` y `c8` en
  `frontend/vite.config.ts`, `frontend/package.json`, `backend/pyproject.toml`, `package.json` y `.github/workflows`: sin
  resultados (también `docs/datic/AUDITORIA_COMPLETA_7DIC.md`).
- **Cómo medirla (propuesta; instalar estas herramientas requiere la aprobación de la responsable):**
  - Frontend: agregar `@vitest/coverage-v8` a las dependencias de desarrollo y correr `npx vitest run --coverage` en
    `frontend/`.
  - Backend: agregar `pytest-cov` al grupo de desarrollo de `pyproject.toml` y correr
    `uv run pytest --cov=control_entes --cov-report=term-missing` (con base y `CE_EXIGIR_BD=1` para incluir integración).
  - Raíz: `npx c8 node tests/ejecutar-pruebas.cjs` (mide el JavaScript que ejecutan las pruebas; no mide el SQL).
  - SQL: la cobertura de funciones y políticas no se mide con esas herramientas; lo que hay es la prueba antes/después de
    cada script y la matriz de permisos.
  - Publicarla en CI primero como informativa (sin umbral), y fijar un umbral cuando se conozca el punto de partida.

---

## 5. Integración continua (GitHub Actions)

### 5.1 Flujos

| Flujo                                                                                                                           | Cuándo corre                                                        | Qué hace                                                                                                                                                                                                                                                                                                                         | Fuente                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `Pruebas` (trabajo `pruebas`)                                                                                                   | Cada envío y cada solicitud de cambios                              | Instala dependencias y PGlite; formato (Prettier), ESLint, `npm test` (las dos zonas) y construcción de todas las variantes                                                                                                                                                                                                      | `.github/workflows/pruebas.yml`                                                              |
| `Frontend 3.0` (trabajos `frontend (UTC)` y `frontend (America/Bogota)`)                                                        | Cada envío y cada solicitud de cambios                              | `npm run verificar` en `frontend/` y, además, las pruebas de la 2.x                                                                                                                                                                                                                                                              | `.github/workflows/frontend.yml`                                                             |
| `Backend` (`cambios`, `calidad` ×2, `contenedor`, `publicar`, `backend-puerta`)                                                 | Toda solicitud de cambios y todo envío a `main`                     | Si cambió el backend (o lo que sus pruebas leen): ruff, formato, mypy estricto, import-linter, pytest con PostgreSQL 17 fijado por huella, `openapi.json` al día; construye el contenedor y comprueba que no corre como administrador; publica en `ghcr.io` solo en `main`. `backend-puerta` corre siempre y resume el resultado | `.github/workflows/backend.yml`                                                              |
| `Publicar en GitHub Pages`                                                                                                      | Solo a mano                                                         | Publica la app                                                                                                                                                                                                                                                                                                                   | `.github/workflows/publicar.yml`                                                             |
| `Mantener activo`                                                                                                               | Dos veces al día y a mano                                           | Consulta diaria para que el proyecto gratuito de Supabase no se pause                                                                                                                                                                                                                                                            | `.github/workflows/mantener-activo.yml`                                                      |
| `Copia externa cifrada`                                                                                                         | Lunes 7:00 a. m. de Colombia y a mano                               | Copia cifrada fuera de Supabase                                                                                                                                                                                                                                                                                                  | `.github/workflows/copia-externa.yml`                                                        |
| `Secretos` (trabajo `gitleaks`)                                                                                                 | Cada PR, cada envío a `main`, lunes 7:00 a. m. de Colombia y a mano | gitleaks 8.30.1 (binario con SHA-256 fijado) sobre el historial completo de todas las ramas, con `--redact`; excepciones documentadas en `.gitleaks.toml` y `.gitleaksignore`                                                                                                                                                    | `.github/workflows/secretos.yml`                                                             |
| `Backend · paridad de los dos caminos` | Solicitudes que cambian el backend, la base o la capa de datos, y a mano | Compara la 3.0 directa a Supabase con la 3.0 por el backend sobre bases gemelas desechables | `.github/workflows/backend-paridad.yml` |
| `Backend · prueba real` y `Backend · prueba de carga` | Solo a mano | Seis pruebas de conexión contra `control-entes-prueba`; medición con 80, 150 y 240 usuarios | `.github/workflows/backend-prueba-real.yml`; `.github/workflows/backend-carga.yml` |
| `Vulnerabilidades` (`npm audit (.)`, `npm audit (frontend)`, `pip-audit (backend)`, `Trivy (repositorio e imagen del backend)`) | Cada PR, cada envío a `main`, lunes 7:00 a. m. de Colombia y a mano | `npm audit` con dependencias de desarrollo, `pip-audit` de `backend/uv.lock` y Trivy 0.77.0 sobre el repositorio y la imagen del backend; fallan con altas o críticas que tengan arreglo (en Python, con cualquiera que tenga arreglo)                                                                                           | `.github/workflows/vulnerabilidades.yml`; política en `scripts/revisar-vulnerabilidades.mjs` |

- **Permisos mínimos:** `backend.yml` declara `permissions: contents: read` y solo el trabajo `publicar` escribe paquetes
  (`.github/workflows/backend.yml`). `pruebas.yml` y `frontend.yml` **no declaran `permissions`**
  (hallazgo F-4).
- **Acciones fijadas por huella:** sí en `backend.yml` (por ejemplo `actions/checkout@11d5960…`); **no** en
  `pruebas.yml`, `frontend.yml`, `publicar.yml` y `copia-externa.yml`, que usan etiquetas como
  `@v4` (hallazgo F-3).

### 5.2 Comprobaciones obligatorias para unir a `main`

La protección de `main` (consulta autenticada a `GET /repos/…/branches/main/protection/required_status_checks`) exige
cuatro comprobaciones, con la rama al día (`strict: true`): **`pruebas`**, **`frontend (UTC)`**,
**`frontend (America/Bogota)`** y **`backend-puerta`**.

- `backend-puerta` corre siempre y no bloquea los PR que no tocan el backend: el trabajo `cambios`
  (`scripts/detectar-cambios-backend.mjs`) decide si se tocó `backend/**` o lo que sus pruebas leen; si no, `calidad`,
  `contenedor` y `publicar` se omiten y la puerta pasa; si sí, exige que terminen en éxito
  (`.github/workflows/backend.yml`, trabajo `backend-puerta`).
- `Secretos` y `Vulnerabilidades` todavía no son obligatorias. Corren en todos los PR sin filtro de rutas, así que pueden
  volverse obligatorias sin dejar PR «pendientes»; la decisión se toma con DATIC.
- Por decisión de la responsable, mientras se desarrolla no se exige aprobación humana y los administradores pueden
  saltarse las reglas; se corrige al final (hallazgo F-2).

### 5.3 Última corrida verde en `main` (evidencia de GitHub, no ejecutada aquí)

Consultada en la API pública de GitHub, `GET /repos/seguimiento-control-entes-cali/control-entes/commits/<sha>/check-runs`,
el 7-dic-2026:

| Comprobación                                                                 | Resultado                                                                          | Terminó (UTC)       |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------- |
| `pruebas`                                                                    | success                                                                            | 2026-12-07 06:52:29 |
| `frontend (UTC)`                                                             | success                                                                            | 2026-12-07 06:50:51 |
| `frontend (America/Bogota)`                                                  | success                                                                            | 2026-12-07 06:50:34 |
| `backend-puerta`                                                             | success (sin cambios en el backend: `calidad`, `contenedor` y `publicar` omitidos) | 2026-12-07 06:49:09 |
| Último cambio que tocó `backend/` o `supabase/` (script 44): `calidad (UTC)` | success                                                                            | 2026-12-07 06:48:01 |
| ídem: `calidad (America/Bogota)`                                             | success                                                                            | 2026-12-07 06:48:58 |
| ídem: `contenedor`                                                           | success                                                                            | 2026-12-07 06:49:29 |
| ídem: `publicar` (imagen en `ghcr.io`)                                       | success                                                                            | 2026-12-07 06:49:52 |

Ejecuciones: `actions/runs/47766750457` (Pruebas), `47766750410` (Frontend) y `47766750445` (Backend) para el último
envío; `47766387900` (Backend) para el último cambio de backend, en
`https://github.com/seguimiento-control-entes-cali/control-entes/`. El número de pruebas de cada ejecución está en sus
registros, que piden iniciar sesión: **por verificar** en esos enlaces.

---

## 6. Herramientas de calidad

| Herramienta                       | Dónde                   | Qué exige                                                                                                                                                                 | Fuente                                                                      |
| --------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| ESLint (2.6.2)                    | Raíz                    | `eslint:recommended` más `no-undef`, `no-dupe-keys`, `no-unreachable`, etc., sobre la app ya unida                                                                        | `.eslintrc.json`; script `lint` de `package.json`                           |
| ESLint (3.0)                      | `frontend/`             | `typescript-eslint`, `react-hooks`, `boundaries` (fronteras entre capas), `no-explicit-any` como error, importaciones y globales restringidos                             | `frontend/eslint.config.js`                                                 |
| Prettier                          | Raíz y `frontend/`      | Formato único (ancho 110, comillas simples)                                                                                                                               | `.prettierrc.json`; scripts `formato:revisar`                               |
| TypeScript estricto               | `frontend/`             | `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`                                                                | `frontend/tsconfig.app.json`                                                |
| Tipos de la base                  | `frontend/`             | Los tipos generados de la base y la huella del esquema deben estar al día con los scripts                                                                                 | scripts `tipos:bd:revisar` y `bd:huella:revisar` de `frontend/package.json` |
| ruff (lint y formato)             | `backend/`              | Reglas E, F, W, I, UP, B, SIM, ASYNC, RUF, **S (seguridad)**, C4, PT, PIE, T20                                                                                            | `backend/pyproject.toml`                                                    |
| mypy estricto                     | `backend/`              | `strict = true`                                                                                                                                                           | `backend/pyproject.toml`                                                    |
| import-linter                     | `backend/`              | 4 contratos: capas `api > aplicacion \| infraestructura > dominio`; dominio sin web ni base; dominio y shared sin core; core sin módulos de negocio                       | `backend/pyproject.toml`                                                    |
| Candados SQL y de código          | `backend/`              | Ver §3.3                                                                                                                                                                  | `backend/tests/unit/test_candados_sql.py`                                   |
| `npm audit` / `pip-audit` / Trivy | CI (`Vulnerabilidades`) | Sin vulnerabilidades altas o críticas con arreglo en JavaScript (con dependencias de desarrollo) ni en la imagen y el repositorio (Trivy); en Python, ninguna con arreglo | `.github/workflows/vulnerabilidades.yml`; `docs/datic/SEGURIDAD.md` §8      |
| gitleaks                          | CI (`Secretos`)         | Ningún secreto en el historial completo de todas las ramas, salvo las excepciones documentadas                                                                            | `.github/workflows/secretos.yml`; `.gitleaks.toml`; `.gitleaksignore`       |
| Dependabot                        | GitHub                  | PR semanales con versiones nuevas para npm, uv, Docker y acciones                                                                                                         | `.github/dependabot.yml`                                                    |
| Detección de código muerto        | —                       | **No implementada** (`noUnusedLocals` cubre variables, no archivos)                                                                                                       | `docs/datic/AUDITORIA_COMPLETA_7DIC.md`                                     |
| Accesibilidad automática          | —                       | **No implementada**                                                                                                                                                       | `docs/datic/AUDITORIA_COMPLETA_7DIC.md`                                     |

---

## 7. Cómo ejecutar cada batería

Requisitos: Node 22 (el de GitHub, `.github/workflows/pruebas.yml`); para el backend, `uv` y Python 3.12
(`backend/pyproject.toml`). **Ninguna prueba usa Supabase ni datos reales.**

### 7.1 Raíz (2.6.2 y base de datos)

```bash
npm install                    # herramientas de desarrollo
npm run formato:revisar        # Prettier
npm run lint                   # ESLint sobre la app unida
npm test                       # construye y corre tests/ejecutar-pruebas.cjs en UTC y America/Bogota
# Para que las pruebas de base NO se omitan, indicar una carpeta con PGlite 0.5.15 instalado:
CE_PGLITE="/ruta/a/carpeta-con-pglite" npm test
CE_PGLITE="/ruta/a/carpeta-con-pglite" node tests/rls.test.mjs     # una sola prueba
```

(Comandos: `package.json`, sección `scripts`; PGlite: `.github/workflows/pruebas.yml`.)

### 7.2 Frontend 3.0

```bash
cd frontend
npm ci
npm run verificar     # tipos de la base, huella del esquema, formato, tipos, lint, pruebas y construcción
npm test              # solo Vitest (vitest run)
```

(`frontend/package.json`: `verificar` = `tipos:bd:revisar` → `bd:huella:revisar` → `formato:revisar` → `tipos` → `lint` →
`test` → `build`.)

### 7.3 Backend

```bash
cd backend
uv sync --locked
uv run ruff check && uv run ruff format --check
uv run mypy
uv run lint-imports
uv run pytest                                                   # sin base, las de integración se omiten
CE_PG_ADMIN_URL=postgresql://postgres@127.0.0.1:54329/postgres CE_EXIGIR_BD=1 uv run pytest   # con PostgreSQL 17 local
uv run python -m control_entes.herramientas.openapi --revisar
```

(`backend/README.md`; los mismos pasos en `.github/workflows/backend.yml`.)

### 7.4 Recorrido de pantallas (2.6.2, a mano)

```bash
node scripts/build.mjs --variante demo --pruebas --salida build/e2e/index.html
python tests/e2e/recorrido.py build/e2e/index.html
```

(`tests/e2e/recorrido.py`; requiere `playwright` instalado aparte.)

---

## 8. Debilidades que deben volverse tareas

| Debilidad                                                                                                                 | Gravedad                       | Propuesta                                                  |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------- |
| Cobertura no medida                                                                                                       | Media                          | §4; empezar informativa en CI                              |
| Sin recorrido de pantallas para la 3.0 ni en CI                                                                           | Media                          | Llevar `recorrido.py` a CI y crear uno para la 3.0 (AD-20) |
| `Secretos` y `Vulnerabilidades` aún no son comprobaciones obligatorias de `main`                                          | Baja                           | Hacerlas obligatorias tras acordarlo con DATIC             |
| Moderadas en herramientas de desarrollo con arreglo de cambio mayor (`eslint` 10, `vite-plugin-pwa`, `typescript-eslint`) | Baja                           | Actualizar en una tarea aparte, con todas las pruebas      |
| `pruebas.yml` y `frontend.yml` sin `permissions` y con acciones por etiqueta                                              | Media                          | Igualar a `backend.yml` (F-3, F-4)                         |
| Pruebas manuales fuera de la batería (Excel reales, ETL)                                                                  | Baja                           | Documentar cuándo repetirlas                               |
| Protección de `main` sin aprobación humana                                                                                | Media (decidido así por ahora) | Exigir aprobación al terminar el desarrollo (F-2)          |

## 9. Por verificar

1. Número de pruebas ejecutadas en las corridas de GitHub de §5.3 (registros con inicio de sesión).
2. Que Dependabot lea el `backend/uv.lock` (se confirma con su primer PR de `uv`).
3. Que la demo de la 3.0 aplique exactamente las mismas reglas que la base en todos los casos (se prueba por muestras).
4. Resultado actual de `pytest` completo del backend (la última cifra escrita es de una ronda anterior).
