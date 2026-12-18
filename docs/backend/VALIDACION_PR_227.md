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

## 4. Comandos

(en curso: se completa con las salidas reales)

## 5. Hallazgos

(en curso)

## 6. Veredicto

(en curso)
