# Ejecución del script 54 (permisos mínimos) · 16-dic-2026

Ejecutó: Claude (coordinador), con la autorización permanente de Erika para scripts validados por otro agente.
Archivo: `supabase/54_permisos_minimos.sql`, md5 `31556b978ed0b9ec763edf18af16dc5f` (se abrevió solo el encabezado de comentarios).

| Paso | control-entes-prueba | Producción |
|---|---|---|
| Lectura previa | 11 funciones sin `search_path`; consulta 4 sin filas; 109 permisos de datos, huella `ab60168e…` | 11 funciones sin `search_path`; consulta 4 sin filas; 108 permisos de datos, huella `d1b5372c…` |
| Script 54 | 8/8 en true | 8/8 en true |
| Huella de permisos de datos después | Igual | Igual |
| Huella del código de las funciones de disparador | `9d020d2b…`, igual | `553aa276…`, igual |
| Auditoría | 66 filas, 0 eslabones rotos | 515 filas, 0 eslabones rotos |
| Conteos | 1 requerimiento, 1 plan, 3 hallazgos, 3 acciones, iguales | 204 requerimientos, 3 planes, 5 hallazgos, 7 acciones, 7 documentos, iguales |
| API sin sesión | `hoy_colombia` 200; `config` 401 | `hoy_colombia` 200; `config` 401; `/v3/` 200 |

**Ensayo por rol en prueba** (todo deshecho al final, 0 restos): el Super administrador lee las vistas, crea y edita un
requerimiento y un plan, y agrega un hallazgo; suscribir sin validar y escribir la causa como Super administrador siguen
negados; la dependencia escribe su causa y crea y edita su acción; la sesión anónima no lee `config`.

**Lectura simulada en producción** con las 4 cuentas activas (admin, control_interno, enlace y secretario): consultan todas
las tablas y vistas sin error y cada una ve solo lo suyo.

**Estado anterior**, por si hubiera que volver atrás con `supabase/consultas/deshacer_54.sql`: igual en las dos bases. `anon`
tenía todos los permisos en `config`, `dependencias`, `entes`, `profiles`, `requerimientos` y `v_cumplimiento_organismo`, y
SELECT, UPDATE y USAGE en las secuencias; `authenticated` tenía TRUNCATE, REFERENCES, TRIGGER y MAINTAIN en 24 tablas y 2
vistas, MAINTAIN en `v_requerimientos` y UPDATE en las secuencias.

**Por verificar:** un cambio real hecho desde la app por una persona.
