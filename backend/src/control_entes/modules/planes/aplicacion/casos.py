"""Casos de uso de ``planes`` (B-36, parte 1: lectura). Qué filas ve cada rol lo decide la base (políticas
``pm_*_read`` y ``archivo_doc_leer*``; ver ``infraestructura/repositorio_bd.py``); la ruta ya exigió un rol activo
(defensa en profundidad)."""

from __future__ import annotations

from control_entes.modules.planes.dominio.modelos import (
    MENSAJE_PLAN_NO_EXISTE,
    DatosPlanes,
    Fila,
    PlanDetalle,
    RepositorioPlanes,
)
from control_entes.shared.errores import NoEncontrado


async def datos(repositorio: RepositorioPlanes) -> DatosPlanes:
    """``datos()`` de la 3.0 (``frontend/src/datos/supabase/index.ts:564-628``): todo lo visible."""
    return await repositorio.datos()


async def planes(repositorio: RepositorioPlanes) -> list[Fila]:
    """Solo los planes visibles, en el orden de la 3.0 (``fecha_suscripcion``, ``id``)."""
    return await repositorio.planes()


async def detalle(repositorio: RepositorioPlanes, plan_id: str) -> PlanDetalle:
    """Un plan con sus hallazgos, acciones, avances, traslados, prórrogas, informes y documentos visibles. Si el plan no
    existe o la RLS no lo deja ver: 404 (no se distingue, para no revelar que existe)."""
    encontrado = await repositorio.detalle(plan_id)
    if encontrado is None:
        raise NoEncontrado(MENSAJE_PLAN_NO_EXISTE)
    return encontrado
