-- =====================================================================
-- REVERSA del script 61. SOLO si algo sale mal. requerimientos_radicado_fmt vuelve a ser la del script 12: en la app solo
-- el formato 2026EE004812 (los del histórico, texto libre, como siempre).
-- Se detiene sin cambiar nada si ya hay requerimientos creados en la app con «E-2026-123456» o con 16 dígitos: la regla
-- vieja los rechazaría. En ese caso NO se puede volver atrás sin decidir antes qué hacer con esos radicados (datos reales).
-- Como el 61, quita y vuelve a crear la restricción en una sola transacción: va en el SQL Editor (el conector la rechaza)
-- y requiere la aprobación expresa de Erika. No cambia datos. Se puede ejecutar más de una vez.
-- =====================================================================
begin;
set local lock_timeout = '10s';  -- si otra sesión tiene ocupada la tabla, se detiene a los 10 s sin cambiar nada

do $$
declare
  v_def   text;
  v_nuevos int;
  c_del_12 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))';
  -- Espacios que NO están dentro de un texto entre comillas (después de ellos queda un número par de comillas)
  c_espacios constant text := '\s+(?=([^'']*''[^'']*'')*[^'']*$)';
  c_del_61 constant text := 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)OR(radicado~''^E-[0-9]{4}-[0-9]{6}$''::text)OR(radicado~''^[0-9]{16}$''::text)))';
begin
  select regexp_replace(regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g'), 'NOTVALID$', '') into v_def
    from pg_constraint
   where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt' and contype = 'c';
  if v_def is null then
    raise exception 'No existe la restricción requerimientos_radicado_fmt en public.requerimientos. No se cambió nada.';
  end if;
  if v_def = c_del_12 then
    raise notice 'La restricción ya es la del 12: no se cambia nada.';
    return;
  end if;
  if v_def <> c_del_61 then
    raise exception 'requerimientos_radicado_fmt no es la del script 12 ni la del 61 (%). No se cambió nada.', v_def;
  end if;

  select count(*) into v_nuevos from public.requerimientos
   where hist_key is null and radicado !~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$';
  if v_nuevos > 0 then
    raise exception 'Hay % requerimientos creados en la app con un formato que el 12 no acepta (E-2026-123456 o 16 dígitos). No se cambió nada.', v_nuevos;
  end if;

  alter table public.requerimientos drop constraint requerimientos_radicado_fmt;
  alter table public.requerimientos add constraint requerimientos_radicado_fmt
    check (hist_key is not null or radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$');

  -- Antes del commit: quedó exactamente la del 12 y validada; si no, se deshace todo (y sigue la del 61).
  select regexp_replace(pg_get_constraintdef(oid), c_espacios, '', 'g') into v_def
    from pg_constraint
   where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c'
     and convalidated;
  if v_def is distinct from c_del_12 then
    raise exception 'La restricción creada no es la del 12 (%). Se deshizo todo; sigue la del 61.', v_def;
  end if;
end $$;

commit;

-- Verificación (solo lectura): las dos columnas deben dar true.
select
  (select regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+(?=([^'']*''[^'']*'')*[^'']*$)', '', 'g'), 'NOTVALID$', '')
          = 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))'
     from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt' and contype = 'c') as restriccion_del_12,
  (select convalidated from pg_constraint
    where conrelid = 'public.requerimientos'::regclass and conname = 'requerimientos_radicado_fmt')           as validada;
