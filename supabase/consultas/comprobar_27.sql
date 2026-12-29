-- Comprobar si el script 27 está instalado (SOLO LECTURA: no cambia nada).
-- Huellas = md5 del cuerpo de current_rol() sin espacios: 27_admin_exige_codigo.sql:28-42 y 14_seguridad_y_resumen.sql:14-25.
-- Resultado en producción (29-dic-2026): «con el 27». Detalle: docs/backend/COMPROBACION_SCRIPT_27.md
-- Compara la función current_rol() de la base con la del script 27 y con la anterior (script 14).
select
  case md5(regexp_replace(p.prosrc, '\s+', '', 'g'))
    when 'd5f0969eab07019c0a21490834909a95' then 'con el 27'
    when 'bd32fa46546a110bac235df509dc2052' then 'antes del 27 (versión del 14)'
    else 'distinta: revisar'
  end                                                              as estado,
  position('p.rol = ''admin''' in p.prosrc) > 0                    as admin_exige_codigo,
  p.prosecdef                                                      as security_definer,
  p.proconfig                                                      as ajustes
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'current_rol';
