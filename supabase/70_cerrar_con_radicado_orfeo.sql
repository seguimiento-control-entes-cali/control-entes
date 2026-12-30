-- =====================================================================
-- 70 · Cerrar requerimientos con el NÚMERO DE RADICADO DE RESPUESTA de ORFEO, sin PDF: solo el Super administrador,
--      con MOTIVO escrito, uno o varios en un solo paso (todo o nada)
-- (decisión de Erika del 29-dic-2026: «necesito que sea sencillo»; diseño en docs/backend/SCRIPT_70.md)
--
--   Antes: un requerimiento solo se cerraba con cerrar_requerimiento (47:108-154), que exige el PDF de la respuesta
--          subido por la misma cuenta. Para cerrar decenas de requerimientos viejos que en ORFEO YA tienen radicado de
--          respuesta había que descargar y subir un PDF por cada uno.
--   Ahora:
--     A · Función NUEVA public.revisar_cierre_orfeo(lineas) (solo lee): para cada línea {entrada | id, salida, fecha}
--         busca el requerimiento ABIERTO (por su id o por el ORFEO de entrada: el 2.º campo de hist_key, 12:57-58, o
--         el radicado de uno registrado en la app) y dice si se puede cerrar o por qué no: no_encontrado, ya_cerrado,
--         ambiguo (más de un abierto con ese ORFEO de entrada), salida_mal_escrita (el radicado de respuesta debe tener
--         de 10 a 20 dígitos, la misma regla de requerimientos_cierre_ok, 01:112-116, y de cerrar_requerimiento,
--         47:127), salida_usada (ya está en otro requerimiento: regla única requerimientos_orfeo_unq, 01:109),
--         salida_repetida o repetido (dos líneas con la misma respuesta o el mismo requerimiento), fecha_invalida e
--         incompleta. Devuelve también radicado, ente, dependencia, asunto y vigencia para la vista previa.
--     B · Función NUEVA public.cerrar_con_orfeo(lineas, motivo): exige que TODAS las líneas estén «lista» (si una no lo
--         está, no cierra ninguna: una sola transacción) y cierra cada requerimiento con estado 'cerrado',
--         orfeo_salida = el radicado de respuesta, fecha_cierre = la fecha de la línea o, si no trae, hoy en Colombia
--         (hoy_colombia, 22) y SIN PDF (soporte_path y soporte_hash vacíos). Devuelve cuántos y cuáles cerró.
--         Las dos: security definer, search_path vacío, grant execute a authenticated (regla del 55). Exigen Super
--         administrador ACTIVO y con su código de verificación (current_rol() = 'admin', script 27). El motivo, de 10 a
--         1000 caracteres, se recorta quitando todo espacio en blanco de los lados (la misma lista del 65). Hasta 500
--         líneas por llamada. TAMBIÉN se pueden ejecutar SIN usuario (SQL Editor o conector de Supabase, como postgres o
--         service_role), igual que el 57: sin revisar el rol, pero con el mismo motivo obligatorio; la auditoría queda
--         como «sistema», cierre_orfeo_por vacío, cierre_orfeo_por_email = 'sistema' y un evento 'script-70' en
--         eventos_sistema con cuántos y cuáles cerró. Por la API sin usuario (authenticated o anon) se rechazan.
--     C · Columnas NUEVAS en requerimientos, nulas (los requerimientos de hoy no cambian): cierre_orfeo_motivo,
--         cierre_orfeo_por, cierre_orfeo_por_email y cierre_orfeo_at. Las llena la base al cerrar así. La auditoría
--         encadenada (audit_trigger del 41) guarda en el MISMO registro el antes y el después de cada dato que cambia
--         (estado, ORFEO de salida, fecha de cierre) y el motivo con quién lo escribió.
--     D · Disparador NUEVO trg_req_z70_cierre_orfeo (antes de insertar o actualizar): con usuario, esas cuatro columnas
--         solo cambian por la función (marca req.cerrar_orfeo durante su update). Al registrar uno nuevo quedan vacías
--         aunque la app mande otra cosa. Sin usuario (SQL Editor, tareas del servidor), igual que antes.
--     E · SIN RADICADO DE SALIDA (decisión de Erika del 30-dic-2026): un requerimiento respondido en ORFEO como ANEXO,
--         sin radicado de salida, se cierra en el mismo lote con salida = 'SIN_RADICADO' y una NOTA propia por línea
--         (obligatoria, de 10 a 1000 caracteres; p. ej. «Respondido en ORFEO como anexo, sin radicado de salida»). Queda
--         orfeo_salida NULO y la nota en la columna NUEVA cierre_orfeo_nota (y en la auditoría). No hace falta cambiar
--         la regla requerimientos_cierre_ok (01:112-116): con orfeo_salida nulo su comparación da NULL y PostgreSQL
--         acepta un CHECK que da NULL, así que NUNCA rechazó un cerrado sin radicado (hueco de la 01, comprobado en
--         PGlite). Para que ese hueco no quede abierto, la guarda del 70 (D) rechaza, para todos y también desde el SQL
--         Editor, dejar un requerimiento cerrado sin radicado de salida y sin nota. No borra ni quita nada: se puede
--         ejecutar con el conector.
--   La carga del Excel NO reabre ni pisa un requerimiento cerrado así: cargar_historico (58:93-108) solo retira los
--   ABIERTOS que el Excel ya no trae y sembrar_desde_historico (64) solo agrega los que no tienen hist_key en la app; uno
--   cerrado conserva su hist_key y su cierre (lo prueba tests/cerrar-con-orfeo-70.test.mjs).
--   Reabrir (63) funciona igual con uno cerrado así: deja vacíos estado, ORFEO y fecha; estas columnas quedan como la
--   última vez (como las de la reapertura, 63:28-29) y la auditoría guarda el resto.
--   Qué NO cambia: las políticas, cerrar_requerimiento (el cierre con PDF sigue igual para todos los roles), la guarda
--   del 39 (sigue rechazando toda escritura directa del cierre; la función la pasa con la marca req.interno, como
--   cerrar y reabrir), la del 62 y la del 63 (no se toca ninguno de sus datos), la vista v_requerimientos, la copia de
--   seguridad (requerimientos ya va completa) y los datos.
--
-- Protección: revisa que existan requerimientos, entes, dependencias y audit_log, current_rol, hoy_colombia, audit_trigger
-- con trg_audit_req activo y req_cierre_guard (la del 39, con la marca req.interno) con su disparador activo; que, si ya
-- existen, las columnas sean de este script y el disparador trg_req_z70_cierre_orfeo llame a la guarda de este script. Si
-- algo no coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Requiere: 01 a 39, con el 17 (va bien con o sin 24, 37, 62 y 63). Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_70.sql. Reversa: supabase/consultas/deshacer_70.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.audit_log') is null
     or to_regclass('public.entes') is null or to_regclass('public.dependencias') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regclass('public.eventos_sistema') is null then
    raise exception 'Falta la tabla eventos_sistema del script 17. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.hoy_colombia()') is null
     or to_regprocedure('public.audit_trigger()') is null or to_regprocedure('public.req_cierre_guard()') is null then
    raise exception 'Faltan funciones de los scripts 01, 22, 27 o 39. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La auditoría de requerimientos (trg_audit_req, script 01) no está activa. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
                   and tgfoid = 'public.req_cierre_guard()'::regprocedure and tgenabled in ('O', 'A')) then
    raise exception 'La guarda del cierre (trg_req_cierre_guard, script 39) no está activa. No se cambió nada.';
  end if;
  if position('req.interno' in (select prosrc from pg_proc where oid = 'public.req_cierre_guard()'::regprocedure)) = 0 then
    raise exception 'La guarda del cierre no es la del script 39 (no reconoce la marca req.interno). No se cambió nada.';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
                   and conname = 'requerimientos_orfeo_unq' and contype = 'u') then
    raise exception 'Falta la regla única del ORFEO de salida (requerimientos_orfeo_unq, script 01). No se cambió nada.';
  end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'requerimientos'
                and ((column_name = 'cierre_orfeo_motivo' and data_type <> 'text')
                  or (column_name = 'cierre_orfeo_por' and data_type <> 'uuid')
                  or (column_name = 'cierre_orfeo_por_email' and data_type <> 'text')
                  or (column_name = 'cierre_orfeo_at' and data_type <> 'timestamp with time zone')
                  or (column_name = 'cierre_orfeo_nota' and data_type <> 'text'))) then
    raise exception 'requerimientos ya tiene una columna del cierre con ORFEO con otro tipo. No se cambió nada.';
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.requerimientos'::regclass
                   and conname = 'requerimientos_cierre_ok' and contype = 'c') then
    raise exception 'Falta la regla del cierre (requerimientos_cierre_ok, script 01). No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
               and tgfoid <> coalesce(to_regprocedure('public.req_cierre_orfeo_guard()'), 0)) then
    raise exception 'Ya existe un disparador trg_req_z70_cierre_orfeo que no es el de este script. No se cambió nada.';
  end if;
end $$;

-- 2. C · columnas del cierre con ORFEO (nulas: los requerimientos de hoy no cambian) --------------------------------
alter table public.requerimientos add column if not exists cierre_orfeo_motivo text;
alter table public.requerimientos add column if not exists cierre_orfeo_por uuid;
alter table public.requerimientos add column if not exists cierre_orfeo_por_email text;
alter table public.requerimientos add column if not exists cierre_orfeo_at timestamptz;
alter table public.requerimientos add column if not exists cierre_orfeo_nota text;
comment on column public.requerimientos.cierre_orfeo_nota is 'Nota propia de la línea en «Cerrar con ORFEO»; obligatoria si se cerró SIN radicado de salida (respondido como anexo; script 70).';
comment on column public.requerimientos.cierre_orfeo_motivo is 'Por qué se cerró con el radicado ORFEO de respuesta y sin PDF (obligatorio; script 70). Las anteriores quedan en la auditoría.';
comment on column public.requerimientos.cierre_orfeo_por is 'Quién lo cerró con el radicado ORFEO de respuesta, sin PDF (lo anota la base; script 70).';
comment on column public.requerimientos.cierre_orfeo_at is 'Cuándo se cerró con el radicado ORFEO de respuesta, sin PDF (lo anota la base; script 70).';

-- 3. D · guarda: las columnas del cierre con ORFEO solo cambian por la función (NO la llama nadie a mano) ----------
create or replace function public.req_cierre_orfeo_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- E · para TODOS (también el SQL Editor): un cerrado sin radicado de salida lleva nota (tapa el hueco de la regla 01)
  if new.estado = 'cerrado' and new.orfeo_salida is null
     and pg_catalog.length(pg_catalog.btrim(coalesce(new.cierre_orfeo_nota, ''))) = 0 then
    raise exception 'Un requerimiento cerrado sin radicado ORFEO de salida debe tener la nota del cierre (respondido como anexo). No se guardó.';
  end if;
  if auth.uid() is null or coalesce(current_setting('req.cerrar_orfeo', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.cierre_orfeo_motivo := null;
    new.cierre_orfeo_por := null;
    new.cierre_orfeo_por_email := null;
    new.cierre_orfeo_at := null;
    new.cierre_orfeo_nota := null;
    return new;
  end if;
  if (new.cierre_orfeo_motivo, new.cierre_orfeo_por, new.cierre_orfeo_por_email, new.cierre_orfeo_at, new.cierre_orfeo_nota)
     is distinct from
     (old.cierre_orfeo_motivo, old.cierre_orfeo_por, old.cierre_orfeo_por_email, old.cierre_orfeo_at, old.cierre_orfeo_nota) then
    raise exception 'Un requerimiento se cierra sin PDF solo con «Cerrar con ORFEO», que exige el motivo. Si la pantalla no lo ofrece, recargue la aplicación.';
  end if;
  return new;
end $$;
revoke all on function public.req_cierre_orfeo_guard() from public, anon, authenticated, service_role;
grant execute on function public.req_cierre_orfeo_guard() to service_role;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass) then
    create trigger trg_req_z70_cierre_orfeo before insert or update on public.requerimientos
      for each row execute function public.req_cierre_orfeo_guard();
  end if;
end $$;
alter table public.requerimientos enable trigger trg_req_z70_cierre_orfeo;

-- 4. A · revisar la lista (solo lee; Super administrador) ---------------------------------------------------------
create or replace function public.revisar_cierre_orfeo(p_lineas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hoy      date;
  v_lineas   jsonb := '[]'::jsonb;
  v_ids      uuid[] := '{}';
  v_salidas  text[] := '{}';
  v_validas  int := 0;
  v_sin_rad  int := 0;
  v_nota     text;
  v_sin      boolean;
  e          jsonb;
  i          int;
  v_ent      text;
  v_idtxt    text;
  v_sal      text;
  v_ftxt     text;
  v_fecha    date;
  v_estado   text;
  v_detalle  text;
  v_total    int;
  v_abiertos int;
  r          public.requerimientos%rowtype;
  v_ente     text;
  v_dep      text;
begin
  -- Sin usuario (SQL Editor o conector, como postgres o service_role; script 57): se permite. Con el rol de la API
  -- (authenticated o anon) y sin usuario, no.
  if auth.uid() is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador cierra requerimientos con el radicado ORFEO (con su código de verificación).';
  end if;
  if p_lineas is null or pg_catalog.jsonb_typeof(p_lineas) <> 'array' or pg_catalog.jsonb_array_length(p_lineas) = 0 then
    raise exception 'Pegue al menos una línea con el ORFEO de entrada y el radicado de respuesta.';
  end if;
  if pg_catalog.jsonb_array_length(p_lineas) > 200 then
    raise exception 'Se pueden cerrar hasta 200 requerimientos por vez.';
  end if;
  v_hoy := public.hoy_colombia();

  for e, i in select x.v, x.n::int from pg_catalog.jsonb_array_elements(p_lineas) with ordinality as x(v, n) loop
    v_estado := 'lista';
    v_detalle := '';
    r := null;
    v_ente := null;
    v_dep := null;
    v_fecha := null;
    if pg_catalog.jsonb_typeof(e) is distinct from 'object' then
      e := '{}'::jsonb;
    end if;
    v_ent := pg_catalog.btrim(coalesce(e ->> 'entrada', ''));
    v_idtxt := pg_catalog.btrim(coalesce(e ->> 'id', ''));
    v_sal := pg_catalog.btrim(coalesce(e ->> 'salida', ''));
    v_ftxt := pg_catalog.btrim(coalesce(e ->> 'fecha', ''));
    v_nota := pg_catalog.regexp_replace(coalesce(e ->> 'nota', ''), '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
    -- Respondido como anexo, sin radicado de salida (E): salida = 'SIN_RADICADO' y nota obligatoria
    v_sin := pg_catalog.upper(v_sal) = 'SIN_RADICADO';

    -- El requerimiento: por su id o por el ORFEO de entrada
    if v_idtxt <> '' then
      if v_idtxt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        v_estado := 'no_encontrado';
        v_detalle := 'No existe el requerimiento.';
      else
        select * into r from public.requerimientos q where q.id = v_idtxt::uuid;
        if not found then
          v_estado := 'no_encontrado';
          v_detalle := 'No existe el requerimiento.';
        elsif r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    elsif v_ent = '' or v_sal = '' then
      v_estado := 'incompleta';
      v_detalle := 'Falta el ORFEO de entrada o el radicado de respuesta.';
    else
      -- El 2.º campo de hist_key puede traer DOS ORFEO de entrada separados por « - » (p. ej. «<orfeo1> - <orfeo2>»):
      -- se compara con cada uno, no con el campo entero. Si el ORFEO está en más de un abierto, la línea es «ambiguo».
      select count(*), count(*) filter (where q.estado = 'abierto') into v_total, v_abiertos
        from public.requerimientos q
       where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
          or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent));
      if v_total = 0 then
        v_estado := 'no_encontrado';
        v_detalle := 'No hay ningún requerimiento con el ORFEO de entrada ' || v_ent || '.';
      elsif v_abiertos > 1 then
        v_estado := 'ambiguo';
        v_detalle := 'Hay ' || v_abiertos || ' requerimientos abiertos con ese ORFEO de entrada: ciérrelos uno por uno desde su detalle.';
      else
        select * into r from public.requerimientos q
         where (q.hist_key is not null and exists (
                select 1 from pg_catalog.unnest(pg_catalog.regexp_split_to_array(pg_catalog.split_part(q.hist_key, '|', 2), '\s+-\s+')) o(n)
                 where pg_catalog.btrim(o.n) = v_ent))
            or (q.hist_key is null and q.radicado = pg_catalog.upper(v_ent))
         order by (q.estado = 'abierto') desc, q.fecha_cierre desc nulls last
         limit 1;
        if r.estado <> 'abierto' then
          v_estado := 'ya_cerrado';
          v_detalle := 'Ya está cerrado con el radicado ' || coalesce(r.orfeo_salida, '') || '.';
        end if;
      end if;
    end if;

    if r.id is not null then
      select x.nombre into v_ente from public.entes x where x.id = r.ente_id;
      select x.nombre into v_dep from public.dependencias x where x.id = r.dependencia_id;
    end if;

    -- El radicado de respuesta y la fecha
    if v_estado = 'lista' then
      if v_sal = '' then
        v_estado := 'incompleta';
        v_detalle := 'Falta el radicado de respuesta.';
      elsif not v_sin and v_sal !~ '^[0-9]{10,20}$' then
        v_estado := 'salida_mal_escrita';
        v_detalle := 'El radicado de respuesta debe tener entre 10 y 20 dígitos, sin letras ni espacios (o SIN_RADICADO con una nota).';
      elsif v_sin and pg_catalog.length(v_nota) < 10 then
        v_estado := 'nota_faltante';
        v_detalle := 'Sin radicado de salida hace falta una nota de la línea (mínimo 10 caracteres), p. ej. «Respondido en ORFEO como anexo».';
      elsif pg_catalog.length(v_nota) > 1000 then
        v_estado := 'nota_faltante';
        v_detalle := 'La nota de la línea admite hasta 1000 caracteres.';
      elsif r.id = any (v_ids) then
        v_estado := 'repetido';
        v_detalle := 'Este requerimiento ya está en otra línea de la lista.';
      elsif not v_sin and v_sal = any (v_salidas) then
        v_estado := 'salida_repetida';
        v_detalle := 'Ese radicado de respuesta ya está en otra línea de la lista.';
      elsif not v_sin and exists (select 1 from public.requerimientos q where q.orfeo_salida = v_sal and q.id <> r.id) then
        v_estado := 'salida_usada';
        v_detalle := 'Ese radicado de respuesta ya cerró otro requerimiento.';
      elsif v_ftxt <> '' then
        if v_ftxt !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
          v_estado := 'fecha_invalida';
          v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
        else
          begin
            v_fecha := v_ftxt::date;
          exception when others then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta debe ser una fecha válida (AAAA-MM-DD).';
          end;
          if v_estado = 'lista' and v_fecha > v_hoy then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser futura.';
          elsif v_estado = 'lista' and v_fecha < r.fecha_radicacion then
            v_estado := 'fecha_invalida';
            v_detalle := 'La fecha de respuesta no puede ser anterior a la de recibo.';
          end if;
        end if;
      elsif v_hoy < r.fecha_radicacion then
        v_estado := 'fecha_invalida';
        v_detalle := 'La fecha de recibo es posterior a hoy: escriba la fecha de respuesta.';
      end if;
    end if;

    if v_estado = 'lista' then
      v_validas := v_validas + 1;
      v_ids := v_ids || r.id;
      if v_sin then
        v_sin_rad := v_sin_rad + 1;
      else
        v_salidas := v_salidas || v_sal;
      end if;
    end if;
    v_lineas := v_lineas || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', i, 'entrada', v_ent, 'salida', case when v_sin then null else v_sal end, 'sin_radicado', v_sin,
      'nota', nullif(v_nota, ''), 'fecha', coalesce(v_fecha, case when v_estado = 'lista' then v_hoy end),
      'estado', v_estado, 'detalle', v_detalle, 'id', r.id, 'radicado', r.radicado, 'vigencia', r.vigencia,
      'ente', v_ente, 'dependencia', v_dep, 'asunto', r.asunto));
  end loop;

  return pg_catalog.jsonb_build_object('revisadas', pg_catalog.jsonb_array_length(p_lineas), 'validas', v_validas,
                                       'sin_radicado', v_sin_rad, 'hoy', v_hoy, 'lineas', v_lineas);
end $$;
revoke all on function public.revisar_cierre_orfeo(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.revisar_cierre_orfeo(jsonb) to authenticated, service_role;

-- 5. B · cerrar con ORFEO (Super administrador, con motivo; todo o nada) ------------------------------------------
create or replace function public.cerrar_con_orfeo(p_lineas jsonb, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := auth.uid();
  v_motivo text := pg_catalog.regexp_replace(coalesce(p_motivo, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g');
  v_email  text;
  v_rev    jsonb;
  l        jsonb;
  v_estado text;
  v_n      int := 0;
  v_sin    int := 0;
  v_out    jsonb := '[]'::jsonb;
begin
  -- Sin usuario: como en revisar_cierre_orfeo (SQL Editor o conector sí; la API sin usuario no). La auditoría lo anota
  -- como «sistema» (audit_trigger, 41) y queda un evento 'script-70' en eventos_sistema con lo que se cerró.
  if v_uid is null then
    if coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
      raise exception 'Sin sesión';
    end if;
  elsif public.current_rol() is distinct from 'admin' then
    raise exception 'Solo el Super administrador cierra requerimientos con el radicado ORFEO (con su código de verificación).';
  end if;
  if length(v_motivo) < 10 then
    raise exception 'Escriba el motivo del cierre con ORFEO (mínimo 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'El motivo del cierre con ORFEO admite hasta 1000 caracteres.';
  end if;
  v_rev := public.revisar_cierre_orfeo(p_lineas);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    if l ->> 'estado' <> 'lista' then
      raise exception 'Línea % (%): %. No se cerró ninguno.', l ->> 'linea',
        coalesce(nullif(l ->> 'entrada', ''), l ->> 'radicado', 'sin ORFEO'), pg_catalog.rtrim(l ->> 'detalle', '.');
    end if;
  end loop;
  v_email := case when v_uid is null then 'sistema' else coalesce((select u.email from auth.users u where u.id = v_uid), '') end;

  perform set_config('req.interno', '1', true);
  perform set_config('req.cerrar_orfeo', '1', true);
  for l in select x from pg_catalog.jsonb_array_elements(v_rev -> 'lineas') as x loop
    -- Se vuelve a mirar con el candado de la fila: otra sesión pudo cerrarlo entre la revisión y aquí
    select q.estado into v_estado from public.requerimientos q where q.id = (l ->> 'id')::uuid for update;
    if v_estado is distinct from 'abierto' then
      raise exception 'Línea % (%): otra persona acaba de cerrarlo. No se cerró ninguno.', l ->> 'linea', l ->> 'radicado';
    end if;
    begin
      update public.requerimientos
         set estado = 'cerrado', orfeo_salida = l ->> 'salida', fecha_cierre = (l ->> 'fecha')::date,
             cierre_orfeo_nota = l ->> 'nota',
             soporte_path = null, soporte_hash = null,
             cierre_orfeo_motivo = v_motivo, cierre_orfeo_por = v_uid, cierre_orfeo_por_email = v_email,
             cierre_orfeo_at = now()
       where id = (l ->> 'id')::uuid;
    exception when unique_violation then
      raise exception 'Línea %: el radicado ORFEO % ya fue registrado en otro requerimiento. No se cerró ninguno.',
        l ->> 'linea', l ->> 'salida';
    end;
    v_n := v_n + 1;
    if (l ->> 'sin_radicado')::boolean then
      v_sin := v_sin + 1;
    end if;
    v_out := v_out || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'linea', (l ->> 'linea')::int, 'id', l ->> 'id', 'radicado', l ->> 'radicado', 'entrada', l ->> 'entrada',
      'salida', l ->> 'salida', 'sin_radicado', (l ->> 'sin_radicado')::boolean, 'nota', l ->> 'nota', 'fecha', l ->> 'fecha'));
  end loop;
  perform set_config('req.interno', '', true);
  perform set_config('req.cerrar_orfeo', '', true);
  if v_uid is null then
    insert into public.eventos_sistema (origen, nivel, mensaje, detalle, usuario)
    values ('script-70', 'info', 'Cerrados ' || v_n || ' requerimiento(s) con ORFEO, sin PDF (' || v_sin || ' sin radicado de salida)',
            pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'motivo', v_motivo, 'requerimientos', v_out), 'sistema');
  end if;
  return pg_catalog.jsonb_build_object('cerrados', v_n, 'sin_radicado', v_sin, 'requerimientos', v_out);
end $$;
revoke all on function public.cerrar_con_orfeo(jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.cerrar_con_orfeo(jsonb, text) to authenticated, service_role;

-- 6. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""'])
     or not exists (select 1 from pg_proc where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure
                   and prosecdef and proconfig = array['search_path=""']) then
    raise exception 'cerrar_con_orfeo o revisar_cierre_orfeo no quedaron security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
     or has_function_privilege('anon', 'public.revisar_cierre_orfeo(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.req_cierre_orfeo_guard()', 'execute') then
    raise exception 'Permisos de ejecución inesperados. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'requerimientos'
      and column_name in ('cierre_orfeo_motivo', 'cierre_orfeo_por', 'cierre_orfeo_por_email', 'cierre_orfeo_at',
                          'cierre_orfeo_nota')) = 5                       as columnas_cierre_orfeo,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)
    and has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')
    and not has_function_privilege('anon', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')                as funcion_cerrar,
  (select prosecdef and proconfig = array['search_path=""'] from pg_proc
    where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure)
    and has_function_privilege('authenticated', 'public.revisar_cierre_orfeo(jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.revisar_cierre_orfeo(jsonb)', 'execute')                 as funcion_revisar,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
            and tgfoid = 'public.req_cierre_orfeo_guard()'::regprocedure and tgenabled in ('O', 'A'))        as guarda_activa,
  (select not prosecdef and proconfig = array['search_path=""'] from pg_proc where oid = 'public.req_cierre_orfeo_guard()'::regprocedure)
    and not has_function_privilege('authenticated', 'public.req_cierre_orfeo_guard()', 'execute')         as guarda_sin_execute,
  exists (select 1 from pg_trigger where tgname = 'trg_req_cierre_guard' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and exists (select 1 from pg_trigger where tgname = 'trg_audit_req' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))
    and has_function_privilege('authenticated', 'public.cerrar_requerimiento(uuid,text,date,text,text)', 'execute')
                                                                                                         as cierre_y_auditoria_siguen;
