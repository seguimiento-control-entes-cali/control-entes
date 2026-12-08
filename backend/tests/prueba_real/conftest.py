"""Fixtures de las pruebas REALES (B-43) contra ``control-entes-prueba``. Solo corren con ``CE_PRUEBA_BD_URL``.

Sin la variable se OMITEN (así ``uv run pytest`` en el equipo y en ``backend.yml`` no las corre); con
``CE_EXIGIR_PRUEBA_REAL=1`` (lo pone ``.github/workflows/backend-prueba-real.yml``) la falta de la variable es un ERROR.
Si la cadena no pasa ``guardas.validar_url_prueba_real`` (por ejemplo, apunta a producción), se DETIENE toda la
ejecución antes de abrir una sola conexión.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator

import asyncpg
import pytest

from tests.prueba_real.guardas import VAR_URL, UrlNoPermitida, validar_url_prueba_real

VAR_EXIGIR = "CE_EXIGIR_PRUEBA_REAL"


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    """Toda prueba de esta carpeta lleva la marca ``prueba_real`` (para correrlas con ``-m prueba_real``)."""
    for item in items:
        if "prueba_real" in item.nodeid.split("/"):
            item.add_marker(pytest.mark.prueba_real)


@pytest.fixture(scope="session")
def url_prueba_real() -> str:
    url = os.environ.get(VAR_URL, "")
    if not url.strip():
        if os.environ.get(VAR_EXIGIR) == "1":
            pytest.fail(f"Falta {VAR_URL} ({VAR_EXIGIR}=1: en el flujo manual no se pueden omitir).")
        pytest.skip(f"Pruebas reales omitidas: falta {VAR_URL} (solo corren en el flujo manual).")
    try:
        return validar_url_prueba_real(url)
    except UrlNoPermitida as exc:
        pytest.exit(f"Pruebas reales DETENIDAS: {exc}", returncode=3)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def conexion_real(url_prueba_real: str) -> AsyncIterator[asyncpg.Connection[asyncpg.Record]]:
    """Conexión como ce_app por el pooler en modo transacción: sin sentencias preparadas (requisito del pooler)."""
    con = await asyncpg.connect(url_prueba_real, statement_cache_size=0, timeout=30)
    try:
        yield con
    finally:
        await con.close()
