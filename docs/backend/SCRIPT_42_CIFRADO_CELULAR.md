# Script 42 · Cifrado del celular en modo compatible (C1 a C4)

Estado (18-dic-2026): **EJECUTADO** en `control-entes-prueba` y en producción, con la clave `ce_clave_celular` creada por Erika
en cada base; resultados en `docs/backend/EJECUCION_SCRIPT_42.md`. La versión del 8-dic se validó con correcciones
y la puesta al día del 16-dic (scripts 43 a 53 y repetir el 42 con una clave nueva, §9) la validó otro agente, también con correcciones
(`docs/backend/VALIDACION_SCRIPT_42.md`, §8). Decisión de origen: Erika, 5-dic-2026 (C0 de `docs/PLAN_EJECUCION_HOJA_DE_RUTA.md`): pgcrypto con la clave en
Vault; número completo para alcalde, control interno y admin (respaldo); secretario y enlace, solo los últimos 4 dígitos.

Archivos: `supabase/42_cifrado_celular.sql` (el script), `supabase/consultas/lectura_previa_42.sql` (solo lectura),
`supabase/consultas/deshacer_42.sql` (reversa), `tests/cifrado-celular-42.test.mjs` (338 verificaciones en PGlite).

## 1. Qué hace

| Tabla | Columna del celular (no se toca) | Fuente |
|---|---|---|
| `dependencias` | `telefono` | `supabase/01_schema.sql:37` |
| `directorio` | `telefono` | `supabase/04_directorio_notificaciones.sql:12` |
| `notificaciones` | `telefono` | `supabase/04_directorio_notificaciones.sql:22` |

(Búsqueda de `telefono` en los scripts 01 a 48: no hay otra tabla con celular; `profiles` no tiene.)

A cada tabla se le agregan dos columnas: `telefono_cifrado bytea` (el número cifrado con `pgp_sym_encrypt`, AES-256) y
`telefono_huella text` (HMAC-SHA256 del número normalizado, solo dígitos). En `directorio` hay además un índice único sobre
la huella (`ux_directorio_telefono_huella`), con la misma regla que `ux_directorio_telefono` (`06_directorio_validaciones.sql:62`).

- **La clave** vive en Vault con el nombre `ce_clave_celular`. El script NO la crea; si no existe (o tiene menos de 32
  caracteres) se detiene sin cambiar nada: «Falta el secreto ce_clave_celular en Vault: créelo antes de ejecutar el 42».
- **Funciones** (todas `security definer` con `search_path` fijo en vacío y todo calificado): `celular_clave`,
  `celular_normalizar`, `celular_cifrar`, `celular_descifrar`, `celular_huella`, `celular_mantener` (disparador) y
  `telefono_de(p_tabla text, p_id bigint)` (C3). Las seis internas no tienen permiso para PUBLIC, anon, authenticated ni
  service_role. `telefono_de` solo para `authenticated` (anon y PUBLIC sin permiso).
- **`telefono_de`** devuelve el número completo a `admin`, `alcalde` y `control_interno` activos; los últimos 4 con el
  formato de `public.ocultar_celular` del script 41 (`********4567`) a `secretario` y `enlace`, y solo de lo que la política RLS
  ya les deja ver (directorio y notificaciones de su dependencia, `04:36-46`; dependencias la lee cualquier rol con sesión,
  `01_schema.sql:343`); nulo para los demás, para cuentas inactivas y sin sesión (`current_rol()` es nulo, `01_schema.sql:76-78`,
  script 36). Si la fila aún no tiene el cifrado, usa la columna actual con la misma regla (modo compatible).
- **Llenado inicial (C2)** desde la columna actual, antes de crear los disparadores, con el candado de tabla
  `share row exclusive` y sin revalidar ni cambiar `updated_at` del directorio (igual que el script 32).
- **Disparadores** `trg_dir_zcelular`, `trg_notif_zcelular`, `trg_deps_zcelular` (BEFORE INSERT OR UPDATE): el nombre los hace
  correr después de `trg_dir_validar`, que normaliza el celular (`06:38-39`, `07:25-27`). Recalculan en alta, en cambio de
  celular y en filas sin llenar; si el celular no cambió, conservan lo que había (las columnas nuevas no se editan a mano).
- **Auditoría.** `audit_trigger()` guarda `to_jsonb(new)` (`01_schema.sql:195`), que ahora incluiría el cifrado y la huella.
  Como la cadena no se puede borrar, el script reemplaza `audit_ocultar_celular(jsonb)` (la del 41) por una versión que además
  pone «[protegido]» en esas dos claves (payload y cambios). `audit_trigger()` NO se toca. **Cuidado:** volver a ejecutar el 41
  después del 42 repone la función del 41; si pasa, volver a ejecutar el 42 (la prueba lo comprueba, sección 4).

No se tocan: la columna `telefono`, las políticas RLS, los permisos de tabla, `audit_trigger`, la 2.6.2, la 3.0 ni el backend.

## 2. Guía para Erika: crear la clave (5 minutos por proyecto)

**Qué es.** Una clave larga que la base usa para cifrar los celulares. Se llama `ce_clave_celular` y vive en la bóveda de Supabase
(Vault). La inventa la propia base: usted no tiene que pensarla ni escribirla, y Claude no la ve.

**Antes de empezar:** el panel de Supabase en inglés (sin traducir la página) y la extensión de Claude en Chrome **desconectada** de
esa pestaña.

### 2a. En el proyecto de prueba (`control-entes-prueba`)

1. Entre a supabase.com y abra el proyecto **control-entes-prueba**. Mire el nombre arriba: que diga *prueba*.
2. En el menú de la izquierda abra **SQL Editor** y una consulta nueva.
3. Copie y pegue esta línea, completa, sin cambiarle nada:

   ```sql
   select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ce_clave_celular', 'Clave del cifrado del celular (script 42)');
   ```

4. Oprima **Run**. Debe salir una fila con un código de letras y números separado por guiones. Ese código es solo el número de la
   ficha, **no** es la clave.
5. Compruebe que quedó bien. Borre lo anterior, pegue esto y oprima **Run**:

   ```sql
   select name, length(decrypted_secret) >= 32 as clave_ok from vault.decrypted_secrets where name = 'ce_clave_celular';
   ```

   Debe salir **una** fila que diga `ce_clave_celular` y `true`.
6. Avísele a Claude: «ya creé la clave en prueba». En prueba no hay que guardar copia (los datos son ficticios).

Si en el paso 4 sale un error de nombre repetido (`duplicate key`), la clave ya estaba creada: siga con el paso 5.

### 2b. En producción (`control-entes`), solo cuando prueba haya salido bien

1. Repita los pasos 1 a 5 en el proyecto **control-entes**. Es otra clave, distinta de la de prueba.
2. **Guarde una copia ahora mismo**, antes de que se ejecute el script. Pegue y oprima **Run**:

   ```sql
   select decrypted_secret from vault.decrypted_secrets where name = 'ce_clave_celular';
   ```

   Salen 64 letras y números. **Desde este momento la clave está a la vista en la pantalla:** que no haya nadie al lado, ni pantalla
   compartida o en grabación. Guárdelos igual que la frase de las copias de seguridad: fuera de la conversación, en dos lugares
   (por ejemplo, su gestor de contraseñas y un papel en sobre cerrado). Nunca por correo, chat, foto ni archivo del proyecto, y no se
   los dé a Claude.
3. Compruebe la copia **antes** de borrar la pantalla: compárela con lo que guardó, de cuatro en cuatro. Son solo números y letras de
   la *a* a la *f* (no hay «o» ni «l»: es cero y es uno).
4. Quite la clave de la pantalla: borre la consulta, escriba `select 1;`, oprima **Run** y cierre esa pestaña. No use los botones de
   exportar o descargar el resultado. Si copió la clave con Ctrl+C, copie después cualquier otra palabra; si tiene encendido el
   historial del portapapeles (tecla Windows + V), bórrelo también.
5. Avísele a Claude: «ya creé la clave en producción y guardé la copia».

### 2c. ¿Y si la clave se pierde o se borra?

| Situación | Qué pasa | Qué se hace |
|---|---|---|
| Se pierde **su copia**, pero la clave sigue en Supabase | Nada. La app sigue igual | Volver a leerla (2b, paso 2) y guardarla otra vez |
| Se borra **la clave de Supabase** y usted tiene la copia | No se puede guardar un celular nuevo ni cambiado, ni registrar una notificación que lleve celular (sale un mensaje que lo dice); lo demás funciona | Mientras la columna `telefono` siga completa (hoy): crear una clave **nueva** con la línea de 2a, paso 3, guardar su copia y pedir que se repita el 42. Es más seguro que escribir la clave vieja en una consulta, donde quedaría anotada |
| Alguien **cambió** el valor de la clave en el panel | Lo mismo, y los celulares ya cifrados no se pueden leer con la clave nueva | Guardar la copia de la clave que quedó (2b) y pedir que se repita el 42 |
| Se pierden **las dos**, hoy (modo compatible) | Lo mismo que arriba. **No se pierde ningún celular**: la columna de siempre, `telefono`, sigue completa | Crear una clave nueva con la línea de 2a, paso 3, guardar su copia y volver a ejecutar el 42: vuelve a cifrar todo (probado, §8) |
| Se pierden **las dos**, cuando ya se haya quitado la columna sin cifrar (paso C6, que no está hecho) | **Los celulares no se pueden recuperar.** Nadie puede: ni Claude, ni Supabase | Volver a escribirlos. Por eso la copia es obligatoria antes de llegar a C6 |

Regla simple: **no cambie ni borre `ce_clave_celular` en el panel.** El panel también tiene una pantalla para crear secretos en Vault
(documentación oficial, https://supabase.com/docs/guides/database/vault), pero ahí habría que inventar y escribir la clave a mano; por eso
se recomienda la línea de 2a, paso 3.

### 2d. Notas técnicas

Firma verificada en la documentación oficial de Supabase (https://supabase.com/docs/guides/database/vault, consulta del
8-dic-2026): `vault.create_secret(secret, unique_name, description)`; devuelve el UUID del secreto nuevo. Que
`extensions.gen_random_bytes` exista en el proyecto de prueba (con supabase_vault 0.3.1) lo verificó el coordinador el 8-dic-2026 (dato del encargo; este agente no tocó Supabase); en producción: por verificar con la lectura previa. La clave resultante
tiene 64 caracteres hexadecimales (256 bits). La línea de 2a no contiene la clave, así que no queda en el historial ni en los
registros; escribirla a mano en una consulta sí la dejaría: el README oficial de Vault (https://github.com/supabase/vault) avisa que esas órdenes se registran sin cifrar.

Permisos de Vault (código oficial de Supabase, https://github.com/supabase/postgres, archivo
`ansible/files/postgresql_extension_custom_scripts/supabase_vault/after-create.sql`, leído el 16-dic-2026): `postgres` puede leer
`vault.decrypted_secrets`, crear y cambiar secretos; **`service_role` también puede leerlos**. anon y authenticated, no. Consecuencia: quien
tenga la clave `service_role` podría leer la clave del celular si el esquema `vault` estuviera expuesto en la API. Antes de producción,
comprobar en el panel (Settings → API → Exposed schemas) que `vault` **no** esté en la lista: por verificar. Ese permiso lo da
Supabase, no este repositorio. La lectura previa (`lectura_previa_42.sql`) comprueba la clave sin mostrarla (solo true/false).

## 3. Cómo se respalda la clave (riesgo principal)

**Sin la clave, el celular cifrado no se puede recuperar.** Hechos (documentación de Supabase y del repositorio):
- Vault guarda el secreto cifrado en la base y Supabase administra su llave aparte (documentación de Vault citada arriba).
- Las copias que hace la función `respaldo` (`supabase/functions/respaldo/index.ts`, `supabase/23_respaldo_texto.sql`) llevan las
  tablas, **no** Vault. Una copia restaurada en otro proyecto trae el texto cifrado pero no la clave.
- Hoy producción está en el plan gratuito de Supabase, sin copias del proveedor (CLAUDE.md, hallazgo F-1).

Procedimiento propuesto (por aprobar con Erika y DATIC; no se ha hecho nada). Ajustado por el validador (8-dic-2026,
`docs/backend/VALIDACION_SCRIPT_42.md` §4) para que la clave nunca quede escrita en el texto de una consulta (el SQL Editor guarda
el historial de consultas y la base puede registrar el texto de las órdenes; el resultado de una consulta no se guarda así):
1. La clave se crea DENTRO de la base con la línea de §2 (no se escribe en ningún lado). Antes de hacerlo y mientras dura el
   paso 2, la extensión Claude in Chrome **no** debe estar conectada a esa pestaña (así la clave no pasa por la conversación).
2. Erika la lee ella misma en el SQL Editor (`select decrypted_secret from vault.decrypted_secrets where name = 'ce_clave_celular';`)
   y la guarda **fuera de línea**: en el gestor de contraseñas institucional que indique DATIC o impresa en sobre sellado, **en dos
   lugares distintos** y con dos custodios (Erika y quien designe DATIC). Nunca por correo, chat, repositorio, captura de pantalla
   ni a Claude. Cada proyecto tiene su propia clave: la de `control-entes-prueba` no necesita custodia (son datos ficticios).
3. Anotar en un lugar aparte (no la clave) la fecha de creación, el nombre `ce_clave_celular`, el proyecto y quién la custodia,
   y la **huella** de la clave: `select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex') from vault.decrypted_secrets
   where name = 'ce_clave_celular';` (la huella no permite reconstruir la clave y sí comprobarla).
4. Prueba de recuperación (una vez y cada vez que cambie el custodio): calcular la SHA-256 de la copia guardada en el propio equipo
   de Erika, sin internet (en PowerShell: un ayudante como el de `ce_app`, que lee la clave de un archivo temporal y lo borra) y
   compararla con la huella del paso 3. Si coinciden, la copia sirve. **No** escribir la clave dentro de una consulta SQL para
   probarla (quedaría en el historial).
5. Recuperación real (otro proyecto u otro servidor). Mientras la copia traiga `telefono` en claro (hasta C6), lo más seguro es crear una
   clave nueva con la línea de §2a y repetir el 42: no hay que escribir la vieja. Después de C6: crear el secreto con el valor guardado. Ese único paso sí escribe la clave en una
   consulta; hacerlo en una sesión que Erika controle y borrar después esa consulta del historial del SQL Editor (o usar `psql`).
   Alternativa de Supabase, sin escribir la clave: un restaurado al MISMO proyecto, o «restaurar en un proyecto nuevo», conservan la
   llave de Vault (documentación oficial de Vault, consultada el 8-dic-2026); un `pg_dump`/`pg_restore` manual a otro proyecto NO.
6. **Cambiar la clave (rotación o clave perdida), mientras `telefono` siga en claro:** poner la clave nueva en Vault y **enseguida**
   volver a ejecutar el 42, que recalcula el cifrado y la huella de todas las filas desde `telefono`. Entre un paso y el otro,
   `telefono_de` responde «Wrong key or corrupt data» en las filas viejas (la 3.0 de hoy no la usa). **Después de C6** (columna en claro
   vacía) este camino ya no sirve, y el 42 y su reversa **se niegan a correr** si encuentran una tabla con celulares cifrados y ninguno en
   claro, porque borrarían la única copia (prueba 6z). Antes de C6 hace falta un script que re-cifre con la clave vieja y la nueva.

## 4. Qué pasa en una restauración

`scripts/restaurar-respaldo.mjs:94` restaura con `session_replication_role = replica`: no corren los disparadores y el cifrado y la
huella se restauran tal cual desde la copia (`json_populate_recordset`, `:105`; el `bytea` viaja como `\x…`). La prueba restaura
la copia y las tres tablas quedan idénticas (celular, cifrado y huella), también desde una copia cifrada como las que hace hoy la función
`respaldo` (marca `CEAES1`; se abre con la frase `RESPALDO_CLAVE`, que es **otra** clave: una abre el archivo de la copia y la otra
descifra los celulares). La copia lleva además la columna `telefono` en claro (hasta C6), protegida por el cifrado del archivo.
- **Mismo proyecto:** nada más que hacer; `telefono_de` sigue descifrando con la clave de Vault.
- **Otro servidor:** primero crear en su Vault el secreto `ce_clave_celular` con el MISMO valor (de la copia fuera de línea). Con otra
  clave, el cifrado no se descifra y la huella no coincide.
- **Copia anterior al 42** (sin las columnas nuevas): se restaura y las columnas quedan vacías; volver a ejecutar el 42 las llena.
- **Copia con el 42 en una base que no lo tiene:** la restauración se detiene sin cambiar nada y nombra esas
  columnas; se genera de nuevo el SQL con `--sin-columnas` y la lista que muestra el mensaje, y se restaura sin ellas (probado).
- Sin el secreto en Vault: restaurar funciona (no usa la clave); lo que no funciona es guardar un celular NUEVO (el disparador
  responde con el mensaje claro). Guardar un registro sin celular o cambiar otros datos sí funciona (probado).

## 5. Lectura previa y verificación

**Antes (prueba y luego producción):** ejecutar `supabase/consultas/lectura_previa_42.sql` **bloque por bloque** (solo lectura, no muestra la
clave ni celulares) y comprobar: `vault_descifra_ok` y `cifra_y_descifra_ok` en true (descifran de verdad, no solo miran que las funciones existan; sirven también antes de crear la clave); `secreto_existe` y `secreto_largo_ok` en true; `cifrar_ok`, `descifrar_ok`, `hmac_ok` en true; `audit_ocultar_celular` =
«versión del 41» (o «versión del 42» si ya corrió); 0 columnas nuevas; `directorio_celulares_repetidos` = 0; `puede_leer_vault` = true.
Si `audit_ocultar_celular` sale «DESCONOCIDA» o «no existe», NO ejecutar. Anotar el conteo de filas de auditoría (el llenado agrega una
por cada fila de directorio y de dependencias con celular, con el cifrado y la huella ocultos; las notificaciones no se auditan al
actualizar, `04:56`).

**Durante:** las tres tablas quedan ocupadas, también para leer, hasta que el script termina. Si alguien las está usando, espera como máximo 10 segundos; si sale
«canceling statement due to lock timeout», no se cambió nada y se repite más tarde.

**Después:** el script termina con una consulta de 10 columnas con nombre que deben salir todas en `true`:
`columnas_nuevas`, `funciones_security_definer_search_path_fijo`, `sin_permiso_public`, `internas_cerradas_a_anon_y_authenticated`,
`telefono_de_para_sesiones`, `disparadores_activos`, `indice_unico_huella`, `auditoria_protege_cifrado`, `todo_celular_con_huella` (la huella de cada fila es la del
celular con la clave actual), `descifrado_coincide_con_la_columna` (las tres tablas). Luego repetir la lectura previa: «versión del 42» y 6 columnas.

Primer ensayo manual sugerido en prueba (con datos ficticios): editar un celular ficticio en la 3.0 apuntando a prueba y comprobar
`select telefono_cifrado is not null, telefono_huella from public.directorio where ...` y `select public.telefono_de('directorio', id)`
con la sesión de un administrador.

**Diferencias esperadas en la huella del esquema** (`supabase/huella_esquema.json`, `npm run bd:huella -- --comparar`): el 42 NO va en
el instalador `00` (necesita el secreto de Vault, que no existe en un proyecto vacío; mismo trato que el 21, 25 y 38 en
`scripts/generar-instalador.mjs`), por eso la huella y los tipos generados del repositorio no cambian y, tras ejecutarlo, la
comparación con la base mostrará: 6 columnas, 7 funciones, 3 disparadores y 1 índice nuevos, y el cuerpo distinto de
`audit_ocultar_celular`. No es un error. Una instalación nueva: instalar el `00`, crear el secreto y ejecutar el 42.

## 6. Cómo volver atrás

`supabase/consultas/deshacer_42.sql` (con aprobación de Erika): apaga los tres disparadores y vacía `telefono_cifrado` y
`telefono_huella` (así `telefono_de` usa la columna `telefono`, que nunca se tocó, y no devuelve números viejos). No borra columnas ni
funciones (el conector de Supabase rechaza la orden de borrar). Volver a ejecutar el 42 enciende los disparadores y vuelve a llenar.
La protección de la auditoría se queda (el cifrado nunca debe grabarse allí).

## 7. Revisión de interacciones

- **Backend (`backend/`).** Todas sus consultas sobre estas tablas nombran las columnas, ninguna usa `select *`:
  `modules/directorio/infraestructura/repositorio_bd.py:31-36` (incluye el `UPSERT … on conflict (organismo, cargo)`, que pasa por el
  disparador; probado), `modules/catalogos/infraestructura/repositorio_bd.py:34,47,51`, `modules/actividad/infraestructura/repositorio_bd.py:44,52`.
  El backend sigue enmascarando en Python (`shared/enmascarado.py`, B-38) con la columna actual; leer por `telefono_de` es C5 y no se tocó.
  El mensaje del backend para el celular repetido (`modules/directorio/dominio/modelos.py:21`, `ux_directorio_telefono`) sigue valiendo: ese índice
  se evalúa antes que el de la huella (se creó antes).
- **2.6.2 y 3.0.** Escriben con listas de campos (`src/js/10-historico-y-directorio-datos.js:223-231`, `frontend/src/datos/supabase/index.ts:1142-1150`
  y `:412-420`) y leen `directorio` con `select('*')` pero arman objetos con los campos que usan (`10-historico…js:208-216`); lo que escriban en
  las columnas nuevas se ignora. La 2.x está retirada desde el 20-nov-2026 (`src/index.html:5-12` redirige a /v3/), así que su `select('*')` de
  `src/js/04-capa-de-datos.js:315` ya no corre para los usuarios; la 3.0 lee `dependencias` con lista de columnas
  (`frontend/src/datos/supabase/index.ts:330`) y no recibe el cifrado ni la huella (validador, 8-dic-2026).
- **Auditoría.** Ver §1. Las 125 filas viejas con el celular completo en producción no cambian (decisión C9-b abierta).
- **Copia de seguridad.** `respaldo_lote` usa `select *` por tabla (`23_respaldo_texto.sql:35-36`): incluye las columnas nuevas sin cambiar
  la función `respaldo`. Los dos formatos de copia anteriores al 42 se restauran igual.
- **Lo que sigue sin cifrar** (fuera de este script): la columna `telefono` en claro (hasta C6), el celular en las filas viejas de la auditoría y en las copias ya hechas,
  y el texto libre `notificaciones.mensaje` (por verificar si trae números; P16).

## 8. Pruebas (PGlite, clave ficticia que nace en la prueba)

`CE_PGLITE=<carpeta con node_modules/@electric-sql/pglite> node tests/cifrado-celular-42.test.mjs` → 338 verificaciones en UTC y en America/Bogota (entre ellas, del validador: `telefono_de` igual a RLS cuenta por cuenta y fila por fila, cuentas sin dependencia y valores escritos a mano durante la reversa):
protecciones (sin Vault, sin secreto, clave corta, sin el 41, función desconocida), llenado (HMAC calculado en la prueba, el cifrado
no contiene el número, la columna actual y `updated_at` intactos), auditoría sin cifrado y con cadena íntegra, disparadores, unicidad,
`telefono_de` por rol (8 cuentas), internas cerradas, repetición, el 41 repetido, copia y restauración (incluida una copia anterior al 42 y
otra clave), sin el secreto, lectura previa y reversa, clave perdida y convivencia (§9).

Mutaciones (`CE_MUTAR=<nombre>`; la prueba debe fallar) — las 14 fallaron (16-dic-2026 con el script de §9: las 12 del 8-dic más `repetir_con_clave_nueva` (6u) y `exige_el_24` (7c); repetidas por el validador con el script final; `sin_dependencia_ve` y `llenado_solo_nulos` son del validador): `sin_recalcular_al_cambiar` (2d), `secretario_ve_completo`
(3a), `sin_proteger_auditoria` (la autoprueba del script), `sin_llenar_notificaciones` (1a), `ve_otra_dependencia` (3a), `columnas_editables` (2g),
`internas_abiertas` (1a), `huella_sin_normalizar` (la autoprueba del script), `sin_indice_unico` (1a), `rol_inactivo_ve` (3a).

Mutaciones del segundo validador (16-dic-2026): 11 más, en `docs/backend/VALIDACION_SCRIPT_42.md` §8.

## 9. Puesta al día con los scripts 43 a 53 (16-dic-2026)

**Revisión.** Ninguno de los scripts 43 a 53 cambia lo que el 42 reemplaza (`audit_ocultar_celular`) ni lo que usa (`audit_trigger`,
`ocultar_celular`, `current_rol`, `current_dep_name`): el 45 solo ajusta permisos de ejecución (`45_cuentas_nuevas_inactivas.sql:130-138`),
el 49 solo reescribe las políticas con `(select …)` (`dir_read`, `notif_read` y `deps_read` conservan la regla que copia `telefono_de`;
la prueba 3w lo compara) y el 52 y el 53 solo agregan disparadores que llaman a `audit_trigger()`
(`52_auditoria_configuracion.sql`, `53_registro_descargas.sql`). Las guardas del 42 no necesitaron cambios.

**Qué cambió en el 42.**
1. *Repetirlo con una clave nueva no servía.* Con los disparadores ya creados, el llenado no cambiaba nada: `celular_mantener` conserva
   el cifrado cuando el celular no cambia, así que las filas seguían con la clave perdida. Ahora el 42 apaga sus tres disparadores
   mientras llena y los enciende al final, en la misma transacción (prueba 6t a 6y; mutación `repetir_con_clave_nueva`).
2. *Verificación más estricta:* compara cada huella con la del celular (antes solo miraba que existiera) e incluye `notificaciones` en la
   comprobación del descifrado (observación V42-7 de la validación).

**Convivencia (prueba 7).** Sobre las dos bases de hoy, producción (sin 24 ni 37) y `control-entes-prueba` (con 24 y 37), ambas con 43 a 53:
la lectura previa da lo esperado; el 42 se ejecuta dos veces con las 10 comprobaciones en true; políticas, demás funciones y demás
disparadores quedan idénticos; la app guarda y lee el celular como hoy; Configuración se sigue auditando; la auditoría no guarda el
número, el cifrado ni la huella y la cadena queda íntegra; la copia cifrada se abre y se restaura.

**Con el script 54** (permisos mínimos, `supabase/54_permisos_minimos.sql`): no se estorban en ningún orden
(`VALIDACION_SCRIPT_42.md` §8).

**Observación para la 3.0:** Actividad mostraría los dos campos nuevos con su nombre técnico («telefono_cifrado: [protegido] → [protegido]»;
`frontend/src/dominio/actividad.ts:90-107`). No daña nada; conviene ocultarlos ahí antes de C5.

**Comprobado en Supabase el 18-dic-2026** (la prueba simula Vault): `postgres` lee la clave de Vault **desde una función**; la verificación
`descifrado_coincide_con_la_columna` salió true en las dos bases (`EJECUCION_SCRIPT_42.md`). Lo demás se leyó antes en las dos bases (sección siguiente).

## Lectura previa en las dos bases (16-dic-2026, 2:40 a. m., solo lectura)

Cifras **leídas por el coordinador** con las consultas de `supabase/consultas/lectura_previa_42.sql`, más dos comprobaciones que no
están en ese archivo: quién entra al esquema `vault` y qué responde la API. El validador del documento no las repitió. En esa fecha el script
no se había ejecutado (se ejecutó el 18-dic-2026: `docs/backend/EJECUCION_SCRIPT_42.md`). La tabla solo trae conteos y sí o no: ningún celular ni valor de secreto.

| Qué se miró | control-entes-prueba | Producción |
|---|---|---|
| PostgreSQL | 17.11 | 17.11 |
| Existe el secreto `ce_clave_celular` | **No** (falta crearlo) | **No** (falta crearlo) |
| `postgres` descifra Vault y puede usar `vault.create_secret` | Sí | Sí |
| pgcrypto cifra y descifra un texto de ejemplo | Sí | Sí |
| `audit_ocultar_celular` | Versión del 41 | Versión del 41 |
| Columnas nuevas | 0 | 0 |
| Celulares en directorio, dependencias y notificaciones | 0, 0 y 0 | 30, 0 y 8 |
| Celulares repetidos en el directorio | 0 | 0 |
| Disparadores apagados en las tres tablas | Ninguno | Ninguno |
| `anon` o `authenticated` entran al esquema `vault` | No | No |

La API de producción no expone el esquema `vault`: responde 406 (`PGRST106`, solo `public` y `graphql_public`). En prueba, la
API por verificar.
