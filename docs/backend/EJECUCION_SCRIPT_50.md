# Ejecución del script 50

Ejecutado el 16-dic-2026 por Claude, con la autorización permanente de Erika para scripts ya validados por otro agente
(PR #158, `docs/backend/VALIDACION_SCRIPT_50.md`). Primero en `control-entes-prueba` y después en producción. Archivo
`supabase/50_integridad_planes.sql` (md5 `1f6ebb7766a251de1a1cf4c09e7cea0c`), sin `drop`. Solo se abreviaron los comentarios
que están fuera de las funciones; las huellas confirman que las funciones son las del repositorio.

## Lectura previa

| Dato | Prueba | Producción |
| --- | --- | --- |
| `pm_importar` (cruda / normalizada) | `674747ef…` / `6a296d9f…`, security definer, search_path=public | igual |
| `pm_hallazgos_rol_guard` / `pm_acciones_rol_guard` | `680257d1…` / `f82e28da…` (las del 40) | igual |
| Funciones y disparadores del 50 | no existen | no existen |
| `storage.objects.owner` | existe (uuid) | existe (uuid) |
| Planes / hallazgos / acciones / documentos | 1 / 3 / 3 / 0 | 3 / 5 / 7 / 7 |
| Verificaciones DACI con fecha futura | 0 | 0 |
| Filas de auditoría | 66 | 515 |

## Resultado

Prueba: 12/12 true. Producción: 12/12 true.

Ensayo por rol en prueba, dentro de un bloque que termina en error a propósito para que todo se deshaga:

| Rol | Acción | Resultado |
| --- | --- | --- |
| Dependencia | Escribir su análisis de causa y corregir su acción | Permitido |
| Dependencia | Cambiar la descripción del hallazgo | Rechazado: lo corrige Control Interno |
| Dependencia | Marcar «atendida» la observación de Control Interno | Rechazado |
| Dependencia | Registrar un documento con un archivo que no subió | Rechazado |
| Control Interno | Corregir la descripción, asignar la dependencia en borrador, escribir una observación | Permitido |
| Control Interno | Verificar las metas firmando con el correo de otra persona | La base pone el correo de la sesión y la fecha de hoy |
| Control Interno | Verificar con fecha de mañana | Rechazado |

Después: en prueba, 1/3/3/0 y 66 filas de auditoría; en producción, 3/5/7/7, 204 requerimientos y 515 filas de auditoría. En
las dos, 0 eslabones rotos y 0 filas de autoprueba.

## Cómo volver atrás

`supabase/consultas/deshacer_50.sql`: desactiva los tres disparadores y devuelve `pm_importar` a la versión del 39.

## Por verificar en la app

- Los 5 hallazgos de producción no tienen dependencia asignada: Control Interno debe asignarla, en borrador o devuelto, para
  que la dependencia pueda formular.
- Un caso real de la dependencia: cargar un documento del plan y formular.
