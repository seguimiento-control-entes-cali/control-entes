"""H-2, H-3 y H-4 de la validación del PR #138 (``docs/backend/VALIDACION_PR_138.md``; DISENO_BACKEND §23).

* H-2: ``Content-Length`` con dígitos no ASCII («²») ya no hace fallar con ``ValueError`` las lecturas binarias de
  catálogos, planes y requerimientos (``int("²")`` falla aunque ``"²".isdigit()`` sea True).
* H-3: el 413 por ``Content-Length`` (antes del enrutador) se registra con la PLANTILLA de la ruta, no «(sin_ruta)».
* H-4: el título del 413 sirve para archivos y para cuerpos JSON; el ``detail`` de cada ruta no cambia.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

import pytest
from fastapi import Request
from pydantic import BaseModel
from starlette.types import Message, Scope

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO, leer_datos_y_archivo
from control_entes.core.errores import Codigo, ErrorApi, cuerpo_problema
from control_entes.core.registro import FormatoJson
from control_entes.core.tope_cuerpo import entero_de_content_length
from control_entes.main import crear_app
from control_entes.modules.catalogos.api import rutas as rutas_catalogos
from control_entes.modules.catalogos.dominio.modelos import MENSAJE_PLANTILLA_GRANDE
from tests.ayudas import PerfilesSimulados, VerificadorSimulado
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _scope(metodo: str, ruta: str, cabeceras: list[tuple[bytes, bytes]]) -> Scope:
    return {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": metodo,
        "scheme": "http",
        "path": ruta,
        "raw_path": ruta.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": cabeceras,
        "server": ("backend.prueba", 80),
        "client": ("127.0.0.1", 1234),
    }


# --- H-2 ------------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("texto", "esperado"),
    [
        ("12", 12),
        (" 12 ", 12),
        ("0", 0),
        ("", None),
        ("²", None),
        ("1²", None),
        ("١٢", None),
        ("-1", None),
        ("1e3", None),
    ],
)
def test_entero_de_content_length_solo_digitos_ascii(texto: str, esperado: int | None) -> None:
    assert "²".isdigit()  # la trampa: isdigit() acepta dígitos que int() no lee
    assert "١".isdigit()
    assert entero_de_content_length(texto) == esperado


def _request(content_length: str, cuerpo: bytes) -> Request:
    enviado = False

    async def receive() -> Message:
        nonlocal enviado
        if enviado:
            return {"type": "http.request", "body": b"", "more_body": False}
        enviado = True
        return {"type": "http.request", "body": cuerpo, "more_body": False}

    cabeceras = [(b"content-length", content_length.encode("utf-8")), (b"content-type", TIPO_DATOS_Y_ARCHIVO.encode())]
    return Request(_scope("PUT", "/x", cabeceras), receive)


LECTORES: dict[str, Callable[[Request], Awaitable[bytes]]] = {
    "catalogos": lambda r: rutas_catalogos._cuerpo_con_limite(r, 100),
    "datos_y_archivo": lambda r: _archivo_de(r),  # planes y requerimientos (AD-34)
}


class _SinDatos(BaseModel):
    pass


async def _archivo_de(request: Request) -> bytes:
    _, archivo = await leer_datos_y_archivo(request, _SinDatos, 100, "grande")
    return archivo


@pytest.mark.parametrize("modulo", sorted(LECTORES))
async def test_content_length_no_ascii_no_rompe_la_lectura(modulo: str) -> None:
    """Antes: ``"²".isdigit()`` → ``int("²")`` → ``ValueError`` (500). Ahora se ignora la cabecera y se cuenta."""
    linea = b"{}\n" if modulo == "datos_y_archivo" else b""
    assert await LECTORES[modulo](_request("²", linea + b"%PDF-1.4 abc")) == b"%PDF-1.4 abc"


@pytest.mark.parametrize("modulo", sorted(LECTORES))
async def test_content_length_ascii_mayor_sigue_dando_413(modulo: str) -> None:
    with pytest.raises(ErrorApi) as error:
        await LECTORES[modulo](_request("99999999999", b"x"))
    assert error.value.estado == 413


# --- H-3 ------------------------------------------------------------------------------------------------------------


async def _llamar_crudo(metodo: str, ruta: str, content_length: str) -> int:
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())
    enviados: list[Message] = []

    async def receive() -> Message:
        return {"type": "http.request", "body": b"{}", "more_body": False}

    async def send(mensaje: Message) -> None:
        enviados.append(mensaje)

    cabeceras = [(b"content-type", b"application/json"), (b"content-length", content_length.encode())]
    await app(_scope(metodo, ruta, cabeceras), receive, send)
    return int(next(m for m in enviados if m["type"] == "http.response.start")["status"])


def _linea_peticion(caplog: pytest.LogCaptureFixture) -> dict[str, Any]:
    formato = FormatoJson()
    lineas = [json.loads(formato.format(r)) for r in caplog.records if r.name == "control_entes"]
    return next(linea for linea in lineas if linea["evento"] == "peticion")


async def test_el_413_por_content_length_registra_la_plantilla_de_la_ruta(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    ruta_real = "/api/v1/catalogos/entes/987654"  # el id escrito por el cliente NO se registra
    assert await _llamar_crudo("PUT", ruta_real, "999999999") == 413
    linea = _linea_peticion(caplog)
    assert linea["ruta"] == "/api/v1/catalogos/entes/{ente_id}"
    assert linea["estado"] == 413
    assert "987654" not in json.dumps(linea)


async def test_el_413_de_una_ruta_inexistente_sigue_sin_ruta(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.INFO, logger="control_entes")
    assert await _llamar_crudo("POST", "/personas/ana.perez@ejemplo.com", "999999999") == 413
    linea = _linea_peticion(caplog)
    assert linea["ruta"] == "(sin_ruta)"
    assert "ana.perez" not in json.dumps(linea)


# --- H-4 ------------------------------------------------------------------------------------------------------------


def test_el_titulo_del_413_sirve_para_archivos_y_para_json() -> None:
    cuerpo = cuerpo_problema(413, MENSAJE_PLANTILLA_GRANDE, Codigo.DATOS_INVALIDOS, "/x", "id")
    assert cuerpo["title"] == "Contenido demasiado grande"
    assert "Archivo" not in cuerpo["title"]
    assert cuerpo["detail"] == MENSAJE_PLANTILLA_GRANDE  # el mensaje que ya muestra la 3.0 no cambia
