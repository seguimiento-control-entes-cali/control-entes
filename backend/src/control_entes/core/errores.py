"""Errores en formato RFC 9457 (``application/problem+json``) con ``codigo`` estable (paso B-04).

Los códigos compartidos con la 3.0 son los de ``CodigoError`` en ``frontend/src/datos/contratos/index.ts:32``
(``credenciales``, ``codigo``, ``sin_permiso``, ``cuenta_inactiva``, ``red``, ``otro``); una prueba los compara con
ese archivo. Los demás (``no_encontrado``, ``conflicto``, ``datos_invalidos``, ``error_interno``) son propios del
backend: la 3.0 los trata como ``otro``. Los mensajes de la base (en español) se pasan tal cual, como hace hoy
la 3.0 (DISENO_BACKEND §9).
"""

from __future__ import annotations

from enum import StrEnum
from http import HTTPStatus
from typing import Any, cast

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import HTTPConnection

from control_entes.shared.errores import Conflicto, DatosRechazados, ErrorDeNegocio, NoEncontrado, SinPermiso

TIPO_CONTENIDO = "application/problem+json"
PREFIJO_TIPO = "https://control-entes.cali.gov.co/errores/"  # identificador (no se consulta; no es una dirección real)


class Codigo(StrEnum):
    """Código estable de error."""

    # Compartidos con la 3.0 (frontend/src/datos/contratos/index.ts:32)
    CREDENCIALES = "credenciales"
    CODIGO = "codigo"
    SIN_PERMISO = "sin_permiso"
    CUENTA_INACTIVA = "cuenta_inactiva"
    RED = "red"
    OTRO = "otro"
    # Propios del backend
    NO_ENCONTRADO = "no_encontrado"
    CONFLICTO = "conflicto"
    DATOS_INVALIDOS = "datos_invalidos"
    ERROR_INTERNO = "error_interno"
    DEMASIADAS_SOLICITUDES = "demasiadas_solicitudes"


CODIGOS_COMPARTIDOS_CON_LA_3_0: frozenset[Codigo] = frozenset(
    {
        Codigo.CREDENCIALES,
        Codigo.CODIGO,
        Codigo.SIN_PERMISO,
        Codigo.CUENTA_INACTIVA,
        Codigo.RED,
        Codigo.OTRO,
    }
)

_CODIGO_POR_ESTADO: dict[int, Codigo] = {
    401: Codigo.CREDENCIALES,
    403: Codigo.SIN_PERMISO,
    404: Codigo.NO_ENCONTRADO,
    409: Codigo.CONFLICTO,
    413: Codigo.DATOS_INVALIDOS,
    422: Codigo.DATOS_INVALIDOS,
    429: Codigo.DEMASIADAS_SOLICITUDES,
    500: Codigo.ERROR_INTERNO,
    503: Codigo.RED,
    504: Codigo.RED,
}

_TITULOS: dict[int, str] = {
    400: "Petición no válida",
    401: "No autenticado",
    403: "Sin permiso",
    404: "No encontrado",
    405: "Método no permitido",
    409: "Conflicto",
    413: "Contenido demasiado grande",  # archivos y cuerpos JSON (H-4 del PR #138); el `detail` dice cuál
    422: "Datos inválidos",
    429: "Demasiadas solicitudes",
    500: "Error interno",
    503: "Servicio no disponible",
    504: "Función del servidor sin respuesta",
}

# AD-41: el enrutador de Starlette responde 404 y 405 con el texto en inglés de HTTPStatus ("Not Found", "Method Not
# Allowed"). Cuando el detalle es ese texto por defecto, se cambia por uno en español; un detalle propio de la ruta se
# deja tal cual.
_DETALLES_EN_ESPANOL: dict[int, str] = {
    404: "La dirección solicitada no existe.",
    405: "Esta dirección no admite el método usado.",
}


class ErrorApi(Exception):
    """Error de negocio o de acceso que se responde como problema RFC 9457."""

    def __init__(
        self,
        estado: int,
        detalle: str,
        codigo: Codigo | None = None,
        cabeceras: dict[str, str] | None = None,
    ) -> None:
        super().__init__(detalle)
        self.estado = estado
        self.detalle = detalle
        self.codigo = codigo or _CODIGO_POR_ESTADO.get(estado, Codigo.OTRO)
        self.cabeceras = cabeceras or {}


def id_de_peticion(request: HTTPConnection) -> str:
    """Id de la petición que puso el middleware de registro (vacío si no corrió)."""
    valor = getattr(request.state, "id_peticion", "")
    return valor if isinstance(valor, str) else ""


def cuerpo_problema(
    estado: int,
    detalle: str,
    codigo: Codigo,
    ruta: str,
    id_peticion: str,
    errores: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Arma el cuerpo del problema; ``errores`` (opcional) lista los campos inválidos sin sus valores."""
    # AD-41: un estado sin título propio no cae en la frase en inglés de HTTPStatus
    titulo = _TITULOS.get(estado) or ("Error del servidor" if estado >= 500 else "Error en la petición")
    cuerpo: dict[str, Any] = {
        "type": f"{PREFIJO_TIPO}{codigo.value}",
        "title": titulo,
        "status": estado,
        "detail": detalle,
        "instance": ruta,
        "codigo": codigo.value,
        "id_peticion": id_peticion,
    }
    if errores:
        cuerpo["errores"] = errores
    return cuerpo


def respuesta_problema(
    request: Request,
    estado: int,
    detalle: str,
    codigo: Codigo,
    cabeceras: dict[str, str] | None = None,
    errores: list[dict[str, Any]] | None = None,
) -> JSONResponse:
    cuerpo = cuerpo_problema(estado, detalle, codigo, request.url.path, id_de_peticion(request), errores)
    return JSONResponse(cuerpo, status_code=estado, headers=cabeceras, media_type=TIPO_CONTENIDO)


async def _manejar_error_api(request: Request, exc: Exception) -> JSONResponse:
    exc = cast(ErrorApi, exc)
    return respuesta_problema(request, exc.estado, exc.detalle, exc.codigo, exc.cabeceras)


def detalle_en_espanol(estado: int, detalle: str) -> str:
    """El detalle de la ruta; si viene vacío o es la frase en inglés de ``HTTPStatus``, uno en español (AD-41)."""
    try:
        frase_en_ingles = HTTPStatus(estado).phrase
    except ValueError:
        frase_en_ingles = ""
    if detalle and detalle != frase_en_ingles:
        return detalle
    if estado in _DETALLES_EN_ESPANOL:
        return _DETALLES_EN_ESPANOL[estado]
    titulo = _TITULOS.get(estado)
    return f"{titulo}." if titulo else "No se pudo atender la petición."


async def _manejar_http(request: Request, exc: Exception) -> JSONResponse:
    exc = cast(StarletteHTTPException, exc)
    codigo = _CODIGO_POR_ESTADO.get(exc.status_code, Codigo.OTRO)
    detalle = detalle_en_espanol(exc.status_code, str(exc.detail) if exc.detail else "")
    return respuesta_problema(request, exc.status_code, detalle, codigo, dict(exc.headers or {}))


async def _manejar_validacion(request: Request, exc: Exception) -> JSONResponse:
    exc = cast(RequestValidationError, exc)
    # Solo ubicación y tipo del fallo; nunca el valor recibido (podría traer datos personales).
    campos = [
        {"campo": ".".join(str(p) for p in e.get("loc", ())), "tipo": str(e.get("type", ""))} for e in exc.errors()
    ]
    return respuesta_problema(
        request, 422, "Los datos enviados no son válidos.", Codigo.DATOS_INVALIDOS, errores=campos
    )


_ESTADO_DE_NEGOCIO: tuple[tuple[type[ErrorDeNegocio], int], ...] = (
    (NoEncontrado, 404),
    (Conflicto, 409),
    (DatosRechazados, 422),
    (SinPermiso, 403),
)


async def _manejar_negocio(request: Request, exc: Exception) -> JSONResponse:
    """Errores de negocio de los módulos (``shared/errores.py``): el mensaje es para el usuario y no se registra."""
    estado = next((e for tipo, e in _ESTADO_DE_NEGOCIO if isinstance(exc, tipo)), 422)
    return respuesta_problema(request, estado, str(exc), _CODIGO_POR_ESTADO[estado])


def registrar_manejadores(app: FastAPI) -> None:
    """Instala los manejadores de errores. El 500 inesperado lo responde el middleware de ``registro``."""
    app.add_exception_handler(ErrorApi, _manejar_error_api)
    app.add_exception_handler(StarletteHTTPException, _manejar_http)
    app.add_exception_handler(RequestValidationError, _manejar_validacion)
    app.add_exception_handler(ErrorDeNegocio, _manejar_negocio)
