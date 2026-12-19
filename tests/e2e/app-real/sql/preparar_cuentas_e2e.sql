-- =====================================================================================================================
-- CUENTAS FICTICIAS del robot de la app real (docs/backend/PRUEBAS_APP_REAL.md), SOLO en control-entes-prueba
-- (znyodmfsuqegjhaknggt). NUNCA en producción. Lo ejecuta el coordinador en el SQL Editor de control-entes-prueba.
--
-- Antes, en el panel de control-entes-prueba (Authentication → Users → «Add user» → «Create new user», con «Auto Confirm
-- User»), crear estas 6 cuentas, cada una con su contraseña (10+ caracteres con letras y números); cada contraseña va
-- al secreto de GitHub indicado y a ningún otro lugar:
--   e2e.admin@ficticio.test       → CE_E2E_CLAVE_ADMIN       (además CE_E2E_TOTP_ADMIN: inscribir-totp.mjs)
--   e2e.alcalde@ficticio.test     → CE_E2E_CLAVE_ALCALDE
--   e2e.ci@ficticio.test          → CE_E2E_CLAVE_CI
--   e2e.secretario@ficticio.test  → CE_E2E_CLAVE_SECRETARIO
--   e2e.enlace@ficticio.test      → CE_E2E_CLAVE_ENLACE
--   e2e.objetivo@ficticio.test    → CE_E2E_CLAVE_OBJETIVO    (la que el robot desactiva y vuelve a activar)
-- Con el script 45 cada perfil nace INACTIVO como enlace. Este script:
--   1. crea la dependencia «Secretaría de Turismo» si no existe (organismo oficial: el Directorio solo muestra organismos
--      reconocidos; frontend/src/dominio/directorio.ts:5 y :128-134);
--   2. da a cada cuenta su rol y dependencia y la activa (el 48 permite activar desde el SQL Editor);
--   3. marca e2e.objetivo como cuenta «de confianza» (app_metadata.ce_cuenta_segura, la misma marca que pone
--      gestion-cuentas: supabase/functions/gestion-cuentas/reglas.js:27-42). Así, al activarla, la función NO le
--      reinicia la contraseña ni le envía un correo de recuperación (index.ts:106-111 y :312-318).
-- Se detiene sin cambiar nada si la base parece producción (histórico con más de 500 filas) o si faltan cuentas.
-- Para deshacer: borrar las 6 cuentas en el panel (la auditoría conserva sus filas) y, si se quiere, la dependencia.
-- =====================================================================================================================
begin;

do $$
begin
  if (select count(*) from public.historico_requerimientos) > 500 then
    raise exception 'El histórico tiene más de 500 filas: esto parece PRODUCCIÓN. Este script es solo para control-entes-prueba. No se cambió nada.';
  end if;
  if (select count(*) from auth.users where email in ('e2e.admin@ficticio.test', 'e2e.alcalde@ficticio.test',
      'e2e.ci@ficticio.test', 'e2e.secretario@ficticio.test', 'e2e.enlace@ficticio.test', 'e2e.objetivo@ficticio.test')) <> 6 then
    raise exception 'Faltan cuentas: cree primero en el panel las 6 cuentas e2e.*@ficticio.test. No se cambió nada.';
  end if;
end $$;

insert into public.dependencias (nombre, activo) values ('Secretaría de Turismo', true) on conflict (nombre) do nothing;

with dep as (select id from public.dependencias where nombre = 'Secretaría de Turismo'),
plan (correo, rol, con_dep) as (values
  ('e2e.admin@ficticio.test', 'admin', false),
  ('e2e.alcalde@ficticio.test', 'alcalde', false),
  ('e2e.ci@ficticio.test', 'control_interno', false),
  ('e2e.secretario@ficticio.test', 'secretario', true),
  ('e2e.enlace@ficticio.test', 'enlace', true),
  ('e2e.objetivo@ficticio.test', 'enlace', true))
update public.profiles p
   set rol = plan.rol,
       dependencia_id = case when plan.con_dep then (select id from dep) else null end,
       activo = true
  from auth.users u
  join plan on plan.correo = u.email
 where p.id = u.id;

update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"ce_cuenta_segura": true}'::jsonb
 where email = 'e2e.objetivo@ficticio.test';

commit;

-- Comprobación: 6 filas activas con su rol; secretario, enlace y objetivo en Secretaría de Turismo; objetivo marcada
select u.email, p.rol, d.nombre as dependencia, p.activo,
       coalesce((u.raw_app_meta_data ->> 'ce_cuenta_segura')::boolean, false) as de_confianza
  from auth.users u join public.profiles p on p.id = u.id left join public.dependencias d on d.id = p.dependencia_id
 where u.email like 'e2e.%@ficticio.test'
 order by u.email;
