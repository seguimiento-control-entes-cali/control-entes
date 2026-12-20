-- =====================================================================
-- Lectura previa del script 61 (SOLO LECTURA: no cambia nada). Se ejecuta ANTES y DESPUÉS del 61, primero en control-entes-prueba.
--   estado_restriccion: «antes del 61» (o «con el 61» si ya se ejecutó). «NO EXISTE» o «DESCONOCIDA»: NO ejecutar y avisar.
--   validada: true antes y después.
--   reglas_de_formato: restricciones CHECK de requerimientos que miran el radicado. Debe ser 1 antes y después.
--   indice_sin_repetidos: true (el índice único requerimientos_radicado_app_unq del 12 está y es el mismo).
--   filas_app: requerimientos creados en la app (hist_key nulo); filas_historico: los que vienen del histórico.
--   formato_ee, formato_e, formato_16: cuántos de la app hay en cada formato. Antes del 61: formato_e y formato_16 en 0.
--   fuera_de_formato: de la app, cuántos no cumplen ninguno de los tres. Debe ser 0 (si no, el 61 se detiene).
--   repetidos: radicados repetidos entre los de la app. Debe ser 0 (lo impide el índice).
--   huella_radicados: md5 de los radicados de la app; IGUAL antes y después (el 61 no cambia datos).
-- =====================================================================
select
  (select case regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+(?=([^'']*''[^'']*'')*[^'']*$)', '', 'g'), 'NOTVALID$', '')
            when 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)))' then 'antes del 61'
            when 'CHECK(((hist_keyISNOTNULL)OR(radicado~''^[0-9]{4}[A-Z]{2}[0-9]{4,10}$''::text)OR(radicado~''^E-[0-9]{4}-[0-9]{6}$''::text)OR(radicado~''^[0-9]{16}$''::text)))' then 'con el 61'
            else 'DESCONOCIDA' end
     from pg_constraint
    where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt' and contype = 'c')
                                                                                                         as estado_restriccion,
  (select convalidated from pg_constraint
    where conrelid = to_regclass('public.requerimientos') and conname = 'requerimientos_radicado_fmt') as validada,
  (select count(*) from pg_constraint
    where conrelid = to_regclass('public.requerimientos') and contype = 'c'
      and pg_get_constraintdef(oid) like '%radicado ~%')                                                as reglas_de_formato,
  (select count(*) = 1 from pg_indexes
    where schemaname = 'public' and indexname = 'requerimientos_radicado_app_unq'
      and indexdef = 'CREATE UNIQUE INDEX requerimientos_radicado_app_unq ON public.requerimientos USING btree (radicado) WHERE (hist_key IS NULL)')
                                                                                                         as indice_sin_repetidos,
  (select count(*) from public.requerimientos where hist_key is null)                                  as filas_app,
  (select count(*) from public.requerimientos where hist_key is not null)                              as filas_historico,
  (select count(*) from public.requerimientos where hist_key is null and radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$') as formato_ee,
  (select count(*) from public.requerimientos where hist_key is null and radicado ~ '^E-[0-9]{4}-[0-9]{6}$')        as formato_e,
  (select count(*) from public.requerimientos where hist_key is null and radicado ~ '^[0-9]{16}$')                  as formato_16,
  (select count(*) from public.requerimientos
    where hist_key is null
      and not (radicado ~ '^[0-9]{4}[A-Z]{2}[0-9]{4,10}$' or radicado ~ '^E-[0-9]{4}-[0-9]{6}$' or radicado ~ '^[0-9]{16}$'))
                                                                                                         as fuera_de_formato,
  (select count(*) from (select radicado from public.requerimientos where hist_key is null
                          group by radicado having count(*) > 1) x)                                    as repetidos,
  (select md5(coalesce(string_agg(radicado, '|' order by radicado), '')) from public.requerimientos where hist_key is null)
                                                                                                         as huella_radicados;
