"""Repositorio de ``catalogos`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* lecturas: las mismas columnas y el mismo orden que pide la 3.0 (``frontend/src/datos/supabase/index.ts:300-303``,
  ``:317-321`` y ``:379-383``), en transacciones de solo lectura. El backend da por instalado el script 30 (lo trae
  ``supabase/00_instalar_todo.sql``): no repite el plan B de la 3.0 sin esas columnas (``index.ts:309-315``);
* escrituras: ``insert`` (devuelve el id) o ``update ... where id = $1`` como ``saveCatalog`` de la 2.x
  (``index.ts:388-418``). ``update`` devuelve el id solo si encontró la fila: si no, el caso de uso responde 404 (la
  3.0 hoy no se entera). Las políticas ``entes_ins``/``entes_upd`` y ``deps_ins``/``deps_upd`` (``01:341-345``)
  exigen ``admin``; la fila de auditoría la escribe el disparador con el usuario real (``01:197``).
"""

from __future__ import annotations

from typing import Final

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.catalogos.dominio.modelos import (
    MENSAJES_DE_RESTRICCION,
    Configuracion,
    DatosDependencia,
    DatosEnte,
    Dependencia,
    Ente,
)

_SQL_ENTES: Final = (
    "select e.id, e.nombre, e.sigla, e.tipo, e.activo, e.titular_nombre, e.titular_cargo"
    " from public.entes e order by e.nombre"
)
_SQL_DEPENDENCIAS: Final = (
    "select d.id, d.nombre, d.secretario_nombre, d.correo, d.telefono, d.activo, d.cargo_remitente"
    " from public.dependencias d order by d.nombre"
)
_SQL_CONFIGURACION: Final = "select c.dias_rojo, c.correo_disciplinario from public.config c where c.id = 1"
_SQL_CREAR_ENTE: Final = (
    "insert into public.entes (nombre, sigla, tipo, activo, titular_nombre, titular_cargo)"
    " values ($1, $2, $3, $4, $5, $6) returning id"
)
_SQL_ACTUALIZAR_ENTE: Final = (
    "update public.entes set nombre = $2, sigla = $3, tipo = $4, activo = $5, titular_nombre = $6,"
    " titular_cargo = $7 where id = $1 returning id"
)
_SQL_CREAR_DEPENDENCIA: Final = (
    "insert into public.dependencias (nombre, secretario_nombre, correo, telefono, activo, cargo_remitente)"
    " values ($1, $2, $3, $4, $5, $6) returning id"
)
_SQL_ACTUALIZAR_DEPENDENCIA: Final = (
    "update public.dependencias set nombre = $2, secretario_nombre = $3, correo = $4, telefono = $5, activo = $6,"
    " cargo_remitente = $7 where id = $1 returning id"
)


def _texto(valor: object) -> str:
    """``?? ''`` de la 3.0 (``index.ts:307-308`` y ``:340-345``)."""
    return "" if valor is None else str(valor)


class RepositorioCatalogosBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def entes(self) -> list[Ente]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_ENTES)
        return [
            Ente(
                id=int(f["id"]),
                nombre=str(f["nombre"]),
                sigla=_texto(f["sigla"]),
                tipo=_texto(f["tipo"]),
                activo=bool(f["activo"]),
                titular_nombre=_texto(f["titular_nombre"]),
                titular_cargo=_texto(f["titular_cargo"]),
            )
            for f in filas
        ]

    async def dependencias(self) -> list[Dependencia]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_DEPENDENCIAS)
        return [
            Dependencia(
                id=int(f["id"]),
                nombre=str(f["nombre"]),
                secretario_nombre=_texto(f["secretario_nombre"]),
                correo=_texto(f["correo"]),
                telefono=_texto(f["telefono"]),
                activo=bool(f["activo"]),
                cargo_remitente=_texto(f["cargo_remitente"]),
            )
            for f in filas
        ]

    async def configuracion(self) -> Configuracion | None:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            fila = await bd.fetchrow(_SQL_CONFIGURACION)
        if fila is None:
            return None
        return Configuracion(
            dias_rojo=int(fila["dias_rojo"] or 0), correo_disciplinario=_texto(fila["correo_disciplinario"])
        )

    async def crear_ente(self, datos: DatosEnte) -> int:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                nuevo = await bd.fetchval(
                    _SQL_CREAR_ENTE,
                    datos.nombre,
                    datos.sigla,
                    datos.tipo,
                    datos.activo,
                    datos.titular_nombre,
                    datos.titular_cargo,
                )
        return int(nuevo)

    async def actualizar_ente(self, ente_id: int, datos: DatosEnte) -> bool:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                actualizado = await bd.fetchval(
                    _SQL_ACTUALIZAR_ENTE,
                    ente_id,
                    datos.nombre,
                    datos.sigla,
                    datos.tipo,
                    datos.activo,
                    datos.titular_nombre,
                    datos.titular_cargo,
                )
        return actualizado is not None

    async def crear_dependencia(self, datos: DatosDependencia) -> int:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                nuevo = await bd.fetchval(
                    _SQL_CREAR_DEPENDENCIA,
                    datos.nombre,
                    datos.secretario_nombre,
                    datos.correo,
                    datos.telefono,
                    datos.activo,
                    datos.cargo_remitente,
                )
        return int(nuevo)

    async def actualizar_dependencia(self, dependencia_id: int, datos: DatosDependencia) -> bool:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                actualizado = await bd.fetchval(
                    _SQL_ACTUALIZAR_DEPENDENCIA,
                    dependencia_id,
                    datos.nombre,
                    datos.secretario_nombre,
                    datos.correo,
                    datos.telefono,
                    datos.activo,
                    datos.cargo_remitente,
                )
        return actualizado is not None
