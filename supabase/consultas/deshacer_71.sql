-- =====================================================================
-- REVERSA del script 71. SOLO si algo sale mal. Requiere la aprobación expresa de Erika («sí»). Se puede repetir. No
-- cambia datos.
--   · La app deja de poder pedir revisiones de ORFEO: se le quita a authenticated el permiso de ejecutar
--     solicitar_revision_orfeo (el botón «Conectar con ORFEO» de la 3.0 mostrará el error de permisos).
--   · «Cerrar con ORFEO» vuelve a ser SOLO del Super administrador: para eso basta ejecutar otra vez el script 70 (repone
--     revisar_cierre_orfeo y cerrar_con_orfeo tal como eran; sus guardas lo aceptan porque no cambia ninguna columna).
--     Esta reversa NO las reescribe para no duplicar su texto; la lectura previa dice «revertido» solo cuando se hizo.
--   · La tabla orfeo_solicitudes y sus solicitudes SE CONSERVAN (con su auditoría): no se borra nada. Quitarla exige otra
--     orden en el SQL Editor, con el «sí» de Erika.
--   · Las funciones del asistente (tomar_solicitud_orfeo y terminar_solicitud_orfeo) ya no tienen permiso para la app;
--     siguen disponibles sin usuario para cerrar una solicitud que haya quedado abierta.
--   · No reabre nada: los requerimientos cerrados con ORFEO por Control Interno siguen cerrados (se reabren con «Reabrir»,
--     63, con motivo).
-- =====================================================================
begin;

do $$ begin
  if to_regprocedure('public.solicitar_revision_orfeo()') is not null then
    revoke execute on function public.solicitar_revision_orfeo() from authenticated;
  end if;
end $$;

commit;

-- Verificación (solo lectura): la columna debe dar true. Después, ejecutar el 70 y la lectura previa del 71 («revertido»).
select
  to_regprocedure('public.solicitar_revision_orfeo()') is null
    or not has_function_privilege('authenticated', 'public.solicitar_revision_orfeo()', 'execute')        as sin_permiso_app;
