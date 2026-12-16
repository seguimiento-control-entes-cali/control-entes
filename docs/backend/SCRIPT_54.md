# Script 54 · permisos mínimos

`supabase/54_permisos_minimos.sql` · lectura previa `supabase/consultas/lectura_previa_54.sql` · reversa
`supabase/consultas/deshacer_54.sql` · prueba `tests/permisos-minimos-54.test.mjs`. Cierra QA-2 y QA-5 de
`docs/datic/evidencias/PRUEBAS_INTEGRALES_2026-12-08.md`.

## Qué se encontró

Lectura de solo consulta en `control-entes-prueba` y en producción (16-dic-2026), igual en las dos:

| Rol | Permiso que sobra | Dónde |
| --- | --- | --- |
| `anon` (sin sesión) | Todos | `config`, `dependencias`, `entes`, `profiles`, `requerimientos`, `v_cumplimiento_organismo` y las secuencias |
| `authenticated` (con sesión) | TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | 24 de las 27 tablas de producción (no en `audit_log`, `alertas_log` ni `descargas`) |
| `authenticated` | UPDATE en secuencias | por el permiso por defecto de Supabase |
| todos | Ejecutar 11 funciones de disparador, sin `search_path` fijo | `audit_block_changes`, `pm_*_guard`, `pm_touch`, `req_cierre_guard` |

El punto importante es TRUNCATE: vaciar una tabla no pasa por las políticas (RLS) ni por los disparadores por fila de la
auditoría. La prueba lo reproduce: una cuenta de dependencia vacía una tabla y `audit_log` no recibe ninguna fila. La API de
Supabase no ofrece esa orden, de modo que no se puede usar desde la aplicación; el backend sí abre una conexión directa y
trabaja como `authenticated`, así que el permiso se quita antes de conectarlo.

## Qué hace

1. `anon`: ningún permiso sobre tablas, vistas ni secuencias. Conserva `hoy_colombia()`, que usa la consulta diaria.
2. `authenticated`: conserva exactamente sus SELECT, INSERT, UPDATE y DELETE; pierde lo demás. El script lo comprueba antes de
   confirmar y, si algo cambió, deshace todo.
3. Las tablas y secuencias que cree `postgres` en adelante nacen así.
4. Las 11 funciones de disparador: `search_path = public` y sin ejecución directa. El código no cambia (misma huella).

No toca políticas, datos ni `service_role`. `org_key`, `pm_interno`, `pm_misma_operacion` y `pm_resolucion_de` siguen sin
`search_path` fijo por la decisión escrita en el script 45 (no son security definer y fijarlo las hace más lentas).

## Qué no resuelve

Las funciones de `pg_net` (esquema `net`) son de `supabase_admin`: `postgres` no puede quitarles el permiso. Sigue como riesgo
por decidir con DATIC (`docs/datic/SEGURIDAD.md` §9.5).

## Ejecución

Primero `control-entes-prueba` y luego producción: lectura previa, script (8 columnas en true) y lectura previa otra vez (la
primera consulta sin filas y la misma huella de permisos de datos).
