"""Casos de uso de ``cuentas`` (B-37). La base decide qué filas ve y cambia el usuario (``profiles_read`` y
``profiles_upd``); la función ``gestion-cuentas`` decide sus acciones (admin activo con ``aal2``); la ruta ya filtró el
rol antes (defensa en profundidad).
"""

from __future__ import annotations

from typing import Any

from control_entes.modules.cuentas.dominio.modelos import (
    AccionCuenta,
    CambioCuenta,
    Cuenta,
    GestionCuentas,
    RepositorioCuentas,
)


async def lista(repositorio: RepositorioCuentas) -> list[Cuenta]:
    """``lista()`` (index.ts:953-964): por correo."""
    return await repositorio.lista()


async def guardar(repositorio: RepositorioCuentas, cambio: CambioCuenta, quien: str) -> None:
    """``guardar`` (index.ts:1009-1011) con las barreras de ``revisar_cambio``."""
    await repositorio.guardar(cambio, quien)


async def gestionar(gestion: GestionCuentas, accion: AccionCuenta, datos: dict[str, Any]) -> str:
    """``gestionar(accion, datos)`` (index.ts:966-986): el mensaje de la función."""
    return await gestion.gestionar(accion, datos)


async def clave_temporal(gestion: GestionCuentas, cuenta_id: str) -> tuple[str, str]:
    """``claveTemporal(id)`` (index.ts:987-1008): la clave para entregar en persona y el mensaje."""
    return await gestion.clave_temporal(cuenta_id)
