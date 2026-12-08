"""AD-37 y AD-41 (DISENO_BACKEND §23): cabeceras de seguridad en TODA respuesta y 404/405 en español.

* Recorre TODAS las rutas de ``openapi.json`` (cada método), sin sesión y con un perfil activo: cada respuesta, sea cual
  sea su código, trae ``nosniff``, ``no-referrer`` y ``no-store`` una sola vez.
* Lo mismo para los errores que no salen de una ruta: 404, 405, 413 (antes del enrutador), 500 (lo arma el registro),
  la respuesta previa de CORS y ``/docs`` (solo fuera de producción).
* 404 y 405 del enrutador con el mismo formato RFC 9457 de los demás errores, en español.
"""

from __future__ import annotations

import json
import re
from typing import Any

import pytest
from fastapi.testclient import TestClient
from starlette.types import Message, Scope

from control_entes.core.cabeceras_seguridad import CABECERAS_DE_SEGURIDAD, con_cabeceras_de_seguridad
from control_entes.core.config import TOPE_CUERPO_POR_DEFECTO, Config
from control_entes.core.errores import TIPO_CONTENIDO
from control_entes.core.sesion import Rol
from control_entes.herramientas.openapi import openapi_de_referencia
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, agregar_rutas_de_prueba, cabecera, token_de
from tests.conftest import config_de_prueba

ESPERADAS = {"x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store"}


def _revisar(cabeceras: list[tuple[str, str]], quien: str) -> None:
    """Cada cabecera de seguridad presente UNA vez y con su valor."""
    for nombre, valor in ESPERADAS.items():
        valores = [v for k, v in cabeceras if k.lower() == nombre]
        assert valores == [valor], f"{quien}: {nombre} = {valores}"
    assert not [k for k, _ in cabeceras if k.lower() == "server"], f"{quien}: la aplicación no pone «server»"


def _cabeceras(r: Any) -> list[tuple[str, str]]:
    return list(r.headers.multi_items())


def _con_valores(plantilla: str) -> str:
    """Cada ``{parametro}`` con un valor fijo (número o uuid según el nombre)."""

    def valor(m: re.Match[str]) -> str:
        nombre = m.group(1)
        return (
            "1"
            if nombre in {"ente_id", "dependencia_id", "requerimiento_id"}
            else "00000000-0000-4000-8000-000000000000"
        )

    return re.sub(r"\{([^}]+)\}", valor, plantilla)


def _rutas_del_contrato() -> list[tuple[str, str]]:
    return sorted(
        (metodo.upper(), ruta) for ruta, metodos in openapi_de_referencia()["paths"].items() for metodo in metodos
    )


@pytest.mark.parametrize("perfil", ["sin_sesion", "admin"])
def test_toda_ruta_del_contrato_responde_con_las_cabeceras_de_seguridad(perfil: str) -> None:
    perfiles = PerfilesSimulados()
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    h = cabecera(token_de(perfiles.agregar(Rol.ADMIN))) if perfil == "admin" else {}
    rutas = _rutas_del_contrato()
    assert len(rutas) > 60  # la prueba no es vacía (todas las rutas del contrato)
    with TestClient(app, raise_server_exceptions=False) as cliente:
        for metodo, ruta in rutas:
            r = cliente.request(metodo, _con_valores(ruta), headers=h, json={} if metodo != "GET" else None)
            _revisar(_cabeceras(r), f"{metodo} {ruta} → {r.status_code}")


def test_errores_fuera_de_las_rutas_tambien_traen_las_cabeceras() -> None:
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())
    agregar_rutas_de_prueba(app)
    with TestClient(app, raise_server_exceptions=False) as cliente:
        casos = {
            "404": cliente.get("/no/existe"),
            "405": cliente.post("/salud"),
            "500": cliente.get("/prueba/explota"),
            "413 leyendo": cliente.post("/api/v1/catalogos/entes", content=b"x" * (TOPE_CUERPO_POR_DEFECTO + 1)),
            "CORS previa": cliente.options(
                "/salud", headers={"Origin": "https://app.ejemplo.test", "Access-Control-Request-Method": "GET"}
            ),
            "docs": cliente.get("/docs"),
            "openapi": cliente.get("/openapi.json"),
        }
    assert casos["500"].status_code == 500
    assert casos["413 leyendo"].status_code == 413
    for nombre, r in casos.items():
        _revisar(_cabeceras(r), nombre)


@pytest.mark.anyio
async def test_el_413_por_content_length_antes_del_enrutador_trae_las_cabeceras() -> None:
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())
    enviados: list[Message] = []

    async def receive() -> Message:
        return {"type": "http.request", "body": b"{}", "more_body": False}

    async def send(mensaje: Message) -> None:
        enviados.append(mensaje)

    scope: Scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/v1/catalogos/entes",
        "raw_path": b"/api/v1/catalogos/entes",
        "root_path": "",
        "query_string": b"",
        "headers": [(b"content-type", b"application/json"), (b"content-length", b"999999999")],
        "server": ("backend.prueba", 80),
        "client": ("127.0.0.1", 1234),
    }
    await app(scope, receive, send)
    inicio = next(m for m in enviados if m["type"] == "http.response.start")
    assert inicio["status"] == 413
    _revisar([(k.decode("latin-1"), v.decode("latin-1")) for k, v in inicio["headers"]], "413 por Content-Length")


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def test_una_cabecera_que_fija_la_ruta_se_respeta_y_no_se_duplica() -> None:
    propias = [(b"cache-control", b"private, max-age=60"), (b"X-Content-Type-Options", b"nosniff")]
    resultado = con_cabeceras_de_seguridad(list(propias))
    assert resultado[:2] == propias
    nombres = [n.lower() for n, _ in resultado]
    assert nombres.count(b"cache-control") == 1
    assert nombres.count(b"x-content-type-options") == 1
    assert (b"referrer-policy", b"no-referrer") in resultado
    assert {n for n, _ in CABECERAS_DE_SEGURIDAD} == {k.encode() for k in ESPERADAS}


def test_sin_hsts_ni_csp_a_proposito() -> None:
    """HSTS va en el proxy de DATIC (TLS); CSP rompería /docs (CDN). Ver core/cabeceras_seguridad.py."""
    nombres = {n for n, _ in CABECERAS_DE_SEGURIDAD}
    assert b"strict-transport-security" not in nombres
    assert b"content-security-policy" not in nombres


# --- AD-41: 404 y 405 del enrutador en español, RFC 9457 ------------------------------------------------------------


def _problema(r: Any, estado: int) -> dict[str, Any]:
    assert r.status_code == estado, r.text
    assert r.headers["content-type"].startswith(TIPO_CONTENIDO)
    cuerpo: dict[str, Any] = r.json()
    assert set(cuerpo) == {"type", "title", "status", "detail", "instance", "codigo", "id_peticion"}
    assert cuerpo["status"] == estado
    assert cuerpo["id_peticion"] == r.headers["x-request-id"]
    texto = json.dumps(cuerpo, ensure_ascii=False)
    assert "Not Found" not in texto
    assert "Method Not Allowed" not in texto
    return cuerpo


@pytest.mark.parametrize("entorno", ["desarrollo", "produccion"])
def test_ruta_inexistente_404_en_espanol(entorno: str) -> None:
    origenes = () if entorno == "produccion" else ("https://app.ejemplo.test",)
    app = crear_app(Config(entorno=entorno, origenes_permitidos=origenes))  # type: ignore[arg-type]
    with TestClient(app) as cliente:
        for ruta in ("/no/existe", "/api/v1/no-existe", "/api/v1/planes/documentos/..%2F..%2Fx/contenido"):
            cuerpo = _problema(cliente.get(ruta), 404)
            assert cuerpo["title"] == "No encontrado"
            assert cuerpo["detail"] == "La dirección solicitada no existe."
            assert cuerpo["codigo"] == "no_encontrado"


def test_metodo_no_permitido_405_en_espanol_y_con_allow(cliente: TestClient) -> None:
    r = cliente.delete("/salud")
    cuerpo = _problema(r, 405)
    assert cuerpo["title"] == "Método no permitido"
    assert cuerpo["detail"] == "Esta dirección no admite el método usado."
    assert cuerpo["codigo"] == "otro"
    assert r.headers["allow"] == "GET"


def test_el_detalle_propio_de_una_ruta_no_se_cambia(cliente: TestClient) -> None:
    """Un 404 de negocio (texto propio) sigue con su texto: solo se traduce el texto por defecto en inglés."""
    from control_entes.core.errores import detalle_en_espanol

    assert detalle_en_espanol(404, "El plan no existe.") == "El plan no existe."
    assert detalle_en_espanol(404, "Not Found") == "La dirección solicitada no existe."
    assert detalle_en_espanol(404, "") == "La dirección solicitada no existe."
    assert detalle_en_espanol(400, "Bad Request") == "Petición no válida."
    assert detalle_en_espanol(418, "I'm a Teapot") == "No se pudo atender la petición."
