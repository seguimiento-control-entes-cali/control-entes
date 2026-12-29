# Comprobación del script 27 en producción

Script: `supabase/27_admin_exige_codigo.sql` (el Super administrador siempre necesita el código de dos pasos: `current_rol()`
devuelve nulo al admin sin `aal2`, `27:28-42`). Consulta de solo lectura: `supabase/consultas/comprobar_27.sql`.

## Por qué se comprobó

No había un registro escrito de cuándo se ejecutó el 27 en producción. Solo había señales indirectas: scripts posteriores
ejecutados en producción usan `current_rol()`.

## Cómo se comprobó

La consulta compara el cuerpo de `public.current_rol()` en la base, sin espacios, con dos huellas md5:

| Versión | Origen | Huella |
|---|---|---|
| Script 27 | `27_admin_exige_codigo.sql:28-42` | `d5f0969eab07019c0a21490834909a95` |
| Anterior (script 14) | `14_seguridad_y_resumen.sql:14-25` | `bd32fa46546a110bac235df509dc2052` |

Solo tres scripts escriben el cuerpo de `current_rol()`: el 01 (versión original, `01_schema.sql:76`; con ella la consulta
responde «distinta: revisar»), el 14 y el 27. Los demás que la mencionan no reemplazan su cuerpo: el 45 solo ajusta sus
permisos (`45_cuentas_nuevas_inactivas.sql:135-138`) y otros (42, 45, 49, 51, 53) solo comprueban que exista.

Antes de usarla, la consulta se probó en PGlite con la función tal como la escribe el 27: respondió «con el 27».

## Resultado

| Base | Cuándo | Resultado |
|---|---|---|
| producción `control-entes` (xnerfqmjgunqddpwpoep) | 29-dic-2026, 1:03 a. m. (Erika en Edge, SQL Editor) | `estado` «con el 27», `admin_exige_codigo` true, `security_definer` true, `ajustes` `search_path=public` |

El script 27 está instalado en producción. Su fecha de ejecución sigue sin registro.
