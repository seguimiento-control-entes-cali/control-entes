"""AD-31 con PostgreSQL de PRUEBA: ``/salud/lista`` con la conexión real de ``ce_app`` (DISENO_BACKEND §23)."""

from __future__ import annotations

import asyncpg
import httpx2
import pytest

from control_entes.core.bd import crear_pool, la_base_responde
from control_entes.main import crear_app
from tests.ayudas import VerificadorSimulado
from tests.conftest import config_de_prueba
from tests.integracion.preparar_bd import BaseDePrueba

pytestmark = pytest.mark.anyio


async def test_con_la_base_real_responde_200_ok(cliente_api: httpx2.AsyncClient) -> None:
    r = await cliente_api.get("/salud/lista")
    assert r.status_code == 200, r.text
    assert r.json() == {"estado": "lista", "base": "ok"}
    assert r.headers["cache-control"] == "no-store"


async def test_la_conexion_vuelve_limpia_y_se_reutiliza(pool: asyncpg.Pool[asyncpg.Record]) -> None:
    """El pool de la prueba tiene UNA conexión: si la prueba la dejara tomada o sucia, la segunda vez fallaría."""
    for _ in range(3):
        assert await la_base_responde(pool) is True


async def test_con_el_pool_cerrado_responde_503(base: BaseDePrueba) -> None:
    p = await crear_pool(base.url_app, min_size=1, max_size=1)
    await p.close()  # la base «se cayó» para esta copia del backend
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), pool=p)
    transporte = httpx2.ASGITransport(app=app)
    async with httpx2.AsyncClient(transport=transporte, base_url="http://backend.prueba") as cliente:
        r = await cliente.get("/salud/lista")
    assert r.status_code == 503
    assert r.json() == {"estado": "no_lista", "base": "falla"}
    assert base.url_app.split("@")[-1] not in r.text
