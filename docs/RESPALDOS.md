# Copias de seguridad y restauración

## Qué se respalda
La función `respaldo` (supabase/functions/respaldo) guarda en el bucket privado `respaldos` un archivo
`respaldo_AAAA-MM-DD_HHMM.json.gz` con **todas las tablas de la app** (27 tablas: requerimientos, histórico,
planes de mejoramiento, directorio, notificaciones, cuentas, configuración, auditoría, etc.) y la lista de
carpetas de soportes PDF. Se conservan las **12 copias más recientes** (con la copia diaria del script 38, 12 copias son
12 días, no 12 semanas: ver «Copia diaria (script 38)» y la decisión pendiente sobre cuántas conservar).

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

## Cuándo se hace
- **Automática:** hoy, en producción, cada domingo a las 11:00 p. m. (hora de Colombia), programada por
  `supabase/21_programar_tareas_boveda.sql`. **Todos los días a las 11:00 p. m.** una vez que se ejecute
  `supabase/38_respaldo_diario.sql` (preparado el 5-dic-2026, hallazgo AD-6; todavía NO ejecutado en ningún proyecto de
  Supabase): ver «Copia diaria (script 38)».
- **Manual:** Configuración → Copias de seguridad → *Crear copia ahora* (solo el Super administrador, con su código de dos pasos).
- **Fuera de Supabase:** descargue una copia a un equipo o carpeta institucional al menos una vez al mes
  (*Descargar* en la misma tarjeta). Una copia que solo vive en el mismo proveedor no protege si se pierde el proyecto.

## Copia diaria (script 38)
**Qué es (hallazgo AD-6, decisión de Erika del 5-dic-2026).** `supabase/38_respaldo_diario.sql` cambia SOLO el horario de la
tarea de pg_cron `respaldo-semanal`: de `0 4 * * 1` (domingo 11:00 p. m. de Colombia) a `0 4 * * *` (todos los días,
04:00 UTC = 11:00 p. m. de Colombia, que es UTC-5 todo el año). No cambia el comando de la tarea (sigue leyendo la
dirección y la clave de la bóveda), ni su estado (activa), ni toca `resumen-semanal` (desactivado a propósito), ni la
función `respaldo`, ni borra ninguna copia. Es idempotente y, si algo no es lo esperado, se detiene sin cambiar nada.
El nombre «respaldo-semanal» se conserva a propósito: así la tarea mantiene su historial y, si alguien vuelve a ejecutar el
21 (que también quedó con el horario diario), no se crea una segunda tarea de copias. Renombrarla es una mejora opcional aparte.

**Por qué las 11:00 p. m.:** es la hora de hoy, fuera del horario de trabajo, y el archivo lleva la hora de Colombia
(`respaldo_AAAA-MM-DD_2300.json.gz`, `supabase/functions/respaldo/index.ts:53`), así que el nombre coincide con el día trabajado.

**Cuánto dato se puede perder (RPO).** Antes, hasta 7 días de trabajo; con la copia diaria, hasta **1 día** (lo hecho
desde las 11:00 p. m. anteriores). Esto es solo la frecuencia de la copia: el tiempo de recuperación (RTO) y el simulacro
periódico siguen pendientes con DATIC (AD-6). La copia sigue viviendo en el mismo proyecto de Supabase (hallazgo F-1): la
protege de errores y borrados, no de la pérdida del proyecto; para eso está la copia externa.

**Decisión pendiente de Erika: cuántas copias conservar.** La función `respaldo` borra todo lo que pase de las 12 copias más
recientes (`CONSERVAR = 12`, `supabase/functions/respaldo/index.ts:40`; borrado en `:146-149`; ordena por nombre, que lleva la
fecha). Con una copia por día, a partir de las 12 ejecuciones diarias **ya no quedaría ninguna de las copias semanales
actuales** y la historia llegaría solo 12 días atrás. Como la regla es no borrar copias viejas sin el «sí» de Erika, el 38 NO
cambia eso y por eso **no debe ejecutarse en producción hasta que ella decida**. Opciones (no aplicadas):
- A) Subir `CONSERVAR` (por ejemplo a 35: un mes de copias diarias y margen). Exige cambiar la constante y volver a desplegar
  la función (paso aparte, con su propio «sí»). Es lo recomendado por el redactor de este documento: poder volver a un punto
  de hace semanas es lo que protege de un error que se descubre tarde.
- B) Dejar 12 y aceptar que la historia llega 12 días atrás (las copias semanales actuales se perderían al día 13).
- C) Conservar las diarias recientes y además una por semana (requiere código nuevo en la función).

**Cuánto ocupa (cuentas; por verificar con la consulta de abajo).** Una copia reciente pesó 352 KB (`respaldo_2026-11-08_2300.json.gz`,
dato de las instrucciones del proyecto; una sola muestra, y crece con los datos). El plan gratuito de Supabase tiene una cuota
de 1 GB de almacenamiento de archivos ([documentación de Supabase, «Manage Storage size usage»](https://supabase.com/docs/guides/platform/manage-your-usage/storage-size),
consultada el 5-dic-2026), que se comparte con los depósitos `soportes` y `archivo` (cuánto ocupan hoy: por verificar):

| Copias conservadas | Cuenta | Tamaño aproximado | Parte de 1 GB |
|---|---|---|---|
| 12 (hoy) | 12 × 352 KB | 4,1 MB | 0,4 % |
| 35 | 35 × 352 KB | 12,0 MB | 1,2 % |
| 90 | 90 × 352 KB | 30,9 MB | 3,0 % |
| 365 (un año) | 365 × 352 KB | 125,5 MB | 12,3 % |

Aun con un año de copias diarias, el plan gratuito lo aguanta (con las copias de hoy). Si los datos crecen 10 veces, la
última fila sería de unos 1,2 GB y ya no cabría: por eso conviene revisar el tamaño de vez en cuando.

**Consulta de solo lectura recomendada ANTES de ejecutar el 38** (en el SQL Editor; no cambia nada):
```sql
-- 1. Las tareas tal como están (esperado: respaldo-semanal 0 4 * * 1 activa; resumen-semanal 0 12 * * 1 desactivada)
select jobid, jobname, schedule, active,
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
Si el 21 nunca se ejecutó en ese proyecto, el 38 se detiene con el mensaje «No existe la tarea respaldo-semanal».

**Cómo se comprueba después.** El propio 38 termina con una consulta de verificación de 7 columnas que deben salir en `true`
(`una_sola_tarea`, `es_diaria`, `activa`, `lee_boveda`, `sin_direccion_escrita`, `llama_a_respaldo`, `resumen_no_activo`). Al día siguiente
de ejecutarlo: Configuración → Copias de seguridad debe mostrar una copia nueva de las 11:00 p. m. y `cron.job_run_details` una corrida `succeeded`.

**Pruebas del repositorio.** `tests/respaldo-diario.test.mjs` (PGlite con un pg_cron y una bóveda SIMULADOS; no prueba el pg_cron real,
eso se verifica ejecutándolo en `control-entes-prueba`).

**Copia externa (GitHub) y la copia diaria.** El flujo `.github/workflows/copia-externa.yml` sigue siendo semanal (lunes 7:00 a. m.):
toma la copia de datos más reciente del depósito, que con la diaria tendrá menos de un día. No usa secretos nuevos. Propuesta, sin aplicar
(Erika decide): (1) pasarlo a diario es solo cambiar su `cron`, pero guarda cada día un artefacto de 90 días que incluye todos los PDF; el
espacio de artefactos que tiene el repositorio y el tamaño de los PDF hoy: por verificar; (2) con la copia diaria, bajar `MAX_DIAS` de 9 a 2 o 3
en `scripts/copia-externa.mjs:28` (y el texto de su error, línea 131), para que un fallo de la copia diaria se note en días y no en 9; hacerlo
solo después de ejecutar el 38, porque con la copia semanal esa alarma sería falsa.

**Texto de la app.** Configuración → Copias de seguridad dice «Cada domingo a las 11:00 p. m. … se conservan las 12 más recientes»
(`src/js/08-vistas-catalogos-y-seguridad.js:762`, 2.6.2; `frontend/src/features/configuracion/PantallaConfiguracion.tsx:410`, 3.0), y la nota de
instalación dice «para la copia semanal» (`src/js/08…:810`, `PantallaConfiguracion.tsx:372`). No se cambiaron: dependen de la decisión de arriba
(cuántas copias) y de ejecutar el 38; cambiarlos antes mostraría a los usuarios algo que todavía no es cierto. Hay que actualizarlos juntos (y volver a publicar) cuando se ejecute el 38.

## Instalación
1. Ejecutar `supabase/17_respaldos_y_monitoreo.sql` (bucket `respaldos` y tabla de eventos; ya no programa la copia)
   y `supabase/23_respaldo_texto.sql` (formato 3). En una instalación nueva ya vienen en `00_instalar_todo.sql`.
2. Desplegar la función `respaldo` y desactivar *Verify JWT with legacy secret* en su configuración.
   Usa los secretos ya existentes (`RESUMEN_CLAVE`; `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase).
3. Revisar los secretos de la bóveda (ver la sección siguiente) y ejecutar `supabase/21_programar_tareas_boveda.sql`.
   Programa la copia (activa; diaria desde el 5-dic-2026, antes semanal) y el resumen semanal (desactivado). Si falta un
   secreto, se detiene sin cambiar nada. En un proyecto donde la tarea ya existe como semanal se usa el script 38.
4. En la app: *Crear copia ahora* y comprobar que aparece en la lista.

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
2. Generar el SQL de restauración:
   ```
   node scripts/restaurar-respaldo.mjs respaldo_2026-10-25_2300.json.gz
   node scripts/restaurar-respaldo.mjs respaldo_2026-10-25_2300.json.gz --tablas requerimientos,pm_acciones
   ```
3. Ejecutar `restaurar.sql` con psql (la cadena de conexión está en Supabase → Connect):
   ```
   psql "postgresql://postgres:<clave>@<servidor>:5432/postgres" -f restaurar.sql
   ```
   Todo ocurre en una sola transacción: si algo falla, la base queda exactamente como estaba.
   Al final muestra, por tabla, los registros restaurados frente a los de la copia.
   Con pocos datos (por ejemplo, en un proyecto de prueba) también se puede pegar `restaurar.sql` en el SQL Editor.
4. Comprobar la restauración con `tests/sql/verificar_respaldo.sql` (solo lectura: muestra conteos y huellas, no
   datos). Ejecutarla antes de crear la copia y después de restaurar: las dos filas deben ser idénticas, con
   `huellas_distintas` y `eslabones_rotos` en 0. El script avisa si la copia es del formato 2.

5. **Si la copia es anterior al script 32** (hecha antes de que existieran las columnas `dependencia_id` y `ente_id`),
   después de restaurar hay que **volver a ejecutar `supabase/32_ids_dependencia_ente.sql`** en el SQL Editor. Motivo:
   el SQL de restauración se ejecuta con `set local session_replication_role = replica`
   (`scripts/restaurar-respaldo.mjs:94`), que apaga los disparadores mientras se restaura. Los disparadores del 32
   (`trg_hist_ids`, `trg_dir_ids`, `trg_notif_ids`, `trg_informes_ids`, `supabase/32_ids_dependencia_ente.sql:132-143`)
   son los que rellenan los ids al insertar, así que con la restauración esas columnas quedan vacías (`null`). El
   script 32 es idempotente («se puede ejecutar más de una vez», `supabase/32_ids_dependencia_ente.sql:32`) y su paso de llenado
   (sección 4, línea 145) los vuelve a llenar emparejando el texto. Después, `supabase/consultas/medir_p20_nombres.sql`
   (solo lectura) muestra si algún nombre quedó sin pareja. Una copia hecha **después** del 32 ya trae los ids y no
   necesita este paso. Aviso: el llenado del directorio queda en la auditoría (`supabase/32_ids_dependencia_ente.sql:26`), así que el conteo de filas de auditoría puede subir después de correr el 32; por eso la comparación «antes» y «después» de `tests/sql/verificar_respaldo.sql` se hace **antes** de ejecutar el 32.

**Prueba de punta a punta (proyecto de PRUEBA, nunca producción):** instalar `00_instalar_todo.sql` en un proyecto
vacío, cargar `tests/sql/datos_ficticios_respaldo.sql` (se detiene si la base no está vacía), ejecutar la
comprobación, crear una copia, restaurarla y volver a ejecutar la comprobación.

La restauración está pensada para el **mismo proyecto** (recuperar datos borrados o dañados). Para trasladar
la app a otro servidor se usa el paquete de instalación institucional.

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
los empaqueta y los **cifra con AES-256** antes de guardarlos como artefacto de GitHub por 90 días. Si la copia de
datos tiene más de 9 días o algo falla, GitHub avisa por correo. El plan gratuito de Supabase no tiene copias propias:
esta es la copia que sobrevive si el proyecto se pierde.

**Secretos** (GitHub → Settings → Secrets and variables → Actions): `SUPABASE_SERVICE_ROLE_KEY` y
`RESPALDO_CLAVE_CIFRADO` (frase de al menos 20 caracteres; guárdela en lugar seguro: sin ella la copia no se abre).

**Restaurar desde la copia externa:**
1. GitHub → Actions → «Copia externa cifrada» → la ejecución deseada → descargar el artefacto.
2. Descifrar y descomprimir:
   `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in copia_control_entes_AAAA-MM-DD.tar.gz.enc -out copia.tar.gz -pass pass:'<frase>'`
   y luego `tar xzf copia.tar.gz`.
3. Datos: `node scripts/restaurar-respaldo.mjs copia/datos/respaldo_….json.gz` (ver «Restaurar»).
4. Archivos: `node scripts/restaurar-archivos.mjs copia/archivos --url https://… --clave <service_role>`.
