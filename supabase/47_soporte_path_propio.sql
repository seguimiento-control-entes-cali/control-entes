-- =====================================================================
-- 47 · El PDF del soporte que se registra al cerrar un requerimiento o al reportar un avance tiene que ser uno que la
-- misma cuenta acaba de subir para ese registro (riesgo residual del script 46, gravedad media,
-- docs/backend/VALIDACION_SCRIPT_46.md §5; reproducido en PGlite por el validador del 46).
--
--   Antes: cerrar_requerimiento (versión del 39, 39_alinear_permisos_planes.sql:181-219) solo exigía que la ruta empezara
--          por la vigencia del requerimiento (39:202) y pm_reportar_avance (versión del 40, 40_suscribir_y_autovalidacion.sql:
--          325-375) que empezara por pm/<plan>/ y SOLO cuando no se daba radicado ORFEO (40:364-367): con radicado, cualquier
--          ruta. Ninguna comprobaba que el archivo existiera ni quién lo subió. Como la política soportes_read del 46 deja leer
--          el PDF de todo registro que la persona ve, un usuario de la dependencia A que conociera la ruta exacta de un PDF de
--          la dependencia B podía «colgarlo» de un registro suyo (cerrar su requerimiento o reportar su avance con esa ruta)
--          y desde ese momento leerlo; además su registro quedaba con un soporte equivocado.
--   Ahora, en las dos funciones, si se da una ruta (p_path no nulo ni vacío), además de lo de antes se exige:
--     (a) que exista en storage.objects, depósito 'soportes', con owner = auth.uid() (la cuenta que registra es la que lo
--         subió; el 46 ya se apoya en esa misma columna para su cláusula (d), 46:16. Que Storage llene owner al subir
--         con la sesión del usuario: POR VERIFICAR en control-entes-prueba antes de producción; la lectura previa (4)
--         cuenta los objetos sin owner);
--     (b) que ningún requerimiento ni ningún avance tenga ya esa ruta como soporte_path (un PDF es soporte de un solo
--         registro);
--     (c) el formato con el que la app arma la ruta al subir:
--           requerimiento: <vigencia>/<radicado limpio>_<milisegundos>.pdf, donde el radicado limpio solo trae letras sin
--             tilde, dígitos, punto, guion y guion bajo (3.0: frontend/src/dominio/requerimientos.ts:208-215, que llama
--             frontend/src/datos/supabase/index.ts:1040; 2.6.2: src/js/04-capa-de-datos.js:393-398) → patrón
--             ^<vigencia>/[A-Za-z0-9._-]*_[0-9]+[.]pdf$;
--           avance: pm/<plan>/<acción>_<milisegundos>.pdf (3.0: frontend/src/datos/supabase/index.ts:662; 2.6.2:
--             src/js/19-planes-de-mejoramiento.js:840) → patrón ^pm/<plan de la acción>/<acción>_[0-9]+[.]pdf$.
--     Si algo de esto falla, el mismo mensaje para todos los casos («El PDF del soporte no es válido…»): así la función
--     no sirve para averiguar si existe un archivo ajeno.
--   Sin ruta (p_path nulo) todo sigue igual: el cierre sigue pidiendo el PDF con el mensaje de siempre (39:202-204) y el
--   avance con radicado ORFEO y sin PDF sigue entrando (40:364-367). Una ruta vacía ('') en un avance con radicado tampoco
--   cambia (se trata como sin PDF, igual que hoy).
--   Super administrador: cerrar_requerimiento le deja cerrar requerimientos de cualquier dependencia (39:190 y 39:196), y la app
--   sube el PDF y llama a la función en la MISMA sesión (3.0: frontend/src/datos/supabase/index.ts:1038-1056; 2.6.2:
--   src/js/04-capa-de-datos.js:391-415): el PDF queda con owner = su propia cuenta, así que (a) se cumple. No hay en el
--   código ninguna pantalla en la que una cuenta suba el PDF y otra registre el cierre o el avance (las únicas subidas a
--   «soportes» son esas dos y las de avances: index.ts:663 y 1042; 04-capa-de-datos.js:400; 19-planes-de-mejoramiento.js:842).
--   pm_reportar_avance ya no admite al Super administrador (40:339-341). Cada intento sube un archivo nuevo con la hora en
--   milisegundos (index.ts:662 y 1040), así que reintentar tras un error no reutiliza una ruta.
--   Otras funciones que escriben soporte_path: ninguna con una ruta que dé el usuario. pm_importar no escribe soporte_path
--   (39:360-363) y pm_restaurar copia filas de la bitácora de auditoría (20_norma_cgsc_y_memoria.sql:334-373; solo Super administrador o Control Interno); el
--   disparador req_cierre_guard (39:503-518) impide cambiar soporte_path de un requerimiento por la API, y authenticated
--   solo tiene SELECT sobre pm_avances (13_planes_mejoramiento.sql:226).
--
-- Lo que NO cambia: los permisos de ejecución (se reaplican los vigentes: 39:487-488 y 40:378-379), la firma de las
-- funciones (la 3.0, la 2.6.2 y el backend las llaman igual), las demás revisiones y sus mensajes y su orden (lo nuevo va
-- al final, justo antes de escribir), las políticas y los datos existentes (la regla se aplica hacia adelante; la lectura
-- previa cuenta cuántas rutas ya guardadas no cumplirían el formato, solo como información).
-- Las dos funciones son security definer y su dueño lee storage.objects sin pasar por la RLS (en producción postgres tiene
-- bypassrls según lo leyó el coordinador el 7-dic-2026; la lectura previa lo vuelve a mostrar en dueno_bypassrls).
--
-- Protección: antes de cambiar algo revisa que cada función sea una versión conocida (huella md5 del código SIN los CR ni
-- los espacios o tabuladores al final de cada línea, como el 41, el 44 y el 45): cerrar_requerimiento del 39 o la de este
-- script; pm_reportar_avance del 40 o la de este script. Revisa también que sigan siendo security definer con
-- search_path=public y que existan storage.objects.owner (uuid) y las columnas soporte_path. Si algo no coincide, se
-- detiene sin cambiar nada (todo va en una sola transacción).
-- Por qué no hay autoprueba con cuentas: probar el cierre exige una cuenta con rol, es decir, insertar en auth.users de
-- producción (aunque se deshaga), lo mismo que evitó el 45. No se hace; la prueba completa (el ataque del validador, el
-- camino de la app, ruta ajena, inexistente, ya usada, nula) está en tests/soporte-path-propio-47.test.mjs (PGlite). Aquí
-- la huella confirma que el código instalado es exactamente el probado.
-- Reversa: si alguna vez se deshace el 40 o el 39, antes se deshace este (deshacer_47.sql): sus guardas no reconocen la
-- versión del 47.
-- Requiere: scripts 01 a 40 (39 y 40 dejan las versiones que se reemplazan); se recomienda después del 46 (sus índices
-- parciales en soporte_path hacen rápida la comprobación (b)); no depende de 41 a 46 ni del 24.
-- Se puede ejecutar más de una vez. No cambia datos. NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- Lectura previa: supabase/consultas/lectura_previa_47.sql. Reversa: supabase/consultas/deshacer_47.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_esperadas constant jsonb := jsonb_build_object(
    -- (versión vigente: 39 y 40; versión de este script), huella md5 sin CR ni espacios al final de línea
    'cerrar_requerimiento', jsonb_build_array('72cdc857b380ebc130aae2d32b59bf2f', '496adffa7773249c59097e68ce106af3'),
    'pm_reportar_avance',   jsonb_build_array('e2deb0b76519667ad09f21eee788cc24', '1666d07794bfff07dc12c07e10e7c567'));
  r   record;
  v_n int;
begin
  for r in select key as nombre, value as huellas from jsonb_each(v_esperadas) loop
    select count(*) into v_n from pg_proc where pronamespace = 'public'::regnamespace and proname = r.nombre;
    if v_n <> 1 then
      raise exception 'Se esperaba una sola función public.% y hay %. No se cambió nada.', r.nombre, v_n;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and r.huellas ? md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))) then
      raise exception 'La función public.% no coincide con ninguna versión esperada (¿faltan los scripts 39 y 40?). No se cambió nada.', r.nombre;
    end if;
    if not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace and p.proname = r.nombre
                      and p.prosecdef and p.proconfig = array['search_path=public']) then
      raise exception 'La función public.% no es security definer con search_path=public. No se cambió nada.', r.nombre;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
  if (select count(*) from information_schema.columns
       where (table_schema, table_name, column_name) in (('public', 'requerimientos', 'soporte_path'),
                                                         ('public', 'pm_avances', 'soporte_path'))) <> 2 then
    raise exception 'Faltan las columnas soporte_path de requerimientos o pm_avances (scripts 01 y 13). No se cambió nada.';
  end if;
end $$;

-- 2. cerrar_requerimiento: copia de la del 39 (39:181-219); el único cambio es la revisión nueva del PDF, al final de
--    las revisiones y justo antes de escribir.
create or replace function public.cerrar_requerimiento(
  p_id uuid, p_orfeo text, p_fecha date, p_path text default null, p_hash text default null
) returns public.requerimientos
language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_dep bigint := public.current_dep();
  v_req public.requerimientos;
begin
  if coalesce(v_rol, '') not in ('admin','secretario','enlace') then
    raise exception 'Tu rol no puede registrar respuestas ORFEO';
  end if;

  select * into v_req from public.requerimientos where id = p_id for update;
  if not found then raise exception 'El requerimiento no existe'; end if;
  if v_rol is distinct from 'admin' and v_req.dependencia_id is distinct from v_dep then
    raise exception 'Este requerimiento pertenece a otra dependencia';
  end if;
  if v_req.estado = 'cerrado' then raise exception 'El requerimiento ya está cerrado'; end if;
  if p_orfeo !~ '^[0-9]{10,20}$' then raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos'; end if;
  if p_fecha > public.hoy_colombia() then raise exception 'La fecha de envío no puede ser futura'; end if;
  if p_fecha < v_req.fecha_radicacion then raise exception 'La fecha de envío no puede ser anterior a la radicación'; end if;
  if p_path is null or p_path not like v_req.vigencia::text || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Adjunta el soporte en PDF';
  end if;
  -- 47 · el PDF tiene que ser uno que esta misma cuenta subió (formato de la app) y que ningún otro registro usa
  if p_path !~ ('^' || v_req.vigencia::text || '/[A-Za-z0-9._-]*_[0-9]+[.]pdf$')
     or not exists (select 1 from storage.objects o
                     where o.bucket_id = 'soportes' and o.name = p_path and o.owner = auth.uid())
     or exists (select 1 from public.requerimientos x where x.soporte_path = p_path)
     or exists (select 1 from public.pm_avances x where x.soporte_path = p_path) then
    raise exception 'El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación';
  end if;

  begin
    perform set_config('req.interno', '1', true);
    update public.requerimientos
       set estado = 'cerrado', orfeo_salida = p_orfeo, fecha_cierre = p_fecha,
           soporte_path = p_path, soporte_hash = p_hash
     where id = p_id
     returning * into v_req;
    perform set_config('req.interno', '', true);
  exception when unique_violation then
    raise exception 'El radicado ORFEO % ya fue registrado en otro requerimiento', p_orfeo;
  end;
  return v_req;
end $$;
-- Permisos de ejecución vigentes (39:487-488), sin dar ninguno más
revoke execute on function public.cerrar_requerimiento(uuid, text, date, text, text) from public, anon;
grant execute on function public.cerrar_requerimiento(uuid, text, date, text, text) to authenticated;

-- 3. pm_reportar_avance: copia de la del 40 (40:325-375); el único cambio es la revisión nueva del PDF (también cuando
--    viene junto con el radicado ORFEO), al final de las revisiones y justo antes de escribir.
create or replace function public.pm_reportar_avance(
  p_accion uuid, p_fecha date, p_cantidad numeric, p_descripcion text,
  p_orfeo text default '', p_path text default null, p_hash text default null, p_validar boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_rol text := public.current_rol();
  v_a   public.pm_acciones%rowtype;
  v_id  uuid;
  v_mail text := coalesce((select email from public.profiles where id = auth.uid()), '');
begin
  select * into v_a from public.pm_acciones where id = p_accion;
  if not found then raise exception 'La acción no existe'; end if;
  if v_rol is null then raise exception 'Tu cuenta no está activa'; end if;
  if v_rol = 'alcalde' then raise exception 'Tu rol no reporta avances'; end if;
  if coalesce(v_rol, '') not in ('secretario','enlace') then
    raise exception 'Los avances los reporta la dependencia responsable; Control Interno los valida';
  end if;
  if v_rol in ('secretario','enlace') and v_a.dependencia_id is distinct from public.current_dep() then
    raise exception 'Solo puedes reportar avances de las acciones de tu dependencia';
  end if;
  if p_validar then
    raise exception 'Un avance lo valida otra persona: envíelo y Control Interno lo revisa';
  end if;
  if (select estado from public.pm_planes where id = v_a.plan_id) = 'formulacion' then
    raise exception 'El plan aún no está suscrito: los avances se reportan cuando esté en ejecución';
  end if;
  if coalesce((select formulacion_estado from public.pm_hallazgos where id = v_a.hallazgo_id), 'validado') <> 'validado' then
    raise exception 'Podrá reportar avances cuando Control Interno valide la formulación de este hallazgo';
  end if;
  if p_fecha is null or p_fecha > public.hoy_colombia() then raise exception 'La fecha de corte no puede ser futura'; end if;
  if p_cantidad is null or p_cantidad < 0 then raise exception 'El avance debe ser un número mayor o igual a cero'; end if;
  if length(trim(coalesce(p_descripcion, ''))) < 10 then raise exception 'Describe el avance (mínimo 10 caracteres)'; end if;
  if exists (select 1 from public.pm_avances where accion_id = p_accion and estado = 'reportado') then
    raise exception 'Esta acción ya tiene un avance pendiente de validar';
  end if;
  -- Soporte obligatorio (H10): el radicado ORFEO (10 a 20 dígitos) o el PDF subido a pm/<plan>/ con su huella SHA-256
  if coalesce(trim(p_orfeo), '') <> '' and trim(p_orfeo) !~ '^[0-9]{10,20}$' then
    raise exception 'El radicado ORFEO debe tener entre 10 y 20 dígitos';
  end if;
  if coalesce(trim(p_orfeo), '') = ''
     and (p_path is null or p_path not like 'pm/' || v_a.plan_id || '/%' or coalesce(p_hash, '') !~ '^[0-9a-f]{64}$') then
    raise exception 'Adjunta el PDF del soporte o indica el radicado ORFEO';
  end if;
  -- 47 · si se adjunta un PDF (con o sin radicado), tiene que ser uno que esta misma cuenta subió para esta acción
  --      (formato de la app) y que ningún otro registro usa
  if coalesce(p_path, '') <> ''
     and (p_path !~ ('^pm/' || v_a.plan_id::text || '/' || v_a.id::text || '_[0-9]+[.]pdf$')
          or not exists (select 1 from storage.objects o
                          where o.bucket_id = 'soportes' and o.name = p_path and o.owner = auth.uid())
          or exists (select 1 from public.requerimientos x where x.soporte_path = p_path)
          or exists (select 1 from public.pm_avances x where x.soporte_path = p_path)) then
    raise exception 'El PDF del soporte no es válido: vuelva a adjuntarlo desde la aplicación';
  end if;

  insert into public.pm_avances (accion_id, plan_id, dependencia_id, fecha_corte, cantidad, descripcion,
                                 radicado_orfeo, soporte_path, soporte_hash, reportado_email)
  values (p_accion, v_a.plan_id, v_a.dependencia_id, p_fecha, p_cantidad, trim(p_descripcion),
          coalesce(trim(p_orfeo), ''), p_path, p_hash, v_mail)
  returning id into v_id;
  return v_id;
end $$;
-- Permisos de ejecución vigentes (40:378-379), sin dar ninguno más
revoke all on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) from public, anon;
grant execute on function public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean) to authenticated;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cerrar_requerimiento', 'pm_reportar_avance')
      and p.prosecdef and p.proconfig = array['search_path=public']) = 2                        as funciones_security_definer,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure)
    = '496adffa7773249c59097e68ce106af3'                                                       as huella_cerrar,
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure)
    = '1666d07794bfff07dc12c07e10e7c567'                                                       as huella_reportar,
  not has_function_privilege('anon', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid, text, date, text, text)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                   where p.oid = 'public.cerrar_requerimiento(uuid, text, date, text, text)'::regprocedure
                     and a.grantee = 0 and a.privilege_type = 'EXECUTE')                       as permisos_cerrar,
  not has_function_privilege('anon', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(p.proacl) a
                   where p.oid = 'public.pm_reportar_avance(uuid, date, numeric, text, text, text, text, boolean)'::regprocedure
                     and a.grantee = 0 and a.privilege_type = 'EXECUTE')                       as permisos_reportar,
  exists (select 1 from information_schema.columns
           where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid')
                                                                                            as storage_tiene_owner;
