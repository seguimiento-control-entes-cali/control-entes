-- =====================================================================
-- 56 · La tabla «descargas» entra en la copia de seguridad (hallazgo AD-43)
--
-- Qué pasaba: el script 53 creó public.descargas (quién descargó qué archivo y cuándo), pero la función del servidor
-- «respaldo» solo copia las tablas de su lista y respaldo_lote() (script 23) solo entrega las de la suya. «descargas» no
-- estaba en ninguna: al restaurar una copia en un servidor nuevo, la tabla quedaba vacía.
--
-- Qué cambia: respaldo_lote() admite también «descargas». Nada más: la misma función, con los mismos permisos (solo
-- service_role), que solo lee. No cambia datos, tablas, políticas ni disparadores.
--
-- Orden: este script ANTES de desplegar la función «respaldo» nueva. Al revés no se daña nada: la función hace la copia sin
-- esa tabla y deja un aviso en Salud del sistema.
-- Protección: si respaldo_lote() no es la del script 23 ni la de este, se detiene sin cambiar nada. Una sola transacción.
-- Se puede ejecutar más de una vez. Requiere: 23. La tabla «descargas» (53) puede no existir: la copia sigue sin ella.
-- Lectura previa: supabase/consultas/lectura_previa_56.sql. Reversa: supabase/consultas/deshacer_56.sql.
-- =====================================================================
begin;

do $$
declare
  v_huella text;
begin
  -- La huella es del texto sin comentarios ni espacios: en producción una función puede diferir solo en eso
  select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
    from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)');
  if v_huella is null then
    raise exception 'No existe public.respaldo_lote: ejecute antes el script 23. No se cambió nada.';
  end if;
  if v_huella not in ('ea62405b700c8feb07f24cba51abd613', '1697653f187d02a135d87fffa23cbb9f') then
    raise exception 'public.respaldo_lote no es la del script 23 ni la del 56 (huella %). No se cambió nada.', v_huella;
  end if;
end $$;

create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  -- Solo las tablas de la copia (las mismas de supabase/functions/respaldo/index.ts; lo exige tests/respaldo.test.cjs)
  if p_tabla <> all (array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log',
      'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual',
      'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados',
      'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'descargas', 'eventos_sistema',
      'audit_log', 'pm_restauraciones']) then
    raise exception 'La tabla % no hace parte de la copia de seguridad', p_tabla;
  end if;
  if to_regclass('public.' || quote_ident(p_tabla)) is null then
    return null; -- la tabla aún no existe (script pendiente): la copia sigue sin ella
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = p_tabla and column_name = p_orden) then
    raise exception 'La tabla % no tiene la columna %', p_tabla, p_orden;
  end if;
  if p_desde < 0 or p_cantidad not between 1 and 5000 then
    raise exception 'Lote no válido (desde %, cantidad %)', p_desde, p_cantidad;
  end if;
  execute format('select coalesce(json_agg(t order by t.%1$I), ''[]''::json)::text
                    from (select * from public.%2$I order by %1$I offset $1 limit $2) t', p_orden, p_tabla)
     into v using p_desde, p_cantidad;
  return v;
end $$;
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;

commit;

-- Verificación (solo lectura): las cuatro columnas deben dar true. La última: ninguna tabla de public queda fuera de la lista.
select
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) = '1697653f187d02a135d87fffa23cbb9f'
          and prosecdef and provolatile = 's' and proconfig = array['search_path=""']
     from pg_proc where oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure) as lote_del_56,
  has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as service_role_puede,
  not has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as usuarios_no_pueden,
  not exists (select 1 from pg_class c, pg_proc p
               where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
                 and p.oid = 'public.respaldo_lote(text, text, integer, integer)'::regprocedure
                 and position('''' || c.relname || '''' in p.prosrc) = 0) as ninguna_tabla_fuera;
