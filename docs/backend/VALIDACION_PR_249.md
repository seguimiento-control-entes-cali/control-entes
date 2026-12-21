# Validación del PR #249 · Huecos de la conexión (H-3, H-4, H-7, H-8, H-9, H-12 y H-15)

20-dic-2026. Validador distinto de quien lo implementó. Leído sobre `70874e3` (rama `fix/huecos-conexion`, al día con `main` `905b33e`); al final se unió `main` `941ea26` (aviso de privacidad, PR #248), conservando todas las filas del registro.
No se tocó Supabase ni Render, no se usaron secretos y no se lanzó ningún flujo a mano: lo que dice «probado» se probó en este equipo con
cadenas y servidores ficticios, o lo prueban las comprobaciones de GitHub del último commit de la rama.

**Veredicto: aprobado con correcciones.** Lo implementado hacía lo que decía. Se encontraron dos huecos en H-3, uno de seguridad
de operación en H-4 y pruebas que no detectaban la falla en H-8, H-9 y H-15. Todo quedó corregido en esta rama con pruebas que fallan
sin la corrección.

## 1. Errores encontrados y corregidos

| # | Hueco | Qué pasaba | Corrección |
|---|---|---|---|
| V-1 | H-3 | Una cadena del pooler **sin** el proyecto en el usuario (`ce_app:…@…pooler.supabase.com`) arrancaba sin comparar nada, y el pooler también acepta el proyecto en `?options=reference%3D<proyecto>`: con eso, `CE_SUPABASE_URL` de prueba y la base real pasaban | Si el servidor es de Supabase y la cadena no dice de qué proyecto, no arranca; `options=reference=…` cuenta como proyecto (dos distintos → no arranca). `core/destino_bd.py`, `core/config.py` |
| V-2 | H-3 | Contraseña con `/`, `#`, `?` o `@` sin codificar: la dirección se partía en otro sitio. Se leía otro servidor (no se comparaba bien) y `asyncpg` intentaba convertir un trozo de la contraseña en puerto: su error, que sale en el registro al arrancar, mostraba ese trozo | Servidor con puerto que no es número, `@` de más o la cadena partida → «no se puede interpretar», sin valores |
| V-3 | H-3 | Cadena sin servidor (`…@/postgres`, `?service=…`): `asyncpg` lo buscaría en `PGHOST` o en un archivo de servicios, que nadie revisa | No arranca |
| V-4 | H-4 | Una `CE_MONITOR_ENCENDIDO_EL` mal escrita impedía arrancar, y Render dejaba funcionando el servidor **anterior**. Quien quitaba un grupo de `CE_GRUPOS_API` y escribía mal la hora lo dejaba encendido creyendo haberlo apagado | Mal escrita = arranca con todo apagado y lo anota (`monitor_orden_no_vigente`, sin copiar lo escrito). Acepta `7:30` sin el cero |
| V-5 | H-8, H-9, H-15 | 12 de 31 mutaciones sobrevivían (sección 4): la falla de `comprobar-backend.mjs` podía ignorarse en `publicar.yml` (`|| true`) o en `publicar-pages.mjs` sin que ninguna prueba lo notara; el programa podía salir con código 0; cada comprobación de CORS por separado; la variable `CE_RENDER_URLS` del flujo; el límite de espera | Pruebas nuevas en `tests/comprobar-backend.test.mjs` (incluye la orden real en una copia con otra `configuracion.json`) y `tests/render-al-dia.test.mjs` |
| V-6 | Guía | Decía «En corrección», `CE_RENDER_URL` (ya no existe), sin `backends-autorizados.json` en el paso 6 ni la hora del monitor en la rutina | `GUIA_CONEXION_PASO_A_PASO.md` al día; `B53_MONITOR_Y_APAGADO.md` §6.1 y `backend/.env.example` |

## 2. Puntos clave

**¿El servidor de ensayos puede dejar de arrancar al unirse?** No, según lo probado. Con una copia de sus variables anotadas en CLAUDE.md
(`CE_ENTORNO=prueba`, `CE_ORIGENES_PERMITIDOS`, `CE_SUPABASE_URL` y clave publicable de prueba, `PORT=8000`, `CE_AUTH_MODO=jwks`,
`CE_GRUPOS_API` vacía y `CE_BD_URL` = `ce_app.znyodmfsuqegjhaknggt` por el pooler `:6543` con `sslmode=require`), también con espacios
alrededor, barra final en la dirección, salto de línea al final de la cadena y `postgres://`, arranca (prueba
`test_las_variables_de_hoy_con_espacios_y_barra_final` y la del implementador). No se ve el valor real de `CE_BD_URL`: si la contraseña que
Erika generó tuviera `/`, `#`, `?` o `@` sin codificar, ahora no arrancaría (V-2). Se generó con un ayudante en hexadecimal (CLAUDE.md, 8-dic):
**por verificar** en el primer despliegue. Si no arranca, Render deja el anterior y lo dice en *Logs*.

**H-3, cruces probados** (26 cadenas, `test_destino_bd.py`): pooler con y sin proyecto, host directo `db.<ref>` en mayúsculas, con punto
final y con `%2E`, `?host=` y `?user=`, varias direcciones, `options=reference`, `@` y signos sin codificar, sin servidor, `service`,
`sslmode` repetido o vacío. Ninguno mostró la contraseña ni el proyecto en el mensaje. Quedan sin poder compararse, a propósito: una base que
no es de Supabase y el host directo escrito como dirección IP (no dice el proyecto); `SSLMODE=` en mayúsculas o `ssl=` no los entiende `asyncpg`
como cifrado y los manda a PostgreSQL como ajustes desconocidos: la conexión falla, no va en claro.

**H-4, ¿lo opera sola una persona no técnica?** Sí, con una condición: escribir la fecha y la hora en cada encendido. Es un campo más en la
misma pantalla, y con V-4 equivocarse ya no es peligroso (queda todo apagado). **¿Conviene que un reinicio apague todo?** Sí. En Render un
reinicio inesperado suele ser síntoma (por ejemplo, un proceso sin memoria con 512 MB); si el grupo que lo causa se encendiera solo al volver,
el servidor caería una y otra vez todo el día. Apagado, la gente sigue con Supabase como hoy y no pierde nada. Lo más sencillo e igual de
seguro que se encontró es lo que hay, con V-4. Alternativa para después: un disco de pago en `/var/lib/control-entes-monitor`; conserva el
estado y cierra el hueco de abajo, pero quita los despliegues sin corte y las copias múltiples (<https://render.com/docs/disks>); precio y
permisos de escritura **por verificar**. **El hueco conocido** (el monitor apaga un grupo y un reinicio dentro de los 20 minutos de la orden
lo reenciende una vez) no se puede cerrar de forma sencilla sin un lugar donde recordar: queda documentado con una regla («si el monitor
apagó un grupo, quitarlo de `CE_GRUPOS_API` antes de cualquier *Save and deploy*»), en la hoja de Erika y en §6.1. Efecto si ocurre: unas
cuantas peticiones fallidas más, que la 3.0 repite en Supabase.

**H-7.** El robot con Supabase local (`127.0.0.1`, usuario `ce_app.pooler-dev`, contraseña hexadecimal), la carga local, las pruebas de
integración (`127.0.0.1`) y el contenedor de `backend.yml` (sin base) siguen valiendo; la prueba real y la carga «real» usan
`ce_app.znyodmfsuqegjhaknggt` con `sslmode=require`. Probado con las cadenas de esos flujos en `test_cadenas_locales_que_siguen_valiendo` y en
las pruebas existentes (`test_carga_b44.py`, `test_flujo_prueba_real.py`, `test_prueba_real_guardas.py`: verdes).

**H-8, H-9 y H-15: mutaciones** (sección 4). **Sin `backendUrl` se publica exactamente como hoy:** ver sección 3.
**Con una dirección fuera de la lista, CORS malo o mal escrita, no se publica:** probado en las tres capas (guarda de construcción,
`comprobar-backend.mjs` por función y como orden con su código de salida, y su lugar en los dos caminos de publicación).

**H-12.** Revisado sin cambios: con `FORWARDED_ALLOW_IPS=*` o una red `/0` se usa `127.0.0.1,::1`; lo demás queda como hace uvicorn.

## 3. Sin `backendUrl`, la 3.0 sale igual

Se construyó la 3.0 institucional dos veces en este equipo, con los mismos valores de `configuracion.json` (sin `backendUrl`) y los mismos
pasos de `publicar.yml`: una con la rama ya unida a `main` (`1e9f7d5`) y otra con `main` (`941ea26`). En la rama, `comprobar-backend.mjs`
respondió «Sin backendUrl en configuracion.json: la 3.0 va directo a Supabase, como siempre.» sin pedir nada a la red. De los 35 archivos,
**33 son idénticos byte a byte**, entre ellos `index.html`, el código (`assets/index-DfUIAevn.js`, mismo nombre y huella) y `sw.js`. Cambian
solo dos mapas de depuración (`index-DfUIAevn.js.map`, que copia el comentario nuevo de `entorno.ts`, y `sw.js.map`, que ya cambiaba entre
construcciones). Lo que corre en el navegador es el mismo.

## 4. Mutaciones

Hechas por este validador (las del implementador no cubrían H-8, H-9 ni H-15). Una mutación «detectada» hace fallar al menos una prueba.

| Archivo | Mutaciones | Detectadas antes de corregir | Detectadas después |
|---|---|---|---|
| `scripts/comprobar-backend.mjs` | 19 | 13 | 19 |
| `scripts/publicar-pages.mjs` | 1 (falla solo mostrada) | 0 | 1 |
| `.github/workflows/publicar.yml` | 1 (`|| true`) | 0 | 1 |
| `scripts/render-al-dia.mjs` | 9 | 7 | 9 |
| `.github/workflows/render-al-dia.yml` | 1 (sin `CE_RENDER_URLS`) | 0 | 1 |
| `frontend/guarda-construccion.ts` | 7 | 7 | 7 |
| `frontend/backends-autorizados.json` | 1 (agregar una dirección) | — | equivalente a propósito: agregar la real es el paso 6 |
| Backend (V-1 a V-4) | 18 casos de prueba nuevos | — | los 18 fallan con el código de `70874e3` y pasan con la corrección |

## 5. Pruebas corridas aquí

- `ruff check`, `ruff format --check` (298 archivos) y `mypy` (298 archivos, sin errores) del backend.
- `pytest` de `test_destino_bd.py`, `test_monitor.py`, `test_config.py`, `test_carga_b44.py`, `test_flujo_prueba_real.py`,
  `test_prueba_real_guardas.py` y `test_salud_lista.py`: todas verdes (4 omitidas: se corren con bash en GitHub).
- `node tests/comprobar-backend.test.mjs` y `node tests/render-al-dia.test.mjs` (64 verificaciones): verdes.
- `vitest` de `pruebas/guarda-construccion.test.ts`: 17 de 17.
- Batería completa en GitHub sobre `1e9f7d5` (rama + `main`): las 19 comprobaciones en verde (pruebas, frontend en las dos zonas, backend, contenedor, paridad, paquete, gitleaks, pip-audit, Trivy y npm audit). En `d0176ac` el paquete había fallado: una cadena de prueba nueva (`a%40b…@127.0.0.1`) parecía una contraseña para la revisión de secretos; se partió en dos y se volvió a revisar con `secretosEnTexto`.

## 6. Por verificar

- Que el servidor de ensayos arranque tras unir (lo dice `/salud` con el commit nuevo y `/salud/lista` «ok»); si la contraseña real tuviera
  signos sin codificar, no arrancaría y Render dejaría el anterior (V-2).
- El ensayo del monitor en Render antes del paso 7 (`GUIA_CONEXION_PASO_A_PASO.md`, sección 3).
- Precio y permisos del disco de Render, si se quisiera cerrar el hueco de H-4.
