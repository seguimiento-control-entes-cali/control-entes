"""O2 (DISENO_BACKEND §22): tope de BYTES del cuerpo ANTES de leerlo entero y antes de revisar la sesión.

Las llamadas «crudas» (ASGI directo, sin cliente HTTP) permiten contar cuántos trozos del cuerpo llegó a pedir el
backend: así se comprueba que un cuerpo grande NO se lee entero, que es lo que pedía el hallazgo.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.types import Message, Receive, Scope, Send

from control_entes.core.config import (
    TOPE_CUERPO_MAXIMO,
    TOPE_CUERPO_MINIMO,
    TOPE_CUERPO_POR_DEFECTO,
    VAR_TOPE_CUERPO,
    Config,
    ErrorConfiguracion,
)
from control_entes.core.errores import TIPO_CONTENIDO
from control_entes.core.sesion import Rol
from control_entes.core.tope_cuerpo import (
    CuerpoDemasiadoGrande,
    MiddlewareTopeCuerpo,
    TablaDeTopes,
    mensaje_por_defecto,
    tope_de_cuerpo,
)
from control_entes.main import crear_app
from control_entes.modules.catalogos.dominio.modelos import MENSAJE_PLANTILLA_GRANDE, TAMANO_MAXIMO_PLANTILLA
from control_entes.modules.planes.dominio.parte4 import MENSAJE_IMPORTACION_GRANDE, TOPE_BYTES_IMPORTACION
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, token_de
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio

ENTES = "/api/v1/catalogos/entes"  # cuerpo JSON pequeño: usa el tope por defecto
IMPORTACIONES = "/api/v1/planes/importaciones"
ORIGEN = "https://app.ejemplo.test"  # el de config_de_prueba


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def _app(config: Config | None = None) -> FastAPI:
    return crear_app(config or config_de_prueba(), verificador=VerificadorSimulado(), perfiles=PerfilesSimulados())


async def _llamar(
    app: Any, metodo: str, ruta: str, trozos: list[bytes], cabeceras: dict[str, str] | None = None
) -> tuple[int, dict[str, str], bytes, int]:
    """Llama a la app por ASGI con el cuerpo en ``trozos``. Devuelve estado, cabeceras, cuerpo y TROZOS LEÍDOS."""
    pendientes = list(trozos)
    leidos = 0
    enviados: list[Message] = []

    async def receive() -> Message:
        nonlocal leidos
        if not pendientes:
            return {"type": "http.request", "body": b"", "more_body": False}
        leidos += 1
        trozo = pendientes.pop(0)
        return {"type": "http.request", "body": trozo, "more_body": bool(pendientes)}

    async def send(mensaje: Message) -> None:
        enviados.append(mensaje)

    scope: Scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": metodo,
        "scheme": "http",
        "path": ruta,
        "raw_path": ruta.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [(k.lower().encode("latin-1"), v.encode("latin-1")) for k, v in (cabeceras or {}).items()],
        "server": ("backend.prueba", 80),
        "client": ("127.0.0.1", 1234),
    }
    await app(scope, receive, send)
    inicio = next(m for m in enviados if m["type"] == "http.response.start")
    cuerpo = b"".join(m.get("body", b"") for m in enviados if m["type"] == "http.response.body")
    heads = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in inicio["headers"]}
    return int(inicio["status"]), heads, cuerpo, leidos


def _es_problema_413(estado: int, heads: dict[str, str], cuerpo: bytes, detalle: str) -> dict[str, Any]:
    assert estado == 413, cuerpo[:300]
    assert heads["content-type"].startswith(TIPO_CONTENIDO)
    datos: dict[str, Any] = json.loads(cuerpo)
    assert datos["status"] == 413
    assert datos["codigo"] == "datos_invalidos"
    assert datos["detail"] == detalle
    assert datos["id_peticion"]
    assert heads["x-request-id"] == datos["id_peticion"]
    return datos


# --- Content-Length mayor que el tope: 413 sin leer un byte y antes de la sesión ------------------------------------


async def test_content_length_grande_413_sin_leer_el_cuerpo_y_antes_de_la_sesion() -> None:
    app = _app()
    declarado = str(TOPE_CUERPO_POR_DEFECTO + 1)
    estado, heads, cuerpo, leidos = await _llamar(
        app, "POST", ENTES, [b"{}"], {"content-type": "application/json", "content-length": declarado}
    )
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))
    assert leidos == 0  # ni un trozo: se rechazó mirando la cabecera


async def test_importacion_con_content_length_mayor_que_su_tope_413_con_su_mensaje() -> None:
    estado, heads, cuerpo, leidos = await _llamar(
        _app(),
        "POST",
        IMPORTACIONES,
        [b"{}"],
        {"content-type": "application/json", "content-length": str(TOPE_BYTES_IMPORTACION + 1)},
    )
    _es_problema_413(estado, heads, cuerpo, MENSAJE_IMPORTACION_GRANDE)
    assert leidos == 0


async def test_la_importacion_admite_mas_que_el_tope_por_defecto() -> None:
    """Un cuerpo entre el tope por defecto y el de la importación NO se corta (llega a la sesión: 401)."""
    estado, _, _, _ = await _llamar(
        _app(),
        "POST",
        IMPORTACIONES,
        [b"{}"],
        {"content-type": "application/json", "content-length": str(TOPE_CUERPO_POR_DEFECTO + 1)},
    )
    assert estado != 413


async def test_plantilla_conserva_el_mensaje_de_la_3_0_y_se_corta_antes_de_la_sesion() -> None:
    estado, heads, cuerpo, leidos = await _llamar(
        _app(),
        "PUT",
        "/api/v1/catalogos/dependencias/3/plantilla",
        [b"x"],
        {"content-length": str(TAMANO_MAXIMO_PLANTILLA + 1)},
    )
    _es_problema_413(estado, heads, cuerpo, MENSAJE_PLANTILLA_GRANDE)
    assert leidos == 0


def test_el_413_lleva_las_cabeceras_cors() -> None:
    with TestClient(_app()) as cliente:
        r = cliente.post(
            ENTES,
            content=b"x" * (TOPE_CUERPO_POR_DEFECTO + 1),
            headers={"Origin": ORIGEN, "content-type": "text/plain"},
        )
    assert r.status_code == 413
    assert r.headers.get("access-control-allow-origin") == ORIGEN
    assert r.headers["content-type"].startswith(TIPO_CONTENIDO)


def test_tambien_con_sesion_valida_el_cuerpo_grande_se_rechaza() -> None:
    perfiles = PerfilesSimulados()
    sub = perfiles.agregar(Rol.ADMIN, factor=True)
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    with TestClient(app) as cliente:
        r = cliente.post(
            ENTES,
            content=b" " * (TOPE_CUERPO_POR_DEFECTO + 10),
            headers={**cabecera(token_de(sub)), "content-type": "application/json"},
        )
    assert r.status_code == 413
    assert r.json()["detail"] == mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO)


# --- sin Content-Length (por partes): se corta en cuanto pasa del tope -------------------------------------------


async def test_por_partes_sin_content_length_se_corta_al_pasar_el_tope() -> None:
    trozo = b" " * (256 * 1024)
    trozos = [trozo] * 40  # 10 MB en total; el tope por defecto es 2 MB = 8 trozos
    estado, heads, cuerpo, leidos = await _llamar(_app(), "POST", ENTES, trozos, {"content-type": "application/json"})
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))
    assert leidos == 9  # el 9.º pasa del tope; los otros 31 nunca se piden


async def test_content_length_falso_y_pequeno_no_engana() -> None:
    trozos = [b" " * (512 * 1024)] * 8  # 4 MB con una cabecera que dice 10 bytes
    estado, heads, cuerpo, leidos = await _llamar(
        _app(), "POST", ENTES, trozos, {"content-type": "application/json", "content-length": "10"}
    )
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_POR_DEFECTO))
    assert leidos == 5


# --- justo en el tope y vacío: pasan ----------------------------------------------------------------------------


async def test_justo_en_el_tope_pasa_y_un_byte_mas_no() -> None:
    app = _app()
    exacto = [b" " * (TOPE_CUERPO_POR_DEFECTO // 2)] * 2
    estado, _, _, leidos = await _llamar(app, "POST", ENTES, exacto, {"content-type": "application/json"})
    assert estado != 413
    assert leidos == 2
    estado, _, _, _ = await _llamar(
        app,
        "POST",
        ENTES,
        [b" " * TOPE_CUERPO_POR_DEFECTO],
        {"content-type": "application/json", "content-length": str(TOPE_CUERPO_POR_DEFECTO)},
    )
    assert estado != 413
    estado, _, _, _ = await _llamar(app, "POST", ENTES, [*exacto, b" "], {"content-type": "application/json"})
    assert estado == 413


async def test_cuerpo_vacio_y_get_sin_cuerpo_no_se_tocan() -> None:
    app = _app()
    estado, _, _, _ = await _llamar(app, "POST", ENTES, [], {"content-type": "application/json", "content-length": "0"})
    assert estado == 401  # llega a la sesión
    estado, _, _, _ = await _llamar(app, "GET", "/salud", [])
    assert estado == 200


async def test_el_tope_por_defecto_sale_de_la_configuracion() -> None:
    app = _app(Config(entorno="desarrollo", origenes_permitidos=(ORIGEN,), tope_cuerpo_bytes=TOPE_CUERPO_MINIMO))
    estado, heads, cuerpo, _ = await _llamar(
        app,
        "POST",
        ENTES,
        [b"{}"],
        {"content-type": "application/json", "content-length": str(TOPE_CUERPO_MINIMO + 1)},
    )
    _es_problema_413(estado, heads, cuerpo, mensaje_por_defecto(TOPE_CUERPO_MINIMO))
    # La importación conserva su tope propio aunque el de defecto baje.
    estado, _, _, _ = await _llamar(
        app,
        "POST",
        IMPORTACIONES,
        [b"{}"],
        {"content-type": "application/json", "content-length": str(TOPE_CUERPO_MINIMO + 1)},
    )
    assert estado != 413


# --- middleware aislado ----------------------------------------------------------------------------------------------


async def _app_que_lee(scope: Scope, receive: Receive, send: Send) -> None:
    while True:
        m = await receive()
        if not m.get("more_body"):
            break
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"ok"})


async def test_middleware_responde_413_si_la_excepcion_se_escapa() -> None:
    tabla = TablaDeTopes(100)
    tabla.cargar(FastAPI())  # sin rutas: todo usa el de defecto
    estado, heads, cuerpo, leidos = await _llamar(
        MiddlewareTopeCuerpo(_app_que_lee, tabla), "POST", "/x", [b"a" * 60] * 5
    )
    assert (estado, heads["content-type"]) == (413, TIPO_CONTENIDO)
    assert json.loads(cuerpo)["detail"] == mensaje_por_defecto(100)
    assert leidos == 2


async def test_middleware_sin_tabla_cargada_no_atiende() -> None:
    with pytest.raises(RuntimeError, match="no se cargó"):
        await _llamar(MiddlewareTopeCuerpo(_app_que_lee, TablaDeTopes()), "POST", "/x", [b"a"])


def test_tope_de_cuerpo_valida_y_arma_el_fragmento() -> None:
    assert tope_de_cuerpo(10) == {"x-tope-cuerpo-bytes": 10}
    assert tope_de_cuerpo(10, "m") == {"x-tope-cuerpo-bytes": 10, "x-tope-cuerpo-mensaje": "m"}
    with pytest.raises(ValueError, match="positivo"):
        tope_de_cuerpo(0)
    assert issubclass(CuerpoDemasiadoGrande, Exception)
    assert mensaje_por_defecto(2 * 1024 * 1024).endswith("(2 MB).")
    assert mensaje_por_defecto(65536).endswith("(64 KB).")


# --- configuración ---------------------------------------------------------------------------------------------------

BASE = {"CE_ENTORNO": "desarrollo", "CE_ORIGENES_PERMITIDOS": ORIGEN}


def test_configuracion_del_tope() -> None:
    assert Config.desde_entorno(BASE).tope_cuerpo_bytes == TOPE_CUERPO_POR_DEFECTO == 2 * 1024 * 1024
    assert Config.desde_entorno({**BASE, VAR_TOPE_CUERPO: "1048576"}).tope_cuerpo_bytes == 1048576
    for malo in ("abc", "-1", str(TOPE_CUERPO_MINIMO - 1), str(TOPE_CUERPO_MAXIMO + 1), "1e6"):
        with pytest.raises(ErrorConfiguracion, match=VAR_TOPE_CUERPO):
            Config.desde_entorno({**BASE, VAR_TOPE_CUERPO: malo})
