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
-- alguna fila creada en la app no cumpliera la regla nueva (no debería: la regla nueva incluye la vieja), también.
-- Se puede ejecutar más de una vez: si ya está la del 61, no cambia nada.
-- Requiere: 12. Lectura previa: supabase/consultas/lectura_previa_61.sql. Reversa: supabase/consultas/deshacer_61.sql.
-- =====================================================================
begin;

do $$
declare
  v_def   text;
  v_fuera int;
  -- pg_get_constraintdef sin espacios: la del 12 y la del 61
  c_del_12 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))';
  c_del_61 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)OR(radicado~''^E-[0-9]{4}-[0-9]{6}$''::text)OR(radicado~''^[0-9]{16}$''::text)))';
begin
  select regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+', '', 'g'), 'NOTVALID$', '') into v_def
    from pg_constraint
   where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt' and contype = 'c';
  if v_def is null then
    raise exception 'No existe la restricción requerimientos_radicado_fmt en public.requerimientos: ejecute antes el script 12. No se cambió nada.';
  end if;
  if v_def = c_del_61 then
    raise notice 'La restricción ya es la del 61: no se cambia nada.';
    return;
  end if;
  if v_def <> c_del_12 then
    raise exception 'requerimientos_radicado_fmt no es la del script 12 ni la del 61 (%). No se cambió nada.', v_def;
  end if;

  select count(*) into v_fuera from public.requerimientos
   where hist_key is null
     and not (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$' or radicado ~ '^E-[0-9]{4}-[0-9]{6}$' or radicado ~ '^[0-9]{16}$');
  if v_fuera > 0 then
    raise exception 'Hay % requerimientos creados en la app con un radicado fuera de los tres formatos. No se cambió nada.', v_fuera;
  end if;

  alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
  alter table public.requerimientos add constraint requerimientos_radicado_fmt
    check (hist_key is not null
           or radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$'
           or radicado ~ '^E-[0-9]{4}-[0-9]{6}$'
           or radicado ~ '^[0-9]{16}$');
end $$;

commit;

-- Verificación (solo lectura): las cinco columnas deben dar true.
select
  (select regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+', '', 'g'), 'NOTVALID$', '')
          = 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)OR(radicado~''^E-[0-9]{4}-[0-9]{6}$''::text)OR(radicado~''^[0-9]{16}$''::text)))'
     from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c') as restriccion_del_61,
  (select convalidated from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt')           as validada,
  (select count(*) = 1 from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%radicado ~%')                                                    as una_sola_regla_de_formato,
  (select indexdef = 'CREATE UNIQUE INDEX requerimientos_radicado_app_unq ON public.requerimientos USING btree (radicado) WHERE (hist_key IS NULL)'
     from pg_indexes where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq')         as sigue_sin_repetidos,
  (select count(*) = 0 from public.requerimientos
    where hist_key is null
      and not (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$' or radicado ~ '^E-[0-9]{4}-[0-9]{6}$' or radicado ~ '^[0-9]{16}$')) as filas_actuales_cumplen;
