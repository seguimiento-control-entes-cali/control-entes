-- =====================================================================================================================
-- B-44 · CUENTAS FICTICIAS para la parte 1 de la prueba de carga, SOLO en control-entes-prueba (znyodmfsuqegjhaknggt).
-- NO EJECUTADO. Requiere el «sí» de Erika (crea cuentas y cambia perfiles en Supabase): docs/backend/PRUEBA_CARGA_B44.md §5.
--
-- Antes (en el panel de control-entes-prueba, Authentication → Users → «Add user» → «Create new user», con «Auto Confirm
-- User»; por verificar que así no se envía ningún correo): crear estas 7 cuentas con contraseña aleatoria que nadie
-- necesita (la prueba no inicia sesión: firma sus propios tokens con una llave de prueba que solo acepta el backend de
-- la corrida):
--   carga.b44.admin@ficticio.test    carga.b44.alcalde@ficticio.test    carga.b44.ci@ficticio.test
--   carga.b44.sec1@ficticio.test     carga.b44.enl1@ficticio.test       carga.b44.sec2@ficticio.test
--   carga.b44.enl2@ficticio.test
-- Con el script 45 cada perfil nace INACTIVO como enlace. Este script (SQL Editor de control-entes-prueba) les da su rol
-- y dependencia y los activa (el 48 permite activar desde el SQL Editor), y al final lista los ids que se pasan al flujo
-- (entrada «cuentas» de .github/workflows/backend-carga.yml).
-- Se detiene sin cambiar nada si la base tiene datos que no son de PRUEBA (señal de que no es control-entes-prueba).
-- Para deshacer: borrar las 7 cuentas en el mismo panel (también requiere el «sí»; la auditoría conserva sus filas).
-- =====================================================================================================================
begin;

do $$
begin
  if exists (select 1 from public.requerimientos where asunto not like 'PRUEBA%')
     or exists (select 1 from public.pm_planes where ejercicio not like 'PRUEBA%') then
    raise exception 'La base tiene datos que no son de PRUEBA: este script es solo para control-entes-prueba. No se cambió nada.';
  end if;
  if (select count(*) from auth.users where email like 'carga.b44.%@ficticio.test') <> 7 then
    raise exception 'Faltan cuentas: cree primero en el panel las 7 cuentas carga.b44.*@ficticio.test. No se cambió nada.';
  end if;
end $$;

with deps as (select id, row_number() over (order by id) as n from public.dependencias),
plan (correo, rol, dep_n) as (values
  ('carga.b44.admin@ficticio.test', 'admin', 1),
  ('carga.b44.alcalde@ficticio.test', 'alcalde', null),
  ('carga.b44.ci@ficticio.test', 'control_interno', null),
  ('carga.b44.sec1@ficticio.test', 'secretario', 1),
  ('carga.b44.enl1@ficticio.test', 'enlace', 1),
  ('carga.b44.sec2@ficticio.test', 'secretario', 2),
  ('carga.b44.enl2@ficticio.test', 'enlace', 2))
update public.profiles p
   set rol = plan.rol, dependencia_id = deps.id, activo = true
  from auth.users u
  join plan on plan.correo = u.email
  left join deps on deps.n = plan.dep_n
 where p.id = u.id;

commit;

-- Ids para la entrada «cuentas» del flujo (separados por comas) y comprobación: 7 filas, todas activas
select string_agg(p.id::text, ',' order by u.email) as cuentas,
       count(*) filter (where p.activo) as activas,
       string_agg(u.email || '=' || p.rol || coalesce('/' || p.dependencia_id, ''), ', ' order by u.email) as detalle
  from public.profiles p join auth.users u on u.id = p.id
 where u.email like 'carga.b44.%@ficticio.test';
