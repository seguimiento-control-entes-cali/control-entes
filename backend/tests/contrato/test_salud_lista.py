"""AD-31 (DISENO_BACKEND §23): ``GET /salud/lista`` («listo») comprueba que la base responde.

Sin base real: pools simulados (responde, falla, se cuelga). Con la base real de prueba:
``tests/integracion/test_salud_lista_bd.py``.
"""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core import bd
from control_entes.core.config import Config
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado
from tests.conftest import config_de_prueba

URL_FICTICIA = "postgresql://ce_app:clave-ficticia@base.invalida.test:5432/postgres"


class _Conexion:
    def __init__(self, modo: str) -> None:
        self.modo = modo

    async def fetchval(self, consulta: str) -> Any:
        assert consulta == "select 1"
        if self.modo == "falla":
            raise OSError("conexión rechazada por base.invalida.test (dato que no debe salir)")
        if self.modo == "cuelga":
            await asyncio.sleep(30)
        return 1


class PoolSimulado:
    def __init__(self, modo: str) -> None:
        self.modo = modo

    @asynccontextmanager
    async def acquire(self) -> AsyncIterator[_Conexion]:
        yield _Conexion(self.modo)


def _cliente(pool: Any = None, config: Config | None = None) -> TestClient:
    app = crear_app(
        config or config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados(), pool=pool
    )
    return TestClient(app)


def test_sin_base_configurada_responde_200_y_lo_dice() -> None:
    with _cliente() as cliente:
        r = cliente.get("/salud/lista")
    assert r.status_code == 200
    assert r.json() == {"estado": "lista", "base": "no_configurada"}


def test_con_la_base_que_responde_200_ok() -> None:
    with _cliente(PoolSimulado("ok")) as cliente:
        r = cliente.get("/salud/lista")
    assert r.status_code == 200
    assert r.json() == {"estado": "lista", "base": "ok"}


def test_con_la_base_caida_503_sin_detalles() -> None:
    with _cliente(PoolSimulado("falla")) as cliente:
        r = cliente.get("/salud/lista")
    assert r.status_code == 503
    assert r.json() == {"estado": "no_lista", "base": "falla"}
    assert r.headers["retry-after"] == "5"
    assert "invalida" not in r.text


def test_con_base_configurada_pero_sin_pool_abierto_503() -> None:
    """``CE_BD_URL`` puesta pero el pool no se abrió (sin ciclo de vida): no se finge que está lista."""
    config = Config(entorno="desarrollo", origenes_permitidos=("https://app.ejemplo.test",), bd_url=URL_FICTICIA)
    cliente = _cliente(config=config)  # sin «with»: no corre el arranque que abriría el pool
    r = cliente.get("/salud/lista")
    assert r.status_code == 503
    assert r.json() == {"estado": "no_lista", "base": "falla"}
    assert "clave-ficticia" not in r.text
    assert "base.invalida" not in r.text


@pytest.mark.anyio
async def test_la_prueba_de_la_base_tiene_tiempo_maximo(caplog: pytest.LogCaptureFixture) -> None:
    inicio = asyncio.get_running_loop().time()
    assert await bd.la_base_responde(PoolSimulado("cuelga"), segundos=0.05) is False  # type: ignore[arg-type]
    assert asyncio.get_running_loop().time() - inicio < 5
    assert await bd.la_base_responde(PoolSimulado("ok"), segundos=1) is True  # type: ignore[arg-type]


@pytest.mark.anyio
async def test_la_falla_se_registra_sin_el_mensaje(caplog: pytest.LogCaptureFixture) -> None:
    import logging

    from control_entes.core.registro import FormatoJson

    caplog.set_level(logging.INFO, logger="control_entes")
    assert await bd.la_base_responde(PoolSimulado("falla")) is False  # type: ignore[arg-type]
    lineas = [json.loads(FormatoJson().format(r)) for r in caplog.records if r.name == "control_entes"]
    evento = next(linea for linea in lineas if linea["evento"] == "salud_lista_base_no_responde")
    assert evento["tipo"] == "OSError"
    assert "invalida" not in json.dumps(lineas)


def test_el_tiempo_maximo_por_defecto_es_corto() -> None:
    assert 0 < bd.SEGUNDOS_PRUEBA_DE_LA_BASE <= 3  # menos que el «timeout» del HEALTHCHECK del Dockerfile (5 s)


def test_es_publica_y_sin_version(cliente: TestClient) -> None:
    r = cliente.get("/salud/lista")  # sin Authorization
    assert r.status_code == 200
    assert set(r.json()) == {"estado", "base"}


def test_el_contrato_describe_salud_lista() -> None:
    from control_entes.herramientas.openapi import openapi_de_referencia

    contrato = openapi_de_referencia()
    operacion = contrato["paths"]["/salud/lista"]["get"]
    assert set(operacion["responses"]) >= {"200", "503"}
    assert set(contrato["components"]["schemas"]["SaludLista"]["properties"]) == {"estado", "base"}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"
