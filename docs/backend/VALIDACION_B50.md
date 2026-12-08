# Validación de B-50 (PR #143): adaptador `datos/api/` e interruptor por módulo

- Fecha: 8-dic-2026. Validador independiente (no hizo el trabajo). Rama `feat/frontend-b50-interruptor`, revisada en
  1edde90 (base `origin/main` 156b004). Worktree propio `pruebas-ramas/val-b50`.
- `git merge-tree` contra `main` 1d27017 (PR #141, #144 y #145 unidos después): **sin conflictos**.

## Veredicto: APROBADO CON CORRECCIONES

Se encontró y corrigió un defecto (H-1) y se reforzó una prueba (H-2). Lo demás se comprobó con las pruebas, con
mutaciones y comparando los paquetes construidos.

## 1. Garantía principal: sin `backendUrl` la 3.0 queda igual

- `frontend/src/datos/index.ts:24`: `if (!entorno.backendUrl) return directo;` y `directo` es
  `{ ...datosSupabase(sb), remitente }`. Es el mismo objeto que en `origin/main` (antes,
  `{ ...datosSupabase(crearClienteSupabase(...)), remitente }`). Sin dirección no se crea el interruptor ni el cliente.
- Prueba (a) «sin dirección del backend: mismo objeto…»: compara el registro de llamadas a Supabase con el de
  `datosSupabase` solo y comprueba que no sale ningún pedido de red. Mutación M1 (quitar esa condición): la prueba falla.
- `configuracion.json` no está en el diff y no tiene `backendUrl`. En `publicar.yml:80` queda
  `VITE_BACKEND_URL=''` (salida real del ensayo: `VITE_BACKEND_URL=''`).
- **Paquete institucional construido como lo hace `publicar.yml`** (mismas variables, leídas de `configuracion.json`),
  en la rama y en la base 156b004:
  - Los 35 archivos tienen el mismo nombre y tamaño, salvo `assets/index-*.js` (1 055 728 → 1 069 331 bytes,
    +13,6 KB del código de `datos/api/`, al que no se llega en ejecución), su `.map`, `index.html` (solo cambia el
    nombre del `index-*.js`) y `sw.js` (solo cambia la revisión de `index.html` y el nombre del `index-*.js` en la lista
    de precarga).
  - La dirección del proyecto de producción aparece en 1 archivo en los dos paquetes. La cadena `/api/v1/interruptor`
    solo aparece en la rama (código que no se ejecuta sin dirección).
  - Conclusión: no cambia nada observable. Las llamadas a Supabase son las mismas (prueba a) y no se hace ningún pedido
    nuevo.
- 2.x: `scripts/build.mjs` no está en el diff y solo lee `conf.supabaseUrl`, `supabaseAnonKey` y `remitente`
  (`scripts/build.mjs:40-49`). El `npm test` de la raíz (que construye la 2.x) pasó. Por verificar, como dice
  DISENO §25.1: qué pasará el día que se agregue `backendUrl` a `configuracion.json`. La 2.x no lee esa clave.

## 2. Seguridad

- El token Bearer solo se envía a `base + '/api/v1' + ruta`. Las rutas son constantes del código y los id van con
  `encodeURIComponent` (`cliente.ts:97`, `index.ts:72`). Se agregó una prueba de que cada pedido va a
  `BACKEND/api/v1/` (H-2).
- `credentials: 'omit'` en el cliente (`cliente.ts:123`) y en el interruptor (`interruptor.ts:92`). **H-2:** la mutación
  M2 (`'include'` en el cliente) no la detectaba ninguna prueba. Se agregó
  `expect(p.init.credentials).toBe('omit')` (`pruebas/datos-api-interruptor.test.ts:212`); ahora M2 falla.
- `leerBackendUrl` (`entorno.ts:37-38`) rechaza `http://` que no sea local, usuario y contraseña en la dirección,
  parámetros, fragmentos y `javascript:`. Mutación M6 (aceptar `http`): la prueba falla. `publicar.yml:82` exige
  `https://`.
- `GET /api/v1/interruptor` responde solo `{"grupos": {...}}`. Es pública, no usa la base y lleva `no-store`
  (`test_interruptor.py`). Ensayo de mutación: sin `acceso_publico()` la app no arranca y 4 pruebas fallan.
- Configuración inválida: `ErrorConfiguracion` nombra la variable y nunca el valor. Mutación: meter `{texto}` en el
  mensaje hace fallar 1 prueba. Grupo repetido: si se quita esa comprobación, falla 1 prueba.
- No hay secretos en el diff. Solo aparece la clave publicable, que ya estaba en `configuracion.json`.

## 3. Fallos y mutaciones

Cada mutación se aplicó sola, se corrió `pruebas/datos-api-interruptor.test.ts` y después se restauró el archivo
(`git checkout`).

| # | Mutación | Resultado |
|---|---|---|
| M1 | `datos/index.ts`: usar el backend aunque no haya dirección | detectada (1 falla) |
| M2 | `cliente.ts`: `credentials: 'include'` | **NO detectada** → prueba agregada → detectada |
| M3 | escritura sin respuesta marcada como segura de repetir | detectada |
| M4 | el interruptor acepta un modo desconocido | detectada |
| M5 | `solo_lectura` deja pasar escrituras al backend | detectada |
| M6 | `leerBackendUrl` acepta `http://` | detectada |
| M7 | un 500 en una escritura se marca como seguro de repetir | detectada |
| M8 | el interruptor con `credentials: 'include'` | detectada |
| M9 | siempre se repite en Supabase, aunque no sea seguro | detectada |
| M10 | el interruptor caído enciende un módulo | detectada |
| M11 | un error de negocio (403) vuelve a Supabase | detectada |
| B1-B3 | backend: grupo repetido, valor en el mensaje, ruta sin `acceso_publico()` | detectadas |

Las mutaciones confirman lo que pide la tarea: si el interruptor está caído o mal formado, todo queda apagado. Solo se
reintenta en Supabase cuando es seguro (lecturas y respuestas 401, 404 de ruta, 405, 413, 422 de validación y 503).
Una escritura sin respuesta no se repite (`ErrorDatos('red', MENSAJE_SIN_CONFIRMAR)`).

## 4. Contrato (`backend/openapi.json`: 71 rutas y 87 operaciones, contadas con node)

La prueba de la rama ya recorre todos los métodos y comprueba que el método y la ruta existan. Además se revisó a mano
la forma de 20 operaciones contra los esquemas: entes POST/PUT (EnteEntrada), dependencias POST/PUT, plantilla GET/PUT,
directorio PUT (ResponsableDirectorio), historico/cargas, actividad/notificaciones e informes, cruces/temas y
revisiones, requerimientos POST (los 7 campos de NuevoRequerimientoEntrada), cierre (`orfeo` y `fecha` en la consulta,
PDF en el cuerpo), escalamientos, cuentas/acciones (correo, nombre, rol y dependencia, que coinciden con
`PantallaCuentas.tsx:81-87`, `:179-184` y `:455-460`), cuentas PATCH, sistema/errores, sistema/eventos PATCH,
planes/hall (coincide con `Formularios.tsx:401-418`), avances (consulta y PDF), revisión de la formulación, SIA y
papelera/restauración. Las 20 coinciden.

- **H-1 (media, CORREGIDA).** `GET /catalogos/dependencias/{id}/plantilla` responde **204 sin cuerpo** cuando no hay
  plantilla (`backend/src/control_entes/modules/catalogos/api/rutas.py:263-265`). El adaptador hacía
  `b ? new Uint8Array(b) : null`: con un `ArrayBuffer` vacío devolvía `Uint8Array(0)` y no `null`, como sí hace
  Supabase (`datos/supabase/index.ts:361-364`). Así se saltaba el aviso «Falta la plantilla de oficio…»
  (`PantallaRequerimientos.tsx:38-43`) y se llamaba a `llenarOficio` con un archivo vacío. Solo pasaba con el grupo
  `lectura` encendido.
  - Corrección: `return b && b.byteLength > 0 ? new Uint8Array(b) : null;` (`frontend/src/datos/api/index.ts:122`).
  - Prueba nueva: `pruebas/datos-api-interruptor.test.ts:229` (204 → null; 200 → bytes; ninguna llamada a Storage).
  - Sin la corrección falla («expected Uint8Array[] to be null»); con la corrección pasa (19/19).
- Ninguna otra ruta binaria responde 204: `contenido`, `archivos/contenido` y `avances` responden 200 o 201 según
  `openapi.json`.
- `sistema/configuracion` usa `response_model_exclude_unset=True` (`modules/sistema/api/rutas.py:216`). Así se conserva
  la detección `'resumen_activo' in c` de `dominio/configuracion.ts:20`.

## 5. Fallas intermitentes en America/Bogota

`TZ=America/Bogota npm run test` se corrió **3 veces** en el frontend: 101 archivos y 441 pruebas aprobadas en cada
corrida. También pasó el `verificar` en UTC. No apareció ninguna de las 4 fallas que se reportaron. No se pueden
nombrar sin reproducirlas. Lo más probable es que fueran tiempos agotados por la carga del portátil (otros agentes
corrían pruebas al mismo tiempo). Por verificar si vuelven a aparecer: anotar el nombre de la prueba.

## 6. Verificaciones completas (salidas reales, con el candado y el código corregido)

| Dónde | Comando | Resultado |
|---|---|---|
| frontend | `TZ=UTC npm run verificar` | salida 0; formato OK, tsc y eslint sin errores, 101 archivos / 441 pruebas, build OK |
| frontend | `TZ=America/Bogota npm run test` ×3 | salida 0 las 3 veces; 441/441 |
| raíz | `npm run formato:revisar` / `npm run lint` / `npm test` | 0 / 0 / 0, «Todas las pruebas pasaron en UTC y America/Bogota.» (las de PGlite de los scripts 41 a 48 se OMITEN sin `CE_PGLITE`; B-50 no toca `supabase/`) |
| backend | `openapi --revisar` | «openapi.json está al día.» |
| backend | `ruff check` / `ruff format --check` | «All checks passed!» / «255 files already formatted» |
| backend | `mypy` | «Success: no issues found in 254 source files» |
| backend | `lint-imports` | «Contracts: 4 kept, 0 broken.» |
| backend | `esquema_conocido --revisar` | salida 0 |
| backend | `pytest tests/unit tests/contrato tests/permisos` | 2964 passed, 4 skipped, 9 xfailed |

## 7. Observaciones (sin corrección; para B-51, B-53 y B-55)

- O-1 (baja): `clasificar` trata un 503 de una escritura como seguro de repetir. Es correcto si el backend responde
  503 solo antes de ejecutar o tras deshacer la transacción. Por verificar en B-51 en las rutas que suben un archivo y
  después escriben en la base (por ejemplo, cierre con PDF): ¿puede quedar un archivo huérfano antes del 503?
- O-2 (baja): si `token()` (`getSession`) lanza un error, ese error sube tal cual, sin convertirse en `FalloBackend`.
  Así se salta la vuelta a Supabase. Es poco probable.
- O-3 (informativa): con dirección configurada y el backend colgado, la primera llamada de cada minuto espera hasta
  3 s (`ESPERA_MS`) antes de seguir por Supabase. Medir en B-55. Con 240 usuarios, la ruta del interruptor recibe unas
  4 peticiones por segundo; no usa la base.
- O-4 (informativa): `publicar.yml:82` acepta cualquier valor que empiece por `https://`, pero `leerBackendUrl` puede
  rechazarlo después y dejar el backend apagado sin avisar. Falla hacia lo seguro.
- Por verificar en B-51: que las respuestas del backend tengan la misma forma que las de Supabase (DISENO §25.4).
  También CORS y tiempos reales con el alojamiento (B-42).
