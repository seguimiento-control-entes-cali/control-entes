"""Repositorio de ``directorio`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* organismos: la primera fila (menor id) de cada ``organismo`` del histórico VISIBLE para el usuario (la política
  ``hist_read`` recorta también la subconsulta), en orden de id. Es lo mismo que hace la 3.0 leyendo todo por páginas
  de 1000 y quedándose con la primera aparición (``frontend/src/datos/supabase/index.ts:1109-1123``), pero sin bajar
  todo el histórico al backend;
* responsables: columnas y orden de la 3.0 (``index.ts:1125-1130``); se agrega ``cargo`` como segundo criterio para
  que el orden sea siempre el mismo (la 3.0 solo ordena por ``organismo``);
* guardar: el mismo ``upsert`` de la 3.0 (``onConflict: 'organismo,cargo'``, ``index.ts:1134-1144``), escrito como
  ``insert ... on conflict (organismo, cargo) do update``. Los disparadores ``BEFORE`` (``trg_dir_validar`` y
  ``trg_dir_ids``) corren antes de buscar el conflicto, así que se compara el nombre YA normalizado. ``updated_by`` no
  se toca (la 3.0 tampoco lo envía: queda el de quien creó la fila, ``04:13``).
"""

from __future__ import annotations

from typing import Final

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.directorio.dominio.modelos import MENSAJES_DE_RESTRICCION, Organismo, Responsable

_SQL_ORGANISMOS: Final = (
    "select h.organismo, coalesce(h.tipo_organismo, '') as nivel from public.historico_requerimientos h"
    " where h.id in (select min(x.id) from public.historico_requerimientos x group by x.organismo)"
    " order by h.id"
)
_SQL_RESPONSABLES: Final = (
    "select d.organismo, d.cargo, d.nombre, d.telefono, d.correo from public.directorio d order by d.organismo, d.cargo"
)
_SQL_GUARDAR: Final = (
    "insert into public.directorio (organismo, cargo, nombre, telefono, correo) values ($1, $2, $3, $4, $5)"
    " on conflict (organismo, cargo) do update set organismo = excluded.organismo, cargo = excluded.cargo,"
    " nombre = excluded.nombre, telefono = excluded.telefono, correo = excluded.correo"
)


def _texto(valor: object) -> str:
    return "" if valor is None else str(valor)


class RepositorioDirectorioBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def organismos(self) -> list[Organismo]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_ORGANISMOS)
        return [Organismo(nombre=str(f["organismo"]), nivel=_texto(f["nivel"])) for f in filas]

    async def responsables(self) -> list[Responsable]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_RESPONSABLES)
        return [
            Responsable(
                organismo=str(f["organismo"]),
                cargo=str(f["cargo"]),
                nombre=_texto(f["nombre"]),
                telefono=_texto(f["telefono"]),
                correo=_texto(f["correo"]),  # `correo || ''` de la 3.0 (index.ts:1131)
            )
            for f in filas
        ]

    async def guardar(self, responsable: Responsable) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(
                    _SQL_GUARDAR,
                    responsable.organismo,
                    responsable.cargo,
                    responsable.nombre,
                    responsable.telefono,
                    responsable.correo,
                )
