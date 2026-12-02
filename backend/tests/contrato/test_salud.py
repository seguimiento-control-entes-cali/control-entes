"""B-02: ``GET /salud`` responde 200 con ``{estado, version}``."""

from __future__ import annotations

import tomllib
from importlib import metadata

from fastapi.testclient import TestClient

from tests.conftest import RAIZ_BACKEND


def test_salud_responde_200_con_estado_y_version(cliente: TestClient) -> None:
    r = cliente.get("/salud")
    assert r.status_code == 200
    cuerpo = r.json()
    assert set(cuerpo) == {"estado", "version"}
    assert cuerpo["estado"] == "ok"


def test_la_version_sale_de_pyproject(cliente: TestClient) -> None:
    pyproject = tomllib.loads((RAIZ_BACKEND / "pyproject.toml").read_text(encoding="utf-8"))
    version = pyproject["project"]["version"]
    assert cliente.get("/salud").json()["version"] == version
    assert metadata.version("control-entes-backend") == version


def test_salud_no_necesita_sesion(cliente: TestClient) -> None:
    assert cliente.get("/salud").status_code == 200  # sin cabecera Authorization


def test_salud_solo_acepta_get(cliente: TestClient) -> None:
    r = cliente.post("/salud")
    assert r.status_code == 405
    assert r.json()["codigo"] == "otro"
