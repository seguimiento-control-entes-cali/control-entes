"""Tipos del módulo ``directorio`` (sin web ni base).

Nombres de ``Organismo`` y ``Responsable`` de la 3.0 (``frontend/src/dominio/directorio.ts:7-19``); columnas de
``supabase/04_directorio_notificaciones.sql:7-16`` y ``07_correo_institucional.sql:8``.

RIESGO CONOCIDO (``docs/backend/PLAN_CONSTRUCCION.md``, B-31; ``04:36``): la política ``dir_read`` deja a secretarios y
enlaces ver solo las filas cuyo ``organismo`` (TEXTO) es igual a ``current_dep_name()`` (el nombre de su dependencia,
``03_historico.sql:35-39``). La validación guarda el nombre «oficial» que encuentra ``org_oficial()`` (``06:24-29``),
que prefiere el nombre del HISTÓRICO: si ese texto difiere del de ``dependencias.nombre``, la dependencia no ve su
propia fila. El script 32 agregó ``dependencia_id`` (``32:38``) pero la política sigue comparando texto. El backend no
cambia esa regla (la base decide); lo deja dicho y probado en ``tests/integracion/test_directorio_api.py``.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Protocol

MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    # Índices únicos parciales de 06_directorio_validaciones.sql:62 y 07_correo_institucional.sql:49.
    "ux_directorio_telefono": "Ese celular ya está registrado para otro responsable del directorio.",
    "ux_directorio_correo": "Ese correo ya está registrado para otro responsable del directorio.",
}


@dataclass(frozen=True, slots=True)
class Organismo:
    nombre: str
    nivel: str  # tipo_organismo del histórico; vacío si no tiene


@dataclass(frozen=True, slots=True)
class Responsable:
    organismo: str
    cargo: str
    nombre: str
    telefono: str
    correo: str


class RepositorioDirectorio(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def organismos(self) -> list[Organismo]: ...

    async def responsables(self) -> list[Responsable]: ...

    async def guardar(self, responsable: Responsable) -> None: ...
