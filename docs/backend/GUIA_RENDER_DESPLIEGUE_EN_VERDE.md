# Guía: que Render se actualice solo cuando GitHub está en verde (AD-62, L-63)

**Estado (20-dic-2026):** pasos aplicados. `/salud` mostró `fd2701b` y luego `f4bbd33` sin un despliegue manual anotado; que
fueron automáticos falta confirmarlo en *Events*. Lo que sigue describe el problema y los pasos del 17-dic-2026.

Servicio: `control-entes-backend-prueba` (preproducción, datos ficticios), https://control-entes-backend-prueba.onrender.com.
Problema: el servidor quedó con una versión vieja aunque decía «Auto-Deploy On Commit» (AD-62 en
`docs/backend/AUDITORIA_DATIC_2026-12-16.md`; L-63 en `docs/datic/LIMITACIONES_Y_PENDIENTES.md`). La causa exacta en el panel
está **por verificar** (mirar *Events*, paso 1).

Solución elegida: la opción oficial de Render **«After CI Checks Pass»** (sin Deploy Hook ni secretos nuevos) más una
comprobación diaria en GitHub que avisa si Render se queda atrás.

## Qué dice la documentación oficial de Render (leída el 17-dic-2026)

- *Auto-Deploy* tiene tres opciones: *On Commit*, *After CI Checks Pass* («Render triggers a deploy only after all of your
  repo's CI checks pass») y *Off*. Se cambia en la página *Settings* del servicio. Una comprobación cuenta como pasada si
  termina en `success`, `neutral` o `skipped`; si alguna falla, o si el commit no tiene ninguna comprobación, **no
  despliega** (https://render.com/docs/deploys#integrating-with-ci y #configuring-auto-deploys).
- Con *Root Directory* = `backend`, Render «only triggers an autodeploy if your changes affect files anywhere under that
  directory»; *Build Filters* (rutas incluidas o ignoradas) se configuran en *Settings → Build*
  (https://render.com/docs/monorepo-support).
- **Desplegar un commit específico desde el panel APAGA el despliegue automático** («This method disables automatic deploys
  for the service», https://render.com/docs/deploys, sección *Deploying a specific commit*). Por eso nunca se usa esa
  opción; para actualizar a mano se usa **«Deploy latest commit»** (despliega el commit más nuevo de la rama enlazada).
- Render pone la variable `RENDER_GIT_COMMIT` («The commit SHA for a service or deploy»)
  (https://render.com/docs/environment-variables). El backend la muestra en `GET /salud` (campo `commit`).

## Pasos para Erika en el panel de Render (unos 5 minutos)

1. Entrar a https://dashboard.render.com → servicio **control-entes-backend-prueba** → **Events**. Anotar (o tomar foto) de
   los últimos eventos: si dice «Auto-deploy disabled», «Deploy failed» o solo mantenimientos. Esto da la causa de AD-62.
   Posible causa (por verificar): un despliegue de «un commit específico» o un *Rollback* hechos desde el panel, que según la
   documentación oficial apagan el despliegue automático (ver arriba y https://render.com/docs/rollbacks).
2. **Settings** → sección **Build & Deploy** (o *Build*), revisar sin cambiar nada más:
   - **Branch**: `main`.
   - **Root Directory**: `backend`.
   - **Build Filters**: vacío (sin rutas incluidas ni ignoradas).
   - **Auto-Deploy**: elegir **«After CI Checks Pass»** y guardar (*Save Changes*).
3. Arriba a la derecha: **Manual Deploy → «Deploy latest commit»**. **No** elegir «Deploy a specific commit» (apaga el
   despliegue automático, ver arriba). Esperar a que el evento diga *Deploy live* (unos minutos).
4. Comprobar: abrir https://control-entes-backend-prueba.onrender.com/salud. Debe verse algo como
   `{"estado":"ok","version":"…","commit":"<40 letras y números>"}`. Los primeros 7 caracteres de `commit` deben coincidir
   con el último commit de `main` en GitHub (página del repositorio, junto a «Latest commit»).
5. En GitHub: **Actions → «Render al día» → Run workflow** (rama `main`). Debe terminar en verde con el mensaje
   «Render al día: corre … ».

## Qué pasa desde entonces

- Cada vez que se une a `main` un cambio en `backend/`, Render espera a que terminen las comprobaciones de GitHub; si
  todas quedan en verde, despliega solo. Si alguna queda en rojo (aunque no sea del backend, por ejemplo «Vulnerabilidades»),
  **no despliega** ese commit: es lo que se busca (solo sube lo que pasó todas las pruebas).
- Todos los días a las 7:00 a. m. de Colombia, el flujo **«Render al día»** (`.github/workflows/render-al-dia.yml`,
  `scripts/render-al-dia.mjs`) lee `/salud` y lo compara con el último commit de `main` que cambió `backend/` y tuvo todas sus
  ejecuciones en verde. Termina en rojo (GitHub avisa por correo) si Render no responde, si dice `"commit":"desconocido"` o si
  está atrás de un commit que lleva más de 3 horas en verde. Si lleva menos de 3 horas, solo avisa (puede estar desplegando).
- También mira `/salud/lista`: si la base no responde, termina en rojo. El control de salud de Render no lo nota, porque `/salud` no mira la base.
- **Varios servidores (H-8).** Hoy revisa solo `control-entes-backend-prueba`. Cuando exista otro, se agrega a `SERVICIOS` en
  `scripts/render-al-dia.mjs` o, sin cambiar código, en GitHub: *Settings → Secrets and variables → Actions → Variables*, variable `CE_RENDER_URLS` con
  la lista **completa** separada por comas. Revisa todos aunque uno falle y dice cuál. Un servidor con *Auto-Deploy: Off* saldrá en rojo cada
  vez que quede atrás: es lo esperado. A uno gratuito, que se duerme, lo espera hasta 90 segundos, tres veces.

**Esperado al comienzo:** mientras Render no tenga una versión con este cambio, `/salud` no trae `commit` y el flujo
diario sale en rojo con el mensaje «desconocido». Se corrige con el paso 3 (una sola vez), después de unir este PR.

Efecto conocido: una ejecución programada que falla deja su marca roja en el último commit de `main`. Si Render ya estaba
atrasado ese día, eso también le impide desplegar ese mismo commit solo; el arreglo es el mismo paso 3. Si Render tiene en
cuenta las ejecuciones programadas al decidir: **por verificar**.

## Si algo sale mal (vuelta atrás)

- Volver a la configuración anterior: *Settings → Auto-Deploy → «On Commit»*.
- Si un despliegue nuevo falla al arrancar, Render deja corriendo la versión anterior (así pasó el 8-dic-2026 con
  «Deploy failed»).
- Para volver a una versión anterior a propósito: *Rollback* en *Events*. **Ojo:** desde el panel eso APAGA el despliegue
  automático («Triggering a rollback in the Render Dashboard automatically disables autodeploys for the service»,
  https://render.com/docs/rollbacks); después de resolver, volver a *Settings → Auto-Deploy → «After CI Checks Pass»*.
- El flujo «Render al día» solo lee; se puede apagar en *Actions → Render al día → … → Disable workflow*.
