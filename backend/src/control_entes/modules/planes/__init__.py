"""Módulo ``planes`` (B-36): planes de mejoramiento. PARTE 1 de 4: LECTURA.

Contrato de la 3.0: ``RepositorioPlanes.datos()`` (``frontend/src/datos/contratos/index.ts:307-309``) y su
implementación (``frontend/src/datos/supabase/index.ts:564-628``). Tablas: ``pm_planes``, ``pm_hallazgos``,
``pm_acciones``, ``pm_avances`` (scripts 13, 19, 28 y 31), ``pm_traslados`` (18), ``pm_prorrogas``,
``pm_informes_avance`` y ``archivo_documentos`` (20 y 29). Qué ve cada rol lo decide la base (políticas de lectura en
``infraestructura/repositorio_bd.py``); el backend lee SIEMPRE como el usuario, nunca con privilegios.

Las partes 2 a 4 (escrituras; avances y documentos; importación, papelera, prórrogas y formulación) están planeadas en
``docs/backend/B36_PLANES.md`` y aún no tienen rutas.
"""
