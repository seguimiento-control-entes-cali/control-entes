-- =====================================================================
-- 33 · Llaves foráneas por pasos compatibles · PASO 2: las llaves (primero «not valid», luego «validate»)
-- (hoja de ruta del 1-dic-2026, Fase 1, bloque B: paso 4; ver docs/HOJA_DE_RUTA_README.md).
--
-- Crea la llave foránea de cada columna que agregó el script 32 y la valida:
--   historico_requerimientos.dependencia_id -> dependencias(id)    historico_requerimientos.ente_id -> entes(id)
--   directorio.dependencia_id               -> dependencias(id)    notificaciones.dependencia_id    -> dependencias(id)
--   informes.dependencia_id                 -> dependencias(id)
-- Desde ahora la base rechaza un id que no exista en el catálogo (error 23503). Una fila con el id VACÍO (null) no
-- viola la llave: las filas cuyo nombre no emparejó en el script 32 no impiden crearla ni validarla. La app
-- publicada sigue escribiendo solo el texto, y los disparadores del 32 completan el id: no cambia su comportamiento.
-- La llave no lleva «on delete»: las dependencias y los entes no se borran (authenticated solo recibe
-- select, insert y update sobre ellas: 01_schema.sql:378) y, si algún día se intentara, la base lo impide mientras existan filas que los usan.
-- Nota: en el editor SQL de Supabase todo el script va en una sola transacción, así que «not valid» y «validate»
-- no se separan en el tiempo; con unos miles de filas por tabla el bloqueo dura una fracción de segundo.
-- Requiere: scripts 01 a 32. Se puede ejecutar más de una vez (no repite una llave que ya existe). No cambia datos.
-- =====================================================================

do $$
declare
  r record;
  v_nombre text;
begin
  for r in
    select * from (values
      ('historico_requerimientos', 'dependencia_id', 'dependencias'),
      ('historico_requerimientos', 'ente_id',        'entes'),
      ('directorio',               'dependencia_id', 'dependencias'),
      ('notificaciones',           'dependencia_id', 'dependencias'),
      ('informes',                 'dependencia_id', 'dependencias')
    ) as v (tabla, columna, destino)
  loop
    v_nombre := r.tabla || '_' || r.columna || '_fkey';
    if not exists (select 1 from pg_constraint
                    where conrelid = format('public.%I', r.tabla)::regclass and conname = v_nombre) then
      execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I (id) not valid',
                     r.tabla, v_nombre, r.columna, r.destino);
    end if;
    -- Si ya estaba validada, no hace nada
    execute format('alter table public.%I validate constraint %I', r.tabla, v_nombre);
  end loop;
end $$;

-- Verificación: las dos primeras columnas deben salir en true. Las «sin_pareja» son INFORMATIVAS (filas con el id
-- vacío; no son un error). La lista de cuáles son: supabase/consultas/medir_p20_nombres.sql
select
  (select count(*) from pg_constraint
    where contype = 'f' and convalidated
      and conname in ('historico_requerimientos_dependencia_id_fkey', 'historico_requerimientos_ente_id_fkey',
                      'directorio_dependencia_id_fkey', 'notificaciones_dependencia_id_fkey',
                      'informes_dependencia_id_fkey')) = 5                          as cinco_llaves_validadas,
  not exists (select 1 from pg_constraint where contype = 'f' and not convalidated
               and connamespace = 'public'::regnamespace)                           as ninguna_llave_sin_validar,
  (select count(*) from public.historico_requerimientos where dependencia_id is null)   as hist_organismo_sin_pareja,
  (select count(*) from public.historico_requerimientos where ente_id is null and coalesce(ente, '') <> '') as hist_ente_sin_pareja,
  (select count(*) from public.directorio where dependencia_id is null)                 as directorio_sin_pareja,
  (select count(*) from public.notificaciones where dependencia_id is null)             as notificaciones_sin_pareja,
  (select count(*) from public.informes where dependencia_id is null and alcance <> 'Todas las dependencias')
                                                                                   as informes_sin_pareja;
