# Validación del PR #246 · el robot de la 3.0 sobre una Supabase local, en GitHub Actions

Validador: agente distinto del implementador (20-dic-2026). Rama `feat/e2e-supabase-local`, commit del implementador
e26a556. No se usó ningún proyecto real de Supabase ni Render, y no se lanzaron `e2e-app-real.yml` ni `backend-carga.yml`.

**Veredicto: APTO CON CORRECCIONES.** La 3.0 publicada y el backend en producción siguen rechazando direcciones locales y
ajenas. El robot da de verdad 10 de 10 y 13 de 13. Se cerraron tres puntos débiles y se agregaron pruebas.

## 1. Corregido

- **V-1 (medio) · La publicación dependía de una sola guarda.** Con una dirección ajena en `configuracion.json`,
  `publicar.yml` construía sin quejarse (en `main`: `CONSTRUYE  main  https://evil.com`); esa app no arranca y dejaría a
  todos sin ingreso. Con una local solo la detenía `VITE_SUPABASE_LOCAL`. Ahora el paso exige
  `https://<proyecto>.supabase.co` antes de construir, aunque la marca aparezca por accidente.
- **V-2 (medio) · La verificación del 42 y del 57 se imprimía pero no se revisaba.** Una columna en falso no detenía la corrida.
  Ahora sí (`VERIFICACION`, `supabase-local.mjs`).
- **V-3 (bajo) · El backend aceptaba un puerto escrito con cifras árabes** fuera de producción (`\d` de Python). Ahora `[0-9]`.
- **Pruebas:** 14 direcciones engañosas por cada uno de los 3 entornos del backend, 9 más en la 3.0, toda `http` que
  la app acepta la detiene la guarda, y la regla de `publicar.yml`.
- **Guía §5:** faltaba decir que el 37 (`ce_app`) no está en producción y que solo se despliega `gestion-cuentas`.

## 2. Seguridad

Direcciones probadas en la 3.0 (33) y en el backend (17, con 5 valores de `CE_ENTORNO` y sin la variable):

| Dirección | 3.0 al arrancar | Construir sin la marca | `publicar.yml` | Backend `produccion` |
|---|---|---|---|---|
| `http://127.0.0.1:54321`, `http://localhost:54321` | acepta | **falla** | **rechaza** | rechaza |
| `HTTP://LOCALHOST:54321` | rechaza | falla | rechaza | rechaza |
| `localhost.evil.com`, `usuario@127.0.0.1`, `…:54321@evil.com`, `[::1]`, `127.1` | rechaza | construye | rechaza (se probaron 3: subdominio, usuario e IPv6) | rechaza |
| Puerto de 1 o 6 cifras, ruta | rechaza | falla | no se probó | rechaza (6 cifras y ruta) |
| `https://evil.com`, `http://` hacia un proyecto real | rechaza | construye | rechaza | rechaza |
| `https://<producción>.supabase.co` | acepta | construye | construye | acepta |

- La app solo arranca con una dirección local si alguien la construyó con `VITE_SUPABASE_LOCAL=si`. `publicar.yml` la rechaza incluso con
  la marca en `.env.production` y en el entorno a la vez (comprobado).
- `CE_ENTORNO` vacío o mal escrito (`Produccion`) no arranca con ninguna dirección. Supabase local + base de producción:
  también se niega con `CE_ENTORNO=prueba` («CE_AUTH_JWKS_URL local… no se permite con el proyecto de producción»).
- **Paquete institucional, `main` contra el PR**, construidos con el paso de `publicar.yml` de cada uno (ejecución
  50651237192): 35 archivos en los dos. Solo cambia el código de `assets/index.js`, en la regla de la dirección y su mensaje
  (1 103 993 → 1 104 089 caracteres), con sus mapas y los nombres con huella. Por tanto **sí cambia**, pero no lo que hace con la dirección de
  producción.
- 28 mutaciones propias: 26 detectadas a la primera; las otras dos (`https?` en `publicar.yml` y no detenerse ante una
  verificación en falso) llevaron a agregar pruebas. La segunda se vigila solo por el texto del código.

## 3. Las ejecuciones del implementador

50642449108 y 50643294511, registros y artefactos leídos completos:

- 10 de 10 y 13 de 13 en las dos, con cada caso en OK. Pasos «skipped»: solo los del backend en el modo sin backend y el
  registro de fallas.
- Casos no ablandados: en `robot.mjs` no cambia ninguna comprobación, y `trafico.mjs`, `recorrido-backend.mjs` y el SQL
  del robot son iguales a los de `main`.
- «0 intentos» del cortafuegos y `Servidores que contactó el navegador: 127.0.0.1`.
- Registros: contraseñas, segundo factor y cadena de la base salen como `***`; ninguna sesión ni clave secreta. Se ve la
  clave publicable local, que es pública e igual en todos los equipos.
- Artefactos, también dentro de los Excel: 0 contraseñas, tokens, semillas, correos institucionales o nombres de proyectos reales.

## 4. Corrida propia

Ejecución **50650626827** (rama temporal `val/246-corrida`, ya borrada, con el disparador limitado a ella; código del PR
con las correcciones): **10 de 10 sin backend y 13 de 13 con backend**, 0 intentos hacia servidores reales, resultados sin
claves. En esa corrida:

- Scripts: `supabase/` no cambia frente a `main`. Las 22 verificaciones del instalador cuyo resultado es todo verdadero/falso
  salieron en verde; el único falso es `resumen_activo`, que es un estado (resumen apagado), no una falla. 37, 57 y 42 en verde.
- 74 políticas, las mismas que se contaron en producción el 8-dic-2026 (`EJECUCION_SCRIPT_49.md`), y la huella de
  `audit_trigger` (0c0e9f1d…) es la anotada para producción. No se comparó función por función con producción.

**Cortafuegos** (ejecución 50651237192): se intentó a propósito y siempre falló la comprobación, como debe: por nombre, en
mayúsculas, sin DNS por dirección IP, DNS por TCP, pooler y desde un contenedor (`Hubo 2`, `2`, `6`, `6`, `4` y `2 paquetes cortados`).

**`humo-backend.mjs`** (ejecución 50650530308): 5 de 5 en verde, y el arreglo no oculta fallas. Si la página que muere no
espera: `FALLA… La página, al recargarse, dio por caído el backend`. Si la espera nunca termina: `FALLA… en 20 s no
hubo lectura por supabase`. (Esa ejecución figura en rojo por dos errores de los scripts del validador, corregidos en la
50651237192.)

## 5. El flujo

Solo `workflow_dispatch`; `contents: read`; sin `secrets.`; `persist-credentials: false`. Las 4 acciones coinciden con el commit de su
versión y la huella de la CLI 3.7.0 con la que publica GitHub para ese archivo. Las imágenes de Docker las fija la CLI por versión, no por
huella.

## 6. Riesgos y lo no verificado

- No reemplaza la corrida contra `control-entes-prueba` (guía §5).
- El cortafuegos no ve QUIC ni una IP sin nombre; en el navegador lo cubre la lista de servidores contactados.
- `publicar.yml` no se ejecutó completo (publicaría): se corrió su paso de construcción tal cual.
- La regla nueva de `publicar.yml` habrá que ampliarla si DATIC instala Supabase en un dominio propio (L-54).
