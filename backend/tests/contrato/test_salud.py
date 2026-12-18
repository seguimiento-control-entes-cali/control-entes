"""B-02: ``GET /salud`` responde 200 con ``{estado, version, commit}`` (``commit``: AD-62)."""

from __future__ import annotations

import tomllib
from collections.abc import Mapping
from importlib import metadata

import pytest
from fastapi.testclient import TestClient

from control_entes.core.config import commit_desplegado
from tests.conftest import RAIZ_BACKEND


def test_salud_responde_200_con_estado_y_version(cliente: TestClient) -> None:
    r = cliente.get("/salud")
    assert r.status_code == 200
    cuerpo = r.json()
    assert set(cuerpo) == {"estado", "version", "commit"}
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


# AD-62: el commit desplegado se ve en /salud para que el flujo diario render-al-dia.yml lo compare con main.
SHA = "17fa8f5c0ffee0123456789abcdef0123456789a"


def test_salud_muestra_el_commit_de_render(cliente: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RENDER_GIT_COMMIT", SHA)
    monkeypatch.delenv("CE_GIT_COMMIT", raising=False)
    assert cliente.get("/salud").json()["commit"] == SHA


def test_salud_sin_variable_dice_desconocido(cliente: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("RENDER_GIT_COMMIT", raising=False)
    monkeypatch.delenv("CE_GIT_COMMIT", raising=False)
    assert cliente.get("/salud").json()["commit"] == "desconocido"


@pytest.mark.parametrize(
    ("env", "esperado"),
    [
        ({"RENDER_GIT_COMMIT": SHA}, SHA),
        ({"RENDER_GIT_COMMIT": " " + SHA.upper() + "\n"}, SHA),  # espacios y mayúsculas se normalizan
        ({"RENDER_GIT_COMMIT": "17fa8f5"}, "17fa8f5"),  # SHA corto (7)
        ({"CE_GIT_COMMIT": SHA}, SHA),  # otro servidor (DATIC)
        ({"RENDER_GIT_COMMIT": SHA, "CE_GIT_COMMIT": "a" * 40}, SHA),  # Render manda
        ({"RENDER_GIT_COMMIT": "basura", "CE_GIT_COMMIT": SHA}, SHA),  # inválida → la siguiente
        ({}, "desconocido"),
        ({"RENDER_GIT_COMMIT": ""}, "desconocido"),
        ({"RENDER_GIT_COMMIT": "17fa8f"}, "desconocido"),  # menos de 7
        ({"RENDER_GIT_COMMIT": "a" * 41}, "desconocido"),  # más de 40
        ({"RENDER_GIT_COMMIT": "<script>alert(1)</script>"}, "desconocido"),  # nunca refleja otro contenido
        ({"RENDER_GIT_COMMIT": "postgresql://u:clave@host/db"}, "desconocido"),
        ({"RENDER_GIT_COMMIT": "g" * 40}, "desconocido"),  # no hexadecimal
    ],
)
def test_commit_desplegado_solo_acepta_un_sha(env: Mapping[str, str], esperado: str) -> None:
    assert commit_desplegado(env) == esperado
