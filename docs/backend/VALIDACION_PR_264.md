# Validación del PR #264 · La 3.0 conoce la dirección del servidor propio (paso 6)

- **Rama:** `feat/backend-url-produccion`, commit `1ecfdc1` sobre `origin/main` `48669b0`.
- **Validador:** agente aparte (no implementó el cambio), 27-dic-2026, en un worktree propio (`pruebas-ramas/validar-264`).
- **Veredicto:** VALIDADO, sin correcciones de código.
- **Alcance:** solo lecturas HTTP públicas al servidor. No se tocó Supabase ni el panel de Render, y no se publicó nada.

## 1. El cambio

`git diff origin/main...HEAD --stat` muestra 2 archivos, 5 líneas agregadas y 2 quitadas:

- `configuracion.json`: agrega `"backendUrl": "https://control-entes-backend.onrender.com"`. La línea anterior solo cambia por la coma.
- `frontend/backends-autorizados.json`: `"produccion": []` pasa a `["https://control-entes-backend.onrender.com"]`.

La dirección es la misma en los dos archivos: en minúsculas, con https, sin barra final y sin «prueba». Coincide con lo que pide la guía
(`docs/backend/GUIA_CONEXION_PASO_A_PASO.md:295-298`).

## 2. El servidor responde (curl, 27-dic-2026)

| Petición | Resultado |
| --- | --- |
| `GET /salud` | 200 `{"estado":"ok","version":"0.1.0","commit":"48669b0af9192d90a38bb51326cb5028b04da8e1"}` |
| `GET /salud/lista` | 200 `{"estado":"lista","base":"ok"}` |
| `GET /api/v1/interruptor` | 200 `{"grupos":{}}` |
| `GET /api/v1/requerimientos` sin token | 401 «Falta el token de acceso (cabecera Authorization: Bearer).» |
| `GET /api/v1/interruptor`, Origin del sitio publicado | `access-control-allow-origin: https://seguimiento-control-entes-cali.github.io` |
| `GET /api/v1/interruptor`, Origin `https://ejemplo.com` | sin `access-control-allow-origin` |
| `OPTIONS /api/v1/requerimientos`, Origin del sitio publicado | 200, permiso para ese origen, `Authorization` entre las cabeceras permitidas |
| `OPTIONS /api/v1/requerimientos`, Origin `https://ejemplo.com` | 400, sin permiso de origen |

El commit `48669b0` es `origin/main`: es el que se esperaba para este paso.

## 3. `node scripts/comprobar-backend.mjs`

```
Backend https://control-entes-backend.onrender.com: responde y le da permiso al sitio publicado. Grupos encendidos: ninguno.
exit 0
```

No muestra ningún aviso de base. Este programa es el mismo que llama `scripts/publicar-pages.mjs:15,36` antes de lanzar la publicación,
y `.github/workflows/publicar.yml:82-84` antes de construir `/v3/`.

## 4. Con el interruptor vacío, la 3.0 solo pregunta al interruptor

- Sin `backendUrl`, la 3.0 usa Supabase como siempre (`frontend/src/datos/index.ts:30`). Con `backendUrl`, cada operación de los 10 módulos
  conectables pregunta antes `interruptor.modo(modulo)`. Si el modo es `null`, llama a la misma función de Supabase de hoy
  (`frontend/src/datos/api/combinar.ts:47-50`).
- El interruptor hace `GET <base>/api/v1/interruptor` con `credentials: 'omit'`, `cache: 'no-store'` y sin `Authorization`
  (`frontend/src/datos/api/interruptor.ts:79,96-102`). Si no responde, si se agota el tiempo (3 s, `:39`) o si la respuesta no se entiende,
  todo queda apagado (`:103-107`). Un grupo o modo desconocido nunca enciende nada (`:46-55`).
- El token solo se pide en `crearClienteApi().pedir` (`frontend/src/datos/api/cliente.ts:158-159`), y `pedir` solo corre cuando un módulo
  está encendido (`combinar.ts:51-52`). `auth` e `identidad` no son módulos conectables (`interruptor.ts:11-22`), y la única vez que
  `auth.salir` toca el cliente del backend es para borrar su memoria (`index.ts:39`, `olvidar` en `cliente.ts:148-151`).
- La prueba `frontend/pruebas/datos-api-interruptor.test.ts:119-129` lo comprueba: con `{"grupos":{}}`, las llamadas a Supabase son las
  mismas de hoy y la única petición al servidor es la del interruptor, sin `Authorization`. Resultado: 26/26 pasaron.
- **Modo demo:** `leerEntorno` sale sin leer el backend (`frontend/src/config/entorno.ts:65-66`) y `crearDatos` devuelve los datos de la
  demo (`index.ts:17`).
- **/prueba/:** se construye como demo, con `unset … VITE_BACKEND_URL`, y no se publica si el resultado trae la dirección de producción
  (`.github/workflows/publicar.yml:91-101`). La guarda devuelve `[]` para la demo (`frontend/guarda-construccion.ts:48-49`).

Lo que solo se puede ver en el navegador queda **por verificar** después de publicar: que aparezca `GET /api/v1/interruptor` 200 y
ninguna otra petición (guía, `:303-305`).

## 5. Construcción de la variante publicable y pruebas

Se construyó con las mismas variables que `publicar.yml:69-86`, en `frontend/`, con `npm run build`:
`VITE_VARIANTE=institucional`, Supabase y clave sacados de `configuracion.json`, y
`VITE_BACKEND_URL=https://control-entes-backend.onrender.com`.

- La construcción terminó (`precache 21 entries`), así que la guarda aceptó la combinación.
- `grep -rlF control-entes-backend.onrender.com dist` → `dist/assets/index-qCNdw09H.js`.
- `grep -rlF backend-prueba dist | wc -l` → `0`.

En la raíz, después de `npm ci`:

- `npm run formato:revisar` → «All matched files use Prettier code style!», exit 0.
- `npm run lint` → exit 0.
- `npm test` → «Todas las pruebas pasaron en UTC y America/Bogota.», exit 0, con `comprobar-backend: OK` en las dos zonas. Algunas pruebas
  de PGlite se omitieron porque falta `CE_PGLITE`, igual que en las validaciones anteriores.

En `frontend/`, con `npx vitest run pruebas/guarda-construccion.test.ts src/datos`: 51/51 pasaron.
`pruebas/guarda-construccion.test.ts:111-117` ahora comprueba que la lista tiene una dirección: la combinación de producción con
ese servidor no da errores y la entrada cumple `^https://[a-z0-9.-]+$` sin «backend-prueba».

## 6. Mutaciones (H-15 y H-9), deshechas después

| # | Mutación | `comprobar-backend.mjs` | Construcción (guarda) |
| --- | --- | --- | --- |
| M1 | lista con barra final (`…onrender.com/`) | exit 1, «no está en frontend/backends-autorizados.json» | falla: «VITE_BACKEND_URL no está en frontend/backends-autorizados.json» |
| M2 | `configuracion.json` con `control-entes-backend-x1y2.onrender.com`, lista sin cambiar | exit 1, el mismo motivo | falla (exit 1) |
| M3 | lista vacía con `backendUrl` | exit 1, el mismo motivo | falla: «… no está en frontend/backends-autorizados.json» |
| M4 | `control-entes-backend-prueba.onrender.com` en los dos archivos | **exit 0**: el servidor de prueba responde | falla: «VITE_BACKEND_URL apunta al backend de PRUEBA y VITE_SUPABASE_URL a PRODUCCIÓN» |

Después de cada mutación se restauraron los archivos: `git status --short` quedó vacío.

## 7. Observaciones (bajas, sin corrección)

- **O-1 (M4):** `comprobar-backend.mjs` no rechaza la marca `backend-prueba` si alguien la agrega a la lista. Esa protección la da la
  guarda de la construcción, que corre en `publicar.yml` después del programa y antes de publicar, así que no se publica nada. Basta
  con una barrera, pero el mensaje de `publicar-pages.mjs` diría «responde…» antes de que falle la ejecución en GitHub.
- **O-2:** `comprobar-backend.mjs` compara en minúsculas (`:110`) y la guarda compara el texto tal cual (`guarda-construccion.ts:62`).
  Con una dirección con mayúsculas en `configuracion.json`, el programa pasaría y la construcción fallaría. El fallo es seguro y no
  afecta este PR, porque todo está en minúsculas.
- **Por verificar (Erika):** que la dirección sea la misma que muestra el panel de Render en el servicio `control-entes-backend`
  (guía `:297-298`, la revisión más importante de H-15). El validador no tiene acceso al panel.
  Indicio a favor: la dirección responde con el commit `48669b0`, la base lista y CORS solo para el sitio.
