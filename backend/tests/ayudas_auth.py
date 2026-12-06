"""Ayudas de las pruebas de B-23 (``core/supabase_auth.py``): claves, JWKS y tokens FICTICIOS.

Las claves se generan en cada ejecución de las pruebas y no se escriben en ningún lado. Nada toca Supabase ni la red:
``RedFalsa`` hace de ``Descargador`` (JWKS y ``/auth/v1/user``). Las funciones que firman con ES256/RS256 necesitan
``cryptography``; el módulo se puede importar sin ella (las pruebas de ese tipo se omiten y lo dicen).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import importlib
import json
import time
import uuid
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

import jwt

from control_entes.core.auth_config import ConfigAuth
from control_entes.core.supabase_auth import ErrorDeRed, RespuestaHttp

PROYECTO = "abcdefghijklmnopqrst"
URL_SUPABASE = f"https://{PROYECTO}.supabase.co"
EMISOR = f"{URL_SUPABASE}/auth/v1"
URL_JWKS = f"{EMISOR}/.well-known/jwks.json"
URL_USUARIO = f"{EMISOR}/user"
CLAVE_PUBLICABLE_FICTICIA = "sb_publishable_ficticia_0123456789"
SECRETO_HS256_FICTICIO = b"secreto-ficticio-solo-de-prueba-0123456789abcdef"


def config_auth(**cambios: Any) -> ConfigAuth:
    base: dict[str, Any] = {
        "modo": "jwks",
        "emisor": EMISOR,
        "jwks_url": URL_JWKS,
        "usuario_url": URL_USUARIO,
        "clave_publicable": CLAVE_PUBLICABLE_FICTICIA,
    }
    base.update(cambios)
    return ConfigAuth(**base)


class Reloj:
    """Reloj monótono falso: ``reloj.t += 700`` avanza el tiempo sin esperar."""

    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


@dataclass
class RedFalsa:
    """``Descargador`` falso. Atiende la dirección del JWKS y la de ``/auth/v1/user``; cuenta cada llamada."""

    jwks: list[Any] = field(default_factory=list)
    jwks_cuerpo: bytes | None = None  # si se pone, se responde tal cual (para probar basura)
    jwks_estado: int = 200
    jwks_caido: bool = False
    auth_estado: int = 200
    auth_usuario: Any = None  # lo que responde /auth/v1/user (``None`` = el id del token)
    auth_caido: bool = False
    pausa: Any = None  # asyncio.Event: si se pone, la descarga del JWKS espera a que se active
    llamadas_jwks: int = 0
    llamadas_auth: int = 0
    cabeceras_auth: list[Mapping[str, str]] = field(default_factory=list)
    token_auth_visto: str = ""

    async def __call__(self, url: str, cabeceras: Mapping[str, str], timeout_s: float, max_bytes: int) -> RespuestaHttp:
        if url == URL_JWKS:
            self.llamadas_jwks += 1
            if self.pausa is not None:
                await self.pausa.wait()
            if self.jwks_caido:
                raise ErrorDeRed("caído")
            cuerpo = self.jwks_cuerpo if self.jwks_cuerpo is not None else json.dumps({"keys": self.jwks}).encode()
            return RespuestaHttp(self.jwks_estado, cuerpo)
        if url == URL_USUARIO:
            self.llamadas_auth += 1
            self.cabeceras_auth.append(dict(cabeceras))
            self.token_auth_visto = cabeceras.get("Authorization", "")
            if self.auth_caido:
                raise ErrorDeRed("caído")
            usuario = self.auth_usuario
            if usuario is None:
                usuario = {"id": _sub_del_token(self.token_auth_visto.removeprefix("Bearer "))}
            return RespuestaHttp(self.auth_estado, json.dumps(usuario).encode())
        raise AssertionError(f"dirección inesperada: {url}")


def _sub_del_token(token: str) -> str:
    return str(jwt.decode(token, options={"verify_signature": False}).get("sub", "")).lower()


def b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


def claims_validos(**cambios: Any) -> dict[str, Any]:
    """Claims como los que documenta Supabase (``iss``, ``aud``, ``exp``, ``iat``, ``sub``, ``role``, ``aal``...)."""
    ahora = int(time.time())
    base: dict[str, Any] = {
        "iss": EMISOR,
        "aud": "authenticated",
        "exp": ahora + 3600,
        "iat": ahora,
        "sub": str(uuid.uuid4()),
        "role": "authenticated",
        "aal": "aal2",
        "session_id": str(uuid.uuid4()),
        "email": "ficticio@example.test",
    }
    base.update(cambios)
    return {k: v for k, v in base.items() if v is not None}


def token_manual(encabezado: Mapping[str, Any], claims: Mapping[str, Any], firma: bytes = b"") -> str:
    """Token armado a mano (sin biblioteca): sirve para ``alg: none`` y para encabezados raros."""
    cabeza = b64(json.dumps(encabezado, separators=(",", ":")).encode())
    cuerpo = b64(json.dumps(claims, separators=(",", ":")).encode())
    return f"{cabeza}.{cuerpo}.{b64(firma)}"


def token_hs256(secreto: bytes, claims: Mapping[str, Any], encabezado_extra: Mapping[str, Any] | None = None) -> str:
    """HS256 firmado a mano con HMAC (PyJWT se niega a usar una clave pública como secreto; el atacante no)."""
    encabezado = {"alg": "HS256", "typ": "JWT", **(encabezado_extra or {})}
    cabeza = b64(json.dumps(encabezado, separators=(",", ":")).encode())
    cuerpo = b64(json.dumps(dict(claims), separators=(",", ":")).encode())
    firma = hmac.new(secreto, f"{cabeza}.{cuerpo}".encode(), hashlib.sha256).digest()
    return f"{cabeza}.{cuerpo}.{b64(firma)}"


@dataclass(frozen=True)
class ParDeClaves:
    """Un par de claves ficticio con su ``kid``, su entrada de JWKS y su PEM público."""

    kid: str
    alg: str
    privada: Any
    jwk: dict[str, Any]
    pem_publica: bytes

    def firmar(self, claims: Mapping[str, Any], *, kid: str | None = None, alg: str | None = None) -> str:
        return jwt.encode(dict(claims), self.privada, algorithm=alg or self.alg, headers={"kid": kid or self.kid})


def _cripto(nombre: str) -> Any:
    """Carga un módulo de ``cryptography`` solo cuando se necesita (y sin que mypy lo exija: no es dependencia aún)."""
    return importlib.import_module(f"cryptography.hazmat.primitives.{nombre}")


def par_ec(kid: str = "ec-1", curva: str = "P-256") -> ParDeClaves:
    serialization, ec = _cripto("serialization"), _cripto("asymmetric.ec")
    elegida = {"P-256": ec.SECP256R1(), "P-384": ec.SECP384R1()}[curva]
    privada = ec.generate_private_key(elegida)
    publica = privada.public_key()
    jwk = json.loads(jwt.algorithms.ECAlgorithm.to_jwk(publica))
    jwk.update({"kid": kid, "use": "sig", "alg": "ES256" if curva == "P-256" else "ES384"})
    pem = publica.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    return ParDeClaves(kid, "ES256", privada, jwk, pem)


def par_rsa(kid: str = "rsa-1", bits: int = 2048) -> ParDeClaves:
    serialization, rsa = _cripto("serialization"), _cripto("asymmetric.rsa")
    privada = rsa.generate_private_key(public_exponent=65537, key_size=bits)
    publica = privada.public_key()
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(publica))
    jwk.update({"kid": kid, "use": "sig", "alg": "RS256"})
    pem = publica.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    return ParDeClaves(kid, "RS256", privada, jwk, pem)
