"""Reglas y tipos del módulo ``identidad`` (sin web ni base)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Protocol

# Los cinco roles: ``check`` de ``supabase/01_schema.sql:49-50`` y ``ROLES`` de ``frontend/src/dominio/roles.ts:5``.
ROLES_VALIDOS: Final = frozenset({"admin", "alcalde", "secretario", "enlace", "control_interno"})

# Mismo texto que ``aPerfil`` de la 3.0 (``frontend/src/datos/supabase/index.ts:66``).
MENSAJE_ROL_NO_VALIDO: Final = "El rol de la cuenta no es válido. Contacte al administrador."


@dataclass(frozen=True, slots=True)
class PerfilPropio:
    """El perfil de quien tiene la sesión, con los nombres del contrato ``Perfil`` de la 3.0."""

    id: str
    correo: str
    nombre: str
    rol: str
    dependencia_id: int | None
    activo: bool


class RolNoValido(Exception):
    """El perfil trae un rol que no es ninguno de los cinco (la 3.0 responde «sin_permiso»)."""


class RepositorioIdentidad(Protocol):
    """Lo que el caso de uso necesita de la base. La implementación actúa SIEMPRE como el usuario de la sesión."""

    async def perfil_propio(self) -> PerfilPropio | None: ...

    async def registrar_acceso(self) -> None: ...
