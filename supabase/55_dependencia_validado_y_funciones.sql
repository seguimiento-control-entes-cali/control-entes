-- =====================================================================
-- 55 · Completar la dependencia que le falta a un hallazgo validado, y funciones nuevas sin ejecución para todos
-- (docs/backend/DEPENDENCIA_DEL_HALLAZGO.md §3; observación final de docs/backend/VALIDACION_SCRIPT_54.md)
--
-- A · Dependencia del hallazgo
--   Antes: la dependencia de un hallazgo solo se asigna o se cambia en borrador o devuelto (50:148-152). Lo que se importa en
--          un plan ya suscrito entra validado; si entró sin dependencia, nadie la puede completar.
--   Ahora: Control Interno o el Super administrador pueden COMPLETARLA en un hallazgo validado, y solo así:
--          (1) estaba vacía y queda con valor (cambiar o quitar una ya puesta sigue prohibido);
--          (2) en esa misma operación no cambia ningún otro dato del hallazgo;
--          (3) si el hallazgo tiene acciones, la dependencia es una de las que tienen acciones en él; si no tiene, cualquiera.
--   El estado de la formulación no cambia y las acciones tampoco. Un hallazgo «enviado» sigue igual: Control Interno lo
--   devuelve y la asigna. El cambio queda en la auditoría, como todos.
--   Cómo: se reemplaza pm_hallazgos_integridad_guard (la del 50); lo único distinto es esa regla. Mismo disparador.
--   Este script NO llena ningún dato: solo permite hacerlo, hallazgo por hallazgo.
--
-- C · Funciones nuevas
--   Antes: toda función que crea postgres en public nace ejecutable por cualquiera: PostgreSQL se lo da a PUBLIC y Supabase, por
--          defecto, a anon y authenticated. Cada script debía acordarse de quitarlo.
--   Ahora: nace ejecutable solo por su dueño y service_role. Un script que cree una función para la app debe darle el permiso
--          de forma expresa: grant execute on function … to authenticated. Si se olvida, falla a la vista («permission denied»)
--          en la base de prueba, en lugar de quedar abierta sin que nadie lo note.
--   Quitar PUBLIC exige hacerlo para todos los esquemas: lo que se quita solo en public no anula el permiso que PostgreSQL da
--   de fábrica (documentación de ALTER DEFAULT PRIVILEGES). Alcanza únicamente a las funciones que cree postgres.
--
-- Qué NO cambia: las funciones que ya existen conservan sus permisos (el script lo comprueba y si no, deshace todo), las
-- políticas, los demás disparadores, los datos, y los permisos por defecto de supabase_admin (postgres no los puede cambiar).
--
-- Protección: revisa que pm_hallazgos_integridad_guard sea la del 50 o la de este script (huella md5 sin CR ni espacios al
-- final de línea), que no sea security definer, que tenga search_path vacío y que su disparador esté activo. Si algo no
-- coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Después de este script, el 50 y su reversa ya no se pueden repetir: no reconocen la función y se detienen sin cambiar nada.
-- Si hiciera falta, antes se ejecuta la reversa del 55.
-- Requiere: 01 a 50. Va bien con o sin 24, 37 y 42, y con 43 a 54 puestos.
-- Lectura previa: supabase/consultas/lectura_previa_55.sql. Reversa: supabase/consultas/deshacer_55.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'pm_hallazgos_integridad_guard') <> 1 then
    raise exception 'Se esperaba una sola función public.pm_hallazgos_integridad_guard (script 50). No se cambió nada.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_hallazgos_integridad_guard()')
                    and not p.prosecdef and p.proconfig = array['search_path=""']
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        in ('d397f40f53ed4bfecef474a8442f9644', '56818cdc2b4c4bd7d88101ba29a95d3a')) then
    raise exception 'La función public.pm_hallazgos_integridad_guard no es la del script 50 ni la de este. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
                    and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure
                    and t.tgtype = 1 + 2 + 16 and t.tgenabled in ('O', 'A')) then
    raise exception 'El disparador trg_pm_hallazgos_z50_integridad del script 50 no está activo. No se cambió nada.';
  end if;
  -- Permisos de todas las funciones de public antes de empezar (se comparan al final)
  perform set_config('ce55.permisos', (select md5(string_agg(p.oid::text || coalesce(p.proacl::text, '-'), ',' order by p.oid))
                                         from pg_proc p where p.pronamespace = 'public'::regnamespace), true);
end $$;

-- 2. A · copia de la función del 50 (50:134-166); lo único que cambia es el bloque de la dependencia (A-1 y 55) -----
create or replace function public.pm_hallazgos_integridad_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_rol text := coalesce(public.current_rol(), '');
  v_dif text[];
begin
  -- Las funciones del módulo (pm.interno) y lo que corre sin usuario (SQL Editor, tareas del servidor) pasan
  if public.pm_interno() or auth.uid() is null then
    return new;
  end if;
  -- A-2 · nadie pasa un hallazgo a otro plan
  if new.plan_id is distinct from old.plan_id then
    raise exception 'Un hallazgo no se pasa a otro plan: Control Interno lo borra y lo vuelve a crear en el plan correcto';
  end if;
  -- A-1 · la dependencia la asignan Control Interno o el Super administrador, en borrador o devuelto
  -- 55 · o la completan, si el hallazgo ya está validado y no la tiene
  if new.dependencia_id is distinct from old.dependencia_id
     and (v_rol not in ('admin', 'control_interno') or old.formulacion_estado not in ('borrador', 'devuelto')) then
    if v_rol not in ('admin', 'control_interno') or old.formulacion_estado <> 'validado' or old.dependencia_id is not null then
      raise exception 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';
    end if;
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k and n.k not in ('dependencia_id', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El hallazgo ya está validado: complete solo la dependencia, sin cambiar otro dato en el mismo guardado',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
    if exists (select 1 from public.pm_acciones a where a.hallazgo_id = old.id)
       and not exists (select 1 from public.pm_acciones a where a.hallazgo_id = old.id and a.dependencia_id = new.dependencia_id) then
      raise exception 'La dependencia del hallazgo validado debe ser una de las que tienen acciones en él';
    end if;
  end if;
  -- A-2 · la dependencia solo cambia su análisis de causa
  if v_rol in ('secretario', 'enlace') then
    select array_agg(n.k order by n.k) into v_dif
      from jsonb_each(to_jsonb(new)) n(k, v)
     where n.v is distinct from to_jsonb(old) -> n.k
       and n.k not in ('causa_metodo', 'causa_raiz', 'causa_documento', 'causa_detalle', 'updated_at');
    if v_dif is not null then
      raise exception using
        message = 'El texto del hallazgo es el del informe de la Contraloría: lo corrige Control Interno',
        detail = 'Columnas: ' || array_to_string(v_dif, ', ');
    end if;
  end if;
  return new;
end $$;

-- 3. C · permisos por defecto de las funciones que cree postgres en adelante ------------------------------------------
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- Supabase ya lo da; se escribe para otro servidor PostgreSQL (ahí service_role lo recibía de PUBLIC)
alter default privileges for role postgres in schema public grant execute on functions to service_role;

-- 4. Comprobación antes de confirmar --------------------------------------------------------------------------------
do $$
declare
  f oid;
  v_bien boolean;
begin
  if current_setting('ce55.permisos') is distinct from
     (select md5(string_agg(p.oid::text || coalesce(p.proacl::text, '-'), ',' order by p.oid))
        from pg_proc p where p.pronamespace = 'public'::regnamespace) then
    raise exception 'Cambiaron los permisos de alguna función que ya existía. Se deshace todo.';
  end if;
  -- Una función de ensayo (se deshace sola) nace sin ejecución para nadie más que su dueño y service_role
  if current_user <> 'postgres' then
    raise notice 'La sesión no es de postgres: no se hace el ensayo de la función nueva.';
    return;
  end if;
  begin
    create function public.autoprueba_55() returns int language sql as 'select 1';
    f := 'public.autoprueba_55()'::regprocedure;
    v_bien := not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
              and has_function_privilege('service_role', f, 'execute')
              and not exists (select 1 from pg_proc p, lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                               where p.oid = f and a.grantee = 0);
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  if v_bien is not true then
    raise exception 'Una función nueva sigue naciendo ejecutable por todos. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
with defecto as (
  -- Lo que recibe una función nueva de postgres en public: lo general (o lo de fábrica) más lo del esquema
  select a.grantee from aclexplode(coalesce((select d.defaclacl from pg_default_acl d
                                              where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 0 and d.defaclobjtype = 'f'),
                                            acldefault('f', 'postgres'::regrole))) a
  union
  select a.grantee from pg_default_acl d, lateral aclexplode(d.defaclacl) a
   where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'f'
)
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure) = '56818cdc2b4c4bd7d88101ba29a95d3a'           as huella_guarda_hallazgos,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure)                                        as guarda_como_antes,
  exists (select 1 from pg_trigger t
           where t.tgrelid = 'public.pm_hallazgos'::regclass and t.tgname = 'trg_pm_hallazgos_z50_integridad'
             and t.tgfoid = 'public.pm_hallazgos_integridad_guard()'::regprocedure and t.tgenabled in ('O', 'A'))   as disparador_activo,
  not has_function_privilege('anon', 'public.pm_hallazgos_integridad_guard()', 'execute')
    and not has_function_privilege('authenticated', 'public.pm_hallazgos_integridad_guard()', 'execute')         as guarda_sin_execute_de_usuarios,
  not exists (select 1 from defecto where grantee = 0)                                                        as funcion_nueva_sin_public,
  not exists (select 1 from defecto where grantee in ('anon'::regrole, 'authenticated'::regrole))             as funcion_nueva_sin_usuarios,
  exists (select 1 from defecto where grantee = 'service_role'::regrole)                                      as funcion_nueva_con_service_role;
