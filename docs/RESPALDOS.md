# Copias de seguridad y restauración

## Qué se respalda
La función `respaldo` (supabase/functions/respaldo) guarda en el bucket privado `respaldos` un archivo
`respaldo_AAAA-MM-DD_HHMM.json.gz` con **todas las tablas de la app** (28 tablas en el repositorio; producción no tiene
`pm_avisos`. La versión del repositorio incluye `descargas`; la que está desplegada en producción todavía no, hasta desplegarla
tras el script 56: mientras tanto esos registros quedan en la auditoría. Tablas: requerimientos, histórico,
planes de mejoramiento, directorio, notificaciones, cuentas, configuración, auditoría, etc.) y la lista de
carpetas de soportes PDF. Se conservan las **14 copias más recientes** (desde el despliegue de la función con `CONSERVAR = 14`; antes eran 12, que con la copia diaria del script 38 serían solo 12 días: ver «Copia diaria (script 38)»).

**Formato 3 (desde la versión 2.6.1, requiere `supabase/23_respaldo_texto.sql`).** Cada tabla se guarda como el
texto JSON que genera PostgreSQL (función `respaldo_lote`), sin pasar por números de JavaScript. Así los decimales
quedan exactos (`100.00` no se vuelve `100`) y, con ellos, la copia de cada fila que guarda la auditoría: después
de restaurar, la cadena de huellas SHA-256 verifica igual que antes. Si el 23 no se ha ejecutado, la función hace
la copia en el formato 2 y deja un aviso en *Salud del sistema*.

En el **formato 2** (copias anteriores) los decimales terminados en cero pierden sus ceros. Los datos se restauran
bien (las columnas tienen 2 decimales fijos), pero la verificación de la cadena de auditoría falla desde el primer
registro de planes de mejoramiento con un decimal así.

No incluye: los archivos PDF de soporte (siguen en el bucket `soportes`) ni las contraseñas de los usuarios
(las administra Supabase Auth).

### Qué tablas entran y cómo se agrega una nueva
La lista está en tres sitios que deben decir lo mismo: `TABLAS` de `supabase/functions/respaldo/index.ts` (con el orden de
restauración), `respaldo_lote()` (la del último script que la define, hoy el 56) y `scripts/generar-instalador.mjs`.
`tests/respaldo.test.cjs` la compara con **todas** las tablas de `supabase/huella_esquema.json` y falla si una no está ni en la
copia ni en la lista `EXCLUIDAS` de esa prueba, con su razón (hoy no hay ninguna). Los demás caminos no tienen lista propia: la
copia externa de GitHub descarga el archivo completo y `scripts/restaurar-respaldo.mjs` usa la lista que trae la copia.

**Registro de descargas (tabla `descargas`, script 53).** Entra en la copia con `supabase/56_copia_incluye_descargas.sql` y la
función `respaldo` de esa misma versión. Mientras no estén los dos, la copia diaria sigue saliendo sin esa tabla (cada descarga
queda además en la auditoría, que sí se copia). **Estado:** los dos están en producción (`docs/backend/EJECUCION_SCRIPT_56.md` (repositorio privado control-entes-documentos));
la copia automática del 17-dic-2026 a las 11 p. m. (`respaldo_2026-12-17_2300.json.gz`, 416 KB) salió cifrada, con `descargas`
en el conteo (0 filas) y sin el aviso «Copia SIN descargas». **Orden para activarlo**, primero en `control-entes-prueba` y después en producción:

1. `supabase/consultas/lectura_previa_56.sql`: debe decir `antes del 56`, `true` y `descargas`.
2. `supabase/56_copia_incluye_descargas.sql`: las cuatro columnas en `true`. Con la función anterior nada cambia todavía.
3. Guardar la versión actual de la función y desplegar `respaldo` (`index.ts` y `cifrado.js`, *Verify JWT* apagado como hoy).
4. Sin sesión debe responder 401. Crear una copia desde Configuración: el evento «Copia de seguridad creada» debe decir formato 3,
   `cifrada: true` y traer `descargas` en el conteo, sin el aviso «Copia SIN descargas».

Al revés (la función antes que el script) tampoco se pierde la copia: sale sin esa tabla y deja ese aviso en *Salud del sistema*.
**Volver atrás:** desplegar la versión guardada de la función; si hace falta, `supabase/consultas/deshacer_56.sql`. Las copias ya
hechas con `descargas` se siguen restaurando: el script de restauración no depende de la función.

## Cuándo se hace
- **Automática:** **todos los días a las 11:00 p. m.** (hora de Colombia). La tarea la crea
  `supabase/21_programar_tareas_boveda.sql` y `supabase/38_respaldo_diario.sql` la vuelve diaria (hallazgo AD-6). En producción
  el 38 se ejecutó el 5-dic-2026 (antes era cada domingo a las 11:00 p. m.); la primera copia diaria es la del 5-dic 11:00 p. m.
  (verificada el 6-dic-2026, solo lectura: `respaldo_2026-12-05_2300.json.gz`, 414 KB, formato 3, evento info; 8 copias en el depósito). Ver «Copia diaria (script 38)».
- **Manual:** Configuración → Copias de seguridad → *Crear copia ahora* (solo el Super administrador, con su código de dos pasos).
- **Fuera de Supabase:** descargue una copia a un equipo o carpeta institucional al menos una vez al mes
  (*Descargar* en la misma tarjeta). Una copia que solo vive en el mismo proveedor no protege si se pierde el proyecto.

## Copia diaria (script 38)
**Estado (5-dic-2026, ejecutado; registro del coordinador en las instrucciones permanentes del proyecto).**
- **Prueba (`control-entes-prueba`):** función `respaldo` versión 6 (`CONSERVAR = 14`) desplegada; 21 semanal ejecutado y después
  el 38: verificación 7/7 `true` (jobid 1 pasa a `0 4 * * *`). OJO: en prueba la llamada de la tarea todavía responde HTTP 401
  porque el secreto `ce_resumen_clave` de la bóveda no coincide con `RESUMEN_CLAVE` de las funciones de prueba; lo iguala Erika
  (los secretos no los escribe Claude). Hasta entonces la prueba no genera copias programadas. No afecta a producción.
- **Producción (~9:15 p. m.):** (1) función `respaldo` de la versión 5 a la 6 (`CONSERVAR = 14`, Verify JWT apagado como antes;
  llamada sin sesión: 401, lo correcto). (2) Lectura previa igual a la de la mañana: `respaldo-semanal` jobid 2, `0 4 * * 1`,
  activa; los 2 secretos presentes; 7 copias guardadas; las 3 últimas corridas (15, 22 y 29-nov) `succeeded`. (3) 38 ejecutado:
  verificación 7/7 `true`; jobid 2 queda `0 4 * * *`. Primera copia diaria: 5-dic 11:00 p. m. (archivo
  `respaldo_2026-12-05_2300.json.gz` y su evento en Salud del sistema): **verificada el 6-dic-2026** (solo lectura en producción:
  414 KB, evento info «Copia de seguridad creada», formato 3, 6-dic 04:00 UTC; 8 copias en el depósito). Con 7 copias y límite de 14,
  el borrado de la más vieja empieza en la ejecución diaria 8 (15 − 7).
- **Diferencia entre lo desplegado y el repositorio (solo un comentario).** La función desplegada (versión 6, 5-dic-2026, desde
  main eb6379d) dice en su encabezado «los domingos a las 11:00 p. m.»; el repositorio ahora dice «todos los días a las 11:00 p. m.
  (script 38)» (`supabase/functions/respaldo/index.ts:7`). Es solo un comentario: el código es el mismo y no hace falta volver a
  desplegar; se iguala en el próximo despliegue que haga falta por otra razón.
- **Pasos posteriores hechos (rama `docs/copia-diaria-textos`):** `MAX_DIAS` de la copia externa bajado a 3 y textos de
  Configuración (2.6.2 y 3.0) actualizados (ver «Copia externa (GitHub) y la copia diaria» y «Texto de la app» más abajo).

**Qué es (hallazgo AD-6, decisión de Erika del 5-dic-2026).** `supabase/38_respaldo_diario.sql` cambia SOLO el horario de la
tarea de pg_cron `respaldo-semanal`: de `0 4 * * 1` (domingo 11:00 p. m. de Colombia) a `0 4 * * *` (todos los días,
04:00 UTC = 11:00 p. m. de Colombia, que es UTC-5 todo el año). No cambia el comando de la tarea (sigue leyendo la
dirección y la clave de la bóveda), ni su estado (activa), ni toca `resumen-semanal` (desactivado a propósito), ni la
función `respaldo`, ni borra ninguna copia. Es idempotente y, si algo no es lo esperado, se detiene sin cambiar nada.
El nombre «respaldo-semanal» se conserva a propósito: así la tarea mantiene su historial y, si alguien vuelve a ejecutar el
21 (que también quedó con el horario diario), no se crea una segunda tarea de copias. Renombrarla es una mejora opcional aparte.

**Por qué las 11:00 p. m.:** es la hora de hoy, fuera del horario de trabajo, y el archivo lleva la hora de Colombia
(`respaldo_AAAA-MM-DD_2300.json.gz`, `supabase/functions/respaldo/index.ts:59`), así que el nombre coincide con el día trabajado.

**Cuánto dato se puede perder (RPO).** Antes, hasta 7 días de trabajo; con la copia diaria, hasta **1 día** (lo hecho
desde las 11:00 p. m. anteriores). Esto es solo la frecuencia de la copia: el tiempo de recuperación (RTO) y el simulacro
periódico siguen pendientes con DATIC (AD-6). La copia sigue viviendo en el mismo proyecto de Supabase (hallazgo F-1): la
protege de errores y borrados, no de la pérdida del proyecto; para eso está la copia externa.

**Cuántas copias se conservan (decisión de Erika, 5-dic-2026): 14, dos semanas.** La función `respaldo` borra todo lo que
pase de `CONSERVAR` copias (`supabase/functions/respaldo/index.ts:46`; borrado en `:161-164`): lista el depósito, lo ordena por
nombre (que lleva la fecha, de la más nueva a la más vieja) y borra lo que pase del límite. Cuenta **todas** las copias, también las
manuales. Con el valor de antes (12) y una copia por día, el borrado empezaba en cuanto hubiera más de 12 copias: si hoy hay N, desde
la ejecución diaria 13 − N (con 12 copias, desde la primera), y tras 12 ejecuciones no quedaba ninguna copia semanal. Por eso Erika
decidió **14** (cambiado en `index.ts:40`, con su prueba en `tests/respaldo.test.cjs`, sección 6, que falla con 12 y con 35).
Qué pasa con 14 si hoy hay 12 copias semanales: las dos primeras copias diarias no borran nada (12 + 2 = 14); desde la tercera se va
reemplazando la más vieja, y tras 14 corridas diarias solo quedan copias diarias. **Erika aceptó expresamente** que las copias
semanales que hoy hay en Supabase se vayan reemplazando por las diarias en las primeras dos semanas, porque la historia más vieja
la conserva la copia externa de GitHub (semanal, artefacto por 90 días; ver «Copia externa»). Se descartó conservar 35 (un mes).

**ORDEN OBLIGATORIO.** (1) Desplegar la función `respaldo` con `CONSERVAR = 14`: primero en `control-entes-prueba` y luego en producción.
(2) Solo después, ejecutar el script 38 (primero en prueba y luego en producción). Si el 38 se ejecutara antes del despliegue, la regla
de 12 borraría copias semanales antes de lo decidido. Desde SQL no se puede ver qué versión de la función está desplegada: lo
comprueba quien ejecuta (el 38 lo recuerda con un aviso al inicio y en su encabezado). (3) Después, bajar `MAX_DIAS` de la copia
externa y actualizar el texto de la app (ver abajo).

**Cuánto ocupa (cuentas; por verificar con la consulta 5 de abajo).** Una copia reciente pesó 352 KB (`respaldo_2026-11-08_2300.json.gz`,
dato de las instrucciones del proyecto; una sola muestra, y crece con los datos). El plan gratuito de Supabase tiene una cuota
de 1 GB de almacenamiento de archivos ([documentación de Supabase, «Manage Storage size usage»](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size),
consultada el 5-dic-2026), medida por organización: `control-entes` y `control-entes-prueba` están en la misma organización y
comparten la cuota. También se comparte con los depósitos `soportes` y `archivo` (cuánto ocupan hoy: por verificar). Cuentas en KB y MB
binarios (1 MB = 1024 KB; 1 GB = 1024 MB):

| Copias conservadas | Cuenta | Tamaño aproximado | Parte de 1 GB |
|---|---|---|---|
| 12 (antes) | 12 × 352 KB = 4.224 KB | 4,1 MB | 0,4 % |
| **14 (decidido)** | 14 × 352 KB = 4.928 KB | **4,8 MB** | 0,5 % |
| 35 (descartado) | 35 × 352 KB = 12.320 KB | 12,0 MB | 1,2 % |
| 365 (un año, solo como referencia) | 365 × 352 KB = 128.480 KB | 125,5 MB | 12,3 % |

Con 14 copias el plan gratuito lo aguanta con mucho margen: aun si los datos crecieran 10 veces serían unos 48 MB.

**Consulta de solo lectura recomendada ANTES de ejecutar el 38** (en el SQL Editor; no cambia nada):
```sql
-- 1. Las tareas tal como están (esperado: respaldo-semanal 0 4 * * 1 activa; resumen-semanal 0 12 * * 1 desactivada).
--    Se muestran username y database porque cron.alter_job solo encuentra las tareas del usuario que la llama (si no
--    es superusuario): el usuario del SQL Editor debe ser el mismo de la tarea (por verificar; en Supabase suele ser postgres).
select jobid, jobname, schedule, active, username, database,
       command like '%vault.decrypted_secrets%' as lee_boveda,
       command !~ 'https?://'                  as sin_direccion_escrita,
       command like '%/functions/v1/respaldo%' as llama_a_respaldo
from cron.job where jobname in ('respaldo-semanal', 'resumen-semanal') order by jobname;
-- 2. Los secretos existen (solo nombres; esperado: 2 filas)
select name from vault.secrets where name in ('ce_proyecto_url', 'ce_resumen_clave') order by name;
-- 3. Cómo se llama cron.alter_job en este proyecto (esperado: job_id, schedule, command, database, username, active)
select pg_get_function_arguments(p.oid) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'cron' and p.proname = 'alter_job';
-- 4. Las últimas corridas de la tarea de copias
select start_time, status, left(return_message, 120) as mensaje from cron.job_run_details
where jobid = (select jobid from cron.job where jobname = 'respaldo-semanal') order by start_time desc limit 5;
-- 5. Copias guardadas hoy: cuántas, de qué fechas y cuánto pesan
select count(*) as copias, min(name) as la_mas_vieja, max(name) as la_mas_nueva,
       round(sum((metadata->>'size')::bigint) / 1024.0) as kb_total
from storage.objects where bucket_id = 'respaldos';
```
Si la consulta 1 no devuelve la tarea o su horario no es `0 4 * * 1`, no ejecutar el 38 y avisar: el script se detendría igual.
Si `username` no es el usuario con el que se ejecuta el SQL Editor (`select current_user;`), `cron.alter_job` no encontraría la tarea y el 38
fallaría sin cambiar nada (se deshace todo): avisar antes de seguir. La consulta 5 dice cuántas copias hay hoy (N): con 14 de límite, el
borrado empieza en la ejecución diaria 15 − N.
Si el 21 nunca se ejecutó en ese proyecto, el 38 se detiene con el mensaje «No existe la tarea respaldo-semanal».

**Cómo se comprueba después.** El propio 38 termina con una consulta de verificación de 7 columnas que deben salir en `true`
(`una_sola_tarea`, `es_diaria`, `activa`, `lee_boveda`, `sin_direccion_escrita`, `llama_a_respaldo`, `resumen_no_activo`). Al día siguiente
de ejecutarlo: Configuración → Copias de seguridad debe mostrar una copia nueva de las 11:00 p. m. y `cron.job_run_details` una corrida `succeeded`.

**Pruebas del repositorio.** `tests/respaldo-diario.test.mjs` (PGlite con un pg_cron y una bóveda SIMULADOS; no prueba el pg_cron real,
eso se verifica ejecutándolo en `control-entes-prueba`).

**Copia externa (GitHub) y la copia diaria (decisión de Erika, 5-dic-2026: sigue SEMANAL).** El flujo `.github/workflows/copia-externa.yml`
sigue siendo semanal (lunes 7:00 a. m.): toma la copia de datos más reciente del depósito, que con la diaria tendrá menos de un día, y la
guarda cifrada 90 días; es la que conserva la historia más vieja que la función ya no guarda. No usa secretos nuevos y no se cambió ahora.
**Paso posterior: HECHO (5-dic-2026, después de ejecutar el 38 en producción).** `MAX_DIAS` bajó de 9 a **3** en
`scripts/copia-externa.mjs` (ahora exportado, para probarlo) y el texto de su error dice «copia diaria»; el comentario de
`.github/workflows/copia-externa.yml:5` también. Con la copia diaria, la copia del domingo tiene 1 día cuando corre el flujo el lunes;
3 deja margen para un fallo aislado (o dos) sin falsa alarma, y avisa si faltan 3 copias seguidas. Prueba en `tests/copia-externa.test.mjs`:
una copia de 4 días alerta (falla con el límite viejo de 9) y las de 1 y 3 días no. Pasar la copia externa a diaria queda descartado por
ahora (guardaría cada día un artefacto de 90 días con todos los PDF; espacio de artefactos y tamaño de los PDF: por verificar).

**Texto de la app: ACTUALIZADO (5-dic-2026, después del 38).** Configuración → Copias de seguridad dice ahora «Todos los días a las 11:00 p. m. …
se conservan las 14 más recientes» (`src/js/08-vistas-catalogos-y-seguridad.js:762`, 2.6.2; `frontend/src/features/configuracion/PantallaConfiguracion.tsx:411`, 3.0),
y la nota de instalación dice «para la copia diaria, ejecute 21_programar_tareas_boveda.sql y 38_respaldo_diario.sql» (`src/js/08…:810`,
`PantallaConfiguracion.tsx:372`). Los usuarios lo verán cuando se publique de nuevo la app (pendiente; no se subió la versión en este cambio).
`docs/datic/DOCUMENTO_DATIC.md` (repositorio privado control-entes-documentos) también se actualizó. La lista de copias de la app muestra solo las 20 más recientes
(`src/js/08…:815`, `frontend/src/datos/supabase/index.ts:909`): con 14 copias caben todas.

## Instalación
1. Ejecutar `supabase/17_respaldos_y_monitoreo.sql` (bucket `respaldos` y tabla de eventos; ya no programa la copia)
   y `supabase/23_respaldo_texto.sql` (formato 3). En una instalación nueva ya vienen en `00_instalar_todo.sql`.
2. Desplegar la función `respaldo` y desactivar *Verify JWT with legacy secret* en su configuración.
   Usa los secretos ya existentes (`RESUMEN_CLAVE`; `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase).
3. Revisar los secretos de la bóveda (ver la sección siguiente) y ejecutar `supabase/21_programar_tareas_boveda.sql`.
   Programa la copia (activa; diaria desde el 5-dic-2026, antes semanal) y el resumen semanal (desactivado). Si falta un
   secreto, se detiene sin cambiar nada. En un proyecto donde la tarea ya existe como semanal se usa el script 38.
4. En la app: *Crear copia ahora* y comprobar que aparece en la lista.

## Cifrado de la copia dentro de Supabase (secreto RESPALDO_CLAVE)
La función `respaldo` cifra el archivo si existe el secreto de la función **`RESPALDO_CLAVE`** (Edge Functions →
Secrets), una frase de **20 caracteres o más** que solo conocen la responsable y DATIC, guardada fuera del equipo (si se
pierde, las copias cifradas con ella no se pueden abrir).

- **Esquema:** AES-256-GCM (cifra y comprueba que nadie cambió el archivo) con clave derivada de la frase por
  PBKDF2-SHA-256 y 200.000 iteraciones, sal aleatoria de 16 bytes e iv de 12 bytes por copia
  (`supabase/functions/respaldo/cifrado.js`). El archivo empieza por la marca `CEAES1`.
- **El nombre no cambia** (`respaldo_AAAA-MM-DD_HHMM.json.gz`): la lista de copias de la 3.0 y la 2.6.2, el backend y la
  conservación de 14 copias reconocen las copias por ese nombre. El evento «Copia de seguridad creada» dice `cifrada: true`.
- **Sin el secreto** la copia se guarda exactamente como siempre, sin cifrar y sin avisos nuevos. **Con una frase de menos
  de 20 caracteres** también se guarda sin cifrar y queda un evento `aviso` «Copia guardada SIN cifrar: …» en
  `eventos_sistema` (error de configuración). Nunca se pierde una copia por falta de la frase.
- **Para encenderlo:** crear el secreto (lo hace la responsable en el panel; nadie lo escribe en archivos ni mensajes) y
  volver a desplegar la función (con la CLI sube `index.ts` y `cifrado.js`; para pegar en el editor del panel:
  `node scripts/funcion-para-pegar.mjs respaldo`). Hacerlo primero en `control-entes-prueba`.
- **Estado:** encendido en `control-entes-prueba` y en producción desde el 11-dic-2026.
- **Copia externa de GitHub:** copia el archivo tal como está (cifrado o no) y lo vuelve a cifrar con
  `RESPALDO_CLAVE_CIFRADO` (mismo esquema, `scripts/cifrar-copia.mjs`). Pueden ser la misma frase o dos distintas; para restaurar se necesitan las dos.
- **Descargar desde Configuración:** el archivo descargado viene cifrado; se abre solo con el script de restauración.

## Secretos de la bóveda (Vault) para las tareas programadas
Las tareas programadas no tienen escrita la dirección del proyecto ni la clave: las leen de la bóveda cada vez
que corren. Se necesitan dos secretos:

| Nombre | Contenido |
|---|---|
| `ce_proyecto_url` | La dirección del proyecto, `https://<proyecto>.supabase.co`, sin barra final y sin `/functions/v1`. |
| `ce_resumen_clave` | El mismo texto del secreto `RESUMEN_CLAVE` de las funciones `respaldo` y `resumen-semanal`. |

**1. Verificar que existen (proyecto en uso).** En producción ya existen (creados el 25-oct-2026). Esta consulta
muestra solo los nombres y las fechas, nunca el valor:

```sql
select name, created_at, updated_at from vault.secrets
where name in ('ce_proyecto_url', 'ce_resumen_clave') order by name;
```

Debe devolver las dos filas. Para revisar el formato de la dirección sin mostrarla:

```sql
select decrypted_secret ~ '^https://[^/[:space:]]+$' as formato_ok
from vault.decrypted_secrets where name = 'ce_proyecto_url';
```

**2. Crearlos (solo en una instalación nueva).** Desde la sección **Vault** del panel de Supabase: agregar un
secreto nuevo con el nombre exacto de la tabla y su valor. No crearlos con `vault.create_secret(...)` en el SQL
Editor: el valor quedaría escrito en el historial de consultas. Nunca copiar los valores en archivos, commits ni
mensajes.

## Restaurar
1. Descargar la copia (`respaldo_….json.gz`).
2. Generar el SQL de restauración. Si la copia está cifrada (empieza por `CEAES1`), poner antes la frase en la variable
   de entorno `RESPALDO_CLAVE` (nunca en la línea de órdenes ni en archivos: quedaría en el historial). En PowerShell (5.1 o 7),
   sin que la frase se vea ni quede en el historial:
   `$s = Read-Host "Frase" -AsSecureString; $env:RESPALDO_CLAVE = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))`
   y, al terminar, `Remove-Item Env:RESPALDO_CLAVE`. Sin la frase, o con otra, el script se detiene con un
   mensaje claro y no escribe SQL. Una copia sin cifrar no la necesita:
   ```
   node scripts/restaurar-respaldo.mjs respaldo_2026-10-25_2300.json.gz
   node scripts/restaurar-respaldo.mjs respaldo_2026-10-25_2300.json.gz --tablas requerimientos,pm_acciones
   ```
3. Ejecutar `restaurar.sql` con psql (la cadena de conexión está en Supabase → Connect):
   ```
   psql "postgresql://postgres:<clave>@<servidor>:5432/postgres" -v ON_ERROR_STOP=1 -f restaurar.sql
   ```
   Todo ocurre en una sola transacción: si algo falla, la base queda exactamente como estaba.
   Al final muestra, por tabla, los registros restaurados frente a los de la copia.
   Con pocos datos (por ejemplo, en un proyecto de prueba) también se puede pegar `restaurar.sql` en el SQL Editor.
   Antes de borrar nada, el propio `restaurar.sql` revisa la base: si le falta una tabla que sí viene en la copia, se detiene sin
   cambiar nada y la nombra (hay que instalar antes los scripts que la crean); lo mismo con una columna. Si hay que restaurar sin
   ella, se genera de nuevo con `--sin-columnas tabla.columna` y ese dato se descarta a propósito. Al revés no hay problema: una
   columna más nueva que la copia queda con su valor por defecto (así entran las copias de producción, que no tienen las del
   script 24, en una instalación completa). Si la base tiene una tabla que la copia **no** trae
   (por ejemplo `descargas` en una copia anterior al 56), esa tabla queda como estaba y sale el aviso «La copia no trae estas
   tablas…» (psql lo muestra; en el SQL Editor: por verificar). En ese caso la auditoría vuelve a la fecha de la copia, pero las
   descargas posteriores siguen en su tabla.
4. Comprobar la restauración con `tests/sql/verificar_respaldo.sql` (solo lectura: muestra conteos y huellas, no
   datos). Ejecutarla antes de crear la copia y después de restaurar: las dos filas deben ser idénticas, con
   `huellas_distintas` y `eslabones_rotos` en 0. El script avisa si la copia es del formato 2.

5. **Si la copia es anterior al script 32** (hecha antes de que existieran las columnas `dependencia_id` y `ente_id`),
   después de restaurar hay que **volver a ejecutar `supabase/32_ids_dependencia_ente.sql`** en el SQL Editor. Motivo:
   el SQL de restauración se ejecuta con `set local session_replication_role = replica`
   (`scripts/restaurar-respaldo.mjs:109`), que apaga los disparadores mientras se restaura. Los disparadores del 32
   (`trg_hist_ids`, `trg_dir_ids`, `trg_notif_ids`, `trg_informes_ids`, `supabase/32_ids_dependencia_ente.sql:132-143`)
   son los que rellenan los ids al insertar, así que con la restauración esas columnas quedan vacías (`null`). El
   script 32 es idempotente («se puede ejecutar más de una vez», `supabase/32_ids_dependencia_ente.sql:32`) y su paso de llenado
   (sección 4, línea 145) los vuelve a llenar emparejando el texto. Después, `supabase/consultas/medir_p20_nombres.sql`
   (solo lectura) muestra si algún nombre quedó sin pareja. Una copia hecha **después** del 32 ya trae los ids y no
   necesita este paso. Aviso: el llenado del directorio queda en la auditoría (`supabase/32_ids_dependencia_ente.sql:26`), así que el conteo de filas de auditoría puede subir después de correr el 32; por eso la comparación «antes» y «después» de `tests/sql/verificar_respaldo.sql` se hace **antes** de ejecutar el 32.

**Prueba de punta a punta (proyecto de PRUEBA, nunca producción):** instalar `00_instalar_todo.sql` en un proyecto
vacío, cargar `tests/sql/datos_ficticios_respaldo.sql` (se detiene si la base no está vacía), ejecutar la
comprobación, crear una copia, restaurarla y volver a ejecutar la comprobación.

**Restaurar en otro servidor (el proyecto se perdió).** El orden es: instalar la base con el 00 → poner en Vault la clave de los
celulares y ejecutar el 42 → cuentas → `restaurar.sql` → archivos. Las cuentas van **antes** de los datos y con su mismo identificador:

- si el proyecto viejo todavía responde, con `exportar.sql` e `importar.sql` (conservan contraseña y segundo factor);
- si ya no existe, con `node scripts/trasladar-cuentas/recrear-desde-copia.mjs <copia> --url https://…` (llave de servicio en
  `SUPABASE_SERVICE_ROLE_KEY`, frase en `RESPALDO_CLAVE`): cada persona pone una contraseña nueva y el Super administrador inscribe de
  nuevo su segundo factor.

**Lo que hay que guardar fuera del proyecto** o no se puede recuperar todo: la copia y los archivos (copia externa), la frase
`RESPALDO_CLAVE`, la frase de la copia externa y la clave `ce_clave_celular` (`docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` (repositorio privado control-entes-documentos)). El ensayo completo, con sus
tiempos y lo que no demuestra: `docs/backend/ENSAYO_RECUPERACION.md`. El procedimiento: `docs/datic/INSTALACION_Y_MIGRACION.md` (repositorio privado control-entes-documentos) §5.

## Prueba realizada
Base con 3.568 registros del histórico, 159 requerimientos y datos de prueba con caracteres especiales:
copia → borrado de 1.869 registros y modificación de otros → restauración. Las huellas MD5 de cada tabla
quedaron **idénticas** a las de antes del daño y los contadores de identificadores continúan correctamente.


## Archivos (versión 2.6)

La copia automática guarda los **datos** y, desde la versión 2.6, el **inventario** de archivos (depósito, ruta y
huella SHA-256). Los archivos se respaldan aparte, desde Configuración → Copias de seguridad:

- **Verificar archivos:** descarga cada soporte y documento y compara su huella con la registrada.
- **Descargar archivos (ZIP):** todos los archivos y `MANIFIESTO.csv` con sus huellas. Guárdelo fuera del
  servidor (por ejemplo, en el repositorio documental de la Alcaldía) al menos una vez al mes.

Para restaurarlos (en el mismo proyecto o en un servidor nuevo), descomprima el ZIP y ejecute:

```
node scripts/restaurar-archivos.mjs <carpeta> --prueba                                   # solo verifica huellas
node scripts/restaurar-archivos.mjs <carpeta> --url https://… --clave <service_role>     # sube lo que falte
```

El script no sube un archivo cuya huella no coincida con la del manifiesto. La clave `service_role` solo se usa en
el computador de quien restaura; nunca va en la aplicación.

## Papelera (versión 2.6)

Lo que se elimina en Planes de mejoramiento (planes, hallazgos, acciones, traslados) se puede restaurar desde
**Planes de mejoramiento → Papelera**, con todo lo que se eliminó junto (un plan vuelve con sus hallazgos,
acciones y avances). Usa la bitácora de auditoría, que guarda la fila completa de cada eliminación. Los
documentos del archivo van a la papelera y solo el Super administrador los elimina definitivamente.


## Copia externa cifrada (fuera de Supabase, desde el 21-nov-2026)
Cada lunes, la tarea de GitHub **Copia externa cifrada** (`.github/workflows/copia-externa.yml`) descarga la copia de
datos más reciente del depósito `respaldos` y **todos los archivos** de `soportes` y `archivo` (con `MANIFIESTO.csv`),
los empaqueta y los **cifra con AES-256-GCM** antes de guardarlos como artefacto de GitHub por 90 días. Si la copia de
datos tiene más de 3 días (`MAX_DIAS`, `scripts/copia-externa.mjs`) o algo falla, GitHub avisa por correo. El plan gratuito de Supabase no tiene copias propias:
esta es la copia que sobrevive si el proyecto se pierde.

**Secretos** (GitHub → Settings → Secrets and variables → Actions): `SUPABASE_SERVICE_ROLE_KEY` y
`RESPALDO_CLAVE_CIFRADO` (frase de al menos 20 caracteres; guárdela en lugar seguro: sin ella la copia no se abre).

**Restaurar desde la copia externa:**

> **La copia abierta tiene datos reales sin cifrar y el repositorio es público.** Se abre SIEMPRE en `datos_privados/`
> (git la ignora) o en una carpeta fuera del repositorio, nunca en la raíz. El programa se niega a abrirla en otra parte del
> repositorio, y `.gitignore` cubre además los nombres que deja este procedimiento (`copia/`, `copia*.tar.gz`,
> `*.tar.gz.enc`, `*.parcial`, `restaurar*.sql`). Al terminar se borra todo (paso 5).

1. GitHub → Actions → «Copia externa cifrada» → la ejecución deseada → al final de la página, **Artifacts** →
   `copia-control-entes-cifrada`. **GitHub lo entrega dentro de un `.zip`** (`copia-control-entes-cifrada.zip`): hay que
   descomprimirlo primero (clic derecho → «Extraer todo») para obtener `copia_control_entes_AAAA-MM-DD.tar.gz.enc`. Pase ese
   `.enc` a la carpeta `datos_privados` del repositorio.
2. Abrir y descomprimir, desde la carpeta del repositorio (Node 20 o posterior), en PowerShell. **Escriba las líneas una por
   una** y pulse Enter después de cada una; no pegue el bloque entero: `Read-Host` tomaría la línea siguiente como si fuera la
   frase. La frase se escribe sin que se vea ni quede en el historial:
   ```powershell
   New-Item -ItemType Directory -Force datos_privados
   $s = Read-Host "Frase" -AsSecureString
   $env:RESPALDO_CLAVE_CIFRADO = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
   node scripts/cifrar-copia.mjs descifrar datos_privados\copia_control_entes_AAAA-MM-DD.tar.gz.enc datos_privados\copia.tar.gz
   Remove-Item Env:RESPALDO_CLAVE_CIFRADO
   ```
   Siga **solo si la orden terminó con «✓»**. Entonces: `tar xzf datos_privados\copia.tar.gz -C datos_privados`.
   La misma orden abre **las copias nuevas y las anteriores**: reconoce el formato por el contenido (ver el cuadro de abajo). Si
   la frase es otra o el archivo cambió, se detiene con «No se pudo descifrar…» y no deja ningún archivo. Tampoco reemplaza un
   `copia.tar.gz` que ya exista (podría ser el de otro día): se detiene con «Ya existe…»; bórrelo (paso 5) y repita.
   Mientras escribe, el archivo se llama `copia.tar.gz.parcial`; solo toma su nombre definitivo cuando quedó completo.
3. Datos: `node scripts/restaurar-respaldo.mjs datos_privados\copia\datos\respaldo_….json.gz --salida datos_privados\restaurar.sql`
   (ver «Restaurar»).
4. Archivos: `node scripts/restaurar-archivos.mjs datos_privados\copia\archivos --url https://… --clave <service_role>`.
5. Al terminar, borrar lo abierto (queda solo el `.enc`, que está cifrado):
   ```powershell
   Remove-Item -Recurse -Force datos_privados\copia, datos_privados\copia.tar.gz, datos_privados\restaurar.sql -ErrorAction SilentlyContinue
   ```
   y comprobar con `git status` que no aparece ningún archivo de la copia.

**Los dos formatos de la copia externa** (el nombre del archivo es el mismo):

| | Copias nuevas | Copias anteriores |
|---|---|---|
| El archivo empieza por | `CEAES1` | `Salted__` |
| Cifrado | AES-256-GCM, el mismo esquema de la función `respaldo` (`supabase/functions/respaldo/cifrado.js`) | AES-256-CBC de `openssl` |
| Si alguien cambió el archivo | No se abre | Puede no notarse: el programa solo comprueba que el `.tar.gz` esté entero, y lo avisa |
| Cómo se abre | `scripts/cifrar-copia.mjs descifrar` | El mismo programa o, sin él, la orden de `openssl` de abajo |
| Frase | `RESPALDO_CLAVE_CIFRADO` | La misma |

Orden de `openssl` para las anteriores (pide la frase en pantalla; escribe también en `datos_privados/`):
`openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in datos_privados/copia_control_entes_AAAA-MM-DD.tar.gz.enc -out datos_privados/copia.tar.gz`
Esta orden **no** tiene las protecciones del programa: reemplaza sin avisar un `copia.tar.gz` que ya exista y, si la frase es
otra («bad decrypt»), deja un archivo a medias con ese nombre. Antes de usarla, borre `datos_privados/copia.tar.gz`; si termina con
un error, bórrelo otra vez y no siga a `tar`.

**Frase con tildes o ñ y el `openssl` de Windows.** El `openssl` nativo de Windows (el de Git, `ucrt64`) toma la frase en
Windows-1252; el de Linux (el del flujo de GitHub) y el de la consola de Git Bash (`/usr/bin/openssl`), en UTF-8. Por eso una
copia anterior hecha a mano en Windows con una frase con tildes no abría con el programa ni con `openssl` de Linux. El programa
ahora prueba las dos formas y lo avisa. Comprobado (26-dic-2026, OpenSSL 3.5.9, frase ficticia): `tests/cifrar-copia.test.mjs`,
sección 4. Recomendación: abrir siempre con el programa de Node. Si la frase se escribió en la ventana negra de `cmd` (página
850), por verificar: no se reprodujo.

Los artefactos anteriores duran 90 días en GitHub; una copia anterior que se haya descargado se sigue abriendo igual. Una copia
nueva **no** se abre con `openssl enc`. Sin el repositorio a mano, el formato está descrito en el encabezado de `cifrado.js` y se
puede leer con cualquier biblioteca de AES-GCM (`tests/respaldo.test.cjs`, sección 7, lo hace sin usar ese archivo).

El programa cifra y, antes de terminar, vuelve a abrir el archivo y lo compara: si no se puede abrir, la tarea falla y no
guarda nada. Carga el paquete completo en memoria y no acepta más de 1,5 GB. Pruebas: `tests/cifrar-copia.test.mjs`.
