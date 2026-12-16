# Ejecución de los scripts 52 y 53

Ejecutados el 16-dic-2026 por Claude, con la autorización permanente de Erika para scripts ya validados por otro agente
(PR #165). Primero en `control-entes-prueba` y después en producción. Ninguno contiene `drop`. Solo se abrevió el encabezado
de comentarios; el resto del texto es el del repositorio (main f023549).

## Lectura previa

| Dato | Prueba | Producción |
| --- | --- | --- |
| PostgreSQL | 17.11 | 17.11 |
| Disparadores en `config` | ninguno | ninguno |
| `audit_trigger` | una, security definer, search_path esperado | igual |
| `descargas`, `registrar_descarga`, `descargas_sellar` | no existen | no existen |
| `authenticated` lee `storage.objects` | sí | sí |
| Filas de auditoría / eslabones rotos | 66 / 0 | 515 / 0 |

## Resultado

| Script | Prueba | Producción |
| --- | --- | --- |
| 52 | 4/4 true | 4/4 true |
| 53 | 8/8 true | 8/8 true |

Ensayo en prueba dentro de un bloque que termina en error a propósito, para que todo se deshaga:

- Cambiar solo la marca de la copia (`respaldo_ultimo_detalle`): 0 filas de auditoría. Cambiar `dias_rojo`: 1 fila.
- Super administrador con segundo factor: registra la descarga de una copia y queda a su nombre. Un archivo inexistente,
  borrar registros y registrar a nombre de otra persona: rechazados (42501).
- Enlace sobre una copia de seguridad: rechazado (42501) y no ve registros ajenos. Cuenta inactiva: rechazada (42501).
- La descarga entró a la auditoría (1 fila) y la cadena quedó con 0 eslabones rotos.
- Después del ensayo: 66 filas de auditoría, 0 descargas y la marca de la copia sin cambios.

Producción después de los dos scripts: 515 filas de auditoría, 0 eslabones rotos, 204 requerimientos, 3 planes, 1 fila de
configuración, 0 descargas, 27 tablas y ninguna sin RLS. `/v3/` responde 200.

## Pendiente

- La 3.0 debe llamar a `registrar_descarga` antes de cada descarga; mientras tanto la tabla queda vacía.
- `descargas` no está en la lista de la copia de seguridad (cada registro sí queda en `audit_log`, que se copia).
- Por verificar en la app: un cambio real de Configuración en producción debe aparecer en Auditoría.
