"""B-23: la descarga REAL (``descargar_http``, biblioteca estándar) contra un servidor JWKS falso en 127.0.0.1.

El servidor corre en un hilo de la propia prueba, en un puerto libre elegido por el sistema, y se apaga al
terminar. Nada sale del equipo y nada toca Supabase. La parte que firma con ES256 se omite si falta ``cryptography``.
"""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

import pytest

from control_entes.core.sesion import AutenticacionNoDisponible
from control_entes.core.supabase_auth import ErrorDeRed, VerificadorSupabase, descargar_http
from tests.ayudas_auth import claims_validos, config_auth, token_manual

pytestmark = pytest.mark.anyio

Manejador = Callable[[BaseHTTPRequestHandler], None]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@contextmanager
def servidor(manejador: Manejador) -> Iterator[tuple[str, list[str]]]:
    """Devuelve (dirección base, lista de rutas pedidas). ``manejador`` atiende cada GET."""
    pedidas: list[str] = []

    class Atiende(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            pedidas.append(self.path)
            manejador(self)

        def log_message(self, format: str, *args: Any) -> None:  # silencio
            return

    http = ThreadingHTTPServer(("127.0.0.1", 0), Atiende)
    hilo = threading.Thread(target=http.serve_forever, daemon=True)
    hilo.start()
    try:
        yield f"http://127.0.0.1:{http.server_address[1]}", pedidas
    finally:
        http.shutdown()
        http.server_close()
        hilo.join(timeout=5)


def responder(h: BaseHTTPRequestHandler, estado: int, cuerpo: bytes, cabeceras: dict[str, str] | None = None) -> None:
    h.send_response(estado)
    for nombre, valor in (cabeceras or {}).items():
        h.send_header(nombre, valor)
    h.send_header("Content-Length", str(len(cuerpo)))
    h.end_headers()
    h.wfile.write(cuerpo)


async def test_descarga_un_json_por_get() -> None:
    with servidor(lambda h: responder(h, 200, b'{"keys": []}')) as (base, pedidas):
        r = await descargar_http(f"{base}/auth/v1/.well-known/jwks.json", {"Accept": "application/json"}, 2.0, 1000)
    assert (r.estado, r.cuerpo) == (200, b'{"keys": []}')
    assert pedidas == ["/auth/v1/.well-known/jwks.json"]


@pytest.mark.parametrize("estado", [401, 404, 500, 503])
async def test_los_errores_http_se_devuelven_como_estado(estado: int) -> None:
    with servidor(lambda h: responder(h, estado, b"detalle interno")) as (base, _):
        r = await descargar_http(f"{base}/x", {}, 2.0, 1000)
    assert r.estado == estado
    assert r.cuerpo == b""  # el cuerpo de un error no se lee ni se guarda


async def test_no_sigue_redirecciones() -> None:
    with servidor(lambda h: responder(h, 302, b"", {"Location": "http://127.0.0.1:9/otra"})) as (base, pedidas):
        r = await descargar_http(f"{base}/x", {}, 2.0, 1000)
    assert r.estado == 302
    assert pedidas == ["/x"]


async def test_respuesta_demasiado_grande_se_rechaza() -> None:
    with servidor(lambda h: responder(h, 200, b"x" * 5000)) as (base, _), pytest.raises(ErrorDeRed, match="grande"):
        await descargar_http(f"{base}/x", {}, 2.0, 1000)


async def test_tiempo_agotado_se_rechaza_sin_colgar() -> None:
    def lento(h: BaseHTTPRequestHandler) -> None:
        time.sleep(1.5)
        responder(h, 200, b"{}")

    inicio = time.monotonic()
    with servidor(lento) as (base, _), pytest.raises(ErrorDeRed):
        await descargar_http(f"{base}/x", {}, 0.3, 1000)
    assert time.monotonic() - inicio < 3


async def test_puerto_cerrado_es_error_de_red() -> None:
    with servidor(lambda h: responder(h, 200, b"{}")) as (base, _):
        pass  # el servidor ya se apagó
    with pytest.raises(ErrorDeRed):
        await descargar_http(f"{base}/x", {}, 1.0, 1000)


@pytest.mark.parametrize(
    "url",
    [
        "file:///etc/passwd",
        "ftp://127.0.0.1/x",
        "http://example.com/x",  # http solo a localhost
        "http://127.0.0.1.example.com/x",
        "http://localhost@evil.example/x",
        "gopher://127.0.0.1/",
        "",
        "//127.0.0.1/x",
        "https://",
    ],
)
async def test_direcciones_no_permitidas_ni_se_intentan(url: str) -> None:
    with pytest.raises(ErrorDeRed):
        await descargar_http(url, {}, 1.0, 1000)


async def test_verificador_con_servidor_real_firma_es256() -> None:
    pytest.importorskip("cryptography", reason="falta cryptography (pyjwt[crypto]): ver DISENO_BACKEND.md §14.8")
    from tests.ayudas_auth import par_ec

    par = par_ec()
    cuerpo = json.dumps({"keys": [par.jwk]}).encode()
    with servidor(lambda h: responder(h, 200, cuerpo)) as (base, pedidas):
        config = config_auth(jwks_url=f"{base}/auth/v1/.well-known/jwks.json")
        v = VerificadorSupabase(config)  # descargador REAL
        sesion = await v.verificar(par.firmar(claims_validos(aal="aal2")))
        assert sesion.aal == "aal2"
        assert (await v.verificar(par.firmar(claims_validos()))).aal == "aal2"
        assert pedidas == ["/auth/v1/.well-known/jwks.json"]  # una sola descarga para dos peticiones
        await v.cerrar()


async def test_verificador_con_servidor_caido_da_503() -> None:
    with servidor(lambda h: responder(h, 500, b"")) as (base, pedidas):
        v = VerificadorSupabase(config_auth(jwks_url=f"{base}/jwks"))
        token = token_manual({"alg": "ES256", "kid": "k"}, claims_validos(), b"x")
        with pytest.raises(AutenticacionNoDisponible):
            await v.verificar(token)
        with pytest.raises(AutenticacionNoDisponible):
            await v.verificar(token)
        assert pedidas == ["/jwks"]  # el segundo intento cae dentro de la espera mínima
        await v.cerrar()
