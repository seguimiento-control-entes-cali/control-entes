"""Subir un archivo con sus datos SIN ponerlos en la dirección (AD-34; DISENO_BACKEND §27).

La dirección completa queda en el registro de los servidores intermedios (proxy, balanceador) y en el historial de
herramientas de red; la descripción de un avance o el nombre de un archivo pueden traer datos personales. Por eso los
datos y el archivo viajan juntos en el CUERPO, sin ``multipart`` (pediría otra biblioteca) ni base64 (un tercio más de
tamaño):

* ``Content-Type: application/vnd.control-entes.datos-y-archivo``;
* primera línea: los datos en JSON (UTF-8), terminada en un salto de línea (``\\n``). Un JSON escrito en una línea nunca
  trae ese salto por dentro: los de un texto se escriben ``\\n``;
* el resto, byte por byte: el archivo. Vacío = sin archivo.

El cuerpo se lee por trozos y se corta en cuanto la línea o el archivo pasan de su tope. Una forma distinta (también la
anterior, con los datos en la dirección) responde el 422 de validación: la 3.0 sabe que nada se guardó y lo hace por
Supabase (``frontend/src/datos/api/cliente.ts``).
"""

from __future__ import annotations

from typing import Any, Final

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, ValidationError

from control_entes.core.errores import Codigo, ErrorApi
from control_entes.core.tope_cuerpo import entero_de_content_length, tope_de_cuerpo

TIPO_DATOS_Y_ARCHIVO: Final = "application/vnd.control-entes.datos-y-archivo"
# 2000 caracteres (el texto más largo) son 24 KB si todos van escapados (``\\uXXXX\\uXXXX``); sobra para los demás
TOPE_LINEA_DE_DATOS: Final = 64 * 1024


def documentar_subida(datos: type[BaseModel], tope_archivo: int, mensaje: str) -> dict[str, Any]:
    """``openapi_extra`` de una ruta que recibe datos y archivo: el formato, el esquema de los datos y el tope."""
    cuerpo = {
        "type": "string",
        "format": "binary",
        "description": "Primera línea: los datos en JSON (x-datos) y un salto de línea. Después, los bytes del archivo.",
        "x-datos": datos.model_json_schema(),
    }
    return {
        "requestBody": {"required": True, "content": {TIPO_DATOS_Y_ARCHIVO: {"schema": cuerpo}}},
        **tope_de_cuerpo(tope_archivo + TOPE_LINEA_DE_DATOS, mensaje),
    }


def _invalido(campo: str, tipo: str) -> RequestValidationError:
    return RequestValidationError([{"loc": ("body", campo), "type": tipo}])


async def leer_datos_y_archivo[T: BaseModel](
    request: Request, modelo: type[T], tope_archivo: int, mensaje: str
) -> tuple[T, bytes]:
    """Los datos ya validados y el archivo (``b""`` si no hay). 413 con ``mensaje`` si el archivo pasa de su tope."""
    tipo = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if tipo != TIPO_DATOS_Y_ARCHIVO:
        raise _invalido("formato", "datos_y_archivo")
    declarado = entero_de_content_length(request.headers.get("content-length", ""))
    if declarado is not None and declarado > tope_archivo + TOPE_LINEA_DE_DATOS:
        raise ErrorApi(413, mensaje, Codigo.DATOS_INVALIDOS)

    linea, archivo = bytearray(), bytearray()
    en_linea = True
    async for trozo in request.stream():
        if en_linea:
            antes, salto, resto = trozo.partition(b"\n")
            linea.extend(antes)
            if len(linea) > TOPE_LINEA_DE_DATOS:
                raise _invalido("datos", "demasiado_largos")
            en_linea = not salto
            archivo.extend(resto)
        else:
            archivo.extend(trozo)
        if len(archivo) > tope_archivo:
            raise ErrorApi(413, mensaje, Codigo.DATOS_INVALIDOS)
    if en_linea:
        raise _invalido("datos", "sin_salto_de_linea")
    try:
        datos = modelo.model_validate_json(bytes(linea))
    except ValidationError as exc:
        # Sin ``input`` ni ``ctx``: el manejador solo usa la ubicación y el tipo, y nada de lo recibido debe quedar
        raise RequestValidationError(
            [{"loc": ("body", *e["loc"]), "type": e["type"]} for e in exc.errors(include_input=False)]
        ) from None
    return datos, bytes(archivo)
