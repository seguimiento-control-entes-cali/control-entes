# Validación del script 37 (rol `ce_app`), del flujo de prueba real y de la guía para Erika

Fecha: 7-dic-2026. Validador independiente (agente aparte del implementador). Rama validada:
`fix/script-37-listo-prueba` en 974674b (ya con main 0d23404). Correcciones en la rama `validar/script-37`.
No se tocó Supabase (ni prueba ni producción), no se escribió ningún secreto y no se hizo push a main.

## Veredicto

**APROBADO CON CORRECCIONES** (las correcciones ya están hechas y probadas en `validar/script-37`). Con ellas, el 37
se puede ejecutar en `control-entes-prueba` (B-40) tras su lectura previa. Para **producción** (B-53b) queda abierto
el riesgo de pg_net (sección 4), que no se puede cerrar desde el 37 y debe decidirse antes, con DATIC.

Resumen de lo encontrado:

| # | Hallazgo | Gravedad | Estado |
|---|---|---|---|
| V37-1 | El flujo podía publicar la contraseña de `ce_app` en el registro de Actions (repositorio PÚBLICO): pytest, con su formato largo, imprime los argumentos de cada función del recorrido del error, y GitHub solo oculta el valor COMPLETO del secreto, no la contraseña sola | Alta | Corregido: `::add-mask::` de la contraseña (tal cual y decodificada) antes de todo y `--tb=short` |
| V37-2 | La guarda de la cadena aceptaba: varios servidores separados por coma (asyncpg probaría el primero, ajeno a Supabase, con la contraseña), la coma codificada `%2C`, ninguna `sslmode` o `sslmode=disable/prefer` (conexión sin cifrar posible), otra base y el ref de producción codificado (`%70`) | Media | Corregido en `guardas.py`; 8 casos nuevos que fallan sin la corrección |
| V37-3 | La guía mandaba escribir la contraseña en el SQL Editor: queda en su historial y, si la orden falla (p. ej. `ce_app` aún no existe), Supabase la deja en claro en el registro de errores | Media | Corregido: al SQL Editor va la huella SCRAM-SHA-256 calculada en PowerShell; la contraseña solo va al secreto |
| V37-4 | La verificación solo miraba las pertenencias DIRECTAS de `ce_app`. SET ROLE sigue la cadena: si `authenticated` fuera miembro de otro rol, `ce_app` llegaría a él; si otro rol pudiera cambiarse a `ce_app`, llegaría a `authenticated` | Media | Corregido: columna nueva `solo_llega_a_authenticated` (16 columnas) y `createrole_self_grant` en la lectura previa |
| V37-5 | pg_net: PUBLIC tiene TODOS los permisos sobre la cola y las respuestas de pg_net; en la cola esperan las llamadas de las tareas programadas con `x-cron-clave` | Media (prueba) / por decidir (producción) | Documentado en el 37, la lectura previa (7) y (8) y aquí; no se puede revocar desde el 37 |
| V37-6 | El comentario del 37 decía que Supabase da a PUBLIC «lectura» del esquema net; la fuente dice TODOS los permisos | Baja | Corregido |
| V37-7 | `test_sin_admin_option_sobre_authenticated_se_detiene_antes_de_cambiar_nada` dejaba suelto el rol `ce_prueba_sin_admin` (es de todo el servidor) si fallaba a mitad, y rompía la corrida siguiente (me pasó con una mutación) | Baja | Corregido: `rollback` y `drop role if exists` en el `finally` |
| V37-8 | Comentario de `tests/rol-aplicacion.test.mjs` decía «13 columnas» y comprobaba 15 | Baja | Corregido (ahora 16) |

## 1. Pruebas repetidas por el validador (salidas reales)

Equipo de Erika, Node 24.22.1, PostgreSQL 17.12 portátil (127.0.0.1:54329), uv 0.13.12 / Python 3.12.16.

Sobre 974674b, sin cambios (antes de corregir):

- `npm run formato:revisar` → «All matched files use Prettier code style!»
- `npm run lint` → `lint salida=0`
- `npm test` con `CE_PGLITE=<repositorio principal>/frontend` → `test salida=0`; «OK: 189 verificaciones del script 37
  (rol ce_app)» en las dos zonas; «Todas las pruebas pasaron en UTC y America/Bogota.»; 0 suites omitidas (búsqueda de
  «omitid» y «se omite» en la salida: 0).
- backend: `ruff check` «All checks passed!»; `ruff format --check` «160 files already formatted»; `mypy` «Success: no
  issues found in 159 source files»; `lint-imports` «Contracts: 4 kept, 0 broken.»
- `pytest tests/integracion/test_rol_aplicacion.py tests/unit/test_flujo_prueba_real.py
  tests/unit/test_prueba_real_guardas.py tests/prueba_real` con `CE_EXIGIR_BD=1` → «82 passed, 6 skipped» (las 6
  omitidas son las reales: falta `CE_PRUEBA_BD_URL`, como debe ser fuera del flujo manual).

Mutaciones del 37 (cada una en el 37 y en el 00 regenerado; restaurado con `git checkout` después de cada una):

| Mutación | PGlite (`tests/rol-aplicacion.test.mjs`) | PostgreSQL 17.12 (`test_rol_aplicacion.py`) |
|---|---|---|
| Quitar el rechazo de `req.%` | salida 1: «alter role all set req.interno = '1': sin_ajustes_peligrosos_para_todos_los_roles» | 3 failed, 61 passed |
| Quitar el paso 0 (ADMIN OPTION) | salida 1: «sin ADMIN OPTION se detiene con mensaje claro: permission denied to alter role» | 2 failed, 62 passed |
| Anular la exigencia de security definer (`where false`) | salida 1: «public.current_rol() ejecutable por PUBLIC se detecta» | 4 failed, 60 passed (2 de la columna; las otras por el rol suelto de V37-7, ya corregido) |
| Anular la columna nueva `solo_llega_a_authenticated` (`true`) | salida 1: «se detecta: authenticated miembro de otro rol» | 2 failed, 65 passed |

Pruebas de la guarda (V37-2): sin la corrección de `guardas.py`, «8 failed, 15 passed»; con ella «23 passed».

Después de las correcciones (rama `validar/script-37`): ver la sección 7.

## 2. Seguridad del script 37

- **Privilegios mínimos.** `create role ce_app login noinherit` (`37:81`): los valores por omisión de CREATE ROLE ya son
  NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION; una sola pertenencia,
  `grant authenticated to ce_app with inherit false, set true` (`37:109`), sin ADMIN. Es lo mínimo para el patrón
  `set local role authenticated`. Recomendación (no bloquea): fijar un límite de conexiones a `ce_app` cuando se mida
  el pool (la base de conocimiento de Supabase «Custom role inherits privileges…» lo recomienda; el valor depende del
  pooler: por verificar en B-44).
- **No lee tablas por sí mismo** ni ejecuta funciones privilegiadas: lo prueban PGlite (198 verificaciones) y
  PostgreSQL 17.12 (todas las tablas de public, auth y storage dan «permission denied»; las siete funciones
  privilegiadas también). En Supabase real queda lo que da PUBLIC (sección 4).
- **No puede hacerse superusuario ni cambiarse a postgres, service_role, anon o authenticator**: no es miembro de
  ellos (pruebas de PostgreSQL 17.12 con inicio de sesión real como `ce_app`) y, con V37-4, la verificación exige que
  por la cadena de pertenencias solo llegue a `authenticated` y que nadie (salvo superusuarios) llegue a `ce_app`.
  Comprobado además que heredar de `ce_app` sin SET no permite cambiarse a `authenticated` (`pg_has_role(..., 'SET')`
  falso; prueba en PGlite).
- **Idempotente y en una sola transacción**: `begin` (`37:59`) y `commit` (`37:115`); pasos 0 a 2 en bloques que se
  detienen sin cambiar nada. Volver a ejecutarlo corrige una pertenencia con herencia (prueba
  `test_reejecutar_corrige_una_pertenencia_con_herencia`) y no toca la contraseña.
- **Verificación final**: 16 columnas, todas deben salir `true`; cada una tiene una prueba que la hace salir `false`.
  Las consultas de información (lista de funciones y tablas ajenas) no son pruebas: se leen.
- **No cambia nada de la 3.0 ni de las tablas**: el diff del 37 contra main solo toca roles; la verificación de
  `npm test` (RLS y demás suites) pasa igual; el 00 se regeneró con `node scripts/generar-instalador.mjs`.
- Ninguno de los tres archivos SQL contiene la palabra que rechaza el conector (prueba en PGlite y en pytest).

Nota: el paso 0 solo se comprueba con PostgreSQL 16 o más (`37:67-68`). En 15 o menos no aplica; producción y prueba
son 17.11 (CLAUDE.md). Sin el paso 0, la transacción igual se deshace (mutación de arriba), pero con un mensaje menos
claro.

## 3. Flujo `.github/workflows/backend-prueba-real.yml`

- Solo `workflow_dispatch` (`:11`), `permissions: contents: read` (`:15`), `persist-credentials: false` (`:33`),
  acciones fijadas por huella de 40 caracteres (checkout v4.4.0, setup-uv v10.4.1, las mismas que `backend.yml`).
- El secreto llega solo a los dos pasos `run` propios; ninguna acción de terceros lo recibe (prueba
  `test_el_secreto_solo_llega_a_los_pasos_propios_y_nunca_a_acciones_de_terceros`). Sí lo ven las librerías de Python
  del paso de pruebas (asyncpg, pytest), instaladas exactas desde `uv.lock`: inevitable para conectarse.
- **V37-1 (corregido).** Comprobado en este equipo con una prueba de juguete: con el formato largo, pytest imprimió
  `params = P(user='ce_app.x', password='CLAVESECRETA123')`; con `--tb=short`, 0 apariciones. GitHub oculta el
  secreto completo, no partes. Ahora: `::add-mask::` de la contraseña y de su versión decodificada antes de cualquier
  otra orden (`:42-50`) y `--tb=short` (`:77`). La guarda se ejecutó con bash: cadena de prueba → salida 0 y las dos
  líneas `::add-mask::`; ref de producción en MAYÚSCULAS → salida 1 «DETENIDO»; otra → salida 1; vacía → salida 1.
  Prueba nueva que la ejecuta con bash en Linux (`test_la_guarda_del_flujo_ejecutada_con_bash`, se omite en Windows).
- **Guarda contra producción.** Primera barrera (bash, `nocasematch`): busca el ref en el texto tal cual. Segunda
  (`guardas.py`): exige usuario EXACTO `ce_app.znyodmfsuqegjhaknggt` tras decodificar. El pooler compartido elige el
  proyecto por ese usuario (`[ROLE].[PROJECT-REF]`, documentación «Connect to your database»), así que una cadena que
  pase la segunda barrera no puede llegar a producción aunque traiga el ref codificado; aun así, desde V37-2 el ref
  se busca también decodificado. Las opciones `user=`/`host=` en la cadena no reemplazan lo que ya trae la dirección
  (leído en `asyncpg/connect_utils.py`, se usan solo si faltan) y desde V37-2 se rechazan.
- **backend-puerta no queda bloqueada**: es un flujo aparte, no es comprobación obligatoria y no se dispara en PR.
  `scripts/detectar-cambios-backend.mjs` incluye el flujo nuevo para que sus pruebas de forma corran en `backend.yml`
  (prueba en `tests/detectar-cambios-backend.test.mjs`).

## 4. pg_net: ¿puede `ce_app` leer claves? (riesgo declarado por el implementador)

Fuentes (documentación oficial de Supabase):
- «Custom role inherits privileges that were not explicitly granted»
  (https://supabase.com/docs/guides/troubleshooting/custom-role-inherits-privileges-that-were-not-explicitly-granted-ddaa1c):
  con pg_net activo, cualquier rol que pueda conectarse puede leer las cabeceras que pg_net tiene en cola, incluidas
  claves; `noinherit` no cambia lo dado a PUBLIC; no se puede revocar sin afectar a Supabase.
- «Revoking access to pg_net objects has no effect»
  (https://supabase.com/docs/guides/troubleshooting/revoking-access-to-pg_net-objects-has-no-effect-0bbc16): PUBLIC
  tiene TODOS los permisos (leer y cambiar) sobre `net.http_request_queue` y `net._http_response`; el dueño es
  supabase_admin y un rol solo revoca lo que él concedió; PostgreSQL no excluye a un rol de lo dado a PUBLIC.
  `anon` y `authenticated` no llegan porque no inician sesión y `net` no está en la Data API.
- «pg_net» (https://supabase.com/docs/guides/database/extensions/pg_net): las llamadas en espera están en
  `net.http_request_queue` (con sus cabeceras) y «Upon execution, they are deleted»; las respuestas quedan 6 horas en
  `net._http_response` (la página no aclara si guarda cabeceras de la llamada).

En el repositorio: las tareas programadas mandan `x-cron-clave` = secreto `ce_resumen_clave` de la bóveda
(`supabase/21_programar_tareas_boveda.sql:26-27` y `:32-33`; `25_programar_avisos.sql:21-22`, el 25 no está en
producción), y con esa clave la función `respaldo` crea copias sin sesión (`supabase/functions/respaldo/index.ts:72-74`)
y borra las que pasen de 14 (`:40`, `:147-149`; minuto distinto por copia, `:53`).

Conclusión: **sí**. `ce_app` es el primer rol del proyecto pensado para iniciar sesión desde fuera además de
`postgres`; quien tenga su contraseña (o una inyección SQL en el backend) puede leer la cola mientras una llamada
espera (segundos, a las 04:00 UTC) y además insertar o borrar llamadas en ella (permisos de escritura). El
`set local role authenticated` no lo evita: lo dado a PUBLIC vale para todos. **No se puede mitigar desde el 37**
(REVOKE a `ce_app` no quita lo de PUBLIC y el dueño es supabase_admin).

Recomendación:
1. PRUEBA (B-40): seguir. Datos ficticios; la clave de la bóveda de prueba es solo de la prueba. Ejecutar antes la
   lectura previa: (7) debe mostrar solo las dos tablas de `net`; (8) — nueva — dice qué funciones de `net`, `vault` y
   `cron` ejecuta PUBLIC (si sale algo de vault que descifre secretos: NO ejecutar el 37 y revisar).
2. PRODUCCIÓN (B-53b), antes del «sí»: (a) tratar la contraseña de `ce_app` como la `service_role` (con ella se puede
   hacer pasar por cualquier usuario, que es más grave que la cola de pg_net); (b) candado de código en el backend que
   prohíba nombrar `net.`, `vault.` y `cron.` en el SQL (como B-22b); (c) estudiar con DATIC las restricciones de red
   del proyecto para conexiones directas y del pooler (por verificar en la documentación de Supabase y el plan);
   (d) cambiar `ce_resumen_clave`/`RESUMEN_CLAVE` si la contraseña de `ce_app` se expusiera alguna vez; (e) considerar
   que `respaldo` no acepte dos copias en pocos minutos (hoy repetir la llamada 14 veces en minutos distintos
   desplazaría las 14 copias del depósito; la copia externa semanal de GitHub no se afecta).

## 5. Guía para Erika (`docs/backend/GUIA_PRUEBA_REAL_B41.md`)

- Corregida (V37-3). Base: «Provisioning Postgres role credentials without exposing them in logs»
  (https://supabase.com/kb/troubleshooting/provisioning-credentials-without-log-exposure): Supabase oculta la
  contraseña solo en la orden con comillas simples que sale bien; si falla, el registro de errores la deja en claro;
  pide no dejar secretos en el historial del SQL Editor.
- Ahora PowerShell genera la contraseña (64 hexadecimales, `RandomNumberGenerator`) y la orden
  `alter role ce_app password 'SCRAM-SHA-256$4096:…'`. Comprobado en este equipo: (1) con la sal de una huella que
  calculó PostgreSQL 17.12 para una contraseña conocida, el cálculo de PowerShell dio exactamente la misma huella
  («iguales: True»); (2) con el bloque tal cual está en la guía, Python (hashlib/hmac, cálculo independiente) obtuvo la
  misma StoredKey y ServerKey («StoredKey igual: True», «ServerKey igual: True»); (3) PostgreSQL guardó la huella tal
  cual en un rol de ensayo dentro de una transacción deshecha (`guardado_tal_cual = t`). La contraseña de ensayo se
  borró de la carpeta temporal.
- Claude nunca escribe ni ve la contraseña: Erika la genera, pega la huella en el SQL Editor y la cadena en GitHub.
- Que Supabase guarde historial del SQL Editor: **por verificar**; con la huella deja de importar.

## 6. Plan (`docs/backend/PLAN_CONSTRUCCION.md`)

Lo que decía era cierto para 974674b (B-20 `[~]`, B-40 y B-41 sin ejecutar, B-43 `[~]` sin correr). Se agregó en esas
cuatro filas (y solo en ellas, por el PR #119) el resultado de esta validación.

## 7. Después de las correcciones (rama `validar/script-37`)

- `npm run formato:revisar` → salida 0; `npm run lint` → salida 0.
- `npm test` con `CE_PGLITE` → salida 0; «OK: 198 verificaciones del script 37 (rol ce_app)» y «OK: 55 verificaciones
  del instalador completo (00_instalar_todo.sql)» en las dos zonas; «Todas las pruebas pasaron en UTC y
  America/Bogota.»; 0 omitidas.
- backend: `ruff check` «All checks passed!»; `ruff format --check` «160 files already formatted»; `mypy` «Success: no
  issues found in 159 source files»; `lint-imports` «Contracts: 4 kept, 0 broken.»
- pytest (PostgreSQL 17.12, `CE_EXIGIR_BD=1`) de `test_rol_aplicacion.py`, `test_flujo_prueba_real.py`,
  `test_prueba_real_guardas.py`, `test_candados_sql.py` y `tests/prueba_real`: «521 passed, 10 skipped, 9 xfailed in
  94.96s». Omitidas: las 6 reales (sin secreto, como debe ser) y las 4 de la guarda ejecutada con bash (solo en Linux;
  la misma guarda se ejecutó a mano con bash en este equipo, sección 3). Los 9 xfailed son límites conocidos de
  `test_candados_sql.py`, ajenos al 37.
- Las 6 pruebas REALES (`tests/prueba_real/test_conexion_real.py`) corridas contra PostgreSQL 17.12 local (base
  ficticia con el 00, `ce_app` con contraseña aleatoria en memoria; la guarda de servidor apagada SOLO para esa corrida
  con un complemento en la carpeta temporal): «1 failed, 5 passed». La que falla es
  `test_solo_puede_cambiarse_a_authenticated` con «role "authenticator" does not exist»: la base local simula Supabase
  sin el rol `authenticator` (en Supabase existe; es el de la Data API). No es un defecto del 37; en
  `control-entes-prueba` se espera «permiso denegado». Las otras 5 (sesión como `ce_app`, parámetros sin sentencias
  preparadas, sin leer tablas ni ejecutar security definer, `auth.uid()` con claims locales, pool y
  `contexto_de_usuario` con reutilización) pasan. El pooler real sigue sin probar.

## 8. Por verificar en Supabase real

1. Lectura previa en `control-entes-prueba`: `puede_dar_authenticated`, `supautils.*`, `createrole_self_grant`, (5)
   ajustes de `authenticated`, (7) solo `net.http_request_queue` y `net._http_response`, (8) funciones de net, vault y
   cron ejecutables por PUBLIC.
2. Que las 16 columnas salgan `true` en la prueba (en especial `solo_llega_a_authenticated` con el `postgres` de
   Supabase, que no es superusuario y queda con ADMIN sobre `ce_app` al crearlo).
3. Que el pooler compartido acepte `ce_app.znyodmfsuqegjhaknggt` con una huella SCRAM puesta a mano y que `set local
   role` y los `set_config` locales funcionen por él (las 6 pruebas reales; aquí solo corrieron contra PostgreSQL local).
4. El nombre exacto de la opción «Transaction pooler» en el botón Connect del panel.
5. Si el registro de la base de Supabase muestra algo de la orden con la huella (no debería importar).

## 9. Ejecución en `control-entes-prueba` (Claude, 7-dic-2026 en la noche; «sí» de Erika del 7-dic para la prueba)

Script tomado de `origin/main` 4aa2189 (md5 del archivo 9ed3f85378fb55d2d78d5a8cfaeab683, 253 líneas, sin «drop»).
Se ejecutó el bloque `begin … commit` tal cual (sin los comentarios) y después la verificación.

- **Lectura previa** (punto 1 de la §8): PostgreSQL 170011, usuario `postgres` sin superusuario, con CREATEROLE y
  `puede_dar_authenticated` = true; `supautils` reserva `authenticated*` (no impidió el GRANT); `createrole_self_grant`
  vacío; `ce_app` no existía; sin ajustes persistentes `request.%`, `pm.%` ni `req.%`.
- **Ejecución:** sin error.
- **Verificación** (punto 2): las 16 columnas en `true`, también `solo_llega_a_authenticated`.
- **Pertenencias reales:** `ce_app` → `authenticated` (admin false, inherit false, set true, la concedió `postgres`) y
  `postgres` → `ce_app` (admin true, inherit false, set false, la concedió `supabase_admin`: es la que PostgreSQL 16+ da
  a quien crea el rol). `ce_app` queda **sin contraseña**: nadie puede entrar con él hasta que Erika la fije
  (`GUIA_PRUEBA_REAL_B41.md`).
- **Funciones de `public` que `ce_app` ejecuta sin cambiar de rol:** las 5 previstas (`audit_hash`, `org_key`,
  `pm_interno`, `pm_misma_operacion` y `pm_resolucion_de`), más funciones de disparador. Ninguna security definer
  invocable.
- **Objetos fuera de `public` con permiso por PUBLIC:**
  - lista (son seis tablas, más que las dos de `net` que la §4 esperaba ver en la lectura (7)):
    `extensions.pg_stat_statements(_info)`, `cron.job`, `cron.job_run_details`, `net.http_request_queue` y
    `net._http_response`;
  - `ce_app` NO tiene USAGE sobre los esquemas `cron`, `extensions`, `vault`, `auth` ni `storage`, así que de esa
    lista solo alcanza los dos de `net` (riesgo de la §4, que se decide con DATIC antes de B-53b).
- **Después:** auditoría con 50 filas, igual que antes. Producción: **NO ejecutado** (B-53b exige el «sí» aparte).

- **Lectura (8)** (repetida por Claude después de la ejecución, solo lectura, 7-dic-2026): PUBLIC ejecuta 12
  funciones de `net` (entre ellas `http_get`, `http_post`, `http_delete`, `worker_restart` y `wake`) y 5 de `cron`
  (`schedule` y `unschedule` en sus dos formas, y `job_cache_invalidate`); de `vault`, ninguna; ninguna de las 17 es security definer. `ce_app` no tiene
  USAGE sobre `cron`, así que no alcanza esas 5. Las 12 de `net` SÍ las alcanza: además de leer la cola (§4), `ce_app`
  podría hacer que la base envíe peticiones HTTP hacia afuera (deducido de la lista de funciones, no probado). Esto amplía el riesgo de la §4 y se decide con DATIC
  antes de B-53b. No afecta a `control-entes-prueba` mientras `ce_app` no tenga contraseña.

Siguen por verificar los puntos 3 a 5 de la §8. Dependen de que Erika fije la contraseña y cree el secreto
`CE_PRUEBA_BD_URL`.
