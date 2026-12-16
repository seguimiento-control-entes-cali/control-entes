-- =====================================================================
-- Lectura previa del script 42 (cifrado del celular). SOLO LECTURA: no cambia nada y NO muestra la clave ni ningún celular.
-- Se ejecuta ANTES del 42, primero en control-entes-prueba y luego en producción, y se compara con lo esperado.
-- Se ejecuta bloque por bloque: el SQL Editor y el conector muestran solo el resultado de la última consulta del envío.
-- Si un bloque da error (por ejemplo, «schema "vault" does not exist»), NO ejecutar el 42.
-- Qué mirar:
--   (1) version_postgres: dato informativo.
--   (2) Vault: secreto_existe debe ser true y secreto_largo_ok true (mínimo 32 caracteres). Si sale false, crear el secreto
--       ANTES (docs/backend/SCRIPT_42_CIFRADO_CELULAR.md §2). Solo se muestran true/false, nunca el valor. vault_descifra_ok
--       descifra de verdad los secretos que ya existen: true (nulo solo si la bóveda está vacía).
--   (3) pgcrypto: las funciones deben existir en el esquema extensions (01_schema.sql:11), y vault.create_secret, que quien ejecuta debe poder usar (firma en el código oficial de supabase/vault,
--       sql/supabase_vault--0.3.0.sql). El segundo bloque cifra y descifra un texto de ejemplo: cifra_y_descifra_ok true.
--   (4) estado de audit_ocultar_celular: debe salir «versión del 41» (o «versión del 42» si ya se ejecutó). Si sale
--       «DESCONOCIDA» o «no existe», NO ejecutar el 42: falta el 41 o alguien cambió la función.
--   (5) las columnas nuevas NO deben existir todavía (0 filas); después del 42, 6 filas.
--   (6) filas con celular por tabla y celulares repetidos en el directorio (debe ser 0: el índice único de la huella lo exige).
--   (7) disparadores de las tres tablas (los del 42 aparecen después de ejecutarlo; trg_dir_zcelular corre después de
--       trg_dir_validar por el orden alfabético).
--   (8) quién ejecuta: rol, si es superusuario y si puede leer vault.decrypted_secrets (debe poder: las funciones del 42
--       corren con los permisos del dueño, que es quien ejecuta el script).
--   (9) auditoría: cantidad de filas (informativo; el llenado inicial agrega una fila por cada fila de directorio y de
--       dependencias con celular, con el cifrado y la huella ocultos).
-- =====================================================================
select version() as version_postgres;

-- (2) Vault (solo true/false)
select to_regclass('vault.decrypted_secrets') is not null as vault_disponible,
       (select exists (select 1 from vault.secrets where name = 'ce_clave_celular')) as secreto_existe,
       (select exists (select 1 from vault.decrypted_secrets where name = 'ce_clave_celular' and length(coalesce(decrypted_secret, '')) >= 32)) as secreto_largo_ok,
       (select bool_and(length(decrypted_secret) > 0) from vault.decrypted_secrets) as vault_descifra_ok;

-- (3) pgcrypto
select to_regprocedure('extensions.pgp_sym_encrypt(text,text,text)') is not null as cifrar_ok,
       to_regprocedure('extensions.pgp_sym_decrypt(bytea,text)') is not null as descifrar_ok,
       to_regprocedure('extensions.hmac(text,text,text)') is not null as hmac_ok,
       to_regprocedure('extensions.gen_random_bytes(integer)') is not null as gen_random_bytes_ok,
       coalesce(has_function_privilege(to_regprocedure('vault.create_secret(text,text,text,uuid)'), 'execute'), false) as vault_create_secret_ok;

select extensions.pgp_sym_decrypt(extensions.pgp_sym_encrypt('ejemplo', 'clave de ejemplo', 'cipher-algo=aes256'), 'clave de ejemplo') = 'ejemplo'
   and length(encode(extensions.hmac('ejemplo', 'clave de ejemplo', 'sha256'), 'hex')) = 64 as cifra_y_descifra_ok;

-- (4) audit_ocultar_celular
select coalesce((select case md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                          when '3ccf0a0295fe16c559079b2e2f5e9fb8' then 'versión del 41'
                          when 'd90e284845d06fb35d44d505a22f5edf' then 'versión del 42'
                          else 'DESCONOCIDA' end
                   from pg_proc p where p.oid = to_regprocedure('public.audit_ocultar_celular(jsonb)')), 'no existe') as audit_ocultar_celular,
       position('audit_ocultar_celular(v_payload)' in (select p.prosrc from pg_proc p
          where p.pronamespace = 'public'::regnamespace and p.proname = 'audit_trigger')) > 0 as audit_trigger_usa_la_funcion;

-- (5) columnas nuevas (0 filas antes, 6 después)
select table_name, column_name, data_type
  from information_schema.columns
 where table_schema = 'public' and table_name in ('dependencias', 'directorio', 'notificaciones')
   and column_name in ('telefono_cifrado', 'telefono_huella')
 order by 1, 2;

-- (6) filas con celular y repetidos
select (select count(*) from public.directorio where telefono <> '') as directorio_con_celular,
       (select count(*) from public.dependencias where telefono <> '') as dependencias_con_celular,
       (select count(*) from public.notificaciones where telefono <> '') as notificaciones_con_celular,
       (select count(*) from (select regexp_replace(telefono, '\D', '', 'g') from public.directorio
                               where regexp_replace(telefono, '\D', '', 'g') <> ''
                               group by 1 having count(*) > 1) x) as directorio_celulares_repetidos,
       (select count(*) from public.dependencias where telefono <> '' and regexp_replace(telefono, '\D', '', 'g') = '') as dependencias_celular_sin_digitos,
       (select count(*) from public.notificaciones where telefono <> '' and regexp_replace(telefono, '\D', '', 'g') = '') as notificaciones_celular_sin_digitos;

-- (7) disparadores de las tres tablas
select c.relname as tabla, t.tgname as disparador, t.tgenabled::text as estado
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where c.relnamespace = 'public'::regnamespace and c.relname in ('dependencias', 'directorio', 'notificaciones') and not t.tgisinternal
 order by 1, 2;

-- (8) quién ejecuta
select current_user as usuario, (select rolsuper from pg_roles where rolname = current_user) as superusuario,
       has_table_privilege(current_user, 'vault.decrypted_secrets', 'select') as puede_leer_vault;

-- (9) auditoría
select count(*) as filas_de_auditoria from public.audit_log;
