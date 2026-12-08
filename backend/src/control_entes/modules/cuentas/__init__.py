"""Módulo ``cuentas`` (B-37): lista de cuentas, cambios de rol, dependencia o estado, y las acciones de la función
``gestion-cuentas`` (invitar, preparar, activar, desactivar, cambiar el correo, reenviar el enlace y la clave temporal).

Contrato de la 3.0: ``RepositorioCuentas`` (``frontend/src/datos/contratos/index.ts:264-277``); implementación de hoy:
``frontend/src/datos/supabase/index.ts:952-1012``.

* Lista y cambios: tabla ``profiles`` por la base, como el usuario (``profiles_read`` y ``profiles_upd``,
  ``supabase/01_schema.sql:348-351`` y ``05_actividad_informes.sql:35-36``). Solo se leen las columnas del contrato
  (nunca el celular).
* Acciones: se REENVÍAN a la Edge Function ``gestion-cuentas`` con el token del usuario (``core/funciones.py``); la
  función vuelve a exigir admin activo con ``aal2`` (``supabase/functions/gestion-cuentas/index.ts:61-69``).
"""
