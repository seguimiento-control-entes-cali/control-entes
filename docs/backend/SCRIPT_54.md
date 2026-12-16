# Script 54 · permisos mínimos

`supabase/54_permisos_minimos.sql` · lectura previa `supabase/consultas/lectura_previa_54.sql` · reversa
`supabase/consultas/deshacer_54.sql` · prueba `tests/permisos-minimos-54.test.mjs`. Cierra QA-2 y QA-5 de
`docs/datic/evidencias/PRUEBAS_INTEGRALES_2026-12-08.md`.

## Qué se encontró

Lectura de solo consulta en `control-entes-prueba` y en producción (16-dic-2026), igual en las dos:

| Rol | Permiso que sobra | Dónde |
| --- | --- | --- |
| `anon` (sin sesión) | Todos | `config`, `dependencias`, `entes`, `profiles`, `requerimientos`, `v_cumplimiento_organismo` y las secuencias |
| `authenticated` (con sesión) | TRUNCATE, REFERENCES, TRIGGER, MAINTAIN | 24 de las 27 tablas de producción (no en `audit_log`, `alertas_log` ni `descargas`) y en las vistas |
| `authenticated` | UPDATE en secuencias | por el permiso por defecto de Supabase |
| todos | Ejecutar 11 funciones de disparador, sin `search_path` fijo | `audit_block_changes`, `pm_*_guard`, `pm_touch`, `req_cierre_guard` |

El punto importante es TRUNCATE: vaciar una tabla no pasa por las políticas (RLS) ni por los disparadores por fila de la
auditoría. La prueba lo reproduce: una cuenta de dependencia vacía una tabla y `audit_log` no recibe ninguna fila. La API de
Supabase no ofrece esa orden, de modo que no se puede usar desde la aplicación; el backend sí abre una conexión directa y
trabaja como `authenticated`, así que el permiso se quita antes de conectarlo.

## Qué hace

1. `anon`: ningún permiso sobre tablas, vistas ni secuencias. Conserva `hoy_colombia()`, que usa la consulta diaria.
2. `authenticated`: conserva exactamente sus SELECT, INSERT, UPDATE y DELETE; pierde lo demás. El script lo comprueba antes de
   confirmar, junto con que no quedó ningún permiso sobrante; si algo no coincide, deshace todo.
3. Las tablas y secuencias que cree `postgres` en adelante nacen así.
4. Las 11 funciones de disparador: `search_path = public` y sin ejecución directa. El código no cambia (misma huella).

No toca políticas ni datos. `service_role` conserva todos sus permisos (el de ejecutar las 11 funciones queda escrito). `org_key`, `pm_interno`, `pm_misma_operacion` y `pm_resolucion_de` siguen sin
`search_path` fijo por la decisión escrita en el script 45 (no son security definer y fijarlo las hace más lentas).

## Qué no resuelve

Las funciones de `pg_net` (esquema `net`) son de `supabase_admin`: `postgres` no puede quitarles el permiso. Sigue como riesgo
por decidir con DATIC (`docs/datic/SEGURIDAD.md` §9.5).

## Para tener en cuenta

- Si después se vuelve a ejecutar un script que reemplaza alguna de las 11 funciones (01, 13, 20, 28, 31, 39, 40 o 44, o las reversas
  del 39 y del 40), esa función pierde el `search_path` fijo. Se repite el 54. Los permisos no se pierden.
- Una sesión vencida que consulte `config`, `dependencias`, `entes`, `profiles` o `requerimientos` recibirá «permission denied»
  en lugar de una lista vacía, como ya pasa con las demás tablas. La 3.0 no consulta ninguna tabla antes del ingreso.
- Una tabla que cree `postgres` desde entonces nace sin permisos de `anon`.

## Ejecución

Primero `control-entes-prueba` y luego producción: lectura previa (se guarda el resultado de la consulta 1; la 4 debe salir sin
filas), script (8 columnas en true) y lectura previa otra vez (la primera consulta sin filas y la misma huella de permisos de
datos). Validación: `docs/backend/VALIDACION_SCRIPT_54.md`.
