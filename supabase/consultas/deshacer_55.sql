-- =====================================================================
-- REVERSA del script 55. SOLO si algo sale mal después de aplicarlo. Qué hace:
--   A · devuelve pm_hallazgos_integridad_guard a la versión del 50 (copia exacta de 50:134-166). La dependencia que falta en un
--       hallazgo validado vuelve a no poderse completar; las que ya se completaron se quedan como están.
--   C · las funciones que cree postgres vuelven a nacer ejecutables por todos (PUBLIC, anon y authenticated), como Supabase lo
--       trae. Las que se crearon mientras el 55 estuvo puesto conservan los permisos con que nacieron.
-- Requiere la aprobación expresa de Erika. No cambia datos. Se puede ejecutar más de una vez y volver a aplicar el 55 después.
-- Guardia: si la función no es la del 55 ni la del 50, se detiene sin cambiar nada. Si se va a deshacer el 50, antes se ejecuta esta.
-- =====================================================================
begin;

do $$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.pm_hallazgos_integridad_guard()')
                    and md5(regexp_replace(replace(p.prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g'))
                        in ('d397f40f53ed4bfecef474a8442f9644', '56818cdc2b4c4bd7d88101ba29a95d3a')) then
    raise exception 'La función public.pm_hallazgos_integridad_guard no es la del script 55 ni la del 50. No se cambió nada.';
  end if;
end $$;

-- A · versión del 50 (copia exacta)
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
  if new.dependencia_id is distinct from old.dependencia_id
     and (v_rol not in ('admin', 'control_interno') or old.formulacion_estado not in ('borrador', 'devuelto')) then
    raise exception 'La dependencia del hallazgo la asignan Control Interno o el Super administrador, con el hallazgo en borrador o devuelto';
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

-- C · permisos por defecto como los trae Supabase
alter default privileges for role postgres grant execute on functions to public;
alter default privileges for role postgres in schema public grant execute on functions to anon, authenticated;

commit;

-- Verificación (solo lectura): todo en true
select
  (select md5(regexp_replace(replace(prosrc, E'\r', ''), '[ \t]+(\n|$)', E'\\1', 'g')) from pg_proc
    where oid = 'public.pm_hallazgos_integridad_guard()'::regprocedure) = 'd397f40f53ed4bfecef474a8442f9644'   as guarda_del_50,
  not exists (select 1 from pg_default_acl
               where defaclrole = 'postgres'::regrole and defaclnamespace = 0 and defaclobjtype = 'f')          as public_como_de_fabrica,
  (select count(distinct a.grantee) from pg_default_acl d, lateral aclexplode(d.defaclacl) a
    where d.defaclrole = 'postgres'::regrole and d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'f'
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)) = 2                                         as usuarios_por_defecto;
