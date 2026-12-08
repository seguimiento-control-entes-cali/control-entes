"""AD-35 (O1 de DISENO_BACKEND §17; §24): candado de aviso de la carga del histórico entre copias del backend.

Sin base: que el repositorio PIDA el candado fijo, que un candado ocupado se responda 409 con su mensaje y que la red
de ``core/bd.py`` no deje escapar un 500. Con la base real: ``tests/integracion/test_historico_api.py`` (``ad35``).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient

from control_entes.core import contexto_bd
from control_entes.core.contexto_bd import ESPACIO_DE_CANDADOS, CandadoDeAviso, CandadoOcupado, contexto_de_usuario
from control_entes.core.errores import TIPO_CONTENIDO
from control_entes.core.permisos import acceso_publico
from control_entes.main import crear_app
from control_entes.modules.historico.dominio.modelos import Carga
from control_entes.modules.historico.infraestructura.repositorio_bd import (
    MENSAJE_CARGA_EN_CURSO,
    RepositorioHistoricoBd,
)
from control_entes.shared.errores import Conflicto
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def test_la_llave_de_la_carga_es_fija_y_no_choca_con_la_de_la_auditoria() -> None:
    # La auditoría usa pg_advisory_xact_lock(727001) con UN entero (supabase/01_schema.sql:188); esta, dos enteros.
    assert CandadoDeAviso.CARGA_HISTORICO.value == (ESPACIO_DE_CANDADOS, 1) == (7270, 1)
    valores = [c.value for c in CandadoDeAviso]
    assert len(valores) == len(set(valores))  # ninguna llave repetida
    assert contexto_bd._SQL_TOMAR_CANDADO == "select pg_catalog.pg_try_advisory_xact_lock($1::int4, $2::int4)"


async def test_un_candado_que_no_es_de_la_lista_se_rechaza_antes_de_tocar_la_base() -> None:
    class _PoolQueNoSeUsa:
        async def acquire(self, **opciones: Any) -> Any:  # pragma: no cover - no debe llegar aquí
            raise AssertionError("no debía pedir conexión")

    with pytest.raises(TypeError, match="CandadoDeAviso"):
        async with contexto_de_usuario(_PoolQueNoSeUsa(), None, candado=(7270, 1)):  # type: ignore[arg-type]
            pass


class _TransaccionesFalsas:
    def __init__(self, ocupado: bool) -> None:
        self.ocupado = ocupado
        self.pedidos: list[dict[str, Any]] = []

    @asynccontextmanager
    async def _abrir(self, **opciones: Any) -> AsyncIterator[Any]:
        self.pedidos.append(opciones)
        if self.ocupado:
            raise CandadoOcupado(CandadoDeAviso.CARGA_HISTORICO)

        class _Bd:
            async def fetchval(self, consulta: str, *parametros: object) -> str:
                return '{"registros": 1, "antes": {}, "despues": {}}'

        yield _Bd()

    def abrir(self, **opciones: Any) -> Any:
        return self._abrir(**opciones)


_CARGA = Carga(vigencias=[2019], archivos=[], corte="", filas=[])


async def test_la_carga_pide_el_candado_de_la_carga_del_historico() -> None:
    transacciones = _TransaccionesFalsas(ocupado=False)
    await RepositorioHistoricoBd(transacciones).cargar(_CARGA)  # type: ignore[arg-type]
    assert transacciones.pedidos == [{"candado": CandadoDeAviso.CARGA_HISTORICO}]


async def test_con_el_candado_ocupado_la_carga_responde_conflicto_con_su_mensaje() -> None:
    with pytest.raises(Conflicto) as error:
        await RepositorioHistoricoBd(_TransaccionesFalsas(ocupado=True)).cargar(_CARGA)  # type: ignore[arg-type]
    assert str(error.value) == MENSAJE_CARGA_EN_CURSO


def test_un_candado_ocupado_que_ningun_modulo_traduce_es_409_y_no_500() -> None:
    app = crear_app(config_de_prueba())
    router = APIRouter()

    @router.get("/prueba/candado", dependencies=[acceso_publico()])
    async def ocupado() -> None:
        raise CandadoOcupado(CandadoDeAviso.CARGA_HISTORICO)

    app.include_router(router)
    with TestClient(app, raise_server_exceptions=False) as cliente:
        r = cliente.get("/prueba/candado")
    assert r.status_code == 409
    assert r.headers["content-type"].startswith(TIPO_CONTENIDO)
    assert r.json()["codigo"] == "conflicto"


@pytest.mark.parametrize(
    "error",
    [
        contexto_bd.IdentidadNoVerificada("prueba"),
        contexto_bd.SqlNoPermitido("prueba"),
        contexto_bd.TransaccionAbortada("prueba"),
        contexto_bd.UsuarioInvalido("prueba"),
    ],
    ids=lambda e: type(e).__name__,
)
def test_la_red_409_no_esconde_los_demas_errores_de_la_puerta(error: Exception) -> None:
    """Validador del PR #140: la red de ``core/bd.py`` es SOLO para ``CandadoOcupado``. Si se registrara para toda
    ``ErrorContextoBd`` (mutación que sobrevivía), una identidad no verificada o un SQL fuera de la lista blanca se
    responderían como un 409 «operación en curso» en lugar de un 500 que se registra y se investiga."""
    app = crear_app(config_de_prueba())
    router = APIRouter()

    @router.get("/prueba/otro-error", dependencies=[acceso_publico()])
    async def falla() -> None:
        raise error

    app.include_router(router)
    with TestClient(app, raise_server_exceptions=False) as cliente:
        r = cliente.get("/prueba/otro-error")
    assert r.status_code == 500
    assert r.json()["codigo"] != "conflicto"
