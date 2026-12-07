"""Módulo ``auditoria`` (B-25): los 300 eventos más recientes de la cadena y su verificación.

Contrato de la 3.0: ``RepositorioAuditoria`` (``frontend/src/datos/contratos/index.ts:182-190``). Paridad con
``frontend/src/datos/supabase/index.ts:499-517``. El backend NUNCA escribe en ``audit_log``: la cadena la escriben los
disparadores de la base (DISENO_BACKEND §6).
"""
