"""Tope de BYTES del cuerpo de cada petición, ANTES de leerlo entero (hallazgo O2; DISENO_BACKEND §22).

Por qué: FastAPI 0.165.0 lee y convierte TODO el cuerpo JSON antes de resolver la sesión (``fastapi/routing.py``,
lectura del cuerpo antes de ``solve_dependencies``). Los topes de los esquemas (cantidad de filas, largo de cada texto)
se revisan DESPUÉS de tener todo el cuerpo en memoria; sin un tope de bytes, un cliente SIN sesión podía hacer que una
copia del backend leyera cuerpos enormes.

Cómo: middleware ASGI puro (sin dependencias nuevas), el más INTERNO de los del backend (dentro del registro y del
CORS, así el 413 lleva el id de la petición y las cabeceras CORS):

* ``Content-Length`` mayor que el tope → 413 inmediato, sin llamar a la ruta ni leer un byte del cuerpo;
* sin ``Content-Length`` (por partes) o con uno falso → se cuentan los bytes que van llegando y, en cuanto pasan del
  tope, la lectura se corta con ``CuerpoDemasiadoGrande`` (un ``HTTPException`` 413: FastAPI lo deja pasar tal cual y
  ``core/errores.py`` lo responde en el formato de siempre, RFC 9457).

Tope de cada ruta: el que declare en ``openapi_extra`` con ``tope_de_cuerpo(...)`` (queda escrito en ``openapi.json``
como ``x-tope-cuerpo-bytes``) o, si no declara, el tope por defecto (``CE_TOPE_CUERPO_BYTES``, 2 MiB). La ruta se busca
con las mismas plantillas y en el mismo orden que el enrutador; lo que no coincide con ninguna ruta usa el de defecto.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Final

from fastapi import FastAPI, Request
from fastapi.routing import APIRoute, iter_route_contexts
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.routing import compile_path
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from control_entes.core.config import TOPE_CUERPO_POR_DEFECTO
from control_entes.core.errores import Codigo, respuesta_problema
from control_entes.core.registro import ESTADO_PLANTILLA

LLAVE_BYTES: Final = "x-tope-cuerpo-bytes"
LLAVE_MENSAJE: Final = "x-tope-cuerpo-mensaje"


def tope_de_cuerpo(tope_bytes: int, mensaje: str | None = None) -> dict[str, Any]:
    """Fragmento de ``openapi_extra`` que fija el tope de bytes de UNA ruta (y, si se da, el mensaje del 413)."""
    if tope_bytes <= 0:
        raise ValueError("El tope de cuerpo debe ser un número positivo de bytes")
    extra: dict[str, Any] = {LLAVE_BYTES: tope_bytes}
    if mensaje:
        extra[LLAVE_MENSAJE] = mensaje
    return extra


def mensaje_por_defecto(tope_bytes: int) -> str:
    return f"El contenido enviado supera el tamaño máximo permitido para esta operación ({_legible(tope_bytes)})."


def _legible(n: int) -> str:
    if n >= 1024 * 1024:
        return f"{n / (1024 * 1024):.1f} MB".replace(".0 MB", " MB")
    return f"{max(1, n // 1024)} KB"


class CuerpoDemasiadoGrande(StarletteHTTPException):
    """El cuerpo pasó del tope mientras se leía (sin ``Content-Length`` o con uno falso): 413."""

    def __init__(self, detalle: str) -> None:
        super().__init__(status_code=413, detail=detalle)


@dataclass(frozen=True, slots=True)
class TopeDeRuta:
    metodos: frozenset[str]
    patron: re.Pattern[str]
    plantilla: str
    tope: int
    mensaje: str


class TablaDeTopes:
    """Tope por (método, dirección). Se llena con ``cargar(app)`` DESPUÉS de incluir todas las rutas."""

    def __init__(self, tope_por_defecto: int = TOPE_CUERPO_POR_DEFECTO) -> None:
        if tope_por_defecto <= 0:
            raise ValueError("El tope de cuerpo por defecto debe ser positivo")
        self.tope_por_defecto = tope_por_defecto
        self._rutas: tuple[TopeDeRuta, ...] = ()
        self.cargada = False

    def cargar(self, app: FastAPI) -> None:
        rutas: list[TopeDeRuta] = []
        for contexto in iter_route_contexts(app.routes):
            original = contexto.original_route
            plantilla = contexto.path
            if not isinstance(original, APIRoute) or not plantilla:
                continue
            extra: Mapping[str, Any] = original.openapi_extra or {}
            tope = extra.get(LLAVE_BYTES, self.tope_por_defecto)
            if not isinstance(tope, int) or isinstance(tope, bool) or tope <= 0:
                raise RuntimeError(f"Tope de cuerpo no válido en {plantilla}")
            mensaje = extra.get(LLAVE_MENSAJE) or mensaje_por_defecto(tope)
            patron, _, _ = compile_path(plantilla)
            rutas.append(TopeDeRuta(frozenset(contexto.methods or ()), patron, plantilla, tope, str(mensaje)))
        self._rutas = tuple(rutas)
        self.cargada = True

    def buscar(self, metodo: str, ruta: str) -> TopeDeRuta | None:
        """La primera ruta que coincide con método y dirección (el orden del enrutador); ``None`` si ninguna."""
        for r in self._rutas:
            if metodo in r.metodos and r.patron.match(ruta):
                return r
        return None

    def para(self, metodo: str, ruta: str) -> tuple[int, str]:
        """(tope, mensaje) de la ruta que coincide o, si ninguna, los de defecto."""
        r = self.buscar(metodo, ruta)
        if r is not None:
            return r.tope, r.mensaje
        return self.tope_por_defecto, mensaje_por_defecto(self.tope_por_defecto)


def _ruta_de(scope: Scope) -> str:
    ruta = str(scope.get("path", ""))
    raiz = str(scope.get("root_path", ""))
    if raiz and ruta.startswith(raiz):
        ruta = ruta[len(raiz) :] or "/"
    return ruta


def entero_de_content_length(texto: str) -> int | None:
    """El número de un ``Content-Length`` si son solo dígitos ASCII; si no, ``None`` (no se confía en él).

    ``isascii``: ``"²".isdigit()`` es True pero ``int("²")`` falla con ``ValueError`` (validación del PR #138, H-1 y
    H-2). Lo usan este middleware y las lecturas binarias de los módulos (catálogos, planes y requerimientos).
    """
    texto = texto.strip()
    return int(texto) if texto.isascii() and texto.isdigit() else None


def _content_length(scope: Scope) -> int | None:
    for nombre, valor in scope.get("headers", []):
        if nombre == b"content-length":
            return entero_de_content_length(valor.decode("latin-1"))
    return None


class MiddlewareTopeCuerpo:
    """Middleware ASGI puro: 413 antes de leer un cuerpo mayor que el tope de su ruta."""

    def __init__(self, app: ASGIApp, tabla: TablaDeTopes) -> None:
        self.app = app
        self.tabla = tabla

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if not self.tabla.cargada:  # negar por defecto: sin tabla no se atiende a nadie
            raise RuntimeError("La tabla de topes de cuerpo no se cargó (main.crear_app)")
        ruta_de_tope = self.tabla.buscar(str(scope.get("method", "")), _ruta_de(scope))
        if ruta_de_tope is not None:
            tope, mensaje = ruta_de_tope.tope, ruta_de_tope.mensaje
        else:
            tope = self.tabla.tope_por_defecto
            mensaje = mensaje_por_defecto(tope)

        declarado = _content_length(scope)
        if declarado is not None and declarado > tope:
            # H-3 del PR #138: el enrutador no llegó a correr; el registro anota la PLANTILLA registrada de la ruta
            # (nunca la dirección escrita por el cliente), o «(sin_ruta)» si no coincide con ninguna.
            if ruta_de_tope is not None:
                scope.setdefault("state", {})[ESTADO_PLANTILLA] = ruta_de_tope.plantilla
            respuesta = respuesta_problema(Request(scope), 413, mensaje, Codigo.DATOS_INVALIDOS)
            await respuesta(scope, receive, send)
            return

        recibidos = 0
        iniciada = False

        async def recibir_con_tope() -> Message:
            nonlocal recibidos
            if recibidos > tope:  # ya se cortó: no se lee nada más
                raise CuerpoDemasiadoGrande(mensaje)
            mensaje_asgi = await receive()
            if mensaje_asgi["type"] == "http.request":
                recibidos += len(mensaje_asgi.get("body", b""))
                if recibidos > tope:
                    raise CuerpoDemasiadoGrande(mensaje)
            return mensaje_asgi

        async def enviar(mensaje_asgi: Message) -> None:
            nonlocal iniciada
            if mensaje_asgi["type"] == "http.response.start":
                iniciada = True
            await send(mensaje_asgi)

        try:
            await self.app(scope, recibir_con_tope, enviar)
        except CuerpoDemasiadoGrande as exc:
            # Normalmente lo responde core/errores.py; esto cubre el caso de que se escape del manejador de errores.
            if iniciada:
                raise
            respuesta = respuesta_problema(Request(scope), 413, str(exc.detail), Codigo.DATOS_INVALIDOS)
            await respuesta(scope, receive, send)
