"""Casos de uso de ``cruces`` (B-33). Leen todos los roles activos y escriben admin, alcalde y Control Interno: lo
decide la base (``08_cruces_temas.sql:58-61``); la ruta ya filtró el rol antes (defensa en profundidad)."""

from __future__ import annotations

from control_entes.modules.cruces.dominio.modelos import RepositorioCruces, RevisionCruce, TemaManual


async def temas(repositorio: RepositorioCruces) -> dict[str, TemaManual]:
    """Temas corregidos a mano, por llave de fila (``frontend/src/datos/supabase/index.ts:1071-1077``)."""
    return await repositorio.temas()


async def revisiones(repositorio: RepositorioCruces) -> dict[str, RevisionCruce]:
    """Cruces confirmados o descartados, por clave (``index.ts:1078-1092``)."""
    return await repositorio.revisiones()


async def guardar_tema(repositorio: RepositorioCruces, llave: str, tema: str) -> None:
    """Guarda el tema; vacío = vuelve al automático (borra la decisión), como ``index.ts:1094-1099``."""
    if tema:
        await repositorio.guardar_tema(llave, tema)
    else:
        await repositorio.quitar_tema(llave)


async def guardar_revision(repositorio: RepositorioCruces, clave: str, estado: str, nota: str) -> None:
    """Confirma o descarta; vacío = quita la revisión, como ``index.ts:1100-1105``."""
    if estado:
        await repositorio.guardar_revision(clave, estado, nota)
    else:
        await repositorio.quitar_revision(clave)
