# Validación del PR #261 · jsdom 26.1.0 → 27.4.0 (aviso GHSA-wp8c-jm64-5g84)

- Fecha: 26-dic-2026. Validador: agente distinto del implementador (Opus).
- Rama: `fix/npm-audit-jsdom-26dic`, commits revisados a70e396 y c58bad8, contra main 933db68.
- Carpetas de trabajo: `pruebas-ramas/validar-261` (rama) y `pruebas-ramas/validar-261-main` (main), cada una con su
  `npm ci`. Equipo: Node v24.22.1, npm 11.19.1.

## Veredicto

**VALIDADO CON CORRECCIONES.** El cambio de versión hace lo que dice y cierra el aviso. Pero con jsdom 27 una prueba del
frontend fallaba siempre en el portátil al correr la batería completa (pasaba de los 30 s de límite). Se corrigió con un
límite propio para esa prueba (commit de esta validación). Con eso el PR queda listo para unir cuando GitHub termine en
verde sobre el commit nuevo.

## 1. Qué cambia (diff contra main)

`git diff --stat origin/main...origin/fix/npm-audit-jsdom-26dic`: solo 3 archivos:
`docs/datic/REGISTRO_AGENTES.md` (1 fila), `frontend/package-lock.json` y `frontend/package.json` (1 línea:
`"jsdom": "26.1.0"` → `"27.4.0"`, en `devDependencies`, versión exacta).

Comparación entrada por entrada del lock (programa propio sobre `packages` de los dos lock):

- 36 entradas distintas. Todas tienen `dev: true` (la lista de las que no son de desarrollo salió vacía: `no-dev: []`).
- La raíz del lock solo cambia en `devDependencies.jsdom`; `dependencies` es igual (`root deps igual: true`).
- Suben: jsdom 27.4.0, parse5 7.3.0 → 8.1.1 (ya no queda ningún parse5 viejo), cssstyle 5.3.7, whatwg-url 15.1.0,
  tough-cookie 6.1.1, entities 9.0.0, y otras de la familia @csstools/@asamuzakjp. Salen: nwsapi, rrweb-cssom,
  whatwg-encoding, iconv-lite, safer-buffer. Entran: @acemir/cssom, @asamuzakjp/dom-selector, @asamuzakjp/nwsapi,
  css-tree, mdn-data, bidi-js, @exodus/bytes y otras. Ninguna llega al navegador (ver punto 5).

## 2. Vulnerabilidades (como en `.github/workflows/vulnerabilidades.yml:39-45`)

`npm audit --package-lock-only --json` + `node scripts/revisar-vulnerabilidades.mjs npm …`:

| Carpeta | Resultado |
|---|---|
| raíz (rama) | «Sin vulnerabilidades corregibles que bloqueen (npm); avisos: 0.» salida 0 |
| frontend (rama) | «Sin vulnerabilidades corregibles que bloqueen (npm); avisos: 11.» salida 0 |
| frontend (main, para comparar) | «BLOQUEA: jsdom (high…) 20.0.0 - 27.0.0», «BLOQUEA: parse5 (high…) 7.0.0 - 8.1.0», salida 1 |

Los 11 avisos moderados (typescript-eslint, glob, minimatch, terser, vite-plugin-pwa, workbox-build) son exactamente los
mismos en main: no los trae este PR y no bloquean según la política.

## 3. Compatibilidad

- jsdom 27.4.0 pide Node `^20.19.0 || ^22.12.0 || >=24.0.0` (lock). Todos los flujos usan `node-version: 22`
  (p. ej. `.github/workflows/frontend.yml:21`), que instala la última 22.x; el equipo usa 24.22.1. Compatible.
- vitest 4.1.12 declara `jsdom: "*"` como dependencia opcional y Node `^20 || ^22 || >=24`: compatible.
- Observación menor (no se cambia aquí): `frontend/package.json:7-9` dice `"node": ">=20"`, más amplio que lo que pide
  jsdom 27 (20.19+, 22.12+). Solo afectaría a quien use una Node 20/22 vieja (npm solo avisa).
- Las pruebas que dependen de jsdom (polyfill de `Blob.arrayBuffer`, p. ej. `frontend/src/app/CargaAlertas.test.tsx:35`)
  lo aplican solo si falta (`if (!('arrayBuffer' in Blob.prototype))`), así que no dependen de la versión.

## 4. Pruebas

Frontend (rama): `formato:revisar` «All matched files use Prettier code style!»; `tipos` salida 0; `lint` salida 0
(solo el aviso conocido de boundaries sobre `mode`).

`vitest run` completo:

| Corrida | Resultado | Tiempo de pruebas |
|---|---|---|
| rama, 1.ª | 1 fallida / 887 pasadas: Cruces «Super administrador…» `Test timed out in 30000ms` | tests 581 s |
| rama, 2.ª | 1 fallida / 887 pasadas: la misma (48.453 ms) | tests 533 s |
| main, 1.ª | 888/888 | tests 362 s |
| main, 2.ª | 888/888 | tests 347 s |
| **rama con la corrección** | **888/888, salida 0** | tests 568 s |

El archivo `Cruces.test.tsx` solo, dos veces en cada lado y en las mismas condiciones: main 10,7 s y 11,0 s de pruebas;
rama 19,1 s y 21,0 s. En la batería completa esa prueba tarda 21,9 s en main y 48,5 s en la rama.

**Causa (medida):** micro-medición propia con 1.503 elementos, misma máquina, dos vueltas:
`getComputedStyle` 2.308 / 2.000 ms con jsdom 26.1.0 y 4.426 / 4.318 ms con 27.4.0 (≈2 veces más lento);
`querySelectorAll` y `matches` quedan parecidos. Testing Library usa `getComputedStyle` en cada `getByRole` para saber si
un elemento está oculto, y esta prueba hace muchos sobre una matriz grande. Sumando todos los archivos, la batería del
frontend pasó de 347 s a 532 s (+53 %) en el portátil. Los archivos que más crecen: Cruces 24 → 51 s,
PlanesDependencia 26 → 46 s, Cuentas 10 → 17 s. Ninguna otra prueba con jsdom pasa de 15 s.

En GitHub la prueba pasó (máquinas más rápidas), pero el trabajo `frontend` también tarda más: 185 s y 156 s en main
(933db68) frente a 223 s y 223 s en c58bad8.

**Corrección hecha:** `frontend/src/app/Cruces.test.tsx` le pone a esa prueba un límite propio de 120 s, con un
comentario que explica por qué. En el repositorio ya hay un caso igual
(`frontend/src/datos/demo/excel-descarga-validacion.test.ts:95`, `}, 120_000);`). No se cambió ninguna comprobación
de la prueba. Otras salidas, como `defaultHidden` de Testing Library, harían las consultas más rápidas pero cambiarían lo
que se comprueba, así que se descartaron.

Raíz (2.x): `npm run -s formato:revisar` «All matched files use Prettier code style!»; `npm run -s lint` salida 0;
`npm test` salida 0, «Todas las pruebas pasaron en UTC y America/Bogota.» (70 pruebas OMITIDAS por falta de PGlite en el
equipo, igual que en ejecuciones anteriores; en GitHub corren).

## 5. Paquete construido de la 3.0

Construido igual que `.github/workflows/publicar.yml:67-86` (variante institucional, valores de `configuracion.json`) en
main y en la rama, con huellas SHA-256 de cada archivo de `dist/`: 35 archivos en cada lado y 34 idénticos. Solo cambia
`sw.js.map`, y la razón está comprobada: sus `sources` apuntan a una carpeta temporal aleatoria
(`…/Temp/eca1abb1…/sw.js`) y su `sourcesContent` lleva la ruta absoluta de cada carpeta de trabajo (`validar-261-main`
frente a `validar-261`). `sw.js` es idéntico. Conclusión: lo que llega al navegador no cambia.

## 6. GitHub

API, `commits/c58bad8/check-runs`: todas `success` (frontend UTC y America/Bogota en las dos ejecuciones, pruebas,
backend-puerta, npm audit `.` y `frontend`, pip-audit, Trivy, gitleaks, cambios); `publicar`, `contenedor` y `calidad`
quedan en `skipped`, que es lo esperado porque no se tocó el backend. PR #261: `open`, `mergeable: true`, `clean`, base
933db68. Falta ver en verde el commit de esta validación.

## 7. Errores buscados y no encontrados

- Ninguna dependencia de producción cambia (punto 1).
- No hay advertencias nuevas de npm audit (punto 2).
- No hay pruebas que dependan del comportamiento propio de jsdom 26: aparte del tiempo, las 888 pasan igual.

## Listo para unir

Sí, cuando GitHub termine en verde sobre el commit de esta validación. Nota para quien mantenga las pruebas: con jsdom 27
la batería del frontend es más lenta. Si otra prueba larga de pantallas se acerca a los 30 s, conviene darle su propio
límite o partirla.
