"""Cabeceras de seguridad en TODAS las respuestas del backend (hallazgo AD-37; DISENO_BACKEND §23).

Middleware ASGI puro, el más EXTERNO de los del backend (``main.crear_app``): así cubre también el 500 que arma
``core/registro.py``, el 413 de ``core/tope_cuerpo.py``, los 404/405 del enrutador, los 503 y las respuestas de CORS.

* ``X-Content-Type-Options: nosniff``: el navegador no adivina el tipo (un JSON o un archivo nunca es una página).
* ``Referrer-Policy: no-referrer``: la dirección de la API (que puede llevar ids) no se envía a otros sitios.
* ``Cache-Control: no-store``: las respuestas traen datos personales (directorio, cuentas, requerimientos); ningún
  navegador ni proxy intermedio debe guardarlas. Si una ruta ya fija su propio ``Cache-Control`` se respeta.

Si la respuesta ya trae una de estas cabeceras (p. ej. la descarga de documentos fija ``nosniff`` y
``Content-Disposition``, ``planes/api/rutas_avances_documentos.py``), se deja la de la ruta y no se duplica.

Lo que NO va aquí, a propósito:

* ``Strict-Transport-Security`` (HSTS): solo tiene efecto sobre HTTPS, y el TLS lo termina el proxy de DATIC (el
  contenedor escucha HTTP en el puerto 8000, ``backend/Dockerfile``); ponerlo aquí daría una falsa sensación de
  protección. Va en el proxy (``docs/backend/INSTALACION_SERVIDOR.md`` §7).
* ``Content-Security-Policy``: el backend solo responde JSON y archivos como descarga, no páginas; la única página es
  ``/docs`` (Swagger, apagada en producción), que carga scripts de un CDN y se rompería con una CSP estricta.
* La cabecera ``server: uvicorn`` no se puede quitar desde la aplicación (la agrega uvicorn): se quita con
  ``--no-server-header`` en el arranque (``backend/Dockerfile``, ``CMD``).
"""

from __future__ import annotations

from typing import Final

from starlette.types import ASGIApp, Message, Receive, Scope, Send

CABECERAS_DE_SEGURIDAD: Final[tuple[tuple[bytes, bytes], ...]] = (
    (b"x-content-type-options", b"nosniff"),
    (b"referrer-policy", b"no-referrer"),
    (b"cache-control", b"no-store"),
)


def con_cabeceras_de_seguridad(cabeceras: list[tuple[bytes, bytes]]) -> list[tuple[bytes, bytes]]:
    """Agrega las que falten (sin distinguir mayúsculas); las que ya fijó la ruta se conservan tal cual."""
    presentes = {nombre.lower() for nombre, _ in cabeceras}
    return cabeceras + [(n, v) for n, v in CABECERAS_DE_SEGURIDAD if n not in presentes]


class MiddlewareCabecerasSeguridad:
    """Agrega las cabeceras de seguridad al iniciar cada respuesta HTTP."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def enviar(mensaje: Message) -> None:
            if mensaje["type"] == "http.response.start":
                mensaje = {**mensaje, "headers": con_cabeceras_de_seguridad(list(mensaje.get("headers", [])))}
            await send(mensaje)

        await self.app(scope, receive, enviar)
