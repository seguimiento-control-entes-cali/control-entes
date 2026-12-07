"""Casos de uso de ``directorio`` (B-31). Qué filas ve cada rol y quién escribe lo decide la base
(``hist_read``, ``03_historico.sql:44-48``; ``dir_read``, ``dir_ins``, ``dir_upd``,
``04_directorio_notificaciones.sql:36-40``);
la ruta ya filtró el rol antes (defensa en profundidad). La validación y la normalización de cada responsable
(nombre oficial de la dependencia, celular, correo @cali.gov.co, nombre completo) las hace el disparador de la base
``directorio_validar`` (``07_correo_institucional.sql:18-46``): el backend no las repite, pasa su mensaje tal cual."""

from __future__ import annotations

from control_entes.modules.directorio.dominio.modelos import Organismo, RepositorioDirectorio, Responsable


async def organismos(repositorio: RepositorioDirectorio) -> list[Organismo]:
    """Dependencias del histórico con su tipo, una por nombre y en el orden en que aparecen por primera vez (la 3.0
    recorre el histórico por id y se queda con la primera, ``frontend/src/datos/supabase/index.ts:1109-1123``)."""
    return await repositorio.organismos()


async def responsables(repositorio: RepositorioDirectorio) -> list[Responsable]:
    """Responsables ordenados por dependencia (``index.ts:1124-1131``)."""
    return await repositorio.responsables()


async def guardar(repositorio: RepositorioDirectorio, responsable: Responsable) -> None:
    """Crea o actualiza el responsable de una dependencia y cargo (``upsert`` con ``onConflict: 'organismo,cargo'``,
    ``index.ts:1133-1144``)."""
    await repositorio.guardar(responsable)
