"""Registro estructurado (JSON) con id de petición (paso B-05).

Una línea por petición con: id, método, ruta (la PLANTILLA, p. ej. ``/api/v1/x/{id}``, no la dirección real),
estado, duración y rol. Nunca se registran: cuerpo, parámetros de consulta, cabeceras (``Authorization``), ni el
mensaje de una excepción (podría traer datos personales). DISENO_BACKEND §6 y §9.

El id llega en ``X-Request-ID`` (si es válido) o se genera; se devuelve en la respuesta y en los errores.
"""

from __future__ import annotations

import json
import logging
import re
import sys
import time
import traceback
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import Any, Final
from uuid import uuid4

from fastapi import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from control_entes.core.errores import Codigo, respuesta_problema

CABECERA_ID: Final = "X-Request-ID"
NOMBRE_REGISTRADOR: Final = "control_entes"
# Llave en ``scope["state"]``: plantilla REGISTRADA de la ruta cuando la respuesta sale antes del enrutador (el 413 por
# ``Content-Length`` de ``core/tope_cuerpo.py``; H-3 del PR #138). Nunca la dirección escrita por el cliente.
ESTADO_PLANTILLA: Final = "plantilla_ruta_sin_enrutar"
_ID_VALIDO = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

registrador = logging.getLogger(NOMBRE_REGISTRADOR)


class FormatoJson(logging.Formatter):
    """Una línea JSON por registro: ``ts``, ``nivel``, ``evento`` y los ``datos`` adjuntos."""

    def format(self, record: logging.LogRecord) -> str:
        linea: dict[str, Any] = {
            "ts": datetime.fromtimestamp(record.created, UTC).isoformat(timespec="milliseconds"),
            "nivel": record.levelname,
            "evento": record.getMessage(),
        }
        datos = getattr(record, "datos", None)
        if isinstance(datos, dict):
            linea.update(datos)
        return json.dumps(linea, ensure_ascii=False, default=str)


def configurar_registro(nivel: str = "INFO") -> None:
    """Deja un único manejador JSON hacia la salida estándar (que recoge Docker o el administrador del servicio)."""
    registrador.setLevel(nivel)
    if not any(getattr(h, "_ce_json", False) for h in registrador.handlers):
        manejador = logging.StreamHandler(sys.stdout)
        manejador.setFormatter(FormatoJson())
        manejador._ce_json = True  # type: ignore[attr-defined]
        registrador.addHandler(manejador)


def registrar(nivel: int, evento: str, **datos: Any) -> None:
    registrador.log(nivel, evento, extra={"datos": datos})


def plantilla_de_ruta(scope: Mapping[str, Any]) -> str:
    """Dirección con los parámetros de ruta reemplazados por ``{nombre}`` (nunca la dirección real).

    Si ninguna ruta coincidió (404, 405) se devuelve ``(sin_ruta)``: la dirección escrita por el cliente no se registra.
    Si el 413 por ``Content-Length`` salió antes del enrutador, la plantilla que encontró ``core/tope_cuerpo.py``.
    """
    if scope.get("route") is None:
        estado: Mapping[str, Any] = scope.get("state") or {}
        plantilla = estado.get(ESTADO_PLANTILLA)
        return plantilla if isinstance(plantilla, str) and plantilla else "(sin_ruta)"
    ruta = str(scope.get("path", ""))
    parametros: Mapping[str, Any] = scope.get("path_params") or {}
    por_valor = {str(v): k for k, v in parametros.items()}
    for valor, nombre in por_valor.items():
        if "/" in valor:  # parámetros tipo ``path`` que abarcan varios segmentos
            ruta = ruta.replace(valor, "{" + nombre + "}")
    return "/".join("{" + por_valor[seg] + "}" if seg in por_valor else seg for seg in ruta.split("/"))


def _ubicaciones(exc: BaseException) -> list[str]:
    """Archivo:línea:función de cada marco, sin el mensaje de la excepción."""
    marcos = traceback.extract_tb(exc.__traceback__)
    return [f"{m.filename.rsplit('/', 1)[-1].rsplit(chr(92), 1)[-1]}:{m.lineno}:{m.name}" for m in marcos][-6:]


class MiddlewareRegistro:
    """Middleware ASGI puro: pone el id, registra la petición y responde un 500 uniforme si algo se escapa."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        entrante = ""
        for nombre, valor in scope.get("headers", []):
            if nombre == b"x-request-id":
                entrante = valor.decode("latin-1")
                break
        id_peticion = entrante if _ID_VALIDO.match(entrante) else uuid4().hex
        estado_scope: dict[str, Any] = scope.setdefault("state", {})
        estado_scope["id_peticion"] = id_peticion

        inicio = time.perf_counter()
        resultado: dict[str, int] = {}

        async def enviar(mensaje: Message) -> None:
            if mensaje["type"] == "http.response.start":
                resultado["estado"] = int(mensaje["status"])
                cabeceras = [(k, v) for k, v in mensaje.get("headers", []) if k.lower() != b"x-request-id"]
                cabeceras.append((CABECERA_ID.lower().encode(), id_peticion.encode()))
                mensaje = {**mensaje, "headers": cabeceras}
            await send(mensaje)

        try:
            await self.app(scope, receive, enviar)
        except Exception as exc:
            registrar(
                logging.ERROR,
                "error_no_controlado",
                id_peticion=id_peticion,
                tipo=type(exc).__name__,
                ubicacion=_ubicaciones(exc),
            )
            if "estado" not in resultado:
                respuesta = respuesta_problema(
                    Request(scope), 500, "Ocurrió un error interno. Cite el id de la petición.", Codigo.ERROR_INTERNO
                )
                await respuesta(scope, receive, enviar)

        registrar(
            logging.INFO,
            "peticion",
            id_peticion=id_peticion,
            metodo=scope["method"],
            ruta=plantilla_de_ruta(scope),
            estado=resultado.get("estado", 0),
            duracion_ms=round((time.perf_counter() - inicio) * 1000, 2),
            rol=estado_scope.get("rol"),
        )
