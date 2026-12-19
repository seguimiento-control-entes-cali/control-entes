# Script 59 · Las salidas HTTP de la base (pg_net) solo para el sistema

Archivo: `supabase/59_endurecer_ce_app_salidas.sql`. Lectura previa: `supabase/consultas/lectura_previa_59.sql`.
Reversa: `supabase/consultas/deshacer_59.sql`. Prueba: `tests/endurecer-ce-app-59.test.mjs` (PGlite, con pg_net simulado).

Estado: hecho en el repositorio, **sin validar por otro agente y sin ejecutar en Supabase**.

## Qué problema cierra (riesgo pg_net de `ce_app`: V37-5, L-59, c3 del diagnóstico del 18-dic)

- La extensión `pg_net` es la que usan las tareas programadas para llamar a las funciones del servidor
  (`supabase/21_programar_tareas_boveda.sql:24-35`, `net.http_post` con la cabecera `x-cron-clave`).
- En `control-entes-prueba` se leyó el 7-dic-2026 que **PUBLIC** (todo rol de la base) ejecuta 12 funciones de `net`
  (`http_get`, `http_post`, `http_delete`, `worker_restart`, `wake`…; ninguna `security definer`) y tiene todos los permisos
  sobre `net.http_request_queue` y `net._http_response` (`docs/backend/VALIDACION_SCRIPT_37.md` §4 y §9).
- Por eso el rol del backend `ce_app` (script 37), si alguien tuviera su contraseña o lograra una inyección SQL en el backend,
  podría: hacer que la base envíe peticiones HTTP hacia afuera (llamando a `http_post` o escribiendo directo en la cola, que
  pg_net atiende), leer la cola mientras una tarea espera (ahí pasa `x-cron-clave`) y borrar o meter llamadas. El cambio a
  `authenticated` que hace el backend no lo evita: lo de PUBLIC vale para todos.
- El diagnóstico del 18-dic (`docs/backend/DIAGNOSTICO_CONEXION_18DIC.md`, fila c3) lo pone como condición antes de crear
  `ce_app` en producción (b2).

## Qué cambia

Solo los objetos «de salida», detectados al ejecutar: el esquema `net`, sus funciones, tablas y secuencias, y lo que
pertenezca a las extensiones `pg_net`, `http` y `dblink` donde esté. (En producción la extensión `pg_net` figura en el esquema
`public`, pero sus objetos viven en `net`: P-19 de `PREGUNTAS_ABIERTAS.md`. Por eso se buscan por esquema y por extensión.)

1. **Primero se protege lo que funciona.** Lo que PUBLIC tenía sobre cada objeto se le da por escrito a `postgres` (corre las
   tareas programadas, entre ellas la copia diaria), `supabase_functions_admin` (los webhooks de Supabase) y `service_role`,
   si existen. El dueño (`supabase_admin`) y los superusuarios siempre pueden, no lo necesitan.
2. **Después se quita.** Todo permiso de PUBLIC, `anon`, `authenticated` y `ce_app` (si existe) sobre esos objetos, incluido
   el uso del esquema `net`: así una función nueva de una versión futura de pg_net tampoco queda al alcance.
3. **Queda constancia.** Un evento en `public.eventos_sistema` (origen `script-59`) con los permisos exactos de antes de cada
   objeto. Es lo que usa la reversa. Solo se escribe si algo cambió.

Funciona igual si `ce_app` ya existe (prueba) o si no existe (producción). Como PUBLIC deja de tener esos permisos, un rol que
se cree después (el 37 en producción) **nace sin ese alcance**.

No cambia: datos, tablas ni funciones de la app, tareas programadas, el código de pg_net, `cron`, `vault` ni `extensions`.

## Protección

- Una sola transacción: o se hace todo o no se hace nada.
- **Si quien ejecuta no puede quitar los permisos, se detiene sin cambiar nada** y nombra cada objeto con su dueño. PostgreSQL
  solo deja quitar lo que dio el dueño a quien actúa como dueño (el dueño, un miembro suyo o un superusuario).
- Al final, dentro de la transacción, comprueba que no quedó ningún permiso de PUBLIC, `anon`, `authenticated` ni `ce_app` y
  que los que conservan tienen todo lo que PUBLIC tenía. Si no, se deshace todo.
- Se puede repetir: la segunda vez no encuentra nada, no cambia nada y no escribe evento.
- Sin las palabras que el conector de Supabase rechaza (lo revisa la prueba).

## Si se detiene (lo más probable en Supabase: por verificar)

La documentación de Supabase citada en `VALIDACION_SCRIPT_37.md` §4 («Revoking access to pg_net objects has no effect») dice
que el dueño de esos objetos es `supabase_admin` y que `postgres` no puede revocarlos; `SCRIPT_54.md` («Qué no resuelve»)
repite lo mismo. **Esto no se ha comprobado en nuestras bases**: la lectura previa lo dice antes de ejecutar (columnas
`no_se_pueden_quitar` y `conclusion`, y la consulta 2 con el dueño de cada objeto).

Si la conclusión es «se detendría»:

- **No se ejecuta el 59** (no haría nada: se detiene solo, pero no hace falta intentarlo).
- El riesgo sigue abierto y se decide con DATIC con las opciones de `docs/datic/SEGURIDAD.md` §9.5 (A: aceptar con controles;
  B: limitar por red; C: sacar las tareas de pg_net; D: alojar la base donde DATIC controle las extensiones). Una opción más:
  pedir a soporte de Supabase que quite a PUBLIC esos permisos (lo haría `supabase_admin`); el 59 serviría después para
  comprobarlo (su verificación).
- `ce_app` no debe crearse en producción mientras tanto (B-53b ya exige el «sí» de Erika).

## Por qué el 37 no se cambia

El 37 ya se ejecutó en `control-entes-prueba` con un texto conocido (md5 `9ed3f85378fb55d2d78d5a8cfaeab683`,
`VALIDACION_SCRIPT_37.md` §9); cambiarlo, aunque sea un comentario, cambia esa huella. Y no hace falta: `ce_app` no puede
quedar excluido de lo que tiene PUBLIC (PostgreSQL no lo permite), así que el único arreglo de raíz es quitárselo a PUBLIC, que
es lo que hace el 59. La regla es de orden: **en producción, el 59 (con su verificación en true) va antes del 37**, y después del
37 se repite la verificación del 59: `ce_app_sin_salida` debe seguir en true. Si se prefiere que el 37 lo exija por sí mismo, la
propuesta sería agregarle una columna `sin_salidas_http` igual a `ce_app_sin_salida` del 59; no se hizo para no tocar su huella.

## Riesgos

- **Una tarea programada con otro usuario.** Si alguna tarea de pg_cron que llama a `net.http_post` corre con un usuario que no
  sea `postgres`, `supabase_functions_admin` ni `service_role`, dejaría de poder llamarla. La lectura previa lista esas tareas
  con su usuario (`tareas_con_net`; en producción se espera `respaldo-semanal (postgres, activa)` y `resumen-semanal`, inactiva) y
  la verificación lo comprueba (`tareas_programadas_intactas`).
- **Lo que no se ve en el repositorio.** El proceso de pg_net que envía las llamadas corre como superusuario según su
  configuración (por verificar en Supabase); un superusuario no necesita permisos, así que no debería afectarse. Se confirma
  con la copia diaria siguiente (abajo).
- **Una actualización de pg_net** puede volver a dar permisos a PUBLIC a funciones nuevas. Quitar el uso del esquema lo cubre,
  pero tras una actualización se repite la lectura previa.

## Cómo ejecutarlo (primero en `control-entes-prueba`, luego en producción)

1. `lectura_previa_59.sql` con el mismo usuario que ejecutará el 59 (postgres). Anotar las dos consultas. Debe decir
   `conclusion = se puede ejecutar`. Si dice «se detendría», ver la sección de arriba. Si dice «nada que hacer», ya está hecho.
2. `59_endurecer_ce_app_salidas.sql`. La verificación debe dar **5/5 true**: `public_sin_salida`, `cuentas_sin_salida`,
   `ce_app_sin_salida`, `postgres_conserva_net`, `tareas_programadas_intactas`.
3. `lectura_previa_59.sql` otra vez: `con_permiso_ajeno = 0`, `ce_app_alcanza = 0`, `conclusion = nada que hacer`.
4. Al día siguiente: comprobar que la copia de las 11 p. m. salió (evento «Copia de seguridad creada» en `eventos_sistema` y
   su archivo en el depósito). Es la prueba real de que `postgres` sigue llamando a `net.http_post`.

## Cómo volver atrás

`supabase/consultas/deshacer_59.sql`, **solo con el «sí» de Erika** (vuelve a abrir el riesgo). Lee el último evento
`script-59` y deja cada objeto con exactamente los mismos permisos de antes (quién, qué y con opción de conceder): devuelve lo
quitado y quita lo que el 59 dio por escrito. Los devuelve el dueño, que es quien los había dado. Comprueba el resultado y deja
un evento `script-59-reversa`. Se puede repetir; volver a aplicar el 59 después también funciona.

## Pruebas (PGlite, sin Supabase)

`tests/endurecer-ce-app-59.test.mjs` simula la forma de pg_net de Supabase (esquema `net` de `supabase_admin`, cola,
respuestas y cinco funciones que escriben en la cola, todo para PUBLIC, y además ejecución dada a `anon` y `authenticated`) y
una tarea de pg_cron de `postgres`:

1. **Como producción** (sin `ce_app`): se reproduce el riesgo; el 59 lo cierra; repetirlo no cambia nada; el 37 después crea
   `ce_app` sin alcance y pasa su verificación; la reversa deja los permisos idénticos a los de antes, y el 59 se puede volver a
   aplicar.
2. **Como `control-entes-prueba`** (con `ce_app`): `ce_app` alcanzaba `net`; después del 59, ni solo ni como `authenticated`.
3. **Dueño ajeno** (quien ejecuta no es superusuario ni miembro de `supabase_admin`): se detiene, no cambia nada, y la lectura
   previa lo anticipa.
4. **Miembro del dueño** sin ser superusuario: funciona.
5. Una tarea de pg_cron de otro usuario queda marcada (`tareas_programadas_intactas = false`).
6. Sin pg_net (proyecto nuevo): no hace nada, todo en true.
7. La verificación, corrida sola sin el 59, marca el riesgo en false.

En PGlite `postgres` es superusuario (en Supabase no): por eso «los que conservan siguen pudiendo» se prueba con
`supabase_functions_admin` y `service_role`, que no lo son. `CE_PROBAR_COMO=antes` (sin el 59) hace fallar la prueba.

## Por verificar en Supabase

- Dueño real y quién dio cada permiso de los objetos de `net` (lectura previa, consulta 2): define si el 59 se puede ejecutar.
- Las firmas reales de las funciones de pg_net 0.20.4 (la verificación no depende de ellas: busca por nombre).
- Que la copia diaria siga saliendo después de ejecutarlo.
- Si hay webhooks de Supabase o algo más que use `net` con otro rol (la lectura previa muestra los permisos de cada uno).
