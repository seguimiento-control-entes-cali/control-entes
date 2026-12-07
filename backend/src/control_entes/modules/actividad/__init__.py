"""Módulo ``actividad`` (B-33; analítica y notificaciones): cuentas y últimos ingresos (panel de actividad), bitácora de
notificaciones enviadas e informes ejecutivos generados.

Contrato de la 3.0: ``RepositorioActividad`` (``frontend/src/datos/contratos/index.ts:201-220``). Paridad con
``frontend/src/datos/supabase/index.ts:417-498``. Permisos: ``profiles_read``
(``supabase/05_actividad_informes.sql:35-36``), ``acc_read`` (``05:29``), ``notif_read`` y ``notif_ins``
(``04_directorio_notificaciones.sql:43-46``), ``inf_read`` e ``inf_ins`` (``05:30-31``). Las notificaciones y los
informes dejan su fila de auditoría (``trg_audit_notif``, ``04:55-56``; ``trg_audit_informes``, ``05:41-42``) y la base
rellena ``dependencia_id`` (``trg_notif_ids`` y ``trg_informes_ids``, ``32_ids_dependencia_ente.sql:138-143``),
``enviado_por`` y ``generado_por`` (``default auth.uid()``, ``04:27``, ``05:16``).
"""
