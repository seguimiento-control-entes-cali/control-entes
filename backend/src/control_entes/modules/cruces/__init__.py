"""Módulo ``cruces`` (B-33): decisiones humanas sobre la clasificación por tema y los cruces entre entes.

La clasificación automática y la detección de cruces las calcula la app sobre el histórico
(``supabase/08_cruces_temas.sql:5-7``);
aquí solo se leen y guardan las decisiones. Contrato de la 3.0: ``RepositorioCruces``
(``frontend/src/datos/contratos/index.ts:223-232``). Paridad con ``frontend/src/datos/supabase/index.ts:1069-1106``.
Permisos: ``tema_read``/``tema_write`` y ``cruce_read``/``cruce_write`` (``08:58-61``). Quién y cuándo los pone la base
(``firmar_decision``, ``08:30-36``); la auditoría, ``audit_trigger`` (``08:46-49``, también al borrar).
"""
