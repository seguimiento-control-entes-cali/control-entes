"""Casos de uso de ``auditoria`` (B-25). El backend solo LEE la cadena: la escriben los disparadores (DISENO §6)."""

from __future__ import annotations

from control_entes.modules.auditoria.dominio.modelos import (
    MAXIMO_EVENTOS,
    MENSAJE_SIN_RESULTADO,
    EventoAuditoria,
    RepositorioAuditoria,
    ResultadoVerificacion,
    SinResultado,
)


async def eventos(repositorio: RepositorioAuditoria) -> list[EventoAuditoria]:
    """Los 300 más recientes, del más nuevo al más antiguo. Qué filas ve cada rol lo decide la política ``audit_read``
    (``supabase/01_schema.sql:368-369``)."""
    return await repositorio.eventos_recientes(MAXIMO_EVENTOS)


async def verificar(repositorio: RepositorioAuditoria) -> ResultadoVerificacion:
    """Recorre toda la cadena con ``verificar_cadena_auditoria()`` (exige rol efectivo, ``01_schema.sql:257-259``)."""
    resultado = await repositorio.verificar_cadena()
    if resultado is None:
        raise SinResultado(MENSAJE_SIN_RESULTADO)
    return resultado
