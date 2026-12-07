"""Módulo ``catalogos`` (B-30): entes de control, dependencias, configuración visible y plantillas de oficio.

Contrato de la 3.0: ``RepositorioCatalogos`` (``frontend/src/datos/contratos/index.ts:103-146``). Paridad con
``frontend/src/datos/supabase/index.ts:297-418``. Permisos: los de las políticas ``config_read``, ``entes_*`` y
``deps_*`` (``supabase/01_schema.sql:338-345``) y las del depósito «plantillas»
(``supabase/30_proyectar_respuesta.sql:19-36``). Las escrituras quedan en la cadena de auditoría por los disparadores
``trg_audit_entes`` y ``trg_audit_deps`` (``01_schema.sql:240-246``); el backend nunca escribe en ``audit_log``.
"""
