# Validación del PR #293: npm audit de enero de 2027

- Rama: `fix/npm-audit-enero-2027`, commits f70a901 y eae7f8e (HEAD eae7f8e5665ab45bdb44d78f32dbbd3f33a48366).
- Base: main d1bb48e.
- Validador: agente aparte del implementador, 2-ene-2027. No se unió el PR, no se publicó y no se tocó Supabase.
- **Veredicto: VALIDADO, SIN CORRECCIONES.**

## 1. Qué cambia (`git diff origin/main...HEAD`)

Cambian 3 archivos: `package-lock.json` (3 líneas), `frontend/package-lock.json` (9 líneas) y una fila de
`docs/datic/REGISTRO_AGENTES.md`. `package.json` y `frontend/package.json` no cambian: el diff de esos dos archivos sale vacío.

| Paquete | Dónde | Antes | Después | dev |
|---|---|---|---|---|
| js-yaml | raíz y frontend | 4.3.2 | 4.4.1 | true |
| ws | frontend | 8.23.1 | 8.23.4 | true |
| terser | frontend | 5.51.2 | 5.51.4 | true |

- Los tres son cambios de versión menor o de parche. No hay versiones mayores.
- En el lockfile solo cambian `version`, `resolved` e `integrity` de esas tres entradas. No se agregan ni se quitan paquetes.
- Las `resolved` apuntan a `https://registry.npmjs.org/...`. Las `integrity` son iguales a las que publica el registro
  (`npm view <paquete>@<versión> dist.integrity`, comparadas texto a texto):
  - js-yaml 4.4.1 sha512-svwIS0SE…;
  - ws 8.23.4 sha512-fCvBW950…;
  - terser 5.51.4 sha512-VPi1CkDv….
- Las dependencias que piden las versiones nuevas las cumplen paquetes que ya están en el lockfile, así que no hizo falta agregar ninguno:
  - js-yaml 4.4.1 pide `argparse ^2.0.1` (hay 2.0.1 en los dos lockfiles);
  - terser 5.51.4 pide `acorn ^8.15.0` (hay 8.19.0), `commander ^2.20.0`, `source-map-support ~0.5.20` y `@jridgewell/source-map ^0.3.3`, iguales a las que figuran en su entrada.
  - `npm ci` terminó sin error en la raíz y en frontend/, lo que confirma que el lockfile es coherente.
- Quién los usa, según el lockfile del frontend:
  - js-yaml: `@eslint/eslintrc`;
  - ws: `jsdom`;
  - terser: `vite` y `@rollup/plugin-terser`, que usa workbox para construir el sw.js.
  - Todos son herramientas de desarrollo.
- En el registro sigue habiendo solo URL del registro oficial, más `vendor/npm/xlsx-0.20.3.tgz`, que ya estaba en main.

## 2. npm audit (`--package-lock-only`)

| | main d1bb48e | PR |
|---|---|---|
| raíz | 1 alta (js-yaml) | **0 vulnerabilidades** (`found 0 vulnerabilities`) |
| frontend | 2 altas (js-yaml, ws) y 11 moderadas (una de ellas, terser) | **0 altas, 0 críticas, 10 moderadas** |

`npm audit --audit-level=high` termina con código 0 en las dos carpetas.

Las 10 moderadas que quedan son todas `dev: true`:
- glob 11.1.0 y minimatch 10.2.6 / 9.0.9, que llegan por dos cadenas:
  - workbox-build 7.4.1 → vite-plugin-pwa 2.0.0;
  - @typescript-eslint/* y typescript-eslint.
- npm solo las corrige con `npm audit fix --force`, que instalaría vite-plugin-pwa 1.1.0. npm lo marca como «breaking change»: es un cambio mayor y queda fuera del alcance de este PR.
- Los avisos son GHSA-3g3m-2fjr-6pw4, GHSA-ph72-6qx5-m2gq, GHSA-w4g8-mp59-hhc3, GHSA-g3hv-75wg-m249 y GHSA-c859-jr93-m5j4.

## 3. Comprobaciones de GitHub (API, commit eae7f8e)

- El PR está abierto, con base main, `mergeable: true` y `mergeable_state: clean`.
- Hay 16 check-runs: 13 en `success` y 3 en `skipped` (publicar, contenedor, calidad).
- Los 13 en `success`:
  - backend-puerta;
  - pruebas (×2);
  - frontend (UTC) (×2);
  - frontend (America/Bogota) (×2);
  - npm audit (.);
  - npm audit (frontend);
  - pip-audit (backend);
  - gitleaks;
  - Trivy (repositorio e imagen del backend);
  - cambios.
- Las cuatro comprobaciones obligatorias están en verde: pruebas, frontend (UTC), frontend (America/Bogota) y backend-puerta.

## 4. El paquete publicado no cambia

En este mismo worktree se construyó la 3.0 dos veces:
1. con el lockfile de main (`npm ci`: terser 5.51.2, ws 8.23.1);
2. con el del PR (terser 5.51.4, ws 8.23.4, js-yaml 4.4.1).

En las dos, `npm run build` se corrió en frontend/ y después se sacó el sha256 de los 35 archivos de `dist/`.

- 34 de los 35 archivos salen idénticos, **sw.js incluido** (119aa9d1…).
- Solo cambia `sw.js.map`. Ese archivo cambia también entre dos construcciones con las MISMAS dependencias: al repetir `vite build` con el lockfile del PR dio 1eea59fa… y luego ca5ccdf8….
- El motivo es que guarda la ruta de una carpeta temporal al azar (`sources`: `…/AppData/Local/Temp/<aleatorio>/sw.js`).
- Por eso la diferencia no viene del PR. El mapa es solo de depuración, aunque sí se publica (/v3/sw.js.map responde 200).

## 5. Formato, lint y pruebas en la raíz (con el lockfile del PR instalado)

- `npm run formato:revisar`: «All matched files use Prettier code style!».
- `npm run lint`: código 0.
- `npm test`: código 0. Termina con «Todas las pruebas pasaron en UTC y America/Bogota.», con 0 fallas.
  - Hay 92 líneas «OMITIDA», contando las dos zonas: son las pruebas que necesitan PGlite (`CE_PGLITE` no está indicado en este equipo).
  - Esas pruebas sí corren en GitHub («pruebas», en verde).
- No se corrió la batería completa de vitest del frontend en el portátil, por la carga del equipo. La cubren frontend (UTC) y frontend (America/Bogota) en GitHub, las dos en verde.

## 6. Por verificar

Nada que bloquee. Las 10 moderadas necesitan un cambio mayor (vite-plugin-pwa o typescript-eslint) y van en una tarea aparte.
