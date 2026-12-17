# Ejecución del script 55

Script `supabase/55_dependencia_validado_y_funciones.sql` (md5 `5d8395837724f7451cf6f01bcd2a1ecf`), validado en
[VALIDACION_SCRIPT_55.md](VALIDACION_SCRIPT_55.md). Ejecutado el 16-dic-2026 por el conector de Supabase, con el encabezado de
comentarios abreviado y el cuerpo igual (lo confirma la huella de la función).

| Comprobación | `control-entes-prueba` | Producción |
|---|---|---|
| Antes: guarda de hallazgos | la del 50, disparador activo | la del 50, disparador activo |
| Antes: hallazgos validados sin dependencia | 3 | 5 |
| Verificación del script | 7 de 7 en `true` | 7 de 7 en `true` |
| Huella de permisos de las funciones existentes | `5c9a428f…`, igual antes y después | `4a74596b…`, igual antes y después |
| Auditoría antes y después | 66 y 66, 0 eslabones rotos | 515 y 515, 0 eslabones rotos |
| Datos después | 3 hallazgos validados sin dependencia, sin cambios | 204 requerimientos, 3 planes, 5 hallazgos y 7 acciones, sin cambios |

PostgreSQL 17.11 en las dos bases.

## Ensayo por rol en la base de prueba

Dentro de una operación que se deshizo completa, sobre un hallazgo validado sin dependencia y con una acción de la
dependencia 1:

| Intento | Resultado |
|---|---|
| Enlace o secretario completan la dependencia | 0 filas cambiadas |
| Control Interno pone una dependencia sin acciones en el hallazgo | Rechazado |
| Control Interno la completa y cambia otro dato a la vez | Rechazado |
| Control Interno completa la dependencia correcta | Aceptado; el hallazgo sigue validado |
| Control Interno la cambia o la quita después | Rechazado |
| El Super administrador la cambia después | Rechazado |

## Qué queda

- El script no llenó ningún dato: los 5 hallazgos de producción siguen sin dependencia hasta que se complete cada uno.
- La pantalla de la 3.0 para completarla ya existe: botón «Asignar dependencia», solo para Control Interno y el Super
  administrador ([DEPENDENCIA_DEL_HALLAZGO.md](DEPENDENCIA_DEL_HALLAZGO.md) §3). La 3.0 se publicó desde `main` `df48850`,
  que la incluye. Que se haya asignado alguno de los 5: por verificar con la consulta de ese documento.
- Todo script nuevo que cree una función para la aplicación debe darle `grant execute … to authenticated`.
