# Ejecución del script 58 · candado de la carga del Excel de control

Script: `supabase/58_candado_cargar_historico.sql` (md5 `ef9e1d84aaea2627e592b77a27a40eb5`, igual en `main` 961256b).
Validación previa: `docs/backend/VALIDACION_SCRIPT_58.md`. Ejecutó: Claude, 18-dic-2026 (~4:00 a. m. de Colombia),
con la autorización permanente para scripts del repositorio ya validados por otro agente.

Se envió con el encabezado de comentarios abreviado; el cuerpo de la función es idéntico. Lo confirma la verificación
del propio script: la huella del código sin comentarios ni espacios es `477f05308727d9840664e2cd1d8ee40e` (la del 58).
El script no contiene órdenes que el conector rechace.

| Paso | control-entes-prueba | Producción |
|---|---|---|
| Lectura previa (`lectura_previa_58.sql`) | «antes del 58»; security definer; `{search_path=public}`; jsonb; dueño postgres; permisos authenticated, postgres, service_role; 0 cargas en curso; sin cargas registradas | Igual: «antes del 58», mismos permisos; 0 cargas en curso; última carga 2-dic-2026 02:31 UTC |
| Conteos antes | histórico 0, cargas 0, auditoría 66, 0 eslabones rotos | histórico 3.651, cargas 4, requerimientos 204, auditoría 520, 0 eslabones rotos |
| Script 58 | sin error; 5/5 true | sin error; 5/5 true |
| Lectura después | «con el 58»; dueño y permisos iguales | «con el 58»; dueño y permisos iguales |
| Conteos después | histórico 0, cargas 0, auditoría 66, 0 eslabones rotos | histórico 3.651, cargas 4, requerimientos 204, planes 3, auditoría 520, 0 eslabones rotos |

Las 5 columnas de la verificación: `funcion_del_58`, `toma_el_candado`, `authenticated_puede`, `anon_no_puede` y
`public_no_puede`.

## Ensayo en la base de prueba (deshecho)

Una carga ficticia (vigencia 1999, un registro, archivo «ENSAYO58.xlsx») dentro de un bloque que termina con error a
propósito para deshacer todo. Resultado: la carga funcionó (`registros` 1, «A tiempo» 1, 0 abiertos nuevos), quedó
anotada en `historico_cargas` dentro de la transacción y la sesión tenía el candado (7270, 1) mientras corría.
Después: histórico 0, cargas 0, auditoría 66, 0 eslabones rotos (no quedó nada).

Un primer intento usó una «oportunidad» que la tabla no acepta y falló en la inserción, **después** de pasar el candado;
tampoco dejó nada. El rechazo cuando OTRA sesión tiene el candado no se puede ensayar con el conector (una sola sesión):
lo prueban `tests/candado-historico-58.test.mjs` y la prueba de dos sesiones del backend en GitHub.

## Efecto para los usuarios

Ninguno visible en el uso normal. Si alguien intenta cargar el Excel de control mientras otra carga está en curso
(desde la 3.0 o desde el backend), recibe al instante «Hay otra carga del Excel de control en curso; intente de nuevo en
unos segundos.» y no se borra ni se cambia nada.

## Volver atrás

`supabase/consultas/deshacer_58.sql` devuelve la función del script 16. No hace falta; si se necesitara, se ejecuta igual
que este (prueba y luego producción).

## Por verificar

Una carga real del Excel de control en la 3.0 por el Super administrador (debe funcionar igual que antes).
