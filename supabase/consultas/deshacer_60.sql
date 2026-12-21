-- =====================================================================
-- REVERSA del script 60. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir. No cambia datos.
--   · pm_borrado_guard vuelve a la del 13 letra por letra (con el search_path=public del 54): borrar deja de pedir motivo.
--   · El disparador del cierre se DESACTIVA (no se quita): cerrar un plan deja de pedir motivo.
--   · Se CONSERVAN las columnas del cierre, la tabla pm_motivos con sus filas, pm_eliminar_con_motivo y
--     pm_papelera_con_motivo: la 3.0 nueva sigue funcionando (borra y cierra; el motivo del cierre se guarda en la
--     columna, pero el de una eliminación ya no se anota). Para volver a pedirlo, ejecutar el 60 otra vez.
--   · respaldo_lote sigue con pm_motivos en la lista: la tabla se conserva y la copia de seguridad la sigue llevando.
-- =====================================================================
begin;

do $$
declare
  v_huella text;
begin
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.pm_borrado_guard()');
  if v_huella is null or v_huella not in ('6f3324a0878c9a3ce47efb50bb4b972c', 'f26601687b65223d1c1be4a37c96abf1') then
    raise exception 'public.pm_borrado_guard no es la del 13 ni la del 60 (huella %). No se cambió nada.', v_huella;
  end if;
end $$;

create or replace function public.pm_borrado_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_table_name = 'pm_acciones' and exists (select 1 from public.pm_avances where accion_id = old.id) then
    raise exception 'La acción tiene avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_hallazgos' and exists (
      select 1 from public.pm_avances v join public.pm_acciones a on a.id = v.accion_id where a.hallazgo_id = old.id) then
    raise exception 'El hallazgo tiene acciones con avances reportados: no se puede eliminar';
  elsif tg_table_name = 'pm_planes' and exists (select 1 from public.pm_avances where plan_id = old.id)
        and coalesce(current_setting('pm.interno', true), '') <> '1' then
    raise exception 'El plan tiene avances reportados: no se puede eliminar';
  end if;
  return old;
end $$;
revoke execute on function public.pm_borrado_guard() from public, anon, authenticated;
grant execute on function public.pm_borrado_guard() to service_role;

do $$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo' and tgrelid = 'public.pm_planes'::regclass) then
    alter table public.pm_planes disable trigger trg_pm_z60_cierre_motivo;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '6f3324a0878c9a3ce47efb50bb4b972c'
          and not prosecdef and proconfig = array['search_path=public']
     from pg_proc where oid = 'public.pm_borrado_guard()'::regprocedure)                         as guarda_del_13,
  not exists (select 1 from pg_trigger where tgname = 'trg_pm_z60_cierre_motivo' and tgenabled in ('O', 'A')) as cierre_sin_motivo;
