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
