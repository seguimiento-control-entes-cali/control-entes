# Validación del PR #212 · Render se actualiza solo con GitHub en verde y alerta diaria (AD-62, L-63)

Validador: agente distinto del implementador (17/18-dic-2026). Rama `feat/render-despliegue-en-verde`, revisada desde
`fab93dd`. Worktree propio `pruebas-ramas/validar-212`.

## Veredicto: VALIDADO CON CORRECCIONES

El cambio hace lo que promete y es seguro. Se corrigió un caso en el que la alerta diaria daba «al día» cuando Render
corría un commit con comprobaciones en rojo (ver §2.1). Quedan dos observaciones menores sin cambiar y un «por verificar».

## 1. `GET /salud` (backend)

- `commit_desplegado` (`backend/src/control_entes/core/config.py`, bloque AD-62) solo devuelve un valor que cumpla
  `^[0-9a-f]{7,40}$` tras `strip().lower()`; si no, `"desconocido"`. Se llama desde `salud()` en `backend/src/control_entes/main.py`.
- Valores raros probados por el validador (salida real, Python 3.12.16 del backend):
  `'abc1234\n'` → `abc1234`; `'abc1234\nx'`, `İ×7`, `Ａ×7` (ancho completo), `'aaaaaaa\x00'`, `'0x1234567'`, `'1234567 OR 1'`,
  `'١×7'` (dígito árabe), `'abcdef1;rm'`, `'aaaaaaa​'`, `K×7` (signo Kelvin) → todos `desconocido`;
  espacios y `\r\n` alrededor de un SHA de 40 → el SHA. Conclusión: no puede reflejar nada distinto de un SHA hexadecimal.
- Sigue pública (`acceso_publico()`, sin cambio) y sin datos sensibles: el SHA es de un repositorio público.
- Contrato: `uv run python -m control_entes.herramientas.openapi --revisar` → «openapi.json está al día.»; la
  comprobación «paridad» (B-51) de GitHub en `fab93dd`: success.
- `uv run ruff check .` → «All checks passed!»; `ruff format --check` → «293 files already formatted»;
  `uv run mypy` → «Success: no issues found in 292 source files»;
  `pytest tests/contrato/test_salud.py tests/contrato/test_openapi.py` → «26 passed in 10.56s».

## 2. `scripts/render-al-dia.mjs` y su flujo

### 2.1 Corrección hecha (hallazgo V-1, medio)

Antes, si Render corría un commit MÁS NUEVO que el último backend en verde (`compare` = `ahead`), el script respondía
«Render al día … Render va adelante» sin mirar ese commit. Eso pasa justo cuando Render desplegó un commit con alguna
comprobación en rojo (por ejemplo, si Auto-Deploy quedó en «On Commit»), que es lo que AD-62 quiere detectar. La prueba
original incluso esperaba código 0 para Render en el commit B, que tiene una ejecución `failure`.

Corrección: con `ahead`, el script consulta las ejecuciones por `push` del commit de Render; si alguna terminó con una
conclusión distinta de `success`/`skipped`/`neutral`, falla con un mensaje que manda a revisar «After CI Checks Pass».
Un commit adelante y en verde (p. ej. «Deploy latest commit» de un commit que no tocó `backend/`) sigue siendo «al día».
Pruebas nuevas: «adelante en verde → 0», «adelante en B (rojo) → 1» y «3 intentos fallidos → 2 esperas». Sin la
corrección la prueba falla (comprobado reemplazando `if (rojas.length)` por `if (false)`: «detectada»).
`node tests/render-al-dia.test.mjs` → «render-al-dia: 46 verificaciones OK» (antes 42).

### 2.2 Mutaciones propias (14)

| # | Mutación | Resultado |
|---|---|---|
| M1 | `cancelled` cuenta como verde | detectada |
| M2 | quitar `status === 'completed'` | sobrevive: equivalente (en GitHub una ejecución sin terminar tiene `conclusion` nula, que ya no está en el conjunto) |
| M3 | `verdeDesde` = primera ejecución (`Math.min`) | detectada |
| M4 | sin `&event=push` | detectada |
| M5 | commit sin ejecuciones cuenta como verde | detectada |
| M6 | sin umbral de 3 h | detectada |
| M7 | `diverged` aceptado | detectada |
| M8 | no ocultar el token | detectada |
| M9 | esperar también tras el último intento | sobrevivía → detectada con la prueba nueva de esperas |
| M10 | sin validar formato del SHA | detectada |
| M11 | sin `&path=backend` | detectada |
| M12 | sin reintentos | detectada |
| M13 | (corrección V-1) no fallar con `ahead` en rojo | detectada |
| M14 | regex Python `{1,40}` (equivalente revisado en los parámetros `17fa8f` → desconocido) | cubierta por `test_commit_desplegado_solo_acepta_un_sha` |

### 2.3 Casos borde revisados

- Render sin campo `commit` o con «desconocido»: falla sin reintentar (prueba existente).
- Ejecuciones en curso: el commit no cuenta y se usa el anterior en verde (prueba existente).
- Paginación: 1 página de 10 commits de `backend/` y hasta 100 ejecuciones por commit; suficiente para el volumen del
  repositorio. Observación O-1: si los 10 últimos commits de `backend/` estuvieran todos en rojo, el script sale en 0
  con un aviso («Nada que comparar»). Se deja así (no es el caso que vigila AD-62), pero conviene saberlo.
- Límites de tasa: ~12 llamadas por corrida con `GITHUB_TOKEN`; un 403/429 termina en rojo con el texto de GitHub.
- Reintentos: solo para «no respondió» o «respondió NNN», 3 intentos con 30 s entre ellos.

### 2.4 YAML `.github/workflows/render-al-dia.yml`

- `permissions: {}` arriba; `comprobar` con `contents: read` y `actions: read`; `mantener-encendido` solo con
  `actions: write` y sin checkout: permisos mínimos por trabajo.
- Cron `0 12 * * *` = 12:00 UTC = 7:00 a. m. de Colombia (UTC−5). Correcto.
- Acciones fijadas por SHA (las mismas de `mantener-activo.yml`). Token: `github.token`, nunca impreso.
- Inyección: el único `${{ }}` dentro de `run` es `github.repository` (lo fija el dueño del repositorio, no un
  tercero); igual que `mantener-activo.yml`. Observación O-2: podría usarse `$GITHUB_REPOSITORY`; no se cambia por
  coherencia y porque no hay riesgo.
- `if: always()` en un trabajo sin `needs` no tiene efecto (corre en paralelo); inofensivo.

## 3. Ejecución real (solo lectura, 17-dic-2026)

```
$ curl -s https://control-entes-backend-prueba.onrender.com/salud
{"estado":"ok","version":"0.1.0"}
$ node scripts/render-al-dia.mjs ; echo salida=$?
La comprobación de Render falló: Render responde, pero /salud no dice qué commit corre («desconocido» o sin el campo «commit»). Es lo esperado hasta que Render despliegue por primera vez una versión con AD-62: hacer «Deploy latest commit» (docs/backend/GUIA_RENDER_DESPLIEGUE_EN_VERDE.md).
salida=1
```

Lo esperado: Render aún no tiene esta versión.

## 4. Guía frente a la documentación oficial de Render (leída por el validador)

- https://render.com/docs/deploys: «Render triggers a deploy only after all of your repo's CI checks pass»; «Render
  considers a check "passed" if its conclusion is any of `success`, `neutral`, or `skipped`»; no despliega si «Zero checks
  are detected for the new commit» o «At least one CI check fails»; desplegar un commit específico desde el panel: «This
  disables automatic deploys for the service»; «Deploy latest commit»: «Deploys the most recent commit on your service's
  linked branch». La guía lo dice igual. Nota: Render toma las comprobaciones de GitHub Actions y de herramientas que
  usan la API de checks; no menciona los «commit statuses».
- https://render.com/docs/monorepo-support: con Root Directory, «Render only triggers an autodeploy if your changes affect
  files anywhere under that directory»; Build Filters en Settings → Build. Coincide.
- https://render.com/docs/environment-variables: `RENDER_GIT_COMMIT` = «The commit SHA for a service or deploy»; las
  variables por defecto están «at both build time and runtime» salvo nota; Docker recibe las mismas. Coincide.
- https://render.com/docs/rollbacks: «Triggering a rollback in the Render Dashboard automatically disables autodeploys
  for the service»; se reactiva en Settings. Coincide.

No hubo que corregir la guía. **Por verificar** (ya marcado así en la guía): si Render cuenta las ejecuciones
programadas (p. ej. una corrida roja de «Render al día» sobre la punta de `main`) al decidir un despliegue.

## 5. Raíz y GitHub

- `npm run formato:revisar` solo revisa `src/**`: no cubre estos archivos. `npm run lint` y `npm test` completos: ver
  la ejecución de GitHub del último commit (en local solo `node tests/render-al-dia.test.mjs`, por memoria del equipo).
- Rama puesta al día con `origin/main` (choques en `docs/datic/REGISTRO_AGENTES.md` y `tests/ejecutar-pruebas.cjs`
  resueltos conservando ambos lados; las 3 filas del corte de agentes y la fila de este validador).
- Estado de GitHub en `fab93dd`: las 18 comprobaciones en success o skipped (publicar). Estado del último commit: ver el
  comentario del PR.
