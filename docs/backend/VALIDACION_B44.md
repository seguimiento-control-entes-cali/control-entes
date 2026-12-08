# Validación del PR #142 · B-44 prueba de carga (8-dic-2026)

Validador independiente (no escribió el trabajo), 8-dic-2026. Rama `feat/backend-b44-prueba-carga`, commit revisado
`5698b8b`; worktree propio `pruebas-ramas/val-b44`. Nada de esto tocó Supabase ni secretos.

## Veredicto

**APROBADO CON CORRECCIONES.** La llave de prueba no puede activarse en producción por las vías previstas; el flujo
no expone secretos; la tabla de §8.2 coincide cifra por cifra con los registros de la corrida 48091131296; la causa
del fallo con ×10/×100 queda **comprobada** con `explain analyze`. Corregido en la rama: un hueco en la guarda de la
herramienta (identificador de producción codificado en mayúsculas) y el documento (hipótesis → comprobada; `dir_read`
no influye; límite de la barrera nueva).

## 1. Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| V-1 | Media | `tests/carga/guardas.py:34-36` pasaba a minúsculas ANTES de decodificar: `%58NERFQMJGUNQDDPWPOEP` decodifica a `XNERF…` (mayúscula) y no se detectaba. Un nombre de servidor no distingue mayúsculas (`db.XNERF….supabase.co` es producción). `core/auth_config.py:140` sí lo hace bien (`unquote(t).lower()`). | **Corregido** (commit `15cc6ce`): decodificar y luego minúsculas. Pruebas nuevas que fallan sin la corrección. |
| V-2 | Baja | Las pruebas no cubrían el identificador en MAYÚSCULAS ni `CE_ENTORNO=PRODUCCION`: las mutaciones M4 (quitar `.lower()` en `auth_config`) y M11 (quitar `.lower()` del entorno en la guarda) sobrevivían. | **Corregido** (`15cc6ce`): casos nuevos en `tests/unit/test_carga_b44.py`. |
| V-3 | Baja (documento) | §8.3 decía «hipótesis por verificar» y señalaba también `dir_read`. Comprobado (§4): la causa es `hist_read`; `dir_read` es de la tabla `directorio` (30 filas) y no influye. | **Corregido** en `PRUEBA_CARGA_B44.md` §8.3, §9 y §11. |
| V-4 | Baja (residual, informado) | La barrera nueva de `auth_config.py:102-109` reconoce producción solo por el identificador en el texto. Con `CE_ENTORNO` distinto de `produccion` y una base de producción alcanzada por IP o dominio propio, no lo detecta; un JWKS `https://127.0.0.1/…` tampoco (solo se mira `http://`). La primera barrera (`_url_permitida`, `:143-144`, con `CE_ENTORNO=produccion`) sigue cubriendo. Requiere que alguien configure mal el servidor de producción **y** publique un JWKS en ese servidor. | Anotado en `PRUEBA_CARGA_B44.md` §3 como regla de operación: producción siempre con `CE_ENTORNO=produccion`. |
| V-5 | Informativo | La corrida medida es de `b0eaddb`; `ejecutar.py` cambió después (`372abcf`: planes visibles por cuenta, texto del primer error). El documento lo dice y deja `plan_detalle` «por medir». En 240×1, 799 de 904 `plan_detalle` fueron 4xx rápidos: el p95 real de esa pantalla está por medir. | Sin cambio (ya declarado). |
| V-6 | Informativo | `cuentas_carga_prueba.sql`: la comprobación final lista las cuentas pero no ABORTA si no quedan 7 activas; la guarda contra producción pasa en una base VACÍA. Ver §5. | Recomendación, sin cambio. |

## 2. Seguridad: la llave/JWKS de prueba y el flujo

Lectura: `core/auth_config.py:99-109` y `:136-144`; `core/config.py:124-133` (`CE_ENTORNO` exacto entre los valores
permitidos; `Produccion` o `PRODUCCION` hacen fallar el arranque) y `:72`, `:145` (`CE_SUPABASE_URL` solo
`https://[a-z0-9]{20}.supabase.co`: el identificador en mayúsculas se rechaza ahí); `tests/carga/guardas.py`;
`tests/carga/servidor_local.py:188-196`; `tests/carga/ejecutar.py:212-231` (el backend recibe un entorno armado por
la herramienta, sin ningún `CE_*` heredado).

Intentos de romperla (todos detenidos, con prueba):

* `CE_ENTORNO=produccion` + JWKS local → `ErrorConfiguracion` (`_url_permitida`).
* `CE_ENTORNO=prueba` + `CE_SUPABASE_URL` de producción, o `CE_BD_URL` con `ce_app.xnerf…`, `%78nerf…`,
  `db.XNERF…` (nuevo) o `%58NERF…` (nuevo) → `ErrorConfiguracion`.
* Herramienta: `CE_ENTORNO` `produccion`, `PRODUCCION`, ` Produccion ` (nuevos); cualquier `CE_*`/`DATABASE_URL` con
  el identificador (también `%58NERF…`, que fallaba antes de V-1); backend no local; servidor PostgreSQL no local.
* Doble codificación (`%2578nerf…`): no se detecta, pero tampoco es producción (asyncpg decodifica una sola vez y el
  usuario/servidor quedaría `%78nerf…`, que no existe).
* Producción normal: `test_produccion_con_su_propio_jwks_sigue_funcionando` pasa; la condición nueva solo actúa si el
  JWKS es `http://localhost|127.0.0.1` (`auth_config.py:102`), lo que en producción ya era imposible. El arranque de
  producción no cambia.

**Flujo** (`.github/workflows/backend-carga.yml`): `permissions: contents: read` (`:53-54`); `pull_request` solo
`labeled` (`:49-50`); el trabajo `real` (único con `secrets.CE_PRUEBA_BD_URL`) exige `workflow_dispatch` (`:124`),
que solo puede lanzar quien tiene escritura; el trabajo `local` no usa secretos. Un PR desde un fork: GitHub no le
entrega secretos ni token con escritura y solo alguien con permiso de clasificar puede ponerle la etiqueta; aunque el
fork cambiara el `if` del trabajo `real`, correría sin el secreto. Las entradas de texto llegan por `env` y se usan
entre comillas (`"$DURACION"`), nunca con `${{ }}` dentro de `run` (prueba
`test_las_entradas_de_texto_no_se_pegan_en_los_comandos`). Acciones fijadas por huella y `persist-credentials: false`.
Por verificar: el ajuste del repositorio «aprobar flujos de colaboradores externos» (no se consultó).

### Mutaciones (cada una restaurada; `pytest tests/unit/test_carga_b44.py`)

| Mutación | Antes de la corrección | Después |
|---|---|---|
| M1 quitar la guarda nueva de `auth_config` | 3 failed | — |
| M2 `auth_config` sin `unquote` | 1 failed | — |
| M3 `auth_config` solo mira `CE_SUPABASE_URL` | 2 failed | — |
| M4 `auth_config` sin `.lower()` | **24 passed (sobrevivía)** | 3 failed |
| M5 guarda sin `CE_ENTORNO=produccion` | 1 failed | — |
| M6 guarda sin `unquote` | 1 failed | 1 failed |
| M7 guarda sin servidor local | 1 failed | — |
| M8 guarda solo mira una variable | 1 failed | — |
| M9 guarda acepta backend remoto | 1 failed | — |
| M10 trabajo `real` también en `pull_request` | 1 failed | — |
| M11 guarda sin normalizar `CE_ENTORNO` | **24 passed (sobrevivía)** | 1 failed |
| M12 guarda: minúsculas antes de decodificar (el código original) | — | 1 failed |

Con la corrección: `26 passed`.

## 3. Resultados de la corrida 48091131296

Leída con la API de GitHub: evento `pull_request`, commit `b0eaddb`, `completed/success`; 9 trabajos `local (…)` en
verde y `real` `skipped`. Se bajaron los 9 registros y se extrajo la tabla que imprime cada trabajo. **Las 9 filas de
§8.2 coinciden en todas sus cifras** (peor p95 y su pantalla, p95 de crear y cerrar y de reportar avance, 5xx de
cuántas, peticiones por segundo, conexiones activas máx./promedio, esperas por candado, tiempos de
`verificar_cadena_auditoria()`, cadena ok y «¿Cumple?»), igual que los conteos de volumen y el detalle 240×1. Ej.:
240×1 «Cumple: SÍ», historico p95 1.212, `5xx o sin respuesta: 0` de 20556, 67.05 por s; 80×10 «Cumple: NO»,
directorio 15.437, 512 de 3128. Los registros de ×10 tienen «canceling statement due to statement timeout» con
contexto `current_rol`/`current_dep_name` en las dos consultas del histórico (280 apariciones en 80×10; 0 en 240×1).

**La herramienta mide bien:** percentil por rango más cercano (`medicion.py:33-38`, probado); una pantalla toma el
peor código de sus peticiones y cuenta 5xx y «sin respuesta» (estado 0, que incluye el tiempo agotado de 30 s) como
falla (`ejecutar.py:189`, `medicion.py:57`); solo cuentan las pantallas que empiezan en la meseta (`ejecutar.py:449`);
rampa lineal (`:203`). Observaciones: es un modelo de usuarios cerrados con pausa de 3-7 s (si el servidor se
alarga, baja el ritmo, así que el ×10 no se «inunda» más de la cuenta); la columna «5xx/red (de cuántas)» cuenta
peticiones, no pantallas. Mezcla razonable para la 3.0; los pesos son estimación (el documento lo dice).

## 4. Causa del fallo con ×10/×100: `explain analyze` (comprobada)

Base desechable creada con la propia herramienta (`crear_base_de_carga(…, 10)`) en el PostgreSQL portátil
(127.0.0.1:54329), bajo el candado; borrada al terminar (`base borrada ce_carga_87f62fa34d10`). Conteo: 36 510 filas de
histórico, 97 cuentas. Cada consulta con `set local role authenticated` y los claims de la cuenta (`aal2`), con
`track_functions = 'all'` para contar llamadas. La política alternativa se probó dentro de una transacción deshecha.

| Consulta | Cuenta | Política actual | Llamadas (actual) | Con `(select …)` | Llamadas |
|---|---|---|---|---|---|
| histórico (`historico/…/repositorio_bd.py:48-53`) | admin | 960 ms | current_rol 36 512 | 89 ms | current_rol 1 |
| histórico | secretario (1217 filas visibles) | 2169 ms | current_rol 73 022, current_dep_name 36 511 | 18 ms | 2 y 1 |
| organismos (`directorio/…/repositorio_bd.py:26-27`) | admin | 921 ms | current_rol 36 544 | 33 ms | 2 |
| organismos | secretario | 3565 ms | current_rol 73 026, current_dep_name 36 513 | 19 ms | 4 y 2 |

Plan: `Seq Scan on historico_requerimientos … Filter: ((current_rol() = ANY (…)) OR …)`, con la función evaluada fila
por fila; con `(select …)` pasa a `InitPlan` (una vez). Sin carga, un secretario ya gasta 2-3,6 s por consulta: con 10
conexiones y decenas de usuarios a la vez, se pasa de los 8 s (`core/contexto_bd.py:75`). **Causa confirmada:**
`hist_read` (`supabase/00_instalar_todo.sql:504-508`). Por verificar: que con la corrección desaparezcan los 5xx con
carga (hay que repetir la parte 2); a ×100 la lectura completa sin páginas seguirá pesando.

## 5. `backend/tests/carga/sql/cuentas_carga_prueba.sql` (NO ejecutado)

Qué hace: NO crea filas en `auth.users` (las 7 cuentas `carga.b44.*@ficticio.test` se crean antes a mano en el panel
de `control-entes-prueba`; con el 45 sus perfiles nacen inactivos). El script solo hace `update public.profiles`:
rol, dependencia y `activo = true` para esas 7 (`:31-45`), y al final lista sus ids (`:50-54`).

Guardas: aborta sin cambiar nada si hay un requerimiento o un plan cuyo texto no empiece por «PRUEBA» (`:22-24`; en
producción hay 204 requerimientos reales, así que se detiene) o si no existen exactamente 7 cuentas `carga.b44.*`
(`:26-27`). Todo va en una transacción. Idempotente: repetirlo deja los mismos valores. Las cuentas llevan `aal2` en
el token, así que alcalde y Control Interno no necesitan factor de dos pasos. Sin la palabra `drop` (prueba).

Debilidades (V-6): la comprobación final no aborta si no quedan 7 activas (hay que mirarla); la guarda pasaría en una
base vacía (no es el caso de producción hoy). Deshacer: borrar las 7 cuentas en el panel (sus perfiles se van con
ellas; las filas de auditoría de los cambios quedan, no se pueden borrar).

**Para Erika, en palabras simples:** se crean 7 usuarios de mentira (correos `@ficticio.test`, que no existen) solo en
la base de PRUEBA, y este script les da un papel (administrador, alcalde, Control Interno, 2 secretarios, 2 enlaces) y
los activa. No toca la base real: si por error se abriera en producción, se detiene solo porque ve datos reales. La
prueba nunca entra con su contraseña. Quedan unas pocas líneas en la auditoría de prueba. Para quitarlo todo, se
borran esos 7 usuarios. Necesita su «sí» (crea cuentas y cambia perfiles en Supabase de prueba).

## 6. Verificaciones (salidas reales, con el candado, commit `15cc6ce` + documentos)

Desde `backend/`: `openapi --revisar` «openapi.json está al día»; `ruff check` «All checks passed!»; `ruff format
--check` «263 files already formatted»; `mypy` «Success: no issues found in 262 source files»; `lint-imports`
«Contracts: 4 kept, 0 broken»; `esquema_conocido --revisar` «está al día con supabase/huella_esquema.json»;
`pytest tests/unit tests/contrato tests/permisos` «2977 passed, 4 skipped, 9 xfailed in 214.46s». Raíz:
`npm run formato:revisar` «All matched files use Prettier code style!»; `npm run lint` sin errores (construyó
`build/lint` y ESLint no reportó nada).

## 7. Por verificar

* Parte 1 contra `control-entes-prueba` (cuentas de §5 y secreto `CE_PRUEBA_BD_URL`: dependen de Erika).
* Repetir la parte 2 con la corrección de `plan_detalle` (`372abcf`) y con la política `hist_read` corregida.
* El ajuste del repositorio para flujos de forks (aprobación de colaboradores externos).
