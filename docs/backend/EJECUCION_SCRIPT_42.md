# Ejecución del script 42 · cifrado del celular en modo compatible

Script: `supabase/42_cifrado_celular.sql` (md5 `e2100af6b0a71b5d2158b113cc275407`, igual en `main`).
Diseño, guía de la clave y validaciones: `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` y `docs/backend/VALIDACION_SCRIPT_42.md`.
Ejecutó: el coordinador (Claude), 18-dic-2026, con el conector de Supabase, primero en `control-entes-prueba` y después en
producción. Este documento copia las cifras que él leyó; quien lo redactó no consultó Supabase.

Se envió con el encabezado de comentarios abreviado; los cuerpos de las funciones son idénticos. La función
`audit_ocultar_celular` quedó con la huella de «versión del 42» (`d90e2848…`).

## La clave `ce_clave_celular`

La creó Erika en cada proyecto, en el SQL Editor, con
`vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'), …)` (prueba hacia las 2:44 p. m.; producción con
`created_at` 2026-12-18 19:50:20 UTC). El coordinador solo comprobó por consulta que hay 1 secreto con ese nombre y que
tiene 64 caracteres hexadecimales. En producción Erika guardó su copia fuera del equipo **antes** de ejecutar el script
(§2b de `SCRIPT_42_CIFRADO_CELULAR.md`). Nadie más vio la clave.

## Resultados

| Paso | control-entes-prueba | Producción |
|---|---|---|
| Lectura previa (`lectura_previa_42.sql`) | PostgreSQL 17.11; vault, pgcrypto, `gen_random_bytes` y cifrar/descifrar ok; `audit_ocultar_celular` «versión del 41», `audit_trigger` la usa; 0 columnas nuevas; `postgres` no superusuario con lectura de vault | 17.11; todo ok; «versión del 41»; 0 columnas nuevas; 0 celulares repetidos; 0 sin dígitos |
| Celulares antes | directorio 0, dependencias 0, notificaciones 0 | directorio 31 filas (30 con celular), notificaciones 36 (8 con celular), dependencias 30 (0 con celular) |
| Conteos antes | auditoría 66 | requerimientos 204; auditoría 520 filas, 0 eslabones rotos, id máximo 554 |
| Huellas antes | — | directorio (id, organismo, cargo, nombre, telefono, correo, updated_at) `2a8327a1cff83bcddb797abad4229330`; notificaciones (id, telefono) `d290601e0bd0c17f5cd712dbb7010ce6` |
| Script 42 | sin error; 10/10 true | sin error; 10/10 true |
| Después | 0 restos del ensayo; auditoría 66, 0 eslabones rotos; `audit_ocultar_celular` «versión del 42» | mismas dos huellas (los datos visibles y `updated_at` no cambiaron); 30 cifrados en directorio y 8 en notificaciones; auditoría 550 filas (+30, una por fila del directorio con celular), 0 eslabones rotos; 0 filas nuevas con números de 7 o más dígitos; «versión del 42»; 204 requerimientos; 3 planes |

Las 10 columnas de la verificación del script (`supabase/42_cifrado_celular.sql:371-414`): `columnas_nuevas`,
`funciones_security_definer_search_path_fijo`, `sin_permiso_public`, `internas_cerradas_a_anon_y_authenticated`,
`telefono_de_para_sesiones`, `disparadores_activos`, `indice_unico_huella`, `auditoria_protege_cifrado`,
`todo_celular_con_huella` y `descifrado_coincide_con_la_columna`.

## Ensayo en la base de prueba (deshecho)

Dentro de un bloque que termina con `raise exception` a propósito, para que todo se deshaga:

- Una fila ficticia del directorio con un celular de ensayo de 10 dígitos (el disparador de validación lo guarda con el
  prefijo 57): se cifra al insertar y la huella coincide con la del número guardado.
- Si se edita a mano el cifrado o la huella, el cambio se ignora; al cambiar el número, se recalculan y el descifrado da
  el número nuevo.
- Las 3 filas de auditoría del ensayo no traen el número, ni el cifrado ni la huella.
- `telefono_de` por rol: alcalde y control interno, número completo; admin con sesión `aal2`, completo; admin con `aal1`,
  NULO; secretario y enlace de la dependencia 1, `********6543`; secretario y enlace de la dependencia 2, NULO; sin
  sesión, NULO.

Después: 0 restos, auditoría 66, 0 eslabones rotos.

## Efecto para los usuarios

Ninguno visible. Es el modo compatible: la columna `telefono` sigue igual y los celulares se guardan además cifrados
(`telefono_cifrado`) con su huella (`telefono_huella`). La 2.6.2 está retirada y la 3.0 no cambia.

Siguen pendientes y bloqueados por decisión: C5 (que la 3.0 lea el celular con `telefono_de`), C6 (vaciar la columna en
claro; hasta entonces el dato no queda oculto) y C7 (ver `SCRIPT_42_CIFRADO_CELULAR.md`).

## Volver atrás

`supabase/consultas/deshacer_42.sql` (requiere la aprobación expresa de Erika en producción): apaga los tres disparadores
(`trg_dir_zcelular`, `trg_notif_zcelular`, `trg_deps_zcelular`) y vacía `telefono_cifrado` y `telefono_huella`, así
`telefono_de` vuelve a usar la columna `telefono`. No borra columnas ni funciones, ni toca `telefono` ni la protección de
la auditoría. Se detiene sin cambiar nada si falta algún disparador o si la columna `telefono` ya se vació (el cifrado
sería la única copia); espera las tablas como máximo 10 segundos. Volver a ejecutar el 42 lo deja como antes.

## Por verificar

En la 3.0: abrir Directorio y guardar un contacto (debe funcionar igual que antes).
