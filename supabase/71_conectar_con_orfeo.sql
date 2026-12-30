-- =====================================================================
-- 71 · «Conectar con ORFEO»: el Super administrador o Control Interno PIDEN una revisión de los requerimientos abiertos
--      en ORFEO, y Control Interno también puede «Cerrar con ORFEO»
-- (pedido de Erika del 30-dic-2026; diseño en docs/backend/SCRIPT_71.md)
--
--   Antes: la revisión en ORFEO la pedía Erika en la conversación con el asistente y nadie más la veía. «Cerrar con
--          ORFEO» (70) era solo del Super administrador (70:195-196, :368-369).
--   Por qué así: la aplicación NO se conecta a ORFEO (no hay acceso oficial; la solicitud a DATIC está en
--          docs/datic/SOLICITUD_DATIC_CONSULTA_ORFEO.md). La revisión la hace el asistente (Claude) en el equipo de la
--          administradora, con su cuenta de ORFEO abierta en el navegador. La base solo guarda la SOLICITUD y su resultado.
--   Ahora:
--     A · Tabla NUEVA public.orfeo_solicitudes: quién pidió la revisión (cuenta, correo y rol), cuándo, su estado
--         (pendiente → en_curso → terminada o fallida), cuándo empezó y terminó, cuántos requerimientos se revisaron y
--         cuántos se cerraron, y una nota. RLS activo; la LEEN solo el Super administrador (con su código: current_rol(),
--         27) y Control Interno; NADIE la escribe directo por la API (sin permisos de escritura ni políticas de escritura):
--         solo por las funciones de abajo. Índice único parcial: a lo sumo UNA solicitud pendiente o en curso a la vez.
--         Auditoría encadenada (audit_trigger, 41) de cada alta y cada cambio de estado.
--     B · Función NUEVA public.solicitar_revision_orfeo() (security definer): con sesión de Super administrador (con su
--         código) o de Control Interno, deja una solicitud «pendiente». Si ya hay una pendiente o en curso, NO crea otra:
--         devuelve esa (con nueva = false). Otros roles, cuentas inactivas y sin sesión: rechazados. Ejecutable por
--         authenticated (regla del 55).
--     C · Funciones NUEVAS del asistente public.tomar_solicitud_orfeo() y public.terminar_solicitud_orfeo(id, revisados,
--         cerrados, nota, estado): SOLO sin usuario (SQL Editor o conector de Supabase, como postgres, o service_role; el
--         mismo criterio que cerrar_con_orfeo en el 70: auth.uid() nulo y rol distinto de authenticated y anon). Tomar pasa
--         la pendiente a «en_curso» (o devuelve la que ya está en curso, para retomar); terminar la deja «terminada» con
--         las cifras o «fallida» con una nota obligatoria. Sin permiso de ejecución para la app.
--     D · revisar_cierre_orfeo y cerrar_con_orfeo (70) se reponen IGUALES salvo el rol: además del Super administrador,
--         Control Interno. Mismo motivo obligatorio (10 a 1000 caracteres), mismas validaciones, todo o nada y la misma
--         auditoría (cierre_orfeo_por = quien cerró, con su correo).
--     E · Copia de seguridad: respaldo_lote (la del 66) admite también orfeo_solicitudes, como hicieron el 60 y el 66
--         (AD-43: toda tabla de la base va en la copia). Después del 71 se vuelve a desplegar la función respaldo
--         (supabase/functions/respaldo/index.ts), que ya la incluye; si la función se despliega antes, la copia sale con
--         el aviso «Copia SIN orfeo_solicitudes». Si respaldo_lote no es la del 66, la parte E no se hace y la
--         verificación final lo dice (copia_con_solicitudes en false).
--   Qué NO cambia: las columnas y la guarda del 70 (trg_req_z70_cierre_orfeo), cerrar_requerimiento (con PDF), las
--   políticas de requerimientos y los datos.
--   Si se vuelve a ejecutar el 70, se vuelve a ejecutar el 71 después (el 70 repone sus funciones solo para el Super
--   administrador).
--
-- Protección: revisa que existan requerimientos, audit_log, current_rol, hoy_colombia y audit_trigger; que
-- revisar_cierre_orfeo y cerrar_con_orfeo sean las del 70 o ya las de este script (huella del código sin comentarios ni
-- espacios), security definer y con search_path vacío; y que, si ya existe, orfeo_solicitudes sea la de este script. Si
-- algo no coincide, se detiene sin cambiar nada (una sola transacción). Se puede repetir. No cambia datos.
-- Requiere: 01 a 41 y el 70. Sin las palabras que el conector de Supabase rechaza.
-- Lectura previa: supabase/consultas/lectura_previa_71.sql. Reversa: supabase/consultas/deshacer_71.sql.
-- NO ejecutar en producción sin pasar antes por control-entes-prueba.
-- =====================================================================
begin;

-- 1. Protección --------------------------------------------------------------------------------------------------
do $$
declare
  f record;
  v_huella text;
begin
  if to_regclass('public.requerimientos') is null or to_regclass('public.audit_log') is null then
    raise exception 'Faltan las tablas del script 01. No se cambió nada.';
  end if;
  if to_regprocedure('public.current_rol()') is null or to_regprocedure('public.hoy_colombia()') is null
     or to_regprocedure('public.audit_trigger()') is null then
    raise exception 'Faltan funciones de los scripts 01, 22 o 27. No se cambió nada.';
  end if;
  for f in
    select * from (values
      ('public.revisar_cierre_orfeo(jsonb)', '154e18e4762152305f7d9caec2c93cae', 'ec69f07f27e6141fe4925620af305831'),
      ('public.cerrar_con_orfeo(jsonb,text)', '2fcd185e91a71a40f78a43236d351651', 'be155f4b424e5c1e9fecf86df18941a5')
    ) as x(firma, origen, nueva)
  loop
    if to_regprocedure(f.firma) is null then
      raise exception 'Falta % (script 70). Ejecute primero el 70. No se cambió nada.', f.firma;
    end if;
    select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g')) into v_huella
      from pg_proc where oid = to_regprocedure(f.firma);
    if v_huella not in (f.origen, f.nueva) then
      raise exception '% no es la del script 70 ni la de este (huella %). No se cambió nada.', f.firma, v_huella;
    end if;
    if not (select prosecdef from pg_proc where oid = to_regprocedure(f.firma))
       or (select proconfig from pg_proc where oid = to_regprocedure(f.firma)) is distinct from array['search_path=""'] then
      raise exception '% no tiene la seguridad o el search_path esperados. No se cambió nada.', f.firma;
    end if;
  end loop;
  if to_regclass('public.orfeo_solicitudes') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'orfeo_solicitudes'
             and (column_name, data_type) in (('id', 'bigint'), ('pedido_por', 'uuid'), ('pedido_por_email', 'text'),
                   ('rol', 'text'), ('pedido_at', 'timestamp with time zone'), ('estado', 'text'),
                   ('iniciada_at', 'timestamp with time zone'), ('terminada_at', 'timestamp with time zone'),
                   ('revisados', 'integer'), ('cerrados', 'integer'), ('nota', 'text'))) <> 11 then
    raise exception 'Ya existe una tabla public.orfeo_solicitudes que no es la de este script. No se cambió nada.';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
               and tgrelid = coalesce(to_regclass('public.orfeo_solicitudes'), 0)
               and tgfoid <> 'public.audit_trigger()'::regprocedure) then
    raise exception 'Ya existe un disparador trg_audit_orfeo_solicitudes que no es el de la auditoría. No se cambió nada.';
  end if;
end $$;

-- 2. A · la tabla de solicitudes ------------------------------------------------------------------------------------
create table if not exists public.orfeo_solicitudes (
  id               bigint generated always as identity primary key,
  pedido_por       uuid,
  pedido_por_email text not null default '',
  rol              text not null,
  pedido_at        timestamptz not null default now(),
  estado           text not null default 'pendiente',
  iniciada_at      timestamptz,
  terminada_at     timestamptz,
  revisados        integer,
  cerrados         integer,
  nota             text,
  constraint orfeo_solicitudes_estado_ok check (estado in ('pendiente', 'en_curso', 'terminada', 'fallida')),
  constraint orfeo_solicitudes_rol_ok check (rol in ('admin', 'control_interno')),
  constraint orfeo_solicitudes_cifras_ok check ((revisados is null or revisados >= 0) and (cerrados is null or cerrados >= 0)
                                                and (revisados is null or cerrados is null or cerrados <= revisados)),
  constraint orfeo_solicitudes_nota_ok check (nota is null or length(nota) <= 2000)
);
comment on table public.orfeo_solicitudes is 'Solicitudes de «Conectar con ORFEO» (script 71): las pide el Super administrador o Control Interno; las atiende el asistente con la cuenta de ORFEO abierta en el equipo de la administradora. La app no se conecta a ORFEO.';
create unique index if not exists orfeo_solicitudes_una_activa on public.orfeo_solicitudes ((true))
  where estado in ('pendiente', 'en_curso');
create index if not exists idx_orfeo_solicitudes_pedido on public.orfeo_solicitudes (pedido_at desc);
alter table public.orfeo_solicitudes enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes'
                   and policyname = 'orfeo_solicitudes_leer') then
    create policy orfeo_solicitudes_leer on public.orfeo_solicitudes for select to authenticated
      using ((select public.current_rol()) in ('admin', 'control_interno'));
  end if;
end $$;
revoke all on public.orfeo_solicitudes from public, anon, authenticated;
grant select on public.orfeo_solicitudes to authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
                   and tgrelid = 'public.orfeo_solicitudes'::regclass) then
    create trigger trg_audit_orfeo_solicitudes after insert or update or delete on public.orfeo_solicitudes
      for each row execute function public.audit_trigger();
  end if;
end $$;
alter table public.orfeo_solicitudes enable trigger trg_audit_orfeo_solicitudes;

-- 3. B · pedir la revisión (Super administrador con su código, o Control Interno) -----------------------------------
create or replace function public.solicitar_revision_orfeo()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_rol text;
  r     public.orfeo_solicitudes%rowtype;
begin
  if v_uid is null then
    raise exception 'Sin sesión';
  end if;
  v_rol := public.current_rol();
  if coalesce(v_rol, '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno piden la revisión de ORFEO.';
  end if;
  select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso') order by s.id limit 1;
  if found then
    return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', false);
  end if;
  begin
    insert into public.orfeo_solicitudes (pedido_por, pedido_por_email, rol)
    values (v_uid, coalesce((select u.email from auth.users u where u.id = v_uid), ''), v_rol)
    returning * into r;
  exception when unique_violation then
    -- Otra persona la pidió en el mismo instante: se devuelve la suya
    select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso') order by s.id limit 1;
    return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', false);
  end;
  return pg_catalog.to_jsonb(r) || pg_catalog.jsonb_build_object('nueva', true);
end $$;
revoke all on function public.solicitar_revision_orfeo() from public, anon, authenticated, service_role;
grant execute on function public.solicitar_revision_orfeo() to authenticated, service_role;

-- 4. C · el asistente toma la solicitud (solo sin usuario) ----------------------------------------------------------
create or replace function public.tomar_solicitud_orfeo()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.orfeo_solicitudes%rowtype;
begin
  if auth.uid() is not null or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    raise exception 'La solicitud de ORFEO la toma solo el asistente, sin usuario (SQL Editor o conector de Supabase).';
  end if;
  select * into r from public.orfeo_solicitudes s where s.estado in ('pendiente', 'en_curso')
   order by s.id limit 1 for update;
  if not found then
    return null;
  end if;
  if r.estado = 'pendiente' then
    update public.orfeo_solicitudes set estado = 'en_curso', iniciada_at = now() where id = r.id returning * into r;
  end if;
  return pg_catalog.to_jsonb(r);
end $$;
revoke all on function public.tomar_solicitud_orfeo() from public, anon, authenticated, service_role;
grant execute on function public.tomar_solicitud_orfeo() to service_role;

-- 5. C · el asistente termina la solicitud con el resultado (solo sin usuario) --------------------------------------
create or replace function public.terminar_solicitud_orfeo(p_id bigint, p_revisados integer, p_cerrados integer,
                                                           p_nota text, p_estado text default 'terminada')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r      public.orfeo_solicitudes%rowtype;
  v_nota text := nullif(pg_catalog.regexp_replace(coalesce(p_nota, ''),
    '^[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u001c-\u001f\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g'), '');
begin
  if auth.uid() is not null or coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') then
    raise exception 'La solicitud de ORFEO la termina solo el asistente, sin usuario (SQL Editor o conector de Supabase).';
  end if;
  if p_estado is null or p_estado not in ('terminada', 'fallida') then
    raise exception 'El estado final de la solicitud es «terminada» o «fallida».';
  end if;
  if p_estado = 'fallida' and pg_catalog.length(coalesce(v_nota, '')) < 10 then
    raise exception 'Si la revisión no se pudo hacer, escriba en la nota por qué (mínimo 10 caracteres).';
  end if;
  if pg_catalog.length(coalesce(v_nota, '')) > 2000 then
    raise exception 'La nota de la solicitud admite hasta 2000 caracteres.';
  end if;
  if p_estado = 'terminada' and (p_revisados is null or p_cerrados is null) then
    raise exception 'Indique cuántos requerimientos se revisaron y cuántos se cerraron.';
  end if;
  if coalesce(p_revisados, 0) < 0 or coalesce(p_cerrados, 0) < 0 or coalesce(p_cerrados, 0) > coalesce(p_revisados, p_cerrados, 0) then
    raise exception 'Las cifras de la revisión no son válidas (no negativas y cerrados no mayor que revisados).';
  end if;
  select * into r from public.orfeo_solicitudes s where s.id = p_id for update;
  if not found then
    raise exception 'No existe la solicitud de ORFEO %.', p_id;
  end if;
  if r.estado not in ('pendiente', 'en_curso') then
    raise exception 'La solicitud de ORFEO % ya está %.', p_id, r.estado;
  end if;
  update public.orfeo_solicitudes
     set estado = p_estado, iniciada_at = coalesce(iniciada_at, now()), terminada_at = now(),
         revisados = p_revisados, cerrados = p_cerrados, nota = v_nota
   where id = p_id
  returning * into r;
  return pg_catalog.to_jsonb(r);
end $$;
revoke all on function public.terminar_solicitud_orfeo(bigint, integer, integer, text, text) from public, anon, authenticated, service_role;
grant execute on function public.terminar_solicitud_orfeo(bigint, integer, integer, text, text) to service_role;

-- 6. D · revisar la lista de «Cerrar con ORFEO» (la del 70; ahora también Control Interno) --------------------------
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
  elsif coalesce(public.current_rol(), '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno cierran requerimientos con el radicado ORFEO.';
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

-- 7. D · cerrar con ORFEO (la del 70; ahora también Control Interno; con motivo; todo o nada) -----------------------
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
  elsif coalesce(public.current_rol(), '') not in ('admin', 'control_interno') then
    raise exception 'Solo el Super administrador (con su código de verificación) y Control Interno cierran requerimientos con el radicado ORFEO.';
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

-- 7b. E · la copia de seguridad incluye las solicitudes ----------------------------------------------------------
-- La misma respaldo_lote del 66 con «orfeo_solicitudes» en la lista (como hizo el 66 con req_avisos y el 60 con
-- pm_motivos). Mismos permisos (solo service_role); solo lee. Solo si respaldo_lote es la del 66 (o ya la de este
-- script). Si es otra, no se toca: el resto del 71 se instala, la verificación final marca copia_con_solicitudes en
-- false y la función respaldo deja el aviso «Copia SIN orfeo_solicitudes»; basta repetir el 71 después del 66.
-- Si se repite el 66 después del 71, el 66 se detiene (su guarda no reconoce esta respaldo_lote): no hace falta.
-- Después del 71 se vuelve a desplegar la función respaldo (supabase/functions/respaldo/index.ts), que ya la incluye.
do $do$
declare
  v_huella text := (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
                      from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)'));
begin
  if v_huella is null or v_huella not in ('d9db29a96e66d48459f09976265306a2', '251c35d9024b088c0a177980db190210') then
    raise notice 'respaldo_lote no es la del 66 ni la del 71 (huella %): no se cambia; orfeo_solicitudes queda fuera de la copia hasta repetir el 71 después del 66.', v_huella;
    return;
  end if;
  execute $fn$
create or replace function public.respaldo_lote(p_tabla text, p_orden text, p_desde integer, p_cantidad integer)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  -- Solo las tablas de la copia (las mismas de supabase/functions/respaldo/index.ts; lo exige tests/respaldo.test.cjs)
  if p_tabla <> all (array['config', 'entes', 'dependencias', 'profiles', 'directorio', 'requerimientos', 'alertas_log',
      'notificaciones', 'informes', 'accesos', 'historico_requerimientos', 'historico_cargas', 'tema_manual',
      'cruce_revision', 'cuentas_eventos', 'pm_planes', 'pm_hallazgos', 'pm_acciones', 'pm_avances', 'pm_traslados',
      'pm_prorrogas', 'archivo_documentos', 'pm_informes_avance', 'pm_avisos', 'descargas', 'pm_motivos',
      'req_avisos', 'orfeo_solicitudes', 'eventos_sistema', 'audit_log',
      'pm_restauraciones']) then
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
$fn$;
revoke all on function public.respaldo_lote(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.respaldo_lote(text, text, integer, integer) to service_role;
end $do$;

-- 8. Comprobación antes de confirmar ------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc where oid in ('public.solicitar_revision_orfeo()'::regprocedure,
                 'public.tomar_solicitud_orfeo()'::regprocedure,
                 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)'::regprocedure,
                 'public.revisar_cierre_orfeo(jsonb)'::regprocedure, 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)
               and not (prosecdef and proconfig = array['search_path=""'])) then
    raise exception 'Una función del 71 no quedó security definer con search_path vacío. Se deshace todo.';
  end if;
  if has_function_privilege('anon', 'public.solicitar_revision_orfeo()', 'execute')
     or has_function_privilege('authenticated', 'public.tomar_solicitud_orfeo()', 'execute')
     or has_function_privilege('anon', 'public.tomar_solicitud_orfeo()', 'execute')
     or has_function_privilege('authenticated', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
     or has_function_privilege('anon', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'insert')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'update')
     or has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'delete')
     or has_table_privilege('anon', 'public.orfeo_solicitudes', 'select') then
    raise exception 'Permisos inesperados en las solicitudes de ORFEO. Se deshace todo.';
  end if;
  if (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
        from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) = '251c35d9024b088c0a177980db190210'
     and (has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
          or has_function_privilege('anon', 'public.respaldo_lote(text, text, integer, integer)', 'execute')
          or not has_function_privilege('service_role', 'public.respaldo_lote(text, text, integer, integer)', 'execute')) then
    raise exception 'respaldo_lote quedó con permisos que no son los de la copia. Se deshace todo.';
  end if;
end $$;

commit;

-- =====================================================================
-- Verificación (solo lectura). Todas las columnas deben salir en true.
-- =====================================================================
select
  (select relrowsecurity from pg_class where oid = 'public.orfeo_solicitudes'::regclass)
    and exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes'
                  and policyname = 'orfeo_solicitudes_leer' and cmd = 'SELECT')
    and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'orfeo_solicitudes') = 1 as tabla_solicitudes,
  exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'orfeo_solicitudes'
            and indexname = 'orfeo_solicitudes_una_activa' and indexdef like '%UNIQUE%')                 as una_sola_activa,
  exists (select 1 from pg_trigger where tgname = 'trg_audit_orfeo_solicitudes'
            and tgrelid = 'public.orfeo_solicitudes'::regclass
            and tgfoid = 'public.audit_trigger()'::regprocedure and tgenabled in ('O', 'A'))              as auditoria_solicitudes,
  has_function_privilege('authenticated', 'public.solicitar_revision_orfeo()', 'execute')
    and not has_function_privilege('anon', 'public.solicitar_revision_orfeo()', 'execute')               as solicitar_para_la_app,
  not has_function_privilege('authenticated', 'public.tomar_solicitud_orfeo()', 'execute')
    and not has_function_privilege('authenticated', 'public.terminar_solicitud_orfeo(bigint,integer,integer,text,text)', 'execute')
    and has_function_privilege('service_role', 'public.tomar_solicitud_orfeo()', 'execute')              as asistente_sin_app,
  not has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'insert')
    and not has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'update')
    and has_table_privilege('authenticated', 'public.orfeo_solicitudes', 'select')                       as app_solo_lee,
  position('control_interno' in (select prosrc from pg_proc where oid = 'public.cerrar_con_orfeo(jsonb,text)'::regprocedure)) > 0
    and position('control_interno' in (select prosrc from pg_proc where oid = 'public.revisar_cierre_orfeo(jsonb)'::regprocedure)) > 0
    and has_function_privilege('authenticated', 'public.cerrar_con_orfeo(jsonb,text)', 'execute')        as cierre_orfeo_con_ci,
  exists (select 1 from pg_trigger where tgname = 'trg_req_z70_cierre_orfeo' and tgrelid = 'public.requerimientos'::regclass
            and tgenabled in ('O', 'A'))                                                               as guarda_del_70_sigue,
  (select md5(regexp_replace(regexp_replace(prosrc, '--[^' || chr(10) || ']*', '', 'g'), '\s+', '', 'g'))
     from pg_proc where oid = to_regprocedure('public.respaldo_lote(text, text, integer, integer)')) = '251c35d9024b088c0a177980db190210'
    and not has_function_privilege('authenticated', 'public.respaldo_lote(text, text, integer, integer)', 'execute') as copia_con_solicitudes;
