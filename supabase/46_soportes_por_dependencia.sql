-- =====================================================================
-- 46 · Los PDF del depósito «soportes» solo los lee quien puede ver el registro al que pertenecen (hallazgo S-1, alta,
-- docs/datic/SEGURIDAD.md §4.3; confirmado en PGlite el 7-dic-2026).
--
--   Antes: la política soportes_read (01_schema.sql:393-394; ningún script posterior la cambió) solo pedía tener un rol:
--          `bucket_id = 'soportes' and public.current_rol() is not null`. Cualquier cuenta activa podía leer, listar y
--          pedir URL firmadas de TODOS los PDF del depósito: respuestas de requerimientos (`<vigencia>/<radicado>_<hora>.pdf`,
--          frontend/src/dominio/requerimientos.ts:208-215; src/js/04-capa-de-datos.js:398) y soportes de avances de
--          planes (`pm/<plan>/<acción>_<hora>.pdf`, frontend/src/datos/supabase/index.ts:662;
--          src/js/19-planes-de-mejoramiento.js:840), de cualquier dependencia.
--   Ahora (misma política, mismo nombre, con `alter policy`): con un rol activo, se lee un objeto de «soportes» si
--     (a) la persona es Super administrador (public.current_rol() = 'admin': ya exige el código de verificación, script 27);
--         solo él ve además los archivos sin registro (huérfanos: subidos cuando el cierre o el avance falló después);
--     (b) o el objeto es el soporte (soporte_path) de un requerimiento que la persona puede ver;
--     (c) o el objeto es el soporte (soporte_path) de un avance de plan que la persona puede ver;
--     (d) o la persona subió ese objeto (columna owner de storage.objects = auth.uid()).
--   (b) y (c) son subconsultas que se ejecutan CON los permisos de quien lee, así que heredan la RLS vigente de
--   requerimientos (req_read, 01_schema.sql:354-357) y de pm_avances (pm_av_read, 13_planes_mejoramiento.sql:218-221):
--   Alcalde y Control Interno ven todos los registros y por eso todos los soportes registrados; secretario y enlace, los de
--   su dependencia. Si mañana cambia la RLS de esas tablas, la de los PDF la sigue sola.
--   (d) cubre el momento entre subir el PDF y registrar el cierre o el avance (la app sube primero y registra después:
--   frontend/src/datos/supabase/index.ts:1040-1050 y :660-678) y deja a cada quien ver lo que él mismo subió.
--
-- Lo que NO cambia: subir (soportes_ins, 01_schema.sql:395-396; soportes_ins_pm sigue cerrada por el 39:115-117), que no
-- hay políticas de reemplazar ni borrar en «soportes», los demás depósitos, la RLS de las tablas, las funciones
-- cerrar_requerimiento y pm_reportar_avance, ni los datos. La función `respaldo` y la copia externa usan la clave de servicio
-- (service_role salta la RLS): no las afecta. Las descargas de la 3.0 y la 2.6.2 (URL firmada de 300 s,
-- frontend/src/datos/supabase/index.ts:1064; src/js/04-capa-de-datos.js:624) solo se ofrecen sobre registros que la
-- persona ya ve, así que siguen funcionando; el inventario de archivos de la copia lo descarga el Super administrador.
-- Índices NUEVOS (parciales, solo filas con PDF) en requerimientos.soporte_path y pm_avances.soporte_path, para que la
-- comprobación (b)/(c) no recorra las tablas por cada objeto al listar.
--
-- Protección: antes de cambiar algo revisa que soportes_read exista, sea de lectura (SELECT), permisiva y para
-- authenticated, y que su condición sea la del 01 o la de este script (texto de pg_policies sin «public.» ni espacios).
-- Revisa además que existan requerimientos.soporte_path, pm_avances.soporte_path y storage.objects.owner (uuid). Si algo
-- no coincide, se detiene sin cambiar nada (todo va en una sola transacción). Al final, una autoprueba (que se deshace)
-- lee el depósito como una sesión «authenticated» para comprobar que la condición nueva se puede evaluar con sus permisos.
-- Requiere: scripts 01 y 13 (tablas y políticas que usa) y 27 (current_rol del admin con código); no depende de 39 a 45.
-- Se puede ejecutar más de una vez. No cambia datos. No borra objetos de la base (el conector rechaza esa orden).
-- NO ejecutar en producción sin pasar antes por control-entes-prueba. Lectura previa: supabase/consultas/lectura_previa_46.sql. Reversa: supabase/consultas/deshacer_46.sql.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  v_qual text;
  v_cmd  text;
  v_roles text;
  v_perm text;
  -- Condición de soportes_read en pg_policies sin «public.» ni espacios: la del 01 y la de este script
  v_conocidas constant text[] := array[
    $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL))$q$,
    $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$];
begin
  select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g'), cmd, roles::text, permissive
    into v_qual, v_cmd, v_roles, v_perm
    from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read';
  if not found then
    raise exception 'No existe la política soportes_read en storage.objects (script 01). No se cambió nada.';
  end if;
  if v_cmd <> 'SELECT' or v_roles <> '{authenticated}' or v_perm <> 'PERMISSIVE' then
    raise exception 'La política soportes_read no es de lectura, permisiva y para authenticated (es %, %, %). No se cambió nada.',
      v_cmd, v_roles, v_perm;
  end if;
  if not (v_qual = any (v_conocidas)) then
    raise exception 'La condición de soportes_read no es la del script 01 ni la de este script: «%». No se cambió nada.', v_qual;
  end if;
  if (select count(*) from information_schema.columns
       where (table_schema, table_name, column_name) in (('public', 'requerimientos', 'soporte_path'),
                                                         ('public', 'pm_avances', 'soporte_path'))) <> 2 then
    raise exception 'Faltan las columnas soporte_path de requerimientos o pm_avances (scripts 01 y 13). No se cambió nada.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'storage' and table_name = 'objects' and column_name = 'owner' and data_type = 'uuid') then
    raise exception 'storage.objects no tiene la columna owner (uuid). No se cambió nada.';
  end if;
end $$;

-- 2. S-1 · la lectura de «soportes» sigue al registro --------------------------------------------------------------
alter policy soportes_read on storage.objects
  using (
    bucket_id = 'soportes'
    and public.current_rol() is not null
    and (
      public.current_rol() = 'admin'
      or exists (select 1 from public.requerimientos r where r.soporte_path = objects.name)
      or exists (select 1 from public.pm_avances v where v.soporte_path = objects.name)
      or owner = auth.uid()
    )
  );

-- 3. Índices parciales para la comprobación (nuevos; no cambian datos) ---------------------------------------------
create index if not exists idx_req_soporte_path on public.requerimientos (soporte_path) where soporte_path is not null;
create index if not exists idx_pm_av_soporte_path on public.pm_avances (soporte_path) where soporte_path is not null;

-- 4. Autoprueba dentro de la transacción (se deshace sola; si falla, se deshace todo) ------------------------------
-- Lee el depósito como «authenticated» con una cuenta inventada sin perfil (sin rol): la condición se evalúa con los
-- permisos de esa sesión (si authenticated no pudiera leer requerimientos o pm_avances, aquí daría error) y no debe ver
-- ningún objeto. No crea ni toca datos. (Si authenticated no tuviera permiso de lectura sobre storage.objects, nadie
-- leería el depósito por la API y no hay nada que probar: lo avisa y sigue.)
do $$
declare
  v_n int;
begin
  if not has_table_privilege('authenticated', 'storage.objects', 'select') then
    raise notice 'authenticated no tiene permiso de lectura sobre storage.objects: autoprueba omitida.';
    return;
  end if;
  begin
    perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000f046', true);
    perform set_config('role', 'authenticated', true);
    select count(*) into v_n from storage.objects where bucket_id = 'soportes';
    if v_n <> 0 then
      raise exception 'Autoprueba fallida: una cuenta sin rol ve % objetos de soportes. Se deshace todo.', v_n;
    end if;
    raise exception using message = '__AUTOPRUEBA__';
  exception when others then
    if sqlerrm <> '__AUTOPRUEBA__' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub', '', true);
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select regexp_replace(replace(qual, 'public.', ''), '\s+', '', 'g') from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read')
    = $q$((bucket_id='soportes'::text)AND(current_rol()ISNOTNULL)AND((current_rol()='admin'::text)OR(EXISTS(SELECT1FROMrequerimientosrWHERE(r.soporte_path=objects.name)))OR(EXISTS(SELECT1FROMpm_avancesvWHERE(v.soporte_path=objects.name)))OR(owner=auth.uid())))$q$
                                                                                            as lectura_por_registro,
  (select cmd = 'SELECT' and roles::text = '{authenticated}' and permissive = 'PERMISSIVE' from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_read') as politica_de_lectura,
  -- Ninguna OTRA política de lectura de storage.objects deja ver «soportes» (todas se limitan a su propio depósito)
  not exists (select 1 from pg_policies
               where schemaname = 'storage' and tablename = 'objects' and cmd in ('SELECT', 'ALL')
                 and policyname <> 'soportes_read'
                 and (qual is null or qual like '%''soportes''%'
                      or regexp_replace(qual, '\s+', '', 'g') !~ '^\(\(bucket_id=''[a-z_]+''::text\)AND'))
                                                                                            as sin_otra_lectura_de_soportes,
  to_regclass('public.idx_req_soporte_path') is not null
  and to_regclass('public.idx_pm_av_soporte_path') is not null                               as indices_soporte_path,
  (select with_check from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'soportes_ins') like '%soportes%' as subida_sin_cambios;
