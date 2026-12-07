"""Módulo ``directorio`` (B-31): organismos del histórico y responsables del directorio del gabinete.

Contrato de la 3.0: ``RepositorioDirectorio`` (``frontend/src/datos/contratos/index.ts:148-155``). Paridad con
``frontend/src/datos/supabase/index.ts:1108-1153``. Permisos: ``hist_read`` (``supabase/03_historico.sql:44-48``),
``dir_read``, ``dir_ins`` y ``dir_upd`` (``supabase/04_directorio_notificaciones.sql:36-40``). La base valida y
normaliza cada responsable (``directorio_validar``, ``07_correo_institucional.sql:18-46``), rellena su
``dependencia_id`` (``trg_dir_ids``, ``32_ids_dependencia_ente.sql:135-137``) y deja la fila de auditoría
(``trg_audit_dir``, ``04:53-54``).
"""
