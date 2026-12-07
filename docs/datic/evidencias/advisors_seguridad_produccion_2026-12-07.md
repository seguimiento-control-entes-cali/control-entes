# Advisors de seguridad de Supabase · producción (xnerfqmjgunqddpwpoep) · consultado por Claude el 7-dic-2026 06:48 UTC (solo lectura, get_advisors type=security, después del script 44)

Todos nivel WARN (ninguno ERROR):

1. function_search_path_mutable (15): audit_block_changes, org_key, pm_touch, pm_acciones_guard, pm_borrado_guard, pm_resolucion_de, pm_calificacion_guard, pm_misma_operacion, pm_interno, pm_planes_rol_guard, pm_hallazgos_rol_guard, pm_acciones_rol_guard, req_cierre_guard, pm_planes_suscribir_guard, pm_prorrogas_guard. (Funciones NO security definer: guardas de disparador y utilidades.)
2. extension_in_public (1): pg_net en el esquema public.
3. anon_security_definer_function_executable (11): archivo_doc_guard(), audit_trigger(), current_dep(), current_dep_name(), current_rol(), directorio_validar(), escalar_requerimiento(uuid,text), firmar_decision(), handle_new_user(), org_oficial(text), verificar_cadena_auditoria(). (Las de disparador no se pueden llamar fuera de un disparador; escalar_requerimiento revisa el rol; por verificar el resto. Corrección propuesta: script nuevo que revoque EXECUTE a anon.)
4. authenticated_security_definer_function_executable (26): las 11 anteriores más cargar_historico, cerrar_requerimiento, pm_buscar_informe, pm_eliminar_plan, pm_enviar_formulacion, pm_importar, pm_marcar_sia, pm_papelera, pm_reportar_avance, pm_resolver_prorroga, pm_restaurar, pm_revisar_avance, pm_revisar_formulacion, registrar_error_app, sembrar_desde_historico. (Diseño: las RPC del negocio son security definer y revisan el rol dentro; las de disparador/auxiliares no necesitan EXECUTE.)
5. auth_leaked_password_protection (1): protección de contraseñas filtradas (HaveIBeenPwned) desactivada en Auth. Configuración de autenticación: requiere «sí» de Erika; disponibilidad según plan: por verificar.
   Enlace de referencia: https://supabase.com/docs/guides/database/database-linter
