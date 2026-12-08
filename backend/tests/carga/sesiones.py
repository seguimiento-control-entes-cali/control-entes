"""Sesiones de PRUEBA para la prueba de carga (B-44), sin cuentas ni contraseñas reales.

Cómo funciona (docs/backend/PRUEBA_CARGA_B44.md §3):

1. Al empezar cada corrida se genera EN MEMORIA un par de claves EC P-256 nuevo (``tests/ayudas_auth.par_ec``, la misma
   ayuda de las pruebas de B-23) con un ``kid`` aleatorio. La clave privada nunca se escribe en disco ni se imprime y
   muere con el proceso.
2. La clave PÚBLICA se publica como JWKS en un servidor HTTP mínimo dentro del runner (``127.0.0.1``, solo la ruta
   ``/jwks.json``). El backend se arranca con ``CE_AUTH_MODO=jwks`` y ``CE_AUTH_JWKS_URL`` apuntando ahí: es el
   verificador REAL de ``core/supabase_auth.py`` (firma ES256, ``iss``, ``aud``, ``role``, ``iat``, ``exp``, ``sub``),
   solo que la llave la puso la prueba y no Supabase Auth.
3. Los tokens llevan los mismos claims que un token de acceso de Supabase (``iss`` = ``<proyecto>/auth/v1``,
   ``aud`` = ``authenticated``, ``role`` = ``authenticated``, ``aal`` = ``aal2``) y el ``sub`` de una cuenta ficticia.

Por qué no se puede usar en producción: (a) ``core/auth_config.py`` rechaza un JWKS ``http://localhost`` con
``CE_ENTORNO=produccion`` y también si ``CE_SUPABASE_URL`` o ``CE_BD_URL`` nombran el proyecto de producción;
(b) ``tests/carga/guardas.py`` se niega antes de generar la llave; (c) un token firmado así no vale para nada fuera del
backend de esta corrida: ni Supabase ni ningún otro servidor conocen esa llave, que además desaparece al terminar.
"""

from __future__ import annotations

import json
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Final

from tests.ayudas_auth import ParDeClaves, par_ec

RUTA_JWKS: Final = "/jwks.json"
DURACION_TOKEN_S: Final = 3600


class FirmanteDePrueba:
    """Par de claves efímero y firma de tokens con los claims de Supabase."""

    def __init__(self, emisor: str) -> None:
        self.emisor = emisor
        self._par: ParDeClaves = par_ec(kid=f"carga-{secrets.token_hex(8)}")

    @property
    def jwks(self) -> dict[str, Any]:
        return {"keys": [self._par.jwk]}

    def token(self, sub: str, aal: str = "aal2", duracion_s: int = DURACION_TOKEN_S) -> str:
        ahora = int(time.time())
        claims = {
            "iss": self.emisor,
            "aud": "authenticated",
            "role": "authenticated",
            "sub": sub,
            "aal": aal,
            "iat": ahora,
            "exp": ahora + duracion_s,
            "is_anonymous": False,
        }
        return self._par.firmar(claims)

    def __repr__(self) -> str:  # nunca mostrar la clave privada
        return f"FirmanteDePrueba(emisor={self.emisor!r}, kid={self._par.kid!r})"


class ServidorJwks:
    """Publica SOLO el JWKS público en ``http://127.0.0.1:<puerto>/jwks.json`` (hilo aparte, se apaga al salir)."""

    def __init__(self, jwks: dict[str, Any], puerto: int = 0) -> None:
        cuerpo = json.dumps(jwks).encode("utf-8")

        class _Manejador(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                if self.path != RUTA_JWKS:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(cuerpo)))
                self.end_headers()
                self.wfile.write(cuerpo)

            def log_message(self, format: str, *args: Any) -> None:  # sin ruido en el registro
                return

        self._servidor = ThreadingHTTPServer(("127.0.0.1", puerto), _Manejador)
        self._hilo = threading.Thread(target=self._servidor.serve_forever, name="jwks-carga", daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self._servidor.server_address[1]}{RUTA_JWKS}"

    def __enter__(self) -> ServidorJwks:
        self._hilo.start()
        return self

    def __exit__(self, *_: object) -> None:
        self._servidor.shutdown()
        self._servidor.server_close()
