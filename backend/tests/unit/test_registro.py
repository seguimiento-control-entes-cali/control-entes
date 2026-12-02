"""B-05: registro estructurado con id de petición, sin datos personales."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

import pytest
from fastapi.testclient import TestClient

from control_entes.core.registro import FormatoJson, plantilla_de_ruta
from control_entes.core.sesion import Rol
from tests.ayudas import PerfilesSimulados, cabecera, token_de


def _lineas(caplog: pytest.LogCaptureFixture) -> list[dict[str, Any]]:
    """Cada registro de la aplicación, tal como sale en JSON."""
    formato = FormatoJson()
    return [json.loads(formato.format(r)) for r in caplog.records if r.name == "control_entes"]


def _peticion(caplog: pytest.LogCaptureFixture) -> dict[str, Any]:
    return next(linea for linea in _lineas(caplog) if linea["evento"] == "peticion")


def test_cada_respuesta_trae_un_id_y_la_linea_de_registro_lo_contiene(
    cliente: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    r = cliente.get("/salud")
    id_peticion = r.headers["x-request-id"]
    assert re.fullmatch(r"[0-9a-f]{32}", id_peticion)
    linea = _peticion(caplog)
    assert linea["id_peticion"] == id_peticion
    assert linea["metodo"] == "GET"
    assert linea["ruta"] == "/salud"
    assert linea["estado"] == 200
    assert linea["duracion_ms"] >= 0
    assert linea["nivel"] == "INFO"
    assert linea["ts"].endswith("+00:00")


def test_los_ids_no_se_repiten(cliente: TestClient) -> None:
    ids = {cliente.get("/salud").headers["x-request-id"] for _ in range(5)}
    assert len(ids) == 5


def test_se_respeta_un_id_valido_del_cliente(cliente: TestClient) -> None:
    r = cliente.get("/salud", headers={"X-Request-ID": "abc-123_DEF.456"})
    assert r.headers["x-request-id"] == "abc-123_DEF.456"


@pytest.mark.parametrize("id_malo", ["corto", "con espacios y simbolos!!", "x" * 65, "a\tb\tc\td\te\tf\tg\th"])
def test_un_id_invalido_se_reemplaza(cliente: TestClient, id_malo: str) -> None:
    r = cliente.get("/salud", headers={"X-Request-ID": id_malo})
    assert r.headers["x-request-id"] != id_malo
    assert re.fullmatch(r"[0-9a-f]{32}", r.headers["x-request-id"])


def test_el_id_tambien_va_en_los_errores(cliente: TestClient) -> None:
    r = cliente.get("/no/existe", headers={"X-Request-ID": "id-de-prueba-001"})
    assert r.json()["id_peticion"] == "id-de-prueba-001" == r.headers["x-request-id"]


def test_se_registra_la_plantilla_de_la_ruta_no_la_direccion_real(
    cliente: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    cliente.get("/prueba/con-id/radicado-2026-000123")
    linea = _peticion(caplog)
    assert linea["ruta"] == "/prueba/con-id/{id_}"
    assert "radicado-2026-000123" not in json.dumps(_lineas(caplog))


def test_una_ruta_inexistente_no_se_registra_con_su_direccion(
    cliente: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    cliente.get("/personas/ana.perez@ejemplo.com")
    assert _peticion(caplog)["ruta"] == "(sin_ruta)"
    assert "ana.perez" not in json.dumps(_lineas(caplog))


def test_sin_datos_personales_en_el_registro(
    cliente: TestClient, perfiles: PerfilesSimulados, caplog: pytest.LogCaptureFixture
) -> None:
    """Ni consulta, ni cuerpo, ni cabecera Authorization, ni el id del usuario, ni el mensaje de una excepción."""
    caplog.set_level(logging.DEBUG, logger="control_entes")
    sub = perfiles.agregar(Rol.ADMIN)
    token = token_de(sub)
    cliente.get("/prueba/solo-admin?correo=ana@ejemplo.com&cedula=1144000000", headers=cabecera(token))
    cliente.post("/prueba/conflicto", json={"nombre": "Ana Pérez", "celular": "3001234567"})
    cliente.get("/prueba/explota", headers={"Cookie": "sesion=secretisima"})
    texto = json.dumps(_lineas(caplog))
    for prohibido in (
        "ana@ejemplo.com",
        "1144000000",
        "Ana Pérez",
        "3001234567",
        token,
        sub,
        "secretisima",
        "datos personales",
        "Bearer",
    ):
        assert prohibido not in texto, prohibido


def test_el_rol_queda_en_la_linea_de_la_peticion(
    cliente: TestClient, perfiles: PerfilesSimulados, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    sub = perfiles.agregar(Rol.ALCALDE, factor=True)
    cliente.get("/prueba/cualquiera", headers=cabecera(token_de(sub)))
    assert _peticion(caplog)["rol"] == "alcalde"


def test_un_error_no_controlado_se_registra_sin_su_mensaje(
    cliente: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    r = cliente.get("/prueba/explota")
    error = next(linea for linea in _lineas(caplog) if linea["evento"] == "error_no_controlado")
    assert error["id_peticion"] == r.headers["x-request-id"]
    assert error["tipo"] == "RuntimeError"
    assert any("tests" in u or "ayudas.py" in u for u in error["ubicacion"])
    assert _peticion(caplog)["estado"] == 500


def test_formato_json_una_linea_por_registro() -> None:
    registro = logging.LogRecord("control_entes", logging.INFO, __file__, 1, "evento_x", None, None)
    registro.datos = {"clave": "valor", "ñ": "tilde"}
    linea = FormatoJson().format(registro)
    assert "\n" not in linea
    assert json.loads(linea)["clave"] == "valor"
    assert json.loads(linea)["ñ"] == "tilde"


def test_plantilla_de_ruta_con_parametro_de_varios_segmentos() -> None:
    scope = {
        "route": object(),
        "path": "/a/soportes/2026/03/archivo.pdf",
        "path_params": {"ruta": "2026/03/archivo.pdf"},
    }
    assert plantilla_de_ruta(scope) == "/a/soportes/{ruta}"
