"""Transacciones del usuario de la petición, para los módulos (B-24; DISENO_BACKEND §2.1 y §4.2).

Los módulos NUNCA reciben el pool de conexiones (el candado ``test_candados_sql.py`` prohíbe importar
``core/bd.py`` fuera de ``core/`` y ``main.py``). Reciben un ``TransaccionesDeUsuario``: lo único que hace es abrir
``core/contexto_bd.contexto_de_usuario`` con el pool de la aplicación y la sesión YA validada de la petición. Así no hay
forma de ejecutar algo en la base sin la identidad del usuario, ni con la identidad de otro.
"""

from __future__ import annotations

from contextlib import AbstractAsyncContextManager

import asyncpg
from starlette.requests import HTTPConnection

from control_entes.core.contexto_bd import (
    TIMEOUT_SENTENCIA_MS,
    BdNoDisponible,
    CandadoDeAviso,
    CandadoOcupado,
    ConexionUsuario,
    contexto_de_usuario,
)

__all__ = ["CandadoDeAviso", "CandadoOcupado", "TransaccionesDeUsuario", "pool_de_la_app", "transacciones_de"]
from control_entes.core.sesion import Sesion


class TransaccionesDeUsuario:
    """Abre transacciones cortas como el usuario de UNA petición."""

    __slots__ = ("_pool_de_la_app", "_sesion")

    def __init__(self, pool: asyncpg.Pool[asyncpg.Record], sesion: Sesion) -> None:
        self._pool_de_la_app = pool
        self._sesion = sesion

    def abrir(
        self,
        *,
        solo_lectura: bool = False,
        timeout_sentencia_ms: int = TIMEOUT_SENTENCIA_MS,
        candado: CandadoDeAviso | None = None,
    ) -> AbstractAsyncContextManager[ConexionUsuario]:
        """``candado`` (AD-35): candado de aviso de la transacción, entre copias del backend (``CandadoOcupado`` si otra
        transacción lo tiene)."""
        return contexto_de_usuario(
            self._pool_de_la_app,
            self._sesion,
            solo_lectura=solo_lectura,
            timeout_sentencia_ms=timeout_sentencia_ms,
            candado=candado,
        )


def pool_de_la_app(conexion: HTTPConnection) -> asyncpg.Pool[asyncpg.Record]:
    """Pool que abrió el arranque (``main._ciclo_de_vida``) o que inyectó una prueba. Sin pool: ``BdNoDisponible``
    (503). Solo lo usan ``core/`` y ``main.py``."""
    pool = getattr(conexion.app.state, "pool", None)
    if pool is None:
        raise BdNoDisponible("La base de datos no está configurada (CE_BD_URL).")
    return pool  # type: ignore[no-any-return]


def transacciones_de(conexion: HTTPConnection, sesion: Sesion) -> TransaccionesDeUsuario:
    """Para las rutas: transacciones como el usuario de ``sesion`` (la de ``core/permisos.sesion_de``)."""
    return TransaccionesDeUsuario(pool_de_la_app(conexion), sesion)
