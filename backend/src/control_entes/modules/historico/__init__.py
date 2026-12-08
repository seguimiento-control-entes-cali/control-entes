"""Módulo ``historico`` (B-32): radicados del histórico (con los cierres hechos en la app) y carga del Excel de control.

Contrato de la 3.0: ``RepositorioHistorico`` (``frontend/src/datos/contratos/index.ts:158-171``). Paridad con
``frontend/src/datos/supabase/index.ts:517-561`` y ``frontend/src/dominio/historico.ts``. Permisos: ``hist_read``
(``supabase/03_historico.sql:44-48``), ``req_read`` para los cierres (``01_schema.sql:354``) y ``cargar_historico``
(``16_carga_excel.sql:34-128``: solo el Super administrador).

RIESGO ALTO (``docs/backend/PLAN_CONSTRUCCION.md``, B-32): ``cargar_historico`` BORRA y reinserta las vigencias
(``16:63``) y su control de rol se salta cuando no hay usuario (``auth.uid() is not null and ...``, ``16:49``). El
backend la llama SIEMPRE dentro de ``core/contexto_bd.contexto_de_usuario`` (usuario de la transacción fijado y
verificado), así que el control de la base nunca se salta; y todo va en UNA transacción: si algo falla, la vigencia
queda como estaba.
"""
