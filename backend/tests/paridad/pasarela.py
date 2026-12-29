"""B-51: pasarela local que ocupa el lugar de ``https://<proyecto>.supabase.co`` en cada uno de los dos caminos.

* ``/rest/v1/*``: PostgREST REAL (contenedor), solo en el lado directo.
* ``/storage/v1/*``: Storage REAL de Supabase (contenedor), uno por lado.
* ``/auth/v1/user``: DOBLE; devuelve la cuenta ficticia del token (supabase-js la pide en ``setSession`` y ``getUser``).
* ``/functions/v1/*``: DOBLE de las Edge Functions, con respuestas fijas que copian la forma y los estados de
  ``supabase/functions``; anota lo que recibió. Compara la TRADUCCIÓN de los dos caminos, NO la función: lo que hacen de
  verdad gestion-cuentas, respaldo, resumen-semanal y avisos-planes no lo cubre B-51.
* ``/_paridad/*``: control de la prueba (efectos de la última operación y preparación igual en las dos bases).
"""

from __future__ import annotations

import base64
import http.client
import json
import threading
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Final
from urllib.parse import urlsplit

_NO_REENVIAR: Final = {"host", "connection", "content-length", "transfer-encoding", "accept-encoding"}
_FUNCIONES: Final = {"gestion-cuentas", "respaldo", "resumen-semanal", "avisos-planes", "avisos-requerimientos"}


def claims_de(cabecera: str) -> dict[str, Any]:
    """Claims SIN verificar la firma: solo para los dobles (los servicios reales sí la verifican)."""
    try:
        cuerpo = cabecera.removeprefix("Bearer ").split(".")[1]
        datos = json.loads(base64.urlsafe_b64decode(cuerpo + "=" * (-len(cuerpo) % 4)))
    except (IndexError, ValueError):
        return {}
    return datos if isinstance(datos, dict) else {}


def doble_de_funciones(nombre: str, cuerpo: dict[str, Any], es_admin: bool) -> tuple[int, Any]:
    if nombre not in _FUNCIONES:
        return 404, {"code": "NOT_FOUND", "message": "Requested function was not found"}
    if not es_admin:
        return 403, {"error": "Solo el Super administrador puede hacer esto."}
    if nombre == "respaldo":
        return 200, {"ok": True, "archivo": "respaldo_ficticio.json.gz", "formato": 3, "registros": 10, "kb": 1}
    if nombre == "resumen-semanal":
        return 200, {"ok": True, "prueba": True, "enviados": 0, "sinCorreo": [], "errores": ["535 clave rechazada"]}
    if nombre == "avisos-planes":
        return 200, {
            "ok": True,
            "vista_previa": True,
            "hoy": "2026-12-07",
            "dia_habil": True,
            "activo": False,
            "copia": "",
            "dependencias": [],
            "sin_dependencia": 0,
        }
    if nombre == "avisos-requerimientos":
        return 200, {
            "ok": True,
            "vista_previa": True,
            "hoy": "2026-12-07",
            "dia_habil": True,
            "activo": False,
            "copia_ci": "",
            "copia_ci_requerimientos": 0,
            "administradores": [],
            "dependencias": [],
            "sin_dependencia": 0,
        }
    if cuerpo.get("accion") == "invitar" and not str(cuerpo.get("correo", "")).endswith("@cali.gov.co"):
        return 400, {"error": "El correo debe ser institucional @cali.gov.co."}
    if cuerpo.get("accion") == "clave_temporal":
        return 200, {"ok": True, "clave": "FICTICIA-doble", "mensaje": "Clave temporal (doble)."}
    return 200, {"ok": True, "mensaje": f"Acción {cuerpo.get('accion')} hecha (doble)."}


class Pasarela:
    """Un servidor HTTP en ``127.0.0.1`` (puerto libre) para un lado de la comparación."""

    def __init__(
        self,
        *,
        rest: str | None,
        storage: str,
        usuarios: dict[str, tuple[str, str]],
        control: Callable[[str, Any], Any] | None = None,
    ) -> None:
        self.llamadas: list[dict[str, Any]] = []
        pasarela = self

        class _Manejador(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, format: str, *args: Any) -> None:
                return

            def _responder(self, estado: int, datos: bytes, cabeceras: list[tuple[str, str]]) -> None:
                self.send_response(estado)
                for k, v in cabeceras:
                    self.send_header(k, v)
                self.send_header("Content-Length", str(len(datos)))
                self.end_headers()
                if self.command != "HEAD":
                    self.wfile.write(datos)

            def _json(self, estado: int, datos: Any) -> None:
                self._responder(estado, json.dumps(datos).encode(), [("Content-Type", "application/json")])

            def _reenviar(self, destino: str, ruta: str, cuerpo: bytes) -> None:
                d = urlsplit(destino)
                con = http.client.HTTPConnection(d.hostname or "127.0.0.1", d.port, timeout=60)
                try:
                    cabeceras = {k: v for k, v in self.headers.items() if k.lower() not in _NO_REENVIAR}
                    con.request(self.command, ruta or "/", body=cuerpo or None, headers=cabeceras)
                    r = con.getresponse()
                    datos = r.read()
                    quedan = [(k, v) for k, v in r.getheaders() if k.lower() not in _NO_REENVIAR]
                    self._responder(r.status, datos, quedan)
                finally:
                    con.close()

            def _funcion(self, nombre: str, cuerpo: bytes) -> None:
                claims = claims_de(self.headers.get("Authorization", ""))
                sub = str(claims.get("sub", ""))
                recibido = json.loads(cuerpo or b"{}")
                pasarela.llamadas.append({"funcion": nombre, "cuerpo": recibido, "sub": sub})
                es_admin = usuarios.get(sub, ("", ""))[1] == "admin" and claims.get("aal") == "aal2"
                self._json(*doble_de_funciones(nombre, recibido, es_admin))

            def _atender(self) -> None:
                cuerpo = self.rfile.read(int(self.headers.get("Content-Length") or 0))
                ruta = self.path
                if ruta.startswith("/rest/v1") and rest:
                    self._reenviar(rest, ruta.removeprefix("/rest/v1"), cuerpo)
                elif ruta.startswith("/storage/v1"):
                    self._reenviar(storage, ruta.removeprefix("/storage/v1"), cuerpo)
                elif ruta.startswith("/auth/v1/user"):
                    sub = str(claims_de(self.headers.get("Authorization", "")).get("sub", ""))
                    if sub not in usuarios:
                        self._json(401, {"code": 401, "error_code": "bad_jwt", "msg": "invalid JWT"})
                        return
                    self._json(200, {"id": sub, "email": usuarios[sub][0], "aud": "authenticated", "user_metadata": {}})
                elif ruta.startswith("/functions/v1/"):
                    self._funcion(ruta.removeprefix("/functions/v1/"), cuerpo)
                elif ruta.startswith("/_paridad/") and control is not None:
                    self._json(200, control(ruta.removeprefix("/_paridad/"), json.loads(cuerpo or b"null")))
                else:
                    self._json(404, {"message": "la pasarela de la prueba no tiene esa ruta: " + ruta})

            do_GET = do_POST = do_PATCH = do_DELETE = do_PUT = do_HEAD = _atender

        self._servidor = ThreadingHTTPServer(("127.0.0.1", 0), _Manejador)
        threading.Thread(target=self._servidor.serve_forever, daemon=True).start()

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._servidor.server_address[1]}"

    def tomar_llamadas(self) -> list[dict[str, Any]]:
        salida, self.llamadas = self.llamadas, []
        return salida

    def cerrar(self) -> None:
        self._servidor.shutdown()
        self._servidor.server_close()
