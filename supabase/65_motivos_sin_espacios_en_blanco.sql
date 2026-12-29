-- =====================================================================
-- 65 · Un motivo hecho solo de saltos de línea, tabuladores u otros espacios en blanco ya no cuenta como motivo
-- (observación O-2 de docs/backend/VALIDACION_PR_266.md; diseño en docs/backend/SCRIPT_65.md)
--
--   Antes: las funciones que exigen un motivo lo recortaban con btrim(), que solo quita el espacio común (« »). Por la API
--          directa se podía guardar un «motivo» de diez saltos de línea, tabuladores o espacios Unicode: la 3.0 (trim de
--          JavaScript) y el backend (strip de Python) ya los quitaban, la base no. Lugares (texto de hoy):
--            · cierre de un plan: pm_planes_cierre_guard (60:120-121), disparador trg_pm_z60_cierre_motivo;
--            · eliminar plan, hallazgo o acción: pm_eliminar_con_motivo (60:238, :247) y pm_motivo_anotar (60:190, :195),
--              y la restricción pm_motivos_motivo_check de la tabla pm_motivos (60:162);
--            · corregir un requerimiento: corregir_requerimiento (62:137, :148);
--            · reabrir un requerimiento: reabrir_requerimiento (63:134, :143).
--   Ahora: esas cinco funciones recortan el motivo quitando al principio y al final TODO espacio en blanco: los de \s y
--          trim() de JavaScript (\t \n \v \f \r, espacio, \u00a0, \u1680, \u2000-\u200a, \u2028, \u2029, \u202f, \u205f,
--          \u3000, \ufeff) y además los que quita strip() de Python (\u001c-\u001f, \u0085). Es una lista explícita, como en
--          el 64: no se usa [[:space:]], que depende de la configuración regional de la base. Después miden el largo igual
--          que hoy (10 a 1000 caracteres) y con los MISMOS mensajes de error. Lo que se guarda es el motivo recortado.
--          Además, restricción NUEVA pm_motivos_motivo_con_texto en pm_motivos con la misma regla (la del 60 se conserva).
--          Si ya hubiera filas que no la cumplen, se agrega «not valid» (vale para las nuevas, no toca las viejas) y la
--          lectura previa las cuenta.
--   Qué NO cambia: firmas, security definer o invoker, search_path, dueño y permisos de cada función (create or replace los
--   conserva; el revoke y el grant son los mismos del 60, 62 y 63), los disparadores, las políticas, las columnas y los
--   datos. Lo demás de cada función es letra por letra igual (lo comprueban las huellas y tests/motivos-sin-blancos-65.test.mjs).
--   Si se vuelve a ejecutar el 60, el 62 o el 63, se vuelve a ejecutar el 65 después (esos scripts reponen su versión).
--
-- Protección: cada función debe ser la del 60, 62 o 63, o ya la de este script (huella del código sin comentarios ni
-- espacios). Si una existe y es otra, se detiene sin cambiar nada (una sola transacción). Una función que no existe se
-- salta (instalación parcial); la verificación final la marca en false. Se puede repetir. No cambia datos.
-- Requiere: 60, 62 y 63. Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_65.sql. Reversa: supabase/consultas/deshacer_65.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  f record;
  v_huella text;
begin
  for f in
    select * from (values
      ('public.pm_planes_cierre_guard()', '623d213e05a0c3c247a8966d60330073', '1f191740296161b9c29e4478a8143220', true),
      ('public.pm_motivo_anotar(text,text,text,text)', '9a997edb2784b5c6813459b2fd833cce', 'a58e2aecfe06a4d431e4164020445296', true),
      ('public.pm_eliminar_con_motivo(text,uuid,text)', '8a7eea92fa2f157e1c65a28b39e59fcc', '43192cea56faa14c559628c93688ac05', false),
      ('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'c62663e4f76f44162b0090194318dee4', '015767e5e14c0c352a622f25b5079042', true),
      ('public.reabrir_requerimiento(uuid,text)', '2f679fb3e54a98ba66d9e2848281938e', 'cd1761760d00fcd2a7f1dfda5ec8510a', true)
    ) as x(firma, origen, nueva, definer)
  loop
    if to_regprocedure(f.firma) is not null then
      select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
        from pg_proc where oid = to_regprocedure(f.firma);
      if v_huella not in (f.origen, f.nueva) then
        raise exception '% no es la del script 60, 62 o 63 ni la de este (huella %). No se cambió nada.', f.firma, v_huella;
      end if;
      if (select prosecdef from pg_proc where oid = to_regprocedure(f.firma)) is distinct from f.definer
         or (select proconfig from pg_proc where oid = to_regprocedure(f.firma)) is distinct from array['search_path=""'] then
        raise exception '% no tiene la seguridad o el search_path esperados. No se cambió nada.', f.firma;
      end if;
    end if;
  end loop;
  if to_regclass('public.pm_motivos') is not null
     and exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
                   and conname = 'pm_motivos_motivo_con_texto'
                   and position('u205f' in pg_get_constraintdef(oid)) = 0) then
    raise exception 'Ya existe una restricción pm_motivos_motivo_con_texto que no es la de este script. No se cambió nada.';
  end if;
end $$;

-- 2. Cierre de un plan (disparador del 60; NO la llama nadie a mano) -----------------------------------------------
do $d$ begin
  if to_regprocedure('public.pm_planes_cierre_guard()') is not null then
    execute $f$
create or replace function public.pm_planes_cierre_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or public.pm_interno() then
    return new;
  end if;
  if new.estado = 'cerrado' and (tg_op = 'INSERT' or old.estado is distinct from 'cerrado') then
    new.cierre_motivo := pg_catalog.regexp_replace(coalesce(new.cierre_motivo, ''),
      '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
    if length(new.cierre_motivo) < 10 then
      raise exception 'Escriba el motivo del cierre del plan (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
    end if;
    if length(new.cierre_motivo) > 1000 then
      raise exception 'El motivo del cierre admite hasta 1000 caracteres';
    end if;
    new.cierre_por := v_uid;
    new.cierre_por_email := coalesce((select u.email from auth.users u where u.id = v_uid), '');
    new.cierre_at := now();
  elsif new.estado is distinct from 'cerrado' then
    new.cierre_motivo := null;
    new.cierre_por := null;
    new.cierre_por_email := null;
    new.cierre_at := null;
  elsif (new.cierre_motivo, new.cierre_por, new.cierre_por_email, new.cierre_at)
        is distinct from (old.cierre_motivo, old.cierre_por, old.cierre_por_email, old.cierre_at) then
    raise exception 'El motivo del cierre se escribe al cerrar el plan y no se cambia después';
  end if;
  return new;
end $$
$f$;
    revoke all on function public.pm_planes_cierre_guard() from public, anon, authenticated, service_role;
    grant execute on function public.pm_planes_cierre_guard() to service_role;
  end if;
end $d$;

-- 3. Anotar el motivo de una eliminación (la llama el disparador de borrado del 60) ----------------------------------
do $d$ begin
  if to_regprocedure('public.pm_motivo_anotar(text,text,text,text)') is not null then
    execute $f$
create or replace function public.pm_motivo_anotar(p_tabla text, p_registro text, p_plan text, p_descripcion text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_motivo text := pg_catalog.regexp_replace(coalesce(current_setting('pm.motivo_eliminar', true), ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
begin
  if pg_catalog.pg_trigger_depth() = 0 then
    raise exception 'El motivo de una eliminación lo anota la base al eliminar, no se escribe aparte';
  end if;
  if auth.uid() is null or length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres). Si la pantalla no lo pide, recargue la aplicación.';
  end if;
  insert into public.pm_motivos (operacion, tabla, registro_id, plan_id, descripcion, motivo, usuario_email)
  values ('eliminar', p_tabla, p_registro, p_plan, left(coalesce(p_descripcion, ''), 300), v_motivo,
          coalesce((select u.email from auth.users u where u.id = auth.uid()), ''));
end $$
$f$;
    revoke all on function public.pm_motivo_anotar(text, text, text, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_motivo_anotar(text, text, text, text) to authenticated, service_role;
  end if;
end $d$;

-- 4. Eliminar plan, hallazgo o acción con motivo (security INVOKER, como en el 60) -----------------------------------
do $d$ begin
  if to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)') is not null then
    execute $f$
create or replace function public.pm_eliminar_con_motivo(p_tipo text, p_id uuid, p_motivo text)
returns void language plpgsql set search_path = '' as $$
declare
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_n int;
begin
  if auth.uid() is null then
    raise exception 'Sin sesión';
  end if;
  if p_tipo not in ('plan', 'hall', 'acc') then
    raise exception 'Tipo de registro no válido';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la eliminación (mínimo 10 caracteres)';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la eliminación admite hasta 1000 caracteres';
  end if;
  perform set_config('pm.motivo_eliminar', v_motivo, true);
  if p_tipo = 'plan' then
    if not exists (select 1 from public.pm_planes where id = p_id) then
      raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
    end if;
    perform public.pm_eliminar_plan(p_id);
  elsif p_tipo = 'hall' then
    delete from public.pm_hallazgos where id = p_id;
    get diagnostics v_n = row_count;
  else
    delete from public.pm_acciones where id = p_id;
    get diagnostics v_n = row_count;
  end if;
  if p_tipo <> 'plan' and v_n = 0 then
    raise exception 'No se eliminó: el registro no existe o su rol no puede eliminarlo';
  end if;
  perform set_config('pm.motivo_eliminar', '', true);
end $$
$f$;
    revoke all on function public.pm_eliminar_con_motivo(text, uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.pm_eliminar_con_motivo(text, uuid, text) to authenticated, service_role;
  end if;
end $d$;

-- 5. Corregir un requerimiento (Super administrador, con motivo; script 62) -------------------------------------------
do $d$ begin
  if to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)') is not null then
    execute $f$
create or replace function public.corregir_requerimiento(
  p_id uuid, p_radicado text, p_ente_id bigint, p_dependencia_id bigint, p_asunto text,
  p_fecha_radicacion date, p_fecha_limite date, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_rad    text := upper(btrim(coalesce(p_radicado, '')));
  v_asunto text := btrim(coalesce(p_asunto, ''));
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador corrige un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la corrección (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la corrección admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere corregir.';
  end if;
  if r.hist_key is not null then
    raise exception 'Este requerimiento viene del Excel de control: corríjalo en el Excel y vuelva a cargarlo.';
  end if;
  if length(v_asunto) < 4 then
    raise exception 'Escriba el asunto del requerimiento.';
  end if;
  if p_ente_id is null or not exists (select 1 from public.entes where id = p_ente_id) then
    raise exception 'Elija un ente de control de la lista.';
  end if;
  if p_dependencia_id is null or not exists (select 1 from public.dependencias where id = p_dependencia_id) then
    raise exception 'Elija una dependencia de la lista.';
  end if;
  if p_dependencia_id is distinct from r.dependencia_id
     and not exists (select 1 from public.dependencias where id = p_dependencia_id and activo) then
    raise exception 'La dependencia elegida está inactiva.';
  end if;
  if p_fecha_radicacion is null or p_fecha_limite is null then
    raise exception 'Complete las fechas.';
  end if;
  if p_fecha_radicacion > public.hoy_colombia() then
    raise exception 'La fecha de recibo no puede ser futura.';
  end if;
  if p_fecha_limite < p_fecha_radicacion then
    raise exception 'La fecha de vencimiento no puede ser anterior a la de recibo.';
  end if;
  if (v_rad, p_ente_id, p_dependencia_id, v_asunto, p_fecha_radicacion, p_fecha_limite)
     is not distinct from (r.radicado, r.ente_id, r.dependencia_id, r.asunto, r.fecha_radicacion, r.fecha_limite) then
    raise exception 'No hay cambios para guardar.';
  end if;
  if exists (select 1 from public.requerimientos x where x.hist_key is null and x.radicado = v_rad and x.id <> p_id) then
    raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end if;
  perform set_config('req.corregir', '1', true);
  begin
    update public.requerimientos
       set radicado = v_rad, ente_id = p_ente_id, dependencia_id = p_dependencia_id, asunto = v_asunto,
           fecha_radicacion = p_fecha_radicacion, fecha_limite = p_fecha_limite,
           correccion_motivo = v_motivo, corregido_por = v_uid,
           corregido_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
           corregido_at = now()
     where id = p_id;
  exception
    when check_violation then
      perform set_config('req.corregir', '', true);
      if sqlerrm like '%requerimientos_radicado_fmt%' then
        raise exception 'Radicado inválido. Formatos aceptados: 2026EE004812, E-2026-123456 o 16 dígitos seguidos.';
      end if;
      raise;
    when unique_violation then
      perform set_config('req.corregir', '', true);
      raise exception 'Ya hay otro requerimiento registrado con el radicado %.', v_rad;
  end;
  perform set_config('req.corregir', '', true);
end $$
$f$;
    revoke all on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) from public, anon, authenticated, service_role;
    grant execute on function public.corregir_requerimiento(uuid, text, bigint, bigint, text, date, date, text) to authenticated, service_role;
  end if;
end $d$;

-- 6. Reabrir un requerimiento (Super administrador, con motivo; script 63) --------------------------------------------
do $d$ begin
  if to_regprocedure('public.reabrir_requerimiento(uuid,text)') is not null then
    execute $f$
create or replace function public.reabrir_requerimiento(p_id uuid, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  r        public.requerimientos%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  if public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador reabre un requerimiento (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo de la reapertura (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo de la reapertura admite hasta 1000 caracteres.';
  end if;
  select * into r from public.requerimientos where id = p_id for update;
  if not found then
    raise exception 'No existe el requerimiento que quiere reabrir.';
  end if;
  if r.estado is distinct from 'cerrado' then
    raise exception 'Este requerimiento no está cerrado: no hay nada que reabrir.';
  end if;
  perform set_config('req.interno', '1', true);
  perform set_config('req.reabrir', '1', true);
  update public.requerimientos
     set estado = 'abierto', orfeo_salida = null, fecha_cierre = null, soporte_path = null, soporte_hash = null,
         reapertura_motivo = v_motivo, reabierto_por = v_uid,
         reabierto_por_email = coalesce((select u.email from auth.users u where u.id = v_uid), ''),
         reabierto_at = now()
   where id = p_id;
  perform set_config('req.interno', '', true);
  perform set_config('req.reabrir', '', true);
end $$
$f$;
    revoke all on function public.reabrir_requerimiento(uuid, text) from public, anon, authenticated, service_role;
    grant execute on function public.reabrir_requerimiento(uuid, text) to authenticated, service_role;
  end if;
end $d$;

-- 7. La tabla pm_motivos rechaza también un motivo de solo espacios en blanco ---------------------------------------
-- Se agrega validada si ninguna fila la incumple; si alguna la incumple, «not valid» (vale para las filas nuevas y no toca
-- las viejas; la lectura previa las cuenta). La restricción del 60 (pm_motivos_motivo_check) se conserva.
do $d$
declare
  v_malas int;
begin
  if to_regclass('public.pm_motivos') is not null
     and not exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
                       and conname = 'pm_motivos_motivo_con_texto') then
    select count(*) into v_malas from public.pm_motivos
     where length(pg_catalog.regexp_replace(motivo,
             '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'))
           not between 10 and 1000;
    execute 'alter table public.pm_motivos add constraint pm_motivos_motivo_con_texto check (length(pg_catalog.regexp_replace(motivo, '
      || quote_literal('^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$')
      || ', '''', ''g'')) between 10 and 1000)' || case when v_malas > 0 then ' not valid' else '' end;
  end if;
end $d$;

-- 8. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select * from (values
      ('public.pm_planes_cierre_guard()', '1f191740296161b9c29e4478a8143220'),
      ('public.pm_motivo_anotar(text,text,text,text)', 'a58e2aecfe06a4d431e4164020445296'),
      ('public.pm_eliminar_con_motivo(text,uuid,text)', '43192cea56faa14c559628c93688ac05'),
      ('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', '015767e5e14c0c352a622f25b5079042'),
      ('public.reabrir_requerimiento(uuid,text)', 'cd1761760d00fcd2a7f1dfda5ec8510a')
    ) as x(firma, nueva)
  loop
    if to_regprocedure(f.firma) is not null
       and (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
              from pg_proc where oid = to_regprocedure(f.firma)) <> f.nueva then
      raise exception '% no quedó como la de este script. Se deshace todo.', f.firma;
    end if;
    if to_regprocedure(f.firma) is not null and has_function_privilege('anon', f.firma, 'execute') then
      raise exception 'anon puede ejecutar %. Se deshace todo.', f.firma;
    end if;
  end loop;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '1f191740296161b9c29e4478a8143220'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_planes_cierre_guard()')), false)
    and not has_function_privilege('authenticated', 'public.pm_planes_cierre_guard()', 'execute')               as cierre_plan,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'a58e2aecfe06a4d431e4164020445296'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_motivo_anotar(text,text,text,text)')), false)
    and not has_function_privilege('anon', 'public.pm_motivo_anotar(text,text,text,text)', 'execute')          as anotar_motivo,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '43192cea56faa14c559628c93688ac05'
                   and not prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)')), false)
    and has_function_privilege('authenticated', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.pm_eliminar_con_motivo(text,uuid,text)', 'execute')         as eliminar_con_motivo,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '015767e5e14c0c352a622f25b5079042'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)')), false)
    and has_function_privilege('authenticated', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
    and not has_function_privilege('anon', 'public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)', 'execute')
                                                                                                                    as corregir_requerimiento,
  coalesce((select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = 'cd1761760d00fcd2a7f1dfda5ec8510a'
                   and prosecdef and proconfig = array['search_path=""']
              from pg_proc where oid = to_regprocedure('public.reabrir_requerimiento(uuid,text)')), false)
    and has_function_privilege('authenticated', 'public.reabrir_requerimiento(uuid,text)', 'execute')
    and not has_function_privilege('anon', 'public.reabrir_requerimiento(uuid,text)', 'execute')               as reabrir_requerimiento,
  not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where p.oid in (to_regprocedure('public.pm_planes_cierre_guard()'),
                               to_regprocedure('public.pm_motivo_anotar(text,text,text,text)'),
                               to_regprocedure('public.pm_eliminar_con_motivo(text,uuid,text)'),
                               to_regprocedure('public.corregir_requerimiento(uuid,text,bigint,bigint,text,date,date,text)'),
                               to_regprocedure('public.reabrir_requerimiento(uuid,text)'))
                 and a.grantee = 0)                                                                             as public_no_ejecuta,
  exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
            and conname = 'pm_motivos_motivo_con_texto' and position('u205f' in pg_get_constraintdef(oid)) > 0)
    and exists (select 1 from pg_constraint where conrelid = to_regclass('public.pm_motivos')
            and conname = 'pm_motivos_motivo_check')                                                            as restriccion_motivos;
