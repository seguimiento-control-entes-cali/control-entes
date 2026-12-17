"""Ayudas de las pruebas: sesión SIMULADA (tokens ficticios firmados con una clave generada aquí).

Nada de esto toca Supabase ni ninguna base: la clave se genera al importar el módulo y no se escribe en ningún lado.
El verificador de la aplicación real (B-23) todavía no existe; este reproduce solo el contrato ``VerificadorToken``.
"""

from __future__ import annotations

import json
import secrets
import time
import uuid
from collections.abc import Mapping
from typing import Any

import jwt
from fastapi import FastAPI

from control_entes.core.datos_y_archivo import TIPO_DATOS_Y_ARCHIVO
from control_entes.core.errores import ErrorApi
from control_entes.core.permisos import (
    acceso_cualquier_rol,
    acceso_publico,
    acceso_roles,
    acceso_sesion,
)
from control_entes.core.sesion import (
    Aal,
    Perfil,
    Rol,
    Sesion,
    TokenInvalido,
    sesion_desde_claims,
)

# Clave ficticia generada en cada ejecución de las pruebas (nunca fija ni real).
CLAVE_DE_PRUEBA: bytes = secrets.token_bytes(32)


def firmar_token(
    clave: bytes = CLAVE_DE_PRUEBA,
    *,
    sub: str | None = None,
    aal: str | None = "aal1",
    vence_en: float = 3600,
    extra: Mapping[str, Any] | None = None,
    algoritmo: str = "HS256",
) -> str:
    """Token ficticio. ``aal=None`` lo omite; ``vence_en`` negativo da un token ya vencido."""
    claims: dict[str, Any] = {"sub": sub if sub is not None else str(uuid.uuid4()), "exp": int(time.time() + vence_en)}
    if aal is not None:
        claims["aal"] = aal
    claims.update(extra or {})
    clave_o_vacia = "" if algoritmo == "none" else clave  # para «none» PyJWT acepta "" (NoneAlgorithm.prepare_key)
    return jwt.encode(claims, clave_o_vacia, algorithm=algoritmo)


def subida(
    datos: Mapping[str, Any], archivo: bytes = b"", cabeceras: Mapping[str, str] | None = None
) -> dict[str, Any]:
    """``content`` y ``headers`` de una ruta que recibe datos y archivo (AD-34; ``core/datos_y_archivo.py``)."""
    return {
        "content": json.dumps(datos, ensure_ascii=False).encode() + b"\n" + archivo,
        "headers": {**(cabeceras or {}), "Content-Type": TIPO_DATOS_Y_ARCHIVO},
    }


class VerificadorSimulado:
    """Verifica la firma HS256 con la clave de la prueba y delega lo demás en ``sesion_desde_claims``."""

    def __init__(self, clave: bytes = CLAVE_DE_PRUEBA) -> None:
        self._clave = clave

    async def verificar(self, token: str) -> Sesion:
        try:
            # La vigencia (exp) la revisa sesion_desde_claims, para probar ese código de la aplicación.
            claims = jwt.decode(token, self._clave, algorithms=["HS256"], options={"verify_exp": False})
        except jwt.InvalidTokenError as exc:
            raise TokenInvalido("firma o formato inválido") from exc
        return sesion_desde_claims(claims)


class PerfilesSimulados:
    """Perfiles en memoria, por ``sub``."""

    def __init__(self) -> None:
        self._perfiles: dict[str, Perfil] = {}

    def agregar(self, rol: Rol, *, activo: bool = True, factor: bool = False) -> str:
        sub = str(uuid.uuid4())
        self._perfiles[sub] = Perfil(rol=rol, activo=activo, tiene_factor_verificado=factor)
        return sub

    async def obtener(self, sesion: Sesion) -> Perfil | None:
        return self._perfiles.get(sesion.sub)


def token_de(sub: str, aal: Aal = "aal2", **kwargs: Any) -> str:
    return firmar_token(sub=sub, aal=aal, **kwargs)


def cabecera(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


async def _ruta_ok() -> dict[str, str]:
    return {"ok": "si"}


async def _ruta_conflicto() -> None:
    raise ErrorApi(409, "Ya existe un registro con ese radicado.")


async def _ruta_numero(n: int) -> dict[str, int]:
    return {"n": n}


async def _ruta_explota() -> None:
    raise RuntimeError("detalle interno con datos personales: ana@ejemplo.com")


async def _ruta_con_id(id_: str) -> dict[str, str]:
    return {"id": id_}


def agregar_rutas_de_prueba(app: FastAPI) -> None:
    """Rutas SOLO de prueba, una por cada forma de declarar acceso, y una sin declarar."""
    app.add_api_route("/prueba/publica", _ruta_ok, methods=["GET"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/sesion", _ruta_ok, methods=["GET"], dependencies=[acceso_sesion()])
    app.add_api_route("/prueba/cualquiera", _ruta_ok, methods=["GET"], dependencies=[acceso_cualquier_rol()])
    app.add_api_route("/prueba/solo-admin", _ruta_ok, methods=["GET"], dependencies=[acceso_roles(Rol.ADMIN)])
    app.add_api_route(
        "/prueba/supervisores",
        _ruta_ok,
        methods=["GET"],
        dependencies=[acceso_roles(Rol.ADMIN, Rol.ALCALDE, Rol.CONTROL_INTERNO)],
    )
    app.add_api_route("/prueba/conflicto", _ruta_conflicto, methods=["POST"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/numero/{n}", _ruta_numero, methods=["GET"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/explota", _ruta_explota, methods=["GET"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/con-id/{id_}", _ruta_con_id, methods=["GET"], dependencies=[acceso_publico()])
    app.add_api_route("/prueba/sin-regla", _ruta_ok, methods=["GET"])


class RegistroDescargasFalso:
    """Doble de ``shared/descargas.RegistroDescargas``: anota lo registrado; ``visibles=False``: sin acceso."""

    def __init__(self, visibles: bool = True) -> None:
        self.visibles = visibles
        self.registradas: list[tuple[str, str]] = []

    async def registrar(self, deposito: str, ruta: str) -> bool:
        if self.visibles:
            self.registradas.append((deposito, ruta))
        return self.visibles
