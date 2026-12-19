# Ejecución del script 42 · cifrado del celular en modo compatible

Script: `supabase/42_cifrado_celular.sql` (md5 `e2100af6b0a71b5d2158b113cc275407`, igual en `main`).
Diseño, guía de la clave y validaciones: `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` y `docs/backend/VALIDACION_SCRIPT_42.md`.
Ejecutó: el coordinador (Claude), 18-dic-2026, con el conector de Supabase, primero en `control-entes-prueba` y después en
producción. Este documento copia las cifras que él leyó; quien lo redactó no consultó Supabase.

Se envió con el encabezado de comentarios abreviado; los cuerpos de las funciones son idénticos. La función
`audit_ocultar_celular` quedó con la huella de «versión del 42» (`d90e2848…`).

## La clave `ce_clave_celular`

La creó Erika en cada proyecto, en el SQL Editor, con
`vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'), …)` (prueba el 18-dic-2026 por la tarde; producción con
`created_at` 2026-12-18 19:50:20 UTC). El coordinador solo comprobó por consulta que hay 1 secreto con ese nombre y que
tiene 64 caracteres hexadecimales. En producción Erika guardó su copia fuera del equipo **antes** de ejecutar el script
(§2b de `SCRIPT_42_CIFRADO_CELULAR.md`). Nadie más vio la clave.

## Resultados

| Paso | control-entes-prueba | Producción |
|---|---|---|
| Lectura previa (`lectura_previa_42.sql`) | PostgreSQL 17.11; vault, pgcrypto, `gen_random_bytes` y cifrar/descifrar ok; `audit_ocultar_celular` «versión del 41», `audit_trigger` la usa; 0 columnas nuevas; `postgres` no superusuario con lectura de vault | 17.11; todo ok; «versión del 41»; 0 columnas nuevas; 0 celulares repetidos; 0 sin dígitos |
| Celulares antes | directorio 0, dependencias 0, notificaciones 0 | directorio 30 con celular, notificaciones 8, dependencias 0 (totales de filas de cada tabla: por verificar, no están en el resumen del coordinador) |
| Conteos antes | auditoría 66 | requerimientos 204; auditoría 520 filas, 0 eslabones rotos, id máximo 554 |
| Huellas antes | — | directorio (id, organismo, cargo, nombre, telefono, correo, updated_at) `2a8327a1cff83bcddb797abad4229330`; notificaciones (id, telefono) `d290601e0bd0c17f5cd712dbb7010ce6` |
| Script 42 | sin error; 10/10 true | sin error; 10/10 true |
| Después | 0 restos del ensayo; auditoría 66, 0 eslabones rotos; `audit_ocultar_celular` «versión del 42» | mismas dos huellas (los datos visibles y `updated_at` no cambiaron); 30 cifrados en directorio y 8 en notificaciones; auditoría 550 filas (+30, una por fila del directorio con celular), 0 eslabones rotos; 0 filas nuevas con números de 7 o más dígitos; «versión del 42»; 204 requerimientos; 3 planes |

Las 10 columnas de la verificación del script (`supabase/42_cifrado_celular.sql:371-414`): `columnas_nuevas`,
`funciones_security_definer_search_path_fijo`, `sin_permiso_public`, `internas_cerradas_a_anon_y_authenticated`,
`telefono_de_para_sesiones`, `disparadores_activos`, `indice_unico_huella`, `auditoria_protege_cifrado`,
`todo_celular_con_huella` y `descifrado_coincide_con_la_columna`.

## Ensayo en la base de prueba (deshecho)

Dentro de una transacción que se deshizo al final, con números ficticios:

- Una fila ficticia del directorio con un celular de ensayo: se cifra al insertar y al cambiar el número.
- Si se edita a mano la columna cifrada, el cambio se ignora.
- La auditoría del ensayo oculta el celular y escribe `[protegido]` en lugar del cifrado y la huella.
- `telefono_de` por rol, leído **después** de cambiar el número a otro valor ficticio que termina en 6543: alcalde,
  control interno y admin con sesión `aal2`, número completo; secretario y enlace de la dependencia 1, `********6543`;
  dependencia 2, NULO; admin con `aal1`, NULO; sin sesión, NULO. Coincide con la regla C0 (completo para alcalde,
  control interno y admin; últimos 4 dígitos para secretario y enlace).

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

## Validación

Validador independiente (Opus), 18-dic-2026, sobre el commit 785f190 de `docs/ejecucion-script-42`, sin consultar Supabase:

- md5 de `supabase/42_cifrado_celular.sql` en la rama: `e2100af6b0a71b5d2158b113cc275407` (igual al del documento).
- Las 10 columnas de la verificación están en `supabase/42_cifrado_celular.sql:367-414`; la huella «versión del 42»
  `d90e2848…` está en `supabase/42_cifrado_celular.sql:54` y `supabase/consultas/lectura_previa_42.sql:45`; los tres
  disparadores, la espera de 10 s y las dos paradas de la reversa, en `supabase/consultas/deshacer_42.sql:5-47`;
  `[protegido]`, en `supabase/42_cifrado_celular.sql:249-258`.
- Cifras comparadas con las del coordinador: iguales en lectura previa, 10/10, conteos y huellas de producción.
- Correcciones: (1) los totales de filas de producción (31/36/30) y la hora de la clave de prueba (2:44 p. m.) no venían
  en el resumen del coordinador: quitados o marcados «por verificar»; (2) el ensayo se reescribió con lo que informó el
  coordinador (transacción deshecha, `[protegido]`, y que `********6543` se leyó después de cambiar el número), sin
  detalles que no estaban en su resumen («raise exception», «prefijo 57», «3 filas»); (3) paréntesis sobrante en C1 del
  plan; (4) `SCRIPT_42_CIFRADO_CELULAR.md` decía «por verificar» que `postgres` lea Vault desde una función: queda
  comprobado por la verificación `descifrado_coincide_con_la_columna` en las dos bases.
- Sin celulares completos, valores de clave ni secretos en los archivos del PR (búsqueda de 10 o más dígitos: solo
  identificadores de ejecuciones en filas antiguas de la bitácora; `decrypted_secret` solo en plantillas de consulta).
- Los demás documentos (`SCRIPT_55.md`, plan C1-C4, `LIMITACIONES_Y_PENDIENTES.md`, `SEGURIDAD.md`, `MODELO_DE_DATOS.md`,
  `PREGUNTAS_FRECUENTES_TI.md`, `RESUMEN_EJECUTIVO.md`, `BRECHAS_FRENTE_A_REFERENTES.md`) dicen lo mismo: ejecutado en
  modo compatible y el dato no queda oculto hasta C6; C5-C7 siguen bloqueados (`docs/PLAN_EJECUCION_HOJA_DE_RUTA.md:231-233`).

Veredicto: válido con correcciones.
