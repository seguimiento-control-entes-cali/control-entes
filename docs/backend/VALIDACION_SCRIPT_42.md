# Validación del script 42 · Cifrado del celular (PR #151)

Validador independiente (agente Opus, 8-dic-2026). No escribió el script. Rama `feat/script-42-cifrado-celular`, desde el
commit del implementador `0ad4afd` (al día con `main` 2505b7b: `git log HEAD..origin/main` = 0 commits). No se tocó Supabase
ni se escribió ninguna clave. PGlite 0.5.15 (la misma versión que instala `.github/workflows/pruebas.yml:20`) instalado solo en
la carpeta temporal de la sesión.

## Veredicto: APROBADO CON CORRECCIONES

El diseño es correcto y prudente (modo compatible, la columna `telefono` no se toca, clave solo en Vault, funciones internas
cerradas, auditoría protegida, reversa sin «drop»). Se encontraron y corrigieron **dos errores** del script (V42-1 y V42-2), cada uno
con una prueba que falla sin la corrección (mutaciones `sin_dependencia_ve` y `llenado_solo_nulos`), y se mejoró el
procedimiento de custodia de la clave (V42-3). Quedan observaciones sin corregir (V42-4 a V42-8) para C5 o para decidir.

## 1. Hallazgos

| Id | Severidad | Qué | Dónde | Estado |
|---|---|---|---|---|
| V42-1 | Media | `telefono_de` mostraba los últimos 4 dígitos de **todo** el directorio y las notificaciones a un secretario o enlace activo **sin dependencia asignada**: `current_dep_name()` es nulo (`03_historico.sql:35-39`), la comparación `v_org = NULL` da NULL, `false or NULL` = NULL y `if not v_visible` con NULL no entra. Es el mismo error que corrigió el script 36. La política RLS (`04:36-38`) con NULL niega. | `42_cifrado_celular.sql` (antes `:193-196`) | **Corregido**: `v_visible := coalesce(…, false)`. Prueba 3v (cuentas `secSinDep` y `enlSinDep`) y prueba 3w: para cada una de las 10 cuentas y cada fila con celular de las 3 tablas, `telefono_de` tiene valor **si y solo si** RLS deja ver la fila. |
| V42-2 | Baja | Con la reversa aplicada (disparadores apagados, `deshacer_42.sql:27-29`), admin o alcalde pueden escribir por la API valores falsos en `telefono_cifrado`/`telefono_huella` (`grant select, insert, update on public.directorio to authenticated`, `04:51`). Al repetir el 42, el llenado solo tocaba filas con **nulos** (antes `:266-267`), así que lo falso quedaba para siempre (y el disparador lo conserva si el celular no cambia, `:157-159`). Con un cifrado basura, la verificación final del 42 y `telefono_de` fallaban con «Wrong key or corrupt data». | `42_cifrado_celular.sql:261-286` | **Corregido**: se recalcula toda fila cuya huella no sea la del celular actual o cuyo cifrado falte o sobre. Una fila correcta no se toca (prueba 4b: repetir no cambia los textos cifrados; 4d: no agrega auditoría). Pruebas 6o a 6s. |
| V42-3 | Media (operación) | El procedimiento de custodia proponía probar la copia de la clave escribiéndola **dentro de una consulta** (`pgp_sym_decrypt(…, '<clave>')`): quedaría en el historial del SQL Editor y posiblemente en el registro de la base. | `docs/backend/SCRIPT_42_CIFRADO_CELULAR.md` §3 | **Corregido en el documento**: ver §4 de este informe. |
| V42-4 | Baja | `telefono_de` repite la regla de visibilidad de las políticas RLS en vez de usarlas (es `security definer` y salta RLS). Si un script futuro cambia `dir_read`, `notif_read` o `deps_read` (el 49, en validación, solo las reescribe con `(select …)`, misma regla), hay que cambiar `telefono_de` igual. | `:189-199` | Observación. La prueba 3w lo vigila: si divergen, falla. |
| V42-5 | Baja | La misma clave sirve para el cifrado (`pgp_sym_encrypt`, que la deriva con S2K y sal) y para el HMAC de la huella (clave directa). No hay ataque práctico conocido, pero la práctica recomendada es separar claves por propósito. | `:121`, `:137` | Observación. Si se hace la rotación de clave (script futuro), separar las dos. |
| V42-6 | Baja (para C5) | `telefono_de` lee Vault y descifra en cada llamada; si la 3.0 o el backend la llaman por fila en un listado (C5), será lenta. Con una clave equivocada lanza «Wrong key or corrupt data» y haría fallar el listado entero. | `:199-200` | Para el diseño de C5 (lectura por lotes, y decidir si un error de descifrado devuelve nulo). |
| V42-7 | Informativa | La verificación `descifrado_coincide_con_la_columna` no revisa `notificaciones`; `todo_celular_con_huella` no comprueba que la huella sea la correcta. | `:367-374` | La prueba sí lo comprueba (1e-1f, 6q-6s). Se dejó la verificación de 10 columnas sin cambiar. |
| V42-8 | Informativa | El llenado ACTUALIZA `notificaciones`, que es una bitácora que la app no edita (`04:43-46`, sin `update` para authenticated). Lo hace el dueño, no deja auditoría (`trg_audit_notif` es solo `after insert`, `00_instalar_todo.sql:594`) y solo toca las dos columnas nuevas. | `:283-286` | Aceptable; queda anotado. |

Revisado sin hallazgo:
- **`p_tabla` no es inyectable**: lista cerrada (`:175-177`) y tres consultas fijas (`:180-186`); otra tabla da error claro (prueba 3i).
- **Funciones internas cerradas**: `revoke … from public, anon, authenticated, service_role` (`:211-213`); probado: admin, secretario,
  anon y service_role reciben «permission denied» (3l, 3n); nadie con sesión lee Vault (3m). `telefono_de` no la ejecuta anon (3f).
- **Escritura directa de las columnas nuevas** con los disparadores encendidos: se ignora en alta y en cambio (2g-2i).
- **La clave no se filtra**: no está en el script (0g) ni en la lectura previa (0l); se lee dentro de `celular_clave()`, así que no
  aparece en el texto de ninguna orden (ni en `pg_stat_statements` ni en registros de errores); los mensajes de error no la incluyen;
  la auditoría guarda «[protegido]» (1k-1n, 4j); la copia de seguridad lleva el texto cifrado, no la clave (5a).
- **`pgp_sym_encrypt(p, clave, 'cipher-algo=aes256')`**: uso correcto (la clave de 64 caracteres hexadecimales se usa como
  contraseña OpenPGP con S2K; el resultado no es determinista, por eso la unicidad usa la huella HMAC).
- **Decisión C0** (CLAUDE.md, «Cifrado del celular»): completo para admin, alcalde y control_interno; `********4567` para secretario y
  enlace (formato de `ocultar_celular` del 41); nulo para inactivos y sin sesión (3a-3e). El MFA del administrador lo sigue
  exigiendo `current_rol()` (`27_admin_exige_codigo.sql:28-42`).
- **Decisión del 41** (la auditoría no guarda el celular en claro): se mantiene; el 42 solo agrega «[protegido]» a las dos columnas
  nuevas y no toca `audit_trigger` (prueba 4i-4j). Si alguien repite el 41 después del 42 repone la función del 41; repetir el 42 la
  arregla (4f-4g). La cadena de auditoría sigue íntegra (1o, 4h).
- **Orden de los disparadores**: `trg_dir_ids` y `trg_dir_validar` (BEFORE) se ejecutan antes que `trg_dir_zcelular` por orden
  alfabético (`00_instalar_todo.sql:698`, `:3587`, `:3590`); probado (6c y 2a-2b: el cifrado usa el número ya normalizado).
- **Sin «drop»** en el script, la lectura previa ni la reversa (0f, 6d; `grep -ci drop` = 0).

## 2. Compatibilidad

- **3.0** (`frontend/`): lee las tres tablas con listas de columnas (`frontend/src/datos/supabase/index.ts:330`, `:450`, `:1136`) y
  escribe con listas de campos (`:1142-1150`, `:419-420`, `:485`): no recibe el `bytea` y no se rompe. Los tipos generados y
  `supabase/huella_esquema.json` no cambian porque el 42 no va en el instalador (`scripts/generar-instalador.mjs:25`).
- **2.6.2** (`src/`): usa `select('*')` en `dependencias` y `directorio` (`src/js/04-capa-de-datos.js:315`,
  `src/js/10-historico-y-directorio-datos.js:208`), pero la 2.x está retirada desde el 20-nov-2026 (`src/index.html:5-12`).
- **Backend** (`backend/`): consultas con columnas nombradas (`modules/directorio/infraestructura/repositorio_bd.py:31`,
  `modules/catalogos/infraestructura/repositorio_bd.py:35`, `modules/actividad/infraestructura/repositorio_bd.py:45`); su UPSERT pasa
  por el disparador (prueba 2p). `backend/tests/integracion/test_catalogos_api.py:194` usa `select *` pero corre contra el instalador
  (sin el 42).
- **Funciones de Supabase**: `avisos-planes` lee columnas nombradas (`supabase/functions/avisos-planes/index.ts:83-84`) e inserta
  notificaciones (el disparador cifra; prueba 2n); `gestion-cuentas` solo lee `id` de dependencias (`index.ts:84`); `respaldo` usa
  `respaldo_lote` con `select *` y el `bytea` viaja como `\x…`: copia y restauración probadas (5a-5h); `resumen-semanal`: sin
  consultas a estas tablas (búsqueda en `supabase/functions`).

## 3. Lectura previa y reversa

- `consultas/lectura_previa_42.sql`: solo lectura, solo muestra true/false de Vault, sin celulares; comprueba pgcrypto,
  `gen_random_bytes`, `vault.create_secret`, la versión de `audit_ocultar_celular`, repetidos y quién ejecuta. Correcta.
- `consultas/deshacer_42.sql`: guardia, candado, apaga disparadores y vacía las columnas sin cambiar `updated_at` (6e-6k). Correcta.
  Con V42-2 corregido, repetir el 42 tras la reversa deja todo bien aunque alguien haya escrito a mano mientras tanto.
- Orden con el 41: documentado en el script (`:27`) y en `SCRIPT_42_CIFRADO_CELULAR.md` §1. La reversa del 42 **no** repone la función
  del 41 (la protección se queda a propósito); si algún día se revierte el 41, la `audit_ocultar_celular` del 42 la reemplaza el 41 y
  conviene repetir después el 42.
- `vault.create_secret`: la documentación oficial (https://supabase.com/docs/guides/database/vault, consultada el 8-dic-2026) muestra
  el orden secreto, nombre único opcional y descripción opcional, y que devuelve el UUID del secreto; **no** publica la firma formal.
  La lectura previa busca `vault.create_secret(text,text,text,uuid)`: el cuarto argumento (`new_key_id`) no está en la documentación
  leída: **por verificar** en el proyecto (la lectura previa ya lo muestra con `vault_create_secret_ok`).
  La misma página dice: restaurar en el mismo proyecto o «restaurar en un proyecto nuevo» conserva la llave de Vault; un
  `pg_dump`/`pg_restore` manual a otro proyecto crea una llave nueva y no descifra los secretos copiados.

## 4. Custodia de la clave (V42-3): procedimiento recomendado

1. Crear la clave dentro de la base (`SCRIPT_42_CIFRADO_CELULAR.md` §2): así no se escribe en ninguna consulta ni pasa por la
   conversación. Mientras se crea y se lee, Claude in Chrome no debe estar conectado a esa pestaña.
2. Erika la lee ella misma con un `select` (el resultado no queda en el historial de consultas) y la guarda fuera de línea en dos
   lugares (gestor de contraseñas que indique DATIC o sobre sellado), con dos custodios.
3. Se anota la **huella SHA-256** de la clave (`extensions.digest`), que sirve para comprobar la copia sin revelarla.
4. La prueba de recuperación compara la SHA-256 de la copia, calculada en el equipo de Erika sin internet, con esa huella. Nunca se
   escribe la clave en una consulta para «probarla».
5. Solo una recuperación real escribe la clave (crear el secreto en otro proyecto); se hace en una sesión de Erika y se borra la
   consulta del historial, o con `psql`.

## 5. Pruebas (salidas reales)

`CE_PGLITE=<carpeta temporal> node tests/cifrado-celular-42.test.mjs`:

- Antes de corregir (script `0ad4afd`): `TZ=UTC` → `cifrado-celular-42.test.mjs: 152 verificaciones OK`; `TZ=America/Bogota` → `152 verificaciones OK`.
- Con las correcciones: `TZ=UTC` → `cifrado-celular-42.test.mjs: 233 verificaciones OK`; `TZ=America/Bogota` → `233 verificaciones OK`.

Mutaciones con el script final (`CE_MUTAR=<nombre>`; cada una debe hacer fallar la prueba):

| Mutación | Origen | Resultado real (salida 1 = la prueba falla, correcto) |
|---|---|---|
| `sin_dependencia_ve` | validador (V42-1) | salida 1 · `3v. secSinDep: telefono_de del directorio es nulo` |
| `llenado_solo_nulos` | validador (V42-2; reproduce la condición de 0ad4afd) | salida 1 · `error: Wrong key or corrupt data` al repetir el 42 tras escribir a mano durante la reversa |
| `sin_recalcular_al_cambiar` | implementador | salida 1 · `2d. al cambiar el celular cambia la huella` |
| `secretario_ve_completo` | implementador | salida 1 · `3a. directorio, secA` |
| `sin_proteger_auditoria` | implementador | salida 1 · `Autoprueba fallida: la auditoría no protege el cifrado ni la huella` |
| `sin_llenar_notificaciones` | implementador (texto ajustado a la condición nueva) | salida 1 · `1a. la verificación del script: todo en true` |
| `ve_otra_dependencia` | implementador | salida 1 · `3a. directorio, secB` |
| `columnas_editables` | implementador | salida 1 · `2g. editar a mano telefono_cifrado no sirve` |
| `internas_abiertas` | implementador | salida 1 · `1a. la verificación del script: todo en true` |
| `huella_sin_normalizar` | implementador | salida 1 · `Autoprueba fallida: el cifrado o la huella del celular no dieron lo esperado` |
| `sin_indice_unico` | implementador | salida 1 · `1a. la verificación del script: todo en true` |
| `rol_inactivo_ve` | implementador | salida 1 · `3a. directorio, adminInactivo` |

Las 12 detectadas. Además: `node tests/instalador.test.cjs` → `OK: 57 verificaciones del instalador completo`;
`node scripts/generar-instalador.mjs --revisar` → `supabase/00_instalar_todo.sql está al día`. La batería completa (`npm test`, lint,
formato, backend) la corre GitHub Actions (portátil con poca memoria).

## 6. CI de GitHub

El PR quedó en conflicto con `main` al unirse el script 49 (PR #149, ccf4d49): el validador unió `main` en la rama (sin forzar),
conservando lo de ambos en `docs/datic/REGISTRO_AGENTES.md`, `supabase/README.md` (se agregaron además las consultas del 42) y
`tests/ejecutar-pruebas.cjs`, y regeneró `supabase/00_instalar_todo.sql` (ahora con el 49, sin el 42). Después de unir: prueba del 42
`233 verificaciones OK` en UTC y America/Bogota (la 3w compara `telefono_de` con las políticas YA reescritas por el 49, sin
diferencias); `tests/instalador.test.cjs` → `OK: 58 verificaciones`; `generar-instalador.mjs --revisar` → al día.

CI de GitHub en el commit 34271bd (antes de unir main): Pruebas y Frontend 3.0 en verde (run 48182845926 y 48182845760).
CI en el commit bae68c4 (rama ya unida con `main` ccf4d49), todo en verde: Pruebas (pull_request 48188543156 y push 48188533372),
Backend (pull_request 48188543108) y Frontend 3.0 (pull_request 48188543102 y push 48188533862). Este documento se terminó en un commit
posterior que solo cambia este archivo.

## 7. Qué falta para ejecutarlo en `control-entes-prueba`

1. Unir el PR #151 (con CI en verde).
2. Lectura previa (`consultas/lectura_previa_42.sql`) en prueba: `vault_disponible`, `cifrar_ok`, `descifrar_ok`, `hmac_ok`,
   `gen_random_bytes_ok` en true; `audit_ocultar_celular` = «versión del 41»; 0 columnas nuevas; 0 repetidos; `puede_leer_vault` true.
3. Crear el secreto `ce_clave_celular` en la bóveda de prueba: lo crea **Erika** (regla de secretos de CLAUDE.md) con la línea de §2
   del documento; en prueba no hace falta custodiarlo (datos ficticios).
4. Ejecutar el 42 (sin «drop»): verificación de 10 columnas en true; repetir la lectura previa («versión del 42», 6 columnas);
   comprobar auditoría íntegra (0 eslabones rotos).
5. Producción, después: lectura previa (incluido `gen_random_bytes` y la firma de `vault.create_secret`), clave nueva creada por Erika
   con la custodia de §4 hecha ANTES de ejecutar el 42 (sin copia de la clave, un error de Vault dejaría ilegible el cifrado).

## 8. Segunda validación: puesta al día del 16-dic-2026 (validador distinto, Opus)

Revisado: `git diff 37fc9ed..4abdf31` y el script completo. No se tocó Supabase. **Veredicto: APROBADO CON CORRECCIONES** para
`control-entes-prueba`; producción, después de ese ensayo.

### 8.1 Hallazgos

| Id | Severidad | Qué | Estado |
|---|---|---|---|
| V42-9 | Alta a futuro (hoy no ocurre) | Repetir el 42, o aplicar su reversa, **después** de vaciar `telefono` (C6) ponía en nulo el cifrado: se perdía la única copia de todos los celulares, sin aviso. El script se anuncia como repetible. | **Corregido** en el 42 y en `deshacer_42.sql`: si una tabla tiene celulares cifrados y ninguno en claro, se detienen sin cambiar nada (prueba 6z). Si C6 vacía solo parte de una tabla, esta guarda no lo ve: C6 debe cambiar también el llenado del 42. |
| V42-10 | Media | Agregar columnas pide el candado exclusivo. Sin límite de espera, una consulta larga de otro habría dejado en fila detrás del 42 a toda lectura de las tres tablas. | **Corregido**: `lock_timeout` de 10 s por candado, en el 42 y en la reversa. Comprobado solo por texto (0n): PGlite tiene una sola conexión. |
| V42-11 | Media | La verificación final solo miraba los tres disparadores del 42. Si quedaban apagados la validación del directorio o la auditoría, salía todo en true. | **Corregido**: `disparadores_activos` exige que no haya ninguno apagado en las tres tablas. La prueba 1j cuenta las filas de auditoría del llenado. |
| V42-12 | Media | La prueba corría como superusuario, así que no probaba que `postgres` (que en Supabase no lo es) pudiera leer Vault desde las funciones. | **Corregido**: sección 8 de la prueba, con una dueña sin superusuario y los permisos del código oficial (8.3). |
| V42-13 | Media | La lectura previa solo miraba que existieran las funciones, y el SQL Editor muestra solo el último resultado. | **Corregido**: `vault_descifra_ok` y `cifra_y_descifra_ok` descifran de verdad; se indica ejecutarla bloque por bloque. Sin Vault da error en el bloque 2 (se explica: no ejecutar). |
| V42-14 | Media (guía) | La guía no avisaba que la clave queda a la vista, ni cómo quitarla de la pantalla y del portapapeles, ni pedía comprobar la copia. Si se borraba la clave, mandaba escribir la vieja en una consulta, sin necesidad. | **Corregido** en §2b, §2c y §3 del documento. |
| V42-15 | Media | `service_role` puede leer Vault por defecto en Supabase (8.3). El script le cierra las funciones internas, pero ese permiso es de Supabase. | Documentado (§2d). **Por verificar antes de producción**: que `vault` no esté entre los esquemas expuestos de la API. |
| V42-16 | Baja | Si `audit_trigger` no existiera, la guarda comparaba con nulo y no se detenía. | **Corregido** (`coalesce`). |
| V42-17 | Baja (3.0) | Actividad mostraría «telefono_cifrado: [protegido] → [protegido]» (`frontend/src/dominio/actividad.ts:90-107`). | Sin corregir: no daña nada; hacerlo antes de C5. |

### 8.2 Sección 5 (disparadores apagados durante el llenado)

- Todo va en una transacción: un error deshace también el apagado. El candado `share row exclusive` se toma antes del llenado, así que
  nadie escribe mientras los disparadores están apagados y no se pierden cambios de otros: esperan y pasan después por el disparador.
- Los de auditoría (`trg_audit_dir`, `trg_audit_deps`) no se apagan; el llenado deja una fila por celular. `notificaciones` no audita
  actualizaciones desde antes (`trg_audit_notif` es solo `after insert`).
- Costo: las tres tablas quedan bloqueadas, incluso para leer, hasta el final. Son pocas filas; la duración real en Supabase está por medir
  en el ensayo.

### 8.3 Vault, contra fuentes oficiales (16-dic-2026)

- `vault.create_secret(new_secret text, new_name text, new_description text, new_key_id uuid)` e índice único sobre `name`:
  https://github.com/supabase/vault, `sql/supabase_vault--0.3.0.sql`. Confirma la firma que busca la lectura previa.
- `postgres` recibe `select, delete` sobre `vault.secrets` y `vault.decrypted_secrets`, y ejecución de `create_secret`, `update_secret` y la función
  de descifrar; `service_role`, también: https://github.com/supabase/postgres,
  `ansible/files/postgresql_extension_custom_scripts/supabase_vault/after-create.sql`. Es el código actual: que los dos proyectos lo tengan
  igual lo dirá la lectura previa.
- La llave de Vault no está en la base; un `pg_dump`/`pg_restore` a otro proyecto no descifra: https://supabase.com/docs/guides/database/vault.
- Escribir un secreto en una orden lo deja en los registros: README de https://github.com/supabase/vault.

### 8.4 Unión con main, convivencia y script 54

- `git diff origin/main HEAD` (main 1986c1d, ya contenido en la rama): 15 archivos, todos del 42; ningún archivo borrado; las 18 líneas
  quitadas son textos y listas reemplazadas por su versión con el 42. No se perdió nada.
- De 43 a 53 ninguno redefine lo que usa el 42; el 45, el 52 y el 53 solo nombran `audit_trigger` o ajustan permisos.
- **54** (`origin/feat/script-54-endurecimiento`, b772805): ensayo aparte, sobre la base de producción y la de prueba, con los órdenes
  42-54, 54-42-54-42 y 42-54-reversa 42-42-reversa 54-54. Siempre 42: 10/10, 54: 8/8 y reversas 3/3; guardar un celular y `telefono_de`
  funcionan. Al unir las dos ramas habrá que regenerar el `00` y resolver textos en `supabase/README.md` y `tests/ejecutar-pruebas.cjs`.
- 3.0: lee y escribe `telefono` con listas de columnas (`frontend/src/datos/supabase/index.ts:353`, `:475`, `:1202`): no recibe las nuevas.
- «drop»: 0 apariciones en el script, la lectura previa y la reversa (0f y 6d).

### 8.5 Pruebas

`CE_PGLITE=<carpeta> node tests/cifrado-celular-42.test.mjs`: antes de corregir, `314 verificaciones OK`; con las correcciones, `TZ=UTC` y
`TZ=America/Bogota`: `338 verificaciones OK`. `node scripts/generar-instalador.mjs --revisar`: al día. `node tests/instalador.test.cjs`: `OK: 63
verificaciones`. La batería completa la corre GitHub Actions en el PR #151.

Mutaciones nuevas (la prueba debe fallar con cada una). Las 14 anteriores, repetidas con el script final, también dieron salida 1: 25 de 25.

| Mutación | Resultado real |
|---|---|
| `validacion_queda_apagada` | salida 1 · `1a. la verificación del script: todo en true` |
| `cifrado_queda_apagado` | salida 1 · `4a. repetido: la verificación sigue en true` |
| `llenado_sin_auditoria` | salida 1 · `1a. la verificación del script: todo en true` |
| `llenado_sin_auditoria_que_la_enciende` | salida 1 · `1j. el llenado deja una fila de auditoría por cada directorio y dependencia con celular` |
| `repetir_tras_c6_borra` | salida 1 · `6z. directorio sin columna en claro: el 42 no se repite` |
| `sin_limite_de_espera` | salida 1 · `0n. el script espera como máximo 10 segundos por las tablas` |
| `auditoria_sin_el_41` | salida 1 · `0m. audit_trigger que no usa la función del 41` |
| `cualquier_secreto` | salida 1 · `1f. directorio: la huella es el HMAC-SHA256 del número con la clave (calculado en la prueba)` |
| `cifrado_debil` | salida 1 · `1g. directorio: cifrado con AES-256 (RFC 4880: versión 4, algoritmo 9)` |
| `disparador_sin_permiso` | salida 1 · `1a. la verificación del script: todo en true` |
| `telefono_de_para_anon` | salida 1 · `1a. la verificación del script: todo en true` |

### 8.6 Riesgos antes de ejecutarlo

1. Ningún ensayo ha usado el Vault real: la lectura previa en `control-entes-prueba` decide.
2. La copia de la clave de producción debe existir **antes** de C6. Hasta entonces el celular sigue también en claro en `telefono`: el 42
   prepara el cambio, todavía no protege ese dato.
3. Con el 42 puesto, si la clave falta no se puede guardar un celular nuevo ni una notificación con celular (mensaje claro). Salida: 2c del documento.
4. Ejecutarlo en un momento sin uso, lejos de la copia de las 11:00 p. m., y con una copia reciente verificada.
