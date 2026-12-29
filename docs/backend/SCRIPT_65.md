# Script 65 · Un motivo de solo espacios en blanco ya no cuenta como motivo

Archivo: `supabase/65_motivos_sin_espacios_en_blanco.sql`. Lectura previa: `supabase/consultas/lectura_previa_65.sql`.
Reversa: `supabase/consultas/deshacer_65.sql`. Prueba: `tests/motivos-sin-blancos-65.test.mjs` (PGlite).

Estado: implementado (PR #274), validado con correcciones por otro agente (`docs/datic/VALIDACION_PR_274.md`) y
**ejecutado en `control-entes-prueba` y en producción** (detalle en «Ejecución», al final).

## Qué problema resuelve (observación O-2 del PR #266)

`docs/backend/VALIDACION_PR_266.md:124-126`: la base recortaba el motivo con `btrim`, que solo quita el espacio común; la 3.0
(`trim`) y el backend (`strip`) quitan también saltos de línea y tabuladores. Por la API directa, un motivo de diez saltos de
línea pasaba en la base. Lugares, en el texto de hoy:

| Dónde | Función | Validación de hoy |
|---|---|---|
| Cerrar un plan (disparador `trg_pm_z60_cierre_motivo`) | `pm_planes_cierre_guard` | `60:120-121` |
| Eliminar plan, hallazgo o acción | `pm_eliminar_con_motivo` | `60:238`, `60:247` |
| Anotar el motivo del borrado (dentro del disparador de borrado) | `pm_motivo_anotar` | `60:190`, `60:195` |
| Tabla `pm_motivos` | restricción `pm_motivos_motivo_check` | `60:162` |
| Corregir un requerimiento | `corregir_requerimiento` | `62:137`, `62:148` |
| Reabrir un requerimiento | `reabrir_requerimiento` | `63:134`, `63:143` |

No hay otras validaciones de motivo en `supabase/` (búsqueda de «motivo» en los scripts numerados: solo 57 en un comentario,
60, 62 y 63).

## Qué cambia

- Las cinco funciones recortan el motivo con
  `regexp_replace(motivo, '^[B]+|[B]+$', '', 'g')`, donde `B` es la lista explícita
  `\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff`: los espacios en blanco de
  `trim()` de JavaScript (la 3.0) más `\x1c-\x1f` y `\x85`, que quita además `strip()` de Python (el backend). Lista explícita,
  como en el 64: no se usa `[[:space:]]`, que depende de la configuración regional de la base.
- Después miden el largo igual que hoy (10 a 1000 caracteres) y con los **mismos mensajes**. Se guarda el motivo recortado.
- Restricción **nueva** `pm_motivos_motivo_con_texto` con la misma regla; la del 60 se conserva (cambiarla pediría la palabra
  que el conector de Supabase rechaza). Si ya hubiera filas que no la cumplen, entra `not valid` (vale para las filas nuevas y no
  toca las viejas) y la lectura previa las cuenta (`motivos_sin_texto`).
- Lo demás de cada función es igual (firmas, cuerpo, `security definer` o invoker, `search_path = ''`, dueño y permisos: el
  `revoke` y el `grant` son los mismos del 60, 62 y 63). En `pm_planes_cierre_guard` se quitaron dos comentarios internos; la
  huella normalizada ya los ignora.

Qué no cambia: disparadores, políticas, columnas, datos, la 3.0 y el backend (ya recortaban así).

Observación fuera de este script (por decidir aparte): el asunto en `corregir_requerimiento` (`62:139`, `btrim`) y las
descripciones del avance y la causa raíz (`length(trim(...)) < 10`, p. ej. `47:192`, `36:119`) tienen el mismo límite.

## Protección y huellas

Huella = md5 del código sin comentarios ni espacios (como el 58 y el 64):

| Función | Antes (60, 62, 63) | Con el 65 |
|---|---|---|
| `pm_planes_cierre_guard()` | `623d213e05a0c3c247a8966d60330073` | `1f191740296161b9c29e4478a8143220` |
| `pm_motivo_anotar(text,text,text,text)` | `9a997edb2784b5c6813459b2fd833cce` | `a58e2aecfe06a4d431e4164020445296` |
| `pm_eliminar_con_motivo(text,uuid,text)` | `8a7eea92fa2f157e1c65a28b39e59fcc` | `43192cea56faa14c559628c93688ac05` |
| `corregir_requerimiento(…8 argumentos)` | `c62663e4f76f44162b0090194318dee4` | `015767e5e14c0c352a622f25b5079042` |
| `reabrir_requerimiento(uuid,text)` | `2f679fb3e54a98ba66d9e2848281938e` | `cd1761760d00fcd2a7f1dfda5ec8510a` |

Calculadas en PGlite con el instalador 00. En Supabase coincidieron: en `control-entes-prueba` la lectura previa dijo
«antes del 65» y después «con el 65»; en producción la lectura posterior dijo «con el 65» (la previa no quedó registrada).

- Si una función existe y no es ninguna de las dos versiones, o no tiene la seguridad o el `search_path` esperados, el 65 se
  detiene sin cambiar nada. Una sola transacción; se puede repetir.
- Una función que no existe se salta (instalación parcial; así el 00 sigue sirviendo a las pruebas que quitan el 60, 62 o 63).
  La verificación la marca en `false` y la lectura previa dice «FALTA EL 60, 62 O 63».
- Si se vuelve a ejecutar el 60, el 62 o el 63, esos scripts reponen su versión: se repite el 65 después.
- Verificación final: 7 columnas en `true`.

## Cómo se ejecuta

Requiere el 60, el 62 y el 63, que ya están ejecutados en `control-entes-prueba` y en producción (60 el 20 y 26-dic, 62 el 27-dic, 63 el 28-dic-2026; archivos de main con md5 984cd041…, 90bdd484… y cb5f4838…, los mismos de los que salen las huellas «antes» de la tabla de arriba).

1. `lectura_previa_65.sql` en `control-entes-prueba`: `estado` «antes del 65»; anotar `seguridad`, `motivos_sin_texto`
   (se espera 0), `auditoria` y `eslabones_rotos`.
2. El 65: 7/7 `true`.
3. `lectura_previa_65.sql` otra vez: «con el 65», `seguridad` igual, `restriccion_motivos` true, conteos iguales.
4. Lo mismo en producción, después de validar y unir.

Reversa (`deshacer_65.sql`, solo con aprobación de Erika): devuelve las cinco funciones a las del 60, 62 y 63, letra por
letra, con sus permisos; conserva la restricción nueva de `pm_motivos`. Lectura previa después: «revertido (deshacer_65)».

## Ejecución

Archivos de main fed66de: `65_motivos_sin_espacios_en_blanco.sql` md5 bf74f518…, `lectura_previa_65.sql` md5 aadaacce….
Los pegó Erika en Edge, en el SQL Editor (el conector de Supabase estaba en otra cuenta).

| Base | Cuándo | Lectura previa | 65 | Lectura después |
|---|---|---|---|---|
| `control-entes-prueba` (znyodmfsuqegjhaknggt) | 29-dic-2026, 12:10-12:14 a. m. | «antes del 65», funciones del 60/62/63, `motivos_sin_texto` 0, `restriccion_motivos` false, auditoría 1776, 0 eslabones rotos | 7/7 `true` | «con el 65», las cinco «del 65», 0, `true`, 1776, 0 |
| producción `control-entes` (xnerfqmjgunqddpwpoep) | ejecutado antes de las 12:55 a. m. del 29-dic-2026 (hora exacta no registrada) | no quedó captura | no quedó captura de las 7 columnas | 12:55-12:56 a. m.: «con el 65», cierre/anotar/eliminar/corregir/reabrir «del 65», `seguridad`: solo se alcanza a leer el comienzo, el de `anotar` (sd, `search_path=""`, dueño postgres, authenticated/postgres/service_role); las otras cuatro funciones, por verificar; `motivos_sin_texto` 0, `restriccion_motivos` `true`, auditoría 551, 0 eslabones rotos |

En producción la pestaña del SQL Editor se cerró antes de guardar la captura del 65. La lectura posterior confirma que
quedó instalado y que no cambió datos: la auditoría sigue en 551 filas, igual que tras el 63 y el 64 (28-dic-2026), y la
cadena está íntegra. No hace falta repetirlo.

## Pruebas

`CE_PGLITE=<carpeta con node_modules/@electric-sql/pglite> node tests/motivos-sin-blancos-65.test.mjs`: 153 verificaciones (142 del implementador y 11 del validador: restricción validada sin filas malas, protección por search_path y por security invoker, restricción ajena con el mismo nombre y conteo de la lectura previa en cierre, corrección y reapertura),
como producción (sin 24 ni 37) y con el 00 completo. Motivos de solo saltos de línea, de solo tabuladores, una mezcla con
espacios Unicode y «abc» rodeado de saltos: rechazados en las cinco entradas con el mensaje de hoy; un motivo válido con
espacios alrededor se acepta y se guarda recortado; 995 caracteres con 20 saltos alrededor se aceptan; `pm_motivos` rechaza un
motivo de solo saltos; la regla coincide con `trim()` de JavaScript carácter por carácter; permisos y seguridad iguales;
repetición, protección, reversa letra por letra (md5 del código), instalación parcial (sin el 63 y sin el 60) y fila vieja (`not valid`).

`CE_PROBAR_COMO=antes` (sin el 65) **falla** en la primera expectativa. Mutaciones (revertir una sola de las cinco funciones o
quitar la restricción nueva después del 65): las 6 detectadas.
