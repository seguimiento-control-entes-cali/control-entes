# Validación del PR #227 · eslint-plugin-boundaries 5.0.1 → 7.4.5 (frontend)

Validador independiente (no hizo el cambio), 18-dic-2026. Rama `deps/boundaries-7`, SHA revisado
`909260d0d94b76a1e8233f8485e2e91759e7e596`, base `origin/main` 2f7f7b9. Worktrees: `pruebas-ramas/validar-227` (PR, v7)
y `pruebas-ramas/validar-227-main` (main, v5), cada uno con `npm ci` propio en `frontend/`.

Versiones instaladas (leídas de `node_modules/*/package.json`): PR = eslint-plugin-boundaries 7.4.5 y
eslint-module-utils 2.14.0; main = 5.0.1 y 2.12.0.

## 1. Tabla de fronteras: main (v5) frente al PR (v7), par por par

Fuente main: `git show origin/main:frontend/eslint.config.js` (bloque `rules:` desde la línea 50). Fuente PR:
`frontend/eslint.config.js:15-27` (`FRONTERAS`) y `:77-80` (se convierte en `policies` con `from`/`allow` por tipo).

| Capa (from) | main v5 `allow` | PR v7 `FRONTERAS` | ¿Igual? |
|---|---|---|---|
| main | app, styles | app, styles | Sí |
| app | app, features, shared, config, datos-entrada, contratos, dominio, styles | idéntica (mismo orden) | Sí |
| features | features, dominio, contratos, shared | idéntica | Sí |
| datos-entrada | contratos, datos-supabase, datos-demo, datos-api, config | idéntica | Sí |
| datos-supabase | datos-supabase, contratos, dominio | idéntica | Sí |
| datos-demo | datos-demo, contratos, dominio | idéntica | Sí |
| datos-api | datos-api, contratos, dominio | idéntica | Sí |
| contratos | contratos, dominio | idéntica | Sí |
| dominio | dominio | idéntica | Sí |
| shared | shared, styles | idéntica | Sí |
| config | config | idéntica | Sí |

11 pares, ninguno con un destino de más ni de menos; `default: 'disallow'` se conserva. `boundaries/elements`
(12 tipos, mismos patrones) sin cambios salvo el comentario; `mode: 'full'` se conserva en `main` y `datos-entrada`.

Afirmación del implementador sobre `partialMatch: false` COMPROBADA: en
`node_modules/@boundaries/elements/dist/index.js:1284` `partialMatch === false` activa el modo carpeta y en `:1288`
el patrón efectivo pasa a ser `${pattern}/**/*`, que no casa con un archivo suelto como `src/main.tsx`.

Mensaje de la regla: la plantilla `{{from.element.types.[0]}}` se muestra bien (salida real en §2).

## 2. Mutaciones propias (26 casos, `ESLint.lintText`, sin crear archivos)

Programa del validador en la carpeta temporal (`mutaciones-227.mjs`), ejecutado con el ESLint y la configuración de
cada worktree. Salida real (solo reglas `boundaries/*`):

| Caso | main v5 | PR v7 |
|---|---|---|
| V01 import dinámico features→datos-supabase | **sin error** | boundaries/dependencies |
| V02 `export * from` dominio→features | **sin error** | boundaries/dependencies |
| V03 `export { default } from` contratos→datos-demo | **sin error** | boundaries/dependencies |
| V04 `require()` contratos→datos-demo | **sin error** | boundaries/dependencies |
| V05 `?url` dominio→features (archivo real en src) | **sin error** | boundaries/dependencies |
| V06 `?raw` config→dominio (archivo real en src) | **sin error** | boundaries/dependencies |
| V07 shared→app | element-types | dependencies |
| V08 config→dominio | element-types | dependencies |
| V09 datos-api→datos-supabase | element-types | dependencies |
| V10 main→dominio | element-types | dependencies |
| V11 datos-entrada→dominio | element-types | dependencies |
| V12 `import type` features→app | element-types | dependencies |
| V13 `?worker` (consulta no atendida) features→datos-supabase | **sin error** | no-unknown-dependencies |
| V14 `?url&inline` dominio→features | **sin error** | no-unknown-dependencies |
| V15 `?raw` inexistente dentro de src | sin error | no-unknown-dependencies |
| V16 `?url` a una carpeta | sin error | no-unknown-dependencies |
| V17 ruta inexistente sin consulta | sin error | no-unknown-dependencies |
| V18 `?url` que sale de src y vuelve a entrar (`../../src/features/…`) | **sin error** | boundaries/dependencies |
| V19 datos-demo→datos-supabase | element-types | dependencies |
| V20 styles importa dominio (styles no tiene política) | element-types | dependencies |
| P01 app→features (permitido) | sin error | sin error |
| P02 features→dominio (permitido) | sin error | sin error |
| P03 `?url` a `vendor/` fuera de src (permitido) | sin error | sin error |
| P04 paquete externo `react` desde dominio | sin error | sin error |
| P05 datos-entrada→datos-api (permitido) | sin error | sin error |
| P06 shared→styles (permitido) | sin error | sin error |

Mensajes reales del PR v7:
`boundaries/dependencies: La capa "shared" no puede importar de "app" (docs/migracion/README.md §7.1)`;
`boundaries/dependencies: La capa "features" no puede importar de "datos-supabase" (…)`;
`boundaries/no-unknown-dependencies: Dependencies to unknown elements and files are not allowed`.

Conclusión: todo lo que v5 marcaba, v7 lo sigue marcando; los 6 permitidos siguen permitidos; y v7 además cierra
huecos que v5 tenía (import dinámico, `export … from`, `require`, `?url`/`?raw` hacia archivos de `src/`). Por eso la
frase del implementador «15/15 casos iguales v5 vs v7» vale para sus casos, pero no en general: la 7 es MÁS estricta,
nunca más laxa. `npm run lint` completo del PR sale sin errores (§4), así que ningún archivo actual usaba esos huecos.

## 3. Resolvedor nuevo `frontend/scripts/eslint-resolver-vite-consulta.cjs`

Código leído completo (23 líneas). Solo atiende `^(\.{1,2}\/[^?]+)\?(url|inline|raw)$` (`:14`); resuelve la ruta
relativa al archivo y responde `found: true` solo si existe y es archivo (`:18-23`); todo lo demás `found: false`.
Va DESPUÉS del resolvedor `node` (`frontend/eslint.config.js:41-44`), así que no cambia ninguna importación que `node`
ya resolvía (orden de `fullResolve` en `node_modules/eslint-module-utils/resolve.js:199-210`: el primero que encuentra
gana). La ruta `./scripts/…` se busca desde la carpeta del `package.json` del archivo analizado (`resolve.js:94-103`),
no desde la carpeta de trabajo: funciona igual si ESLint se llama desde otra carpeta.

- No oculta errores: inexistente (V15), carpeta (V16), consulta no atendida (V13) o combinada (V14) quedan sin resolver
  y v7 las marca como desconocidas (falla cerrada).
- No abre hueco: un `?url` hacia un archivo de `src/` se clasifica por su capa real (V05, V06, V18; `path.resolve`
  normaliza `../../src/...`). Un `?url` hacia fuera de `src/` queda fuera de `boundaries/include`, igual que una
  importación normal fuera de `src/` (P03).
- No hay alias de rutas en el proyecto (`grep paths|alias` en `tsconfig*.json` y `vite.config.ts`: sin resultados).
- Usos reales en el código (8, `grep`): `Exportar.tsx:19`, `Formulacion.tsx:39`, `leer-plan.ts:5-6`,
  `datos/demo/index.ts:125` y 3 pruebas; todos apuntan a `plantillas/` o `vendor/`.

## 4. Comandos (salidas reales, worktree del PR, SHA 909260d)

Frontend (`npm ci` limpio; `npm run verificar`):
- `tipos:bd:revisar`: «tipos de la base al día (28 tablas, 3 vistas, 36 funciones)».
- `bd:huella:revisar`: «Huella del esquema al día con los scripts».
- `formato:revisar`: «All matched files use Prettier code style!».
- `tipos` (`tsc -b --noEmit`): sin salida (sin errores).
- `lint` (`eslint .`): sin errores; solo el aviso de la 7 «The 'mode' option in element descriptors is deprecated…»
  (ver H-2). Corrida aparte con `npx eslint .`: EXIT 0.
- `test` dentro de `verificar`: 2 pruebas vencieron por tiempo (30 s) con el equipo cargado (otra búsqueda y otro
  `npm ci` en paralelo): `pruebas/fronteras.test.ts` (primera prueba, 34,4 s) y `src/app/Cruces.test.tsx` (30,1 s).
  Repetido con el equipo libre: **«Test Files 114 passed (114) · Tests 631 passed (631)»** (158 s).
  Tiempo de `fronteras.test.ts` solo: main v5 «4 passed», 24,27 s; PR v7 «6 passed», 25,20 s: la 7 no lo vuelve lento.
- `build`: «precache 21 entries (4149.69 KiB) … files generated dist/sw.js …».
- `npm audit --json`: main y PR iguales, 11 moderadas en los mismos paquetes (typescript-eslint, glob, minimatch,
  terser, vite-plugin-pwa, workbox-build); las dependencias nuevas del PR (`@boundaries/*`, handlebars 4.7.10,
  eslint-module-utils 2.14.0…) no agregan ninguna. Todas las URL nuevas del lock son de registry.npmjs.org.

Raíz (`npm ci` limpio): `formato:revisar` «All matched files use Prettier code style!» EXIT 0; `lint` EXIT 0;
`npm test` EXIT 0, «Todas las pruebas pasaron en UTC y America/Bogota.» (las pruebas con PGlite se omiten en local sin
`CE_PGLITE`; en GitHub corren).

GitHub en 909260d (API de check-runs, 16 corridas): `pruebas` ×2, `frontend (UTC)` ×2, `frontend (America/Bogota)` ×2,
`backend-puerta`, `cambios`, `npm audit (.)`, `npm audit (frontend)`, `pip-audit (backend)`, `gitleaks`, `Trivy`:
success; `publicar`, `contenedor`, `calidad`: skipped (no aplican sin cambios del backend). El SHA final con este
documento se revisa aparte (ver el informe del validador).

## 5. Hallazgos

| Id | Severidad | Hallazgo | Acción |
|---|---|---|---|
| H-1 | Informativo (a favor) | La 5.0.1 NO revisaba import dinámico, `export … from`, `require()` ni `?url`/`?raw` hacia `src/` (V01-V06, V13, V14, V18 sin error en main). La 7 los revisa. La afirmación «15/15 iguales» del implementador es cierta para sus casos, pero la 7 es más estricta, no igual. | Ninguna; el código actual pasa el lint con la 7. |
| H-2 | Bajo | `mode: 'full'` está obsoleto en la 7 (aviso en cada `eslint`); una versión mayor futura lo quitará. La razón para conservarlo está comprobada (§1) y anotada en `frontend/eslint.config.js:46-48`. | Al subir a la 8: revisar si hay un reemplazo para un archivo suelto (p. ej. patrón de archivo). |
| H-3 | Bajo | `frontend/scripts/eslint-resolver-vite-consulta.cjs` no lo cubren `formato:revisar` (patrones de `frontend/package.json:21`) ni ESLint (solo `**/*.{ts,tsx}`); igual que los demás archivos de `frontend/scripts/`. | Ninguna ahora; el archivo es corto y lo cubren las pruebas de `fronteras.test.ts`. |
| H-4 | Bajo | El resolvedor solo atiende `?url`, `?inline` y `?raw` sueltos; `?worker`, `?url&inline` u otras quedan «desconocidas» y el lint falla (falla cerrada, V13-V14). | Si algún día se usan, ampliar la expresión con su prueba. |
| H-5 | Por verificar | El PDF del expediente se generó antes y puede seguir diciendo 5.0.1 hasta su próxima regeneración (el PR actualiza `docs/datic/pdf/ARQUITECTURA.md`). | Regenerar con el próximo PDF. |

Ningún hallazgo debilita una frontera ni bloquea la unión.

## 6. Veredicto

**VALIDADO** (sin correcciones al código del PR). Tabla de fronteras idéntica par por par, 26 mutaciones propias:
todo lo que la 5 marcaba lo marca la 7, lo permitido sigue permitido y la 7 cierra huecos de la 5; el resolvedor no
oculta errores ni abre huecos; formato, tipos, lint, 631 pruebas del frontend, build, y formato/lint/pruebas de la
raíz en verde en local; GitHub en verde en 909260d.
