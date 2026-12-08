"""Repositorio de ``cuentas`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* lista: las 6 columnas del contrato de ``public.profiles`` por correo (``frontend/src/datos/supabase/index.ts:953-964``
  pide ``*``; aquí nunca salen el celular ni lo demás). ``profiles_read`` (``05_actividad_informes.sql:35-36``)
  decide qué filas;
* guardar: en UNA transacción, el estado actual de la cuenta (``select … for update``), las barreras de
  ``revisar_cambio`` y el ``update`` de rol, dependencia y estado (``index.ts:1009-1011``); ``profiles_upd``
  (``01_schema.sql:350-351``) decide. El cambio queda en la auditoría por ``trg_audit_profiles`` (``01:232-234``).

Errores: cuenta que no existe o no se deja ver → 404; política que no deja actualizar → 403 con el texto de la 3.0
(``errorRequerimiento``, ``index.ts:102-103``); dependencia que no existe (llave foránea) → 422; ``check`` del rol →
422.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Final
from uuid import UUID

import asyncpg

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.cuentas.dominio.modelos import (
    MENSAJE_DEPENDENCIA,
    MENSAJE_NO_EXISTE,
    MENSAJE_SIN_PERMISO,
    CambioCuenta,
    Cuenta,
    revisar_cambio,
)
from control_entes.shared.errores import DatosRechazados, NoEncontrado, SinPermiso

_SQL_LISTA: Final = (
    "select p.id, p.email, p.nombre, p.rol, p.dependencia_id, p.activo from public.profiles p order by p.email, p.id"
)
_SQL_ESTADO: Final = "select p.activo from public.profiles p where p.id = $1 for update"
_SQL_GUARDAR: Final = "update public.profiles set rol = $2, dependencia_id = $3, activo = $4 where id = $1 returning id"


@contextmanager
def _errores_de_cuentas() -> Iterator[None]:
    try:
        with errores_de_escritura():
            yield
    except asyncpg.InsufficientPrivilegeError as exc:
        raise SinPermiso(MENSAJE_SIN_PERMISO) from exc
    except asyncpg.ForeignKeyViolationError as exc:
        raise DatosRechazados(MENSAJE_DEPENDENCIA) from exc


class RepositorioCuentasBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def lista(self) -> list[Cuenta]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_LISTA)
        return [
            Cuenta(
                id=str(f["id"]),
                email=str(f["email"] or ""),
                nombre=str(f["nombre"] or ""),
                rol=str(f["rol"]),
                dependencia_id=None if f["dependencia_id"] is None else int(f["dependencia_id"]),
                activo=bool(f["activo"]),
            )
            for f in filas
        ]

    async def guardar(self, cambio: CambioCuenta, quien: str) -> None:
        with _errores_de_cuentas():
            async with self._transacciones.abrir() as bd:
                activo_antes = await bd.fetchval(_SQL_ESTADO, UUID(cambio.id))
                if activo_antes is None:
                    raise NoEncontrado(MENSAJE_NO_EXISTE)
                error = revisar_cambio(cambio, bool(activo_antes), quien)
                if error:
                    raise DatosRechazados(error)
                hecho = await bd.fetchval(
                    _SQL_GUARDAR, UUID(cambio.id), cambio.rol, cambio.dependencia_id, cambio.activo
                )
                if hecho is None:
                    raise SinPermiso(MENSAJE_SIN_PERMISO)
