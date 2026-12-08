"""Módulo ``sistema`` (B-37): configuración general, errores del navegador, salud del sistema, cargas del Excel, copias
de seguridad, resumen semanal de prueba y vista previa del aviso diario de planes.

Contrato de la 3.0: ``RepositorioSistema`` (``frontend/src/datos/contratos/index.ts:280-305``); implementación de hoy:
``frontend/src/datos/supabase/index.ts:876-950``.

* Lo que son LECTURAS o escrituras de tablas va por la base, como el usuario (``core/transacciones.py``): ``config``
  (``config_read`` y ``config_write``, ``supabase/01_schema.sql:338-339``), ``eventos_sistema`` (``eventos_leer`` y
  ``eventos_revisar``, ``17_respaldos_y_monitoreo.sql:40-46``), ``registrar_error_app`` (``17:50-63``) y
  ``historico_cargas`` (``hcargas_read``, ``16_carga_excel.sql:26-27``).
* Las copias guardadas y su enlace de descarga van por Storage con el token del usuario (``core/almacen.py``; depósito
  «respaldos», ``respaldos_leer``, ``17:22-23``).
* El resumen de prueba, la vista previa del aviso y «Crear copia ahora» se REENVÍAN a las Edge Functions con el token
  del usuario (``core/funciones.py``); cada función decide por sí misma (admin activo con ``aal2``).
"""
