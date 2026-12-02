"""B-14 y B-16: la guardia también vale para websockets y una regla pública escondida no abre la ruta."""

from __future__ import annotations

import json
import logging

import pytest
from fastapi import APIRouter, Depends, FastAPI, WebSocket
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from control_entes.core.permisos import (
    acceso_cualquier_rol,
    acceso_publico,
    acceso_roles,
    describir_permisos,
    politicas_de_ruta,
    rutas_sin_politica,
)
from control_entes.core.registro import FormatoJson
from control_entes.core.sesion import Rol
from tests.ayudas import PerfilesSimulados, cabecera, token_de


# --- B-14: websockets ---------------------------------------------------------------------------------------------
def _agregar_websocket(app: FastAPI) -> None:
    async def eco(websocket: WebSocket) -> None:  # pragma: no cover - nunca debe llegar a ejecutarse
        await websocket.accept()
        await websocket.send_text("no deberías ver esto")

    app.add_api_websocket_route("/prueba/ws", eco)


def test_un_websocket_se_rechaza_por_diseno_con_el_codigo_1008(app: FastAPI, caplog: pytest.LogCaptureFixture) -> None:
    """Antes la guardia fallaba con un TypeError (pedía un ``Request``); ahora cierra con «violación de política»."""
    _agregar_websocket(app)
    caplog.set_level(logging.INFO, logger="control_entes")
    with (
        TestClient(app) as cliente,
        pytest.raises(WebSocketDisconnect) as salida,
        cliente.websocket_connect("/prueba/ws") as conexion,
    ):
        conexion.receive_text()  # no debe llegar nada: la conexión se cierra antes de aceptarla
    assert salida.value.code == 1008
    assert "reglas de acceso" in salida.value.reason
    formato = FormatoJson()
    eventos = [json.loads(formato.format(r)) for r in caplog.records if getattr(r, "datos", {}).get("estado") == 403]
    assert eventos
    assert eventos[0]["evento"] == "acceso_denegado"
    assert eventos[0]["metodo"] == "WEBSOCKET"
    assert eventos[0]["ruta"] == "/prueba/ws"


def test_un_websocket_registrado_antes_de_arrancar_lo_detecta_el_informe_de_rutas(app: FastAPI) -> None:
    _agregar_websocket(app)
    assert any("/prueba/ws" in f for f in rutas_sin_politica(app))


def test_un_websocket_se_rechaza_aunque_el_usuario_sea_admin(app: FastAPI, perfiles: PerfilesSimulados) -> None:
    _agregar_websocket(app)
    sub = perfiles.agregar(Rol.ADMIN)
    with (
        TestClient(app) as cliente,
        pytest.raises(WebSocketDisconnect) as salida,
        cliente.websocket_connect("/prueba/ws", headers=cabecera(token_de(sub, "aal2"))),
    ):
        pass
    assert salida.value.code == 1008


# --- B-16: política pública dentro de una dependencia auxiliar ---------------------------------------------------
async def _ruta_ok() -> dict[str, str]:
    return {"ok": "si"}


def _aux_publica(_: object = acceso_publico()) -> None:
    """Dependencia auxiliar que esconde una regla pública."""


def _aux_solo_admin(_: object = acceso_roles(Rol.ADMIN)) -> None:
    """Dependencia auxiliar con una regla restrictiva."""


def test_una_regla_publica_escondida_en_una_dependencia_auxiliar_no_cuenta(app: FastAPI) -> None:
    app.add_api_route("/prueba/oculta", _ruta_ok, methods=["GET"], dependencies=[Depends(_aux_publica)])
    ruta = next(r for r in app.routes if getattr(r, "path", "") == "/prueba/oculta")
    assert politicas_de_ruta(ruta) == []
    assert any("/prueba/oculta" in f for f in rutas_sin_politica(app))
    assert ("GET", "/prueba/oculta", "SIN DECLARAR") in describir_permisos(app)
    with TestClient(app) as cliente:
        r = cliente.get("/prueba/oculta")  # sin sesión: no queda abierta
        assert r.status_code == 403
        assert r.json()["codigo"] == "sin_permiso"


def test_una_regla_restrictiva_dentro_de_una_dependencia_auxiliar_si_cuenta_y_se_aplica(
    app: FastAPI, perfiles: PerfilesSimulados
) -> None:
    app.add_api_route("/prueba/aux-admin", _ruta_ok, methods=["GET"], dependencies=[Depends(_aux_solo_admin)])
    assert not any("/prueba/aux-admin" in f for f in rutas_sin_politica(app))
    with TestClient(app) as cliente:
        admin = perfiles.agregar(Rol.ADMIN)
        enlace = perfiles.agregar(Rol.ENLACE)
        assert cliente.get("/prueba/aux-admin", headers=cabecera(token_de(admin))).status_code == 200
        assert cliente.get("/prueba/aux-admin", headers=cabecera(token_de(enlace))).status_code == 403
        assert cliente.get("/prueba/aux-admin").status_code == 401


def test_la_regla_publica_directa_sigue_contando() -> None:
    router = APIRouter()
    router.add_api_route("/x", _ruta_ok, methods=["GET"], dependencies=[acceso_publico()])
    assert [p.tipo for p in politicas_de_ruta(router.routes[0])] == ["publico"]


def test_publica_escondida_mas_una_restrictiva_directa_queda_con_la_restrictiva() -> None:
    router = APIRouter()
    router.add_api_route("/x", _ruta_ok, methods=["GET"], dependencies=[Depends(_aux_publica), acceso_cualquier_rol()])
    assert [p.tipo for p in politicas_de_ruta(router.routes[0])] == ["cualquier_rol"]
