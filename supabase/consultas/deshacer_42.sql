-- =====================================================================
-- REVERSA del script 42 (cifrado del celular en modo compatible). SOLO si algo sale mal después de aplicarlo (por ejemplo,
-- si guardar un celular falla porque el secreto ce_clave_celular de Vault se borró o cambió). Requiere la aprobación expresa
-- de Erika antes de ejecutarlo en producción.
-- Qué hace: apaga los tres disparadores (trg_dir_zcelular, trg_notif_zcelular, trg_deps_zcelular) y deja vacías las columnas
-- telefono_cifrado y telefono_huella (así telefono_de usa la columna «telefono», que nunca se tocó, y no devuelve números
-- viejos). Nada más cambia: la columna «telefono», las funciones, el índice único de la huella (sin datos) y la protección
-- de la auditoría se quedan. Las columnas y funciones no se borran (el conector de Supabase rechaza la orden de borrar; si
-- algún día se necesita, se hace aparte con aprobación). Volver a ejecutar el 42 lo deja todo como antes (enciende los
-- disparadores y vuelve a llenar).
-- Guardia: si falta alguno de los tres disparadores, se detiene SIN cambiar nada. Se puede ejecutar más de una vez.
-- El llenado deja filas en la auditoría (con el cifrado y la huella ocultos), igual que el del 42.
-- Al final, la verificación: todo debe salir en true.
-- =====================================================================
begin;

do $$
begin
  if (select count(*) from pg_trigger
       where tgname in ('trg_dir_zcelular', 'trg_notif_zcelular', 'trg_deps_zcelular') and not tgisinternal) <> 3 then
    raise exception 'No están los tres disparadores del script 42: no se aplica la reversa. No se cambió nada.';
  end if;
end $$;

lock table public.directorio, public.notificaciones, public.dependencias in share row exclusive mode;

alter table public.directorio     disable trigger trg_dir_zcelular;
alter table public.notificaciones disable trigger trg_notif_zcelular;
alter table public.dependencias   disable trigger trg_deps_zcelular;

-- sin revalidar ni cambiar updated_at del directorio (igual que el 32 y el 42)
alter table public.directorio disable trigger trg_dir_validar;
update public.directorio set telefono_cifrado = null, telefono_huella = null where telefono_cifrado is not null or telefono_huella is not null;
alter table public.directorio enable trigger trg_dir_validar;
update public.dependencias set telefono_cifrado = null, telefono_huella = null where telefono_cifrado is not null or telefono_huella is not null;
update public.notificaciones set telefono_cifrado = null, telefono_huella = null where telefono_cifrado is not null or telefono_huella is not null;

commit;

-- Verificación (solo lectura): todo en true
select
  (select count(*) from pg_trigger where tgname in ('trg_dir_zcelular', 'trg_notif_zcelular', 'trg_deps_zcelular')
      and tgenabled = 'D') = 3                                                       as disparadores_apagados,
  (select count(*) from public.directorio where telefono_cifrado is not null or telefono_huella is not null)
  + (select count(*) from public.dependencias where telefono_cifrado is not null or telefono_huella is not null)
  + (select count(*) from public.notificaciones where telefono_cifrado is not null or telefono_huella is not null) = 0
                                                                                     as columnas_nuevas_vacias,
  (select tgenabled = 'O' from pg_trigger where tgname = 'trg_dir_validar' and tgrelid = 'public.directorio'::regclass)
                                                                                     as validacion_directorio_encendida;
