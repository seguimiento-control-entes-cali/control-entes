# Script 55 · dependencia del hallazgo validado y funciones nuevas

`supabase/55_dependencia_validado_y_funciones.sql` · lectura previa `supabase/consultas/lectura_previa_55.sql` · reversa
`supabase/consultas/deshacer_55.sql` · prueba `tests/dependencia-y-funciones-55.test.mjs`. Ejecutado el 16-dic-2026 en prueba y producción ([EJECUCION_SCRIPT_55.md](EJECUCION_SCRIPT_55.md)).

| Parte | Decisión |
| --- | --- |
| A · Completar la dependencia de un hallazgo validado | En el script |
| B · Borrar los PDF sueltos | **No se abre el borrado.** Solo la consulta `pdf_sueltos.sql`; el porqué está en §B |
| C · Funciones nuevas cerradas | En el script, también para `authenticated` |

## A · Dependencia de un hallazgo validado

Lo que se importa en un plan ya suscrito entra validado, y ahí la dependencia ya no se podía asignar
(`supabase/50_integridad_planes.sql:148-152`). Desde el 55, Control Interno o el Super administrador pueden completarla así:

| Regla | Si no se cumple, la base responde |
| --- | --- |
| Solo esos dos roles; solo si estaba vacía. Cambiarla o quitarla sigue prohibido. En «enviado», primero se devuelve | «La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto» (el de hoy) |
| En ese guardado no cambia ningún otro dato | «El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado» |
| Si el hallazgo tiene acciones, una de las dependencias que las tienen; si no, cualquiera | «La dependencia del hallazgo validado debe ser una de las que tienen acciones en él» |

No cambian el estado de la formulación, el texto del informe ni las acciones; queda en la auditoría. Vale también en un plan
cerrado. Si las acciones existen pero ninguna tiene dependencia, primero se asigna la de la acción (`40:222-226` lo permite).

**Se completa una sola vez.** Después nadie la cambia desde la aplicación: un hallazgo validado no se devuelve (`40:265`). Si
hay acciones de varias dependencias, o ninguna, un error solo se corrige en el SQL Editor. La pantalla debe pedir confirmación.

**Qué gana la dependencia:** si tiene acciones en el hallazgo, nada nuevo. Si el hallazgo no tiene acciones, pasa a ver el plan y
ese hallazgo; no puede cambiar la causa, agregar acciones, enviarlo ni tocar el plan.

Se reemplaza `pm_hallazgos_integridad_guard` y se conserva su disparador. Por eso el 50 y su reversa ya no se repiten encima: no
reconocen la función y se detienen sin cambiar nada, igual que ya pasa con el 22, 36, 39, 40, 43 y 46. Antes de
deshacer el 50 se deshace el 55.

### Los hallazgos de producción que no la tienen

`supabase/consultas/hallazgos_sin_dependencia.sql` (solo lectura) los lista con la dependencia de sus acciones y una propuesta
cuando todas son de la misma. El 16-dic-2026 eran 5, validados, con 7 acciones y una sola dependencia por hallazgo
(`DEPENDENCIA_DEL_HALLAZGO.md` §3).

**Propuesta, para que la apruebe Erika aparte:** que Control Interno los complete uno por uno, confirmando la dependencia que
propone la consulta. Así queda en la auditoría quién lo decidió. No se recomienda llenarlos con una orden en el SQL Editor: ahí
la guarda no actúa y la auditoría diría «sistema». El script no los llena.

**Cómo se resolvió:** con la autorización de Erika, los 5 se completaron con el script 57 el 18-dic-2026 (`SCRIPT_57.md`, que
explica la diferencia con esta propuesta, y `EJECUCION_SCRIPT_57.md`). La auditoría dice «sistema» y un evento `script-57`
guarda la lista exacta.

En la 3.0 se hace con el botón «Asignar dependencia» del hallazgo (`DEPENDENCIA_DEL_HALLAZGO.md` §3):

1. Es una ventana aparte del formulario del hallazgo (`VentanaCompletarDependencia`, `Formularios.tsx`) y envía únicamente
   `dependencia_id`. El formulario manda todos los campos recortados: un espacio de más en el texto guardado contaría como
   cambio y la base lo rechazaría. Por eso ahí el campo sigue bloqueado.
2. Quién y cuándo: `puedeCompletarDependencia`. Qué se ofrece: `dependenciasParaCompletar`, igual que la base
   (`frontend/src/dominio/formulacion.ts`). No mueve acciones.
3. La demostración aplica la misma regla, con los mismos mensajes.

El backend funciona sin cambios: acepta `dependencia_id` en `PUT /planes/hallazgos/{id}` y devuelve el mensaje de la base
(`backend/tests/integracion/test_planes_escrituras_api.py`).

## B · PDF sueltos: por qué no se abre el borrado

Un PDF queda suelto cuando se sube y después no se registra. Se estudió una política para que quien lo subió lo pudiera borrar.
**El riesgo supera el beneficio.**

**El riesgo: borrar un soporte que se está registrando.** La política decide si el archivo está en uso y Storage lo borra un
momento después; entre los dos puede entrar el registro. No basta con un candado dentro de la política: Storage v1.111 consulta
el permiso en un tramo de la transacción que luego deshace y borra después, como superusuario
(`supabase/storage`, commit `a0fd569`: `src/storage/object.ts`, `deleteObjects`, `authorizeDeleteTargets` y `applyDeleteTargets`;
`src/storage/database/pg.ts`, `testPermission`). Al deshacer ese tramo, PostgreSQL suelta el candado. Se ensayó en PostgreSQL
17.12 local imitando esa secuencia, con el registro entrando en el medio:

| Protección | Resultado |
| --- | --- |
| Solo la política («ningún registro lo usa») | Registro guardado **sin su archivo** |
| La política más un candado (`pg_advisory_xact_lock`) en los dos lados | Registro guardado **sin su archivo** |
| Un disparador en el registro que bloquea la fila del archivo (`for key share`) | El registro se rechaza; no queda ninguno sin archivo |

Solo sirve la tercera, y tiene un costo alto: tres disparadores nuevos en el camino de cerrar requerimientos, reportar
avances y guardar documentos, y `postgres` necesitaría siempre permiso UPDATE sobre `storage.objects`, que es de
`supabase_storage_admin`. Si Supabase lo quita, **nadie podría cerrar un requerimiento**. Ya está recortando permisos de `postgres`
en ese esquema (`migrations/tenant/0080-revoke-extra-lifecycle-postgres-grants.sql`), y Storage publica versiones casi a diario.
Qué versión corre en el proyecto: por verificar.

**El beneficio es pequeño.** La 3.0 revisa antes de subir lo que la base va a exigir, y solo intenta borrar cuando es seguro que la
base rechazó (`frontend/src/datos/supabase/index.ts:149` y `:227-237`). Si se cae la conexión, no lo intenta: esos sueltos
quedarían igual.

Por eso «soportes» sigue sin política de borrado: un soporte registrado no se puede borrar con ninguna cuenta. Los scripts 46, 47,
50, 51 y 53 quedan intactos. La 3.0 no necesita cambios.

**Cómo se limpian.** `supabase/consultas/pdf_sueltos.sql` (solo lectura) lista los archivos sin registro y separa los que se
conservan: los que tuvieron registro alguna vez según la auditoría (un avance eliminado se puede restaurar), los que alguien
descargó y los de menos de un día. Revisa `requerimientos.soporte_path`, `pm_avances.soporte_path` y `archivo_documentos.path`, que
incluye la papelera y los planes firmados; la prueba falla si aparece otra columna con rutas. Erika aprueba la lista y se
borran en el panel de Supabase. Con un día de espera no hay carrera: el registro llega segundos después de la subida.

## C · Funciones nuevas

Una función nueva de `postgres` en `public` nacía ejecutable por cualquiera, por dos caminos: PostgreSQL se lo da a PUBLIC y los
permisos por defecto de Supabase, a `anon` y `authenticated`. La prueba lo reproduce: una función `security definer` sin
permisos escritos la ejecuta la sesión anónima. Ahora nace solo para su dueño y `service_role`.

- **PUBLIC se quita para todos los esquemas.** Quitarlo solo en `public` no tiene efecto: lo de un esquema se suma a lo general
  ([ALTER DEFAULT PRIVILEGES](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html)). Alcanza solo a lo que cree
  `postgres`. Una función que `postgres` cree en otro esquema también necesitará su permiso escrito.
- **También se quita a `authenticated`.** Si un script olvida el permiso, la app falla a la vista en la base de prueba; antes, el
  olvido dejaba la función abierta sin aviso. Regla para todo script nuevo: `grant execute on function … to authenticated`
  para cada función que llame la app o use una política.
- **Lo que existe no cambia.** El script compara los permisos de todas las funciones antes y después y, si difieren, deshace todo.
- **Scripts anteriores.** Repetir cada uno del 12 al 54 encima deja los mismos permisos que antes: ninguno borra funciones, y
  reemplazar una conserva sus permisos. El 42 (ejecutado después, `EJECUCION_SCRIPT_42.md`) deja los mismos con el 55 antes o después. El instalador 00 termina
  igual.
- **Fuera de alcance.** Los permisos por defecto de `supabase_admin`: `postgres` no los puede cambiar.

## Ejecución

Primero `control-entes-prueba` y luego producción:

1. Lectura previa. Debe decir «la del 50», disparador `O`, y en la consulta (3) ninguna fila «(todos los esquemas)» de `postgres`.
   Guardar la huella de permisos de la consulta (2). En la (4), si hay funciones de `postgres` fuera de `public`, anotarlas.
2. Script: 7 columnas en true.
3. Lectura previa otra vez: «la del 55», la **misma** huella de permisos, y en la (3) `postgres` sin `anon`, `authenticated` ni
   PUBLIC (`=X`).
4. `hallazgos_sin_dependencia.sql` y `pdf_sueltos.sql` para dejar el dato.

Cada consulta de la lectura previa se ejecuta por separado: el conector devuelve solo el resultado de la última.

**Extensiones:** no dependen de este cambio. En PostgreSQL 17.12, con `postgres` sin ser superusuario, las funciones de `pgcrypto` y
`citext` instaladas después del 55 son del superusuario y siguen abiertas como siempre. Supabase crea las suyas de la misma forma
([supautils](https://github.com/supabase/supautils)). Excepción: una extensión que se cree con el rol `postgres` nacería cerrada.

## Pruebas

1068 verificaciones en PGlite, sobre una base como producción (sin 24 ni 37) y otra como `control-entes-prueba` (con los dos), ambas
con 43 a 54 y con los permisos por defecto de Supabase; con y sin el 42; por rol; repetición, reversa exacta y vuelta a aplicar.
Sin el 55, la prueba falla. Mutaciones del implementador: 23 de 23 detectadas; las del validador, en `VALIDACION_SCRIPT_55.md`.
