"""AD-34 (DISENO_BACKEND §27): los datos de una subida viajan con el archivo en el cuerpo, nunca en la dirección."""

from __future__ import annotations

import json
from typing import Annotated, Any

import pytest
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, Field
from starlette.types import Message

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO, TOPE_LINEA_DE_DATOS, leer_datos_y_archivo
from control_entes.core.errores import ErrorApi
from control_entes.core.sesion import Rol
from control_entes.main import crear_app
from tests.ayudas import PerfilesSimulados, VerificadorSimulado, cabecera, subida, token_de
from tests.conftest import config_de_prueba

pytestmark = pytest.mark.anyio
TOPE = 100


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


class Datos(BaseModel):
    model_config = ConfigDict(extra="forbid")

    texto: Annotated[str, Field(max_length=30)] = ""


def _peticion(*trozos: bytes, tipo: str = TIPO_DATOS_Y_ARCHIVO) -> Request:
    pendientes = list(trozos)

    async def receive() -> Message:
        return {"type": "http.request", "body": pendientes.pop(0), "more_body": bool(pendientes)}

    return Request({"type": "http", "headers": [(b"content-type", tipo.encode())]}, receive)


async def _leer(*trozos: bytes, tipo: str = TIPO_DATOS_Y_ARCHIVO) -> tuple[str, bytes]:
    datos, archivo = await leer_datos_y_archivo(_peticion(*trozos, tipo=tipo), Datos, TOPE, "muy grande")
    return datos.texto, archivo


async def test_llega_igual_sin_importar_como_se_parta_en_trozos() -> None:
    archivo = b"%PDF-\n\x00\xff\r\n\n fin"
    cuerpo = json.dumps({"texto": "línea 1\nlínea 2 ñ"}, ensure_ascii=False).encode() + b"\n" + archivo
    for corte in range(len(cuerpo) + 1):
        assert await _leer(cuerpo[:corte], cuerpo[corte:]) == ("línea 1\nlínea 2 ñ", archivo)
    assert await _leer(*[bytes([b]) for b in cuerpo]) == ("línea 1\nlínea 2 ñ", archivo)


async def test_sin_archivo_y_con_parametros_en_el_tipo() -> None:
    assert await _leer(b"{}\n", tipo=TIPO_DATOS_Y_ARCHIVO.upper() + "; v=1") == ("", b"")


@pytest.mark.parametrize(
    ("cuerpo", "tipo"),
    [
        (b"{}\n%PDF-", "application/pdf"),  # la forma anterior: datos en la dirección y el PDF solo
        (b"{}\n", ""),
        (b"{}", TIPO_DATOS_Y_ARCHIVO),  # sin el salto de línea
        (b"", TIPO_DATOS_Y_ARCHIVO),
        (b"no es json\n", TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "a", "otro": 1}\n', TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "' + b"a" * 31 + b'"}\n', TIPO_DATOS_Y_ARCHIVO),
        (b'{"texto": "' + b"a" * TOPE_LINEA_DE_DATOS + b'"}\n', TIPO_DATOS_Y_ARCHIVO),
    ],
)
async def test_lo_mal_formado_es_422_de_validacion(cuerpo: bytes, tipo: str) -> None:
    with pytest.raises(RequestValidationError) as error:
        await _leer(cuerpo, tipo=tipo)
    assert all(set(e) == {"loc", "type"} for e in error.value.errors())  # sin lo que escribió la persona


async def test_el_archivo_tiene_su_tope_exacto() -> None:
    assert len((await _leer(b"{}\n" + b"x" * TOPE))[1]) == TOPE
    with pytest.raises(ErrorApi) as error:
        await _leer(b"{}\n" + b"x" * TOPE, b"x")
    assert (error.value.estado, error.value.detalle) == (413, "muy grande")


def _parametros() -> list[tuple[str, str, dict[str, Any]]]:
    rutas = crear_app(config_de_prueba()).openapi()["paths"]
    return [
        (f"{metodo.upper()} {ruta}", p["name"], p["schema"])
        for ruta, operaciones in rutas.items()
        for metodo, op in operaciones.items()
        for p in op.get("parameters", [])
        if p["in"] != "header"
    ]


def test_ninguna_ruta_recibe_texto_libre_en_la_direccion() -> None:
    """Candado: en la dirección solo van identificadores, números y fechas. Un texto libre (búsqueda, nombre de archivo,
    radicado) va en el cuerpo: la dirección completa queda escrita en los servidores intermedios."""
    texto_libre = [
        (operacion, nombre)
        for operacion, nombre, esquema in _parametros()
        if any(
            e.get("type") == "string" and not {"format", "enum", "const", "pattern"} & set(e)
            for e in esquema.get("anyOf", [esquema])
        )
    ]
    # La excepción: el nombre de una copia de seguridad es una fecha, no un dato de una persona
    assert texto_libre == [("GET /api/v1/sistema/respaldos/{nombre}/enlace", "nombre")]


def test_la_forma_anterior_responde_el_422_que_la_3_0_sabe_que_no_guardo_nada() -> None:
    perfiles = PerfilesSimulados()
    enlace = cabecera(token_de(perfiles.agregar(Rol.ENLACE)))
    app = crear_app(config_de_prueba(), verificador=VerificadorSimulado(), perfiles=perfiles)
    ruta = "/api/v1/requerimientos/00000000-0000-4000-8000-00000000ffff/cierre"
    with TestClient(app) as c:
        vieja = c.post(
            f"{ruta}?orfeo=2026&fecha=2026-10-05",
            content=b"%PDF-1.4",
            headers={**enlace, "Content-Type": "application/pdf"},
        )
        assert (vieja.status_code, vieja.json()["codigo"]) == (422, "datos_invalidos")
        assert vieja.json()["errores"] == [{"campo": "body.formato", "tipo": "datos_y_archivo"}]
        nueva = c.post(ruta, **subida({"orfeo": "2026", "fecha": "2026-10-05"}, b"%PDF-1.4", enlace))
        assert "errores" not in nueva.json()  # pasó el formato: lo que falta en esta prueba es la base
