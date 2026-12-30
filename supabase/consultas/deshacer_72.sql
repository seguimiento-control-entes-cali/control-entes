-- =====================================================================
-- REVERSA del script 72. SOLO si algo sale mal. Requiere la aprobación expresa de Erika. Se puede repetir.
--   · Lo que de verdad devuelve la copia a Control Interno a como era antes (vencidos y respondidos A DIARIO, cada vencido
--     una sola vez) es volver a desplegar la función avisos-requerimientos ANTERIOR (la de main 727771d con «Ya
--     respondidos», o la que esté guardada en datos_privados/funciones-antes-de-desplegar/ antes de este cambio). Esa
--     función no lee la columna del 72, así que la columna puede quedarse.
--   · Esta reversa SOLO vacía config.avisos_req_ultimo_resumen (la fecha del último resumen), para que, si más adelante se
--     vuelve a instalar la función del resumen, el primero salga el primer día hábil en que corra y no se arrastre una fecha
--     vieja. El cambio queda en la auditoría (disparador del 52).
--   · NO quita la columna (exigiría órdenes de borrado que el conector de Supabase rechaza y la 3.0 y el backend la leen),
--     no toca req_avisos ni la tarea del 67, no cambia la casilla del aviso ni el correo de Control Interno.
--   · Para apagar el aviso por completo: deshacer_66.sql (también con el «sí» de Erika) o la casilla en Configuración.
-- =====================================================================
begin;

do $$
begin
  if (select count(*) from information_schema.columns
       where table_schema = 'public' and table_name = 'config' and column_name = 'avisos_req_ultimo_resumen') <> 1 then
    raise exception 'El script 72 no está instalado (falta config.avisos_req_ultimo_resumen). No se cambió nada.';
  end if;
end $$;

update public.config set avisos_req_ultimo_resumen = null where id = 1 and avisos_req_ultimo_resumen is not null;

commit;

-- Verificación (solo lectura): debe salir true
select (select avisos_req_ultimo_resumen from public.config where id = 1) is null as ultimo_resumen_vacio;
