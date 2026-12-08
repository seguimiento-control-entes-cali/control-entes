"""Módulo ``requerimientos`` (B-35): lista, registro, cierre con PDF, escalamiento y enlace temporal del soporte.

Contrato de la 3.0: ``RepositorioRequerimientos`` (``frontend/src/datos/contratos/index.ts:235-262``). Paridad con
``frontend/src/datos/supabase/index.ts:1014-1068`` y con las reglas de ``frontend/src/dominio/requerimientos.ts``.
Permisos: ``req_read``, ``req_ins`` y ``req_upd`` (``supabase/01_schema.sql:354-363``), ``cerrar_requerimiento``
(scripts 22, 36, 39 y 47) y ``escalar_requerimiento`` (script 44), y las políticas del depósito «soportes»
(``01_schema.sql:389-396``, ``39:117-118``, ``46:81-91``). Las escrituras quedan en la cadena de auditoría por los
disparadores ``trg_audit_req`` y ``trg_audit_alertas`` (``01_schema.sql:228-238``); el backend nunca escribe en
``audit_log``. El PDF lo sube el almacén de archivos (``core/almacen.py``) con el token del usuario (B-34).
"""
