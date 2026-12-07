-- =====================================================================
-- REVERSA del script 46 (lectura de «soportes» solo de registros visibles). SOLO si algo sale mal después de aplicarlo
-- (por ejemplo, si una dependencia deja de poder abrir el PDF de un registro suyo). Devuelve la política soportes_read a
-- la condición del script 01 (01_schema.sql:393-394): OJO, eso vuelve a abrir el hallazgo S-1 (cualquier cuenta activa lee
-- todos los PDF). Los índices idx_req_soporte_path e idx_pm_av_soporte_path se dejan (no cambian datos ni permisos y
-- quitarlos exigiría la orden de borrar objetos, que el conector de Supabase rechaza). No cambia datos. Requiere la
-- aprobación expresa de Erika antes de ejecutarlo.
-- Guardia: si la condición de soportes_read no es la del 46 ni la del 01, se detiene SIN cambiar nada. Se puede ejecutar
-- más de una vez. Al final, la verificación: debe salir true.
-- =====================================================================
begin;

do $$
declare
  v_qual text;
begin
  select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g') into v_qual
    from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read';
  if v_qual is null or not (v_qual = any (array[
       $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$,
       $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL))$q$])) then
    raise exception 'La política soportes_read no es la del script 46 ni la del 01: «%». No se cambió nada.', v_qual;
  end if;
end $$;

alter policy soportes_read on storage.objects
  using (bucket_id = 'soportes' and public.current_rol() is not null);

commit;

-- Verificación: debe salir true
select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g')
       = $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL))$q$ as soportes_read_como_el_01
  from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read';
