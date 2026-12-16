"""Repositorio de ``cruces`` sobre PostgreSQL, SIEMPRE con la identidad del usuario (``core/transacciones.py``).

Consultas (lista blanca de ``core/sql_permitido.py``; valores solo por parámetros):

* lecturas: las columnas de la 3.0 (``frontend/src/datos/supabase/index.ts:1072``, ``:1079-1081``); se ordena por la
  llave para que la respuesta sea siempre la misma (la 3.0 no ordena; el resultado es un objeto por llave);
* guardar: el mismo ``upsert`` de la 3.0 (``onConflict: 'row_key'`` / ``'clave'``, ``index.ts:1096``, ``:1102``),
  escrito como ``insert ... on conflict ... do update``. ``usuario`` y ``updated_at`` los pone ``firmar_decision``
  (``08_cruces_temas.sql:30-36``), que corre ANTES de buscar el conflicto;
* quitar: ``delete ... where`` la llave. Si no existía, no pasa nada; si SIGUE ahí, la RLS no dejó borrarla (un borrado
  negado no da error, responde con 0 filas) y se avisa con 403, como ``guardarTema`` y ``guardarRevision`` de la 3.0.
"""

from __future__ import annotations

from datetime import datetime
from typing import Final

from control_entes.core.errores_bd import errores_de_escritura
from control_entes.core.transacciones import TransaccionesDeUsuario
from control_entes.modules.cruces.dominio.modelos import (
    MENSAJE_SIN_PERMISO_CRUCES,
    MENSAJE_SIN_PERMISO_TEMAS,
    MENSAJES_DE_RESTRICCION,
    RevisionCruce,
    TemaManual,
)
from control_entes.shared.errores import SinPermiso

_SQL_TEMAS: Final = "select t.row_key, t.tema, t.usuario, t.updated_at from public.tema_manual t order by t.row_key"
_SQL_REVISIONES: Final = (
    "select c.clave, c.estado, c.nota, c.usuario, c.updated_at from public.cruce_revision c order by c.clave"
)
_SQL_GUARDAR_TEMA: Final = (
    "insert into public.tema_manual (row_key, tema) values ($1, $2)"
    " on conflict (row_key) do update set tema = excluded.tema"
)
_SQL_QUITAR_TEMA: Final = "delete from public.tema_manual where row_key = $1"
_SQL_QUEDA_TEMA: Final = "select t.row_key from public.tema_manual t where t.row_key = $1"
_SQL_GUARDAR_REVISION: Final = (
    "insert into public.cruce_revision (clave, estado, nota) values ($1, $2, $3)"
    " on conflict (clave) do update set estado = excluded.estado, nota = excluded.nota"
)
_SQL_QUITAR_REVISION: Final = "delete from public.cruce_revision where clave = $1"
_SQL_QUEDA_REVISION: Final = "select c.clave from public.cruce_revision c where c.clave = $1"


def _instante(valor: object) -> str:
    return valor.isoformat() if isinstance(valor, datetime) else str(valor)


def _opcional(valor: object) -> str | None:
    return None if valor is None else str(valor)


class RepositorioCrucesBd:
    """Una transacción corta por operación, como el usuario de la petición."""

    def __init__(self, transacciones: TransaccionesDeUsuario) -> None:
        self._transacciones = transacciones

    async def temas(self) -> dict[str, TemaManual]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_TEMAS)
        return {
            str(f["row_key"]): TemaManual(
                tema=str(f["tema"]), usuario=_opcional(f["usuario"]), ts=_instante(f["updated_at"])
            )
            for f in filas
        }

    async def revisiones(self) -> dict[str, RevisionCruce]:
        async with self._transacciones.abrir(solo_lectura=True) as bd:
            filas = await bd.fetch(_SQL_REVISIONES)
        return {
            str(f["clave"]): RevisionCruce(
                estado=str(f["estado"]),
                nota=str(f["nota"] or ""),  # `x.nota || ''` (index.ts:1087)
                usuario=_opcional(f["usuario"]),
                ts=_instante(f["updated_at"]),
            )
            for f in filas
        }

    async def guardar_tema(self, llave: str, tema: str) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_GUARDAR_TEMA, llave, tema)

    async def quitar_tema(self, llave: str) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_QUITAR_TEMA, llave)
                if await bd.fetch(_SQL_QUEDA_TEMA, llave):
                    raise SinPermiso(MENSAJE_SIN_PERMISO_TEMAS)

    async def guardar_revision(self, clave: str, estado: str, nota: str) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_GUARDAR_REVISION, clave, estado, nota)

    async def quitar_revision(self, clave: str) -> None:
        with errores_de_escritura(MENSAJES_DE_RESTRICCION):
            async with self._transacciones.abrir() as bd:
                await bd.execute(_SQL_QUITAR_REVISION, clave)
                if await bd.fetch(_SQL_QUEDA_REVISION, clave):
                    raise SinPermiso(MENSAJE_SIN_PERMISO_CRUCES)
