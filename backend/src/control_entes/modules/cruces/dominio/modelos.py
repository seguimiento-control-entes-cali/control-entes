"""Tipos del módulo ``cruces`` (sin web ni base).

``TemaManual`` y ``RevisionCruce`` de la 3.0 (``frontend/src/dominio/cruces.ts:22-33``); columnas de
``supabase/08_cruces_temas.sql:14-27``. Los valores permitidos de ``tema`` y ``estado`` los decide la base (``check``,
``08:16`` y ``08:23``): el backend no los repite, traduce su rechazo a un 422 con texto propio.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Protocol

MENSAJE_SIN_PERMISO_TEMAS: Final = "No tiene permiso para editar los temas."
MENSAJE_SIN_PERMISO_CRUCES: Final = "No tiene permiso para editar los cruces."
MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    "tema_manual_tema_check": "El tema elegido no es uno de los temas de la clasificación.",
    "cruce_revision_estado_check": "La revisión de un cruce debe ser «confirmado» o «descartado» (vacío la quita).",
}


@dataclass(frozen=True, slots=True)
class TemaManual:
    tema: str
    usuario: str | None
    ts: str


@dataclass(frozen=True, slots=True)
class RevisionCruce:
    estado: str
    nota: str
    usuario: str | None
    ts: str


class RepositorioCruces(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def temas(self) -> dict[str, TemaManual]: ...

    async def revisiones(self) -> dict[str, RevisionCruce]: ...

    async def guardar_tema(self, llave: str, tema: str) -> None: ...

    async def quitar_tema(self, llave: str) -> None: ...

    async def guardar_revision(self, clave: str, estado: str, nota: str) -> None: ...

    async def quitar_revision(self, clave: str) -> None: ...
