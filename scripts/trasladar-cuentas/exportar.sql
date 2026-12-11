-- =====================================================================
-- TRASLADO DE CUENTAS · paso 1 de 3 · EXPORTAR (ORIGEN, SOLO LECTURA)
-- Control de Entes · Alcaldía de Santiago de Cali
--
-- Qué hace: lee las cuentas de acceso del proyecto de ORIGEN y devuelve UNA fila con UNA columna (`cuentas`): un JSON
-- con las filas de auth.users, auth.identities y los factores MFA VERIFICADOS de auth.mfa_factors, conservando el
-- identificador (uuid), el correo, la huella de la contraseña (encrypted_password, bcrypt), las confirmaciones, los
-- metadatos (raw_app_meta_data, raw_user_meta_data) y el secreto TOTP de cada factor. No cambia nada en la base.
--
-- Qué NO lleva (a propósito): sesiones (auth.sessions), tokens de renovación (auth.refresh_tokens), desafíos y
-- registros de MFA (auth.mfa_challenges, auth.mfa_amr_claims), estados de flujo y enlaces de un solo uso, ni la
-- bitácora interna de Auth. Tampoco los códigos pendientes de confirmación, recuperación o cambio de correo
-- (columnas *_token): se exportan vacíos. Consecuencia: todos vuelven a ingresar en el destino y un enlace de correo
-- enviado antes del traslado deja de servir.
--
-- ¡ATENCIÓN! El resultado es un SECRETO: trae la huella de cada contraseña y la semilla de cada código TOTP (con la
-- semilla, cualquiera genera los códigos de segundo factor de esa persona). Se guarda solo en el computador de quien
-- hace el traslado, fuera del repositorio (`datos_privados/` o una carpeta cifrada), se borra al terminar y NUNCA se
-- sube a GitHub, se envía por correo ni se pega en un chat. `.gitignore` ya excluye cuentas_*.json e importar-listo*.sql.
--
-- Cómo se usa (recomendado, con psql; -At deja solo el valor, sin encabezados):
--   psql "<cadena del ORIGEN>" -At -f scripts/trasladar-cuentas/exportar.sql > datos_privados/cuentas_AAAA-MM-DD.json
-- En el SQL Editor de Supabase: ejecutar, copiar el valor de la celda `cuentas` y guardarlo en un archivo .json.
-- Después: node scripts/trasladar-cuentas/armar-importar.mjs datos_privados/cuentas_AAAA-MM-DD.json  (paso 2).
--
-- Método: el de Supabase para migrar las cuentas entre proyectos (el esquema auth viaja con la huella (hash) de las contraseñas;
-- https://supabase.com/docs/guides/troubleshooting/migrating-auth-users-between-projects), reducido a las tres tablas que
-- la aplicación necesita. La prueba es tests/trasladar-cuentas.test.mjs (PGlite, cuentas ficticias).
-- =====================================================================
with
-- Columnas de códigos pendientes: se exportan vacías ('' y no null: Auth lee esas columnas como texto).
vacias (k) as (values ('confirmation_token'), ('recovery_token'), ('email_change_token_new'),
                      ('email_change_token_current'), ('phone_change_token'), ('reauthentication_token')),
usuarios as (
  select u.id, u.created_at,
         (select jsonb_object_agg(e.key, case when e.key in (select k from vacias) and e.value <> 'null'::jsonb
                                              then to_jsonb(''::text) else e.value end)
            from jsonb_each(to_jsonb(u)) e) as j
    from auth.users u
),
identidades as (select i.user_id, to_jsonb(i) as j from auth.identities i),
factores as (select f.id, f.user_id, to_jsonb(f) as j from auth.mfa_factors f where f.status::text = 'verified')
select jsonb_build_object(
  'formato', 'control-entes-cuentas',
  'version', 1,
  'creado', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'aviso', 'SECRETO: huellas de contraseñas y semillas TOTP. No subir al repositorio ni enviar por correo.',
  'usuarios', coalesce((select jsonb_agg(j order by created_at, id) from usuarios), '[]'::jsonb),
  'identidades', coalesce((select jsonb_agg(j order by user_id, j ->> 'provider') from identidades), '[]'::jsonb),
  'factores', coalesce((select jsonb_agg(j order by user_id, id) from factores), '[]'::jsonb),
  'conteo', jsonb_build_object(
     'usuarios', (select count(*) from auth.users),
     'identidades', (select count(*) from auth.identities),
     'factores', (select count(*) from factores),
     'factores_sin_verificar_omitidos', (select count(*) from auth.mfa_factors f where f.status::text <> 'verified'),
     'perfiles', (select count(*) from public.profiles),
     'sesiones_no_exportadas', (select count(*) from auth.sessions)),
  -- La misma huella que calcula verificar.sql: id, correo y huella de contraseña de TODAS las cuentas.
  'huella_cuentas', (select md5(coalesce(string_agg(u.id::text || '|' || lower(coalesce(u.email, '')) || '|' ||
                                                     coalesce(u.encrypted_password, ''), '#' order by u.id), ''))
                       from auth.users u)
)::text as cuentas;
