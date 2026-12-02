"""CORS: solo los orígenes configurados, sin comodines (DISENO_BACKEND §3.3)."""

from __future__ import annotations

from fastapi.testclient import TestClient

PERMITIDO = "https://app.ejemplo.test"


def test_origen_permitido_recibe_la_cabecera(cliente: TestClient) -> None:
    r = cliente.get("/salud", headers={"Origin": PERMITIDO})
    assert r.headers["access-control-allow-origin"] == PERMITIDO
    assert "x-request-id" in r.headers["access-control-expose-headers"].lower()


def test_origen_no_permitido_no_recibe_cabecera(cliente: TestClient) -> None:
    r = cliente.get("/salud", headers={"Origin": "https://intruso.test"})
    assert "access-control-allow-origin" not in r.headers


def test_prevuelo_solo_para_origen_permitido(cliente: TestClient) -> None:
    pedido = {"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization"}
    bueno = cliente.options("/salud", headers={"Origin": PERMITIDO, **pedido})
    assert bueno.status_code == 200
    assert bueno.headers["access-control-allow-origin"] == PERMITIDO
    assert "x-request-id" in bueno.headers  # el registro envuelve también al CORS
    malo = cliente.options("/salud", headers={"Origin": "https://intruso.test", **pedido})
    assert malo.status_code == 400
    assert "access-control-allow-origin" not in malo.headers


def test_nunca_hay_comodin(cliente: TestClient) -> None:
    r = cliente.get("/salud", headers={"Origin": PERMITIDO})
    assert r.headers["access-control-allow-origin"] != "*"
    assert "access-control-allow-credentials" not in r.headers
