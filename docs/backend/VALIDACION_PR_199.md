# Validación del PR #199 · Subir `vite` 6.4.5 → 6.4.6 en la 3.0 (AD-63)

Validador independiente (no hizo el cambio), 17-dic-2026. Rama `fix/vite-ad63`, commit revisado `1ddb7d0` sobre `main`
`df48850`. Worktree propio `pruebas-ramas/validar-199`. Node v24.22.1 local (GitHub usa Node 22).

**Veredicto: VALIDADO.** No hubo que corregir nada del cambio; esta rama solo agrega este documento y la fila del
validador en `docs/datic/REGISTRO_AGENTES.md`.

## 1. Alcance del cambio (`git diff origin/main...HEAD`)

- 3 archivos: `docs/datic/REGISTRO_AGENTES.md` (+1 fila del implementador), `frontend/package.json` (línea 49,
  `"vite": "6.4.5"` → `"6.4.6"`) y `frontend/package-lock.json` (4 líneas: la dependencia directa de la raíz y la entrada
  `node_modules/vite`: `version`, `resolved` e `integrity`).
- Ninguna otra dependencia cambia en el lock. Solo hay una entrada `node_modules/vite` (`package-lock.json:8331`).
- `integrity` del lock (`sha512-RtsraAwEG68i…F600A==`) y `resolved` (`https://registry.npmjs.org/vite/-/vite-6.4.6.tgz`)
  iguales a `npm view vite@6.4.6 dist.integrity dist.tarball`.
- Dependencias declaradas por `vite@6.4.6` (`npm view … dependencies`: esbuild ^0.25.0, fdir ^6.4.4, picomatch ^4.0.2,
  postcss ^8.5.3, rollup ^4.34.9, tinyglobby ^0.2.13) = las que el lock de `main` anotaba para 6.4.5: por eso no se
  movió ninguna otra entrada.

## 2. El aviso (API de GitHub, `GET /advisories/GHSA-p4f5-76q4-ffq7`, respuesta 200)

- GHSA-p4f5-76q4-ffq7 = CVE-2026-140097, severidad `critical`, publicado 2026-12-16T17:26:37Z. Título: «Vite:
  Network-exposed development server permits remote code execution».
- Rango afectado para la rama 6: `>= 4.0.0, < 6.4.6`, primera versión corregida `6.4.6` (también 7.3.8, 8.1.7, 8.2.5,
  8.3.7 y `vite-plus` 1.5.1 en otras ramas).
- Impacto según el aviso: solo si el servidor de desarrollo se expone a la red con `--host` o `server.host`.

## 3. ¿El proyecto expone el servidor de desarrollo? (búsqueda g)

- `grep -- "--host|server.host|host:"` en `frontend/package.json`, `frontend/vite.config.*`, `package.json` y
  `vite.config.*`: 0 coincidencias.
- `frontend/vite.config.ts:24`: `server: { fs: { allow: ['..'] } }` (sin `host`). `frontend/package.json:11`:
  `"dev": "vite"` (sin `--host`).
- Conclusión: con la configuración del repositorio el riesgo real era bajo (servidor solo en `localhost`); igual se corrige
  porque la política de `npm audit` lo bloquea y porque alguien podría arrancarlo con `--host`.

## 4. Instalación, calidad y pruebas (salidas reales, carpeta `frontend/`)

| Comprobación | Resultado |
| --- | --- |
| `npm ci` | sin error (aviso de npm local: el `postinstall` de esbuild no se ejecutó por `allowScripts`; la construcción funcionó igual) |
| `npm ls vite` | 5 apariciones, todas `vite@6.4.6` (raíz y `deduped` bajo `@vitejs/plugin-react`, `vite-plugin-pwa`, `vitest` y `@vitest/mocker`) |
| `npm run formato:revisar` | «All matched files use Prettier code style!», código 0 |
| `npm run tipos` | código 0 |
| `npm run lint` | código 0 |
| `npm run tipos:bd:revisar` / `bd:huella:revisar` | «tipos de la base al día (28 tablas, 3 vistas, 36 funciones)» / «Huella del esquema al día con los scripts.» |
| `TZ=America/Bogota npx vitest run` | Test Files 114 passed (114), Tests 629 passed (629), código 0 |
| Política de `npm audit` (como `vulnerabilidades.yml:39-45`: `npm audit --package-lock-only --json` + `node scripts/revisar-vulnerabilidades.mjs npm …`) | «Sin vulnerabilidades corregibles que bloqueen (npm); avisos: 11.», código 0 |

Los 11 avisos que no bloquean son moderados (typescript-eslint, glob, minimatch, terser, vite-plugin-pwa, workbox-build):
existían antes y no son de este PR. Vitest en UTC: no lo repetí localmente; lo cubre `frontend (UTC)` en verde (§7).

## 5. Paquete publicado: 6.4.5 frente a 6.4.6 (comprobación d)

Construcción institucional con las variables de `.github/workflows/publicar.yml:66-85` (`VITE_VARIANTE=institucional`,
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_REMITENTE` y `VITE_BACKEND_URL` leídos de `configuracion.json`),
`npm run build`, y SHA-256 de cada archivo de `frontend/dist`:

- Con 6.4.6 (`1ddb7d0`): 35 archivos. Con 6.4.5 (`package.json` y lock de `origin/main`, `npm ci`, `vite --version` =
  6.4.5): 35 archivos.
- Diferencias: **solo `sw.js.map`** (34 de 35 idénticos, incluidos `index.html`, `sw.js`, `assets/index-epim1Abo.js` y
  `workbox-d8ed3718.js`).
- Segunda construcción con 6.4.6: también difiere de la primera **solo** en `sw.js.map`. Es decir, ese archivo cambia
  entre dos construcciones iguales, no por la versión de vite.
- Contenido: la única clave distinta del mapa es `sources[0]`, la carpeta temporal de workbox-build
  (`…/AppData/Local/Temp/ba7f61d8…/sw.js` frente a `…/Temp/70fdf407…/sw.js`). Se confirma lo que dijo el implementador.

## 6. Mutaciones sobre la política de `npm audit` (comprobación e)

| Mutación | Resultado de la política |
| --- | --- |
| M1: lock completo de `origin/main` (vite 6.4.5) | «BLOQUEA: vite (critical, con arreglo) 4.0.0 - 6.4.5», código 1 |
| M2: solo `packages["node_modules/vite"].version = "6.4.0"` | «BLOQUEA: vite (critical, con arreglo) <=6.4.5», código 1 |
| M3: solo `package.json` a 6.4.5, lock intacto | la política **no** la ve (código 0: `--package-lock-only` lee el lock); pero `npm ci` la rechaza: «EUSAGE … package.json and package-lock.json … in sync», código 1. Como todos los flujos instalan con `npm ci`, el desajuste no pasaría |

Cada mutación se deshizo con `git checkout --`; `git status --short` quedó vacío.

## 7. Comprobaciones de GitHub del commit `1ddb7d0` (API, `check-runs`)

16 ejecuciones, todas `completed`: `success` en backend-puerta, Trivy, npm audit (.), **npm audit (frontend)**, gitleaks,
cambios, pip-audit (backend), pruebas (×2), frontend (UTC) (×2) y frontend (America/Bogota) (×2); `skipped` en publicar,
calidad y contenedor (no tocan el backend ni se publica). PR #199: `open`, `mergeable_state` = `clean`.

## 8. Observaciones (no bloquean; no son de este PR)

- O-1: `sw.js.map` se publica en `/v3/` y trae la ruta de la carpeta temporal de quien construye (en local, el nombre
  corto del usuario de Windows; en GitHub, la del runner). No es un secreto, pero hace que el paquete no sea
  reproducible byte a byte. Por decidir si se deja de publicar el mapa del service worker.
- O-2: el hallazgo AD-63 solo está escrito en la rama `docs/auditoria-datic-16dic` (PR #193, sin unir); en `main` no hay
  más mención que la fila del registro.
