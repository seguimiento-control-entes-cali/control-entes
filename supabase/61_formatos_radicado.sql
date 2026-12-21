-- =====================================================================
-- 61 · La base acepta los tres formatos del radicado de entrada (decisión de Erika del 20-dic-2026)
--
-- Qué pasaba: la restricción requerimientos_radicado_fmt (12_operativo_desde_historico.sql:24-25; antes 01_schema.sql:110)
-- solo acepta el formato 2026EE004812 (^[0-9]{4}[A-Z]{2}[0-9]{4,10}$) en los requerimientos creados en la app (hist_key
-- nulo). Erika confirmó el 20-dic-2026 que los radicados de entrada también llegan como «E-2026-123456» y como 16 dígitos
-- seguidos sin letras. La 3.0 y el backend ya los aceptan con la lista FORMATOS_RADICADO (PR #250:
-- frontend/src/dominio/requerimientos.ts y backend/.../requerimientos/dominio/modelos.py), pero la base los rechazaría.
--
-- Qué cambia: SOLO esa restricción. Queda con el mismo nombre (el backend reconoce los errores por el nombre) y acepta,
-- además de los casos del histórico (hist_key no nulo, texto libre, como siempre), exactamente estos tres patrones, los
-- mismos de FORMATOS_RADICADO y en el mismo orden:
--     ^[0-9]{4}[A-Z]{2}[0-9]{4,10}$     2026EE004812 (el de siempre)
--     ^E-[0-9]{4}-[0-9]{6}$             E-2026-123456
--     ^[0-9]{16}$                       16 dígitos seguidos
-- La base NO normaliza: no pasa a mayúsculas ni quita espacios (nunca lo hizo; lo hacen la 3.0 y el backend antes de
-- guardar). «e-2026-123456» o un radicado con un espacio al final siguen siendo rechazados, como hoy «2026ee004812».
-- Lo demás queda igual: el índice único requerimientos_radicado_app_unq (12:27-28; un radicado no se repite entre los
-- creados en la app), los permisos, las políticas, las funciones y los datos.
--
-- Por qué lleva la palabra que el conector de Supabase rechaza: PostgreSQL 17 no permite cambiar la condición de una
-- restricción CHECK ni desactivarla; «ALTER CONSTRAINT» sirve solo para llaves foráneas y «RENAME CONSTRAINT» solo cambia
-- el nombre (https://www.postgresql.org/docs/17/sql-altertable.html). La única forma es quitarla y crearla de nuevo, en la
-- MISMA transacción: si algo falla, se deshace todo y la restricción vieja sigue como estaba (no hay un momento sin ella).
-- Por eso este script NO se puede ejecutar con el conector: va en el SQL Editor del panel y, como reemplaza un objeto que
-- existe, requiere el «sí» expreso de Erika (CLAUDE.md, regla 6 de Supabase). Detalle: docs/backend/SCRIPT_61.md.
--
-- Protección: si la restricción no existe o su condición no es la del 12 ni la del 61, se detiene sin cambiar nada. Si
-- alguna fila creada en la app no cumpliera la regla nueva (no debería: la regla nueva incluye la vieja), también. La
-- condición se compara quitando los espacios SOLO fuera de los textos entre comillas (así un patrón con un espacio adentro
-- no se confunde con otro sin él). Después de crearla, dentro de la misma transacción, se comprueba que quedó exactamente
-- la esperada y validada; si no, se deshace todo. Espera como máximo 10 s el candado de la tabla (lock_timeout): si otra
-- sesión la tiene ocupada, se detiene sin cambiar nada en vez de dejar en fila a los usuarios; basta repetirlo después.
-- Se puede ejecutar más de una vez: si ya está la del 61, no cambia nada.
--
-- PARA CAMBIAR UN FORMATO (p. ej., la cantidad de dígitos finales de «E-2026-123456», por confirmar con Erika): ANTES de
-- ejecutarlo en Supabase, cambiar la lista c_formatos de abajo (único lugar del bloque) y la misma lista en la verificación
-- del final, en consultas/lectura_previa_61.sql y en consultas/deshacer_61.sql; y FORMATOS_RADICADO de la 3.0 y del
-- backend. La prueba tests/formatos-radicado-61.test.mjs falla si no coinciden. Ya ejecutado, un cambio es un script nuevo.
-- Requiere: 12. Lectura previa: supabase/consultas/lectura_previa_61.sql. Reversa: supabase/consultas/deshacer_61.sql.
-- =====================================================================
begin;
set local lock_timeout = '10s';

do $$
declare
  -- Único lugar de los formatos en este bloque: iguales y en el mismo orden que FORMATOS_RADICADO de la 3.0
  -- (frontend/src/dominio/requerimientos.ts) y del backend (backend/.../requerimientos/dominio/modelos.py).
  c_formatos constant text[] := array[
    '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$',   -- 2026EE004812 (el de siempre)
    '^E-[0-9]{4}-[0-9]{6}$',           -- E-2026-123456
    '^[0-9]{16}$'                      -- 16 dígitos seguidos
  ];
  -- La del 12, como la escribe pg_get_constraintdef (igual en PostgreSQL 17 y 18) sin espacios fuera de las comillas
  c_del_12 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))';
  -- Espacios que NO están dentro de un texto entre comillas (después de ellos queda un número par de comillas)
  c_espacios constant text := '\s+(?=([^'']*''[^'']*'')*[^'']*$)';
  v_del_61 text;
  v_def    text;
  v_fuera  int;
begin
  -- La del 61, escrita como la escribe pg_get_constraintdef, a partir de c_formatos
  select 'CHECK(((hist_keyISNOTNULL)OR'
         || string_agg('(radicado~''' || replace(f, '''', '''''') || '''::text)', 'OR' order by i) || '))'
    into v_del_61
    from unnest(c_formatos) with ordinality as u(f, i);

  select regexp_replace(regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g'), 'NOTVALID$', '') into v_def
    from pg_constraint
   where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt' and contype = 'c';
  if v_def is null then
    raise exception 'No existe la restricción requerimientos_radicado_fmt en public.requerimientos: ejecute antes el script 12. No se cambió nada.';
  end if;
  if v_def = v_del_61 then
    raise notice 'La restricción ya es la del 61: no se cambia nada.';
    return;
  end if;
  if v_def <> c_del_12 then
    raise exception 'requerimientos_radicado_fmt no es la del script 12 ni la del 61 (%). No se cambió nada.', v_def;
  end if;

  select count(*) into v_fuera from public.requerimientos
   where hist_key is null and not (radicado ~ any (c_formatos));
  if v_fuera > 0 then
    raise exception 'Hay % requerimientos creados en la app con un radicado fuera de los tres formatos. No se cambió nada.', v_fuera;
  end if;

  -- Quitar y crear en la MISMA transacción: ninguna otra sesión ve la tabla sin regla; si algo falla, queda la del 12.
  alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
  execute format('alter table public.requerimientos add constraint requerimientos_radicado_fmt check (hist_key is not null or %s)',
                 (select string_agg(format('radicado ~ %L', f), ' or ' order by i) from unnest(c_formatos) with ordinality as u(f, i)));

  -- Antes del commit: quedó exactamente la del 61 y validada; si no, se deshace todo (y queda la del 12).
  select regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g') into v_def
    from pg_constraint
   where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c'
     and convalidated;
  if v_def is distinct from v_del_61 then
    raise exception 'La restricción creada no es la esperada (%). Se deshizo todo; sigue la del 12.', v_def;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las cinco columnas deben dar true. MISMA lista de formatos que c_formatos.
with f(formatos) as (values (array['^[0-9]{4}[A-Z]{2}[0-9]{4,10}$', '^E-[0-9]{4}-[0-9]{6}$', '^[0-9]{16}$']))
select
  (select regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+(?=([^'']*''[^'']*'')*[^'']*$)', '', 'g'), 'NOTVALID$', '')
          = (select 'CHECK(((hist_keyISNOTNULL)OR'
                    || string_agg('(radicado~''' || replace(x, '''', '''''') || '''::text)', 'OR' order by i) || '))'
               from f, unnest(f.formatos) with ordinality as u(x, i))
     from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c') as restriccion_del_61,
  (select convalidated from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt')           as validada,
  (select count(*) = 1 from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%radicado ~%')                                                    as una_sola_regla_de_formato,
  (select indexdef = 'CREATE UNIQUE INDEX requerimientos_radicado_app_unq ON public.requerimientos USING btree (radicado) WHERE (hist_key IS NULL)'
     from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq')         as sigue_sin_repetidos,
  (select count(*) = 0 from public.requerimientos, f
    where hist_key is null and not (radicado ~ any (f.formatos)))                                          as filas_actuales_cumplen;
