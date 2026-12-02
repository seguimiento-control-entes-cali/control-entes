-- =====================================================================
-- 32 · Llaves foráneas por pasos compatibles · PASO 1: columnas con el id, llenado inicial y disparadores
-- (hoja de ruta del 1-dic-2026, Fase 1, bloque B: pasos 1, 2 y 3; ver docs/HOJA_DE_RUTA_README.md y P20 a P22
--  en docs/LEY_1581_README.md).
--
-- Hoy el histórico, el directorio, las notificaciones y los informes guardan el NOMBRE de la dependencia (y el
-- histórico también el del ente) como texto. Una llave foránea haría que la base rechace un nombre que no existe
-- y que el nombre se corrija en un solo lugar (Ley 1581, art. 4 d y art. 8 b). Pero la app publicada (2.x en la
-- raíz y 3.0 en /v3/) sigue escribiendo SOLO el texto. Por eso este paso NO quita ni cambia el texto:
--   1. Agrega columnas con el id, VACÍAS y OPCIONALES (sin llave todavía; la llave es el script 33):
--        historico_requerimientos.dependencia_id y .ente_id · directorio.dependencia_id ·
--        notificaciones.dependencia_id · informes.dependencia_id (vacío = «todas las dependencias»).
--   2. Las llena emparejando el texto con los catálogos. Lo que no empareje queda en null (no es un error:
--      una fila con null no viola la llave). Para ver la lista de lo que no empareja, ejecutar de nuevo
--      supabase/consultas/medir_p20_nombres.sql.
--   3. Un disparador por tabla rellena el id cuando la app inserta o cambia el texto (la app no se entera).
--      Reglas: al insertar, si no viene id se calcula desde el texto; al actualizar, si el texto cambió y nadie
--      tocó el id, se recalcula; si alguien (la app nueva) escribe el id, se respeta y la llave lo vigila.
-- Cómo se empareja (funciones dependencia_id_de y ente_id_de): primero el nombre exacto; si no, por el nombre
-- normalizado de org_key() (sin tildes, minúsculas, sin paréntesis ni signos; 06_directorio_validaciones.sql:16-20),
-- solo si hay una única pareja. Es lo mismo que busca org_oficial() (06:24-29: nombre del histórico o de
-- dependencias con la misma org_key) y luego ubicar esa dependencia, sin recorrer el histórico en cada fila.
--
-- Qué NO hace: no toca el texto, ni los permisos (RLS) ni las políticas; no toca audit_log, requerimientos.hist_key,
-- tema_manual.row_key ni cruce_revision.clave; no apunta al id del histórico.
-- Auditoría: el llenado del directorio queda en la cadena (disparador trg_audit_dir). Las notificaciones y los
-- informes solo se auditan al insertar (04:56 y 05:42), así que su llenado no genera filas de auditoría; las filas
-- de auditoría ya escritas no se tocan y la cadena sigue íntegra. El histórico no se audita.
-- El llenado del directorio apaga unos instantes trg_dir_validar para no revalidar ni cambiar updated_at (solo se
-- agrega el id). Si algo falla, PostgreSQL deshace todo el bloque (también el apagado), así que la validación no
-- queda apagada; mientras dura, las demás sesiones no pueden escribir en el directorio (candado de la tabla).
-- Requiere: scripts 01 a 31. Se puede ejecutar más de una vez. No cambia el texto de ningún dato existente.
-- =====================================================================

-- 1. Columnas nuevas (vacías y opcionales, sin llave todavía) ------------------------------------------------
alter table public.historico_requerimientos add column if not exists dependencia_id bigint;
alter table public.historico_requerimientos add column if not exists ente_id bigint;
alter table public.directorio               add column if not exists dependencia_id bigint;
alter table public.notificaciones           add column if not exists dependencia_id bigint;
alter table public.informes                 add column if not exists dependencia_id bigint;

-- 2. Funciones de emparejamiento ----------------------------------------------------------------------------
-- Devuelven el id del catálogo o null si no hay pareja (o si hay más de una por el nombre normalizado).
create or replace function public.dependencia_id_de(t text)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare
  v_id bigint;
  v_k  text;
begin
  if length(trim(coalesce(t, ''))) = 0 then return null; end if;
  select d.id into v_id from public.dependencias d where d.nombre = t;          -- exacto (nombre es único)
  if v_id is not null then return v_id; end if;
  v_k := public.org_key(t);
  if v_k = '' then return null; end if;
  select min(d.id) into v_id from public.dependencias d where public.org_key(d.nombre) = v_k
   having count(*) = 1;                                                         -- sin pareja o con varias: null
  return v_id;
end $$;

create or replace function public.ente_id_de(t text)
returns bigint language plpgsql stable security definer set search_path = public as $$
declare
  v_id bigint;
  v_k  text;
begin
  if length(trim(coalesce(t, ''))) = 0 then return null; end if;
  select e.id into v_id from public.entes e where e.nombre = t;
  if v_id is not null then return v_id; end if;
  v_k := public.org_key(t);
  if v_k = '' then return null; end if;
  select min(e.id) into v_id from public.entes e where public.org_key(e.nombre) = v_k
   having count(*) = 1;
  return v_id;
end $$;

-- 3. Disparadores que rellenan el id desde el texto -----------------------------------------------------------
-- Histórico: organismo -> dependencia_id y ente -> ente_id
create or replace function public.hist_ids_desde_texto()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.organismo); end if;
    if new.ente_id is null then new.ente_id := public.ente_id_de(new.ente); end if;
  else
    if new.organismo is distinct from old.organismo and new.dependencia_id is not distinct from old.dependencia_id then
      new.dependencia_id := public.dependencia_id_de(new.organismo);   -- cambió el texto y nadie tocó el id
    elsif new.dependencia_id is null then
      new.dependencia_id := public.dependencia_id_de(new.organismo);
    end if;
    if new.ente is distinct from old.ente and new.ente_id is not distinct from old.ente_id then
      new.ente_id := public.ente_id_de(new.ente);
    elsif new.ente_id is null then
      new.ente_id := public.ente_id_de(new.ente);
    end if;
  end if;
  return new;
end $$;

-- Directorio y notificaciones: organismo -> dependencia_id
create or replace function public.dependencia_desde_organismo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.organismo); end if;
  elsif new.organismo is distinct from old.organismo and new.dependencia_id is not distinct from old.dependencia_id then
    new.dependencia_id := public.dependencia_id_de(new.organismo);     -- cambió el texto y nadie tocó el id
  elsif new.dependencia_id is null then
    new.dependencia_id := public.dependencia_id_de(new.organismo);
  end if;
  return new;
end $$;

-- Informes: alcance -> dependencia_id ('Todas las dependencias' no tiene pareja: queda vacío, que significa «todas»)
create or replace function public.informe_dependencia_desde_alcance()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.dependencia_id is null then new.dependencia_id := public.dependencia_id_de(new.alcance); end if;
  elsif new.alcance is distinct from old.alcance and new.dependencia_id is not distinct from old.dependencia_id then
    new.dependencia_id := public.dependencia_id_de(new.alcance);
  elsif new.dependencia_id is null then
    new.dependencia_id := public.dependencia_id_de(new.alcance);
  end if;
  return new;
end $$;

-- Estas funciones solo las usan los disparadores: nadie las llama desde la API (Supabase da ejecución a anon y
-- authenticated por defecto en las funciones nuevas; se quita, como en el script 26)
revoke execute on function public.dependencia_id_de(text), public.ente_id_de(text), public.hist_ids_desde_texto(),
  public.dependencia_desde_organismo(), public.informe_dependencia_desde_alcance() from public, anon, authenticated;

drop trigger if exists trg_hist_ids on public.historico_requerimientos;
create trigger trg_hist_ids before insert or update on public.historico_requerimientos
  for each row execute function public.hist_ids_desde_texto();
drop trigger if exists trg_dir_ids on public.directorio;
create trigger trg_dir_ids before insert or update on public.directorio
  for each row execute function public.dependencia_desde_organismo();
drop trigger if exists trg_notif_ids on public.notificaciones;
create trigger trg_notif_ids before insert or update on public.notificaciones
  for each row execute function public.dependencia_desde_organismo();
drop trigger if exists trg_informes_ids on public.informes;
create trigger trg_informes_ids before insert or update on public.informes
  for each row execute function public.informe_dependencia_desde_alcance();

-- 4. Llenado inicial: solo donde hay pareja; el resto queda en null ------------------------------------------
update public.historico_requerimientos h
   set dependencia_id = coalesce(h.dependencia_id, public.dependencia_id_de(h.organismo)),
       ente_id        = coalesce(h.ente_id, public.ente_id_de(h.ente))
 where (h.dependencia_id is null and public.dependencia_id_de(h.organismo) is not null)
    or (h.ente_id is null and public.ente_id_de(h.ente) is not null);

-- Directorio: sin revalidar ni cambiar updated_at (la validación de 07_correo_institucional.sql:44 pone updated_at en now() en cada update)
do $$
begin
  alter table public.directorio disable trigger trg_dir_validar;
  update public.directorio d
     set dependencia_id = public.dependencia_id_de(d.organismo)
   where d.dependencia_id is null and public.dependencia_id_de(d.organismo) is not null;
  alter table public.directorio enable trigger trg_dir_validar;
end $$;

update public.notificaciones n
   set dependencia_id = public.dependencia_id_de(n.organismo)
 where n.dependencia_id is null and public.dependencia_id_de(n.organismo) is not null;

update public.informes i
   set dependencia_id = public.dependencia_id_de(i.alcance)
 where i.dependencia_id is null and public.dependencia_id_de(i.alcance) is not null;

-- 5. Verificación -------------------------------------------------------------------------------------------
-- Las primeras cuatro columnas deben salir en true. Las de «sin_pareja» son INFORMATIVAS (cuántas filas quedaron
-- con el id vacío porque su texto no empareja con el catálogo; no es un error y no impide el script 33).
-- Para ver cuáles son: supabase/consultas/medir_p20_nombres.sql
select
  (select count(*) from information_schema.columns where table_schema = 'public' and is_nullable = 'YES'
     and (table_name, column_name) in (('historico_requerimientos', 'dependencia_id'), ('historico_requerimientos', 'ente_id'),
          ('directorio', 'dependencia_id'), ('notificaciones', 'dependencia_id'), ('informes', 'dependencia_id'))) = 5
                                                                                  as columnas_opcionales,
  (select count(*) from pg_trigger where not tgisinternal
     and tgname in ('trg_hist_ids', 'trg_dir_ids', 'trg_notif_ids', 'trg_informes_ids')) = 4
                                                                                  as disparadores_instalados,
  (select tgenabled = 'O' from pg_trigger where tgname = 'trg_dir_validar' and tgrelid = 'public.directorio'::regclass)
                                                                                  as validacion_directorio_encendida,
  not (has_function_privilege('anon', 'public.dependencia_id_de(text)', 'execute')
       or has_function_privilege('authenticated', 'public.dependencia_id_de(text)', 'execute')
       or has_function_privilege('anon', 'public.ente_id_de(text)', 'execute')
       or has_function_privilege('authenticated', 'public.ente_id_de(text)', 'execute'))
                                                                                  as funciones_cerradas,
  (select count(*) from public.historico_requerimientos where dependencia_id is null)  as hist_organismo_sin_pareja,
  (select count(*) from public.historico_requerimientos where ente_id is null and coalesce(ente, '') <> '') as hist_ente_sin_pareja,
  (select count(*) from public.directorio where dependencia_id is null)                as directorio_sin_pareja,
  (select count(*) from public.notificaciones where dependencia_id is null)            as notificaciones_sin_pareja,
  (select count(*) from public.informes where dependencia_id is null and alcance <> 'Todas las dependencias')
                                                                                  as informes_sin_pareja;
