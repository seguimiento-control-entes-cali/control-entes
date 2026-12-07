"""Casos de uso de ``actividad`` (B-33). Qué filas ve cada rol y quién escribe lo decide la base (``profiles_read``,
``acc_read``, ``inf_read``, ``inf_ins``: ``05_actividad_informes.sql:28-36``; ``notif_read`` y ``notif_ins``:
``04_directorio_notificaciones.sql:43-46``); la ruta ya filtró el rol antes (defensa en profundidad)."""

from __future__ import annotations

from control_entes.modules.actividad.dominio.modelos import (
    LIMITE_INFORMES,
    LIMITE_NOTIFICACIONES,
    InformeGenerado,
    InformeNuevo,
    Notificacion,
    NotificacionNueva,
    PerfilActividad,
    RepositorioActividad,
    fila_de_informe,
    fila_de_notificacion,
)


async def perfiles(repositorio: RepositorioActividad) -> list[PerfilActividad]:
    """Las cuentas, ordenadas por correo (``frontend/src/datos/supabase/index.ts:418-424``)."""
    return await repositorio.perfiles()


async def ultimos_accesos(repositorio: RepositorioActividad) -> dict[str, str]:
    """Último ingreso de cada cuenta (``index.ts:426-436``)."""
    return await repositorio.ultimos_accesos()


async def notificaciones(repositorio: RepositorioActividad) -> list[Notificacion]:
    """Las 300 más recientes, de la más nueva a la más vieja (``index.ts:437-457``)."""
    return await repositorio.notificaciones(LIMITE_NOTIFICACIONES)


async def informes(repositorio: RepositorioActividad) -> list[InformeGenerado]:
    """Los 100 más recientes (``index.ts:458-474``)."""
    return await repositorio.informes(LIMITE_INFORMES)


async def registrar_notificacion(repositorio: RepositorioActividad, nueva: NotificacionNueva) -> None:
    """Bitácora de una notificación enviada (``index.ts:475-487``)."""
    await repositorio.registrar_notificacion(fila_de_notificacion(nueva))


async def registrar_informe(repositorio: RepositorioActividad, nuevo: InformeNuevo) -> None:
    """Informe ejecutivo generado, con su huella (``index.ts:488-497``)."""
    await repositorio.registrar_informe(fila_de_informe(nuevo))
