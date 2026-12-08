"""O2 (DISENO_BACKEND §22): pruebas que agregó el VALIDADOR del PR #138 (docs/backend/VALIDACION_PR_138.md).

Cubren huecos que las mutaciones del validador dejaron vivos o casi vivos en ``test_tope_cuerpo.py``:

* el trozo que pasa del tope es el ÚLTIMO (``more_body`` falso): si no se corta al contarlo, la ruta lo recibe entero
  (refuerza la M2 del implementador, que solo detectaba una prueba);
* detrás de un proxy con ``root_path`` las rutas con tope propio conservan su tope (no caen al de 2 MiB);
* el tope va por método: la misma dirección con otro método usa el de defecto;
* un ``Content-Length`` con dígitos que no son ASCII (``²``, byte 0xB2 en latin-1) no tumba el middleware.
"""

from __future__ import annotations

from typing import Any

import pytest

from control_entes.core.config import TOPE_CUERPO_POR_DEFECTO, VAR_TOPE_CUERPO, Config, ErrorConfiguracion
from control_entes.core.tope_cuerpo import mensaje_por_defecto
from control_entes.modules.historico.api.rutas import TOPE_BYTES_CARGA
from tests.unit.test_tope_cuerpo import BASE, ENTES, _app, _es_problema_413, _llamar

pytestmark = pytest.mark.anyio

CARGAS = "/api/v1/historico/cargas"  # tope propio de 48,8 MB
JSON = {"content-type": "application/json"}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


async def test_un_solo_trozo_final_mayor_que_el_tope_sin_content_length_da_413() -> None:
    # Un solo trozo con more_body falso: la ruta no vuelve a pedir nada, así que solo el corte AL CONTAR lo detiene.
    estado, heads, cuerpo, leidos = await _llamar(_app(), "POST", ENTES, [b" " * (TOPE_CUERPO_POR_DEFECTO + 1)], JSON)
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))
    assert leidos == 1


async def test_el_ultimo_trozo_que_cruza_el_tope_da_413_aunque_no_haya_mas() -> None:
    trozos = [b" " * (TOPE_CUERPO_POR_DEFECTO - 10), b" " * 11]  # el último cruza por 1 byte y no hay más
    estado, heads, cuerpo, _ = await _llamar(_app(), "POST", ENTES, trozos, JSON)
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))


async def test_con_root_path_la_ruta_conserva_su_tope_propio() -> None:
    app = _app()
    # Detrás de un proxy (uvicorn --root-path /backend) el scope trae la dirección con el prefijo.
    tres_mb = 3 * 1024 * 1024
    estado, _, _, _ = await _llamar_con_raiz(app, "/backend", CARGAS, tres_mb)
    assert estado == 422  # pasa el tope (3 MB < 48,8 MB): FastAPI lee el cuerpo (solo espacios: JSON no válido)
    estado, heads, cuerpo, _ = await _llamar_con_raiz(app, "/backend", ENTES, tres_mb)
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))


async def _llamar_con_raiz(app: object, raiz: str, ruta: str, declarado: int) -> tuple[int, dict[str, str], bytes, int]:
    from starlette.types import Message

    enviados: list[Message] = []
    restante = declarado

    async def receive() -> Message:
        nonlocal restante
        trozo = min(restante, 1024 * 1024)
        restante -= trozo
        return {"type": "http.request", "body": b" " * trozo, "more_body": restante > 0}

    async def send(m: Message) -> None:
        enviados.append(m)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": raiz + ruta,
        "raw_path": (raiz + ruta).encode(),
        "root_path": raiz,
        "query_string": b"",
        "headers": [(b"content-type", b"application/json"), (b"content-length", str(declarado).encode())],
        "server": ("backend.prueba", 80),
        "client": ("127.0.0.1", 1234),
    }
    await app(scope, receive, send)  # type: ignore[operator]
    inicio = next(m for m in enviados if m["type"] == "http.response.start")
    cuerpo = b"".join(m.get("body", b"") for m in enviados if m["type"] == "http.response.body")
    heads = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in inicio["headers"]}
    return int(inicio["status"]), heads, cuerpo, 0


def test_el_tope_va_por_metodo() -> None:
    tabla = _app().state.topes_cuerpo
    assert tabla.para("POST", CARGAS)[0] == TOPE_BYTES_CARGA
    # Mismo camino, método que no lo declara: tope por defecto (como el enrutador, que distingue por método).
    assert tabla.para("PUT", CARGAS)[0] == TOPE_CUERPO_POR_DEFECTO
    assert tabla.para("GET", CARGAS)[0] == TOPE_CUERPO_POR_DEFECTO


async def test_content_length_con_digitos_no_ascii_no_tumba_el_middleware() -> None:
    # "²".isdigit() es True pero int("²") falla: no debe salir un 500 (se trata como si no hubiera Content-Length).
    estado, _, _, _ = await _llamar(_app(), "POST", ENTES, [b"{}"], {**JSON, "content-length": "²"})
    assert estado == 401
    estado, heads, cuerpo, _ = await _llamar(
        _app(), "POST", ENTES, [b" " * (TOPE_CUERPO_POR_DEFECTO + 1)], {**JSON, "content-length": "²"}
    )
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))


def test_configuracion_del_tope_con_digitos_no_ascii_da_mensaje_claro() -> None:
    with pytest.raises(ErrorConfiguracion, match=VAR_TOPE_CUERPO):
        Config.desde_entorno({**BASE, VAR_TOPE_CUERPO: "²" * 7})


async def test_tras_el_corte_no_se_vuelve_a_leer_aunque_la_app_insista() -> None:
    # Una app que se traga el 413 y vuelve a pedir el cuerpo no debe recibir ni un trozo más del cliente.
    from fastapi import FastAPI

    from control_entes.core.tope_cuerpo import CuerpoDemasiadoGrande, MiddlewareTopeCuerpo, TablaDeTopes

    intentos: list[str] = []

    async def app_terca(scope: Any, receive: Any, send: Any) -> None:
        for _ in range(3):
            try:
                await receive()
            except CuerpoDemasiadoGrande:
                intentos.append("413")
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"ok"})

    tabla = TablaDeTopes(100)
    tabla.cargar(FastAPI())
    _, _, _, leidos = await _llamar(MiddlewareTopeCuerpo(app_terca, tabla), "POST", "/x", [b"a" * 150] * 5)
    assert intentos == ["413", "413", "413"]
    assert leidos == 1  # solo el primer trozo (que ya pasa del tope); los reintentos no piden más
