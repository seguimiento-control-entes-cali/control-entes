"""Repositorio de ``actividad`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* perfiles: columnas y orden de la 3.0 (``frontend/src/datos/supabase/index.ts:419-422``); se agrega ``id`` como
  segundo criterio para que el orden sea siempre el mismo (dos cuentas sin correo);
* últimos ingresos: el MÁXIMO ``created_at`` de cada cuenta entre TODAS las filas que la base deja ver (``acc_read``).
  DIFERENCIA A PROPÓSITO con la 3.0, que baja solo los 1000 ingresos más recientes y de ahí saca el último de cada
  cuenta (``index.ts:427-435``): para toda cuenta que aparece en esos 1000 el resultado es el mismo; una cuenta cuyo
  último ingreso quedó fuera de los 1000 aquí sí aparece (en la 3.0 se veía «sin ingreso»). Usa el índice
  ``idx_accesos_user (user_id, created_at desc)`` (``05_actividad_informes.sql:11``);
* notificaciones e informes: columnas y orden de la 3.0 (``index.ts:439-444``, ``:459-464``), con ``id`` como
  desempate de ``created_at`` y el límite por parámetro;
* registrar: ``insert`` con las mismas columnas que envía la 3.0 (``index.ts:476-485``, ``:489-495``); la base pone
  quién (``enviado_por``/``generado_por`` = ``auth.uid()``, que ``inf_ins`` exige, ``05:30``), cuándo, la dependencia y
  la fila de auditoría.

``created_at`` sale en ISO 8601 con zona (``datetime.isoformat``), como en ``modules/auditoria``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Final

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.actividad.dominio.modelos import (
    MENSAJES_DE_RESTRICCION,
    FilaInforme,
    FilaNotificacion,
    InformeGenerado,
    Notificacion,
    PerfilActividad,
)

_SQL_PERFILES: Final = (
    "select p.id, p.email, p.rol, p.dependencia_id, p.activo from public.profiles p order by p.email, p.id"
)
_SQL_ULTIMOS_ACCESOS: Final = (
    "select a.user_id, max(a.created_at) as ultimo from public.accesos a group by a.user_id order by a.user_id"
)
_SQL_NOTIFICACIONES: Final = (
    "select n.created_at, n.organismo, n.enviado_por, n.n_items, n.destinatario, n.plantilla, n.telefono, n.correo,"
    " n.canal, n.mensaje from public.notificaciones n order by n.created_at desc, n.id desc limit $1"
)
_SQL_INFORMES: Final = (
    "select i.created_at, i.generado_por, i.alcance, i.vigencias, i.n_registros, i.huella"
    " from public.informes i order by i.created_at desc, i.id desc limit $1"
)
_SQL_REGISTRAR_NOTIFICACION: Final = (
    "insert into public.notificaciones (organismo, destinatario, telefono, correo, plantilla, n_items, canal, mensaje)"
    " values ($1, $2, $3, $4, $5, $6, $7, $8)"
)
_SQL_REGISTRAR_INFORME: Final = (
    "insert into public.informes (alcance, vigencias, corte, n_registros, huella) values ($1, $2, $3, $4, $5)"
)


def _instante(valor: object) -> str:
    return valor.isoformat() if isinstance(valor, datetime) else str(valor)


def _texto(valor: object) -> str:
    return "" if valor is None else str(valor)


def _opcional(valor: object) -> str | None:
    return None if valor is None else str(valor)


class RepositorioActividadBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def perfiles(self) -> list[PerfilActividad]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_PERFILES)
        return [
            PerfilActividad(
                id=str(f["id"]),
                email=_opcional(f["email"]),
                rol=_texto(f["rol"]),
                dependencia_id=int(f["dependencia_id"]) if f["dependencia_id"] is not None else None,
                activo=bool(f["activo"]),
            )
            for f in filas
        ]

    async def ultimos_accesos(self) -> dict[str, str]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_ULTIMOS_ACCESOS)
        return {str(f["user_id"]): _instante(f["ultimo"]) for f in filas}

    async def notificaciones(self, limite: int) -> list[Notificacion]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_NOTIFICACIONES, limite)
        return [
            Notificacion(
                ts=_instante(f["created_at"]),
                org=str(f["organismo"]),
                usuario=_opcional(f["enviado_por"]),
                n=int(f["n_items"]),
                nombre=_texto(f["destinatario"]),
                tpl=_texto(f["plantilla"]),
                tel=_texto(f["telefono"]),
                correo=_texto(f["correo"]),  # `x.correo || ''` (index.ts:454)
                canal=_texto(f["canal"]) or "whatsapp",  # `x.canal || 'whatsapp'` (index.ts:455)
                mensaje=_texto(f["mensaje"]),
            )
            for f in filas
        ]

    async def informes(self, limite: int) -> list[InformeGenerado]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_INFORMES, limite)
        return [
            InformeGenerado(
                ts=_instante(f["created_at"]),
                usuario=str(f["generado_por"]),
                alcance=str(f["alcance"]),
                vigencias=str(f["vigencias"]),
                n=int(f["n_registros"]),
                huella=str(f["huella"]),
            )
            for f in filas
        ]

    async def registrar_notificacion(self, fila: FilaNotificacion) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(
                    _SQL_REGISTRAR_NOTIFICACION,
                    fila.organismo,
                    fila.destinatario,
                    fila.telefono,
                    fila.correo,
                    fila.plantilla,
                    fila.n_items,
                    fila.canal,
                    fila.mensaje,
                )

    async def registrar_informe(self, fila: FilaInforme) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(
                    _SQL_REGISTRAR_INFORME, fila.alcance, fila.vigencias, fila.corte, fila.n_registros, fila.huella
                )
