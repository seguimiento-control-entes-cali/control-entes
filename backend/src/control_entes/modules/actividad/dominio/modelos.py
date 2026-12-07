"""Tipos del módulo ``actividad`` (sin web ni base).

Nombres de la 3.0: ``PerfilActividad`` y ``Notificacion`` (``frontend/src/dominio/actividad.ts:62-68`` y ``:145-157``) e
``InformeGenerado`` (``frontend/src/datos/contratos/index.ts:193-200``). Columnas de
``supabase/04_directorio_notificaciones.sql:18-29`` (más ``correo``, ``07_correo_institucional.sql:13``) y
``05_actividad_informes.sql:6-23``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date
from typing import Final, Protocol

from control_entes.shared.errores import DatosRechazados

LIMITE_NOTIFICACIONES: Final = 300  # contratos/index.ts:206 e index.ts:444
LIMITE_INFORMES: Final = 100  # contratos/index.ts:208 e index.ts:464
CANAL_POR_DEFECTO: Final = "whatsapp"  # `n.canal || 'whatsapp'` (index.ts:483)

MENSAJES_DE_RESTRICCION: Final[dict[str, str]] = {
    # 07_correo_institucional.sql:14-16
    "notificaciones_canal_check": "El canal de la notificación debe ser «whatsapp» o «correo».",
}
_RE_FECHA: Final = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
MENSAJE_CORTE: Final = "La fecha de corte del informe no es válida (se espera AAAA-MM-DD)."


@dataclass(frozen=True, slots=True)
class PerfilActividad:
    id: str
    email: str | None
    rol: str
    dependencia_id: int | None
    activo: bool


@dataclass(frozen=True, slots=True)
class Notificacion:
    ts: str
    org: str
    usuario: str | None
    n: int
    nombre: str
    tpl: str
    tel: str
    correo: str
    canal: str
    mensaje: str


@dataclass(frozen=True, slots=True)
class NotificacionNueva:
    """``Omit<Notificacion, 'ts' | 'usuario'>``: quién y cuándo los pone la base."""

    org: str
    n: int
    nombre: str | None = None
    tpl: str | None = None
    tel: str | None = None
    correo: str | None = None
    canal: str | None = None
    mensaje: str | None = None


@dataclass(frozen=True, slots=True)
class FilaNotificacion:
    """Lo que se inserta, ya con los valores por defecto de la 3.0 (``index.ts:475-487``)."""

    organismo: str
    destinatario: str
    telefono: str
    correo: str
    plantilla: str
    n_items: int
    canal: str
    mensaje: str


@dataclass(frozen=True, slots=True)
class InformeGenerado:
    ts: str
    usuario: str
    alcance: str
    vigencias: str
    n: int
    huella: str


@dataclass(frozen=True, slots=True)
class InformeNuevo:
    alcance: str
    vigencias: str
    corte: str
    n: int
    huella: str


@dataclass(frozen=True, slots=True)
class FilaInforme:
    alcance: str
    vigencias: str
    corte: date | None
    n_registros: int
    huella: str


def fila_de_notificacion(n: NotificacionNueva) -> FilaNotificacion:
    """Los mismos valores por defecto de ``registrarNotificacion`` de la 3.0 (``index.ts:475-487``): ``||`` convierte el
    texto vacío en el valor por defecto; ``??`` solo la ausencia."""
    return FilaNotificacion(
        organismo=n.org,
        destinatario=n.nombre or "",
        telefono=n.tel or "",
        correo=n.correo or "",
        plantilla=n.tpl if n.tpl is not None else "",
        n_items=n.n,
        canal=n.canal or CANAL_POR_DEFECTO,
        mensaje=n.mensaje if n.mensaje is not None else "",
    )


def fila_de_informe(e: InformeNuevo) -> FilaInforme:
    """``registrarInforme`` (``index.ts:488-497``): ``corte || null``. La 3.0 deja que la base rechace una fecha mal
    escrita; aquí se rechaza antes con un mensaje claro (422)."""
    corte: date | None = None
    if e.corte:
        # fromisoformat también acepta 20261207 y la semana ISO 2026-W49-1 (que PostgreSQL rechaza): solo AAAA-MM-DD
        # (validación del PR #109).
        if not _RE_FECHA.fullmatch(e.corte):
            raise DatosRechazados(MENSAJE_CORTE)
        try:
            corte = date.fromisoformat(e.corte)
        except ValueError as exc:
            raise DatosRechazados(MENSAJE_CORTE) from exc
    return FilaInforme(alcance=e.alcance, vigencias=e.vigencias, corte=corte, n_registros=e.n, huella=e.huella)


class RepositorioActividad(Protocol):
    """Lo que el caso de uso necesita de la base; la implementación actúa SIEMPRE como el usuario de la sesión."""

    async def perfiles(self) -> list[PerfilActividad]: ...

    async def ultimos_accesos(self) -> dict[str, str]: ...

    async def notificaciones(self, limite: int) -> list[Notificacion]: ...

    async def informes(self, limite: int) -> list[InformeGenerado]: ...

    async def registrar_notificacion(self, fila: FilaNotificacion) -> None: ...

    async def registrar_informe(self, fila: FilaInforme) -> None: ...
