# Copias de seguridad y restauración

## Qué se respalda
La función `respaldo` (supabase/functions/respaldo) guarda en el bucket privado `respaldos` un archivo
`respaldo_AAAA-MM-DD_HHMM.json.gz` con **todas las tablas de la app** (27 tablas: requerimientos, histórico,
planes de mejoramiento, directorio, notificaciones, cuentas, configuración, auditoría, etc.) y la lista de
carpetas de soportes PDF. Se conservan las **12 copias más recientes**.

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
- **Automática:** cada domingo a las 11:00 p. m. (hora de Colombia), programada por `supabase/21_programar_tareas_boveda.sql`.
- **Manual:** Configuración → Copias de seguridad → *Crear copia ahora* (solo el Super administrador, con su código de dos pasos).
- **Fuera de Supabase:** descargue una copia a un equipo o carpeta institucional al menos una vez al mes
  (*Descargar* en la misma tarjeta). Una copia que solo vive en el mismo proveedor no protege si se pierde el proyecto.

## Instalación
1. Ejecutar `supabase/17_respaldos_y_monitoreo.sql` (bucket `respaldos` y tabla de eventos; ya no programa la copia)
   y `supabase/23_respaldo_texto.sql` (formato 3). En una instalación nueva ya vienen en `00_instalar_todo.sql`.
2. Desplegar la función `respaldo` y desactivar *Verify JWT with legacy secret* en su configuración.
   Usa los secretos ya existentes (`RESUMEN_CLAVE`; `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los pone Supabase).
3. Revisar los secretos de la bóveda (ver la sección siguiente) y ejecutar `supabase/21_programar_tareas_boveda.sql`.
   Programa la copia semanal (activa) y el resumen semanal (desactivado). Si falta un secreto, se detiene sin
   cambiar nada.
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

La copia semanal guarda los **datos** y, desde la versión 2.6, el **inventario** de archivos (depósito, ruta y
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
